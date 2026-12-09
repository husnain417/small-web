import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { z } from 'zod';
import { limitSchema, querySchema } from '../common/query.js';
import { PeopleService } from '../people/people.service.js';
import { Site } from '../sites/site.schema.js';
import { escapeRegex, literalRegExp } from './literal.js';
import {
  buildLiteralSnippet,
  buildSnippet,
  LITERAL_SNIPPET_LENGTH,
  queryTerms,
  SnippetSegment,
} from './snippet.js';

export const MAX_QUERY_LENGTH = 200;
export const MAX_RESULTS = 20;

export const searchSchema = querySchema({
  q: z.string().max(MAX_QUERY_LENGTH).default(''),
});
export type SearchInput = z.infer<typeof searchSchema>;

export const MAX_SUGGEST_QUERY_LENGTH = 100;
export const DEFAULT_SUGGESTIONS = 6;
export const MAX_SUGGESTIONS = 10;
/** Most title or address matches that are fetched and ranked. */
export const MAX_SUGGEST_CANDIDATES = 50;

export const suggestSchema = querySchema({
  q: z.string().trim().max(MAX_SUGGEST_QUERY_LENGTH).default(''),
  limit: limitSchema(MAX_SUGGESTIONS, DEFAULT_SUGGESTIONS),
});
export type SuggestInput = z.infer<typeof suggestSchema>;

export type MatchedIn = 'title' | 'address' | 'text';

export interface Suggestion {
  address: string;
  title: string;
  author: { id: string; name: string };
  /** The field of the best way the site matched. */
  matchedIn: MatchedIn;
  snippet: SnippetSegment[];
}

export interface SuggestResponse {
  query: string;
  results: Suggestion[];
  /** Every site that matches, however many `results` holds. */
  total: number;
}

/** Best first. A site gets the first tier that fits; the index is the rank. */
const TIER_FIELDS: MatchedIn[] = [
  'title', // 0: the title starts with the query
  'title', // 1: a word in the title starts with it
  'address', // 2: the address starts with it
  'title', // 3: the title contains it
  'address', // 4: the address contains it
  'text', // 5: only the text contains it
];
const TEXT_ONLY_TIER = 5;
const ENDS_IN_WORD = /[\p{L}\p{N}]$/u;

function suggestTier(title: string, address: string, query: string): number {
  // Every place in the title where the query starts, overlaps included.
  const literal = literalRegExp(query, 'g');
  const inTitle: number[] = [];
  for (let found = literal.exec(title); found; found = literal.exec(title)) {
    inTitle.push(found.index);
    literal.lastIndex = found.index + 1;
  }
  const inAddress = address.search(literalRegExp(query));

  if (inTitle[0] === 0) return 0;
  if (inTitle.some((at) => !ENDS_IN_WORD.test(title.slice(0, at)))) return 1;
  if (inAddress === 0) return 2;
  if (inTitle.length > 0) return 3;
  if (inAddress > 0) return 4;
  return TEXT_ONLY_TIER;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export interface SearchResult {
  address: string;
  title: string;
  snippet: SnippetSegment[];
  score: number;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
}

@Injectable()
export class SearchService {
  constructor(
    @InjectModel(Site.name) private readonly sites: Model<Site>,
    private readonly people: PeopleService,
  ) {}

  /**
   * Sites matching any word of the query, best first. Only the words reach
   * MongoDB, so `"quoted phrases"` and `-excluded` words are plain words here.
   */
  async search(input: SearchInput): Promise<SearchResponse> {
    const query = input.q.trim();
    const terms = queryTerms(query);
    if (terms.length === 0) return { query, results: [] };

    const found = await this.sites
      .find(
        { $text: { $search: terms.join(' ') } },
        { address: 1, title: 1, text: 1, score: { $meta: 'textScore' } },
      )
      .sort({ score: { $meta: 'textScore' }, address: 1 })
      .limit(MAX_RESULTS)
      .lean<(Site & { score: number })[]>();

    return {
      query,
      results: found.map((site) => ({
        address: site.address,
        title: site.title,
        snippet: buildSnippet(site.text, terms),
        score: site.score,
      })),
    };
  }

  /**
   * Sites that have the query, as typed, anywhere in their title, address or
   * text, in any case: suggestions while typing. The query is matched as
   * literal characters, never as a pattern. A scan of every site, which is
   * fine for a few hundred small pages and nothing more (`docs/decisions.md`).
   */
  async suggest(input: SuggestInput): Promise<SuggestResponse> {
    const query = input.q;
    if (query === '') return { query, results: [], total: 0 };

    // `(*UCP)` makes MongoDB ignore case beyond ASCII, as JavaScript does.
    const contains = { $regex: `(*UCP)${escapeRegex(query)}`, $options: 'i' };
    const inHeading = [{ title: contains }, { address: contains }];
    const order = { title: 1, address: 1 } as const;
    type Candidate = Pick<Site, 'address' | 'title' | 'text' | 'authorId'>;

    const [total, headingHits] = await Promise.all([
      this.sites.countDocuments({ $or: [...inHeading, { text: contains }] }),
      // Their snippet is the start of the text, so only that much is read.
      this.sites.aggregate<Candidate>([
        { $match: { $or: inHeading } },
        { $sort: order },
        { $limit: MAX_SUGGEST_CANDIDATES },
        {
          $project: {
            address: 1,
            title: 1,
            authorId: 1,
            text: { $substrCP: ['$text', 0, LITERAL_SNIPPET_LENGTH * 2] },
          },
        },
      ]),
    ]);
    // A text only match ranks below every other, so those are read only to
    // fill the places left, already in their final order.
    const places = input.limit - headingHits.length;
    const textHits =
      places > 0
        ? await this.sites
            .find(
              { text: contains, $nor: inHeading },
              { address: 1, title: 1, authorId: 1, text: 1 },
            )
            .sort(order)
            .limit(places)
            .lean<Candidate[]>()
        : [];

    const ranked = [
      ...headingHits.map((site) => ({
        site,
        tier: suggestTier(site.title, site.address, query),
      })),
      ...textHits.map((site) => ({ site, tier: TEXT_ONLY_TIER })),
    ]
      .sort(
        (a, b) =>
          a.tier - b.tier ||
          compare(a.site.title, b.site.title) ||
          compare(a.site.address, b.site.address),
      )
      .slice(0, input.limit);

    const names = await this.people.namesById(
      ranked.map(({ site }) => site.authorId),
    );
    return {
      query,
      results: ranked.map(({ site, tier }) => ({
        address: site.address,
        title: site.title,
        author: {
          id: String(site.authorId),
          name: names.get(String(site.authorId)) ?? '',
        },
        matchedIn: TIER_FIELDS[tier],
        snippet: buildLiteralSnippet(site.text, query, tier !== TEXT_ONLY_TIER),
      })),
      total,
    };
  }
}

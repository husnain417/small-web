import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { z } from 'zod';
import { querySchema } from '../common/query.js';
import { Site } from '../sites/site.schema.js';
import { buildSnippet, queryTerms, SnippetSegment } from './snippet.js';

export const MAX_QUERY_LENGTH = 200;
export const MAX_RESULTS = 20;

export const searchSchema = querySchema({
  q: z.string().max(MAX_QUERY_LENGTH).default(''),
});
export type SearchInput = z.infer<typeof searchSchema>;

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
  constructor(@InjectModel(Site.name) private readonly sites: Model<Site>) {}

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
}

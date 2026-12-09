import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { z } from 'zod';
import {
  ADDRESS_MAX_RAW_LENGTH,
  isValidAddress,
  normalizeAddress,
} from '../common/address.js';
import { ApiError } from '../common/api-error.js';
import { htmlToText } from '../common/html-text.js';
import { objectIdSchema } from '../common/object-id.js';
import { sanitizeSiteHtml } from '../common/sanitize-html.js';
import { PeopleService, PersonRef } from '../people/people.service.js';
import { Site } from './site.schema.js';

export const MAX_TITLE_LENGTH = 200;
/** Size of the submitted HTML in UTF-8 bytes. */
export const MAX_HTML_BYTES = 200 * 1024;

/**
 * A character that shows as something: not a space, not a control or format
 * character (zero width and the like), not a combining mark on its own, and
 * not one of the letters and symbols that render blank (Hangul fillers, the
 * empty Braille pattern).
 */
const VISIBLE = /[^\p{Z}\p{C}\p{M}\u115F\u1160\u3164\uFFA0\u2800]/u;

/** Tabs and line breaks become spaces; other control characters go. */
function cleanTitle(title: string): string {
  return title
    .replace(/[\t\n\r]+/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .trim();
}

export const publishSiteSchema = z.object({
  // Any string: its length and shape are judged in `publish`.
  address: z.string(),
  title: z
    .string()
    .transform(cleanTitle)
    .pipe(
      z
        .string()
        .max(MAX_TITLE_LENGTH)
        .regex(VISIBLE, 'must have at least one visible character'),
    ),
  html: z
    .string()
    .refine((html) => html.trim() !== '', 'must not be empty')
    .refine(
      (html) => Buffer.byteLength(html, 'utf8') <= MAX_HTML_BYTES,
      'must be at most 200 KB',
    ),
  authorId: objectIdSchema,
});
export type PublishSiteInput = z.infer<typeof publishSiteSchema>;

export interface SiteSummary {
  address: string;
  title: string;
  author: PersonRef;
  publishedAt: Date;
}

export interface SitePage extends SiteSummary {
  html: string;
}

@Injectable()
export class SitesService {
  constructor(
    @InjectModel(Site.name) private readonly sites: Model<Site>,
    private readonly people: PeopleService,
  ) {}

  async list(): Promise<SiteSummary[]> {
    const sites = await this.sites
      .find({}, { address: 1, title: 1, authorId: 1, publishedAt: 1 })
      .sort({ publishedAt: -1, address: 1 })
      .lean();
    const names = await this.people.namesById(
      sites.map((site) => site.authorId),
    );
    return sites.map((site) => ({
      address: site.address,
      title: site.title,
      author: {
        id: String(site.authorId),
        name: names.get(String(site.authorId)) ?? '',
      },
      publishedAt: site.publishedAt,
    }));
  }

  /** A malformed address gets the same 404 as an unknown one. */
  async get(rawAddress: string): Promise<SitePage> {
    const address = normalizeAddress(
      rawAddress.slice(0, ADDRESS_MAX_RAW_LENGTH),
    );
    const site = isValidAddress(address)
      ? await this.sites.findOne({ address }).lean()
      : null;
    if (!site) {
      throw new ApiError(
        404,
        'no_such_address',
        `There is nothing at ${address}.`,
        { address },
      );
    }
    const names = await this.people.namesById([site.authorId]);
    return {
      address: site.address,
      title: site.title,
      html: site.html,
      author: {
        id: String(site.authorId),
        name: names.get(String(site.authorId)) ?? '',
      },
      publishedAt: site.publishedAt,
    };
  }

  async publish(input: PublishSiteInput): Promise<SitePage> {
    // Too long is refused before any work is spent on normalising it.
    const address =
      input.address.length <= ADDRESS_MAX_RAW_LENGTH
        ? normalizeAddress(input.address)
        : null;
    if (address === null || !isValidAddress(address)) {
      throw new ApiError(
        400,
        'invalid_address',
        'That is not a valid address.',
      );
    }
    const author = await this.people.require(input.authorId);
    const html = sanitizeSiteHtml(input.html);
    if (html.trim() === '') {
      throw new ApiError(
        400,
        'empty_page',
        'Nothing is left of the page after unsafe HTML is removed.',
      );
    }
    try {
      const site = await this.sites.create({
        address,
        title: input.title,
        html,
        text: htmlToText(html),
        authorId: author.id,
        publishedAt: new Date(),
      });
      return {
        address: site.address,
        title: site.title,
        html: site.html,
        author,
        publishedAt: site.publishedAt,
      };
    } catch (error) {
      // The unique index on `address` decides who wins a simultaneous publish.
      if ((error as { code?: number }).code === 11000) {
        throw new ApiError(
          409,
          'address_taken',
          `${address} is already taken.`,
        );
      }
      throw error;
    }
  }

  /** Titles of the sites that exist at these addresses, in one query. */
  async titlesByAddress(addresses: string[]): Promise<Map<string, string>> {
    const sites = await this.sites
      .find({ address: { $in: addresses } }, { address: 1, title: 1 })
      .lean();
    return new Map(sites.map((site) => [site.address, site.title]));
  }
}

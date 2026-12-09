import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  ADDRESS_MAX_LENGTH,
  ADDRESS_MAX_RAW_LENGTH,
  normalizeAddress,
} from '../common/address.js';
import { objectIdSchema } from '../common/object-id.js';
import { querySchema } from '../common/query.js';
import { PeopleService } from '../people/people.service.js';
import { SitesService } from '../sites/sites.service.js';
import {
  afterCursorFilter,
  decodeVisitCursor,
  encodeVisitCursor,
} from './visit-cursor.js';
import { Visit, VISIT_VIA, VisitVia } from './visit.schema.js';

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export const QUERY_MAX_LENGTH = 200;

// Normalised first, then measured, the same order as publishing. Any shape
// is recorded: history shows what was typed.
const visitAddressSchema = z
  .string()
  .max(ADDRESS_MAX_RAW_LENGTH)
  .transform(normalizeAddress)
  .pipe(z.string().min(1).max(ADDRESS_MAX_LENGTH));

export const recordVisitSchema = z
  .object({
    personId: objectIdSchema,
    address: visitAddressSchema,
    via: z.enum(VISIT_VIA),
    /** The page the person was on before. Same rule as `address`. */
    from: visitAddressSchema.optional(),
    /** The words searched. Plain data: stored as typed, never interpreted. */
    query: z.string().trim().min(1).max(QUERY_MAX_LENGTH).optional(),
  })
  .refine((input) => input.query === undefined || input.via === 'search', {
    path: ['query'],
    message: 'is only allowed when via is search',
  });
export type RecordVisitInput = z.infer<typeof recordVisitSchema>;

export const listVisitsSchema = querySchema({
  personId: objectIdSchema,
  cursor: z.string().min(1).max(200).optional(),
  // Plain digits only: not `1e1`, `0x10`, `+5` or ` 5 `.
  limit: z
    .string()
    .regex(/^[0-9]+$/, 'must be a whole number in plain digits')
    .transform(Number)
    .pipe(z.number().min(1).max(MAX_PAGE_SIZE))
    .default(DEFAULT_PAGE_SIZE),
});
export type ListVisitsInput = z.infer<typeof listVisitsSchema>;

export interface RecordedVisit {
  id: string;
  personId: string;
  address: string;
  at: Date;
  via: VisitVia;
  /** The page they were on before, or null when it was not recorded. */
  from: string | null;
  /** The words searched, or null. Only ever set when `via` is `search`. */
  query: string | null;
}

export interface HistoryItem {
  id: string;
  address: string;
  at: Date;
  via: VisitVia;
  from: string | null;
  query: string | null;
  /** Title of the site at the address now, or null when there is none. */
  title: string | null;
  exists: boolean;
}

export interface HistoryPage {
  items: HistoryItem[];
  nextCursor: string | null;
}

@Injectable()
export class VisitsService {
  constructor(
    @InjectModel(Visit.name) private readonly visits: Model<Visit>,
    private readonly people: PeopleService,
    private readonly sites: SitesService,
  ) {}

  async record(input: RecordVisitInput): Promise<RecordedVisit> {
    const person = await this.people.require(input.personId);
    const visit = await this.visits.create({
      personId: person.id,
      address: input.address,
      at: new Date(),
      via: input.via,
      from: input.from,
      query: input.query,
    });
    return {
      id: String(visit._id),
      personId: person.id,
      address: visit.address,
      at: visit.at,
      via: visit.via,
      from: visit.from ?? null,
      query: visit.query ?? null,
    };
  }

  /**
   * One page of a person's history, newest first. The page starts strictly
   * after the cursor in `(at, _id)` order, so visits recorded while someone
   * pages (always newer) never shift what comes next.
   */
  async list(input: ListVisitsInput): Promise<HistoryPage> {
    const after = input.cursor ? decodeVisitCursor(input.cursor) : null;
    const person = await this.people.require(input.personId);
    const personId = new Types.ObjectId(person.id);

    const found = await this.visits
      .find(after ? afterCursorFilter(personId, after) : { personId })
      .sort({ at: -1, _id: -1 })
      // One extra tells whether another page follows.
      .limit(input.limit + 1)
      .lean();
    const page = found.slice(0, input.limit);
    const last = page.at(-1);

    const titles = await this.sites.titlesByAddress([
      ...new Set(page.map((visit) => visit.address)),
    ]);
    return {
      items: page.map((visit) => ({
        id: String(visit._id),
        address: visit.address,
        at: visit.at,
        via: visit.via,
        from: visit.from ?? null,
        query: visit.query ?? null,
        title: titles.get(visit.address) ?? null,
        exists: titles.has(visit.address),
      })),
      nextCursor:
        last && found.length > input.limit
          ? encodeVisitCursor({ at: last.at, id: last._id })
          : null,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { isValidAddress, normalizeAddress } from '../common/address.js';
import { htmlToText } from '../common/html-text.js';
import { sanitizeSiteHtml } from '../common/sanitize-html.js';
import { Person } from '../people/person.schema.js';
import { Site } from '../sites/site.schema.js';
import { Visit } from '../visits/visit.schema.js';
import {
  SEED_BASE_TIME,
  SEED_PEOPLE,
  SEED_SITES,
  SEED_VISITS,
} from './seed-data.js';

export interface SeedCounts {
  people: number;
  sites: number;
  visits: number;
}

/**
 * `run` upserts the seed content. Safe to run again: people and sites are
 * keyed on their natural key, visits on a fixed `_id`, and nothing is deleted.
 * `reset` empties the three collections first, so only the seed is left.
 */
@Injectable()
export class SeedService {
  constructor(
    @InjectModel(Person.name) private readonly people: Model<Person>,
    @InjectModel(Site.name) private readonly sites: Model<Site>,
    @InjectModel(Visit.name) private readonly visits: Model<Visit>,
  ) {}

  /**
   * Deletes every person, site and visit in this database, then seeds.
   * Indexes stay. Refused in production, where the data is not ours to drop.
   */
  async reset(): Promise<{ removed: SeedCounts; written: SeedCounts }> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Refusing to reset the database when NODE_ENV=production',
      );
    }
    const [people, sites, visits] = await Promise.all([
      this.people.deleteMany({}),
      this.sites.deleteMany({}),
      this.visits.deleteMany({}),
    ]);
    return {
      removed: {
        people: people.deletedCount,
        sites: sites.deletedCount,
        visits: visits.deletedCount,
      },
      written: await this.run(),
    };
  }

  async run(): Promise<SeedCounts> {
    await this.people.bulkWrite(
      SEED_PEOPLE.map((person) => ({
        updateOne: {
          filter: { name: person.name },
          update: { $setOnInsert: { _id: new Types.ObjectId(person.id) } },
          upsert: true,
        },
      })),
    );
    // Read the ids back: a person with a seed name may already exist.
    const stored = await this.people
      .find({ name: { $in: SEED_PEOPLE.map((person) => person.name) } })
      .lean();
    const personIds = new Map(
      stored.map((person) => [person.name, person._id]),
    );
    const personId = (name: string): Types.ObjectId => {
      const id = personIds.get(name);
      if (!id) throw new Error(`Seed refers to unknown person "${name}"`);
      return id;
    };

    await this.sites.bulkWrite(
      SEED_SITES.map((site) => {
        const address = normalizeAddress(site.address);
        if (!isValidAddress(address)) {
          throw new Error(`Seed site has an invalid address "${site.address}"`);
        }
        const html = sanitizeSiteHtml(site.html);
        return {
          updateOne: {
            filter: { address },
            update: {
              $set: {
                title: site.title,
                html,
                text: htmlToText(html),
                authorId: personId(site.author),
                publishedAt: new Date(
                  SEED_BASE_TIME - site.publishedDaysBefore * 86_400_000,
                ),
              },
              $setOnInsert: { _id: new Types.ObjectId(site.id) },
            },
            upsert: true,
          },
        };
      }),
    );

    await this.visits.bulkWrite(
      SEED_VISITS.map((visit) => {
        const optional = {
          from: visit.from === undefined ? null : normalizeAddress(visit.from),
          query: visit.query ?? null,
        };
        const present = Object.entries(optional).filter(
          ([, value]) => value !== null,
        );
        const absent = Object.entries(optional).filter(
          ([, value]) => value === null,
        );
        return {
          updateOne: {
            filter: { _id: new Types.ObjectId(visit.id) },
            update: {
              $set: {
                personId: personId(visit.person),
                address: normalizeAddress(visit.address),
                at: new Date(SEED_BASE_TIME + visit.atSeconds * 1000),
                via: visit.via,
                ...Object.fromEntries(present),
              },
              // A seeded visit has exactly the seed's fields, so a `from` or
              // `query` it should not have is removed on a re-run.
              ...(absent.length > 0
                ? {
                    $unset: Object.fromEntries(
                      absent.map(([key]) => [key, '']),
                    ),
                  }
                : {}),
            },
            upsert: true,
          },
        };
      }),
    );

    return {
      people: SEED_PEOPLE.length,
      sites: SEED_SITES.length,
      visits: SEED_VISITS.length,
    };
  }
}

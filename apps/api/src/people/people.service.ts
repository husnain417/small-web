import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ApiError } from '../common/api-error.js';
import { Person } from './person.schema.js';

export interface PersonRef {
  id: string;
  name: string;
}

export interface PersonSummary extends PersonRef {
  /** Above zero means this person is an author. */
  siteCount: number;
}

@Injectable()
export class PeopleService {
  constructor(
    @InjectModel(Person.name) private readonly people: Model<Person>,
  ) {}

  async list(): Promise<PersonSummary[]> {
    const rows = await this.people
      .aggregate<{ _id: Types.ObjectId; name: string; siteCount: number }>([
        {
          $lookup: {
            from: 'sites',
            localField: '_id',
            foreignField: 'authorId',
            pipeline: [{ $project: { _id: 1 } }],
            as: 'sites',
          },
        },
        { $project: { name: 1, siteCount: { $size: '$sites' } } },
        { $sort: { name: 1, _id: 1 } },
      ])
      // Case insensitive, so "Zoe" does not sort before "adam".
      .collation({ locale: 'en', strength: 2 });
    return rows.map((row) => ({
      id: String(row._id),
      name: row.name,
      siteCount: row.siteCount,
    }));
  }

  /** The person with this id, or a 400: every caller got the id as input. */
  async require(id: string): Promise<PersonRef> {
    const person = await this.people.findById(id).lean();
    if (!person) {
      throw new ApiError(400, 'no_such_person', `No person has the id ${id}.`);
    }
    return { id: String(person._id), name: person.name };
  }

  /** Names of the people with these ids, keyed by id. */
  async namesById(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const found = await this.people.find({ _id: { $in: ids } }).lean();
    return new Map(found.map((person) => [String(person._id), person.name]));
  }
}

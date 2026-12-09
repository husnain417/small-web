import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { Person } from '../people/person.schema.js';

@Schema({ collection: 'sites', versionKey: false })
export class Site {
  /** Normalised with `normalizeAddress`. */
  @Prop({ type: String, required: true, unique: true })
  address: string;

  @Prop({ type: String, required: true })
  title: string;

  /** Sanitised with `sanitizeSiteHtml`. */
  @Prop({ type: String, required: true })
  html: string;

  /** Plain text of `html` from `htmlToText`, for search. */
  @Prop({ type: String, default: '' })
  text: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Person.name,
    required: true,
  })
  authorId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  publishedAt: Date;

  /** Set each time the author replaces the page. Absent until then. */
  @Prop({ type: Date })
  updatedAt?: Date;
}

export type SiteDocument = HydratedDocument<Site>;
export const SiteSchema = SchemaFactory.createForClass(Site);

SiteSchema.index(
  { title: 'text', text: 'text' },
  { weights: { title: 5, text: 1 }, name: 'title_text_search' },
);

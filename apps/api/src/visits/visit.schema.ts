import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { Person } from '../people/person.schema.js';

/** How a person arrived at an address. */
export const VISIT_VIA = [
  'typed',
  'link',
  'search',
  'history',
  'back_forward',
] as const;
export type VisitVia = (typeof VISIT_VIA)[number];

@Schema({ collection: 'visits', versionKey: false })
export class Visit {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Person.name,
    required: true,
  })
  personId: Types.ObjectId;

  /** Normalised address string. It may name a site that never existed. */
  @Prop({ type: String, required: true })
  address: string;

  @Prop({ type: Date, required: true })
  at: Date;

  @Prop({ type: String, required: true, enum: VISIT_VIA })
  via: VisitVia;

  /** Normalised address of the page they were on before. It may not exist. */
  @Prop({ type: String })
  from?: string;

  /** The words searched, as typed apart from trimming. Only with `search`. */
  @Prop({ type: String })
  query?: string;
}

export type VisitDocument = HydratedDocument<Visit>;
export const VisitSchema = SchemaFactory.createForClass(Visit);

VisitSchema.index({ personId: 1, at: -1, _id: -1 });

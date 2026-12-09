import { z } from 'zod';

/**
 * Schema for a query string. Strict on every endpoint: a parameter the
 * endpoint does not know (`?Q=tide`, `limit[]=5`) is a 400, not ignored.
 */
export const querySchema = z.strictObject;

/** For endpoints that take no parameters at all. */
export const noQuerySchema = querySchema({});

/**
 * A `limit` from 1 to `max`, `fallback` when left out. Plain digits only:
 * not `1e1`, `0x10`, `+5` or ` 5 `.
 */
export const limitSchema = (max: number, fallback: number) =>
  z
    .string()
    .regex(/^[0-9]+$/, 'must be a whole number in plain digits')
    .transform(Number)
    .pipe(z.number().min(1).max(max))
    .default(fallback);

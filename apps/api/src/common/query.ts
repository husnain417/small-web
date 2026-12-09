import { z } from 'zod';

/**
 * Schema for a query string. Strict on every endpoint: a parameter the
 * endpoint does not know (`?Q=tide`, `limit[]=5`) is a 400, not ignored.
 */
export const querySchema = z.strictObject;

/** For endpoints that take no parameters at all. */
export const noQuerySchema = querySchema({});

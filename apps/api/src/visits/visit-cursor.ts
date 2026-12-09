import { Types } from 'mongoose';
import { ApiError } from '../common/api-error.js';

/** Where a history page ended: the sort key of its last visit. */
export interface VisitCursor {
  at: Date;
  id: Types.ObjectId;
}

const CURSOR_PATTERN = /^(\d{1,15})_([0-9a-f]{24})$/;

/** Opaque to clients: base64url of `<at in ms>_<visit id>`. */
export function encodeVisitCursor(cursor: VisitCursor): string {
  return Buffer.from(
    `${cursor.at.getTime()}_${cursor.id.toHexString()}`,
  ).toString('base64url');
}

/** Throws a 400 for anything `encodeVisitCursor` did not produce. */
export function decodeVisitCursor(value: string): VisitCursor {
  const match = CURSOR_PATTERN.exec(
    Buffer.from(value, 'base64url').toString('utf8'),
  );
  const cursor = match && {
    at: new Date(Number(match[1])),
    id: new Types.ObjectId(match[2]),
  };
  // Decoding is lenient (it skips junk), so only the exact string that
  // `encodeVisitCursor` would produce is accepted.
  if (!cursor || encodeVisitCursor(cursor) !== value) {
    throw new ApiError(400, 'invalid_cursor', 'The cursor is not valid.');
  }
  return cursor;
}

/**
 * Filter for a person's visits that come strictly after the cursor, newest
 * first. The bound on `at` keeps it one ordered range of the
 * `{ personId, at, _id }` index; the `$or` then only drops the visits at the
 * cursor's own instant that were already served.
 */
export function afterCursorFilter(
  personId: Types.ObjectId,
  cursor: VisitCursor,
) {
  return {
    personId,
    at: { $lte: cursor.at },
    $or: [{ at: { $lt: cursor.at } }, { _id: { $lt: cursor.id } }],
  };
}

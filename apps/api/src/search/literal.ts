/**
 * `literal` as a regular expression source that matches exactly those
 * characters and nothing else. Every character with a meaning in a pattern is
 * escaped, so text from a user can never add syntax (no wildcards, groups,
 * repeats or anchors, and so no slow patterns). The result means the same to
 * JavaScript (with the `u` flag) and to MongoDB's `$regex` (PCRE).
 */
export function escapeRegex(literal: string): string {
  return (
    literal
      .replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
      // MongoDB cannot store a null byte in a pattern: write it as an escape.
      .replaceAll('\0', '\\x00')
  );
}

/** Finds `literal` itself in a text, in any case. */
export function literalRegExp(literal: string, flags = ''): RegExp {
  return new RegExp(escapeRegex(literal), `iu${flags}`);
}

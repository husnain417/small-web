/**
 * Addresses are hostname-like strings such as `tidepool.zz`.
 *
 * A normalised address is valid when:
 * - it is 1 to 253 characters long in total;
 * - it has at least two labels separated by single dots;
 * - each label is 1 to 63 characters of a-z, 0-9 or hyphen,
 *   and does not start or end with a hyphen.
 *
 * There is no scheme, port, path, query or fragment.
 */
export const ADDRESS_MAX_LENGTH = 253;

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const ADDRESS_PATTERN = new RegExp(`^${LABEL}(?:\\.${LABEL})+$`);

/**
 * Longest raw input worth normalising. Far above any real address written
 * with a scheme and slashes; callers refuse anything longer without reading it.
 */
export const ADDRESS_MAX_RAW_LENGTH = 2048;

const SPACE = /\s/;
const SCHEME_REST = /[a-z0-9+.-]/;

/**
 * Trim, lowercase, drop one leading scheme (`http://`, `https://`, ...) and
 * trailing slashes, repeated until nothing changes, so normalising twice gives
 * the same result as once. Two schemes in a row are left as typed: that is
 * not an address, and guessing which part was meant is not our job. The
 * result is not guaranteed valid: check it with `isValidAddress`.
 *
 * Runs in linear time: it only moves a start and an end index inwards, and
 * remembers where each scheme-like run of characters ends.
 */
export function normalizeAddress(input: string): string {
  const text = input.toLowerCase();
  let start = 0;
  let end = text.length;

  // Index just past the `scheme://` that starts at `from`, or -1.
  const runEnds = new Map<number, number>();
  const schemeEnd = (from: number): number => {
    let run = runEnds.get(from);
    if (run === undefined) {
      run = from;
      if (run < text.length && text[run] >= 'a' && text[run] <= 'z') {
        run++;
        while (run < text.length && SCHEME_REST.test(text[run])) run++;
      }
      runEnds.set(from, run);
    }
    return run > from && run + 3 <= end && text.startsWith('://', run)
      ? run + 3
      : -1;
  };

  for (let changed = true; changed;) {
    changed = false;
    while (start < end && SPACE.test(text[start])) start++;
    while (end > start && SPACE.test(text[end - 1])) end--;
    const afterScheme = schemeEnd(start);
    if (afterScheme !== -1 && schemeEnd(afterScheme) === -1) {
      start = afterScheme;
      changed = true;
    }
    while (end > start && text[end - 1] === '/') {
      end--;
      changed = true;
    }
  }
  return text.slice(start, end);
}

/** True when `address` (already normalised) has the shape described above. */
export function isValidAddress(address: string): boolean {
  return address.length <= ADDRESS_MAX_LENGTH && ADDRESS_PATTERN.test(address);
}

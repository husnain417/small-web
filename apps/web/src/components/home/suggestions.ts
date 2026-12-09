/**
 * What the Home field offers while the person types. Worked out in the browser
 * from the list of sites fetched once with the page: no request per keystroke.
 */
import type { SiteSummary } from "@/lib/api";

export const MAX_PAGE_SUGGESTIONS = 3;

export type Suggestion =
  /** Open what was typed as an address. `exists` says whether a page is known to live there. */
  | { kind: "address"; id: string; address: string; exists: boolean }
  /** A page whose title or address contains what was typed. */
  | { kind: "page"; id: string; site: SiteSummary }
  /** Search every page for what was typed. Always the last row. */
  | { kind: "search"; id: string; query: string };

export interface Suggestions {
  options: Suggestion[];
  /** The row highlighted before any arrow key: the address row for an address, else the search row. */
  defaultIndex: number;
  /** How many pages match in all; at most `MAX_PAGE_SUGGESTIONS` of them are listed. */
  matchCount: number;
}

/** A dot and no spaces: `tidepool.zz`, `http://tidepool.zz/`. Not a check of the address rules. */
export function looksLikeAddress(text: string): boolean {
  const typed = text.trim();
  return typed.includes(".") && !/\s/.test(typed);
}

/** Nothing typed gives no rows at all. */
export function buildSuggestions(text: string, sites: SiteSummary[]): Suggestions {
  const typed = text.trim();
  if (typed === "") return { options: [], defaultIndex: -1, matchCount: 0 };
  const needle = typed.toLowerCase();
  const options: Suggestion[] = [];

  const isAddress = looksLikeAddress(typed);
  if (isAddress) {
    options.push({
      kind: "address",
      id: "address",
      address: typed,
      // The server normalises addresses; here it is only told apart by case.
      exists: sites.some((site) => site.address === needle),
    });
  }

  const matches = sites.filter(
    (site) => site.title.toLowerCase().includes(needle) || site.address.toLowerCase().includes(needle),
  );
  for (const site of matches.slice(0, MAX_PAGE_SUGGESTIONS)) {
    options.push({ kind: "page", id: `page-${site.address}`, site });
  }

  options.push({ kind: "search", id: "search", query: typed });
  return { options, defaultIndex: isAddress ? 0 : options.length - 1, matchCount: matches.length };
}

/** `text` cut around the first place `needle` appears, ignoring case: [before, match, after]. */
export function splitMatch(text: string, needle: string): [string, string, string] {
  const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return [text, "", ""];
  return [text.slice(0, at), text.slice(at, at + needle.length), text.slice(at + needle.length)];
}

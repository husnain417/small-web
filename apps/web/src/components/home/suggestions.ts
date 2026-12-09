/**
 * What the Home field offers while the person types. The address row, the
 * search row and the title or address matches are worked out in the browser
 * from the list of sites fetched once with the page. When Search has answered
 * for the text (see `HomeField`), its best results take the place of those
 * matches, each with its snippet.
 */
import type { SearchResult, SiteSummary, SnippetSegment } from "@/lib/api";

export const MAX_PAGE_SUGGESTIONS = 3;

export type PageSite = Pick<SiteSummary, "address" | "title"> & Partial<Pick<SiteSummary, "author">>;

export type Suggestion =
  /** Open what was typed as an address. `exists` says whether a page is known to live there. */
  | { kind: "address"; id: string; address: string; exists: boolean }
  /**
   * A page. Without a `snippet` its title or address contains what was typed; with
   * one it is a search result, and the author is known only if the page is in the list of sites.
   */
  | { kind: "page"; id: string; site: PageSite; snippet?: SnippetSegment[] }
  /** Search every page for what was typed. Always the last row. */
  | { kind: "search"; id: string; query: string };

export interface Suggestions {
  options: Suggestion[];
  /** The row highlighted before any arrow key: the address row for an address, else the search row. */
  defaultIndex: number;
  /** How many pages match in all; at most `MAX_PAGE_SUGGESTIONS` of them are listed. */
  matchCount: number;
  /** Where the page rows come from: what Search found (`word`), or the letters of titles and addresses. */
  matchedBy: "word" | "letters";
}

/** A dot and no spaces: `tidepool.zz`, `http://tidepool.zz/`. Not a check of the address rules. */
export function looksLikeAddress(text: string): boolean {
  const typed = text.trim();
  return typed.includes(".") && !/\s/.test(typed);
}

/**
 * Nothing typed gives no rows at all. `found` is what Search returned, best
 * first; without it, or when it is empty, the page rows are the title and
 * address matches.
 */
export function buildSuggestions(text: string, sites: SiteSummary[], found: SearchResult[] = []): Suggestions {
  const typed = text.trim();
  if (typed === "") return { options: [], defaultIndex: -1, matchCount: 0, matchedBy: "letters" };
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

  let matchCount: number;
  if (found.length > 0) {
    for (const result of found.slice(0, MAX_PAGE_SUGGESTIONS)) {
      // A search result has no author: the name comes from the list of sites.
      const site = sites.find((known) => known.address === result.address) ?? { address: result.address, title: result.title };
      options.push({ kind: "page", id: `page-${result.address}`, site, snippet: result.snippet });
    }
    matchCount = found.length;
  } else {
    const matches = sites.filter(
      (site) => site.title.toLowerCase().includes(needle) || site.address.toLowerCase().includes(needle),
    );
    for (const site of matches.slice(0, MAX_PAGE_SUGGESTIONS)) {
      options.push({ kind: "page", id: `page-${site.address}`, site });
    }
    matchCount = matches.length;
  }

  options.push({ kind: "search", id: "search", query: typed });
  return {
    options,
    defaultIndex: isAddress ? 0 : options.length - 1,
    matchCount,
    matchedBy: found.length > 0 ? "word" : "letters",
  };
}

/** `text` cut around the first place `needle` appears, ignoring case: [before, match, after]. */
export function splitMatch(text: string, needle: string): [string, string, string] {
  const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return [text, "", ""];
  return [text.slice(0, at), text.slice(at, at + needle.length), text.slice(at + needle.length)];
}

/**
 * What the one field shows and offers, as plain data. The field itself is
 * `Omnibox`; nothing here touches the page.
 */
import type { SiteSummary, SuggestResponse, SuggestResult } from "@/lib/api";
import { decodeSegment } from "@/lib/trail/model";

/** How many pages one list asks `GET /suggest` for. */
export const SUGGEST_LIMIT = 6;

export type Row =
  /** Open what was typed as an address. `exists` says whether a page is known to live there. */
  | { kind: "address"; id: string; address: string; exists: boolean }
  /** A page that contains the typed letters. `letters` are the ones it was found by, for the marks. */
  | { kind: "page"; id: string; page: SuggestResult; letters: string }
  /** Search every page for what was typed. Always the last row. */
  | { kind: "search"; id: string; query: string };

export interface Rows {
  rows: Row[];
  /** The row highlighted before any arrow key, and what Enter follows. -1 when there are no rows. */
  defaultIndex: number;
  /** How many pages contain the letters in all; the page rows can be fewer. */
  total: number;
}

/** A dot and no whitespace: `tidepool.zz`, `http://tidepool.zz/`. Not a check of the address rules. */
export function looksLikeAddress(text: string): boolean {
  const typed = text.trim();
  return typed.includes(".") && !/\s/.test(typed);
}

/**
 * The rows for a text, in order: the address row when the text looks like an
 * address, the pages of the last answer from `/suggest`, and the search row.
 * Nothing typed gives no rows.
 *
 * `answer` may be for an earlier text: its pages stay listed until the next
 * answer arrives. `sites` is a list of every site, when the screen has one.
 *
 * The default row is the address row for an address, otherwise the first page
 * when the answer is for exactly this text, otherwise the search row. Pages
 * still listed from an earlier text are never the default, so Enter cannot
 * open a page found for other letters.
 */
export function buildRows(text: string, answer: SuggestResponse | null, sites: SiteSummary[] = []): Rows {
  const typed = text.trim();
  if (typed === "") return { rows: [], defaultIndex: -1, total: 0 };
  const rows: Row[] = [];
  const pages = answer?.results ?? [];

  const isAddress = looksLikeAddress(typed);
  if (isAddress) {
    // The server normalises addresses; here it is only told apart by case.
    const wanted = typed.toLowerCase();
    const exists = [...sites, ...pages].some((site) => site.address === wanted);
    rows.push({ kind: "address", id: "address", address: typed, exists });
  }
  for (const page of pages) {
    rows.push({ kind: "page", id: `page-${page.address}`, page, letters: answer!.query });
  }
  rows.push({ kind: "search", id: "search", query: typed });

  const current = answer !== null && answer.query.toLowerCase() === typed.toLowerCase();
  const firstPage = rows.findIndex((row) => row.kind === "page");
  return {
    rows,
    defaultIndex: isAddress ? 0 : current && firstPage >= 0 ? firstPage : rows.length - 1,
    total: answer?.total ?? 0,
  };
}

/** What Enter does with the list closed: an address is gone to, anything else is searched for. */
export function plainRow(text: string): Row | null {
  const typed = text.trim();
  if (typed === "") return null;
  return looksLikeAddress(typed)
    ? { kind: "address", id: "address", address: typed, exists: false }
    : { kind: "search", id: "search", query: typed };
}

/** "3 of 5 pages contain these letters". */
export function pagesLine(shown: number, total: number): string {
  return `${shown} of ${total} ${total === 1 ? "page contains" : "pages contain"} these letters`;
}

/** What the field shows when nobody is typing in it, and whether that is a page's address. */
export interface Rest {
  value: string;
  kind: "address" | "query" | "empty";
}

/**
 * An author page or Nowhere shows its address (the URL's, which the server has
 * normalised), Search shows the words searched, every other screen nothing.
 */
export function restValue(pathname: string, q: string | null): Rest {
  if (pathname.startsWith("/b/")) return { value: decodeSegment(pathname.slice(3)), kind: "address" };
  if (pathname === "/search" && q !== null && q.trim() !== "") return { value: q.trim(), kind: "query" };
  return { value: "", kind: "empty" };
}

/** `text` cut around the first place `needle` appears, ignoring case: [before, match, after]. */
export function splitMatch(text: string, needle: string): [string, string, string] {
  const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return [text, "", ""];
  return [text.slice(0, at), text.slice(at, at + needle.length), text.slice(at + needle.length)];
}

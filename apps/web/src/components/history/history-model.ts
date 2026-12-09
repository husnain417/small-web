/** History as plain data: filtering, grouping by day and the wording of an arrival. Pure, unit tested. */
import type { HistoryItem, VisitVia } from "@/lib/api";
import { dayKey, dayLabel } from "@/lib/format";

export type ViaFilter = "all" | VisitVia;

/** The "Arrived by" chips, in the order they are shown. */
export const VIA_CHIPS: { value: ViaFilter; name: string }[] = [
  { value: "all", name: "All" },
  { value: "typed", name: "Typed" },
  { value: "link", name: "Link" },
  { value: "search", name: "Search" },
  { value: "history", name: "History" },
  { value: "back_forward", name: "Back and Forward" },
];

/** The word in the "Arrived by" column. A recorded return does not say which way, so it is not "Back". */
export const ARRIVED_WORD: Record<VisitVia, string> = {
  typed: "Typed",
  link: "Link",
  search: "Search",
  history: "History",
  back_forward: "Returned",
};

export const NOT_FOUND_TITLE = "Nothing at this address";

/** What a row is called: the page's title now, or that nothing is there. */
export function rowTitle(item: HistoryItem): string {
  return item.exists ? (item.title ?? item.address) : NOT_FOUND_TITLE;
}

/** The detail after the word: where from, what was searched. Recorded text, shown as text. */
export function arrivalDetail(item: Pick<HistoryItem, "via" | "from" | "query">): string {
  switch (item.via) {
    case "link":
      return item.from ? `from ${item.from}` : "followed a link";
    case "search":
      return item.query ? `searched ${item.query}` : "from a search";
    case "history":
      return "reopened from history";
    case "back_forward":
      return item.from ? `came back from ${item.from}` : "came back";
    case "typed":
      return "in the address bar";
  }
}

/** The rows whose title or address contains `text` (any case) and that arrived the chosen way. */
export function filterVisits(items: HistoryItem[], text: string, via: ViaFilter): HistoryItem[] {
  const needle = text.trim().toLowerCase();
  return items.filter(
    (item) =>
      (via === "all" || item.via === via) &&
      (needle === "" || item.address.toLowerCase().includes(needle) || rowTitle(item).toLowerCase().includes(needle)),
  );
}

/**
 * The list a person left, brought up to date with the newest page of their
 * history. Visits made since go on top, and rows in both take what the server
 * says now (a title, whether a page is there). Null when the two do not meet:
 * more happened than one page holds, and the list has to start again from it.
 */
export function withLatest(kept: HistoryItem[], latest: HistoryItem[]): HistoryItem[] | null {
  const now = new Map(latest.map((item) => [item.id, item]));
  const known = new Set(kept.map((item) => item.id));
  const added = latest.filter((item) => !known.has(item.id));
  if (added.length === latest.length && latest.length > 0) return null;
  return [...added, ...kept.map((item) => now.get(item.id) ?? item)];
}

/** Rows put back where they belong after a removal was undone or refused: newest first, each once. */
export function putBack(items: HistoryItem[], back: HistoryItem[]): HistoryItem[] {
  const known = new Set(items.map((item) => item.id));
  const all = [...items, ...back.filter((item) => !known.has(item.id))];
  // ISO times sort as text. The sort is stable, so rows of the same instant keep their order.
  return all.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

export interface DayGroup {
  /** "2026-12-09": also the group's anchor. */
  key: string;
  /** "Today", "Yesterday", "Monday" or a full date. */
  title: string;
  /** The rest of the date. */
  detail: string;
  items: HistoryItem[];
}

/** Rows in the order given (newest first), cut into calendar days of the person's time zone. */
export function groupByDay(items: HistoryItem[], now: Date, timeZone?: string): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of items) {
    const key = dayKey(item.at, timeZone);
    const last = groups.at(-1);
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, ...dayLabel(item.at, now, timeZone), items: [item] });
  }
  return groups;
}

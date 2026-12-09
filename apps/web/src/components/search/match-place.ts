import type { SnippetSegment } from "@/lib/api";

/** The words of a query, lowercased: runs of letters, digits, underscores and inner apostrophes. */
export function queryWords(query: string): string[] {
  return (query.toLowerCase().match(/[\p{L}\p{N}_]+(?:['’][\p{L}\p{N}_]+)*/gu) ?? []).filter((word) => /[\p{L}\p{N}]/u.test(word));
}

/** The first query word found in the title, or null. A word counts when the title contains its letters. */
export function wordInTitle(title: string, query: string): string | null {
  const lower = title.toLowerCase();
  return queryWords(query).find((word) => lower.includes(word)) ?? null;
}

export type MatchPlace = "In the title and the text" | "In the title" | "In the text";

/**
 * Where a result matched, for its tag. Worked out here from the title: the API
 * does not say. A query word in the title means the title; a marked word in the
 * snippet means the text as well. A title match with nothing marked in the
 * snippet is the title alone.
 */
export function matchPlace(title: string, query: string, snippet: SnippetSegment[]): MatchPlace {
  if (wordInTitle(title, query) === null) return "In the text";
  return snippet.some((segment) => segment.match) ? "In the title and the text" : "In the title";
}

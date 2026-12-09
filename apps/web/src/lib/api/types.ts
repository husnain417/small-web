/** Shapes returned by the API. See docs/api.md. */

export type VisitVia = "typed" | "link" | "search" | "history" | "back_forward";

export interface Person {
  id: string;
  name: string;
  siteCount: number;
}

export interface SiteAuthor {
  id: string;
  name: string;
}

export interface SiteSummary {
  address: string;
  title: string;
  author: SiteAuthor;
  publishedAt: string;
}

export interface Site extends SiteSummary {
  /** Sanitised by the API at publish time. Still untrusted: only SandboxedPage may render it. */
  html: string;
  /** When the author last saved a change. Null, or absent on an older server, when never changed. */
  updatedAt?: string | null;
}

/** What `PUT /sites/:address` takes. `personId` is who is browsing, and must be the author. */
export interface SiteChanges {
  title: string;
  html: string;
  personId: string;
}

export interface SnippetSegment {
  text: string;
  match: boolean;
}

export interface SearchResult {
  address: string;
  title: string;
  snippet: SnippetSegment[];
  score: number;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
}

/** One page offered while typing: `GET /suggest`. `matchedIn` is the best place the typed letters were found. */
export interface SuggestResult {
  address: string;
  title: string;
  author: SiteAuthor;
  matchedIn: "title" | "address" | "text";
  snippet: SnippetSegment[];
}

export interface SuggestResponse {
  query: string;
  results: SuggestResult[];
  /** How many pages match in all, which can be more than were sent. */
  total: number;
}

export interface NewSite {
  address: string;
  title: string;
  html: string;
  authorId: string;
}

/** `from` and `query` are left out when there is nothing to say: the API refuses null. */
export interface NewVisit {
  personId: string;
  address: string;
  via: VisitVia;
  from?: string;
  query?: string;
}

export interface Visit {
  id: string;
  personId: string;
  address: string;
  at: string;
  via: VisitVia;
  from: string | null;
  query: string | null;
}

export interface HistoryItem {
  id: string;
  address: string;
  at: string;
  via: VisitVia;
  from: string | null;
  query: string | null;
  title: string | null;
  exists: boolean;
}

export interface HistoryPage {
  items: HistoryItem[];
  nextCursor: string | null;
}

/** The answer to "what is at this address": the API normalises the address either way. */
export type SiteLookup =
  | { found: true; address: string; site: Site }
  | { found: false; address: string };

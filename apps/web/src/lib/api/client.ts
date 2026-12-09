import type {
  HistoryPage,
  NewSite,
  NewVisit,
  Person,
  SearchResponse,
  Site,
  SiteLookup,
  SiteChanges,
  SiteSummary,
  SuggestResponse,
  Visit,
} from "./types";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"
).replace(/\/+$/, "");

/**
 * Mirrors the API error shape `{ statusCode, code, message, details?, address? }`.
 * `code` is the stable part. Two codes are made here and never sent by the API:
 * `network_error` (the API could not be reached, status 0) and `bad_response`
 * (the reply was not the JSON we expect).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: string[];
  readonly address?: string;

  constructor(init: {
    status: number;
    code: string;
    message: string;
    details?: string[];
    address?: string;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.address = init.address;
  }
}

/**
 * Why a change was refused, as one sentence for a toast or a line under a
 * form. A route the server does not have yet answers without a `code`, which
 * arrives here as `bad_response`.
 */
export function failureSentence(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong in the browser.";
  switch (error.code) {
    case "network_error":
      return "The server is out of reach.";
    case "not_author":
      return "Only the author of a page may do that.";
    case "no_such_address":
      return "No page lives at that address any more.";
    case "no_such_visit":
      return "That visit is no longer in the history.";
    case "bad_response":
      return "The server could not do that.";
    default:
      return error.message;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toApiError(status: number, body: unknown): ApiError {
  if (isRecord(body) && typeof body.code === "string") {
    return new ApiError({
      status,
      code: body.code,
      message:
        typeof body.message === "string" ? body.message : "The request failed.",
      details: Array.isArray(body.details)
        ? body.details.filter((line): line is string => typeof line === "string")
        : undefined,
      address: typeof body.address === "string" ? body.address : undefined,
    });
  }
  return new ApiError({
    status,
    code: "bad_response",
    message: "The server sent a reply this browser does not understand.",
  });
}

/** The one place the web app talks to the API. Never cached: every read is live. */
export async function apiRequest<T>(
  path: string,
  init?: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
    /** Let the request finish after the page is left (a delete sent on the way out). */
    keepalive?: boolean;
  },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: init?.method ?? "GET",
      headers:
        init?.body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: init?.signal,
      keepalive: init?.keepalive,
    });
  } catch (cause) {
    // A request the caller gave up on is not a failure of the server.
    if ((cause as { name?: unknown } | null)?.name === "AbortError") throw cause;
    throw new ApiError({
      status: 0,
      code: "network_error",
      message: "The Small Web server could not be reached.",
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  if (!response.ok) throw toApiError(response.status, body);
  // 204: done, and nothing to say.
  if (response.status === 204) return undefined as T;
  if (body === undefined) throw toApiError(response.status, undefined);
  return body as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) search.set(name, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function getPeople(): Promise<Person[]> {
  return apiRequest<Person[]>("/people");
}

export function getSites(): Promise<SiteSummary[]> {
  return apiRequest<SiteSummary[]>("/sites");
}

/**
 * Looks an address up exactly as typed. The API normalises it and says what the
 * normalised address is on both 200 and 404, so the web app never normalises.
 */
export async function lookupSite(typed: string): Promise<SiteLookup> {
  try {
    const site = await apiRequest<Site>(`/sites/${encodeURIComponent(typed)}`);
    return { found: true, address: site.address, site };
  } catch (error) {
    if (error instanceof ApiError && error.code === "no_such_address") {
      return { found: false, address: error.address ?? typed };
    }
    throw error;
  }
}

export function publishSite(site: NewSite): Promise<Site> {
  return apiRequest<Site>("/sites", { method: "POST", body: site });
}

/** Replaces the title and the HTML of a page. Only its author may: `personId` is who is browsing. */
export function updateSite(address: string, changes: SiteChanges): Promise<Site> {
  return apiRequest<Site>(`/sites/${encodeURIComponent(address)}`, { method: "PUT", body: changes });
}

/** Takes a page down. Only its author may. Visits to it stay and show as not found. */
export function deleteSite(address: string, personId: string): Promise<void> {
  return apiRequest<void>(`/sites/${encodeURIComponent(address)}${query({ personId })}`, { method: "DELETE" });
}

export function searchSites(
  q: string,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  return apiRequest<SearchResponse>(`/search${query({ q })}`, { signal });
}

/** Pages that contain the typed letters anywhere, for the list under the field. */
export function suggestSites(
  q: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SuggestResponse> {
  return apiRequest<SuggestResponse>(`/suggest${query({ q, limit })}`, {
    signal,
  });
}

export function recordVisit(visit: NewVisit): Promise<Visit> {
  return apiRequest<Visit>("/visits", { method: "POST", body: visit });
}

export function getVisits(params: {
  personId: string;
  cursor?: string;
  limit?: number;
}): Promise<HistoryPage> {
  return apiRequest<HistoryPage>(`/visits${query(params)}`);
}

/** Removes one visit from a person's history. */
export function deleteVisit(id: string, personId: string, keepalive?: boolean): Promise<void> {
  return apiRequest<void>(`/visits/${encodeURIComponent(id)}${query({ personId })}`, { method: "DELETE", keepalive });
}

/** Removes a person's history: all of it, or only the visits made at `since` or later. Says how many visits went. */
export function clearVisits(personId: string, since?: Date): Promise<{ deleted: number }> {
  return apiRequest<{ deleted: number }>(`/visits${query({ personId, since: since?.toISOString() })}`, {
    method: "DELETE",
  });
}

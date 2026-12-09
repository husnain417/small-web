import type {
  HistoryPage,
  NewSite,
  NewVisit,
  Person,
  SearchResponse,
  Site,
  SiteLookup,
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
  init?: { method?: "GET" | "POST"; body?: unknown; signal?: AbortSignal },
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

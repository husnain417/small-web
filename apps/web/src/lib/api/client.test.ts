import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_URL,
  ApiError,
  clearVisits,
  deleteSite,
  deleteVisit,
  failureSentence,
  getVisits,
  lookupSite,
  recordVisit,
  searchSites,
  updateSite,
} from "./client";

function reply(status: number, body: unknown): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(response: Response | Error | DOMException) {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    if (!(response instanceof Response)) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("expected the request to fail");
}

afterEach(() => vi.unstubAllGlobals());

describe("the API client", () => {
  it("defaults to the local API", () => {
    expect(API_URL).toBe("http://localhost:3001");
  });

  it("returns the body of a successful read, uncached", async () => {
    const fetchMock = mockFetch(reply(200, { query: "tide", results: [] }));
    await expect(searchSites(" low tide ")).resolves.toEqual({ query: "tide", results: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:3001/search?q=+low+tide+");
    expect(init).toMatchObject({ method: "GET", cache: "no-store" });
    expect(init?.body).toBeUndefined();
  });

  it("posts JSON and leaves absent fields out", async () => {
    const fetchMock = mockFetch(reply(201, { id: "1" }));
    await recordVisit({ personId: "p", address: "tidepool.zz", via: "typed" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:3001/visits");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(init?.body).toBe('{"personId":"p","address":"tidepool.zz","via":"typed"}');
  });

  it("leaves optional query parameters out", async () => {
    const fetchMock = mockFetch(reply(200, { items: [], nextCursor: null }));
    await getVisits({ personId: "p", limit: 20 });
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:3001/visits?personId=p&limit=20");
  });

  it("maps the API error shape onto ApiError", async () => {
    mockFetch(
      reply(400, {
        statusCode: 400,
        code: "validation_failed",
        message: "The request is not valid.",
        details: ["query: is only allowed when via is search"],
      }),
    );
    const error = await failure(recordVisit({ personId: "p", address: "a.zz", via: "typed" }));
    expect(error).toMatchObject({
      name: "ApiError",
      status: 400,
      code: "validation_failed",
      message: "The request is not valid.",
      details: ["query: is only allowed when via is search"],
    });
  });

  it("an address with a site: found, with the normalised address", async () => {
    const site = { address: "tidepool.zz", title: "Tidepool Notes", html: "<p>x</p>", author: { id: "1", name: "mara" }, publishedAt: "2026-02-02T09:00:00.000Z" };
    const fetchMock = mockFetch(reply(200, site));
    await expect(lookupSite("HTTP://Tidepool.ZZ/")).resolves.toEqual({ found: true, address: "tidepool.zz", site });
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:3001/sites/HTTP%3A%2F%2FTidepool.ZZ%2F");
  });

  it("an address with nothing at it is an answer, not an error", async () => {
    mockFetch(reply(404, { statusCode: 404, code: "no_such_address", message: "There is nothing at seals.zz.", address: "seals.zz" }));
    await expect(lookupSite("Seals.ZZ")).resolves.toEqual({ found: false, address: "seals.zz" });
  });

  it("any other failure of a lookup is thrown", async () => {
    mockFetch(reply(500, { statusCode: 500, code: "internal_error", message: "Something went wrong." }));
    expect(await failure(lookupSite("a.zz"))).toMatchObject({ status: 500, code: "internal_error" });
  });

  it("an unreachable server is a network_error", async () => {
    mockFetch(new TypeError("fetch failed"));
    expect(await failure(searchSites("tide"))).toMatchObject({ status: 0, code: "network_error" });
  });

  it("a reply that is not the API's JSON is a bad_response", async () => {
    mockFetch(reply(502, "<html>Bad gateway</html>"));
    expect(await failure(searchSites("tide"))).toMatchObject({ status: 502, code: "bad_response" });
    mockFetch(reply(200, "not json"));
    expect(await failure(searchSites("tide"))).toMatchObject({ status: 200, code: "bad_response" });
  });

  it("an aborted request stays an abort", async () => {
    mockFetch(new DOMException("Aborted", "AbortError"));
    await expect(searchSites("tide", new AbortController().signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("saves a change to a page with PUT, as whoever is browsing", async () => {
    const site = { address: "kelp.zz", title: "Kelp", html: "<p>x</p>", author: { id: "1", name: "mara" }, publishedAt: "2026-02-02T09:00:00.000Z", updatedAt: "2026-12-09T12:00:00.000Z" };
    const fetchMock = mockFetch(reply(200, site));
    await expect(updateSite("kelp.zz", { title: "Kelp", html: "<p>x</p>", personId: "1" })).resolves.toEqual(site);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:3001/sites/kelp.zz");
    expect(init).toMatchObject({ method: "PUT", body: JSON.stringify({ title: "Kelp", html: "<p>x</p>", personId: "1" }) });
  });

  it("a delete answered with 204 and no body is a success", async () => {
    const fetchMock = mockFetch(new Response(null, { status: 204 }));
    await expect(deleteSite("kelp.zz", "1")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:3001/sites/kelp.zz?personId=1");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "DELETE" });

    const second = mockFetch(new Response(null, { status: 204 }));
    await expect(deleteVisit("v1", "1")).resolves.toBeUndefined();
    expect(second.mock.calls[0][0]).toBe("http://localhost:3001/visits/v1?personId=1");
  });

  it("clears a person's history, or only from a moment on, and says how many went", async () => {
    const fetchMock = mockFetch(reply(200, { deleted: 12 }));
    await expect(clearVisits("1", new Date("2026-12-09T21:00:00.000Z"))).resolves.toEqual({ deleted: 12 });
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:3001/visits?personId=1&since=2026-12-09T21%3A00%3A00.000Z");
  });

  it("a route the server does not have yet is an ordinary failure with a plain sentence", async () => {
    mockFetch(reply(404, { statusCode: 404, message: "Cannot DELETE /visits/v1", error: "Not Found" }));
    const error = await failure(deleteVisit("v1", "1"));
    expect(error.code).toBe("bad_response");
    expect(failureSentence(error)).toBe("The server could not do that.");
    expect(failureSentence(new ApiError({ status: 403, code: "not_author", message: "x" }))).toBe("Only the author of a page may do that.");
  });
});

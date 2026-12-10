import { afterEach, describe, expect, it, vi } from "vitest";
import type { Site, SiteLookup } from "@/lib/api";
import { changeNotice, changeSince, loadPageCopy, wordOf, type PageCopy } from "./page-copy";

const site: Site = {
  address: "tidepool.zz",
  title: "Tidepool Notes",
  html: "<h1>Tidepool</h1>",
  author: { id: "p1", name: "mara" },
  publishedAt: "2026-11-02T10:00:00.000Z",
  updatedAt: null,
};
const kept: PageCopy = { found: true, address: "tidepool.zz", site, moreByAuthor: [] };
const nothing: PageCopy = { found: false, address: "seals.zz", word: "seals", mentions: [], authors: {} };
const now = (changes: Partial<Site>): SiteLookup => ({ found: true, address: site.address, site: { ...site, ...changes } });

describe("changeSince", () => {
  it("the same page is the same, whether the server says null or nothing for a page never changed", () => {
    expect(changeSince(kept, now({}))).toBe("same");
    expect(changeSince(kept, now({ updatedAt: undefined }))).toBe("same");
  });

  it.each([
    ["saved again", { updatedAt: "2026-12-09T10:00:00.000Z" }],
    ["another title", { title: "Tidepool Notes, revised" }],
    ["other content", { html: "<h1>Tidepool</h1><p>more</p>" }],
    ["deleted and published again by someone else", { author: { id: "p2", name: "felix" }, publishedAt: "2026-12-09T10:00:00.000Z" }],
  ])("a page %s has changed", (_what, changes) => {
    expect(changeSince(kept, now(changes))).toBe("changed");
  });

  it("a page that is gone has been deleted", () => {
    expect(changeSince(kept, { found: false, address: "tidepool.zz" })).toBe("deleted");
  });

  it("Nowhere stays the same until something is published there", () => {
    expect(changeSince(nothing, { found: false, address: "seals.zz" })).toBe("same");
    expect(changeSince(nothing, { found: true, address: "seals.zz", site: { ...site, address: "seals.zz" } })).toBe("published");
  });
});

describe("changeNotice", () => {
  it("says what happened since, and nothing when nothing did", () => {
    expect(changeNotice("same")).toBeNull();
    expect(changeNotice("changed")).toBe("As you left it. This page has changed since.");
    expect(changeNotice("deleted")).toBe("As you left it. This page has been deleted since.");
    expect(changeNotice("published")).toBe("As you left it. A page has been published here since.");
  });
});

describe("wordOf", () => {
  it("is the first label of the address, when it has a letter or a digit", () => {
    expect(wordOf("seals.zz")).toBe("seals");
    expect(wordOf("harbour.seals.zz")).toBe("harbour");
    expect(wordOf("---.zz")).toBe("");
  });
});

describe("loadPageCopy", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The API, answering by path. A missing path is a server that cannot be reached. */
  function api(routes: Record<string, { status?: number; body: unknown }>) {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = url.replace(/^https?:\/\/[^/]+/, "");
        asked.push(path);
        const route = routes[path];
        if (!route) throw new TypeError("fetch failed");
        return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
      }),
    );
    return asked;
  }
  const other = { address: "saltmarsh.zz", title: "Saltmarsh", author: site.author, publishedAt: site.publishedAt };
  const stranger = { address: "birdlog.zz", title: "Bird Log", author: { id: "p2", name: "felix" }, publishedAt: site.publishedAt };

  it("a page: the site and the author's other pages", async () => {
    api({ "/sites/Tidepool.ZZ": { body: site }, "/sites": { body: [site, other, stranger] } });
    expect(await loadPageCopy("Tidepool.ZZ")).toEqual({ found: true, address: "tidepool.zz", site, moreByAuthor: [other] });
  });

  it("a page still shows when the list of sites cannot be fetched", async () => {
    api({ "/sites/tidepool.zz": { body: site } });
    expect(await loadPageCopy("tidepool.zz")).toMatchObject({ found: true, moreByAuthor: null });
  });

  it("nowhere: the word of the address, what Search finds for it and who wrote those", async () => {
    const result = { address: "birdlog.zz", title: "Bird Log", snippet: [], score: 1 };
    api({
      "/sites/seals.zz": { status: 404, body: { statusCode: 404, code: "no_such_address", message: "x", address: "seals.zz" } },
      "/search?q=seals": { body: { query: "seals", results: [result] } },
      "/sites": { body: [stranger] },
    });
    expect(await loadPageCopy("seals.zz")).toEqual({
      found: false,
      address: "seals.zz",
      word: "seals",
      mentions: [result],
      authors: { "birdlog.zz": "felix" },
    });
  });

  it("nowhere without Search: no mentions, and the sites are not asked for", async () => {
    const asked = api({
      "/sites/seals.zz": { status: 404, body: { statusCode: 404, code: "no_such_address", message: "x", address: "seals.zz" } },
    });
    expect(await loadPageCopy("seals.zz")).toEqual({ found: false, address: "seals.zz", word: "seals", mentions: null, authors: {} });
    expect(asked).not.toContain("/sites");
  });

  it("fails only when the address itself cannot be looked up", async () => {
    api({});
    await expect(loadPageCopy("tidepool.zz")).rejects.toMatchObject({ code: "network_error" });
  });
});

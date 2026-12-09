import { describe, expect, it } from "vitest";
import type { SiteSummary, SuggestResponse, SuggestResult } from "@/lib/api";
import { buildRows, looksLikeAddress, pagesLine, plainRow, restValue, splitMatch } from "./omnibox-model";

const page = (address: string, title: string, matchedIn: SuggestResult["matchedIn"] = "title"): SuggestResult => ({
  address,
  title,
  author: { id: "a", name: "mara" },
  matchedIn,
  snippet: [{ text: "Twice a day the sea walks out.", match: false }],
});
const answer = (query: string, results: SuggestResult[], total = results.length): SuggestResponse => ({ query, results, total });
const site = (address: string): SiteSummary => ({
  address,
  title: address,
  author: { id: "a", name: "mara" },
  publishedAt: "2026-02-02T09:00:00.000Z",
});

describe("an address or words", () => {
  it("is an address with a dot and no whitespace", () => {
    for (const text of ["tidepool.zz", " tidepool.zz ", "http://Tidepool.zz/", "a.b", "."]) {
      expect(looksLikeAddress(text), text).toBe(true);
    }
  });

  it("is words without a dot, or with whitespace inside", () => {
    for (const text of ["tide", "ti", "", "   ", "low tide", "tide pool.zz", "tidepool.zz and more", "a\tb.zz"]) {
      expect(looksLikeAddress(text), text).toBe(false);
    }
  });
});

describe("the rows", () => {
  it("are none for an empty field, whatever was answered before", () => {
    expect(buildRows("  ", answer("ti", [page("tidepool.zz", "Tidepool Notes")]))).toEqual({ rows: [], defaultIndex: -1, total: 0 });
  });

  it("for words with no answer yet: the search row alone, highlighted", () => {
    const { rows, defaultIndex } = buildRows(" tide ", null);
    expect(rows).toEqual([{ kind: "search", id: "search", query: "tide" }]);
    expect(defaultIndex).toBe(0);
  });

  it("for words: the pages in the order answered, then the search row; the first page is highlighted", () => {
    const found = answer("ti", [page("tidepool.zz", "Tidepool Notes"), page("saltmarsh.zz", "Salt Marsh", "text")], 5);
    const { rows, defaultIndex, total } = buildRows("ti", found);
    expect(rows.map((row) => row.id)).toEqual(["page-tidepool.zz", "page-saltmarsh.zz", "search"]);
    expect(rows[0]).toMatchObject({ kind: "page", letters: "ti" });
    expect(defaultIndex).toBe(0);
    expect(total).toBe(5);
  });

  it("the answer is for this text whatever its case", () => {
    expect(buildRows("TI", answer("ti", [page("tidepool.zz", "Tidepool Notes")])).defaultIndex).toBe(0);
  });

  it("for words nothing contains: the search row is highlighted", () => {
    const { rows, defaultIndex } = buildRows("zyzzyva", answer("zyzzyva", []));
    expect(rows.map((row) => row.kind)).toEqual(["search"]);
    expect(defaultIndex).toBe(0);
  });

  it("pages still listed from an earlier text are never highlighted: the search row is", () => {
    const { rows, defaultIndex } = buildRows("tix", answer("ti", [page("tidepool.zz", "Tidepool Notes")]));
    expect(rows.map((row) => row.kind)).toEqual(["page", "search"]);
    // They keep the marks of the letters they were found by.
    expect(rows[0]).toMatchObject({ letters: "ti" });
    expect(defaultIndex).toBe(1);
  });

  it("for an address: the address row first and highlighted, then pages, then the search row", () => {
    const found = answer("tidepool.zz", [page("tidepool.zz", "Tidepool Notes", "address")]);
    const { rows, defaultIndex } = buildRows("tidepool.zz", found);
    expect(rows.map((row) => row.kind)).toEqual(["address", "page", "search"]);
    expect(defaultIndex).toBe(0);
    expect(rows[0]).toEqual({ kind: "address", id: "address", address: "tidepool.zz", exists: true });
  });

  it("knows a page lives at an address from the list of sites, with no answer at all", () => {
    expect(buildRows("Tidepool.zz", null, [site("tidepool.zz")]).rows[0]).toMatchObject({ address: "Tidepool.zz", exists: true });
    expect(buildRows("seals.zz", null, [site("tidepool.zz")]).rows[0]).toMatchObject({ exists: false });
    expect(buildRows("seals.zz", null).rows[0]).toMatchObject({ exists: false });
  });
});

describe("Enter with the list closed", () => {
  it("goes to an address, searches for words, and does neither for nothing", () => {
    expect(plainRow(" tidepool.zz ")).toMatchObject({ kind: "address", address: "tidepool.zz" });
    expect(plainRow("low tide")).toEqual({ kind: "search", id: "search", query: "low tide" });
    expect(plainRow("  ")).toBeNull();
  });
});

describe("the line over the pages", () => {
  it("says how many are shown of how many there are", () => {
    expect(pagesLine(6, 14)).toBe("6 of 14 pages contain these letters");
    expect(pagesLine(1, 1)).toBe("1 of 1 page contains these letters");
  });
});

describe("the field at rest", () => {
  it("shows the address on a page or Nowhere", () => {
    expect(restValue("/b/tidepool.zz", null)).toEqual({ value: "tidepool.zz", kind: "address" });
    expect(restValue("/b/caf%C3%A9.zz", "ignored")).toEqual({ value: "café.zz", kind: "address" });
  });

  it("shows the words on Search", () => {
    expect(restValue("/search", " low tide ")).toEqual({ value: "low tide", kind: "query" });
    expect(restValue("/search", null)).toEqual({ value: "", kind: "empty" });
  });

  it("is empty on Home, History and Publish, even with a q in the URL", () => {
    for (const pathname of ["/", "/history", "/publish"]) {
      expect(restValue(pathname, "tide")).toEqual({ value: "", kind: "empty" });
    }
  });
});

describe("splitMatch", () => {
  it("cuts around the first match, ignoring case", () => {
    expect(splitMatch("Tidepool Notes", "tide")).toEqual(["", "Tide", "pool Notes"]);
    expect(splitMatch("Low Tide", "ti")).toEqual(["Low ", "Ti", "de"]);
  });

  it("leaves the text whole without a match or without a needle", () => {
    expect(splitMatch("Bird Log", "tide")).toEqual(["Bird Log", "", ""]);
    expect(splitMatch("Bird Log", "")).toEqual(["Bird Log", "", ""]);
  });
});

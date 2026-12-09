import { describe, expect, it } from "vitest";
import type { SearchResult, SiteSummary } from "@/lib/api";
import { buildSuggestions, looksLikeAddress, splitMatch } from "./suggestions";

const site = (address: string, title: string, author = "mara"): SiteSummary => ({
  address,
  title,
  author: { id: `id-${author}`, name: author },
  publishedAt: "2026-02-02T09:00:00.000Z",
});

const sites = [
  site("tidepool.zz", "Tidepool Notes"),
  site("saltmarsh.zz", "A Year in the Salt Marsh"),
  site("lighthouse.zz", "The Lighthouse at Harrow Point", "wen"),
  site("nightsky.zz", "Night Sky from a Back Garden", "wen"),
  site("birdlog.zz", "Morning Bird Log"),
];

const found = (address: string, title: string): SearchResult => ({
  address,
  title,
  snippet: [
    { text: "…a low spring ", match: false },
    { text: "tide", match: true },
    { text: " turns…", match: false },
  ],
  score: 1,
});

describe("looksLikeAddress", () => {
  it("wants a dot and no spaces", () => {
    expect(looksLikeAddress("tidepool.zz")).toBe(true);
    expect(looksLikeAddress("  http://Tidepool.zz/ ")).toBe(true);
    expect(looksLikeAddress("tide")).toBe(false);
    expect(looksLikeAddress("salt marsh.zz")).toBe(false);
    expect(looksLikeAddress("")).toBe(false);
  });
});

describe("buildSuggestions", () => {
  it("offers nothing for an empty field", () => {
    expect(buildSuggestions("   ", sites)).toEqual({ options: [], defaultIndex: -1, matchCount: 0, matchedBy: "letters" });
    expect(buildSuggestions("   ", sites, [found("tidepool.zz", "Tidepool Notes")]).options).toEqual([]);
  });

  it("offers matching pages, then the search row, and highlights the search row for words", () => {
    const { options, defaultIndex, matchCount } = buildSuggestions(" Tide ", sites);
    expect(options.map((option) => option.kind)).toEqual(["page", "search"]);
    expect(options[0]).toMatchObject({ kind: "page", site: { address: "tidepool.zz" } });
    expect(options[1]).toEqual({ kind: "search", id: "search", query: "Tide" });
    expect(defaultIndex).toBe(1);
    expect(matchCount).toBe(1);
  });

  it("matches on the address as well as the title, ignoring case", () => {
    const { options } = buildSuggestions("BIRDLOG", sites);
    expect(options[0]).toMatchObject({ kind: "page", site: { address: "birdlog.zz" } });
    expect(buildSuggestions("harrow", sites).options[0]).toMatchObject({ site: { address: "lighthouse.zz" } });
  });

  it("lists at most three pages and still counts them all", () => {
    const { options, matchCount } = buildSuggestions("i", sites);
    expect(options.filter((option) => option.kind === "page")).toHaveLength(3);
    expect(matchCount).toBe(5);
    expect(options.at(-1)?.kind).toBe("search");
  });

  it("puts the address row first and highlights it when the text is an address", () => {
    const { options, defaultIndex } = buildSuggestions("Tidepool.zz", sites);
    expect(options.map((option) => option.kind)).toEqual(["address", "page", "search"]);
    expect(options[0]).toEqual({ kind: "address", id: "address", address: "Tidepool.zz", exists: true });
    expect(defaultIndex).toBe(0);
  });

  it("says when nothing lives at a typed address", () => {
    const { options, defaultIndex } = buildSuggestions("seals.zz", sites);
    expect(options).toEqual([
      { kind: "address", id: "address", address: "seals.zz", exists: false },
      { kind: "search", id: "search", query: "seals.zz" },
    ]);
    expect(defaultIndex).toBe(0);
  });

  it("always ends with the search row, even when nothing matches", () => {
    expect(buildSuggestions("zebra", sites).options).toEqual([{ kind: "search", id: "search", query: "zebra" }]);
  });
});

describe("buildSuggestions with what Search found", () => {
  const results = [
    found("saltmarsh.zz", "A Year in the Salt Marsh"),
    found("tidepool.zz", "Tidepool Notes"),
    found("lighthouse.zz", "The Lighthouse at Harrow Point"),
    found("birdlog.zz", "Morning Bird Log"),
  ];

  it("lists the best three results in the order Search gave, with their snippets, and counts them all", () => {
    const { options, defaultIndex, matchCount, matchedBy } = buildSuggestions("tide", sites, results);
    expect(options.map((option) => option.id)).toEqual(["page-saltmarsh.zz", "page-tidepool.zz", "page-lighthouse.zz", "search"]);
    expect(options[0]).toEqual({ kind: "page", id: "page-saltmarsh.zz", site: sites[1], snippet: results[0].snippet });
    expect(matchCount).toBe(4);
    expect(matchedBy).toBe("word");
    expect(defaultIndex).toBe(3);
  });

  it("takes the author from the list of sites, and shows a page the list does not know without one", () => {
    const { options } = buildSuggestions("tide", sites, [found("lighthouse.zz", "The Lighthouse at Harrow Point"), found("new.zz", "Just Published")]);
    expect(options[0]).toMatchObject({ site: { author: { name: "wen" } } });
    expect(options[1]).toMatchObject({ kind: "page", site: { address: "new.zz", title: "Just Published" } });
    expect(options[1]).not.toHaveProperty("site.author");
  });

  it("falls back to the title and address matches when Search found nothing", () => {
    const { options, matchedBy, matchCount } = buildSuggestions("tidep", sites, []);
    expect(options[0]).toEqual({ kind: "page", id: "page-tidepool.zz", site: sites[0] });
    expect(matchedBy).toBe("letters");
    expect(matchCount).toBe(1);
  });

  it("keeps the address rule: an address row for an address only, never a guessed ending for a word", () => {
    expect(buildSuggestions("tide", sites, results).options.some((option) => option.kind === "address")).toBe(false);
    const { options, defaultIndex } = buildSuggestions("tide.zz", sites, results);
    expect(options[0]).toEqual({ kind: "address", id: "address", address: "tide.zz", exists: false });
    expect(defaultIndex).toBe(0);
  });
});

describe("splitMatch", () => {
  it("cuts around the first match, keeping the text's own case", () => {
    expect(splitMatch("Tidepool Notes", "tide")).toEqual(["", "Tide", "pool Notes"]);
    expect(splitMatch("Morning Bird Log", "bird")).toEqual(["Morning ", "Bird", " Log"]);
    expect(splitMatch("Slow Compost", "tide")).toEqual(["Slow Compost", "", ""]);
  });
});

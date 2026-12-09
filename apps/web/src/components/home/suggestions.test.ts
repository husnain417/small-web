import { describe, expect, it } from "vitest";
import type { SiteSummary } from "@/lib/api";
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
    expect(buildSuggestions("   ", sites)).toEqual({ options: [], defaultIndex: -1, matchCount: 0 });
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

describe("splitMatch", () => {
  it("cuts around the first match, keeping the text's own case", () => {
    expect(splitMatch("Tidepool Notes", "tide")).toEqual(["", "Tide", "pool Notes"]);
    expect(splitMatch("Morning Bird Log", "bird")).toEqual(["Morning ", "Bird", " Log"]);
    expect(splitMatch("Slow Compost", "tide")).toEqual(["Slow Compost", "", ""]);
  });
});

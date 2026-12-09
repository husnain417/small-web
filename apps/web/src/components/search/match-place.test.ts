import { describe, expect, it } from "vitest";
import { matchPlace, queryWords, wordInTitle } from "./match-place";

const marked = [
  { text: "a low spring ", match: false },
  { text: "tide", match: true },
];
const unmarked = [{ text: "Twice a day the sea walks out", match: false }];

describe("queryWords", () => {
  it("keeps words and drops punctuation", () => {
    expect(queryWords(' "Sea glass" -crab o\'clock __ ')).toEqual(["sea", "glass", "crab", "o'clock"]);
    expect(queryWords("  ")).toEqual([]);
  });
});

describe("matchPlace", () => {
  it("is the title and the text when a query word is in the title and the snippet has a match", () => {
    expect(matchPlace("Tidepool Notes", "tide", marked)).toBe("In the title and the text");
    expect(matchPlace("Tidepool Notes", "low TIDE", marked)).toBe("In the title and the text");
  });

  it("is the text when no query word is in the title", () => {
    expect(matchPlace("A Year in the Salt Marsh", "tide", marked)).toBe("In the text");
    expect(matchPlace("Morning Bird Log", "", marked)).toBe("In the text");
  });

  it("is the title alone when nothing is marked in the snippet", () => {
    expect(matchPlace("Tidepool Notes", "tidepool", unmarked)).toBe("In the title");
  });

  it("finds the first query word that the title has", () => {
    expect(wordInTitle("The Lighthouse at Harrow Point", "tide harrow point")).toBe("harrow");
    expect(wordInTitle("Slow Compost", "tide")).toBeNull();
  });
});

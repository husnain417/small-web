import { describe, expect, it } from "vitest";
import { tag } from "./styles";

describe("the boxed tag", () => {
  it("spaces its words apart: tracking between capitals must not close the gap in NOT FOUND", () => {
    const classes = tag.split(" ");
    const spacing = classes.find((name) => name.startsWith("[word-spacing:"));
    expect(spacing).toBeDefined();
    expect(Number.parseFloat(spacing!.slice("[word-spacing:".length))).toBeGreaterThan(0);
    // Nothing that would join or drop the space between two words.
    expect(classes).toContain("whitespace-nowrap");
    expect(classes.some((name) => name.startsWith("word-spacing-") || name === "whitespace-pre")).toBe(false);
  });
});

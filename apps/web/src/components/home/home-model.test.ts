import { describe, expect, it } from "vitest";
import type { Person, SiteSummary } from "@/lib/api";
import { describeWeb, writers } from "./home-model";

const site = (address: string, authorId: string): SiteSummary => ({
  address,
  title: address,
  author: { id: authorId, name: authorId },
  publishedAt: "2026-02-02T09:00:00.000Z",
});
const person = (id: string, siteCount = 0): Person => ({ id, name: id, siteCount });

describe("describeWeb", () => {
  it("counts sites and the people who wrote them", () => {
    expect(describeWeb([site("a.zz", "mara"), site("b.zz", "mara"), site("c.zz", "wen")])).toBe(
      "Three one-page sites, written by two people.",
    );
    expect(describeWeb([site("a.zz", "mara")])).toBe("One one-page site, written by one person.");
    expect(describeWeb([])).toBe("No pages yet. The first one could be yours.");
  });
});

describe("writers", () => {
  it("lists each person's addresses, most pages first, and people without a page last", () => {
    const list = writers(
      [person("felix"), person("ines"), person("mara"), person("wen")],
      [site("a.zz", "mara"), site("b.zz", "wen"), site("c.zz", "mara"), site("d.zz", "ines")],
    );
    expect(list.map((writer) => [writer.person.name, writer.addresses, writer.count])).toEqual([
      ["mara", ["a.zz", "c.zz"], "2 pages"],
      ["ines", ["d.zz"], "1 page"],
      ["wen", ["b.zz"], "1 page"],
      ["felix", [], "nothing yet"],
    ]);
  });
});

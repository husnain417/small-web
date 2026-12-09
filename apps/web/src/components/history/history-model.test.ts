import { describe, expect, it } from "vitest";
import type { HistoryItem, VisitVia } from "@/lib/api";
import { ARRIVED_WORD, arrivalDetail, filterVisits, groupByDay, putBack, rowTitle, VIA_CHIPS, withLatest } from "./history-model";

let nextId = 0;
function visit(at: string, address: string, via: VisitVia, more: Partial<HistoryItem> = {}): HistoryItem {
  nextId += 1;
  return { id: String(nextId), address, at, via, from: null, query: null, title: `Title of ${address}`, exists: true, ...more };
}

const now = new Date("2026-12-09T12:00:00Z");
const items = [
  visit("2026-12-09T10:42:00Z", "seals.zz", "link", { from: "tidepool.zz", title: null, exists: false }),
  visit("2026-12-09T10:41:00Z", "tidepool.zz", "link", { from: "saltmarsh.zz", title: "Tidepool Notes" }),
  visit("2026-12-09T00:10:00Z", "saltmarsh.zz", "back_forward", { from: "tidepool.zz" }),
  visit("2026-12-08T23:50:00Z", "lighthouse.zz", "search", { query: "tide" }),
  visit("2026-12-08T21:20:00Z", "saltmarsh.zz", "typed"),
  visit("2026-12-07T18:22:00Z", "birdlog.zz", "history", { title: "Morning Bird Log" }),
  visit("2026-03-14T09:58:00Z", "compost.zz", "typed"),
];

describe("arrivalDetail", () => {
  it("has wording for every way of arriving", () => {
    expect(arrivalDetail({ via: "link", from: "saltmarsh.zz", query: null })).toBe("from saltmarsh.zz");
    expect(arrivalDetail({ via: "search", from: null, query: "tide" })).toBe("searched tide");
    expect(arrivalDetail({ via: "typed", from: null, query: null })).toBe("in the address bar");
    expect(arrivalDetail({ via: "history", from: null, query: null })).toBe("reopened from history");
    expect(arrivalDetail({ via: "back_forward", from: "seals.zz", query: null })).toBe("came back from seals.zz");
  });

  it("still reads well when nothing more was recorded", () => {
    expect(arrivalDetail({ via: "link", from: null, query: null })).toBe("followed a link");
    expect(arrivalDetail({ via: "search", from: null, query: null })).toBe("from a search");
    expect(arrivalDetail({ via: "back_forward", from: null, query: null })).toBe("came back");
  });

  it("has a word and a chip for every way", () => {
    const ways: VisitVia[] = ["typed", "link", "search", "history", "back_forward"];
    for (const way of ways) {
      expect(ARRIVED_WORD[way]).toBeTruthy();
      expect(VIA_CHIPS.some((chip) => chip.value === way)).toBe(true);
    }
    expect(VIA_CHIPS[0]).toEqual({ value: "all", name: "All" });
  });
});

describe("withLatest", () => {
  const [a, b, c] = [items[2], items[3], items[4]];
  const newer = visit("2026-12-09T11:00:00Z", "birdlog.zz", "history");

  it("puts the visits made since on top and keeps the rest in order", () => {
    expect(withLatest([a, b, c], [newer, a, b])).toEqual([newer, a, b, c]);
  });

  it("changes nothing when nothing happened since", () => {
    expect(withLatest([a, b, c], [a, b])).toEqual([a, b, c]);
    expect(withLatest([], [])).toEqual([]);
  });

  it("takes what the server says now about a row it already had", () => {
    const published = { ...b, title: "Now Published", exists: true };
    expect(withLatest([a, b, c], [a, published])).toEqual([a, published, c]);
  });

  it("gives up when the newest page no longer reaches the list that was kept", () => {
    expect(withLatest([b, c], [newer, a])).toBeNull();
    expect(withLatest([], [newer])).toBeNull();
  });
});

describe("rowTitle", () => {
  it("is the title, or that nothing is there", () => {
    expect(rowTitle(items[1])).toBe("Tidepool Notes");
    expect(rowTitle(items[0])).toBe("Nothing at this address");
    expect(rowTitle(visit("2026-12-09T10:00:00Z", "x.zz", "typed", { title: null }))).toBe("x.zz");
  });
});

describe("filterVisits", () => {
  it("keeps everything with no filter", () => {
    expect(filterVisits(items, "  ", "all")).toEqual(items);
  });

  it("filters by title or address, ignoring case", () => {
    expect(filterVisits(items, "SALT", "all").map((item) => item.address)).toEqual(["saltmarsh.zz", "saltmarsh.zz"]);
    expect(filterVisits(items, "bird log", "all").map((item) => item.address)).toEqual(["birdlog.zz"]);
    expect(filterVisits(items, "nothing at", "all").map((item) => item.address)).toEqual(["seals.zz"]);
  });

  it("filters by how the person arrived", () => {
    expect(filterVisits(items, "", "link").map((item) => item.address)).toEqual(["seals.zz", "tidepool.zz"]);
    expect(filterVisits(items, "", "back_forward")).toHaveLength(1);
    expect(filterVisits(items, "", "search")).toHaveLength(1);
    expect(filterVisits(items, "", "history")).toHaveLength(1);
    expect(filterVisits(items, "", "typed")).toHaveLength(2);
  });

  it("applies both filters together", () => {
    expect(filterVisits(items, "salt", "typed")).toHaveLength(1);
    expect(filterVisits(items, "salt", "search")).toHaveLength(0);
  });
});

describe("groupByDay", () => {
  it("cuts the rows into days, newest first, and names them", () => {
    const groups = groupByDay(items, now, "UTC");
    expect(groups.map((group) => [group.key, group.title, group.detail, group.items.length])).toEqual([
      ["2026-12-09", "Today", "Wednesday 9 December", 3],
      ["2026-12-08", "Yesterday", "Tuesday 8 December", 2],
      ["2026-12-07", "Monday", "7 December", 1],
      ["2026-03-14", "14 March 2026", "Saturday", 1],
    ]);
    expect(groups[0].items.map((item) => item.address)).toEqual(["seals.zz", "tidepool.zz", "saltmarsh.zz"]);
  });

  it("uses the calendar day of the zone it is given", () => {
    // 23:50 UTC on the 8th is already the 9th in Karachi (UTC+5).
    const groups = groupByDay(items, now, "Asia/Karachi");
    expect(groups[0].items).toHaveLength(5);
    expect(groups[0].title).toBe("Today");
  });

  it("gives no groups for no rows", () => {
    expect(groupByDay([], now, "UTC")).toEqual([]);
  });
});

describe("putBack", () => {
  it("puts a removed row back in its place, newest first, and never twice", () => {
    const [first, second, third] = items;
    expect(putBack([first, third], [second]).map((item) => item.id)).toEqual([first.id, second.id, third.id]);
    expect(putBack([first, second], [second])).toHaveLength(2);
    expect(putBack([], [third, first]).map((item) => item.id)).toEqual([first.id, third.id]);
  });
});

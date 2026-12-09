import { describe, expect, it } from "vitest";
import {
  EMPTY_TRAIL,
  back,
  backStop,
  canGoBack,
  canGoForward,
  currentStop,
  describe as describeStop,
  forward,
  forwardStop,
  jumpTo,
  pagePath,
  positionText,
  stopFromUrl,
  stopMatchesUrl,
  sync,
  trailReducer,
  visit,
} from "./model";
import type { Trail, TrailStop } from "./types";

function page(key: string, address = `${key}.zz`): TrailStop {
  return { key, kind: "page", address, title: address, via: "typed" };
}

function trailOf(keys: string[], index = keys.length - 1): Trail {
  return { stops: keys.map((key) => page(key)), index, dropped: [] };
}

const keys = (trail: Trail) => trail.stops.map((stop) => stop.key);

describe("visit", () => {
  it("starts a trail", () => {
    const trail = visit(EMPTY_TRAIL, page("a"));
    expect(keys(trail)).toEqual(["a"]);
    expect(trail.index).toBe(0);
    expect(trail.dropped).toEqual([]);
  });

  it("appends at the end and moves there", () => {
    const trail = visit(trailOf(["a", "b"]), page("c"));
    expect(keys(trail)).toEqual(["a", "b", "c"]);
    expect(trail.index).toBe(2);
    expect(trail.dropped).toEqual([]);
  });

  it("from the middle, truncates everything ahead and reports exactly what was dropped", () => {
    const before = trailOf(["a", "b", "c", "d"], 1);
    const trail = visit(before, page("e"));
    expect(keys(trail)).toEqual(["a", "b", "e"]);
    expect(trail.index).toBe(2);
    expect(trail.dropped).toEqual([
      { stop: before.stops[2], position: 3, leftFrom: 2 },
      { stop: before.stops[3], position: 4, leftFrom: 2 },
    ]);
  });

  it("from the first stop, drops all the rest", () => {
    const trail = visit(trailOf(["a", "b", "c"], 0), page("z"));
    expect(keys(trail)).toEqual(["a", "z"]);
    expect(trail.dropped.map((lost) => [lost.stop.key, lost.position, lost.leftFrom])).toEqual([
      ["b", 2, 1],
      ["c", 3, 1],
    ]);
  });

  it("visiting the current address again adds a new stop: the trail is a log of arrivals", () => {
    const start = trailOf(["a"]);
    const trail = visit(start, { ...page("a2", "a.zz") });
    expect(trail.stops.map((stop) => stop.address)).toEqual(["a.zz", "a.zz"]);
    expect(trail.index).toBe(1);
    expect(canGoBack(trail)).toBe(true);
  });

  it("keeps the last dropped stops when a later visit drops nothing", () => {
    const dropped = visit(trailOf(["a", "b"], 0), page("c"));
    const later = visit(dropped, page("d"));
    expect(later.dropped).toBe(dropped.dropped);
    expect(later.dropped.map((lost) => lost.stop.key)).toEqual(["b"]);
  });

  it("a new drop replaces the old one", () => {
    const first = visit(trailOf(["a", "b"], 0), page("c"));
    const second = visit(back(first), page("d"));
    expect(second.dropped.map((lost) => lost.stop.key)).toEqual(["c"]);
  });

  it("does not change the trail it was given", () => {
    const before = trailOf(["a", "b", "c"], 0);
    const snapshot = JSON.stringify(before);
    visit(before, page("z"));
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

describe("back and forward", () => {
  it("move the index and never change the length", () => {
    const start = trailOf(["a", "b", "c"]);
    const one = back(start);
    const two = back(one);
    expect([one.index, two.index]).toEqual([1, 0]);
    expect(forward(two).index).toBe(1);
    for (const trail of [one, two, forward(two)]) {
      expect(keys(trail)).toEqual(["a", "b", "c"]);
      expect(trail.dropped).toEqual([]);
    }
  });

  it("back at the first stop is a no-op", () => {
    const start = trailOf(["a", "b"], 0);
    expect(back(start)).toBe(start);
  });

  it("forward at the last stop is a no-op", () => {
    const start = trailOf(["a", "b"]);
    expect(forward(start)).toBe(start);
  });

  it("do nothing on an empty trail", () => {
    expect(back(EMPTY_TRAIL)).toBe(EMPTY_TRAIL);
    expect(forward(EMPTY_TRAIL)).toBe(EMPTY_TRAIL);
  });

  it("back then forward returns to the same stop", () => {
    const start = trailOf(["a", "b", "c"], 1);
    expect(forward(back(start))).toEqual(start);
  });
});

describe("canGoBack and canGoForward", () => {
  it.each([
    [["a"], 0, false, false],
    [["a", "b"], 0, false, true],
    [["a", "b"], 1, true, false],
    [["a", "b", "c"], 1, true, true],
  ] as const)("%j at %i", (list, index, canBack, canForward) => {
    const trail = trailOf([...list], index);
    expect(canGoBack(trail)).toBe(canBack);
    expect(canGoForward(trail)).toBe(canForward);
  });

  it("are false for an empty trail", () => {
    expect(canGoBack(EMPTY_TRAIL)).toBe(false);
    expect(canGoForward(EMPTY_TRAIL)).toBe(false);
  });

  it("name the stops Back and Forward lead to", () => {
    const trail = trailOf(["a", "b", "c"], 1);
    expect(backStop(trail)?.key).toBe("a");
    expect(currentStop(trail)?.key).toBe("b");
    expect(forwardStop(trail)?.key).toBe("c");
    expect(backStop(trailOf(["a"]))).toBeUndefined();
    expect(forwardStop(trailOf(["a"]))).toBeUndefined();
  });
});

describe("jumpTo", () => {
  it("goes straight to a stop without changing the trail", () => {
    const start = trailOf(["a", "b", "c", "d"]);
    const trail = jumpTo(start, "b");
    expect(trail.index).toBe(1);
    expect(keys(trail)).toEqual(["a", "b", "c", "d"]);
    expect(canGoForward(trail)).toBe(true);
  });

  it("ignores a key that is not on the trail, and the current stop", () => {
    const start = trailOf(["a", "b"]);
    expect(jumpTo(start, "nope")).toBe(start);
    expect(jumpTo(start, "b")).toBe(start);
  });
});

describe("positionText", () => {
  it("counts from one", () => {
    expect(positionText(trailOf(["a", "b", "c"]))).toBe("trail 3 of 3");
    expect(positionText(trailOf(["a", "b", "c"], 0))).toBe("trail 1 of 3");
    expect(positionText(trailOf(["a"]))).toBe("trail 1 of 1");
  });

  it("is empty for an empty trail", () => {
    expect(positionText(EMPTY_TRAIL)).toBe("");
  });
});

describe("describe", () => {
  it("fills in one stop and leaves the rest", () => {
    const start = trailOf(["a", "b"]);
    const trail = describeStop(start, "a", { kind: "nowhere", address: "a.zz", title: "a.zz", via: "link" });
    expect(trail.stops[0]).toEqual({ key: "a", kind: "nowhere", address: "a.zz", title: "a.zz", via: "link" });
    expect(trail.stops[1]).toBe(start.stops[1]);
    expect(trail.index).toBe(1);
  });

  it("ignores an unknown key", () => {
    const start = trailOf(["a"]);
    expect(describeStop(start, "x", { kind: "home", title: "Home", via: "typed" })).toBe(start);
  });
});

describe("sync with the browser's entries", () => {
  it("changes nothing when the browser agrees", () => {
    const start = trailOf(["a", "b"]);
    expect(sync(start, [page("a"), page("b")], "b")).toBe(start);
  });

  it("follows the browser's position", () => {
    const trail = sync(trailOf(["a", "b"]), [page("a"), page("b")], "a");
    expect(trail.index).toBe(0);
  });

  it("keeps what is known about a stop and takes new entries as given", () => {
    const start: Trail = { stops: [{ ...page("a"), title: "Known" }], index: 0, dropped: [] };
    const trail = sync(start, [{ ...page("a"), title: "from the URL" }, page("b")], "b");
    expect(trail.stops.map((stop) => stop.title)).toEqual(["Known", "b.zz"]);
    expect(trail.index).toBe(1);
    expect(trail.dropped).toEqual([]);
  });

  it("reports stops the browser dropped, with where they were", () => {
    const start = trailOf(["a", "b", "c", "d"], 1);
    const trail = sync(start, [page("a"), page("b"), page("e")], "e");
    expect(keys(trail)).toEqual(["a", "b", "e"]);
    expect(trail.dropped.map((lost) => [lost.stop.key, lost.position, lost.leftFrom])).toEqual([
      ["c", 3, 2],
      ["d", 4, 2],
    ]);
  });

  it("gives the same result as a visit for an ordinary push", () => {
    const start = trailOf(["a", "b", "c"], 0);
    const visited = visit(start, page("z"));
    const synced = sync(start, [page("a"), page("z")], "z");
    expect(synced).toEqual(visited);
    expect(sync(visited, [page("a"), page("z")], "z")).toBe(visited);
  });

  it("treats a trail with nothing in common as new, with nothing dropped", () => {
    const start: Trail = { ...trailOf(["a", "b"]), dropped: [{ stop: page("q"), position: 3, leftFrom: 2 }] };
    const trail = sync(start, [page("x")], "x");
    expect(keys(trail)).toEqual(["x"]);
    expect(trail.dropped).toEqual([]);
  });
});

describe("trailReducer", () => {
  it("replays a session: visit, visit, back, visit somewhere new, back, forward, jump", () => {
    let trail = EMPTY_TRAIL;
    trail = trailReducer(trail, { type: "visit", stop: page("home") });
    trail = trailReducer(trail, { type: "visit", stop: page("a") });
    trail = trailReducer(trail, { type: "visit", stop: page("b") });
    trail = trailReducer(trail, { type: "back" });
    expect(positionText(trail)).toBe("trail 2 of 3");
    trail = trailReducer(trail, { type: "visit", stop: page("c") });
    expect(keys(trail)).toEqual(["home", "a", "c"]);
    expect(trail.dropped.map((lost) => lost.stop.key)).toEqual(["b"]);
    trail = trailReducer(trail, { type: "back" });
    trail = trailReducer(trail, { type: "back" });
    trail = trailReducer(trail, { type: "back" });
    expect(trail.index).toBe(0);
    trail = trailReducer(trail, { type: "forward" });
    expect(currentStop(trail)?.key).toBe("a");
    trail = trailReducer(trail, { type: "jump", key: "c" });
    expect(positionText(trail)).toBe("trail 3 of 3");
    trail = trailReducer(trail, { type: "forward" });
    expect(positionText(trail)).toBe("trail 3 of 3");
    trail = trailReducer(trail, { type: "sync", entries: trail.stops, currentKey: "c" });
    expect(keys(trail)).toEqual(["home", "a", "c"]);
  });
});

describe("URLs", () => {
  it("sends what was typed whole, encoded as one path segment", () => {
    expect(pagePath("tidepool.zz")).toBe("/b/tidepool.zz");
    expect(pagePath("HTTP://Tidepool.zz/")).toBe("/b/HTTP%3A%2F%2FTidepool.zz%2F");
    expect(pagePath("a b?c#d")).toBe("/b/a%20b%3Fc%23d");
  });

  it("names a stop from its URL before the screen has described it", () => {
    expect(stopFromUrl("http://localhost:3000/")).toEqual({ kind: "home", title: "Home" });
    expect(stopFromUrl("http://localhost:3000/b/tidepool.zz")).toEqual({
      kind: "page",
      address: "tidepool.zz",
      title: "tidepool.zz",
    });
    expect(stopFromUrl("http://localhost:3000/search?q=low%20tide")).toEqual({
      kind: "search",
      query: "low tide",
      title: "Search",
    });
    expect(stopFromUrl("/history").kind).toBe("history");
    expect(stopFromUrl("/publish?address=a.zz").kind).toBe("publish");
  });

  it("knows whether a screen belongs to the URL in the address bar", () => {
    const tidepool = { kind: "page", address: "tidepool.zz", title: "Tidepool Notes" } as const;
    expect(stopMatchesUrl(tidepool, "/b/tidepool.zz", "")).toBe(true);
    expect(stopMatchesUrl(tidepool, "/b/saltmarsh.zz", "")).toBe(false);
    expect(stopMatchesUrl(tidepool, "/", "")).toBe(false);
    expect(stopMatchesUrl({ kind: "nowhere", address: "a%41.zz", title: "" }, "/b/a%2541.zz", "")).toBe(true);
    expect(stopMatchesUrl({ kind: "search", query: "tide", title: "Search" }, "/search", "?q=tide")).toBe(true);
    expect(stopMatchesUrl({ kind: "search", query: "tide", title: "Search" }, "/search", "?q=marsh")).toBe(false);
    expect(stopMatchesUrl({ kind: "home", title: "Home" }, "/", "")).toBe(true);
    expect(stopMatchesUrl({ kind: "history", title: "History" }, "/publish", "")).toBe(false);
  });
});

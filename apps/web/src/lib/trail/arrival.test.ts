import { describe, expect, it } from "vitest";
import { visitFor } from "./arrival";
import type { Arrival } from "./types";

const arrival = (partial: Partial<Arrival>): Arrival => ({
  seq: 1,
  type: "push",
  fromKey: null,
  intent: null,
  ...partial,
});

describe("visitFor: which visit an arrival is", () => {
  it("a link clicked in a page: link, with the page it was on", () => {
    expect(
      visitFor(arrival({ intent: { via: "link", from: "saltmarsh.zz", linkText: "pools" } }), "tidepool.zz", undefined),
    ).toEqual({ address: "tidepool.zz", via: "link", from: "saltmarsh.zz" });
  });

  it("a link with no known page before it: link, and no from key at all", () => {
    const visit = visitFor(arrival({ intent: { via: "link" } }), "tidepool.zz", undefined);
    expect(visit).toEqual({ address: "tidepool.zz", via: "link" });
    expect(visit).not.toHaveProperty("from");
    expect(visit).not.toHaveProperty("query");
  });

  it("the address bar: typed, never with from or query", () => {
    const visit = visitFor(arrival({ intent: { via: "typed", from: "saltmarsh.zz" } }), "tidepool.zz", undefined);
    expect(visit).toEqual({ address: "tidepool.zz", via: "typed" });
  });

  it("a direct load of /b/...: typed", () => {
    expect(visitFor(arrival({ type: "load" }), "tidepool.zz", undefined)).toEqual({
      address: "tidepool.zz",
      via: "typed",
    });
  });

  it("a push nobody announced (a plain link of ours): typed", () => {
    expect(visitFor(arrival({ type: "push" }), "tidepool.zz", "saltmarsh.zz")).toEqual({
      address: "tidepool.zz",
      via: "typed",
    });
  });

  it("a search result: search, with the words trimmed and no from", () => {
    expect(
      visitFor(arrival({ intent: { via: "search", query: " low tide ", from: "saltmarsh.zz" } }), "tidepool.zz", undefined),
    ).toEqual({ address: "tidepool.zz", via: "search", query: "low tide" });
  });

  it("a search result with blank words: search, and no query key (the API refuses a blank one)", () => {
    const visit = visitFor(arrival({ intent: { via: "search", query: "   " } }), "tidepool.zz", undefined);
    expect(visit).toEqual({ address: "tidepool.zz", via: "search" });
  });

  it("a query is never sent with another via (the API refuses it)", () => {
    expect(visitFor(arrival({ intent: { via: "history", query: "tide" } }), "tidepool.zz", undefined)).toEqual({
      address: "tidepool.zz",
      via: "history",
    });
  });

  it("a history row: history", () => {
    expect(visitFor(arrival({ intent: { via: "history" } }), "tidepool.zz", undefined)).toEqual({
      address: "tidepool.zz",
      via: "history",
    });
  });

  it("Back, Forward or a jump along the trail: back_forward, from the address left", () => {
    expect(visitFor(arrival({ type: "traverse", fromKey: "k2" }), "tidepool.zz", "seals.zz")).toEqual({
      address: "tidepool.zz",
      via: "back_forward",
      from: "seals.zz",
    });
  });

  it("back from one of the browser's own pages: back_forward with no from", () => {
    expect(visitFor(arrival({ type: "traverse" }), "tidepool.zz", undefined)).toEqual({
      address: "tidepool.zz",
      via: "back_forward",
    });
  });

  it("a reload records nothing", () => {
    expect(visitFor(arrival({ type: "reload" }), "tidepool.zz", undefined)).toBeNull();
  });
});

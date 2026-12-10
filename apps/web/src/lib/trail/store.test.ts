import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisitDraft } from "./arrival";
import { createEntryStorage } from "./entry-storage";
import { createGo, takePendingIntent } from "./intent";
import { currentStop } from "./model";
import { fakeBrowser } from "./fake-browser";
import { createNavigationAdapter, type NavigationAdapter } from "./navigation-adapter";
import { createTrailStore, type TrailStore } from "./store";
import type { StopInfo } from "./types";

/**
 * One tab, as the store sees it: a fake browser (see `fake-browser.ts`) and the
 * real navigation adapter over it. With `navigationApi` the adapter reads
 * `window.navigation`; without, it keeps the list itself. Every test below runs
 * both ways and must come out the same.
 */
function makeTab(startUrl: string, navigationApi: boolean) {
  const browser = fakeBrowser(startUrl, { navigationApi });
  let adapter: NavigationAdapter | null = null;
  const start = (): TrailStore => {
    adapter = createNavigationAdapter(browser.window, browser.session);
    return createTrailStore({ adapter, storage: createEntryStorage(browser.session), location: browser.location });
  };
  return {
    session: browser.session,
    location: browser.location,
    /** The keys of the entries the adapter knows, oldest first. */
    keys: () => adapter!.entries().map((entry) => entry.key),
    /** The router pushes a URL: a new entry after the current one. */
    push: (url: string) => browser.push(url),
    /** The router rewrites the current entry (Next.js does this often), with a state of its own. */
    replace: (url?: string) => browser.replace(url),
    /** The browser's own Back and Forward buttons. */
    go: (delta: number) => browser.go(delta),
    /** The store of the document now loaded. With "reload", the tab is reloaded first. */
    open(type: "navigate" | "reload"): TrailStore {
      if (type === "reload") browser.reload();
      return start();
    },
    /** A new document in the same tab, typed into the real address bar: no event reaches the old store. */
    load(url: string): TrailStore {
      browser.load(url);
      return start();
    },
    /** Back or Forward across a document load. */
    traverseByLoad(delta: number): TrailStore {
      browser.traverseByLoad(delta);
      return start();
    },
  };
}

const ADAPTERS: [string, boolean][] = [
  ["with the Navigation API", true],
  ["without the Navigation API", false],
];

const HOME: StopInfo = { kind: "home", title: "Home" };
const page = (address: string, title = address): StopInfo => ({ kind: "page", address, title, author: "mara" });
const nowhere = (address: string): StopInfo => ({ kind: "nowhere", address, title: address });

describe.each(ADAPTERS)("the trail %s", (_name, navigationApi) => {
const fakeTab = (startUrl: string) => makeTab(startUrl, navigationApi);

describe("the trail store", () => {
  let tab: ReturnType<typeof makeTab>;
  let store: TrailStore;
  let recorded: VisitDraft[];
  const record = (visit: VisitDraft) => void recorded.push(visit);
  const go = createGo({
    push: (path) => tab.push(path),
    currentAddress: () => {
      const stop = currentStop(store.getState().trail);
      return stop?.kind === "page" || stop?.kind === "nowhere" ? stop.address : undefined;
    },
  });
  /** What a mounted screen does: say what the stop is. React may run it more than once. */
  const arrive = (stop: StopInfo) => {
    store.arrive(stop, record);
    store.arrive(stop, record);
  };
  const stops = () => store.getState().trail.stops.map((stop) => stop.address ?? stop.kind);

  beforeEach(() => {
    takePendingIntent();
    recorded = [];
    tab = fakeTab("/");
    store = tab.open("navigate");
    arrive(HOME);
  });

  it("opening Home records nothing: only addresses are visits", () => {
    expect(recorded).toEqual([]);
    expect(stops()).toEqual(["home"]);
    expect(store.getState().ready).toBe(true);
  });

  it("the address bar: one typed visit, however often the screen says it arrived", () => {
    go("tidepool.zz", { via: "typed" });
    arrive(page("tidepool.zz"));
    store.arrive(page("tidepool.zz", "Tidepool Notes"), record);
    expect(recorded).toEqual([{ address: "tidepool.zz", via: "typed" }]);
    expect(currentStop(store.getState().trail)).toMatchObject({ title: "Tidepool Notes", via: "typed" });
  });

  it("a link in a page: link, with the address it was clicked on", () => {
    go("saltmarsh.zz", { via: "typed" });
    arrive(page("saltmarsh.zz"));
    go("tidepool.zz", { via: "link", linkText: "the pools" });
    arrive(page("tidepool.zz"));
    expect(recorded[1]).toEqual({ address: "tidepool.zz", via: "link", from: "saltmarsh.zz" });
    expect(currentStop(store.getState().trail)).toMatchObject({
      via: "link",
      from: "saltmarsh.zz",
      linkText: "the pools",
    });
  });

  it("a search result: search with the words; a history row: history", () => {
    go("tidepool.zz", { via: "search", query: "tide" });
    arrive(page("tidepool.zz"));
    go("birdlog.zz", { via: "history" });
    arrive(page("birdlog.zz"));
    expect(recorded).toEqual([
      { address: "tidepool.zz", via: "search", query: "tide" },
      { address: "birdlog.zz", via: "history" },
    ]);
  });

  it("an address with nothing at it is a stop and a visit like any other", () => {
    go("tidepool.zz", { via: "typed" });
    arrive(page("tidepool.zz"));
    go("seals.zz", { via: "link" });
    arrive(nowhere("seals.zz"));
    expect(recorded[1]).toEqual({ address: "seals.zz", via: "link", from: "tidepool.zz" });
    expect(currentStop(store.getState().trail)).toMatchObject({ kind: "nowhere", address: "seals.zz" });
    expect(store.getState().trail.stops).toHaveLength(3);
  });

  it("the server replacing the URL with the normalised address is still one arrival", () => {
    go("HTTP://Tidepool.ZZ/", { via: "typed" });
    tab.replace("/b/tidepool.zz");
    arrive(page("tidepool.zz"));
    tab.replace();
    arrive(page("tidepool.zz"));
    expect(recorded).toEqual([{ address: "tidepool.zz", via: "typed" }]);
    expect(stops()).toEqual(["home", "tidepool.zz"]);
  });

  it("Back and Forward: back_forward, from the address left, once each", () => {
    go("tidepool.zz", { via: "typed" });
    arrive(page("tidepool.zz"));
    go("seals.zz", { via: "link" });
    arrive(nowhere("seals.zz"));
    recorded = [];

    store.back();
    arrive(page("tidepool.zz"));
    expect(recorded).toEqual([{ address: "tidepool.zz", via: "back_forward", from: "seals.zz" }]);
    expect(store.getState().arrival).toMatchObject({ type: "traverse", direction: "back" });
    // How the stop was first reached is kept.
    expect(currentStop(store.getState().trail)?.via).toBe("typed");

    store.forward();
    arrive(nowhere("seals.zz"));
    expect(recorded[1]).toEqual({ address: "seals.zz", via: "back_forward", from: "tidepool.zz" });
    expect(store.getState().arrival?.direction).toBe("forward");

    store.back();
    store.back();
    arrive(HOME);
    expect(recorded).toHaveLength(2);
    expect(store.getState().trail.stops).toHaveLength(3);
  });

  it("back to an address from one of the browser's own pages has no from", () => {
    go("tidepool.zz", { via: "typed" });
    arrive(page("tidepool.zz"));
    tab.push("/history");
    arrive({ kind: "history", title: "History" });
    store.back();
    arrive(page("tidepool.zz"));
    expect(recorded[1]).toEqual({ address: "tidepool.zz", via: "back_forward" });
  });

  it("a screen that is still up while the URL has moved on is not taken for the arrival", () => {
    go("tidepool.zz", { via: "typed" });
    arrive(page("tidepool.zz"));
    go("saltmarsh.zz", { via: "link" });
    arrive(page("saltmarsh.zz"));
    recorded = [];
    store.back();
    // The old screen re-renders first. It must not be recorded as the stop arrived at.
    arrive(page("saltmarsh.zz"));
    expect(recorded).toEqual([]);
    arrive(page("tidepool.zz"));
    expect(recorded).toEqual([{ address: "tidepool.zz", via: "back_forward", from: "saltmarsh.zz" }]);
    expect(stops()).toEqual(["home", "tidepool.zz", "saltmarsh.zz"]);
  });

  it("jumping to a stop from the trail panel is a traversal", () => {
    go("a.zz", { via: "typed" });
    arrive(page("a.zz"));
    go("b.zz", { via: "link" });
    arrive(page("b.zz"));
    go("c.zz", { via: "link" });
    arrive(page("c.zz"));
    recorded = [];
    store.jumpTo(store.getState().trail.stops[1].key);
    arrive(page("a.zz"));
    expect(recorded).toEqual([{ address: "a.zz", via: "back_forward", from: "c.zz" }]);
    expect(store.getState().trail.index).toBe(1);
  });

  // The router does not push the URL it is already on (see the end to end test), so this needs a real push.
  it("when the browser does push the address you are on again, it is a new stop and a new visit", () => {
    go("a.zz", { via: "typed" });
    arrive(page("a.zz"));
    go("a.zz", { via: "link" });
    arrive(page("a.zz"));
    expect(recorded).toEqual([
      { address: "a.zz", via: "typed" },
      { address: "a.zz", via: "link", from: "a.zz" },
    ]);
    expect(stops()).toEqual(["home", "a.zz", "a.zz"]);
  });

  it("a reload records nothing and keeps the trail and how each stop was reached", () => {
    go("tidepool.zz", { via: "search", query: "tide" });
    arrive(page("tidepool.zz", "Tidepool Notes"));
    recorded = [];
    store = tab.open("reload");
    arrive(page("tidepool.zz", "Tidepool Notes"));
    expect(recorded).toEqual([]);
    expect(stops()).toEqual(["home", "tidepool.zz"]);
    expect(currentStop(store.getState().trail)).toMatchObject({ via: "search", viaQuery: "tide" });
    expect(store.getState().trail.stops[0]).toMatchObject({ kind: "home", title: "Home" });
  });

  it("a direct load of /b/... is typed", () => {
    tab = fakeTab("/b/tidepool.zz");
    store = tab.open("navigate");
    arrive(page("tidepool.zz"));
    expect(recorded).toEqual([{ address: "tidepool.zz", via: "typed" }]);
  });

  it("an intent that never arrived is not pinned on a later navigation", () => {
    go("tidepool.zz", { via: "typed" });
    arrive(page("tidepool.zz"));
    createGo({ push: () => {}, currentAddress: () => undefined })("lost.zz", { via: "search", query: "x" });
    store.back();
    arrive(HOME);
    tab.push("/b/birdlog.zz");
    arrive(page("birdlog.zz"));
    expect(recorded[1]).toEqual({ address: "birdlog.zz", via: "typed" });
  });

  it("going somewhere new from the middle drops what lay ahead and remembers it", () => {
    go("a.zz", { via: "typed" });
    arrive(page("a.zz", "A"));
    go("b.zz", { via: "link" });
    arrive(page("b.zz", "B"));
    go("c.zz", { via: "link" });
    arrive(nowhere("c.zz"));
    store.back();
    arrive(page("b.zz", "B"));
    store.back();
    arrive(page("a.zz", "A"));
    expect(store.getState().trail.dropped).toEqual([]);

    go("d.zz", { via: "link" });
    arrive(page("d.zz", "D"));
    const { trail } = store.getState();
    expect(stops()).toEqual(["home", "a.zz", "d.zz"]);
    expect(trail.index).toBe(2);
    expect(trail.dropped.map((lost) => [lost.stop.address, lost.stop.kind, lost.position, lost.leftFrom])).toEqual([
      ["b.zz", "page", 3, 2],
      ["c.zz", "nowhere", 4, 2],
    ]);
    expect(trail.stops.map((stop) => stop.key)).toEqual(tab.keys());

    // Still remembered after a reload.
    store = tab.open("reload");
    expect(store.getState().trail.dropped.map((lost) => lost.stop.address)).toEqual(["b.zz", "c.zz"]);
  });

  it("notices a drop that happened across a full page load", () => {
    go("a.zz", { via: "typed" });
    arrive(page("a.zz"));
    go("b.zz", { via: "link" });
    arrive(page("b.zz"));
    store.back();
    arrive(page("a.zz"));
    // Typed into the real address bar: a new document, no events for the old store.
    store = tab.load("/b/z.zz");
    arrive(page("z.zz"));
    expect(stops()).toEqual(["home", "a.zz", "z.zz"]);
    expect(store.getState().trail.dropped.map((lost) => [lost.stop.address, lost.position, lost.leftFrom])).toEqual([
      ["b.zz", 3, 2],
    ]);
  });

  it("Back and Forward do nothing at the ends of the trail", () => {
    store.back();
    store.forward();
    expect(store.getState().trail.index).toBe(0);
    expect(store.getState().arrival?.seq).toBe(1);
  });

  it("tells listeners after the change, not during it", async () => {
    const listener = vi.fn();
    store.subscribe(listener);
    tab.push("/b/a.zz");
    expect(listener).not.toHaveBeenCalled();
    expect(store.getState().trail.stops).toHaveLength(2);
    await Promise.resolve();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps named data and scroll per history entry", () => {
    go("a.zz", { via: "typed" });
    arrive(page("a.zz"));
    const key = store.currentKey();
    store.entries.setData(key, "results", { count: 4 });
    store.entries.patch(key, { scrollY: 320 });
    go("b.zz", { via: "link" });
    arrive(page("b.zz"));
    expect(store.entries.getData(store.currentKey(), "results")).toBeUndefined();
    store.back();
    arrive(page("a.zz"));
    expect(store.entries.getData(store.currentKey(), "results")).toEqual({ count: 4 });
    expect(store.entries.read(store.currentKey()).scrollY).toBe(320);
    expect(store.entries.read(store.currentKey()).stop).toMatchObject({ address: "a.zz" });
  });
});

describe("how many pages a search found", () => {
  const search = (query: string): StopInfo => ({ kind: "search", query, title: "Search" });
  const here = (store: TrailStore) => currentStop(store.getState().trail);

  it("is kept with the stop once the results arrive, through Back, Forward and a reload", () => {
    takePendingIntent();
    const tab = fakeTab("/");
    let store = tab.open("navigate");
    const arrive = (stop: StopInfo) => store.arrive(stop, () => undefined);
    arrive(HOME);

    tab.push("/search?q=tide");
    arrive(search("tide"));
    const key = store.currentKey();
    expect(here(store)).toMatchObject({ kind: "search", query: "tide" });
    expect(here(store)?.resultCount).toBeUndefined();

    store.noteResultCount(key, 5);
    expect(here(store)?.resultCount).toBe(5);
    // The screen describing the stop again does not lose it.
    arrive(search("tide"));
    expect(here(store)?.resultCount).toBe(5);

    tab.push("/b/tidepool.zz");
    arrive(page("tidepool.zz"));
    expect(here(store)?.resultCount).toBeUndefined();
    store.back();
    arrive(search("tide"));
    expect(here(store)).toMatchObject({ key, resultCount: 5, via: "search" });

    store = tab.open("reload");
    expect(here(store)).toMatchObject({ key, resultCount: 5 });
    arrive(search("tide"));
    expect(here(store)).toMatchObject({ key, resultCount: 5 });
    expect(store.getState().trail.stops.map((stop) => stop.resultCount)).toEqual([undefined, 5, undefined]);
  });

  it("can be none, changes when the search is asked again, and is only for a search stop", () => {
    takePendingIntent();
    const tab = fakeTab("/");
    const store = tab.open("navigate");
    store.arrive(HOME, () => undefined);
    store.noteResultCount(store.currentKey(), 3);
    expect(here(store)?.resultCount).toBeUndefined();

    tab.push("/search?q=zyzzyva");
    store.arrive(search("zyzzyva"), () => undefined);
    store.noteResultCount(store.currentKey(), 0);
    expect(here(store)?.resultCount).toBe(0);
    store.noteResultCount(store.currentKey(), 1);
    expect(here(store)?.resultCount).toBe(1);
    expect(store.entries.read(store.currentKey()).stop).toMatchObject({ kind: "search", resultCount: 1 });
    expect(store.entries.read(store.currentKey()).stop).not.toHaveProperty("key");
  });
});

describe("where this tab's trail starts", () => {
  it("entries from before the app was opened are not on the trail, and Back stops at ours", () => {
    const tab = fakeTab("/older-1");
    tab.push("/older-2");
    tab.push("/b/tidepool.zz");
    const store = tab.open("navigate");
    const recorded: VisitDraft[] = [];
    store.arrive({ kind: "page", address: "tidepool.zz", title: "Tidepool Notes" }, (visit) => recorded.push(visit));
    expect(store.getState().trail.stops.map((stop) => stop.address)).toEqual(["tidepool.zz"]);
    expect(store.getState().trail.index).toBe(0);
    store.back();
    expect(tab.location().pathname).toBe("/b/tidepool.zz");

    tab.push("/b/saltmarsh.zz");
    expect(store.getState().trail.stops).toHaveLength(2);
    store.back();
    expect(tab.location().pathname).toBe("/b/tidepool.zz");
    store.back();
    expect(tab.location().pathname).toBe("/b/tidepool.zz");
  });

  it("if the real Back button goes behind it, the trail grows to start there", () => {
    const tab = fakeTab("/");
    tab.push("/b/tidepool.zz");
    const store = tab.open("navigate");
    tab.go(-1);
    expect(store.getState().trail.stops.map((stop) => stop.kind)).toEqual(["home", "page"]);
    expect(store.getState().trail.index).toBe(0);
  });
});

describe("across document loads, and what is kept with a stop", () => {
  const page = (address: string): StopInfo => ({ kind: "page", address, title: address, author: "mara" });

  it("Back and Forward across a document load are traversals from the stop that was left", () => {
    takePendingIntent();
    const tab = fakeTab("/");
    const recorded: VisitDraft[] = [];
    const record = (visit: VisitDraft) => void recorded.push(visit);
    let store = tab.open("navigate");
    store.arrive(HOME, record);
    tab.push("/b/a.zz");
    store.arrive(page("a.zz"), record);
    // Typed into the real address bar: a new document.
    store = tab.load("/b/b.zz");
    store.arrive(page("b.zz"), record);
    expect(store.getState().trail.stops.map((stop) => stop.address ?? stop.kind)).toEqual(["home", "a.zz", "b.zz"]);
    expect(store.getState().trail.index).toBe(2);

    store = tab.traverseByLoad(-1);
    expect(store.getState().arrival?.type).toBe("traverse");
    store.arrive(page("a.zz"), record);
    expect(store.getState().trail.index).toBe(1);
    expect(store.getState().trail.stops).toHaveLength(3);
    expect(recorded.at(-1)).toEqual({ address: "a.zz", via: "back_forward", from: "b.zz" });

    // And from there the stops on both sides are still within reach.
    store.forward();
    expect(tab.location().pathname).toBe("/b/b.zz");
    store.jumpTo(store.getState().trail.stops[0].key);
    expect(tab.location().pathname).toBe("/");
    expect(store.getState().trail.index).toBe(0);
  });

  it("a stop dropped from the trail loses its kept page and keeps its name", () => {
    takePendingIntent();
    const tab = fakeTab("/");
    const store = tab.open("navigate");
    const arrive = (stop: StopInfo) => store.arrive(stop, () => undefined);
    arrive(HOME);
    tab.push("/b/a.zz");
    arrive(page("a.zz"));
    const a = store.currentKey();
    expect(store.entries.writeCopy(a, { html: "<p>a</p>" })).toBe(true);
    tab.push("/b/b.zz");
    arrive(page("b.zz"));
    const b = store.currentKey();
    store.entries.writeCopy(b, { html: "<p>b</p>" });
    store.back();
    arrive(page("a.zz"));
    expect(store.entries.readCopy(b)).toEqual({ html: "<p>b</p>" });

    tab.push("/b/c.zz");
    arrive(page("c.zz"));
    expect(store.getState().trail.dropped.map((lost) => lost.stop.address)).toEqual(["b.zz"]);
    expect(store.entries.readCopy(b)).toBeUndefined();
    expect(store.entries.read(b).stop).toMatchObject({ address: "b.zz" });
    expect(store.entries.readCopy(a)).toEqual({ html: "<p>a</p>" });
  });

  it("a drop that happened across a document load is cleaned up when the next document starts", () => {
    takePendingIntent();
    const tab = fakeTab("/");
    let store = tab.open("navigate");
    store.arrive(HOME, () => undefined);
    tab.push("/b/a.zz");
    store.arrive(page("a.zz"), () => undefined);
    const a = store.currentKey();
    store.entries.writeCopy(a, { html: "<p>a</p>" });
    store.back();
    store = tab.load("/b/z.zz");
    expect(store.getState().trail.dropped.map((lost) => lost.stop.address)).toEqual(["a.zz"]);
    expect(store.entries.readCopy(a)).toBeUndefined();
  });

  it("Back, Forward and a jump are refused for a stop that is not on the trail", () => {
    const tab = fakeTab("/");
    const store = tab.open("navigate");
    store.jumpTo("no-such-key");
    store.back();
    store.forward();
    expect(tab.location().pathname).toBe("/");
    expect(store.getState().arrival?.seq).toBe(1);
  });
});

});

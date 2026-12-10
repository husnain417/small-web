import { describe, expect, it } from "vitest";
import { fakeBrowser, memoryStorage } from "./fake-browser";
import {
  HISTORY_TRAIL_KEY,
  STATE_TAG,
  createNavigationAdapter,
  type NavChange,
  type NavigationAdapter,
} from "./navigation-adapter";

const ADAPTERS: [string, boolean][] = [
  ["with the Navigation API", true],
  ["without the Navigation API", false],
];

function open(startUrl: string, navigationApi: boolean, maxEntries?: number) {
  const browser = fakeBrowser(startUrl, { navigationApi, maxEntries });
  const changes: NavChange[] = [];
  let adapter: NavigationAdapter;
  /** The adapter of the document now loaded. */
  const start = () => {
    changes.length = 0;
    adapter = createNavigationAdapter(browser.window, browser.session);
    adapter.subscribe((change) => changes.push(change));
    return adapter;
  };
  start();
  return {
    browser,
    changes,
    start,
    get adapter() {
      return adapter;
    },
    urls: () => adapter.entries().map((entry) => entry.url.replace("http://localhost:3000", "")),
    at: () => adapter.entries().findIndex((entry) => entry.key === adapter.currentKey()),
  };
}

describe.each(ADAPTERS)("the navigation adapter %s", (_name, navigationApi) => {
  it("lists the entries in order and knows which one the tab is on", () => {
    const tab = open("/", navigationApi);
    tab.browser.push("/b/a.zz");
    tab.browser.push("/b/b.zz");
    expect(tab.urls()).toEqual(["/", "/b/a.zz", "/b/b.zz"]);
    expect(tab.at()).toBe(2);
    expect(new Set(tab.adapter.entries().map((entry) => entry.key)).size).toBe(3);
  });

  it("announces a push with the entry left, and a replace as no move at all", () => {
    const tab = open("/", navigationApi);
    const home = tab.adapter.currentKey();
    tab.browser.push("/b/a.zz");
    const a = tab.adapter.currentKey();
    expect(a).not.toBe(home);
    tab.browser.replace("/b/a2.zz");
    tab.browser.replace();
    expect(tab.changes).toEqual([
      { type: "push", fromKey: home },
      { type: "replace", fromKey: a },
      { type: "replace", fromKey: a },
    ]);
    // The entry is the same entry under its new URL.
    expect(tab.adapter.currentKey()).toBe(a);
    expect(tab.urls()).toEqual(["/", "/b/a2.zz"]);
  });

  it("takes the browser's own Back and Forward for traversals, with the entry left", () => {
    const tab = open("/", navigationApi);
    tab.browser.push("/b/a.zz");
    tab.browser.push("/b/b.zz");
    const [home, a, b] = tab.adapter.entries().map((entry) => entry.key);
    tab.changes.length = 0;
    tab.browser.go(-2);
    expect(tab.adapter.currentKey()).toBe(home);
    tab.browser.go(1);
    expect(tab.adapter.currentKey()).toBe(a);
    expect(tab.changes).toEqual([
      { type: "traverse", fromKey: b },
      { type: "traverse", fromKey: home },
    ]);
    expect(tab.urls()).toHaveLength(3);
  });

  it("goes straight to an entry any number of steps away, and nowhere for a key it does not know", () => {
    const tab = open("/", navigationApi);
    for (const address of ["a", "b", "c", "d"]) tab.browser.push(`/b/${address}.zz`);
    const keys = tab.adapter.entries().map((entry) => entry.key);
    tab.adapter.traverseTo(keys[1]);
    expect(tab.browser.location().pathname).toBe("/b/a.zz");
    tab.adapter.traverseTo(keys[4]);
    expect(tab.browser.location().pathname).toBe("/b/d.zz");
    tab.adapter.traverseTo("no-such-key");
    tab.adapter.traverseTo(keys[4]);
    expect(tab.browser.location().pathname).toBe("/b/d.zz");
  });

  it("a push from the middle loses the entries that lay ahead", () => {
    const tab = open("/", navigationApi);
    tab.browser.push("/b/a.zz");
    tab.browser.push("/b/b.zz");
    tab.browser.push("/b/c.zz");
    const before = tab.adapter.entries().map((entry) => entry.key);
    tab.adapter.traverseTo(before[1]);
    tab.browser.push("/b/d.zz");
    expect(tab.urls()).toEqual(["/", "/b/a.zz", "/b/d.zz"]);
    expect(tab.at()).toBe(2);
    const after = tab.adapter.entries().map((entry) => entry.key);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    // A new entry never takes the key of one that was lost.
    expect(before).not.toContain(after[2]);
  });

  it("says how the document was loaded, and keeps every entry's key through a reload", () => {
    const tab = open("/", navigationApi);
    expect(tab.adapter.initial().type).toBe("navigate");
    tab.browser.push("/b/a.zz");
    tab.browser.push("/b/b.zz");
    tab.browser.go(-1);
    const keys = tab.adapter.entries().map((entry) => entry.key);
    const here = tab.adapter.currentKey();

    tab.browser.reload();
    tab.start();
    expect(tab.adapter.initial().type).toBe("reload");
    expect(tab.adapter.entries().map((entry) => entry.key)).toEqual(keys);
    expect(tab.adapter.currentKey()).toBe(here);
    expect(tab.at()).toBe(1);
    // Still able to move both ways.
    tab.adapter.traverseTo(keys[2]);
    expect(tab.browser.location().pathname).toBe("/b/b.zz");
    tab.adapter.traverseTo(keys[0]);
    expect(tab.browser.location().pathname).toBe("/");
  });

  it("a new document from the middle is a new last entry, and what lay ahead is gone", () => {
    const tab = open("/", navigationApi);
    tab.browser.push("/b/a.zz");
    tab.browser.push("/b/b.zz");
    const [, a] = tab.adapter.entries().map((entry) => entry.key);
    tab.browser.go(-1);
    tab.browser.load("/b/z.zz");
    tab.start();
    expect(tab.adapter.initial()).toEqual({ type: "navigate", fromKey: a });
    expect(tab.urls()).toEqual(["/", "/b/a.zz", "/b/z.zz"]);
    expect(tab.at()).toBe(2);
  });

  it("Back across a document load lands on the entry that was there, coming from the one left", () => {
    const tab = open("/", navigationApi);
    tab.browser.push("/b/a.zz");
    const a = tab.adapter.currentKey();
    tab.browser.load("/b/z.zz");
    tab.start();
    const z = tab.adapter.currentKey();
    tab.browser.traverseByLoad(-1);
    tab.start();
    expect(tab.adapter.initial()).toEqual({ type: "back_forward", fromKey: z });
    expect(tab.adapter.currentKey()).toBe(a);
    expect(tab.urls()).toEqual(["/", "/b/a.zz", "/b/z.zz"]);
  });
});

describe("without the Navigation API: how the list is kept", () => {
  it("tags every entry in history.state, and the tag survives the router rewriting the state", () => {
    const tab = open("/", false);
    tab.browser.push("/b/a.zz");
    // Next.js replaces the state of the entry with its own, keeping nothing else.
    tab.browser.replace("/b/a.zz");
    tab.browser.push("/b/b.zz");
    tab.browser.replace();
    const tags = tab.browser.states().map((state) => (state as Record<string, unknown>)[STATE_TAG]);
    expect(tags).toEqual(tab.adapter.entries().map((entry) => entry.key));
    // The router's own state is still there beside the tag.
    for (const state of tab.browser.states().slice(1)) expect(state).toMatchObject({ __NA: true });
  });

  it("keeps the list in sessionStorage, so a reload whose tag was lost still knows where it is", () => {
    const tab = open("/", false);
    tab.browser.push("/b/a.zz");
    const keys = tab.adapter.entries().map((entry) => entry.key);
    expect(JSON.parse(tab.browser.session.getItem(HISTORY_TRAIL_KEY)!)).toMatchObject({ current: keys[1] });
    // Something wipes history.state without going through our wrappers, then the tab is reloaded.
    tab.browser.reload();
    tab.browser.window.history.replaceState(null, "");
    tab.start();
    expect(tab.adapter.currentKey()).toBe(keys[1]);
    expect(tab.adapter.entries().map((entry) => entry.key)).toEqual(keys);
    expect((tab.browser.window.history.state as Record<string, unknown>)[STATE_TAG]).toBe(keys[1]);
  });

  it("counts steps in the tab's own history, so entries of other sites in between do not throw a jump off", () => {
    const tab = open("/", false);
    tab.browser.push("/b/a.zz");
    const [home, a] = tab.adapter.entries().map((entry) => entry.key);
    // The person leaves for another site (two documents of it), then comes back to us by a link.
    tab.browser.load("/other-site-1");
    tab.browser.load("/other-site-2");
    tab.browser.load("/b/b.zz");
    tab.start();
    expect(tab.urls()).toEqual(["/", "/b/a.zz", "/b/b.zz"]);
    const b = tab.adapter.currentKey();
    tab.browser.push("/b/c.zz");
    // Four steps of real history lie between c and a, three between c and b's neighbour.
    tab.adapter.traverseTo(a);
    expect(tab.browser.location().pathname).toBe("/b/a.zz");
    expect(tab.adapter.currentKey()).toBe(a);
    tab.adapter.traverseTo(b);
    expect(tab.browser.location().pathname).toBe("/b/b.zz");
    tab.adapter.traverseTo(home);
    expect(tab.browser.location().pathname).toBe("/");
  });

  it("an entry from before the app was opened, reached by the real Back button, goes in front", () => {
    const browser = fakeBrowser("/older", { navigationApi: false });
    browser.push("/b/a.zz");
    const adapter = createNavigationAdapter(browser.window, browser.session);
    const a = adapter.currentKey();
    const changes: NavChange[] = [];
    adapter.subscribe((change) => changes.push(change));
    browser.go(-1);
    expect(adapter.entries().map((entry) => entry.url)).toEqual(["http://localhost:3000/older", "http://localhost:3000/b/a.zz"]);
    expect(adapter.currentKey()).toBe(adapter.entries()[0].key);
    expect(changes).toEqual([{ type: "traverse", fromKey: a }]);
    adapter.traverseTo(a);
    expect(browser.location().pathname).toBe("/b/a.zz");
  });

  it("when the browser forgets its oldest entries, the list forgets them too and steps stay right", () => {
    const tab = open("/", false, 4);
    for (const address of ["a", "b", "c", "d", "e"]) tab.browser.push(`/b/${address}.zz`);
    // The tab holds four entries: b, c, d, e.
    expect(tab.browser.urls()).toEqual(["/b/b.zz", "/b/c.zz", "/b/d.zz", "/b/e.zz"]);
    expect(tab.urls()).toEqual(["/b/b.zz", "/b/c.zz", "/b/d.zz", "/b/e.zz"]);
    tab.adapter.traverseTo(tab.adapter.entries()[0].key);
    expect(tab.browser.location().pathname).toBe("/b/b.zz");
    expect(tab.at()).toBe(0);
  });

  it("works with storage switched off, for as long as the document lives", () => {
    const browser = fakeBrowser("/", { navigationApi: false });
    const adapter = createNavigationAdapter(browser.window, null);
    browser.push("/b/a.zz");
    browser.push("/b/b.zz");
    adapter.traverseTo(adapter.entries()[0].key);
    expect(browser.location().pathname).toBe("/");
    browser.push("/b/c.zz");
    expect(adapter.entries().map((entry) => entry.url)).toEqual(["http://localhost:3000/", "http://localhost:3000/b/c.zz"]);
  });

  it("works when storage is full: nothing is thrown", () => {
    const browser = fakeBrowser("/", { navigationApi: false, session: memoryStorage(10) });
    const adapter = createNavigationAdapter(browser.window, browser.session);
    browser.push("/b/a.zz");
    expect(adapter.entries()).toHaveLength(2);
    adapter.traverseTo(adapter.entries()[0].key);
    expect(browser.location().pathname).toBe("/");
  });
});

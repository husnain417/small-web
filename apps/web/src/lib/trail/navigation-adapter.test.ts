import { describe, expect, it, vi } from "vitest";
import { createNavigationAdapter } from "./navigation-adapter";

type Win = Parameters<typeof createNavigationAdapter>[0];

function fakeWindow(timingType: string, navigation?: object): Win {
  const target = new EventTarget();
  return {
    navigation,
    history: { back: vi.fn(), forward: vi.fn() },
    location: { pathname: "/b/a.zz", search: "", href: "http://localhost:3000/b/a.zz" },
    performance: { getEntriesByType: () => [{ type: timingType }] },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  } as unknown as Win;
}

function fakeNavigation() {
  const target = new EventTarget();
  const nav = {
    list: [
      { key: "k1", url: "http://localhost:3000/" },
      { key: "k2", url: "http://localhost:3000/b/a.zz" },
    ],
    currentEntry: { key: "k2", url: "http://localhost:3000/b/a.zz" },
    activation: { from: { key: "k1", url: "http://localhost:3000/" } },
    entries() {
      return nav.list;
    },
    traverseTo: vi.fn(() => ({ committed: Promise.reject(new Error("superseded")), finished: Promise.resolve() })),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    fire(navigationType: string | null, fromKey: string | null) {
      target.dispatchEvent(
        Object.assign(new Event("currententrychange"), { navigationType, from: fromKey ? { key: fromKey } : null }),
      );
    },
  };
  return nav;
}

describe("with the Navigation API", () => {
  it("reads entries, the current key and how the document was loaded", () => {
    const nav = fakeNavigation();
    const adapter = createNavigationAdapter(fakeWindow("back_forward", nav));
    expect(adapter.supported).toBe(true);
    expect(adapter.entries().map((entry) => entry.key)).toEqual(["k1", "k2"]);
    expect(adapter.currentKey()).toBe("k2");
    expect(adapter.initial()).toEqual({ type: "back_forward", fromKey: "k1" });
    expect(createNavigationAdapter(fakeWindow("reload", nav)).initial().type).toBe("reload");
    expect(createNavigationAdapter(fakeWindow("navigate", nav)).initial().type).toBe("navigate");
  });

  it("maps currententrychange onto push, traverse and replace", () => {
    const nav = fakeNavigation();
    const adapter = createNavigationAdapter(fakeWindow("navigate", nav));
    const changes: unknown[] = [];
    const stop = adapter.subscribe((change) => changes.push(change));
    nav.fire("push", "k1");
    nav.fire("traverse", "k2");
    nav.fire("replace", "k2");
    nav.fire(null, null);
    nav.fire("reload", "k2");
    expect(changes).toEqual([
      { type: "push", fromKey: "k1" },
      { type: "traverse", fromKey: "k2" },
      { type: "replace", fromKey: "k2" },
      { type: "replace", fromKey: null },
      { type: "replace", fromKey: "k2" },
    ]);
    stop();
    nav.fire("push", "k1");
    expect(changes).toHaveLength(5);
  });

  it("traverses by key and shrugs off a superseded traversal", async () => {
    const nav = fakeNavigation();
    createNavigationAdapter(fakeWindow("navigate", nav)).traverseTo("k1");
    expect(nav.traverseTo).toHaveBeenCalledWith("k1");
    await new Promise((resolve) => setTimeout(resolve));
  });
});

describe("without the Navigation API", () => {
  it("degrades: one entry known by its URL, Back and Forward through history", () => {
    const win = fakeWindow("navigate");
    const adapter = createNavigationAdapter(win);
    expect(adapter.supported).toBe(false);
    expect(adapter.entries()).toEqual([{ key: "url:/b/a.zz", url: "http://localhost:3000/b/a.zz" }]);
    adapter.back();
    adapter.forward();
    expect(win.history.back).toHaveBeenCalled();
    expect(win.history.forward).toHaveBeenCalled();
  });

  it("takes popstate for a traversal and an unannounced URL change for a push", () => {
    const win = fakeWindow("navigate");
    const adapter = createNavigationAdapter(win);
    const changes: unknown[] = [];
    adapter.subscribe((change) => changes.push(change));

    (win.location as { pathname: string }).pathname = "/b/b.zz";
    adapter.poll();
    adapter.poll();
    expect(changes).toEqual([{ type: "push", fromKey: "url:/b/a.zz" }]);

    (win.location as { pathname: string }).pathname = "/b/a.zz";
    (win as unknown as EventTarget).dispatchEvent(new Event("popstate"));
    adapter.poll();
    expect(changes[1]).toEqual({ type: "traverse", fromKey: "url:/b/b.zz" });
    expect(changes).toHaveLength(2);
  });
});

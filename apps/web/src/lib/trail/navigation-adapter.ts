/**
 * The only file that touches the browser's history. It turns the Navigation API
 * (`window.navigation`) into the few things the trail needs. Where the API is
 * missing it degrades: Back and Forward still work through `history`, but the
 * list of entries is unknown, so the trail is only ever the current stop.
 */

export interface AdapterEntry {
  key: string;
  url: string;
}

export interface NavChange {
  /** `replace` changes no position on the trail; the other three are arrivals. */
  type: "push" | "replace" | "traverse";
  fromKey: string | null;
}

export interface NavigationAdapter {
  /** False when the Navigation API is missing. */
  readonly supported: boolean;
  /** Same origin entries of this tab, oldest first. */
  entries(): AdapterEntry[];
  currentKey(): string;
  /** How this document was loaded. */
  initial(): { type: "navigate" | "reload" | "back_forward"; fromKey: string | null };
  subscribe(listener: (change: NavChange) => void): () => void;
  /** Notice a change the browser did not announce. Only the fallback needs it. */
  poll(): void;
  traverseTo(key: string): void;
  back(): void;
  forward(): void;
}

/** The parts of the Navigation API used here, so tests can stand in for it. */
interface NavEntryLike {
  key: string;
  url: string | null;
}
interface NavLike {
  entries(): NavEntryLike[];
  currentEntry: NavEntryLike | null;
  activation?: { from: NavEntryLike | null } | null;
  traverseTo(key: string): unknown;
  addEventListener(type: "currententrychange", listener: (event: Event) => void): void;
  removeEventListener(type: "currententrychange", listener: (event: Event) => void): void;
}

type WindowLike = Pick<Window, "history" | "location" | "performance"> & {
  navigation?: NavLike;
  addEventListener: Window["addEventListener"];
  removeEventListener: Window["removeEventListener"];
};

function loadType(win: WindowLike): "navigate" | "reload" | "back_forward" {
  const [timing] = win.performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (timing?.type === "reload" || timing?.type === "back_forward") return timing.type;
  return "navigate";
}

function withNavigationApi(win: WindowLike, nav: NavLike): NavigationAdapter {
  return {
    supported: true,
    entries: () => nav.entries().map((entry) => ({ key: entry.key, url: entry.url ?? "" })),
    currentKey: () => nav.currentEntry?.key ?? "",
    initial: () => ({ type: loadType(win), fromKey: nav.activation?.from?.key ?? null }),
    subscribe(listener) {
      const onChange = (event: Event) => {
        const { navigationType, from } = event as Event & {
          navigationType?: string | null;
          from?: NavEntryLike | null;
        };
        listener({
          type:
            navigationType === "push" || navigationType === "traverse"
              ? navigationType
              : "replace",
          fromKey: from?.key ?? null,
        });
      };
      nav.addEventListener("currententrychange", onChange);
      return () => nav.removeEventListener("currententrychange", onChange);
    },
    poll() {},
    traverseTo(key) {
      // The returned promises reject when a newer navigation wins. That is not an error here.
      const result = nav.traverseTo(key) as { finished?: Promise<unknown>; committed?: Promise<unknown> };
      result?.committed?.catch(() => {});
      result?.finished?.catch(() => {});
    },
    back: () => win.history.back(),
    forward: () => win.history.forward(),
  };
}

/** Without the Navigation API an entry is known only by its URL. */
function withHistoryOnly(win: WindowLike): NavigationAdapter {
  const keyNow = () => `url:${win.location.pathname}${win.location.search}`;
  const listeners = new Set<(change: NavChange) => void>();
  let lastKey = keyNow();
  const announce = (type: NavChange["type"]) => {
    const fromKey = lastKey;
    lastKey = keyNow();
    for (const listener of listeners) listener({ type, fromKey });
  };
  const onPopState = () => announce("traverse");

  return {
    supported: false,
    entries: () => [{ key: keyNow(), url: win.location.href }],
    currentKey: keyNow,
    initial: () => ({ type: loadType(win), fromKey: null }),
    subscribe(listener) {
      if (listeners.size === 0) win.addEventListener("popstate", onPopState);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) win.removeEventListener("popstate", onPopState);
      };
    },
    poll() {
      // A URL that changed without a popstate was pushed by the router.
      if (keyNow() !== lastKey) announce("push");
    },
    traverseTo() {},
    back: () => win.history.back(),
    forward: () => win.history.forward(),
  };
}

export function createNavigationAdapter(win: WindowLike): NavigationAdapter {
  const nav = win.navigation;
  if (nav && typeof nav.entries === "function" && nav.currentEntry) {
    return withNavigationApi(win, nav);
  }
  return withHistoryOnly(win);
}

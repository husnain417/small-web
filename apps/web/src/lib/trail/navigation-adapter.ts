/**
 * The only file that touches the browser's history. It turns the tab's session
 * history into the few things the trail needs, in one of two ways behind one
 * interface:
 *
 * - `withNavigationApi`: the browser lists the entries itself
 *   (`window.navigation`), each with a key of its own.
 * - `withHistoryOnly`: for a browser without that API. The list is kept here:
 *   every entry is tagged with a key in `history.state`, and the order of the
 *   keys and where each sits in the tab's history are kept in sessionStorage.
 *
 * Both give the same answers to the same questions, so everything built on top
 * (the store, the panel, restore on return) is one code path.
 */

export interface AdapterEntry {
  key: string;
  url: string;
}

export interface NavChange {
  /** `replace` changes no position on the trail; the other two are arrivals. */
  type: "push" | "replace" | "traverse";
  fromKey: string | null;
}

export interface NavigationAdapter {
  /** The entries of this tab that are known, oldest first. */
  entries(): AdapterEntry[];
  currentKey(): string;
  /** How this document was loaded, and the entry the tab was on before, when known. */
  initial(): { type: "navigate" | "reload" | "back_forward"; fromKey: string | null };
  subscribe(listener: (change: NavChange) => void): () => void;
  /** Go straight to an entry, however many steps away. An unknown key does nothing. */
  traverseTo(key: string): void;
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

interface HistoryLike {
  readonly state: unknown;
  readonly length: number;
  pushState(state: unknown, unused: string, url?: string | URL | null): void;
  replaceState(state: unknown, unused: string, url?: string | URL | null): void;
  go(delta?: number): void;
}

export interface WindowLike {
  history: HistoryLike;
  location: { href: string };
  performance: { getEntriesByType(type: string): unknown[] };
  navigation?: unknown;
  addEventListener(type: "popstate", listener: (event: Event) => void): void;
  removeEventListener(type: "popstate", listener: (event: Event) => void): void;
}

type SessionLike = Pick<Storage, "getItem" | "setItem">;

function loadType(win: WindowLike): "navigate" | "reload" | "back_forward" {
  let timing: { type?: string } | undefined;
  try {
    [timing] = win.performance.getEntriesByType("navigation") as { type?: string }[];
  } catch {
    // No navigation timing here: taken for an ordinary load.
  }
  if (timing?.type === "reload" || timing?.type === "back_forward") return timing.type;
  return "navigate";
}

function withNavigationApi(win: WindowLike, nav: NavLike): NavigationAdapter {
  return {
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
    traverseTo(key) {
      if (!nav.entries().some((entry) => entry.key === key)) return;
      // The returned promises reject when a newer navigation wins. That is not an error here.
      const result = nav.traverseTo(key) as { finished?: Promise<unknown>; committed?: Promise<unknown> };
      result?.committed?.catch(() => {});
      result?.finished?.catch(() => {});
    },
  };
}

/** The name of our tag in `history.state`. Its value is the entry's key. */
export const STATE_TAG = "__smallweb";
/** Where the fallback keeps its list, in sessionStorage. */
export const HISTORY_TRAIL_KEY = "smallweb:history-trail";

interface KnownEntry {
  key: string;
  url: string;
  /**
   * Where the entry sits in the tab's whole history, counted from 0. Entries
   * of other sites can lie between ours, so steps are counted with this, not
   * with the place in our own list.
   */
  at: number;
}

interface SavedList {
  list: KnownEntry[];
  current: string;
  next: number;
}

function tagOf(state: unknown): string | null {
  const tag = (state as Record<string, unknown> | null | undefined)?.[STATE_TAG];
  return typeof tag === "string" ? tag : null;
}

function tagged(state: unknown, key: string): Record<string, unknown> {
  return { ...(typeof state === "object" && state !== null ? state : {}), [STATE_TAG]: key };
}

/**
 * Without the Navigation API. The browser will not list a tab's entries, so
 * the list is kept here.
 *
 * - Every entry carries its key in `history.state`. Next.js rewrites
 *   `history.state` on each of its own navigations and keeps what else is in
 *   it only on the first render and on Back and Forward, so `pushState` and
 *   `replaceState` are wrapped: a push gets a new key, a replace keeps the key
 *   of the entry it rewrites. Next.js calls both through `window.history`, and
 *   documents that others may too, so the wrappers see every write.
 * - A push is announced from the wrapper, at once. Back and Forward are read
 *   from `popstate`: the tag of the entry arrived at says which one it is.
 * - A push from the middle cuts the list after the entry left: those are the
 *   stops the browser has thrown away.
 * - `traverseTo` is `history.go(delta)`, with the delta counted in places of
 *   the tab's whole history (`at`), learnt from `history.length` when a
 *   document loads and counted up by one for each push after that.
 */
function withHistoryOnly(win: WindowLike, session: SessionLike | null): NavigationAdapter {
  const history = win.history;
  const listeners = new Set<(change: NavChange) => void>();
  const type = loadType(win);

  const read = (): SavedList | null => {
    try {
      const saved = JSON.parse(session?.getItem(HISTORY_TRAIL_KEY) ?? "null") as SavedList | null;
      if (!saved || !Array.isArray(saved.list) || typeof saved.current !== "string") return null;
      return saved;
    } catch {
      return null;
    }
  };

  const saved = read();
  let list: KnownEntry[] = saved?.list ?? [];
  let next = typeof saved?.next === "number" ? saved.next : 1;
  let current = "";
  let cameFrom: string | null = null;

  const save = (): void => {
    try {
      session?.setItem(HISTORY_TRAIL_KEY, JSON.stringify({ list, current, next } satisfies SavedList));
    } catch {
      // Storage is full or blocked: the list lives as long as this document.
    }
  };
  const newKey = (): string => {
    const key = `h${next}`;
    next += 1;
    return key;
  };
  const find = (key: string | null | undefined): KnownEntry | undefined =>
    key ? list.find((entry) => entry.key === key) : undefined;
  const announce = (change: NavChange): void => {
    for (const listener of [...listeners]) listener(change);
  };

  // The functions as they are now, taken before ours go in.
  const pushBefore = history.pushState;
  const replaceBefore = history.replaceState;

  // Which entry is this document on?
  const tag = tagOf(history.state);
  const known = find(tag);
  if (known) {
    // One we know: a reload, or Back or Forward across a document load.
    current = known.key;
    known.url = win.location.href;
    if (saved && saved.current !== current && find(saved.current)) cameFrom = saved.current;
  } else if (type === "reload" && find(saved?.current)) {
    // The same entry with its tag gone. A reload does not move.
    current = saved!.current;
    replaceBefore.call(history, tagged(history.state, current), "");
  } else {
    current = newKey();
    const here = history.length - 1;
    if (type === "navigate") {
      // A new document reached by going somewhere: it is the last entry of the tab,
      // and whatever of ours sat at this place or after it has been thrown away.
      cameFrom = find(saved?.current) ? saved!.current : null;
      list = [...list.filter((entry) => entry.at < here), { key: current, url: win.location.href, at: here }];
    } else {
      // Arrived by Back, Forward or a reload at an entry never seen. Nothing is known about the rest.
      list = [{ key: current, url: win.location.href, at: here }];
    }
    replaceBefore.call(history, tagged(history.state, current), "");
  }
  save();

  history.pushState = function pushState(state: unknown, unused: string, url?: string | URL | null): void {
    const from = find(current);
    const key = newKey();
    pushBefore.call(history, tagged(state, key), unused, url);
    const at = (from?.at ?? history.length - 2) + 1;
    list = [...list.filter((entry) => entry.at < at), { key, url: win.location.href, at }];
    // A browser keeps only so many entries. Past that the oldest goes and every place moves down.
    const over = at - (history.length - 1);
    if (over > 0) {
      list = list.map((entry) => ({ ...entry, at: entry.at - over })).filter((entry) => entry.at >= 0);
    }
    const fromKey = current;
    current = key;
    save();
    announce({ type: "push", fromKey });
  };

  history.replaceState = function replaceState(state: unknown, unused: string, url?: string | URL | null): void {
    replaceBefore.call(history, tagged(state, current), unused, url);
    const entry = find(current);
    if (entry && entry.url !== win.location.href) {
      entry.url = win.location.href;
      save();
    }
    announce({ type: "replace", fromKey: current });
  };

  const onPopState = (): void => {
    const fromKey = current;
    const arrived = find(tagOf(history.state));
    if (arrived) {
      current = arrived.key;
    } else {
      // An entry without a tag. Every entry after our first has one, so this one lies before it.
      current = newKey();
      list = [{ key: current, url: win.location.href, at: (list[0]?.at ?? 1) - 1 }, ...list];
      replaceBefore.call(history, tagged(history.state, current), "");
    }
    if (current === fromKey) return;
    save();
    announce({ type: "traverse", fromKey });
  };
  win.addEventListener("popstate", onPopState);

  return {
    entries: () => list.map(({ key, url }) => ({ key, url })),
    currentKey: () => current,
    initial: () => ({ type, fromKey: cameFrom }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    traverseTo(key) {
      const from = find(current);
      const to = find(key);
      if (!from || !to || from.at === to.at) return;
      history.go(to.at - from.at);
    },
  };
}

function navigationOf(win: WindowLike): NavLike | null {
  const nav = win.navigation as NavLike | undefined;
  return nav && typeof nav.entries === "function" && nav.currentEntry ? nav : null;
}

/** `session` is sessionStorage, for the list kept when the Navigation API is missing. */
export function createNavigationAdapter(win: WindowLike, session: SessionLike | null = null): NavigationAdapter {
  const nav = navigationOf(win);
  return nav ? withNavigationApi(win, nav) : withHistoryOnly(win, session);
}

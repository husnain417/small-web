/**
 * A stand in for one browser tab, for the trail's unit tests: a list of
 * session history entries with their `history.state`, a position, `popstate`,
 * and, when asked for, the Navigation API over the same list. It behaves as a
 * browser does: a push from the middle throws away the entries ahead, a
 * replace keeps the entry and takes whatever state it is given, a new document
 * starts with untouched `pushState` and `replaceState` and no listeners.
 *
 * Both navigation adapters are built over it, so one set of tests can be run
 * against each.
 */
import type { WindowLike } from "./navigation-adapter";

interface TabEntry {
  /** The Navigation API's key for the entry. Never changes. */
  key: string;
  url: string;
  state: unknown;
}

type LoadType = "navigate" | "reload" | "back_forward";

export interface FakeBrowser {
  /** The window of the document now loaded. A new document has a new history object and no listeners. */
  readonly window: WindowLike;
  /** sessionStorage of the tab. It outlives documents. */
  readonly session: Storage;
  location(): { pathname: string; search: string; href: string };
  /** `history.state` of every entry, oldest first. */
  states(): unknown[];
  urls(): string[];
  index(): number;
  /** The router pushes a URL, as Next.js does: through `window.history`, with a state of its own. */
  push(url: string): void;
  /** The router rewrites the current entry, as Next.js does: its own state only, nothing of anyone else's kept. */
  replace(url?: string): void;
  /** Back or Forward by the browser's own buttons, within the document. */
  go(delta: number): void;
  /** A new document: typed in the real address bar, or a link followed outside the app. Entries ahead are thrown away. */
  load(url: string): void;
  reload(): void;
  /** Back or Forward that crosses into another document (the entry was made by a full load). */
  traverseByLoad(delta: number): void;
}

export const ORIGIN = "http://localhost:3000";

/** sessionStorage, in memory. `quota` is the most characters it holds, keys and values together. */
export function memoryStorage(quota = Number.POSITIVE_INFINITY): Storage {
  const items = new Map<string, string>();
  const size = () => [...items].reduce((sum, [name, value]) => sum + name.length + value.length, 0);
  return {
    getItem: (name: string) => items.get(name) ?? null,
    setItem(name: string, value: string) {
      const before = items.get(name);
      items.set(name, value);
      if (size() > quota) {
        if (before === undefined) items.delete(name);
        else items.set(name, before);
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
    },
    removeItem: (name: string) => void items.delete(name),
    clear: () => items.clear(),
    key: (at: number) => [...items.keys()][at] ?? null,
    get length() {
      return items.size;
    },
  };
}

export function fakeBrowser(
  startUrl: string,
  options: {
    /** True gives the tab `window.navigation`. */
    navigationApi: boolean;
    /** The most entries the tab keeps, as real browsers have. */
    maxEntries?: number;
    session?: Storage;
  },
): FakeBrowser {
  const maxEntries = options.maxEntries ?? Number.POSITIVE_INFINITY;
  const session = options.session ?? memoryStorage();
  const absolute = (url: string) => new URL(url, ORIGIN).href;
  let nextKey = 1;
  const entry = (url: string, state: unknown): TabEntry => {
    const made = { key: `k${nextKey}`, url: absolute(url), state };
    nextKey += 1;
    return made;
  };

  let entries: TabEntry[] = [entry(startUrl, null)];
  let index = 0;
  let loadType: LoadType = "navigate";
  let activatedFrom: TabEntry | null = null;
  let windowEvents = new EventTarget();
  let navigationEvents = new EventTarget();

  const fireEntryChange = (navigationType: string, from: TabEntry) => {
    if (!options.navigationApi) return;
    navigationEvents.dispatchEvent(
      Object.assign(new Event("currententrychange"), { navigationType, from: { key: from.key, url: from.url } }),
    );
  };

  const traverse = (to: number): void => {
    if (to < 0 || to >= entries.length || to === index) return;
    const from = entries[index];
    index = to;
    fireEntryChange("traverse", from);
    windowEvents.dispatchEvent(Object.assign(new Event("popstate"), { state: entries[index].state }));
  };

  const makeHistory = (): WindowLike["history"] => ({
    get state() {
      return entries[index].state;
    },
    get length() {
      return entries.length;
    },
    pushState(state: unknown, _unused: string, url?: string | URL | null) {
      const from = entries[index];
      entries = [...entries.slice(0, index + 1), entry(String(url ?? from.url), state)];
      if (entries.length > maxEntries) entries = entries.slice(entries.length - maxEntries);
      index = entries.length - 1;
      fireEntryChange("push", from);
    },
    replaceState(state: unknown, _unused: string, url?: string | URL | null) {
      const from = entries[index];
      entries = entries.map((each, at) =>
        at === index ? { ...each, state, url: url === undefined || url === null || url === "" ? each.url : absolute(String(url)) } : each,
      );
      fireEntryChange("replace", from);
    },
    go(delta = 0) {
      traverse(index + delta);
    },
  });

  let history = makeHistory();

  const navigation = {
    entries: () => entries.map(({ key, url }) => ({ key, url })),
    get currentEntry() {
      const { key, url } = entries[index];
      return { key, url };
    },
    get activation() {
      return { from: activatedFrom && { key: activatedFrom.key, url: activatedFrom.url } };
    },
    traverseTo(key: string) {
      traverse(entries.findIndex((each) => each.key === key));
      return { committed: Promise.resolve(), finished: Promise.resolve() };
    },
    addEventListener: (type: string, listener: (event: Event) => void) => navigationEvents.addEventListener(type, listener),
    removeEventListener: (type: string, listener: (event: Event) => void) =>
      navigationEvents.removeEventListener(type, listener),
  };

  const newDocument = (type: LoadType, from: TabEntry | null): void => {
    loadType = type;
    activatedFrom = from;
    windowEvents = new EventTarget();
    navigationEvents = new EventTarget();
    history = makeHistory();
  };

  const window: WindowLike = {
    get history() {
      return history;
    },
    get location() {
      return { href: entries[index].url };
    },
    performance: { getEntriesByType: () => [{ type: loadType }] },
    get navigation() {
      return options.navigationApi ? navigation : undefined;
    },
    addEventListener: (type, listener) => windowEvents.addEventListener(type, listener),
    removeEventListener: (type, listener) => windowEvents.removeEventListener(type, listener),
  };

  return {
    window,
    session,
    location() {
      const url = new URL(entries[index].url);
      return { pathname: url.pathname, search: url.search, href: url.href };
    },
    states: () => entries.map((each) => each.state),
    urls: () => entries.map((each) => each.url.slice(ORIGIN.length)),
    index: () => index,
    push: (url) => window.history.pushState({ __NA: true, tree: url }, "", url),
    replace: (url) => window.history.replaceState({ __NA: true, tree: url ?? "same" }, "", url),
    go: (delta) => traverse(index + delta),
    load(url) {
      const from = entries[index];
      entries = [...entries.slice(0, index + 1), entry(url, null)];
      if (entries.length > maxEntries) entries = entries.slice(entries.length - maxEntries);
      index = entries.length - 1;
      newDocument("navigate", from);
    },
    reload() {
      newDocument("reload", entries[index]);
    },
    traverseByLoad(delta) {
      const from = entries[index];
      index += delta;
      newDocument("back_forward", from);
    },
  };
}

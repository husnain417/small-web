/**
 * What is remembered per history entry, kept in sessionStorage under the
 * Navigation API entry key. Not in `history.state`: Next.js owns and overwrites
 * that. sessionStorage lives exactly as long as the tab's history does.
 */
import type { DroppedStop, StopRecord } from "./types";

export interface EntryRecord {
  /** What the stop is and how it was reached. */
  stop?: StopRecord;
  /** The scroll offset of the page view when the person last left it. */
  scrollY?: number;
  /** Anything else a screen wants back on return, by name. See `getData`. */
  data?: Record<string, unknown>;
}

/** The trail as last seen, so drops are noticed even across a full page load. */
export interface SavedTrail {
  /** The entry this tab's trail starts at. Back stops here. */
  first: string;
  keys: string[];
  dropped: DroppedStop[];
}

export interface EntryStorage {
  read(key: string): EntryRecord;
  patch(key: string, patch: Partial<EntryRecord>): void;
  /** A named value kept for one entry, for example a search results snapshot. */
  getData<T>(key: string, name: string): T | undefined;
  setData(key: string, name: string, value: unknown): void;
  readTrail(): SavedTrail | null;
  writeTrail(trail: SavedTrail): void;
  /** Forget entries that are no longer on the trail or among the dropped. */
  prune(keep: Iterable<string>): void;
}

const ENTRY_PREFIX = "smallweb:entry:";
const TRAIL_KEY = "smallweb:trail";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function parse<T>(text: string | null): T | null {
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * `store` is sessionStorage in the browser. Every call survives storage being
 * full or switched off: then nothing is remembered and nothing breaks.
 */
export function createEntryStorage(store: Store | null): EntryStorage {
  const get = (name: string): string | null => {
    try {
      return store?.getItem(name) ?? null;
    } catch {
      return null;
    }
  };
  const set = (name: string, value: unknown): void => {
    try {
      store?.setItem(name, JSON.stringify(value));
    } catch {
      // Storage is full or blocked. The stop is simply not remembered.
    }
  };
  const read = (key: string): EntryRecord =>
    parse<EntryRecord>(get(ENTRY_PREFIX + key)) ?? {};
  const patch = (key: string, change: Partial<EntryRecord>): void =>
    set(ENTRY_PREFIX + key, { ...read(key), ...change });

  return {
    read,
    patch,
    getData<T>(key: string, name: string): T | undefined {
      return read(key).data?.[name] as T | undefined;
    },
    setData(key, name, value) {
      patch(key, { data: { ...read(key).data, [name]: value } });
    },
    readTrail() {
      const saved = parse<SavedTrail>(get(TRAIL_KEY));
      if (!saved || typeof saved.first !== "string" || !Array.isArray(saved.keys)) {
        return null;
      }
      return { ...saved, dropped: Array.isArray(saved.dropped) ? saved.dropped : [] };
    },
    writeTrail(trail) {
      set(TRAIL_KEY, trail);
    },
    prune(keep) {
      if (!store) return;
      const wanted = new Set(keep);
      try {
        const stale: string[] = [];
        for (let at = 0; at < store.length; at += 1) {
          const name = store.key(at);
          if (name?.startsWith(ENTRY_PREFIX) && !wanted.has(name.slice(ENTRY_PREFIX.length))) {
            stale.push(name);
          }
        }
        for (const name of stale) store.removeItem(name);
      } catch {
        // Nothing to tidy if storage cannot be read.
      }
    },
  };
}

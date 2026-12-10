/**
 * What is remembered per history entry, kept in sessionStorage under the
 * entry's key. Not in `history.state`: Next.js owns and overwrites that.
 * sessionStorage lives exactly as long as the tab's history does.
 *
 * Two kinds of record. The entry record is small (what the stop is, a scroll
 * offset, a list a screen wants back) and is what the trail is made of. The
 * kept copy is the page as it was shown at the stop, which can be large. They
 * are stored apart, and when storage runs out the copies give way first: a
 * stop without its copy is fetched again, a trail that could not be written
 * would be lost.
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
  /** The page as it was shown at a stop, or undefined when none is kept. */
  readCopy<T>(key: string): T | undefined;
  /**
   * Keep the page as shown at a stop. False when it could not be kept (too
   * large, storage full or blocked): then nothing is kept for the stop, not
   * even an older copy, and a return to it asks the server.
   */
  writeCopy(key: string, value: unknown): boolean;
  removeCopy(key: string): void;
  /**
   * Forget entries that are no longer on the trail or among the dropped
   * (`keep`), and the kept copies of every stop that is not on the trail
   * (`keepCopies`): a dropped stop keeps its name, not its page.
   */
  prune(keep: Iterable<string>, keepCopies: Iterable<string>): void;
}

const ENTRY_PREFIX = "smallweb:entry:";
const COPY_PREFIX = "smallweb:copy:";
const TRAIL_KEY = "smallweb:trail";
/** A copy longer than this, as stored, is not kept. Pages are at most 200 KB of HTML. */
export const COPY_MAX_CHARS = 600_000;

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
  const names = (prefix: string): string[] => {
    const found: string[] = [];
    if (!store) return found;
    try {
      for (let at = 0; at < store.length; at += 1) {
        const name = store.key(at);
        if (name?.startsWith(prefix)) found.push(name);
      }
    } catch {
      // Storage cannot be read: there is nothing to list.
    }
    return found;
  };
  const remove = (name: string): void => {
    try {
      store?.removeItem(name);
    } catch {
      // Nothing to remove if storage is blocked.
    }
  };
  const tryToSet = (name: string, text: string): boolean => {
    try {
      if (!store) return false;
      store.setItem(name, text);
      return true;
    } catch {
      return false;
    }
  };
  /** Writes, and when there is no room makes some by letting kept copies go, oldest stored first. */
  const setMakingRoom = (name: string, text: string): boolean => {
    if (tryToSet(name, text)) return true;
    for (const copy of names(COPY_PREFIX)) {
      if (copy === name) continue;
      remove(copy);
      if (tryToSet(name, text)) return true;
    }
    return false;
  };
  const set = (name: string, value: unknown): void => {
    // If it still does not fit, or storage is blocked, the stop is simply not remembered.
    setMakingRoom(name, JSON.stringify(value));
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
    readCopy<T>(key: string): T | undefined {
      return parse<T>(get(COPY_PREFIX + key)) ?? undefined;
    },
    writeCopy(key, value) {
      const name = COPY_PREFIX + key;
      const text = JSON.stringify(value);
      if (text.length <= COPY_MAX_CHARS && setMakingRoom(name, text)) return true;
      // Never leave an older copy behind: it would be shown as the page that was left.
      remove(name);
      return false;
    },
    removeCopy(key) {
      remove(COPY_PREFIX + key);
    },
    prune(keep, keepCopies) {
      const wanted = new Set(keep);
      const copies = new Set(keepCopies);
      for (const name of names(ENTRY_PREFIX)) {
        if (!wanted.has(name.slice(ENTRY_PREFIX.length))) remove(name);
      }
      for (const name of names(COPY_PREFIX)) {
        if (!copies.has(name.slice(COPY_PREFIX.length))) remove(name);
      }
    },
  };
}

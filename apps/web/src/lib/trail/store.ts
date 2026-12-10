/**
 * The trail at run time. It listens to the browser through the adapter, keeps
 * the pure model in step with it, remembers each stop in sessionStorage and
 * decides, once per arrival, which visit to record.
 */
import { visitFor, type VisitDraft } from "./arrival";
import { createEntryStorage, type EntryStorage } from "./entry-storage";
import { takePendingIntent } from "./intent";
import {
  EMPTY_TRAIL,
  backStop,
  forwardStop,
  isAddressStop,
  stopFromUrl,
  stopMatchesUrl,
  trailReducer,
} from "./model";
import {
  createNavigationAdapter,
  type AdapterEntry,
  type NavChange,
  type NavigationAdapter,
} from "./navigation-adapter";
import type { Arrival, StopInfo, StopRecord, Trail, TrailStop } from "./types";

export interface TrailState {
  /** False on the server and until the browser's history has been read. */
  ready: boolean;
  trail: Trail;
  /** The most recent arrival in this tab. */
  arrival: Arrival | null;
}

export const SERVER_TRAIL_STATE: TrailState = {
  ready: false,
  trail: EMPTY_TRAIL,
  arrival: null,
};

export interface TrailStore {
  getState(): TrailState;
  subscribe(listener: () => void): () => void;
  /**
   * A screen says what the current stop is. Safe to call any number of times:
   * the stop is described each time, the arrival is handled once, and a screen
   * that does not belong to the current URL is ignored. `record` is called at
   * most once per arrival, with the visit to send.
   */
  arrive(stop: StopInfo, record: (visit: VisitDraft) => void): void;
  back(): void;
  forward(): void;
  jumpTo(key: string): void;
  /**
   * A search screen says how many pages its search found. Kept with the stop,
   * so the trail shows it after Back, Forward and a reload too.
   */
  noteResultCount(key: string, count: number): void;
  /** The key of the current history entry, for per-entry storage. */
  currentKey(): string;
  readonly entries: EntryStorage;
}

function clean<T extends object>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createTrailStore(deps: {
  adapter: NavigationAdapter;
  storage: EntryStorage;
  location: () => { pathname: string; search: string; href: string };
}): TrailStore {
  const { adapter, storage } = deps;
  const listeners = new Set<() => void>();

  let trail: Trail = EMPTY_TRAIL;
  let first = "";
  let seq = 0;
  /** The arrival already handled by `arrive`. This is the guard against recording twice. */
  let handledSeq = 0;
  let arrival: Arrival | null = null;
  let state: TrailState = SERVER_TRAIL_STATE;
  let notifying = false;

  const toStop = (entry: AdapterEntry): TrailStop => ({
    ...(storage.read(entry.key).stop ?? { ...stopFromUrl(entry.url), via: "typed" }),
    key: entry.key,
  });

  /** Make the model agree with the browser. Only our own entries count: the trail starts at `first`. */
  const refresh = (): void => {
    const currentKey = adapter.currentKey();
    let all = adapter.entries();
    if (all.length === 0) all = [{ key: currentKey, url: deps.location().href }];
    let firstAt = all.findIndex((entry) => entry.key === first);
    const currentAt = all.findIndex((entry) => entry.key === currentKey);
    if (firstAt < 0) firstAt = 0;
    // The real Back button can go behind where the app was opened. The trail then starts there.
    if (currentAt >= 0 && currentAt < firstAt) firstAt = currentAt;
    first = all[firstAt].key;
    trail = trailReducer(trail, {
      type: "sync",
      entries: all.slice(firstAt).map(toStop),
      currentKey,
    });
  };

  const publish = (): void => {
    const keys = trail.stops.map((stop) => stop.key);
    storage.writeTrail({ first, keys, dropped: trail.dropped });
    if (state.trail === trail && state.arrival === arrival && state.ready) return;
    state = { ready: true, trail, arrival };
    // The state above is already current for anyone who asks. Listeners are told
    // a moment later: the router changes history while React is committing, and
    // React must not be asked to render from inside that.
    if (notifying) return;
    notifying = true;
    queueMicrotask(() => {
      notifying = false;
      for (const listener of listeners) listener();
    });
  };

  /** Stops that left the trail leave storage too; a dropped stop keeps its name and loses its kept page. */
  const prune = (): void => {
    const onTrail = trail.stops.map((stop) => stop.key);
    storage.prune([...onTrail, ...trail.dropped.map((lost) => lost.stop.key)], onTrail);
  };

  const onChange = (change: NavChange): void => {
    const currentKey = adapter.currentKey();
    if (change.type === "push") {
      const intent = takePendingIntent();
      const entry = adapter.entries().find((item) => item.key === currentKey) ?? {
        key: currentKey,
        url: deps.location().href,
      };
      trail = trailReducer(trail, { type: "visit", stop: toStop(entry) });
      refresh();
      prune();
      seq += 1;
      arrival = { seq, type: "push", fromKey: change.fromKey, intent };
    } else if (change.type === "traverse") {
      // An intent that never arrived must not be pinned on a later navigation.
      takePendingIntent();
      const before = trail.index;
      trail = trailReducer(trail, { type: "jump", key: currentKey });
      refresh();
      seq += 1;
      arrival = {
        seq,
        type: "traverse",
        fromKey: change.fromKey,
        direction: trail.index < before ? "back" : "forward",
        intent: null,
      };
    } else {
      refresh();
    }
    publish();
  };

  const start = (): void => {
    const saved = storage.readTrail();
    if (saved) {
      first = saved.first;
      trail = {
        stops: saved.keys.map((key) => ({
          ...(storage.read(key).stop ?? { kind: "home", title: "Home", via: "typed" }),
          key,
        })),
        index: saved.keys.length - 1,
        dropped: saved.dropped,
      };
    } else {
      first = adapter.currentKey();
    }
    refresh();
    // A new document: stops may have been dropped while no code of ours was running.
    prune();
    const initial = adapter.initial();
    seq = 1;
    arrival = {
      seq,
      type:
        initial.type === "reload"
          ? "reload"
          : initial.type === "back_forward"
            ? "traverse"
            : "load",
      fromKey: initial.fromKey,
      intent: null,
    };
    adapter.subscribe(onChange);
    publish();
  };

  start();

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    arrive(stop, record) {
      const location = deps.location();
      if (!arrival || !stopMatchesUrl(stop, location.pathname, location.search)) return;

      const key = adapter.currentKey();
      const known = storage.read(key).stop;
      let next: StopRecord;

      if (arrival.seq !== handledSeq) {
        handledSeq = arrival.seq;
        const fromStop = arrival.fromKey ? storage.read(arrival.fromKey).stop : undefined;
        const fromAddress = isAddressStop(fromStop) ? fromStop.address : undefined;
        const visit = isAddressStop(stop) ? visitFor(arrival, stop.address, fromAddress) : null;
        if (visit) record(visit);

        if (arrival.type === "push" || arrival.type === "load") {
          const intent = arrival.intent;
          next = {
            ...stop,
            via:
              visit?.via ??
              (stop.kind === "search" ? "search" : arrival.type === "load" ? "typed" : "toolbar"),
            from: visit?.from ?? (stop.kind === "search" ? fromAddress : undefined),
            viaQuery: visit?.query,
            linkText: visit?.via === "link" ? intent?.linkText : undefined,
          };
        } else {
          // Back, Forward and reload return to a stop. How it was first reached stays as it was.
          next = {
            ...stop,
            via: known?.via ?? (arrival.type === "traverse" ? "back_forward" : "typed"),
            from: known?.from,
            viaQuery: known?.viaQuery,
            linkText: known?.linkText,
          };
        }
      } else {
        next = {
          ...stop,
          via: known?.via ?? "typed",
          from: known?.from,
          viaQuery: known?.viaQuery,
          linkText: known?.linkText,
        };
      }

      // A screen does not say how many pages its search found: that is noted apart, and kept.
      if (stop.kind === "search" && known?.kind === "search" && known.query === stop.query) {
        next.resultCount = known.resultCount;
      }
      next = clean(next);
      if (JSON.stringify(next) !== JSON.stringify(known)) storage.patch(key, { stop: next });
      const current = trail.stops.find((item) => item.key === key);
      if (JSON.stringify(current) !== JSON.stringify({ ...next, key })) {
        trail = trailReducer(trail, { type: "describe", key, record: next });
      }
      publish();
    },
    back() {
      const stop = backStop(trail);
      if (stop) adapter.traverseTo(stop.key);
    },
    forward() {
      const stop = forwardStop(trail);
      if (stop) adapter.traverseTo(stop.key);
    },
    jumpTo(key) {
      if (key !== adapter.currentKey() && trail.stops.some((stop) => stop.key === key)) adapter.traverseTo(key);
    },
    noteResultCount(key, count) {
      const stop = trail.stops.find((item) => item.key === key);
      if (!stop || stop.kind !== "search" || stop.resultCount === count) return;
      const record: StopRecord = { ...(storage.read(key).stop ?? stop), resultCount: count };
      delete (record as Partial<TrailStop>).key;
      storage.patch(key, { stop: record });
      trail = trailReducer(trail, { type: "describe", key, record });
      publish();
    },
    currentKey: () => adapter.currentKey(),
    entries: storage,
  };
}

let browserStore: TrailStore | null = null;

/** The one store of this tab. Browser only: call it from effects and event handlers. */
export function getTrailStore(): TrailStore {
  if (!browserStore) {
    let session: Storage | null = null;
    try {
      session = window.sessionStorage;
    } catch {
      session = null;
    }
    browserStore = createTrailStore({
      adapter: createNavigationAdapter(window, session),
      storage: createEntryStorage(session),
      location: () => window.location,
    });
  }
  return browserStore;
}

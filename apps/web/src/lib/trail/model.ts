/**
 * The trail as plain data. No browser, no storage: this is the part unit tests
 * prove. At run time the real tab history is the truth and `store.ts` feeds its
 * events through `trailReducer`, then checks the result against the browser
 * with a `sync`.
 */
import type { DroppedStop, StopInfo, StopRecord, Trail, TrailStop } from "./types";

export const EMPTY_TRAIL: Trail = { stops: [], index: -1, dropped: [] };

export type TrailAction =
  | { type: "visit"; stop: TrailStop }
  | { type: "back" }
  | { type: "forward" }
  | { type: "jump"; key: string }
  | { type: "describe"; key: string; record: StopRecord }
  | { type: "sync"; entries: TrailStop[]; currentKey: string };

/** Arrive somewhere new: the stop goes after the current one and everything ahead is dropped. */
export function visit(trail: Trail, stop: TrailStop): Trail {
  const kept = trail.stops.slice(0, trail.index + 1);
  const ahead = trail.stops.slice(trail.index + 1);
  const dropped: DroppedStop[] = ahead.map((lost, offset) => ({
    stop: lost,
    position: trail.index + 2 + offset,
    leftFrom: trail.index + 1,
  }));
  return {
    stops: [...kept, stop],
    index: kept.length,
    dropped: dropped.length > 0 ? dropped : trail.dropped,
  };
}

export function canGoBack(trail: Trail): boolean {
  return trail.index > 0;
}

export function canGoForward(trail: Trail): boolean {
  return trail.index >= 0 && trail.index < trail.stops.length - 1;
}

/** One stop back. At the first stop nothing happens. */
export function back(trail: Trail): Trail {
  return canGoBack(trail) ? { ...trail, index: trail.index - 1 } : trail;
}

/** One stop forward. At the last stop nothing happens. */
export function forward(trail: Trail): Trail {
  return canGoForward(trail) ? { ...trail, index: trail.index + 1 } : trail;
}

/** Go straight to a stop on the trail. An unknown key changes nothing. */
export function jumpTo(trail: Trail, key: string): Trail {
  const index = trail.stops.findIndex((stop) => stop.key === key);
  return index < 0 || index === trail.index ? trail : { ...trail, index };
}

/** Fill in what a stop is, once its screen has said so. */
export function describe(trail: Trail, key: string, record: StopRecord): Trail {
  if (!trail.stops.some((stop) => stop.key === key)) return trail;
  return {
    ...trail,
    stops: trail.stops.map((stop) =>
      stop.key === key ? { ...record, key } : stop,
    ),
  };
}

/**
 * Make the trail agree with the browser's own list of entries. Stops we already
 * know keep what we know about them; new keys take the entry given. Stops whose
 * keys are gone were dropped by the browser and are reported. If nothing of the
 * old trail is left, this is a new trail and nothing counts as dropped.
 */
export function sync(
  trail: Trail,
  entries: TrailStop[],
  currentKey: string,
): Trail {
  const index = entries.findIndex((entry) => entry.key === currentKey);
  const same =
    index === trail.index &&
    entries.length === trail.stops.length &&
    entries.every((entry, at) => entry.key === trail.stops[at].key);
  if (same) return trail;

  const known = new Map(trail.stops.map((stop) => [stop.key, stop]));
  const keys = new Set(entries.map((entry) => entry.key));
  const stops = entries.map((entry) => known.get(entry.key) ?? entry);
  const anyKept = trail.stops.some((stop) => keys.has(stop.key));

  let dropped = trail.dropped;
  if (!anyKept) {
    dropped = [];
  } else {
    const firstLost = trail.stops.findIndex((stop) => !keys.has(stop.key));
    const lost: DroppedStop[] = [];
    trail.stops.forEach((stop, at) => {
      if (!keys.has(stop.key)) {
        lost.push({ stop, position: at + 1, leftFrom: Math.max(firstLost, 1) });
      }
    });
    if (lost.length > 0) dropped = lost;
  }
  return { stops, index, dropped };
}

export function trailReducer(trail: Trail, action: TrailAction): Trail {
  switch (action.type) {
    case "visit":
      return visit(trail, action.stop);
    case "back":
      return back(trail);
    case "forward":
      return forward(trail);
    case "jump":
      return jumpTo(trail, action.key);
    case "describe":
      return describe(trail, action.key, action.record);
    case "sync":
      return sync(trail, action.entries, action.currentKey);
  }
}

export function currentStop(trail: Trail): TrailStop | undefined {
  return trail.stops[trail.index];
}

export function backStop(trail: Trail): TrailStop | undefined {
  return canGoBack(trail) ? trail.stops[trail.index - 1] : undefined;
}

export function forwardStop(trail: Trail): TrailStop | undefined {
  return canGoForward(trail) ? trail.stops[trail.index + 1] : undefined;
}

/** The counter in the strip, "trail 3 of 3". Empty for an empty trail. */
export function positionText(trail: Trail): string {
  if (trail.index < 0) return "";
  return `trail ${trail.index + 1} of ${trail.stops.length}`;
}

/** Decode one path segment. A segment that is not valid percent encoding is kept as it is. */
export function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The route for an address. What was typed is sent whole; the server normalises it. */
export function pagePath(address: string): string {
  return `/b/${encodeURIComponent(address)}`;
}

export function searchPath(query: string): string {
  return `/search?q=${encodeURIComponent(query)}`;
}

/**
 * What a URL of ours is, before its screen has described itself. Used for
 * entries we have never rendered, so the trail never shows a blank stop.
 */
export function stopFromUrl(url: string): StopInfo {
  let pathname = "/";
  let search = "";
  try {
    const parsed = new URL(url, "http://localhost");
    pathname = parsed.pathname;
    search = parsed.search;
  } catch {
    // Keep the defaults: an unreadable URL is shown as Home.
  }
  if (pathname.startsWith("/b/")) {
    const address = decodeSegment(pathname.slice(3));
    return { kind: "page", address, title: address };
  }
  if (pathname === "/search") {
    const query = new URLSearchParams(search).get("q") ?? "";
    return { kind: "search", query, title: "Search" };
  }
  if (pathname === "/history") return { kind: "history", title: "History" };
  if (pathname === "/publish") return { kind: "publish", title: "Publish" };
  return { kind: "home", title: "Home" };
}

/**
 * Whether a screen belongs to the URL now in the address bar. During a Back or
 * Forward the URL changes before the old screen is replaced, and the old screen
 * must not be taken for the stop that was arrived at.
 */
export function stopMatchesUrl(
  stop: StopInfo,
  pathname: string,
  search: string,
): boolean {
  switch (stop.kind) {
    case "home":
      return pathname === "/";
    case "page":
    case "nowhere":
      return (
        pathname.startsWith("/b/") &&
        decodeSegment(pathname.slice(3)) === stop.address
      );
    case "search":
      return (
        pathname === "/search" &&
        (new URLSearchParams(search).get("q") ?? "").trim() ===
          (stop.query ?? "").trim()
      );
    case "history":
      return pathname === "/history";
    case "publish":
      return pathname === "/publish";
  }
}

/** True for the two kinds that are addresses, and so are recorded as visits. */
export function isAddressStop(
  stop: StopInfo | undefined,
): stop is StopInfo & { address: string } {
  return (
    stop !== undefined &&
    (stop.kind === "page" || stop.kind === "nowhere") &&
    typeof stop.address === "string"
  );
}

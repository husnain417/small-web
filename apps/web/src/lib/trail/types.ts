import type { VisitVia } from "@/lib/api";

/** What a trail stop is. `page` and `nowhere` are addresses; the rest are the browser's own pages. */
export type StopKind =
  | "home"
  | "page"
  | "nowhere"
  | "search"
  | "history"
  | "publish";

/** How a stop was first reached. `toolbar` is for the browser's own pages opened from our controls. */
export type TrailVia = VisitVia | "toolbar";

/** What a screen says about itself. Author strings (title, author) are only ever printed as text. */
export interface StopInfo {
  kind: StopKind;
  /** The normalised address, for `page` and `nowhere`. */
  address?: string;
  /** The words searched, for `search`. */
  query?: string;
  title: string;
  /** The author's name, for `page`. */
  author?: string;
}

/** Everything remembered about one stop. Stored per history entry, without the key. */
export interface StopRecord extends StopInfo {
  via: TrailVia;
  /** The address the person was on when they set off for this stop, when known. */
  from?: string;
  /** The words searched, when the stop was reached from a search result. */
  viaQuery?: string;
  /** The text of the link that was followed, when the stop was reached by a link. */
  linkText?: string;
  /** How many pages a search stop found. Absent until its results have arrived. */
  resultCount?: number;
}

/** A stop on the trail. `key` is the key of its history entry, as the navigation adapter names it. */
export interface TrailStop extends StopRecord {
  key: string;
}

/** A stop the browser threw away because the person set off somewhere new from the middle. */
export interface DroppedStop {
  stop: TrailStop;
  /** Its position on the trail before it was dropped, counted from 1. */
  position: number;
  /** The position of the stop the person set off from, counted from 1. */
  leftFrom: number;
}

export interface Trail {
  /** Oldest first. */
  stops: TrailStop[];
  /** Where the person is. -1 only when the trail is empty. */
  index: number;
  /** The stops dropped by the most recent drop. Empty until something is dropped. */
  dropped: DroppedStop[];
}

/** What the person meant by a navigation they started inside the app. */
export interface Intent {
  via: VisitVia;
  /** The words searched, with `via: "search"`. */
  query?: string;
  /** The text of the link that was clicked, with `via: "link"`. */
  linkText?: string;
}

/** An intent waiting for its arrival, with the address the person set off from. */
export interface PendingIntent extends Intent {
  from?: string;
}

/**
 * One arrival at a history entry. `seq` goes up by one for every push, traversal
 * and document load, and never for a replace, so one arrival is handled once.
 */
export interface Arrival {
  seq: number;
  /** `load` is a fresh document load, `reload` a reload of the same entry. */
  type: "push" | "traverse" | "load" | "reload";
  /** The entry the person was on before, when the browser says. */
  fromKey: string | null;
  /** For traversals, which way along the trail. */
  direction?: "back" | "forward";
  /** The intent set by `go()` just before a push. */
  intent: PendingIntent | null;
}

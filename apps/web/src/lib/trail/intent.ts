/**
 * How the app says why it is navigating. `go()` notes the intent, then pushes
 * the route. The store picks the intent up on the very next push and attaches
 * it to that arrival, so a visit is recorded with the right `via`.
 */
import { pagePath } from "./model";
import type { Intent, PendingIntent } from "./types";

let pending: PendingIntent | null = null;

export function setPendingIntent(intent: PendingIntent): void {
  pending = intent;
}

/** Read the waiting intent and forget it. One intent belongs to one arrival. */
export function takePendingIntent(): PendingIntent | null {
  const intent = pending;
  pending = null;
  return intent;
}

export type Go = (address: string, intent: Intent) => void;

/**
 * Builds `go(address, { via, query })`. `address` is sent as typed or as written
 * in the link: the server normalises it. A blank address goes nowhere.
 */
export function createGo(deps: {
  push: (path: string) => void;
  /** The address the person is on now, if they are on one. */
  currentAddress: () => string | undefined;
}): Go {
  return (address, intent) => {
    const target = address.trim();
    if (target === "") return;
    const from = deps.currentAddress();
    setPendingIntent({ ...intent, ...(from === undefined ? {} : { from }) });
    deps.push(pagePath(target));
  };
}

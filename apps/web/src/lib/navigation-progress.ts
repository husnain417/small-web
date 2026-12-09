/**
 * Whether a navigation of ours has been asked for and has not arrived yet.
 * Next only moves the URL once the new route answers, so the time between a
 * click and that moment is said here: `noteNavigationStart()` when a link of
 * ours is followed or a route is pushed, `noteNavigationEnd()` when the URL
 * has moved. It also ends by itself, so the line can never stay.
 */
const GIVE_UP_MS = 8000;

let pending = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = next ? setTimeout(() => set(false), GIVE_UP_MS) : undefined;
  if (pending === next) return;
  pending = next;
  for (const listener of listeners) listener();
}

export function noteNavigationStart(): void {
  set(true);
}

export function noteNavigationEnd(): void {
  set(false);
}

export function subscribeNavigationPending(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isNavigationPending(): boolean {
  return pending;
}

"use client";

/**
 * Small choices that outlive the tab (who is browsing, whether the trail panel
 * is open) live in localStorage. Read through `useStoredValue` so the server
 * and the first client render agree, and the stored choice arrives right after.
 */
import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

export function readStored(name: string): string | null {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
}

export function writeStored(name: string, value: string): void {
  try {
    window.localStorage.setItem(name, value);
  } catch {
    // The choice lasts until the page is left, which is still useful.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The stored string, or null on the server, during hydration and when nothing is stored. */
export function useStoredValue(name: string): [string | null, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => readStored(name),
    () => null,
  );
  const set = useCallback((next: string) => writeStored(name, next), [name]);
  return [value, set];
}

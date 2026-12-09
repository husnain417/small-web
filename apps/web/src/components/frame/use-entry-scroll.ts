"use client";

import { useEffect, useRef } from "react";
import { getTrailStore } from "@/lib/trail";

const SAVE_MS = 120;

/**
 * Keeps the scroll offset of one of the browser's own screens with its history
 * entry, the way the page view does for an author's page. Put the returned ref
 * on the element that scrolls.
 *
 * `entryKey` is the key of the entry this screen belongs to, or null while that
 * is not known or the tab is already on another entry. `ready` is true once the
 * content that gives the element its height is on screen: the offset is put
 * back then, once. A new entry has nothing stored and starts at the top.
 */
export function useEntryScroll<T extends HTMLElement>(entryKey: string | null, ready: boolean) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const element = ref.current;
    if (entryKey === null || !ready || !element) return;
    const entries = getTrailStore().entries;
    const saved = entries.read(entryKey).scrollY;
    if (saved) element.scrollTop = saved;

    let latest = element.scrollTop;
    let timer: number | undefined;
    const onScroll = () => {
      latest = element.scrollTop;
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        entries.patch(entryKey, { scrollY: latest });
      }, SAVE_MS);
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      element.removeEventListener("scroll", onScroll);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        entries.patch(entryKey, { scrollY: latest });
      }
    };
  }, [entryKey, ready]);

  return ref;
}

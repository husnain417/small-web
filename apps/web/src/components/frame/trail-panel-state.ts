"use client";

import { useStoredValue } from "@/lib/local-storage";

const STORAGE_NAME = "smallweb:trail-panel";

/**
 * Whether the trail panel is open. The choice is remembered (on by default)
 * and is the same on every screen: every screen has the panel.
 */
export function useTrailPanel() {
  const [stored, store] = useStoredValue(STORAGE_NAME);
  const open = stored !== "off";
  return {
    open,
    toggle: () => store(open ? "off" : "on"),
  };
}

"use client";

import { usePathname } from "next/navigation";
import { useStoredValue } from "@/lib/local-storage";

const STORAGE_NAME = "smallweb:trail-panel";

/** The trail panel sits beside pages, Nowhere and search results, and nowhere else. */
export function routeHasTrailPanel(pathname: string): boolean {
  return pathname.startsWith("/b/") || pathname === "/search";
}

/** Whether the trail panel is wanted (remembered, on by default) and whether this route shows it. */
export function useTrailPanel() {
  const pathname = usePathname();
  const [stored, store] = useStoredValue(STORAGE_NAME);
  const wanted = stored !== "off";
  const available = routeHasTrailPanel(pathname);
  return {
    wanted,
    available,
    open: wanted && available,
    toggle: () => store(wanted ? "off" : "on"),
  };
}

"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import {
  isNavigationPending,
  noteNavigationEnd,
  noteNavigationStart,
  subscribeNavigationPending,
} from "@/lib/navigation-progress";
import { getTrailStore } from "@/lib/trail";

const never = () => false;

/** A plain click on a link of ours that leads to another URL of this app. */
function leadsElsewhere(event: MouseEvent): boolean {
  // Not `defaultPrevented`: Next cancels the click of every link it follows itself.
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || (link.target !== "" && link.target !== "_self") || link.hasAttribute("download")) return false;
  const here = window.location;
  return link.origin === here.origin && (link.pathname !== here.pathname || link.search !== here.search);
}

/**
 * The thin line under the toolbar while a navigation is on its way. It starts
 * when a link of ours is clicked (here) or a route is pushed (`go()` and the
 * field call `noteNavigationStart`), and clears when the tab reaches another
 * entry or path. It waits 150 ms before showing, and gives up after a few
 * seconds whatever happens.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const pending = useSyncExternalStore(subscribeNavigationPending, isNavigationPending, never);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (leadsElsewhere(event)) noteNavigationStart();
    };
    document.addEventListener("click", onClick);
    // The trail hears of every entry the tab moves to, a new search on the same path included.
    const unsubscribe = getTrailStore().subscribe(noteNavigationEnd);
    return () => {
      document.removeEventListener("click", onClick);
      unsubscribe();
    };
  }, []);

  useEffect(() => noteNavigationEnd, [pathname]);

  if (!pending) return null;
  return (
    <div
      role="progressbar"
      aria-label="Loading the page"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 animate-appear overflow-hidden"
    >
      <div className="h-full w-full bg-accent/40 motion-safe:w-2/5 motion-safe:animate-progress motion-safe:bg-accent" />
    </div>
  );
}

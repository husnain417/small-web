"use client";

import type { ReactNode } from "react";
import { useStopArrival, useTrail, type StopInfo } from "@/lib/trail";
import { stopMatchesUrl } from "@/lib/trail/model";
import { arrivalNote } from "./arrival-words";
import { Strip } from "./Strip";
import { TrailPanel } from "./TrailPanel";
import { useTrailPanel } from "./trail-panel-state";

/**
 * Everything under the toolbar, for one stop. Every page renders exactly one
 * `Screen`: it draws the strip, the content area and (on the routes that have
 * it) the trail panel, names the stop on the trail and records the visit.
 *
 *   <Screen stop={{ kind: "history", title: "History" }} facts={["set by the browser", "..."]}>
 *     ...the page...
 *   </Screen>
 */
export function Screen({
  stop,
  name,
  facts,
  panel,
  children,
}: {
  /** What this stop is. `kind` decides the strip's label and whether a visit is recorded. */
  stop: StopInfo;
  /** The strip's title when it is not the stop's own title (Nowhere says "No such page"). */
  name?: string;
  /** The strip's two short facts. */
  facts: [ReactNode, ReactNode?];
  /** Extra sections for the trail panel, under the trail. */
  panel?: ReactNode;
  children: ReactNode;
}) {
  useStopArrival(stop);
  const trail = useTrail();
  const trailPanel = useTrailPanel();

  // While Back or Forward is still loading, the trail is already on another stop.
  const current = trail.current;
  const mine =
    current !== undefined &&
    typeof window !== "undefined" &&
    stopMatchesUrl(stop, window.location.pathname, window.location.search) &&
    current.kind === stop.kind;

  return (
    <>
      <Strip
        authored={stop.kind === "page"}
        title={name ?? stop.title}
        facts={facts}
        arrival={mine ? arrivalNote(current, trail.arrival) : undefined}
        position={mine ? trail.position : undefined}
      />
      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1 overflow-hidden">{children}</main>
        {trailPanel.open && <TrailPanel current={stop}>{panel}</TrailPanel>}
      </div>
    </>
  );
}

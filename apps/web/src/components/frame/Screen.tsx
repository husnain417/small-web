"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { contentStamp } from "@/lib/content-stamp";
import { getTrailStore, useStopArrival, useTrail, type StopInfo } from "@/lib/trail";
import { stopMatchesUrl } from "@/lib/trail/model";
import { arrivalNote } from "./arrival-words";
import { Strip } from "./Strip";
import { TrailPanel } from "./TrailPanel";
import { useTrailPanel } from "./trail-panel-state";

const STAMP_NAME = "content-stamp";

/** How long the panel stays drawn after it is closed, while it slides away (the slow duration of `globals.css`). */
const PANEL_LEAVE_MS = 240;

/**
 * The trail panel's place at the right of every screen. Its width goes between
 * the panel's and nothing, so the panel slides in from the right and the
 * content beside it reflows with it. Closed, the panel is not drawn at all.
 */
export function TrailPanelPlace({ open, children }: { open: boolean; children: ReactNode }) {
  const [drawn, setDrawn] = useState(open);
  if (open && !drawn) setDrawn(true);
  useEffect(() => {
    if (open || !drawn) return;
    const timer = window.setTimeout(() => setDrawn(false), PANEL_LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [open, drawn]);
  return (
    <div data-open={open} inert={!open} className="m-panel flex">
      {drawn && children}
    </div>
  );
}

/**
 * Everything under the toolbar, for one stop. Every page renders exactly one
 * `Screen`: it draws the strip, the content area and the trail panel, names the stop on the trail and records the visit.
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
  actions,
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
  /** Small buttons at the right end of the strip. */
  actions?: ReactNode;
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

  // Coming back to an entry that was drawn before this tab published, saved or deleted a page:
  // the copy the browser kept may be out of date, so the server is asked again.
  const router = useRouter();
  const entryKey = mine && current ? current.key : null;
  const arrivalType = trail.arrival?.type;
  useEffect(() => {
    if (entryKey === null) return;
    const entries = getTrailStore().entries;
    const now = contentStamp();
    if ((entries.getData<number>(entryKey, STAMP_NAME) ?? 0) === now) return;
    entries.setData(entryKey, STAMP_NAME, now);
    if (arrivalType === "traverse") router.refresh();
  }, [entryKey, arrivalType, router]);

  return (
    <>
      <Strip
        authored={stop.kind === "page"}
        title={name ?? stop.title}
        facts={facts}
        arrival={mine ? arrivalNote(current, trail.arrival) : undefined}
        position={mine ? trail.position : undefined}
        actions={actions}
      />
      <div className="flex min-h-0 flex-1">
        {/* A new screen fades in: opacity only, so nothing shifts and nothing waits. */}
        <main className="m-page relative min-w-0 flex-1 overflow-hidden">{children}</main>
        <TrailPanelPlace open={trailPanel.open}>
          <TrailPanel current={stop}>{panel}</TrailPanel>
        </TrailPanelPlace>
      </div>
    </>
  );
}

"use client";

import type { ReactNode } from "react";
import { Loading, Skeleton, SkeletonLines } from "@/components/ui/Skeleton";
import { TrailPanelPlace } from "./Screen";
import { Strip } from "./Strip";
import { useTrailPanel } from "./trail-panel-state";

/**
 * What a route shows under the toolbar while the server puts the page together
 * (each route's `loading.tsx`). It has the measures of `Screen`: the strip, in
 * a neutral state, the content area with the route's skeleton, and the trail
 * panel's place. It is not a stop and records nothing.
 */
export function RouteLoading({ children }: { children: ReactNode }) {
  const trailPanel = useTrailPanel();
  return (
    <>
      <Strip authored={false} title="Loading" facts={["set by the browser", "the page is on its way"]} />
      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1 overflow-hidden bg-paper">
          <Loading label="Loading the page" className="h-full">
            {children}
          </Loading>
        </main>
        <TrailPanelPlace open={trailPanel.open}>
          <aside
            aria-label="Your trail"
            aria-busy="true"
            className="flex w-[288px] flex-none flex-col overflow-hidden border-l border-rule bg-strip px-5 pt-[18px] pb-5"
          >
            <h2 className="font-serif text-[20px] leading-[26px] font-medium">Your trail</h2>
            <div className="mt-3 animate-appear border-t border-ink pt-3">
              <SkeletonLines count={4} />
              <Skeleton className="mt-8 h-3 w-1/2" />
              <div className="mt-3">
                <SkeletonLines count={3} className="h-3" />
              </div>
            </div>
          </aside>
        </TrailPanelPlace>
      </div>
    </>
  );
}

/** The skeleton of an author's page or of Nowhere: a title and a few paragraphs. */
export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-[640px] px-10 pt-12">
      <Skeleton className="h-9 w-2/3" />
      <div className="mt-7">
        <SkeletonLines count={4} className="h-4" />
      </div>
      <div className="mt-6">
        <SkeletonLines count={3} className="h-4" />
      </div>
    </div>
  );
}

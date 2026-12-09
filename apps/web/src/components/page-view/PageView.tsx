"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTrailStore, useGo, useTrail } from "@/lib/trail";
import { PageSkeleton } from "@/components/frame/RouteLoading";
import { Loading } from "@/components/ui/Skeleton";
import { LinkReadout } from "./LinkReadout";
import { SandboxedPage } from "./SandboxedPage";

/** The longest the frame is kept out of sight if its document never says it has loaded. */
const FRAME_WAIT_MS = 1500;

/**
 * An author's page in the content area. It joins the sandboxed frame to the
 * browser: a link clicked inside goes through `go()` as a `link` arrival, the
 * link under the pointer is read out in our frame, and the scroll offset is
 * kept per history entry so Back and Forward return to the same place.
 */
export function PageView({ address, title, html }: { address: string; title: string; html: string }) {
  const go = useGo();
  const trail = useTrail();
  const [hovered, setHovered] = useState<string | null>(null);
  /** False until the frame's document has loaded, or a moment has passed: until then the frame is kept out of sight. */
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDrawn(true), FRAME_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // The history entry this view belongs to. During a Back or Forward the trail
  // is already on another stop while this view is still up, so it is only set
  // when the current stop is this address, and it is never unset.
  const current = trail.current;
  const key =
    current && (current.kind === "page" || current.kind === "nowhere") && current.address === address
      ? current.key
      : null;
  const ownKey = useRef<string | null>(null);
  /** Where the page was last seen scrolled to in this entry. Null until it has been scrolled or restored. */
  const lastY = useRef<number | null>(null);
  const scrollTo = useRef<((y: number) => void) | null>(null);

  const save = useCallback((y: number) => {
    lastY.current = y;
    if (ownKey.current !== null) getTrailStore().entries.patch(ownKey.current, { scrollY: y });
  }, []);

  /** Put the page where this entry left it. A new entry has nothing stored and starts at the top. */
  const restore = useCallback(() => {
    if (ownKey.current === null) return;
    scrollTo.current?.(getTrailStore().entries.read(ownKey.current).scrollY ?? 0);
  }, []);

  useEffect(() => {
    if (key === null) return;
    ownKey.current = key;
    lastY.current = null;
    restore();
    // Leaving this entry, for another page or for the same address again: keep where we were.
    return () => {
      if (lastY.current !== null) save(lastY.current);
    };
  }, [key, restore, save]);

  return (
    <div className="relative h-full bg-paper">
      {/* No empty white box while the frame's document loads: skeleton lines on paper until it is there. */}
      {!drawn && (
        <Loading label="Loading the page" className="absolute inset-0">
          <PageSkeleton />
        </Loading>
      )}
      <div className={drawn ? "m-colors h-full" : "h-full opacity-0"}>
        <SandboxedPage
          html={html}
          title={title}
          onFollow={(href, text) => go(href, { via: "link", linkText: text || undefined })}
          onHover={setHovered}
          onReady={(scroll) => {
            scrollTo.current = scroll;
            restore();
            setDrawn(true);
          }}
          onScroll={save}
        />
      </div>
      <LinkReadout href={hovered} />
    </div>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { PageSkeleton, RouteLoading } from "@/components/frame/RouteLoading";
import { actionButton } from "@/components/frame/styles";
import { Spinner } from "@/components/ui/Spinner";
import { failureSentence, lookupSite } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { getTrailStore } from "@/lib/trail";
import { currentStop, isAddressStop } from "@/lib/trail/model";
import { SERVER_TRAIL_STATE, type TrailState } from "@/lib/trail/store";
import { AddressScreen } from "./AddressScreen";
import { changeNotice, changeSince, loadPageCopy, type Change, type PageCopy } from "./page-copy";

/** The longest the route is kept out of sight after a kept page, if the router never says it has caught up. */
const MASK_AT_MOST_MS = 4000;

const subscribe = (listener: () => void) => getTrailStore().subscribe(listener);
const getSnapshot = (): TrailState => getTrailStore().getState();
const getServerSnapshot = (): TrailState => SERVER_TRAIL_STATE;

/**
 * Which entry, if any, is to be drawn from its kept copy: the one the tab has
 * just come back to by Back, Forward or a jump along the trail, when it is an
 * address. A fresh arrival (typed, a link, a search result, a history row) and
 * a reload are never drawn from a copy: they show what the server has now.
 */
export function returnedTo(state: TrailState): { key: string; seq: number } | null {
  if (!state.ready || state.arrival?.type !== "traverse") return null;
  const stop = currentStop(state.trail);
  return stop && isAddressStop(stop) ? { key: stop.key, seq: state.arrival.seq } : null;
}

/**
 * A page gone back to is the page that was left. It is drawn from the copy
 * kept with the stop: at once, without asking anyone. Then the server is asked,
 * quietly, what is at the address now. If that differs the page on screen stays
 * as it is and the strip says so, with a button to show the latest in place.
 */
function KeptPage({ entryKey, kept }: { entryKey: string; kept: PageCopy }) {
  const toast = useToast();
  const [copy, setCopy] = useState(kept);
  const [change, setChange] = useState<Change>("same");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    lookupSite(kept.address).then(
      (latest) => {
        if (!stale) setChange(changeSince(kept, latest));
      },
      // Not said: the page as it was left is still what was asked for.
      () => undefined,
    );
    return () => {
      stale = true;
    };
  }, [kept]);

  /** Draws what is at the address now, in place: the same stop, no new visit. It becomes the kept copy. */
  const showLatest = useCallback(async () => {
    setBusy(true);
    try {
      const latest = await loadPageCopy(kept.address);
      getTrailStore().entries.writeCopy(entryKey, latest);
      setCopy(latest);
      setChange("same");
    } catch (error) {
      toast.error(`The latest version could not be loaded. ${failureSentence(error)}`);
    } finally {
      setBusy(false);
    }
  }, [entryKey, kept.address, toast]);

  const words = changeNotice(change);
  return (
    <AddressScreen
      copy={copy}
      asLeft
      onChanged={() => void showLatest()}
      notice={
        words && (
          <>
            <span>{words}</span>
            <button
              type="button"
              disabled={busy}
              aria-busy={busy ? true : undefined}
              onClick={() => void showLatest()}
              className={`${actionButton} h-[22px]`}
            >
              {busy && <Spinner className="h-3 w-3" />}
              Show latest
            </button>
          </>
        )
      }
    />
  );
}

/**
 * Stands between the layout and whatever route the router has: on a return to
 * an address it draws the kept copy in the route's place. Everything else
 * passes through untouched.
 *
 * The route is still being put together underneath by the router while the
 * kept page is up, and is the page as it is now. So when the tab moves on to a
 * stop that has no kept copy, the route is not shown until the router has
 * caught up with the URL: otherwise the latest version of the page just left
 * would flash by.
 */
export function ReturnGate({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const pathname = usePathname();
  const returned = returnedTo(state);
  const key = returned?.key ?? null;
  const seq = returned?.seq ?? 0;
  // Read once per arrival. Storage may hold nothing (the copy was too large, or storage is full or off):
  // then the route below is shown, which asks the server.
  const kept = useMemo(
    () => (key === null ? undefined : getTrailStore().entries.readCopy<PageCopy>(key)),
    // `seq` is here so that every arrival reads again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, seq],
  );

  const [masked, setMasked] = useState(false);
  const settled = typeof window === "undefined" || pathname === window.location.pathname;
  if (kept && !masked) setMasked(true);
  if (!kept && masked && settled) setMasked(false);
  // Whatever happens, the route is not kept out of sight for long.
  const waiting = masked && !kept;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setMasked(false), MASK_AT_MOST_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  if (kept && key !== null) return <KeptPage key={`${key}:${seq}`} entryKey={key} kept={kept} />;
  if (masked && !settled) {
    return (
      <RouteLoading>
        <PageSkeleton />
      </RouteLoading>
    );
  }
  return children;
}

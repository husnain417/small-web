"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { VIA_ICON } from "@/components/frame/arrival-words";
import { Icon } from "@/components/frame/Icon";
import { formField, label, clearButton, tag, textLink } from "@/components/frame/styles";
import { useEntryScroll } from "@/components/frame/use-entry-scroll";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Loading, Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError, clearVisits, deleteVisit, failureSentence, getVisits, type HistoryItem } from "@/lib/api";
import { countOf, formatTime } from "@/lib/format";
import { usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";
import { getTrailStore, searchPath, useGo, useTrail } from "@/lib/trail";
import {
  ARRIVED_WORD,
  arrivalDetail,
  filterVisits,
  groupByDay,
  putBack,
  rowTitle,
  VIA_CHIPS,
  withLatest,
  type DayGroup,
  type ViaFilter,
} from "./history-model";

export const PAGE_SIZE = 50;
/** Past this many rows the list is no longer kept for a return: sessionStorage is small. */
const KEEP_AT_MOST = 500;
const SNAPSHOT_NAME = "history";

/** The list as the person left it, kept with the history entry so Back returns to the same rows. */
interface HistorySnapshot {
  personId: string;
  items: HistoryItem[];
  nextCursor: string | null;
  text: string;
  via: ViaFilter;
}

interface Loaded {
  personId: string;
  items: HistoryItem[];
  nextCursor: string | null;
}

const COLUMNS = "grid grid-cols-[64px_minmax(0,1fr)_160px_270px_24px] items-center gap-x-4";

/** How long a removed row takes to close up (the base duration of `globals.css`). */
const COLLAPSE_MS = 180;
/** How much history the clear dialog can take away, newest first. `ms` is how far back it reaches; `null` is everything. */
const RANGES = [
  { key: "hour", label: "The last hour", ms: 60 * 60 * 1000 },
  { key: "day", label: "The last 24 hours", ms: 24 * 60 * 60 * 1000 },
  { key: "week", label: "The last 7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  { key: "all", label: "All history", ms: null },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

/** Where the clear dialog is: choosing what to delete, then asked once more with `since` fixed (`null` is everything). */
type Asking = { step: "choose" } | { step: "confirm"; since: Date | null; label: string };

/** A moment as people say it: "9 December 2026, 22:17". */
function moment(at: Date): string {
  return at.toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function Row({ item, onRemove }: { item: HistoryItem; onRemove: (item: HistoryItem) => void }) {
  const go = useGo();
  const row = useRef<HTMLLIElement>(null);
  const leaving = useRef(false);
  const returned = item.via === "back_forward";

  /** The row closes up, then it is taken out of the list. Without motion it is taken out at once. */
  function remove() {
    if (leaving.current) return;
    const box = row.current;
    if (!box || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      onRemove(item);
      return;
    }
    leaving.current = true;
    box.style.height = `${box.offsetHeight}px`;
    box.style.minHeight = "0";
    box.style.overflow = "hidden";
    // Read once, so the browser starts the transition from the full height.
    void box.offsetHeight;
    box.style.transition = `height ${COLLAPSE_MS}ms var(--motion-ease), opacity ${COLLAPSE_MS}ms var(--motion-ease)`;
    box.style.height = "0px";
    box.style.opacity = "0";
    window.setTimeout(() => onRemove(item), COLLAPSE_MS);
  }

  return (
    <li
      ref={row}
      className={`group/row m-colors ${COLUMNS} min-h-[34px] border-b border-hairline whitespace-nowrap hover:bg-row ${returned ? "text-faint" : ""}`}
    >
      <span className={`tabular-nums ${returned ? "" : "text-body"}`}>{formatTime(item.at)}</span>
      <span className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          // Opening a row is a new arrival, by History. It is not a move along the trail.
          onClick={() => go(item.address, { via: "history" })}
          className={`min-w-0 truncate text-left font-serif m-underline ${
            returned
              ? "pl-4 text-[16px] italic"
              : item.exists
                ? "text-[17px] font-medium text-ink"
                : "text-[17px] text-ink italic"
          }`}
        >
          {rowTitle(item)}
        </button>
        {!item.exists && <span className={`${tag} border-accent text-accent`}>Not found</span>}
      </span>
      <span className="truncate font-mono text-[13px]">{item.address}</span>
      <span className="flex min-w-0 items-center gap-[7px]">
        <Icon name={VIA_ICON[item.via]} size={14} />
        <span className={`w-[62px] flex-none ${returned ? "" : "font-semibold"}`}>{ARRIVED_WORD[item.via]}</span>
        {/* Never cut off: a long address or search wraps onto a second line and the row grows. */}
        <span className={`min-w-0 py-[5px] text-[13px] leading-[17px] wrap-anywhere whitespace-normal ${returned ? "" : "text-muted"}`}>
          {item.via === "search" && item.query ? (
            <>
              searched{" "}
              <Link href={searchPath(item.query)} prefetch={false} className={textLink}>
                {item.query}
              </Link>
            </>
          ) : (
            arrivalDetail(item)
          )}
        </span>
      </span>
      {/* Shown when the row is pointed at or the button has focus. Where nothing can hover, it is always shown. */}
      <button
        type="button"
        aria-label={`Remove ${rowTitle(item)} from history`}
        title="Remove from history"
        onClick={remove}
        className="m-colors flex h-6 w-6 items-center justify-center rounded text-muted opacity-0 group-hover/row:opacity-100 hover:bg-hover hover:text-accent focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <Icon name="cross" size={14} />
      </button>
    </li>
  );
}

/** Visits on their way: a day's heading and rows, in the measures of the list. */
function RowsSkeleton() {
  return (
    <Loading label="Loading history">
      <div className="flex h-8 items-center border-b border-dash">
        <Skeleton className="h-[15px] w-[90px]" />
      </div>
      {Array.from({ length: 8 }, (_, at) => (
        <div key={at} className={`${COLUMNS} h-[34px] border-b border-hairline`}>
          <Skeleton className="h-3 w-10" />
          <Skeleton className={`h-[14px] ${at % 3 === 0 ? "w-1/2" : at % 3 === 1 ? "w-2/3" : "w-2/5"}`} />
          <Skeleton className="h-3 w-[110px]" />
          <Skeleton className="h-3 w-[150px]" />
        </div>
      ))}
    </Loading>
  );
}

/** History while its route is on its way. */
export function HistoryLoading() {
  return (
    <div className="flex h-full flex-col px-12 pt-6">
      <div className="flex h-[52px] flex-none items-end border-b-2 border-ink pb-2.5">
        <div className="font-serif text-[34px] leading-[1.1] font-medium tracking-[-0.01em]">History</div>
      </div>
      <div className="flex min-h-0 flex-1 gap-10">
        <div className="w-[220px] flex-none pt-3.5">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="mt-2 h-8 w-full rounded-md" />
        </div>
        <div className="min-w-0 flex-1 pt-7">
          <RowsSkeleton />
        </div>
      </div>
    </div>
  );
}

function Day({
  group,
  onRemove,
}: {
  group: DayGroup;
  onRemove: (item: HistoryItem) => void;
}) {
  return (
    <section aria-labelledby={`day-${group.key}`}>
      <div id={`day-${group.key}`} className="flex h-9 items-baseline gap-2.5 border-b border-dash leading-9">
        <h2 className="font-serif text-[17px] leading-8 font-semibold">{group.title}</h2>
        <span className="text-[13px] text-muted">{group.detail}</span>
        <span className="ml-auto text-[13px] text-muted tabular-nums">{countOf(group.items.length, "visit")}</span>
      </div>
      <ol>
        {group.items.map((item) => (
          <Row key={item.id} item={item} onRemove={onRemove} />
        ))}
      </ol>
    </section>
  );
}

/**
 * History: every page the person browsing has opened, newest first, 50 at a
 * time. The filter field and the chips narrow the rows already loaded; they do
 * not ask the server. More rows load as the end of the list comes into view.
 */
export function HistoryScreen() {
  const { person } = usePerson();
  const personId = person?.id ?? null;
  const trail = useTrail();
  const toast = useToast();

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  /** Counts "Try again", so the first page is asked for once more. */
  const [attempt, setAttempt] = useState(0);
  const [text, setText] = useState("");
  const [via, setVia] = useState<ViaFilter>("all");
  /** True while a page is being fetched, so the end of the list asks once. */
  const busy = useRef(false);
  /** True while rows go on below the fold: the last ones in view are faded. */
  const [below, setBelow] = useState(false);
  /** The list's height and offset just before rows are put on top, so the row in view can stay where it is. */
  const held = useRef<{ height: number; top: number } | null>(null);
  /** The rows on screen, for code that runs when a request answers. */
  const rows = useRef<HistoryItem[] | null>(null);

  const current = trail.current;
  const entryKey = trail.ready && current?.kind === "history" ? current.key : null;
  const mine = loaded !== null && loaded.personId === personId ? loaded : null;
  const scroller = useEntryScroll<HTMLDivElement>(entryKey, mine !== null);

  // First page, or on a return to the entry the list as it was left, then brought up to date.
  useEffect(() => {
    if (entryKey === null || personId === null) return;
    const store = getTrailStore();
    const saved = store.entries.getData<HistorySnapshot>(entryKey, SNAPSHOT_NAME);
    // A return to this entry draws the list as it was left, at once. A new arrival, a reload or another person asks the server.
    const kept = saved && saved.personId === personId && store.getState().arrival?.type !== "reload" ? saved : null;
    // Someone else's list starts at its top.
    if (saved && !kept && saved.personId !== personId) store.entries.patch(entryKey, { scrollY: 0 });
    let stale = false;
    busy.current = true;
    const first: Promise<HistorySnapshot> = kept
      ? Promise.resolve(kept)
      : getVisits({ personId, limit: PAGE_SIZE }).then((page) => ({ personId, ...page, text: "", via: "all" as const }));
    first.then(
      (list) => {
        if (stale) return;
        busy.current = false;
        setFailed(false);
        setMoreFailed(false);
        setLoaded({ personId, items: list.items, nextCursor: list.nextCursor });
        if (!kept) return;
        setText(kept.text);
        setVia(kept.via);
        // The list as it was left is on screen. Now the visits made since, such as the row that was opened.
        getVisits({ personId, limit: PAGE_SIZE }).then(
          (page) => {
            if (stale) return;
            const list = scroller.current;
            const onScreen = rows.current;
            const merged = onScreen && withLatest(onScreen, page.items);
            const grows = merged !== null && merged.length !== onScreen?.length;
            // Rows put on top push the rest down. Scrolled away from the top, the person stays at their row.
            held.current = grows && list && list.scrollTop > 0 ? { height: list.scrollHeight, top: list.scrollTop } : null;
            setLoaded((was) => {
              if (!was || was.personId !== personId) return was;
              const items = withLatest(was.items, page.items);
              return items ? { ...was, items } : { personId, ...page };
            });
          },
          // Not said: the list as it was left is still true, only not current.
          () => undefined,
        );
      },
      () => {
        if (stale) return;
        busy.current = false;
        setFailed(true);
        toast.error("History could not be loaded.");
      },
    );
    return () => {
      stale = true;
      busy.current = false;
    };
  }, [entryKey, personId, toast, scroller, attempt]);

  useEffect(() => {
    rows.current = mine?.items ?? null;
  }, [mine]);

  useLayoutEffect(() => {
    const list = scroller.current;
    const was = held.current;
    held.current = null;
    if (list && was) list.scrollTo({ top: was.top + (list.scrollHeight - was.height), behavior: "instant" });
  }, [loaded, scroller]);

  // Keep what is on screen with the entry, for a return.
  useEffect(() => {
    if (entryKey === null || mine === null || mine.items.length > KEEP_AT_MOST) return;
    const snapshot: HistorySnapshot = { ...mine, text, via };
    getTrailStore().entries.setData(entryKey, SNAPSHOT_NAME, snapshot);
  }, [entryKey, mine, text, via]);

  const loadMore = useCallback(() => {
    if (busy.current || mine === null || mine.nextCursor === null) return;
    busy.current = true;
    setMoreFailed(false);
    const { personId: whose, nextCursor } = mine;
    getVisits({ personId: whose, cursor: nextCursor, limit: PAGE_SIZE }).then(
      (page) => {
        busy.current = false;
        setLoaded((was) =>
          was && was.personId === whose && was.nextCursor === nextCursor
            ? { personId: whose, items: [...was.items, ...page.items], nextCursor: page.nextCursor }
            : was,
        );
      },
      () => {
        busy.current = false;
        setMoreFailed(true);
        toast.error("More history could not be loaded.");
      },
    );
  }, [mine, toast]);

  // Load the next page when the end of the list comes near.
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = mine !== null && mine.nextCursor !== null;
  useEffect(() => {
    const end = sentinel.current;
    if (!end || !hasMore || moreFailed || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root: scroller.current, rootMargin: "0px 0px 400px 0px" },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, moreFailed, loadMore, scroller]);

  // Fade the bottom edge while the end of the list is out of view.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mark = end.current;
    if (!mark || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => setBelow(!entries[entries.length - 1].isIntersecting),
      { root: scroller.current },
    );
    observer.observe(mark);
    return () => observer.disconnect();
  }, [scroller]);

  /** Rows taken off the screen whose delete has not been sent yet: the toast's Undo can still bring them back. */
  const pending = useRef(new Map<string, { item: HistoryItem; personId: string; toastId: number }>());
  /** False once the screen is left: a row that finishes closing then is deleted at once. */
  const alive = useRef(true);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [range, setRange] = useState<RangeKey>("hour");
  const [clearing, setClearing] = useState(false);

  const restore = useCallback((item: HistoryItem, whose: string) => {
    setLoaded((was) => (was && was.personId === whose ? { ...was, items: putBack(was.items, [item]) } : was));
  }, []);

  /** Sends the delete that was waiting for its toast. A refusal puts the row back. */
  const commit = useCallback(
    (id: string, leavingPage = false) => {
      const waiting = pending.current.get(id);
      if (!waiting) return;
      pending.current.delete(id);
      deleteVisit(id, waiting.personId, leavingPage).catch((error: unknown) => {
        // Already gone is what was wanted.
        if (error instanceof ApiError && error.code === "no_such_visit") return;
        restore(waiting.item, waiting.personId);
        toast.error(`Not removed from history. ${failureSentence(error)}`);
      });
    },
    [restore, toast],
  );

  /**
   * One row out of the list. The server cannot undo a delete, so the request
   * waits for as long as the toast is up: Undo cancels it and puts the row back.
   */
  const removeOne = useCallback(
    (item: HistoryItem) => {
      if (personId === null) return;
      setLoaded((was) => (was ? { ...was, items: was.items.filter((other) => other.id !== item.id) } : was));
      if (!alive.current) {
        deleteVisit(item.id, personId, true).catch(() => undefined);
        return;
      }
      const toastId = toast.show("Removed from history", {
        action: {
          label: "Undo",
          onAction: () => {
            if (!pending.current.delete(item.id)) return;
            restore(item, personId);
          },
        },
        onClose: (end) => {
          if (end !== "action") commit(item.id);
        },
      });
      pending.current.set(item.id, { item, personId, toastId });
    },
    [personId, toast, commit, restore],
  );

  // Leaving the screen, the tab or the person: what was waiting is sent at once, and its Undo goes.
  useEffect(() => {
    const waiting = pending.current;
    const flush = () => {
      for (const [id, { toastId }] of [...waiting]) {
        commit(id, true);
        toast.dismiss(toastId);
      }
    };
    alive.current = true;
    window.addEventListener("pagehide", flush);
    return () => {
      alive.current = false;
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [commit, toast, personId]);

  /** Clear history: one request, for everything or for the visits made at `since` or later. */
  async function clear(whose: string, name: string, since: Date | null) {
    try {
      const { deleted } = await clearVisits(whose, since ?? undefined);
      // Rows that were waiting for their toast: the ones in the range went with the rest.
      for (const [id, { toastId }] of [...pending.current]) {
        pending.current.delete(id);
        toast.dismiss(toastId);
      }
      setLoaded((was) =>
        was && was.personId === whose
          ? since === null
            ? { personId: whose, items: [], nextCursor: null }
            : { ...was, items: was.items.filter((item) => new Date(item.at) < since) }
          : was,
      );
      toast.show(
        deleted === 0
          ? `Nothing to clear: ${name} opened no page in that time`
          : `Cleared ${countOf(deleted, "visit")} from ${name}’s history`,
      );
    } catch (error) {
      toast.error(`History was not cleared. ${failureSentence(error)}`);
    }
  }

  /** First box: the choice is fixed to a moment, and the second box asks about exactly that. */
  function chooseRange() {
    const chosen = RANGES.find((each) => each.key === range) ?? RANGES[0];
    setAsking({
      step: "confirm",
      since: chosen.ms === null ? null : new Date(Date.now() - chosen.ms),
      label: chosen.label,
    });
  }

  async function confirmClear() {
    if (asking?.step !== "confirm" || !person) return;
    setClearing(true);
    await clear(person.id, person.name, asking.since);
    setClearing(false);
    setAsking(null);
  }

  const shown = useMemo(() => (mine ? filterVisits(mine.items, text, via) : []), [mine, text, via]);
  const groups = useMemo(() => groupByDay(shown, new Date()), [shown]);
  const filtering = text.trim() !== "" || via !== "all";

  function jumpTo(key: string) {
    document.getElementById(`day-${key}`)?.scrollIntoView({ block: "start" });
  }

  let summary = "";
  if (mine) {
    const all = countOf(mine.items.length, "visit");
    summary = mine.nextCursor === null ? `Showing all ${all}` : `Showing the latest ${all}, more as you scroll`;
    if (filtering) summary = `${shown.length} of ${mine.items.length} loaded ${mine.items.length === 1 ? "visit" : "visits"}`;
  }

  return (
    <div className="flex h-full flex-col bg-paper px-12 pt-6 text-[14px]">
      <div className="flex h-[52px] flex-none items-end justify-between gap-6 border-b-2 border-ink pb-2.5">
        <h1 className="min-w-0 truncate font-serif text-[34px] leading-[1.1] font-medium tracking-[-0.01em]">
          History{" "}
          <span className="text-[18px] font-normal tracking-normal text-muted italic">
            {person ? `every page ${person.name} has opened, newest first` : "nobody is browsing"}
          </span>
        </h1>
        <span className="flex flex-none items-center gap-3">
          <span role="status" className="text-[13px] text-muted tabular-nums">
            {summary}
          </span>
          {mine !== null && mine.items.length > 0 && (
            <button type="button" onClick={() => setAsking({ step: "choose" })} className={clearButton}>
              <Icon name="trash" size={13} />
              Clear history
            </button>
          )}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 gap-10">
        <nav aria-label="Filter history" className="w-[220px] flex-none overflow-y-auto pt-3.5 pb-6">
          <label htmlFor="history-filter" className={`${label} block text-muted`}>
            Filter
          </label>
          <div className={`${formField} mt-1.5 flex h-8 items-center gap-2 px-2.5 text-muted`}>
            <Icon name="filter" size={14} />
            <input
              id="history-filter"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Title or address"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none focus-visible:outline-none"
            />
          </div>

          <div id="arrived-by" className={`${label} mt-[22px] text-muted`}>
            Arrived by
          </div>
          <div role="group" aria-labelledby="arrived-by" className="mt-2 flex flex-wrap gap-1.5 text-[13px]">
            {VIA_CHIPS.map((chip) => {
              const on = via === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setVia(chip.value)}
                  className={`h-[26px] rounded-full border px-[11px] ${
                    on ? "border-ink bg-ink font-semibold text-paper" : "border-field text-ink hover:bg-row"
                  }`}
                >
                  {chip.name}
                </button>
              );
            })}
          </div>

          {groups.length > 0 && (
            <>
              <div className={`${label} mt-6 border-b border-ink pb-1.5 text-muted`}>Jump to a day</div>
              <ul>
                {groups.map((group, at) => (
                  <li key={group.key}>
                    <button
                      type="button"
                      onClick={() => jumpTo(group.key)}
                      className="group flex h-8 w-full items-baseline justify-between gap-2 border-b border-hairline text-left text-ink"
                    >
                      <span
                        className={`min-w-0 truncate font-serif text-[16px] leading-8 m-underline ${
                          at === 0 ? "font-semibold" : "font-medium"
                        }`}
                      >
                        {group.title}
                      </span>
                      <span className="flex-none text-[13px] text-muted tabular-nums">
                        {countOf(group.items.length, "visit")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="mt-[22px] text-[12.5px] leading-[18px] text-muted">
            Lighter rows are Back and Forward. They revisit a page; they do not discover one.
          </p>
          <p className="mt-2.5 text-[12.5px] leading-[18px] text-muted">
            Opening a row counts as a new visit, arrived by History.
          </p>
        </nav>

        <div className="relative min-w-0 flex-1">
          <div
            ref={scroller}
            data-testid="history-list"
            // The offset is adjusted here when rows arrive on top, so the browser must not do it as well.
            className="h-full overflow-y-auto pr-4 pb-8 [scrollbar-gutter:stable] [overflow-anchor:none]"
          >
            <div className={`${COLUMNS} ${label} h-7 border-b border-rule text-muted`}>
              <span>Time</span>
              <span>Page</span>
              <span>Address</span>
              <span>Arrived by</span>
            </div>

            {!person ? (
              <EmptyState
                title="Nobody is browsing, so there is no history to show"
                help="History is kept under a name, and there are no names yet."
                action={{ label: "Go to Home", href: "/" }}
              />
            ) : failed ? (
              <ErrorState
                title="History could not be loaded"
                help="The server that keeps it did not answer."
                onRetry={() => {
                  setFailed(false);
                  setAttempt((was) => was + 1);
                }}
              />
            ) : mine === null ? (
              <RowsSkeleton />
            ) : mine.items.length === 0 ? (
              <EmptyState
                title={<>{person.name} has not opened a page yet</>}
                help={<>Every page {person.name} opens will be listed here.</>}
                action={{ label: "Go to Home", href: "/" }}
              />
            ) : (
              <>
                {groups.map((group) => (
                  <Day
                    key={group.key}
                    group={group}
                    onRemove={removeOne}
                  />
                ))}
                {shown.length === 0 && (
                  <EmptyState
                    title="No visits match this filter"
                    help={hasMore ? "Older visits are still being looked through." : undefined}
                    action={{
                      label: "Clear filter",
                      onClick: () => {
                        setText("");
                        setVia("all");
                      },
                    }}
                  />
                )}
                <div ref={sentinel} />
                {moreFailed ? (
                  <p className="py-4 text-[13px] text-muted">
                    Older visits could not be loaded.{" "}
                    <button type="button" onClick={loadMore} className={textLink}>
                      Try again
                    </button>
                  </p>
                ) : hasMore ? (
                  <p aria-busy="true" className="flex items-center gap-2 py-4 text-[13px] text-muted">
                    <Spinner />
                    Loading older visits
                  </p>
                ) : (
                  <p className="py-4 text-[13px] text-muted">
                    {filtering
                      ? `That is every match among all ${countOf(mine.items.length, "visit")}.`
                      : `The beginning of ${person.name}’s history. ${countOf(mine.items.length, "visit")} in all.`}
                  </p>
                )}
              </>
            )}
            <div ref={end} />
          </div>
          {below && (
            <div
              aria-hidden="true"
              data-testid="history-fade"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[72px] bg-linear-to-b from-paper/0 to-paper to-[88%]"
            />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={asking?.step === "choose"}
        title={<>Clear {person?.name}&rsquo;s history</>}
        confirmLabel="Delete"
        onConfirm={chooseRange}
        onCancel={() => setAsking(null)}
      >
        <span className="block">Choose how far back to delete. Nothing is removed until you confirm.</span>
        <span role="radiogroup" aria-label="How much to delete" className="mt-3 block">
          {RANGES.map((each) => (
            <label
              key={each.key}
              className={`m-colors mt-1.5 flex h-10 cursor-pointer items-center gap-3 rounded-md border px-3 text-[14.5px] font-medium text-ink ${
                range === each.key ? "border-accent bg-accent/10" : "border-field hover:border-dash hover:bg-row"
              }`}
            >
              <input
                type="radio"
                name="clear-range"
                value={each.key}
                checked={range === each.key}
                onChange={() => setRange(each.key)}
                className="accent-accent"
              />
              {each.label}
            </label>
          ))}
        </span>
      </ConfirmDialog>
      <ConfirmDialog
        open={asking?.step === "confirm"}
        title={asking?.step === "confirm" && asking.since === null ? <>Delete all history?</> : <>Delete this history?</>}
        confirmLabel="Delete"
        busyLabel="Deleting"
        busy={clearing}
        onConfirm={() => void confirmClear()}
        onCancel={() => setAsking(null)}
      >
        {asking?.step === "confirm" &&
          (asking.since === null
            ? `Every visit in ${person?.name}’s history will be deleted.`
            : `Every visit ${person?.name} made from ${moment(asking.since)} until now will be deleted (${asking.label.toLowerCase()}). Older visits are kept.`)}{" "}
        The pages themselves are not touched. This cannot be undone.
      </ConfirmDialog>
    </div>
  );
}

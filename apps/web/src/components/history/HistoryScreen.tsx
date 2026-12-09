"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VIA_ICON } from "@/components/frame/arrival-words";
import { Icon } from "@/components/frame/Icon";
import { formField, label, tag, textLink } from "@/components/frame/styles";
import { useEntryScroll } from "@/components/frame/use-entry-scroll";
import { getVisits, type HistoryItem } from "@/lib/api";
import { countOf, formatTime } from "@/lib/format";
import { usePerson } from "@/lib/person";
import { useToast } from "@/lib/toast";
import { getTrailStore, searchPath, useGo, useTrail } from "@/lib/trail";
import {
  ARRIVED_WORD,
  arrivalDetail,
  filterVisits,
  groupByDay,
  rowTitle,
  VIA_CHIPS,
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

const COLUMNS = "grid grid-cols-[64px_minmax(0,1fr)_160px_270px] items-center gap-x-4";

function Row({ item }: { item: HistoryItem }) {
  const go = useGo();
  const returned = item.via === "back_forward";
  return (
    <li className={`${COLUMNS} h-[34px] border-b border-hairline whitespace-nowrap ${returned ? "text-faint" : ""}`}>
      <span className={`tabular-nums ${returned ? "" : "text-body"}`}>{formatTime(item.at)}</span>
      <span className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          // Opening a row is a new arrival, by History. It is not a move along the trail.
          onClick={() => go(item.address, { via: "history" })}
          className={`min-w-0 truncate text-left font-serif hover:underline ${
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
        <span className={`min-w-0 truncate text-[13px] ${returned ? "" : "text-muted"}`}>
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
    </li>
  );
}

function Day({ group }: { group: DayGroup }) {
  return (
    <section aria-labelledby={`day-${group.key}`}>
      <div id={`day-${group.key}`} className="flex h-8 items-baseline gap-2.5 border-b border-dash leading-8">
        <h2 className="font-serif text-[17px] leading-8 font-semibold">{group.title}</h2>
        <span className="text-[13px] text-muted">{group.detail}</span>
        <span className="ml-auto text-[13px] text-muted tabular-nums">{countOf(group.items.length, "visit")}</span>
      </div>
      <ol>
        {group.items.map((item) => (
          <Row key={item.id} item={item} />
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
  const [text, setText] = useState("");
  const [via, setVia] = useState<ViaFilter>("all");
  /** True while a page is being fetched, so the end of the list asks once. */
  const busy = useRef(false);

  const current = trail.current;
  const entryKey = trail.ready && current?.kind === "history" ? current.key : null;
  const mine = loaded !== null && loaded.personId === personId ? loaded : null;

  // First page, or the list as it was left when this is a return to the entry.
  useEffect(() => {
    if (entryKey === null || personId === null) return;
    const store = getTrailStore();
    const saved = store.entries.getData<HistorySnapshot>(entryKey, SNAPSHOT_NAME);
    // A return to this entry draws the list as it was left. A new arrival, a reload or another person asks the server.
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
        if (kept) {
          setText(kept.text);
          setVia(kept.via);
        }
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
  }, [entryKey, personId, toast]);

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

  const scroller = useEntryScroll<HTMLDivElement>(entryKey, mine !== null);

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
        <span role="status" className="flex-none text-[13px] text-muted tabular-nums">
          {summary}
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
                        className={`min-w-0 truncate font-serif text-[16px] leading-8 group-hover:underline ${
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

        <div ref={scroller} data-testid="history-list" className="min-w-0 flex-1 overflow-y-auto pb-8">
          <div className={`${COLUMNS} ${label} h-7 border-b border-rule text-muted`}>
            <span>Time</span>
            <span>Page</span>
            <span>Address</span>
            <span>Arrived by</span>
          </div>

          {!person ? (
            <p className="py-5 font-serif text-[18px] leading-7 text-body">
              Nobody is browsing, so there is no history to show.
            </p>
          ) : failed ? (
            <p role="alert" className="py-5 font-serif text-[18px] leading-7 text-body">
              History could not be loaded. Reload the page to try again.
            </p>
          ) : mine === null ? (
            <p aria-busy="true" className="py-5 font-serif text-[18px] leading-7 text-muted italic">
              Looking back…
            </p>
          ) : mine.items.length === 0 ? (
            <p className="py-5 font-serif text-[18px] leading-7 text-body">
              {person.name} has not opened a page yet. Every page {person.name} opens will be listed here.
            </p>
          ) : (
            <>
              {groups.map((group) => (
                <Day key={group.key} group={group} />
              ))}
              {shown.length === 0 && (
                <p className="py-4 text-[14px] text-muted">
                  No visit loaded so far matches. {hasMore ? "Older visits are still being looked through." : ""}
                </p>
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
                <p aria-busy="true" className="py-4 text-[13px] text-muted italic">
                  Loading older visits…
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
        </div>
      </div>
    </div>
  );
}

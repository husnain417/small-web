"use client";

import { useEffect, useState } from "react";
import { Snippet } from "@/components/common/Snippet";
import { label, matchMark, stagger, tag } from "@/components/frame/styles";
import { useEntryScroll } from "@/components/frame/use-entry-scroll";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Loading, Skeleton } from "@/components/ui/Skeleton";
import { splitMatch } from "@/components/frame/omnibox-model";
import { getSites, searchSites, type SearchResult, type SiteSummary } from "@/lib/api";
import { countOf } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { getTrailStore, useGo, useTrail } from "@/lib/trail";
import { matchPlace, wordInTitle } from "./match-place";

/** The name the results are kept under with the history entry. */
export const SNAPSHOT_NAME = "search-results";

/**
 * What one search showed, kept with its history entry. On a return by Back or
 * Forward the screen is drawn from this and nothing is fetched, so the person
 * finds the list they left even if pages were published meanwhile.
 */
export interface SearchSnapshot {
  query: string;
  results: SearchResult[];
  /** Every site at the time of the search, for the authors and for "Pages without this word". */
  sites: SiteSummary[];
}

type Load = { status: "loading" } | { status: "failed" } | { status: "ready"; snapshot: SearchSnapshot };

function Title({ title, query }: { title: string; query: string }) {
  const [before, match, after] = splitMatch(title, wordInTitle(title, query) ?? "");
  return (
    <>
      {before}
      {match && <mark className={matchMark}>{match}</mark>}
      {after}
    </>
  );
}

function Results({ snapshot }: { snapshot: SearchSnapshot }) {
  const go = useGo();
  const { query, results, sites } = snapshot;
  const authorOf = new Map(sites.map((site) => [site.address, site.author.name]));
  const found = new Set(results.map((result) => result.address));
  const others = sites.filter((site) => !found.has(site.address));

  return (
    <>
      {results.length === 0 ? (
        <EmptyState
          className="border-ink"
          title={
            /\s/.test(query.trim()) ? (
              <>No page uses any of the words {query}</>
            ) : (
              <>
                No page uses the word <span className="italic">{query}</span>
              </>
            )
          }
          help="Search looks for whole words, in titles and in the text. Try fewer or different words."
          action={{ label: "Back to Home", href: "/" }}
        />
      ) : (
        <ol aria-label="Results">
          {results.map((result, at) => (
            <li key={result.address} style={stagger(at)} className="m-rise flex gap-3.5 border-b border-hairline pt-3 pb-[11px] last:border-ink">
              <span className="w-[22px] flex-none pt-1.5 text-[13px] text-muted tabular-nums">{at + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => go(result.address, { via: "search", query })}
                    className="min-w-0 truncate text-left font-serif text-[21px] leading-7 font-medium text-ink m-underline"
                  >
                    <Title title={result.title} query={query} />
                  </button>
                  <span className={`${tag} border-dash text-muted`}>{matchPlace(result.title, query, result.snippet)}</span>
                  <span className="ml-auto flex-none font-mono text-[13.5px]">{result.address}</span>
                  {authorOf.has(result.address) && (
                    <span className="flex-none text-[14px] text-body">by {authorOf.get(result.address)}</span>
                  )}
                </div>
                <p className="mt-[3px] font-serif text-[16.5px] leading-6 text-body">
                  <Snippet segments={result.snippet} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {others.length > 0 && (
        <section aria-labelledby="without-heading" className="pb-8">
          <h2 id="without-heading" className={`${label} mt-4 mb-1 flex justify-between leading-[18px] text-muted`}>
            {results.length === 0 ? "Every page" : "Pages without this word"}
            <span className="text-[12.5px] font-normal tracking-normal normal-case">read and passed over</span>
          </h2>
          <ul className="grid grid-cols-2 gap-x-10 text-muted">
            {others.map((site) => (
              <li key={site.address} className="border-t border-hairline">
                <button
                  type="button"
                  // Not a result of this search: a shortcut the browser offers, recorded as typed.
                  onClick={() => go(site.address, { via: "typed" })}
                  className="group flex h-[27px] w-full items-baseline justify-between gap-3 text-left whitespace-nowrap"
                >
                  <span className="min-w-0 truncate font-serif text-[15px] leading-[27px] m-underline">{site.title}</span>
                  <span className="flex-none font-mono text-[12.5px] leading-[27px]">{site.address}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Results on their way: a few rows in the measures of a result. */
function ResultsSkeleton() {
  return (
    <Loading label="Reading every page">
      {Array.from({ length: 4 }, (_, at) => (
        <div key={at} className="flex gap-3.5 border-b border-hairline pt-3 pb-[11px]">
          <Skeleton className="mt-2 h-3 w-[22px] flex-none" />
          <div className="min-w-0 flex-1">
            <div className="flex h-7 items-center justify-between gap-3">
              <Skeleton className={`h-[18px] ${at % 2 === 0 ? "w-2/5" : "w-1/3"}`} />
              <Skeleton className="h-3 w-[180px]" />
            </div>
            <div className="mt-[3px] flex h-6 items-center">
              <Skeleton className={`h-[13px] ${at % 2 === 0 ? "w-11/12" : "w-4/5"}`} />
            </div>
          </div>
        </div>
      ))}
    </Loading>
  );
}

/** Search while its route is on its way: the heading's place and the result skeletons. */
export function SearchLoading() {
  return (
    <div className="h-full overflow-hidden px-14 pt-6">
      <div className="border-b-2 border-ink pb-2.5">
        <div className="text-[11px] leading-4 font-semibold tracking-[0.1em] text-muted uppercase">Search of all pages</div>
        <div className="mt-0.5 flex h-[44px] items-center">
          <Skeleton className="h-7 w-[240px]" />
        </div>
      </div>
      <ResultsSkeleton />
    </div>
  );
}

/**
 * Search results for `query` (the URL's `q`, trimmed). A new search fetches;
 * a return to this entry draws the snapshot kept with it and puts the scroll
 * offset back.
 */
export function SearchScreen({ query }: { query: string }) {
  const trail = useTrail();
  const toast = useToast();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  /** Counts "Try again", so the search is asked once more. */
  const [attempt, setAttempt] = useState(0);

  // The entry this screen belongs to. Null while the tab is already on another stop.
  const current = trail.current;
  const entryKey =
    trail.ready && current?.kind === "search" && (current.query ?? "").trim() === query ? current.key : null;

  useEffect(() => {
    if (entryKey === null || query === "") return;
    const store = getTrailStore();
    const saved = store.entries.getData<SearchSnapshot>(entryKey, SNAPSHOT_NAME);
    const gaveUp = new AbortController();
    // A return to this entry draws what was kept. A new search, or a reload, asks the server.
    const kept = saved && saved.query === query && store.getState().arrival?.type !== "reload";
    const answer: Promise<SearchSnapshot> = kept
      ? Promise.resolve(saved)
      : Promise.all([searchSites(query, gaveUp.signal), getSites()]).then(([found, sites]) => ({
          query,
          results: found.results,
          sites,
        }));
    answer.then(
      (snapshot) => {
        if (gaveUp.signal.aborted) return;
        if (!kept) store.entries.setData(entryKey, SNAPSHOT_NAME, snapshot);
        store.noteResultCount(entryKey, snapshot.results.length);
        setLoad({ status: "ready", snapshot });
      },
      () => {
        if (gaveUp.signal.aborted) return;
        setLoad({ status: "failed" });
        toast.error("Search could not be reached.");
      },
    );
    return () => gaveUp.abort();
  }, [entryKey, query, toast, attempt]);

  const snapshot = load.status === "ready" ? load.snapshot : null;
  const scroller = useEntryScroll<HTMLDivElement>(entryKey, snapshot !== null);

  let count = "";
  if (snapshot) {
    count =
      snapshot.results.length === 0
        ? "no pages"
        : `${countOf(snapshot.results.length, "page")} of ${snapshot.sites.length}, best match first`;
  }

  return (
    <div ref={scroller} data-testid="search-scroll" className="h-full overflow-auto bg-paper px-14 pt-6">
      <div className="flex items-baseline justify-between gap-6 border-b-2 border-ink pb-2.5">
        <div className="min-w-0">
          <div className="text-[11px] leading-4 font-semibold tracking-[0.1em] text-muted uppercase">Search of all pages</div>
          <h1 className="mt-0.5 font-serif text-[38px] leading-[44px] font-medium tracking-[-0.01em] break-words italic">
            {query === "" ? "Nothing searched yet" : query}
          </h1>
        </div>
        <div role="status" className="flex-none font-serif text-[17px] leading-4 text-body tabular-nums">
          {count}
        </div>
      </div>

      {query === "" ? (
        <EmptyState
          title="Type a word or two in the field above"
          help="Search reads every word of every page, titles included."
          action={{ label: "Back to Home", href: "/" }}
        />
      ) : load.status === "failed" ? (
        <ErrorState
          title="Search could not be reached"
          help="Nothing was searched, so there is nothing to show."
          onRetry={() => {
            setLoad({ status: "loading" });
            setAttempt((was) => was + 1);
          }}
        />
      ) : snapshot ? (
        <Results snapshot={snapshot} />
      ) : (
        <ResultsSkeleton />
      )}
    </div>
  );
}

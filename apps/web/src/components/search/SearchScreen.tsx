"use client";

import { useEffect, useState } from "react";
import { Snippet } from "@/components/common/Snippet";
import { label, matchMark, tag } from "@/components/frame/styles";
import { useEntryScroll } from "@/components/frame/use-entry-scroll";
import { splitMatch } from "@/components/home/suggestions";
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
        <p className="border-b border-ink py-5 font-serif text-[18px] leading-7 text-body">
          No page uses {queryWordsText(query)}. Search looks for whole words, in titles and in the text.
        </p>
      ) : (
        <ol aria-label="Results">
          {results.map((result, at) => (
            <li key={result.address} className="flex gap-3.5 border-b border-hairline pt-3 pb-[11px] last:border-ink">
              <span className="w-[22px] flex-none pt-1.5 text-[13px] text-muted tabular-nums">{at + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => go(result.address, { via: "search", query })}
                    className="min-w-0 truncate text-left font-serif text-[21px] leading-7 font-medium text-ink hover:underline"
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
                  <span className="min-w-0 truncate font-serif text-[15px] leading-[27px] group-hover:underline">{site.title}</span>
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

function queryWordsText(query: string): string {
  return /\s/.test(query.trim()) ? "any of these words" : "this word";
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
  }, [entryKey, query, toast]);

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
        <p className="py-5 font-serif text-[18px] leading-7 text-body">
          Type a word or two in the search field above. Search reads every word of every page, titles included.
        </p>
      ) : load.status === "failed" ? (
        <p role="alert" className="py-5 font-serif text-[18px] leading-7 text-body">
          Search could not be reached, so there is nothing to show. Reload the page to try again.
        </p>
      ) : snapshot ? (
        <Results snapshot={snapshot} />
      ) : (
        <p aria-busy="true" className="py-5 font-serif text-[18px] leading-7 text-muted italic">
          Reading every page…
        </p>
      )}
    </div>
  );
}

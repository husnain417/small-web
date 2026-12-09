"use client";

import Link from "next/link";
import { Snippet } from "@/components/common/Snippet";
import { Icon } from "@/components/frame/Icon";
import { tag } from "@/components/frame/styles";
import { matchPlace } from "@/components/search/match-place";
import type { SearchResult } from "@/lib/api";
import { countOf } from "@/lib/format";
import { searchPath, useGo } from "@/lib/trail";

const SHOWN = 3;

/**
 * The right hand side of Nowhere: "Pages that mention seals". `results` is
 * what `GET /search` found for `word` (the first label of the address), best
 * first; the first few are shown. Opening one is a search arrival, with the
 * word as the query. When nothing matches there is one line and no heading.
 */
export function NowhereMentions({
  word,
  results,
  authors,
}: {
  word: string;
  results: SearchResult[];
  /** Author name by address, for the results. A missing one is simply not shown. */
  authors: Record<string, string>;
}) {
  const go = useGo();
  const frame = "mt-11 mb-7 w-[348px] flex-none self-start border-l border-rule pr-9 pl-8";

  if (results.length === 0) {
    return (
      <section className={frame}>
        <p className="text-[13px] leading-[19px] text-muted">
          No page mentions <span className="font-semibold text-ink">{word}</span> either.
        </p>
      </section>
    );
  }

  return (
    <section className={frame}>
      <h2 className="flex justify-between gap-3 border-b-2 border-ink pb-2 text-[11px] leading-4 font-semibold tracking-[0.1em] text-muted uppercase">
        <span className="min-w-0 break-words">Pages that mention {word}</span>
        <span className="flex-none text-[13px] font-normal tracking-normal normal-case">{countOf(results.length, "page")}</span>
      </h2>
      <ul>
        {results.slice(0, SHOWN).map((result) => (
          <li key={result.address} className="border-b border-hairline pt-3.5 pb-4">
            <button
              type="button"
              onClick={() => go(result.address, { via: "search", query: word })}
              className="block w-full text-left font-serif text-[21px] leading-7 font-medium text-ink hover:underline"
            >
              {result.title}
            </button>
            <div className="mt-0.5 flex justify-between gap-3 text-[13px] leading-[18px] text-muted">
              <span className="min-w-0 truncate font-mono text-[12.5px]">{result.address}</span>
              {authors[result.address] && <span className="flex-none">by {authors[result.address]}</span>}
            </div>
            <p className="mt-2.5 font-serif text-[16.5px] leading-[25px] text-body">
              <Snippet segments={result.snippet} />
            </p>
            <div className="mt-2.5 flex">
              <span className={`${tag} border-dash text-muted`}>{matchPlace(result.title, word, result.snippet)}</span>
            </div>
          </li>
        ))}
      </ul>
      <Link
        href={searchPath(word)}
        prefetch={false}
        className="mt-3.5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-accent underline hover:text-accent-dark"
      >
        See all results
        <Icon name="arrowRight" size={14} />
      </Link>
      <p className="mt-[18px] text-[13px] leading-[19px] text-muted">
        This is what Search finds for the word in the address. The page you wanted may not exist, but{" "}
        {results.length === 1 ? "one page uses" : "other pages use"} the word.
      </p>
    </section>
  );
}

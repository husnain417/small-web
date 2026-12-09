import { label } from "@/components/frame/styles";
import type { SearchResult } from "@/lib/api";

/**
 * SLOT FOR PART 2: the right hand side of Nowhere, "Pages that mention seals".
 *
 * Part 1 draws the heading and the count. Part 2 replaces the marked block
 * with the result cards (title, address, author, snippet with marked words,
 * "In the text" tag), the "See all results" link to `/search?q=<word>` and the
 * closing note, as in the B-Nowhere design. `results` is what `GET /search`
 * found for `word`, best first; show the first few. Result links should call
 * `go(address, { via: "search", query: word })`.
 */
export function NowhereMentions({ word, results }: { word: string; results: SearchResult[] }) {
  const count = results.length === 1 ? "1 page" : `${results.length} pages`;
  return (
    <section className="mt-11 mb-7 w-[348px] flex-none self-start border-l border-rule pr-9 pl-8">
      <h2 className="flex justify-between border-b-2 border-ink pb-2 text-[11px] leading-4 font-semibold tracking-[0.1em] text-muted uppercase">
        Pages that mention {word}
        <span className="text-[13px] font-normal tracking-normal normal-case">{count}</span>
      </h2>
      {/* PART 2: result cards, "See all results" and the closing note go here. */}
      <p className={`${label} mt-3.5 text-faint`}>Results appear here</p>
    </section>
  );
}

"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/frame/Icon";
import { searchPath, useTrail, type TrailStop } from "@/lib/trail";

const rowClass =
  "m-colors flex h-[52px] w-full items-center gap-3.5 border-b border-hairline text-left whitespace-nowrap text-ink hover:bg-row";

function ActionRow({ icon, note, children }: { icon: IconName; note: ReactNode; children: ReactNode }) {
  return (
    <>
      <Icon name={icon} />
      <span className="min-w-0 truncate text-[16px] font-semibold">{children}</span>
      <span className="ml-auto flex-none text-[13px] text-muted">{note}</span>
    </>
  );
}

/** Where the person came from, in a sentence. Titles and link words are author text, printed as text. */
function CameFrom({ stop, before, onBack }: { stop: TrailStop; before: TrailStop | undefined; onBack: () => void }) {
  if (stop.via === "link") {
    const source =
      before && before.kind === "page" && before.address === stop.from ? before : undefined;
    return (
      <>
        You came here by a link in{" "}
        {source ? (
          <button type="button" onClick={onBack} className="m-colors text-accent underline hover:text-accent-dark">
            {source.title}
          </button>
        ) : (
          <span className="font-mono text-[15px]">{stop.from ?? "another page"}</span>
        )}
        {source?.author ? `, written by ${source.author}` : ""}
        {stop.linkText ? `, where it is called “${stop.linkText}”` : ""}. The link points at a page
        that was never written.
      </>
    );
  }
  if (stop.via === "search") return <>You came here from a search result. The page it pointed at is not there.</>;
  if (stop.via === "history") {
    return <>You came here from History. The address was visited before, but nothing was ever published at it.</>;
  }
  if (stop.via === "back_forward") return <>You came back to this stop along your trail.</>;
  return <>You typed this address, or opened it directly.</>;
}

/**
 * Nowhere: what the browser shows when nothing is published at an address. It
 * is our page in our styling, never an author's. It is still a stop on the
 * trail and a recorded visit.
 */
export function Nowhere({
  address,
  word,
  mentionCount,
  mentions,
}: {
  /** The normalised address that has nothing at it. */
  address: string;
  /** The first label of the address, offered as a search. Empty when it has no letters or digits. */
  word: string;
  /** How many pages use the word, or null when search could not be asked. */
  mentionCount: number | null;
  /** The "Pages that mention ..." column, or null when no page mentions the word: then there is one column. */
  mentions: ReactNode;
}) {
  const trail = useTrail();
  const stop =
    trail.current?.kind === "nowhere" && trail.current.address === address ? trail.current : undefined;
  const before = stop ? trail.backStop : undefined;

  return (
    <div className="flex h-full overflow-auto bg-desk px-10 py-9">
      {/* At least as tall as the area, and taller when the mentions need it: then the area scrolls. */}
      <div className="flex h-fit min-h-full min-w-0 flex-1 flex-col border border-rule bg-leaf shadow-leaf">
        <div className="flex flex-1">
          {/* With nothing to show beside it, the statement takes the leaf alone, in a column of reading width. */}
          <section className={mentions ? "min-w-0 flex-1 pt-11 pr-10 pl-12" : "mx-auto w-full max-w-[720px] min-w-0 px-12 pt-14"}>
            <div className="text-[11px] leading-4 font-semibold tracking-[0.1em] text-muted uppercase">Nowhere</div>
            <h1 className="mt-2.5 mb-4 font-serif text-[38px] leading-[44px] font-medium tracking-[-0.01em] break-words">
              Nothing lives at{" "}
              <span className="font-mono text-[29px] font-medium tracking-normal">{address}</span>
            </h1>
            <p className="mb-2.5 font-serif text-[18px] leading-7 text-body">
              No one has published a page at this address, and no one ever has.
            </p>
            {stop && (
              <p className="font-serif text-[18px] leading-7 text-body">
                <CameFrom stop={stop} before={before} onBack={trail.back} />
              </p>
            )}

            <div className="mt-[30px] border-t-2 border-ink">
              {before && (
                <button type="button" onClick={trail.back} className={rowClass}>
                  <ActionRow
                    icon="arrowLeft"
                    note={before.address ? <span className="font-mono">{before.address}</span> : null}
                  >
                    Go back to {before.kind === "nowhere" ? before.address : before.title}
                  </ActionRow>
                </button>
              )}
              {word !== "" && (
                <Link href={searchPath(word)} prefetch={false} className={rowClass}>
                  <ActionRow
                    icon="search"
                    note={
                      mentionCount === null
                        ? null
                        : mentionCount === 0
                          ? "no page uses the word"
                          : mentionCount === 1
                            ? "1 page uses the word"
                            : `${mentionCount} pages use the word`
                    }
                  >
                    Search all pages for {"“"}
                    {word}
                    {"”"}
                  </ActionRow>
                </Link>
              )}
              <Link
                href={`/publish?address=${encodeURIComponent(address)}`}
                prefetch={false}
                className={rowClass}
              >
                <ActionRow icon="publish" note="the address is free">
                  Publish something at <span className="font-mono text-[15px] font-medium">{address}</span>
                </ActionRow>
              </Link>
            </div>
            <p className="mt-[18px] text-[13px] leading-[19px] text-muted">
              Or type another address above. An address belongs to whoever publishes there first, so this one
              could be yours.
            </p>
            {word !== "" && mentionCount === 0 && (
              <p className="mt-2.5 text-[13px] leading-[19px] text-muted">
                No page mentions <span className="font-semibold text-ink">{word}</span> either.
              </p>
            )}
          </section>
          {mentions}
        </div>
        <p className="mx-12 border-t border-hairline py-3 text-[12.5px] leading-[18px] text-muted">
          This leaf is printed by the browser. No author wrote it, and no page can imitate it.
        </p>
      </div>
    </div>
  );
}

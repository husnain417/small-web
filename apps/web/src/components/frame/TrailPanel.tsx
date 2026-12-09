"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { pagesFound } from "@/lib/format";
import { useGo, useTrail, type DroppedStop, type StopInfo, type TrailStop } from "@/lib/trail";
import { VIA_ICON, VIA_WORD } from "./arrival-words";
import { Icon } from "./Icon";
import { label, textLink, titleLink } from "./styles";

/** The line under a stop's title: what the stop is, in a word or an address. */
function StopPlace({ stop }: { stop: StopInfo & { resultCount?: number } }) {
  switch (stop.kind) {
    case "page":
      return <span className="truncate font-mono">{stop.address}</span>;
    case "nowhere":
      return <span>not found</span>;
    case "home":
      return <span>the front page</span>;
    case "search":
      // The count arrives with the results; until then the stop is only known to be a search.
      return <span>{stop.resultCount === undefined ? "search results" : pagesFound(stop.resultCount)}</span>;
    case "history":
      return <span>where you have been</span>;
    case "publish":
      // The publish screen is one stop kind with two uses; its title says which.
      return <span>{stop.title.startsWith("Edit ") ? "changing a page" : "a new page"}</span>;
  }
}

/** Titles are author text: printed as text, never as markup. */
function StopTitle({ stop }: { stop: StopInfo }) {
  if (stop.kind === "nowhere") return <>{stop.address}</>;
  if (stop.kind === "search") {
    return (
      <>
        Search: <span className="italic">{stop.query}</span>
      </>
    );
  }
  return <>{stop.title}</>;
}

function StopRow({
  stop,
  number,
  here,
  onJump,
}: {
  stop: TrailStop | (StopInfo & { key: string; via?: undefined });
  number: number;
  here: boolean;
  onJump: (() => void) | undefined;
}) {
  const titleFont =
    stop.kind === "nowhere"
      ? "font-mono text-[14.5px] font-medium"
      : `font-serif text-[15.5px] ${here ? "font-semibold" : "font-medium"}`;
  return (
    <li
      aria-current={here ? "step" : undefined}
      className={`flex gap-[9px] border-b border-hairline py-2 ${
        // The marker fades onto the stop it arrives at.
        here ? "m-here -mx-5 bg-leaf px-5 shadow-here" : ""
      }`}
    >
      <span className="w-3 flex-none text-[12px] leading-5 text-muted tabular-nums">{number}</span>
      <span className="mt-[3px] w-3.5 flex-none text-muted">
        {stop.via && <Icon name={VIA_ICON[stop.via]} size={14} />}
      </span>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          disabled={!onJump}
          onClick={onJump}
          className={`block w-full truncate leading-5 ${titleFont} ${titleLink}`}
        >
          <StopTitle stop={stop} />
        </button>
        <div className="flex justify-between gap-2 text-[12px] leading-[17px] text-muted">
          <StopPlace stop={stop} />
          {stop.via && <span className="flex-none">{VIA_WORD[stop.via]}</span>}
        </div>
        {here && <div className={`${label} m-fade mt-0.5 text-accent`}>You are here</div>}
      </div>
    </li>
  );
}

/** The drop last drawn, so its box fades in when the drop happens and not again on every screen after. */
let drawnDrop = "";

function Dropped({ dropped }: { dropped: DroppedStop[] }) {
  const go = useGo();
  const drop = dropped.map(({ stop }) => stop.key).join(" ");
  const [fresh] = useState(() => drop !== drawnDrop);
  useEffect(() => {
    drawnDrop = drop;
  }, [drop]);
  return (
    <div className={`mt-3.5 rounded-md border border-dashed border-dash px-3 py-2.5 ${fresh ? "m-fade" : ""}`}>
      <div className={`${label} text-muted`}>Dropped from the trail</div>
      {dropped.map(({ stop, position }) => {
        const address = stop.kind === "page" || stop.kind === "nowhere" ? stop.address : undefined;
        return (
          <div key={stop.key} className="mt-1.5 flex items-center gap-[9px] text-faint">
            <Icon name="cross" size={14} />
            {address ? (
              <button
                type="button"
                // A shortcut the browser offers, so it counts as typed.
                onClick={() => go(address, { via: "typed" })}
                className="m-colors min-w-0 truncate font-mono text-[14px] leading-5 line-through hover:text-ink"
              >
                {address}
              </button>
            ) : (
              <span className="min-w-0 truncate text-[14px] leading-5 line-through">
                <StopTitle stop={stop} />
              </span>
            )}
            <span className="ml-auto flex-none text-[12px]">was stop {position}</span>
          </div>
        );
      })}
      <p className="mt-1.5 text-[12.5px] leading-[18px] text-muted">
        Left behind when you set off from stop {dropped[0].leftFrom}. You went back, then set off
        somewhere new, so Forward no longer leads there. It is still in{" "}
        <Link href="/history" prefetch={false} className={textLink}>
          History
        </Link>
        .
      </p>
    </div>
  );
}

/**
 * The trail panel: this tab's stops, oldest first, and where Back and Forward
 * lead. It is ours and sits outside the page's frame. `children` are extra
 * sections for the screen it sits beside (for example "About this page").
 */
export function TrailPanel({ current, children }: { current: StopInfo; children?: ReactNode }) {
  const trail = useTrail();
  const { stops, index, dropped } = trail.trail;
  const hasDropped = dropped.length > 0;

  return (
    <aside
      aria-label="Your trail"
      className="flex w-[288px] flex-none flex-col overflow-x-hidden overflow-y-auto border-l border-rule bg-strip px-5 pt-[18px] pb-5"
    >
      <h2 className="font-serif text-[20px] leading-[26px] font-medium">Your trail</h2>
      <p className="mt-1 mb-2.5 text-[13px] leading-[18px] text-muted">
        Back and Forward move along this. Going somewhere new from the middle drops what lay ahead.
      </p>
      <ol className="border-t border-ink">
        {trail.ready ? (
          stops.map((stop, at) => (
            <StopRow
              key={stop.key}
              stop={stop}
              number={at + 1}
              here={at === index}
              onJump={at === index ? undefined : () => trail.jumpTo(stop.key)}
            />
          ))
        ) : (
          // Before the browser's history has been read: the stop on screen, alone.
          <StopRow stop={{ ...current, key: "current" }} number={1} here onJump={undefined} />
        )}
      </ol>

      {hasDropped && <Dropped dropped={dropped} />}

      {trail.ready && !trail.supported ? (
        <p className="mt-2.5 text-[12.5px] leading-[18px] text-muted">
          This browser does not let a page read its own history, so only the stop you are on is
          shown. Back and Forward still work.
        </p>
      ) : (
        trail.ready && (
          <p className={`${hasDropped ? "mt-3" : "mt-2.5"} text-[12.5px] leading-[18px] text-muted`}>
            {trail.backStop ? `Back returns to stop ${index}.` : "Back has nowhere to go: this is the first stop."}{" "}
            {trail.forwardStop
              ? `Forward leads to stop ${index + 2}.`
              : hasDropped
                ? "Forward has nowhere to go."
                : "Forward has nowhere to go yet."}
          </p>
        )
      )}

      {children}
    </aside>
  );
}

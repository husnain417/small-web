import type { ReactNode } from "react";
import type { Arrival, TrailStop, TrailVia } from "@/lib/trail";
import { Icon, type IconName } from "./Icon";

/** The glyph for how a stop was reached, as in the trail and in History. */
export const VIA_ICON: Record<TrailVia, IconName> = {
  typed: "typed",
  link: "link",
  search: "search",
  history: "history",
  back_forward: "arrowLeft",
  toolbar: "book",
};

/** The one word for how a stop was reached. */
export const VIA_WORD: Record<TrailVia, string> = {
  typed: "Typed",
  link: "Link",
  search: "Search",
  history: "History",
  back_forward: "Back",
  toolbar: "Toolbar",
};

function Mono({ children }: { children: string }) {
  return <span className="font-mono text-[13px] text-ink">{children}</span>;
}

/**
 * The strip's account of how the person got to the stop they are on. A return
 * by Back or Forward says so; otherwise it is how the stop was first reached.
 */
export function arrivalNote(stop: TrailStop, arrival: Arrival | null): ReactNode {
  if (arrival?.type === "traverse") {
    const forward = arrival.direction === "forward";
    return (
      <>
        <Icon name={forward ? "arrowRight" : "arrowLeft"} size={14} />
        {forward ? "forward to this stop" : "back to this stop"}
      </>
    );
  }
  if (stop.kind === "search") {
    if (!stop.from) return null;
    return (
      <>
        <Icon name="search" size={14} />
        searched from <Mono>{stop.from}</Mono>
      </>
    );
  }
  if (stop.kind !== "page" && stop.kind !== "nowhere") return null;

  switch (stop.via) {
    case "link":
      return (
        <>
          <Icon name="link" size={14} />
          {stop.from ? (
            <>
              followed from <Mono>{stop.from}</Mono>
            </>
          ) : (
            "followed a link"
          )}
        </>
      );
    case "search":
      return (
        <>
          <Icon name="search" size={14} />
          {stop.viaQuery ? (
            <>
              from a search for <span className="text-ink">{stop.viaQuery}</span>
            </>
          ) : (
            "from a search"
          )}
        </>
      );
    case "history":
      return (
        <>
          <Icon name="history" size={14} />
          from history
        </>
      );
    case "back_forward":
      return (
        <>
          <Icon name="arrowLeft" size={14} />
          back to this stop
        </>
      );
    case "typed":
      return (
        <>
          <Icon name="typed" size={14} />
          typed in the address bar
        </>
      );
    default:
      return null;
  }
}

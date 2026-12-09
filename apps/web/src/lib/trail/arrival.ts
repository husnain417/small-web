/**
 * Which visit, if any, an arrival is. Pure, so every case is unit tested.
 * Only addresses are visits: Home, Search, History and Publish never get here.
 */
import type { NewVisit } from "@/lib/api";
import type { Arrival } from "./types";

export type VisitDraft = Omit<NewVisit, "personId">;

export function visitFor(
  arrival: Arrival,
  address: string,
  /** The address of the stop the person traversed from, when it was an address. */
  traversedFrom: string | undefined,
): VisitDraft | null {
  // A reload is the same arrival shown again.
  if (arrival.type === "reload") return null;

  if (arrival.type === "traverse") {
    return {
      address,
      via: "back_forward",
      ...(traversedFrom ? { from: traversedFrom } : {}),
    };
  }

  const intent = arrival.intent;
  // No intent: the address bar of the real browser, a bookmark or a deep link.
  if (!intent) return { address, via: "typed" };

  const query = intent.query?.trim();
  return {
    address,
    via: intent.via,
    // The API refuses null and blank strings, and `query` with any other via.
    ...(intent.via === "link" && intent.from ? { from: intent.from } : {}),
    ...(intent.via === "search" && query ? { query } : {}),
  };
}

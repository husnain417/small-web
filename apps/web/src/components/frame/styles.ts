/** Class lists shared by the frame's controls, so every screen draws them the same way. */
import type { CSSProperties } from "react";

/** A square icon control in the toolbar (Back, Forward, Home). */
export const toolButton =
  "m-colors m-press flex h-9 w-9 flex-none items-center justify-center rounded-md text-ink hover:bg-hover";

/** A disabled icon control. */
export const toolButtonDisabled =
  "flex h-9 w-9 flex-none items-center justify-center rounded-md text-disabled";

/** A labelled toolbar control (History, Publish, Trail). */
export const toolLink =
  "m-colors m-press flex h-[34px] flex-none items-center gap-1.5 rounded-md border px-2.5 text-[14px] font-medium text-ink";

/** Added to `toolLink` when the control is the current page or switched on. */
export const toolLinkOn = "border-field bg-paper shadow-pressed";
export const toolLinkOff = "border-transparent hover:bg-hover";

/** A text field's box in the toolbar. */
export const toolField =
  "flex h-[34px] items-center rounded-md border border-field bg-paper focus-within:border-dash";

/** The thin upright rule between groups of controls. */
export const toolDivider = "h-5 w-px flex-none bg-rule";

/** Small capitals label. */
export const label = "text-label uppercase";

/** A title that underlines on hover, used for stops and page links in panels. */
export const titleLink = "m-underline text-left text-ink";

/**
 * A small boxed tag: "In the text", "Address", "Not found". Add a border and text colour.
 * The word spacing keeps the gap between two words wider than the tracking between letters.
 */
export const tag =
  "flex-none rounded-[3px] border px-1.5 py-px text-[10.5px] leading-4 font-semibold tracking-[0.08em] [word-spacing:0.25em] whitespace-nowrap uppercase";

/** A highlighted match, in a title or a snippet. */
export const matchMark = "bg-mark text-ink shadow-match";

/** A text field's box on the browser's own pages (History filter, Publish). */
export const formField = "rounded-md border border-field bg-leaf focus-within:border-dash";

/** A row of author text in a list: a serif title that underlines on hover. */
export const listTitle = "font-serif text-[17px] leading-[22px] font-medium";

/** A link in running text of ours. */
export const textLink = "m-colors text-accent underline hover:text-accent-dark";

/** A small quiet button of ours: Edit page, Clear day. Add `quietDanger` for one that removes something. */
export const quietButton =
  "m-colors m-press flex h-[22px] flex-none items-center gap-1 rounded border border-field px-1.5 text-[12px] leading-none font-medium text-muted hover:border-dash hover:bg-row hover:text-ink";
export const quietDanger = "hover:border-accent hover:text-accent";
/** A small button that stands out in ink: "Edit page". */
export const actionButton =
  "m-colors m-press flex h-[26px] flex-none items-center gap-1.5 rounded-md border border-ink bg-leaf px-2.5 text-[13px] leading-none font-semibold text-ink hover:bg-ink hover:text-paper";
/** A button that clears history: always in the accent colour, so it is seen before it is needed. */
export const clearButton =
  "m-colors m-press flex h-[26px] flex-none items-center gap-1.5 rounded-md border border-accent bg-accent/10 px-2.5 text-[13px] leading-none font-semibold text-accent hover:bg-accent hover:text-white";

/** The button that does what a dialog or a form is for. */
export const mainButton =
  "m-colors m-press flex h-9 flex-none items-center gap-2 rounded-md bg-accent px-4 text-[14px] font-semibold text-white hover:bg-accent-dark disabled:bg-disabled";

/** The button beside it that backs out. */
export const plainButton =
  "m-colors m-press flex h-9 flex-none items-center rounded-md border border-field bg-leaf px-4 text-[14px] font-medium text-ink hover:border-dash hover:bg-row";

/** With the class `m-rise`: this one arrives `place` steps after the first (30 ms a step, see `globals.css`). */
export function stagger(place: number): CSSProperties {
  return { "--i": place } as CSSProperties;
}

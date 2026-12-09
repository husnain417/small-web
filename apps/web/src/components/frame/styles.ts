/** Class lists shared by the frame's controls, so every screen draws them the same way. */

/** A square icon control in the toolbar (Home, Back, Forward). */
export const toolButton =
  "flex h-9 w-9 flex-none items-center justify-center rounded-md text-ink hover:bg-hover";

/** A disabled icon control. */
export const toolButtonDisabled =
  "flex h-9 w-9 flex-none items-center justify-center rounded-md text-disabled";

/** A labelled toolbar control (History, Publish, Trail). */
export const toolLink =
  "flex h-[34px] flex-none items-center gap-1.5 rounded-md border px-2.5 text-[14px] font-medium text-ink";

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
export const titleLink = "text-left text-ink hover:underline";

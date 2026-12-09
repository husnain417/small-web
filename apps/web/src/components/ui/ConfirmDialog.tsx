"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { mainButton, plainButton } from "@/components/frame/styles";
import { Spinner } from "./Spinner";

/**
 * A small question before something is removed, in the browser's own
 * `<dialog>`: opened as a modal, so the browser keeps focus inside it, Escape
 * cancels and focus goes back to the button that opened it. Render it always
 * and switch `open`. While `busy` the confirm button shows a spinner and
 * neither button nor Escape does anything.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busyLabel,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  /** May hold an address or a name: printed as text only. */
  title: ReactNode;
  /** What will happen, in a sentence or two. */
  children: ReactNode;
  confirmLabel: string;
  /** The confirm button's words while busy. */
  busyLabel?: string;
  busy?: boolean;
  onConfirm(): void;
  onCancel(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = useId();

  useEffect(() => {
    const box = dialog.current;
    if (!box || box.open === open) return;
    if (!open) box.close();
    else if (typeof box.showModal === "function") box.showModal();
    else box.setAttribute("open", "");
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-text`}
      // Escape: the browser asks to close. We decide, so a request in flight is not walked away from.
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      // A click on the backdrop lands on the dialog itself, outside its box.
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
      className="m-dialog m-auto w-[420px] max-w-[calc(100vw-2rem)] rounded-lg border border-dash bg-leaf p-0 text-ink shadow-dialog backdrop:bg-ink/35"
    >
      <div className="px-6 pt-5 pb-5">
        <h2 id={`${ids}-title`} className="font-serif text-[22px] leading-7 font-medium break-words">
          {title}
        </h2>
        <p id={`${ids}-text`} className="mt-2 text-[14px] leading-[21px] text-body">
          {children}
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" disabled={busy} onClick={onCancel} className={plainButton}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            aria-busy={busy ? true : undefined}
            onClick={onConfirm}
            className={mainButton}
          >
            {busy && <Spinner className="h-4 w-4" />}
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

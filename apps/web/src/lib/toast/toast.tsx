"use client";

/**
 * Toasts: a message at the bottom right for every action that changes
 * something or fails. One provider in the layout, one hook. A toast is dark
 * ink on the light page so it is noticed, carries an icon and an edge colour
 * for its kind, and drains a thin bar over its lifetime. It leaves by itself
 * (errors stay longer), waits while the pointer or focus is on it, and has a
 * close button. It may offer one action, such as Undo. At most three show at
 * once, the newest at the bottom. Each is a live region of its own: polite,
 * or an alert for a failure.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Icon, type IconName } from "@/components/frame/Icon";

export const TOAST_MS = 5000;
export const TOAST_ERROR_MS = 8000;
/** How long a toast takes to leave once it is closed. */
export const TOAST_EXIT_MS = 150;
export const MAX_TOASTS = 3;

export type ToastKind = "done" | "error" | "info";

/** How a toast ended: its action was taken, its time ran out, or it was closed (by hand, or to make room). */
export type ToastEnd = "action" | "expired" | "dismissed";

export interface ToastOptions {
  /** One button on the toast, such as Undo. Taking it closes the toast. */
  action?: { label: string; onAction(): void };
  /** Called once, when the toast ends, with how it ended. */
  onClose?(end: ToastEnd): void;
}

interface ToastItem extends ToastOptions {
  id: number;
  kind: ToastKind;
  message: string;
  leaving?: boolean;
}

export interface ToastApi {
  /** Something changed. Returns the toast's id, for `dismiss`. */
  show(message: string, options?: ToastOptions): number;
  /** Something worth knowing that is neither a change nor a failure. */
  info(message: string, options?: ToastOptions): number;
  /** Something failed. */
  error(message: string, options?: ToastOptions): number;
  /**
   * A failure that would otherwise repeat (the server is out of reach): shown
   * once per `key` until `clearOnce(key)` says things are working again.
   */
  errorOnce(key: string, message: string): void;
  clearOnce(key: string): void;
  /** Close a toast early. Its `onClose` is told "dismissed". */
  dismiss(id: number): void;
}

const NO_TOASTS: ToastApi = {
  show: () => 0,
  info: () => 0,
  error: () => 0,
  errorOnce() {},
  clearOnce() {},
  dismiss() {},
};

const ToastContext = createContext<ToastApi>(NO_TOASTS);

/** Without a provider above (a component test) the calls do nothing. */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const LOOK: Record<ToastKind, { icon: IconName; edge: string; tone: string; bar: string }> = {
  done: { icon: "check", edge: "border-toast-done", tone: "text-toast-done", bar: "bg-toast-done" },
  error: { icon: "warning", edge: "border-toast-error", tone: "text-toast-error", bar: "bg-toast-error" },
  info: { icon: "info", edge: "border-toast-info", tone: "text-toast-info", bar: "bg-toast-info" },
};

const toastButton =
  "m-colors m-press flex-none rounded text-paper hover:bg-paper/15 focus-visible:outline-paper";

function Toast({ toast, onEnd }: { toast: ToastItem; onEnd: (id: number, end: ToastEnd) => void }) {
  const [paused, setPaused] = useState(false);
  const error = toast.kind === "error";
  const life = error ? TOAST_ERROR_MS : TOAST_MS;
  /** How long it still has, so a pause does not start the wait again. */
  const left = useRef(life);
  const waiting = paused || toast.leaving === true;

  useEffect(() => {
    if (waiting) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onEnd(toast.id, "expired"), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [waiting, toast.id, onEnd]);

  const look = LOOK[toast.kind];
  return (
    <li
      data-kind={toast.kind}
      data-leaving={toast.leaving ? "true" : undefined}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`m-toast pointer-events-auto relative w-[380px] max-w-full overflow-hidden rounded-lg border-l-4 bg-ink text-paper shadow-toast ${look.edge}`}
    >
      <div
        role={error ? "alert" : "status"}
        aria-live={error ? "assertive" : "polite"}
        className="flex items-start gap-3 py-3.5 pr-3 pl-3.5"
      >
        <Icon name={look.icon} size={18} strokeWidth={1.7} className={`mt-0.5 ${look.tone} ${toast.kind === "done" ? "m-draw" : ""}`} />
        <span className="min-w-0 flex-1 text-[15px] leading-[22px] font-medium break-words">
          {error && <span className="sr-only">Problem: </span>}
          {toast.message}
        </span>
        {toast.action && (
          <button
            type="button"
            onClick={() => onEnd(toast.id, "action")}
            className={`${toastButton} -my-0.5 h-[26px] border border-paper/40 px-2.5 text-[14px] font-semibold`}
          >
            {toast.action.label}
          </button>
        )}
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => onEnd(toast.id, "dismissed")}
          className={`${toastButton} -my-0.5 flex h-[26px] w-[26px] items-center justify-center`}
        >
          <Icon name="cross" size={16} />
        </button>
      </div>
      <span
        aria-hidden="true"
        style={{ animationDuration: `${life}ms`, animationPlayState: waiting ? "paused" : "running" }}
        className={`m-drain absolute inset-x-0 bottom-0 h-[3px] ${look.bar}`}
      />
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const shownOnce = useRef(new Set<string>());
  /** The toasts that have not ended yet, oldest first. A toast ends once, then takes a moment to leave. */
  const live = useRef(new Map<number, ToastItem>());

  const end = useCallback((id: number, how: ToastEnd) => {
    const toast = live.current.get(id);
    if (!toast) return;
    live.current.delete(id);
    if (how === "action") toast.action?.onAction();
    toast.onClose?.(how);
    setToasts((list) => list.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), TOAST_EXIT_MS);
  }, []);

  const api = useMemo<ToastApi>(() => {
    const add = (kind: ToastKind, message: string, options?: ToastOptions): number => {
      const id = nextId.current;
      nextId.current += 1;
      const toast: ToastItem = { ...options, id, kind, message };
      live.current.set(id, toast);
      setToasts((list) => [...list, toast]);
      // Room for three: the oldest makes way.
      while (live.current.size > MAX_TOASTS) {
        const oldest = live.current.keys().next().value;
        if (oldest === undefined) break;
        end(oldest, "dismissed");
      }
      return id;
    };
    return {
      show: (message, options) => add("done", message, options),
      info: (message, options) => add("info", message, options),
      error: (message, options) => add("error", message, options),
      errorOnce(key, message) {
        if (shownOnce.current.has(key)) return;
        shownOnce.current.add(key);
        add("error", message);
      },
      clearOnce(key) {
        shownOnce.current.delete(key);
      },
      dismiss: (id) => end(id, "dismissed"),
    };
  }, [end]);

  return (
    <ToastContext value={api}>
      {children}
      {/* A comfortable margin from the corner, so the trail panel's last lines are not hidden under it. */}
      <section
        aria-label="Notifications"
        className="pointer-events-none fixed right-5 bottom-7 z-50 max-w-[calc(100vw-2.5rem)]"
      >
        <ol className="flex flex-col items-end gap-2.5">
          {toasts.map((toast) => (
            <Toast key={toast.id} toast={toast} onEnd={end} />
          ))}
        </ol>
      </section>
    </ToastContext>
  );
}

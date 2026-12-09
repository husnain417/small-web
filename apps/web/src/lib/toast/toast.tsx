"use client";

/**
 * Toasts: a short message at the bottom right for every action that changes
 * something or fails. One provider in the layout, one hook. A toast leaves by
 * itself after `TOAST_MS`, waits while the pointer or focus is on it, and has a
 * close button. The list is a polite live region, so it is read out without
 * interrupting. It sits at the right, clear of the link readout at the left.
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
import { Icon } from "@/components/frame/Icon";

export const TOAST_MS = 4000;

export type ToastKind = "done" | "error";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ToastApi {
  /** Something changed. */
  show(message: string): void;
  /** Something failed. */
  error(message: string): void;
  /**
   * A failure that would otherwise repeat (the server is out of reach): shown
   * once per `key` until `clearOnce(key)` says things are working again.
   */
  errorOnce(key: string, message: string): void;
  clearOnce(key: string): void;
}

const NO_TOASTS: ToastApi = { show() {}, error() {}, errorOnce() {}, clearOnce() {} };

const ToastContext = createContext<ToastApi>(NO_TOASTS);

/** Without a provider above (a component test) the calls do nothing. */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}

function Toast({ toast, onClose }: { toast: ToastItem; onClose: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  /** How long it still has, so a pause does not start the wait again. */
  const left = useRef(TOAST_MS);

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onClose(toast.id), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - started));
    };
  }, [paused, toast.id, onClose]);

  const error = toast.kind === "error";
  return (
    <li
      data-kind={toast.kind}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto flex w-[320px] items-start gap-2.5 rounded-md border bg-leaf py-2.5 pr-2 pl-3.5 text-[14px] leading-5 text-ink shadow-popup motion-safe:animate-toast-in ${
        error ? "border-accent shadow-here" : "border-dash"
      }`}
    >
      <span className="min-w-0 flex-1 break-words">
        {error && <span className="sr-only">Problem: </span>}
        {toast.message}
      </span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => onClose(toast.id)}
        className="-my-0.5 flex h-6 w-6 flex-none items-center justify-center rounded text-muted hover:bg-hover hover:text-ink"
      >
        <Icon name="cross" size={14} />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const shownOnce = useRef(new Set<string>());

  const close = useCallback((id: number) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<ToastApi>(() => {
    const add = (kind: ToastKind, message: string) => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((list) => [...list, { id, kind, message }]);
    };
    return {
      show: (message) => add("done", message),
      error: (message) => add("error", message),
      errorOnce(key, message) {
        if (shownOnce.current.has(key)) return;
        shownOnce.current.add(key);
        add("error", message);
      },
      clearOnce(key) {
        shownOnce.current.delete(key);
      },
    };
  }, []);

  return (
    <ToastContext value={api}>
      {children}
      <section
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-4 z-50 max-w-[calc(100vw-2rem)]"
      >
        <ol aria-live="polite" aria-relevant="additions" className="flex flex-col items-end gap-2">
          {toasts.map((toast) => (
            <Toast key={toast.id} toast={toast} onClose={close} />
          ))}
        </ol>
      </section>
    </ToastContext>
  );
}

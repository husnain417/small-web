import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TOASTS, TOAST_ERROR_MS, TOAST_EXIT_MS, TOAST_MS, ToastProvider, useToast, type ToastEnd } from "./toast";

const undone = vi.fn();
const ended = vi.fn<(end: ToastEnd) => void>();

function Buttons() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.show("Published kelp.zz")}>done</button>
      <button onClick={() => toast.error("That address is taken")}>fail</button>
      <button onClick={() => toast.errorOnce("api", "Out of reach")}>once</button>
      <button onClick={() => toast.clearOnce("api")}>clear</button>
      <button
        onClick={() => toast.show("Removed from history", { action: { label: "Undo", onAction: undone }, onClose: ended })}
      >
        removable
      </button>
    </>
  );
}

function setup() {
  render(
    <ToastProvider>
      <Buttons />
    </ToastProvider>,
  );
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("toasts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    undone.mockReset();
    ended.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("appears as a polite status and leaves by itself", () => {
    setup();
    press("done");
    const toast = screen.getByText("Published kelp.zz");
    expect(toast.closest("[aria-live]")?.getAttribute("aria-live")).toBe("polite");
    expect(toast.closest("[role]")?.getAttribute("role")).toBe("status");
    advance(TOAST_MS - 1);
    expect(toast.closest("li")?.dataset.leaving).toBeUndefined();
    advance(1);
    // It takes a moment to leave.
    expect(toast.closest("li")?.dataset.leaving).toBe("true");
    advance(TOAST_EXIT_MS);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
  });

  it("a failure is an alert and stays longer", () => {
    setup();
    press("fail");
    const toast = screen.getByText("That address is taken");
    expect(toast.closest("[role]")?.getAttribute("role")).toBe("alert");
    expect(toast.closest("li")?.dataset.kind).toBe("error");
    advance(TOAST_MS + TOAST_EXIT_MS);
    expect(screen.queryByText("That address is taken")).not.toBeNull();
    advance(TOAST_ERROR_MS - TOAST_MS);
    expect(screen.queryByText("That address is taken")).toBeNull();
  });

  it("waits while the pointer is on it, then finishes the time it had left", () => {
    setup();
    press("done");
    advance(3000);
    const item = screen.getByText("Published kelp.zz").closest("li")!;
    fireEvent.pointerEnter(item);
    advance(60_000);
    expect(item.dataset.leaving).toBeUndefined();
    fireEvent.pointerLeave(item);
    advance(TOAST_MS - 3000 - 1);
    expect(item.dataset.leaving).toBeUndefined();
    advance(1 + TOAST_EXIT_MS);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
  });

  it("waits while focus is inside it", () => {
    setup();
    press("done");
    const close = screen.getByRole("button", { name: "Dismiss" });
    fireEvent.focus(close);
    advance(TOAST_MS * 3);
    expect(screen.queryByText("Published kelp.zz")).not.toBeNull();
    fireEvent.blur(close);
    advance(TOAST_MS + TOAST_EXIT_MS);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
  });

  it("closes from its close button", () => {
    setup();
    press("fail");
    press("Dismiss");
    advance(TOAST_EXIT_MS);
    expect(screen.queryByText("That address is taken")).toBeNull();
  });

  it("stacks several, newest at the bottom, and each keeps its own time", () => {
    setup();
    press("done");
    advance(2000);
    press("fail");
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Published kelp.zz", "Problem: That address is taken"]);
    advance(TOAST_MS - 2000 + TOAST_EXIT_MS);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
    expect(screen.queryByText("That address is taken")).not.toBeNull();
    advance(TOAST_ERROR_MS);
    expect(screen.queryByText("That address is taken")).toBeNull();
  });

  it("shows three at most: the oldest makes way and is told it was dismissed", () => {
    setup();
    press("removable");
    for (let count = 0; count < MAX_TOASTS; count += 1) press("done");
    expect(ended).toHaveBeenCalledExactlyOnceWith("dismissed");
    advance(TOAST_EXIT_MS);
    expect(screen.queryByText("Removed from history")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(MAX_TOASTS);
  });

  it("offers an action: taking it runs it, closes the toast and says so", () => {
    setup();
    press("removable");
    press("Undo");
    expect(undone).toHaveBeenCalledOnce();
    expect(ended).toHaveBeenCalledExactlyOnceWith("action");
    advance(TOAST_MS * 2);
    expect(screen.queryByText("Removed from history")).toBeNull();
    expect(ended).toHaveBeenCalledOnce();
  });

  it("says when its time ran out, so a delayed delete can be sent", () => {
    setup();
    press("removable");
    advance(TOAST_MS - 1);
    expect(ended).not.toHaveBeenCalled();
    advance(1);
    expect(ended).toHaveBeenCalledExactlyOnceWith("expired");
    expect(undone).not.toHaveBeenCalled();
  });

  it("shows a repeating failure once until it is cleared", () => {
    setup();
    press("once");
    press("once");
    expect(screen.getAllByText("Out of reach")).toHaveLength(1);
    advance(TOAST_ERROR_MS + TOAST_EXIT_MS);
    press("once");
    expect(screen.queryByText("Out of reach")).toBeNull();
    press("clear");
    press("once");
    expect(screen.getAllByText("Out of reach")).toHaveLength(1);
  });

  it("does nothing without a provider", () => {
    render(<Buttons />);
    press("done");
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
  });
});

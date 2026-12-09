import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_MS, ToastProvider, useToast } from "./toast";

function Buttons() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.show("Published kelp.zz")}>done</button>
      <button onClick={() => toast.error("That address is taken")}>fail</button>
      <button onClick={() => toast.errorOnce("api", "Out of reach")}>once</button>
      <button onClick={() => toast.clearOnce("api")}>clear</button>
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
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("appears in a polite live region and leaves by itself", () => {
    setup();
    press("done");
    const toast = screen.getByText("Published kelp.zz");
    expect(toast.closest("[aria-live]")?.getAttribute("aria-live")).toBe("polite");
    advance(TOAST_MS - 1);
    expect(screen.queryByText("Published kelp.zz")).not.toBeNull();
    advance(1);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
  });

  it("waits while the pointer is on it, then finishes the time it had left", () => {
    setup();
    press("done");
    advance(3000);
    const item = screen.getByText("Published kelp.zz").closest("li")!;
    fireEvent.pointerEnter(item);
    advance(60_000);
    expect(screen.queryByText("Published kelp.zz")).not.toBeNull();
    fireEvent.pointerLeave(item);
    advance(999);
    expect(screen.queryByText("Published kelp.zz")).not.toBeNull();
    advance(1);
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
    advance(TOAST_MS);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
  });

  it("closes at once from its close button", () => {
    setup();
    press("fail");
    expect(screen.getByText("That address is taken").closest("li")?.dataset.kind).toBe("error");
    press("Dismiss");
    expect(screen.queryByText("That address is taken")).toBeNull();
  });

  it("stacks several, oldest first, and each keeps its own time", () => {
    setup();
    press("done");
    advance(2000);
    press("fail");
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Published kelp.zz",
      "Problem: That address is taken",
    ]);
    advance(2000);
    expect(screen.queryByText("Published kelp.zz")).toBeNull();
    expect(screen.queryByText("That address is taken")).not.toBeNull();
    advance(2000);
    expect(screen.queryByText("That address is taken")).toBeNull();
  });

  it("shows a repeating failure once until it is cleared", () => {
    setup();
    press("once");
    press("once");
    expect(screen.getAllByText("Out of reach")).toHaveLength(1);
    advance(TOAST_MS);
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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGo, takePendingIntent } from "./intent";

describe("go", () => {
  beforeEach(() => void takePendingIntent());

  it("pushes the address as typed, as one path segment, and leaves the intent for the arrival", () => {
    const push = vi.fn();
    const go = createGo({ push, currentAddress: () => "saltmarsh.zz" });
    go("HTTP://Tidepool.zz/", { via: "link", linkText: "pools" });
    expect(push).toHaveBeenCalledWith("/b/HTTP%3A%2F%2FTidepool.zz%2F");
    expect(takePendingIntent()).toEqual({ via: "link", linkText: "pools", from: "saltmarsh.zz" });
  });

  it("has no from when the person is not on an address", () => {
    const go = createGo({ push: vi.fn(), currentAddress: () => undefined });
    go("tidepool.zz", { via: "search", query: "tide" });
    const intent = takePendingIntent();
    expect(intent).toEqual({ via: "search", query: "tide" });
    expect(intent).not.toHaveProperty("from");
  });

  it("an intent is read once", () => {
    createGo({ push: vi.fn(), currentAddress: () => undefined })("a.zz", { via: "typed" });
    expect(takePendingIntent()).not.toBeNull();
    expect(takePendingIntent()).toBeNull();
  });

  it("a blank address goes nowhere", () => {
    const push = vi.fn();
    createGo({ push, currentAddress: () => undefined })("   ", { via: "typed" });
    expect(push).not.toHaveBeenCalled();
    expect(takePendingIntent()).toBeNull();
  });

  it("trims what was typed and nothing more", () => {
    const push = vi.fn();
    createGo({ push, currentAddress: () => undefined })("  Tidepool.ZZ ", { via: "typed" });
    expect(push).toHaveBeenCalledWith("/b/Tidepool.ZZ");
  });
});

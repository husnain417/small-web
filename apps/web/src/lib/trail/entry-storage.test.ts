import { describe, expect, it } from "vitest";
import { COPY_MAX_CHARS, createEntryStorage } from "./entry-storage";
import { memoryStorage } from "./fake-browser";

const TRAIL = { first: "k1", keys: ["k1", "k2"], dropped: [] };

describe("kept copies", () => {
  it("are stored and read per stop, apart from the entry record", () => {
    const session = memoryStorage();
    const storage = createEntryStorage(session);
    storage.patch("k1", { scrollY: 40 });
    expect(storage.readCopy("k1")).toBeUndefined();
    expect(storage.writeCopy("k1", { html: "<p>one</p>" })).toBe(true);
    expect(storage.readCopy("k1")).toEqual({ html: "<p>one</p>" });
    expect(storage.read("k1")).toEqual({ scrollY: 40 });
    // Saving the scroll offset does not rewrite the page.
    expect(session.getItem("smallweb:entry:k1")).not.toContain("one");
    storage.removeCopy("k1");
    expect(storage.readCopy("k1")).toBeUndefined();
  });

  it("a page too large to keep is not kept, and no older copy is left in its place", () => {
    const storage = createEntryStorage(memoryStorage());
    storage.writeCopy("k1", { html: "old" });
    expect(storage.writeCopy("k1", { html: "x".repeat(COPY_MAX_CHARS) })).toBe(false);
    expect(storage.readCopy("k1")).toBeUndefined();
  });

  it("when storage is full, older copies give way to the newest one", () => {
    const storage = createEntryStorage(memoryStorage(1000));
    expect(storage.writeCopy("k1", { html: "a".repeat(400) })).toBe(true);
    expect(storage.writeCopy("k2", { html: "b".repeat(400) })).toBe(true);
    expect(storage.writeCopy("k3", { html: "c".repeat(400) })).toBe(true);
    expect(storage.readCopy("k3")).toEqual({ html: "c".repeat(400) });
    expect(storage.readCopy("k1")).toBeUndefined();
  });

  it("when even that is not enough, nothing is kept and nothing is thrown", () => {
    const storage = createEntryStorage(memoryStorage(300));
    expect(storage.writeCopy("k1", { html: "a".repeat(400) })).toBe(false);
    expect(storage.readCopy("k1")).toBeUndefined();
  });

  it("the trail is never lost to copies: they give way when the trail or a stop needs the room", () => {
    const session = memoryStorage(700);
    const storage = createEntryStorage(session);
    storage.writeTrail(TRAIL);
    storage.writeCopy("k1", { html: "a".repeat(250) });
    storage.writeCopy("k2", { html: "b".repeat(250) });
    // No room is left. The trail grows, and a stop is described.
    const longer = { ...TRAIL, keys: Array.from({ length: 30 }, (_, at) => `k${at + 1}`) };
    storage.writeTrail(longer);
    storage.patch("k3", { stop: { kind: "page", address: "tidepool.zz", title: "Tidepool Notes", via: "typed" } });
    expect(storage.readTrail()).toEqual(longer);
    expect(storage.read("k3").stop).toMatchObject({ address: "tidepool.zz" });
    expect([storage.readCopy("k1"), storage.readCopy("k2")]).toContain(undefined);
  });

  it("storage that is switched off or refuses everything: nothing is kept, nothing breaks", () => {
    const off = createEntryStorage(null);
    expect(off.writeCopy("k1", { html: "x" })).toBe(false);
    expect(off.readCopy("k1")).toBeUndefined();
    off.prune([], []);

    const refusing = createEntryStorage({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
      key: () => {
        throw new Error("blocked");
      },
      length: 3,
    });
    expect(refusing.writeCopy("k1", { html: "x" })).toBe(false);
    expect(refusing.readCopy("k1")).toBeUndefined();
    expect(refusing.read("k1")).toEqual({});
    refusing.patch("k1", { scrollY: 1 });
    refusing.writeTrail(TRAIL);
    expect(refusing.readTrail()).toBeNull();
    refusing.prune(["k1"], ["k1"]);
  });

  it("pruning keeps the records of the trail and of the dropped stops, and the copies of the trail only", () => {
    const storage = createEntryStorage(memoryStorage());
    for (const key of ["k1", "k2", "k3"]) {
      storage.patch(key, { scrollY: 1 });
      storage.writeCopy(key, { html: key });
    }
    // k1 is on the trail, k2 was dropped, k3 is gone altogether.
    storage.prune(["k1", "k2"], ["k1"]);
    expect(storage.read("k1")).toEqual({ scrollY: 1 });
    expect(storage.read("k2")).toEqual({ scrollY: 1 });
    expect(storage.read("k3")).toEqual({});
    expect(storage.readCopy("k1")).toEqual({ html: "k1" });
    expect(storage.readCopy("k2")).toBeUndefined();
    expect(storage.readCopy("k3")).toBeUndefined();
  });
});

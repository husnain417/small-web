/**
 * Restore on return, end to end inside jsdom: the real trail store, the real
 * history-only navigation adapter (jsdom has no Navigation API) over jsdom's
 * own session history, the real address screen and the real gate. Only the
 * router and the API are stood in for.
 */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Site } from "@/lib/api";
import type { TrailState } from "@/lib/trail/store";
import type { TrailStop } from "@/lib/trail";
import type { PageCopy } from "./page-copy";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {}, push() {} }),
  usePathname: () => window.location.pathname,
}));

const { Screen } = await import("@/components/frame/Screen");
const { PersonProvider } = await import("@/lib/person");
const { ToastProvider } = await import("@/lib/toast");
const { getTrailStore } = await import("@/lib/trail");
const { AddressScreen } = await import("./AddressScreen");
const { ReturnGate, returnedTo } = await import("./ReturnGate");

const mara = { id: "p1", name: "mara", siteCount: 1 };
const site = (changes: Partial<Site> = {}): Site => ({
  address: "tidepool.zz",
  title: "Tidepool Notes",
  html: "<h1>As first written</h1>",
  author: { id: "p1", name: "mara" },
  publishedAt: "2026-11-02T10:00:00.000Z",
  updatedAt: null,
  ...changes,
});

/** What the server has at each address now. An address not here has nothing at it. */
let server: Record<string, Site>;
let posted: unknown[];
let unreachable: boolean;

function answer(url: string, init?: RequestInit): Response {
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (init?.method === "POST") {
    posted.push(JSON.parse(String(init.body)));
    return new Response("{}", { status: 201 });
  }
  if (path === "/sites") return new Response(JSON.stringify(Object.values(server)));
  if (path.startsWith("/search")) return new Response(JSON.stringify({ query: "", results: [] }));
  const address = decodeURIComponent(path.replace("/sites/", ""));
  return server[address]
    ? new Response(JSON.stringify(server[address]))
    : new Response(JSON.stringify({ statusCode: 404, code: "no_such_address", message: "nothing", address }), { status: 404 });
}

/** What the router would render for the URL: the page as the server has it now. */
function Route() {
  const path = window.location.pathname;
  if (!path.startsWith("/b/")) {
    return (
      <Screen stop={{ kind: "home", title: "Home" }} facts={["set by the browser"]}>
        <p>the front page</p>
      </Screen>
    );
  }
  const address = path.slice(3);
  const found = server[address];
  const copy: PageCopy = found
    ? { found: true, address, site: found, moreByAuthor: [] }
    : { found: false, address, word: address.split(".")[0], mentions: [], authors: {} };
  return <AddressScreen copy={copy} />;
}

let rerender: () => void = () => undefined;

function App() {
  return (
    <ToastProvider>
      <PersonProvider people={[mara]}>
        <ReturnGate>
          <Route />
        </ReturnGate>
      </PersonProvider>
    </ToastProvider>
  );
}

/** The router pushes a route, as Next.js does, and renders it. */
async function push(path: string) {
  await act(async () => {
    window.history.pushState({ __NA: true }, "", path);
    rerender();
  });
}

/** The person presses Back or Forward: the router renders the route under the gate when the browser has moved. */
async function traverse(delta: number) {
  const moved = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
  await act(async () => {
    window.history.go(delta);
    await moved;
    rerender();
  });
}

const frameHtml = () => document.querySelector("iframe")?.getAttribute("srcdoc") ?? "";
const notice = () => screen.queryByText(/^As you left it\./)?.textContent ?? null;

beforeEach(async () => {
  server = { "tidepool.zz": site(), "saltmarsh.zz": site({ address: "saltmarsh.zz", title: "Saltmarsh", html: "<p>marsh</p>" }) };
  posted = [];
  unreachable = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (unreachable) throw new TypeError("fetch failed");
      return answer(url, init);
    }),
  );
  const view = render(<App />);
  rerender = () => view.rerender(<App />);
  // Every test starts from a new stop, so nothing is left of the test before.
  await push(`/?start=${Math.random()}`);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("returnedTo", () => {
  const stop: TrailStop = { key: "k2", kind: "page", address: "tidepool.zz", title: "Tidepool Notes", via: "typed" };
  const state = (type: "push" | "traverse" | "load" | "reload", current: TrailStop = stop): TrailState => ({
    ready: true,
    trail: { stops: [{ key: "k1", kind: "home", title: "Home", via: "typed" }, current], index: 1, dropped: [] },
    arrival: { seq: 7, type, fromKey: null, intent: null },
  });

  it("is the stop the tab came back to by Back or Forward, when it is an address", () => {
    expect(returnedTo(state("traverse"))).toEqual({ key: "k2", seq: 7 });
    expect(returnedTo(state("traverse", { ...stop, kind: "nowhere" }))).toEqual({ key: "k2", seq: 7 });
  });

  it("is never a fresh arrival or a reload: those show the latest", () => {
    expect(returnedTo(state("push"))).toBeNull();
    expect(returnedTo(state("load"))).toBeNull();
    expect(returnedTo(state("reload"))).toBeNull();
  });

  it("is never one of the browser's own pages, and nothing before the trail is known", () => {
    expect(returnedTo(state("traverse", { key: "k2", kind: "search", query: "tide", title: "Search", via: "search" }))).toBeNull();
    expect(returnedTo({ ...state("traverse"), ready: false })).toBeNull();
  });
});

describe("a page gone back to is the page that was left", () => {
  it("a page edited meanwhile comes back as it was, says so, and shows the latest when asked", async () => {
    await push("/b/tidepool.zz");
    await waitFor(() => expect(frameHtml()).toContain("As first written"));
    await push("/b/saltmarsh.zz");
    await waitFor(() => expect(frameHtml()).toContain("marsh"));

    // The author saves a change.
    server["tidepool.zz"] = site({ title: "Tidepool Notes, revised", html: "<h1>Rewritten</h1>", updatedAt: "2026-12-09T10:00:00.000Z" });
    posted = [];
    await traverse(-1);

    // At once, from the kept copy: the page as it was left, not the route's new one.
    expect(frameHtml()).toContain("As first written");
    expect(frameHtml()).not.toContain("Rewritten");
    expect(document.querySelector("iframe")?.getAttribute("title")).toBe("Tidepool Notes");
    // Then the quiet check finds the change, and the page stays as it is.
    await waitFor(() => expect(notice()).toBe("As you left it. This page has changed since."));
    expect(frameHtml()).toContain("As first written");
    // The return was recorded once, as a return.
    await waitFor(() => expect(posted).toEqual([{ address: "tidepool.zz", via: "back_forward", from: "saltmarsh.zz", personId: "p1" }]));

    await userEvent.click(screen.getByRole("button", { name: "Show latest" }));
    await waitFor(() => expect(frameHtml()).toContain("Rewritten"));
    expect(notice()).toBeNull();
    expect(document.querySelector("iframe")?.getAttribute("title")).toBe("Tidepool Notes, revised");
    // In place: no new stop, no new visit.
    expect(posted).toHaveLength(1);

    // What was shown last is what the stop keeps: gone from and back to again, it is the new version, with nothing to say.
    await traverse(1);
    await traverse(-1);
    expect(frameHtml()).toContain("Rewritten");
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/sites/tidepool.zz")).length).toBeGreaterThan(1));
    expect(notice()).toBeNull();
  });

  it("a page deleted meanwhile comes back as it was, says so, then shows Nowhere in place", async () => {
    await push("/b/tidepool.zz");
    await waitFor(() => expect(frameHtml()).toContain("As first written"));
    await push("/b/saltmarsh.zz");
    delete server["tidepool.zz"];
    await traverse(-1);

    expect(frameHtml()).toContain("As first written");
    await waitFor(() => expect(notice()).toBe("As you left it. This page has been deleted since."));
    await userEvent.click(screen.getByRole("button", { name: "Show latest" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nothing lives at tidepool.zz"));
    expect(document.querySelector("iframe")).toBeNull();
    expect(notice()).toBeNull();
  });

  it("Nowhere comes back as Nowhere, and says so when a page has been published there since", async () => {
    await push("/b/seals.zz");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nothing lives at seals.zz"));
    await push("/b/saltmarsh.zz");
    server["seals.zz"] = site({ address: "seals.zz", title: "Harbour Seals", html: "<p>seals at last</p>" });
    await traverse(-1);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nothing lives at seals.zz");
    await waitFor(() => expect(notice()).toBe("As you left it. A page has been published here since."));
    await userEvent.click(screen.getByRole("button", { name: "Show latest" }));
    await waitFor(() => expect(frameHtml()).toContain("seals at last"));
  });

  it("a page that has not changed comes back without a word", async () => {
    await push("/b/tidepool.zz");
    await push("/b/saltmarsh.zz");
    await traverse(-1);
    expect(frameHtml()).toContain("As first written");
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/sites/tidepool.zz"))).toBe(true));
    await act(async () => undefined);
    expect(notice()).toBeNull();
    expect(screen.queryByRole("button", { name: "Show latest" })).toBeNull();
  });

  it("with the server out of reach the page still comes back as it was left, without a word", async () => {
    await push("/b/tidepool.zz");
    await push("/b/saltmarsh.zz");
    unreachable = true;
    await traverse(-1);
    expect(frameHtml()).toContain("As first written");
    await act(async () => undefined);
    expect(notice()).toBeNull();
  });

  it("a fresh arrival at the same address shows the latest, not the copy of an older stop", async () => {
    await push("/b/tidepool.zz");
    await push("/b/saltmarsh.zz");
    server["tidepool.zz"] = site({ html: "<h1>Rewritten</h1>", updatedAt: "2026-12-09T10:00:00.000Z" });
    await push("/b/tidepool.zz");
    await waitFor(() => expect(frameHtml()).toContain("Rewritten"));
    expect(notice()).toBeNull();
    // Two stops back is the older stop for the same address, still as it was left.
    await traverse(-2);
    expect(frameHtml()).toContain("As first written");
    await waitFor(() => expect(notice()).toBe("As you left it. This page has changed since."));
  });

  it("when no copy could be kept, the return falls back to what the route fetches", async () => {
    await push("/b/tidepool.zz");
    await waitFor(() => expect(frameHtml()).toContain("As first written"));
    // As if storage had been full: nothing is kept for the stop.
    getTrailStore().entries.removeCopy(getTrailStore().currentKey());
    await push("/b/saltmarsh.zz");
    server["tidepool.zz"] = site({ html: "<h1>Rewritten</h1>", updatedAt: "2026-12-09T10:00:00.000Z" });
    await traverse(-1);
    await waitFor(() => expect(frameHtml()).toContain("Rewritten"));
    expect(notice()).toBeNull();
    // And that is now kept, as on any arrival that shows the latest.
    expect(getTrailStore().entries.readCopy<PageCopy>(getTrailStore().currentKey())).toMatchObject({ found: true });
  });

  it("a stop dropped from the trail loses its kept copy", async () => {
    await push("/b/tidepool.zz");
    await waitFor(() => expect(frameHtml()).toContain("As first written"));
    const dropped = getTrailStore().currentKey();
    expect(getTrailStore().entries.readCopy(dropped)).toBeDefined();
    await traverse(-1);
    await push("/b/saltmarsh.zz");
    expect(getTrailStore().getState().trail.dropped.map((lost) => lost.stop.key)).toEqual([dropped]);
    expect(getTrailStore().entries.readCopy(dropped)).toBeUndefined();
  });
});

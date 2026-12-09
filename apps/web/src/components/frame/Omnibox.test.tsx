import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteSummary, SuggestResponse, SuggestResult } from "@/lib/api";
import type { Rest } from "./omnibox-model";

const go = vi.fn();
const push = vi.fn();
const suggestSites = vi.fn<(q: string, limit: number, signal?: AbortSignal) => Promise<SuggestResponse>>();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/trail", async () => ({
  useGo: () => go,
  searchPath: (await import("@/lib/trail/model")).searchPath,
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  suggestSites: (q: string, limit: number, signal?: AbortSignal) => suggestSites(q, limit, signal),
}));

const { Omnibox, SUGGEST_DELAY_MS } = await import("./Omnibox");

const found = (
  address: string,
  title: string,
  matchedIn: SuggestResult["matchedIn"] = "title",
  snippet: SuggestResult["snippet"] = [{ text: "Twice a day the sea walks out.", match: false }],
): SuggestResult => ({ address, title, author: { id: "a", name: "mara" }, matchedIn, snippet });
const answer = (query: string, results: SuggestResult[], total = results.length): SuggestResponse => ({ query, results, total });

const tidepool = found("tidepool.zz", "Tidepool Notes");
const saltmarsh = found("saltmarsh.zz", "A Year in the Salt Marsh", "text", [
  { text: "…when the ", match: false },
  { text: "ti", match: true },
  { text: "de turns", match: false },
]);
const sites: SiteSummary[] = [
  { address: "tidepool.zz", title: "Tidepool Notes", author: { id: "a", name: "mara" }, publishedAt: "2026-02-02T09:00:00.000Z" },
];

/** A request the test answers when it chooses to. */
function pending() {
  const calls: { q: string; signal?: AbortSignal; resolve(value: SuggestResponse): void; reject(error: unknown): void }[] = [];
  suggestSites.mockImplementation(
    (q, _limit, signal) => new Promise((resolve, reject) => calls.push({ q, signal, resolve, reject })),
  );
  return calls;
}

function setup(props: { size?: "toolbar" | "home"; rest?: Rest; sites?: SiteSummary[] } = {}) {
  render(<Omnibox size={props.size ?? "toolbar"} rest={props.rest} sites={props.sites} />);
  const field = screen.getByRole("combobox") as HTMLInputElement;
  act(() => field.focus());
  return field;
}

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const press = (field: HTMLElement, key: string) => fireEvent.keyDown(field, { key });
/** Lets the pause pass and the answer arrive. */
const settle = (ms = SUGGEST_DELAY_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
const options = () => screen.queryAllByRole("option");
const activeText = (field: HTMLElement) =>
  document.getElementById(field.getAttribute("aria-activedescendant") ?? "")?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  go.mockReset();
  push.mockReset();
  suggestSites.mockReset();
  suggestSites.mockImplementation(async (q) => answer(q, [tidepool, saltmarsh], 5));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the one field", () => {
  it.each(["toolbar", "home"] as const)("is the same combobox in the %s size", async (size) => {
    const field = setup({ size });
    expect(field.placeholder).toBe("Search every page, or type an address");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(options()).toHaveLength(0);

    type(field, "ti");
    await settle();
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(options().map((option) => option.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(activeText(field)).toContain("Tidepool Notes");
    expect(screen.getByRole("listbox").textContent).toContain("2 of 5 pages contain these letters");
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
  });

  it("at rest shows the address of the page, labelled, and selects it all on focus", () => {
    const field = setup({ rest: { value: "tidepool.zz", kind: "address" } });
    expect(field.value).toBe("tidepool.zz");
    expect(screen.getByText("Address")).toBeTruthy();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, "tidepool.zz".length]);
    expect(field.getAttribute("aria-expanded")).toBe("false");
    // The label is for an address on show, not for what is being typed.
    type(field, "ti");
    expect(screen.queryByText("Address")).toBeNull();
  });

  it("at rest shows the words on Search, and nothing elsewhere, without the label", () => {
    const field = setup({ rest: { value: "low tide", kind: "query" } });
    expect(field.value).toBe("low tide");
    expect(screen.queryByText("Address")).toBeNull();
    cleanup();
    expect(setup().value).toBe("");
    expect(screen.queryByText("Address")).toBeNull();
  });

  it("follows what it is told to show when the screen changes", () => {
    const { rerender } = render(<Omnibox size="toolbar" rest={{ value: "tidepool.zz", kind: "address" }} />);
    rerender(<Omnibox size="toolbar" rest={{ value: "", kind: "empty" }} />);
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("");
  });
});

describe("the highlighted row and Enter", () => {
  it("an address: the address row, and Enter goes there as typed", async () => {
    const field = setup();
    type(field, " Seals.zz ");
    expect(activeText(field)).toContain("Go to the address Seals.zz");
    expect(activeText(field)).toContain("nothing lives there yet");
    expect(activeText(field)).toContain("to go there");
    await settle();
    // Still the address row once pages are listed under it.
    expect(options()).toHaveLength(4);
    expect(activeText(field)).toContain("Go to the address Seals.zz");
    press(field, "Enter");
    expect(go).toHaveBeenCalledExactlyOnceWith("Seals.zz", { via: "typed" });
    expect(push).not.toHaveBeenCalled();
  });

  it("says a page lives at the address from the sites in memory or from the answer", async () => {
    const field = setup({ sites });
    type(field, "Tidepool.zz");
    expect(activeText(field)).toContain("a page lives there");
    cleanup();

    const other = setup();
    type(other, "tidepool.zz");
    expect(activeText(other)).toContain("nothing lives there yet");
    await settle();
    expect(activeText(other)).toContain("a page lives there");
  });

  it("words: the search row until pages arrive, then the first page; Enter opens it as typed", async () => {
    const field = setup();
    type(field, "ti");
    expect(options()).toHaveLength(1);
    expect(activeText(field)).toContain("Search every page for ti");
    expect(activeText(field)).toContain("to search");
    await settle();
    expect(activeText(field)).toContain("Tidepool Notes");
    expect(activeText(field)).toContain("to open it");
    // The hint is on the highlighted row only.
    expect(screen.getByRole("listbox").textContent?.match(/Return/g)).toHaveLength(1);
    press(field, "Enter");
    expect(go).toHaveBeenCalledExactlyOnceWith("tidepool.zz", { via: "typed" });
    expect(field.getAttribute("aria-expanded")).toBe("false");
  });

  it("words, Enter before any page is listed: searches", () => {
    const field = setup();
    type(field, "low tide");
    press(field, "Enter");
    expect(push).toHaveBeenCalledExactlyOnceWith("/search?q=low%20tide");
    expect(go).not.toHaveBeenCalled();
  });

  it("words nothing contains: the search row", async () => {
    suggestSites.mockImplementation(async (q) => answer(q, []));
    const field = setup();
    type(field, "zyzzyva");
    await settle();
    expect(options()).toHaveLength(1);
    press(field, "Enter");
    expect(push).toHaveBeenCalledExactlyOnceWith("/search?q=zyzzyva");
  });

  it("the arrow keys reach the search row, which is always last, and wrap", async () => {
    const field = setup();
    type(field, "ti");
    await settle();
    press(field, "ArrowDown");
    expect(activeText(field)).toContain("A Year in the Salt Marsh");
    press(field, "ArrowDown");
    expect(activeText(field)).toContain("Search every page for ti");
    press(field, "ArrowDown");
    expect(activeText(field)).toContain("Tidepool Notes");
    press(field, "ArrowUp");
    expect(activeText(field)).toContain("Search every page for ti");
    press(field, "Enter");
    expect(push).toHaveBeenCalledExactlyOnceWith("/search?q=ti");
    expect(go).not.toHaveBeenCalled();
  });

  it("a click follows the row clicked", async () => {
    const field = setup();
    type(field, "ti");
    await settle();
    fireEvent.click(options()[1]);
    expect(go).toHaveBeenCalledExactlyOnceWith("saltmarsh.zz", { via: "typed" });
  });

  it("with the list closed, Enter goes to an address and searches for words, whatever was listed", async () => {
    const field = setup();
    type(field, "ti");
    await settle();
    press(field, "Escape");
    press(field, "Enter");
    expect(push).toHaveBeenCalledExactlyOnceWith("/search?q=ti");
    expect(go).not.toHaveBeenCalled();

    act(() => field.focus());
    type(field, "tidepool.zz");
    press(field, "Escape");
    press(field, "Enter");
    expect(go).toHaveBeenCalledExactlyOnceWith("tidepool.zz", { via: "typed" });
  });

  it("Enter on the address at rest opens that address; on an emptied field it goes Home", () => {
    const field = setup({ rest: { value: "tidepool.zz", kind: "address" } });
    press(field, "Enter");
    expect(go).toHaveBeenCalledExactlyOnceWith("tidepool.zz", { via: "typed" });
    act(() => field.focus());
    type(field, "");
    press(field, "Enter");
    expect(push).toHaveBeenCalledExactlyOnceWith("/");
  });
});

describe("Escape and blur", () => {
  it("Escape closes the list and keeps the text; Escape again puts the value back and leaves the field", async () => {
    const field = setup({ rest: { value: "tidepool.zz", kind: "address" } });
    type(field, "ti");
    await settle();
    expect(field.getAttribute("aria-expanded")).toBe("true");

    press(field, "Escape");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(options()).toHaveLength(0);
    expect(field.value).toBe("ti");
    expect(document.activeElement).toBe(field);

    press(field, "Escape");
    expect(field.value).toBe("tidepool.zz");
    expect(document.activeElement).not.toBe(field);
    expect(go).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("an arrow key opens the list again after Escape, on the default row", async () => {
    const field = setup();
    type(field, "ti");
    await settle();
    press(field, "ArrowDown");
    press(field, "Escape");
    press(field, "ArrowDown");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(activeText(field)).toContain("Tidepool Notes");
  });

  it("leaving the field closes the list and puts the value back", async () => {
    const field = setup({ rest: { value: "low tide", kind: "query" } });
    type(field, "ti");
    await settle();
    act(() => field.blur());
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(field.value).toBe("low tide");
  });
});

describe("asking while typing", () => {
  it("waits for a pause, asks once for the last text with the limit, and gives up on what it asked before", async () => {
    const calls = pending();
    const field = setup();
    type(field, "t");
    await settle(SUGGEST_DELAY_MS - 1);
    expect(suggestSites).not.toHaveBeenCalled();
    type(field, "ti");
    await settle(SUGGEST_DELAY_MS - 1);
    expect(suggestSites).not.toHaveBeenCalled();
    await settle(1);
    expect(suggestSites).toHaveBeenCalledTimes(1);
    expect(suggestSites.mock.calls[0].slice(0, 2)).toEqual(["ti", 6]);
    expect(calls[0].signal?.aborted).toBe(false);

    type(field, "tid");
    expect(calls[0].signal?.aborted).toBe(true);
    await settle();
    expect(calls.map((call) => call.q)).toEqual(["ti", "tid"]);
  });

  it("asks nothing for an empty field and lists nothing", async () => {
    const field = setup();
    type(field, "ti");
    await settle();
    type(field, "   ");
    await settle();
    expect(suggestSites).toHaveBeenCalledTimes(1);
    expect(options()).toHaveLength(0);
    expect(field.getAttribute("aria-expanded")).toBe("false");
  });

  it("drops an answer that arrives after a later one", async () => {
    const calls = pending();
    const field = setup();
    type(field, "ti");
    await settle();
    type(field, "tid");
    await settle();
    await act(async () => calls[1].resolve(answer("tid", [saltmarsh], 1)));
    expect(options()).toHaveLength(2);
    // The answer for "ti" comes last. It is not shown.
    await act(async () => calls[0].resolve(answer("ti", [tidepool, saltmarsh], 5)));
    expect(options()).toHaveLength(2);
    expect(screen.getByRole("listbox").textContent).not.toContain("Tidepool Notes");
  });

  it("keeps the rows it has until the next answer arrives, and the search row highlighted meanwhile", async () => {
    const calls = pending();
    const field = setup();
    type(field, "ti");
    await settle();
    await act(async () => calls[0].resolve(answer("ti", [tidepool, saltmarsh], 5)));
    expect(activeText(field)).toContain("Tidepool Notes");

    type(field, "tid");
    // Before the pause, during it, and while the request is out: the same pages.
    for (const wait of [0, SUGGEST_DELAY_MS, 500]) {
      await settle(wait);
      expect(options()).toHaveLength(3);
      expect(options()[0].textContent).toContain("Tidepool Notes");
      expect(options()[2].textContent).toContain("Search every page for tid");
      // Enter must not open a page found for other letters.
      expect(activeText(field)).toContain("Search every page for tid");
    }
    await act(async () => calls[1].resolve(answer("tid", [saltmarsh], 1)));
    expect(options()).toHaveLength(2);
    expect(activeText(field)).toContain("A Year in the Salt Marsh");
  });

  it("keeps the row the person moved to highlighted when rows arrive around it", async () => {
    const calls = pending();
    const field = setup();
    type(field, "tidepool.zz");
    press(field, "ArrowDown");
    expect(activeText(field)).toContain("Search every page for tidepool.zz");
    await settle();
    await act(async () => calls[0].resolve(answer("tidepool.zz", [found("tidepool.zz", "Tidepool Notes", "address")])));
    expect(options()).toHaveLength(3);
    expect(activeText(field)).toContain("Search every page for tidepool.zz");
  });

  it("says nothing when the request fails: the address row and the search row are what is left", async () => {
    const field = setup();
    type(field, "ti");
    await settle();
    expect(options()).toHaveLength(3);

    suggestSites.mockRejectedValue(new Error("out of reach"));
    type(field, "tid");
    await settle();
    expect(options()).toHaveLength(1);
    expect(activeText(field)).toContain("Search every page for tid");
    type(field, "tid.zz");
    await settle();
    expect(options().map((option) => option.textContent)).toEqual([
      expect.stringContaining("Go to the address tid.zz"),
      expect.stringContaining("Search every page for tid.zz"),
    ]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("marks, and text that is only ever text", () => {
  const marksIn = (element: Element) => [...element.querySelectorAll("mark")].map((mark) => mark.textContent);

  it("marks the letters in the title, in the address or in the snippet, where they were found", async () => {
    suggestSites.mockImplementation(async (q) =>
      answer(q, [
        found("lowtide.zz", "Low Tide Tables", "title"),
        found("tinroof.zz", "Rain", "address"),
        saltmarsh,
      ]),
    );
    const field = setup();
    type(field, "ti");
    await settle();
    const [title, address, text] = options();
    expect(marksIn(title)).toEqual(["Ti"]);
    expect(title.querySelector("mark")?.parentElement?.textContent).toBe("Low Tide Tables");
    expect(marksIn(address)).toEqual(["ti"]);
    expect(address.querySelector("mark")?.parentElement?.textContent).toBe("tinroof.zz");
    expect(address.textContent).toContain("tinroof.zz, by mara");
    // Found in the text only: the title and address are left alone, the snippet carries the mark.
    expect(marksIn(text)).toEqual(["ti"]);
    expect(text.querySelector("p mark")).not.toBeNull();
    expect(text.querySelector("p")?.textContent).toBe("…when the tide turns");
  });

  it("prints a hostile title, snippet and typed text as text", async () => {
    const hostile = '<script>alert(1)</script><img src=x onerror="alert(2)">';
    suggestSites.mockImplementation(async (q) =>
      answer(q, [found("evil.zz", hostile, "title", [{ text: hostile, match: true }])]),
    );
    const field = setup();
    type(field, hostile);
    await settle();
    const list = screen.getByRole("listbox");
    expect(list.querySelector("script")).toBeNull();
    expect(list.querySelector("img")).toBeNull();
    const [page, search] = options();
    expect(page.textContent).toContain(hostile);
    expect(search.textContent).toContain(`Search every page for ${hostile}`);
    expect(field.value).toBe(hostile);
  });
});

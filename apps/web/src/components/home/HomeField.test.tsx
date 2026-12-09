import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchResponse, SearchResult, SiteSummary } from "@/lib/api";
import type { Suggestion } from "./suggestions";

const searchSites = vi.fn<(q: string, signal?: AbortSignal) => Promise<SearchResponse>>();

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  searchSites: (q: string, signal?: AbortSignal) => searchSites(q, signal),
}));

const { HomeField, SEARCH_DELAY_MS } = await import("./HomeField");

const site = (address: string, title: string): SiteSummary => ({
  address,
  title,
  author: { id: "a", name: "mara" },
  publishedAt: "2026-02-02T09:00:00.000Z",
});
const sites = [site("tidepool.zz", "Tidepool Notes"), site("tideline.zz", "Tide Lines"), site("birdlog.zz", "Morning Bird Log")];

function setup() {
  const onChoose = vi.fn<(option: Suggestion) => void>();
  render(<HomeField sites={sites} onChoose={onChoose} />);
  const field = screen.getByRole("combobox");
  return { onChoose, field, user: userEvent.setup() };
}

const activeText = (field: HTMLElement) =>
  document.getElementById(field.getAttribute("aria-activedescendant") ?? "")?.textContent ?? null;

beforeEach(() => {
  searchSites.mockReset();
  // Search out of reach unless a test says otherwise: the list is then the title and address matches.
  searchSites.mockRejectedValue(new Error("out of reach"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("HomeField", () => {
  it("is a closed combobox until something is typed", async () => {
    const { field, user } = setup();
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    await user.type(field, "tide");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("highlights the search row for words and chooses it on Enter", async () => {
    const { field, user, onChoose } = setup();
    await user.type(field, "tide");
    expect(activeText(field)).toContain("Search every page for tide");
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("aria-selected"))).toEqual([
      "false",
      "false",
      "true",
    ]);
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith({ kind: "search", id: "search", query: "tide" });
  });

  it("highlights the address row for an address", async () => {
    const { field, user, onChoose } = setup();
    await user.type(field, "seals.zz");
    expect(activeText(field)).toContain("Go to the address seals.zz");
    expect(activeText(field)).toContain("nothing lives there yet");
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith({ kind: "address", id: "address", address: "seals.zz", exists: false });
  });

  it("says when a page lives at the typed address", async () => {
    const { field, user } = setup();
    await user.type(field, "tidepool.zz");
    expect(activeText(field)).toContain("a page lives there");
  });

  it("moves with the arrow keys, wrapping at both ends", async () => {
    const { field, user, onChoose } = setup();
    await user.type(field, "tide");
    await user.keyboard("{ArrowDown}");
    expect(activeText(field)).toContain("Tidepool Notes");
    await user.keyboard("{ArrowDown}");
    expect(activeText(field)).toContain("Tide Lines");
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(activeText(field)).toContain("Search every page");
    await user.keyboard("{ArrowUp}");
    expect(activeText(field)).toContain("Tide Lines");
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "page", site: sites[1] }));
  });

  it("goes back to the default row when the text changes", async () => {
    const { field, user } = setup();
    await user.type(field, "tide");
    await user.keyboard("{ArrowDown}");
    await user.type(field, "p");
    expect(activeText(field)).toContain("Search every page for tidep");
  });

  it("closes on Escape, keeps the text, and opens again on an arrow key or more typing", async () => {
    const { field, user } = setup();
    await user.type(field, "tide");
    await user.keyboard("{Escape}");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect((field as HTMLInputElement).value).toBe("tide");
    await user.keyboard("{ArrowDown}");
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(activeText(field)).toContain("Search every page");
    await user.keyboard("{Escape}");
    await user.type(field, "s");
    expect(field.getAttribute("aria-expanded")).toBe("true");
  });

  it("chooses a row on click without losing focus first", async () => {
    const { field, user, onChoose } = setup();
    await user.type(field, "bird");
    const row = screen.getByRole("option", { name: /Morning Bird Log/ });
    // The list cancels mousedown so the field keeps focus and the list stays open for the click.
    expect(fireEvent.mouseDown(row)).toBe(false);
    await user.click(row);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "page", site: sites[2] }));
  });

  it("closes when focus leaves and clears from the Clear button", async () => {
    const { field, user } = setup();
    await user.type(field, "tide");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect((field as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(field);
    await user.type(field, "tide");
    await user.tab();
    await user.tab();
    expect(field.getAttribute("aria-expanded")).toBe("false");
  });

  it("marks the typed letters in a title as text", async () => {
    const { field, user } = setup();
    await user.type(field, "tide");
    const marks = [...document.querySelectorAll("mark")].map((mark) => mark.textContent);
    expect(marks).toEqual(["Tide", "Tide"]);
  });
});

const result = (address: string, title: string, word = "tide"): SearchResult => ({
  address,
  title,
  snippet: [
    { text: "…either side of a low spring ", match: false },
    { text: word, match: true },
    { text: ", when the water is still.…", match: false },
  ],
  score: 1,
});

/** A search the test answers when it chooses to. */
function pendingSearch() {
  const asked: { q: string; signal?: AbortSignal; answer(results: SearchResult[]): void; fail(): void }[] = [];
  searchSites.mockImplementation(
    (q, signal) =>
      new Promise<SearchResponse>((resolve, reject) => {
        asked.push({ q, signal, answer: (results) => resolve({ query: q, results }), fail: () => reject(new Error("no")) });
      }),
  );
  return asked;
}

describe("HomeField asking Search while the person types", () => {
  function setupTimed() {
    vi.useFakeTimers();
    const onChoose = vi.fn<(option: Suggestion) => void>();
    render(<HomeField sites={sites} onChoose={onChoose} />);
    const field = screen.getByRole("combobox") as HTMLInputElement;
    fireEvent.focus(field);
    const type = (text: string) => fireEvent.change(field, { target: { value: text } });
    const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
    /** Lets an answered request reach the screen. */
    const settle = () => act(async () => undefined);
    const rows = () => screen.getAllByRole("option").map((option) => option.textContent);
    return { field, onChoose, type, wait, settle, rows };
  }

  it("waits for a pause in the typing, then asks once for what is in the field", async () => {
    const asked = pendingSearch();
    const { type, wait } = setupTimed();
    type("t");
    await wait(SEARCH_DELAY_MS - 1);
    type("ti");
    await wait(SEARCH_DELAY_MS - 1);
    type(" tide ");
    await wait(SEARCH_DELAY_MS - 1);
    expect(asked).toHaveLength(0);
    await wait(1);
    expect(asked.map((request) => request.q)).toEqual(["tide"]);
    // More space around the same words is not a new question.
    type("tide  ");
    await wait(SEARCH_DELAY_MS * 2);
    expect(asked).toHaveLength(1);
  });

  it("asks nothing for an empty field", async () => {
    const asked = pendingSearch();
    const { type, wait } = setupTimed();
    type("   ");
    await wait(SEARCH_DELAY_MS * 2);
    type("tide");
    type("");
    await wait(SEARCH_DELAY_MS * 2);
    expect(asked).toHaveLength(0);
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("shows the title matches first, then two line rows from Search with the word marked as text", async () => {
    const asked = pendingSearch();
    const { type, wait, settle, rows } = setupTimed();
    type("tide");
    expect(rows()).toHaveLength(3);
    expect(screen.getByRole("listbox").textContent).toContain("title or address has these letters");
    await wait(SEARCH_DELAY_MS);
    // Still the fallback while the request is on its way.
    expect(rows()).toHaveLength(3);

    asked[0].answer([
      result("birdlog.zz", "Morning Bird Log"),
      result("tidepool.zz", "Tidepool Notes"),
      result("tideline.zz", "Tide Lines"),
      result("elsewhere.zz", "<b>Not in the list</b>"),
    ]);
    await settle();
    expect(screen.getByRole("listbox").textContent).toContain("3 of 4 that use the word");
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(4);
    expect(options[0].textContent).toContain("Morning Bird Log");
    expect(options[0].textContent).toContain("birdlog.zz, by mara");
    // The snippet: the word in a <mark>, and the full stop before the closing ellipsis dropped.
    expect(options[0].querySelector("p")?.textContent).toBe("…either side of a low spring tide, when the water is still…");
    expect(options[0].querySelector("p mark")?.textContent).toBe("tide");
    expect(options[3].textContent).toContain("Search every page for tide");
    expect(document.querySelector("b")).toBeNull();
  });

  it("drops the answer to a question that is no longer in the field, and gives the request up", async () => {
    const asked = pendingSearch();
    const { type, wait, settle, rows } = setupTimed();
    type("tide");
    await wait(SEARCH_DELAY_MS);
    type("bird");
    expect(asked[0].signal?.aborted).toBe(true);
    await wait(SEARCH_DELAY_MS);
    expect(asked.map((request) => request.q)).toEqual(["tide", "bird"]);

    // The answers come back in the wrong order: the later question's first, then the stale one.
    asked[1].answer([result("birdlog.zz", "Morning Bird Log", "bird")]);
    await settle();
    asked[0].answer([result("tidepool.zz", "Tidepool Notes"), result("tideline.zz", "Tide Lines")]);
    await settle();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain("Morning Bird Log");
    expect(screen.getByRole("listbox").textContent).toContain("1 of 1 that use the word");
    expect(screen.getByRole("listbox").textContent).not.toContain("Tidepool Notes");
  });

  it("keeps the list still while the next answer is on its way, and the highlighted row where it is", async () => {
    const asked = pendingSearch();
    const { field, type, wait, settle, rows } = setupTimed();
    type("tid");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(activeText(field)).toContain("Tidepool Notes");
    await wait(SEARCH_DELAY_MS);
    // Search puts another page above the highlighted one: the highlight stays on its page.
    asked[0].answer([result("birdlog.zz", "Morning Bird Log"), result("tidepool.zz", "Tidepool Notes")]);
    await settle();
    expect(rows()[0]).toContain("Morning Bird Log");
    expect(activeText(field)).toContain("Tidepool Notes");

    // One more letter: the rows from Search stay until the new answer is in, then give way.
    type("tide");
    const before = rows().slice(0, 2);
    expect(before[0]).toContain("when the water is still");
    await wait(SEARCH_DELAY_MS);
    expect(rows().slice(0, 2)).toEqual(before);
    expect(activeText(field)).toContain("Search every page for tide");
    asked[1].answer([result("tideline.zz", "Tide Lines")]);
    await settle();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain("Tide Lines");
    expect(activeText(field)).toContain("Search every page for tide");
  });

  it("falls back to the title matches when Search finds nothing or cannot be reached, without a word", async () => {
    const asked = pendingSearch();
    const { type, wait, settle, rows } = setupTimed();
    type("tide");
    await wait(SEARCH_DELAY_MS);
    asked[0].answer([result("birdlog.zz", "Morning Bird Log")]);
    await settle();
    expect(rows()[0]).toContain("Morning Bird Log");

    type("tidep");
    await wait(SEARCH_DELAY_MS);
    asked[1].answer([]);
    await settle();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain("Tidepool Notes");
    expect(screen.getByRole("listbox").querySelector("p")).toBeNull();

    type("tide");
    await wait(SEARCH_DELAY_MS);
    asked[2].answer([result("birdlog.zz", "Morning Bird Log")]);
    await settle();
    type("tid");
    await wait(SEARCH_DELAY_MS);
    asked[3].fail();
    await settle();
    expect(rows()).toHaveLength(3);
    expect(rows()[0]).toContain("Tidepool Notes");
    expect(screen.getByRole("listbox").textContent).toContain("title or address has these letters");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("chooses a row from Search with Enter, by its address", async () => {
    const asked = pendingSearch();
    const { field, onChoose, type, wait, settle } = setupTimed();
    type("tide");
    await wait(SEARCH_DELAY_MS);
    asked[0].answer([result("birdlog.zz", "Morning Bird Log")]);
    await settle();
    fireEvent.keyDown(field, { key: "ArrowUp" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "page", site: sites[2] }));
  });
});

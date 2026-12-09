import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SiteSummary } from "@/lib/api";
import { HomeField } from "./HomeField";
import type { Suggestion } from "./suggestions";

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

afterEach(cleanup);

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

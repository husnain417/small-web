import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchResult } from "@/lib/api";

vi.mock("@/lib/trail", () => ({
  useTrail: () => ({ current: undefined, backStop: undefined, back: () => undefined }),
  useGo: () => () => undefined,
  searchPath: (query: string) => `/search?q=${encodeURIComponent(query)}`,
}));

const { Nowhere } = await import("./Nowhere");
const { NowhereMentions } = await import("./NowhereMentions");

const found: SearchResult = {
  address: "birdlog.zz",
  title: "Morning Bird Log",
  snippet: [
    { text: "…two grey ", match: false },
    { text: "seals", match: true },
    { text: " hauled out…", match: false },
  ],
  score: 1,
};

afterEach(cleanup);

describe("Nowhere", () => {
  it("with pages that mention the word: two columns, the mentions on the right", () => {
    render(
      <Nowhere
        address="seals.zz"
        word="seals"
        mentionCount={1}
        mentions={<NowhereMentions word="seals" results={[found]} authors={{ "birdlog.zz": "mara" }} />}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nothing lives at seals.zz");
    const mentions = screen.getByRole("heading", { name: /Pages that mention seals/ }).closest("section")!;
    expect(mentions.className).toContain("border-l");
    expect(mentions.textContent).toContain("Morning Bird Log");
    expect(mentions.querySelector("mark")?.textContent).toBe("seals");
    expect(document.querySelectorAll("section")).toHaveLength(2);
    expect(screen.getByText("1 page uses the word")).toBeTruthy();
    expect(screen.queryByText(/No page mentions/)).toBeNull();
  });

  it("with no page that mentions the word: one column, no divider and no empty half", () => {
    render(<Nowhere address="seals.zz" word="seals" mentionCount={0} mentions={null} />);
    const sections = document.querySelectorAll("section");
    expect(sections).toHaveLength(1);
    expect(document.querySelector(".border-l")).toBeNull();
    // The statement is a centred column of its own, not the left half of two.
    expect(sections[0].className).toContain("mx-auto");
    expect(sections[0].className).not.toContain("flex-1");
    expect(sections[0].textContent).toContain("No page mentions seals either.");
    expect(screen.getByText("no page uses the word")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Publish something at seals\.zz/ })).toBeTruthy();
  });

  it("says nothing about mentions when Search could not be asked", () => {
    render(<Nowhere address="seals.zz" word="seals" mentionCount={null} mentions={null} />);
    expect(screen.queryByText(/No page mentions/)).toBeNull();
    expect(document.querySelectorAll("section")).toHaveLength(1);
  });
});

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Snippet, tidySnippet } from "./Snippet";

afterEach(cleanup);

describe("tidySnippet", () => {
  it("drops the sentence punctuation before a closing ellipsis", () => {
    expect(tidySnippet([{ text: "a drawer of handkerchiefs.…", match: false }])).toEqual([
      { text: "a drawer of handkerchiefs…", match: false },
    ]);
    expect(
      tidySnippet([
        { text: "…folded ", match: false },
        { text: "handkerchiefs", match: true },
        { text: ".…", match: false },
      ]),
    ).toEqual([
      { text: "…folded ", match: false },
      { text: "handkerchiefs", match: true },
      { text: "…", match: false },
    ]);
    expect(tidySnippet([{ text: "is it there?! …", match: false }])[0].text).toBe("is it there…");
  });

  it("leaves every other snippet as the API sent it", () => {
    const whole = [
      { text: "…the tide. It turns at ", match: false },
      { text: "noon", match: true },
      { text: " and again…", match: false },
    ];
    expect(tidySnippet(whole)).toBe(whole);
    const ended = [{ text: "The page ends here.", match: false }];
    expect(tidySnippet(ended)).toBe(ended);
    expect(tidySnippet([])).toEqual([]);
  });
});

describe("Snippet", () => {
  it("shows a snippet cut after a full stop with the ellipsis alone", () => {
    const { container } = render(
      <p>
        <Snippet
          segments={[
            { text: "a drawer of ", match: false },
            { text: "handkerchiefs", match: true },
            { text: ".…", match: false },
          ]}
        />
      </p>,
    );
    expect(container.textContent).toBe("a drawer of handkerchiefs…");
  });

  it("prints the segments in order and marks the matches", () => {
    const { container } = render(
      <p>
        <Snippet
          segments={[
            { text: "…a low spring ", match: false },
            { text: "tide", match: true },
            { text: ", when the ", match: false },
            { text: "tides", match: true },
            { text: " turn…", match: false },
          ]}
        />
      </p>,
    );
    expect(container.textContent).toBe("…a low spring tide, when the tides turn…");
    expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(["tide", "tides"]);
  });

  it("shows markup in a segment as text and never builds elements from it", () => {
    const hostile = '<script>window.hacked = true</script><img src=x onerror="alert(1)">';
    const { container } = render(
      <p>
        <Snippet
          segments={[
            { text: hostile, match: false },
            { text: "<b>bold</b>", match: true },
          ]}
        />
      </p>,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toBe(`${hostile}<b>bold</b>`);
    expect(container.querySelector("mark")?.textContent).toBe("<b>bold</b>");
  });

  it("prints nothing for an empty snippet", () => {
    const { container } = render(
      <p>
        <Snippet segments={[]} />
      </p>,
    );
    expect(container.textContent).toBe("");
  });
});

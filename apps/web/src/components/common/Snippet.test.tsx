import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Snippet } from "./Snippet";

afterEach(cleanup);

describe("Snippet", () => {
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

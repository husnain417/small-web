import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FRAME_CSP, SANDBOX, SandboxedPage, buildSrcDoc, watchFrameDocument } from "./SandboxedPage";

const AUTHOR_HTML =
  '<style>body { background: url(https://evil.example/x.png) }</style>' +
  '<h1>Tidepool &amp; Notes</h1><p>See <a href="Seals.ZZ/"><em>the harbour seals</em></a>,' +
  ' <a href="#top">top</a>, <a href="mailto:m@x.zz">mail</a> and <a>nothing</a>.</p>';

/** The frame's document, parsed the way the browser parses a srcdoc. */
function frameDocument(html = AUTHOR_HTML): Document {
  return new DOMParser().parseFromString(buildSrcDoc(html), "text/html");
}

describe("buildSrcDoc", () => {
  it("puts the policy first in the head, straight after the charset", () => {
    const head = frameDocument().head;
    expect(head.children[0].getAttribute("charset")).toBe("utf-8");
    const policy = head.children[1];
    expect(policy.tagName).toBe("META");
    expect(policy.getAttribute("http-equiv")).toBe("Content-Security-Policy");
    expect(policy.getAttribute("content")).toBe(FRAME_CSP);
    expect(head.children[2].tagName).toBe("BASE");
    expect(head.children[2].getAttribute("target")).toBe("_self");
    expect(head.children).toHaveLength(3);
  });

  it("the policy allows inline CSS and nothing from anywhere", () => {
    expect(FRAME_CSP).toBe("default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
  });

  it("places the author's HTML in the body untouched", () => {
    const doc = buildSrcDoc(AUTHOR_HTML);
    expect(doc).toBe(
      '<!doctype html><html><head><meta charset="utf-8">' +
        `<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">` +
        '<base target="_self"></head><body>' +
        AUTHOR_HTML +
        "</body></html>",
    );
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf(AUTHOR_HTML));
  });

  it("keeps the policy ahead of anything the author writes, even a head of their own", () => {
    const doc = frameDocument('<head><meta http-equiv="Content-Security-Policy" content="default-src *"></head><p>x</p>');
    const policies = doc.querySelectorAll('meta[http-equiv="Content-Security-Policy"]');
    expect(policies[0].getAttribute("content")).toBe(FRAME_CSP);
    expect(doc.head.children[1]).toBe(policies[0]);
  });
});

describe("SandboxedPage", () => {
  it("renders an iframe whose sandbox is exactly allow-same-origin", () => {
    expect(SANDBOX).toBe("allow-same-origin");
    const { container } = render(
      <SandboxedPage html={AUTHOR_HTML} title="Tidepool Notes" onFollow={vi.fn()} onHover={vi.fn()} onReady={vi.fn()} onScroll={vi.fn()} />,
    );
    const frame = container.querySelector("iframe");
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(frame?.getAttribute("srcdoc")).toBe(buildSrcDoc(AUTHOR_HTML));
    expect(frame?.getAttribute("title")).toBe("Tidepool Notes");
    expect(frame?.hasAttribute("src")).toBe(false);
    expect(frame?.hasAttribute("allow")).toBe(false);
    // The author's HTML is nowhere in our own document as markup.
    expect(container.querySelector("h1")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("is drawn inert, and stays inert for as long as our listener is not on the document it shows", () => {
    const { container, unmount } = render(
      <SandboxedPage html={AUTHOR_HTML} title="Tidepool Notes" onFollow={vi.fn()} onHover={vi.fn()} onReady={vi.fn()} onScroll={vi.fn()} />,
    );
    const frame = container.querySelector("iframe")!;
    // jsdom never loads the srcdoc, which is the moment before a real frame has loaded: nothing may reach it.
    expect(frame.hasAttribute("inert")).toBe(true);
    expect(frame.dataset.armed).toBeUndefined();
    // A document that is not ours finishing its load does not change that.
    frame.dispatchEvent(new Event("load"));
    expect(frame.hasAttribute("inert")).toBe(true);
    expect(frame.dataset.armed).toBeUndefined();
    unmount();
  });
});

describe("watchFrameDocument", () => {
  function setup() {
    const doc = frameDocument();
    const onFollow = vi.fn();
    const onHover = vi.fn();
    const stop = watchFrameDocument(doc, { onFollow, onHover });
    const click = (target: Element, init: MouseEventInit = {}) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
      target.dispatchEvent(event);
      return event;
    };
    return { doc, onFollow, onHover, stop, click };
  }

  it("a click on a link calls go with the raw href and prevents the frame from navigating", () => {
    const { doc, onFollow, click } = setup();
    const event = click(doc.querySelector('a[href="Seals.ZZ/"]')!);
    expect(event.defaultPrevented).toBe(true);
    expect(onFollow).toHaveBeenCalledTimes(1);
    expect(onFollow).toHaveBeenCalledWith("Seals.ZZ/", "the harbour seals");
  });

  it("a click on something inside a link counts as the link", () => {
    const { doc, onFollow, click } = setup();
    const event = click(doc.querySelector("a em")!);
    expect(event.defaultPrevented).toBe(true);
    expect(onFollow).toHaveBeenCalledWith("Seals.ZZ/", "the harbour seals");
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])(
    "a modified click %j is cancelled and followed nowhere",
    (init) => {
      const { doc, onFollow, click } = setup();
      const event = click(doc.querySelector('a[href="Seals.ZZ/"]')!, init);
      expect(event.defaultPrevented).toBe(true);
      expect(onFollow).not.toHaveBeenCalled();
    },
  );

  it("a middle click (auxclick) is cancelled too", () => {
    const { doc, onFollow } = setup();
    const event = new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 });
    doc.querySelector('a[href="Seals.ZZ/"]')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onFollow).not.toHaveBeenCalled();
  });

  it("in-page jumps and mail links are cancelled and are not addresses", () => {
    const { doc, onFollow, click } = setup();
    expect(click(doc.querySelector('a[href="#top"]')!).defaultPrevented).toBe(true);
    expect(click(doc.querySelector('a[href^="mailto:"]')!).defaultPrevented).toBe(true);
    expect(onFollow).not.toHaveBeenCalled();
  });

  it("clicks that are not on a link are left alone", () => {
    const { doc, onFollow, click } = setup();
    expect(click(doc.querySelector("h1")!).defaultPrevented).toBe(false);
    expect(click(doc.querySelector("a:not([href])")!).defaultPrevented).toBe(false);
    expect(onFollow).not.toHaveBeenCalled();
  });

  it("reads out the link under the pointer or focus, and clears it on leaving", () => {
    const { doc, onHover } = setup();
    const link = doc.querySelector("a em")!;
    link.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(onHover).toHaveBeenLastCalledWith("Seals.ZZ/");
    link.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    expect(onHover).toHaveBeenLastCalledWith(null);
    doc.querySelector('a[href="#top"]')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(onHover).toHaveBeenLastCalledWith("#top");
    doc.querySelector("h1")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(onHover).toHaveBeenCalledTimes(3);
  });

  it("stops listening when asked", () => {
    const { doc, onFollow, stop, click } = setup();
    stop();
    expect(click(doc.querySelector('a[href="Seals.ZZ/"]')!).defaultPrevented).toBe(false);
    expect(onFollow).not.toHaveBeenCalled();
  });
});

"use client";

/**
 * THE CONTAINMENT BOUNDARY. This is the only place an author's HTML is put on
 * screen. Everything else in the app treats author strings as plain text.
 *
 * Guarantees, and the line that gives each:
 *
 * 1. The page runs nothing. The iframe's sandbox is exactly `allow-same-origin`
 *    (SANDBOX below): no `allow-scripts`, so no script, no inline handler, no
 *    `javascript:` URL and no meta refresh runs; no `allow-forms`, no
 *    `allow-popups`, no `allow-top-navigation`, so it cannot submit, open a
 *    window or move our tab.
 * 2. The page loads nothing. The first element of the document we assemble,
 *    after the charset, is a Content-Security-Policy (FRAME_CSP below) whose
 *    `default-src 'none'` blocks every image, font, stylesheet, frame and
 *    request, CSS `url()` and `@import` included. Only the author's own inline
 *    CSS is allowed.
 * 3. The page goes nowhere on its own. Every click on a link is cancelled by
 *    our listener on the frame's document (`watchFrameDocument`) and handed to
 *    the browser's `go()` as the raw `href` text. The frame itself never
 *    navigates.
 * 4. The page cannot draw outside its box. It is a separate document in an
 *    iframe, so `position: fixed` and friends stop at the frame's edge. The
 *    toolbar, the strip and the trail panel are outside it.
 * 5. Nothing leaves the frame as markup. We read two strings from it (an href
 *    and a link's text) and a scroll offset. No node is moved into our
 *    document and nothing is passed to `dangerouslySetInnerHTML`.
 *
 * `allow-same-origin` is what lets OUR code read the frame's document to do 3
 * and to save scroll. It is safe only because scripts are off: with scripts on,
 * the page could reach back into the app.
 *
 * The API also sanitises HTML at publish time. That is a second layer; this
 * file does not rely on it.
 */
import { useEffect, useEffectEvent, useMemo, useRef } from "react";

/** The whole sandbox attribute. Do not add tokens. */
export const SANDBOX = "allow-same-origin";

/** Nothing from the network, no base URL tricks, no form targets. Inline CSS only. */
export const FRAME_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

/**
 * The document shown in the frame. The policy comes before anything of the
 * author's, so it governs all of it. The author's HTML goes in the body as it is.
 */
export function buildSrcDoc(authorHtml: string): string {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">` +
    '<base target="_self"></head><body>' +
    authorHtml +
    "</body></html>"
  );
}

export interface FrameLinkHandlers {
  /** A plain click on a link. `href` is the raw attribute text; `text` is the link's words. */
  onFollow(href: string, text: string): void;
  /** The pointer or focus is on a link (`href`), or has left it (null). */
  onHover(href: string | null): void;
}

/** Duck typed: nodes of the frame belong to another realm, so `instanceof` would lie. */
function linkAt(target: EventTarget | null): Element | null {
  const node = target as (Node & { closest?: Element["closest"] }) | null;
  if (!node) return null;
  const element = typeof node.closest === "function" ? (node as Element) : node.parentElement;
  return element?.closest("a[href]") ?? null;
}

/**
 * Listens on the frame's document from outside it. Every activation of a link
 * is cancelled, whatever the button or modifier, so the frame never navigates.
 * Only a plain click is followed, through `onFollow`.
 */
export function watchFrameDocument(doc: Document, handlers: FrameLinkHandlers): () => void {
  const onClick = (event: MouseEvent) => {
    const link = linkAt(event.target);
    if (!link) return;
    event.preventDefault();
    // Modified and middle clicks ask for a new tab or window. The sandbox has none to give.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const href = (link.getAttribute("href") ?? "").trim();
    if (href === "" || /^mailto:/i.test(href)) return;
    if (href.startsWith("#")) {
      // A jump inside the page: we scroll the frame ourselves.
      doc.getElementById(decodeFragment(href.slice(1)))?.scrollIntoView();
      return;
    }
    handlers.onFollow(href, (link.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120));
  };
  const onAuxClick = (event: MouseEvent) => {
    if (linkAt(event.target)) event.preventDefault();
  };
  const onEnter = (event: Event) => {
    const link = linkAt(event.target);
    if (link) handlers.onHover(link.getAttribute("href") ?? "");
  };
  const onLeave = (event: Event) => {
    if (linkAt(event.target)) handlers.onHover(null);
  };
  // Forms are removed at publish and blocked by the policy. Cancelled here as well.
  const onSubmit = (event: Event) => event.preventDefault();

  doc.addEventListener("click", onClick, true);
  doc.addEventListener("auxclick", onAuxClick, true);
  doc.addEventListener("submit", onSubmit, true);
  doc.addEventListener("mouseover", onEnter);
  doc.addEventListener("focusin", onEnter);
  doc.addEventListener("mouseout", onLeave);
  doc.addEventListener("focusout", onLeave);
  return () => {
    doc.removeEventListener("click", onClick, true);
    doc.removeEventListener("auxclick", onAuxClick, true);
    doc.removeEventListener("submit", onSubmit, true);
    doc.removeEventListener("mouseover", onEnter);
    doc.removeEventListener("focusin", onEnter);
    doc.removeEventListener("mouseout", onLeave);
    doc.removeEventListener("focusout", onLeave);
  };
}

function decodeFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

const SCROLL_SAVE_MS = 120;

export function SandboxedPage({
  html,
  title,
  onFollow,
  onHover,
  onReady,
  onScroll,
}: FrameLinkHandlers & {
  /** The author's HTML. Untrusted. */
  html: string;
  /** Names the frame for assistive technology. Author text, set as an attribute only. */
  title: string;
  /** The frame's document has loaded. `scrollTo` moves the page inside the frame. */
  onReady(scrollTo: (y: number) => void): void;
  /** The page was scrolled inside the frame. Called at most every 120 ms, and once more at the end. */
  onScroll(y: number): void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const srcDoc = useMemo(() => buildSrcDoc(html), [html]);
  const follow = useEffectEvent(onFollow);
  const hover = useEffectEvent(onHover);
  const ready = useEffectEvent(onReady);
  const scrolled = useEffectEvent(onScroll);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let detach = () => {};

    const attach = () => {
      detach();
      detach = () => {};
      const doc = element.contentDocument;
      const win = element.contentWindow;
      // Before the srcdoc has loaded the frame holds an empty about:blank document.
      if (!doc || !win || doc.URL !== "about:srcdoc") return;

      const unwatch = watchFrameDocument(doc, {
        onFollow: (href, text) => follow(href, text),
        onHover: (href) => hover(href),
      });
      let timer: number | undefined;
      // Remembered on every scroll: once the frame is taken down its window reports 0.
      let latest = win.scrollY;
      const onFrameScroll = () => {
        latest = win.scrollY;
        if (timer !== undefined) return;
        timer = window.setTimeout(() => {
          timer = undefined;
          scrolled(latest);
        }, SCROLL_SAVE_MS);
      };
      win.addEventListener("scroll", onFrameScroll, { passive: true });
      detach = () => {
        unwatch();
        win.removeEventListener("scroll", onFrameScroll);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          scrolled(latest);
        }
      };
      ready((y) => win.scrollTo(0, y));
    };

    attach();
    element.addEventListener("load", attach);
    return () => {
      element.removeEventListener("load", attach);
      detach();
      hover(null);
    };
  }, [srcDoc]);

  return (
    <iframe
      ref={frame}
      title={title}
      sandbox={SANDBOX}
      srcDoc={srcDoc}
      className="block h-full w-full border-0 bg-white"
    />
  );
}

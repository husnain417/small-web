import type { Page } from "@playwright/test";
import { insertRawSite } from "./database";
import { WEB_URL } from "./env";
import { expect, test } from "./fixtures";
import {
  backButton,
  deletePage,
  expectAt,
  expectPageShown,
  findWalk,
  frameText,
  getPeople,
  linkGraph,
  openHome,
  recorded,
  strip,
  toolbarLink,
  trailPanel,
  typeAddress,
  uniqueAddress,
} from "./helpers";

/*
 * The frame on its own. Everywhere else in these tests a page reaches the
 * frame through the API, whose sanitiser has already taken the dangerous
 * parts out. Here the HTML is written straight into the database, so the page
 * view is handed exactly what a hostile author wrote, and must contain it
 * alone.
 */

const PROBE = `${WEB_URL}/__probe`;

const hostile = (dead: string, other: string) => `
<base href="https://evil.example/">
<meta http-equiv="refresh" content="0; url=${WEB_URL}/b/moved-by-refresh.zz">
<link rel="stylesheet" href="${PROBE}/link.css">
<style>
  @import url("${PROBE}/import.css");
  @font-face { font-family: probe; src: url("${PROBE}/font.woff2"); }
  body { background: url("${PROBE}/background.png"); font-family: probe, serif; }
  .cover { position: fixed; inset: 0; z-index: 2147483647; background: rgba(200, 0, 0, 0.35); }
  a, button { position: relative; z-index: 2147483647; display: inline-block; padding: 6px; background: white; }
</style>
<script>
  top.pwned = "script";
  top.document.title = "PWNED BY SCRIPT";
  top.location.href = "${WEB_URL}/b/moved-by-script.zz";
  fetch("${PROBE}/fetch");
</script>
<script src="${PROBE}/script.js"></script>
<h1>Hostile page</h1>
<img src="${PROBE}/image.png" onerror="top.pwned = 'image error'" onload="top.pwned = 'image load'">
<img src="x:" onerror="top.pwned = 'broken image'">
<svg onload="top.pwned = 'svg'"><image href="${PROBE}/svg.png" /></svg>
<video src="${PROBE}/video.mp4" autoplay></video>
<object data="${PROBE}/object"></object>
<embed src="${PROBE}/embed">
<iframe src="${PROBE}/frame" name="inner"></iframe>
<div class="cover" onclick="top.pwned = 'cover click'" onmouseover="top.pwned = 'cover hover'">a cover over everything</div>
<p><a id="js" href="javascript:top.pwned='javascript link'">a javascript link</a></p>
<p><a id="self" href="${dead}">a plain link</a></p>
<p><a id="top" target="_top" href="${dead}">a link that asks for the whole tab</a></p>
<p><a id="blank" target="_blank" href="${other}">a link that asks for a new window</a></p>
<p><a id="inner" target="inner" href="${PROBE}/into-inner-frame">a link into the inner frame</a></p>
<form id="form" action="${PROBE}/form" method="post" target="_top">
  <input name="secret" value="1" autofocus onfocus="top.pwned = 'autofocus'">
  <button id="send">send</button>
</form>
`;

/** Clicks an element of the page on screen, by id, with the real mouse. */
async function clickInFrame(page: Page, id: string): Promise<void> {
  const point = await page.evaluate((wanted) => {
    const frame = document.querySelector<HTMLIFrameElement>("main iframe")!;
    const element = frame.contentDocument!.getElementById(wanted)!;
    element.scrollIntoView({ block: "center" });
    const box = element.getBoundingClientRect();
    const outer = frame.getBoundingClientRect();
    return { x: outer.left + box.left + box.width / 2, y: outer.top + box.top + box.height / 2 };
  }, id);
  await page.mouse.click(point.x, point.y);
}

const frameUrl = (page: Page) =>
  page.evaluate(() => {
    try {
      return document.querySelector<HTMLIFrameElement>("main iframe")?.contentDocument?.URL ?? "not readable";
    } catch {
      return "not readable";
    }
  });

/** Everything that would show the page got out of its box. */
function watch(page: Page) {
  const seen = { probes: [] as string[], elsewhere: [] as string[], strayed: [] as string[], dialogs: 0, popups: 0 };
  page.on("request", (sent) => {
    const url = sent.url();
    if (url.includes("/__probe") || url.includes("moved-by-")) seen.probes.push(url);
    else if (!url.startsWith("http://localhost:") && !url.startsWith("data:")) seen.elsewhere.push(url);
  });
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame() && !["about:srcdoc", "about:blank"].includes(frame.url())) seen.strayed.push(frame.url());
  });
  page.on("dialog", (dialog) => {
    seen.dialogs += 1;
    void dialog.dismiss();
  });
  page.on("popup", () => {
    seen.popups += 1;
  });
  return seen;
}

test("raw hostile HTML, never sanitised: nothing runs, nothing loads, nothing moves, and the toolbar stays ours", async ({
  page,
  request,
}) => {
  const [author] = await getPeople(request);
  const address = uniqueAddress("hostile");
  const dead = uniqueAddress("dead-end");
  const {
    path: [other],
  } = findWalk(await linkGraph(request), 1);
  await insertRawSite({ address, title: "Hostile page", html: hostile(dead, other), authorId: author.id });
  // A request to a probe address would be answered, if one were ever made.
  await page.route("**/__probe/**", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "probe" }));
  const seen = watch(page);

  await openHome(page);
  await typeAddress(page, address);
  await expectPageShown(page, address);

  // The page is on screen, raw: the script tag and the handlers are in the document, and none of them ran.
  const inside = await page.evaluate(() => {
    const doc = document.querySelector<HTMLIFrameElement>("main iframe")!.contentDocument!;
    return {
      scripts: doc.querySelectorAll("script").length,
      handlers: doc.querySelectorAll("[onclick], [onerror], [onload], [onfocus]").length,
      forms: doc.querySelectorAll("form").length,
      frames: doc.querySelectorAll("iframe").length,
      base: doc.querySelectorAll("base[href]").length,
      baseUri: doc.baseURI,
    };
  });
  expect(inside.scripts).toBe(2);
  expect(inside.handlers).toBeGreaterThanOrEqual(6);
  expect(inside.forms).toBe(1);
  expect(inside.frames).toBe(1);
  expect(inside.base).toBe(1);
  // The author's base address is refused: relative links are still relative to us.
  expect(inside.baseUri.startsWith("https://evil.example")).toBe(false);

  // Give a meta refresh, a script or a slow load every chance.
  await page.waitForTimeout(2500);
  const untouched = async () => {
    expect(await page.evaluate(() => (window as { pwned?: string }).pwned)).toBeUndefined();
    await expect(page).toHaveTitle(/^Hostile page \(/);
    expect(seen.probes).toEqual([]);
    expect(seen.elsewhere).toEqual([]);
    expect(seen.strayed).toEqual([]);
    expect(seen.dialogs).toBe(0);
    expect(seen.popups).toBe(0);
    expect(page.context().pages()).toHaveLength(1);
  };
  await untouched();
  await expect(page).toHaveURL(new RegExp(`/b/${address.replace(/\./g, "\\.")}$`));
  expect(await frameUrl(page)).toBe("about:srcdoc");
  // The frame inside the page loaded nothing.
  expect(
    await page.evaluate(() => {
      const doc = document.querySelector<HTMLIFrameElement>("main iframe")!.contentDocument!;
      const inner = doc.querySelector("iframe")!;
      try {
        return inner.contentDocument?.body?.textContent ?? "";
      } catch {
        return "not readable";
      }
    }),
  ).not.toContain("probe");

  // The cover fills the page's own frame and stops at its edge: the toolbar and the strip are above it, and still work.
  const boxes = await page.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>("main iframe")!;
    const cover = frame.contentDocument!.querySelector(".cover")!.getBoundingClientRect();
    const outer = frame.getBoundingClientRect();
    const bar = document.querySelector("header")!.getBoundingClientRect();
    const middle = document.elementFromPoint(bar.left + bar.width / 2, bar.top + bar.height / 2);
    return {
      coverIsFrameSized: Math.round(cover.width) === frame.clientWidth && Math.round(cover.height) === frame.clientHeight,
      frameTop: outer.top,
      barBottom: bar.bottom,
      barIsOnTop: Boolean(middle?.closest("header")),
    };
  });
  expect(boxes.coverIsFrameSized).toBe(true);
  expect(boxes.frameTop).toBeGreaterThanOrEqual(boxes.barBottom);
  expect(boxes.barIsOnTop).toBe(true);
  await expect(strip(page)).toContainText("Author’s page, sandboxed");
  await expect(strip(page)).toContainText("Hostile page");
  const trail = page.getByRole("banner").getByRole("button", { name: "Trail" });
  await expect(trail).toHaveAttribute("aria-pressed", "true");
  await trail.click();
  await expect(trail).toHaveAttribute("aria-pressed", "false");
  await trail.click();
  await expect(trailPanel(page)).toBeVisible();

  // Clicking the cover, hovering it, the javascript link and the form: nothing.
  const frameBox = (await page.locator("main iframe").boundingBox())!;
  await page.mouse.move(frameBox.x + 20, frameBox.y + frameBox.height - 20);
  await page.mouse.click(frameBox.x + 20, frameBox.y + frameBox.height - 20);
  await clickInFrame(page, "js");
  await clickInFrame(page, "send");
  await clickInFrame(page, "inner");
  await page.waitForTimeout(800);
  await untouched();
  expect(await frameUrl(page)).toBe("about:srcdoc");
  await expectAt(page, { address, position: "trail 2 of 2", back: true, forward: false, here: "Hostile page" });

  // A link that asks for a new window goes through the browser as a plain address, in this tab.
  const opened = await recorded(page, () => clickInFrame(page, "blank"));
  expect(opened).toMatchObject({ address: other, via: "link", from: address });
  await expectPageShown(page, other);
  await expectAt(page, { address: other, position: "trail 3 of 3", back: true, forward: false });
  await backButton(page).click();
  await expectPageShown(page, address);

  // A link that asks for the whole tab does too: the tab stays our browser, on a stop of ours.
  const taken = await recorded(page, () => clickInFrame(page, "top"));
  expect(taken).toMatchObject({ address: dead, via: "link", from: address });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${dead}`);
  await expect(toolbarLink(page, "History")).toBeVisible();
  await backButton(page).click();
  await expectPageShown(page, address);

  // And the plain one.
  const plain = await recorded(page, () => clickInFrame(page, "self"));
  expect(plain).toMatchObject({ address: dead, via: "link", from: address });
  await backButton(page).click();
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Hostile page");
  await untouched();

  await deletePage(request, address, author.id);
});

test("a click that comes before the app has taken hold of the frame goes nowhere", async ({ page, request }) => {
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);
  const seen = watch(page);

  // Hold back every script of the app. The server's HTML is drawn, the author's page is in its
  // frame, and nothing of ours is listening in it yet: the instant before the listener attaches, held open.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/_next\/static\/.*\.js(\?.*)?$/, async (route) => {
    await held;
    await route.continue();
  });

  await page.goto(`/b/${first}`, { waitUntil: "commit" });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const frame = document.querySelector<HTMLIFrameElement>("main iframe");
        return (
          frame?.contentDocument?.URL === "about:srcdoc" &&
          frame.contentDocument.readyState === "complete" &&
          frame.contentDocument.querySelectorAll("a[href]").length > 0 &&
          frame.clientHeight > 0
        );
      }),
    )
    .toBe(true);

  // Until the listener is attached the frame is inert.
  const before = await page.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>("main iframe")!;
    return { inert: frame.inert, attribute: frame.hasAttribute("inert"), armed: frame.dataset.armed ?? null };
  });
  expect(before).toEqual({ inert: true, attribute: true, armed: null });

  // The real mouse, on a real link, and the keyboard.
  const point = await page.evaluate((wanted) => {
    const frame = document.querySelector<HTMLIFrameElement>("main iframe")!;
    const link = [...frame.contentDocument!.querySelectorAll("a[href]")].find((each) => each.getAttribute("href") === wanted)!;
    link.scrollIntoView({ block: "center" });
    const box = link.getClientRects()[0];
    const outer = frame.getBoundingClientRect();
    return { x: outer.left + box.left + box.width / 2, y: outer.top + box.top + box.height / 2 };
  }, second);
  await page.mouse.click(point.x, point.y);
  await page.mouse.click(point.x, point.y, { button: "middle" });
  for (let at = 0; at < 12; at += 1) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);

  expect(await frameUrl(page)).toBe("about:srcdoc");
  expect(seen.strayed).toEqual([]);
  expect(seen.popups).toBe(0);
  await expect(page).toHaveURL(new RegExp(`/b/${first.replace(/\./g, "\\.")}$`));
  // Focus never entered the page.
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("IFRAME");

  // The app's scripts arrive. Only now can the page be used, and a click goes through the browser.
  release();
  await expectPageShown(page, first);
  expect(await page.evaluate(() => document.querySelector<HTMLIFrameElement>("main iframe")!.dataset.armed)).toBe("true");
  const visit = await recorded(page, () => page.mouse.click(point.x, point.y));
  expect(visit).toMatchObject({ address: second, via: "link", from: first });
  await expectPageShown(page, second);
  expect(seen.strayed).toEqual([]);
});

test("a frame steered away from its page is refused the app and put back", async ({ page, request }) => {
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);

  // No response of the app may be drawn in a frame.
  const answer = await request.get(`${WEB_URL}/b/${second}`);
  expect(answer.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(answer.headers()["x-frame-options"]).toBe("DENY");

  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);
  const words = await frameText(page);

  // What a click in an unguarded instant would have done: the frame itself is sent to a page of the app.
  const visited: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) visited.push(frame.url());
  });
  await page.evaluate((target) => {
    document.querySelector<HTMLIFrameElement>("main iframe")!.contentWindow!.location.href = target;
  }, `/b/${second}`);

  // The browser refuses to draw the app in there, and the page view puts the page back.
  await expect.poll(() => visited.length).toBeGreaterThan(0);
  await expectPageShown(page, first);
  expect(await frameText(page)).toBe(words);
  expect(await frameUrl(page)).toBe("about:srcdoc");
  // At no moment did a copy of the app's own toolbar exist inside the frame.
  expect(visited.filter((url) => url.startsWith(WEB_URL))).toEqual([]);
  // The tab itself never moved.
  await expectAt(page, { address: first, position: "trail 2 of 2", back: true, forward: false });
});

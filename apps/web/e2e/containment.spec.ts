import { expect, test } from "@playwright/test";
import {
  backButton,
  clickFrameLink,
  expectAt,
  expectPageShown,
  findWalk,
  forwardButton,
  linkGraph,
  openHome,
  typeAddress,
} from "./helpers";

const CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

test("containment: the frame is sandboxed, carries the policy, never navigates, and the real Back agrees with ours", async ({
  page,
  request,
}) => {
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);

  // Any frame that ever goes anywhere but its srcdoc is a failure.
  const strayed: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame() && !["about:srcdoc", "about:blank"].includes(frame.url())) strayed.push(frame.url());
  });

  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);

  const frame = page.locator("main iframe");
  await expect(frame).toHaveCount(1);
  expect(await frame.getAttribute("sandbox")).toBe("allow-same-origin");
  const inside = await page.evaluate(() => {
    const doc = document.querySelector<HTMLIFrameElement>("main iframe")!.contentDocument!;
    const first = doc.head.children[1];
    return {
      url: doc.URL,
      policyIsFirstAfterCharset: first?.getAttribute("http-equiv") === "Content-Security-Policy",
      policy: doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content"),
      scripts: doc.querySelectorAll("script").length,
    };
  });
  expect(inside).toEqual({ url: "about:srcdoc", policyIsFirstAfterCharset: true, policy: CSP, scripts: 0 });

  // A click on a link moves our tab, not the frame.
  await clickFrameLink(page, second);
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
  expect(await page.evaluate(() => document.querySelector<HTMLIFrameElement>("main iframe")!.contentWindow!.location.href)).toBe(
    "about:srcdoc",
  );
  expect(await page.locator("main iframe").getAttribute("sandbox")).toBe("allow-same-origin");

  // The real browser's Back button and ours walk the same trail.
  await page.goBack();
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 3", back: true, forward: true });
  await forwardButton(page).click();
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
  await backButton(page).click();
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 3", back: true, forward: true });
  await page.goForward();
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(backButton(page)).toBeDisabled();
  await expect(forwardButton(page)).toBeEnabled();

  expect(strayed).toEqual([]);
});

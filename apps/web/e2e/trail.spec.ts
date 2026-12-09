import { expect, test } from "@playwright/test";
import {
  toolbarField,
  backButton,
  clickFrameLink,
  droppedBox,
  expectAt,
  expectPageShown,
  findWalk,
  forwardButton,
  frameLinks,
  frameScrollY,
  homeField,
  linkGraph,
  openHome,
  readPages,
  recorded,
  scrollFrameToEnd,
  strip,
  trailPanel,
  typeAddress,
} from "./helpers";

test("the recorded walk: four pages deep, back three, forward two, then a new branch drops what lay ahead", async ({
  page,
  request,
}) => {
  const { path, alternative } = findWalk(await linkGraph(request), 4, true);
  const [first, second, third, fourth] = path;

  // From Home, type an address in the one big field.
  await openHome(page);
  const field = homeField(page);
  await field.fill(first);
  await expect(page.getByRole("option", { selected: true })).toContainText(`Go to the address ${first}`);
  const typed = await recorded(page, () => field.press("Enter"));
  expect(typed).toMatchObject({ address: first, via: "typed" });
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 2", back: true, forward: false });

  // Follow real links, three times, to stand four pages deep.
  let from = first;
  for (const [at, next] of [second, third, fourth].entries()) {
    expect(await frameLinks(page)).toContain(next);
    const visit = await recorded(page, () => clickFrameLink(page, next));
    expect(visit).toMatchObject({ address: next, via: "link", from });
    await expectPageShown(page, next);
    await expectAt(page, { address: next, position: `trail ${at + 3} of ${at + 3}`, back: true, forward: false });
    from = next;
  }

  // Back three times.
  await backButton(page).click();
  await expectPageShown(page, third);
  await expectAt(page, { address: third, position: "trail 4 of 5", back: true, forward: true });
  await backButton(page).click();
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 5", back: true, forward: true });
  await backButton(page).click();
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 5", back: true, forward: true });
  await expect(strip(page)).toContainText("back to this stop");

  // Forward twice.
  await forwardButton(page).click();
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 5", back: true, forward: true });
  await forwardButton(page).click();
  await expectPageShown(page, third);
  await expectAt(page, { address: third, position: "trail 4 of 5", back: true, forward: true });
  await expect(strip(page)).toContainText("forward to this stop");
  await expect(trailPanel(page).locator("ol > li")).toHaveCount(5);
  await expect(trailPanel(page).getByText("Dropped from the trail")).toHaveCount(0);

  // From the middle, follow a different link: the stop ahead is dropped.
  expect(alternative).toBeDefined();
  expect(alternative).not.toBe(fourth);
  await clickFrameLink(page, alternative!);
  await expect(toolbarField(page)).toHaveValue(alternative!);
  await expectAt(page, { address: alternative!, position: "trail 5 of 5", back: true, forward: false });
  await expect(trailPanel(page).locator("ol > li")).toHaveCount(5);
  await expect(trailPanel(page).locator("ol")).not.toContainText(fourth);
  const dropped = droppedBox(page);
  await expect(dropped).toContainText(fourth);
  await expect(dropped).toContainText("was stop 5");
  await expect(dropped).toContainText("set off from stop 4");

  // Back still leads to where the branch began.
  await backButton(page).click();
  await expectAt(page, { address: third, position: "trail 4 of 5", back: true, forward: true });
});

test("restore on return: Back puts the page where it was scrolled to, a fresh visit starts at the top", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  // The longest page whose last link, down at its end, leads to another page.
  const pages = await readPages(request);
  const known = new Set(pages.map((page) => page.address));
  const long = pages
    .filter((page) => page.links.length > 0 && known.has(page.links.at(-1)!))
    .sort((a, b) => b.size - a.size)[0];
  const first = long.address;
  const second = long.links.at(-1)!;

  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);
  expect(await frameScrollY(page)).toBe(0);

  // Scroll down the long page, then follow a link from where we are.
  expect(await scrollFrameToEnd(page)).toBeGreaterThan(40);
  const left = await clickFrameLink(page, second);
  expect(left).toBeGreaterThan(40);
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
  expect(await frameScrollY(page)).toBe(0);

  await backButton(page).click();
  await expectPageShown(page, first);
  await expect.poll(() => frameScrollY(page)).toBe(left);

  // Forward and back again: still there.
  await forwardButton(page).click();
  await expectPageShown(page, second);
  await backButton(page).click();
  await expectPageShown(page, first);
  await expect.poll(() => frameScrollY(page)).toBe(left);

  // The same address, opened afresh from another page, is a new stop and starts at the top.
  await forwardButton(page).click();
  await expectPageShown(page, second);
  await typeAddress(page, first);
  await expectAt(page, { address: first, position: "trail 4 of 4", back: true, forward: false });
  await expectPageShown(page, first);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await frameScrollY(page)).toBe(0);
  // And the older stop for the same address still remembers its own place.
  await backButton(page).click();
  await backButton(page).click();
  await expectAt(page, { address: first, position: "trail 2 of 4", back: true, forward: true });
  await expect.poll(() => frameScrollY(page)).toBe(left);
});

test("the address already on screen, typed again: the page is shown again, with no new stop and no new visit", async ({
  page,
  request,
}) => {
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);

  await openHome(page);
  const visit = await recorded(page, () => typeAddress(page, first));
  expect(visit).toMatchObject({ address: first, via: "typed" });
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 2", back: true, forward: false });

  const posts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().endsWith("/visits")) posts.push(sent.postData() ?? "");
  });
  await typeAddress(page, first);
  // Nothing is on its way that could be waited for, so give a visit time to be sent if one were.
  await page.waitForTimeout(2000);
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 2", back: true, forward: false });
  await expect(trailPanel(page).locator("ol > li")).toHaveCount(2);
  expect(posts).toEqual([]);

  // What is done next is recorded as what it is: the typing that went nowhere is not pinned on it.
  const followed = await recorded(page, () => clickFrameLink(page, second));
  expect(followed).toMatchObject({ address: second, via: "link", from: first });
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
});

test("refresh keeps the trail and the position; a deep link works and records one visit", async ({ page, request }) => {
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);

  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);
  await clickFrameLink(page, second);
  await expectPageShown(page, second);
  await backButton(page).click();
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 3", back: true, forward: true });

  // Reload in the middle of the trail. A reload is not a visit.
  const posts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().endsWith("/visits")) posts.push(sent.postData() ?? "");
  });
  await page.reload();
  await expectPageShown(page, first);
  await expectAt(page, { address: first, position: "trail 2 of 3", back: true, forward: true });
  await expect(trailPanel(page).locator("ol > li")).toHaveCount(3);
  await expect(trailPanel(page).locator("ol > li").nth(2)).toContainText(second);
  await forwardButton(page).click();
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
  // Only the Forward after the reload was recorded.
  await expect.poll(() => posts.length).toBe(1);
  expect(JSON.parse(posts[0])).toMatchObject({ address: second, via: "back_forward", from: first });

  // A deep link in a brand new tab.
  const tab = await page.context().newPage();
  const deepPosts: string[] = [];
  tab.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().endsWith("/visits")) deepPosts.push(sent.postData() ?? "");
  });
  const visit = await recorded(tab, () => tab.goto(`/b/${second}`));
  expect(visit).toMatchObject({ address: second, via: "typed", from: null });
  await expectPageShown(tab, second);
  await expectAt(tab, { address: second, position: "trail 1 of 1", back: false, forward: false });
  await tab.waitForLoadState("networkidle");
  expect(deepPosts).toHaveLength(1);
  // An address in another spelling lands on the one true URL, still as one stop.
  await tab.goto(`/b/${encodeURIComponent(`HTTP://${first.toUpperCase()}/`)}`);
  await expectPageShown(tab, first);
  await expectAt(tab, { address: first, position: "trail 2 of 2", back: true, forward: false });
  await tab.close();
});

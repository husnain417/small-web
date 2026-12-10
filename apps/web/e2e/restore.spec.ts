import type { APIRequestContext, Page } from "@playwright/test";
import { API_URL } from "./env";
import { expect, test } from "./fixtures";
import {
  backButton,
  clickFrameLink,
  deletePage,
  expectAt,
  expectPageShown,
  forwardButton,
  frameScrollY,
  frameText,
  gate,
  getPeople,
  getSites,
  openHome,
  publishPage,
  recorded,
  savePage,
  scrollFrameToEnd,
  strip,
  stripNotice,
  toolbarField,
  trailPanel,
  typeAddress,
  uniqueAddress,
} from "./helpers";

/*
 * A page gone back to is the page that was left: drawn from the copy kept with
 * the trail stop, with a notice when the address has changed since, and
 * "Show latest" to see what is there now.
 */

/** A page long enough to scroll, whose last link leads to `next`. */
const longPage = (heading: string, next: string) =>
  `<h1>${heading}</h1>` +
  Array.from({ length: 40 }, (_, at) => `<p>Line ${at + 1} of ${heading}.</p>`).join("") +
  `<p><a href="${next}">onward</a></p>`;

const visitPosts = (page: Page): string[] => {
  const posts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().endsWith("/visits")) posts.push(sent.postData() ?? "");
  });
  return posts;
};

async function somewhereElse(request: APIRequestContext, not: string): Promise<string> {
  return (await getSites(request)).find((site) => site.address !== not && !site.address.includes("-"))!.address;
}

test("a page edited meanwhile comes back as it was left, where it was left, and shows the latest when asked", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  const [author] = await getPeople(request);
  const address = uniqueAddress("kept");
  const next = await somewhereElse(request, address);
  await publishPage(request, { address, title: "First title", html: longPage("First words", next), authorId: author.id });

  await openHome(page);
  await typeAddress(page, address);
  await expectPageShown(page, address);
  expect(await scrollFrameToEnd(page)).toBeGreaterThan(40);
  const left = await clickFrameLink(page, next);
  await expectPageShown(page, next);

  // Meanwhile the author rewrites the page.
  await savePage(request, address, { title: "Second title", html: longPage("Second words", next), personId: author.id });

  // Back: the page as it was left, at once, at the place it was left at, and recorded as a return.
  const posts = visitPosts(page);
  const returned = await recorded(page, () => backButton(page).click());
  expect(returned).toMatchObject({ address, via: "back_forward", from: next });
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("First words");
  expect(await frameText(page)).not.toContain("Second words");
  await expect.poll(() => frameScrollY(page)).toBe(left);
  await expect(strip(page)).toContainText("First title");
  await expectAt(page, { address, position: "trail 2 of 3", back: true, forward: true, here: "First title" });

  // The server was asked quietly. The page stays as it is and the strip says it has changed.
  await expect(stripNotice(page)).toContainText("As you left it. This page has changed since.");
  expect(await frameText(page)).toContain("First words");
  expect(await frameScrollY(page)).toBe(left);

  // Show latest: the new version, in place. The same stop, and no new visit.
  await stripNotice(page).getByRole("button", { name: "Show latest" }).click();
  await expect.poll(() => frameText(page)).toContain("Second words");
  await expect(stripNotice(page)).toHaveCount(0);
  await expect(strip(page)).toContainText("Second title");
  await expectAt(page, { address, position: "trail 2 of 3", back: true, forward: true, here: "Second title" });
  expect(posts).toHaveLength(1);

  // What was shown last is what the stop keeps: Forward and Back again, and there is nothing to say.
  await forwardButton(page).click();
  await expectPageShown(page, next);
  const checked = page.waitForResponse((reply) => reply.url().endsWith(`/sites/${address}`));
  await backButton(page).click();
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Second words");
  await checked;
  await page.waitForTimeout(300);
  await expect(stripNotice(page)).toHaveCount(0);

  // A reload is not a return: it shows whatever is there now.
  await savePage(request, address, { title: "Third title", html: longPage("Third words", next), personId: author.id });
  await page.reload();
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Third words");
  await expect(stripNotice(page)).toHaveCount(0);
  await expectAt(page, { address, position: "trail 2 of 3", back: true, forward: true, here: "Third title" });

  // So is a fresh arrival at the same address: a new stop with the latest, while the older stop keeps its own.
  await savePage(request, address, { title: "Fourth title", html: longPage("Fourth words", next), personId: author.id });
  await forwardButton(page).click();
  await expectPageShown(page, next);
  await typeAddress(page, address);
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Fourth words");
  await expect(stripNotice(page)).toHaveCount(0);
  await expectAt(page, { address, position: "trail 4 of 4", back: true, forward: false, here: "Fourth title" });
  await trailPanel(page).locator("ol > li").nth(1).getByRole("button").click();
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Third words");
  await expect(stripNotice(page)).toContainText("This page has changed since.");

  await deletePage(request, address, author.id);
});

test("a page deleted meanwhile comes back as it was left, says so, then shows Nowhere in place", async ({ page, request }) => {
  const [author] = await getPeople(request);
  const address = uniqueAddress("gone");
  const next = await somewhereElse(request, address);
  await publishPage(request, { address, title: "Soon gone", html: `<h1>Still here</h1><p><a href="${next}">onward</a></p>`, authorId: author.id });

  await openHome(page);
  await typeAddress(page, address);
  await expectPageShown(page, address);
  await clickFrameLink(page, next);
  await expectPageShown(page, next);
  await deletePage(request, address, author.id);

  await backButton(page).click();
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Still here");
  await expect(strip(page)).toContainText("Soon gone");
  await expect(stripNotice(page)).toContainText("As you left it. This page has been deleted since.");
  expect(await frameText(page)).toContain("Still here");

  const posts = visitPosts(page);
  await stripNotice(page).getByRole("button", { name: "Show latest" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${address}`);
  await expect(page.locator("main iframe")).toHaveCount(0);
  await expect(stripNotice(page)).toHaveCount(0);
  await expect(strip(page)).toContainText("No such page");
  // The same stop, now a dead end. Nothing was recorded for it.
  await expectAt(page, { address, position: "trail 2 of 3", back: true, forward: true });
  await expect(trailPanel(page).locator('li[aria-current="step"]')).toContainText("not found");
  expect(posts).toEqual([]);

  // And that is what the stop keeps from now on.
  await forwardButton(page).click();
  await expectPageShown(page, next);
  await backButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${address}`);
  await expect(stripNotice(page)).toHaveCount(0);
});

test("Nowhere comes back as Nowhere, and says so when a page has been published there since", async ({ page, request }) => {
  const [author] = await getPeople(request);
  const address = uniqueAddress("not-yet");

  await openHome(page);
  await typeAddress(page, address);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${address}`);
  await page.getByRole("banner").getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  await publishPage(request, { address, title: "Here at last", html: "<h1>Arrived</h1>", authorId: author.id });

  await backButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${address}`);
  await expect(page.getByRole("link", { name: /^Publish something at/ })).toBeVisible();
  await expect(stripNotice(page)).toContainText("As you left it. A page has been published here since.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${address}`);

  await stripNotice(page).getByRole("button", { name: "Show latest" }).click();
  await expectPageShown(page, address);
  expect(await frameText(page)).toContain("Arrived");
  await expect(stripNotice(page)).toHaveCount(0);
  await expectAt(page, { address, position: "trail 2 of 3", back: true, forward: true, here: "Here at last" });

  await deletePage(request, address, author.id);
});

test("with the server out of reach, Back still shows the page that was left", async ({ page, request }) => {
  const sites = await getSites(request);
  const [first, second] = [sites[0].address, sites[1].address];
  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);
  const before = await frameText(page);
  await typeAddress(page, second);
  await expectPageShown(page, second);

  await gate(request, { mode: "down" });
  await backButton(page).click();
  await expectPageShown(page, first);
  expect(await frameText(page)).toBe(before);
  await expectAt(page, { address: first, position: "trail 2 of 3", back: true, forward: true });
  // Nothing is said about the page. Only the visit that could not be recorded is mentioned.
  await expect(stripNotice(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "The Small Web is out of reach" })).toHaveCount(0);
});

test("an address in capitals is one stop and one visit, under its one true spelling", async ({ page, request }) => {
  const address = (await getSites(request))[0].address;
  const [me] = await getPeople(request);
  const posts = visitPosts(page);

  // Opened directly.
  const response = await page.goto(`/b/${address.toUpperCase()}`);
  expect(response?.status()).toBe(200);
  await expectPageShown(page, address);
  await expect(toolbarField(page)).toHaveValue(address);
  await expectAt(page, { address, position: "trail 1 of 1", back: false, forward: false });
  await expect(trailPanel(page).locator("ol > li")).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);
  expect(posts.map((post) => JSON.parse(post) as unknown)).toEqual([expect.objectContaining({ address, via: "typed" })]);

  // Typed in the field, from Home.
  await page.getByRole("banner").getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  const typed = await recorded(page, () => typeAddress(page, address.toUpperCase()));
  expect(typed).toMatchObject({ address, via: "typed" });
  await expectPageShown(page, address);
  await expectAt(page, { address, position: "trail 3 of 3", back: true, forward: false });
  await expect(trailPanel(page).locator("ol > li")).toHaveCount(3);
  await page.waitForTimeout(1000);
  expect(posts).toHaveLength(2);
  // History has it once per arrival, in lower case.
  const reply = await request.get(`${API_URL}/visits?personId=${me.id}&limit=2`);
  expect(((await reply.json()) as { items: { address: string }[] }).items.map((item) => item.address)).toEqual([address, address]);
});

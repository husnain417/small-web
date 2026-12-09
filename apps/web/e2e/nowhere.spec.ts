import { expect, test } from "@playwright/test";
import {
  backButton,
  clickFrameLink,
  droppedBox,
  expectAt,
  expectPageShown,
  findDeadLink,
  linkGraph,
  openHome,
  recorded,
  strip,
  trailPanel,
  typeAddress,
  uniqueAddress,
  toolbarLink,
} from "./helpers";

test("nowhere: a dead link and a nonsense address are stops, Back works, and History marks them not found", async ({
  page,
  request,
}) => {
  const { from, dead } = findDeadLink(await linkGraph(request));
  const nonsense = uniqueAddress("no-such-place");

  await openHome(page);
  await typeAddress(page, from);
  await expectPageShown(page, from);

  // Follow the dead link.
  const visit = await recorded(page, () => clickFrameLink(page, dead));
  expect(visit).toMatchObject({ address: dead, via: "link", from });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${dead}`);
  await expect(page.locator("main iframe")).toHaveCount(0);
  await expect(strip(page)).toContainText("No such page");
  await expect(strip(page)).toContainText("Not an author’s page");
  await expectAt(page, { address: dead, position: "trail 3 of 3", back: true, forward: false });
  await expect(trailPanel(page).locator('li[aria-current="step"]')).toContainText("not found");
  await expect(page.getByText("You came here by a link in")).toBeVisible();
  await expect(page).toHaveTitle(new RegExp(`^Nothing at ${dead.replace(/\./g, "\\.")}`));

  // Back works from a dead end, and Forward returns to it.
  await backButton(page).click();
  await expectPageShown(page, from);
  await expectAt(page, { address: from, position: "trail 2 of 3", back: true, forward: true });

  // A nonsense address typed in the address bar. Going there from the middle drops the dead end.
  const typed = await recorded(page, () => typeAddress(page, ` ${nonsense.toUpperCase()} `));
  expect(typed).toMatchObject({ address: nonsense, via: "typed" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${nonsense}`);
  await expectAt(page, { address: nonsense, position: "trail 3 of 3", back: true, forward: false });
  await expect(droppedBox(page)).toContainText(dead);
  await expect(page.getByText("You typed this address, or opened it directly.")).toBeVisible();

  // Publish offers the address.
  await page.getByRole("link", { name: /^Publish something at/ }).click();
  await expect(page).toHaveURL(/\/publish\?address=/);
  await expect(page.getByLabel("Address", { exact: true }).last()).toHaveValue(nonsense);
  await backButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nothing lives at ${nonsense}`);

  // Both are in History, newest first, marked not found.
  await toolbarLink(page, "History").click();
  const rows = page.getByTestId("history-list").locator("ol > li");
  // Returning from Publish to the dead end was itself a recorded return.
  await expect(rows.nth(0)).toContainText(nonsense);
  await expect(rows.nth(0)).toContainText("Returned");
  await expect(rows.nth(1)).toContainText(nonsense);
  await expect(rows.nth(1)).toContainText("Nothing at this address");
  await expect(rows.nth(1)).toContainText("Not found");
  // The tag is two words with a real space between them, and the space has width to show.
  const notFound = rows.nth(1).getByText("Not found", { exact: true });
  expect(await notFound.evaluate((element) => element.textContent)).toBe("Not found");
  expect(await notFound.evaluate((element) => Number.parseFloat(getComputedStyle(element).wordSpacing))).toBeGreaterThan(0);
  await expect(rows.nth(1)).toContainText("Typed");
  await expect(rows.nth(3)).toContainText(dead);
  await expect(rows.nth(3)).toContainText("Not found");
  await expect(rows.nth(3)).toContainText(`from ${from}`);
  // The page between them exists and is not marked.
  await expect(rows.nth(2)).toContainText(from);
  await expect(rows.nth(2)).not.toContainText("Not found");
});

test("nowhere offers what Search finds for the word in the address", async ({ page }) => {
  await openHome(page);
  // Nothing lives at tide.zz, and several pages use the word.
  await typeAddress(page, "tide.zz");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing lives at tide.zz");
  await expect(page.getByRole("heading", { name: /Pages that mention tide/ })).toBeVisible();
  await expect(page.locator("main section").last().locator("li")).toHaveCount(3);
  await expect(page.locator("main section").last().locator("mark").first()).toContainText(/tide/i);
  const first = page.locator("main section").last().getByRole("button").first();
  const title = await first.textContent();
  const visit = await recorded(page, () => first.click());
  expect(visit).toMatchObject({ via: "search", query: "tide" });
  await expect(strip(page)).toContainText(title!);
  await expect(strip(page)).toContainText("from a search for tide");

  await backButton(page).click();
  await page.getByRole("link", { name: "See all results" }).click();
  await expect(page).toHaveURL(/\/search\?q=tide$/);

  // A word no page uses: one plain line, no heading, and no second column at all.
  await typeAddress(page, "zyzzyva.zz");
  await expect(page.getByText("No page mentions zyzzyva either.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Pages that mention/ })).toHaveCount(0);
  await expect(page.locator("main section")).toHaveCount(1);
  await expect(page.getByText("no page uses the word")).toBeVisible();
});

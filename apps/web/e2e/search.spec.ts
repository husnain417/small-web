import { expect, test } from "@playwright/test";
import { API_URL } from "./env";
import {
  toolbarField,
  backButton,
  expectAt,
  expectPageShown,
  getPeople,
  openHome,
  recorded,
  searchFor,
  strip,
  trailPanel,
  uniqueAddress,
  toolbarLink,
} from "./helpers";

interface Found {
  results: { address: string; title: string }[];
}

test("search and return: ranked results, a highlighted snippet, and the same list at the same place after Back", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  const word = "tide";
  const before = ((await (await request.get(`${API_URL}/search?q=${word}`)).json()) as Found).results;
  expect(before.length).toBeGreaterThan(2);

  await openHome(page);
  await searchFor(page, word);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(word);
  await expect(toolbarField(page)).toHaveValue(word);

  // Ranked as the API ranks them, best first.
  const results = page.getByRole("list", { name: "Results" }).locator("> li");
  await expect(results).toHaveCount(before.length);
  for (const [at, result] of before.entries()) {
    await expect(results.nth(at)).toContainText(result.title);
    await expect(results.nth(at)).toContainText(result.address);
  }
  await expect(page.getByTestId("search-scroll").getByRole("status")).toContainText(
    `${before.length} pages of`,
  );
  // The trail says what this search found.
  const here = trailPanel(page).locator('li[aria-current="step"]');
  await expect(here).toContainText(`${before.length} pages found`);
  await expect(here).not.toContainText("search results");
  // A snippet with the word marked.
  const marks = await results.locator("p mark").allTextContents();
  expect(marks.length).toBeGreaterThan(0);
  for (const mark of marks) expect(mark.toLowerCase()).toContain(word);
  // The other pages are listed below, and none of them is a result.
  const others = page.getByRole("region", { name: "Pages without this word" });
  for (const result of before) await expect(others).not.toContainText(result.address);

  // Scroll to a result further down and open it.
  const scroller = page.getByTestId("search-scroll");
  const chosen = before.at(-1)!;
  const link = results.last().getByRole("button");
  await link.scrollIntoViewIfNeeded();
  const left = await scroller.evaluate((element) => element.scrollTop);
  expect(left).toBeGreaterThan(40);
  const visit = await recorded(page, () => link.click());
  expect(visit).toMatchObject({ address: chosen.address, via: "search", query: word });
  await expectPageShown(page, chosen.address);
  await expectAt(page, { address: chosen.address, position: "trail 3 of 3", back: true, forward: false });
  await expect(strip(page)).toContainText(`from a search for ${word}`);
  // Seen from the next stop, the search stop still says its count.
  await expect(trailPanel(page).locator("ol > li").nth(1)).toContainText(`${before.length} pages found`);

  // Meanwhile the world changes: a page that would now be the best match is published.
  const people = await getPeople(request);
  const fresh = uniqueAddress("tide-table");
  const published = await request.post(`${API_URL}/sites`, {
    data: { address: fresh, title: "Tide tide tide", html: "<p>tide tide tide tide</p>", authorId: people[0].id },
  });
  expect(published.status()).toBe(201);

  // Back: the same query, the same results in the same order, at the same place.
  await backButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/search\\?q=${word}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(word);
  await expect(toolbarField(page)).toHaveValue(word);
  // The words, not an address: the field does not call them one.
  await expect(page.getByRole("banner").getByText("Address", { exact: true })).toHaveCount(0);
  await expect(results).toHaveCount(before.length);
  for (const [at, result] of before.entries()) await expect(results.nth(at)).toContainText(result.address);
  await expect(page.getByTestId("search-scroll")).not.toContainText(fresh);
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBe(left);
  await expect(strip(page)).toContainText("trail 2 of 3");
  // The count came back with the stop, not from a new request: it is still the old one.
  await expect(here).toContainText(`${before.length} pages found`);

  // A new search for the same word is a new stop, asks again and finds the new page.
  await toolbarLink(page, "Home").click();
  await expect(page).toHaveURL(/\/$/);
  await searchFor(page, word);
  await expect(results).toHaveCount(before.length + 1);
  await expect(results.first()).toContainText(fresh);
  await expect(results.first()).toContainText("In the title and the text");
  await expect(strip(page)).toContainText("trail 4 of 4");
  await expect(here).toContainText(`${before.length + 1} pages found`);
  await expect(trailPanel(page).locator("ol > li").nth(1)).toContainText(`${before.length} pages found`);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(0);
});

test("search says so when there is nothing to search for or nothing found", async ({ page }) => {
  await page.goto("/search");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing searched yet");
  await expect(page.getByText("Type a word or two in the field above")).toBeVisible();
  // Interactive before typing: the trail has been read.
  await expect(strip(page).getByText(/^trail \d+ of \d+$/)).toBeVisible();

  await searchFor(page, "zyzzyva");
  await expect(page.getByText("No page uses the word zyzzyva")).toBeVisible();
  await expect(page.getByRole("list", { name: "Results" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Every page" }).locator("li").first()).toBeVisible();
  // The trail says so too, and still does after a reload.
  const here = trailPanel(page).locator('li[aria-current="step"]');
  await expect(here).toContainText("no pages found");
  await page.reload();
  await expect(page.getByText("No page uses the word zyzzyva")).toBeVisible();
  await expect(here).toContainText("no pages found");
});

import { expect, test } from "@playwright/test";
import { API_URL } from "./env";
import {
  backButton,
  expectAt,
  expectPageShown,
  findWalk,
  forwardButton,
  frameScrollY,
  homeField,
  linkGraph,
  openHome,
  readPages,
  recorded,
  scrollFrameToEnd,
  strip,
  suggestionList,
  toolbarField,
  toolbarLink,
  typeAddress,
} from "./helpers";

interface Suggested {
  results: { address: string; title: string; matchedIn: "title" | "address" | "text" }[];
  total: number;
}

const suggest = async (request: import("@playwright/test").APIRequestContext, letters: string): Promise<Suggested> =>
  (await (await request.get(`${API_URL}/suggest?q=${encodeURIComponent(letters)}&limit=6`)).json()) as Suggested;

test("two letters on Home: the pages that contain them, marked, and Enter opens the first", async ({ page, request }) => {
  const letters = "ti";
  const { results, total } = await suggest(request, letters);
  expect(results.length).toBeGreaterThan(1);
  // The word search finds nothing for two letters: the list is not the search.
  expect(((await (await request.get(`${API_URL}/search?q=${letters}`)).json()) as { results: unknown[] }).results).toHaveLength(0);

  await openHome(page);
  const field = homeField(page);
  const asked: string[] = [];
  page.on("request", (sent) => {
    if (sent.url().startsWith(`${API_URL}/suggest`)) asked.push(new URL(sent.url()).searchParams.get("q") ?? "");
  });
  await field.pressSequentially(letters, { delay: 30 });
  const list = suggestionList(page);
  await expect(list).toContainText(`${results.length} of ${total} pages contain these letters`);
  // One question once the typing paused, not one per letter.
  expect(asked).toEqual([letters]);

  // The pages in the order the server gave them, then the search row.
  const rows = list.getByRole("option");
  await expect(rows).toHaveCount(results.length + 1);
  for (const [at, result] of results.entries()) {
    await expect(rows.nth(at)).toContainText(result.title);
    await expect(rows.nth(at)).toContainText(`${result.address}, by `);
    await expect(rows.nth(at).locator("p")).toBeVisible();
    // Every page shows the letters it was found by, marked.
    const marks = await rows.nth(at).locator("mark").allTextContents();
    expect(marks.length, result.address).toBeGreaterThan(0);
    for (const mark of marks) expect(mark.toLowerCase()).toBe(letters);
  }
  await expect(rows.last()).toContainText(`Search every page for ${letters}`);
  // No address is guessed for plain letters.
  await expect(list).not.toContainText("Go to the address");

  // A page row's title starts on the same left edge as the words of the search row.
  const titleLeft = (await rows.first().locator("span").first().boundingBox())!.x;
  const searchLeft = (await rows.last().locator("span").first().boundingBox())!.x;
  expect(Math.abs(titleLeft - searchLeft)).toBeLessThanOrEqual(1);

  // The first page is highlighted and says what Enter does.
  const chosen = page.getByRole("option", { selected: true });
  await expect(chosen).toContainText(results[0].title);
  await expect(chosen).toContainText("to open it");
  const visit = await recorded(page, () => field.press("Enter"));
  expect(visit).toMatchObject({ address: results[0].address, via: "typed", from: null, query: null });
  await expectPageShown(page, results[0].address);
  await expectAt(page, { address: results[0].address, position: "trail 2 of 2", back: true, forward: false });
});

test("an address in the toolbar's field: the address row, and Enter goes there recorded as typed", async ({
  page,
  request,
}) => {
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);

  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);

  const field = toolbarField(page);
  await field.click();
  // Focus selects the address on show, so typing replaces it.
  expect(await field.evaluate((input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!)).toBe(first.length);
  await field.pressSequentially(second.toUpperCase());
  const chosen = page.getByRole("option", { selected: true });
  await expect(chosen).toContainText(`Go to the address ${second.toUpperCase()}`);
  await expect(chosen).toContainText("to go there");
  // The page is found by its address too, and the address row stays the one highlighted.
  await expect(suggestionList(page).getByRole("option").nth(1)).toContainText(second);
  await expect(chosen).toContainText("a page lives there");
  await expect(chosen).toContainText("Go to the address");

  const visit = await recorded(page, () => field.press("Enter"));
  expect(visit).toMatchObject({ address: second, via: "typed", from: null, query: null });
  await expectPageShown(page, second);
  await expectAt(page, { address: second, position: "trail 3 of 3", back: true, forward: false });
  await expect(strip(page)).not.toContainText("from a search");

  // Escape twice: the list closes with the text kept, then the address comes back.
  await field.fill("ti");
  await expect(suggestionList(page)).toBeVisible();
  await field.press("Escape");
  await expect(suggestionList(page)).toBeHidden();
  await expect(field).toHaveValue("ti");
  await expect(field).toBeFocused();
  await field.press("Escape");
  await expect(field).toHaveValue(second);
  await expect(field).not.toBeFocused();
});

test("Search every page, chosen from the list: lands on Search, and a result opened there is recorded as search with the words", async ({
  page,
  request,
}) => {
  const word = "tide";
  const found = ((await (await request.get(`${API_URL}/search?q=${word}`)).json()) as { results: { address: string }[] }).results;
  const { results } = await suggest(request, word);
  expect(found.length).toBeGreaterThan(0);
  expect(results.length).toBeGreaterThan(0);

  await openHome(page);
  const field = toolbarField(page);
  await field.fill(word);
  const chosen = page.getByRole("option", { selected: true });
  await expect(chosen).toContainText(results[0].title);
  // Up from the first row wraps to the last, which is always the search.
  await field.press("ArrowUp");
  await expect(chosen).toContainText(`Search every page for ${word}`);
  await expect(chosen).toContainText("to search");
  await field.press("Enter");

  await expect(page).toHaveURL(new RegExp(`/search\\?q=${word}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(word);
  await expect(field).toHaveValue(word);
  await expect(suggestionList(page)).toBeHidden();
  await expect(strip(page)).toContainText("trail 2 of 2");

  const first = page.getByRole("list", { name: "Results" }).locator("> li").first();
  await expect(first).toContainText(found[0].address);
  const visit = await recorded(page, () => first.getByRole("button").click());
  expect(visit).toMatchObject({ address: found[0].address, via: "search", query: word });
  await expectPageShown(page, found[0].address);
  await expect(strip(page)).toContainText(`from a search for ${word}`);
});

test("the list lies over an open page and its rows take the click", async ({ page, request }) => {
  const letters = "ti";
  const { results } = await suggest(request, letters);
  const {
    path: [first],
  } = findWalk(await linkGraph(request), 2);
  const target = results.find((result) => result.address !== first)!;

  await openHome(page);
  await typeAddress(page, first);
  await expectPageShown(page, first);

  await toolbarField(page).fill(letters);
  const list = suggestionList(page);
  const row = list.getByRole("option").filter({ hasText: target.address });
  await expect(row).toBeVisible();

  // The list reaches down over the strip and the author's frame, and is whole: nothing cuts it off.
  const listBox = (await list.boundingBox())!;
  const frameBox = (await page.locator("main iframe").boundingBox())!;
  const lastRow = (await list.getByRole("option").last().boundingBox())!;
  expect(listBox.y + listBox.height).toBeGreaterThan(frameBox.y + 40);
  expect(lastRow.y + lastRow.height).toBeLessThanOrEqual(listBox.y + listBox.height + 1);
  expect(await list.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);

  // At every row's middle and at the list's corners over the frame, the list is what is on top.
  const points = [];
  for (const option of await list.getByRole("option").all()) {
    const box = (await option.boundingBox())!;
    points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  points.push({ x: listBox.x + 4, y: listBox.y + listBox.height - 4 }, { x: listBox.x + listBox.width - 4, y: listBox.y + listBox.height - 4 });
  const onTop = await page.evaluate(
    (at) => at.map(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="listbox"]') !== null),
    points,
  );
  expect(onTop).toEqual(points.map(() => true));
  // It is opaque: the page does not read through it.
  expect(await list.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toMatch(/rgba\(.*, 0(\.\d+)?\)|transparent/);

  // A real click in the middle of a row, which lies over the frame, follows the row.
  const box = (await row.boundingBox())!;
  expect(box.y + box.height / 2).toBeGreaterThan(frameBox.y);
  const visit = await recorded(page, () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2));
  expect(visit).toMatchObject({ address: target.address, via: "typed" });
  await expectPageShown(page, target.address);
  await expect(list).toBeHidden();

  // A click in the page closes an open list and puts the address back.
  await toolbarField(page).fill(letters);
  await expect(list).toBeVisible();
  const frame = (await page.locator("main iframe").boundingBox())!;
  await page.mouse.click(frame.x + 20, frame.y + frame.height - 20);
  await expect(list).toBeHidden();
  await expect(toolbarField(page)).toHaveValue(target.address);
});

test("the Home button: Back, Forward, Home in that order; it goes Home, and Back returns to the page where it was left", async ({
  page,
  request,
}) => {
  // A short window, so that the longest page has somewhere to scroll to.
  await page.setViewportSize({ width: 1280, height: 420 });
  const long = (await readPages(request)).sort((a, b) => b.size - a.size)[0].address;

  await openHome(page);
  await typeAddress(page, long);
  await expectPageShown(page, long);
  expect(await frameScrollY(page)).toBe(0);
  const left = await scrollFrameToEnd(page);
  expect(left).toBeGreaterThan(40);

  // One Home control, a house after Forward, with a tooltip; the book that used to stand first is gone.
  const home = toolbarLink(page, "Home");
  await expect(home).toHaveCount(1);
  await expect(home).toHaveAttribute("title", "Home");
  const controls = await page
    .getByRole("banner")
    .locator("a, button, input")
    .evaluateAll((all) => all.map((control) => control.getAttribute("aria-label") ?? control.textContent ?? ""));
  expect(controls.slice(0, 4).map((name) => name.split(" ")[0])).toEqual(["Back", "Forward", "Home", "Search"]);

  await home.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "The Small Web" })).toBeVisible();
  await expect(strip(page)).toContainText("trail 3 of 3");
  await expect(toolbarField(page)).toHaveValue("");
  await expect(home).toHaveAttribute("aria-current", "page");

  // Back is a return: the page is where it was left, and it is recorded as such.
  const visit = await recorded(page, () => backButton(page).click());
  expect(visit).toMatchObject({ address: long, via: "back_forward" });
  await expectPageShown(page, long);
  await expectAt(page, { address: long, position: "trail 2 of 3", back: true, forward: true });
  await expect.poll(() => frameScrollY(page)).toBe(left);
  await expect(forwardButton(page)).toBeEnabled();
});

test("the toolbar has exactly one text field, on every screen, showing what that screen is", async ({ page, request }) => {
  const {
    path: [first],
  } = findWalk(await linkGraph(request), 2);
  const fields = page.getByRole("banner").locator('input, textarea, [contenteditable="true"]');
  const addressLabel = page.getByRole("banner").getByText("Address", { exact: true });

  await openHome(page);
  await expect(fields).toHaveCount(1);
  await expect(toolbarField(page)).toHaveValue("");
  await expect(toolbarField(page)).toHaveAttribute("placeholder", "Search every page, or type an address");
  await expect(page.getByRole("banner").getByRole("search")).toHaveCount(0);
  await expect(addressLabel).toHaveCount(0);

  await typeAddress(page, first);
  await expectPageShown(page, first);
  await expect(fields).toHaveCount(1);
  await expect(toolbarField(page)).toHaveValue(first);
  await expect(addressLabel).toBeVisible();

  for (const name of ["History", "Publish"]) {
    await toolbarLink(page, name).click();
    await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
    await expect(fields).toHaveCount(1);
    await expect(toolbarField(page)).toHaveValue("");
    await expect(addressLabel).toHaveCount(0);
  }
});

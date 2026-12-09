import { expect, test } from "@playwright/test";
import { API_URL } from "./env";
import {
  backButton,
  browseAs,
  clickFrameLink,
  expectPageShown,
  findWalk,
  getPeople,
  getVisits,
  linkGraph,
  openHome,
  recorded,
  searchFor,
  strip,
  typeAddress,
  toolbarLink,
} from "./helpers";

test("history: every way of arriving is listed newest first, a row reopens by History, and it is one person's", async ({
  page,
  request,
}) => {
  const people = await getPeople(request);
  const [, me, other] = people;
  const {
    path: [first, second],
  } = findWalk(await linkGraph(request), 2);
  const word = "tide";
  const found = ((await (await request.get(`${API_URL}/search?q=${word}`)).json()) as { results: { address: string }[] })
    .results[0].address;

  await openHome(page);
  await browseAs(page, me.name);
  await expect(page.getByRole("region", { name: "Notifications" })).toContainText(`Now browsing as ${me.name}`);

  // 1 typed, 2 link, 3 search.
  await recorded(page, () => typeAddress(page, first));
  await expectPageShown(page, first);
  await recorded(page, () => clickFrameLink(page, second));
  await expectPageShown(page, second);
  await searchFor(page, word);
  await recorded(page, () => page.getByRole("list", { name: "Results" }).getByRole("button").first().click());
  await expectPageShown(page, found);

  // 4 history: open the typed row from History.
  await toolbarLink(page, "History").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`every page ${me.name} has opened`);
  const rows = page.getByTestId("history-list").locator("ol > li");
  await expect(rows.nth(0)).toContainText(found);
  await expect(rows.nth(2)).toContainText(first);
  await expect(rows.nth(2)).toContainText("Typed");
  const reopened = await recorded(page, () => rows.nth(2).getByRole("button").first().click());
  expect(reopened).toMatchObject({ address: first, via: "history", from: null });
  await expectPageShown(page, first);
  await expect(strip(page)).toContainText("from history");
  // A new arrival, not a move along the trail: it is the newest stop and Forward has nowhere to go.
  await expect(strip(page)).toContainText("trail 7 of 7");

  // 5 link again, 6 back.
  await recorded(page, () => clickFrameLink(page, second));
  await expectPageShown(page, second);
  const returned = await recorded(page, () => backButton(page).click());
  expect(returned).toMatchObject({ address: first, via: "back_forward", from: second });
  await expectPageShown(page, first);

  // History, newest first, with the right "arrived by" for each.
  await toolbarLink(page, "History").click();
  const expected = [
    { address: first, word: "Returned", detail: `came back from ${second}` },
    { address: second, word: "Link", detail: `from ${first}` },
    { address: first, word: "History", detail: "reopened from history" },
    { address: found, word: "Search", detail: `searched ${word}` },
    { address: second, word: "Link", detail: `from ${first}` },
    { address: first, word: "Typed", detail: "in the address bar" },
  ];
  for (const [at, row] of expected.entries()) {
    await expect(rows.nth(at)).toContainText(row.address);
    await expect(rows.nth(at)).toContainText(row.word);
    await expect(rows.nth(at)).toContainText(row.detail);
  }
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Today");
  // The times do not go up as the list goes down.
  const times = await rows.locator("> span:first-child").allTextContents();
  expect(times.slice(0, 6)).toEqual([...times.slice(0, 6)].sort().reverse());

  // The chips and the filter narrow the rows that are loaded.
  await page.getByRole("button", { name: "Back and Forward", exact: true }).click();
  await expect(rows.first()).toContainText("Returned");
  for (const text of await rows.allTextContents()) expect(text).toContain("Returned");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.locator("#history-filter").fill(found);
  for (const text of await rows.allTextContents()) expect(text).toContain(found);
  await page.locator("#history-filter").fill("");
  await expect(rows.nth(1)).toContainText(second);

  // The trail panel is on every route.
  await expect(page.getByRole("complementary", { name: "Your trail" })).toHaveCount(1);

  // Another person: their history only.
  await browseAs(page, other.name);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`every page ${other.name} has opened`);
  const theirs = await getVisits(request, other.id, 5);
  if (theirs.length === 0) {
    await expect(page.getByText(`${other.name} has not opened a page yet`)).toBeVisible();
  } else {
    await expect(rows.first()).toContainText(theirs[0].address);
    for (const [at, visit] of theirs.entries()) await expect(rows.nth(at)).toContainText(visit.address);
    await expect(page.getByRole("heading", { level: 2 }).first()).not.toHaveText("Today");
  }

  // And back again: mine are still mine.
  await browseAs(page, me.name);
  await expect(rows.nth(0)).toContainText(`came back from ${second}`);
});

test("history pages in as the list is scrolled, and says where it ends", async ({ page, request }) => {
  const people = await getPeople(request);
  const me = people[0];
  // More than one page of history, written straight to the API.
  for (let at = 0; at < 70; at += 1) {
    const sent = await request.post(`${API_URL}/visits`, {
      data: { personId: me.id, address: `paging-${at}.zz`, via: "typed" },
    });
    expect(sent.status()).toBe(201);
  }
  const total = (await getVisits(request, me.id, 100)).length;
  expect(total).toBeGreaterThan(50);
  expect(total).toBeLessThan(100);

  await openHome(page);
  await page.getByRole("link", { name: "All history" }).click();
  const list = page.getByTestId("history-list");
  const rows = list.locator("ol > li");
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText("paging-69.zz");
  await expect(list.getByText("Loading older visits")).toBeAttached();

  // Scroll to the end: the rest arrives and the list says it is over.
  await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(rows).toHaveCount(total);
  await expect(list.getByText(`${total} visits in all.`)).toBeVisible();
  await expect(list.getByText("Loading older visits")).toHaveCount(0);

  // More rows lie below the fold: the bottom edge fades, and the fade does not take clicks.
  await list.evaluate((element) => element.scrollTo(0, 900));
  const left = await list.evaluate((element) => element.scrollTop);
  expect(left).toBe(900);
  const fade = page.getByTestId("history-fade");
  await expect(fade).toBeVisible();
  expect(await fade.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("none");

  // Open a row and come Back: the list is current, and the row the person was at has not moved.
  const opened = rows.nth(30);
  const address = await opened.locator("> span").nth(2).textContent();
  const top = (await opened.boundingBox())!.y;
  const visit = await recorded(page, () => opened.getByRole("button").first().click());
  expect(visit).toMatchObject({ address, via: "history" });
  await expect(page).toHaveURL(/\/b\//);
  await backButton(page).click();
  await expect(page).toHaveURL(/\/history$/);
  // The visit just made is on top, the rest are the rows that were left.
  await expect(rows).toHaveCount(total + 1);
  await expect(rows.first()).toContainText(address!);
  await expect(rows.first()).toContainText("reopened from history");
  await expect(rows.nth(31)).toContainText(address!);
  await expect.poll(async () => Math.round((await rows.nth(31).boundingBox())!.y)).toBe(Math.round(top));
  expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(left);

  // At the end of the list there is nothing below, and no fade.
  await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(fade).toHaveCount(0);
});

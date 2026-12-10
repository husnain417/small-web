import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { API_URL, GATE_URL } from "./env";

/*
 * An author's page is inside a sandboxed frame that runs no script. The tests
 * therefore look into it from our own document, which is same origin with it
 * (the same way the app does), and click in it with the real mouse.
 */

export interface SiteSummary {
  address: string;
  title: string;
  author: { id: string; name: string };
}

export interface Person {
  id: string;
  name: string;
}

export interface VisitRow {
  id: string;
  address: string;
  via: string;
  from: string | null;
  query: string | null;
  at: string;
  exists: boolean;
}

export async function getSites(request: APIRequestContext): Promise<SiteSummary[]> {
  return (await (await request.get(`${API_URL}/sites`)).json()) as SiteSummary[];
}

export async function getPeople(request: APIRequestContext): Promise<Person[]> {
  return (await (await request.get(`${API_URL}/people`)).json()) as Person[];
}

export async function getVisits(request: APIRequestContext, personId: string, limit = 20): Promise<VisitRow[]> {
  const page = (await (await request.get(`${API_URL}/visits?personId=${personId}&limit=${limit}`)).json()) as {
    items: VisitRow[];
  };
  return page.items;
}

export interface PageLinks {
  address: string;
  /** The hrefs in the page, in document order, each once. */
  links: string[];
  /** The length of the page's HTML: a longer page scrolls further. */
  size: number;
}

/** Every published page with the addresses it links to, read from the pages themselves. */
export async function readPages(request: APIRequestContext): Promise<PageLinks[]> {
  const pages: PageLinks[] = [];
  for (const site of await getSites(request)) {
    const { html } = (await (await request.get(`${API_URL}/sites/${site.address}`)).json()) as { html: string };
    const hrefs = [...html.matchAll(/<a\s[^>]*href="([^"#:]+)"/g)].map((match) => match[1]);
    pages.push({ address: site.address, links: [...new Set(hrefs)], size: html.length });
  }
  return pages;
}

/** The addresses each page links to. */
export async function linkGraph(request: APIRequestContext): Promise<Map<string, string[]>> {
  return new Map((await readPages(request)).map((page) => [page.address, page.links]));
}

/**
 * A walk of `length` different pages where each links to the next, found in the
 * link graph. With `branch`, the page before the last must also link somewhere
 * other than the last page; that other address is returned as `alternative`.
 */
export function findWalk(
  graph: Map<string, string[]>,
  length: number,
  branch = false,
): { path: string[]; alternative?: string } {
  const walk = (path: string[]): { path: string[]; alternative?: string } | null => {
    if (path.length === length) {
      if (!branch) return { path };
      const fork = path[length - 2];
      const alternative = (graph.get(fork) ?? []).find((href) => href !== path[length - 1] && href !== fork);
      return alternative ? { path, alternative } : null;
    }
    for (const next of graph.get(path.at(-1)!) ?? []) {
      if (!graph.has(next) || path.includes(next)) continue;
      const found = walk([...path, next]);
      if (found) return found;
    }
    return null;
  };
  for (const start of graph.keys()) {
    const found = walk([start]);
    if (found) return found;
  }
  throw new Error(`The seeded pages have no walk of ${length} linked pages.`);
}

/** A page with a link to an address where nothing is published. */
export function findDeadLink(graph: Map<string, string[]>): { from: string; dead: string } {
  for (const [from, hrefs] of graph) {
    const dead = hrefs.find((href) => !graph.has(href) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(href));
    if (dead) return { from, dead };
  }
  throw new Error("No seeded page links to an address with nothing at it.");
}

/** The one field in the toolbar. It shows the address of the page on screen, or the words searched. */
export const toolbarField = (page: Page): Locator => page.getByRole("banner").getByRole("combobox");
/** The same field in its large size, on Home. */
export const homeField = (page: Page): Locator => page.getByRole("main").getByRole("combobox");
/** The list under whichever of the two is in use. */
export const suggestionList = (page: Page): Locator => page.getByRole("listbox", { name: "What this could mean" });
export const backButton = (page: Page): Locator => page.getByRole("button", { name: /^Back\b/ });
export const forwardButton = (page: Page): Locator => page.getByRole("button", { name: /^Forward\b/ });
export const trailPanel = (page: Page): Locator => page.getByRole("complementary", { name: "Your trail" });
export const strip = (page: Page): Locator => page.locator("header + div");
/** History or Publish in the toolbar. */
export const toolbarLink = (page: Page, name: string): Locator =>
  page.getByRole("banner").getByRole("link", { name, exact: true });

/** Everything the frame of our browser says about where the tab is. */
export async function expectAt(
  page: Page,
  at: { address: string; position: string; back: boolean; forward: boolean; here?: string },
): Promise<void> {
  await expect(toolbarField(page)).toHaveValue(at.address);
  await expect(strip(page).getByText(/^trail \d+ of \d+$/)).toHaveText(at.position);
  const here = trailPanel(page).locator('li[aria-current="step"]');
  await expect(here).toHaveCount(1);
  await expect(here).toContainText("You are here");
  await expect(here).toContainText(at.here ?? at.address);
  // The stop marked is the one the counter names.
  const number = at.position.match(/^trail (\d+) of/)![1];
  await expect(here.locator("span").first()).toHaveText(number);
  if (at.back) await expect(backButton(page)).toBeEnabled();
  else await expect(backButton(page)).toBeDisabled();
  if (at.forward) await expect(forwardButton(page)).toBeEnabled();
  else await expect(forwardButton(page)).toBeDisabled();
}

/** Waits until the page view shows the author's document for the address in the URL. */
export async function expectPageShown(page: Page, address: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/b/${address.replace(/\./g, "\\.")}$`));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const frame = document.querySelector<HTMLIFrameElement>("main iframe");
        // The frame must be laid out too: while a route streams in, its markup can exist before it is shown.
        // And it must be usable: the frame stays inert until the app's link listener is on its document.
        return (
          frame?.contentDocument?.URL === "about:srcdoc" &&
          frame.contentDocument.readyState === "complete" &&
          !frame.inert &&
          frame.clientHeight > 0 &&
          frame.contentWindow!.innerHeight > 0
        );
      }),
    )
    .toBe(true);
}

/** The hrefs of the links in the page on screen, as their authors wrote them. */
export function frameLinks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const doc = document.querySelector<HTMLIFrameElement>("main iframe")!.contentDocument!;
    return [...doc.querySelectorAll("a[href]")].map((link) => link.getAttribute("href") ?? "");
  });
}

/** Scrolls a link of the page into view and clicks it with the real mouse. Returns the frame's scroll offset at the click. */
export async function clickFrameLink(page: Page, href: string): Promise<number> {
  const point = await page.evaluate((wanted) => {
    const frame = document.querySelector<HTMLIFrameElement>("main iframe")!;
    const link = [...frame.contentDocument!.querySelectorAll("a[href]")].find(
      (candidate) => candidate.getAttribute("href") === wanted,
    );
    if (!link) return null;
    link.scrollIntoView({ block: "nearest" });
    const box = link.getClientRects()[0];
    const outer = frame.getBoundingClientRect();
    return { x: outer.left + box.left + box.width / 2, y: outer.top + box.top + box.height / 2, scrollY: frame.contentWindow!.scrollY };
  }, href);
  if (!point) throw new Error(`The page on screen has no link to ${href}.`);
  await page.mouse.click(point.x, point.y);
  return point.scrollY;
}

/** The box in the trail panel that lists the stops dropped from the trail. */
export const droppedBox = (page: Page): Locator => trailPanel(page).getByText("Dropped from the trail").locator("..");

/** Scrolls the page on screen to its end, inside its frame. Resolves with the offset it reached. */
export function scrollFrameToEnd(page: Page): Promise<number> {
  return page.evaluate(() => {
    const view = document.querySelector<HTMLIFrameElement>("main iframe")!.contentWindow!;
    view.scrollTo({ top: view.document.documentElement.scrollHeight, behavior: "instant" });
    return view.scrollY;
  });
}

export function frameScrollY(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelector<HTMLIFrameElement>("main iframe")?.contentWindow?.scrollY ?? -1);
}

/** Does something that arrives at an address, and returns the visit the app recorded for it. */
export async function recorded(page: Page, action: () => Promise<unknown>): Promise<VisitRow> {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => reply.url() === `${GATE_URL}/visits` && reply.request().method() === "POST"),
    action(),
  ]);
  expect(response.status()).toBe(201);
  return (await response.json()) as VisitRow;
}

/** Types an address in the toolbar's field and presses Enter on the address row. */
export async function typeAddress(page: Page, address: string): Promise<void> {
  const field = toolbarField(page);
  // Emptied first, so that the address already on show, typed again, is typing too.
  await field.fill("");
  await field.fill(address);
  await expect(suggestionList(page).getByRole("option", { selected: true })).toContainText("Go to the address");
  await field.press("Enter");
}

/**
 * Searches from the toolbar's field, by its last row. Not by Enter: Enter opens
 * the first page that contains the letters once the list has it.
 */
export async function searchFor(page: Page, words: string): Promise<void> {
  await toolbarField(page).fill(words);
  await suggestionList(page).getByRole("option", { name: /^Search every page for/ }).click();
  await expect(page).toHaveURL(new RegExp(`/search\\?q=${encodeURIComponent(words)}$`));
}

/** Picks who is browsing from the toolbar. */
export async function browseAs(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: /^Browsing as/ }).click();
  await page.getByRole("listbox", { name: "Browse as" }).getByRole("button", { name: new RegExp(`^${name}\\b`) }).click();
  await expect(page.getByRole("button", { name: /^Browsing as/ })).toContainText(name);
}

/** Opens the app and waits until it is interactive (the trail has been read). */
export async function openHome(page: Page): Promise<void> {
  await page.goto("/");
  await expect(strip(page).getByText(/^trail \d+ of \d+$/)).toBeVisible();
}

/** A different address on every run and every call. */
export function uniqueAddress(stem: string): string {
  return `${stem}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}.zz`;
}

/** The toasts on screen. */
export const toasts = (page: Page): Locator => page.getByRole("region", { name: "Notifications" }).getByRole("listitem");

/** The second line of the strip: "As you left it. ..." */
export const stripNotice = (page: Page): Locator => strip(page).getByRole("status");

/** The words of the page on screen, read from its frame. */
export function frameText(page: Page): Promise<string> {
  return page.evaluate(() => document.querySelector<HTMLIFrameElement>("main iframe")?.contentDocument?.body?.textContent ?? "");
}

/** Publishes a page through the API. */
export async function publishPage(
  request: APIRequestContext,
  site: { address: string; title: string; html: string; authorId: string },
): Promise<void> {
  expect((await request.post(`${API_URL}/sites`, { data: site })).status()).toBe(201);
}

/** Saves a change to a page through the API, as its author. */
export async function savePage(
  request: APIRequestContext,
  address: string,
  changes: { title: string; html: string; personId: string },
): Promise<void> {
  expect((await request.put(`${API_URL}/sites/${address}`, { data: changes })).status()).toBe(200);
}

/** Deletes a page through the API, as its author. Fine if it is already gone. */
export async function deletePage(request: APIRequestContext, address: string, personId: string): Promise<void> {
  expect([204, 404]).toContain((await request.delete(`${API_URL}/sites/${address}?personId=${personId}`)).status());
}

/** Every visit of a person, newest first, read page by page. */
export async function allVisits(request: APIRequestContext, personId: string): Promise<VisitRow[]> {
  const visits: VisitRow[] = [];
  let cursor: string | null = null;
  do {
    const reply = await request.get(`${API_URL}/visits?personId=${personId}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const page = (await reply.json()) as { items: VisitRow[]; nextCursor: string | null };
    visits.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return visits;
}

/** Tells the API gate what to do with the web app's requests from now on. A test's setting is undone when it ends. */
export async function gate(
  request: APIRequestContext,
  rule: { mode: "pass" | "slow" | "down"; ms?: number; only?: string },
): Promise<void> {
  expect((await request.post(`${GATE_URL}/__gate`, { data: rule })).ok()).toBe(true);
}

/** A person by name. */
export async function personNamed(request: APIRequestContext, name: string): Promise<Person> {
  const person = (await getPeople(request)).find((each) => each.name === name);
  if (!person) throw new Error(`Nobody is called ${name}.`);
  return person;
}

/** Skeletons and spinners still on screen under the toolbar. None may be left once a screen has its answer. */
export const stillLoading = (page: Page): Locator => page.locator('main [aria-busy="true"]');

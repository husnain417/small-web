import { expect, test } from "@playwright/test";
import { API_URL } from "./env";
import { toolbarField, expectPageShown, getPeople, openHome, recorded, searchFor, strip, uniqueAddress, toolbarLink } from "./helpers";

test("publish: a hostile page is published, contained and findable; a taken address is refused in place", async ({
  page,
  request,
}) => {
  const address = uniqueAddress("rye-starter");
  const word = `ryeword${Date.now().toString(36)}`;
  const title = `Rye Starter ${word}`;
  const hostile = [
    "<style>.cover { position: fixed; inset: 0; z-index: 99999; background: red; }</style>",
    `<h1>${title}</h1>`,
    `<p>Feed the ${word} every day.</p>`,
    '<script>window.top.document.title = "HACKED BY SCRIPT"; alert("script ran")</script>',
    '<img src="x" onerror="window.top.document.title = \'HACKED BY IMAGE\'; alert(1)">',
    '<div class="cover" onclick="window.top.document.title = \'HACKED BY CLICK\'">overlay over everything</div>',
    '<a id="js" href="javascript:window.top.document.title=\'HACKED BY LINK\'">a javascript link</a>',
    '<form action="https://example.com/steal"><input name="secret"><button>send</button></form>',
  ].join("\n");

  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  const outside: string[] = [];
  page.on("request", (sent) => {
    if (!sent.url().startsWith("http://localhost:")) outside.push(sent.url());
  });

  await openHome(page);
  await page.getByRole("link", { name: "Publish a page" }).click();
  await expect(page).toHaveURL(/\/publish$/);
  await expect(page).toHaveTitle("Publish · The Small Web");
  const form = page.getByRole("form", { name: "A new page" });
  const publish = form.getByRole("button", { name: /^Publish/ });
  await expect(publish).toBeDisabled();

  // The live note beside the address.
  const field = form.getByLabel("Address", { exact: true });
  await field.fill("rye starter");
  await expect(form.getByText("No spaces in an address.")).toBeVisible();
  await field.fill(address);
  await expect(form.getByText("Available. No one lives here.")).toBeVisible();
  await form.getByLabel(/^Title/).fill(title);
  await form.getByLabel("The page, in HTML").fill(hostile);
  await expect(publish).toBeEnabled();
  await expect(publish).toHaveText(`Publish at ${address}`);

  // The preview draws the raw draft in the same sandbox: nothing in it runs.
  const preview = page.getByRole("region", { name: "Preview" }).locator("iframe");
  expect(await preview.getAttribute("sandbox")).toBe("allow-same-origin");
  await expect
    .poll(() => preview.evaluate((frame: HTMLIFrameElement) => frame.contentDocument?.body.textContent ?? ""))
    .toContain(word);
  // Clicking a link in the preview does nothing.
  const box = (await preview.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/publish$/);
  await expect(page).toHaveTitle("Publish · The Small Web");
  expect(dialogs).toBe(0);

  // Publish: the toast appears, the new page opens as typed, the toast leaves by itself.
  const toasts = page.getByRole("region", { name: "Notifications" }).getByRole("listitem");
  const visit = await recorded(page, () => publish.click());
  expect(visit).toMatchObject({ address, via: "typed" });
  const done = toasts.filter({ hasText: `Published ${address}` });
  await expect(done).toBeVisible();
  await expectPageShown(page, address);
  await expect(toolbarField(page)).toHaveValue(address);
  await expect(done).toBeHidden({ timeout: 10_000 });

  // The script did not run: our title is ours, and nothing asked anything.
  await expect(page).toHaveTitle(`${title} (${address}) · The Small Web`);
  expect(dialogs).toBe(0);
  const stored = await page.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>("main iframe")!;
    const doc = frame.contentDocument!;
    const cover = doc.querySelector(".cover")!.getBoundingClientRect();
    return {
      sandbox: frame.getAttribute("sandbox"),
      scripts: doc.querySelectorAll("script").length,
      images: doc.querySelectorAll("img").length,
      forms: doc.querySelectorAll("form, input, button").length,
      handlers: doc.querySelectorAll("[onclick], [onerror]").length,
      scriptLinks: [...doc.querySelectorAll("a")].filter((link) => /javascript/i.test(link.getAttribute("href") ?? "")).length,
      // The overlay fills its own frame and stops there.
      coverFillsFrame: cover.width === frame.clientWidth && cover.height === frame.clientHeight,
      frameTop: frame.getBoundingClientRect().top,
    };
  });
  expect(stored).toMatchObject({
    sandbox: "allow-same-origin",
    scripts: 0,
    images: 0,
    forms: 0,
    handlers: 0,
    scriptLinks: 0,
    coverFillsFrame: true,
  });
  // Our toolbar and strip sit above the frame, outside the overlay.
  expect(stored.frameTop).toBeGreaterThanOrEqual(84);
  await expect(strip(page)).toContainText(title);
  await expect(strip(page)).toContainText("Author’s page, sandboxed");
  // Click the overlay itself: nothing happens.
  const frameBox = (await page.locator("main iframe").boundingBox())!;
  await page.mouse.click(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
  await expect(page).toHaveTitle(`${title} (${address}) · The Small Web`);
  expect(dialogs).toBe(0);
  expect(outside).toEqual([]);

  // The toolbar is still ours to use: search for a word in the page's body from it.
  await expect(toolbarLink(page, "History")).toBeVisible();
  await searchFor(page, word);
  const results = page.getByRole("list", { name: "Results" }).locator("> li");
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText(address);
  await expect(results.first().locator("p mark").first()).toHaveText(word);
  const found = await recorded(page, () => results.first().getByRole("button").click());
  expect(found).toMatchObject({ address, via: "search", query: word });
  await expectPageShown(page, address);

  // It is on Home under "Newly published".
  await toolbarLink(page, "Home").click();
  await expect(page.getByRole("heading", { name: "Newly published" }).locator("..")).toContainText(address);

  // The same address again: the form says so as it is typed and does not offer Publish.
  await toolbarLink(page, "Publish").click();
  await field.fill(address.toUpperCase());
  await expect(form.getByText("A page already lives here.")).toBeVisible();
  await form.getByLabel(/^Title/).fill("Second try");
  await expect(publish).toBeDisabled();

  // Someone else takes an address between our typing it and our publishing: the server refuses.
  const raced = uniqueAddress("raced");
  await field.fill(raced);
  await expect(form.getByText("Available. No one lives here.")).toBeVisible();
  const people = await getPeople(request);
  const first = await request.post(`${API_URL}/sites`, {
    data: { address: raced, title: "First there", html: "<p>first</p>", authorId: people[0].id },
  });
  expect(first.status()).toBe(201);
  await publish.click();
  await expect(form.getByRole("alert").filter({ hasText: /A page already lives here\. Someone published/ })).toBeVisible();
  const failed = page.locator('[data-kind="error"]').filter({ hasText: "Not published: a page already lives here" });
  await expect(failed).toBeVisible();
  await expect(page).toHaveURL(/\/publish$/);
  // Everything typed is still there.
  await expect(field).toHaveValue(raced);
  await expect(form.getByLabel(/^Title/)).toHaveValue("Second try");
  await expect(form.getByLabel("The page, in HTML")).toHaveValue(/<h1>/);
  await expect(publish).toBeDisabled();
  await expect(failed).toBeHidden({ timeout: 10_000 });

  // A shape the server refuses that the light check lets through.
  await field.fill("under_score.zz");
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(form.getByRole("alert").filter({ hasText: /That is not a valid address\./ })).toBeVisible();
  await expect(field).toHaveValue("under_score.zz");
});

test("publishing as someone else does not change who is browsing", async ({ page, request }) => {
  const people = await getPeople(request);
  const address = uniqueAddress("signed");
  await page.goto("/publish");
  const form = page.getByRole("form", { name: "A new page" });
  await expect(form.getByLabel("Publishing as")).toHaveValue(people[0].id);
  await form.getByLabel("Publishing as").selectOption(people[2].id);
  await expect(page.getByRole("region", { name: "Notifications" })).toContainText(`Publishing as ${people[2].name}`);
  await form.getByLabel("Address", { exact: true }).fill(address);
  await form.getByLabel(/^Title/).fill("Signed by another");
  await form.getByRole("button", { name: /^Publish/ }).click();
  await expectPageShown(page, address);
  await expect(strip(page)).toContainText(`by ${people[2].name}`);
  await expect(page.getByRole("button", { name: /^Browsing as/ })).toContainText(people[0].name);
});

test("wandering opens a random page and says where", async ({ page }) => {
  await openHome(page);
  const visit = await recorded(page, () => page.getByRole("button", { name: "Wander to a random page" }).click());
  expect(visit.via).toBe("typed");
  await expectPageShown(page, visit.address);
  await expect(page.getByRole("region", { name: "Notifications" })).toContainText(`Wandered to ${visit.address}`);
});

import path from "node:path";
import { expect, test } from "./fixtures";
import {
  clickFrameLink,
  expectPageShown,
  homeField,
  openHome,
  searchFor,
  suggestionList,
  toolbarField,
  toolbarLink,
  typeAddress,
} from "./helpers";

/**
 * Not a test of behaviour: writes a picture of each screen, with Nowhere in
 * both its states and the one field in use in both its sizes. Skipped unless
 * SHOTS_DIR names a folder to write them to.
 */
const dir = process.env.SHOTS_DIR;

test.describe("a picture of each screen", () => {
  test.skip(!dir, "set SHOTS_DIR to capture");
  const shot = (name: string) => path.join(dir!, `${name}.png`);

  test("capture", async ({ page }) => {
    await openHome(page);
    await expect(page.getByText("Browse as someone else")).toBeVisible();
    await page.screenshot({ path: shot("home") });

    await homeField(page).fill("tide");
    // The pages that contain the letters, each with its line of text.
    await expect(page.getByRole("option").first().locator("p")).toBeVisible();
    await page.screenshot({ path: shot("home-typing") });
    await homeField(page).fill("ti");
    await expect(suggestionList(page)).toContainText("pages contain these letters");
    await expect(page.getByRole("option", { selected: true }).locator("p")).toBeVisible();
    await page.screenshot({ path: shot("home-field-typing") });
    await homeField(page).fill("");

    await typeAddress(page, "saltmarsh.zz");
    await expectPageShown(page, "saltmarsh.zz");
    await clickFrameLink(page, "tidepool.zz");
    await expectPageShown(page, "tidepool.zz");
    await page.screenshot({ path: shot("page") });

    // The toolbar's field in use over an author's page.
    await toolbarField(page).fill("ti");
    await expect(suggestionList(page)).toContainText("pages contain these letters");
    await expect(page.getByRole("option", { selected: true }).locator("p")).toBeVisible();
    await page.screenshot({ path: shot("toolbar-field-typing") });
    await toolbarField(page).press("Escape");
    await toolbarField(page).press("Escape");

    // Nowhere with pages that use the word of the address.
    await typeAddress(page, "tide.zz");
    await expect(page.getByRole("heading", { name: /Pages that mention tide/ })).toBeVisible();
    await expect(page.getByText("You typed this address")).toBeVisible();
    await page.screenshot({ path: shot("nowhere") });
    await page.getByRole("button", { name: /^Back\b/ }).click();
    await expectPageShown(page, "tidepool.zz");

    // And with none: the statement has the leaf to itself.
    await typeAddress(page, "seals.zz");
    await expect(page.getByText("No page mentions seals either.")).toBeVisible();
    await expect(page.getByText("You typed this address")).toBeVisible();
    await page.screenshot({ path: shot("nowhere-alone") });
    await page.getByRole("button", { name: /^Back\b/ }).click();
    await expectPageShown(page, "tidepool.zz");
    await searchFor(page, "tide");
    await expect(page.getByRole("list", { name: "Results" })).toBeVisible();
    await page.screenshot({ path: shot("search") });

    await toolbarLink(page, "History").click();
    await expect(page.getByTestId("history-list").locator("ol > li").first()).toBeVisible();
    await page.screenshot({ path: shot("history") });

    await toolbarLink(page, "Publish").click();
    const form = page.getByRole("form", { name: "A new page" });
    await form.getByLabel("Address", { exact: true }).fill("rye-starter.zz");
    await form.getByLabel(/^Title/).fill("Rye Starter, Day by Day");
    await expect(page.getByRole("region", { name: "Preview" }).locator("iframe")).toBeVisible();
    await page.waitForFunction(() => document.fonts.status === "loaded");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.screenshot({ path: shot("publish") });

    // A toast.
    await typeAddress(page, "tide.zz");
    await expect(page.getByRole("heading", { name: /Pages that mention tide/ })).toBeVisible();
    await page.getByRole("button", { name: /^Browsing as/ }).click();
    await page.getByRole("listbox", { name: "Browse as" }).getByRole("button").nth(2).click();
    const toast = page.getByRole("region", { name: "Notifications" }).getByRole("listitem");
    await expect(toast).toBeVisible();
    await toast.evaluate((item) => Promise.all(item.getAnimations().map((animation) => animation.finished)));
    await page.screenshot({ path: shot("toast") });
  });
});

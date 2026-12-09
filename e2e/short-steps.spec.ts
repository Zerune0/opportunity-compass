import { expect, test, type Page } from "@playwright/test";
import { settle, storeKey } from "./helpers";

/**
 * Shorter pages: the Quest Board shows ten results at a time ("Show 10 more"), and the correction report panel folds
 * the finished form into a one-line summary with "Change". Focus follows the user's step in both.
 */

const items = (page: Page) => page.locator("[data-board-index]");

async function openBoard(page: Page, view: "adventure" | "classic", width?: number) {
  if (width) await page.setViewportSize({ width, height: 812 });
  await page.addInitScript(({ key, view }) => localStorage.setItem(key, JSON.stringify(view)), { key: storeKey("view_preference"), view });
  await page.goto("/quests");
  await settle(page);
  if (view === "classic") await expect(page.locator("table.rpg-classic-table")).toBeVisible();
  else await expect(page.locator("ul.rpg-route-grid")).toBeVisible();
}

// Adventure View opens an overlay at both screen sizes. Classic View opens the standalone details page.
const boardCases = [
  { name: "adventure", view: "adventure", preview: true },
  { name: "classic", view: "classic", preview: false },
  { name: "adventure @375px", view: "adventure", preview: true, width: 375 },
] as const;

for (const boardCase of boardCases) {
  const { name, view, preview } = boardCase;
  const width = "width" in boardCase ? boardCase.width : undefined;
  test(`Quest Board (${name}): ten at a time, Show 10 more focuses the first new one, filters start again at ten`, async ({ page }) => {
    await openBoard(page, view, width);
    const status = page.getByRole("status").filter({ hasText: /^Showing 10 of \d+ opportunities\./ });
    await expect(status).toBeVisible();
    const total = Number((await status.innerText()).match(/of (\d+)/)![1]);
    expect(total).toBeGreaterThan(20);
    await expect(items(page)).toHaveCount(10);

    await page.getByRole("button", { name: `Show 10 more (${total - 10} left)` }).click();
    await expect(items(page)).toHaveCount(20);
    await expect(page).toHaveURL(/[?&]show=20(&|$)/);
    await expect(page.getByRole("status").filter({ hasText: `Showing 20 of ${total} opportunities.` })).toBeVisible();
    // Focus is on the first newly shown opportunity's title link, not back at the top.
    const firstNew = page.locator('[data-board-index="10"] a[href^="/quests/"]').first();
    await expect(firstNew).toBeFocused();
    await expect(firstNew).toBeInViewport();

    // Back from a details page returns to the same 20 results, including when opened from the desktop preview.
    const titleLink = page.locator('[data-board-index="15"] a[href^="/quests/"]').first();
    const title = await titleLink.innerText();
    await titleLink.click();
    if (preview) {
      const aside = page.getByRole("dialog", { name: title });
      const heading = aside.getByRole("heading", { level: 2, name: title, exact: true });
      await expect(heading).toBeVisible();
      // Focus moves to the preview's heading, so the change is announced; the list keeps its place and URL state.
      await expect(heading).toBeFocused();
      await expect(titleLink).toHaveAttribute("aria-current", "true");
      await expect(page).toHaveURL(/[?&]preview=/);
      await expect(page).toHaveURL(/[?&]show=20(&|$)/);
      await expect(items(page)).toHaveCount(20);
      await aside.getByRole("link", { name: "Open full details" }).click();
    } else {
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.goBack();
    await settle(page);
    await expect(items(page)).toHaveCount(20);
    if (width) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    if (preview) await page.getByRole("dialog", { name: title }).getByRole("button", { name: "Close", exact: true }).click();

    // Changing a filter starts again at the first ten.
    await page.getByRole("button", { name: "Show filters" }).click();
    await page.getByRole("group", { name: "Filter opportunities" }).getByRole("checkbox", { name: "Online or hybrid" }).check();
    await expect(page).not.toHaveURL(/[?&]show=/);
    await expect(page).toHaveURL(/[?&]remote=1/);
    expect(await items(page).count()).toBeLessThanOrEqual(10);
  });
}

test("Quest Board: the Show more button disappears once everything is shown", async ({ page }) => {
  await openBoard(page, "adventure");
  const more = page.getByRole("button", { name: /^Show \d+ more \(\d+ left\)$/ });
  while (await more.count()) await more.click();
  const total = await items(page).count();
  await expect(page.getByRole("status").filter({ hasText: `${total} opportunities.` })).toBeVisible();
});

test("Quest Board: Saved only is paged too, and the comparison uses every saved opportunity", async ({ page }) => {
  await openBoard(page, "adventure");
  const more = page.getByRole("button", { name: /^Show \d+ more \(\d+ left\)$/ });
  while (await more.count()) await more.click();
  const ids = await items(page).evaluateAll((nodes) => nodes.map((node) => {
    const link = node.querySelector<HTMLAnchorElement>('a[href^="/quests/"]')!;
    return decodeURIComponent(link.pathname.slice("/quests/".length));
  }));
  expect(ids.length).toBeGreaterThan(10);
  await page.evaluate(({ key, ids }) => localStorage.setItem(key, JSON.stringify(ids)), { key: storeKey("saved_opportunity_ids"), ids });
  await page.goto("/quests?savedOnly=1");
  await settle(page);
  await expect(items(page)).toHaveCount(10);
  await expect(page.getByRole("status").filter({ hasText: `Showing 10 of ${ids.length} opportunities.` })).toBeVisible();
  await expect(page.getByText(`Compare saved opportunities (${ids.length})`)).toBeVisible();
});

test("Correction report: the prepared form folds into a summary; Change reopens it filled in", async ({ page }) => {
  await page.goto("/quests/doe-suli-summer-2027");
  await page.getByText("Report an issue with this opportunity").click();
  const note = "The fee on the official page changed this week and now includes a housing deposit for every participant.";
  await page.getByLabel("Information to correct").selectOption({ label: "Fees or travel costs" });
  await page.getByLabel("What needs correcting?").fill(note);
  await page.getByRole("button", { name: "Prepare report for review" }).click();

  // The form is replaced by one line; focus moves to the preview.
  await expect(page.getByRole("button", { name: "Prepare report for review" })).toHaveCount(0);
  await expect(page.getByLabel("What needs correcting?")).toHaveCount(0);
  await expect(page.getByText(`Field: Fees or travel costs · “${note.slice(0, 60).trimEnd()}…”`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Correction report preview" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Review public issue on GitHub (opens in a new tab)" })).toBeVisible();

  // Change reopens the form with the same answers and focuses the first field.
  await page.getByRole("button", { name: /^Change/ }).click();
  const select = page.getByLabel("Information to correct");
  await expect(select).toBeFocused();
  await expect(select).toHaveValue("cost");
  await expect(page.getByLabel("What needs correcting?")).toHaveValue(note);
  await page.getByLabel("What needs correcting?").fill(note + " Please check.");
  await expect(page.getByRole("heading", { name: "Correction report preview" })).toHaveCount(0);
  await page.getByRole("button", { name: "Prepare report for review" }).click();
  await expect(page.getByRole("heading", { name: "Correction report preview" })).toBeFocused();
});

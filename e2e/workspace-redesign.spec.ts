import { expect, test } from "@playwright/test";
import { settle } from "./helpers";

test("desktop board previews an opportunity in place and preserves filters through full details", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/quests");
  await settle(page);
  await page.getByRole("searchbox", { name: "Search opportunities" }).fill("laboratory");
  const listing = page.locator(".quest-card__title a").filter({ hasText: /Science Undergraduate Laboratory Internships/ }).first();
  await expect(listing).toBeVisible();
  const title = await listing.innerText();
  await listing.click();
  await expect(page).toHaveURL(/\/quests\?[^#]*preview=doe-suli-summer-2027/);
  const preview = page.getByRole("complementary", { name: "Selected opportunity" });
  await expect(preview.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await preview.getByRole("tab", { name: /Fit & gaps/ }).click();
  await expect(page).not.toHaveURL(/[?&]tab=/);
  await preview.getByRole("link", { name: "Open full details" }).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Back to Quest Board" }).click();
  await expect(page.getByRole("searchbox", { name: "Search opportunities" })).toHaveValue("laboratory");
});

test("phone navigation keeps primary destinations visible and opens a standalone opportunity", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quests");
  await settle(page);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  for (const name of ["Quests", "Map", "Passport", "Journal"]) {
    await expect(navigation.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await navigation.getByText("More", { exact: true }).click();
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeHidden();
  await page.getByRole("searchbox").fill("laboratory");
  await page.locator(".quest-card__title a").filter({ hasText: /Science Undergraduate Laboratory Internships/ }).first().click();
  await expect(page).toHaveURL(/\/quests\/doe-suli-summer-2027/);
  await expect(page.getByRole("complementary", { name: "Selected opportunity" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

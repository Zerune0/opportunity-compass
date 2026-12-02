import { expect, test, type Page } from "@playwright/test";
import { collectConsoleErrors, loadSampleStudent, storeKey } from "./helpers";

/** The "Profile" row of "What is stored" on /data. */
function storedProfile(page: Page) {
  return page.getByRole("article", { name: "What is stored" }).locator("dt", { hasText: /^Profile$/ }).locator("xpath=following-sibling::dd[1]");
}

/**
 * L3: "Export all my data" on /account downloads the same backup file as /data, and it imports on /data in a fresh
 * browser (a new context with empty storage). Works whether or not the build has accounts switched on: the export
 * card shows when signed out too.
 */
test("Account: export all my data, then import it on Your data in a fresh browser", async ({ page, browser }) => {
  const errors = collectConsoleErrors(page);
  await loadSampleStudent(page, "Noor");

  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Export all my data" })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all my data (.json)" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^opportunity-compass-backup-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.getByText(/^Download started: opportunity-compass-backup-/)).toBeVisible();
  const path = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(path);
  expect(errors, "console errors").toEqual([]);

  const fresh = await browser.newContext();
  try {
    const other = await fresh.newPage();
    await other.goto("/data");
    await expect(storedProfile(other)).toHaveText("None");
    await other.getByLabel("Backup file (.json)").setInputFiles(path);
    await expect(other.getByText("File checked. Review what it contains below. Nothing has been changed yet.")).toBeVisible();
    other.once("dialog", (dialog) => dialog.accept());
    await other.getByRole("button", { name: "Replace my data with this file" }).click();
    await expect(storedProfile(other)).toContainText("Sample student Noor");
    const profile = await other.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "null"), storeKey("profile"));
    expect(profile?.display_name).toBe("Sample student Noor");
  } finally {
    await fresh.close();
  }
});

/** L3: both legal drafts follow the chosen language, keep the draft notice, and fall back to English for Spanish. */
for (const doc of [
  { path: "/legal/privacy", en: "Privacy Policy", zh: "隐私政策" },
  { path: "/legal/terms", en: "Terms of Use", zh: "使用条款" },
]) {
  test(`Legal draft ${doc.path} in English, Chinese and Spanish (English fallback)`, async ({ page }) => {
    await page.goto(doc.path);
    await expect(page.getByRole("heading", { level: 1, name: doc.en })).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: "lawyer or school counsel" })).toBeVisible();

    await page.evaluate((key) => window.localStorage.setItem(key, "zh"), storeKey("language"));
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: doc.zh })).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: "律师或学校法务" })).toBeVisible();

    await page.evaluate((key) => window.localStorage.setItem(key, "es"), storeKey("language"));
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: doc.en })).toBeVisible();
    await expect(page.getByText("Este texto legal solo está disponible en inglés y en chino.", { exact: false })).toBeVisible();
  });
}

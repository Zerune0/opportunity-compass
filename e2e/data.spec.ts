import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { collectConsoleErrors, loadSampleStudent } from "./helpers";

/** The "Profile" row of "What is stored" on /data. */
function storedProfile(page: Page) {
  return page.getByRole("article", { name: "What is stored" }).locator("dt", { hasText: /^Profile$/ }).locator("xpath=following-sibling::dd[1]");
}

test("Your data: export a backup, delete everything, import it back", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await loadSampleStudent(page, "Maya");

  await page.goto("/data");
  await expect(storedProfile(page)).toContainText("Sample student Maya");

  // Export: a JSON file named after today's date, containing the loaded profile.
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data (.json)" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^opportunity-compass-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const path = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const backup = JSON.parse(await readFile(path, "utf8"));
  expect(backup.app).toBeTruthy();
  expect(backup.format_version).toBeTruthy();
  expect(backup.data.profile.id).toBe("sample-maya");
  expect(backup.data.profile.display_name).toBe("Sample student Maya");

  // Delete everything (the page asks for confirmation first).
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete all my data in this browser" }).click();
  await expect(page.getByText("All Opportunity Compass data in this browser was deleted.")).toBeVisible();
  await expect(storedProfile(page)).toHaveText("None");

  // Import the file back: the page shows what it contains, then replaces the data after confirmation.
  await page.getByLabel("Backup file (.json)").setInputFiles(path);
  await expect(page.getByText("File checked. Review what it contains below. Nothing has been changed yet.")).toBeVisible();
  await expect(page.getByRole("table")).toContainText("Sample student Maya");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Replace my data with this file" }).click();
  await expect(page.getByText(/^Imported opportunity-compass-backup-.*\. Your data in this browser now matches the file\.$/)).toBeVisible();
  await expect(storedProfile(page)).toContainText("Sample student Maya");

  // The restored profile is the one the rest of the app uses.
  await page.goto("/passport");
  const current = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Current profile" }) });
  await expect(current.getByText("Sample student Maya")).toBeVisible();

  expect(errors, "console errors").toEqual([]);
});

test("Your data: a file that is not a backup changes nothing", async ({ page }) => {
  await loadSampleStudent(page, "Leo");
  await page.goto("/data");
  await page.getByLabel("Backup file (.json)").setInputFiles({
    name: "not-a-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ hello: "world" })),
  });
  await expect(page.getByText(/Nothing was changed\./)).toBeVisible();
  await expect(storedProfile(page)).toContainText("Sample student Leo");
});

test("Your data: file choice follows the site language and opens from the keyboard", async ({ page }) => {
  await page.goto("/data");
  for (const [language, choose, empty] of [
    ["es", "Seleccionar archivo", "Ningún archivo seleccionado"],
    ["zh", "选择文件", "尚未选择文件"],
    ["en", "Choose file", "No file selected"],
  ]) {
    await page.evaluate(value => localStorage.setItem("oc:v1:language", value), language);
    await page.reload();
    const picker = page.getByLabel(new RegExp(`^${choose}`));
    await expect(page.getByText(choose, { exact: true })).toBeVisible();
    await expect(page.getByText(empty, { exact: true })).toBeVisible();
    await picker.focus();
    await expect(picker).toBeFocused();
  }
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.keyboard.press("Enter"),
  ]);
  await chooser.setFiles({
    name: "invalid-backup.json", mimeType: "application/json", buffer: Buffer.from("{}"),
  });
  await expect(page.getByText("invalid-backup.json")).toBeVisible();
  await expect(page.getByText(/Nothing was changed\./)).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { collectConsoleErrors, settle } from "./helpers";

/**
 * Organizer pages kept short (UX: one step / one scenario at a time):
 * - /organizer (sample scenarios): the step bar only lets you click steps you have reached; the tab title follows the step;
 *   steps 2 and 3 need valid settings, also via the browser's Forward button.
 * - /organizer/barriers: one sample scenario at a time, chosen with ?scenario= (a plain GET form).
 */

test("sample What-if step bar: upcoming steps are text, reached steps stay clickable, title per step", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/organizer");
  await settle(page);
  const steps = page.getByRole("navigation", { name: "What-if steps" });
  await expect(steps.getByRole("list")).toBeVisible();
  await expect(steps.getByRole("button")).toHaveCount(1);
  await expect(steps.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-current", "step");
  await expect(steps.getByText("(Not started)")).toHaveCount(2);
  await expect(page).toHaveTitle("Step 1 of 3: Settings – Organizer (Simulated) – Opportunity Compass");
  // "See results" comes after the settings in DOM (reading and tab) order, not before them.
  const seeResultsAfterSettings = await page.evaluate(() => {
    const settings = document.getElementById("controls-heading");
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("See results"));
    return Boolean(settings && button && settings.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(seeResultsAfterSettings).toBe(true);

  await page.getByRole("button", { name: "See results" }).click();
  await expect(page).toHaveURL(/[?&]step=2/);
  await expect(page.getByRole("heading", { name: "Step 2 · Results" })).toBeFocused();
  await expect(page).toHaveTitle("Step 2 of 3: Results – Organizer (Simulated) – Opportunity Compass");
  await expect(steps.getByRole("button", { name: "Settings (Completed)" })).toBeVisible();
  await expect(steps.getByRole("button", { name: "Results" })).toHaveAttribute("aria-current", "step");
  await expect(steps.getByRole("button", { name: /Compare and apply/ })).toHaveCount(0);

  await page.getByRole("region", { name: "Step 2 · Results" }).getByRole("button", { name: "Compare and apply" }).click();
  await expect(page).toHaveTitle("Step 3 of 3: Compare and apply – Organizer (Simulated) – Opportunity Compass");
  await expect(steps.getByRole("button")).toHaveCount(3);

  // Back on step 1, the steps already reached stay clickable.
  await steps.getByRole("button", { name: /^Settings/ }).click();
  await expect(page).not.toHaveURL(/step=/);
  await expect(steps.getByRole("button")).toHaveCount(3);
  await steps.getByRole("button", { name: /^Compare and apply/ }).click();
  await expect(page).toHaveURL(/[?&]step=3/);

  // Back works, settings are kept.
  await page.goBack();
  await expect(page).not.toHaveURL(/step=3/);
  expect(errors, "console errors").toEqual([]);
});

test("sample What-if: with invalid settings the later steps are not clickable and Forward lands on step 1", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/organizer");
  await settle(page);
  const steps = page.getByRole("navigation", { name: "What-if steps" });
  const step1 = page.getByRole("heading", { name: "Step 1 · Settings" });
  await page.getByRole("button", { name: "See results" }).click();
  await expect(page).toHaveURL(/[?&]step=2/);
  // Browser Back to step 1 keeps the ?step=2 entry ahead in the history ("Edit settings" would push a new entry and
  // drop it, so Forward would do nothing).
  await page.goBack();
  await expect(page).not.toHaveURL(/step=/);
  await expect(step1).toBeFocused();
  const budget = page.getByLabel("Budget (USD, Sample)");
  await budget.fill("");
  await expect(budget).toBeFocused();
  await expect(page.getByRole("button", { name: "See results" })).toBeDisabled();
  await expect(steps.getByRole("button")).toHaveCount(1);
  await expect(page.getByText("Please enter a budget (US dollars, 0 or more).").first()).toBeVisible();

  // Forward opens ?step=2, but the settings are invalid: the page returns to step 1 (replacing that entry) and moves
  // focus from the budget field to the step 1 heading once step 1 has rendered.
  await page.goForward();
  await expect(step1).toBeFocused();
  await expect(page).not.toHaveURL(/step=2/);
  await expect(page.getByText("Settings are incomplete or invalid, so nothing is computed yet.", { exact: false })).toBeVisible();
  expect(errors, "console errors").toEqual([]);
});

test("barrier summary shows one sample scenario at a time, chosen with ?scenario=", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/organizer/barriers");
  await settle(page);
  const picker = page.getByLabel("Demo scenario (Sample)");
  const options = await picker.locator("option").allTextContents();
  expect(options).toHaveLength(3);
  await expect(page.locator("section[aria-labelledby^='barriers-']")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: options[0] })).toBeVisible();
  await expect(page.getByText("Showing scenario 1 of 3.", { exact: false })).toBeVisible();

  await picker.selectOption({ label: options[1] });
  await page.getByRole("button", { name: "Show scenario" }).click();
  await expect(page).toHaveURL(/\/organizer\/barriers\?scenario=/);
  await expect(page.locator("section[aria-labelledby^='barriers-']")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: options[1] })).toBeVisible();
  await expect(page.getByLabel("Demo scenario (Sample)")).toHaveValue(/.+/);
  await expect(page.getByText("Showing scenario 2 of 3.", { exact: false })).toBeVisible();

  // The page is short enough on a phone: at most 6 screens.
  await page.setViewportSize({ width: 375, height: 812 });
  for (let i = 0; i < 3; i++) {
    const value = await page.getByLabel("Demo scenario (Sample)").locator("option").nth(i).getAttribute("value");
    await page.goto(`/organizer/barriers?scenario=${value}`);
    await settle(page);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height / 812, `scenario ${value} height`).toBeLessThanOrEqual(6);
  }
  expect(errors, "console errors").toEqual([]);
});

test("the What-if's Barrier summary link opens the sample scenario selected on the What-if", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/organizer");
  await settle(page);
  const picker = page.getByLabel("Demo scenario (Sample)");
  const second = picker.locator("option").nth(1);
  const [value, label] = [await second.getAttribute("value"), (await second.textContent())!];
  await picker.selectOption(value!);
  const link = page.getByRole("link", { name: /^Barrier summary \(Sample\)/ });
  await expect(link).toHaveAttribute("href", `/organizer/barriers?scenario=${encodeURIComponent(value!)}`);
  await link.click();
  await expect(page).toHaveURL(/\/organizer\/barriers\?scenario=/);
  await expect(page.getByRole("heading", { level: 2, name: label })).toBeVisible();
  await expect(page.getByLabel("Demo scenario (Sample)")).toHaveValue(value!);
  expect(errors, "console errors").toEqual([]);
});

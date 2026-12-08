import { expect, test } from "@playwright/test";
import { settle } from "./helpers";

/**
 * InfoTip (components/rpg/InfoTip.tsx) on the Skill Passport evidence-status legend (inside the Add evidence dialog)
 * and on the home page: keyboard (Enter / Space / Escape), click outside, touch, and the panel staying inside a
 * phone-width viewport.
 */
const NAME = "About evidence statuses";
const TEXT = /Unverified: no matching review decision is available/;

test("keyboard: Enter and Space toggle, Escape closes and returns focus to the button", async ({ page }) => {
  await page.goto("/passport");
  await settle(page);
  await page.getByRole("tab", { name: /^Evidence/ }).click();
  await page.getByRole("button", { name: "Add evidence", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add evidence" });
  const button = dialog.getByRole("button", { name: NAME });
  const panel = page.locator(`#${await button.getAttribute("aria-controls")}`);
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();

  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveText(TEXT);

  // Inside the open Add evidence dialog, Escape closes only the tip; the dialog (and the form) stays open.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Title")).toBeVisible();

  await page.keyboard.press("Space");
  await expect(panel).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel).toBeHidden();

  // A click outside closes it.
  await button.click();
  await expect(panel).toBeVisible();
  await dialog.getByRole("heading", { name: "Add evidence" }).click();
  await expect(panel).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("on the page (not in a dialog): Enter opens, Escape closes and returns focus, a click outside closes", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  const button = page.getByRole("main").getByRole("button", { name: "About these limits" });
  const panel = page.locator(`#${await button.getAttribute("aria-controls")}`);
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toHaveText(/This app does not predict admission or rank students/);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await expect(panel).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(panel).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test.describe("touch on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("a tap opens it inside the viewport; a tap elsewhere closes it", async ({ page }) => {
    await page.goto("/passport");
    await settle(page);
    await page.getByRole("tab", { name: /^Evidence/ }).click();
    await page.getByRole("button", { name: "Add evidence", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add evidence" });
    const button = dialog.getByRole("button", { name: NAME });
    const panel = page.locator(`#${await button.getAttribute("aria-controls")}`);
    const target = await button.boundingBox();
    expect(target!.width).toBeGreaterThanOrEqual(24);
    expect(target!.height).toBeGreaterThanOrEqual(24);
    await button.tap();
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    // Below the button, so it does not cover the field above it.
    const after = (await button.boundingBox())!; // the tap may have scrolled the page
    expect(box.y).toBeGreaterThanOrEqual(after.y + after.height - 1);
    await dialog.getByRole("heading", { name: "Add evidence" }).tap();
    await expect(panel).toBeHidden();
  });
});

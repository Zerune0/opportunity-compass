import { expect, test } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, loadSampleStudent, settle, storeKey } from "./helpers";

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
  await page.setViewportSize({ width: 375, height: 812 });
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("phone: the More menu closes on a click outside it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  await settle(page);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByText("More", { exact: true }).click();
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeHidden();
  // Keyboard: Shift+Tab out of the open menu closes it too.
  const summary = navigation.getByText("More", { exact: true });
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeHidden();
  // The view hint and its "Go to …" link stay in the menu on phones (Journal).
  await page.goto("/journal");
  await settle(page);
  await navigation.getByText("More", { exact: true }).click();
  await expect(navigation.getByRole("link", { name: "Go to My quests" })).toBeVisible();
});

test("phone: keyboard focus is never hidden behind the fixed bottom navigation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  await settle(page);
  const navTop = await page.locator(".mobile-links").evaluate((element) => element.getBoundingClientRect().top);
  let checked = 0;
  for (let press = 0; press < 60; press++) {
    await page.keyboard.press("Tab");
    const box = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || active === document.body || active.closest(".mobile-links")) return null;
      const rect = active.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    });
    if (!box) continue;
    checked++;
    expect(box.bottom, `focused element ${press}`).toBeLessThanOrEqual(navTop + 1);
  }
  expect(checked).toBeGreaterThan(20);
});

test("home page has one copy of the sample demo steps", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  const main = page.getByRole("main");
  await expect(main.getByText("How the sample demo works")).toHaveCount(1);
  await main.getByText("How the sample demo works").click();
  await expect(main.getByRole("link", { name: "Load a sample profile" })).toHaveCount(1);
  await expect(main.getByRole("link", { name: "Load a sample profile" })).toBeVisible();
});

// The auto-open on an error is a safety net that no UI path reaches today: every advanced field sits inside the
// collapsed section, and step 1 always mounts with valid settings (steps 2 and 3 need them). So this checks what the
// user can do: the section stays open while an error is fixed with the field focused (it used to fold away), the
// summary counts what is set, and only switched-on floors count.
test("organizer: Advanced settings stay open while an error is fixed with the field focused, and say how many are set", async ({ page }) => {
  await page.goto("/organizer");
  await settle(page);
  const advanced = page.locator("details.organizer-advanced");
  const summary = advanced.locator("summary");
  await expect(advanced).not.toHaveAttribute("open", "");
  await expect(summary).toHaveText("Advanced settings");
  await summary.click();
  const minGain = page.getByLabel("Minimum new coverage target (optional)");
  await minGain.fill("1.5");
  await expect(minGain).toHaveAttribute("aria-invalid", "true");
  await expect(advanced).toHaveAttribute("open", "");
  // Fixing the value while the field has focus must not fold the section away.
  await minGain.fill("2");
  await expect(minGain).not.toHaveAttribute("aria-invalid", "true");
  await expect(minGain).toBeFocused();
  await expect(advanced).toHaveAttribute("open", "");
  await expect(summary).toContainText("1 set");

  // A fairness floor switched on counts as set; a wrong ratio there is an error and keeps the section open too.
  const floor = advanced.getByRole("checkbox", { name: /^Set fairness floor: / }).first();
  await expect(floor).toBeVisible();
  await floor.check();
  await expect(summary).toContainText("2 set");
  const ratio = advanced.getByRole("spinbutton", { name: /^Minimum coverage ratio \(%\): / }).first();
  await ratio.fill("150");
  await expect(ratio).toHaveAttribute("aria-invalid", "true");
  await ratio.fill("50");
  await expect(ratio).not.toHaveAttribute("aria-invalid", "true");
  await expect(ratio).toBeFocused();
  await expect(advanced).toHaveAttribute("open", "");
  await floor.uncheck();
  await expect(summary).toContainText("1 set");
});

test("passport: closing Add evidence clears a form problem, so reopening starts clean", async ({ page }) => {
  await page.goto("/passport");
  await settle(page);
  await page.getByRole("tab", { name: /^Evidence/ }).click();
  const open = page.getByRole("button", { name: "Add evidence", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Add evidence" });
  await dialog.getByLabel("Title").fill("Problem evidence");
  // Passes the browser's URL check but is not HTTP(S), so the app rejects it.
  await dialog.getByLabel("Link").fill("ftp://example.org/file");
  await dialog.getByRole("button", { name: "Save evidence" }).click();
  const problem = "Enter a title, select a type, and use an HTTP or HTTPS link.";
  await expect(dialog.getByRole("status").filter({ hasText: problem })).toBeVisible();
  // Shown once, in the dialog only.
  await expect(page.getByText(problem)).toHaveCount(1);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(page.getByText(problem)).toHaveCount(0);
});

test("map: Open Skill Passport opens the Evidence tab", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
  await settle(page);
  await page.getByRole("link", { name: "Open Skill Passport" }).first().click();
  await expect(page).toHaveURL(/\/passport\?opp=[^&]+&tab=evidence$/);
  await expect(page.getByRole("tab", { name: /^Evidence/ })).toHaveAttribute("aria-selected", "true");
});

for (const language of ["en", "zh"] as const) {
  test(`map @375px (${language}): one column, node labels at least 12px and inside their boxes`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loadSampleStudent(page, "Maya");
    if (language === "zh") await page.evaluate((key) => localStorage.setItem(key, "zh"), storeKey("language"));
    await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
    await settle(page);
    const svg = page.locator("svg.rpg-route-svg").first();
    await expect(svg).toBeVisible();
    const report = await svg.evaluate((element: SVGSVGElement) => {
      const scale = element.getBoundingClientRect().width / element.viewBox.baseVal.width;
      return [...element.querySelectorAll<SVGGElement>(".rpg-map-node")].flatMap((node) => {
        const box = node.querySelector("rect")!.getBoundingClientRect();
        return [...node.querySelectorAll<SVGTextElement>("text.rpg-map-node-title, text.rpg-map-node-kind")].map((text) => {
          const rect = text.getBoundingClientRect();
          return { text: text.textContent, px: parseFloat(getComputedStyle(text).fontSize) * scale, inside: rect.left >= box.left - 1 && rect.right <= box.right + 1 };
        });
      });
    });
    expect(report.length).toBeGreaterThan(4);
    for (const label of report) {
      expect(label.px, label.text!).toBeGreaterThanOrEqual(12);
      expect(label.inside, label.text!).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
}

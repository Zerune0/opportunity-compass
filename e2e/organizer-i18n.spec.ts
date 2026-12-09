import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { collectConsoleErrors, settle, storeKey } from "./helpers";

/**
 * Sample Organizer pages in Chinese and Spanish (the language is kept in localStorage, chosen before the page loads):
 * - /organizer steps 1 → 3 with translated step bar, headings and buttons; sample / simulated and
 *   "reachable does not mean admitted" stay visible; the tab title stays English (site metadata policy).
 * - Switching language keeps the settings typed in step 1 (no remount).
 * - /organizer/barriers: translated tables and selector.
 * - axe (WCAG 2.0 / 2.1 A and AA): no serious or critical violations on steps 2 and 3 and on the barrier summary in zh.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function openIn(page: Page, language: "zh" | "es", path: string) {
  await page.goto("/");
  await page.evaluate(({ key, language }) => localStorage.setItem(key, language), { key: storeKey("language"), language });
  await page.goto(path);
  await settle(page);
}

async function expectNoBlockingAxe(page: Page, where: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("; ")}`);
  expect(blocking, `serious/critical axe violations on ${where}`).toEqual([]);
}

test("zh: sample What-if steps 1–3 are in Chinese, keep the sample / simulated labels and pass axe", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openIn(page, "zh", "/organizer");
  await expect(page.getByRole("heading", { level: 1, name: "主办方", exact: true })).toBeVisible();
  await expect(page.getByText("模拟结果，不代表真实影响。")).toBeVisible();
  // The one-line bottom line is visible; the full definition is in the InfoTip panel (closed).
  await expect(page.getByRole("note").filter({ hasText: "可达不等于录取。" }).first()).toBeVisible();
  const steps = page.getByRole("navigation", { name: "假设分析步骤" });
  await expect(steps.getByRole("button", { name: "设置" })).toHaveAttribute("aria-current", "step");
  await expect(page.getByLabel("演示场景（示例）")).toBeVisible();

  await page.getByRole("button", { name: "查看结果" }).click();
  await expect(page.getByRole("heading", { name: "第 2 步 · 结果" })).toBeFocused();
  await expect(page.getByRole("heading", { name: /模拟结果/ })).toBeVisible();
  await expect(page).toHaveTitle("Step 2 of 3: Results – Organizer (Simulated) – Opportunity Compass");
  await expectNoBlockingAxe(page, "/organizer?step=2 (zh)");

  await page.getByRole("region", { name: "第 2 步 · 结果" }).getByRole("button", { name: "对比与应用" }).click();
  await expect(page.getByRole("heading", { name: "第 3 步 · 对比与应用" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "基线对比（模拟）" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "把已批准的支持发送到学生端" })).toBeVisible();
  await expect(page.getByText("本地演示", { exact: true })).toBeVisible();
  await expectNoBlockingAxe(page, "/organizer?step=3 (zh)");
  expect(errors).toEqual([]);
});

test("switching language on step 1 keeps the typed budget and translates the error", async ({ page }) => {
  await openIn(page, "es", "/organizer");
  await expect(page.getByRole("heading", { level: 1, name: "Organizadores", exact: true })).toBeVisible();
  const budget = page.getByLabel("Presupuesto (USD, Muestra)");
  await budget.fill("");
  await expect(page.getByText("Ingresa un presupuesto (dólares estadounidenses, 0 o más).").first()).toBeVisible();
  await page.getByRole("combobox", { name: /Language|语言|Idioma/ }).selectOption("zh");
  await expect(page.getByRole("heading", { level: 1, name: "主办方", exact: true })).toBeVisible();
  await expect(page.getByText("请输入预算（美元，0 或以上）。").first()).toBeVisible();
  await page.getByLabel("预算（美元，示例）").fill("250");
  await page.getByRole("combobox", { name: /Language|语言|Idioma/ }).selectOption("es");
  await expect(page.getByLabel("Presupuesto (USD, Muestra)")).toHaveValue("250");
});

test("zh: barrier summary is in Chinese and passes axe", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openIn(page, "zh", "/organizer/barriers?scenario=venue-tradeoff");
  await expect(page.getByRole("heading", { level: 1, name: "障碍汇总（示例）" })).toBeVisible();
  await expect(page.getByText("示例数据，不衡量真实需求。", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "现实障碍（对）" }).or(page.getByRole("region", { name: /障碍表/ })).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "显示场景" })).toBeVisible();
  await expectNoBlockingAxe(page, "/organizer/barriers (zh)");
});

for (const language of ["zh", "es"] as const) {
  test(`${language}: no horizontal page scroll at 375px on steps 1–3 and the barrier summary`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of ["/organizer", "/organizer?step=2", "/organizer?step=3", "/organizer/barriers"]) {
      await openIn(page, language, path);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `${language} ${path}`).toBeLessThanOrEqual(375);
    }
  });
}

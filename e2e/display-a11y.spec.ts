import { expect, test, type Page } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, loadSampleStudent, settle } from "./helpers";

/**
 * Display and accessibility fixes from the live review (sample student Maya):
 * - no snake_case machine values (computer_science, high_school_student) on screen;
 * - no "1 weeks" / "1 semanas";
 * - tab names read "Learning first, 5 h", not "Learning first , 5 h";
 * - the Organizer page says "Sample opportunity", not "Placeholder … to be replaced";
 * - the phone bottom navigation stays on one line (375px), "More …" included;
 * - checkboxes and radio buttons are at least 24 × 24 px (WCAG 2.5.8);
 * - a "Skip to main content" link is the first Tab stop (WCAG 2.4.1);
 * - catalog step titles inside the Chinese Map are marked lang="en" (WCAG 3.1.2).
 */

async function setLanguage(page: Page, language: "en" | "zh" | "es") {
  await page.evaluate((value) => localStorage.setItem("oc:v1:language", value), language);
}

async function shownText(page: Page): Promise<string> {
  return page.evaluate(() => {
    document.querySelectorAll("details").forEach((element) => { element.open = true; });
    return document.body.innerText;
  });
}

test("no machine values or '1 weeks' on Maya's pages, in every language", async ({ page }) => {
  test.setTimeout(180_000);
  await loadSampleStudent(page, "Maya");
  for (const language of ["en", "zh", "es"] as const) {
    await setLanguage(page, language);
    for (const path of ["/quests?sort=match", `/quests/${DEMO_OPPORTUNITY_ID}`, "/map?opp=doe-suli-summer-2027", "/map?opp=mlh-open-source-week-2026"]) {
      await page.goto(path);
      await settle(page);
      const text = await shownText(page);
      expect(text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [], `${language} ${path}`).toEqual([]);
      expect(text, `${language} ${path}`).not.toMatch(/(?<![\d.])1 (?:weeks|hours|days|semanas|horas|días)\b/);
    }
  }
});

test("tab names have no space before the badge comma", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto("/passport");
  await settle(page);
  await expect(page.getByRole("tab", { name: /^Evidence, \d+$/ })).toBeVisible();
  await page.goto("/map?opp=mlh-open-source-week-2026");
  await settle(page);
  const routes = page.getByRole("tablist", { name: "Choose a route" }).getByRole("tab");
  await expect(routes.first()).toBeVisible();
  for (const name of await routes.evaluateAll((tabs) => tabs.map((tab) => tab.textContent ?? ""))) expect(name).not.toContain(" ,");
  await expect(page.getByRole("tab", { name: /^Learning first, \d+(?:\.\d+)? h$/ })).toBeVisible();
});

test("the Organizer shows sample opportunities as samples, in every language", async ({ page }) => {
  await page.goto("/organizer");
  for (const language of ["en", "zh", "es"] as const) {
    await setLanguage(page, language);
    for (const path of ["/organizer", "/organizer?step=3"]) {
      await page.goto(path);
      await settle(page);
      expect(await shownText(page), `${language} ${path}`).not.toMatch(/Placeholder|to be replaced|占位|marcador de posición/);
    }
  }
  await setLanguage(page, "en");
  await page.goto("/organizer");
  await settle(page);
  await expect(page.getByText("Sample opportunity, not a real listing").first()).toBeVisible();
});

test("the phone bottom navigation stays on one line at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  for (const language of ["en", "zh", "es"] as const) {
    await setLanguage(page, language);
    await page.reload();
    await settle(page);
    const lines = await page.locator(".mobile-links").evaluate((list) => {
      const items = [...list.querySelectorAll<HTMLElement>(":scope > li > .shell-link, .shell-more > summary")];
      return items.map((item) => {
        const style = getComputedStyle(item);
        // Measure without the 3rem minimum height, so the height is the text's own.
        item.style.minHeight = "0";
        const content = item.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        item.style.minHeight = "";
        const range = document.createRange();
        range.selectNodeContents(item);
        const textLines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
        // The summary's "…" is ::after, outside the range: its line count comes from the content height.
        return { text: item.textContent, lines: Math.max(textLines, Math.round(content / parseFloat(style.lineHeight))) };
      });
    });
    expect(lines.length, language).toBe(5);
    for (const item of lines) expect(item.lines, `${language} ${item.text}`).toBeLessThanOrEqual(1);
  }
  await expect(page.locator(".shell-more > summary")).toHaveAccessibleName(/Más/);
});

test("checkboxes and radio buttons are at least 24 × 24 px and their whole label is clickable", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  for (const path of ["/passport", "/organizer"]) {
    await page.goto(path);
    await settle(page);
    const sizes = await page.locator('input[type="checkbox"], input[type="radio"]').evaluateAll((inputs) =>
      inputs.filter((input) => input.getClientRects().length > 0).map((input) => {
        const box = input.getBoundingClientRect();
        const label = input.closest("label")?.getBoundingClientRect();
        return { width: box.width, height: box.height, labelHeight: label?.height ?? 0 };
      }));
    expect(sizes.length, path).toBeGreaterThan(0);
    for (const size of sizes) {
      expect(size.width, path).toBeGreaterThanOrEqual(24);
      expect(size.height, path).toBeGreaterThanOrEqual(24);
      expect(size.labelHeight, path).toBeGreaterThanOrEqual(24);
    }
  }
  // Clicking the label text toggles the checkbox (Organizer: "Include in plan").
  const include = page.getByRole("checkbox", { name: /Include in plan/ }).first();
  const before = await include.isChecked();
  await include.locator("xpath=ancestor::label").locator("span").first().click();
  await expect(include).toBeChecked({ checked: !before });
});

test("Skip to main content is the first Tab stop, visible on focus, and moves focus to main", async ({ page }) => {
  for (const language of ["en", "zh"] as const) {
    await page.goto("/quests");
    await setLanguage(page, language);
    await page.reload();
    await settle(page);
    await page.keyboard.press("Tab");
    const skip = page.locator(".skip-link");
    await expect(skip).toBeFocused();
    await expect(skip).toHaveText(language === "en" ? "Skip to main content" : "跳到正文");
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main-content")).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await page.goto("/map");
  await settle(page);
  await expect(page.locator(".skip-link")).not.toBeInViewport();
});

test("catalog step titles in the Chinese Map are marked lang=en", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await setLanguage(page, "zh");
  await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
  await settle(page);
  const unmarked = await page.evaluate(() => {
    document.querySelectorAll("details").forEach((element) => { element.open = true; });
    const found: string[] = [];
    const walker = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      if (!/[A-Za-z]{2,}(?:\s+[A-Za-z'’]{2,}){3,}/.test(text)) continue;
      if (node.parentElement?.closest("[lang]")?.getAttribute("lang") !== "en") found.push(text);
    }
    return found;
  });
  expect(unmarked).toEqual([]);
});

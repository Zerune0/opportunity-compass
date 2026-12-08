import { expect, test, type Page } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, loadSampleStudent, settle } from "./helpers";

/**
 * Display and accessibility fixes from the live review (sample student Maya):
 * - no snake_case machine values (computer_science, high_school_student) on screen;
 * - no "1 weeks" / "1 semanas";
 * - tab names read "Learning first, 5 h", not "Learning first , 5 h";
 * - the Organizer page says "Sample opportunity", not "Placeholder … to be replaced";
 * - the phone bottom navigation stays on one line (375px, also with a wider fallback font), "More …" included;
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

/** Each bottom-navigation item: lines of text, whether any text is cut off, and the space to the next item's text. */
async function bottomNav(page: Page) {
  return page.locator(".mobile-links").evaluate((list) => {
    const items = [...list.querySelectorAll<HTMLElement>(":scope > li > .shell-link, .shell-more > summary")];
    const textBoxes = items.map((item) => {
      const range = document.createRange();
      range.selectNodeContents(item);
      return [...range.getClientRects()];
    });
    return items.map((item, index) => {
      const style = getComputedStyle(item);
      // Measure without the 3rem minimum height, so the height is the text's own.
      item.style.minHeight = "0";
      const content = item.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      item.style.minHeight = "";
      const box = item.getBoundingClientRect();
      const rects = textBoxes[index];
      const textLines = new Set(rects.map((rect) => Math.round(rect.top))).size;
      const next = textBoxes[index + 1];
      return {
        text: item.textContent,
        width: box.width,
        // The summary's "…" is ::after, outside the range: its line count comes from the content height.
        lines: Math.max(textLines, Math.round(content / parseFloat(style.lineHeight))),
        clipped: item.scrollWidth > item.clientWidth || rects.some((rect) => rect.left < box.left - 0.5 || rect.right > box.right + 0.5),
        gapToNext: next ? Math.min(...next.map((rect) => rect.left)) - Math.max(...rects.map((rect) => rect.right)) : null,
      };
    });
  });
}

test("the phone bottom navigation: one line at 375px; at 320px and 200% text it wraps but nothing is cut off", async ({ page }) => {
  test.setTimeout(120_000);
  for (const [width, large] of [[375, false], [320, false], [375, true], [320, true]] as const) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/quests");
    for (const language of ["en", "zh", "es"] as const) {
      await setLanguage(page, language);
      await page.reload();
      await settle(page);
      // 200% text, as with the browser's text-size setting.
      if (large) await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      const items = await bottomNav(page);
      const where = `${language} ${width}px${large ? " 200%" : ""}`;
      expect(items.length, where).toBe(5);
      for (const item of items) {
        expect(item.clipped, `${where} ${item.text}`).toBe(false);
        if (item.gapToNext !== null) expect(item.gapToNext, `${where} ${item.text}`).toBeGreaterThanOrEqual(8);
        if (width === 375 && !large) expect(item.lines, `${where} ${item.text}`).toBeLessThanOrEqual(1);
        // Tap targets stay comfortably wide, even for the shortest label.
        if (width === 375) expect(item.width, `${where} ${item.text}`).toBeGreaterThanOrEqual(44);
      }
    }
  }
  await expect(page.locator(".shell-more > summary")).toHaveAccessibleName(/Más/);
});

test("the phone bottom navigation stays on one line at 375px with a wider fallback font", async ({ page }) => {
  // The site uses the system font stack; Linux falls back to wider fonts than macOS, iOS or Android. Verdana is wider
  // still, so passing with it leaves a margin for any fallback.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  for (const language of ["en", "zh", "es"] as const) {
    await setLanguage(page, language);
    await page.reload();
    await settle(page);
    await page.addStyleTag({ content: '.mobile-links, .mobile-links * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    const items = await bottomNav(page);
    expect(items.length, language).toBe(5);
    for (const item of items) {
      const where = `${language} 375px Verdana ${item.text}`;
      expect(item.clipped, where).toBe(false);
      expect(item.lines, where).toBeLessThanOrEqual(1);
      expect(item.width, where).toBeGreaterThanOrEqual(44);
      if (item.gapToNext !== null) expect(item.gapToNext, where).toBeGreaterThanOrEqual(8);
    }
  }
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

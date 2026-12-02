import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import en from "../messages/en.json";
import opportunities from "../data/opportunities.json";
import { DEMO_OPPORTUNITY_ID, loadSampleStudent, settle } from "./helpers";

/**
 * Site-wide language (zh / es) on the lead-owned and student pages: Home, Map, Passport, Journal, Your data, Account,
 * the legal pages and the not-found page.
 *
 * - `<html lang>` follows the chosen language (zh-Hans / es) after loading.
 * - No English UI sentence from messages/en.json is left on the page. Text marked lang="en" (catalog titles, official
 *   excerpts) and quoted catalog wording inside translated sentences are data and are allowed.
 * - In Chinese, no English words remain outside those regions apart from names (brand, sample names, schools, codes).
 * - axe (WCAG 2.1 A/AA) finds no serious or critical problem.
 */

const PAGES = ["/", "/map", `/map?opp=${DEMO_OPPORTUNITY_ID}`, "/map?opp=doe-suli-summer-2027", "/passport", "/journal", "/data", "/account", "/no-such-page-e2e"];
const LEGAL = ["/legal/terms", "/legal/privacy"];
const HTML_LANG = { zh: "zh-Hans", es: "es" } as const;

/** English UI sentences: long enough to be unambiguous and different in the target language. */
const englishSentences = Object.values(en as Record<string, string>)
  .filter((text) => text.length > 14 && !text.includes("{") && /[a-z]{3,} [a-z]{3,}/.test(text));
type CatalogEntry = { title: string; organizer?: string; deadline_note?: string | null; preparation?: { title: string }[] };
const catalogText = (opportunities as CatalogEntry[])
  .flatMap((opportunity) => [opportunity.title, opportunity.organizer ?? "", opportunity.deadline_note ?? "",
    ...(opportunity.preparation ?? []).map((step) => step.title)])
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);

/** Names and codes that stay as written in Chinese. */
const ALLOWED_ZH = /Opportunity Compass|Example(?: [A-Z][a-z]+)+|\b(?:Maya|Leo|Ana|Noor|Python|python|git|STEM|US|CA|json|ics|Connect)\b/g;

async function visibleText(page: Page): Promise<string> {
  return page.evaluate(() => {
    document.querySelectorAll("details").forEach((element) => { element.open = true; });
    const parts: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      if (!element || ["SCRIPT", "STYLE", "NOSCRIPT", "OPTION"].includes(element.tagName)) continue;
      // Catalog data and the language picker's own names carry their own lang.
      if (element.closest("[lang]:not(html)")?.getAttribute("lang")?.startsWith("en")) continue;
      if (element.closest(".language-picker")) continue;
      parts.push(node.textContent ?? "");
    }
    for (const element of document.querySelectorAll("[aria-label]")) parts.push(element.getAttribute("aria-label") ?? "");
    return parts.join("\n");
  });
}

function stripData(text: string): string {
  let stripped = text.replace(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/g, " ");
  for (const item of catalogText) stripped = stripped.split(item).join(" ");
  return stripped;
}

async function prepare(page: Page, language: "zh" | "es") {
  await loadSampleStudent(page, "Maya");
  for (const id of [DEMO_OPPORTUNITY_ID, "doe-suli-summer-2027"]) {
    await page.goto(`/quests/${id}`);
    await settle(page);
    await page.getByRole("button", { name: /Add to my Quest Journal/ }).first().click();
  }
  await page.evaluate((value) => localStorage.setItem("oc:v1:language", value), language);
}

for (const language of ["zh", "es"] as const) {
  test(`site pages in ${language}: html lang, no English UI text, axe`, async ({ page }) => {
    test.setTimeout(180_000);
    await prepare(page, language);
    for (const path of [...PAGES, ...LEGAL]) {
      await page.goto(path);
      await settle(page);
      await expect(page.locator("html"), path).toHaveAttribute("lang", HTML_LANG[language]);
      await expect.poll(() => page.title(), { message: path }).not.toMatch(/^(Adventure Map|Skill Passport|Quest Journal|Your data|Account|Page not found|Terms|Privacy)/);

      if (!LEGAL.includes(path)) {
        const text = await visibleText(page);
        const leftovers = englishSentences.filter((sentence) => stripData(text).includes(sentence));
        expect(leftovers, `${path}: English UI sentences`).toEqual([]);
        if (language === "zh") {
          const words = stripData(text).replace(ALLOWED_ZH, " ").match(/[A-Za-z]{3,}(?: [A-Za-z]{3,})*/g) ?? [];
          expect(words, `${path}: English words`).toEqual([]);
        }
      }

      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const blocking = results.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
      expect(blocking.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), path).toEqual([]);
    }
  });
}

test("legal pages in Spanish say the text is only in English and Chinese, and keep the draft notice", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("oc:v1:language", "es"));
  for (const path of LEGAL) {
    await page.goto(path);
    await settle(page);
    await expect(page.getByRole("note").filter({ hasText: "solo está disponible en inglés y en chino" })).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: /^Draft under review/ })).toBeVisible();
    await expect(page.locator("article")).toHaveAttribute("lang", "en");
  }
});

test("switching back to English restores html lang", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("oc:v1:language", "zh"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  await expect(page.getByRole("navigation", { name: "主导航" })).toBeVisible();
  await page.getByLabel("语言").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Find opportunities.");
});

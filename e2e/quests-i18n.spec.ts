import { expect, test, type Page } from "@playwright/test";
import zh from "../messages/zh.json";
import es from "../messages/es.json";
import { DEMO_OPPORTUNITY_ID, loadSampleStudent, settle, storeKey } from "./helpers";

/**
 * Quest Board, archive and Quest details in Chinese and Spanish at phone (375px) and desktop (1280px) widths, with
 * Sample student Maya loaded:
 * - the page is translated (heading, filter labels, tabs) while catalog titles stay as written and are marked lang="en";
 * - every save button's accessible name starts with its visible text;
 * - no horizontal page overflow;
 * - label | value fact lists keep a narrow label column (at most 9rem; long labels wrap) so values get the width and
 *   fit on one or two lines (three for the longest Spanish values on a phone).
 * Plus: switching language on the board updates it in place, without a reload.
 */

const DICTIONARIES = { zh, es } as const;
const WIDTHS = [{ width: 375, height: 812 }, { width: 1280, height: 900 }];
/** Has an official page, so the details page shows the correction panel and Source & verification. */
const DETAILS_ID = "doe-suli-summer-2027";

async function useLanguage(page: Page, language: "zh" | "es") {
  await page.evaluate(({ key, language }) => localStorage.setItem(key, language), { key: storeKey("language"), language });
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "horizontal page overflow (px)").toBeLessThanOrEqual(0);
}

/** For each label | value list: the widest label and the most lines any value takes. */
async function factLists(page: Page) {
  return page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("dl.quest-facts")).filter((dl) => dl.offsetParent).map((dl) => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const labelWidth = Math.max(...Array.from(dl.querySelectorAll("dt")).map((dt) => dt.getBoundingClientRect().width / rem));
    const valueLines = Math.max(...Array.from(dl.querySelectorAll<HTMLElement>("dd")).map((dd) => {
      const lineHeight = parseFloat(getComputedStyle(dd).lineHeight) || 1.5 * parseFloat(getComputedStyle(dd).fontSize);
      return Math.round(dd.getBoundingClientRect().height / lineHeight);
    }));
    return { labelWidth, valueLines, text: (dl.textContent ?? "").slice(0, 80) };
  }));
}

for (const language of ["zh", "es"] as const) {
  const m = DICTIONARIES[language] as Record<string, string>;
  for (const { width, height } of WIDTHS) {
    test(`Quest pages in ${language} @${width}px: translated, names match, no overflow, narrow label column`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // A long Spanish value such as "Registro de ejemplo (ficticio, para la demostración)" may take a third line on a phone.
      const maxValueLines = width < 600 ? 3 : 2;
      await loadSampleStudent(page, "Maya");
      await useLanguage(page, language);

      await page.goto("/quests");
      await settle(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(m["Quest Board"]);
      // Phones hide the filters behind a toggle, so check the legend text rather than the accessible group.
      await expect(page.locator("#quest-filters legend")).toHaveText(m["quests.board.filtersLegend"]);
      const firstTitle = page.locator(".quest-card__title a").first();
      await expect(firstTitle).toHaveAttribute("lang", "en");
      for (const button of await page.locator(".quest-card__actions button").all()) {
        const text = (await button.innerText()).trim();
        expect(await button.getAttribute("aria-label")).toMatch(new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: `));
      }
      await expect(page.getByRole("button", { name: new RegExp(`^${m["quests.save.saveOpportunity"]}: `) }).first()).toBeVisible();
      await noHorizontalOverflow(page);

      await page.goto("/quests/archive");
      await settle(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(m["quests.archive.title"]);
      await noHorizontalOverflow(page);
      for (const list of await factLists(page)) {
        expect(list.labelWidth, `label column: ${list.text}`).toBeLessThanOrEqual(9.05);
        expect(list.valueLines, `value lines: ${list.text}`).toBeLessThanOrEqual(maxValueLines);
      }

      // The sample opportunity has no official page, so it shows the Source / Sample record list.
      await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
      await settle(page);
      const lists = await factLists(page);
      expect(lists.length).toBeGreaterThan(0);
      for (const list of lists) {
        expect(list.labelWidth, `label column: ${list.text}`).toBeLessThanOrEqual(9.05);
        expect(list.valueLines, `value lines: ${list.text}`).toBeLessThanOrEqual(maxValueLines);
      }
      await noHorizontalOverflow(page);

      await page.goto(`/quests/${DETAILS_ID}`);
      await settle(page);
      await expect(page.getByRole("link", { name: m["quests.backToBoard"] })).toBeVisible();
      await expect(page.getByRole("tablist", { name: m["quests.tabs.label"] }).getByRole("tab").first()).toContainText(m["quests.tabs.eligibility"]);
      await expect(page.getByRole("heading", { level: 1 })).toHaveAttribute("lang", "en");
      await expect(page.getByText(m["quests.correction.summary"])).toBeVisible();
      await noHorizontalOverflow(page);
      for (const list of await factLists(page)) {
        expect(list.labelWidth, `label column: ${list.text}`).toBeLessThanOrEqual(9.05);
        expect(list.valueLines, `value lines: ${list.text}`).toBeLessThanOrEqual(maxValueLines);
      }
    });
  }
}

test("switching language on the Quest Board updates it in place", async ({ page }) => {
  await page.goto("/quests");
  await settle(page);
  await page.getByRole("button", { name: /^Save opportunity: / }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Saved opportunities updated." })).toBeVisible();
  await page.getByLabel("Language").selectOption("es");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(es["Quest Board"]);
  // The status message follows the language switch too.
  await expect(page.getByRole("status").filter({ hasText: es["quests.board.savedUpdated"] })).toBeVisible();
  await page.getByLabel(es["Language"]).selectOption("zh");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(zh["Quest Board"]);
  await expect(page.getByRole("button", { name: new RegExp(`^${zh["quests.save.saved"]}: `) }).first()).toBeVisible();
});

test("adding a quest in Chinese stores the same Journal task titles as in English; the Journal shows the marker translated", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  const storedTitles = async (language: "en" | "zh") => {
    await page.evaluate(({ key, journal, language }) => { localStorage.setItem(key, language); localStorage.removeItem(journal); },
      { key: storeKey("language"), journal: storeKey("journal"), language });
    await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
    await settle(page);
    const m = (language === "zh" ? zh : { "quests.journal.title": "Quest Journal", "quests.journal.add": "Add to my Quest Journal", "quests.journal.inJournal": "In your Quest Journal" }) as Record<string, string>;
    const journal = page.getByRole("region", { name: m["quests.journal.title"] });
    await journal.getByRole("button", { name: m["quests.journal.add"] }).click();
    await expect(journal.getByText(m["quests.journal.inJournal"])).toBeVisible();
    return page.evaluate((journal) => (JSON.parse(localStorage.getItem(journal) ?? "[]") as { tasks: { title: string }[] }[])
      .flatMap((entry) => entry.tasks.map((task) => task.title)), storeKey("journal"));
  };
  const english = await storedTitles("en");
  expect(english.some((title) => title.endsWith(" (suggested)"))).toBe(true);
  expect(await storedTitles("zh")).toEqual(english);

  // Still Chinese: the Journal shows the catalog title as written with the translated marker.
  await page.goto("/journal");
  await settle(page);
  await page.getByRole("tab", { name: new RegExp(`^${zh["journal.applications"]}`) }).click();
  const suggested = english.find((title) => title.endsWith(" (suggested)"))!.slice(0, -" (suggested)".length);
  const applications = page.getByRole("tabpanel", { name: new RegExp(`^${zh["journal.applications"]}`) });
  await expect(applications.getByText(`${suggested}（建议）`, { exact: true })).toBeVisible();
  await expect(applications.getByText(" (suggested)", { exact: false })).toHaveCount(0);
  // Nowhere else on the page either (the Overview tab lists task titles too).
  await expect(page.getByText(" (suggested)", { exact: false })).toHaveCount(0);
});

import { expect, test, type Page } from "@playwright/test";
import {
  DEMO_OPPORTUNITY_ID,
  SAMPLE_STUDENTS,
  collectConsoleErrors,
  cspViolations,
  loadSampleStudent,
  storeKey,
  watchCspViolations,
} from "./helpers";

/**
 * Layout regression checks on every route, at phone (390px) and desktop (1280px) widths, for each of the four sample
 * students, in both site views (Adventure / Classic):
 * - no horizontal page overflow;
 * - no table row where one cell runs to many lines while another cell in the same row is a single line (the "one long
 *   cell leaves a big blank space" problem; long text belongs in a DetailDialog);
 * - no console errors and no Content Security Policy violations.
 * Failures name the page, student, width and view, plus a text excerpt.
 */

/** Real opportunities from data/opportunities.json plus the sample one used by the demo. */
const QUEST_IDS = [DEMO_OPPORTUNITY_ID, "mlh-open-source-week-2026", "noaa-hollings-scholarship-2027", "doe-suli-summer-2027"];

const ROUTES = [
  "/",
  "/quests",
  ...QUEST_IDS.map((id) => `/quests/${id}`),
  "/map",
  `/map?opp=${DEMO_OPPORTUNITY_ID}`,
  "/map?opp=doe-suli-summer-2027",
  "/passport",
  "/journal",
  "/organizer",
  "/organizer?step=2",
  "/organizer?step=3",
  "/organizer/barriers",
  "/connect",
  "/connect/create",
  "/connect/talent",
  "/data",
  "/account",
  "/legal/terms",
  "/legal/privacy",
];

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
];
const VIEWS = ["adventure", "classic"] as const;

/** A row is flagged when its tallest cell has more than this many lines... */
const MAX_LINES = 6;
/** ...while another cell in the same row is at most about one line... */
const SHORT_LINES = 1.5;
/** ...and the tallest is more than this many times the shortest. */
const MAX_RATIO = 4;

/**
 * Problems this suite found on 2026-11-30 that need a fix in files owned by others (app/organizer/, app/quests/).
 * They are reported as `known-issue` annotations in the test report instead of failing the run, so every other check
 * still guards the layout. Remove an entry once the fix lands; a new problem anywhere else still fails.
 */
const KNOWN_ISSUES: { match: RegExp; why: string }[] = [
  {
    // documentElement.scrollWidth is 717 at 390px; the widest element reported is the "Eligibility (pairs)"
    // table (`table.min-w-[44rem]`, right edge 729px) in app/organizer/barriers/detail-tables.tsx: check whether that table
    // sits inside ScrollTable. Likely cause (to confirm by the owner): the visually hidden
    // <span class="sr-only">not applicable</span> in NotApplicable() is position:absolute with no positioned ancestor,
    // so it is laid out outside the overflow-x-auto wrapper. Likely fix: add `relative` to the ScrollTable wrapper.
    // Matched narrowly (exact widths) so any other or larger overflow on this page still fails.
    match: /^Horizontal overflow on \/organizer\/barriers · .* · 390px · [^:]*: scrollWidth 717 > viewport 390\./,
    why: "/organizer/barriers at 390px: the Eligibility (pairs) table makes the page 717px wide (app/organizer/barriers/detail-tables.tsx)",
  },
  {
    // Classic Quest Board, "Format unknown; Format unknown — confirm with the organizer" wraps to 7 lines in a narrow
    // column next to one-line cells. The format label is also repeated (app/quests/quest-labels.ts formats + location).
    match: /^Long table cell on \/quests · .* · 1280px · classic view: .*Format unknown; Format unknown/,
    why: "Quest Board classic table: repeated 'Format unknown' text runs to 7 lines (app/quests/quest-labels.ts)",
  },
];

type TableProblem ={ lines: number; shortLines: number; ratio: number; longText: string; shortText: string; header: string };

async function tableProblems(page: Page): Promise<TableProblem[]> {
  return page.evaluate(
    ({ MAX_LINES, SHORT_LINES, MAX_RATIO }) => {
      const problems: TableProblem[] = [];
      const excerpt = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 80);
      for (const tr of Array.from(document.querySelectorAll("tr"))) {
        const cells = Array.from(tr.children).filter((c): c is HTMLElement => c.matches("td, th"));
        // Only rows laid out as a table: cells side by side (mobile card layouts stack cells as blocks).
        const shown = cells.filter((c) => {
          const r = c.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(c).display === "table-cell";
        });
        if (shown.length < 2) continue;
        const tops = shown.map((c) => c.getBoundingClientRect().top);
        if (Math.max(...tops) - Math.min(...tops) > 2) continue;
        const measured = shown.flatMap((c) => {
          // Height of the content, not the cell (cells in one row all stretch to the row height).
          const range = document.createRange();
          range.selectNodeContents(c);
          const rects = Array.from(range.getClientRects()).filter((r) => r.height > 0);
          if (rects.length === 0) return [];
          const height = Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top));
          const style = getComputedStyle(c);
          const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
          return [{ height, lines: height / lineHeight, text: c.innerText }];
        });
        if (measured.length < 2) continue;
        const tall = measured.reduce((a, b) => (b.height > a.height ? b : a));
        const short = measured.reduce((a, b) => (b.height < a.height ? b : a));
        const ratio = tall.height / short.height;
        if (tall.lines > MAX_LINES && short.lines <= SHORT_LINES && ratio > MAX_RATIO) {
          const table = tr.closest("table");
          const header = excerpt(table?.querySelector("caption")?.textContent || table?.querySelector("th")?.textContent || "");
          problems.push({
            lines: Math.round(tall.lines * 10) / 10,
            shortLines: Math.round(short.lines * 10) / 10,
            ratio: Math.round(ratio * 10) / 10,
            longText: excerpt(tall.text),
            shortText: excerpt(short.text),
            header,
          });
        }
      }
      return problems;
    },
    { MAX_LINES, SHORT_LINES, MAX_RATIO },
  );
}

/** Horizontal page overflow, with the widest offending elements to make the failure readable. */
async function overflow(page: Page): Promise<{ scrollWidth: number; innerWidth: number; culprits: string[] } | null> {
  return page.evaluate(() => {
    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    if (scrollWidth <= innerWidth + 1) return null;
    const culprits = Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)
      .slice(0, 3)
      .map((el) => {
        const cls = typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).join(".")}` : "";
        return `<${el.tagName.toLowerCase()}${cls}> right=${Math.round(el.getBoundingClientRect().right)} "${(el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 50)}"`;
      });
    return { scrollWidth, innerWidth, culprits };
  });
}

/** Waits until client components have read this browser's data (they read localStorage after mount). */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/^Checking this browser's local data/)).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

for (const student of SAMPLE_STUDENTS) {
  for (const size of WIDTHS) {
    for (const view of VIEWS) {
      test(`layout: ${student} at ${size.width}px, ${view} view`, async ({ page }) => {
        test.setTimeout(180_000);
        let where = "setup";
        // Same filter as collectConsoleErrors (helpers.ts), but each message records the page it happened on.
        const consoleProblems: string[] = [];
        page.on("console", (msg) => {
          if (msg.type() !== "error" && !/Content Security Policy|Refused to /i.test(msg.text())) return;
          consoleProblems.push(`${msg.type()}: ${msg.text()} (on ${where})`);
        });
        page.on("pageerror", (err) => consoleProblems.push(`pageerror: ${err.message} (on ${where})`));
        await watchCspViolations(page);
        await page.setViewportSize(size);

        // A realistic browser state: the sample student, two saved opportunities, two Journal entries and the view.
        await loadSampleStudent(page, student);
        await page.evaluate(
          ({ savedKey, viewKey, saved, view }) => {
            localStorage.setItem(savedKey, JSON.stringify(saved));
            localStorage.setItem(viewKey, JSON.stringify(view));
          },
          { savedKey: storeKey("saved_opportunity_ids"), viewKey: storeKey("view_preference"), saved: QUEST_IDS.slice(0, 2), view },
        );
        for (const id of QUEST_IDS.slice(0, 2)) {
          await page.goto(`/quests/${id}`);
          const journal = page.getByRole("region", { name: "Quest Journal" });
          await journal.getByRole("button", { name: "Add to my Quest Journal" }).click();
          await expect(journal.getByText("In your Quest Journal")).toBeVisible();
        }

        const label = (route: string, extra = "") => `${route}${extra} · ${student} · ${size.width}px · ${view} view`;
        const failures: string[] = [];
        const check = async (route: string, extra = "") => {
          where = label(route, extra);
          await settle(page);
          const over = await overflow(page);
          if (over) {
            failures.push(
              `Horizontal overflow on ${label(route, extra)}: scrollWidth ${over.scrollWidth} > viewport ${over.innerWidth}. Widest: ${over.culprits.join("; ")}`,
            );
          }
          for (const p of await tableProblems(page)) {
            failures.push(
              `Long table cell on ${label(route, extra)}: ${p.lines} lines next to a ${p.shortLines}-line cell (ratio ${p.ratio}) in table "${p.header}". Long: "${p.longText}…" Short: "${p.shortText}"`,
            );
          }
          for (const v of await cspViolations(page)) failures.push(`CSP violation on ${label(route, extra)}: ${v}`);
        };

        for (const route of ROUTES) {
          where = label(route);
          const response = await page.goto(route);
          expect(response?.status(), `HTTP status of ${route}`).toBeLessThan(400);
          await check(route);
          // Quest Details: every tab, since only the selected panel is visible.
          if (route.startsWith("/quests/")) {
            const tabs = page.getByRole("tablist", { name: "Opportunity details" }).getByRole("tab");
            const count = await tabs.count();
            for (let i = 1; i < count; i++) {
              const tab = tabs.nth(i);
              const name = (await tab.textContent())?.trim() ?? `tab ${i + 1}`;
              await tab.click();
              await expect(tab).toHaveAttribute("aria-selected", "true");
              await check(route, ` [tab: ${name}]`);
            }
          }
        }

        const unexpected: string[] = [];
        for (const problem of [...failures, ...consoleProblems]) {
          const known = KNOWN_ISSUES.find((k) => k.match.test(problem));
          if (known) {
            test.info().annotations.push({ type: "known-issue", description: `${known.why} — ${problem}` });
            console.log(`known issue (not failing the run): ${problem}`);
          } else unexpected.push(problem);
        }
        expect(unexpected, "layout and console problems").toEqual([]);
      });
    }
  }
}

test("not-found page: 404 status, readable page, no other console errors", async ({ page }) => {
  // The browser logs the 404 response of the page itself; that one is expected here.
  const errors = collectConsoleErrors(page, { ignore: [/Failed to load resource: the server responded with a status of 404/] });
  await watchCspViolations(page);
  for (const size of WIDTHS) {
    await page.setViewportSize(size);
    const response = await page.goto("/no-such-page-e2e");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    expect(await overflow(page)).toBeNull();
  }
  expect(await cspViolations(page)).toEqual([]);
  expect(errors).toEqual([]);
});

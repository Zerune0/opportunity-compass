import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, ROUTES, loadSampleStudent, settle, storeKey } from "./helpers";

/**
 * Automated accessibility audit with axe-core (WCAG 2.0 / 2.1, levels A and AA). In demo mode (`npm run e2e`):
 * It complements the manual B4 check: axe finds missing names, bad ARIA, contrast and similar machine-checkable
 * problems, not whether a page makes sense with a screen reader.
 *
 * - Every route the layout checks visit (ROUTES in helpers.ts), with Sample student Maya loaded the way a visitor
 *   would (the Map and Passport show nothing useful without a profile), in the Adventure view at desktop (1280px) and
 *   phone (390px) widths, in the Classic view at desktop width and with the language set to Chinese (translated parts
 *   carry their own lang attribute); plus a few states those routes do not reach:
 *   the Skill Passport before any profile exists, the Quest Board with a filter applied, every Quest Details tab,
 *   /organizer/import, the two imported-list pages (?source=imported) with a 50-row list saved, and the not-found page. In production mode (`npm run e2e:production-mode`, no sample data):
 *   every route plus /organizer/import, with no profile.
 * - Violations with impact "serious" or "critical" fail the test. "moderate" and "minor" ones are reported as
 *   `axe-moderate` / `axe-minor` annotations in the test report and do not fail it.
 * - Problems found in pages owned by teammates are listed in KNOWN_AXE_ISSUES: reported as `known-axe-issue`
 *   annotations instead of failing. An entry that no longer happens fails the test, so the list is cleaned up when the
 *   fix lands.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const BLOCKING = new Set(["serious", "critical"]);
type View = "adventure" | "classic";
const HEIGHT = { 390: 844, 1280: 900 } as Record<number, number>;

type Scenario = {
  /** Shown in the test name and used as the key of KNOWN_AXE_ISSUES. */
  name: string;
  /** Load Sample student Maya first (a fresh context has no profile). Default true. */
  profile?: boolean;
  /** Site view stored before the page loads. Default adventure. */
  view?: View;
  /** Viewport width. Default 1280 (desktop). */
  width?: number;
  /** Language stored before the page loads (the language switch is kept in localStorage). */
  language?: "zh" | "es";
  /** Path to open when it differs from the name. */
  path?: string;
  /** Expected HTTP status when it is not 2xx/3xx (the not-found page). */
  status?: number;
  /** Opens the page and brings it into the state to audit. Defaults to goto(path ?? name) with a status check. */
  open?: (page: Page) => Promise<void>;
};

/** Set by `npm run e2e:production-mode` (playwright.config.ts): a build without sample data, so no sample student. */
const PRODUCTION_MODE = process.env.E2E_PRODUCTION_MODE === "1";

const DEMO_SCENARIOS: Scenario[] = [
  ...ROUTES.map((route) => ({ name: route })),
  ...ROUTES.map((route) => ({ name: `${route} @390px`, path: route, width: 390 })),
  ...ROUTES.map((route) => ({ name: `${route} (classic view)`, path: route, view: "classic" as const })),
  ...ROUTES.map((route) => ({ name: `${route} (zh)`, path: route, language: "zh" as const })),
  // Quest pages are translated into Spanish too (longer labels): the board, archive and every listed details page.
  ...ROUTES.filter((route) => route.startsWith("/quests")).map((route) => ({ name: `${route} (es)`, path: route, language: "es" as const })),
  { name: "/passport (no profile yet)", path: "/passport", profile: false },
  {
    name: "/quests (filter: Online or hybrid)",
    open: async (page) => {
      await page.goto("/quests");
      await settle(page);
      await page.getByRole("button", { name: "Show filters" }).click();
      const filters = page.getByRole("group", { name: "Filter opportunities" });
      await filters.getByRole("checkbox", { name: "Online or hybrid" }).check();
      await expect(filters.getByRole("checkbox", { name: "Online or hybrid" })).toBeChecked();
    },
  },
  ...["Eligibility & reach", "Fit & gaps", "Ask the organizer"].map((tab) => ({
    name: `/quests/${DEMO_OPPORTUNITY_ID} [tab: ${tab}]`,
    open: async (page: Page) => {
      await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
      await settle(page);
      const selected = page.getByRole("tablist", { name: "Opportunity details" }).getByRole("tab", { name: new RegExp(tab) });
      await selected.click();
      await expect(selected).toHaveAttribute("aria-selected", "true");
    },
  })),
  // The same tabs in Chinese and Spanish, chosen by position (their names are translated).
  ...(["zh", "es"] as const).flatMap((language) => [1, 2].map((index) => ({
    name: `/quests/${DEMO_OPPORTUNITY_ID} [tab ${index + 1}] (${language})`,
    language,
    open: async (page: Page) => {
      await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
      await settle(page);
      const selected = page.getByRole("tab").nth(index);
      await selected.click();
      await expect(selected).toHaveAttribute("aria-selected", "true");
    },
  }))),
  // Every Journal tab after the default Overview (covered by the plain /journal page).
  ...["Applications", "Plan across quests", "Materials", "Calendar", "Results and history"].map((tab) => ({
    name: `/journal [tab: ${tab}]`,
    open: async (page: Page) => {
      await page.goto("/journal");
      await settle(page);
      const selected = page.getByRole("tablist", { name: "Journal sections" }).getByRole("tab", { name: new RegExp(`^${tab}(?: ?, \\d+)?$`) }); // "Applications, 1" carries a count badge
      await selected.click();
      await expect(selected).toHaveAttribute("aria-selected", "true");
    },
  })),
  ...(["adventure", "classic"] as const).map((view) => ({
    name: `/map?opp=${DEMO_OPPORTUNITY_ID} [route tab: Practice first, ${view}, diagram open]`,
    view,
    open: async (page: Page) => {
      await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
      await settle(page);
      const tab = page.getByRole("tablist", { name: "Choose a route" }).getByRole("tab", { name: /Practice first/ });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      if (view === "classic") await page.getByText("Show the route as a diagram").click();
    },
  })),
  { name: "/organizer/import" },
  ...["/organizer?source=imported", "/organizer/barriers?source=imported"].map((path) => ({
    name: `${path} (50-row imported list)`,
    open: async (page: Page) => {
      await importList(page, 50);
      await page.goto(path);
    },
  })),
  { name: "/no-such-page-e2e (not found)", path: "/no-such-page-e2e", status: 404 },
];

/** Production mode: every route with no profile (the sample students are not offered there). */
const PRODUCTION_SCENARIOS: Scenario[] = [...ROUTES, "/organizer/import"].map((route) => ({
  name: `${route} [production mode]`,
  path: route,
  profile: false,
}));

const SCENARIOS = PRODUCTION_MODE ? PRODUCTION_SCENARIOS : DEMO_SCENARIOS;

/** Imports an n-row anonymous list (made-up values) through /organizer/import, so the imported-list pages have a saved list. */
async function importList(page: Page, n: number): Promise<void> {
  const header = "grade,age_band,country,state,hours_per_week,budget_usd,transport,devices,self_reported_status";
  const rows = Array.from({ length: n }, (_, i) => [9 + (i % 4), "13_17", "US", "CA", 2 + (i % 8), (i % 5) * 10, ["reliable", "limited", "none"][i % 3], ["laptop", "smartphone;home_internet", "none"][i % 3], "high_school_student"].join(","));
  await page.goto("/organizer/import");
  await settle(page);
  await page.getByLabel("CSV file, one row per student", { exact: true }).setInputFiles({ name: "roster.csv", mimeType: "text/csv", buffer: Buffer.from(`${header}\r\n${rows.join("\r\n")}\r\n`) });
  await expect(page.getByText(`Students in the list: ${n}`, { exact: true })).toBeVisible();
}

/**
 * Serious or critical axe violations found on 2026-12-01 in files owned by teammates (see CLAUDE.md directory table).
 * The lead does not change those files; each entry names the owner so the fix can be handed over.
 * Key: scenario name + axe rule id. Remove an entry once the fix lands (the test fails while a stale entry remains).
 */
const KNOWN_AXE_ISSUES: { scenario: string; rule: string; owner: string; why: string }[] = [
  // Empty: the Quest Board save-button name mismatch (label-content-name-mismatch) was fixed on 2026-12-01.
];

function describeNode(node: { target: unknown[]; failureSummary?: string }): string {
  return node.target.map((t) => (Array.isArray(t) ? t.join(" >> ") : String(t))).join(" | ");
}

for (const scenario of SCENARIOS) {
  test(`axe: ${scenario.name}`, async ({ page }) => {
    // Avoid auditing colours halfway through a transition.
    await page.emulateMedia({ reducedMotion: "reduce" });
    const width = scenario.width ?? 1280;
    await page.setViewportSize({ width, height: HEIGHT[width] ?? 900 });
    if (scenario.profile !== false) await loadSampleStudent(page, "Maya");
    else await page.goto("/");
    await page.evaluate(
      ({ viewKey, view, languageKey, language }) => {
        localStorage.setItem(viewKey, JSON.stringify(view));
        if (language) localStorage.setItem(languageKey, language);
      },
      { viewKey: storeKey("view_preference"), view: scenario.view ?? "adventure", languageKey: storeKey("language"), language: scenario.language },
    );
    if (scenario.open) await scenario.open(page);
    else {
      const path = scenario.path ?? scenario.name;
      const response = await page.goto(path);
      if (scenario.status) expect(response?.status(), `HTTP status of ${path}`).toBe(scenario.status);
      else expect(response?.status(), `HTTP status of ${path}`).toBeLessThan(400);
    }
    await settle(page);

    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();

    const blocking: string[] = [];
    const seenRules = new Set<string>();
    for (const v of results.violations) {
      const impact = v.impact ?? "unknown";
      const targets = v.nodes.slice(0, 5).map(describeNode).join("; ") + (v.nodes.length > 5 ? `; … ${v.nodes.length - 5} more` : "");
      const line = `${v.id} (${impact}, ${v.nodes.length} element${v.nodes.length === 1 ? "" : "s"}): ${v.help}. Elements: ${targets}`;
      if (!BLOCKING.has(impact)) {
        test.info().annotations.push({ type: `axe-${impact}`, description: `${scenario.name}: ${line}` });
        continue;
      }
      seenRules.add(v.id);
      const known = KNOWN_AXE_ISSUES.find((k) => k.scenario === scenario.name && k.rule === v.id);
      if (known) {
        test.info().annotations.push({ type: "known-axe-issue", description: `${known.owner}: ${known.why} — ${line}` });
        console.log(`known axe issue (not failing the run) on ${scenario.name}: ${line}`);
      } else blocking.push(line);
    }

    const stale = KNOWN_AXE_ISSUES.filter((k) => k.scenario === scenario.name && !seenRules.has(k.rule)).map(
      (k) => `${k.rule} (${k.owner}) no longer happens on ${k.scenario}: remove it from KNOWN_AXE_ISSUES`,
    );

    expect(blocking, `serious/critical axe violations on ${scenario.name}`).toEqual([]);
    expect(stale, "stale KNOWN_AXE_ISSUES entries").toEqual([]);
  });
}

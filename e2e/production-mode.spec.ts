import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID } from "./helpers";

/**
 * Production mode (NEXT_PUBLIC_DEMO_MODE=0, lib/data.ts isDemoMode): no is_sample opportunity anywhere in the catalog.
 *
 * NEXT_PUBLIC_* values are baked in at build time, so this needs its own build. It runs only as the
 * `production-mode` project: `npm run e2e:production-mode` (playwright.config.ts builds into .next-production-mode,
 * separate from the default .next). The default `npm run e2e` skips this file.
 */
type Opp = { id: string; title: string; is_sample?: boolean; deadline: string | null };
const catalog: Opp[] = JSON.parse(readFileSync(join(__dirname, "..", "data", "opportunities.json"), "utf8"));
const samples = catalog.filter((o) => o.is_sample === true);
const real = catalog.filter((o) => o.is_sample !== true);

test("data still has a sample opportunity to hide (otherwise this check proves nothing)", () => {
  expect(samples.map((o) => o.id)).toContain(DEMO_OPPORTUNITY_ID);
  expect(real.length).toBeGreaterThan(0);
});

test("Quest Board lists the real opportunities and no sample ones", async ({ page }) => {
  await page.goto("/quests");
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  // The board shows ten at a time: reveal every page so the whole list is checked.
  const more = main.getByRole("button", { name: /^Show \d+ more \(\d+ left\)$/ });
  while (await more.count()) await more.click();
  const today = await page.evaluate(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });
  const active = real.filter((o) => !o.deadline || o.deadline >= today);
  const archived = real.filter((o) => o.deadline && o.deadline < today);
  await expect(main.getByRole("status").filter({ hasText: `${active.length} ${active.length === 1 ? "opportunity" : "opportunities"}.` })).toBeVisible();
  for (const o of active) await expect(main.getByRole("link", { name: o.title, exact: true })).toBeVisible();
  for (const o of archived) await expect(main.getByRole("link", { name: o.title, exact: true })).toHaveCount(0);
  for (const o of samples) await expect(main.getByText(o.title)).toHaveCount(0);
  await expect(main.getByText("Sample opportunity")).toHaveCount(0);
  await page.goto("/quests/archive");
  for (const o of archived) await expect(main.getByRole("link", { name: o.title, exact: true })).toBeVisible();
  for (const o of samples) await expect(main.getByText(o.title)).toHaveCount(0);
});

test("a sample opportunity's details page says it is not found", async ({ page }) => {
  // The page itself answers 200: it can also show opportunities saved only in this browser (Connect / organizer demo),
  // so the "not found" message is rendered on the page rather than as an HTTP 404.
  for (const o of samples) {
    await page.goto(`/quests/${o.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Opportunity not found" })).toBeVisible();
    await expect(page.getByRole("main").getByText(o.title)).toHaveCount(0);
  }
});

test("Adventure Map offers no one-click sample and lists no sample opportunity", async ({ page }) => {
  await page.goto("/map");
  await expect(page.getByRole("heading", { level: 1, name: "Adventure Map" })).toBeVisible();
  await expect(page.getByRole("region", { name: "See a sample map" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Load .* and show the map/ })).toHaveCount(0);
  const picker = page.getByRole("region", { name: "Choose an opportunity" });
  const more = picker.getByRole("button", { name: /^Show \d+ more \(\d+ left\)$/ });
  await expect(picker.locator(".map-picker-card")).toHaveCount(Math.min(10, real.length));
  while (await more.count()) await more.click();
  await expect(picker.locator(".map-picker-card")).toHaveCount(real.length);
  for (const o of real) await expect(picker.locator(".map-picker-card", { hasText: o.title })).toHaveAttribute("href", `/map?opp=${encodeURIComponent(o.id)}`);
  for (const o of samples) await expect(picker.getByRole("link", { name: o.title })).toHaveCount(0);
});

/**
 * Organizer in production mode shows only the import entry: no What-if, no sample scenario, no barrier tables.
 * Scenario texts come straight from data/scenarios/*.json (titles, opportunity titles, student names, measure titles).
 */
type ScenarioJson = {
  title?: string;
  opportunities?: { title?: string }[];
  students?: { display_name?: string }[];
  interventions?: { title?: string }[];
};
const SCENARIO_FILES = ["device-loan", "venue-tradeoff", "shared-support"];
const scenarioTexts: string[] = SCENARIO_FILES.flatMap((name) => {
  const s: ScenarioJson = JSON.parse(readFileSync(join(__dirname, "..", "data", "scenarios", `${name}.json`), "utf8"));
  return [
    s.title,
    ...(s.opportunities ?? []).map((o) => o.title),
    ...(s.students ?? []).map((o) => o.display_name),
    ...(s.interventions ?? []).map((o) => o.title),
  ].filter((t): t is string => typeof t === "string" && t !== "");
});
const IMPORT_LINK = "Import an anonymous student list";

test("scenario data still has sample texts to hide (otherwise the organizer checks prove nothing)", () => {
  expect(scenarioTexts.length).toBeGreaterThan(SCENARIO_FILES.length);
});

for (const { path, heading } of [
  { path: "/organizer", heading: "Organizer" },
  { path: "/organizer/barriers", heading: "Barrier summary" },
]) {
  test(`${path} shows the import entry and no sample scenario`, async ({ page }) => {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: IMPORT_LINK, exact: true })).toHaveAttribute("href", "/organizer/import");
    await expect(main.getByRole("heading", { name: /What-if/ })).toHaveCount(0);
    await expect(main.locator("table")).toHaveCount(0);
    const text = await main.innerText();
    expect(text).not.toMatch(/sample|simulat/i);
    for (const t of scenarioTexts) expect(text, t).not.toContain(t);
  });
}

test("home page has no Connect link but keeps the sample demo entry and steps", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.getByRole("link", { name: /Connect/ })).toHaveCount(0);
  await expect(main.locator('a[href^="/connect"]')).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Try a sample demo" })).toHaveAttribute("href", "/passport");
  await expect(main.getByRole("link", { name: "Load a sample profile" })).toBeVisible();
});

test("top navigation has no Connect link", async ({ page }) => {
  await page.goto("/quests");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Quests", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Connect" })).toHaveCount(0);
  await expect(nav.locator('a[href^="/connect"]')).toHaveCount(0);
});

for (const path of ["/connect", "/connect/create", "/connect/talent"]) {
  test(`${path} says Connect is not available yet and shows none of the local demo`, async ({ page }) => {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Connect is not available yet" })).toBeVisible();
    await expect(main.getByRole("link", { name: "Go to the Quest Board" })).toHaveAttribute("href", "/quests");
    await expect(page).toHaveTitle("Connect is not available yet · Opportunity Compass");
    await expect(main.getByRole("navigation", { name: "Connect pages" })).toHaveCount(0);
    await expect(main.locator("form, input, select, textarea")).toHaveCount(0);
    const text = await main.innerText();
    expect(text).not.toMatch(/local demo|sample|publisher|Quest Creator|Talent Board/i);
  });
}

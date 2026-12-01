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
type Opp = { id: string; title: string; is_sample?: boolean };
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
  for (const o of real.slice(0, 3)) await expect(main.getByText(o.title, { exact: true }).first()).toBeVisible();
  for (const o of samples) await expect(main.getByText(o.title)).toHaveCount(0);
  await expect(main.getByText("Sample opportunity")).toHaveCount(0);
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
  await expect(picker.getByRole("link")).toHaveCount(real.length);
  for (const o of samples) await expect(picker.getByRole("link", { name: o.title })).toHaveCount(0);
});

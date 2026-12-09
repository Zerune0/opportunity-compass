import { expect, test, type Page } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, DEMO_OPPORTUNITY_TITLE, collectConsoleErrors, loadSampleStudent, settle, storeKey } from "./helpers";

/**
 * Shorter student pages: the Journal workspace tabs, the Map one route at a time, the Passport's compact sample list.
 * Sample data only (Sample student Maya and the labelled sample opportunity).
 */

async function setView(page: Page, view: "adventure" | "classic") {
  await page.evaluate(({ key, view }) => localStorage.setItem(key, JSON.stringify(view)), { key: storeKey("view_preference"), view });
}

async function addToJournal(page: Page, id: string) {
  await page.goto(`/quests/${id}`);
  const journal = page.getByRole("region", { name: "Quest Journal" });
  await journal.getByRole("button", { name: "Add to my Quest Journal" }).click();
  await expect(journal.getByText("In your Quest Journal")).toBeVisible();
}

test("Journal: workspace tabs, ?tab= deep link, arrow / Home / End keys, and the view toggle's link opens My quests", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await loadSampleStudent(page, "Maya");
  await addToJournal(page, DEMO_OPPORTUNITY_ID);

  await page.goto("/journal?tab=plan");
  await settle(page);
  const list = page.getByRole("tablist", { name: "Journal sections" });
  await expect(list.getByRole("tab")).toHaveCount(6);
  const plan = list.getByRole("tab", { name: /Plan across quests/ });
  await expect(plan).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: /Plan across quests/ })).toContainText("Plan across my quests");
  await expect(page.getByRole("heading", { name: "My quests", exact: true })).toBeHidden();

  await plan.focus();
  await page.keyboard.press("ArrowRight");
  const materials = list.getByRole("tab", { name: "Materials", exact: true });
  await expect(materials).toBeFocused();
  await expect(materials).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  const results = list.getByRole("tab", { name: "Results and history" });
  await expect(results).toBeFocused();
  await expect(results).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/[?&]tab=results/);
  await expect(page.getByRole("tabpanel", { name: "Results and history" }).getByRole("heading", { name: "My results" })).toBeVisible();

  await page.keyboard.press("Home");
  const overview = list.getByRole("tab", { name: "Overview" });
  await expect(overview).toBeFocused();
  await expect(page).not.toHaveURL(/[?&]tab=/);
  await expect(page.getByRole("heading", { name: "Next action" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(results).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(overview).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  const calendar = list.getByRole("tab", { name: "Calendar", exact: true });
  await expect(calendar).toBeFocused();
  await expect(calendar).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Calendar", exact: true }).getByRole("button", { name: "Add deadlines to my calendar (.ics)" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  const quests = list.getByRole("tab", { name: /Applications/ });
  await expect(quests).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: /Applications/ })).toContainText(DEMO_OPPORTUNITY_TITLE);

  // The status controls are folded behind "Record" / "Change"; recording folds them again and keeps focus on the toggle.
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: DEMO_OPPORTUNITY_TITLE }) });
  await card.locator("summary", { hasText: "Your application" }).click();
  await card.getByRole("button", { name: "Record: I submitted" }).click();
  await expect(card.getByText(/^Submitted on /)).toBeVisible();
  await expect(card.getByRole("button", { name: "Record: I withdrew" })).toBeHidden();

  // From another tab, the view toggle's "Go to My quests" link opens the My quests tab.
  await page.goto("/journal?tab=results");
  await settle(page);
  await page.locator(".arcade-desktop-settings > summary").click();
  await page.getByRole("link", { name: "Go to My quests" }).click();
  await expect(quests).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "My quests", exact: true })).toBeVisible();
  // The link keeps Applications selected on reload.
  await expect(page).toHaveURL(/[?&]tab=quests/);
  await page.reload();
  await settle(page);
  await expect(quests).toHaveAttribute("aria-selected", "true");
  // The tab's accessible name separates the label from its count badge ("My quests, 1"; Chromium may add a space before the comma).
  await expect(quests).toHaveAccessibleName(/^Applications ?, \d+$/);
  expect(errors).toEqual([]);
});

for (const view of ["adventure", "classic"] as const) {
  test(`Map (${view}): route tabs show one route; the diagram follows the tab; a diagram node opens its step`, async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await loadSampleStudent(page, "Maya");
    await setView(page, view);
    await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
    await settle(page);
    const routes = page.getByRole("region", { name: "Preparation routes" });
    const tabs = routes.getByRole("tablist", { name: "Choose a route" });
    const practice = tabs.getByRole("tab", { name: /Practice first/ });
    await practice.click();
    await expect(practice).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/[?&]route=/);
    await expect(routes.getByRole("heading", { name: "Practice first", exact: true })).toBeVisible();
    await expect(routes.getByRole("heading", { name: "Learning first", exact: true })).toHaveCount(0);
    await expect(routes.getByRole("heading", { name: /^Side Quests: Practice first/ })).toBeVisible();
    // Classic keeps the comparison table as the overview of every route.
    if (view === "classic") await expect(routes.getByRole("table", { name: "Route comparison" })).toContainText("Learning first");

    // The route survives a reload.
    await page.reload();
    await settle(page);
    await expect(tabs.getByRole("tab", { name: /Practice first/ })).toHaveAttribute("aria-selected", "true");

    // Printing shows every route: the other routes' details are print-only (no duplicate ids).
    await page.emulateMedia({ media: "print" });
    await expect(routes.getByRole("heading", { name: "Learning first", exact: true })).toBeVisible();
    await expect(routes.getByRole("heading", { name: /^Side Quests: Learning first/ })).toBeVisible();
    await expect(routes.getByRole("heading", { name: "Practice first", exact: true })).toBeVisible();
    expect(await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    })).toEqual([]);
    await page.emulateMedia({ media: "screen" });
    await expect(routes.getByRole("heading", { name: "Learning first", exact: true })).toHaveCount(0);

    if (view === "classic") await routes.getByText("Show the route as a diagram").click();
    await expect(routes.getByRole("region", { name: /^The map of preparation routes: Practice first/ })).toBeVisible();
    const node = routes.locator("button.rpg-map-node").first();
    const stepTitle = await node.locator(".rpg-map-node-title").innerText();
    await node.click();
    if (view === "adventure") {
      const card = routes.locator(".map-next-step");
      await expect(card.getByRole("heading", { name: stepTitle, exact: true })).toBeVisible();
      await expect(card.getByRole("heading", { level: 2 })).toBeFocused();
    } else {
      await expect(node).toHaveAttribute("data-step-number", "1");
      await expect(routes.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^1\\. ${stepTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }) })).toBeFocused();
    }

    // Other opportunities are folded, with a count.
    const others = page.getByText(/^Other opportunities and future rounds \(\d+\)$/);
    if (await others.count()) await expect(others.locator("xpath=..")).not.toHaveAttribute("open", "");
    expect(errors).toEqual([]);
  });
}

test("Map one-click sample: Chinese label has the translated sample name", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((key) => localStorage.setItem(key, "zh"), storeKey("language"));
  await page.goto("/map");
  await settle(page);
  await expect(page.getByRole("button", { name: "载入示例学生 Maya 并显示地图" })).toBeVisible();
});

test("Passport: compact sample list; loading a sample moves focus to the profile and folds the list", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/passport");
  await settle(page);
  const samples = page.getByRole("region", { name: "Sample profiles" });
  await expect(samples.getByRole("button", { name: /^Load Sample student / })).toHaveCount(4);
  await expect(samples.getByText("Grade 11 · US · CA, urban · 4 h a week · Devices: smartphone · Evidence items: 1")).toBeVisible();
  // Background stays behind its disclosure.
  await expect(samples.getByText(/Maya is a fictional 16-year-old/)).toBeHidden();
  await samples.getByText("About Maya · background and goals").click();
  await expect(samples.getByText(/Maya is a fictional 16-year-old/)).toBeVisible();

  await samples.getByRole("button", { name: "Load Sample student Maya" }).click();
  await expect(page.getByRole("heading", { name: "Current profile" })).toBeFocused();
  await expect(samples.getByRole("button", { name: "Load Sample student Leo" })).toBeHidden();

  // Switching opens the folded list again and asks before replacing.
  await samples.getByText("Switch to another sample student (4)").click();
  await samples.getByRole("button", { name: "Load Sample student Leo" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Replace with Sample student Leo" }).click();
  await expect(page.getByRole("heading", { name: "Current profile" })).toBeFocused();
  await expect(page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Current profile" }) })).toContainText("Sample student Leo");
  expect(errors).toEqual([]);
});

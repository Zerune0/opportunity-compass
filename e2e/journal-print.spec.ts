import { expect, test } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, DEMO_OPPORTUNITY_TITLE, loadSampleStudent } from "./helpers";

test("two-quest Journal plan retains both titles and fits print width", async ({ page }) => {
  await page.setViewportSize({ width: 794, height: 1123 });
  await loadSampleStudent(page, "Maya");
  for (const id of [DEMO_OPPORTUNITY_ID, "doe-suli-summer-2027"]) {
    await page.goto(`/quests/${id}`);
    await page.getByRole("region", { name: "Quest Journal" }).getByRole("button", { name: "Add to my Quest Journal" }).click();
    await expect(page.getByText("In your Quest Journal")).toBeVisible();
  }
  await page.goto("/journal");
  // The Journal is split into tabs; the cross-quest plan lives on the "Plan across quests" tab.
  await page.getByRole("tab", { name: "Plan across quests" }).click();
  await expect(page.getByRole("heading", { name: "Plan across my quests" })).toBeVisible();

  await page.emulateMedia({ media: "print" });
  const table = page.locator(".journal-plan-table");
  await expect(table).toBeVisible();
  await expect(page.getByRole("heading", { name: "Weekly load" })).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(2);
  const titles = await table.locator('tbody [data-label="Opportunity"]').allTextContents();
  expect(titles).toContain(DEMO_OPPORTUNITY_TITLE);
  expect(titles).toContain("DOE Science Undergraduate Laboratory Internships · Summer 2027");
  const layout = await page.evaluate(() => {
    const tables = [...document.querySelectorAll<HTMLElement>(".journal-page .rpg-classic-table")]
      .filter((table) => table.getBoundingClientRect().width > 0);
    if (tables.length < 2) throw new Error("Journal print tables are missing");
    return {
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      tableWidths: tables.map((table) => table.getBoundingClientRect().width),
      cells: tables.flatMap((table) => [...table.querySelectorAll<HTMLElement>("tbody th, tbody td")]).map((cell) => ({
        width: cell.clientWidth,
        contentWidth: cell.scrollWidth,
      })),
    };
  });
  expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth + 1);
  for (const width of layout.tableWidths) expect(width).toBeLessThanOrEqual(layout.viewportWidth + 1);
  for (const cell of layout.cells) expect(cell.contentWidth).toBeLessThanOrEqual(cell.width + 1);
});

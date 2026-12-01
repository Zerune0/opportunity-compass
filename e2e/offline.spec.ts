import { expect, test } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, DEMO_OPPORTUNITY_TITLE, loadSampleStudent } from "./helpers";

test("saved student routes and a saved opportunity remain usable offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await loadSampleStudent(page, "Maya");

  await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
  await page.getByRole("region", { name: "Quest Journal" }).getByRole("button", { name: "Add to my Quest Journal" }).click();
  await expect(page.getByText("In your Quest Journal")).toBeVisible();
  for (const route of ["/journal", "/map", "/quests", "/"]) await page.goto(route);

  await context.setOffline(true);
  for (const route of ["/", "/quests", `/quests/${DEMO_OPPORTUNITY_ID}`, "/map", "/passport", "/journal"]) {
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `offline ${route}`).toBe(200);
    await expect(page.getByText("You are offline. Showing previously saved content.")).toBeVisible();
  }
  await expect(page.getByRole("main")).toContainText(DEMO_OPPORTUNITY_TITLE);
});

test("an unsent correction draft stays visible but its GitHub link waits for connectivity", async ({ page, context }) => {
  await page.goto("/quests/doe-suli-summer-2027");
  await page.getByText("Report an issue with this opportunity").click();
  await page.getByLabel("What needs correcting?").fill("The deadline on the official page needs a second check.");
  await page.getByRole("button", { name: "Prepare report for review" }).click();
  await expect(page.getByRole("link", { name: "Review public issue on GitHub (opens in a new tab)" })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Go online to open the GitHub report. Your draft stays on this page.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Review public issue on GitHub (opens in a new tab)" })).toHaveCount(0);
});

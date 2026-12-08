import { expect, test, type Page } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, DEMO_OPPORTUNITY_TITLE, QUEST_IDS, loadSampleStudent, storeKey } from "./helpers";

/** Every URL (path + query) stored in this site's Cache Storage. */
async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const url = new URL(request.url);
        paths.push(url.pathname + url.search);
      }
    }
    return paths;
  });
}

test("saved student routes and a saved opportunity remain usable offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await loadSampleStudent(page, "Maya");

  await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
  await page.getByRole("region", { name: "Quest Journal" }).getByRole("button", { name: "Add to my Quest Journal" }).click();
  await expect(page.getByText("In your Quest Journal")).toBeVisible();
  for (const route of ["/journal", "/map", "/quests", "/"]) await page.goto(route);
  await expect.poll(() => cachedPaths(page)).toContain(`/quests/${DEMO_OPPORTUNITY_ID}`);

  await context.setOffline(true);
  for (const route of ["/", "/quests", `/quests/${DEMO_OPPORTUNITY_ID}`, "/map", "/passport", "/journal"]) {
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `offline ${route}`).toBe(200);
    await expect(page.getByText("You are offline. Showing previously saved content.")).toBeVisible();
  }
  await expect(page.getByRole("main")).toContainText(DEMO_OPPORTUNITY_TITLE);
});

test("only shells and saved quests are cached, Delete everything removes saved quests, and unknown pages show the offline page", async ({ page, context }) => {
  const questId = QUEST_IDS[0];
  const visitedOnly = QUEST_IDS[1];
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await loadSampleStudent(page, "Maya");
  await page.goto(`/quests/${questId}`);
  await page.getByRole("region", { name: "Quest Journal" }).getByRole("button", { name: "Add to my Quest Journal" }).click();
  await expect(page.getByText("In your Quest Journal")).toBeVisible();
  for (const route of [`/quests/${visitedOnly}`, "/account", "/data?from=test", "/map?opp=" + questId, "/admin/intake", "/data"]) await page.goto(route);
  await expect.poll(() => cachedPaths(page)).toContain(`/quests/${questId}`);

  // Versioned per deploy (lib/pwa-cache.ts), so a new deploy installs a new worker and drops the old cache.
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(/\/sw\.js\?v=[A-Za-z0-9_-]+$/);
  expect(await page.evaluate(() => caches.keys())).toEqual([expect.stringMatching(/^opportunity-compass-(?!unversioned)/)]);
  const stored = await cachedPaths(page);
  expect(stored).not.toContain(`/quests/${visitedOnly}`);
  expect(stored.filter((path) => path.includes("?") || path === "/account" || path.startsWith("/admin"))).toEqual([]);
  expect(stored).toContain("/offline.html");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete all my data in this browser" }).click();
  await expect(page.getByText("All Opportunity Compass data in this browser was deleted.")).toBeVisible();
  await expect.poll(async () => (await cachedPaths(page)).filter((path) => path.startsWith("/quests/"))).toEqual([]);
  // The worker rebuilds the empty shells so offline navigation still works.
  await expect.poll(() => cachedPaths(page)).toContain("/offline.html");

  await context.setOffline(true);
  const response = await page.goto("/connect", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "This page needs an internet connection" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Your data (download a backup)" })).toBeVisible();
  await page.goto(`/quests/${questId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "This page needs an internet connection" })).toBeVisible();
  await page.goto("/data", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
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

test("local profile, Journal note and route snapshot stay out of cached pages and document responses", async ({ page }) => {
  const profileMarker = "qa-private-student-marker-4f35c8";
  const noteMarker = "qa-private-journal-note-9e51b2";
  const snapshotMarker = "qa-private-route-snapshot-7d93a1";
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await loadSampleStudent(page, "Maya");
  await page.evaluate(({ key, marker }) => {
    const profile = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!profile) throw new Error("Sample profile was not stored");
    localStorage.setItem(key, JSON.stringify({ ...profile, display_name: marker }));
  }, { key: storeKey("profile"), marker: profileMarker });

  await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
  await page.getByRole("region", { name: "Quest Journal" }).getByRole("button", { name: "Add to my Quest Journal" }).click();
  await page.goto("/journal");
  await page.getByRole("tab", { name: /^Applications/ }).click();
  await page.getByText("Optional: your own feedback").click();
  await page.getByLabel("What helped or did not help? (optional)").fill(noteMarker);
  await page.getByRole("button", { name: "Save feedback" }).click();
  expect(await page.evaluate((key) => localStorage.getItem(key), storeKey("journal"))).toContain(noteMarker);

  await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
  await expect(page.getByRole("region", { name: "Preparation routes", exact: true })).toBeVisible();
  await page.evaluate(({ key, marker }) => {
    const snapshots = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(snapshots) || snapshots.length === 0) throw new Error("Map did not save a route snapshot");
    snapshots[0].trigger_detail = marker;
    localStorage.setItem(key, JSON.stringify(snapshots));
  }, { key: storeKey("plan_snapshots"), marker: snapshotMarker });

  for (const path of ["/", "/quests", `/quests/${DEMO_OPPORTUNITY_ID}`, "/map", "/passport", "/journal"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    const body = await response?.text();
    expect(body, `document response for ${path}`).not.toContain(profileMarker);
    expect(body, `document response for ${path}`).not.toContain(noteMarker);
    expect(body, `document response for ${path}`).not.toContain(snapshotMarker);
  }

  const cachedBodies = await page.evaluate(async () => {
    const bodies: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        if (response) bodies.push(await response.text());
      }
    }
    return bodies;
  });
  expect(cachedBodies.length).toBeGreaterThan(0);
  for (const body of cachedBodies) {
    expect(body).not.toContain(profileMarker);
    expect(body).not.toContain(noteMarker);
    expect(body).not.toContain(snapshotMarker);
  }
});

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { collectConsoleErrors, cspViolations, watchCspViolations } from "./helpers";

/**
 * C1 / C2: /organizer/import reads an anonymous student list in the browser only, and saves a list that imports without
 * problems on this device (one localStorage key, oc:v1:organizer_import), so the two organizer reports can use it.
 * - a 100-row file imports within 2 seconds, with no request that could carry the file; the list is saved under its own
 *   key and nothing else in storage changes;
 * - the saved list is still there after a reload, and "Remove this list" deletes the key;
 * - a file with a student_name column is rejected and none of its names appear on the page;
 * - a file with bad cells lists the problems by spreadsheet row number;
 * - the empty template downloads as a CSV with the header row only;
 * - an 8-student list: every count on the barrier summary for the imported list is "0" or "fewer than 10" (only the size of
 *   the list is exact), and the tab title does not say Sample;
 * - a 50-student list with "Your program" and one support measure: What-if step 2 shows a solver status and plan totals
 *   after a short "Computing…" status, and step 3 computes the baseline comparison only when it is opened;
 * - 40 students with overlapping gaps (12 lack only a laptop, 3 lack both a laptop and transport, 10 lack only transport):
 *   every count is shown in bands of 10, so none of 3, 12, 13, 15 or 25 appears on either report or in the money;
 * - opening ?source=imported directly renders the imported view on the server (no sample report first);
 * - C6: /organizer/cloud in a build without Supabase variables says cloud saving is not set up and asks no Supabase host;
 * - no console errors and no Content Security Policy violations throughout.
 * Each test starts in a fresh browser context. All files are built here from fixed, made-up values (no randomness).
 */

const COLUMNS = [
  "grade",
  "age_band",
  "country",
  "state",
  "hours_per_week",
  "budget_usd",
  "transport",
  "devices",
  "self_reported_status",
] as const;
const HEADER = COLUMNS.join(",");

/** A made-up region name used as a marker: it must never leave the page. */
const MARKER = "Quokkaland";

/** 100 valid rows; every tenth student lives in Australia in the marker region. */
function rosterOf100(): string {
  const states = ["CA", "NY", "TX", "WA"];
  const transports = ["reliable", "limited", "none"];
  const devices = ["laptop", "smartphone;home_internet", "none"];
  const statuses = ["high_school_student", "high_school_student;low_income", ""];
  const rows = Array.from({ length: 100 }, (_, i) => {
    const us = i % 10 !== 0;
    return [
      String(9 + (i % 4)),
      "13_17",
      us ? "US" : "AU",
      us ? states[i % 4] : MARKER,
      String(2 + (i % 10)),
      String((i % 5) * 10),
      transports[i % 3],
      devices[i % 3],
      statuses[i % 3],
    ].join(",");
  });
  return `${HEADER}\r\n${rows.join("\r\n")}\r\n`;
}

/** n valid rows (California, grades 9–12), varying hours, budget, transport, devices and status; some cells empty. */
function rosterOf(n: number): string {
  const grades = ["9", "10", "11", "12"];
  const hours = ["2", "5", "8", ""];
  const budgets = ["0", "20", "50", ""];
  const transports = ["reliable", "limited", "none", ""];
  const devices = ["laptop", "smartphone;home_internet", "none", ""];
  const statuses = ["high_school_student", "high_school_student;low_income", ""];
  const rows = Array.from({ length: n }, (_, i) =>
    [grades[i % 4], "13_17", "US", "CA", hours[(i + 1) % 4], budgets[(i + 2) % 4], transports[i % 4], devices[(i + 3) % 4], statuses[i % 3]].join(","),
  );
  return `${HEADER}\r\n${rows.join("\r\n")}\r\n`;
}

/**
 * 40 valid rows (California, grade 10) with overlapping gaps: 12 lack only a laptop, 3 lack both a laptop and transport,
 * 10 lack only transport, 15 lack nothing. Device row 15, transport row 13, with a barrier 25: 15 + 13 − 25 = 3.
 */
function rosterWithGaps(): string {
  const row = (laptop: boolean, transport: boolean) =>
    ["10", "13_17", "US", "CA", "10", "100", transport ? "reliable" : "none", laptop ? "laptop;smartphone;home_internet" : "smartphone;home_internet", "high_school_student"].join(",");
  const rows = [
    ...Array.from({ length: 12 }, () => row(false, true)),
    ...Array.from({ length: 3 }, () => row(false, false)),
    ...Array.from({ length: 10 }, () => row(true, false)),
    ...Array.from({ length: 15 }, () => row(true, true)),
  ];
  return `${HEADER}\r\n${rows.join("\r\n")}\r\n`;
}

/** Drops numbers that are not counts: dates, fixed row labels ("1–2 items", "3 or more items"), and band bounds such as 10–19. */
const withoutFixedNumbers = (text: string): string =>
  text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, "")
    .replace(/1–2 items|3 or more items/g, "")
    .replace(/\b\d+0–\d+9\b/g, "")
    .replace(/\$[\d.]+/g, "");

/** Every whole number that appears in a text (so "$80" gives 80, "46" gives 46, "2026-12-01" gives 2026, 12, 1). */
const numbersIn = (text: string): number[] => (text.match(/\d+/g) ?? []).map(Number);

/** The key lib/store.ts saves the imported list under. */
const LIST_KEY = "oc:v1:organizer_import";

const storedList = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), LIST_KEY);

/** Imports a list and follows the "Plan support (What-if)" link to the What-if on the imported list (client-side navigation). */
async function importAndOpenWhatIf(page: Page, students: number, content: string = rosterOf(students)): Promise<void> {
  await openImportPage(page);
  await chooseFile(page, `roster-${students}.csv`, content);
  const result = resultRegion(page);
  await expect(result.getByRole("heading", { name: "Your imported list — it stays in this browser and is never uploaded." })).toBeVisible();
  await result.getByRole("link", { name: "Plan support (What-if)", exact: true }).click();
  await expect(page).toHaveURL(/\/organizer\?source=imported$/);
  await expect(page.getByRole("heading", { level: 1, name: "Organizer", exact: true })).toBeVisible();
  await expect(page.getByText("What-if on your imported list", { exact: true })).toBeVisible();
  await expect(page.getByText(new RegExp(`Students in the list: ${students}\\.$`))).toBeVisible();
}

/** Step 1: describes "Your program" (in person, Sacramento, CA, free, 4 hours a week, no paid travel). */
async function describeProgram(page: Page, devices: "none" | "laptop"): Promise<void> {
  const program = page.getByRole("group", { name: "Your program", exact: true });
  await expect(program).toBeVisible();
  await program.getByLabel("Program name", { exact: true }).fill("Saturday robotics lab");
  await program.getByRole("radio", { name: "In person", exact: true }).check();
  await program.getByLabel("Fee per student (US dollars, 0 if free)", { exact: true }).fill("0");
  await program.getByLabel("Hours per week while it runs", { exact: true }).fill("4");
  await program
    .getByRole("group", { name: "Do students have to pay for their own travel?" })
    .getByRole("radio", { name: "No", exact: true })
    .check();
  await program.getByLabel("City", { exact: true }).fill("Sacramento");
  await program.getByLabel("State or province", { exact: true }).fill("CA");
  if (devices === "none") {
    await program.getByRole("radio", { name: "None: students need no device", exact: true }).check();
  } else {
    await program.getByRole("radio", { name: "These devices:", exact: true }).check();
    await program.getByRole("checkbox", { name: "laptop", exact: true }).check();
  }
}

async function openImportPage(page: Page): Promise<void> {
  await page.goto("/organizer/import");
  await expect(page.getByRole("heading", { level: 1, name: "Import an anonymous student list" })).toBeVisible();
  // The file input only reacts once the page is hydrated.
  await page.waitForLoadState("networkidle");
}

async function chooseFile(page: Page, name: string, content: string): Promise<void> {
  await page.getByLabel("CSV file, one row per student", { exact: true }).setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(content, "utf8"),
  });
}

const resultRegion = (page: Page) => page.getByRole("region", { name: "Import result" });

/** Everything in localStorage and sessionStorage. */
async function browserStorage(page: Page) {
  return page.evaluate(() => {
    const dump = (s: Storage) =>
      Object.fromEntries(Array.from({ length: s.length }, (_, i) => s.key(i) ?? "").map((k) => [k, s.getItem(k)]));
    return { local: dump(window.localStorage), session: dump(window.sessionStorage) };
  });
}

test("a 100-row list imports in the browser within 2 seconds, with no request carrying it; it is saved under its own key only", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await openImportPage(page);
  const origin = new URL(page.url()).origin;
  const storageBefore = await browserStorage(page);

  const fileName = "roster-100.csv";
  const requests: { method: string; url: string; hasBody: boolean; rsc: boolean }[] = [];
  let recording = true;
  page.on("request", (r) => {
    if (!recording) return;
    requests.push({ method: r.method(), url: r.url(), hasBody: r.postDataBuffer() !== null, rsc: r.headers()["rsc"] === "1" });
  });

  await chooseFile(page, fileName, rosterOf100());
  const result = resultRegion(page);
  const heading = result.getByRole("heading", { name: "Your imported list — it stays in this browser and is never uploaded." });
  await expect(heading).toBeVisible({ timeout: 2_000 });
  await expect(result.getByText("Students in the list: 100", { exact: true })).toBeVisible({ timeout: 2_000 });
  recording = false;

  // Focus moves to the result heading.
  await expect(heading).toBeFocused();

  // Nothing that could carry the file: only same-origin GETs without a body, for Next.js assets or route prefetches,
  // and no URL contains anything from the file.
  const suspicious = requests.filter((r) => {
    const u = new URL(r.url);
    const sameOrigin = u.origin === origin;
    const asset = sameOrigin && u.pathname.startsWith("/_next/");
    const prefetch = sameOrigin && (r.rsc || u.searchParams.has("_rsc"));
    return r.method !== "GET" || r.hasBody || !(asset || prefetch);
  });
  expect(suspicious, "requests while importing").toEqual([]);
  expect(requests.filter((r) => r.url.includes(MARKER) || r.url.includes(fileName))).toEqual([]);

  // The list is saved on this device under its own key; nothing else in browser storage changed, and no cookie has it.
  const storageAfter = await browserStorage(page);
  expect(storageBefore.local[LIST_KEY]).toBeUndefined();
  const { [LIST_KEY]: saved, ...otherLocal } = storageAfter.local;
  expect(otherLocal).toEqual(storageBefore.local);
  expect(storageAfter.session).toEqual(storageBefore.session);
  const record = JSON.parse(saved ?? "null") as { imported_on: string; rows: unknown[] } | null;
  expect(record?.imported_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(record?.rows).toHaveLength(100);
  expect(Object.keys(record ?? {}).sort()).toEqual(["imported_on", "rows"]);
  expect(JSON.stringify(otherLocal) + JSON.stringify(storageAfter.session)).not.toContain(MARKER);
  expect(JSON.stringify(await page.context().cookies())).not.toContain(MARKER);

  // The page says where the list is kept, and links to the two reports.
  await expect(result.getByText(/saved only in this browser on this device/)).toBeVisible();
  await expect(result.getByRole("link", { name: "Plan support (What-if)", exact: true })).toHaveAttribute("href", "/organizer?source=imported");
  await expect(result.getByRole("link", { name: "See barrier summary", exact: true })).toHaveAttribute(
    "href",
    "/organizer/barriers?source=imported",
  );

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("the saved list is still there after a reload, and Remove this list deletes it from the browser", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await openImportPage(page);

  await chooseFile(page, "roster-12.csv", rosterOf(12));
  const result = resultRegion(page);
  await expect(result.getByRole("heading", { name: "Your imported list — it stays in this browser and is never uploaded." })).toBeVisible();
  expect(await storedList(page)).not.toBeNull();

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(result.getByRole("heading", { name: "Your saved list" })).toBeVisible();
  await expect(result.getByText("Students in the list: 12", { exact: true })).toBeVisible();
  await expect(result.getByText(/^Imported on \d{4}-\d{2}-\d{2}$/)).toBeVisible();
  await expect(result.getByRole("table", { name: "Empty cells by column (unknown values)" })).toBeVisible();

  await result.getByRole("button", { name: "Remove this list" }).click();
  const removed = result.getByRole("heading", { name: "List removed" });
  await expect(removed).toBeVisible();
  await expect(removed).toBeFocused();
  await expect(result.getByText("The list was removed from this browser.", { exact: true })).toBeVisible();
  expect(await storedList(page)).toBeNull();

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(result.getByText("No list imported yet.", { exact: true })).toBeVisible();
  expect(await storedList(page)).toBeNull();

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("an 8-student list: every count on the barrier summary for the imported list is 0 or fewer than 10", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await importAndOpenWhatIf(page, 8);

  // Step 1 settings are kept in memory only; client-side navigation to the barrier summary keeps them.
  await describeProgram(page, "none");
  await page.getByLabel("Budget (US dollars)", { exact: true }).fill("0");
  await page.getByRole("link", { name: "Barrier summary for your imported list", exact: true }).click();
  await expect(page).toHaveURL(/\/organizer\/barriers\?source=imported$/);
  await expect(page.getByRole("heading", { level: 1, name: "Barrier summary for your imported list" })).toBeVisible();
  // The imported list is never called Sample, not even in the tab title.
  await expect(page).toHaveTitle("Barrier summary · Opportunity Compass");

  // The counts appear after a short "Computing…" status.
  const counts = page.getByRole("region", { name: "Counts for your imported list" });
  await expect(counts).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Computing…" })).toHaveCount(0);
  await expect(
    counts.getByText('This list has fewer than 10 students, so every count shows 0 or "fewer than 10". Only the size of the list is exact.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(counts.getByText("fewer than 10", { exact: true }).first()).toBeVisible();

  // The size of the list is exact; "Reachable now" is a band like every other count.
  await expect(counts.getByText(/^Students in the list: 8\. /)).toBeVisible();
  await expect(counts.getByText(/^Reachable now \(pairs\): (0|fewer than 10)$/)).toBeVisible();

  // Every count cell is "0" or "fewer than 10", including "Reachable now" in the summary table.
  await expect(counts.getByRole("rowheader", { name: /^Reachable now/ })).toHaveCount(1);
  const texts = await counts.locator("tbody td").allInnerTexts();
  expect(texts.length).toBeGreaterThan(30);
  for (const text of texts) {
    expect(text.trim(), "table cell is empty").not.toBe("");
    expect(text.replace(/fewer than 10/g, "").replace(/\b0\b/g, ""), `table cell: ${text}`).not.toMatch(/\d/);
  }
  // The banding rule is stated once on the page.
  await expect(page.getByText(/^Counts of students and of \(student, opportunity\) pairs are shown in bands of 10:/)).toHaveCount(1);
  // The imported list is never called sample here.
  expect(await counts.innerText()).not.toMatch(/sample data|sample student|sample scenario/i);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("a 50-student list with your own program and one support measure: step 2 shows the solver status and plan totals", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await importAndOpenWhatIf(page, 50);

  await describeProgram(page, "laptop");
  await page.getByRole("button", { name: "Add a support measure", exact: true }).click();
  const measure = page.getByRole("group", { name: "Support measure 1", exact: true });
  await measure.getByLabel("Type of support", { exact: true }).selectOption({ label: "Device loan" });
  await measure.getByLabel("Device lent", { exact: true }).selectOption("laptop");
  await measure.getByLabel("How many students it can serve", { exact: true }).fill("10");
  await measure.getByLabel("Cost per student (US dollars)", { exact: true }).fill("20");
  await page.getByLabel("Budget (US dollars)", { exact: true }).fill("1000");

  await page.getByRole("button", { name: "See results", exact: true }).click();
  await expect(page).toHaveURL(/[?&]step=2/);
  const results = page.getByRole("region", { name: "Step 2 · Results" });
  // After a short "Computing…" status, the results appear and focus moves to their heading.
  await expect(results.getByRole("heading", { name: /^Simulated results/ })).toBeFocused();
  await expect(results.getByRole("status").filter({ hasText: "Computing…" })).toHaveCount(0);
  await expect(results.getByText(/^Solver status: .+ \((OPTIMAL|SEARCH_LIMIT_REACHED|INFEASIBLE|UNSUPPORTED_INPUT)\)$/)).toBeVisible();
  for (const label of ["Newly reachable G", "Lost L", "Net change N", "Reachable before (pairs)", "Reachable after the plan (pairs)", "Total cost"]) {
    await expect(results.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(results.getByRole("heading", { name: /^Independent verification: (Passed|Failed)$/ })).toBeVisible();
  await expect(results.getByText(/^Support measure 1: Device loan: students served (\d+–\d+|fewer than 10|0); subtotal \$/).or(results.getByText("The plan enables no support measures.", { exact: true }))).toBeVisible();
  const text = await results.innerText();
  expect(text).toMatch(/Reachable before \(pairs\)\s+\d+/);
  expect(text).not.toMatch(/sample/i);
  // No "back to the student side" bridge for an imported list.
  await expect(page.getByRole("region", { name: "Send approved support to the student side" })).toHaveCount(0);
  // The tab title does not call the imported list sample.
  expect(await page.title()).not.toMatch(/sample/i);

  // Step 3: the baseline comparison is computed only now, then shown with the assumptions for an imported list.
  await results.getByRole("button", { name: "Comparison and assumptions" }).click();
  await expect(page).toHaveURL(/[?&]step=3/);
  const step3 = page.getByRole("region", { name: "Step 3 · Comparison and assumptions" });
  const baselineTable = step3.getByRole("table", { name: "Baseline comparison" });
  await expect(baselineTable).toBeVisible();
  // Only the verifier's own numbers: no "Claimed reachable" column, since an approach's claim could reveal a small group.
  await expect(baselineTable.getByRole("columnheader", { name: "Verified reachable (pairs)", exact: true })).toBeVisible();
  await expect(baselineTable.getByRole("columnheader", { name: /claimed/i })).toHaveCount(0);
  await expect(step3.getByText(/It does not show how many pairs each approach claims it can reach/)).toBeVisible();
  await expect(step3.getByText(/^Students come from the anonymous list you imported\./)).toBeVisible();
  await expect(step3.getByText("The program you described has no deadline. Students can join at any time.", { exact: true })).toBeVisible();
  expect(await step3.innerText()).not.toMatch(/sample/i);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("overlapping gaps on a 40-student list: counts are bands of 10 on both reports, so no small group can be worked out", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await importAndOpenWhatIf(page, 40, rosterWithGaps());

  await describeProgram(page, "laptop");
  await page.getByRole("button", { name: "Add a support measure", exact: true }).click();
  const laptop = page.getByRole("group", { name: "Support measure 1", exact: true });
  await laptop.getByLabel("Type of support", { exact: true }).selectOption({ label: "Device loan" });
  await laptop.getByLabel("Device lent", { exact: true }).selectOption("laptop");
  await laptop.getByLabel("How many students it can serve", { exact: true }).fill("40");
  await laptop.getByLabel("Cost per student (US dollars)", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Add a support measure", exact: true }).click();
  const transport = page.getByRole("group", { name: "Support measure 2", exact: true });
  await transport.getByLabel("Type of support", { exact: true }).selectOption({ label: "Transport stipend" });
  await transport.getByLabel("How many students it can serve", { exact: true }).fill("40");
  await transport.getByLabel("Cost per student (US dollars)", { exact: true }).fill("50");
  await page.getByLabel("Budget (US dollars)", { exact: true }).fill("5000");

  // Barrier summary: Device 15 → 10–19, Transport 13 → 10–19, with a barrier 25 → 20–29. 15 + 13 − 25 = 3 cannot be worked out.
  await page.getByRole("link", { name: "Barrier summary for your imported list", exact: true }).click();
  await expect(page).toHaveURL(/\/organizer\/barriers\?source=imported$/);
  const counts = page.getByRole("region", { name: "Counts for your imported list" });
  await expect(counts).toBeVisible();
  await expect(counts.getByRole("row", { name: /^Device\b/ }).first()).toContainText("10–19");
  await expect(counts.getByRole("row", { name: /^Transport\b/ }).first()).toContainText("10–19");
  await expect(counts.getByText("Reachable now (pairs): 10–19", { exact: true })).toBeVisible();
  await expect(counts.getByText(/^Each change to the step 1 settings is a new query\./)).toBeVisible();
  const barrierText = withoutFixedNumbers(await counts.innerText());
  for (const n of [3, 12, 13, 15, 25]) expect(numbersIn(barrierText), `barrier summary has ${n}`).not.toContain(n);

  // What-if step 2: G is a band, N is only a comparison, students served are bands, money is a range.
  await page.getByRole("link", { name: "Back to the What-if on your imported list", exact: true }).click();
  await expect(page).toHaveURL(/\/organizer\?source=imported/);
  await page.getByRole("button", { name: "See results", exact: true }).click();
  const results = page.getByRole("region", { name: "Step 2 · Results" });
  await expect(results.getByRole("heading", { name: /^Simulated results/ })).toBeFocused();
  const text = await results.innerText();
  expect(text).toMatch(/Newly reachable G\s+20–29/);
  expect(text).toMatch(/Net change N\s+More gained than lost/);
  expect(text).toMatch(/Reachable before \(pairs\)\s+10–19/);
  await expect(results.getByText(/^Support measure 1: Device loan: students served 10–19; subtotal \$200–\$380/)).toBeVisible();
  for (const n of [3, 12, 13, 15, 25]) expect(numbersIn(withoutFixedNumbers(text)), `step 2 has ${n}`).not.toContain(n);

  // Step 3: the baseline table shows bands and ranges too.
  await results.getByRole("button", { name: "Comparison and assumptions" }).click();
  const step3 = page.getByRole("region", { name: "Step 3 · Comparison and assumptions" });
  const table = step3.getByRole("table", { name: "Baseline comparison" });
  await expect(table).toBeVisible();
  const tableText = await table.innerText();
  for (const n of [3, 12, 13, 15, 25]) expect(numbersIn(withoutFixedNumbers(tableText)), `baselines have ${n}`).not.toContain(n);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("opening the imported What-if directly shows the imported list, not the sample report first", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  const response = await page.goto("/organizer/barriers?source=imported");
  // Server-rendered as the imported view: the HTML from the server has no sample report, and no "(Sample)" title.
  const firstHtml = (await response?.text()) ?? "";
  expect(firstHtml).toContain("Barrier summary for your imported list");
  expect(firstHtml).not.toContain("Barrier summary (Sample)");
  expect(firstHtml).not.toContain('id="barriers-');
  await expect(page).toHaveTitle("Barrier summary · Opportunity Compass");
  await expect(page.getByRole("heading", { level: 1, name: "Barrier summary for your imported list" })).toBeVisible();
  await expect(page.getByText("No anonymous student list is saved in this browser yet.", { exact: true })).toBeVisible();
  const source = page.getByRole("navigation", { name: "Students to use" });
  await expect(source.getByRole("link", { name: "My imported list" })).toHaveAttribute("aria-current", "page");

  // Switching to the sample scenarios brings back the sample report, server-rendered as before.
  await source.getByRole("link", { name: "Sample scenarios" }).click();
  await expect(page).toHaveURL(/\/organizer\/barriers$/);
  await expect(page.getByRole("heading", { level: 1, name: "Barrier summary (Sample)" })).toBeVisible();
  await expect(page).toHaveTitle("Barrier summary (Sample) · Opportunity Compass");

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("a file with a student_name column is rejected and none of its names appear on the page", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await openImportPage(page);

  const names = ["Zebulon Quixtar", "Marisol Fenwick-Odeh"];
  await chooseFile(page, "class-list.csv", `grade,student_name,country\r\n9,${names[0]},US\r\n10,${names[1]},CA\r\n`);

  const result = resultRegion(page);
  const heading = result.getByRole("heading", { name: "This file was not imported." });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(result.getByText('It has a column that could identify a student: "student_name" (column B).', { exact: true })).toBeVisible();

  const html = await page.content();
  for (const name of names) {
    for (const part of name.split(" ")) expect(html, `page contains "${part}"`).not.toContain(part);
  }

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("a file with bad cells lists each problem by its spreadsheet row number, and nothing is imported", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await openImportPage(page);

  const rows = [
    "9,13_17,US,CA,6,20,reliable,laptop,high_school_student", // row 2: fine
    "11th,13_17,US,CA,6,20,reliable,laptop,high_school_student", // row 3: grade
    "10,13_17,US,CA,6,20,bus,laptop,high_school_student", // row 4: transport
    "", // row 5: blank, skipped but still counted
    "12,18_plus,US,California,6,20,reliable,laptop,high_school_student", // row 6: state
  ];
  await chooseFile(page, "roster-with-problems.csv", `${HEADER}\r\n${rows.join("\r\n")}\r\n`);

  const result = resultRegion(page);
  const heading = result.getByRole("heading", { name: "This file was not imported." });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(
    result.getByText("Problems found: 3. Rows with a problem: 3. Fix them in your file and choose it again.", { exact: true }),
  ).toBeVisible();

  const table = result.getByRole("table", { name: "Problems to fix" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("rowheader")).toHaveText(["3", "4", "6"]);
  for (const column of ["grade", "transport", "state"]) {
    await expect(table.getByRole("cell", { name: column, exact: true })).toHaveCount(1);
  }
  await expect(
    table.getByRole("cell", {
      name: '"11th" is not a whole number from 1 to 17. Use 11 for 11th grade, or leave the cell empty if you don\'t know.',
      exact: true,
    }),
  ).toBeVisible();
  await expect(table.getByRole("cell", { name: '"California" is not a two-letter US state code. Use CA.', exact: true })).toBeVisible();
  await expect(result.getByRole("button", { name: "Remove this list" })).toHaveCount(0);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("the empty template downloads as a CSV with the header row only", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await openImportPage(page);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the empty template (.csv)", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("opportunity-compass-roster-template.csv");
  const path = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(path);
  expect(readFileSync(path, "utf8")).toBe(`${HEADER}\r\n`);
  await expect(page.getByText("Download started: opportunity-compass-roster-template.csv", { exact: true })).toBeVisible();

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("after a successful import the file chooser collapses to one line; Replace file reopens it, and an error keeps it open", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await openImportPage(page);
  const chooser = page.getByLabel("CSV file, one row per student", { exact: true });
  await expect(chooser).toBeVisible();

  await chooseFile(page, "roster-12.csv", rosterOf(12));
  const result = resultRegion(page);
  await expect(result.getByRole("heading", { name: "Your imported list — it stays in this browser and is never uploaded." })).toBeFocused();
  // Collapsed: one summary line and a "Replace file" button instead of the chooser.
  await expect(chooser).toHaveCount(0);
  await expect(page.getByText(/^List loaded · Students: 12 · Imported on \d{4}-\d{2}-\d{2}$/)).toBeVisible();
  // The next steps come first in the result, the barrier summary as the main button.
  await expect(result.getByRole("link", { name: "See barrier summary", exact: true })).toHaveClass(/rpg-button--primary/);
  await expect(result.getByRole("link", { name: "Plan support (What-if)", exact: true })).toBeVisible();

  // Still collapsed after a reload (the saved list is the current list).
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/^List loaded · Students: 12 · /)).toBeVisible();
  await expect(chooser).toHaveCount(0);

  // Replace file reopens the chooser and moves focus to it.
  await page.getByRole("button", { name: "Replace file", exact: true }).click();
  await expect(chooser).toBeFocused();
  // A file with a problem: the chooser stays open, the error heading is focused, and the saved list is unchanged.
  await chooseFile(page, "broken.csv", "student_name,grade\nAda,10\n");
  await expect(result.getByRole("heading", { level: 3 })).toBeFocused();
  await expect(result.getByText(/^Your saved list, imported on \d{4}-\d{2}-\d{2}, was not changed\.$/)).toBeVisible();
  await expect(chooser).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace file", exact: true })).toHaveCount(0);

  // A good file collapses it again.
  await chooseFile(page, "roster-20.csv", rosterOf(20));
  await expect(page.getByText(/^List loaded · Students: 20 · /)).toBeVisible();
  await expect(chooser).toHaveCount(0);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("imported What-if step bar: steps not reached are plain text, the title follows the step, and ?step=2 with incomplete settings lands on step 1", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  await importAndOpenWhatIf(page, 12);
  const steps = page.getByRole("navigation", { name: "What-if steps" });
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  await expect(steps.getByRole("button")).toHaveCount(1);
  await expect(steps.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-current", "step");
  await expect(steps.getByText("Results")).toBeVisible();
  await expect(steps.getByText("(Not started)")).toHaveCount(2);
  await expect(page).toHaveTitle("Step 1 of 3: Settings – Organizer – Opportunity Compass");

  // Settings are in memory only, so opening ?step=2 directly starts with incomplete settings: back to step 1, problems shown.
  await page.goto("/organizer?source=imported&step=2");
  await expect(page.getByRole("heading", { name: "Step 1 · Settings" })).toBeFocused();
  await expect(page).not.toHaveURL(/step=2/);
  await expect(page.getByRole("status").filter({ hasText: "Some settings are missing or not valid, so nothing is computed yet." })).toContainText(/Problems to fix: \d+\./);
  await expect(steps.getByRole("button")).toHaveCount(1);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

/**
 * C3: /organizer/blind-spots. Without a saved list it shows the catalog part only (with a link to the import page);
 * while the catalog has fewer than 40 counted opportunities it says there is not enough data and points to no possible gap.
 * After a 50-student list is imported, the page shows the list summary and lists the places with at least 10 students,
 * with no number of students for any place. At 390px wide (the phone width the other layout checks use) the page does
 * not scroll sideways.
 */
test("opportunity blind spots: says when there is not enough data, and lists places without student counts once a list is imported", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  // The real catalog (no sample opportunities). Fewer than 40 of them can never be enough data.
  const catalog = JSON.parse(readFileSync(`${__dirname}/../data/opportunities.json`, "utf8")) as { is_sample?: boolean }[];
  const realCount = catalog.filter((o) => o.is_sample !== true).length;
  const notEnough = "Not enough data to point to possible gaps";
  /** Waits until the page has read this browser's data and finished the short "Computing…" status. */
  const settled = async () => {
    await expect(page.getByText(/^Checking this browser's local data/)).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Computing…" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "Counts in the catalog", exact: true })).toBeVisible();
  };

  await page.goto("/organizer/blind-spots");
  await expect(page).toHaveTitle("Opportunity blind spots · Opportunity Compass");
  await expect(page.getByRole("heading", { level: 1, name: "Opportunity blind spots", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Organizer", exact: true })).toHaveAttribute("href", "/organizer");
  await settled();
  await expect(page.getByText("No anonymous student list is saved in this browser yet.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import an anonymous student list", exact: true })).toHaveAttribute("href", "/organizer/import");
  if (realCount < 40) {
    await expect(page.getByRole("heading", { level: 2, name: notEnough, exact: true })).toBeVisible();
    // The verdict says what it is based on: how many count, and how many are needed.
    await expect(
      page.getByText(/^Opportunities counted: \d+\. Each one was checked on its official website\. At least 40 are needed before this page points to possible gaps\.$/),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Places worth a closer look" })).toHaveCount(0);
  } else {
    await expect(
      page
        .getByRole("heading", { level: 2, name: notEnough, exact: true })
        .or(page.getByRole("heading", { level: 2, name: "Places worth a closer look", exact: true })),
    ).toBeVisible();
  }
  // The counts are still shown, as they are.
  await expect(page.getByRole("table", { name: "Counted opportunities by format" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Counted opportunities by category and format" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Your list by place" })).toHaveCount(0);
  expect(await page.getByRole("main").innerText()).not.toMatch(/sample|simulat/i);

  // Import a 50-student list (all in CA) and follow the link from the import result.
  await openImportPage(page);
  await chooseFile(page, "roster-50.csv", rosterOf(50));
  const result = resultRegion(page);
  await expect(result.getByRole("heading", { name: "Your imported list — it stays in this browser and is never uploaded." })).toBeVisible();
  await result.getByRole("link", { name: "Opportunity blind spots compared with this list", exact: true }).click();
  await expect(page).toHaveURL(/\/organizer\/blind-spots$/);
  await expect(page.getByRole("heading", { level: 1, name: "Opportunity blind spots", exact: true })).toBeVisible();
  await settled();
  // The whole list's size is shown once, in the list summary.
  await expect(page.getByText(/^Imported on \d{4}-\d{2}-\d{2}\. Students in the list: 50\.$/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Your list by place", exact: true })).toBeVisible();
  await expect(page.getByText("Only places with at least 10 of your students are listed below. The number of students in each place is not shown.", { exact: true })).toBeVisible();
  // The place table has no column of student numbers.
  const byPlace = page.getByRole("table", { name: "Places in your list, next to the catalog" });
  await expect(byPlace).toBeVisible();
  await expect(byPlace.getByRole("columnheader")).toHaveText([
    "Place",
    "In person in the catalog",
    "Hybrid in the catalog",
    "Format not known in the catalog",
    "What this page does",
  ]);
  const ca = byPlace.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "CA (US)", exact: true }) });
  await expect(ca).toHaveCount(1);
  await expect(ca.getByRole("cell")).toHaveCount(4);
  expect(await ca.innerText()).not.toMatch(/\b50\b/);
  // No hidden cells on this page, so no "Too few to show" rule either.
  await expect(page.getByText("Too few to show", { exact: true })).toHaveCount(0);

  // At phone width the page itself does not scroll sideways (wide tables scroll inside their own region).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

test("organizer cloud page without Supabase variables: says cloud saving is not set up and asks no Supabase host", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await watchCspViolations(page);
  const supabaseRequests: string[] = [];
  page.on("request", (r) => {
    if (/supabase/i.test(new URL(r.url()).hostname)) supabaseRequests.push(r.url());
  });

  await page.goto("/organizer/cloud");
  await expect(page.getByRole("heading", { level: 1, name: "Cloud summaries for organizers" })).toBeVisible();
  // Decide from the built page (as e2e/account.spec.ts does): a local .env.local with Supabase variables is compiled
  // into the build even when the test runner does not see it.
  const off = page.getByText("Cloud saving is not set up on this site, so everything stays in this browser.", { exact: true });
  const on = page.getByText(/^(Checking whether you are signed in…|Signing in with an organizer account)/);
  await expect(off.or(on).first()).toBeVisible();
  test.skip(await on.first().isVisible(), "This build has Supabase variables; this check is for the default build without them.");
  await expect(off).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the import page", exact: true })).toHaveAttribute("href", "/organizer/import");

  await page.waitForLoadState("networkidle");
  expect(supabaseRequests, "requests to a Supabase host").toEqual([]);
  expect(await cspViolations(page)).toEqual([]);
  expect(errors, "console errors").toEqual([]);
});

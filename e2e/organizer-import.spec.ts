import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { collectConsoleErrors, cspViolations, watchCspViolations } from "./helpers";

/**
 * C1: /organizer/import reads an anonymous student list in the browser only.
 * - a 100-row file imports within 2 seconds, with no request that could carry the file and nothing stored;
 * - a file with a student_name column is rejected and none of its names appear on the page;
 * - a file with bad cells lists the problems by spreadsheet row number;
 * - the empty template downloads as a CSV with the header row only;
 * - no console errors and no Content Security Policy violations throughout.
 * All files are built here from fixed, made-up values (no randomness).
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

test("a 100-row list imports in the browser within 2 seconds, with no request carrying it and nothing stored", async ({ page }) => {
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

  // Nothing from the file in browser storage or cookies.
  const storageAfter = await browserStorage(page);
  expect(storageAfter).toEqual(storageBefore);
  expect(JSON.stringify(storageAfter)).not.toContain(MARKER);
  expect(JSON.stringify(await page.context().cookies())).not.toContain(MARKER);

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

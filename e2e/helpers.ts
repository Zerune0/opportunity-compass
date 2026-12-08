import { expect, type Page } from "@playwright/test";

/** The demo pairing used by the main line (see lib/demo-maya-case.test.ts and app/map/SampleMapStart.tsx). */
export const DEMO_OPPORTUNITY_ID = "sample-climate-code-club-2027";
export const DEMO_OPPORTUNITY_TITLE = "Climate Code Club (sample)";

/** The four sample students in data/profiles.json, by the name their Passport button uses. */
export const SAMPLE_STUDENTS = ["Maya", "Leo", "Ana", "Noor"] as const;
export type SampleStudent = (typeof SAMPLE_STUDENTS)[number];

/** Same key format as lib/store.ts (`oc:v1:<name>`). */
export const storeKey = (name: string) => `oc:v1:${name}`;

/**
 * Loads a sample student through the Skill Passport's "Load Sample student X" button, the way a visitor would.
 * Expects a browser with no profile yet (a fresh Playwright context), so no overwrite confirmation appears.
 */
export async function loadSampleStudent(page: Page, name: SampleStudent): Promise<void> {
  await page.goto("/passport");
  await page.getByRole("button", { name: `Load Sample student ${name}` }).click();
  const current = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Current profile" }) });
  await expect(current.getByText(`Sample student ${name}`)).toBeVisible();
}

/** Real opportunities from data/opportunities.json plus the sample one used by the demo. */
export const QUEST_IDS = [DEMO_OPPORTUNITY_ID, "mlh-open-source-week-2026", "noaa-hollings-scholarship-2027", "doe-suli-summer-2027"];

/** Every page the layout and accessibility checks visit (e2e/layout.spec.ts, e2e/accessibility.spec.ts). */
export const ROUTES = [
  "/",
  "/about",
  "/guide",
  "/quests",
  "/quests/archive",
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
  "/organizer/blind-spots",
  "/organizer/cloud",
  "/connect",
  "/connect/create",
  "/connect/talent",
  // Connect cloud pages (C5 part 2): closed unless NEXT_PUBLIC_CONNECT_CLOUD=1, so in CI they show "Connect is not available yet".
  "/connect/cloud",
  "/connect/cloud/publisher",
  "/connect/cloud/talent",
  "/connect/cloud/quests",
  "/connect/cloud/sharing",
  "/connect/cloud/review",
  "/data",
  "/account",
  "/legal/terms",
  "/legal/privacy",
];

/** Waits until client components have read this browser's data (they read localStorage after mount). */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  // The same notice in each language (import.saved.checking, organizer bridge and Connect pages share it).
  await expect(page.getByText(/^(Checking this browser's local data|正在检查此浏览器的本地数据|Comprobando los datos locales de este navegador)/)).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Console errors and uncaught page errors seen on a page, for "no console errors" checks. */
export function collectConsoleErrors(page: Page, options?: { ignore?: RegExp[] }): string[] {
  const errors: string[] = [];
  const ignored = (text: string) => (options?.ignore ?? []).some((re) => re.test(text));
  page.on("console", (msg) => {
    if (msg.type() !== "error" && !/Content Security Policy|Refused to /i.test(msg.text())) return;
    if (!ignored(msg.text())) errors.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    if (!ignored(err.message)) errors.push(`pageerror: ${err.message}`);
  });
  return errors;
}

/**
 * Records CSP violations reported by the browser itself (`securitypolicyviolation` events), in addition to the console
 * messages above. Read them with `cspViolations(page)`.
 */
export async function watchCspViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __cspViolations?: string[] };
    w.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__cspViolations!.push(`${e.violatedDirective} blocked ${e.blockedURI || "inline"}`);
    });
  });
}

export async function cspViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []);
}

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

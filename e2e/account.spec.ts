import { expect, test } from "@playwright/test";

/**
 * Accounts and cloud sync need a real Supabase project and a real email inbox, so they are not driven end to end here
 * (we never test against real services). The sync logic is covered by the unit tests in lib/sync/sync.test.ts and
 * lib/sync/client.test.ts. This only checks the default build: with no NEXT_PUBLIC_SUPABASE_* variables set, the
 * account page says accounts are off and everything keeps working from this browser.
 */
test("account page without Supabase variables says accounts are not switched on", async ({ page }) => {
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  // Decide from the built page, not the test process's environment: a local .env.local with Supabase variables is
  // compiled into the build even when the test runner does not see it.
  const off = page.getByRole("heading", { name: "Accounts are not switched on yet" });
  const on = page.getByRole("heading", { name: /Sign in or create an account|Signed in/ });
  await expect(off.or(on).first()).toBeVisible();
  test.skip(await on.first().isVisible(), "This build has Supabase variables; this check is for the default build without them.");
  await expect(off).toBeVisible();
  await expect(page.getByRole("link", { name: "export a backup file in Your data" })).toHaveAttribute("href", "/data");
});

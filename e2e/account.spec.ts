import { expect, test } from "@playwright/test";

/**
 * Accounts and cloud sync need a real Supabase project and a real email inbox, so they are not driven end to end here
 * (we never test against real services). The sync logic is covered by the unit tests in lib/sync/sync.test.ts and
 * lib/sync/client.test.ts. This only checks the default build: with no NEXT_PUBLIC_SUPABASE_* variables set, the
 * account page says accounts are off and everything keeps working from this browser.
 */
test("account page without Supabase variables says accounts are not switched on", async ({ page }) => {
  test.skip(
    !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    "Supabase variables are set for this build; this check is for the default build without them.",
  );
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Accounts are not switched on yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "export a backup file in Your data" })).toHaveAttribute("href", "/data");
});

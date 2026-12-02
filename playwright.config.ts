import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (launch task L5). They run against the production build, not `next dev`.
 *
 * - Default run (`npm run e2e`): builds into `.next`, starts `next start` on port 3958 and runs every project except
 *   `production-mode`.
 * - Production mode (`npm run e2e:production-mode`): sets E2E_PRODUCTION_MODE=1, which builds with
 *   NEXT_PUBLIC_DEMO_MODE=0 into its own directory (`.next-production-mode`, via NEXT_DIST_DIR) and runs only the
 *   `production-mode` project (production-mode.spec.ts, plus accessibility.spec.ts, which switches to its production-mode
 *   page list). NEXT_PUBLIC_* values are baked in at build time, so this needs its own build.
 *
 * Port 3958 only: 3000 and 3947 are used by other local sessions.
 */
const PORT = 3958;
const baseURL = `http://localhost:${PORT}`;
const CI = !!process.env.CI;
const productionMode = process.env.E2E_PRODUCTION_MODE === "1";

const buildAndStart = productionMode
  ? `NEXT_DIST_DIR=.next-production-mode NEXT_PUBLIC_DEMO_MODE=0 npm run build && NEXT_DIST_DIR=.next-production-mode NEXT_PUBLIC_DEMO_MODE=0 npx next start -p ${PORT}`
  : `npm run build && npx next start -p ${PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    // Fixed clock-independent locale so dates and numbers render the same everywhere.
    locale: "en-US",
    timezoneId: "America/New_York",
  },
  projects: productionMode
    ? [{ name: "production-mode", testMatch: /(production-mode|accessibility)\.spec\.ts/, use: { ...devices["Desktop Chrome"] } }]
    : [{ name: "chromium", testIgnore: /production-mode\.spec\.ts/, use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: buildAndStart,
    url: baseURL,
    reuseExistingServer: !CI && process.env.E2E_REUSE_SERVER === "1",
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});

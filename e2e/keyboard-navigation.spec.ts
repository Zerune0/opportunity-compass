import { expect, test } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID } from "./helpers";

test("keyboard navigation opens map steps and switches Quest Details tabs", async ({ page }) => {
  await page.goto("/map");
  const sample = page.getByRole("button", { name: "Load Sample student Maya and show the map" });
  await sample.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/map\\?opp=${DEMO_OPPORTUNITY_ID}$`));

  const map = page.locator(".route-map-grid");
  // Start and destination are labels, not tab stops: the first step is the one step button in the tab order.
  await expect(map.locator('[data-map-id="map-start"]')).not.toHaveAttribute("tabindex");
  await expect(map.locator('[data-map-id="map-end"]')).not.toHaveAttribute("tabindex");
  await expect(map.locator('[tabindex="0"]')).toHaveCount(1);
  const firstStep = map.getByRole("button", { name: /Finish an intro Python exercise set/ });
  await expect(firstStep).toHaveAttribute("tabindex", "0");
  await firstStep.focus();
  await page.keyboard.press("ArrowDown");
  await expect(firstStep).not.toBeFocused();
  await expect(map.locator('[tabindex="0"]')).toBeFocused();
  await page.keyboard.press("Home");
  await expect(firstStep).toBeFocused();
  await page.keyboard.press("Enter");
  const stepDetails = page.locator(".map-next-step");
  await expect(stepDetails.getByRole("heading", { name: "Finish an intro Python exercise set" })).toBeVisible();
  await expect(stepDetails.getByRole("heading", { level: 2 })).toBeFocused();

  const details = page.getByRole("link", { name: "Details and Quest Journal" });
  await details.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/quests/${DEMO_OPPORTUNITY_ID}$`));

  const eligibility = page.getByRole("tab", { name: /Eligibility & reach/ });
  const fit = page.getByRole("tab", { name: /Fit & gaps/ });
  await eligibility.focus();
  await page.keyboard.press("ArrowRight");
  await expect(fit).toBeFocused();
  await expect(fit).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: /Fit & gaps/ })).toBeVisible();

  const journalPanel = page.getByRole("region", { name: "Quest Journal" });
  const addToJournal = journalPanel.getByRole("button", { name: "Add to my Quest Journal" });
  await addToJournal.focus();
  await page.keyboard.press("Enter");
  await expect(journalPanel.getByText("In your Quest Journal")).toBeVisible();
  const openJournal = journalPanel.getByRole("link", { name: "Open Quest Journal" });
  await openJournal.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/journal$/);
  await page.getByRole("tab", { name: /^Applications/ }).focus();
  await page.keyboard.press("Enter");
  // Each status line keeps its buttons behind a "Record" disclosure; open the application one with the keyboard first.
  const recordApplication = page.locator("summary").filter({ hasText: "Your application" }).first();
  await recordApplication.focus();
  await page.keyboard.press("Enter");
  const submitted = page.getByRole("button", { name: "Record: I submitted" });
  await submitted.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Submitted on/)).toBeVisible();

  const passport = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Passport" });
  await passport.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/passport$/);
  await page.getByRole("tab", { name: /^Evidence/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Add evidence", exact: true }).focus();
  await page.keyboard.press("Enter");
  const evidence = page.getByRole("dialog", { name: "Add evidence" });
  const title = evidence.getByLabel("Title");
  await title.focus();
  await page.keyboard.type("Keyboard route evidence");
  const save = evidence.getByRole("button", { name: "Save evidence" });
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Saved evidence" }).getByRole("heading", { name: "Keyboard route evidence" })).toBeVisible();
});

test("official application link is keyboard-focusable on a real opportunity", async ({ page }) => {
  await page.goto("/quests/doe-suli-summer-2027");
  const official = page.getByRole("link", { name: /Apply on the official site|Check official site for future cycles/ });
  await official.focus();
  await expect(official).toBeFocused();
  await expect(official).toHaveAttribute("href", /^https:\/\//);
});

test("reduced-motion preference removes heading and map motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/map");
  const title = page.locator(".arcade-heading h1");
  const motionStyle = () => title.evaluate(el => {
    const style = getComputedStyle(el, "::after");
    return { name: style.animationName, timing: style.animationTimingFunction, duration: style.animationDuration };
  });
  await expect.poll(motionStyle).toEqual({ name: "rpg-blink", timing: "steps(1)", duration: "1.1s" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  expect(await page.locator(".arcade-heading h1").evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");

  await page.getByRole("button", { name: "Load Sample student Maya and show the map" }).click();
  const mapNode = page.locator(".rpg-map-node").first();
  await expect(mapNode).toBeVisible();
  const motion = await mapNode.evaluate((el) => {
    const style = getComputedStyle(el);
    return { animation: style.animationName, transition: style.transitionDuration };
  });
  expect(motion.animation).toBe("none");
  expect(Number.parseFloat(motion.transition)).toBeLessThanOrEqual(0.00001);
});

import { expect, test } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, DEMO_OPPORTUNITY_TITLE, collectConsoleErrors } from "./helpers";

/**
 * The demo main line (app/map/DEMO-STORYBOARD.md), as one visitor in one fresh browser:
 * Map one-click sample → Quest Details tabs → Quest Journal → Passport evidence → Map shows the change →
 * Organizer settings / results / compare and apply → Quest Details shows the simulated support.
 * Only visible outcomes are asserted. All data here is Sample / Simulated.
 */
test.describe.configure({ mode: "serial" });

test("demo main line: sample map → details → journal → evidence → map → organizer → support in effect", async ({ page }) => {
  const errors = collectConsoleErrors(page);

  await test.step("Map: one-click sample loads Maya and opens the sample map", async () => {
    await page.goto("/map");
    await page.getByRole("button", { name: "Load Sample student Maya and show the map" }).click();
    await expect(page).toHaveURL(new RegExp(`/map\\?opp=${DEMO_OPPORTUNITY_ID}$`));
    await expect(page.getByRole("heading", { name: `Main Quest: ${DEMO_OPPORTUNITY_TITLE}` })).toBeVisible();
    await expect(page.getByText("Sample data")).toBeVisible();
    // The one-click sample lands on the map heading with a page title naming the opportunity.
    await expect(page.getByRole("heading", { level: 1, name: "Adventure Map" })).toBeFocused();
    await expect(page).toHaveTitle(`Map: ${DEMO_OPPORTUNITY_TITLE} – Opportunity Compass`);
    const routes = page.getByRole("region", { name: "Preparation routes" });
    // One route at a time: the route tabs choose which one the map and the steps show.
    const routeTabs = routes.getByRole("tablist", { name: "Choose a route" });
    await expect(routeTabs.getByRole("tab", { name: /Learning first/ })).toHaveAttribute("aria-selected", "true");
    await expect(routeTabs.getByRole("tab", { name: /Practice first/ })).toBeVisible();
    await expect(routes.getByRole("heading", { name: "Learning first", exact: true })).toBeVisible();
    // Before any new evidence, the notebook step is still to do.
    const notebook = routes.locator(".rpg-steps article").filter({
      has: page.getByRole("heading", { name: "Explore one public climate dataset in a short notebook" }),
    });
    await expect(notebook).toBeVisible();
    await expect(notebook.getByText(/Skipped/)).toHaveCount(0);
  });

  await test.step("Quest Details: three tabs, kept in ?tab=", async () => {
    await page.getByRole("link", { name: "Details and Quest Journal" }).click();
    await expect(page).toHaveURL(new RegExp(`/quests/${DEMO_OPPORTUNITY_ID}$`));
    await expect(page.getByRole("heading", { level: 1, name: DEMO_OPPORTUNITY_TITLE })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "Opportunity details" }).getByRole("tab");
    await expect(tabs).toHaveCount(3);

    const eligibility = page.getByRole("tab", { name: /Eligibility & reach/ });
    const fit = page.getByRole("tab", { name: /Fit & gaps/ });
    const ask = page.getByRole("tab", { name: /Ask the organizer/ });
    await expect(eligibility).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: /Eligibility & reach/ })).toContainText("Requirements satisfied");
    await expect(page.getByRole("tabpanel", { name: /Eligibility & reach/ })).toContainText("Reachable does not mean admitted");

    await fit.click();
    await expect(fit).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/[?&]tab=/);
    await expect(page.getByRole("tabpanel", { name: /Fit & gaps/ })).toBeVisible();

    await ask.click();
    await expect(ask).toHaveAttribute("aria-selected", "true");
    const askUrl = page.url();
    await expect(page.getByRole("tabpanel", { name: /Ask the organizer/ })).toBeVisible();

    // The tab survives a reload (?tab= is read on load).
    await page.goto(askUrl);
    await expect(page.getByRole("tab", { name: /Ask the organizer/ })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: /Eligibility & reach/ }).click();
    await expect(page).not.toHaveURL(/[?&]tab=/);
  });

  await test.step("Quest Journal: add the opportunity", async () => {
    const journal = page.getByRole("region", { name: "Quest Journal" });
    await journal.getByRole("button", { name: "Add to my Quest Journal" }).click();
    await expect(journal.getByText("In your Quest Journal")).toBeVisible();
    await journal.getByRole("link", { name: "Open Quest Journal" }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.getByRole("main")).toContainText(DEMO_OPPORTUNITY_TITLE);
  });

  await test.step("My results: only recorded feedback appears, and sample data stays separate", async () => {
    const tabs = page.getByRole("tablist", { name: "Journal sections" });
    const resultsTab = tabs.getByRole("tab", { name: /Results and history/ });
    await resultsTab.click();
    const outcomes = page.locator("#journal-outcomes");
    await expect(outcomes.getByRole("heading", { name: "My results" })).toBeVisible();
    const discoveries = outcomes.getByText("Discoveries recorded by you").locator("..");
    await expect(discoveries).toContainText("0 self-reported · 0 sample or simulated");
    // This build has no Supabase variables: sharing is not offered and there is no sign-in link.
    await expect(outcomes).toContainText("Sharing is not available on this site yet.");
    await expect(outcomes.getByRole("link", { name: "Sign in to share" })).toHaveCount(0);

    await tabs.getByRole("tab", { name: /Applications/ }).click();
    await page.getByText("Optional: your own feedback").click();
    await page.getByLabel("Did you find this opportunity through this app (one you did not know before)?").selectOption("yes");
    await page.getByRole("button", { name: "Save feedback" }).click();
    await resultsTab.click();
    await expect(discoveries).toContainText("0 self-reported · 1 sample or simulated");
  });

  await test.step("Skill Passport: add an evidence item linked to a preparation step", async () => {
    await page.goto(`/passport?opp=${DEMO_OPPORTUNITY_ID}`);
    await page.getByRole("tab", { name: /^Evidence/ }).click();
    await page.getByRole("button", { name: "Add evidence", exact: true }).click();
    const form = page.getByRole("dialog", { name: "Add evidence" });
    await form.getByLabel("Title").fill("Climate data notebook (e2e sample)");
    await form.getByLabel("Skills, separated by commas").fill("python, data_analysis");
    await form.getByRole("checkbox", { name: "Explore one public climate dataset in a short notebook" }).check();
    await form.getByRole("button", { name: "Save evidence" }).click();
    const saved = page.getByRole("region", { name: "Saved evidence" });
    await expect(saved.getByRole("heading", { name: "Climate data notebook (e2e sample)" })).toBeVisible();
  });

  await test.step("Map: the step covered by the new evidence is skipped, and the replay explains the change", async () => {
    await page.getByRole("link", { name: "Return to Adventure Map" }).click();
    await expect(page).toHaveURL(new RegExp(`/map\\?opp=${DEMO_OPPORTUNITY_ID}$`));
    const routes = page.getByRole("region", { name: "Preparation routes" });
    const notebook = routes.locator(".rpg-steps article").filter({
      has: page.getByRole("heading", { name: "Explore one public climate dataset in a short notebook" }),
    });
    await expect(notebook.getByText(/Skipped/)).toBeVisible();
    await expect(notebook).toContainText('Already covered by "Climate data notebook (e2e sample)"');
    const replay = page.getByRole("region", { name: "Recommendation replay" });
    await expect(replay).not.toContainText("This is your first plan for this opportunity");
    await expect(replay).toContainText("Climate data notebook (e2e sample)");
  });

  await test.step("Quest Journal: steps the map skips are not current tasks, and show as covered", async () => {
    await page.goto("/journal");
    // The redesigned Overview lists the current tasks under "Next action".
    const current = page.locator("section").filter({ has: page.getByRole("heading", { name: "Next action" }) });
    await expect(current).toContainText("Write a short statement of interest");
    // Same skips as the map: the notebook (new evidence) and the Python set (Maya's course) are done with evidence.
    await expect(current).not.toContainText("Explore one public climate dataset in a short notebook");
    await expect(current).not.toContainText("Finish an intro Python exercise set");
    await page.getByRole("tablist", { name: "Journal sections" }).getByRole("tab", { name: /Applications/ }).click();
    const notebookTask = page.getByRole("article").getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: /Explore one public climate dataset/ }) });
    await expect(notebookTask).toContainText("Covered by your evidence");
    await expect(notebookTask).toContainText('Already covered by "Climate data notebook (e2e sample)"');
  });

  await test.step("Organizer step 1 · Settings: choose the scenario that includes the loaded sample student", async () => {
    await page.goto("/organizer");
    await expect(page.getByText("Simulated results. They do not represent real-world impact.")).toBeVisible();
    await page
      .getByLabel("Demo scenario (Sample)")
      .selectOption({ label: "Sample / simulated scenario: laptop loans and transport support for an in-person opportunity" });
    await expect(page.getByRole("region", { name: "Step 1 · Settings" })).toBeVisible();
  });

  await test.step("Organizer step 2 · Results: an optimal plan that passes independent verification", async () => {
    await page.getByRole("button", { name: "See results" }).click();
    await expect(page).toHaveURL(/[?&]step=2/);
    const results = page.getByRole("region", { name: "Step 2 · Results" });
    await expect(results).toContainText("Solver status: Optimal plan found");
    await expect(results.getByRole("heading", { name: "Independent verification: Passed" })).toBeVisible();
  });

  await test.step("Organizer step 3 · Compare and apply: write the simulated support back to the student side", async () => {
    await page.getByRole("region", { name: "Step 2 · Results" }).getByRole("button", { name: "Compare and apply" }).click();
    await expect(page).toHaveURL(/[?&]step=3/);
    const step3 = page.getByRole("region", { name: "Step 3 · Compare and apply" });
    await expect(step3.getByRole("table")).toBeVisible();
    const bridge = page.getByRole("region", { name: "Send approved support to the student side" });
    await expect(bridge).toContainText("The loaded sample profile is in this plan's allocation.");
    await bridge.getByRole("button", { name: "Write simulated support for the loaded sample profile" }).click();
    await expect(bridge.getByRole("status")).toContainText("Wrote 1 simulated grant in this browser.");
    await bridge.getByRole("link", { name: /^Open Quest Details: / }).click();
  });

  await test.step("Quest Details: the simulated support is in effect for the same student", async () => {
    await expect(page).toHaveURL(/\/quests\/placeholder-inperson-event$/);
    await expect(page.getByText("Simulated support", { exact: true })).toBeVisible();
    const panel = page.getByRole("tabpanel", { name: /Eligibility & reach/ });
    await expect(panel).toContainText("1 barrier resolved by approved support");
    await expect(panel).toContainText("Support applied");
    await expect(panel).toContainText("Reachable does not mean admitted");
  });

  await test.step("Organizer: undo removes the simulated support again", async () => {
    // The scenario choice is not kept in the URL and is only offered on step 1, so choose it again there.
    await page.goto("/organizer");
    await page
      .getByLabel("Demo scenario (Sample)")
      .selectOption({ label: "Sample / simulated scenario: laptop loans and transport support for an in-person opportunity" });
    // Steps not reached yet are not clickable in the step bar: go through results.
    await page.getByRole("button", { name: "See results" }).click();
    await page.getByRole("region", { name: "Step 2 · Results" }).getByRole("button", { name: "Compare and apply" }).click();
    const bridge = page.getByRole("region", { name: "Send approved support to the student side" });
    await bridge.getByRole("button", { name: "Undo: remove the simulated support written from this scenario" }).click();
    await expect(bridge.getByRole("status")).toContainText("Removed 1 simulated grant.");
  });

  expect(errors, "console errors during the main line").toEqual([]);
});

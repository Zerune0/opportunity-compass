import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_OPPORTUNITY_ID, DEMO_OPPORTUNITY_TITLE, loadSampleStudent, settle, storeKey } from "./helpers";

type CatalogOpp = { id: string; title: string; organizer: string; summary: string; fields: string[]; category: string; is_sample?: boolean; deadline: string | null };
const realCatalog: CatalogOpp[] = (JSON.parse(readFileSync(join(__dirname, "..", "data", "opportunities.json"), "utf8")) as CatalogOpp[])
  .filter((o) => o.is_sample !== true);

/** The browser's local today, as the board computes it (same as e2e/production-mode.spec.ts). */
async function browserToday(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  });
}

/**
 * A real (non-sample) opportunity that is still on the Quest Board today (deadline null or not passed) and that a search
 * for its full title, inside its own category, finds alone (same text match as app/quests/board-discovery.ts). Picked at
 * run time so the test does not break when a hard-coded real deadline passes and the record moves to the archive.
 * Open-ended records (no deadline) come first, then the latest deadline; ties by id.
 */
function openRealOpportunity(today: string): CatalogOpp {
  const matches = (o: CatalogOpp, q: string) =>
    [o.title, o.organizer, o.summary, ...o.fields, ...o.fields.map((f) => f.replaceAll("_", " "))].some((t) => t.toLowerCase().includes(q));
  const candidates = realCatalog
    .filter((o) => o.deadline === null || o.deadline >= today)
    .filter((o) => realCatalog.filter((other) => other.category === o.category && matches(other, o.title.trim().toLowerCase())).length === 1)
    .sort((a, b) => (a.deadline ?? "9999-99-99") === (b.deadline ?? "9999-99-99") ? a.id.localeCompare(b.id) : (b.deadline ?? "9999-99-99").localeCompare(a.deadline ?? "9999-99-99"));
  expect(candidates.length, "data/opportunities.json has no open real opportunity to pick").toBeGreaterThan(0);
  return candidates[0];
}

test("desktop board opens a modal, returns focus when closed, and preserves filters through full details", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/quests");
  await settle(page);
  const target = openRealOpportunity(await browserToday(page));
  await page.getByRole("searchbox", { name: "Search opportunities" }).fill(target.title);
  const listing = page.locator(".quest-card__title a").filter({ hasText: target.title }).first();
  await expect(listing).toBeVisible();
  const title = await listing.innerText();
  await listing.click();
  await expect(page).toHaveURL(new RegExp(`/quests[?][^#]*preview=${target.id}`));
  const preview = page.getByRole("dialog", { name: title });
  await expect(preview.getByRole("heading", { name: title, exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(listing).toBeFocused();
  await expect(page).not.toHaveURL(/[?&]preview=/);
  await listing.click();
  await preview.getByRole("tab", { name: /Fit & gaps/ }).click();
  await expect(page).not.toHaveURL(/[?&]tab=/);
  await preview.getByRole("link", { name: "Open full details" }).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Back to Quest Board" }).click();
  await expect(page.getByRole("searchbox", { name: "Search opportunities" })).toHaveValue(target.title);
});

test("phone navigation keeps primary destinations visible and opens an opportunity overlay", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  await settle(page);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  for (const name of ["Quests", "Map", "Passport", "Journal"]) {
    await expect(navigation.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await navigation.getByText("More", { exact: true }).click();
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeHidden();
  const target = openRealOpportunity(await browserToday(page));
  await page.getByRole("searchbox").fill(target.title);
  await page.locator(".quest-card__title a").filter({ hasText: target.title }).first().click();
  await expect(page).toHaveURL(new RegExp(`/quests[?][^#]*preview=${target.id}`));
  const preview = page.getByRole("dialog", { name: target.title });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  await expect(preview).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("phone: the More menu closes on a click outside it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  await settle(page);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByText("More", { exact: true }).click();
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeHidden();
  // Keyboard: Shift+Tab out of the open menu closes it too.
  const summary = navigation.getByText("More", { exact: true });
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(navigation.getByRole("link", { name: "Organizer" })).toBeHidden();
  // The view hint and its "Go to …" link stay in the menu on phones (Journal).
  await page.goto("/journal");
  await settle(page);
  await navigation.getByText("More", { exact: true }).click();
  await expect(navigation.getByRole("link", { name: "Go to My quests" })).toBeVisible();
});

test("phone: keyboard focus is never hidden behind the fixed bottom navigation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  await settle(page);
  const navTop = await page.locator(".mobile-links").evaluate((element) => element.getBoundingClientRect().top);
  let checked = 0;
  for (let press = 0; press < 60; press++) {
    await page.keyboard.press("Tab");
    const box = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || active === document.body || active.closest(".mobile-links")) return null;
      const rect = active.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    });
    if (!box) continue;
    checked++;
    expect(box.bottom, `focused element ${press}`).toBeLessThanOrEqual(navTop + 1);
  }
  expect(checked).toBeGreaterThan(20);
});

test("home page has one copy of the sample demo steps", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  const main = page.getByRole("main");
  await expect(main.getByText("How the sample demo works")).toHaveCount(1);
  await expect(main.getByRole("link", { name: "Load a sample profile" })).toHaveCount(1);
  await expect(main.getByRole("link", { name: "Load a sample profile" })).toBeVisible();
});

// The auto-open on an error is a safety net that no UI path reaches today: every advanced field sits inside the
// collapsed section, and step 1 always mounts with valid settings (steps 2 and 3 need them). So this checks what the
// user can do: the section stays open while an error is fixed with the field focused (it used to fold away), the
// summary counts what is set, and only switched-on floors count.
test("organizer: Advanced settings stay open while an error is fixed with the field focused, and say how many are set", async ({ page }) => {
  await page.goto("/organizer");
  await settle(page);
  const advanced = page.locator("details.organizer-advanced");
  const summary = advanced.locator("summary");
  await expect(advanced).not.toHaveAttribute("open", "");
  await expect(summary).toHaveText("Advanced settings");
  await summary.click();
  const minGain = page.getByLabel("Minimum new coverage target (optional)");
  await minGain.fill("1.5");
  await expect(minGain).toHaveAttribute("aria-invalid", "true");
  await expect(advanced).toHaveAttribute("open", "");
  // Fixing the value while the field has focus must not fold the section away.
  await minGain.fill("2");
  await expect(minGain).not.toHaveAttribute("aria-invalid", "true");
  await expect(minGain).toBeFocused();
  await expect(advanced).toHaveAttribute("open", "");
  await expect(summary).toContainText("1 set");

  // A fairness floor switched on counts as set; a wrong ratio there is an error and keeps the section open too.
  const floor = advanced.getByRole("checkbox", { name: /^Set fairness floor: / }).first();
  await expect(floor).toBeVisible();
  await floor.check();
  await expect(summary).toContainText("2 set");
  const ratio = advanced.getByRole("spinbutton", { name: /^Minimum coverage ratio \(%\): / }).first();
  await ratio.fill("150");
  await expect(ratio).toHaveAttribute("aria-invalid", "true");
  await ratio.fill("50");
  await expect(ratio).not.toHaveAttribute("aria-invalid", "true");
  await expect(ratio).toBeFocused();
  await expect(advanced).toHaveAttribute("open", "");
  await floor.uncheck();
  await expect(summary).toContainText("1 set");
});

test("passport: closing Add evidence clears a form problem, so reopening starts clean", async ({ page }) => {
  await page.goto("/passport");
  await settle(page);
  await page.getByRole("tab", { name: /^Evidence/ }).click();
  const open = page.getByRole("button", { name: "Add evidence", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Add evidence" });
  await dialog.getByLabel("Title").fill("Problem evidence");
  // Passes the browser's URL check but is not HTTP(S), so the app rejects it.
  await dialog.getByLabel("Link").fill("ftp://example.org/file");
  await dialog.getByRole("button", { name: "Save evidence" }).click();
  const problem = "Enter a title, select a type, and use an HTTP or HTTPS link.";
  await expect(dialog.getByRole("status").filter({ hasText: problem })).toBeVisible();
  // Shown once, in the dialog only.
  await expect(page.getByText(problem)).toHaveCount(1);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(page.getByText(problem)).toHaveCount(0);
});

test("map: Open Skill Passport opens the Evidence tab", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
  await settle(page);
  await page.getByRole("link", { name: "Open Skill Passport" }).first().click();
  await expect(page).toHaveURL(/\/passport\?opp=[^&]+&tab=evidence$/);
  await expect(page.getByRole("tab", { name: /^Evidence/ })).toHaveAttribute("aria-selected", "true");
});

for (const language of ["en", "zh"] as const) {
  test(`map @375px (${language}): one column, node labels at least 12px and inside their boxes`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loadSampleStudent(page, "Maya");
    if (language === "zh") await page.evaluate((key) => localStorage.setItem(key, "zh"), storeKey("language"));
    await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
    await settle(page);
    const grid = page.locator(".route-map-grid");
    await expect(grid).toBeVisible();
    const report = await grid.evaluate((element) => {
      const nodes = [...element.querySelectorAll<HTMLElement>(".rpg-map-node")];
      return {
        columns: new Set(nodes.map(node => node.getBoundingClientRect().left)).size,
        labels: nodes.flatMap(node => {
          const box = node.getBoundingClientRect();
          return [...node.querySelectorAll<HTMLElement>(".rpg-map-node-title, .rpg-map-node-kind")].map(label => {
            const range = document.createRange();
            range.selectNodeContents(label);
            const rect = range.getBoundingClientRect();
            return { text: label.textContent, px: parseFloat(getComputedStyle(label).fontSize), inside: rect.left >= box.left - 1 && rect.right <= box.right + 1 };
          });
        }),
      };
    });
    expect(report.columns).toBe(1);
    expect(report.labels.length).toBeGreaterThan(4);
    for (const label of report.labels) {
      expect(label.px, label.text!).toBeGreaterThanOrEqual(12);
      expect(label.inside, label.text!).toBe(true);
    }
    await expect(grid.getByText("Explore one public climate dataset in a short notebook", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
}

test("desktop board wraps categories and lays out a gallery without a default preview", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/quests");
  await settle(page);
  const box = page.locator(".quest-category-shortcuts");
  await expect(box.getByRole("button").last()).toBeVisible();
  const categories = await box.evaluate(element => ({
    wraps: new Set([...element.querySelectorAll("button")].map(button => button.offsetTop)).size > 1,
    overflow: element.scrollWidth > element.clientWidth,
  }));
  expect(categories).toEqual({ wraps: true, overflow: false });
  const cards = page.locator(".quest-card-list > li");
  const columns = () => cards.evaluateAll(items => new Set(items.map(item => item.getBoundingClientRect().left)).size);
  expect(await columns()).toBe(2);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await columns()).toBe(3);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await cards.first().click({ position: { x: 12, y: 12 } });
  const preview = page.getByRole("dialog");
  await expect(preview).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(preview).toBeHidden();
});

test("phone Back closes the board overlay instead of leaving the Quest Board, and Forward reopens it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/quests");
  await settle(page);
  const link = page.locator(".quest-card__title a").first();
  const title = await link.innerText();
  await link.click();
  const preview = page.getByRole("dialog", { name: title });
  await expect(preview).toBeVisible();
  await expect(page).toHaveURL(/\/quests\?[^#]*preview=/);
  await page.goBack();
  await expect(preview).toBeHidden();
  await expect(page).toHaveURL(/\/quests$/);
  await expect(link).toBeFocused();
  await page.goForward();
  await expect(preview).toBeVisible();
  await expect(page).toHaveURL(/\/quests\?[^#]*preview=/);
  // Closing from the dialog steps back over its history entry, so entries do not pile up.
  const length = await page.evaluate(() => history.length);
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  await expect(preview).toBeHidden();
  await expect(page).toHaveURL(/\/quests$/);
  await link.click();
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(page).toHaveURL(/\/quests$/);
  expect(await page.evaluate(() => history.length)).toBe(length);
  await expect(link).toBeFocused();
});

test("a linked board preview closes to its card, or to the board heading when the card is not shown", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // The first card on the board (real or sample), read at run time (a hard-coded id breaks when its deadline passes).
  await page.goto("/quests");
  await settle(page);
  const shownId = await page.locator("[data-quest-id]").first().getAttribute("data-quest-id");
  expect(shownId).toBeTruthy();
  await page.goto(`/quests?preview=${shownId}`);
  await settle(page);
  const preview = page.getByRole("dialog");
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  await expect(preview).toBeHidden();
  await expect(page).not.toHaveURL(/[?&]preview=/);
  await expect(page.locator(`[data-quest-id="${shownId}"] .quest-card__title a`)).toBeFocused();

  // The 20th result is past the first ten, so its card is not on the page: focus goes to the board heading.
  const hiddenId = await page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>(".quest-show-more")?.click();
    await new Promise(resolve => setTimeout(resolve, 300));
    return document.querySelectorAll<HTMLElement>("[data-quest-id]")[15]?.dataset.questId;
  });
  expect(hiddenId).toBeTruthy();
  await page.goto(`/quests?preview=${hiddenId}`);
  await settle(page);
  await expect(page.locator(`[data-quest-id="${hiddenId}"]`)).toHaveCount(0);
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Quest Board" })).toBeFocused();
});

test("board card text can be selected, and only a press and release on the backdrop closes the overlay", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/quests");
  await settle(page);
  const card = page.locator(".quest-card-list > li").first();
  // The organizer line and deadline sit above the stretched title link: clicking them does not open the overlay.
  const organizer = card.locator(".quest-card__organizer");
  const onTop = (locator: typeof organizer) => locator.evaluate(element => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + 2, box.top + box.height / 2);
    return !!hit && element.contains(hit);
  });
  expect(await onTop(organizer)).toBe(true);
  expect(await onTop(card.locator(".quest-card__facts dd").first())).toBe(true);
  await organizer.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Double-click the first word: the organizer line is wider than its text, so its centre can be empty space.
  const organizerBox = (await organizer.boundingBox())!;
  await organizer.dblclick({ position: { x: 4, y: organizerBox.height / 2 } });
  expect(await page.evaluate(() => window.getSelection()?.toString().trim().length ?? 0)).toBeGreaterThan(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The card's empty area still opens it.
  await card.click({ position: { x: 12, y: 12 } });
  const preview = page.getByRole("dialog");
  await expect(preview).toBeVisible();
  // A drag that starts inside the dialog and ends on the backdrop (selecting text) keeps it open.
  const heading = preview.getByRole("heading", { level: 2 }).first();
  const box = (await heading.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 4 });
  await page.mouse.up();
  await expect(preview).toBeVisible();
  // A click that starts and ends on the backdrop closes it.
  await page.mouse.click(5, 5);
  await expect(preview).toBeHidden();
});

test("Classic View drops a stale preview parameter", async ({ page }) => {
  await page.addInitScript(({ key }) => localStorage.setItem(key, JSON.stringify("classic")), { key: storeKey("view_preference") });
  await page.goto("/quests");
  const target = openRealOpportunity(await browserToday(page));
  await page.goto(`/quests?preview=${target.id}`);
  await settle(page);
  await expect(page.locator("table.rpg-classic-table")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]preview=/);
});

test("growth routes keeps application links below the scholarship description at desktop and phone widths", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await loadSampleStudent(page, "Maya");
  await page.goto("/quests/cooke-transfer-scholarship-2027");
  await page.getByRole("link", { name: "View growth routes" }).click();
  await expect(page).toHaveURL(/\/map\?opp=/);
  const intro = page.locator(".map-opportunity");
  await expect(intro.getByRole("heading", { name: /Cooke Undergraduate Transfer Scholarship/ })).toBeVisible();
  for (const width of [1440, 1024, 375]) {
    await page.setViewportSize({ width, height: 940 });
    const description = (await intro.locator(".map-quest-info").boundingBox())!;
    const actions = (await intro.locator(".map-head-actions").boundingBox())!;
    expect(actions.y).toBeGreaterThanOrEqual(description.y + description.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("board cards for records that are not official show their source outside the folded facts", async ({ page }) => {
  await page.goto("/quests");
  await settle(page);
  const card = page.locator(".quest-card").filter({ has: page.getByRole("link", { name: DEMO_OPPORTUNITY_TITLE }) });
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "Sample opportunities" }).click();
  await expect(card).toHaveCount(1);
  const facts = card.locator(".quest-card__more-facts");
  await expect(facts).not.toHaveAttribute("open");
  const source = card.locator(".quest-card__facts").first().getByText("Source", { exact: true });
  await expect(source).toBeVisible();
  await expect(facts.getByText("Source", { exact: true })).toHaveCount(0);
});

test("passport profile shortcut and evidence status filter work from the redesigned library", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto("/passport?tab=evidence");
  const library = page.getByRole("region", { name: "Saved evidence" });
  await expect(library.getByRole("heading", { name: "Evidence library", exact: true })).toBeVisible();
  await library.getByRole("button", { name: "Add evidence", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Add evidence" });
  await form.getByLabel("Title").fill("Layout check");
  await form.locator('select[name="status"]').selectOption("evidence_attached");
  await form.getByRole("button", { name: "Save evidence" }).click();
  await expect(library.getByRole("heading", { name: "Layout check" })).toBeVisible();
  const statusFilter = library.getByRole("combobox", { name: /^Evidence status/ });
  await statusFilter.selectOption("unverified");
  await expect(library.getByRole("heading", { name: "Layout check" })).toHaveCount(0);
  await statusFilter.selectOption("evidence_attached");
  await expect(library.getByRole("heading", { name: "Layout check" })).toBeVisible();
  await page.getByRole("link", { name: "Edit your profile" }).click();
  await expect(page.getByRole("tab", { name: "Profile" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#passport-profile-editor > summary")).toBeFocused();
});

test("desktop map shows the main dependency chain and Next Step side by side", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await loadSampleStudent(page, "Maya");
  await page.goto(`/map?opp=${DEMO_OPPORTUNITY_ID}`);
  const diagram = page.locator(".rpg-map-diagram");
  const start = diagram.locator('[data-map-id="map-start"]');
  const python = diagram.getByRole("button", { name: /Finish an intro Python exercise set/ });
  const notebook = diagram.getByRole("button", { name: /Explore one public climate dataset in a short notebook/ });
  await expect(notebook).toBeVisible();
  const startBox = (await start.boundingBox())!;
  const pythonBox = (await python.boundingBox())!;
  const notebookBox = (await notebook.boundingBox())!;
  const asideBox = (await page.locator(".map-next-step").boundingBox())!;
  expect(pythonBox.y).toBeCloseTo(startBox.y, 0);
  expect(notebookBox.y - (startBox.y + startBox.height)).toBeGreaterThanOrEqual(40);
  expect(pythonBox.x - (startBox.x + startBox.width)).toBeGreaterThanOrEqual(44);
  expect(notebookBox.x).toBeCloseTo(startBox.x, 0);
  expect(asideBox.x).toBeGreaterThan(notebookBox.x + notebookBox.width);
  await expect.poll(() => diagram.locator(".route-map-connectors > path").count()).toBeGreaterThan(3);
  const submit = diagram.getByRole("button", { name: /Submit application/ });
  const arrivalPoints = await submit.evaluate(node => {
    const canvas = node.closest(".route-map-canvas")!;
    const origin = canvas.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return [...canvas.querySelectorAll<SVGPathElement>(".route-map-connectors > path")]
      .map(path => path.getPointAtLength(path.getTotalLength()))
      .filter(point => Math.abs(point.y - (box.top - origin.top - 2)) < 1 &&
        point.x > box.left - origin.left && point.x < box.right - origin.left)
      .map(point => point.x);
  });
  expect(arrivalPoints.length).toBeGreaterThan(1);
  expect(new Set(arrivalPoints.map(Math.round)).size).toBe(arrivalPoints.length);

  const nodes = await diagram.locator("button[data-step-number]").evaluateAll(elements =>
    elements.map(element => ({ id: element.getAttribute("data-map-id"), number: element.getAttribute("data-step-number") })),
  );
  const sideQuests = await page.locator(".rpg-steps article[data-step-number]").evaluateAll(elements =>
    elements.map(element => ({ id: element.id.replace(/^route-step-/, ""), number: element.getAttribute("data-step-number") })),
  );
  expect(sideQuests).toEqual(nodes);
  const stepCards = await page.locator(".rpg-steps > li").all();
  expect(stepCards.length).toBeGreaterThan(1);
  // Each step card shows its kind and time and cost; the rest stays folded under "Step details" until opened.
  for (const card of stepCards) {
    await expect(card.getByRole("heading", { level: 3 })).toBeVisible();
    await expect(card.locator(".map-side-step__meta .rpg-tag").first()).toBeVisible();
    await expect(card.locator(".map-side-step__cost dd")).toBeVisible();
    await expect(card.locator(".map-side-step__cost dd")).toHaveText(/\d/);
    await expect(card.getByText("Evidence you can record", { exact: true })).toBeHidden();
    await expect(card.getByText("Depends on", { exact: true })).toBeHidden();
    const summary = card.locator("summary", { hasText: "Step details" });
    await expect(summary).toHaveCount(1);
    await summary.click();
    await expect(card.getByText("Evidence you can record", { exact: true })).toBeVisible();
    await expect(card.getByText("Depends on", { exact: true })).toBeVisible();
  }
});

test("Journal edits its real task title and completes it from the overview", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto(`/quests/${DEMO_OPPORTUNITY_ID}`);
  await page.getByRole("button", { name: "Add to my Quest Journal" }).click();
  await expect(page.getByText("In your Quest Journal")).toBeVisible();

  await page.goto("/journal");
  await page.getByRole("link", { name: "View or edit" }).click();
  await expect(page).toHaveURL(/[?&]tab=quests/);
  await page.getByRole("button", { name: /^Edit task:/ }).first().click();
  await page.getByRole("textbox", { name: "Task title" }).fill("Review the sample statement");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Task updated.")).toBeVisible();
  await page.reload();
  const task = page.getByRole("checkbox", { name: /Review the sample statement/ });
  await expect(task).not.toBeChecked();

  await page.getByRole("tab", { name: "Overview" }).click();
  // Maya's Overview lists two tasks (the Python step is covered by her course): the edited statement, then the notebook.
  const nextAction = page.locator("section").filter({ has: page.getByRole("heading", { name: "Next action" }) });
  const notebook = nextAction.getByRole("checkbox", { name: /Explore one public climate dataset/ });
  await expect(nextAction.getByRole("checkbox")).toHaveCount(2);
  // A task follows: focus moves to it, and the status line says what was done (the task title is marked English).
  await page.getByRole("checkbox", { name: /Review the sample statement/ }).click();
  await expect(page.getByRole("checkbox", { name: /Review the sample statement/ })).toHaveCount(0);
  await expect(nextAction.getByRole("status")).toHaveText("Marked done: Review the sample statement");
  await expect(nextAction.getByRole("status").locator('[lang="en"]')).toHaveText("Review the sample statement");
  await expect(notebook).toBeFocused();
  // No task left: focus moves to the Next action heading.
  await notebook.click();
  await expect(nextAction.getByRole("checkbox")).toHaveCount(0);
  await expect(nextAction.getByRole("status")).toContainText("Explore one public climate dataset");
  await expect(nextAction.getByRole("heading", { name: "Next action" })).toBeFocused();
  await page.getByRole("tab", { name: /^Applications/ }).click();
  await expect(task).toBeChecked();
});

test("Connect starts with sharing off and opens the per-field settings", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto("/connect");
  // Off: a plain link (no switch role) that opens the per-field settings.
  await expect(page.getByText("Sharing is off", { exact: true })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop sharing" })).toHaveCount(0);
  await page.getByRole("link", { name: "Choose what to share", exact: true }).click();
  await expect(page).toHaveURL(/\/connect\/talent#share-heading$/);
  await expect(page.getByRole("heading", { name: "What I share" })).toBeVisible();
});

test("Connect with sharing on offers a real Stop sharing button that turns it off", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto("/connect/talent#share-heading");
  const share = page.getByRole("region", { name: "What I share" });
  // A protected (younger) profile first ticks a confirmation, which unlocks the item checkboxes; either way, share one item.
  await share.getByRole("checkbox").first().check();
  const next = share.getByRole("checkbox").nth(1);
  if (await next.isEnabled() && !(await next.isChecked())) await next.check();
  await page.goto("/connect");
  await expect(page.getByText("Sharing selected profile information", { exact: true })).toBeVisible();
  const stop = page.getByRole("button", { name: "Stop sharing" });
  await stop.click();
  await expect(page.getByRole("status")).toContainText("Stopped sharing everything");
  await expect(page.getByText("Sharing is off", { exact: true })).toBeVisible();
  // The pressed button is gone; focus moves to the link that replaced it, not to the page body.
  await expect(page.getByRole("link", { name: "Choose what to share", exact: true })).toBeFocused();
});

test("map picker narrows real opportunities, remembers saves, and keeps samples separate", async ({ page }) => {
  await loadSampleStudent(page, "Maya");
  await page.goto("/map");
  const results = page.getByRole("region", { name: "Choose an opportunity" });
  const cards = results.locator(".map-picker-card");
  await expect(cards).toHaveCount(10);
  const more = results.getByRole("button", { name: /^Show \d+ more/ });
  await more.click();
  await expect(cards).toHaveCount(20);
  await expect(cards.nth(10)).toBeFocused();
  const target = openRealOpportunity(await browserToday(page));
  await results.getByRole("searchbox", { name: "Search opportunities" }).fill(target.title);
  await results.getByRole("combobox").selectOption(target.category);
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(target.title);
  await expect(cards.first()).toContainText(target.organizer);
  await expect(results.getByText(DEMO_OPPORTUNITY_TITLE)).toHaveCount(0);

  await page.getByRole("button", { name: /^Saved opportunities/ }).click();
  await expect(results.getByText(/Save an opportunity on the Quest Board/)).toBeVisible();
  await page.goto(`/quests?q=${encodeURIComponent(target.title)}`);
  await page.getByRole("button", { name: `Save opportunity: ${target.title}`, exact: true }).click();
  await page.goto("/map");
  await expect(page.getByRole("button", { name: /^Saved opportunities/ })).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(target.title);

  await page.getByRole("button", { name: "Sample maps" }).click();
  await expect(cards).toHaveCount(0);
  await page.getByRole("link", { name: `Open the map for ${DEMO_OPPORTUNITY_TITLE}` }).click();
  await expect(page).toHaveURL(new RegExp(`/map[?]opp=${DEMO_OPPORTUNITY_ID}$`));
});

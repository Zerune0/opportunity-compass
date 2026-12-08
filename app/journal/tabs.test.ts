import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Tabs, tabForKey, tabFromSearch, urlForTab, urlForTabLink } from "@/components/rpg/Tabs";
import { StatusLines } from "./StatusLines";
import type { JournalEntry } from "@/lib/types";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const ids = ["quests", "plan", "results"];

describe("shared page tabs (Journal sections, Map routes)", () => {
  it("reads the tab from the query, with its own parameter name, and falls back to the first tab", () => {
    expect(tabFromSearch("", ids)).toBe("quests");
    expect(tabFromSearch("?tab=plan", ids)).toBe("plan");
    expect(tabFromSearch("?tab=unknown", ids)).toBe("quests");
    expect(tabFromSearch("?opp=x&route=b", ["a", "b"], "route")).toBe("b");
    expect(tabFromSearch("?tab=b", ["a", "b"], "route")).toBe("a");
  });

  it("moves with arrows (wrapping), Home and End, and ignores other keys", () => {
    expect(tabForKey("ArrowRight", ids, "quests")).toBe("plan");
    expect(tabForKey("ArrowRight", ids, "results")).toBe("quests");
    expect(tabForKey("ArrowLeft", ids, "quests")).toBe("results");
    expect(tabForKey("Home", ids, "results")).toBe("quests");
    expect(tabForKey("End", ids, "quests")).toBe("results");
    expect(tabForKey("Enter", ids, "quests")).toBeNull();
  });

  it("keeps other query parameters and drops the parameter for the first tab", () => {
    expect(urlForTab("https://x.test/map?opp=a", ["l", "p"], "p", "route")).toBe("https://x.test/map?opp=a&route=p");
    expect(urlForTab("https://x.test/map?opp=a&route=p", ["l", "p"], "l", "route")).toBe("https://x.test/map?opp=a");
    expect(urlForTab("https://x.test/journal?tab=plan#x", ids, "quests")).toBe("https://x.test/journal#x");
  });

  it("an in-page link that opens another tab sets ?tab= like a click and keeps the link's #target", () => {
    expect(urlForTabLink("https://x.test/journal?tab=results", ids, "quests", "journal-quests")).toBe("https://x.test/journal#journal-quests");
    expect(urlForTabLink("https://x.test/journal#old", ids, "plan", "plan-top")).toBe("https://x.test/journal?tab=plan#plan-top");
    expect(urlForTabLink("https://x.test/map?opp=a", ["l", "p"], "p", "", "route")).toBe("https://x.test/map?opp=a&route=p");
  });

  it("separates the badge from the label for screen readers (\"My quests, 2\", not \"My quests2\")", () => {
    const html = renderToStaticMarkup(React.createElement(Tabs, { tabs, label: "Journal sections" }));
    const tab = html.match(/<button[^>]*data-tab="quests"[^>]*>([\s\S]*?)<\/button>/)![1];
    // The comma is inline inside the label's span (hidden with font-size 0), not an out-of-flow sr-only span: that one
    // made browsers compute "My quests , 2" (a space before the comma).
    expect(tab).toBe('<span>My quests<span class="quest-tabs__sep">,</span></span><span class="quest-tabs__badge">2</span>');
    expect(tab.replace(/<[^>]+>/g, "")).toBe("My quests,2");
    expect(tab).not.toContain("sr-only");
    expect(html).not.toMatch(/data-tab="quests"[^>]*aria-label/);
    // No badge, no separator.
    expect(html).toMatch(/data-tab="plan"[^>]*><span>Plan across quests<\/span><\/button>/);
  });



  const tabs = [
    { id: "quests", label: "My quests", badge: "2", content: React.createElement("p", null, "first panel") },
    { id: "plan", label: "Plan across quests", content: React.createElement("p", null, "second panel") },
  ];

  it("renders the WAI tabs roles; by default every panel is rendered, inactive ones hidden on screen but printed", () => {
    const html = renderToStaticMarkup(React.createElement(Tabs, { tabs, label: "Journal sections" }));
    expect(html).toContain('role="tablist" aria-label="Journal sections"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("first panel");
    expect(html).toContain("second panel");
    expect(html).toContain("hidden print:block");
  });

  it("with keepAll off, only the active panel has content (no duplicate ids from other routes)", () => {
    const html = renderToStaticMarkup(React.createElement(Tabs, { tabs, label: "Choose a route", keepAll: false, param: "route" }));
    expect(html).toContain("first panel");
    expect(html).not.toContain("second panel");
    expect(html.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(html).toContain("hidden=\"\"");
  });
});

describe("Journal status lines fold their record controls", () => {
  const entry: JournalEntry = {
    id: "e", profile_id: "s", opportunity_id: "o", added_on: "2026-11-01", official_url: "https://example.org",
    application: "submitted", submitted_on: "2026-11-10", eligibility_confirmation: "unconfirmed", decision: "pending",
    participated: null, history: [], tasks: [], material_ids: [],
  };
  const html = renderToStaticMarkup(React.createElement(StatusLines, { entry, today: "2026-11-19", onRecord() {} }));

  it("shows every current record and keeps every record button (inside a Record / Change disclosure)", () => {
    expect(html.match(/<details/g)).toHaveLength(4);
    expect(html).toContain("Submitted on 2026-11-10");
    expect(html).toContain("Record: organizer confirmed");
    expect(html).toContain("Record: I took part");
  });

  it("shows a one-line hint next to the current status and keeps the full hint inside the toggle", () => {
    const preparing = renderToStaticMarkup(React.createElement(StatusLines, { entry: { ...entry, application: "preparing", submitted_on: null }, today: "2026-11-19", onRecord() {} }));
    expect(preparing.match(/<span class="rpg-muted rpg-small"> · (<!-- -->)?Usually after you submit<\/span>/g)).toHaveLength(2);
    expect(preparing).toContain("Usually only happens after you submit.");
    expect(html).not.toContain("Usually after you submit");
    const withdrawn = renderToStaticMarkup(React.createElement(StatusLines, { entry: { ...entry, application: "withdrawn" }, today: "2026-11-19", onRecord() {} }));
    expect(withdrawn).toContain("You can reopen it</span>");
    expect(withdrawn).toContain("You recorded that you withdrew. You can reopen it at any time.");
  });

  it("names each toggle after its line, and says Change only where something is recorded", () => {
    expect(html).toContain('<summary>Change<span class="sr-only">: Your application</span></summary>');
    expect(html).toContain('<summary>Record<span class="sr-only">: Participation</span></summary>');
  });
});

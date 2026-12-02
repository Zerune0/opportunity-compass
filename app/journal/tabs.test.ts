import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Tabs, tabForKey, tabFromSearch, urlForTab } from "@/components/rpg/Tabs";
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

  it("names each toggle after its line, and says Change only where something is recorded", () => {
    expect(html).toContain('<summary>Change<span class="sr-only">: Your application</span></summary>');
    expect(html).toContain('<summary>Record<span class="sr-only">: Participation</span></summary>');
  });
});

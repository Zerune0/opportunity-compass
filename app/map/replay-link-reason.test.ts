import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import type { StudentProfile } from "@/lib/types";
import { evidenceLinkSnapshots } from "./evidence-link-snapshots";
import { RecommendationReplay } from "./RecommendationReplay";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const today = "2026-11-20";
const catalog = catalogOpportunities();
const club = catalog.find((o) => o.id === "sample-climate-code-club-2027")!;
const maya = sampleProfiles().find((p) => p.id === "sample-maya")!;
const linked = (prepId: string): StudentProfile => ({
  ...maya,
  evidence: maya.evidence.map((item) => ({ ...item, prep_item_ids: [`${club.id}:${prepId}`] })),
});
const render = (prepId: string) => renderToStaticMarkup(React.createElement(RecommendationReplay, {
  snapshots: evidenceLinkSnapshots(null, maya, linked(prepId), club, "ev-maya-1", prepId, today, catalog),
  isSample: true, onClear: () => {},
}));

describe("Recommendation replay: Why after linking evidence", () => {
  it("explains that the linked step was already covered instead of only saying the routes did not change", () => {
    const page = render("prep-python-basics");
    expect(page).toContain("Your evidence already covered this step before the link");
    expect(page).not.toContain("The routes did not change.");
    // The reason is shown once, under Why, not again in the What changed list.
    expect(page.split("already covered this step").length - 1).toBe(1);
    expect(page).not.toContain("No route change:");
  });
  it("still lists the route changes when the link did change them", () => {
    const page = render("prep-statement");
    expect(page).not.toContain("Your evidence already covered this step before the link");
    expect(page).toContain("is now skipped");
  });
});

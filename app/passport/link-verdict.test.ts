import { describe, expect, it } from "vitest";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import type { StudentProfile } from "@/lib/types";
import { plannerVerdict } from "./LinkStepForm";

// The message shown right after linking evidence must not say "now covered" when the step was covered already.
const today = "2026-11-20";
const club = catalogOpportunities().find((o) => o.id === "sample-climate-code-club-2027")!;
const maya = sampleProfiles().find((p) => p.id === "sample-maya")!;
const linked = (prepId: string): StudentProfile => ({
  ...maya,
  evidence: maya.evidence.map((item) => ({ ...item, prep_item_ids: [`${club.id}:${prepId}`] })),
});

describe("Passport link verdict", () => {
  it("says the routes did not change when the step was already covered before the link", () => {
    expect(plannerVerdict(maya, linked("prep-python-basics"), club, "prep-python-basics", today).key).toBe("passport.link.alreadyCovered");
  });
  it("says the step is now covered when the link is what covers it", () => {
    expect(plannerVerdict(maya, linked("prep-statement"), club, "prep-statement", today).key).toBe("The planner now treats this step as covered.");
  });
});

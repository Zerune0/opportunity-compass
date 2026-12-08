import { describe, expect, it } from "vitest";
import type { PrepItem, RouteStep } from "@/lib/types";
import { MATERIAL_NOTE_KEY, recordTarget, splitOfficial, stepFields } from "./step-details";
import { kinds as PASSPORT_KINDS } from "@/app/passport/evidence-shared";
import { MATERIAL_KINDS } from "@/lib/types";
import en from "@/messages/en.json";
import { UNCLEAR_REQUIRED_RELATION } from "@/lib/path/plan";
import { resolveViewPreference } from "@/components/rpg/view-preference";

const step: RouteStep = { id: "step", title: "Prepare", hours: 1, cost_usd: 0, depends_on: [], skipped: false, skip_reason: null, satisfied_by_evidence_ids: [] };
const values = (value: RouteStep, prep?: PrepItem) => Object.fromEntries(stepFields(value, prep));

describe("step details preserve the recorded contract", () => {
  it("does not infer missing snapshot fields from descriptions or preparation flags", () => {
    const result = values({ ...step, description: "Official-looking description" }, { required_for_application: true, evidence_kind: "project", source_text: "Original source" } as PrepItem);
    expect(result["Why this step"]).toBe("Not recorded");
    expect(result["Evidence you can record"]).toBe("Not recorded");
    expect(result["Official requirement?"]).toBe("Not recorded");
  });
  it("preserves the engine explanation and labels evidence codes", () => {
    const result = values({ ...step, relation: "Builds a portfolio for this target.", evidence_needed: "competition_result", official: "team_suggestion" });
    expect(result["Why this step"]).toBe("Builds a portfolio for this target.");
    expect(result["Evidence you can record"]).toBe("Competition result");
    expect(result["Official requirement?"]).toBe("Suggested by our team — not required by the organizer");
  });
  it("shows original organizer source only for a recorded official classification", () => {
    expect(values({ ...step, official: "official_requirement" }, { source_text: "Submit the original report." } as PrepItem)["Official requirement?"]).toBe("Stated by the organizer — “Submit the original report.”");
    expect(values({ ...step, official: "official_requirement" })["Official requirement?"]).toBe("Stated by the organizer — source: Not recorded");
    expect(values({ ...step, official: "application_step" })["Official requirement?"]).toBe("Application step");
  });
  it("quotes only the official excerpt as the organizer's words and labels our verification note separately", () => {
    const prep = { source_text: 'Official excerpt: "Two Letters of Support" Human-verified application instructions: At least two support letters. Preparation hours and cost are team estimates for this task, not official program commitments or fees.' } as PrepItem;
    expect(values({ ...step, official: "official_requirement" }, prep)["Official requirement?"]).toBe(
      "Stated by the organizer — “Two Letters of Support” Our note: Human-verified application instructions: At least two support letters. Preparation hours and cost are team estimates for this task, not official program commitments or fees.",
    );
    const inner = { source_text: 'Official excerpt: "Complete the “Expression of Interest” essay to be shared with state legislators."' } as PrepItem;
    expect(values({ ...step, official: "official_requirement" }, inner)["Official requirement?"]).toBe("Stated by the organizer — “Complete the “Expression of Interest” essay to be shared with state legislators.”");
    expect(values({ ...step, official: "official_requirement" }, { source_text: 'Official excerpt: ""' } as PrepItem)["Official requirement?"]).toBe("Stated by the organizer — source: Not recorded");
  });
  it("retains details for skipped steps", () => {
    expect(values({ ...step, skipped: true, relation: "Already evidenced", evidence_needed: "project" })["Why this step"]).toBe("Already evidenced");
  });
});

// Reviewer report: a step said "Evidence you can record: Personal statement", but the Skill Passport's evidence type
// list has no Personal statement. Material-only kinds are recorded in Quest Journal → Materials, so say that.
describe("what a step lets the student record matches where they can record it", () => {
  it("sends a personal statement (a material kind the Passport cannot hold) to Quest Journal → Materials", () => {
    const result = values({ ...step, evidence_needed: "personal_statement" });
    expect(result["Evidence you can record"]).toBe("map.step.material.personal_statement");
    expect(en["map.step.material.personal_statement"]).toBe("Personal statement (Quest Journal → Materials)");
    // The longer note (behind an info button on the map) says a ready material does not skip the step.
    expect(en[MATERIAL_NOTE_KEY]).toBe("Prepare this material in Quest Journal → Materials. The map's routes change only with Skill Passport evidence, so a ready material does not skip this step.");
    expect(recordTarget("personal_statement")).toBe("journal_materials");
  });
  it("keeps every kind the Passport evidence type list offers as Passport evidence", () => {
    for (const kind of PASSPORT_KINDS) {
      expect(recordTarget(kind)).toBe("passport_evidence");
      expect(values({ ...step, evidence_needed: kind })["Evidence you can record"]).not.toBe("Not recorded");
    }
  });
  it("sends every material kind the Passport cannot hold to the Journal, and only those", () => {
    const journalOnly = MATERIAL_KINDS.filter((kind) => !(PASSPORT_KINDS as readonly string[]).includes(kind));
    expect(journalOnly).toEqual(["resume", "transcript", "personal_statement", "essay"]);
    for (const kind of journalOnly) {
      expect(recordTarget(kind)).toBe("journal_materials");
      const shown = values({ ...step, evidence_needed: kind })["Evidence you can record"] as keyof typeof en;
      expect(en[shown]).toContain("Quest Journal → Materials");
    }
    expect(recordTarget(null)).toBeNull();
    expect(recordTarget(undefined)).toBeNull();
  });
});

describe("map view precedence", () => {
  it("uses either explicit map URL preference before the saved value", () => {
    expect(resolveViewPreference("/map", "?view=classic", "adventure")).toBe("classic");
    expect(resolveViewPreference("/map", "?view=adventure", "classic")).toBe("adventure");
  });
  it("ignores malformed overrides and leaves other pages on the saved preference", () => {
    expect(resolveViewPreference("/map", "?view=garbage", "classic")).toBe("classic");
    expect(resolveViewPreference("/passport", "?view=classic", "adventure")).toBe("adventure");
  });
});

describe("splitOfficial", () => {
  it("keeps a short label for the table cell and moves the source text to the detail", () => {
    expect(splitOfficial("Stated by the organizer — “Essay” Our note: verified.")).toEqual({ label: "Stated by the organizer", detail: "“Essay” Our note: verified." });
    expect(splitOfficial("Suggested by our team — not required by the organizer")).toEqual({ label: "Our suggestion, not required", detail: null });
    expect(splitOfficial("Application step")).toEqual({ label: "Application step", detail: null });
  });
});

describe("unclear steps are never labelled not required", () => {
  it("uses the unclear label when the engine could not tell whether the organizer requires the step", () => {
    const unclear = { ...step, official: "team_suggestion", relation: UNCLEAR_REQUIRED_RELATION } as RouteStep;
    expect(values(unclear)["Official requirement?"]).toBe("Unclear — confirm with the organizer");
    expect(splitOfficial(values(unclear)["Official requirement?"]).label).toBe("Unclear — confirm with the organizer");
  });
});

import { describe, expect, it } from "vitest";
import type { JournalEntry, Opportunity } from "@/lib/types";
import { journalOverview } from "./overview";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import { planRoutes } from "@/lib/path";
import { tasksFromPreparation } from "../quests/[id]/journal-button";
import type { StudentProfile } from "@/lib/types";

const opp = (id: string, deadline: string | null) => ({ id, title: id, deadline } as unknown as Opportunity);
const catalog = [opp("early", "2027-01-10"), opp("late", "2027-03-01"), opp("open", null), opp("past", "2026-11-01")];
const find = (id: string) => catalog.find((o) => o.id === id);

function entry(opportunity_id: string, extra: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: `e-${opportunity_id}`, profile_id: "p", opportunity_id, added_on: "2026-11-19", application: "preparing",
    submitted_on: null, eligibility_confirmation: "unconfirmed", decision: "pending", participated: null, history: [],
    tasks: [{ id: "t1", title: `Task for ${opportunity_id}`, done: false }, { id: "t2", title: "Done", done: true }],
    material_ids: [], official_url: "https://example.org", ...extra,
  };
}

describe("journalOverview", () => {
  it("excludes an application the organizer confirmed ineligible from every Overview list", () => {
    const { active, tasks, next } = journalOverview([entry("early", { eligibility_confirmation: "rejected" }), entry("late")], find, "2026-12-01");
    expect(active.map((item) => item.opportunity.id)).toEqual(["late"]);
    expect(tasks.map((item) => item.task.title)).toEqual(["Task for late"]);
    expect(next?.opportunity.id).toBe("late");
  });

  it("keeps confirmed and unconfirmed applications, sorted by deadline with no deadline last", () => {
    const { active, next } = journalOverview([entry("open"), entry("late", { eligibility_confirmation: "confirmed" }), entry("early")], find, "2026-12-01");
    expect(active.map((item) => item.opportunity.id)).toEqual(["early", "late", "open"]);
    expect(next?.task.title).toBe("Task for early");
  });

  it("leaves out withdrawn, past-deadline and unknown opportunities, and finished tasks", () => {
    const { active, tasks } = journalOverview([entry("early", { application: "withdrawn" }), entry("past"), entry("missing"), entry("late")], find, "2026-12-01");
    expect(active.map((item) => item.opportunity.id)).toEqual(["late"]);
    expect(tasks).toHaveLength(1);
  });

  it("has no next action when nothing is active", () => {
    expect(journalOverview([entry("early", { eligibility_confirmation: "rejected" })], find, "2026-12-01").next).toBeUndefined();
  });
});

// Reviewer report: after Maya links a project to the notebook step, the Map skips it (and the Python step her course
// already covers), but the Overview's "Current tasks" still listed both. The Journal must follow the planner's skips.

describe("journalOverview follows the routes' evidence skips (Maya × Climate Code Club)", () => {
  const today = "2026-11-20";
  const realCatalog = catalogOpportunities();
  const club = realCatalog.find((o) => o.id === "sample-climate-code-club-2027")!;
  const maya = sampleProfiles().find((p) => p.id === "sample-maya")!;
  const withProject: StudentProfile = {
    ...maya,
    evidence: [...maya.evidence, {
      id: "ev-notebook", title: "Climate notebook", kind: "project", skills: [], status: "self_reported", url: null,
      added_on: today, prep_item_ids: [`${club.id}:prep-climate-notebook`],
    }],
  };
  const journal = [entry(club.id, { tasks: tasksFromPreparation(club) })];
  const findClub = (id: string) => realCatalog.find((o) => o.id === id);

  it("lists only the steps the planner still asks for", () => {
    const plan = planRoutes(withProject, club, { today, catalog: realCatalog });
    if (plan.status !== "routes") throw new Error("expected routes");
    const skipped = new Set(plan.routes.flatMap((r) => r.steps).filter((s) => s.skipped).map((s) => s.prep_item_id));
    expect([...skipped].sort()).toEqual(["prep-climate-notebook", "prep-python-basics"]);

    const { tasks, next } = journalOverview(journal, findClub, today, withProject);
    expect(tasks.map((item) => item.task.prep_item_id)).toEqual(["prep-statement"]);
    expect(next?.task.prep_item_id).toBe("prep-statement");
  });

  it("brings a step back when the covering evidence is gone", () => {
    const noEvidence = { ...maya, evidence: [] };
    const { tasks } = journalOverview(journal, findClub, today, noEvidence);
    expect(tasks.map((item) => item.task.prep_item_id)).toEqual(["prep-statement", "prep-python-basics", "prep-climate-notebook"]);
  });
});

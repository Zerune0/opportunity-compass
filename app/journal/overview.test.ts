import { describe, expect, it } from "vitest";
import type { JournalEntry, Opportunity } from "@/lib/types";
import { journalOverview } from "./overview";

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

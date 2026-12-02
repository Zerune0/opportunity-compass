import { describe, expect, it } from "vitest";
import { planAcrossOpportunities } from "@/lib/planner";
import { translateEngineText, translatePlanNote } from "@/messages/engine";
import { planRoutes } from "@/lib/path";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";

describe("fixed engine explanations in the interface", () => {
  it("preserves requirement titles and evidence titles, including interpolation-like text", () => {
    const title = 'Ready {hours} <script> & original';
    expect(translateEngineText("zh", `Works toward "${title}", which the organizer lists as a requirement.`))
      .toBe(`帮助达成主办方列为必需的“${title}”。`);
    expect(translateEngineText("es", `Already covered by "${title}"`)).toBe(`Ya cubierto por "${title}"`);
    expect(translateEngineText("zh", `Works toward "${title}", which the organizer lists as a plus (not required).`))
      .toContain('加分项（非必需）');
  });
  it("leaves unfamiliar and historical wording intact instead of guessing", () => {
    const text = 'Works toward "a new condition", which someone might require.';
    expect(translateEngineText("es", text)).toBe(text);
    expect(translateEngineText("zh", `prefix ${text}`)).toBe(`prefix ${text}`);
  });
  it("translates real Maya route rationales without changing planner data or English wording", () => {
    const catalog = catalogOpportunities({ demo: true });
    const profile = sampleProfiles().find((item) => item.id === "sample-maya")!;
    const opportunity = catalog.find((item) => item.id === "sample-climate-code-club-2027")!;
    const plan = planRoutes(profile, opportunity, { today: "2026-11-19", catalog });
    const before = JSON.stringify(plan);
    expect(plan.status).toBe("routes");
    if (plan.status !== "routes") return;
    for (const route of plan.routes) {
      expect(translateEngineText("en", route.rationale)).toBe(route.rationale);
      for (const locale of ["zh", "es"] as const) {
        const translated = translateEngineText(locale, route.rationale);
        expect(translated).not.toBe(route.rationale);
        expect(translated).not.toContain("At the");
        expect(translated).not.toContain("hours per week");
      }
    }
    expect(JSON.stringify(plan)).toBe(before);
  });
  it("translates the current cross-quest note while keeping unknown notes intact", () => {
    const catalog = catalogOpportunities({ demo: true });
    const profile = sampleProfiles().find((item) => item.id === "sample-maya")!;
    const opportunity = catalog.find((item) => item.id === "sample-climate-code-club-2027")!;
    const plan = planAcrossOpportunities(profile, [opportunity], { today: "2026-11-19" });
    for (const locale of ["zh", "es"] as const) {
      const note = translatePlanNote(locale, plan.items[0].note);
      expect(note).not.toContain("Order 1 by deadline");
      expect(note).not.toContain("Hours are from");
      expect(note).not.toContain("This order is only a suggestion.");
      expect(translatePlanNote(locale, "Unknown historical note. Keep it exactly.")).toBe("Unknown historical note. Keep it exactly.");
    }
    const title = 'Ready {title} / Official wording';
    expect(translatePlanNote("zh", `Resume hours are counted under "${title}" (prepared once, reused here).`)).toContain(title);
  });

});

/**
 * Display fixes from the live review (Maya, 2026-12): machine values shown as words, singular units, the sample
 * opportunity wording, and lang="en" on English data inside translated engine sentences.
 * Browser checks (tab names, skip link, bottom navigation, checkbox size): e2e/display-a11y.spec.ts.
 */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dictionaries, type MessageKey } from "@/messages/catalog";
import { readableEngineText, translateEngineText, translatePlanNote } from "@/messages/engine";
import { machineValueLabel } from "@/messages/site-engine";
import { pluralKey } from "@/messages/plural";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import { checkEligibility } from "@/lib/eligibility";
import { explainMatch } from "@/lib/match";

describe("machine values are shown as words (no computer_science on screen)", () => {
  it("uses the field, skill and status labels, and underscores as spaces for unknown values", () => {
    expect(machineValueLabel("en", "computer_science")).toBe("computer science");
    expect(machineValueLabel("zh", "computer_science")).toBe(dictionaries.zh["site.field.computer_science"]);
    expect(machineValueLabel("en", "high_school_student")).toBe("high school student");
    expect(machineValueLabel("zh", "high_school_student")).toBe("高中生");
    expect(machineValueLabel("es", "laboratory_research")).toBe(dictionaries.es["site.field.laboratory_research"]);
    expect(machineValueLabel("en", "underwater_basket_weaving")).toBe("underwater basket weaving");
  });

  it("rewrites only unquoted snake_case words: quoted labels, links and dotted names stay exactly as written", () => {
    expect(readableEngineText("Matches your interests: computer_science, climate.")).toBe("Matches your interests: computer science, climate.");
    expect(readableEngineText('Already covered by "my_project_v2"')).toBe('Already covered by "my_project_v2"');
    expect(readableEngineText("See https://example.org/some_page and profile.hours_per_week.")).toBe("See https://example.org/some_page and profile.hours_per_week.");
    const plain = "We can't tell yet if you can finish before the deadline.";
    expect(readableEngineText(plain)).toBe(plain);
  });

  it("never rewrites a student's text, official text, or text in Chinese / Spanish quotes", () => {
    expect(readableEngineText("Added evidence: my_robot_v2")).toBe("Added evidence: my_robot_v2");
    expect(translateEngineText("en", "Added evidence: my_robot_v2")).toBe("Added evidence: my_robot_v2");
    expect(translateEngineText("zh", "Added evidence: my_robot_v2")).toContain("my_robot_v2");
    const official = 'You don\'t meet the hard requirement "Status": Your profile does not list any of the required statuses (high_school_student). If one does apply to you, add it to your profile. Official text: "Applicants must be a "high_school_student" or college_student at the time"."';
    const shown = readableEngineText(official);
    expect(shown).toContain("(high school student)");
    expect(shown.slice(shown.indexOf("Official text:"))).toBe(official.slice(official.indexOf("Official text:")));
    expect(readableEngineText("Already covered by “cool_project”")).toBe("Already covered by “cool_project”");
    expect(readableEngineText("Ya cubierto por «x_y»")).toBe("Ya cubierto por «x_y»");
  });

  it("Maya's real match and eligibility sentences have no snake_case value in any language", () => {
    const catalog = catalogOpportunities({ demo: true });
    const maya = sampleProfiles().find((item) => item.id === "sample-maya")!;
    const climate = catalog.find((item) => item.id === "sample-climate-code-club-2027")!;
    const sentences = [
      ...checkEligibility(maya, climate).items.map((item) => item.explanation),
      ...explainMatch(maya, climate).reasons.map((reason) => reason.text),
    ];
    expect(sentences.join(" ")).toMatch(/computer_science|high_school_student/);
    for (const locale of ["en", "zh", "es"] as const) {
      for (const sentence of sentences) {
        const shown = locale === "en" ? readableEngineText(sentence) : translateEngineText(locale, sentence);
        expect(shown).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
      }
    }
    // The status explanation is now a translated sentence, with the status as a label.
    const status = checkEligibility(maya, climate).items.find((item) => item.explanation.startsWith("Your profile lists"))!;
    expect(translateEngineText("zh", status.explanation)).toContain("高中生");
    expect(translateEngineText("zh", status.explanation)).not.toContain("Your profile");
  });
});

describe("singular units (no \"1 weeks\")", () => {
  it("pluralKey picks .one only where the language has a singular", () => {
    expect(pluralKey("en", "map.timeline.title", 1)).toBe("map.timeline.title.one");
    expect(pluralKey("en", "map.timeline.title", 2)).toBe("map.timeline.title.other");
    expect(pluralKey("es", "map.timeline.title", 1)).toBe("map.timeline.title.one");
    expect(pluralKey("zh", "map.timeline.title", 1)).toBe("map.timeline.title.other");
  });

  it("every .one key added for this has its .other twin in all three languages", () => {
    const bases = ["map.timeline.title", "map.steps.after", "journal.load.days", "journal.load.quests", "journal.cross.total", "passport.overwrite.evidence"];
    for (const base of bases) for (const form of ["one", "other"]) for (const locale of ["en", "zh", "es"] as const) {
      expect(dictionaries[locale][`${base}.${form}` as MessageKey], `${locale} ${base}.${form}`).toBeTruthy();
    }
    expect(dictionaries.en["map.timeline.title.one"]).toBe("Weekly timeline ({count} week)");
    expect(dictionaries.es["journal.load.days.one"]).toBe("{days} día");
  });

  it("engine sentences use the singular when the number is 1", () => {
    const one = "At the 4 hours per week in your profile, this route takes about 1 week.";
    expect(translateEngineText("es", one)).toContain("1 semana.");
    expect(translateEngineText("es", one)).not.toContain("1 semanas");
    expect(translateEngineText("es", "At the 4 hours per week in your profile, this route takes about 3 weeks.")).toContain("3 semanas");
    expect(translateEngineText("es", "Some of the time this route needs is not stated, so at the 4 hours per week in your profile it takes at least 1 week; we can't say how long in total."))
      .toContain("al menos 1 semana;");
    expect(translateEngineText("es", "At the 1 hour per week in your profile, this route takes about 3 weeks.")).toContain("la 1 hora semanal");
    expect(translateEngineText("es", "At the 1 hour per week in your profile, this route takes about 1 week.")).toMatch(/la 1 hora semanal.*1 semana\.$/);
    expect(translateEngineText("es", "At the 1 hour per week in your profile, this route needs no extra weeks of prep.")).toContain("la 1 hora semanal");
    expect(translateEngineText("es", "Some of the time this route needs is not stated, so at the 1 hour per week in your profile it takes at least 2 weeks; we can't say how long in total."))
      .toMatch(/la 1 hora semanal.*al menos 2 semanas;/);
    expect(translatePlanNote("es", "Plus 1 optional hour of suggested prep, not counted here.")).toContain("1 hora opcional");
    expect(translatePlanNote("es", "Your resume is already prepared (marked ready), so its time (about 1 hour) is not counted.")).toContain("1 hora)");
    expect(translatePlanNote("es", "Your resume is already prepared (marked ready), so its time (about 2 hours) is not counted.")).toContain("2 horas)");
  });
});

describe("English data inside translated engine sentences is marked lang=\"en\"", () => {
  afterEach(() => { vi.resetModules(); vi.doUnmock("@/components/rpg/translation"); });

  async function engineText(locale: "en" | "zh", text: string) {
    vi.resetModules();
    vi.doMock("@/components/rpg/translation", () => ({ useTranslation: () => ({ locale, t: (key: string) => key, label: (value: string) => value }) }));
    const { EngineText } = await import("@/app/quests/quest-i18n");
    return renderToStaticMarkup(React.createElement(EngineText, { text }));
  }

  it("marks a title quoted with Chinese quotes, and an unrecognised sentence", async () => {
    const zh = await engineText("zh", 'Prepares "Write a short statement of interest", which the organizer lists as needed to apply.');
    expect(zh).toContain('“<span lang="en">Write a short statement of interest</span>”');
    // "Matches your interests: …" is translated now (messages/engine-match.ts); an unknown sentence still stays English.
    expect(await engineText("zh", "Matches your interests: computer_science.")).toBe("符合你的兴趣：计算机科学。");
    expect(await engineText("zh", "A sentence we do not know about computer_science.")).toBe('<span lang="en">A sentence we do not know about computer science.</span>');
    expect(await engineText("en", "Matches your interests: computer_science.")).toBe("Matches your interests: computer science.");
  });
});

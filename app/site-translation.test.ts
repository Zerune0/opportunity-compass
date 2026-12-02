import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";
import es from "@/messages/es.json";
import { translate, type Locale, type MessageKey } from "@/messages/catalog";
import { translateEngineText, translatePlanNote } from "@/messages/engine";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import { findAlternatives } from "@/lib/match";
import { planRoutes } from "@/lib/path";
import { planAcrossOpportunities } from "@/lib/planner";
import {
  evidenceDescription, evidenceTitle, fieldLabel, profileDisplayName, regionLabel, skillLabel, skillWithLevel,
} from "@/components/rpg/profile-labels";
import { documentLanguage } from "@/components/rpg/site-language";

const language = vi.hoisted(() => ({ locale: "en" as Locale }));
vi.mock("@/components/rpg/translation", async () => {
  const actual = await vi.importActual<typeof import("@/components/rpg/translation")>("@/components/rpg/translation");
  const catalog = await vi.importActual<typeof import("@/messages/catalog")>("@/messages/catalog");
  const useTranslation = () => ({
    locale: language.locale,
    t: (key: Parameters<typeof catalog.translate>[1], values?: Parameters<typeof catalog.translate>[2]) => catalog.translate(language.locale, key, values),
    label: (text: string) => catalog.translateLabel(language.locale, text),
  });
  return {
    ...actual,
    useTranslation,
    T: ({ id, values }: { id: MessageKey; values?: Record<string, string | number> }) =>
      React.createElement("span", { lang: language.locale }, catalog.translate(language.locale, id, values)),
  };
});
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const SITE_PREFIXES = ["site.", "home.", "journal.", "map.", "passport."];
const siteKeys = Object.keys(en).filter((key) => SITE_PREFIXES.some((prefix) => key.startsWith(prefix))) as MessageKey[];
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const TODAY = "2026-12-01";

/** Visible text of server markup, with lang="en" regions (catalog titles, official excerpts) removed. */
function visibleText(html: string): string {
  let text = html;
  // Remove innermost lang="en" elements repeatedly (they never contain other lang regions in these pages).
  for (let i = 0; i < 5; i++) text = text.replace(/<(\w+)[^>]*\slang="en"[^>]*>[^<]*<\/\1>/g, " ");
  return text.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;|&#\d+;/g, " ");
}

/** Words that may stay in English in Chinese pages: the product name and proper names. */
const ALLOWED_LATIN = /\b(Opportunity|Compass|Connect|STEM|Python|Maya|Leo|Ana|Noor|Example|US|CA|json|ics)\b/g;

describe("site message keys", () => {
  it("en, zh and es have the same keys", () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });
  it("new site keys are non-empty, keep their placeholders, and are translated", () => {
    expect(siteKeys.length).toBeGreaterThan(100);
    for (const key of siteKeys) {
      for (const dictionary of [zh, es] as Record<string, string>[]) {
        expect(dictionary[key], key).toBeTruthy();
        expect(placeholders(dictionary[key]), key).toEqual(placeholders(en[key]));
      }
    }
    // Spot check that Chinese is not an English copy (brand-only and symbol-only strings excepted).
    const copied = siteKeys.filter((key) => (zh as Record<string, string>)[key] === en[key] && /[a-z]{4,}/.test(en[key]) && !/^\{|STEM|Opportunity Compass$/.test(en[key]));
    expect(copied).toEqual([]);
  });
  it("html lang values", () => {
    expect(documentLanguage("en")).toBe("en");
    expect(documentLanguage("zh")).toBe("zh-Hans");
    expect(documentLanguage("es")).toBe("es");
  });
});

describe("pages render without English UI text in zh and es", () => {
  const pages: [name: string, load: () => Promise<React.ComponentType>][] = [
    ["home", async () => (await import("./page")).default],
    ["not found", async () => (await import("./not-found")).default],
    ["error", async () => {
      const ErrorPage = (await import("./error")).default;
      const FailedPage = () => React.createElement(ErrorPage, { error: Object.assign(new Error("x"), { digest: "abc123" }), reset() {} });
      return FailedPage;
    }],
  ];
  for (const [name, load] of pages) {
    it(`${name}: zh has no English words except allowed names`, async () => {
      language.locale = "zh";
      const html = renderToStaticMarkup(React.createElement(await load()));
      const leftover = visibleText(html).replace(ALLOWED_LATIN, " ").replace(/abc123/g, " ").match(/[A-Za-z]{3,}/g) ?? [];
      expect(leftover).toEqual([]);
    });
    it(`${name}: es uses the Spanish messages`, async () => {
      language.locale = "es";
      const html = renderToStaticMarkup(React.createElement(await load()));
      const text = visibleText(html);
      for (const key of siteKeys) {
        const english = en[key];
        if (english.length > 12 && !english.includes("{") && english !== es[key as keyof typeof es]) expect(text, key).not.toContain(english);
      }
    });
  }
  it("home: the Spanish render contains the translated hero and boundary text", async () => {
    language.locale = "es";
    const Home = (await import("./page")).default;
    const html = renderToStaticMarkup(React.createElement(Home));
    expect(html).toContain(translate("es", "home.title.line1"));
    expect(html).toContain(translate("es", "home.boundaries.body"));
    expect(html).toContain(translate("es", "home.demo.step4.note"));
  });
});

describe("profile and sample labels", () => {
  const t = (locale: Locale) => (key: MessageKey, values?: Record<string, string | number>) => translate(locale, key, values);
  const maya = sampleProfiles().find((profile) => profile.id === "sample-maya")!;
  it("translates sample names, interests, area types and skills; keeps codes and typed names", () => {
    expect(profileDisplayName("Sample student Maya", t("zh"))).toBe("示例学生 Maya");
    expect(profileDisplayName("My profile", t("es"))).toBe("Mi perfil");
    expect(profileDisplayName("Lina Chen", t("zh"))).toBe("Lina Chen");
    expect(maya.interests!.map((interest) => fieldLabel(interest, t("zh")))).toEqual(["计算机科学", "气候"]);
    expect(fieldLabel("computer_science", t("es"))).toBe("informática");
    expect(fieldLabel("made_up_field", t("zh"))).toBe("made up field");
    expect(regionLabel(maya.region, t("zh"))).toBe("US、CA、城区");
    expect(regionLabel(maya.region, t("es"), "short")).toBe("CA, urbana");
    expect(skillLabel("laboratory_safety", t("zh"))).toBe("实验室安全");
    expect(skillLabel("python", t("zh"))).toBe("python");
    expect(skillWithLevel({ name: "python", level: "beginner" }, t("zh"), (text) => translate("zh", text as MessageKey))).toBe("python（初学）");
  });
  it("translates sample evidence only while it is unedited", () => {
    const [evidence] = maya.evidence;
    expect(evidenceTitle(evidence, t("zh"))).toBe("在手机上完成的 Python 入门练习（示例）");
    expect(evidenceDescription(evidence, t("es"))).toMatch(/^Evidencia de ejemplo/);
    expect(evidenceTitle({ ...evidence, title: "My own title" }, t("zh"))).toBe("My own title");
    expect(evidenceTitle(evidence, t("en"))).toBe(evidence.title);
  });
});

describe("engine sentences on the Map and in the Journal", () => {
  const maya = sampleProfiles().find((profile) => profile.id === "sample-maya")!;
  const catalog = catalogOpportunities();
  const suli = catalog.find((opportunity) => opportunity.id === "doe-suli-summer-2027")!;
  const plan = planRoutes(maya, suli, { today: TODAY, catalog });

  it("a blocked-route reason keeps the requirement label and official text, and translates the rest", () => {
    expect(plan.status).toBe("blocked");
    const [reason] = plan.status === "blocked" ? plan.reasons : [];
    const requirement = plan.status === "blocked" ? plan.blocking_requirements[0] : undefined;
    for (const locale of ["zh", "es"] as const) {
      const text = translateEngineText(locale, reason);
      expect(text).not.toContain("You don't meet");
      expect(text).not.toContain("Official text");
      expect(text).not.toContain("Your profile says");
      expect(text).toContain(requirement!.label);
      expect(text).toContain(requirement!.source_text);
    }
    expect(translateEngineText("zh", reason)).toContain("至少 13");
    expect(translateEngineText("en", reason)).toBe(reason);
  });

  it("alternatives are translated, with quoted labels unchanged", () => {
    const alternatives = findAlternatives(maya, suli, catalog, { today: TODAY, grants: [] });
    expect(alternatives.length).toBeGreaterThan(0);
    for (const alternative of alternatives) {
      const text = translateEngineText("zh", alternative.reason);
      const quoted = alternative.reason.match(/"[^"]*"/g) ?? [];
      for (const label of quoted) expect(text).toContain(label);
      expect(text.replace(/"[^"]*"/g, "").replace(ALLOWED_LATIN, "").match(/[A-Za-z]{3,}/g) ?? []).toEqual([]);
    }
    if (plan.status === "blocked") {
      for (const hint of plan.alternatives) expect(translateEngineText("es", hint.text)).not.toMatch(/\bthe same field\b|move up a grade/);
    }
  });

  it("Journal warnings keep the quoted opportunity title", () => {
    const climate = catalog.find((opportunity) => opportunity.id === "sample-climate-code-club-2027")!;
    const cross = planAcrossOpportunities(maya, [climate, suli], { today: TODAY });
    expect(cross.warnings.length).toBeGreaterThan(0);
    for (const warning of cross.warnings) {
      const text = translatePlanNote("zh", warning);
      expect(text).toContain(`"${suli.title}"`);
      expect(text).not.toMatch(/is not in the plan|hard requirement/);
    }
    const unknown = `"${suli.title}": eligibility is not confirmed yet. Confirm with the organizer before putting in time.`;
    expect(translateEngineText("zh", unknown)).toBe(`"${suli.title}"：资格尚未确认。投入时间之前，请先向主办方确认。`);
    expect(translateEngineText("es", unknown)).toContain(`"${suli.title}": la elegibilidad aún no está confirmada`);
  });

  it("unfamiliar sentences are left exactly as they were", () => {
    const text = "Something the planner never says. You don't meet \"X\" yet, but you may as you move up a grade or get older.";
    expect(translateEngineText("zh", text)).toBe(text);
  });
});

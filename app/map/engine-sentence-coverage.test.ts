import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import { checkEligibility } from "@/lib/eligibility";
import { analyzeReachability } from "@/lib/reachability";
import { explainMatch } from "@/lib/match";
import type { DeviceType, Opportunity, ResourceGrant, StudentProfile } from "@/lib/types";
import { readableEngineText, translateEngineText } from "@/messages/engine";

const TODAY = "2026-11-19";
const LOCALES = ["zh", "es"] as const;

/**
 * Engine sentences we deliberately leave in English (shown unchanged, marked lang="en"), each with the reason.
 * Empty: every eligibility / reachability / match sentence the sample students see has a translation.
 */
const ALLOWED_UNTRANSLATED: Record<string, string> = {};

type Run = { profile: StudentProfile; opp: Opportunity; grants: ResourceGrant[]; today: string };

/** Every engine sentence the Quest pages show through EngineText for these runs, with how often it appears. */
function engineSentences(runs: Iterable<Run>): Map<string, number> {
  const seen = new Map<string, number>();
  const add = (text: string | null | undefined) => {
    if (typeof text === "string" && text) seen.set(text, (seen.get(text) ?? 0) + 1);
  };
  for (const { profile, opp, grants, today } of runs) {
    const eligibility = checkEligibility(profile, opp, { today });
    for (const item of eligibility.items) { add(item.explanation); add(item.confirm_with_official); }
    const reach = analyzeReachability(profile, opp, grants, { today });
    add(reach.summary);
    for (const barrier of reach.barriers) add(barrier.description);
    const match = explainMatch(profile, opp, { today, grants });
    add(match.summary);
    for (const reason of match.reasons) add(reason.text);
  }
  return seen;
}

/** The 4 sample students × the whole catalog, no support (the measurement in the task). */
function* sampleRuns(): Generator<Run> {
  const catalog = catalogOpportunities({ demo: true });
  for (const profile of sampleProfiles()) for (const opp of catalog) yield { profile, opp, grants: [], today: TODAY };
}

const DEVICES: DeviceType[] = ["laptop", "desktop", "smartphone", "tablet", "webcam", "home_internet"];
const grant = (profile: StudentProfile, id: string, rest: Partial<ResourceGrant>): ResourceGrant =>
  ({ id, student_id: profile.id, opportunity_id: null, type: "device", status: "approved", provider: "Sample", is_sample: true, ...rest }) as ResourceGrant;

/**
 * More variants of the same builders: approved and pending support, a profile with nothing filled in, a profile with
 * no devices, and the deadline day of each opportunity.
 */
function* variantRuns(): Generator<Run> {
  const catalog = catalogOpportunities({ demo: true });
  for (const base of sampleProfiles()) {
    const empty = { ...base, id: `${base.id}-empty`, devices: null, transport: null, budget_usd: null, hours_per_week_available: null, grade: null, age: null, birth_date: null, region: null, citizenships: null, statuses: [], interests: [] } as unknown as StudentProfile;
    const bare = { ...base, id: `${base.id}-bare`, devices: [], budget_usd: 0, hours_per_week_available: 1 } as StudentProfile;
    for (const profile of [base, empty, bare]) {
      const approved = [
        ...DEVICES.map((device) => grant(profile, `d-${device}`, { type: "device", device })),
        grant(profile, "t", { type: "transport_subsidy", amount_usd: 100 }),
        grant(profile, "a", { type: "alternative_access" }),
        grant(profile, "h", { type: "time_support", hours_per_week: 60 }),
        grant(profile, "f", { type: "fee_waiver", amount_usd: null }),
      ];
      const pending = [
        grant(profile, "pt", { type: "transport_subsidy", status: "pending" }),
        grant(profile, "pt2", { type: "alternative_access", status: "pending" }),
        grant(profile, "ph", { type: "time_support", status: "pending", hours_per_week: 1 }),
        grant(profile, "pf", { type: "fee_waiver", status: "pending", amount_usd: 5 }),
      ];
      for (const opp of catalog) {
        for (const grants of [[], approved, pending, [approved[0], grant(profile, "f5", { type: "fee_waiver", amount_usd: 1 })]]) {
          yield { profile, opp, grants, today: TODAY };
        }
        if (opp.deadline) yield { profile, opp, grants: [], today: opp.deadline };
      }
    }
  }
}

function untranslated(locale: "zh" | "es", sentences: Map<string, number>) {
  return [...sentences].filter(([text]) => !Object.hasOwn(ALLOWED_UNTRANSLATED, text)
    && translateEngineText(locale, text) === readableEngineText(text));
}

function report(name: string, sentences: Map<string, number>) {
  if (!process.env.ENGINE_COVERAGE_OUT) return;
  for (const locale of LOCALES) {
    const left = untranslated(locale, sentences).sort((a, b) => b[1] - a[1]);
    writeFileSync(`${process.env.ENGINE_COVERAGE_OUT}.${name}.${locale}.txt`,
      `${left.length} distinct / ${left.reduce((n, [, c]) => n + c, 0)} occurrences untranslated, of ${sentences.size} distinct sentences\n`
      + left.map(([text, c]) => `${c}\t${text}`).join("\n"));
  }
}

describe("engine sentence coverage: eligibility, reachability and match output", () => {
  const samples = engineSentences(sampleRuns());
  const variants = engineSentences(variantRuns());
  report("samples", samples);
  report("variants", variants);

  it("4 sample students × the catalog: every sentence is translated in zh and es", () => {
    expect(samples.size).toBeGreaterThan(200);
    for (const locale of LOCALES) expect(untranslated(locale, samples).map(([text]) => text)).toEqual([]);
  });

  it("with approved / pending support, empty profiles and deadline days: every sentence is translated", () => {
    expect(variants.size).toBeGreaterThan(samples.size);
    for (const locale of LOCALES) expect(untranslated(locale, variants).map(([text]) => text)).toEqual([]);
  });

  it("keeps quoted labels and official text literal, leaves no placeholder, and keeps English unchanged", () => {
    for (const text of new Set([...samples.keys(), ...variants.keys()])) {
      expect(translateEngineText("en", text)).toBe(readableEngineText(text));
      for (const locale of LOCALES) {
        const shown = translateEngineText(locale, text);
        for (const [, quote] of text.matchAll(/"([^"]*)"/g)) expect(shown, text).toContain(quote);
        if (!text.includes("{")) expect(shown, text).not.toMatch(/\{\w+\}/);
      }
    }
  });
});

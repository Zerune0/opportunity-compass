import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { translate, translateLabel, type Locale } from "@/messages/catalog";
import { FeedbackForm } from "@/app/journal/FeedbackForm";
import { StatusLines } from "@/app/journal/StatusLines";
import { MaterialsSection } from "@/app/journal/MaterialsSection";
import { SourceText } from "@/components/rpg/SourceText";
import { LinkStepForm } from "./LinkStepForm";
import type { JournalEntry } from "@/lib/types";

const language = vi.hoisted(() => ({ locale: "en" as Locale }));
vi.mock("@/components/rpg/translation", async () => {
  const actual = await vi.importActual<typeof import("@/components/rpg/translation")>("@/components/rpg/translation");
  const catalog = await vi.importActual<typeof import("@/messages/catalog")>("@/messages/catalog");
  return { ...actual, useTranslation: () => ({
    locale: language.locale,
    t: (key: Parameters<typeof catalog.translate>[1], values?: Parameters<typeof catalog.translate>[2]) => catalog.translate(language.locale, key, values),
    label: (text: string) => catalog.translateLabel(language.locale, text),
  }) };
});
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());
const entry: JournalEntry = {
  id: "test", profile_id: "student", opportunity_id: "test-opportunity", added_on: "2026-11-19",
  official_url: "https://example.com/test", application: "submitted", submitted_on: "2026-11-18", eligibility_confirmation: "unconfirmed",
  decision: "pending", participated: null, history: [], tasks: [], material_ids: [],
  outcome: { helpful_note: 'Ready {date} <original>', discovered_new_opportunity: true, recorded_on: "2026-11-19" },
};

describe("localized student forms preserve their data contract", () => {
  for (const locale of ["en", "zh", "es"] as const) {
    it(`${locale}: localizes feedback and statuses but preserves notes and select values`, () => {
      language.locale = locale;
      const html = renderToStaticMarkup(React.createElement(FeedbackForm, { entry, today: "2026-11-19", onChange() {} }));
      expect(html).toContain(translate(locale, "Save feedback"));
      expect(html).toContain('value="yes" selected=""');
      expect(html).toContain('value="no"');
      expect(html).toContain('Ready {date} &lt;original&gt;');
      const statuses = renderToStaticMarkup(React.createElement(StatusLines, { entry, today: "2026-11-19", onRecord() {} }));
      expect(statuses).toContain(translate(locale, "Submitted on {date}", { date: "2026-11-18" }));
      expect(statuses).toContain(translate(locale, "Record: organizer confirmed"));
    });
    it(`${locale}: preserves material names and enum codes`, () => {
      language.locale = locale;
      const html = renderToStaticMarkup(React.createElement(MaterialsSection, {
        profileId: "student", entries: [entry], findOpportunity: () => undefined, onChange() {},
        materials: [{ id: "m", profile_id: "student", title: "Ready", kind: "resume", reusable: true, opportunity_id: null, estimated_hours: null, status: "ready" }],
      }));
      expect(html).toContain("<h3>Ready</h3>");
      expect(html).toContain('value="ready" selected=""');
      expect(html).toContain(translateLabel(locale, "Resume"));
    });
    it(`${locale}: keeps source excerpts and evidence titles untouched`, () => {
      language.locale = locale;
      const html = renderToStaticMarkup(React.createElement(SourceText, { text: 'Official excerpt: "Ready {date} <original>"' }));
      expect(html).toContain('Ready {date} &lt;original&gt;');
      const form = renderToStaticMarkup(React.createElement(LinkStepForm, {
        id: "link", item: { id: "e", title: "Ready", kind: "project", skills: [], status: "self_reported", added_on: "2026-11-19" },
        ctx: { userPosted: [], journalIds: [], savedIds: [], today: "2026-11-19" }, onLinked() {},
      }));
      expect(form).toContain(translate(locale, "Link {title} to a preparation step", { title: "Ready" }));
      expect(form).toContain(translate(locale, "Link evidence to this step"));
    });
  }
});

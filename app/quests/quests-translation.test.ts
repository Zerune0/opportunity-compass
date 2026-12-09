import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dictionaries, translate, translateLabel, type Locale, type MessageKey } from "@/messages/catalog";
import { loadCatalog, loadSampleProfiles } from "../../lib/data";
import type { JournalEntry, Opportunity, ResourceGrant, StudentProfile } from "../../lib/types";
import { useQuestContext } from "./use-quest-context";
import QuestBoard from "./page";
import OpportunityArchive from "./archive/page";
import { QuestTable } from "./QuestTable";
import { SavedComparison } from "./saved-comparison";
import { explainCatalog } from "./board-model";
import { QuestDetails } from "./[id]/quest-details";
import { OrganizerQuestions } from "./organizer-questions-panel";
import { buildOrganizerQuestions } from "./organizer-questions";
import { tasksFromPreparation } from "./[id]/journal-button";
import { splitTaskTitle } from "./journal-task-title";
import { JournalEntryCard } from "../journal/JournalEntryCard";

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

/**
 * Quest Board, Classic table, saved comparison, archive and every Quest details page rendered in Chinese and Spanish.
 * Catalog data (titles, organizers, summaries, requirement labels, official excerpts) and engine sentences without a
 * shared translation stay English and must be inside an element marked lang="en"; every other visible text and
 * accessible attribute must be translated: no English Quest-page UI string may remain outside lang="en".
 */
let locale: Locale = "en";
vi.mock("@/components/rpg/translation", async () => {
    const actual = await vi.importActual<typeof import("@/components/rpg/translation")>("@/components/rpg/translation");
    return {
        ...actual,
        useTranslation: () => ({ locale, t: (key: MessageKey, values?: Record<string, string | number>) => translate(locale, key, values), label: (text: string) => translateLabel(locale, text) }),
        T: ({ id, values }: { id: MessageKey; values?: Record<string, string | number> }) => React.createElement("span", { lang: locale }, translate(locale, id, values)),
    };
});
/** The board reads filters from the URL after hydration; static rendering uses this override instead. */
let boardQuery: string | null = null;
vi.mock("./board-discovery", async () => {
    const actual = await vi.importActual<typeof import("./board-discovery")>("./board-discovery");
    return { ...actual, readBoardQuery: (search: string, defaults: Parameters<typeof actual.readBoardQuery>[1]) => actual.readBoardQuery(boardQuery ?? search, defaults) };
});
vi.mock("./use-quest-context", () => ({
    sourceLabels: { official: "Official organizer", trusted_aggregator: "Trusted aggregator", user_posted: "User posted" },
    useQuestContext: vi.fn(),
}));
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const catalog = loadCatalog().opportunities;
const maya = loadSampleProfiles().profiles.find(p => p.id === "sample-maya")!;
const today = "2026-12-01";
/** A fictional approved, simulated grant so the "Support received" list renders. */
const grant: ResourceGrant = { id: "grant-fixture", student_id: maya.id, opportunity_id: null, type: "device", status: "approved", provider: "Fixture Library", is_sample: true, device: "laptop" };
/** Fictional local records (Quest Creator post and organizer demo copy): their tags and source lines must translate too. */
const posted: Opportunity = {
    ...catalog[0], id: "sample-post-fixture-i18n", title: "Fixture Club Quest", organizer: "Fixture club", official_url: "https://example.com/fixture",
    is_sample: true, source_tier: "user_posted", posted_by: "sample-publisher-fixture", deadline: "2026-12-05",
};
const demoCopy: Opportunity = { ...posted, id: "placeholder-fixture-i18n", posted_by: null, location: { format: "in_person", country: null, state: null, city: null } };
const pastDeadline: Opportunity = { ...catalog[0], id: "fixture-archived-i18n", title: "Fixture Archived Quest", deadline: "2026-01-10" };
const fullCatalog = [...catalog, posted, demoCopy, pastDeadline];

function setContext(profile: StudentProfile | null, saved: string[] = []) {
    vi.mocked(useQuestContext).mockReturnValue({
        catalog: fullCatalog, saved, profile, grants: profile ? [grant] : [], today, loaded: true, setSaved: () => {},
    } as ReturnType<typeof useQuestContext>);
}
function render(element: React.ReactElement, language: Locale): string {
    locale = language;
    try { return renderToStaticMarkup(element); } finally { locale = "en"; }
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const UI_ATTRIBUTES = ["aria-label", "placeholder", "title", "data-label", "label"];
/** Text and accessible attributes outside any lang="en" element, one string per text run / attribute. */
function translatableText(html: string): string[] {
    const out: string[] = [];
    const stack: { name: string; en: boolean }[] = [];
    const inEnglish = () => stack.some(entry => entry.en);
    const decode = (value: string) => value.replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    for (const [, close, name, attrs, text] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g)) {
        if (text !== undefined) { if (!inEnglish() && text.trim()) out.push(decode(text)); continue; }
        const tag = name.toLowerCase();
        if (close) {
            const index = stack.map(entry => entry.name).lastIndexOf(tag);
            if (index >= 0) stack.length = index;
            continue;
        }
        const en = /(?:^|\s)lang="en"/.test(attrs);
        if (!en && !inEnglish()) for (const attr of UI_ATTRIBUTES) {
            const match = attrs.match(new RegExp(`(?:^|\\s)${attr}="([^"]*)"`));
            if (match) out.push(decode(match[1]));
        }
        if (!VOID.has(tag) && !attrs.trimEnd().endsWith("/")) stack.push({ name: tag, en });
    }
    return out;
}

/**
 * The English wording of every Quest-page message (and the shared messages these pages use) that reads differently in
 * the target language. Placeholders split a template into fragments; only fragments long enough to be meaningful
 * are checked, and short words are matched as whole words.
 */
const SHARED_KEYS = ["Quest Board", "Source & verification", "Official page:", "The organizer says", "Our note",
    "Sample opportunity from the organizer demo · not a real listing", "User-posted · not verified against an official site · Sample",
    "Evidence-building step — not a prerequisite", "Online option", "Other option"] as MessageKey[];
function englishUiStrings(target: Locale): string[] {
    const keys = (Object.keys(dictionaries.en) as MessageKey[]).filter(key => key.startsWith("quests.") || SHARED_KEYS.includes(key));
    const fragments = new Set<string>();
    for (const key of keys) {
        if (dictionaries.en[key] === dictionaries[target][key]) continue;
        for (const part of dictionaries.en[key].split(/\{\w+\}/)) {
            const fragment = part.trim().replace(/^[.,;:()·—\s]+|[.,;:()·—\s]+$/g, "");
            if ((fragment.match(/[a-z]/gi) ?? []).length >= 4) fragments.add(fragment);
        }
    }
    // "About / 关于本站" style bilingual links: the English half alone.
    return [...fragments].filter(fragment => !/^[A-Z]{2,}$/.test(fragment));
}
function leftovers(html: string, target: Locale): string[] {
    // Accessible names such as "收藏机会: <title>" repeat a catalog title, which is data and stays English.
    const titles = fullCatalog.map(o => o.title).sort((x, y) => y.length - x.length);
    const texts = translatableText(html).map(text => titles.reduce((rest, title) => rest.split(title).join(" "), text));
    const found = new Set<string>();
    for (const fragment of englishUiStrings(target)) {
        const pattern = new RegExp(`(^|[^A-Za-z])${fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z])`);
        for (const text of texts) if (pattern.test(text)) found.add(`${fragment} ← ${text.slice(0, 120)}`);
    }
    // Chinese has no Latin words of its own: any two English words in a row outside lang="en" are a leftover too
    // (catches English that has no message key at all). Two-letter codes such as "US", "CA" are data, not words.
    if (target === "zh") for (const text of texts) {
        const words = text.match(/[A-Za-z][a-z]+(?:[ -][A-Za-z][a-z]+)+/g);
        if (words) found.add(`English words "${words.join(" | ")}" ← ${text.slice(0, 120)}`);
    }
    return [...found];
}

describe.each(["zh", "es"] as const)("Quest pages in %s", (language) => {
    it("Quest Board cards (with and without a profile, every filter note shown) have no English UI left", () => {
        // Every filter on, so every filter note and active-filter label renders.
        boardQuery = "q=a&maxFee=500&closingSoon=1&category=research&field=computer_science&country=US&state=CA&hours=40&grade=11&remote=1&free=1&savedOnly=1&sort=match";
        try {
            for (const profile of [null, maya]) {
                setContext(profile, [pastDeadline.id, catalog[0].id]);
                const html = render(React.createElement(QuestBoard), language);
                expect(html).toContain(translate(language, "quests.board.hoursNote"));
                expect(leftovers(html, language)).toEqual([]);
            }
        } finally { boardQuery = null; }
        for (const profile of [null, maya]) {
            setContext(profile, [catalog[0].id]);
            const html = render(React.createElement(QuestBoard), language);
            expect(leftovers(html, language)).toEqual([]);
            expect(html).toContain(`lang="${language}"`);
            // Catalog titles stay as written and are marked English.
            expect(html).toMatch(/<a(?=[^>]* lang="en")(?=[^>]* aria-haspopup="dialog")[^>]* href="\/quests\/[^"]+">/);
        }
    });

    it("Classic table and saved comparison have no English UI left; save buttons' names start with the visible text", () => {
        const items = [catalog[0], catalog[1], posted, demoCopy];
        for (const profile of [null, maya]) {
            const explanations = explainCatalog(items, profile, [], today);
            const table = render(React.createElement(QuestTable, { items, explanations, hasProfile: !!profile, showReasons: false, saved: [catalog[0].id], loaded: true, today, onToggleSaved: () => {} }), language);
            expect(leftovers(table, language)).toEqual([]);
            for (const [, name, text] of table.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([^<]*)<\/button>/g)) expect(name.startsWith(text)).toBe(true);
            const comparison = render(React.createElement(SavedComparison, { context: { catalog: fullCatalog, saved: [catalog[0].id, catalog[1].id, posted.id], profile, grants: profile ? [grant] : [], today }, enabled: true }), language);
            expect(comparison).toContain("<table");
            expect(leftovers(comparison, language)).toEqual([]);
        }
    });

    it("archive page has no English UI left", () => {
        setContext(null, [pastDeadline.id]);
        const html = render(React.createElement(OpportunityArchive), language);
        expect(html).toContain("Fixture Archived Quest");
        expect(leftovers(html, language)).toEqual([]);
    });

    it("every Quest details page (catalog and local records, with and without a profile) has no English UI left", () => {
        for (const profile of [null, maya]) {
            setContext(profile, []);
            for (const o of fullCatalog) {
                const html = render(React.createElement(QuestDetails, { id: o.id }), language);
                expect(leftovers(html, language), `${o.id} (${profile ? "Maya" : "no profile"})`).toEqual([]);
            }
        }
        setContext(null);
        expect(leftovers(render(React.createElement(QuestDetails, { id: "no-such-opportunity" }), language), language)).toEqual([]);
    });

    it("organizer questions: profile updates translated, the draft to the organizer stays English and is marked so", () => {
        const draft = buildOrganizerQuestions(catalog[0], null, ["profile.grade", "profile.transport", "opportunity.deadline"], null);
        const html = render(React.createElement(OrganizerQuestions, { opportunity: catalog[0], draft }), language);
        expect(leftovers(html, language)).toEqual([]);
        expect(html).toMatch(/<textarea[^>]*lang="en"/);
        expect(html).toContain("Subject: Questions about");
    });
});

describe("Quest pages keep machine values and data unchanged across languages", () => {
    it("select option values and URL parameters are the same in every language", () => {
        setContext(maya, [catalog[0].id]);
        const values = (html: string) => [...html.matchAll(/<option[^>]*value="([^"]*)"/g)].map(m => m[1]);
        const en = render(React.createElement(QuestBoard), "en");
        for (const language of ["zh", "es"] as const) expect(values(render(React.createElement(QuestBoard), language))).toEqual(values(en));
    });

    it("journal tasks store the English marker in every language; the Journal shows it translated", () => {
        const withPrep = catalog.find(o => o.preparation.some(item => item.required_for_application !== true))!;
        const item = withPrep.preparation.find(p => p.required_for_application !== true)!;
        // The stored titles do not depend on the language (saved Journals and backups stay compatible).
        const stored = tasksFromPreparation(withPrep);
        expect(stored.find(task => task.prep_item_id === item.id)!.title).toBe(`${item.title} (suggested)`);
        const entry: JournalEntry = {
            id: "journal-fixture", profile_id: maya.id, opportunity_id: withPrep.id, added_on: today, application: "preparing", submitted_on: null,
            eligibility_confirmation: "unconfirmed", decision: "pending", participated: null, history: [], tasks: stored, material_ids: [], official_url: withPrep.official_url,
        };
        const card = (language: Locale) => render(React.createElement(JournalEntryCard, { entry, opportunity: withPrep, profileId: maya.id, today, onChange: () => {} }), language);
        expect(card("en")).toContain(`<span>${escapeHtml(item.title)} (suggested)</span>`);
        const zhCard = card("zh");
        expect(zhCard).toContain(`<span><span lang="en">${escapeHtml(item.title)}</span>（建议）</span>`);
        expect(zhCard).not.toContain("(suggested)");
        expect(card("es")).toContain(`<span lang="en">${escapeHtml(item.title)}</span> (sugerido)`);
        expect(splitTaskTitle(`${item.title} (suggested)`)).toEqual({ title: item.title, suggested: true });
        expect(splitTaskTitle(item.title)).toEqual({ title: item.title, suggested: false });
    });

    it("English output is unchanged by the translation layer (spot checks)", () => {
        setContext(null);
        const html = render(React.createElement(QuestBoard), "en");
        expect(html).toMatch(/<h1[^>]*>.*Quest Board<\/h1>/);
        expect(html).toContain("Search opportunities");
        expect(html).not.toContain('lang="zh"');
    });
});

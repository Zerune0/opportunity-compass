import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import data from "../../data/opportunities.json";
import type { Opportunity, JournalEntry } from "../../lib/types";
import { archivedCatalog, opportunityStatus } from "./catalog-lifecycle";
import { emptyFilters, filterCatalog } from "./board-model";
import { useQuestContext } from "./use-quest-context";
import QuestBoard from "./page";
import OpportunityArchive from "./archive/page";
import { QuestDetails } from "./[id]/quest-details";
import { JournalEntryCard } from "../journal/JournalEntryCard";

vi.mock("./use-board-query", () => ({ useBoardQuery: () => "?sample=1" }));
vi.mock("./use-quest-context", () => ({
    sourceLabels: { official: "Official organizer", trusted_aggregator: "Trusted aggregator", user_posted: "User posted" },
    useQuestContext: vi.fn(),
}));
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// Synthetic cycle of a catalog record; never exported as verified opportunity data.
const old: Opportunity = { ...(data[0] as Opportunity), id: "fixture-old-cycle", title: "Fixture past cycle", deadline: "2026-11-29", is_sample: true };
const current: Opportunity = { ...old, id: "fixture-current", title: "Fixture current cycle", deadline: "2026-11-30" };
const unknown: Opportunity = { ...old, id: "fixture-unknown", title: "Fixture unknown date", deadline: null };
function context(loaded = true) {
    vi.mocked(useQuestContext).mockReturnValue({ catalog: [old, current, unknown], saved: [old.id], profile: null, grants: [], today: loaded ? "2026-11-30" : "", loaded, setSaved: () => {} });
}

describe("recorded cycle lifecycle", () => {
    it.each([
        ["2026-11-29", "2026-11-30", "archived"],
        ["2026-11-30", "2026-11-30", "active"],
        ["2026-12-01", "2026-11-30", "active"],
        [null, "2026-11-30", "active"],
        ["2026-02-30", "2026-11-30", "active"],
        ["2026-11-29", "", "active"],
        ["2026-11-29", "2026-11-31", "active"],
        ["2028-02-29", "2028-03-01", "archived"],
    ])("%s relative to %s is %s", (deadline, today, expected) => {
        expect(opportunityStatus({ deadline }, today as string)).toBe(expected);
    });
    it("removes expired cycles even for saved-only filters; archive retains the same object", () => {
        const catalog = [old, current, unknown];
        expect(filterCatalog(catalog, emptyFilters, [old.id], "2026-11-30")).toEqual([current, unknown]);
        expect(filterCatalog(catalog, { ...emptyFilters, savedOnly: true }, [old.id], "2026-11-30")).toEqual([]);
        expect(archivedCatalog(catalog, "2026-11-30")).toEqual([old]);
        expect(archivedCatalog(catalog, "2026-11-30")[0]).toBe(old);
        expect(catalog).toEqual([old, current, unknown]);
    });
    it("archive sorts newest recorded deadline first without mutating input", () => {
        const earlier = { ...old, id: "fixture-earlier", deadline: "2026-10-01" };
        const catalog = [earlier, old];
        expect(archivedCatalog(catalog, "2026-11-30").map(item => item.id)).toEqual([old.id, earlier.id]);
        expect(catalog).toEqual([earlier, old]);
    });
});

describe("archive and retained detail rendering", () => {
    it("waits for the local date before rendering board or archive records", () => {
        context(false);
        for (const Page of [QuestBoard, OpportunityArchive]) {
            const html = renderToStaticMarkup(React.createElement(Page));
            expect(html).toContain("Loading");
            expect(html).not.toContain(old.title);
        }
    });
    it("board excludes expired records and links to the archive", () => {
        context();
        const html = renderToStaticMarkup(React.createElement(QuestBoard));
        expect(html).not.toContain(old.title);
        expect(html).toContain(current.title);
        expect(html).toContain(unknown.title);
        expect(html).toContain('href="/quests/archive"');
    });
    it("archive links to retained details and warns about future-cycle uncertainty", () => {
        context();
        const html = renderToStaticMarkup(React.createElement(OpportunityArchive));
        expect(html).toContain(old.title);
        expect(html).not.toContain(current.title);
        expect(html).toContain(`href="/quests/${old.id}"`);
        expect(html).toContain("Saved in this browser");
        expect(html).toContain("No next-cycle date is assumed");
    });
    it("old detail URL still resolves with a closed-cycle warning", () => {
        context();
        const html = renderToStaticMarkup(React.createElement(QuestDetails, { id: old.id }));
        expect(html).toContain(old.title);
        expect(html).toContain("Archived cycle: the recorded application deadline has passed");
        expect(html).not.toContain("Opportunity not found");
    });
    it("existing Journal card can still resolve the archived record and preserve history", () => {
        const entry: JournalEntry = { id: "fixture-journal", profile_id: "fixture-student", opportunity_id: old.id, added_on: "2026-11-20", application: "preparing", submitted_on: null, eligibility_confirmation: "unconfirmed", decision: "pending", participated: null, history: [], tasks: [], material_ids: [], official_url: old.official_url };
        const before = JSON.stringify(entry);
        const html = renderToStaticMarkup(React.createElement(JournalEntryCard, { entry, opportunity: old, profileId: "fixture-student", today: "2026-11-30", onChange: () => {} }));
        expect(html).toContain(old.title);
        expect(JSON.stringify(entry)).toBe(before);
    });
});

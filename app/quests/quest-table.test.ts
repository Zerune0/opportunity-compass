import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { markupControls } from "@/components/rpg/markup-controls";
import { localRecordTag } from "../../lib/sample-origin";
import type { Opportunity, StudentProfile } from "../../lib/types";
import { explainCatalog, orderPreparedCatalog } from "./board-model";
import { useQuestContext } from "./use-quest-context";
import { useBoardQuery } from "./use-board-query";
import QuestBoard from "./page";
import { QuestTable } from "./QuestTable";

vi.mock("./use-board-query", () => ({ useBoardQuery: vi.fn() }));
vi.mock("./use-quest-context", () => ({
    sourceLabels: { official: "Official organizer", trusted_aggregator: "Trusted aggregator", user_posted: "User posted" },
    useQuestContext: vi.fn(),
}));
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// Fictional fixtures only; not real opportunities.
const official: Opportunity = {
    id: "fixture-official", title: "Fixture Robotics Camp", organizer: "Fixture Robotics League",
    category: "summer_program", fields: ["computer_science"], summary: "Fictional official fixture.",
    official_url: "https://fixture-league.edu/camp", verified_on: "2026-11-10", verified_by: "Fixture",
    deadline: "2026-12-01", location: { format: "online", country: null, state: null, city: null },
    cost: { fee_usd: 0, requires_travel_expense: false }, time_commitment: { hours_per_week: 3, total_weeks: 6 },
    required_devices: [], preparation: [], is_sample: false, source_tier: "official",
    requirements: [{ id: "req-grade", type: "grade", min: 9, max: 12, label: "Grades 9–12", hard: true, source_text: "Grades 9-12." }],
};
/** A user-posted sample (what Quest Creator stores): no official link may be shown for it. */
const posted: Opportunity = {
    ...official, id: "sample-post-fixture-table", title: "Fixture Club Quest", organizer: "Fixture club",
    official_url: "https://example.com/fixture-club", is_sample: true, source_tier: "user_posted", posted_by: "sample-publisher-fixture",
    location: { format: "in_person", country: "US", state: "CA", city: "Example City" }, deadline: "2026-12-20",
};
const catalog = [posted, official];
const today = "2026-11-19";
const profile: StudentProfile = { id: "fixture-student", display_name: "Fixture Student", is_sample: true, grade: 10, interests: ["computer_science"], evidence: [] };

function cards(p: StudentProfile | null = null, list: Opportunity[] = catalog, query = ""): string {
    vi.mocked(useBoardQuery).mockReturnValue(query);
    vi.mocked(useQuestContext).mockReturnValue({
        catalog: list, saved: query.includes("savedOnly") ? [official.id, posted.id] : [official.id], profile: p, grants: [], today, loaded: true, setSaved: () => {},
    } as ReturnType<typeof useQuestContext>);
    return renderToStaticMarkup(React.createElement(QuestBoard));
}
function table(p: StudentProfile | null = null): string {
    const explanations = explainCatalog(catalog, p, [], today);
    const items = orderPreparedCatalog(catalog, "deadline", !!p, explanations);
    return renderToStaticMarkup(React.createElement(QuestTable, {
        items, explanations, hasProfile: !!p, showReasons: false, saved: [official.id], loaded: true, today, onToggleSaved: () => {},
    }));
}

describe("Quest Board: Classic table and Adventure cards show the same opportunities and controls", () => {
    const cardHtml = cards();
    const sampleHtml = cards(null, catalog, "?sample=1");
    const savedHtml = cards(null, catalog, "?savedOnly=1");
    const tableHtml = table();

    it("keeps real and sample cards in separate browse scopes", () => {
        expect(cardHtml).toContain(official.title);
        expect(cardHtml).not.toContain(posted.title);
        expect(sampleHtml).toContain(posted.title);
        expect(sampleHtml).not.toContain(official.title);
        expect(cardHtml).toContain("1 real · 1 sample");
    });

    it("renders cards before the view preference is read (the board's existing look)", () => {
        expect(cardHtml).toMatch(/class="rpg-route-grid[ "]/);
        expect(cardHtml).not.toContain("<table");
    });

    it("has every title link, save button and source marker in both views", () => {
        // The accessible name starts with the visible button text (WCAG 2.5.3): "Save opportunity" on cards, "Save" in the table.
        for (const [html, saveText] of [[cardHtml + sampleHtml, "Save opportunity"], [tableHtml, "Save"]] as const) {
            const controls = markupControls(html);
            for (const o of catalog) {
                expect(html).toMatch(new RegExp(`href="/quests/${encodeURIComponent(o.id)}(?:[?][^"]*)?"`));
                expect(html).toContain(o.title);
                expect(html).toContain(o.organizer);
            }
            expect(controls).toContain("button: Saved: Fixture Robotics Camp");
            expect(controls).toContain(`button: ${saveText}: Fixture Club Quest`);
            expect(html).toContain(localRecordTag(posted)!);
        }
        // Both views keep only the official link (details on hover in the table and on the details page) and say when
        // there is no official page.
        // Neither view spells out who verified it and when (that is on the details page, behind a small toggle).
        expect(cardHtml).not.toContain("Official organizer");
        expect(sampleHtml).toContain("<dt>Source</dt><dd>User posted</dd>");
        expect(cardHtml).toContain(">Official application</a>");
        expect(sampleHtml).toContain("No official page");
        expect(tableHtml).toContain(">Official application</a>");
        expect(tableHtml).toMatch(/title="Official organizer\. Verified: \d{4}-\d{2}-\d{2}"/);
        expect(tableHtml).toContain("No official page");
    });

    it("keeps the official-link rule: only the official opportunity links out, never example.com", () => {
        for (const html of [cardHtml + sampleHtml, tableHtml]) {
            expect(html).toContain('href="https://fixture-league.edu/camp"');
            expect(html).not.toContain("example.com");
        }
    });

    it("shows the same format, location, deadline and fee text on cards and rows", () => {
        for (const text of ["Online", "In person; Example City, CA, US", "2026-12-01", "Free", "3 h/week; 6 weeks"]) expect(cardHtml + sampleHtml).toContain(text);
        // The table puts weekly hours and duration on two lines of one "Time" cell.
        for (const text of ["Online", "In person; Example City, CA, US", "2026-12-01", "Free", "3 h/week<br/>6 weeks"]) expect(tableHtml).toContain(text);
    });

    it("keeps the card order as the row order", () => {
        // User-posted records sort after official ones in both views (catalog lists the posted one first).
        expect(tableHtml.indexOf(official.title)).toBeLessThan(tableHtml.indexOf(posted.title));
        expect(savedHtml).toContain(posted.title);
        expect(savedHtml.indexOf(official.title)).toBeLessThan(savedHtml.indexOf(posted.title));
    });

    it("is an accessible table with a caption and scoped headers", () => {
        expect(tableHtml).toContain("<caption>Opportunities, in the current order<span");
        expect(tableHtml).toContain("Unknown: confirm with the organizer.</span></caption>");
        expect(tableHtml).toContain('<th scope="col" class="rpg-classic-table__first">Opportunity</th>');
        expect(tableHtml).toContain('<th scope="row">');
        expect(tableHtml).toContain('data-label="Time"');
    });

    it("has no Eligibility or Reachability columns without a profile", () => {
        expect(tableHtml).not.toContain("Eligibility");
        expect(tableHtml).not.toContain("Reachability");
    });

    it("shows Eligibility and Reachability from the same explanations the cards use when there is a profile", () => {
        const html = table(profile);
        expect(html).toContain('<th scope="col">Eligibility</th>');
        expect(html).toContain('<th scope="col">Reachability</th>');
        const explanations = explainCatalog(catalog, profile, [], today);
        const labels = { eligible: "Eligible", not_eligible: "Not eligible", unknown: "Unknown" } as const;
        for (const o of catalog) {
            const e = explanations.get(o.id)!;
            expect(html).toContain(`<td data-label="Eligibility">${labels[e.eligibility_overall]}</td>`);
        }
    });
});

describe("Quest Board paging: ten results at a time", () => {
    // Thirteen fictional official fixtures with distinct deadlines, so the deadline order is predictable.
    const many: Opportunity[] = Array.from({ length: 13 }, (_, i) => ({
        ...official, id: `fixture-paged-${i}`, title: `Fixture Paged Quest ${String(i).padStart(2, "0")}`,
        deadline: `2026-12-${String(i + 2).padStart(2, "0")}`,
    }));

    it("renders the first 10 cards, the count line and one Show more button", () => {
        const html = cards(null, many);
        expect(html.match(/data-board-index="/g)).toHaveLength(10);
        for (const o of many.slice(0, 10)) expect(html).toContain(o.title);
        for (const o of many.slice(10)) expect(html).not.toContain(o.title);
        expect(html).toContain("Showing 10 of 13 opportunities.");
        expect(markupControls(html).filter(c => /^button: Show \d+ more/.test(c))).toEqual(["button: Show 3 more (3 left)"]);
    });

    it("has no Show more button when everything fits", () => {
        const html = cards(null, many.slice(0, 10));
        expect(html).toContain("10 opportunities.");
        expect(html).not.toContain("more (");
    });

    it("the table marks every row with its position, like the cards, so focus can move to the first new one", () => {
        const explanations = explainCatalog(many, null, [], today);
        const html = renderToStaticMarkup(React.createElement(QuestTable, {
            items: many.slice(0, 10), explanations, hasProfile: false, showReasons: false, saved: [], loaded: true, today, onToggleSaved: () => {},
        }));
        expect(html.match(/<tr data-board-index="/g)).toHaveLength(10);
        expect(html).toContain('data-board-index="9"');
    });
});

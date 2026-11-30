import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deadlineNotice } from "./deadline-notice";
import { ClosingSoonTag } from "./closing-soon-tag";
import { QuestTable } from "./QuestTable";
import catalog from "../../data/opportunities.json";
import type { Opportunity } from "../../lib/types";
import { emptyFilters } from "./board-model";
import { readBoardQuery, writeBoardQuery } from "./board-discovery";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

describe("14-day closing notices", () => {
    it.each([
        ["2026-11-29", null],
        ["2026-11-30", "Closes today — confirm time"],
        ["2026-12-01", "Closing soon · 1 day"],
        ["2026-12-14", "Closing soon · 14 days"],
        ["2026-12-15", null],
        [null, null],
        ["2026-02-30", null],
    ])("handles the inclusive boundary for %s", (deadline, expected) => {
        expect(deadlineNotice(deadline, "2026-11-30")).toBe(expected);
    });
    it("waits for a known local date and handles a leap day", () => {
        expect(deadlineNotice("2026-12-01", "")).toBeNull();
        expect(deadlineNotice("2026-12-01", "bad-date")).toBeNull();
        expect(deadlineNotice("2028-03-01", "2028-02-28")).toBe("Closing soon · 2 days");
    });
    it("renders the same warning and time caveat in the shared tag and Classic table", () => {
        const opportunity = { ...catalog[0], id: "synthetic-deadline-fixture", deadline: "2026-12-14" } as Opportunity;
        const tag = renderToStaticMarkup(React.createElement(ClosingSoonTag, { deadline: opportunity.deadline, today: "2026-11-30" }));
        const table = renderToStaticMarkup(React.createElement(QuestTable, { items: [opportunity], explanations: new Map(), hasProfile: false, showReasons: false, saved: [], loaded: true, today: "2026-11-30", onToggleSaved() {} }));
        expect(tag).toContain("Closing soon · 14 days");
        expect(tag).toContain("rpg-tag--warning");
        expect(tag).toContain("official closing time and time zone");
        expect(table).toContain(tag);
    });
    it("does not label unknown, expired or distant deadlines", () => {
        for (const deadline of [null, "2026-11-29", "2026-12-15"]) {
            expect(renderToStaticMarkup(React.createElement(ClosingSoonTag, { deadline, today: "2026-11-30" }))).toBe("");
        }
    });
    it("keeps existing search and filters when a category shortcut is selected or cleared", () => {
        const original = readBoardQuery("?q=biology&remote=1&campaign=school&sort=match", emptyFilters);
        const selected = writeBoardQuery("?campaign=school", { ...original.filters, category: "research" }, original.sort);
        const selectedState = readBoardQuery("?" + selected, emptyFilters);
        expect(selectedState.filters).toMatchObject({ q: "biology", remote: true, category: "research" });
        expect(selectedState.sort).toBe("match");
        expect(new URLSearchParams(selected).get("campaign")).toBe("school");
        const cleared = readBoardQuery("?" + writeBoardQuery(selected, { ...selectedState.filters, category: "" }, selectedState.sort), emptyFilters);
        expect(cleared.filters).toMatchObject({ q: "biology", remote: true, category: "" });
    });
});

describe("closing-soon window", () => {
  it("labels exactly CLOSING_SOON_DAYS days ahead and not one more", async () => {
    const { CLOSING_SOON_DAYS, deadlineNotice } = await import("./deadline-notice");
    expect(CLOSING_SOON_DAYS).toBe(14);
    expect(deadlineNotice("2026-12-14", "2026-11-30")).toBe(`Closing soon · ${CLOSING_SOON_DAYS} days`);
    expect(deadlineNotice("2026-12-15", "2026-11-30")).toBeNull();
  });
});

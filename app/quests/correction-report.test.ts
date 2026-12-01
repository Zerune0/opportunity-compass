import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildCorrectionReport, correctionFields } from "./correction-report";
import { CorrectionReportPanel } from "./correction-report-panel";

const opportunity = { id: "fixture-机会 & lab", title: "Fixture opportunity", official_url: "https://example.com/official?cycle=2027&lang=en" };
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

describe("public correction drafts", () => {
    it.each(Object.keys(correctionFields))("round-trips the chosen %s field and Unicode note", field => {
        const note = "官网写明 12 月 5 日截止，请复查：https://example.com/?a=1&b=2#dates";
        const report = buildCorrectionReport(opportunity, field, note)!;
        const url = new URL(report.url);
        expect(url.origin + url.pathname).toBe("https://github.com/Zerune0/opportunity-compass/issues/new");
        expect(url.searchParams.get("body")).toBe(report.body);
        expect(url.searchParams.get("title")).toBe(report.title);
        expect(report.body).toContain(`Field: ${correctionFields[field as keyof typeof correctionFields]}`);
        expect(report.body).toContain(note);
        expect(report.body).toContain(opportunity.official_url);
    });
    it("blocks inherited keys, invalid fields, empty, short and overlong reports", () => {
        for (const field of ["toString", "__proto__", "", "citizenships"]) expect(buildCorrectionReport(opportunity, field, "A sufficiently detailed report")).toBeNull();
        for (const note of ["", "   ", "too short", "x".repeat(1001)]) expect(buildCorrectionReport(opportunity, "deadline", note)).toBeNull();
        expect(buildCorrectionReport(opportunity, "deadline", "x".repeat(1000))).not.toBeNull();
    });
    it("only selects catalog identifiers, never extra profile or store properties", () => {
        const extra = { ...opportunity, profile: { email: "private@example.com" }, grants: ["private grant"], journal: "private note", evidence: "private transcript" };
        const report = buildCorrectionReport(extra, "deadline", "The public deadline needs reviewing.")!;
        expect(report.body).not.toMatch(/private@example|private grant|private note|private transcript/);
    });
    it("quotes multiline input without introducing a report heading", () => {
        const report = buildCorrectionReport(opportunity, "other", "Review this line\n# Replacement heading\n\u0000End of explanation")!;
        expect(report.body).toContain("> # Replacement heading");
        expect(report.body).not.toContain("\u0000");
    });
    it("initial panel has no outgoing report link, receipt or automatic submission", () => {
        const html = renderToStaticMarkup(React.createElement(CorrectionReportPanel, { opportunity }));
        expect(html).toContain("Nothing is submitted here");
        expect(html).toContain("Information to correct");
        expect(html).not.toContain("issues/new?");
        expect(html).not.toContain("Draft prepared");
    });
});

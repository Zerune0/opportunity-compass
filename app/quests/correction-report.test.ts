import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildCorrectionReport, correctionFields, correctionSummary, CORRECTION_URL_MAX } from "./correction-report";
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
    it("keeps every prepared GitHub link under the length GitHub accepts", () => {
        const long = { id: "x".repeat(80), title: "T".repeat(200), official_url: "https://example.com/" + "p".repeat(200) };
        for (const note of ["机".repeat(1000), "line\n".repeat(200), "😀".repeat(500), "官网".repeat(300)]) {
            const report = buildCorrectionReport(long, "deadline", note);
            if (report) expect(report.url.length).toBeLessThanOrEqual(CORRECTION_URL_MAX);
        }
        expect(buildCorrectionReport(long, "deadline", "机".repeat(1000))).toBeNull();
        expect(buildCorrectionReport(long, "deadline", "a".repeat(1000))).not.toBeNull();
    });
    it("removes bidirectional control characters that could disguise the text", () => {
        const report = buildCorrectionReport(opportunity, "other", "Deadline is \u202Eetad gnorw\u202C here \u2066x\u2069")!;
        expect(report.body).not.toMatch(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/);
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

describe("correction report summary line (shown once the draft is prepared)", () => {
    it("names the field and quotes a short note in full", () => {
        expect(correctionSummary("deadline", "  The deadline\nmoved to March.  ")).toBe("Field: Deadline · “The deadline moved to March.”");
    });
    it("cuts long notes at 60 characters with an ellipsis, without splitting characters", () => {
        const long = "a".repeat(59) + " 截止日期已经改了，请核对官网";
        const line = correctionSummary("cost", long);
        expect(line.startsWith("Field: Fees or travel costs · “")).toBe(true);
        expect(line.endsWith("…”")).toBe(true);
        expect(Array.from(line.slice(line.indexOf("“") + 1, line.indexOf("…"))).length).toBeLessThanOrEqual(60);
    });
    it("falls back to a neutral label for an unknown field", () => {
        expect(correctionSummary("profile", "Something else entirely.")).toBe("Field: Other opportunity information · “Something else entirely.”");
    });
});

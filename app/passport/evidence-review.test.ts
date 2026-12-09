import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { translate } from "@/messages/catalog";
import type { EvidenceItem } from "@/lib/types";
import { EvidenceReviewPanel } from "./EvidenceReviewPanel";

const item: EvidenceItem = {
  id: "fixture-evidence", title: "Fixture project", kind: "project", skills: ["coding"],
  status: "self_reported", url: "https://example.com/project", description: "A small project", added_on: "2026-12-01",
};
const render = (eligibility: Parameters<typeof EvidenceReviewPanel>[0]["eligibility"]) =>
  renderToStaticMarkup(React.createElement(EvidenceReviewPanel, { item, eligibility }));

describe("Passport evidence review interface", () => {
  it("does not offer a working submission to a minor or without a backend", () => {
    expect(render("minor")).toMatch(/<button disabled=""[^>]*>Submit for review<\/button>/);
    expect(render("minor")).toContain("ages 13–17");
    expect(render("adult")).toMatch(/<button disabled=""[^>]*>Submit for review<\/button>/);
    expect(render("adult")).toContain("Checking account eligibility");
    expect(render("adult")).toContain("Do not include contact details or other personal information.");
  });

  it("does not display Reviewed before server decisions are loaded", () => {
    const html = render("adult");
    expect(html).not.toContain("Reviewed · Opportunity Compass reviewer");
    expect(html).toContain("Submit for review");
  });

  it("has Chinese and Spanish translations with the same date parameter", () => {
    for (const locale of ["zh", "es"] as const) {
      expect(translate(locale, "passport.review.reviewed", { date: "2026-12-07" })).toContain("2026-12-07");
      expect(translate(locale, "passport.review.reviewed", { date: "2026-12-07" })).not.toBe(translate("en", "passport.review.reviewed", { date: "2026-12-07" }));
      expect(translate(locale, "passport.review.reason.link_unavailable")).not.toBe(translate("en", "passport.review.reason.link_unavailable"));
    }
  });
});

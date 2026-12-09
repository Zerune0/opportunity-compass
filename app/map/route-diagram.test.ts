/**
 * The Adventure Map's diagram (RouteDiagram.tsx) and route summary (RouteSummary.tsx), rendered to static HTML:
 * - each step button's aria-describedby points at text that says its dependencies ("Depends on …" / "No dependencies");
 * - start and destination are not tab stops, and exactly one step is;
 * - a step the engine could not classify is labelled "Unclear — confirm with the organizer", not "Team suggestion";
 * - the summary shows the deadline check in all three states, and a competition route's "not an official requirement"
 *   note outside the folded "Why this route".
 */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UNCLEAR_REQUIRED_RELATION } from "@/lib/path/plan";
import type { Route, RouteStep } from "@/lib/types";
import { RouteDiagram } from "./RouteDiagram";
import { RouteSummary } from "./RouteSummary";
import { deadlineStatus, stepKind, stepKindLabels } from "./step-details";

function step(id: string, extra: Partial<RouteStep> = {}): RouteStep {
  return {
    id, title: `Step ${id}`, prep_item_id: `prep-${id}`, depends_on: [], hours: 2, cost_usd: 0, skipped: false,
    skip_reason: null, satisfied_by_evidence_ids: [], relation: "Needed for the project.", official: "team_suggestion", ...extra,
  };
}

const steps = [
  step("a", { official: "official_requirement" }),
  step("b", { depends_on: ["a"] }),
  step("c", { depends_on: ["a", "b"], relation: UNCLEAR_REQUIRED_RELATION }),
];

function route(extra: Partial<Route> = {}): Route {
  return {
    id: "opp:learning_first", type: "learning_first", title: "Learning first", steps, total_hours: 6, total_cost_usd: 0,
    estimated_weeks: 2, feasible_by_deadline: true, rationale: "A steady route.", warnings: [], ...extra,
  };
}

const summary = (r: Route) => renderToStaticMarkup(React.createElement(RouteSummary, { route: r }));

// Vitest runs in node (no DOM): the static markup is simple enough to inspect with regular expressions.
function buttons(html: string) {
  return [...html.matchAll(/<button[^>]*data-map-id="([^"]+)"[^>]*>/g)].map((match) => {
    const tag = match[0];
    return {
      id: match[1],
      describedby: /aria-describedby="([^"]+)"/.exec(tag)?.[1],
      tabIndex: /tabindex="(-?\d)"/i.exec(tag)?.[1],
    };
  });
}

function textOf(html: string, id: string): string {
  const start = html.indexOf(`id="${id}"`);
  if (start < 0) return "";
  const open = html.indexOf(">", start) + 1;
  return html.slice(open, findClose(html, open)).replace(/<[^>]+>/g, "");
}

/** The end of the span that starts at `open` (spans nest only as plain <span> elements here). */
function findClose(html: string, open: number): number {
  let depth = 1;
  const pattern = /<span\b[^>]*>|<\/span>/g;
  pattern.lastIndex = open;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    depth += match[0] === "</span>" ? -1 : 1;
    if (depth === 0) return match.index;
  }
  return html.length;
}

const diagramHtml = (list: RouteStep[] = steps) => renderToStaticMarkup(React.createElement(RouteDiagram, {
  title: "Learning first", opportunityTitle: "Sample opportunity", profileName: "Maya",
  steps: list, stepTitle: (item: RouteStep) => item.title, onOpen: () => {},
}));

describe("RouteDiagram step buttons", () => {
  it("each button's description names its dependencies, or says it has none", () => {
    const html = diagramHtml();
    const found = buttons(html);
    expect(found.map((item) => item.id)).toEqual(["a", "b", "c"]);
    const descriptions = Object.fromEntries(found.map((item) => [item.id, textOf(html, item.describedby!)]));
    expect(descriptions).toEqual({
      a: "No dependencies",
      b: "Depends on: Step a",
      c: "Depends on: Step a, Step b",
    });
  });

  it("catalog titles inside the description are marked lang=en", () => {
    const html = diagramHtml();
    const id = buttons(html).find((item) => item.id === "b")!.describedby!;
    expect(html.slice(html.indexOf(`id="${id}"`))).toMatch(/^[^]*?<span lang="en">Step a<\/span>/);
  });

  it("only the first step is a tab stop; start and destination are not focusable", () => {
    const html = diagramHtml();
    expect(buttons(html).map((item) => item.tabIndex)).toEqual(["0", "-1", "-1"]);
    for (const id of ["map-start", "map-end"]) {
      const tag = new RegExp(`<div[^>]*data-map-id="${id}"[^>]*>`).exec(html)![0];
      expect(tag).not.toMatch(/tabindex/i);
    }
  });

  it("labels an unclear step 'Unclear — confirm with the organizer', in the node and in the legend", () => {
    const html = diagramHtml();
    expect(html).toContain("rpg-map-node--unclear");
    expect(html.match(/Unclear — confirm with the organizer/g)?.length).toBe(2);
    // Without an unclear step the legend does not list the kind.
    expect(diagramHtml([step("x", { official: "official_requirement" })])).not.toContain("Unclear — confirm");
  });
});

describe("stepKind", () => {
  it("separates unclear steps from team suggestions; done and official win", () => {
    expect(stepKind(step("1"))).toBe("suggestion");
    expect(stepKind(step("2", { relation: UNCLEAR_REQUIRED_RELATION }))).toBe("unclear");
    expect(stepKind(step("3", { official: "official_requirement", relation: UNCLEAR_REQUIRED_RELATION }))).toBe("official");
    expect(stepKind(step("4", { skipped: true, relation: UNCLEAR_REQUIRED_RELATION }))).toBe("done");
    expect(stepKind(step("5", { official: "application_step" }))).toBe("application");
    expect(stepKindLabels.unclear).toBe("Unclear — confirm with the organizer");
  });
});

describe("RouteSummary (Adventure view)", () => {
  it("shows the deadline check in all three states, like the Classic view", () => {
    expect(summary(route({ feasible_by_deadline: true }))).toContain("Fits deadline");
    expect(summary(route({ feasible_by_deadline: false }))).toContain("Exceeds deadline");
    expect(summary(route({ feasible_by_deadline: null }))).toContain("Deadline feasibility unknown");
    expect(deadlineStatus(null)).toEqual({ key: "Deadline feasibility unknown", tone: "neutral" });
  });

  it("keeps a competition route's note visible, outside the folded 'Why this route'", () => {
    const html = summary(route({ type: "competition" }));
    const note = html.indexOf("Not an official requirement of this opportunity.");
    expect(note).toBeGreaterThanOrEqual(0);
    const details = html.indexOf("<details");
    expect(note).toBeLessThan(details);
    expect(html.slice(details, html.indexOf("</details>"))).not.toContain("Not an official requirement");
    expect(summary(route())).not.toContain("Not an official requirement");
  });
});

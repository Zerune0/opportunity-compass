import { planRoutes } from "@/lib/path";
import type { Opportunity, PlanResult, PlanSnapshot, StudentProfile } from "@/lib/types";
import { nextSnapshot, planChanged, safeDiff } from "./plan-snapshots";

/**
 * Why linking existing evidence left the routes unchanged. Stored in English as the last line of the link snapshot's
 * trigger_detail (like every other replay line) and translated at display time (messages/engine.ts).
 */
export const LINK_NO_CHANGE_REASONS = {
  already_covered: "No route change: this step was already covered by your evidence before the link, so it was already skipped.",
  not_in_routes: "No route change: this evidence is linked to a step that is not in any current route, so there was nothing to skip.",
  blocked: "No route change: this opportunity has no routes right now (a required eligibility condition is not met), so the link cannot change them.",
} as const;

export type LinkNoChangeReason = (typeof LINK_NO_CHANGE_REASONS)[keyof typeof LINK_NO_CHANGE_REASONS];

const REASON_LINES: readonly string[] = Object.values(LINK_NO_CHANGE_REASONS);

/** The no-change reason stored in a snapshot's trigger_detail, if any (tolerates malformed stored values). */
export function linkNoChangeReason(triggerDetail: unknown): LinkNoChangeReason | null {
  if (typeof triggerDetail !== "string") return null;
  const line = triggerDetail.split("\n").map((item) => item.trim()).find((item) => REASON_LINES.includes(item));
  return (line as LinkNoChangeReason | undefined) ?? null;
}

/** When the plan did not change, say why, from the plan before the link (null when it did change). */
function unchangedReason(before: PlanResult, after: PlanResult, prepId: string): LinkNoChangeReason | null {
  const diff = safeDiff(before, after);
  if (!diff || planChanged(before, after, diff)) return null;
  if (before.status === "blocked") return LINK_NO_CHANGE_REASONS.blocked;
  const steps = before.routes.flatMap((route) => route.steps).filter((step) => step.prep_item_id === prepId);
  if (steps.length === 0) return LINK_NO_CHANGE_REASONS.not_in_routes;
  if (steps.every((step) => step.skipped)) return LINK_NO_CHANGE_REASONS.already_covered;
  return null;
}

/** Build snapshots from a successful explicit link action, without guessing its cause later. */
export function evidenceLinkSnapshots(
  latest: PlanSnapshot | null,
  before: StudentProfile,
  after: StudentProfile,
  opportunity: Opportunity,
  evidenceId: string,
  prepId: string,
  today: string,
  /** The verified catalog, so these snapshots plan the same routes as the map page (which passes it too). */
  catalog?: Opportunity[],
): PlanSnapshot[] {
  if (before.id !== after.id) return [];
  const evidence = after.evidence.find((item) => item.id === evidenceId);
  const previous = before.evidence.find((item) => item.id === evidenceId);
  const prep = opportunity.preparation.find((item) => item.id === prepId);
  const key = `${opportunity.id}:${prepId}`;
  if (!evidence || !previous || !prep || previous.prep_item_ids?.includes(key) || !evidence.prep_item_ids?.includes(key)) return [];
  const beforePlan = planRoutes(before, opportunity, { today, catalog });
  const afterPlan = planRoutes(after, opportunity, { today, catalog });
  const baseline = nextSnapshot(latest, beforePlan, before, opportunity, today);
  // Even if the step was already covered, preserve the actual link action, and record why the routes did not change.
  const updated = nextSnapshot(null, afterPlan, after, opportunity, today)!;
  const reason = unchangedReason(beforePlan, afterPlan, prepId);
  const lines = [
    `Linked existing evidence "${evidence.title}" to preparation step "${prep.title}" for "${opportunity.title}". No new evidence item was added.`,
    ...(reason ? [reason] : []),
  ];
  return [
    ...(baseline ? [baseline] : []),
    { ...updated, trigger: "evidence_edited", trigger_detail: lines.join("\n") },
  ];
}

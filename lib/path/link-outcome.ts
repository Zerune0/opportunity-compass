/**
 * classifyEvidenceLink(before, after, prepId) — 学生把已有证据关联到某个准备项之后，规划结果说明了什么（纯函数）。
 *
 * before / after 是关联前后各自的 planRoutes 结果（before 未知时传 null）。只看规划结果，不另判断证据是否覆盖：
 * - after 为 blocked → 'blocked'（没有路线，关联改变不了路线）；
 * - after 的任何路线里都没有 prep_item_id = prepId 的步骤 → 'not_in_routes'（没有可以跳过的步骤）；
 * - after 里这一步（任一路线）已跳过：before 里它也已跳过 → 'already_covered'（关联前就已被证据覆盖），
 *   否则 → 'now_covered'（是这次关联让它被跳过）；
 * - 其余 → 'still_listed'（路线仍列出这一步）。
 *
 * 页面用它决定关联后的提示（app/passport/LinkStepForm.tsx）和回放里「路线为什么没变」（app/map/evidence-link-snapshots.ts）。
 */
import type { PlanResult } from '../types';

export type EvidenceLinkOutcome = 'blocked' | 'not_in_routes' | 'already_covered' | 'now_covered' | 'still_listed';

function stepsFor(plan: PlanResult, prepId: string) {
  return plan.status === 'routes' ? plan.routes.flatMap((route) => route.steps).filter((step) => step.prep_item_id === prepId) : [];
}

export function classifyEvidenceLink(before: PlanResult | null, after: PlanResult, prepId: string): EvidenceLinkOutcome {
  if (after.status === 'blocked') return 'blocked';
  const steps = stepsFor(after, prepId);
  if (steps.length === 0) return 'not_in_routes';
  if (!steps.some((step) => step.skipped)) return 'still_listed';
  const wasSkipped = before !== null && stepsFor(before, prepId).some((step) => step.skipped);
  return wasSkipped ? 'already_covered' : 'now_covered';
}

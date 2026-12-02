/**
 * What-if 的三步（设置、结果、对比）在 URL 里的 ?step=（浏览器的「后退」回到上一步）。
 * 示例场景（./what-if.tsx）与导入名单（./imported/what-if-imported.tsx）共用。
 *
 * - 步骤条（./step-bar）：做过的步骤与当前步骤可以点；还没到过的步骤不能点（只是文字）。
 *   设置不合格时，第 2、3 步一律算「还没开始」，不能点（与第 1 步的「See results」同一条规则）。
 * - 直接打开 ?step=2 / 3 但设置不合格：退回第 1 步（replaceState，不多一条历史），在第 1 步显示问题（guardStep）。
 * - 每一步的 document.title：示例场景「Step 2 of 3: Results – Organizer (Simulated) – Opportunity Compass」，
 *   导入名单「Step 2 of 3: Results – Organizer – Opportunity Compass」（stepDocumentTitle；与各自的元数据标题一致）。
 * 纯函数（stepFromSearch、stepStates、guardStep、stepDocumentTitle）有测试；hook 只给客户端组件用。
 */
import { useCallback, useEffect, useState } from "react";

/** The page walks through three steps: settings, results, then comparison (and, for sample scenarios, applying). */
export type OrganizerStep = 1 | 2 | 3;

export const STEP_COUNT = 3;
const ALL_STEPS: readonly OrganizerStep[] = [1, 2, 3];

/** Reads ?step= (1 when missing or not 2 / 3). */
export function stepFromSearch(search: string): OrganizerStep {
  const v = new URLSearchParams(search).get("step");
  return v === "2" ? 2 : v === "3" ? 3 : 1;
}

/** completed / current can be clicked; upcoming (not reached yet, or settings not valid) is plain text. */
export type StepState = "completed" | "current" | "upcoming";

/**
 * 每一步的状态（按 1、2、3 的顺序）。
 * reached = 这次打开页面后到过的最远一步；canAdvance = 设置合格（能算出结果）。
 * 设置不合格时第 2、3 步一律是 upcoming（不能点），即使到过。
 */
export function stepStates(current: OrganizerStep, reached: OrganizerStep, canAdvance: boolean): StepState[] {
  return ALL_STEPS.map((s) => {
    if (s === current) return "current";
    if (s > 1 && !canAdvance) return "upcoming";
    return s < current || s <= reached ? "completed" : "upcoming";
  });
}

/** 设置不合格时只能停在第 1 步。 */
export function guardStep(step: OrganizerStep, canAdvance: boolean): OrganizerStep {
  return canAdvance ? step : 1;
}

/**
 * document.title for a step, e.g. "Step 2 of 3: Results – Organizer (Simulated) – Opportunity Compass" for the
 * sample scenarios (simulated: true, like their metadata title), or without "(Simulated)" for the imported list
 * (its metadata title is "Organizer · Opportunity Compass").
 */
export function stepDocumentTitle(step: OrganizerStep, label: string, simulated = false): string {
  return `Step ${step} of ${STEP_COUNT}: ${label} – Organizer${simulated ? " (Simulated)" : ""} – Opportunity Compass`;
}

const max = (a: OrganizerStep, b: OrganizerStep): OrganizerStep => (a > b ? a : b);

function urlFor(next: OrganizerStep): URL {
  const url = new URL(window.location.href);
  if (next === 1) url.searchParams.delete("step");
  else url.searchParams.set("step", String(next));
  return url;
}

/**
 * Current step, kept in the URL so the browser Back button returns to the previous step,
 * plus the furthest step reached since the page opened (for the step bar).
 */
export function useOrganizerStep() {
  const [step, setStep] = useState<OrganizerStep>(1);
  const [reached, setReached] = useState<OrganizerStep>(1);
  // Each step change that should move focus bumps this counter in the same update as the step. The effect below then
  // runs after React has committed that step, so it focuses the new step's heading. (A setTimeout could fire before
  // the commit under load and focus the old heading, which is then removed, leaving focus on <body>.)
  const [focusRequest, setFocusRequest] = useState(0);
  const focusStepHeading = useCallback(() => setFocusRequest((n) => n + 1), []);
  useEffect(() => {
    if (focusRequest > 0) document.getElementById("organizer-step-heading")?.focus();
  }, [focusRequest]);
  useEffect(() => {
    const sync = () => {
      const s = stepFromSearch(window.location.search);
      setStep(s);
      setReached((r) => max(r, s));
    };
    const onPop = () => {
      sync();
      focusStepHeading();
    };
    const timer = window.setTimeout(sync);
    window.addEventListener("popstate", onPop);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPop);
    };
  }, [focusStepHeading]);
  const goTo = useCallback((next: OrganizerStep) => {
    // Clicking the step you are on adds no history entry, so Back still goes to the previous step.
    if (stepFromSearch(window.location.search) === next) return;
    window.history.pushState(null, "", urlFor(next));
    setStep(next);
    setReached((r) => max(r, next));
    window.scrollTo({ top: 0 });
    focusStepHeading();
  }, [focusStepHeading]);
  /** Moves to a step without adding a history entry (used when settings are not valid for the step in the URL). */
  const replaceStep = useCallback((next: OrganizerStep) => {
    window.history.replaceState(null, "", urlFor(next));
    setStep(next);
    focusStepHeading();
  }, [focusStepHeading]);
  /** Forgets the steps reached so far (e.g. after switching to another sample scenario on step 1). */
  const resetReached = useCallback(() => setReached(1), []);
  return { step, reached, goTo, replaceStep, resetReached };
}

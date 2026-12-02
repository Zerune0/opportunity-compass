/**
 * What-if 的三步（设置、结果、对比）在 URL 里的 ?step=（浏览器的「后退」回到上一步）。
 * 示例场景（./what-if.tsx）与导入名单（./imported/what-if-imported.tsx）共用；从 what-if.tsx 原样搬出来，行为不变。
 * 只给客户端组件用。
 */
import { useCallback, useEffect, useState } from "react";

/** The page walks through three steps: settings, results, then comparison (and, for sample scenarios, applying). */
export type OrganizerStep = 1 | 2 | 3;

/** Reads ?step= (1 when missing or not 2 / 3). */
export function stepFromSearch(search: string): OrganizerStep {
  const v = new URLSearchParams(search).get("step");
  return v === "2" ? 2 : v === "3" ? 3 : 1;
}

/** Current step, kept in the URL so the browser Back button returns to the previous step. */
export function useOrganizerStep() {
  const [step, setStep] = useState<OrganizerStep>(1);
  useEffect(() => {
    const sync = () => setStep(stepFromSearch(window.location.search));
    const onPop = () => {
      sync();
      window.setTimeout(() => document.getElementById("organizer-step-heading")?.focus());
    };
    const timer = window.setTimeout(sync);
    window.addEventListener("popstate", onPop);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPop);
    };
  }, []);
  const goTo = useCallback((next: OrganizerStep) => {
    // Clicking the step you are on adds no history entry, so Back still goes to the previous step.
    if (stepFromSearch(window.location.search) === next) return;
    const url = new URL(window.location.href);
    if (next === 1) url.searchParams.delete("step");
    else url.searchParams.set("step", String(next));
    window.history.pushState(null, "", url);
    setStep(next);
    window.scrollTo({ top: 0 });
    window.setTimeout(() => document.getElementById("organizer-step-heading")?.focus());
  }, []);
  return [step, goTo] as const;
}

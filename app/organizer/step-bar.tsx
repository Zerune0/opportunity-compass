"use client";

/**
 * What-if 的步骤条（示例场景 ./what-if.tsx 与导入名单 ./imported/what-if-imported.tsx 共用）。
 *
 * - <nav><ol>：做过的步骤与当前步骤是按钮（当前的带 aria-current="step"）；还没开始的步骤只是文字
 *   （不是链接或按钮，样式是虚线框，不是灰掉的「禁用」样子），带读屏文字「Not started」；做过的带「Completed」。
 *   状态由 ./steps 的 stepStates 算（设置不合格时第 2、3 步不能点）。
 * - 每一步更新 document.title（./steps 的 stepDocumentTitle；与元数据一样用英文）。
 */
import { useEffect } from "react";
import { stepDocumentTitle, stepStates, type OrganizerStep, type StepState } from "./steps";

export interface StepBarStep {
  step: OrganizerStep;
  /** 步骤条上显示的文字（跟随站点语言）。 */
  label: string;
  /** document.title 用的英文名。 */
  titleLabel: string;
}

/** 与 .org-steps button（app/globals.css）同样的版面，但虚线框、没有指针：看得出是「还没到」，不像被禁用。 */
const UPCOMING_CLASS =
  "flex w-full items-center gap-[var(--space-xs)] rounded-[var(--radius-card)] border border-dashed border-[color:var(--color-ink-2)] px-[var(--space-sm)] py-[var(--space-xs)] font-bold text-[color:var(--color-ink-2)] max-sm:flex-col max-sm:justify-center max-sm:gap-[2px] max-sm:p-[var(--space-xs)] max-sm:text-center max-sm:text-[length:var(--text-sm)] max-sm:leading-[1.2]";

export function StepBar({
  label,
  steps,
  current,
  reached,
  canAdvance,
  onGo,
  stateText,
  simulated = false,
}: {
  label: string;
  steps: readonly StepBarStep[];
  current: OrganizerStep;
  reached: OrganizerStep;
  canAdvance: boolean;
  onGo: (s: OrganizerStep) => void;
  /** 读屏文字：做过的、还没开始的（当前步骤由 aria-current 说明）。 */
  stateText: Record<Exclude<StepState, "current">, string>;
  /** Sample scenarios: the title says "(Simulated)" like their metadata title. */
  simulated?: boolean;
}) {
  const states = stepStates(current, reached, canAdvance);
  const titleLabel = steps.find((s) => s.step === current)?.titleLabel ?? "";
  useEffect(() => {
    document.title = stepDocumentTitle(current, titleLabel, simulated);
  }, [current, titleLabel, simulated]);
  return (
    <nav aria-label={label} className="org-steps">
      <ol>
        {steps.map((s, i) => {
          const state = states[i];
          const inner = (
            <>
              <span className="org-steps__num" aria-hidden="true">
                {s.step}
              </span>
              <span>{s.label}</span>
              {state !== "current" && <span className="sr-only"> ({stateText[state]})</span>}
            </>
          );
          return (
            <li key={s.step} data-state={state} className="relative">
              {state === "upcoming" ? (
                <span className={UPCOMING_CLASS}>{inner}</span>
              ) : (
                <button type="button" aria-current={state === "current" ? "step" : undefined} onClick={() => onGo(s.step)}>
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

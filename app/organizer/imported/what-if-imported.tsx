"use client";

/**
 * 导入名单上的 What-if（C2，客户端组件）。演示模式下在 ../organizer-shell 里选「My imported list」时出现；
 * 正式模式下 /organizer 只有它（页面的大标题由服务器端给）。
 *
 * - 名单：挂载后经 lib/store 读本机保存的名单（./saved-list）；没有名单时只有说明和去导入页的链接（./ui 的 ListPanel），
 *   不显示步骤、表格或任何结果。
 * - 第 1 步的设置在内存里（./settings），/organizer 与 /organizer/barriers 之间客户端导航时保留，刷新后重置（页面上明说）。
 * - 问题一律来自 lib（代码 + 参数）；设置不合格时不计算。名单本身的问题（保存的名单不能用等）不等点按钮就显示，
 *   并给去导入页的链接。
 * - 计算不在渲染里同步做：进第 2 步时先显示「Computing…」（role="status"），用 setTimeout 让浏览器先画出来，
 *   再算 runImportedWhatIf；第 3 步的基线对比（runImportedBaselines，名单太大时 too_large）只在打开第 3 步时才算，
 *   同样先显示「Computing…」。结果按场景对象记住（同一个场景只算一次）；设置变了（场景对象变了）时旧结果不再显示。
 * - 第 2、3 步只渲染受保护的视图（./whatif-results）。焦点：换步时移到步骤标题（../steps），算完后移到结果标题
 *   （焦点还在步骤标题上时）；点「See results」但设置有问题时移到第一个有问题的控件。
 * - 没有「回到学生端的桥」。结果都标「模拟」；导入的名单从不叫「sample」。
 * - 名单状态小节下面总有去机会盲点报告（/organizer/blind-spots）的链接（没有名单也能看）。
 * 不 import lib/data、lib/joint/scenarios 或任何 data/*.json（目录机会由服务器端作为 prop 传入）。
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { T } from "@/components/rpg/translation";
import { useEffect, useId, useMemo, useState } from "react";
import { defaultWhatIfInput } from "@/lib/joint/whatif";
import {
  IMPORTED_WHATIF_LABELS,
  runImportedBaselines,
  runImportedWhatIf,
  type ImportedBaselinesResult,
  type ImportedWhatIfView,
} from "@/lib/joint/whatif-imported";
import type { Opportunity, OrganizerImportRecord, Scenario } from "@/lib/types";
import { BlindSpotsLink } from "../blind-spots/entry-link";
import { renderLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import { importText } from "../import/text";
import { StepBar } from "../step-bar";
import { guardStep, useOrganizerStep, type OrganizerStep } from "../steps";
import { measureNames, needsReimport, problemCountLine, problemsByField, settingsProblems, settingsSummaryLine } from "./present";
import { numberOrNull, resolveSettings, updateSettings, useImportedSettings } from "./settings";
import { SettingsForm, fieldDomId } from "./settings-form";
import { useSavedList } from "./saved-list";
import { importedHref } from "./source";
import { Computing, ListPanel } from "./ui";
import { ImportedReference, ImportedResults, RESULTS_HEADING_ID } from "./whatif-results";

// 同一个场景对象只算一次（在第 1、2、3 步之间来回时不重算）。
// 导入的名单：全部措施纳入考虑、不设必须启用 / 最低新增 / 公平底线、保护模式（没有已有支持可以权衡）。
const viewCache = new WeakMap<Scenario, ImportedWhatIfView>();
const baselineCache = new WeakMap<Scenario, ImportedBaselinesResult>();

function whatIfFor(scenario: Scenario): ImportedWhatIfView {
  let view = viewCache.get(scenario);
  if (view === undefined) {
    view = runImportedWhatIf(scenario, defaultWhatIfInput(scenario));
    viewCache.set(scenario, view);
  }
  return view;
}

function baselinesFor(scenario: Scenario): ImportedBaselinesResult {
  let result = baselineCache.get(scenario);
  if (result === undefined) {
    result = runImportedBaselines(scenario, defaultWhatIfInput(scenario));
    baselineCache.set(scenario, result);
  }
  return result;
}

export default function ImportedWhatIf({ demo, catalog, sourceControls }: { demo: boolean; catalog: Opportunity[]; sourceControls?: ReactNode }) {
  const t = useImportText();
  const saved = useSavedList();
  return (
    <div className="space-y-6">
      {demo && <ArcadeHeading icon="cubes" title={<T id="Organizer" />}
        description={t("import.whatif.heading")}
        badge={<span className="rpg-tag arcade-context-badge"><T id="arcade.organizer.simulation" /></span>} />}
      {sourceControls}
      <ListPanel saved={saved} />
      <BlindSpotsLink />
      {saved.status === "saved" && <ImportedFlow demo={demo} catalog={catalog} record={saved.record} today={saved.today} />}
    </div>
  );
}

const STEPS: { step: OrganizerStep; key: "import.whatif.step.settings" | "import.whatif.step.results" | "import.whatif.step.compare" }[] = [
  { step: 1, key: "import.whatif.step.settings" },
  { step: 2, key: "import.whatif.step.results" },
  { step: 3, key: "import.whatif.step.compare" },
];

function StepNav({
  step,
  reached,
  canAdvance,
  onGo,
}: {
  step: OrganizerStep;
  reached: OrganizerStep;
  canAdvance: boolean;
  onGo: (s: OrganizerStep) => void;
}) {
  const t = useImportText();
  // document.title 与元数据一样用英文（importText）；步骤条上的文字跟随站点语言。
  const steps = useMemo(() => STEPS.map((s) => ({ step: s.step, label: t(s.key), titleLabel: importText(s.key) })), [t]);
  return (
    <StepBar
      label={t("import.whatif.steps_label")}
      steps={steps}
      current={step}
      reached={reached}
      canAdvance={canAdvance}
      onGo={onGo}
      stateText={{ completed: t("import.whatif.step_state.completed"), upcoming: t("import.whatif.step_state.upcoming") }}
    />
  );
}

function ImportedFlow({
  demo,
  catalog,
  record,
  today,
}: {
  demo: boolean;
  catalog: Opportunity[];
  record: OrganizerImportRecord;
  today: string;
}) {
  const t = useImportText();
  const settings = useImportedSettings();
  const { step, reached, goTo, replaceStep } = useOrganizerStep();
  const baseId = useId();
  /** 点「See results」但设置有问题时，要把焦点移到的控件（n 每次加一，effect 按它触发）。 */
  const [focusRequest, setFocusRequest] = useState<{ field: string; n: number } | null>(null);

  const resolved = useMemo(() => resolveSettings(settings, record.rows, today, catalog), [settings, record, today, catalog]);
  const allProblems = useMemo(() => settingsProblems(resolved), [resolved]);
  // 名单本身的问题总是显示（不是表单填错）；表单的问题点过「See results」后才显示。
  const shownProblems = useMemo(
    () => problemsByField(settings.attempted ? allProblems : allProblems.filter((p) => p.field === "list")),
    [settings.attempted, allProblems],
  );
  const reimport = needsReimport(resolved);
  const names = useMemo(() => measureNames(settings, t), [settings, t]);
  const showResults = step >= 2;
  const scenario = resolved.scenario;

  // 算好的结果（连同算它用的场景对象）：场景变了，旧结果就不显示。
  const [computed, setComputed] = useState<{ scenario: Scenario; view: ImportedWhatIfView } | null>(null);
  const [baselines, setBaselines] = useState<{ scenario: Scenario; result: ImportedBaselinesResult } | null>(null);
  const view = computed !== null && computed.scenario === scenario ? computed.view : null;
  const baselineResult = baselines !== null && baselines.scenario === scenario ? baselines.result : null;
  const computing = showResults && scenario !== null && view === null;

  // 先让「Computing…」画出来（setTimeout），再算。
  useEffect(() => {
    if (!showResults || scenario === null || computed?.scenario === scenario) return;
    const timer = window.setTimeout(() => setComputed({ scenario, view: whatIfFor(scenario) }));
    return () => window.clearTimeout(timer);
  }, [showResults, scenario, computed]);

  // 基线对比只在打开第 3 步时才算。
  useEffect(() => {
    if (step !== 3 || scenario === null || baselines?.scenario === scenario) return;
    const timer = window.setTimeout(() => setBaselines({ scenario, result: baselinesFor(scenario) }));
    return () => window.clearTimeout(timer);
  }, [step, scenario, baselines]);

  // 算完后把焦点移到结果标题（焦点还在步骤标题或页面上时；放在 setTimeout 里，排在换步时移焦点之后）。
  useEffect(() => {
    if (step !== 2 || view === null) return;
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      if (active === null || active === document.body || active.id === "organizer-step-heading") {
        document.getElementById(RESULTS_HEADING_ID)?.focus();
      }
    });
    return () => window.clearTimeout(timer);
  }, [step, view]);

  useEffect(() => {
    if (focusRequest === null) return;
    document.getElementById(fieldDomId(baseId, focusRequest.field))?.focus();
  }, [focusRequest, baseId]);

  // 设置不合格却在第 2、3 步（直接打开的网址、浏览器的「前进」）：回到第 1 步，并显示问题（与点「See results」一样）。
  const canAdvance = scenario !== null;
  useEffect(() => {
    if (step === guardStep(step, canAdvance)) return;
    updateSettings((s) => (s.attempted ? s : { ...s, attempted: true }));
    replaceStep(guardStep(step, canAdvance));
  }, [step, canAdvance, replaceStep]);

  const seeResults = () => {
    if (scenario === null) {
      updateSettings((s) => ({ ...s, attempted: true }));
      setFocusRequest((prev) => ({ field: allProblems[0]?.field ?? "list", n: (prev?.n ?? 0) + 1 }));
      return;
    }
    goTo(2);
  };

  const summary = (
    <div className="org-settings-summary">
      <p>{renderLine(t, settingsSummaryLine(resolved.intended.length, settings.measures.length, numberOrNull(settings.budget)))}</p>
      <button type="button" className="rpg-button rpg-button--secondary" onClick={() => goTo(1)}>
        {t("import.whatif.edit_settings")}
      </button>
    </div>
  );
  const invalid = (
    <div aria-live="polite" className="rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
      <p className="font-semibold">{t("import.whatif.invalid")}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      {!demo && <h2 className="text-xl font-semibold">{t("import.whatif.heading")}</h2>}
      <div role="note" className="space-y-1 rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
        <p className="font-semibold">{IMPORTED_WHATIF_LABELS.simulation}</p>
        <p className="text-sm">{IMPORTED_WHATIF_LABELS.reachable_not_admission}</p>
        <p className="text-sm">{t("import.whatif.aggregate")}</p>
        <p className="text-sm">{t("import.whatif.settings_not_saved")}</p>
      </div>
      <p className="text-sm">
        <Link href={importedHref("/organizer/barriers", demo)} className="inline-flex min-h-11 items-center">
          {t("import.whatif.barriers_link")}
        </Link>
      </p>
      <StepNav step={step} reached={reached} canAdvance={canAdvance} onGo={goTo} />

      {step === 1 && (
        <section aria-labelledby="organizer-step-heading" className="space-y-6">
          <h2 id="organizer-step-heading" tabIndex={-1} className="text-xl font-semibold">
            {t("import.whatif.step1_heading")}
          </h2>
          <SettingsForm
            settings={settings}
            intended={resolved.intended}
            problems={shownProblems}
            reimport={reimport}
            catalog={catalog}
            baseId={baseId}
          />
          <div className="org-step-actions">
            {settings.attempted && allProblems.length > 0 ? (
              <div role="status" className="rounded border-2 border-red-700 p-3 text-sm">
                <p className="font-semibold">{t("import.whatif.invalid")}</p>
                <p>{renderLine(t, problemCountLine(allProblems.length))}</p>
              </div>
            ) : (
              <span />
            )}
            <button type="button" className="rpg-button rpg-button--primary" onClick={seeResults}>
              {t("import.whatif.see_results")} <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section aria-labelledby="organizer-step-heading" className="space-y-6">
          <h2 id="organizer-step-heading" tabIndex={-1} className="text-xl font-semibold">
            {t("import.whatif.step2_heading")}
          </h2>
          {summary}
          {view ? <ImportedResults view={view} names={names} /> : computing ? <Computing /> : invalid}
          <div className="org-step-actions">
            <button type="button" className="rpg-button rpg-button--secondary" onClick={() => goTo(1)}>
              <span aria-hidden="true">←</span> {t("import.whatif.step.settings")}
            </button>
            <button type="button" className="rpg-button rpg-button--primary" onClick={() => goTo(3)}>
              {t("import.whatif.step.compare")} <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section aria-labelledby="organizer-step-heading" className="space-y-6">
          <h2 id="organizer-step-heading" tabIndex={-1} className="text-xl font-semibold">
            {t("import.whatif.step3_heading")}
          </h2>
          {summary}
          {view ? <ImportedReference view={view} baselines={baselineResult} /> : computing ? <Computing /> : invalid}
          <div className="org-step-actions">
            <button type="button" className="rpg-button rpg-button--secondary" onClick={() => goTo(2)}>
              <span aria-hidden="true">←</span> {t("import.whatif.step.results")}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

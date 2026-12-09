"use client";

/**
 * 主办方 What-if 页面（客户端组件）。
 * 所有计算都在 lib/joint/whatif.ts 的纯函数 runWhatIfWithPlan（即 runWhatIf 加上方案明细）里完成，这里只负责输入控件和渲染。
 * 只显示汇总数字，不显示任何单个学生的姓名、学校或材料。所有结果都是模拟。
 *
 * 场景（可切换的演示场景）由 server component（./page.tsx，经 ./client-entry）匿名化后连同预设公平底线作为 prop 传入；
 * 用真实目录机会的场景另带一句说明（realOpportunityNote），显示在机会列表旁。
 * 本文件不要 import lib/joint/scenarios（那个文件顶层导入了场景 JSON，会把示例学生的姓名、学校打包进浏览器），也不要 import lib/data。
 * 结果区下方的「回到学生端的桥」（./student-bridge）是明确标注的本地演示操作：拿同一次计算的方案明细
 * （runWhatIfWithPlan 的 plan，不再求解一次），只渲染关于载入档案的一句话，不渲染方案明细里的任何学生信息。
 * 页头另有去导入页（/organizer/import）与机会盲点报告（/organizer/blind-spots，./blind-spots/entry-link）的链接，
 * 文字经 ./import/text 取（只 import 文字表，不带示例数据）。
 * 第 1 步的场景选择（./scenario-choice）：缺省第一个场景；挂载后（setTimeout）经 ./bridge-store 读一次载入的档案
 * （只有 id 与 is_sample），是示例档案且在某个场景的桥 roster 里、用户还没自己换过场景时，改为选中包含它的场景，
 * 并在下拉框下面用 role="status" 说一句（organizer.ui.auto_selected，不说档案的姓名）。自动选中可以发生在任何一步
 * （演示里从第 3 步回写也要用到），但不覆盖用户自己的选择，也不清掉已到过的步骤。只有示例场景走这里；导入的名单与
 * 正式模式不用本组件。
 *
 * 多语言：界面文字是目录键 organizer.*（与导入名单 What-if 相同的文字直接用 import.* 键）；lib 产生的英文句子经
 * ./use-sample-text 的 lib()（./sample-text 的呈现层翻译，认不出的原样显示、标 lang="en"）。场景标题、说明、措施名称
 * 与底线标签按 id 查目录；机会标题不翻译（标 lang="en"）。document.title 与元数据一样用英文。英文页面的标记与以前相同。
 */
import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { ArcadeIcon } from "@/components/rpg/ArcadeIcon";
import { T as SiteT } from "@/components/rpg/translation";
import { InfoTip, MoreInfo } from "@/components/rpg/InfoTip";
import { DetailDialog } from "@/components/rpg/DetailDialog";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  defaultWhatIfInput,
  isPlaceholderOpportunity,
  MODE_EXPLANATIONS,
  MODE_LABELS,
  missingPrerequisites,
  runWhatIfWithPlan,
  WHATIF_LABELS,
} from "@/lib/joint/whatif";
import type { WhatIfBaselineRow, WhatIfFairnessRow, WhatIfView } from "@/lib/joint/whatif";
import type { ClientBridgeInfo } from "@/lib/joint/bridge";
import { fmt } from "@/lib/format";
import type { FairnessFloor, Intervention, JointStatus, Scenario, SupportType } from "@/lib/types";
import type { MessageKey, MessageValues } from "@/messages/catalog";
import StudentBridge from "./student-bridge";
import { BlindSpotsLink } from "./blind-spots/entry-link";
import { readLoadedProfileRef } from "./bridge-store";
import { useImportText } from "./import/use-import-text";
import type { ImportMessageKey } from "./import/messages.en";
import { byId } from "./sample-text";
import { sampleCopyText } from "./sample-copy";
import {
  autoSelectedNote,
  chooseScenario,
  initialScenarioChoice,
  selectedEntry,
  withLoadedProfile,
  type AutoSelectedNoteKey,
  type ScenarioChoice,
} from "./scenario-choice";
import { StepBar } from "./step-bar";
import { guardStep, stepFromSearch, useOrganizerStep, type OrganizerStep } from "./steps";
import { useSampleText } from "./use-sample-text";

/** 交给客户端的一个演示场景（已匿名化；底线为示例）。 */
export interface ClientScenarioEntry {
  id: string;
  title: string;
  description: string;
  scenario: Scenario;
  floors: FairnessFloor[];
  /** 「回到学生端的桥」：可载入示例档案的匿名编号对应、示例主办方名、有 Quest Details 页面的机会。 */
  bridge: ClientBridgeInfo;
  /**
   * 场景用的是已核实目录里的真实机会时，在机会列表旁原样显示的说明（真实机会 + 示例学生 + 模拟支持方，
   * 真实主办方没有参与）；占位机会的场景为 null。
   */
  realOpportunityNote: string | null;
}

type Mode = "protect" | "tradeoff";
type T = ReturnType<typeof useSampleText>["t"];
type ST = ReturnType<typeof useSampleText>;

const TYPE_KEY: Record<SupportType, ImportMessageKey> = {
  device: "import.measure.type.device",
  transport_subsidy: "import.measure.type.transport_subsidy",
  fee_waiver: "import.measure.type.fee_waiver",
  time_support: "import.measure.type.time_support",
  alternative_access: "import.measure.type.alternative_access",
};

/** null / 非有限数 → 「—」（没有评估出来的数字不显示 $0）。 */
const usd = (x: number | null | undefined) =>
  typeof x === "number" && Number.isFinite(x) ? `$${Math.round(x * 100) / 100}` : "—";
const signed = (x: number | null | undefined) =>
  typeof x === "number" && Number.isFinite(x) ? (x > 0 ? `+${x}` : `${x}`) : "—";
const num = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) ? String(x) : "—");

/** 单复数：n 显示为 1 时用 `<base>.one`，否则 `<base>.many`（英文与 lib/format 的 plural 一致）。 */
function pl(t: T, base: string, n: number, values: MessageValues = {}): string {
  return t(`${base}.${fmt(n) === "1" ? "one" : "many"}` as MessageKey, { count: fmt(n), ...values });
}

function titleOf(scenario: Scenario, id: string): string {
  return scenario.interventions.find((iv) => iv.id === id)?.title ?? id;
}

/** 互斥关系按对称处理：A 列出 B 或 B 列出 A 都算。 */
function exclusiveWith(scenario: Scenario, iv: Intervention): string[] {
  const set = new Set(iv.mutually_exclusive_with ?? []);
  for (const other of scenario.interventions) {
    if (other.mutually_exclusive_with?.includes(iv.id)) set.add(other.id);
  }
  return scenario.interventions.filter((o) => set.has(o.id)).map((o) => o.id);
}

/** 措施名称列表：英文 `"A", "B"`；中文 “A”、“B”。 */
function quotedTitles(st: ST, scenario: Scenario, ids: readonly string[]): string {
  return ids.map((r) => st.t("organizer.ui.quoted", { name: st.measure(titleOf(scenario, r)) })).join(st.t("organizer.ui.list_separator"));
}

function relationText(st: ST, scenario: Scenario, iv: Intervention): string {
  const parts: string[] = [];
  if (iv.requires && iv.requires.length > 0) {
    parts.push(st.t("organizer.ui.relation.requires", { names: quotedTitles(st, scenario, iv.requires) }));
  }
  const ex = exclusiveWith(scenario, iv);
  if (ex.length > 0) parts.push(st.t("organizer.ui.relation.exclusive", { names: quotedTitles(st, scenario, ex) }));
  return parts.length > 0 ? parts.join(st.t("organizer.ui.relation.join")) + st.t("organizer.ui.relation.end") : st.t("organizer.ui.relation.none");
}

type Parsed = { value: number | null; error: MessageKey | null };
/** 设置里的一个问题：键，以及（公平下限比例的问题）是哪条下限。 */
type InputProblem = { key: MessageKey; floor?: string };

/** 预算输入：空 → 提示填写；不是有限非负数 → 提示；否则返回数值。 */
function parseBudget(text: string): Parsed {
  const t = text.trim();
  if (t === "") return { value: null, error: "organizer.ui.error.budget_missing" };
  const x = Number(t);
  if (!Number.isFinite(x) || x < 0) return { value: null, error: "organizer.ui.error.budget_invalid" };
  return { value: x, error: null };
}

/** 最低新增目标：空 = 不设目标；为负或不是整数 → 提示。 */
function parseMinGain(text: string): Parsed {
  const t = text.trim();
  if (t === "") return { value: null, error: null };
  const x = Number(t);
  if (!Number.isFinite(x) || x < 0 || !Number.isInteger(x)) {
    return { value: null, error: "organizer.ui.error.min_gain_invalid" };
  }
  return { value: x, error: null };
}

/** 损失上限：权衡模式下必填，0 或以上的整数。 */
function parseLossCap(mode: Mode, text: string): Parsed {
  if (mode !== "tradeoff") return { value: null, error: null };
  const t = text.trim();
  if (t === "") return { value: null, error: "organizer.ui.error.loss_cap_missing" };
  const x = Number(t);
  if (!Number.isFinite(x) || x < 0 || !Number.isInteger(x)) return { value: null, error: "organizer.ui.error.loss_cap_invalid" };
  return { value: x, error: null };
}

/** 底线比例（百分比文本）：0–100 的数字 → 0–1。 */
function parsePercent(text: string): Parsed {
  const t = text.trim();
  if (t === "") return { value: null, error: "organizer.ui.error.percent_missing" };
  const x = Number(t);
  if (!Number.isFinite(x) || x < 0 || x > 100) return { value: null, error: "organizer.ui.error.percent_invalid" };
  return { value: x / 100, error: null };
}

const pctText = (ratio: number) => String(Math.round(ratio * 1000) / 10);

const STATUS_STYLE: Record<JointStatus, string> = {
  OPTIMAL: "border-green-700 bg-green-50 text-green-900",
  INFEASIBLE: "border-red-700 bg-red-50 text-red-900",
  SEARCH_LIMIT_REACHED: "border-amber-700 bg-amber-50 text-amber-900",
  UNSUPPORTED_INPUT: "border-gray-700 bg-gray-100 text-gray-900",
};

// 步骤（?step=）的读写搬到了 ./steps（导入名单的 What-if 共用）；这里转导出，原来的引用不变。
export { stepFromSearch, type OrganizerStep };
/** 英文名（document.title 用，与元数据一样是英文）与步骤条上跟随语言的文字的键。 */
export const ORGANIZER_STEPS: { step: OrganizerStep; label: string; key: MessageKey | ImportMessageKey }[] = [
  { step: 1, label: "Settings", key: "import.whatif.step.settings" },
  { step: 2, label: "Results", key: "import.whatif.step.results" },
  { step: 3, label: "Compare and apply", key: "organizer.ui.step.compare_apply" },
];

export default function WhatIf({ entries, sourceControls }: { entries: ClientScenarioEntry[]; sourceControls?: ReactNode }) {
  const [choice, setChoice] = useState<ScenarioChoice>(() => initialScenarioChoice(entries));
  const entry = selectedEntry(entries, choice);
  const { step, reached, goTo, replaceStep, resetReached } = useOrganizerStep();
  /** 当前设置能不能算出结果（由 ScenarioWhatIf 报上来）；不能时步骤条上第 2、3 步不能点。 */
  const [canAdvance, setCanAdvance] = useState(true);
  const importT = useImportText();
  const { t, locale, lib } = useSampleText();
  const steps = useMemo(
    () =>
      ORGANIZER_STEPS.map((s) => ({
        step: s.step,
        label: s.key.startsWith("import.") ? importT(s.key as ImportMessageKey) : t(s.key as MessageKey),
        titleLabel: s.label,
      })),
    [importT, t],
  );
  useEffect(() => {
    // 本浏览器里载入的档案只在挂载后读（首屏与服务器渲染一致）；用户已经自己选过场景时 withLoadedProfile 原样返回。
    // 自动选中不清掉已到过的步骤（resetReached 只在用户自己换场景时调用）。
    const timer = window.setTimeout(() => {
      const profile = readLoadedProfileRef();
      setChoice((prev) => withLoadedProfile(prev, entries, profile));
    });
    return () => window.clearTimeout(timer);
  }, [entries]);
  if (!entry) return <p>{t("organizer.ui.no_scenarios")}</p>;
  return (
    <div className="space-y-6" lang={locale === "en" ? undefined : locale}>
      <header className="rpg-stack organizer-head">
        <ArcadeHeading icon="cubes" title={<SiteT id="Organizer" />} description={<SiteT id="arcade.organizer.intro" />}
          badge={<span className="rpg-tag arcade-context-badge"><SiteT id="arcade.organizer.simulation" /></span>} />
        <div className="organizer-context">
          <div className="organizer-context__source rpg-stack">
            {sourceControls}
            <div role="note" className="organizer-boundary">
              <p className="font-semibold">{t("organizer.ui.note_prefix")}{lib(WHATIF_LABELS.simulation)}</p>
              <p>{lib(WHATIF_LABELS.sample)}</p>
              <p>
                {t("organizer.ui.reachable_short")}
                <InfoTip label={t("organizer.ui.tip.reachable")}>{lib(WHATIF_LABELS.reachable_not_admission)}{t("organizer.ui.aggregate_only")}</InfoTip>
              </p>
            </div>
          </div>
          <nav className="organizer-tools" aria-labelledby="organizer-tools-heading">
            <h2 id="organizer-tools-heading">{t("organizer.ui.tools")}</h2>
            <p className="text-sm">
              <Link href={`/organizer/barriers?scenario=${encodeURIComponent(entry.id)}`} className="inline-flex min-h-11 items-center">
                {t("organizer.ui.barriers_link")}
              </Link>
            </p>
            <p className="text-sm">
              <Link href="/organizer/import" className="inline-flex min-h-11 items-center">
                {importT("import.entry.demo_link")}
              </Link>
            </p>
            <BlindSpotsLink />
          </nav>
        </div>
        <StepBar
          label={importT("import.whatif.steps_label")}
          steps={steps}
          current={step}
          reached={reached}
          canAdvance={canAdvance}
          onGo={goTo}
          stateText={{ completed: importT("import.whatif.step_state.completed"), upcoming: importT("import.whatif.step_state.upcoming") }}
          simulated
        />
        {step === 1 && (
          <ScenarioPicker
            entries={entries}
            entry={entry}
            note={autoSelectedNote(entries, choice)}
            onChoose={(id) => {
              setChoice(chooseScenario(id));
              // 换了场景：设置回到默认值，之前看过的结果不再算「做过」。
              resetReached();
            }}
          />
        )}
      </header>
      {/* key：切换场景时重新挂载，所有控件回到该场景的默认值。 */}
      <ScenarioWhatIf
        key={entry.id}
        entryId={entry.id}
        scenario={entry.scenario}
        floors={entry.floors}
        bridge={entry.bridge}
        realOpportunityNote={entry.realOpportunityNote}
        step={step}
        onGo={goTo}
        onReplaceStep={replaceStep}
        onValidity={setCanAdvance}
      />
    </div>
  );
}

/**
 * 第 1 步的场景下拉框与说明。note（自动选中时的一句话）放在一直存在的 role="status" 段落里：
 * 服务器渲染时是空的，读到本机数据后才填进去，读屏软件会读出来；有说明时下拉框的 aria-describedby 也指向它。
 * 说明是文字，不只靠颜色。
 */
export function ScenarioPicker({
  entries,
  entry,
  note,
  onChoose,
}: {
  entries: ClientScenarioEntry[];
  entry: ClientScenarioEntry;
  /** 自动选中时的说明（目录键）；没有时为 null。 */
  note: AutoSelectedNoteKey | null;
  onChoose: (id: string) => void;
}) {
  const { t, locale } = useSampleText();
  const selectId = useId();
  const descId = useId();
  const noteId = useId();
  const scenarioTitle = (e: ClientScenarioEntry) => byId(locale, `organizer.scenario.${e.id}.title`, e.title).text;
  return (
    <div className="organizer-scenario rpg-stack">
      <label htmlFor={selectId} className="block font-medium">
        {t("organizer.ui.scenario_select")}
      </label>
      <select
        id={selectId}
        value={entry.id}
        onChange={(e) => onChoose(e.target.value)}
        aria-describedby={note ? `${descId} ${noteId}` : descId}
        className="w-full max-w-full rounded border border-gray-400 bg-white px-2 py-1.5"
      >
        {entries.map((e) => (
          <option key={e.id} value={e.id}>
            {scenarioTitle(e)}
          </option>
        ))}
      </select>
      {/* 状态段落与场景说明包在一起：没有说明时它高度为 0，版面与以前完全相同。 */}
      <div>
        <p id={descId} className="text-sm text-gray-700">
          {byId(locale, [`organizer.scenario.${entry.id}.description`, `organizer.scenario.${entry.id}.description_real`], entry.description).text}{t("organizer.ui.scenario_reset")}
        </p>
        <p
          id={noteId}
          role="status"
          className={note ? "organizer-scenario__status" : undefined}
        >
          {note ? t(note) : null}
        </p>
      </div>
    </div>
  );
}

function ScenarioWhatIf({
  entryId,
  scenario,
  floors,
  bridge,
  realOpportunityNote,
  step,
  onGo,
  onReplaceStep,
  onValidity,
}: {
  entryId: string;
  scenario: Scenario;
  floors: FairnessFloor[];
  bridge: ClientBridgeInfo;
  realOpportunityNote: string | null;
  step: OrganizerStep;
  onGo: (s: OrganizerStep) => void;
  onReplaceStep: (s: OrganizerStep) => void;
  onValidity: (valid: boolean) => void;
}) {
  const names = useMemo(
    () => ({ id: entryId, measures: scenario.interventions, floors }),
    [entryId, scenario.interventions, floors],
  );
  const st = useSampleText(names);
  const { t, lib } = st;
  const importT = useImportText();
  const defaults = useMemo(() => defaultWhatIfInput(scenario), [scenario]);
  const [enabled, setEnabled] = useState<string[]>(defaults.enabledIds);
  const [required, setRequired] = useState<string[]>(defaults.requiredIds);
  const [budgetText, setBudgetText] = useState<string>(String(defaults.budget));
  const [minGainText, setMinGainText] = useState<string>("");
  const [mode, setMode] = useState<Mode>("protect");
  const [lossCapText, setLossCapText] = useState<string>("");
  const [floorOn, setFloorOn] = useState<string[]>([]);
  const defaultPercents = useMemo(
    () => Object.fromEntries(floors.map((f) => [f.id, pctText(f.min_ratio)])),
    [floors],
  );
  const [percentText, setPercentText] = useState<Record<string, string>>(defaultPercents);

  const { value: budgetValue, error: budgetError } = parseBudget(budgetText);
  const { value: minGainValue, error: minGainError } = parseMinGain(minGainText);
  const { value: lossCapValue, error: lossCapError } = parseLossCap(mode, lossCapText);
  const percents = Object.fromEntries(floors.map((f) => [f.id, parsePercent(percentText[f.id] ?? "")]));
  const percentErrorKeys = floors.filter((f) => floorOn.includes(f.id) && percents[f.id].error !== null);
  const errorKey = budgetError ?? minGainError ?? lossCapError;
  const hasInputError = errorKey !== null || percentErrorKeys.length > 0;
  // 问题只存键（与语言无关），文字由显示它的组件按当前语言取。
  const inputErrors: InputProblem[] =
    errorKey !== null
      ? [{ key: errorKey }]
      : percentErrorKeys.map((f) => ({ key: percents[f.id].error!, floor: f.label }));

  // 只为勾选的底线传比例覆盖；用 JSON 字符串作依赖，避免每次渲染都重新计算。
  const overridesKey = JSON.stringify(
    Object.fromEntries(
      floorOn.flatMap((id) => {
        const v = percents[id]?.value;
        return typeof v === "number" ? [[id, v] as const] : [];
      }),
    ),
  );

  // 输入无效时不调用 runWhatIfWithPlan，结果区只显示提示，桥拿到的方案为 null。
  // 视图与桥用同一次计算（runWhatIfWithPlan），不为了桥再求解一次。
  const computed = useMemo(
    () =>
      hasInputError || budgetValue === null
        ? null
        : runWhatIfWithPlan(
            scenario,
            {
              enabledIds: enabled,
              requiredIds: required,
              budget: budgetValue,
              minGain: minGainValue,
              mode,
              lossCap: lossCapValue,
              fairnessFloorIds: floorOn,
              minRatioOverrides: JSON.parse(overridesKey) as Record<string, number>,
            },
            floors,
          ),
    [scenario, floors, enabled, required, budgetValue, minGainValue, mode, lossCapValue, floorOn, overridesKey, hasInputError],
  );
  const view = computed ? computed.view : null;
  const plan = computed ? computed.plan : null;
  const valid = view !== null;

  // 步骤条跟「See results」同一条规则：设置不合格时不能去第 2、3 步。
  useEffect(() => onValidity(valid), [valid, onValidity]);
  // 设置不合格却在第 2、3 步（直接打开的网址、浏览器的「前进」）：回到第 1 步，那里显示问题。
  useEffect(() => {
    if (step !== guardStep(step, valid)) onReplaceStep(guardStep(step, valid));
  }, [step, valid, onReplaceStep]);

  const order = (ids: Iterable<string>) => {
    const set = new Set(ids);
    return scenario.interventions.map((iv) => iv.id).filter((x) => set.has(x));
  };
  const toggleEnabled = (id: string, on: boolean) => {
    setEnabled((prev) => order(on ? [...prev, id] : prev.filter((x) => x !== id)));
    if (!on) setRequired((prev) => prev.filter((x) => x !== id));
  };
  const toggleRequired = (id: string, on: boolean) => {
    setRequired((prev) => (on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));
  };
  /** 一键纳入：补齐全部缺失的前置依赖（含依赖的依赖）。 */
  const addRequires = (iv: Intervention) => {
    setEnabled((prev) => order([...prev, ...missingPrerequisites(scenario, prev, iv.id)]));
  };
  const toggleFloor = (id: string, on: boolean) => {
    setFloorOn((prev) => {
      const set = new Set(on ? [...prev, id] : prev.filter((x) => x !== id));
      return floors.map((f) => f.id).filter((x) => set.has(x));
    });
  };
  const reset = () => {
    setEnabled(defaults.enabledIds);
    setRequired(defaults.requiredIds);
    setBudgetText(String(defaults.budget));
    setMinGainText("");
    setMode("protect");
    setLossCapText("");
    setFloorOn([]);
    setPercentText(defaultPercents);
  };

  const summary = [
    t("organizer.ui.summary.measures", { count: enabled.length, total: scenario.interventions.length }),
    budgetValue != null ? t("organizer.ui.summary.budget", { budget: `$${budgetValue}` }) : t("organizer.ui.summary.budget_not_set"),
    st.libString(MODE_LABELS[mode]),
    floorOn.length ? pl(t, "organizer.ui.summary.floors", floorOn.length) : null,
  ].filter(Boolean).join(" · ");
  const title = byId(st.locale, `organizer.scenario.${entryId}.title`, scenario.title).text;

  return (
    <div className="space-y-6">
      {step === 1 && (
        <section aria-labelledby="organizer-step-heading" className="rpg-card organizer-step-panel">
          <h2 id="organizer-step-heading" tabIndex={-1} className="text-xl font-semibold">{importT("import.whatif.step1_heading")}</h2>
          <dl className="grid gap-1 text-sm text-gray-700 sm:grid-cols-[auto_1fr] sm:gap-x-3">
            <dt className="font-medium">{t("organizer.ui.scenario")}</dt>
            <dd className="break-words">
              {t("organizer.ui.scenario_line", { title, count: scenario.students.length, date: scenario.evaluation_date })}
            </dd>
            <dt className="font-medium">{t("organizer.ui.opportunities")}</dt>
            <dd className="break-words">
              {scenario.opportunities.map((o) => (
                <span key={o.id} className="block">
                  {st.locale === "en" ? o.title : <span lang="en">{o.title}</span>}
                  {/* 与视图的 is_placeholder、假设说明用同一个判定；场景模板拒绝被它判为占位的目录机会。 */}
                  {isPlaceholderOpportunity(o) && (
                    <span className="ml-2 inline-block rounded border border-gray-500 px-1.5 text-xs text-gray-800">
                      {t("organizer.ui.sample_opportunity_tag")}
                    </span>
                  )}
                </span>
              ))}
              {/* 真实机会 + 示例学生 + 模拟支持方：说明原样显示，不暗示真实主办方提供任何支持。 */}
              {realOpportunityNote && (
                <p role="note" className="mt-1 rounded border border-blue-700 bg-blue-50 p-2 text-blue-950">
                  {lib(realOpportunityNote)}
                </p>
              )}
            </dd>
          </dl>
          <div className="org-settings">
            <Controls
              st={st}
              scenario={scenario}
              floors={floors}
              view={view}
              enabled={enabled}
              required={required}
              budgetText={budgetText}
              minGainText={minGainText}
              budget={budgetValue}
              budgetError={budgetError}
              minGainError={minGainError}
              mode={mode}
              lossCapText={lossCapText}
              lossCapError={lossCapError}
              floorOn={floorOn}
              percentText={percentText}
              percentErrors={Object.fromEntries(floors.map((f) => [f.id, percents[f.id].error]))}
              onToggleEnabled={toggleEnabled}
              onToggleRequired={toggleRequired}
              onAddRequires={addRequires}
              onBudget={setBudgetText}
              onMinGain={setMinGainText}
              onMode={setMode}
              onLossCap={setLossCapText}
              onToggleFloor={toggleFloor}
              onPercent={(id, v) => setPercentText((prev) => ({ ...prev, [id]: v }))}
              onReset={reset}
            />
          </div>
          {/* After the settings in reading and tab order: the problems and the button follow the controls they are about. */}
          <div className="org-step-actions">
            {!view && <InvalidInput st={st} problems={inputErrors} />}
            <button type="button" className="rpg-button rpg-button--primary" disabled={!view} onClick={() => onGo(2)}>
              {importT("import.whatif.see_results")} <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section aria-labelledby="organizer-step-heading" className="rpg-card organizer-step-panel">
          <h2 id="organizer-step-heading" tabIndex={-1} className="text-xl font-semibold">{importT("import.whatif.step2_heading")}</h2>
          <div className="org-settings-summary">
            <p><span className="font-medium">{title}</span> · {summary}</p>
            <button type="button" className="rpg-button rpg-button--secondary" onClick={() => onGo(1)}>{importT("import.whatif.edit_settings")}</button>
          </div>
          {view ? <Results st={st} view={view} /> : <InvalidInput st={st} problems={inputErrors} />}
          <div className="org-step-actions">
            <button type="button" className="rpg-button rpg-button--secondary" onClick={() => onGo(1)}><span aria-hidden="true">←</span> {importT("import.whatif.step.settings")}</button>
            <button type="button" className="rpg-button rpg-button--primary" onClick={() => onGo(3)}>
              {t("organizer.ui.step.compare_apply")} <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section aria-labelledby="organizer-step-heading" className="rpg-card organizer-step-panel">
          <h2 id="organizer-step-heading" tabIndex={-1} className="text-xl font-semibold">{t("organizer.ui.step3_heading")}</h2>
          <div className="org-settings-summary">
            <p><span className="font-medium">{title}</span> · {summary}</p>
            <button type="button" className="rpg-button rpg-button--secondary" onClick={() => onGo(1)}>{importT("import.whatif.edit_settings")}</button>
          </div>
          {view ? <ResultsReference st={st} view={view} /> : <InvalidInput st={st} problems={inputErrors} />}
          {/* 输入无效时也显示（此时 plan 为 null，仍可撤回之前写入的）。 */}
          <StudentBridge scenario={scenario} bridge={bridge} plan={plan} />
          <div className="org-step-actions">
            <button type="button" className="rpg-button rpg-button--secondary" onClick={() => onGo(2)}><span aria-hidden="true">←</span> {importT("import.whatif.step.results")}</button>
          </div>
        </section>
      )}
    </div>
  );
}

// ───────────────────────────── 左侧：控件 ─────────────────────────────

function Controls(props: {
  st: ST;
  scenario: Scenario;
  floors: FairnessFloor[];
  view: WhatIfView | null;
  enabled: string[];
  required: string[];
  budgetText: string;
  minGainText: string;
  budget: number | null;
  budgetError: MessageKey | null;
  minGainError: MessageKey | null;
  mode: Mode;
  lossCapText: string;
  lossCapError: MessageKey | null;
  floorOn: string[];
  percentText: Record<string, string>;
  percentErrors: Record<string, MessageKey | null>;
  onMode: (m: Mode) => void;
  onLossCap: (v: string) => void;
  onToggleFloor: (id: string, on: boolean) => void;
  onPercent: (id: string, v: string) => void;
  onToggleEnabled: (id: string, on: boolean) => void;
  onToggleRequired: (id: string, on: boolean) => void;
  onAddRequires: (iv: Intervention) => void;
  onBudget: (v: string) => void;
  onMinGain: (v: string) => void;
  onReset: () => void;
}) {
  const { st, scenario, view, enabled, required } = props;
  const { t, lib, libString, measure } = st;
  const importT = useImportText();
  const budgetId = useId();
  const budgetErrId = useId();
  const sliderId = useId();
  const minGainId = useId();
  const minGainErrId = useId();
  const minGainHintId = useId();
  const modeName = useId();
  const lossCapId = useId();
  const lossCapErrId = useId();
  const lossCapHintId = useId();
  const floorBaseId = useId();
  /** 已有资源（grant）条数：大于 0 = 运行中，不能从方案中移除。 */
  const existingCount = (id: string) => (scenario.existing_grants ?? []).filter((g) => g.intervention_id === id).length;
  const budgetMax = Math.max(100, Math.ceil((scenario.budget_usd * 2) / 10) * 10);
  // 滑块：预算无效时停在 0，并同样标为无效、关联错误说明（拖动滑块即可给出有效预算）。
  const sliderValue = props.budget !== null ? Math.min(Math.max(props.budget, 0), budgetMax) : 0;
  // Advanced settings open by themselves when one of them has an error, and React never closes them: fixing the
  // value while the field still has focus must not fold the field away.
  const advancedRef = useRef<HTMLDetailsElement>(null);
  // Only floors that are switched on can have an error that is shown (an unchecked floor's field is disabled).
  const advancedError = !!(props.minGainError || props.lossCapError || props.floorOn.some((id) => props.percentErrors[id]));
  useEffect(() => {
    if (advancedError && advancedRef.current) advancedRef.current.open = true;
  }, [advancedError]);
  // How many advanced settings differ from the defaults, shown on the closed summary so changed results are explainable.
  const advancedSet = (props.minGainText.trim() ? 1 : 0) + (props.mode !== "protect" ? 1 : 0) + props.floorOn.length;

  return (
    <section aria-labelledby="controls-heading" className="rpg-stack organizer-plan-controls">
      <h2 id="controls-heading" className="rpg-row text-lg font-semibold"><ArcadeIcon name="settings" />
        {t("organizer.ui.plan_settings")}
      </h2>
      <div className="workbench-grid organizer-settings-grid">
      <div className="space-y-2 organizer-plan-budget">
        <label htmlFor={budgetId} className="block font-medium">
          {t("organizer.ui.budget_label")}
        </label>
        <input
          id={budgetId}
          type="number"
          inputMode="decimal"
          min={0}
          step={10}
          value={props.budgetText}
          onChange={(e) => props.onBudget(e.target.value)}
          aria-invalid={props.budgetError ? true : undefined}
          aria-describedby={props.budgetError ? budgetErrId : undefined}
          className={
            "w-full rounded border px-2 py-1 " + (props.budgetError ? "border-red-700" : "border-gray-300")
          }
        />
        {props.budgetError && (
          <p id={budgetErrId} className="text-sm text-red-800">
            {t(props.budgetError)}
          </p>
        )}
        <label htmlFor={sliderId} className="sr-only">
          {t("organizer.ui.budget_slider")}
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={budgetMax}
          step={10}
          value={sliderValue}
          onChange={(e) => props.onBudget(e.target.value)}
          aria-invalid={props.budgetError ? true : undefined}
          aria-describedby={props.budgetError ? budgetErrId : undefined}
          aria-valuetext={props.budget !== null ? usd(props.budget) : t("organizer.ui.budget_invalid_value")}
          className="w-full"
        />
        <p className="flex justify-between text-xs text-gray-600">
          <span>$0</span>
          <span>{t("organizer.ui.scenario_budget", { amount: usd(scenario.budget_usd) })}</span>
          <span>{usd(budgetMax)}</span>
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 font-medium">{t("organizer.ui.measures_legend")}</legend>
        <ul className="organizer-measure-list">
          {scenario.interventions.map((iv) => {
            const isOn = enabled.includes(iv.id);
            const isReq = required.includes(iv.id);
            const pending = iv.status === "pending";
            const missing = (iv.requires ?? []).filter((r) => !enabled.includes(r));
            const toAdd = missingPrerequisites(scenario, enabled, iv.id);
            const excluded = view?.excluded.find((e) => e.id === iv.id);
            const runningCount = existingCount(iv.id);
            const runningView = view?.running.find((r) => r.id === iv.id);
            const name = measure(iv.title);
            const includeLabel = runningCount > 0 ? t("organizer.ui.accept_new") : t("organizer.ui.include");
            return (
              <li key={iv.id} className="rounded border border-gray-200 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0 break-words font-medium">{name}</span>
                  <span className="flex shrink-0 flex-wrap gap-1">
                    {runningCount > 0 && (
                      <span className="rounded border border-blue-800 px-1.5 text-xs text-blue-900">{t("organizer.ui.running")}</span>
                    )}
                    <span
                      className={
                        "rounded border px-1.5 text-xs " +
                        (pending ? "border-amber-700 text-amber-900" : "border-green-700 text-green-900")
                      }
                    >
                      {pending ? t("organizer.ui.pending") : t("organizer.ui.approved")}
                    </span>
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm text-gray-700">
                  <dt>{t("organizer.ui.type")}</dt>
                  <dd>{TYPE_KEY[iv.type] ? importT(TYPE_KEY[iv.type]) : iv.type}</dd>
                  <dt>{t("organizer.ui.fixed_cost")}</dt>
                  <dd>{usd(iv.fixed_cost_usd ?? 0)}</dd>
                  <dt>{t("organizer.ui.unit_cost")}</dt>
                  <dd>{t("organizer.ui.per_student", { amount: usd(iv.unit_cost_usd) })}</dd>
                  <dt>{t("organizer.ui.capacity")}</dt>
                  <dd>
                    {iv.capacity == null
                      ? t("organizer.ui.unlimited")
                      : `${pl(t, "organizer.ui.students", iv.capacity)}${iv.capacity_scope === "per_time_slot" ? t("organizer.ui.per_slot") : ""}`}
                  </dd>
                </dl>
                <p className="mt-1 text-sm text-gray-600">{relationText(st, scenario, iv)}</p>
                {runningCount > 0 && (
                  <p className="mt-1 text-sm text-gray-700">
                    {runningView
                      ? lib(runningView.note)
                      : pl(t, "organizer.ui.running_resources", runningCount)}
                    {t("organizer.ui.tradeoff_only_revokes")}
                  </p>
                )}
                {pending && (
                  <p className="mt-1 text-sm text-amber-900">{t("organizer.ui.pending_note")}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-gray-50">
                    <input
                      type="checkbox"
                      className="h-6 w-6 shrink-0"
                      aria-label={t("organizer.ui.labelled", { label: includeLabel, name })}
                      checked={isOn}
                      onChange={(e) => props.onToggleEnabled(iv.id, e.target.checked)}
                    />
                    <span aria-hidden="true">{includeLabel}</span>
                  </label>
                  <label
                    className={
                      "inline-flex items-center gap-2 rounded px-2 py-1.5 text-sm " +
                      (isOn ? "cursor-pointer hover:bg-gray-50" : "cursor-not-allowed")
                    }
                  >
                    <input
                      type="checkbox"
                      role="switch"
                      className="h-6 w-6 shrink-0"
                      aria-label={t("organizer.ui.labelled", { label: t("organizer.ui.required"), name })}
                      checked={isReq}
                      disabled={!isOn}
                      onChange={(e) => props.onToggleRequired(iv.id, e.target.checked)}
                    />
                    <span aria-hidden="true" className={isOn ? "" : "text-gray-600"}>
                      {t("organizer.ui.required")}
                    </span>
                  </label>
                </div>
                {isOn && missing.length > 0 && (
                  <div role="alert" className="mt-2 rounded border border-red-700 bg-red-50 p-2 text-sm text-red-900">
                    <p>
                      {t("organizer.ui.missing_requires", { names: quotedTitles(st, scenario, missing) })}
                      {excluded ? t("organizer.ui.left_out_until") : ""}
                    </p>
                    {toAdd.length > 0 && (
                      <button
                        type="button"
                        onClick={() => props.onAddRequires(iv)}
                        className="mt-1 rounded border border-red-800 px-2 py-0.5 hover:bg-red-100"
                      >
                        {t("organizer.ui.include_names", { names: quotedTitles(st, scenario, toAdd) })}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
      </div>
      <details ref={advancedRef} className="rpg-card organizer-advanced">
        <summary>{t("organizer.ui.advanced")}{advancedSet > 0 && <>{" "}<span className="rpg-tag">{t("organizer.ui.advancedSet", { count: advancedSet })}</span></>}</summary>
      <div className="space-y-1">
        <label htmlFor={minGainId} className="block font-medium">
          {t("organizer.ui.min_gain_label")}
        </label>
        <input
          id={minGainId}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          placeholder={t("organizer.ui.none")}
          value={props.minGainText}
          onChange={(e) => props.onMinGain(e.target.value)}
          aria-invalid={props.minGainError ? true : undefined}
          aria-describedby={props.minGainError ? `${minGainErrId} ${minGainHintId}` : minGainHintId}
          className={
            "w-full rounded border px-2 py-1 " + (props.minGainError ? "border-red-700" : "border-gray-300")
          }
        />
        {props.minGainError && (
          <p id={minGainErrId} className="text-sm text-red-800">
            {t(props.minGainError)}
          </p>
        )}
        <p id={minGainHintId} className="text-xs text-gray-600">
          {t("organizer.ui.min_gain_hint")}
        </p>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-medium">
          {t("organizer.ui.mode_legend")}
          <InfoTip label={t("organizer.ui.tip.modes")}>
            <span>{lib(MODE_EXPLANATIONS.protect)}</span>
            <span>{lib(MODE_EXPLANATIONS.tradeoff)}</span>
          </InfoTip>
        </legend>
        {(["protect", "tradeoff"] as const).map((m) => (
          <label key={m} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 hover:bg-gray-50">
            <input
              type="radio"
              name={modeName}
              className="h-6 w-6 shrink-0"
              checked={props.mode === m}
              onChange={() => props.onMode(m)}
            />
            <span className="min-w-0">
              <span className="font-medium">{lib(MODE_LABELS[m])}</span>
            </span>
          </label>
        ))}
        {props.mode === "tradeoff" && (
          <div className="space-y-1 pl-2">
            <label htmlFor={lossCapId} className="block font-medium">
              {t("organizer.ui.loss_cap_label")}
            </label>
            <input
              id={lossCapId}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              required
              aria-required="true"
              placeholder={t("organizer.ui.loss_cap_placeholder")}
              value={props.lossCapText}
              onChange={(e) => props.onLossCap(e.target.value)}
              aria-invalid={props.lossCapError ? true : undefined}
              aria-describedby={props.lossCapError ? `${lossCapErrId} ${lossCapHintId}` : lossCapHintId}
              className={
                "w-full rounded border px-2 py-1 " + (props.lossCapError ? "border-red-700" : "border-gray-300")
              }
            />
            {props.lossCapError && (
              <p id={lossCapErrId} className="text-sm text-red-800">
                {t(props.lossCapError)}
              </p>
            )}
            <p id={lossCapHintId} className="text-xs text-gray-600">
              {t("organizer.ui.loss_cap_hint")}
              {view?.loss && view.mode === "tradeoff"
                ? t("organizer.ui.loss_cap_current", {
                    pairs: pl(t, "organizer.ui.pairs", view.loss.lost_pairs),
                    students: pl(t, "organizer.ui.students", view.loss.affected_students),
                    still: pl(t, "organizer.ui.still_has_other", view.loss.affected_students_still_reachable),
                  })
                : ""}
            </p>
          </div>
        )}
      </fieldset>

      {props.floors.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-1 font-medium">
            {t("organizer.ui.floors_legend")}
            <InfoTip label={t("organizer.ui.tip.floors")}>{t("organizer.ui.floors_hint")}</InfoTip>
          </legend>
          <ul className="space-y-3">
            {props.floors.map((f, k) => {
              const on = props.floorOn.includes(f.id);
              const err = on ? props.percentErrors[f.id] : null;
              const inputId = `${floorBaseId}-p${k}`;
              const errId = `${floorBaseId}-e${k}`;
              const basisId = `${floorBaseId}-b${k}`;
              const label = libString(f.label);
              return (
                <li key={f.id} className="rounded border border-gray-200 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-6 w-6 shrink-0"
                        aria-label={t("organizer.ui.set_floor", { floor: label })}
                        aria-describedby={basisId}
                        checked={on}
                        onChange={(e) => props.onToggleFloor(f.id, e.target.checked)}
                      />
                      <span aria-hidden="true" className="font-medium">
                        {label}
                      </span>
                    </label>
                    <span className="shrink-0 rounded border border-gray-500 px-1.5 text-xs text-gray-800">{t("organizer.ui.sample")}</span>
                  </div>
                  <p id={basisId} className="mt-1 text-sm text-gray-700">
                    {t("organizer.ui.basis")}{lib(f.basis)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label htmlFor={inputId} className="text-sm">
                      {t("organizer.ui.min_ratio_label")}
                    </label>
                    <input
                      id={inputId}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step={5}
                      disabled={!on}
                      aria-label={t("organizer.ui.labelled", { label: t("organizer.ui.min_ratio_label"), name: label })}
                      value={props.percentText[f.id] ?? ""}
                      onChange={(e) => props.onPercent(f.id, e.target.value)}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? errId : undefined}
                      className={
                        "w-24 rounded border px-2 py-1 disabled:bg-gray-100 " + (err ? "border-red-700" : "border-gray-300")
                      }
                    />
                  </div>
                  {err && (
                    <p id={errId} className="mt-1 text-sm text-red-800">
                      {t(err)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      </details>

      <button
        type="button"
        onClick={props.onReset}
        className="rounded border border-gray-400 px-3 py-1.5 hover:border-gray-700"
      >
        {t("organizer.ui.reset")}
      </button>
    </section>
  );
}

// ───────────────────────────── 右侧：结果 ─────────────────────────────

function BigNumber({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0 rounded border border-gray-300 p-3 text-center">
      <p className="text-sm text-gray-700">{label}</p>
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-gray-600">{hint}</p>
    </div>
  );
}

function ResultsHeading() {
  const importT = useImportText();
  return (
    <h2 id="results-heading" className="text-lg font-semibold">
      {importT("import.whatif.results_heading")} <span className="inline-block text-sm font-normal text-gray-600">{importT("import.whatif.results_heading_note")}</span>
    </h2>
  );
}

function InvalidInput({ st, problems }: { st: ST; problems: InputProblem[] }) {
  const message =
    problems.length === 0
      ? null
      : problems
          .map((p) => (p.floor === undefined ? st.t(p.key) : st.t("organizer.ui.floor_error", { floor: st.libString(p.floor), error: st.t(p.key) })))
          .join(" ");
  return (
    <section aria-labelledby="results-heading" className="min-w-0 space-y-5">
      <ResultsHeading />
      <div aria-live="polite" className="rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
        <p className="font-semibold">{st.t("organizer.ui.invalid")}</p>
        {message && <p className="mt-1 text-sm">{message}</p>}
      </div>
    </section>
  );
}

function Results({ st, view }: { st: ST; view: WhatIfView }) {
  const { t, lib, libString } = st;
  const importT = useImportText();
  const statusLabel = libString(view.status_label);
  return (
    <section aria-labelledby="results-heading" className="min-w-0 space-y-5">
      <ResultsHeading />

      {/* 读屏播报只放「求解状态 + 三个数」这一小段，不包住整个结果区。 */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {t("organizer.ui.live", { status: statusLabel, g: num(view.G), l: num(view.L), n: signed(view.N) })}
      </p>

      <div className={"rounded border-2 p-3 " + STATUS_STYLE[view.status]}>
        <p className="font-semibold">
          {t("organizer.ui.status")}{lib(view.status_label)}
          <span className="ml-2 text-xs font-normal">({view.status})</span>
          <InfoTip label={t("organizer.ui.tip.status")}>{lib(view.status_explanation)}</InfoTip>
        </p>
        {view.status === "UNSUPPORTED_INPUT" && (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {view.solver_notes.slice(1).map((n) => (
              <li key={n} className="break-words">
                {lib(n)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-sm text-gray-700">
        {t("organizer.ui.current_mode")}<span className="font-medium">{lib(view.mode_label)}</span>
        {view.mode === "tradeoff" && view.loss_cap !== null ? t("organizer.ui.loss_cap_paren", { cap: view.loss_cap }) : ""}{t("organizer.ui.sentence_end")}
        <InfoTip label={t("organizer.ui.tip.mode")}>{lib(view.mode_explanation)}</InfoTip>
      </p>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <BigNumber label={importT("import.whatif.g")} value={num(view.G)} hint={t("organizer.ui.g_hint")} />
        <BigNumber label={importT("import.whatif.l")} value={num(view.L)} hint={importT("import.whatif.l_hint")} />
        <BigNumber label={importT("import.whatif.n")} value={signed(view.N)} hint="N = G − L" />
      </div>

      <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-gray-700">{t("organizer.ui.r0")}</dt>
        <dd>{view.R0_count !== null ? pl(t, "organizer.ui.pair_count", view.R0_count) : "—"}</dd>
        <dt className="text-gray-700">{t("organizer.ui.r1")}</dt>
        <dd>{view.R1_count !== null ? pl(t, "organizer.ui.pair_count", view.R1_count) : "—"}</dd>
        <dt className="text-gray-700">{importT("import.whatif.total_cost")}</dt>
        <dd>
          {view.cost.total_usd !== null
            ? importT("import.whatif.cost_value", { total: usd(view.cost.total_usd), fixed: usd(view.cost.fixed_usd), per_student: usd(view.cost.per_student_usd) })
            : importT("import.whatif.not_evaluated")}
        </dd>
        <dt className="text-gray-700">{importT("import.whatif.budget")}</dt>
        <dd>
          {importT("import.whatif.budget_value", { budget: usd(view.cost.budget_usd), remaining: view.cost.remaining_usd !== null ? usd(view.cost.remaining_usd) : "—" })}
        </dd>
      </dl>

      {view.cost.total_usd !== null && view.cost.budget_usd !== null && view.cost.budget_usd > 0 && (
        <div className="organizer-budget">
          <span>{t("organizer.ui.budgetUsed", { used: usd(view.cost.total_usd), budget: usd(view.cost.budget_usd) })}</span>
          <meter aria-label={t("organizer.ui.budgetMeter")} min={0} max={view.cost.budget_usd} value={Math.min(view.cost.total_usd, view.cost.budget_usd)} />
        </div>
      )}
      {view.loss && <LossBlock st={st} view={view} />}

      {view.fairness.length > 0 && <FairnessTable st={st} rows={view.fairness} caption={t("organizer.ui.fairness_caption")} />}

      {view.alternative && (
        <div className="rounded border-2 border-red-700 p-3">
          <h3 className="font-semibold">{t("organizer.ui.alt_heading")}</h3>
          <p className="mt-1 text-sm">
            {t("organizer.ui.alt_relaxed")}<strong>{view.alternative.relaxed.map((r) => libString(r)).join(t("organizer.ui.list_separator"))}</strong>{t("organizer.ui.alt_hard")}
          </p>
          <p className="mt-1 text-sm">
            {t("organizer.ui.alt_values", {
              g: view.alternative.G,
              l: view.alternative.L,
              n: signed(view.alternative.N),
              total: usd(view.alternative.cost.total_usd),
              fixed: usd(view.alternative.cost.fixed_usd),
              per_student: usd(view.alternative.cost.per_student_usd),
            })}{" "}
            {view.alternative.selected.length > 0
              ? t("organizer.ui.alt_enables", { names: view.alternative.selected.map((s) => st.measure(s.title)).join(t("organizer.ui.list_separator")) })
              : t("organizer.ui.alt_none")}
          </p>
          {view.alternative.loss_text && <p className="mt-1 text-sm font-medium">{lib(view.alternative.loss_text)}</p>}
          {view.alternative.fairness.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-sm">
              {view.alternative.fairness.map((f) => (
                <li key={f.floor_id}>
                  {lib(f.text)}
                  {f.bound_text ? <> {lib(f.bound_text)}</> : ""}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-sm text-gray-700">{lib(view.alternative.note)}</p>
        </div>
      )}

      <div>
        <h3 className="font-semibold">{importT("import.whatif.selected_heading")}</h3>
        {view.selected.length === 0 ? (
          <p className="text-sm text-gray-700">{t("organizer.ui.selected_none")}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {view.selected.map((s) => (
              <li key={s.id} className="break-words">
                <span className="font-medium">{st.measure(s.title)}</span>{t("organizer.ui.selected_item", {
                  students: pl(t, "organizer.ui.students", s.students_served),
                  subtotal: usd(s.subtotal_usd),
                  fixed: usd(s.fixed_usd),
                  per_student: usd(s.per_student_usd),
                })}
              </li>
            ))}
          </ul>
        )}
        {view.capacity_usage.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-sm text-gray-700">
            {view.capacity_usage.map((c) => (
              <li key={c.id} className="break-words">
                {st.measure(c.title)}
                {c.status_note ? <>{st.locale === "zh" ? "" : " "}{lib(c.status_note)}</> : ""}
                {c.deactivated
                  ? ""
                  : `${t("organizer.ui.colon")}${
                      c.unlimited
                        ? t("organizer.ui.capacity_unlimited")
                        : c.slots
                            .map((sl) =>
                              t(sl.full ? "organizer.ui.slot_used_full" : "organizer.ui.slot_used", {
                                scope: libString(sl.scope_label),
                                used: sl.used,
                                capacity: String(sl.capacity),
                              }),
                            )
                            .join(t("organizer.ui.relation.join"))
                    }`}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded border border-gray-300 p-3">
        <div className="flex flex-wrap items-center gap-x-1">
          <h3 className="font-semibold">{view.verification.passed ? importT("import.whatif.verification_passed") : importT("import.whatif.verification_failed")}</h3>
          <InfoTip label={t("organizer.ui.tip.verification")}>{t("organizer.ui.verification_intro")}</InfoTip>
        </div>
        {view.verification.note && <p className="mt-1 text-sm text-gray-700">{lib(view.verification.note)}</p>}
        <details className="mt-2">
          <summary className="cursor-pointer text-sm">{t("organizer.ui.checks_summary", { count: view.verification.checks.length })}</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {view.verification.checks.map((c) => (
              <li key={c.name} className="break-words">
                <span className="font-medium">
                  {importT(c.passed ? "import.whatif.check_passed" : "import.whatif.check_failed", { label: libString(c.label) })}
                </span>
                <span className="block text-gray-600">{lib(c.detail)}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>

      {view.conditional && (
        <div className="rounded border-2 border-dashed border-amber-700 p-3">
          <h3 className="font-semibold">{t("organizer.ui.cond_heading")}</h3>
          <p className="mt-1 text-sm">
            {t("organizer.ui.cond_assumed", {
              names: view.conditional.assumed_approved.map((a) => st.measure(a)).join(t("organizer.ui.list_separator")),
              status: libString(view.conditional.status_label),
            })}
          </p>
          <p className="mt-1 text-sm">
            {t("organizer.ui.cond_values", {
              g: view.conditional.G,
              l: view.conditional.L,
              n: signed(view.conditional.N),
              total: usd(view.conditional.cost.total_usd),
              delta_n: signed(view.conditional.delta.N),
              delta_cost: `${view.conditional.delta.total_usd >= 0 ? "+" : "−"}${usd(Math.abs(view.conditional.delta.total_usd))}`,
            })}{" "}
            {view.conditional.selected.length > 0 && t("organizer.ui.cond_enables", { names: view.conditional.selected.map((s) => st.measure(s.title)).join(t("organizer.ui.list_separator")) })}
          </p>
          {view.conditional.loss_text && <p className="mt-1 text-sm font-medium">{lib(view.conditional.loss_text)}</p>}
          {view.conditional.fairness.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-sm">
              {view.conditional.fairness.map((f) => (
                <li key={f.floor_id}>{lib(f.text)}</li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-sm text-gray-700">
            {t(view.conditional.verification_passed ? "organizer.ui.cond_verification_passed" : "organizer.ui.cond_verification_failed")}
            <InfoTip label={t("organizer.ui.tip.conditional")}>{lib(view.conditional.note)}</InfoTip>
          </p>
        </div>
      )}

      {view.uncovered && (
        <div>
          <div className="flex flex-wrap items-center gap-x-1">
            <h3 className="font-semibold">{importT("import.whatif.uncovered_heading")}</h3>
            <InfoTip label={t("organizer.ui.tip.uncovered")}>{t("organizer.ui.uncovered_note")}</InfoTip>
          </div>
          <p className="text-sm">{lib(view.uncovered.summary)}</p>
          {view.uncovered.reasons.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-sm">
              {view.uncovered.reasons.map((r) => (
                <li key={r.kind}>{lib(r.text)}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(view.excluded.length > 0 || view.ignored_required.length > 0) && (
        <div className="rounded border border-red-700 p-3 text-sm text-red-900">
          <h3 className="font-semibold">{t("organizer.ui.left_out_heading")}</h3>
          <ul className="mt-1 list-disc pl-5">
            {view.excluded.map((e) => (
              <li key={e.id}>{lib(e.reason)}</li>
            ))}
            {view.ignored_required.map((r) => (
              <li key={"req-" + r.id}>{lib(r.reason)}</li>
            ))}
          </ul>
        </div>
      )}

    </section>
  );
}

// ───────────────────────────── 第 3 层：失去、公平底线、基线 ─────────────────────────────

/** Reference material for the current result, full width below the settings and results so neither column is left empty. */
function ResultsReference({ st, view }: { st: ST; view: WhatIfView }) {
  const { t, lib } = st;
  const importT = useImportText();
  return (
    <section aria-labelledby="reference-heading" className="min-w-0 space-y-5">
      <h2 id="reference-heading" className="max-w-none text-lg font-semibold">{t("organizer.ui.reference_heading")}</h2>
      {view.baselines && <BaselinesTable st={st} view={view} />}
      <div className="rounded border border-gray-300 p-3">
        <h3 className="font-semibold">{importT("import.whatif.assumptions_heading")}</h3>
        <MoreInfo summary={t("organizer.ui.more.assumptions")} className="mt-1 text-sm">
          <ul className="list-disc space-y-0.5 pl-5 text-gray-700">
            {view.assumptions.map((a) => {
              const sample = sampleCopyText(a, st.locale, t);
              return <li key={a}>{sample ?? lib(a)}</li>;
            })}
          </ul>
        </MoreInfo>
        {view.status !== "UNSUPPORTED_INPUT" && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm">{importT("import.whatif.solver_notes")}</summary>
            <ul className="mt-1 list-disc pl-5 text-sm text-gray-600">
              {view.solver_notes.map((n) => (
                <li key={n} className="break-words">
                  {lib(n)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

function LossBlock({ st, view }: { st: ST; view: WhatIfView }) {
  const { t, lib } = st;
  const importT = useImportText();
  const loss = view.loss!;
  const rev = view.revocations;
  if (view.mode === "protect") {
    return (
      <div className="rounded border border-gray-300 p-3 text-sm">
        <h3 className="font-semibold">{importT("import.whatif.l")}</h3>
        <p className="mt-1">{loss.protect_note ? lib(loss.protect_note) : loss.protect_note}</p>
      </div>
    );
  }
  const hasLoss = loss.lost_pairs > 0;
  return (
    <div className={"rounded p-3 text-sm " + (hasLoss ? "border-2 border-red-700 bg-red-50 text-red-950" : "border border-gray-300")}>
      <h3 className="font-semibold">
        {hasLoss ? pl(t, "organizer.ui.loss_heading", loss.lost_pairs) : t("organizer.ui.loss_heading_none")}
      </h3>
      {loss.headline && <p className="mt-1 font-semibold">{lib(loss.headline)}</p>}
      {hasLoss && loss.summary && (
        <p className="mt-1">
          {lib(loss.summary)}{t("organizer.ui.counts_only")}
        </p>
      )}
      {loss.groups.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {loss.groups.map((g) => (
            <li key={g.revoked_title + (g.forced_by_title ?? "")}>{lib(g.text)}</li>
          ))}
        </ul>
      )}
      {rev && rev.total > 0 ? (
        <div className="mt-2">
          <p className="font-medium">
            {t("organizer.ui.revoked_total", { total: rev.total, forced: rev.forced, voluntary: rev.voluntary })}
          </p>
          {rev.pending > 0 && <p className="mt-0.5">{t("organizer.ui.revoked_pending", { count: rev.pending })}</p>}
          <ul className="mt-1 list-disc pl-5">
            {rev.items.map((it) => (
              <li key={it.title + it.reason}>
                {t("organizer.ui.revoked_item", { name: st.measure(it.title), count: it.count })}{lib(it.reason)}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-1">{t("organizer.ui.revoked_none")}</p>
      )}
    </div>
  );
}

function FairnessTable({ st, rows, caption }: { st: ST; rows: WhatIfFairnessRow[]; caption: string }) {
  const { t, lib, libString } = st;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-1">
        <h3 className="font-semibold">{caption}</h3>
        <InfoTip label={t("organizer.ui.tip.fairness")}>{t("organizer.ui.fair_note")}</InfoTip>
      </div>
      <div
        className="mt-1 max-w-full overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label={t("organizer.ui.scrolls", { label: caption })}
      >
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-400 text-left">
              <th scope="col" className="py-1 pr-3 font-medium">{t("organizer.ui.fair_col.group")}</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">{t("organizer.ui.fair_col.eligible")}</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">{t("organizer.ui.fair_col.covered")}</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">{t("organizer.ui.fair_col.ratio")}</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">{t("organizer.ui.fair_col.required")}</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">{t("organizer.ui.fair_col.max")}</th>
              <th scope="col" className="py-1 font-medium">{t("organizer.ui.fair_col.result")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.floor_id} className="border-b border-gray-200 align-top">
                <th scope="row" className="py-1 pr-3 text-left font-normal">
                  <span className="font-medium">{libString(r.label)}</span>
                  <span className="block text-xs text-gray-600">{t("organizer.ui.basis")}{lib(r.basis)}</span>
                </th>
                <td className="py-1 pr-3 text-right tabular-nums">{pl(t, "organizer.ui.students", r.eligible_members)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{pl(t, "organizer.ui.students", r.covered_members)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{r.ratio_percent === null ? "—" : `${r.ratio_percent}%`}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{r.min_ratio_percent}%</td>
                <td className="py-1 pr-3 text-right tabular-nums">
                  {r.max_coverable === null ? "—" : `${r.max_coverable} / ${r.eligible_members}`}
                </td>
                <td className="py-1 font-medium">
                  {r.not_applicable ? t("organizer.ui.fair_na") : r.satisfied ? t("organizer.ui.met") : t("organizer.ui.not_met")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.some((r) => r.bound_text) && (
        <ul className="mt-1 list-disc pl-5 text-xs text-gray-700">
          {rows
            .filter((r) => r.bound_text)
            .map((r) => (
              <li key={r.floor_id}>
                {libString(r.label)}: {lib(r.bound_text!)}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

function metricCells(m: { G: number; L: number; N: number; total_usd: number }) {
  return (
    <>
      <td className="py-1 pr-3 text-right tabular-nums">{m.G}</td>
      <td className="py-1 pr-3 text-right tabular-nums">{m.L}</td>
      <td className="py-1 pr-3 text-right tabular-nums">{signed(m.N)}</td>
      <td className="py-1 pr-3 text-right tabular-nums">{usd(m.total_usd)}</td>
    </>
  );
}

function BaselineRowView({ st, r }: { st: ST; r: WhatIfBaselineRow }) {
  const { t, libString } = st;
  const importT = useImportText();
  const label = libString(r.label);
  return (
    <tr className="border-b border-gray-200 align-top">
      <th scope="row" className="whitespace-nowrap py-1 pr-3 text-left font-medium">
        {label}
        {r.coordination_label && (
          <span className="block text-xs font-normal text-gray-600">{importT("import.whatif.coordination", { text: libString(r.coordination_label) })}</span>
        )}
      </th>
      <td className="py-1 pr-3 text-right tabular-nums">{r.claimed_reachable}</td>
      <td className="py-1 pr-3">{r.executable ? importT("import.whatif.passed") : importT("import.whatif.failed")}</td>
      {r.verified ? (
        <>
          <td className="py-1 pr-3 text-right tabular-nums">{r.verified.R1_count}</td>
          {metricCells(r.verified)}
        </>
      ) : (
        <td colSpan={5} className="py-1 pr-3 font-medium text-red-900">
          {importT("import.whatif.not_executable")}{" "}
          <DetailDialog label={t("organizer.ui.read_why")} subject={label} title={importT("import.whatif.baseline_why_title", { approach: label })}>
            <p>{importT("import.whatif.baseline_why", { checks: r.failed_checks.map((c) => libString(c)).join(t("organizer.ui.list_separator")) })}</p>
            <p>{importT("import.whatif.baseline_why_hidden")}</p>
          </DetailDialog>
        </td>
      )}
      <td className="py-1 pr-3 tabular-nums">
        {r.repaired ? (
          <>
            {importT("import.whatif.repaired_net", { n: signed(r.repaired.N) })}{" "}
            <DetailDialog label={importT("import.whatif.details")} subject={label} title={importT("import.whatif.repaired_title", { approach: label })}>
              <p>{importT("import.whatif.repaired_intro")}</p>
              <p>{importT("import.whatif.repaired_values", { r1: r.repaired.R1_count, g: r.repaired.G, l: r.repaired.L, n: signed(r.repaired.N), cost: usd(r.repaired.total_usd) })}</p>
            </DetailDialog>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="py-1">{libString(r.soft_label)}</td>
    </tr>
  );
}

function BaselinesTable({ st, view }: { st: ST; view: WhatIfView }) {
  const { t, lib, libString } = st;
  const importT = useImportText();
  const b = view.baselines!;
  return (
    <div className="rounded border border-gray-300 p-3">
      <div className="flex flex-wrap items-center gap-x-1">
        <h3 className="font-semibold">{t("organizer.ui.baselines_heading")}</h3>
        <InfoTip label={t("organizer.ui.tip.baselines")}>{t("organizer.ui.baselines_intro")}</InfoTip>
      </div>
      {b.rows.length === 0 ? (
        <p className="mt-2 text-sm">{importT("import.whatif.baselines_none")}</p>
      ) : (
        <div
          className="mt-2 max-w-full overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label={importT("import.whatif.baselines_region")}
        >
          <table className="min-w-[64rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-400 text-left">
                <th scope="col" className="py-1 pr-3 font-medium">{importT("import.whatif.baseline_col.approach")}</th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">{t("organizer.ui.baseline_col.claimed")}</th>
                <th scope="col" className="py-1 pr-3 font-medium">{importT("import.whatif.baseline_col.executable")}</th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">{importT("import.whatif.baseline_col.verified")}</th>
                <th scope="col" className="whitespace-nowrap py-1 pr-3 text-right font-medium">{importT("import.whatif.baseline_col.g")}</th>
                <th scope="col" className="whitespace-nowrap py-1 pr-3 text-right font-medium">{importT("import.whatif.l")}</th>
                <th scope="col" className="whitespace-nowrap py-1 pr-3 text-right font-medium">{importT("import.whatif.n")}</th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">{importT("import.whatif.baseline_col.cost")}</th>
                <th scope="col" className="py-1 pr-3 font-medium">{importT("import.whatif.baseline_col.repaired")}</th>
                <th scope="col" className="py-1 font-medium">{importT("import.whatif.baseline_col.requirements")}</th>
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r) => (
                <BaselineRowView key={r.id} st={st} r={r} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {b.d_ties_joint === true && (
        <p className="mt-2 text-sm text-gray-700">
          {t("organizer.ui.d_ties_short")}
          <InfoTip label={t("organizer.ui.tip.d_ties")}>{t("organizer.ui.d_ties")}</InfoTip>
        </p>
      )}
      {b.d_ties_joint === false && (
        <p className="mt-2 text-sm text-gray-700">
          {t("organizer.ui.d_differs")}
        </p>
      )}
      <MoreInfo summary={t("organizer.ui.more.approaches")} className="mt-2 text-sm">
        {b.rows.length > 0 && (
          <dl className="space-y-1">
            {b.rows.map((r) => (
              <div key={r.id}>
                <dt className="font-medium">{libString(r.label)}</dt>
                <dd className="text-gray-700">
                  {lib(r.description)}
                  {r.repaired ? <> {lib(r.repaired.note)}</> : ""}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <ul className="list-disc pl-5 text-xs text-gray-600">
          {b.notes.map((n) => (
            <li key={n}>{lib(n)}</li>
          ))}
        </ul>
      </MoreInfo>
    </div>
  );
}

/**
 * 第 2 步（结果）或第 3 步（对比与假设）的结果区，用给定的视图渲染（与页面同一套组件与文字）。
 * 页面本身由设置算出视图；这里给测试用，可以直接渲染权衡模式、公平下限、做不到的要求等视图。
 */
export function SampleResultsView({
  entry,
  view,
  step,
}: {
  entry: Pick<ClientScenarioEntry, "id" | "scenario" | "floors">;
  view: WhatIfView;
  step: 2 | 3;
}) {
  const names = useMemo(
    () => ({ id: entry.id, measures: entry.scenario.interventions, floors: entry.floors }),
    [entry.id, entry.scenario.interventions, entry.floors],
  );
  const st = useSampleText(names);
  return step === 2 ? <Results st={st} view={view} /> : <ResultsReference st={st} view={view} />;
}

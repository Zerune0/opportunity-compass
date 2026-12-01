/**
 * 导入名单 What-if 第 1 步的设置（主办方描述的项目、选的目录机会、措施、预算），以及把它们交给 lib 的纯函数。
 *
 * 存放：只在内存里——模块级的 store，组件用 useImportedSettings()（useSyncExternalStore）读。
 * - /organizer 与 /organizer/barriers 之间的客户端导航（next/link）保留设置；刷新或关掉页面就没了。
 * - 不写任何浏览器存储（lib/store 没有对应的键），页面上明说「设置不保存，刷新后重置」。
 * - 只有客户端的事件处理会写它；服务器端渲染读到的永远是空设置（getServerSnapshot 固定返回 EMPTY_SETTINGS）。
 *
 * 草稿按表单原样存文字（数字也是文字）。programInput / measureInput 把草稿变成 lib 的输入：空 = null（没填），
 * 其余原样交给 lib（写的不是数字时 Number() 得到 NaN，由 lib 报「不合格」）——问题一律由 lib 给出（代码 + 参数），
 * 这里不另写规则，也不替主办方补任何数字。
 * resolveSettings：草稿 + 名单 + 评估日期 + 目录机会 → buildOrganizerProgram + buildImportedScenario 的问题或场景。
 */
import { useSyncExternalStore } from "react";
import { buildOrganizerProgram, organizerProgramId, programScopeProblems, type OrganizerProgramFormat, type OrganizerProgramInput, type ProgramProblem } from "@/lib/joint/organizer-program";
import { buildImportedScenario, measureId, type MeasureProblem, type OrganizerMeasureInput, type ScenarioProblem } from "@/lib/organizer-import";
import type { DeviceType, Opportunity, OrganizerImportRow, Scenario, SupportType } from "@/lib/types";
import { DEVICE_TYPES } from "@/lib/validation";

// ───────────────────────────── 草稿 ─────────────────────────────

export interface ProgramDraft {
  title: string;
  format: "" | OrganizerProgramFormat;
  fee: string;
  hours: string;
  /** 是否需要自费差旅（线下 / 混合才问）。 */
  travel: "" | "yes" | "no";
  city: string;
  state: string;
  /** '' = 还没选；none = 明确不需要任何设备；some = 需要下面勾选的设备。 */
  devicesMode: "" | "none" | "some";
  devices: DeviceType[];
  gradeMin: string;
  gradeMax: string;
}

export interface MeasureDraft {
  /** React key（稳定，删掉前面的措施时不变）。 */
  key: number;
  type: "" | SupportType;
  quantity: string;
  unlimited: boolean;
  unitCost: string;
  fixedCost: string;
  device: "" | DeviceType;
  /** 费用减免：只免报名费，或每人最多抵多少。 */
  feeMode: "" | "fee_only" | "amount";
  /** 费用减免的金额，或交通补助的金额（可选，只用于展示）。 */
  amount: string;
  hours: string;
  label: string;
  /** true = 对第 1 步选的全部项目与机会有效。 */
  appliesToAll: boolean;
  appliesTo: string[];
}

export interface ImportedSettings {
  /** 主办方动过设置（障碍汇总页据此区分「还没有设置」与「设置没填完」）。 */
  edited: boolean;
  /** 点过「See results」：之后每个问题都显示在对应的控件旁边。 */
  attempted: boolean;
  useProgram: boolean;
  program: ProgramDraft;
  /** 选的目录机会 id。 */
  pickedIds: string[];
  measures: MeasureDraft[];
  budget: string;
  nextKey: number;
}

export const EMPTY_PROGRAM: ProgramDraft = {
  title: "",
  format: "",
  fee: "",
  hours: "",
  travel: "",
  city: "",
  state: "",
  devicesMode: "",
  devices: [],
  gradeMin: "",
  gradeMax: "",
};

export const EMPTY_SETTINGS: ImportedSettings = {
  edited: false,
  attempted: false,
  useProgram: true,
  program: EMPTY_PROGRAM,
  pickedIds: [],
  measures: [],
  budget: "",
  nextKey: 1,
};

/** 新加的一项措施：什么数字都不填（不替主办方编数字）；默认对全部项目与机会有效。 */
export function emptyMeasure(key: number): MeasureDraft {
  return {
    key,
    type: "",
    quantity: "",
    unlimited: false,
    unitCost: "",
    fixedCost: "",
    device: "",
    feeMode: "",
    amount: "",
    hours: "",
    label: "",
    appliesToAll: true,
    appliesTo: [],
  };
}

// ───────────────────────────── 内存里的 store ─────────────────────────────

let current: ImportedSettings = EMPTY_SETTINGS;
const listeners = new Set<() => void>();

export function readSettings(): ImportedSettings {
  return current;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 改设置（只在事件处理里调用）。 */
export function updateSettings(change: (s: ImportedSettings) => ImportedSettings): void {
  current = { ...change(current), edited: true };
  for (const listener of listeners) listener();
}

/** 测试用：回到空设置。 */
export function resetSettings(): void {
  current = EMPTY_SETTINGS;
  for (const listener of listeners) listener();
}

const serverSnapshot = () => EMPTY_SETTINGS;

export function useImportedSettings(): ImportedSettings {
  return useSyncExternalStore(subscribeSettings, readSettings, serverSnapshot);
}

// 几个常用的改法（纯函数，返回新对象）。

export function withProgram(s: ImportedSettings, patch: Partial<ProgramDraft>): ImportedSettings {
  return { ...s, program: { ...s.program, ...patch } };
}

export function withMeasure(s: ImportedSettings, key: number, patch: Partial<MeasureDraft>): ImportedSettings {
  return { ...s, measures: s.measures.map((m) => (m.key === key ? { ...m, ...patch } : m)) };
}

export function withNewMeasure(s: ImportedSettings): ImportedSettings {
  return { ...s, measures: [...s.measures, emptyMeasure(s.nextKey)], nextKey: s.nextKey + 1 };
}

export function withoutMeasure(s: ImportedSettings, key: number): ImportedSettings {
  return { ...s, measures: s.measures.filter((m) => m.key !== key) };
}

export function withPicked(s: ImportedSettings, id: string, on: boolean): ImportedSettings {
  const set = new Set(s.pickedIds);
  if (on) set.add(id);
  else set.delete(id);
  return { ...s, pickedIds: [...set] };
}

// ───────────────────────────── 草稿 → lib 的输入 ─────────────────────────────

/** 空（或全是空白）= null（没填）；否则 Number()，写的不是数字时是 NaN，由 lib 报不合格。 */
export function numberOrNull(text: string): number | null {
  const t = text.trim();
  return t === "" ? null : Number(t);
}

const textOrNull = (text: string): string | null => (text.trim() === "" ? null : text);

/** 线下或混合（要问差旅与地点）。 */
export const needsPlace = (format: ProgramDraft["format"]): boolean => format === "in_person" || format === "hybrid";

/** 主办方描述的项目的表单 → OrganizerProgramInput。线上项目不问差旅与地点（传 null）。 */
export function programInput(d: ProgramDraft): OrganizerProgramInput {
  const place = needsPlace(d.format);
  return {
    title: d.title === "" ? null : d.title,
    format: d.format === "" ? null : d.format,
    fee_usd: numberOrNull(d.fee),
    hours_per_week: numberOrNull(d.hours),
    requires_paid_travel: place ? (d.travel === "yes" ? true : d.travel === "no" ? false : null) : null,
    city: place ? textOrNull(d.city) : null,
    state: place ? textOrNull(d.state) : null,
    // 选了「这些设备」却一个都没勾 = 没回答（null），不当作「不需要设备」。
    required_devices:
      d.devicesMode === "none" ? [] : d.devicesMode === "some" && d.devices.length > 0 ? DEVICE_TYPES.filter((x) => d.devices.includes(x)) : null,
    grade_min: numberOrNull(d.gradeMin),
    grade_max: numberOrNull(d.gradeMax),
  };
}

/**
 * 一项措施的表单 → OrganizerMeasureInput。只带这个类型用得上的字段（换了类型后，别的类型的草稿留着、但不交给 lib）。
 * intendedIds = 第 1 步打算放进场景的项目与机会（含没填完的自己的项目）；「只对这些有效」里不在其中的 id 去掉。
 */
export function measureInput(d: MeasureDraft, intendedIds: readonly string[]): OrganizerMeasureInput {
  const type = d.type === "" ? null : d.type;
  const m: OrganizerMeasureInput = {
    type,
    quantity: d.unlimited ? "unlimited" : numberOrNull(d.quantity),
    unit_cost_usd: numberOrNull(d.unitCost),
    fixed_cost_usd: numberOrNull(d.fixedCost),
    opportunity_ids: d.appliesToAll ? null : intendedIds.filter((id) => d.appliesTo.includes(id)),
    label: d.label === "" ? null : d.label,
  };
  if (type === "device") m.device = d.device === "" ? null : d.device;
  if (type === "time_support") m.hours_per_week = numberOrNull(d.hours);
  if (type === "fee_waiver") m.amount_usd = d.feeMode === "fee_only" ? "fee_only" : d.feeMode === "amount" ? numberOrNull(d.amount) : null;
  if (type === "transport_subsidy") m.amount_usd = numberOrNull(d.amount);
  return m;
}

// ───────────────────────────── 设置 → 场景 ─────────────────────────────

/** 主办方自己的项目的 id（只有一个）。 */
export const PROGRAM_ID = organizerProgramId(1);

export interface IntendedOpportunity {
  id: string;
  /** 目录机会的标题；自己的项目为主办方写的名称（可能为空，页面另写「Your program」）。 */
  title: string;
  kind: "program" | "catalog";
}

export interface ResolvedSettings {
  /** 打算放进场景的项目与机会（按页面顺序：自己的项目在前）。 */
  intended: IntendedOpportunity[];
  programProblems: ProgramProblem[];
  scenarioProblems: ScenarioProblem[];
  measureProblems: MeasureProblem[];
  /** 全部合格时的场景（origin 'imported'），否则 null（不计算）。 */
  scenario: Scenario | null;
}

/**
 * 校验第 1 步的设置并拼出场景（buildOrganizerProgram + buildImportedScenario）。
 * 自己的项目没填完时它不进场景，由此引起的两条问题不重复报（它本身的问题已经列出）：
 * 「没有任何机会」与措施里「这个机会不在场景里」（指向自己的项目）。
 */
export function resolveSettings(
  settings: ImportedSettings,
  rows: readonly OrganizerImportRow[],
  evaluationDate: string,
  catalog: readonly Opportunity[],
): ResolvedSettings {
  const program = settings.useProgram ? buildOrganizerProgram(programInput(settings.program), 1) : null;
  const picked = catalog.filter((o) => settings.pickedIds.includes(o.id));
  const intended: IntendedOpportunity[] = [
    ...(settings.useProgram ? [{ id: PROGRAM_ID, title: settings.program.title, kind: "program" as const }] : []),
    ...picked.map((o) => ({ id: o.id, title: o.title, kind: "catalog" as const })),
  ];
  const intendedIds = intended.map((o) => o.id);
  const opportunities = [...(program?.status === "ok" ? [program.opportunity] : []), ...picked];
  const built = buildImportedScenario({
    rows,
    evaluation_date: evaluationDate,
    opportunities,
    measures: settings.measures.map((m) => measureInput(m, intendedIds)),
    budget_usd: numberOrNull(settings.budget),
  });
  const programInvalid = program?.status === "invalid";
  let scenarioProblems = built.status === "invalid" ? built.problems : [];
  let measureProblems = built.status === "invalid" ? built.measure_problems : [];
  if (programInvalid) {
    scenarioProblems = scenarioProblems.filter((p) => p.code !== "no_opportunities");
    measureProblems = measureProblems.filter((p) => !(p.code === "opportunity_unknown" && p.params.opportunity_id === PROGRAM_ID));
  }
  const okScenario = built.status === "ok" && !programInvalid ? built.scenario : null;
  // 自己的项目只留下不到 10 名学生时，这次不给任何结果（每次改设置都是一次新的查询，见 lib 的 programScopeProblems）。
  const scopeProblems = okScenario === null ? [] : programScopeProblems(okScenario);
  return {
    intended,
    programProblems: [...(program?.status === "invalid" ? program.problems : []), ...scopeProblems],
    scenarioProblems,
    measureProblems,
    scenario: scopeProblems.length > 0 ? null : okScenario,
  };
}

/** 第 k 项（0 起）措施在场景里的 id（与 lib 的 measureId 相同，页面按它找回主办方写的名称）。 */
export const measureIdAt = (k: number): string => measureId(k);

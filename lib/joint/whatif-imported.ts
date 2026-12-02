/**
 * runImportedWhatIf(scenario, input, availableFloors?) —— 主办方**导入的名单**（scenarioOrigin = 'imported'）上的
 * What-if 视图（C2）。页面上导入名单的 What-if 只能用它；示例场景照旧用 ./whatif 的 runWhatIf / runWhatIfWithPlan
 * （它们对导入的场景抛错，这里对示例场景抛错）。
 *
 * 计算与示例场景完全相同（同一个 computeWhatIf：同一次求解、同一次独立复核，求解器与验证器不变），区别只在输出：
 * 1. **任何学生数或对数都只给档位**（./bands：0、fewer than 10、10–19、20–29……），没有确切值：R0、R1、新增 G、失去 L、
 *    「仍未覆盖」的对数与各原因、没有任何可达机会的学生数、每项措施服务的学生数、名额占用、公平底线各行的人数、基线对比各行。
 *    净值 N 不给数字，只给 G 与 L 两个档位的比较（net）。只有名单的大小（学生数、机会数）照实。
 *    以前是逐格隐藏小组再做互补抑制，挡不住重叠分组的容斥，所以改成全部分档（C2 评审后用户的决定）。
 * 2. 由计数算出来的金额（每项措施的每人成本与小计、方案的每人成本合计与总成本、余额）给出档位推出的范围（UsdRange）；
 *    固定成本与预算照实。
 * 3. 同一批对的对数与学生数不同时给出；复核各项不给 detail；公平底线不给比例（两个档位相除没有意义，也可能缩小范围），
 *    只给是否达到。
 * 4. **带计数的英文句子一律不给**：求解器说明（如「proved optimal: 12 pairs newly reachable」）、替代 / 条件性结果的说明、
 *    失去的说明、假设里带数字的句子——判断方法：去掉引号里的名称与 ISO 日期后还有数字就不给；提到所选公平底线
 *    （`"标签"` 或 `"id"`）的也不给。withheld_text_count 记去掉了几条。
 * 5. 不说「示例」：is_sample = false、origin = 'imported'；labels 没有 sample 一项；数据来源、机会来源与主办方项目的假设
 *    是说明代码（assumption_codes）；求解器与基线输出里导入名单专用的模拟说明换成代码（solver_note_codes、baselines.note_codes）。
 * 6. 没有「回到学生端的桥」：不返回方案明细，./bridge 的 decideBridge 对 origin = 'imported' 返回 not_available。
 * 7. 不含基线对比（大名单上很慢）：页面另外调用 runImportedBaselines（同一份选项、同样的分档；名单太大时返回 too_large；
 *    各做法自己声称的可达对数与带声称计数的说明不给）。
 * 8. 求解器达到搜索上限时（大名单 × 很多机会时，枚举措施子集就会用完节点，返回空方案），换成复核通过、更好的贪心方案
 *    （./imported-greedy 的 solveImported），状态仍是 SEARCH_LIMIT_REACHED；search 字段告诉页面要醒目地说
 *    「搜索提前停止，这是找到的最好方案，没有证明最优」。名单 × 机会超过测试过的规模（IMPORTED_TESTED_PAIR_LIMIT）时给 size_warning。
 *
 * 纯函数：确定性、不读系统时钟、无随机、无 IO、不调 AI；不修改输入。所有结果都是模拟；可达 ≠ 录取。
 */
import { scenarioOrigin } from '../types';
import type { Allocation, FairnessFloor, JointPlan, JointResult, Scenario, SolveOptions, VerifyOptions } from '../types';
import { BAND_WIDTH, bandCount, compareBands, usdRange, usdRemaining, type CountBand, type NetComparison, type UsdRange } from './bands';
import { BASELINE_NOTES, compareBaselinesWithPlans } from './baselines';
import { solveImported } from './imported-greedy';
import { isOrganizerProgram } from './organizer-program';
import { SIM_NOTE_IMPORTED } from './solve';
import { createJointEvaluator, verifyAndMeasure } from './verify';
import {
  WHATIF_LABELS,
  UNCOVERED_REASON_ORDER,
  baselinesView,
  computeWhatIf,
  isPlaceholderOpportunity,
  whatIfSetup,
  type WhatIfAlternative,
  type WhatIfBaselineRow,
  type WhatIfBaselines,
  type WhatIfCapacity,
  type WhatIfConditional,
  type WhatIfFairnessRow,
  type WhatIfInput,
  type WhatIfLabels,
  type WhatIfOutcomeSummary,
  type WhatIfSelected,
  type WhatIfUncoveredReason,
  type WhatIfView,
} from './whatif';

export type { CountBand, NetComparison, UsdRange };

// ───────────────────────────── 输出类型 ─────────────────────────────

/** 公平底线的一行（没有英文句子、没有比例；人数是档位）。 */
export interface ImportedFairnessRow {
  floor_id: string;
  label: string;
  basis: string;
  /** 要求的最低比例（百分比）——主办方的设置，不是计数。 */
  min_ratio_percent: number;
  /** 是否达到底线（分母为 0 时按契约算达到）。 */
  satisfied: boolean;
  /** 分母：群体中至少对一个机会符合官方资格的学生数。 */
  eligible_members: CountBand;
  /** 分子：其中方案后至少有一个可达对的学生数。 */
  covered_members: CountBand;
  /** 当前启用的措施下最多可覆盖的成员数（上界）；没有计算时为 null。 */
  max_coverable: CountBand | null;
}

export interface ImportedUncoveredReason {
  kind: WhatIfUncoveredReason['kind'];
  /** 方案后仍不可达、且带这个原因的（学生, 机会）对数的档位。 */
  pairs: CountBand;
  /** 原因说明（固定英文，不含数字）；对数不为 0 时给出，否则 null。 */
  cause: string | null;
}

export interface ImportedWhatIfUncovered {
  /** 方案后仍不可达的（学生, 机会）对数（= 全部对 − R1）的档位。 */
  pairs: CountBand;
  /** 方案后没有任何可达机会的学生数的档位。 */
  students_with_none_reachable: CountBand;
  /** 七种原因，按 UNCOVERED_REASON_ORDER 的顺序全部列出。 */
  reasons: ImportedUncoveredReason[];
}

/** 失去可达：对数与收回条数的档位；带数字的说明不给。导入的名单没有已有 grant，所以一直是 0。 */
export interface ImportedWhatIfLoss {
  lost_pairs: CountBand;
  groups: { revoked_title: string; forced_by_title: string | null; revoked_count: CountBand; pairs: CountBand }[];
  headline: string | null;
  protect_note: string | null;
}
type NoParams = Record<string, never>;

/**
 * 导入视图里的说明代码（页面从文案表取字；库里不放这些英文句子）。旧的英文句子见交付报告。
 * - 假设（assumption_codes）：data_imported_list、opportunities_*、program_*；
 * - 求解器说明（solver_note_codes）：solver_simulated_imported_list；
 * - 基线说明（baselines.note_codes）：baselines_d_tie_this_list、baselines_simulated_imported_list。
 */
export interface ImportedNoteParams {
  /** 学生来自导入的匿名名单；措施、成本、名额与预算是主办方填的；结果是模拟，不代表真实影响。 */
  data_imported_list: NoParams;
  /** 目录里的真实机会（count 个）：它们的主办方没有参与，也不提供这些措施。 */
  opportunities_catalog: { count: number };
  /** 主办方自己描述的项目（count 个）：由主办方描述，未核实。 */
  opportunities_organizer_program: { count: number };
  /** 占位机会（count 个）：待换成已核实的真实机会。 */
  opportunities_placeholder: { count: number };
  /** 主办方描述的项目：表单没问到的资格条件按「没有」处理——除了（可选的）年级范围，没有年龄、地区、公民身份或身份标签的限制。 */
  program_no_other_eligibility_limits: { count: number };
  /** 主办方描述的项目：没有截止日期（按正在进行、随时可参加处理）。 */
  program_no_deadline: { count: number };
  /** 主办方描述的项目：除报名费外，没有准备时间或准备花费。 */
  program_no_prep: { count: number };
  /** 求解器的模拟说明（导入名单版）。 */
  solver_simulated_imported_list: NoParams;
  /** 基线 D 与联合求解打平是预期可能出现的结果，只说明这份名单上的情况。 */
  baselines_d_tie_this_list: NoParams;
  /** 基线对比全部是用导入的名单与填的措施模拟的结果。 */
  baselines_simulated_imported_list: NoParams;
}

export type ImportedNoteCode = keyof ImportedNoteParams;

const IMPORTED_NOTE_CODE_SET: Record<ImportedNoteCode, true> = {
  data_imported_list: true,
  opportunities_catalog: true,
  opportunities_organizer_program: true,
  opportunities_placeholder: true,
  program_no_other_eligibility_limits: true,
  program_no_deadline: true,
  program_no_prep: true,
  solver_simulated_imported_list: true,
  baselines_d_tie_this_list: true,
  baselines_simulated_imported_list: true,
};

/** 全部说明代码（页面的测试用它检查每个代码都有文字）。 */
export const IMPORTED_NOTE_CODES = Object.keys(IMPORTED_NOTE_CODE_SET) as ImportedNoteCode[];

export type ImportedNote = { [C in ImportedNoteCode]: { code: C; params: ImportedNoteParams[C] } }[ImportedNoteCode];

const note = <C extends ImportedNoteCode>(code: C, params: ImportedNoteParams[C]): ImportedNote => ({ code, params }) as ImportedNote;


/** 基线对比一行的总数（档位与金额范围）。 */
export interface ImportedBaselineMetrics {
  R1_count: CountBand;
  G: CountBand;
  L: CountBand;
  /** 不给 N 的数字：只比较 G 与 L 的档位。 */
  net: NetComparison;
  total_usd: UsdRange;
}

/**
 * 导入视图的基线对比一行：**没有 claimed_reachable**（各做法自己声称的可达对数是按属性分的子群体）；复核后的总数是档位，
 * 成本是范围；截断的说明（含「保留 / 跳过多少对」）不给（空字符串）。
 */
export type ImportedBaselineRow = Omit<WhatIfBaselineRow, 'claimed_reachable' | 'verified' | 'repaired'> & {
  verified: ImportedBaselineMetrics | null;
  repaired: (ImportedBaselineMetrics & { note: '' }) | null;
};

/** 导入名单的基线对比（runImportedBaselines 的 ok 结果）：说明里导入名单专用的两句换成代码，其余（已有的英文说明）原样。 */
export interface ImportedWhatIfBaselines {
  rows: ImportedBaselineRow[];
  notes: string[];
  note_codes: ImportedNote[];
  d_ties_joint: WhatIfBaselines['d_ties_joint'];
  /** 因含有计数（或提到所选公平底线）而不给的说明条数（含各行截断的说明）；页面可以说一句。 */
  withheld_note_count: number;
}

/** 一项选中措施：服务的学生数是档位；每人成本与小计是档位推出的范围（单价为 0 时确切）。 */
export interface ImportedSelected {
  id: string;
  title: string;
  students_served: CountBand;
  fixed_usd: number;
  per_student_usd: UsdRange;
  subtotal_usd: UsdRange;
}

/** 方案成本：固定成本照实；每人成本合计与总成本是范围。 */
export interface ImportedPlanCost {
  fixed_usd: number;
  per_student_usd: UsdRange;
  total_usd: UsdRange;
}

/** What-if 主结果的成本（没有评估时为 null）。 */
export interface ImportedWhatIfCost {
  fixed_usd: number | null;
  per_student_usd: UsdRange | null;
  total_usd: UsdRange | null;
  budget_usd: number | null;
  remaining_usd: UsdRange | null;
}

/** 名额占用的一格：占用人数是档位；不说是否已满（满了就等于名额，那是确切数）。 */
export interface ImportedCapacitySlot {
  scope_label: string;
  used: CountBand;
  capacity: number | null;
}

/** 名额占用（导入的名单没有已有支持，所以不给已有 grant 的条数）。 */
export interface ImportedCapacity {
  id: string;
  title: string;
  selected: boolean;
  unlimited: boolean;
  slots: ImportedCapacitySlot[];
}

/**
 * 求解器有没有达到搜索上限：limit_reached = 主结果的状态是 SEARCH_LIMIT_REACHED（页面要醒目地说
 * 「搜索提前停止，这是找到的最好方案，没有证明最优」）；greedy_used = 显示的是复核通过的贪心方案。
 */
export interface ImportedSearchInfo {
  limit_reached: boolean;
  greedy_used: boolean;
}

export interface ImportedWhatIfOutcomeSummary {
  R1_count: CountBand;
  G: CountBand;
  L: CountBand;
  net: NetComparison;
  cost: ImportedPlanCost;
  selected: ImportedSelected[];
  loss_text: string | null;
  fairness: ImportedFairnessRow[];
}

export interface ImportedWhatIfAlternative extends ImportedWhatIfOutcomeSummary, Pick<WhatIfAlternative, 'relaxed'> {
  /** 求解器的说明；带计数或提到所选底线时为 null。 */
  note: string | null;
}

/** 条件性结果（与主结果之差不给：差值也是计数）。 */
export interface ImportedWhatIfConditional
  extends ImportedWhatIfOutcomeSummary,
    Pick<WhatIfConditional, 'status' | 'status_label' | 'assumed_approved' | 'verification_passed'> {
  note: string | null;
}

/**
 * 导入视图的一项复核：只有名称、标签与是否通过。验证器的 detail 不给——那些句子把对数与学生数混在一起。
 */
export interface ImportedWhatIfCheck {
  name: string;
  label: string;
  passed: boolean;
}

export interface ImportedWhatIfVerification {
  passed: boolean;
  checks: ImportedWhatIfCheck[];
  note: string | null;
}

/** 导入名单的固定标签：没有 sample 一项（页面自己写「导入的名单」）。 */
export type ImportedWhatIfLabels = Omit<WhatIfLabels, 'sample'>;

export const IMPORTED_WHATIF_LABELS: ImportedWhatIfLabels = {
  simulation: WHATIF_LABELS.simulation,
  placeholder_opportunity: WHATIF_LABELS.placeholder_opportunity,
  reachable_not_admission: WHATIF_LABELS.reachable_not_admission,
};

export interface ImportedWhatIfOpportunity {
  id: string;
  title: string;
  /** 占位 / 示例机会（导入名单的页面一般不会有）。 */
  is_placeholder: boolean;
  /** 主办方自己描述的项目（未核实）。 */
  is_organizer_program: boolean;
}

/** 导入名单的 What-if 视图。所有学生数与对数都是档位（规则见文件头）。 */
export interface ImportedWhatIfView {
  origin: 'imported';
  is_sample: false;
  /** 档宽（页面写「数字按 10 一档显示」）。 */
  band_width: number;
  /** 名单不到 band_width 名学生：每个计数都是 0 或 fewer than 10。 */
  small_list: boolean;
  scenario_title: string;
  evaluation_date: string;
  /** 名单的大小（照实）。 */
  student_count: number;
  opportunities: ImportedWhatIfOpportunity[];
  effective: WhatIfView['effective'];
  input_errors: string[];
  mode: WhatIfView['mode'];
  loss_cap: number | null;
  mode_label: string;
  mode_explanation: string;
  excluded: WhatIfView['excluded'];
  /** 正在运行的措施（导入的名单没有）：不给已有 grant 的条数。 */
  running: { id: string; title: string; accepts_new: boolean }[];
  ignored_required: WhatIfView['ignored_required'];
  status: WhatIfView['status'];
  status_label: string;
  status_explanation: string;
  search: ImportedSearchInfo;
  /** 学生数 × 机会数超过测试过的规模时给出；否则 null。 */
  size_warning: { pairs: number; tested_pairs: number } | null;
  /** 没有评估时为 null。 */
  R0_count: CountBand | null;
  R1_count: CountBand | null;
  G: CountBand | null;
  L: CountBand | null;
  /** 不给 N 的数字：只比较 G 与 L 的档位。没有评估时为 null。 */
  net: NetComparison | null;
  cost: ImportedWhatIfCost;
  selected: ImportedSelected[];
  capacity_usage: ImportedCapacity[];
  verification: ImportedWhatIfVerification;
  alternative: ImportedWhatIfAlternative | null;
  conditional: ImportedWhatIfConditional | null;
  uncovered: ImportedWhatIfUncovered | null;
  loss: ImportedWhatIfLoss | null;
  fairness: ImportedFairnessRow[];
  /** 求解器的说明里不带计数的英文句子（导入名单专用的那句换成了 solver_note_codes）。 */
  solver_notes: string[];
  solver_note_codes: ImportedNote[];
  /** 假设说明：导入名单专用的部分是代码（排在前面），assumptions 是已有的通用英文句子（不带计数的）。 */
  assumption_codes: ImportedNote[];
  assumptions: string[];
  /** 因带计数或提到所选底线而不给的文字条数。 */
  withheld_text_count: number;
  labels: ImportedWhatIfLabels;
}

// ───────────────────────────── 分档与去掉带计数的句子 ─────────────────────────────

/** 句子里有没有计数：去掉引号里的名称（措施名可能带数字）与 ISO 日期（评估日期）后还有数字。 */
export function carriesCount(text: string): boolean {
  return /\d/.test(text.replace(/"[^"]*"/g, '').replace(/\b\d{4}-\d{2}-\d{2}\b/g, ''));
}

/** 方案里每项措施服务的不同学生数。 */
function servedCounts(allocations: readonly Allocation[]): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const a of allocations) {
    const set = sets.get(a.intervention_id) ?? new Set<string>();
    set.add(a.student_id);
    sets.set(a.intervention_id, set);
  }
  return new Map([...sets].map(([id, set]) => [id, set.size]));
}

/**
 * 一个方案的成本范围：固定成本照实；每项措施的每人成本 = 服务人数（档位）× 单价。总成本不超过预算（方案可执行）。
 * plan 里选中但没有分配的措施只计固定成本。
 */
function planCost(
  scenario: Scenario,
  plan: { selected_intervention_ids: readonly string[]; allocations: readonly Allocation[] },
  budget: number | null,
): { fixed: number; perStudent: UsdRange; total: UsdRange; byMeasure: Map<string, { band: CountBand; unit: number; fixed: number }> } {
  const byId = new Map(scenario.interventions.map((iv) => [iv.id, iv]));
  const served = servedCounts(plan.allocations);
  const byMeasure = new Map<string, { band: CountBand; unit: number; fixed: number }>();
  let fixed = 0;
  for (const id of plan.selected_intervention_ids) {
    const iv = byId.get(id);
    const f = iv?.fixed_cost_usd ?? 0;
    fixed += f;
    byMeasure.set(id, { band: bandCount(served.get(id) ?? 0), unit: iv?.unit_cost_usd ?? 0, fixed: f });
  }
  const terms = [...byMeasure.values()].map((m) => ({ band: m.band, unit: m.unit }));
  return { fixed, perStudent: usdRange(0, terms), total: usdRange(fixed, terms, budget), byMeasure };
}

function selectedRows(selected: readonly WhatIfSelected[], cost: ReturnType<typeof planCost>): ImportedSelected[] {
  return selected.map((s) => {
    const m = cost.byMeasure.get(s.id) ?? { band: bandCount(s.students_served), unit: 0, fixed: s.fixed_usd };
    const term = [{ band: m.band, unit: m.unit }];
    return {
      id: s.id,
      title: s.title,
      students_served: bandCount(s.students_served),
      fixed_usd: s.fixed_usd,
      per_student_usd: usdRange(0, term),
      subtotal_usd: usdRange(s.fixed_usd, term),
    };
  });
}

function capacityRows(usage: readonly WhatIfCapacity[]): ImportedCapacity[] {
  return usage.map((c) => ({
    id: c.id,
    title: c.title,
    selected: c.selected,
    unlimited: c.unlimited,
    slots: c.slots.map((sl) => ({ scope_label: sl.scope_label, used: bandCount(sl.used), capacity: sl.capacity })),
  }));
}

function fairnessRow(r: WhatIfFairnessRow): ImportedFairnessRow {
  return {
    floor_id: r.floor_id,
    label: r.label,
    basis: r.basis,
    min_ratio_percent: r.min_ratio_percent,
    satisfied: r.satisfied,
    eligible_members: bandCount(r.eligible_members),
    covered_members: bandCount(r.covered_members),
    max_coverable: r.max_coverable === null ? null : bandCount(r.max_coverable),
  };
}

/**
 * 导入名单专用的假设代码（排在已有的通用英文假设前面）：数据来源一条；机会按目录 / 主办方项目 / 占位各一条（只说有的）；
 * 有主办方描述的项目时，再说表单没问到的条件按「没有」处理（S3）。
 */
function assumptionCodes(scenario: Scenario): ImportedNote[] {
  const programs = scenario.opportunities.filter((o) => isOrganizerProgram(o)).length;
  const placeholders = scenario.opportunities.filter((o) => isPlaceholderOpportunity(o)).length;
  const catalog = scenario.opportunities.length - programs - placeholders;
  const out: ImportedNote[] = [note('data_imported_list', {})];
  if (catalog > 0) out.push(note('opportunities_catalog', { count: catalog }));
  if (programs > 0) {
    out.push(
      note('opportunities_organizer_program', { count: programs }),
      note('program_no_other_eligibility_limits', { count: programs }),
      note('program_no_deadline', { count: programs }),
      note('program_no_prep', { count: programs }),
    );
  }
  if (placeholders > 0) out.push(note('opportunities_placeholder', { count: placeholders }));
  return out;
}

/** 求解器 / 基线输出里导入名单专用的英文句子 → 代码。 */
const SENTENCE_CODES = new Map<string, ImportedNoteCode>([
  [SIM_NOTE_IMPORTED, 'solver_simulated_imported_list'],
  [BASELINE_NOTES.d_tie_imported, 'baselines_d_tie_this_list'],
  [BASELINE_NOTES.simulation_imported, 'baselines_simulated_imported_list'],
]);

/** 把列表里导入名单专用的句子换成代码（其余句子原样）。 */
function splitCodes(texts: readonly string[]): { texts: string[]; codes: ImportedNote[] } {
  const out: string[] = [];
  const codes: ImportedNote[] = [];
  for (const t of texts) {
    const code = SENTENCE_CODES.get(t);
    if (code === undefined) out.push(t);
    else codes.push({ code, params: {} } as ImportedNote);
  }
  return { texts: out, codes };
}

// ───────────────────────────── 主函数 ─────────────────────────────

/**
 * 学生数 × 机会数测试过的最大规模（名单最多 2,000 名学生 × 自己的项目 + 目录里最多 49 个机会 = 100,000 个对；
 * 2026-12-02 用当时目录里的 40 个真实机会（2,000 × 41 = 82,000 个对）实测，见 ./imported-bands.test.ts）。
 * 超过时视图给 size_warning；目录超过 49 个机会时测试会提醒重新实测并更新这里。
 */
export const IMPORTED_TESTED_PAIR_LIMIT = 100_000;

/** 求解（达到搜索上限时可能换成贪心方案）。runImportedWhatIf 与 runImportedBaselines 共用。 */
function computeImported(scenario: Scenario, input: WhatIfInput, availableFloors: readonly FairnessFloor[]) {
  let greedyUsed = false;
  const solve = (eff: Scenario, opts: SolveOptions): JointResult => {
    const out = solveImported(eff, opts);
    greedyUsed = out.fallback === 'greedy';
    return out.result;
  };
  // 基线对比很慢（大名单上十几秒），拆到 runImportedBaselines，这里不做。
  const { view, internals } = computeWhatIf(scenario, input, availableFloors, { baselines: false, solve });
  return { view, result: internals.result, greedyUsed };
}

/**
 * 导入名单的 What-if（规则见文件头）。scenarioOrigin(scenario) 不是 'imported' 时抛错（示例场景用 runWhatIf）。
 * @param availableFloors 可选的公平底线（页面给出）；input.fairnessFloorIds 只能从这里选。
 */
export function runImportedWhatIf(scenario: Scenario, input: WhatIfInput, availableFloors: readonly FairnessFloor[] = []): ImportedWhatIfView {
  if (scenarioOrigin(scenario) !== 'imported') {
    throw new Error('runImportedWhatIf is for imported lists (origin "imported"); use runWhatIf for sample scenarios.');
  }
  const { view, result, greedyUsed } = computeImported(scenario, input, availableFloors);
  const evaluated = result !== null && view.R0_count !== null;
  const budget = view.cost.budget_usd;

  // 带计数或提到所选公平底线的句子不给。
  const markers = view.effective.fairness_floor_ids.flatMap((id) => {
    const f = availableFloors.find((x) => x.id === id);
    return [`"${id}"`, ...(f ? [`"${f.label}"`] : [])];
  });
  let withheld = 0;
  const keepText = (text: string | null): string | null => {
    if (text === null) return null;
    if (carriesCount(text) || markers.some((m) => text.includes(m))) {
      withheld += 1;
      return null;
    }
    return text;
  };
  const keepList = (texts: readonly string[]): string[] => texts.map(keepText).filter((t): t is string => t !== null);

  const band = (n: number | null): CountBand | null => (n === null ? null : bandCount(n));
  const G = band(view.G);
  const L = band(view.L);

  const mainCost = result !== null ? planCost(scenario, result, budget) : null;
  const cost: ImportedWhatIfCost =
    view.cost.total_usd === null || mainCost === null
      ? { fixed_usd: null, per_student_usd: null, total_usd: null, budget_usd: budget, remaining_usd: null }
      : {
          fixed_usd: view.cost.fixed_usd,
          per_student_usd: mainCost.perStudent,
          total_usd: mainCost.total,
          budget_usd: budget,
          remaining_usd: budget === null ? null : usdRemaining(budget, mainCost.total),
        };

  const uncovered: ImportedWhatIfUncovered | null = view.uncovered
    ? {
        pairs: bandCount(view.uncovered.pairs),
        students_with_none_reachable: bandCount(view.uncovered.students_with_none_reachable),
        reasons: UNCOVERED_REASON_ORDER.map((kind): ImportedUncoveredReason => {
          const raw = view.uncovered!.reasons.find((r) => r.kind === kind);
          const pairs = raw?.pairs ?? 0;
          return { kind, pairs: bandCount(pairs), cause: pairs > 0 ? (raw?.cause ?? null) : null };
        }),
      }
    : null;

  const summaryOf = (s: WhatIfOutcomeSummary, plan: Pick<JointResult, 'selected_intervention_ids' | 'allocations'> | null): ImportedWhatIfOutcomeSummary => {
    const c = plan === null ? planCost(scenario, { selected_intervention_ids: [], allocations: [] }, budget) : planCost(scenario, plan, budget);
    const g = bandCount(s.G);
    const l = bandCount(s.L);
    return {
      R1_count: bandCount(s.R1_count),
      G: g,
      L: l,
      net: compareBands(g, l),
      cost: { fixed_usd: s.cost.fixed_usd, per_student_usd: c.perStudent, total_usd: c.total },
      selected: selectedRows(s.selected, c),
      loss_text: keepText(s.loss_text),
      fairness: s.fairness.map(fairnessRow),
    };
  };
  const alternative: ImportedWhatIfAlternative | null = view.alternative
    ? { ...summaryOf(view.alternative, result?.alternative ?? null), relaxed: view.alternative.relaxed, note: keepText(view.alternative.note) }
    : null;
  const conditional: ImportedWhatIfConditional | null = view.conditional
    ? {
        ...summaryOf(view.conditional, result?.conditional ?? null),
        status: view.conditional.status,
        status_label: view.conditional.status_label,
        assumed_approved: view.conditional.assumed_approved,
        verification_passed: view.conditional.verification_passed,
        note: keepText(view.conditional.note),
      }
    : null;

  const verification: ImportedWhatIfVerification = {
    passed: view.verification.passed,
    checks: view.verification.checks.map((c) => ({ name: c.name, label: c.label, passed: c.passed })),
    note: keepText(view.verification.note),
  };
  const loss: ImportedWhatIfLoss | null = view.loss
    ? {
        lost_pairs: bandCount(view.loss.lost_pairs),
        groups: view.loss.groups.map((g) => ({
          revoked_title: g.revoked_title,
          forced_by_title: g.forced_by_title,
          revoked_count: bandCount(g.revoked_count),
          pairs: bandCount(g.pairs),
        })),
        headline: keepText(view.loss.headline),
        protect_note: keepText(view.loss.protect_note),
      }
    : null;
  const solverSplit = splitCodes(view.solver_notes);
  const pairs = scenario.students.length * scenario.opportunities.length;

  // 逐个字段列出（不展开 view）：WhatIfView 以后加字段时这里不会自动带出确切数。
  return {
    origin: 'imported',
    is_sample: false,
    band_width: BAND_WIDTH,
    small_list: scenario.students.length < BAND_WIDTH,
    scenario_title: view.scenario_title,
    evaluation_date: view.evaluation_date,
    student_count: view.student_count,
    opportunities: scenario.opportunities.map((o) => ({
      id: o.id,
      title: o.title,
      is_placeholder: isPlaceholderOpportunity(o),
      is_organizer_program: isOrganizerProgram(o),
    })),
    effective: view.effective,
    input_errors: view.input_errors,
    mode: view.mode,
    loss_cap: view.loss_cap,
    mode_label: view.mode_label,
    mode_explanation: view.mode_explanation,
    excluded: view.excluded,
    running: view.running.map((r) => ({ id: r.id, title: r.title, accepts_new: r.accepts_new })),
    ignored_required: view.ignored_required,
    status: view.status,
    status_label: view.status_label,
    status_explanation: view.status_explanation,
    search: { limit_reached: view.status === 'SEARCH_LIMIT_REACHED', greedy_used: greedyUsed },
    size_warning: pairs > IMPORTED_TESTED_PAIR_LIMIT ? { pairs, tested_pairs: IMPORTED_TESTED_PAIR_LIMIT } : null,
    R0_count: evaluated ? band(view.R0_count) : null,
    R1_count: evaluated ? band(view.R1_count) : null,
    G: evaluated ? G : null,
    L: evaluated ? L : null,
    net: evaluated && G !== null && L !== null ? compareBands(G, L) : null,
    cost,
    selected: mainCost === null ? [] : selectedRows(view.selected, mainCost),
    capacity_usage: capacityRows(view.capacity_usage),
    verification,
    alternative,
    conditional,
    uncovered,
    loss,
    fairness: view.fairness.map(fairnessRow),
    solver_notes: keepList(solverSplit.texts),
    solver_note_codes: solverSplit.codes,
    assumption_codes: assumptionCodes(scenario),
    assumptions: keepList(view.assumptions),
    withheld_text_count: withheld,
    labels: IMPORTED_WHATIF_LABELS,
  };
}

// ───────────────────────────── 基线对比（单独计算） ─────────────────────────────

/**
 * 基线对比最多算多少个（学生, 机会）对（= 学生数 × 机会数）；超过时 runImportedBaselines 不计算，返回 too_large。
 * 取值依据（2026-12-01 在开发机上实测，紧预算、求解器达到搜索上限，见 ./imported-scale.test.ts）：最慢的是全部是自办项目：
 * 2,000 对 1.5–3.1 s，2,500 对 2.9 s，3,000 对 3.2–3.4 s，4,000 对 7.4 s，6,000 对 13.2 s。按不超过约 3 秒取 2,500。
 */
export const IMPORTED_BASELINE_PAIR_LIMIT = 2500;

export type ImportedBaselinesResult =
  | { status: 'ok'; baselines: ImportedWhatIfBaselines }
  /** 名单太大（学生数 × 机会数 > limit），没有计算。 */
  | { status: 'too_large'; pairs: number; limit: number }
  /** 设置不完整或不合法（与 runImportedWhatIf 的 input_errors 非空相同），没有计算。 */
  | { status: 'not_available' };

/**
 * 导入名单的基线对比（A 只看资格 / B 学生端 / C 机构端 / D 充分协调的分离式 / joint），从 runImportedWhatIf 里拆出来
 * （大名单上很慢），页面按需计算。
 * - 与 runImportedWhatIf 同一个场景处理与同一份选项（./whatif 的 whatIfSetup）；joint 行在用了贪心后备时换成第 2 步显示的方案。
 * - 判断顺序：设置有问题 → not_available；学生数 × 机会数 > IMPORTED_BASELINE_PAIR_LIMIT → too_large；否则计算。
 * - 各行复核后的总数是档位，成本是范围（按各行方案里每项措施服务的学生数的档位）；N 只给比较。
 * - 各做法自己声称的可达对数（claimed_reachable）不给；带「声称的计数」的说明也不给；带数字的说明只给轮数、上限这类常量
 *   （SAFE_NUMERIC_BASELINE_NOTES）；提到所选公平底线的说明不给。不给的条数记在 withheld_note_count。
 */
export function runImportedBaselines(scenario: Scenario, input: WhatIfInput, availableFloors: readonly FairnessFloor[] = []): ImportedBaselinesResult {
  return runImportedBaselinesWithLimit(scenario, input, availableFloors, IMPORTED_BASELINE_PAIR_LIMIT);
}

/** 同 runImportedBaselines，上限由调用方给（只给规模探测用；页面用 runImportedBaselines）。 */
export function runImportedBaselinesWithLimit(
  scenario: Scenario,
  input: WhatIfInput,
  availableFloors: readonly FairnessFloor[],
  pairLimit: number,
): ImportedBaselinesResult {
  if (scenarioOrigin(scenario) !== 'imported') {
    throw new Error('runImportedBaselines is for imported lists (origin "imported"); sample scenarios get baselines from runWhatIf.');
  }
  const setup = whatIfSetup(scenario, input, availableFloors);
  if (setup.input_errors.length > 0) return { status: 'not_available' };
  const pairs = scenario.students.length * scenario.opportunities.length;
  if (pairs > pairLimit) return { status: 'too_large', pairs, limit: pairLimit };

  const main = computeImported(scenario, input, availableFloors);
  const { comparison, repairedPlans } = compareBaselinesWithPlans(setup.eff, setup.opts);
  const raw = baselinesView(comparison, scenario);
  const markers = setup.floors.flatMap((f) => [`"${f.id}"`, `"${f.label}"`]);
  const keep = (text: string) => !markers.some((m) => text.includes(m)) && !carriesClaimedCount(text);
  const split = splitCodes(raw.notes);
  const notes = split.texts.filter(keep);
  let withheld = split.texts.length - notes.length;

  const budget = setup.budgetUsd;
  const evaluator = createJointEvaluator(setup.eff);
  const vo = verifyOptionsOf(setup.opts);
  const metricsOf = (plan: JointPlan, exact: { R1_count: number; G: number; L: number }): ImportedBaselineMetrics => {
    const g = bandCount(exact.G);
    const l = bandCount(exact.L);
    return { R1_count: bandCount(exact.R1_count), G: g, L: l, net: compareBands(g, l), total_usd: planCost(setup.eff, plan, budget).total };
  };
  const greedyMain = main.greedyUsed && main.result !== null ? main.result : null;

  const rows: ImportedBaselineRow[] = raw.rows.map((r, k) => {
    if (r.repaired !== null && r.repaired.note !== '') withheld += 1;
    const source = comparison.rows[k];
    let verified: ImportedBaselineMetrics | null = null;
    if (r.verified !== null) {
      verified =
        r.id === 'joint' && greedyMain !== null
          ? metricsOf(greedyMain, { R1_count: greedyMain.R1.length, G: greedyMain.G, L: greedyMain.L })
          : metricsOf(source.plan, r.verified);
    }
    let repaired: (ImportedBaselineMetrics & { note: '' }) | null = null;
    if (r.repaired !== null) {
      const plan = repairedPlans.get(source.id);
      if (plan !== undefined) {
        // 截断后的方案：按复核重算的数（与 r.repaired 相同），成本按这个方案的服务人数。
        const m = verifyAndMeasure(evaluator, plan, vo).metrics;
        repaired = { ...metricsOf(plan, { R1_count: m.R1.length, G: m.G, L: m.L }), note: '' };
      } else {
        const g = bandCount(r.repaired.G);
        const l = bandCount(r.repaired.L);
        repaired = { R1_count: bandCount(r.repaired.R1_count), G: g, L: l, net: compareBands(g, l), total_usd: { kind: 'range', low: 0, high: budget ?? 0 }, note: '' };
      }
    }
    return {
      id: r.id,
      label: r.label,
      description: r.description,
      executable: r.executable,
      failed_checks: r.failed_checks,
      verified,
      repaired,
      soft_requirements_met: r.soft_requirements_met,
      soft_label: r.soft_label,
      coordination: r.coordination,
      coordination_label: r.coordination_label,
      optimality_not_proven: r.optimality_not_proven || (r.id === 'joint' && main.view.status === 'SEARCH_LIMIT_REACHED'),
    };
  });
  return {
    status: 'ok',
    baselines: { rows, notes, note_codes: split.codes, d_ties_joint: raw.d_ties_joint, withheld_note_count: withheld },
  };
}

function verifyOptionsOf(opts: SolveOptions): VerifyOptions {
  const vo: VerifyOptions = {};
  if (opts.mode !== undefined) vo.mode = opts.mode;
  if (opts.loss_cap !== undefined) vo.loss_cap = opts.loss_cap;
  if (opts.required_intervention_ids !== undefined) vo.required_intervention_ids = opts.required_intervention_ids;
  if (opts.min_gain !== undefined) vo.min_gain = opts.min_gain;
  if (opts.fairness_floors !== undefined) vo.fairness_floors = opts.fairness_floors;
  return vo;
}

/**
 * 基线说明里只有这几种带数字的句子可以给（数字是轮数、上限之类的常量，不是计数）；其余带数字的句子一律不给——
 * 例如 D 每一轮「学生端确认了多少个可达的对、多少个分配的名额用不上」，它们是某种做法自己以为的子集计数。
 */
const SAFE_NUMERIC_BASELINE_NOTES: readonly RegExp[] = [
  /^Baseline D converged after \d+ coordination rounds? \(round limit \d+\): /,
  /^Baseline D did not converge: it stopped at the round limit of \d+ before /,
  /^Baseline D: more than \d+ (approved measures|existing resources could be revoked voluntarily), /,
  /^Baseline D: some pairs had more than \d+ (candidate measures|revocable existing resources), /,
];

function carriesClaimedCount(text: string): boolean {
  return /\d/.test(text) && !SAFE_NUMERIC_BASELINE_NOTES.some((re) => re.test(text));
}

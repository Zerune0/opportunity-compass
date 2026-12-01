/**
 * runImportedWhatIf(scenario, input, availableFloors?) —— 主办方**导入的名单**（scenarioOrigin = 'imported'）上的
 * What-if 视图，带最小组规模保护（C2）。页面上导入名单的 What-if 只能用它；示例场景照旧用 ./whatif 的
 * runWhatIf / runWhatIfWithPlan（它们对导入的场景抛错，这里对示例场景抛错）。
 *
 * 计算与示例场景完全相同（同一个 computeWhatIf：同一次求解、同一次独立复核，求解器与验证器不变），区别只在输出：
 * 0. 核心原则：同一批（学生, 机会）对的「对数」与「不同学生数」不能同时让主办方看到（两数相减就露出小群体），
 *    跨报告也成立。所以分组格子只给对数；「至少有一个对没覆盖的学生数」与其中「仍有可达机会」的人数不给；
 *    失去可达只给对数；复核各项不给 detail（那些句子混着分配条数与各措施服务的学生数）。
 * 1. 名单级的方案总数**也受保护**（C2 评审：以前照常显示，小组从总数里漏出来）：R0、R1、新增 G、损失 L、净值 N（都是对数）、
 *    「仍未覆盖」的总对数（= 全部对 − R1）、每项措施服务的人数与名额占用，以及会带出人数的金额（每人成本、小计、总成本、余额），
 *    规则见 ./imported-totals：数字背后的学生与其余学生都要 0 或不少于 MIN_GROUP_SIZE，表里隐藏的格子不能从总数读出来。
 *    R0 与障碍汇总的「现在可达」是同一格，结论相同。照常显示的只有名单大小（学生数、机会数）、固定成本、预算、状态与复核是否通过。
 *    「方案后没有任何可达机会的学生数」：只有一个机会时与「仍未覆盖」同一个结论，两个及以上机会时按小组规则另外保护。
 * 2. **分组格子受保护**（./small-cells 的 protectTable，按学生人数）：
 *    - 公平底线每一行（主结果、替代方案、条件性结果）：同一群体的各个数字放进一张表——全部学生 ⊇ 群体中符合资格的成员
 *      （分母）⊇ 当前措施下最多可覆盖的成员 ⊇ 方案后已覆盖的成员（分子，每个方案一格），每两层之差都是一个小组，
 *      都要 0 或不少于 MIN_GROUP_SIZE，否则互补抑制。分母不显示时整行只显示「是否达到底线」（satisfied），
 *      不显示人数、比例与上界；比例只在分子、分母都显示时才显示（分母为 0 时为 not_applicable）。
 *      求解器照样对小群体执行底线（只是看不到人数）。
 *    - 「仍未覆盖」按原因分的各格（收回 / 资格 / 四类障碍 / 信息不足）：每格 = 方案后仍不可达的对中带这个原因的对，
 *      按背后的学生人数保护，并与障碍汇总的格子放进同一张表（因资格仍未覆盖 = 障碍汇总的 not_eligible 行；方案后的障碍 ⊆
 *      方案前的障碍；方案前无法判断 ⊆ 方案后无法判断），障碍汇总已显示的格子当作已知、已不显示的这里也不显示，
 *      两份报告对同一组对的结论一致，一份不显示的数字不能从另一份读出来（见 protectUncovered）。
 *      七种原因总是全部列出（看不出哪种是 0）。原因说明（cause，固定英文、不含数字）只在格子显示且不为 0 时给出。
 *    名单不到 MIN_GROUP_SIZE 名学生时，所有分组格子都不显示（all_suppressed）。
 * 3. **去掉含小组人数的文字**：底线各行的英文句子（text、bound_text）与「仍未覆盖」的句子（summary、各原因的 text）不给；
 *    凡是有格子不显示的底线，求解器说明、替代 / 条件性结果的说明、基线说明里提到它（含 `"标签"` 或 `"id"`）的文字一律
 *    不给（说明 → null，列表里的句子去掉），withheld_text_count 记去掉了几条，页面可以说一句「有说明因涉及人数很少的组
 *    而不显示」。
 * 4. 不说「示例」，也不把导入名单专用的英文句子交给页面：is_sample = false、origin = 'imported'；labels 没有 sample 一项；
 *    数据来源、机会来源与主办方项目的假设是说明代码（assumption_codes）；求解器与基线输出里导入名单专用的模拟说明
 *    换成代码（solver_note_codes、baselines.note_codes）。代码与参数见 ImportedNoteParams，页面从文案表取字。
 * 5. 没有「回到学生端的桥」：不返回方案明细（WhatIfPlanDetail），./bridge 的 decideBridge 对 origin = 'imported' 返回
 *    not_available。
 * 6. 不含基线对比（大名单上很慢）：页面另外调用 runImportedBaselines（同一份选项、同样的保护；名单太大时返回 too_large；
 *    各做法自己声称的可达对数 claimed_reachable 与带声称计数的说明不给；复核后的整份方案总数在 What-if 的总数之上再保护一层）。
 * 7. 求解器达到搜索上限时（大名单 × 很多机会时，枚举措施子集就会用完节点，返回空方案），换成复核通过、更好的贪心方案
 *    （./imported-greedy 的 solveImported），状态仍是 SEARCH_LIMIT_REACHED；search 字段告诉页面要醒目地说
 *    「搜索提前停止，这是找到的最好方案，没有证明最优」。名单 × 机会超过测试过的规模（IMPORTED_TESTED_PAIR_LIMIT）时给 size_warning。
 *
 * 纯函数：确定性、不读系统时钟、无随机、无 IO、不调 AI；不修改输入。所有结果都是模拟；可达 ≠ 录取。
 */
import { scenarioOrigin } from '../types';
import type { FairnessFloor, Scenario } from '../types';
import type { JointPlan, JointResult, SolveOptions, VerifyOptions } from '../types';
import { BARRIER_CELL } from './barrier-report';
import { BARRIER_R0_CELL, protectBarrierCells } from './barrier-report-imported';
import { BASELINE_NOTES, compareBaselinesWithPlans } from './baselines';
import { solveImported } from './imported-greedy';
import { ALL_STUDENTS_CELL, TotalsTable, addPlanCells, type PlanCellIds, type ProtectionLayer } from './imported-totals';
import { isOrganizerProgram } from './organizer-program';
import { SIM_NOTE_IMPORTED } from './solve';
import {
  MIN_GROUP_SIZE,
  protectTable,
  rangeSet,
  type ProtectedCount,
  type ProtectedPairCount,
  type ProtectionCell,
  type ProtectionRelation,
} from './small-cells';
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
  type WhatIfCapacitySlot,
  type WhatIfConditional,
  type WhatIfFairnessRow,
  type WhatIfInput,
  type WhatIfInternals,
  type WhatIfLabels,
  type WhatIfOutcomeSummary,
  type WhatIfSelected,
  type WhatIfUncoveredReason,
  type WhatIfView,
} from './whatif';

// ───────────────────────────── 输出类型 ─────────────────────────────

/** 受保护的比例：分子、分母都显示时给百分比；分母显示且为 0 时 not_applicable；否则 suppressed。 */
export type ProtectedRatio = { kind: 'exact'; percent: number } | { kind: 'not_applicable' } | { kind: 'suppressed' };

/** 公平底线的一行（没有英文句子；页面按字段自己写）。 */
export interface ProtectedFairnessRow {
  floor_id: string;
  label: string;
  basis: string;
  /** 要求的最低比例（百分比）——主办方的设置，不是计数。 */
  min_ratio_percent: number;
  /** 是否达到底线（总是显示；分母为 0 时按契约算达到）。 */
  satisfied: boolean;
  /** 分母：群体中至少对一个机会符合官方资格的学生数。 */
  eligible_members: ProtectedCount;
  /** 分子：其中方案后至少有一个可达对的学生数。 */
  covered_members: ProtectedCount;
  ratio: ProtectedRatio;
  /** 当前启用的措施下最多可覆盖的成员数（上界）；没有计算（条件性结果、分母为 0）时为 null。 */
  max_coverable: ProtectedCount | null;
}

export interface ProtectedUncoveredReason {
  kind: WhatIfUncoveredReason['kind'];
  /** 方案后仍不可达、且带这个原因的（学生, 机会）对数（只给对数，与障碍汇总同一口径；学生数不输出）。 */
  pairs: ProtectedPairCount;
  /** 原因说明（固定英文，不含数字）；只在格子显示且不为 0 时给出，否则 null。 */
  cause: string | null;
}

export interface ImportedWhatIfUncovered {
  /** 方案后仍不可达的（学生, 机会）对数（= 全部对 − R1；名单级总数，受保护，与 R1 一起判断）。 */
  pairs: ProtectedPairCount;
  /**
   * 方案后没有任何可达机会的学生数。只有一个机会时它与 pairs 是同一批学生，结论相同；
   * 有两个及以上机会时它是名单里的一个子群体，按小组规则保护（它与其余学生都要 0 或不少于 10 人）。
   */
  students_with_none_reachable: ProtectedCount;
  /** 七种原因，按 UNCOVERED_REASON_ORDER 的顺序全部列出。 */
  reasons: ProtectedUncoveredReason[];
}

/** 导入视图的「失去可达」：只有对数与收回条数（不给受影响的学生数——它与失去的对数是同一批对）。 */
export interface ImportedWhatIfLoss {
  /** 失去可达的（学生, 机会）对数（= L，同一个结论）。导入的名单没有已有 grant，所以一直是 0。 */
  lost_pairs: ProtectedPairCount;
  groups: { revoked_title: string; forced_by_title: string | null; revoked_count: number; pairs: number }[];
  /** 已有的说明（只含对数）；tradeoff 且 L > 0 时才有。 */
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

/**
 * 导入视图的基线对比一行：**没有 claimed_reachable**。每种做法「自己声称」能参加的对数是按属性分的子群体
 * （例如 A 只看资格，它声称的就是符合资格的对数；障碍汇总里同一个数是受保护的格子），一减就露出小群体，所以不给。
 * 复核后的数（verified：可达对数、G、L、N、成本）、可执行检查、先到先得截断后的数、是否满足要求都是整份方案的总数，照常给；
 * 截断的说明（repaired.note，含「保留 / 跳过多少对」，两数相加就是声称的新增对数）不给（空字符串）。
 */
export type ImportedBaselineRow = Omit<WhatIfBaselineRow, 'claimed_reachable' | 'verified' | 'repaired'> & {
  /** 复核后的整份方案总数（受保护，见文件头第 6 条）；方案不可执行时为 null。 */
  verified: ImportedBaselineMetrics | null;
  /** 先到先得截断后的总数（受保护）；说明一律为空字符串。 */
  repaired: (ImportedBaselineMetrics & { note: '' }) | null;
};

/** 受保护的金额：会带出一个不显示的人数时不显示（如服务人数 × 单价）。 */
export type ProtectedUsd = { kind: 'exact'; usd: number } | { kind: 'suppressed' };

/** 基线对比一行的总数（受保护）。 */
export interface ImportedBaselineMetrics {
  R1_count: ProtectedPairCount;
  G: ProtectedPairCount;
  L: ProtectedPairCount;
  /** G 与 L 都显示时才显示。 */
  N: ProtectedCount;
  total_usd: ProtectedUsd;
}

/** 导入视图里的一项选中措施：服务人数受保护；它不显示且单价不是 0 时，每人成本与小计也不显示。 */
export interface ImportedSelected extends Omit<WhatIfSelected, 'students_served' | 'per_student_usd' | 'subtotal_usd'> {
  students_served: ProtectedCount;
  per_student_usd: ProtectedUsd;
  subtotal_usd: ProtectedUsd;
}

/** 方案成本：固定成本照常；每人成本合计、总成本（与余额）在有措施的每人成本不显示时也不显示。 */
export interface ImportedPlanCost {
  fixed_usd: number;
  per_student_usd: ProtectedUsd;
  total_usd: ProtectedUsd;
}

/** What-if 主结果的成本（没有评估时金额为 null，同 WhatIfCost）。 */
export interface ImportedWhatIfCost {
  fixed_usd: number | null;
  per_student_usd: ProtectedUsd | null;
  total_usd: ProtectedUsd | null;
  budget_usd: number | null;
  remaining_usd: ProtectedUsd | null;
}

/** 名额占用的一格：占用人数受保护；不显示时也不说是否已满（满了就等于名额）。 */
export interface ImportedCapacitySlot extends Omit<WhatIfCapacitySlot, 'used' | 'full'> {
  used: ProtectedCount;
  full: boolean | null;
}

export interface ImportedCapacity extends Omit<WhatIfCapacity, 'slots'> {
  slots: ImportedCapacitySlot[];
}

/**
 * 求解器有没有达到搜索上限：limit_reached = 主结果的状态是 SEARCH_LIMIT_REACHED（页面要醒目地说
 * 「搜索提前停止，这是找到的最好方案，没有证明最优」）；greedy_used = 求解器自己的方案不如简单的贪心方案，
 * 显示的是复核通过的贪心方案。
 */
export interface ImportedSearchInfo {
  limit_reached: boolean;
  greedy_used: boolean;
}

/** 导入名单的基线对比（runImportedBaselines 的 ok 结果）：说明里导入名单专用的两句换成代码，其余（已有的英文说明）原样。 */
export interface ImportedWhatIfBaselines {
  rows: ImportedBaselineRow[];
  notes: string[];
  note_codes: ImportedNote[];
  d_ties_joint: WhatIfBaselines['d_ties_joint'];
  /** 因含有声称的计数（或提到所选公平底线）而不给的说明条数（含各行截断的说明）；页面可以说一句。 */
  withheld_note_count: number;
}

export interface ImportedWhatIfOutcomeSummary extends Omit<WhatIfOutcomeSummary, 'fairness' | 'R1_count' | 'G' | 'L' | 'N' | 'cost' | 'selected'> {
  R1_count: ProtectedPairCount;
  G: ProtectedPairCount;
  L: ProtectedPairCount;
  /** G 与 L 都显示时才显示。 */
  N: ProtectedCount;
  cost: ImportedPlanCost;
  selected: ImportedSelected[];
  fairness: ProtectedFairnessRow[];
}

export interface ImportedWhatIfAlternative extends ImportedWhatIfOutcomeSummary, Pick<WhatIfAlternative, 'relaxed'> {
  /** 求解器的说明；提到受保护的底线时为 null。 */
  note: string | null;
}

export interface ImportedWhatIfConditional
  extends ImportedWhatIfOutcomeSummary,
    Pick<WhatIfConditional, 'status' | 'status_label' | 'assumed_approved' | 'verification_passed'> {
  /** 与主结果之差：两边都显示时才显示。 */
  delta: { G: ProtectedCount; L: ProtectedCount; N: ProtectedCount; total_usd: ProtectedUsd };
  note: string | null;
}

/**
 * 导入视图的一项复核：只有名称、标签与是否通过。验证器的 detail 不给——那些句子把对数（如分配条数、新覆盖的对数）
 * 与学生数（如各措施服务的学生数）混在一起，还会提到公平底线群体的人数。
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

/** 导入名单的 What-if 视图（字段与 WhatIfView 相同的部分含义相同）。 */
export interface ImportedWhatIfView
  extends Omit<
    WhatIfView,
    | 'is_sample'
    | 'labels'
    | 'opportunities'
    | 'verification'
    | 'alternative'
    | 'conditional'
    | 'uncovered'
    | 'loss'
    | 'fairness'
    | 'solver_notes'
    | 'baselines'
    | 'R0_count'
    | 'R1_count'
    | 'G'
    | 'L'
    | 'N'
    | 'cost'
    | 'selected'
    | 'capacity_usage'
  > {
  origin: 'imported';
  /** 名单级总数（对数），受保护；没有评估时为 null。R0 与障碍汇总的「现在可达」是同一格。 */
  R0_count: ProtectedPairCount | null;
  R1_count: ProtectedPairCount | null;
  G: ProtectedPairCount | null;
  L: ProtectedPairCount | null;
  /** G 与 L 都显示时才显示。 */
  N: ProtectedCount | null;
  cost: ImportedWhatIfCost;
  selected: ImportedSelected[];
  capacity_usage: ImportedCapacity[];
  search: ImportedSearchInfo;
  /** 学生数 × 机会数超过测试过的规模时给出（页面提醒结果可能要算很久、可能不是最好的方案）；否则 null。 */
  size_warning: { pairs: number; tested_pairs: number } | null;
  is_sample: false;
  /** 最小组规模（页面写「少于 N 名学生的组不显示数字」）。 */
  min_group_size: number;
  /** 名单不到最小组规模：所有分组格子都不显示。 */
  all_suppressed: boolean;
  opportunities: ImportedWhatIfOpportunity[];
  verification: ImportedWhatIfVerification;
  alternative: ImportedWhatIfAlternative | null;
  conditional: ImportedWhatIfConditional | null;
  uncovered: ImportedWhatIfUncovered | null;
  loss: ImportedWhatIfLoss | null;
  fairness: ProtectedFairnessRow[];
  /** 求解器的说明里已有的英文句子（导入名单专用的那句换成了 solver_note_codes）。 */
  solver_notes: string[];
  solver_note_codes: ImportedNote[];
  /** 假设说明：导入名单专用的部分是代码（排在前面），assumptions 是已有的通用英文句子。 */
  assumption_codes: ImportedNote[];
  /** 因提到受保护的底线而不给的文字条数。 */
  withheld_text_count: number;
  labels: ImportedWhatIfLabels;
}

// ───────────────────────────── 公平底线 ─────────────────────────────

type PlanKey = 'main' | 'alternative' | 'conditional';

interface FloorProtection {
  rows: Map<PlanKey, ProtectedFairnessRow>;
  /** 这条底线有格子不显示（提到它的文字都不给）。 */
  withheld: boolean;
}

/**
 * 同一条底线在主结果 / 替代方案 / 条件性结果里的行放进一张表保护（同一个分母、同一个上界在几处出现，结论必须一致）。
 * 各层是包含关系：全部学生 ⊇ 分母 ⊇ 上界 ⊇ 分子，所以用 0..n−1 的集合表示，每两层之差都是一个余数。
 */
function protectFloor(studentCount: number, rowsByPlan: Map<PlanKey, WhatIfFairnessRow>, suppressAll: boolean): FloorProtection {
  const rows = [...rowsByPlan.values()];
  const eligible = rows[0].eligible_members;
  const bound = rows.find((r) => r.max_coverable !== null)?.max_coverable ?? null;
  const consistent =
    rows.every((r) => r.eligible_members === eligible && (r.max_coverable === null || r.max_coverable === bound)) &&
    eligible <= studentCount &&
    (bound === null || bound <= eligible) &&
    rows.every((r) => r.covered_members <= (bound ?? eligible) && Number.isInteger(r.covered_members));

  const cells: ProtectionCell[] = [
    { id: 'N', role: 'fixed', students: rangeSet(studentCount) },
    { id: 'E', role: 'cell', students: rangeSet(eligible) },
  ];
  const chainOf = new Map<string, number>([
    ['N', studentCount],
    ['E', eligible],
  ]);
  if (bound !== null) {
    cells.push({ id: 'M', role: 'cell', students: rangeSet(bound) });
    chainOf.set('M', bound);
  }
  for (const [plan, r] of rowsByPlan) {
    cells.push({ id: `C.${plan}`, role: 'cell', students: rangeSet(r.covered_members) });
  }
  // 每两层（外层 ⊇ 内层）之差都是一个余数：外 = 内 + 余数。
  const relations: ProtectionRelation[] = [];
  const relateNested = (outer: string, inner: string, outerSize: number, innerSize: number) => {
    const restId = `rest:${outer}-${inner}`;
    if (!cells.some((c) => c.id === restId)) {
      const set = new Set<number>();
      for (let k = innerSize; k < outerSize; k++) set.add(k);
      cells.push({ id: restId, role: 'hidden', students: set });
    }
    relations.push({ total: outer, parts: [inner, restId] });
  };
  const shared = [...chainOf.entries()];
  for (let i = 0; i < shared.length; i++) {
    for (let j = i + 1; j < shared.length; j++) relateNested(shared[i][0], shared[j][0], shared[i][1], shared[j][1]);
  }
  for (const [plan, r] of rowsByPlan) {
    const c = `C.${plan}`;
    // 条件性结果没有上界（不同的措施集合），它的分子只与 N、E 成链。
    const outers = plan === 'conditional' ? shared.filter(([id]) => id !== 'M') : shared;
    for (const [id, size] of outers) relateNested(id, c, size, r.covered_members);
  }
  const suppressed = consistent ? protectTable(cells, relations, { suppressAll }) : new Set(cells.filter((c) => c.role === 'cell').map((c) => c.id));

  const show = (id: string, n: number): ProtectedCount => (suppressed.has(id) ? { kind: 'suppressed' } : { kind: 'exact', count: n });
  const out = new Map<PlanKey, ProtectedFairnessRow>();
  for (const [plan, r] of rowsByPlan) {
    const base = { floor_id: r.floor_id, label: r.label, basis: r.basis, min_ratio_percent: r.min_ratio_percent, satisfied: r.satisfied };
    if (suppressed.has('E')) {
      // 分母不显示：整行只显示是否达到底线。
      out.set(plan, {
        ...base,
        eligible_members: { kind: 'suppressed' },
        covered_members: { kind: 'suppressed' },
        ratio: { kind: 'suppressed' },
        max_coverable: r.max_coverable === null ? null : { kind: 'suppressed' },
      });
      continue;
    }
    const covered = show(`C.${plan}`, r.covered_members);
    const ratio: ProtectedRatio =
      r.eligible_members === 0
        ? { kind: 'not_applicable' }
        : covered.kind === 'exact' && r.ratio_percent !== null
          ? { kind: 'exact', percent: r.ratio_percent }
          : { kind: 'suppressed' };
    out.set(plan, {
      ...base,
      eligible_members: { kind: 'exact', count: r.eligible_members },
      covered_members: covered,
      ratio,
      max_coverable: r.max_coverable === null ? null : show('M', r.max_coverable),
    });
  }
  return { rows: out, withheld: [...suppressed].length > 0 };
}

// ───────────────────────────── 名单级总数与「仍未覆盖」 ─────────────────────────────

/** 「仍未覆盖」各原因在障碍汇总里对应的格子（同一组对，或方案前后的包含关系）。 */
const UNCOVERED_BARRIER_CELL: Record<WhatIfUncoveredReason['kind'], string | null> = {
  revoked: null,
  eligibility: BARRIER_CELL.eligibility('not_eligible', 'pairs'),
  device: BARRIER_CELL.barrier('device', 'affected_pairs'),
  transport: BARRIER_CELL.barrier('transport', 'affected_pairs'),
  cost: BARRIER_CELL.barrier('cost', 'affected_pairs'),
  time: BARRIER_CELL.barrier('time', 'affected_pairs'),
  unknown: BARRIER_CELL.summary('reachability_unknown'),
};

/** 一个方案（主结果 / 替代 / 条件性）在保护表里的格子与它的原始数字。 */
interface PlanEntry {
  ids: PlanCellIds;
  plan: { R1: JointResult['R1']; allocations: JointResult['allocations']; selected_intervention_ids: string[] };
}

/** 名单级总数的保护结论（What-if 主函数与基线对比共用）。 */
interface TotalsProtection {
  layer: ProtectionLayer;
  sets: ReturnType<TotalsTable['run']>['sets'];
  plans: Map<PlanKey, PlanEntry>;
  r0Pairs: ReadonlySet<number>;
  r0Cell: string;
  uncoveredReasonIds: Map<WhatIfUncoveredReason['kind'], string>;
  noneReachableId: string | null;
}

const isSubset = (a: ReadonlySet<number>, b: ReadonlySet<number>) => [...a].every((x) => b.has(x));
const minus = (a: ReadonlySet<number>, b: ReadonlySet<number>) => new Set([...a].filter((x) => !b.has(x)));

/**
 * 名单级总数与「仍未覆盖」各原因的保护（./imported-totals 的规则）。障碍汇总的表照原样算一遍（与障碍汇总页面的结论相同），
 * 它已显示的格子在这里是已知的，已不显示的这里也不显示；R0 就是障碍汇总的「现在可达」那一格。然后加：
 * - 每个方案的 R1、G、L、仍未覆盖、每项措施服务的学生（addPlanCells）；
 * - 「仍未覆盖」的每个原因：与障碍汇总某格同一组对时自动关联（同一批对 → 同一个结论）；
 *   方案前后有包含关系时加「大 = 小 + 余数」：不符合资格的对永远不可达，方案前「无法判断」的对方案后仍无法判断，
 *   某类障碍方案后还在的对方案前一定也在；以及「仍未覆盖的对 = 这一格 + 余数」；
 * - 两个及以上机会时，「方案后没有任何可达机会的学生」是一格（与其余学生互为补集）。
 */
function protectTotals(scenario: Scenario, result: JointResult, internals: WhatIfInternals, allSuppressed: boolean): TotalsProtection {
  const barrier = protectBarrierCells(scenario);
  const baseSets = new Map<string, { unit: 'pairs' | 'students'; set: ReadonlySet<number> }>();
  for (const [id, set] of barrier.pairSets) baseSets.set(id, { unit: 'pairs', set });
  const table = new TotalsTable(scenario, { cells: barrier.cells, relations: barrier.relations, suppressed: barrier.suppressed }, baseSets);

  // R0：障碍汇总的「现在可达」那一格（同一批对）。万一不是同一批（不应发生），R0 自己是一格，并与那一格关联（同一批时自动）。
  const r0Pairs = table.pairsOf(result.R0);
  const barrierR0 = barrier.pairSets.get(BARRIER_R0_CELL);
  const r0Cell = barrierR0 !== undefined && barrierR0.size === r0Pairs.size && isSubset(r0Pairs, barrierR0) ? BARRIER_R0_CELL : table.add('R0', 'cell', 'pairs', r0Pairs);

  const plans = new Map<PlanKey, PlanEntry>();
  const addPlan = (key: PlanKey, outcome: Pick<JointResult, 'R1' | 'allocations' | 'selected_intervention_ids'>) => {
    const plan = { R1: outcome.R1, allocations: outcome.allocations, selected_intervention_ids: outcome.selected_intervention_ids };
    plans.set(key, { ids: addPlanCells(table, key, r0Cell, r0Pairs, plan), plan });
  };
  addPlan('main', result);
  if (result.alternative) addPlan('alternative', result.alternative);
  if (result.conditional) addPlan('conditional', result.conditional);
  const main = plans.get('main')!.ids;

  const uncoveredReasonIds = new Map<WhatIfUncoveredReason['kind'], string>();
  let noneReachableId: string | null = null;
  if (internals.uncovered) {
    const { pairsByKind, uncoveredPairs } = internals.uncovered;
    const empty: ReadonlySet<number> = new Set<number>();
    for (const k of UNCOVERED_REASON_ORDER) {
      const pairs = pairsByKind.get(k) ?? empty;
      const id = table.add(`uncovered.${k}`, 'cell', 'pairs', pairs);
      const bId = UNCOVERED_BARRIER_CELL[k];
      const bPairs = bId === null ? undefined : barrier.pairSets.get(bId);
      if (bId !== null && bPairs !== undefined) {
        if (isSubset(pairs, bPairs)) table.relate(bId, [id, table.add(`uncovered.${k}.resolved`, 'hidden', 'pairs', minus(bPairs, pairs))]);
        else if (isSubset(bPairs, pairs)) table.relate(id, [bId, table.add(`uncovered.${k}.new`, 'hidden', 'pairs', minus(pairs, bPairs))]);
      }
      table.relate(main.uncovered, [id, table.add(`uncovered.${k}.rest`, 'hidden', 'pairs', minus(uncoveredPairs, pairs))]);
      uncoveredReasonIds.set(k, id);
    }
    if (scenario.opportunities.length > 1) {
      // 方案后没有任何可达机会的学生：全部学生 − R1 里出现过的学生。
      const reached = table.studentsOfPairs(table.pairsOf(result.R1));
      const none = new Set<number>();
      for (let k = 0; k < scenario.students.length; k++) if (!reached.has(k)) none.add(k);
      noneReachableId = table.add('none_reachable', 'cell', 'students', none);
      table.relateWithRest('none_reachable', ALL_STUDENTS_CELL, [noneReachableId]);
    }
  }
  const { layer, sets } = table.run(allSuppressed);
  return { layer, sets, plans, r0Pairs, r0Cell, uncoveredReasonIds, noneReachableId };
}

const shownCount = (suppressed: ReadonlySet<string>, id: string, count: number): ProtectedCount =>
  suppressed.has(id) ? { kind: 'suppressed' } : { kind: 'exact', count };

const usdOf = (shown: boolean, usd: number): ProtectedUsd => (shown ? { kind: 'exact', usd } : { kind: 'suppressed' });

/** N = G − L：G 与 L 都显示时才显示。 */
const netOf = (g: ProtectedCount, l: ProtectedCount, n: number): ProtectedCount =>
  g.kind === 'exact' && l.kind === 'exact' ? { kind: 'exact', count: n } : { kind: 'suppressed' };

/**
 * 选中措施的服务人数与金额：服务人数不显示、且每人成本不是 0 时，每人成本与小计也不显示（每人成本 = 人数 × 单价）。
 * allShown = 每一项的每人成本都显示（方案的每人成本合计、总成本、余额才能显示）。
 */
function protectSelected(selected: readonly WhatIfSelected[], served: ReadonlyMap<string, string>, suppressed: ReadonlySet<string>): { rows: ImportedSelected[]; allShown: boolean } {
  let allShown = true;
  const rows = selected.map((s): ImportedSelected => {
    const id = served.get(s.id);
    const students: ProtectedCount = id === undefined ? { kind: 'suppressed' } : shownCount(suppressed, id, s.students_served);
    const perShown = students.kind === 'exact' || s.per_student_usd === 0;
    if (!perShown) allShown = false;
    return {
      id: s.id,
      title: s.title,
      students_served: students,
      fixed_usd: s.fixed_usd,
      per_student_usd: usdOf(perShown, s.per_student_usd),
      subtotal_usd: usdOf(perShown, s.subtotal_usd),
    };
  });
  return { rows, allShown };
}

/**
 * 名额占用：导入的名单没有已有支持，名额按整份名单算，所以占用人数 = 这项措施服务的学生数；用同一个结论。
 * 没选中的措施占用 0。别的情形（不应发生）一律不显示。占用不显示时也不说是否已满。
 */
function protectCapacity(
  usage: readonly WhatIfCapacity[],
  selected: readonly WhatIfSelected[],
  served: ReadonlyMap<string, string>,
  suppressed: ReadonlySet<string>,
): ImportedCapacity[] {
  return usage.map((c) => ({
    ...c,
    slots: c.slots.map((sl): ImportedCapacitySlot => {
      const sel = selected.find((x) => x.id === c.id);
      const id = served.get(c.id);
      const used: ProtectedCount =
        sl.used === 0 && c.existing_grants === 0
          ? { kind: 'exact', count: 0 }
          : sel !== undefined && id !== undefined && sel.students_served === sl.used && c.existing_grants === 0
            ? shownCount(suppressed, id, sl.used)
            : { kind: 'suppressed' };
      return { scope_label: sl.scope_label, capacity: sl.capacity, used, full: used.kind === 'exact' ? sl.full : null };
    }),
  }));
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
 * 学生数 × 机会数测试过的最大规模（名单最多 2,000 名学生 × 自己的项目 + 目录里 19 个机会 = 40,000 个对；
 * 见 ./imported-scale.test.ts 与 ./imported-totals.test.ts）。超过时视图给 size_warning。
 */
export const IMPORTED_TESTED_PAIR_LIMIT = 40_000;

interface ImportedComputation {
  view: WhatIfView;
  internals: WhatIfInternals;
  greedyUsed: boolean;
  totals: TotalsProtection | null;
  allSuppressed: boolean;
}

/** 求解（达到搜索上限时可能换成贪心方案）+ 名单级总数的保护。runImportedWhatIf 与 runImportedBaselines 共用。 */
function computeImported(scenario: Scenario, input: WhatIfInput, availableFloors: readonly FairnessFloor[]): ImportedComputation {
  let greedyUsed = false;
  const solve = (eff: Scenario, opts: SolveOptions): JointResult => {
    const out = solveImported(eff, opts);
    greedyUsed = out.fallback === 'greedy';
    return out.result;
  };
  // 基线对比很慢（大名单上十几秒），拆到 runImportedBaselines，这里不做。
  const { view, internals } = computeWhatIf(scenario, input, availableFloors, { baselines: false, solve });
  const allSuppressed = scenario.students.length < MIN_GROUP_SIZE;
  const evaluated = internals.result !== null && view.status !== 'UNSUPPORTED_INPUT';
  const totals = evaluated ? protectTotals(scenario, internals.result!, internals, allSuppressed) : null;
  return { view, internals, greedyUsed, totals, allSuppressed };
}

/**
 * 导入名单的 What-if（规则见文件头）。scenarioOrigin(scenario) 不是 'imported' 时抛错（示例场景用 runWhatIf）。
 * @param availableFloors 可选的公平底线（页面给出）；input.fairnessFloorIds 只能从这里选。
 */
export function runImportedWhatIf(scenario: Scenario, input: WhatIfInput, availableFloors: readonly FairnessFloor[] = []): ImportedWhatIfView {
  if (scenarioOrigin(scenario) !== 'imported') {
    throw new Error('runImportedWhatIf is for imported lists (origin "imported"); use runWhatIf for sample scenarios.');
  }
  const { view, greedyUsed, totals, allSuppressed } = computeImported(scenario, input, availableFloors);
  const studentCount = scenario.students.length;
  const suppressed = totals?.layer.suppressed ?? new Set<string>();

  // 1. 公平底线：按底线把三种方案的行放进同一张表。
  const plans: [PlanKey, readonly WhatIfFairnessRow[]][] = [
    ['main', view.fairness],
    ['alternative', view.alternative?.fairness ?? []],
    ['conditional', view.conditional?.fairness ?? []],
  ];
  const floorIds = [...new Set(plans.flatMap(([, rows]) => rows.map((r) => r.floor_id)))];
  const protectedRows = new Map<string, FloorProtection>();
  const withheldMarkers: string[] = [];
  for (const id of floorIds) {
    const byPlan = new Map<PlanKey, WhatIfFairnessRow>();
    for (const [plan, rows] of plans) {
      const r = rows.find((x) => x.floor_id === id);
      if (r) byPlan.set(plan, r);
    }
    const p = protectFloor(studentCount, byPlan, allSuppressed);
    protectedRows.set(id, p);
    if (p.withheld) {
      const label = [...byPlan.values()][0].label;
      withheldMarkers.push(`"${id}"`, `"${label}"`);
    }
  }
  const fairnessOf = (plan: PlanKey, rows: readonly WhatIfFairnessRow[]): ProtectedFairnessRow[] =>
    rows.map((r) => protectedRows.get(r.floor_id)!.rows.get(plan)!);

  // 2. 去掉提到受保护底线的文字。
  let withheld = 0;
  const mentionsWithheld = (text: string) => withheldMarkers.some((m) => text.includes(m));
  const keepText = (text: string | null): string | null => {
    if (text === null) return null;
    if (mentionsWithheld(text)) {
      withheld += 1;
      return null;
    }
    return text;
  };
  const keepList = (texts: readonly string[]): string[] => texts.map(keepText).filter((t): t is string => t !== null);

  // 3. 名单级总数（见 protectTotals）。
  const planIds = (key: PlanKey) => totals?.plans.get(key)?.ids ?? null;
  const countOf = (id: string | undefined | null, n: number | null): ProtectedCount | null =>
    n === null ? null : id === undefined || id === null ? { kind: 'suppressed' } : shownCount(suppressed, id, n);
  const main = planIds('main');
  const R0 = totals === null ? null : countOf(totals.r0Cell, view.R0_count);
  const R1 = countOf(main?.R1, view.R1_count);
  const G = countOf(main?.G, view.G);
  const L = countOf(main?.L, view.L);
  const N = G === null || L === null || view.N === null ? null : netOf(G, L, view.N);
  const mainSelected = protectSelected(view.selected, main?.served ?? new Map(), suppressed);
  const costShown = mainSelected.allShown;
  const cost: ImportedWhatIfCost =
    view.cost.total_usd === null
      ? { fixed_usd: null, per_student_usd: null, total_usd: null, budget_usd: view.cost.budget_usd, remaining_usd: null }
      : {
          fixed_usd: view.cost.fixed_usd,
          per_student_usd: usdOf(costShown, view.cost.per_student_usd ?? 0),
          total_usd: usdOf(costShown, view.cost.total_usd),
          budget_usd: view.cost.budget_usd,
          remaining_usd: view.cost.remaining_usd === null ? null : usdOf(costShown, view.cost.remaining_usd),
        };

  // 4. 「仍未覆盖」。
  let uncovered: ImportedWhatIfUncovered | null = null;
  if (view.uncovered && totals !== null && main !== null) {
    const u = view.uncovered;
    uncovered = {
      pairs: shownCount(suppressed, main.uncovered, u.pairs),
      // 不给「至少有一个对没覆盖的学生数」与其中「仍有可达机会」的人数：它们是名单里的子群体，又能和未覆盖的对数相减。
      students_with_none_reachable:
        totals.noneReachableId === null
          ? shownCount(suppressed, main.uncovered, u.students_with_none_reachable)
          : shownCount(suppressed, totals.noneReachableId, u.students_with_none_reachable),
      reasons: UNCOVERED_REASON_ORDER.map((kind): ProtectedUncoveredReason => {
        const raw = u.reasons.find((r) => r.kind === kind);
        const id = totals.uncoveredReasonIds.get(kind);
        const cell = id === undefined ? ({ kind: 'suppressed' } as const) : shownCount(suppressed, id, raw?.pairs ?? 0);
        const cause = cell.kind === 'exact' && cell.count > 0 ? (raw?.cause ?? null) : null;
        return { kind, pairs: cell, cause };
      }),
    };
  }

  // 5. 替代方案与条件性结果：同样的保护（各自的 R1、G、L、服务人数）。
  const summaryOf = (plan: PlanKey, s: WhatIfOutcomeSummary): ImportedWhatIfOutcomeSummary => {
    const ids = planIds(plan);
    const g = countOf(ids?.G, s.G)!;
    const l = countOf(ids?.L, s.L)!;
    const sel = protectSelected(s.selected, ids?.served ?? new Map(), suppressed);
    return {
      R1_count: countOf(ids?.R1, s.R1_count)!,
      G: g,
      L: l,
      N: netOf(g, l, s.N),
      cost: {
        fixed_usd: s.cost.fixed_usd,
        per_student_usd: usdOf(sel.allShown, s.cost.per_student_usd),
        total_usd: usdOf(sel.allShown, s.cost.total_usd),
      },
      selected: sel.rows,
      revocation_counts: s.revocation_counts,
      loss_text: keepText(s.loss_text),
      fairness: fairnessOf(plan, s.fairness),
    };
  };

  const alternative: ImportedWhatIfAlternative | null = view.alternative
    ? { ...summaryOf('alternative', view.alternative), relaxed: view.alternative.relaxed, note: keepText(view.alternative.note) }
    : null;
  let conditional: ImportedWhatIfConditional | null = null;
  if (view.conditional) {
    const c = summaryOf('conditional', view.conditional);
    const both = (a: ProtectedCount | null, b: ProtectedCount | null, d: number): ProtectedCount =>
      a?.kind === 'exact' && b?.kind === 'exact' ? { kind: 'exact', count: d } : { kind: 'suppressed' };
    const dG = both(c.G, G, view.conditional.delta.G);
    const dL = both(c.L, L, view.conditional.delta.L);
    conditional = {
      ...c,
      status: view.conditional.status,
      status_label: view.conditional.status_label,
      assumed_approved: view.conditional.assumed_approved,
      delta: {
        G: dG,
        L: dL,
        N: netOf(dG, dL, view.conditional.delta.N),
        total_usd: usdOf(c.cost.total_usd.kind === 'exact' && cost.total_usd?.kind === 'exact', view.conditional.delta.total_usd),
      },
      verification_passed: view.conditional.verification_passed,
      note: keepText(view.conditional.note),
    };
  }

  // 复核：只给名称、标签与是否通过（detail 混着对数与学生数，见 ImportedWhatIfCheck）；note 是固定文字，原样。
  const verification: ImportedWhatIfVerification = {
    passed: view.verification.passed,
    checks: view.verification.checks.map((c) => ({ name: c.name, label: c.label, passed: c.passed })),
    note: keepText(view.verification.note),
  };
  // 失去可达：只给对数（与 L 同一个结论）与收回条数，不给受影响的学生数，也不给含学生数的句子。
  const loss: ImportedWhatIfLoss | null = view.loss
    ? {
        lost_pairs: L ?? { kind: 'suppressed' },
        groups: view.loss.groups.map((g) => ({
          revoked_title: g.revoked_title,
          forced_by_title: g.forced_by_title,
          revoked_count: g.revoked_count,
          pairs: g.pairs,
        })),
        headline: keepText(view.loss.headline),
        protect_note: view.loss.protect_note,
      }
    : null;
  const solverSplit = splitCodes(view.solver_notes);
  const pairs = studentCount * scenario.opportunities.length;

  // 逐个字段列出（不展开 view）：WhatIfView 以后加字段时这里编译不过，必须先决定新字段算不算分组格子。
  return {
    origin: 'imported',
    is_sample: false,
    min_group_size: MIN_GROUP_SIZE,
    all_suppressed: allSuppressed,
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
    running: view.running,
    ignored_required: view.ignored_required,
    status: view.status,
    status_label: view.status_label,
    status_explanation: view.status_explanation,
    search: { limit_reached: view.status === 'SEARCH_LIMIT_REACHED', greedy_used: greedyUsed },
    size_warning: pairs > IMPORTED_TESTED_PAIR_LIMIT ? { pairs, tested_pairs: IMPORTED_TESTED_PAIR_LIMIT } : null,
    R0_count: R0,
    R1_count: R1,
    G,
    L,
    N,
    cost,
    selected: mainSelected.rows,
    capacity_usage: protectCapacity(view.capacity_usage, view.selected, main?.served ?? new Map(), suppressed),
    verification,
    alternative,
    conditional,
    uncovered,
    loss,
    revocations: view.revocations,
    fairness: fairnessOf('main', view.fairness),
    solver_notes: keepList(solverSplit.texts),
    solver_note_codes: solverSplit.codes,
    withheld_text_count: withheld,
    assumption_codes: assumptionCodes(scenario),
    assumptions: keepList(view.assumptions),
    labels: IMPORTED_WHATIF_LABELS,
  };
}

// ───────────────────────────── 基线对比（单独计算） ─────────────────────────────

/**
 * 基线对比最多算多少个（学生, 机会）对（= 学生数 × 机会数）；超过时 runImportedBaselines 不计算，返回 too_large。
 * 取值依据（2026-12-01 在开发机上实测，紧预算、求解器达到搜索上限，见 ./imported-scale.test.ts）：耗时取决于有多少对
 * 真能被措施帮到。最慢的是全部是自办项目（每个对都可能被帮到）：2,000 对 1.5–3.1 s，2,400 对 2.4 s，2,500 对 2.9 s，
 * 2,800 对 3.4 s，3,000 对 3.2–3.4 s，4,000 对 7.4 s，6,000 对 13.2 s。（自办项目 + 目录里 5 个真实机会时快得多：
 * 2,400 对约 0.5 s，6,000 对约 2.5 s，12,000 对 6–8 s——目录机会的对多半信息不足，规划器跳过它们。）
 * 按最慢的情形取不超过约 3 秒的最大整数档 2,500。
 */
export const IMPORTED_BASELINE_PAIR_LIMIT = 2500;

export type ImportedBaselinesResult =
  | { status: 'ok'; baselines: ImportedWhatIfBaselines }
  /** 名单太大（学生数 × 机会数 > limit），没有计算。 */
  | { status: 'too_large'; pairs: number; limit: number }
  /** 设置不完整或不合法（与 runImportedWhatIf 的 input_errors 非空相同），没有计算。 */
  | { status: 'not_available' };

/**
 * 导入名单的基线对比（A 只看资格 / B 学生端 / C 机构端 / D 充分协调的分离式 / joint），从 runImportedWhatIf 里拆出来，
 * 因为它在大名单上很慢（紧预算、2,000 名学生 × 6 个机会时二十多秒），页面可以另外、按需计算。
 * - 与 runImportedWhatIf 同一个场景处理与同一份选项（./whatif 的 whatIfSetup），所以 joint 行与 What-if 的结果一致。
 * - 守卫：scenarioOrigin 不是 'imported' 时抛错（示例场景的基线对比在 runWhatIf 的视图里）。
 * - 判断顺序：设置有问题 → not_available；学生数 × 机会数 > IMPORTED_BASELINE_PAIR_LIMIT → too_large
 *   （在任何重计算之前）；否则计算。
 * - 保护与 runImportedWhatIf 相同：各行只有对数与成本；说明里导入名单专用的两句换成 note_codes；
 *   提到所选公平底线（`"标签"` 或 `"id"`）的说明一律不给（这里不求解，看不到底线的格子显示与否，所以比 What-if 更保守）。
 * - 各做法自己声称的可达对数（claimed_reachable）不给：它是按属性分的子群体（A 声称的就是符合资格的对数），
 *   与复核后的整份方案总数一减就露出小群体。同理，带「声称的计数」的说明（D 每一轮确认的对数与用不上的名额、
 *   学生端否掉的组合数、截断时保留 / 跳过的对数）也不给；带数字的说明只给轮数、上限这类常量（SAFE_NUMERIC_BASELINE_NOTES）。
 *   不给的条数记在 withheld_note_count。示例场景的基线（runWhatIf 的视图）不变。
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

  // What-if 的总数先保护好（同一次求解、同样的贪心后备），基线各行在它上面再加一层：What-if 已显示的数字在这里是已知的。
  const main = computeImported(scenario, input, availableFloors);
  const { comparison, repairedPlans } = compareBaselinesWithPlans(setup.eff, setup.opts);
  const raw = baselinesView(comparison, scenario);
  const markers = setup.floors.flatMap((f) => [`"${f.id}"`, `"${f.label}"`]);
  const keep = (text: string) => !markers.some((m) => text.includes(m)) && !carriesClaimedCount(text);
  const split = splitCodes(raw.notes);
  const notes = split.texts.filter(keep);
  let withheld = split.texts.length - notes.length;

  // 各行（与截断后）的方案：可执行的行按复核重算的 R1。joint 行在用了贪心后备时换成页面第 2 步显示的方案。
  const evaluator = createJointEvaluator(setup.eff);
  const vo = verifyOptionsOf(setup.opts);
  const mainResult = main.internals.result;
  const planOf = (plan: JointPlan) => {
    const { metrics } = verifyAndMeasure(evaluator, plan, vo);
    return { R1: metrics.R1, allocations: plan.allocations, selected_intervention_ids: plan.selected_intervention_ids, total_usd: metrics.total_usd };
  };
  const totals = main.totals;
  const table = totals === null ? null : new TotalsTable(scenario, totals.layer, totals.sets);
  type Entry = { ids: PlanCellIds; plan: ReturnType<typeof planOf> };
  const verifiedEntry = new Map<string, Entry>();
  const repairedEntry = new Map<string, Entry>();
  if (table !== null && totals !== null) {
    for (const r of comparison.rows) {
      if (r.verified !== null) {
        const useMain = r.id === 'joint' && main.greedyUsed && mainResult !== null;
        const plan = useMain
          ? { R1: mainResult.R1, allocations: mainResult.allocations, selected_intervention_ids: mainResult.selected_intervention_ids, total_usd: mainResult.cost.total_usd }
          : planOf(r.plan);
        verifiedEntry.set(r.id, { ids: addPlanCells(table, `baseline.${r.id}`, totals.r0Cell, totals.r0Pairs, plan), plan });
      }
      const rp = repairedPlans.get(r.id);
      if (r.repaired !== null && rp !== undefined) {
        const plan = planOf(rp);
        repairedEntry.set(r.id, { ids: addPlanCells(table, `baseline.${r.id}.repaired`, totals.r0Cell, totals.r0Pairs, plan), plan });
      }
    }
  }
  const suppressed = table === null ? new Set<string>() : table.run(main.allSuppressed).layer.suppressed;
  const SUPPRESSED = { kind: 'suppressed' } as const;
  const metricsOf = (entry: Entry | undefined, m: { R1_count: number; G: number; L: number; N: number; total_usd: number }): ImportedBaselineMetrics => {
    if (entry === undefined) return { R1_count: SUPPRESSED, G: SUPPRESSED, L: SUPPRESSED, N: SUPPRESSED, total_usd: SUPPRESSED };
    const g = shownCount(suppressed, entry.ids.G, m.G);
    const l = shownCount(suppressed, entry.ids.L, m.L);
    // 每人成本 = 各措施服务人数 × 单价：有单价的措施服务人数不显示时，总成本也不显示。
    const costShown = entry.plan.selected_intervention_ids.every((id) => {
      const cellId = entry.ids.served.get(id);
      const paid = entry.plan.allocations.some((a) => a.intervention_id === id && a.cost_usd > 0);
      return !paid || (cellId !== undefined && !suppressed.has(cellId));
    });
    return { R1_count: shownCount(suppressed, entry.ids.R1, m.R1_count), G: g, L: l, N: netOf(g, l, m.N), total_usd: usdOf(costShown, m.total_usd) };
  };

  // 每行去掉 claimed_reachable（逐个字段列出，WhatIfBaselineRow 以后加字段时这里编译不过，必须先决定它算不算子群体计数）；
  // 截断的说明含「保留 / 跳过多少对」（两数相加就是声称的新增对数），一律不给。
  const rows: ImportedBaselineRow[] = raw.rows.map((r) => {
    if (r.repaired !== null && r.repaired.note !== '') withheld += 1;
    const useMain = r.id === 'joint' && main.greedyUsed && mainResult !== null;
    const verified =
      r.verified === null
        ? null
        : metricsOf(
            verifiedEntry.get(r.id),
            useMain
              ? { R1_count: mainResult.R1.length, G: mainResult.G, L: mainResult.L, N: mainResult.N, total_usd: Math.round(mainResult.cost.total_usd * 100) / 100 }
              : r.verified,
          );
    return {
      id: r.id,
      label: r.label,
      description: r.description,
      executable: r.executable,
      failed_checks: r.failed_checks,
      verified,
      repaired: r.repaired === null ? null : { ...metricsOf(repairedEntry.get(r.id), r.repaired), note: '' },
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
 * 例如 D 每一轮「学生端确认了多少个可达的对、多少个分配的名额用不上」、「学生端否掉了多少个措施组合」，
 * 它们是某种做法自己以为的子集计数，与 claimed_reachable 同理。不带数字的固定句子照常给。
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

/**
 * summarizeImportedBarriers(scenario, deps?) —— 主办方**导入的名单**（scenarioOrigin = 'imported'）上的「障碍汇总」，
 * 带最小组规模保护（C2）。页面上导入名单的障碍汇总只能用它；示例场景照旧用 ./barrier-report 的 summarizeBarriers
 * （它对导入的场景抛错，这里对示例场景抛错，两条路不会混用）。
 *
 * 计数与 summarizeBarriers 完全相同（同一个 tallyBarriers），口径见 ./barrier-report 文件头；区别只在每个格子：
 * - 格子是分档的计数（./bands 的 CountBand）：0、fewer than 10、或宽度 10 的一档（10–19、20–29……），**没有确切值**。
 *   以前是逐格隐藏 1–9 人的组再做互补抑制，挡不住重叠分组的容斥（设备 15 + 交通 13 − 有障碍 25 = 两样都缺的 3 人），
 *   所以改成全部分档（C2 评审后用户的决定）。底层计数照旧确切，只在这里分档。
 * - 每个格子给的是（学生, 机会）对数的档位，不给学生数。
 * - 名单的大小（学生数、机会数、对数）照实显示；全名单「现在可达的对数」R0_count 与表里的 summary.reachable_now 同一个档位。
 * - 表的形状固定：障碍表与资格明细的 other 行总是列出，其余行与 summarizeBarriers 相同。
 * - 说明文字：去掉「Sample data…」两句（导入的不是示例数据），其余固定文字原样保留；页面另写「导入的名单」与分档的说明。
 *
 * 纯函数：不读时钟、无随机、无 IO、不修改输入；同输入同输出。只给页面（导入名单的障碍汇总）与测试用。
 */
import { scenarioOrigin } from '../types';
import type { OpportunityFormat, OverallEligibility, Scenario } from '../types';
import {
  BARRIER_CELL,
  BARRIER_REPORT_CAVEATS,
  BARRIER_ROW_ORDER,
  BARRIER_ROW_TEXT,
  ELIGIBILITY_DETAIL_LABELS,
  ELIGIBILITY_DETAIL_NOTE,
  ELIGIBILITY_DETAIL_ORDER,
  ELIGIBILITY_NOTE,
  ELIGIBILITY_NOT_REMOVABLE_REASON,
  MATERIALS_BURDEN_LABELS,
  MATERIALS_BURDEN_NOTE,
  MATERIALS_BURDEN_ORDER,
  MISSING_INFO_CATEGORIES,
  MISSING_INFO_LABELS,
  MISSING_INFO_NOTE,
  NOT_REMOVABLE_REASONS,
  NOT_REMOVABLE_REASON_TEXT,
  OTHER_DEMANDS_NOTE,
  OVERALL_ELIGIBILITY_LABELS,
  OVERALL_ELIGIBILITY_ORDER,
  PARTICIPATION_FORMAT_LABELS,
  PARTICIPATION_FORMAT_ORDER,
  PARTICIPATION_INTERNET_NOTE,
  PARTICIPATION_NOTE,
  PARTICIPATION_TRANSPORT_NOTE,
  SHORT_CAVEATS,
  TEAM_REQUIREMENT_LABELS,
  TEAM_REQUIREMENT_NOTE,
  TEAM_REQUIREMENT_ORDER,
  UPPER_BOUND_NOTE,
  tallyBarriers,
  type BarrierReportCaveat,
  type BarrierSummary,
  type BarrierRowDescription,
  type BarrierRowKey,
  type BarrierRowLabel,
  type EligibilityDetailKey,
  type EligibilityDetailLabel,
  type EligibilityLabel,
  type EligibilityNotRemovableReason,
  type MaterialsBurdenBand,
  type MaterialsBurdenLabel,
  type MissingInfoCategory,
  type MissingInfoLabel,
  type NotRemovableReason,
  type NotRemovableReasonText,
  type ParticipationFormatLabel,
  type ShortCaveat,
  type SummarizeBarriersDeps,
  type TeamRequirementLabel,
  type TeamRequirementStatus,
} from './barrier-report';
import { BAND_WIDTH, bandCount, type CountBand } from './bands';

export type { CountBand };

// ───────────────────────────── 输出类型 ─────────────────────────────

export interface ProtectedNotRemovableReasonCount {
  reason: NotRemovableReason;
  text: NotRemovableReasonText;
  pairs: CountBand;
}

export interface ProtectedBarrierRow {
  key: BarrierRowKey;
  label: BarrierRowLabel;
  description: BarrierRowDescription;
  affected_pairs: CountBand;
  removable_by_approved_measure: CountBand;
  not_removable: CountBand;
  not_removable_by_reason: ProtectedNotRemovableReasonCount[];
}

export interface ProtectedEligibilityRow {
  status: OverallEligibility;
  label: EligibilityLabel;
  pairs: CountBand;
  with_unresolved_barrier: CountBand;
  could_become_reachable: CountBand;
  not_removable: CountBand;
  not_removable_reason: EligibilityNotRemovableReason;
}

export interface ProtectedEligibilityDetailRow {
  requirement_type: EligibilityDetailKey;
  label: EligibilityDetailLabel;
  not_eligible_pairs: CountBand;
  unknown_pairs: CountBand;
}

export interface ProtectedParticipationFormatRow {
  format: OpportunityFormat;
  label: ParticipationFormatLabel;
  pairs: CountBand;
  /** 只在 hybrid / in_person 行给出。 */
  transport_limited_or_none?: CountBand;
  transport_not_recorded?: CountBand;
  /** 只在 online / hybrid 行给出。 */
  home_internet_not_listed?: CountBand;
  devices_not_recorded?: CountBand;
}

export interface ProtectedTeamRequirementRow {
  status: TeamRequirementStatus;
  label: TeamRequirementLabel;
  pairs: CountBand;
  eligible_pairs: CountBand;
}

export interface ProtectedMaterialsBurdenRow {
  band: MaterialsBurdenBand;
  label: MaterialsBurdenLabel;
  pairs: CountBand;
  eligible_pairs: CountBand;
}

export interface ProtectedMissingInfoCount {
  category: MissingInfoCategory;
  label: MissingInfoLabel;
  pairs: CountBand;
}

export interface ProtectedBarrierSummaryCounts {
  reachable_now: CountBand;
  /** 与 eligibility 里 not_eligible 行的 pairs 是同一格（同一个结果）。 */
  not_eligible: CountBand;
  reachability_unknown: CountBand;
  reachability_unknown_by_category: ProtectedMissingInfoCount[];
  reachability_unknown_note: typeof MISSING_INFO_NOTE;
  with_unresolved_barrier: CountBand;
  with_barrier_resolved_by_existing_support: CountBand;
  could_become_reachable: CountBand;
}

/** 导入名单的障碍汇总：只含受保护的格子、整份名单的总数与固定英文字符串（可直接序列化）。 */
export interface ProtectedBarrierSummary {
  origin: 'imported';
  is_sample: false;
  /** 档宽（页面写「数字按 10 一档显示」）。 */
  band_width: number;
  /** 名单不到 band_width 名学生：每个计数都是 0 或 fewer than 10。 */
  small_list: boolean;
  /** 以下三个是名单的大小，照实显示（放在总数行，不是表格格子）。 */
  pair_count: number;
  student_count: number;
  opportunity_count: number;
  /**
   * 全名单现在可达的（学生, 机会）对数的档位，与 What-if 的 R0_count、表里的 summary.reachable_now 相同。
   */
  R0_count: CountBand;
  short_caveats: ShortCaveat[];
  /** 按 OVERALL_ELIGIBILITY_ORDER 的顺序。 */
  eligibility: ProtectedEligibilityRow[];
  eligibility_note: typeof ELIGIBILITY_NOTE;
  /** 八种已知要求类型 + other，固定九行。 */
  eligibility_detail: ProtectedEligibilityDetailRow[];
  eligibility_detail_note: typeof ELIGIBILITY_DETAIL_NOTE;
  /** time、cost、transport、device、other，固定五行。 */
  barrier_rows: ProtectedBarrierRow[];
  upper_bound_note: typeof UPPER_BOUND_NOTE;
  participation: {
    rows: ProtectedParticipationFormatRow[];
    note: typeof PARTICIPATION_NOTE;
    transport_note: typeof PARTICIPATION_TRANSPORT_NOTE;
    internet_note: typeof PARTICIPATION_INTERNET_NOTE;
  };
  other_demands: {
    note: typeof OTHER_DEMANDS_NOTE;
    team_requirement: ProtectedTeamRequirementRow[];
    team_requirement_note: typeof TEAM_REQUIREMENT_NOTE;
    materials: ProtectedMaterialsBurdenRow[];
    materials_note: typeof MATERIALS_BURDEN_NOTE;
  };
  summary: ProtectedBarrierSummaryCounts;
  caveats: BarrierReportCaveat[];
}

// ───────────────────────────── 实现 ─────────────────────────────

const BARRIER_KEYS: readonly BarrierRowKey[] = [...BARRIER_ROW_ORDER, 'other'];
const DETAIL_KEYS: readonly EligibilityDetailKey[] = [...ELIGIBILITY_DETAIL_ORDER, 'other'];
const isSampleCaveat = (text: string) => text.startsWith('Sample data');

/**
 * 导入名单的障碍汇总（规则见文件头）。scenarioOrigin(scenario) 不是 'imported' 时抛错（示例场景用 summarizeBarriers）。
 * deps 只供测试注入（同 summarizeBarriers）。
 */
export function summarizeImportedBarriers(scenario: Scenario, deps: SummarizeBarriersDeps = {}): ProtectedBarrierSummary {
  if (scenarioOrigin(scenario) !== 'imported') {
    throw new Error('summarizeImportedBarriers is for imported lists (origin "imported"); use summarizeBarriers for sample scenarios.');
  }
  const { summary, cells } = tallyBarriers(scenario, deps);
  // 每个格子背后的对数 → 档位（没有的格子是 0）。
  const out = (id: string): CountBand => bandCount(cells.get(id)?.size ?? 0);
  return assembleSummary(summary, out, scenario.students.length < BAND_WIDTH);
}

/** 按格子的结论拼出受保护的汇总（形状固定，文字原样，去掉「Sample data」两句）。 */
function assembleSummary(summary: BarrierSummary, out: (id: string) => CountBand, smallList: boolean): ProtectedBarrierSummary {
  return {
    origin: 'imported',
    is_sample: false,
    band_width: BAND_WIDTH,
    small_list: smallList,
    pair_count: summary.pair_count,
    student_count: summary.student_count,
    opportunity_count: summary.opportunity_count,
    R0_count: out(BARRIER_CELL.summary('reachable_now')),
    short_caveats: SHORT_CAVEATS.filter((c) => !isSampleCaveat(c)),
    eligibility: OVERALL_ELIGIBILITY_ORDER.map((status) => ({
      status,
      label: OVERALL_ELIGIBILITY_LABELS[status],
      pairs: out(BARRIER_CELL.eligibility(status, 'pairs')),
      with_unresolved_barrier: out(BARRIER_CELL.eligibility(status, 'with_unresolved_barrier')),
      could_become_reachable: out(BARRIER_CELL.eligibility(status, 'could_become_reachable')),
      not_removable: out(BARRIER_CELL.eligibility(status, 'not_removable')),
      not_removable_reason: ELIGIBILITY_NOT_REMOVABLE_REASON[status],
    })),
    eligibility_note: ELIGIBILITY_NOTE,
    eligibility_detail: DETAIL_KEYS.map((t) => ({
      requirement_type: t,
      label: ELIGIBILITY_DETAIL_LABELS[t],
      not_eligible_pairs: out(BARRIER_CELL.detail(t, 'not_eligible_pairs')),
      unknown_pairs: out(BARRIER_CELL.detail(t, 'unknown_pairs')),
    })),
    eligibility_detail_note: ELIGIBILITY_DETAIL_NOTE,
    barrier_rows: BARRIER_KEYS.map((k) => ({
      key: k,
      label: BARRIER_ROW_TEXT[k].label,
      description: BARRIER_ROW_TEXT[k].description,
      affected_pairs: out(BARRIER_CELL.barrier(k, 'affected_pairs')),
      removable_by_approved_measure: out(BARRIER_CELL.barrier(k, 'removable_by_approved_measure')),
      not_removable: out(BARRIER_CELL.barrier(k, 'not_removable')),
      not_removable_by_reason: NOT_REMOVABLE_REASONS.map((reason) => ({
        reason,
        text: NOT_REMOVABLE_REASON_TEXT[reason],
        pairs: out(BARRIER_CELL.reason(k, reason)),
      })),
    })),
    upper_bound_note: UPPER_BOUND_NOTE,
    participation: {
      rows: PARTICIPATION_FORMAT_ORDER.map((f) => {
        const row: ProtectedParticipationFormatRow = { format: f, label: PARTICIPATION_FORMAT_LABELS[f], pairs: out(BARRIER_CELL.format(f, 'pairs')) };
        if (f === 'in_person' || f === 'hybrid') {
          row.transport_limited_or_none = out(BARRIER_CELL.format(f, 'transport_limited_or_none'));
          row.transport_not_recorded = out(BARRIER_CELL.format(f, 'transport_not_recorded'));
        }
        if (f === 'online' || f === 'hybrid') {
          row.home_internet_not_listed = out(BARRIER_CELL.format(f, 'home_internet_not_listed'));
          row.devices_not_recorded = out(BARRIER_CELL.format(f, 'devices_not_recorded'));
        }
        return row;
      }),
      note: PARTICIPATION_NOTE,
      transport_note: PARTICIPATION_TRANSPORT_NOTE,
      internet_note: PARTICIPATION_INTERNET_NOTE,
    },
    other_demands: {
      note: OTHER_DEMANDS_NOTE,
      team_requirement: TEAM_REQUIREMENT_ORDER.map((status) => ({
        status,
        label: TEAM_REQUIREMENT_LABELS[status],
        pairs: out(BARRIER_CELL.team(status, 'pairs')),
        eligible_pairs: out(BARRIER_CELL.team(status, 'eligible_pairs')),
      })),
      team_requirement_note: TEAM_REQUIREMENT_NOTE,
      materials: MATERIALS_BURDEN_ORDER.map((band) => ({
        band,
        label: MATERIALS_BURDEN_LABELS[band],
        pairs: out(BARRIER_CELL.materials(band, 'pairs')),
        eligible_pairs: out(BARRIER_CELL.materials(band, 'eligible_pairs')),
      })),
      materials_note: MATERIALS_BURDEN_NOTE,
    },
    summary: {
      reachable_now: out(BARRIER_CELL.summary('reachable_now')),
      not_eligible: out(BARRIER_CELL.eligibility('not_eligible', 'pairs')),
      reachability_unknown: out(BARRIER_CELL.summary('reachability_unknown')),
      reachability_unknown_by_category: MISSING_INFO_CATEGORIES.map((category) => ({
        category,
        label: MISSING_INFO_LABELS[category],
        pairs: out(BARRIER_CELL.missing(category)),
      })),
      reachability_unknown_note: MISSING_INFO_NOTE,
      with_unresolved_barrier: out(BARRIER_CELL.summary('with_unresolved_barrier')),
      with_barrier_resolved_by_existing_support: out(BARRIER_CELL.summary('with_barrier_resolved_by_existing_support')),
      could_become_reachable: out(BARRIER_CELL.summary('could_become_reachable')),
    },
    caveats: BARRIER_REPORT_CAVEATS.filter((c) => !isSampleCaveat(c)),
  };
}

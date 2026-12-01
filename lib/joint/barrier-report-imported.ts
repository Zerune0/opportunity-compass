/**
 * summarizeImportedBarriers(scenario, deps?) —— 主办方**导入的名单**（scenarioOrigin = 'imported'）上的「障碍汇总」，
 * 带最小组规模保护（C2）。页面上导入名单的障碍汇总只能用它；示例场景照旧用 ./barrier-report 的 summarizeBarriers
 * （它对导入的场景抛错，这里对示例场景抛错，两条路不会混用）。
 *
 * 计数与 summarizeBarriers 完全相同（同一个 tallyBarriers），口径见 ./barrier-report 文件头；区别只在每个格子：
 * - 格子是 ProtectedPairCount：显示时 `{ kind: 'exact', count: 对数 }`，不显示时 `{ kind: 'suppressed' }`
 *   （没有任何数字，也没有英文；页面自己写「人数太少，不显示」）。
 * - 「人数」按**不同学生**算，不按对算：有几个机会时 10 个对可能只来自 5 名学生。但学生数只用来判断，**不输出**：
 *   同一批对的对数与学生数不能同时让主办方看到（两数相减就露出小群体），这一条跨报告也成立——两份报告的分组格子都只给对数。
 * - 规则（./small-cells 的 protectTable）：学生数是 1–9 的格子不显示；再做互补抑制——凡是能从已显示的数字一加一减
 *   算出来的格子（含不显示的余数，如「交通可靠的对」「没有未化解障碍的对」）都不能是 1–9 名学生，
 *   一组不显示的格子合计也不能是 1–9 名学生。名单不到 MIN_GROUP_SIZE 名学生时所有格子都不显示（0 也不显示）。
 *   用到的加法关系（逐条，按对计）：
 *   1. 全部对 = 三个资格行之和；每个资格行 = 有未化解障碍 + 没有（余数）；有未化解障碍 = 可能变为可达 + 不可去掉；
 *      summary 的「有未化解障碍」「可能变为可达」= 三行之和；全部对 = summary「有未化解障碍」+ 余数；
 *      summary「有未化解障碍」= summary「可能变为可达」+ 余数。
 *   2. 可达性：资格 eligible 且没有未化解障碍的对 = 现在可达 + 余数 X；「无法判断」= X + 资格 unknown 且没有未化解障碍的对；
 *      全部对 = 现在可达 + 无法判断 + 不可达（余数）；不可达 = not_eligible 的对 + eligible / unknown 行的「有未化解障碍」；
 *      「无法判断」= 每个缺失信息类别 + 余数（类别之间有重叠，所以各自一条）。
 *   3. 资格明细：not_eligible（或 unknown）行的对 = 每种要求类型的格子 + 余数（类型之间有重叠，各自一条）。
 *   4. 障碍表每一行：全部对 = 受影响 + 余数；受影响 = 可去掉 + 不可去掉；不可去掉 = 八个原因之和。
 *   5. 参与形式：全部对 = 四种形式之和；有线下部分的形式 = 交通受限 + 交通没填 + 余数；有线上部分的形式 = 没列家庭网络
 *      + 设备没填 + 余数。
 *   6. 组队要求、材料负担：全部对 = 各行之和；每行 = 其中 eligible + 余数；eligible 行的对 = 各行 eligible 之和。
 *   7. 已有支持化解过障碍的对：全部对 = 它 + 余数。
 *   全部对数、学生数、机会数是整份名单的总数，照常显示。
 *   「现在可达」（summary.reachable_now）在表里是普通的受保护格子（背后的学生 1–9 人就不显示，也参与互补抑制；
 *   8 人的名单不显示）。全名单「现在可达的对数」另外放在总数字段 R0_count 里——它与 What-if 的 R0_count 是同一个数
 *   （What-if 的 R0 是对数，director 规定照常显示），所以在互补抑制里它被当作已知（加一条 R0_count = reachable_now），
 *   其余格子不会借它被算出来。现在可达的**学生数**不输出（否则与 R0 对数相减就露出「在两个机会上都可达」的小群体）。
 *   What-if 的「仍未覆盖」各原因与本表的格子一起保护（./whatif-imported 的 protectUncovered 用 protectBarrierCells）。
 * - 表的形状固定：障碍表与资格明细的 other 行总是列出（不显示时看不出有没有），其余行与 summarizeBarriers 相同。
 * - 说明文字：去掉「Sample data…」两句（导入的不是示例数据），其余固定文字原样保留；页面另写「导入的名单」与
 *   「少于 10 名学生的组不显示数字」（min_group_size）。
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
import { MIN_GROUP_SIZE, protectTable, type ProtectedPairCount, type ProtectionCell, type ProtectionRelation } from './small-cells';

export type { ProtectedPairCount };

// ───────────────────────────── 输出类型 ─────────────────────────────

export interface ProtectedNotRemovableReasonCount {
  reason: NotRemovableReason;
  text: NotRemovableReasonText;
  pairs: ProtectedPairCount;
}

export interface ProtectedBarrierRow {
  key: BarrierRowKey;
  label: BarrierRowLabel;
  description: BarrierRowDescription;
  affected_pairs: ProtectedPairCount;
  removable_by_approved_measure: ProtectedPairCount;
  not_removable: ProtectedPairCount;
  not_removable_by_reason: ProtectedNotRemovableReasonCount[];
}

export interface ProtectedEligibilityRow {
  status: OverallEligibility;
  label: EligibilityLabel;
  pairs: ProtectedPairCount;
  with_unresolved_barrier: ProtectedPairCount;
  could_become_reachable: ProtectedPairCount;
  not_removable: ProtectedPairCount;
  not_removable_reason: EligibilityNotRemovableReason;
}

export interface ProtectedEligibilityDetailRow {
  requirement_type: EligibilityDetailKey;
  label: EligibilityDetailLabel;
  not_eligible_pairs: ProtectedPairCount;
  unknown_pairs: ProtectedPairCount;
}

export interface ProtectedParticipationFormatRow {
  format: OpportunityFormat;
  label: ParticipationFormatLabel;
  pairs: ProtectedPairCount;
  /** 只在 hybrid / in_person 行给出。 */
  transport_limited_or_none?: ProtectedPairCount;
  transport_not_recorded?: ProtectedPairCount;
  /** 只在 online / hybrid 行给出。 */
  home_internet_not_listed?: ProtectedPairCount;
  devices_not_recorded?: ProtectedPairCount;
}

export interface ProtectedTeamRequirementRow {
  status: TeamRequirementStatus;
  label: TeamRequirementLabel;
  pairs: ProtectedPairCount;
  eligible_pairs: ProtectedPairCount;
}

export interface ProtectedMaterialsBurdenRow {
  band: MaterialsBurdenBand;
  label: MaterialsBurdenLabel;
  pairs: ProtectedPairCount;
  eligible_pairs: ProtectedPairCount;
}

export interface ProtectedMissingInfoCount {
  category: MissingInfoCategory;
  label: MissingInfoLabel;
  pairs: ProtectedPairCount;
}

export interface ProtectedBarrierSummaryCounts {
  reachable_now: ProtectedPairCount;
  /** 与 eligibility 里 not_eligible 行的 pairs 是同一格（同一个结果）。 */
  not_eligible: ProtectedPairCount;
  reachability_unknown: ProtectedPairCount;
  reachability_unknown_by_category: ProtectedMissingInfoCount[];
  reachability_unknown_note: typeof MISSING_INFO_NOTE;
  with_unresolved_barrier: ProtectedPairCount;
  with_barrier_resolved_by_existing_support: ProtectedPairCount;
  could_become_reachable: ProtectedPairCount;
}

/** 导入名单的障碍汇总：只含受保护的格子、整份名单的总数与固定英文字符串（可直接序列化）。 */
export interface ProtectedBarrierSummary {
  origin: 'imported';
  is_sample: false;
  /** 最小组规模（页面写「少于 N 名学生的组不显示数字」）。 */
  min_group_size: number;
  /** 名单不到最小组规模：所有格子都不显示。 */
  all_suppressed: boolean;
  /** 以下四个是整份名单的总数，照常显示（放在总数行，不是表格格子）。 */
  pair_count: number;
  student_count: number;
  opportunity_count: number;
  /**
   * 全名单现在可达的（学生, 机会）**对数**，与 What-if 的 R0_count 是同一个数（只有一个机会时也就是可达的学生数）。
   * 表里的 summary.reachable_now 是同一批对，但按小组规则保护（可能不显示）。
   */
  R0_count: number;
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

const ALL_PAIRS = 'pair_count';
const BARRIER_KEYS: readonly BarrierRowKey[] = [...BARRIER_ROW_ORDER, 'other'];
const DETAIL_KEYS: readonly EligibilityDetailKey[] = [...ELIGIBILITY_DETAIL_ORDER, 'other'];
const isSampleCaveat = (text: string) => text.startsWith('Sample data');

/**
 * 障碍汇总的保护表与结论（内部；./whatif-imported 用它让两份报告对同一格的结论一致）。页面不要直接用。
 * cells 含全部对（'fixed'）、现在可达（'fixed'，= What-if 的 R0）、各格子（'cell'）与余数（'hidden'）。
 */
export interface BarrierProtection {
  summary: BarrierSummary;
  cells: ProtectionCell[];
  relations: ProtectionRelation[];
  /** 每个格子（含余数）背后的对。 */
  pairSets: ReadonlyMap<string, ReadonlySet<number>>;
  suppressed: ReadonlySet<string>;
  allSuppressed: boolean;
}

/** 全部对（固定显示）的格子 id。 */
export const BARRIER_ALL_PAIRS_CELL = ALL_PAIRS;
/** 公开的「现在可达的对数」（= What-if 的 R0_count）的格子 id。 */
export const BARRIER_R0_CELL = 'R0_count';

/**
 * 导入名单的障碍汇总（规则见文件头）。scenarioOrigin(scenario) 不是 'imported' 时抛错（示例场景用 summarizeBarriers）。
 * deps 只供测试注入（同 summarizeBarriers）。
 */
export function summarizeImportedBarriers(scenario: Scenario, deps: SummarizeBarriersDeps = {}): ProtectedBarrierSummary {
  if (scenarioOrigin(scenario) !== 'imported') {
    throw new Error('summarizeImportedBarriers is for imported lists (origin "imported"); use summarizeBarriers for sample scenarios.');
  }
  const { summary, cells: protectionList, pairSets, suppressed, allSuppressed } = protectBarrierCells(scenario, deps);
  const protectionCells = new Map(protectionList.map((c) => [c.id, c]));
  const empty: ReadonlySet<number> = new Set<number>();
  const pairsOf = (id: string): ReadonlySet<number> => pairSets.get(id) ?? empty;
  // 只给对数；背后的学生数只用于判断，不输出。
  const out = (id: string): ProtectedPairCount => {
    const c = protectionCells.get(id);
    if (c === undefined || c.role !== 'cell' || suppressed.has(id)) return { kind: 'suppressed' };
    return { kind: 'exact', count: pairsOf(id).size };
  };
  return assembleSummary(summary, out, allSuppressed);
}

/** 建保护表并做保护（规则见文件头）。不看 origin。 */
export function protectBarrierCells(scenario: Scenario, deps: SummarizeBarriersDeps = {}): BarrierProtection {
  const { summary, cells } = tallyBarriers(scenario, deps);
  const nOpp = scenario.opportunities.length;
  const nStudents = scenario.students.length;
  const empty: ReadonlySet<number> = new Set<number>();

  // 每个格子（含余数）背后的对。
  const pairSets = new Map<string, ReadonlySet<number>>();
  const all = new Set<number>();
  for (let p = 0; p < nStudents * nOpp; p++) all.add(p);
  pairSets.set(ALL_PAIRS, all);
  const pairsOf = (id: string): ReadonlySet<number> => pairSets.get(id) ?? cells.get(id) ?? empty;
  const studentsOf = (pairs: ReadonlySet<number>): Set<number> => {
    const out = new Set<number>();
    for (const p of pairs) out.add(Math.floor(p / nOpp));
    return out;
  };

  const protectionCells = new Map<string, ProtectionCell>();
  const relations: ProtectionRelation[] = [];
  const shown = (id: string) => {
    if (!protectionCells.has(id)) protectionCells.set(id, { id, role: 'cell', students: studentsOf(pairsOf(id)) });
    return id;
  };
  protectionCells.set(ALL_PAIRS, { id: ALL_PAIRS, role: 'fixed', students: studentsOf(all) });
  // 「现在可达」在表里是普通格子；但同一批对的对数（R0_count）在总数行与 What-if 上公开显示，
  // 所以加一个公开的总数格与一条「R0 = 现在可达」，让互补抑制把它算作已知。
  const reachableNow = BARRIER_CELL.summary('reachable_now');
  protectionCells.set(BARRIER_R0_CELL, { id: BARRIER_R0_CELL, role: 'fixed', students: studentsOf(pairsOf(reachableNow)) });
  relations.push({ total: BARRIER_R0_CELL, parts: [shown(reachableNow)] });
  /** 余数 total − parts（从不显示）；返回它的 id。 */
  const rest = (name: string, totalId: string, partIds: readonly string[]): string => {
    const id = `rest:${name}`;
    const pairs = new Set(pairsOf(totalId));
    for (const part of partIds) for (const p of pairsOf(part)) pairs.delete(p);
    pairSets.set(id, pairs);
    protectionCells.set(id, { id, role: 'hidden', students: studentsOf(pairs) });
    return id;
  };
  const relate = (total: string, parts: readonly string[]) => relations.push({ total, parts: [...parts] });
  /** total = parts + 余数（余数从不显示）。 */
  const relateWithRest = (name: string, total: string, parts: readonly string[]) => relate(total, [...parts, rest(name, total, parts)]);

  // 1. 资格表与 summary 的障碍合计。
  const E = (s: OverallEligibility, col: Parameters<typeof BARRIER_CELL.eligibility>[1]) => shown(BARRIER_CELL.eligibility(s, col));
  const S = (col: Parameters<typeof BARRIER_CELL.summary>[0]) => shown(BARRIER_CELL.summary(col));
  relate(ALL_PAIRS, OVERALL_ELIGIBILITY_ORDER.map((s) => E(s, 'pairs')));
  const noBarrier = new Map<OverallEligibility, string>();
  for (const s of OVERALL_ELIGIBILITY_ORDER) {
    const restId = rest(`no_unresolved.${s}`, E(s, 'pairs'), [E(s, 'with_unresolved_barrier')]);
    noBarrier.set(s, restId);
    relate(E(s, 'pairs'), [E(s, 'with_unresolved_barrier'), restId]);
    relate(E(s, 'with_unresolved_barrier'), [E(s, 'could_become_reachable'), E(s, 'not_removable')]);
  }
  relate(S('with_unresolved_barrier'), OVERALL_ELIGIBILITY_ORDER.map((s) => E(s, 'with_unresolved_barrier')));
  relate(S('could_become_reachable'), OVERALL_ELIGIBILITY_ORDER.map((s) => E(s, 'could_become_reachable')));
  relateWithRest('summary.no_unresolved', ALL_PAIRS, [S('with_unresolved_barrier')]);
  relateWithRest('summary.not_removable', S('with_unresolved_barrier'), [S('could_become_reachable')]);

  // 2. 可达性。
  const eligibleNoBarrier = noBarrier.get('eligible')!;
  const eligibleMissingInfo = rest('eligible_no_barrier_not_reachable', eligibleNoBarrier, [S('reachable_now')]);
  relate(eligibleNoBarrier, [S('reachable_now'), eligibleMissingInfo]);
  relate(S('reachability_unknown'), [eligibleMissingInfo, noBarrier.get('unknown')!]);
  const notReachable = rest('not_reachable', ALL_PAIRS, [S('reachable_now'), S('reachability_unknown')]);
  relate(ALL_PAIRS, [S('reachable_now'), S('reachability_unknown'), notReachable]);
  relate(notReachable, [E('not_eligible', 'pairs'), E('eligible', 'with_unresolved_barrier'), E('unknown', 'with_unresolved_barrier')]);
  for (const c of MISSING_INFO_CATEGORIES) relateWithRest(`missing.${c}`, S('reachability_unknown'), [shown(BARRIER_CELL.missing(c))]);
  relateWithRest('resolved_by_existing', ALL_PAIRS, [S('with_barrier_resolved_by_existing_support')]);

  // 3. 资格明细。
  for (const t of DETAIL_KEYS) {
    relateWithRest(`detail.${t}.ne`, E('not_eligible', 'pairs'), [shown(BARRIER_CELL.detail(t, 'not_eligible_pairs'))]);
    relateWithRest(`detail.${t}.unknown`, E('unknown', 'pairs'), [shown(BARRIER_CELL.detail(t, 'unknown_pairs'))]);
  }

  // 4. 障碍表。
  for (const k of BARRIER_KEYS) {
    const affected = shown(BARRIER_CELL.barrier(k, 'affected_pairs'));
    const notRemovable = shown(BARRIER_CELL.barrier(k, 'not_removable'));
    relateWithRest(`barrier.${k}`, ALL_PAIRS, [affected]);
    relate(affected, [shown(BARRIER_CELL.barrier(k, 'removable_by_approved_measure')), notRemovable]);
    relate(notRemovable, NOT_REMOVABLE_REASONS.map((r) => shown(BARRIER_CELL.reason(k, r))));
  }

  // 5. 参与形式。
  const F = (f: OpportunityFormat, col: Parameters<typeof BARRIER_CELL.format>[1]) => shown(BARRIER_CELL.format(f, col));
  relate(ALL_PAIRS, PARTICIPATION_FORMAT_ORDER.map((f) => F(f, 'pairs')));
  for (const f of PARTICIPATION_FORMAT_ORDER) {
    if (f === 'in_person' || f === 'hybrid') {
      relateWithRest(`format.${f}.transport`, F(f, 'pairs'), [F(f, 'transport_limited_or_none'), F(f, 'transport_not_recorded')]);
    }
    if (f === 'online' || f === 'hybrid') {
      relateWithRest(`format.${f}.internet`, F(f, 'pairs'), [F(f, 'home_internet_not_listed'), F(f, 'devices_not_recorded')]);
    }
  }

  // 6. 组队要求与材料负担。
  const T = (st: TeamRequirementStatus, col: 'pairs' | 'eligible_pairs') => shown(BARRIER_CELL.team(st, col));
  const M = (b: MaterialsBurdenBand, col: 'pairs' | 'eligible_pairs') => shown(BARRIER_CELL.materials(b, col));
  relate(ALL_PAIRS, TEAM_REQUIREMENT_ORDER.map((st) => T(st, 'pairs')));
  relate(E('eligible', 'pairs'), TEAM_REQUIREMENT_ORDER.map((st) => T(st, 'eligible_pairs')));
  for (const st of TEAM_REQUIREMENT_ORDER) relateWithRest(`team.${st}`, T(st, 'pairs'), [T(st, 'eligible_pairs')]);
  relate(ALL_PAIRS, MATERIALS_BURDEN_ORDER.map((b) => M(b, 'pairs')));
  relate(E('eligible', 'pairs'), MATERIALS_BURDEN_ORDER.map((b) => M(b, 'eligible_pairs')));
  for (const b of MATERIALS_BURDEN_ORDER) relateWithRest(`materials.${b}`, M(b, 'pairs'), [M(b, 'eligible_pairs')]);

  const allSuppressed = nStudents < MIN_GROUP_SIZE;
  const protectionList = [...protectionCells.values()];
  const suppressed = protectTable(protectionList, relations, { suppressAll: allSuppressed });
  const allPairSets = new Map<string, ReadonlySet<number>>(cells);
  for (const [id, set] of pairSets) allPairSets.set(id, set);
  return { summary, cells: protectionList, relations, pairSets: allPairSets, suppressed, allSuppressed };
}

/** 按格子的结论拼出受保护的汇总（形状固定，文字原样，去掉「Sample data」两句）。 */
function assembleSummary(summary: BarrierSummary, out: (id: string) => ProtectedPairCount, allSuppressed: boolean): ProtectedBarrierSummary {
  return {
    origin: 'imported',
    is_sample: false,
    min_group_size: MIN_GROUP_SIZE,
    all_suppressed: allSuppressed,
    pair_count: summary.pair_count,
    student_count: summary.student_count,
    opportunity_count: summary.opportunity_count,
    R0_count: summary.summary.reachable_now,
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

/**
 * 盲点报告里的「代码 + 参数」（C3）：数据层不拼任何英文句子，句子在界面层的文案表里拼，以后接翻译时只换那边。
 * 做法同 lib/organizer-import/messages.ts：每类代码一个参数接口；Record<Code, true> 保证代码清单一个不漏、一个不多；
 * 导出的 FINDING_CODES / BASIS_CODES / NOT_CONCLUDED_CODES / ROSTER_REGION_STATUSES 给界面层的测试检查「每个代码都有文案」。
 *
 * 三类：
 * - Finding（发现）：「值得进一步调查的地方」，不是结论。每条都带 basis（依据，非空）。
 * - Basis（依据）：页面逐条显示「依据什么数据」：用到的计数、目录条数、评估日、排除了多少条、判断门槛。
 * - NotConcluded（不下结论）：为什么某处不判断（数据不足、人数不显示、地区不明……）。
 *
 * 写文案时注意：
 * - 计数都是「本站目录里收录的、已核实的真实机会」，不是现实中所有的机会；目录没收录 ≠ 当地没有。
 * - 名单人数是这位主办方自己的学生，不是当地需求（平台上的人数不能当作当地需求）。
 * - roster_region_count_hidden 的地区不一定少于 10 人（可能是为了保护另一个小地区而一起不显示），
 *   不能写成「少于 10 人」，应写成「人数不显示（少于 10 人，或为保护另一个小组而不显示）」。
 */
import type { ProtectedCount } from '../joint/small-cells';
import type { ISODate, OpportunityCategory } from '../types';
import type { LocalCounts, RegionOnlineCounts } from './catalog';
import type { RegionRef } from './regions';

// ───────────────────────────── 发现 ─────────────────────────────

export interface FindingParams {
  /**
   * 这个类别参与形式已知的机会不少于 min_known_format 条，但没有一条是线上（online）的。
   * hybrid 不算线上（要到场）；unknown = 参与形式未知的条数（可能有线上的，页面应一并说出）。
   */
  category_without_online: {
    category: OpportunityCategory;
    total: number;
    in_person: number;
    hybrid: number;
    unknown: number;
    min_known_format: number;
  };
  /**
   * （不论有没有导入名单都出：只描述目录，与名单无关）美国各州 / 特区 / 属地里，目录中线下 + 混合机会为 0（none）
   * 或只有 1..few_max 条（few）的地区。
   * considered = 看了多少个（US_REGION_CODES，56 个）；none / few = 州代码，按 US_REGION_CODES 的顺序。
   * 完整的分布表在 report.catalog.regions.us_states。
   */
  us_states_few_local: { considered: number; none: string[]; few: string[]; few_max: number };
  /**
   * （有导入名单时，在 us_states_few_local 之外再出）名单里这个地区有 students 名学生（显示的确切人数，不少于 10），目录里这里的线下 + 混合机会
   * 只有 in_person + hybrid 条（不超过 few_max，可以是 0）。只是并列两个数，不是「需求」。
   */
  roster_region_few_local: { region: RegionRef; students: number; in_person: number; hybrid: number; few_max: number };
}

// ───────────────────────────── 依据 ─────────────────────────────

export interface BasisParams {
  /** 计入的机会条数（不是示例、来源是官网或可信汇总站、没过截止日），按来源等级拆开；min_total = 找空白需要的最少条数。 */
  catalog_counted: { counted: number; official: number; trusted_aggregator: number; min_total: number };
  /** 评估日：截止日期早于这一天的机会不计入。 */
  evaluation_date: { date: ISODate };
  /** 传入的机会共 input_total 条，没计入的：已过截止日 / 示例 / 来源不是已核实的（用户发布等）。 */
  catalog_excluded: { input_total: number; expired: number; sample: number; unverified_source: number };
  /** 某类别按参与形式的条数。 */
  category_formats: { category: OpportunityCategory; total: number; online: number; in_person: number; hybrid: number; unknown: number };
  /** 判断「某类别没有线上形式」的门槛：参与形式已知的机会至少 min 条。 */
  category_min_known_format: { min: number };
  /** 美国各州 / 特区 / 属地的线下 + 混合机会：considered 个里，0 条的 with_none 个，1..few_max 条的 with_few 个，更多的 with_more 个。 */
  us_state_local_summary: { considered: number; with_none: number; with_few: number; with_more: number };
  /** 某个地区的线下 / 混合机会条数，以及地点在这里、但参与形式未知的条数（不算进线下）。 */
  region_local: { region: RegionRef } & LocalCounts;
  /** 在美国、但没写州（或写的不是州代码）的线下 / 混合 / 形式未知的机会——可能在任何一州。 */
  us_state_unknown_local: LocalCounts;
  /** 没写国家的线下 / 混合 / 形式未知的机会——可能在任何地方。 */
  location_unknown_local: LocalCounts;
  /** 全目录的线上机会：没有硬性地区要求 / 有地区要求 / 地区要求看不懂。 */
  online_region_requirements: { no_region_requirement: number; region_limited: number; region_unclear: number };
  /** 线上机会对这个地区：没有地区要求 / 地区要求包含这里 / 不包含这里 / 只包含一部分或看不出来。 */
  region_online: { region: RegionRef } & RegionOnlineCounts;
  /** 「线下机会很少」的门槛：线下 + 混合不超过 max 条（0 也算）。 */
  few_local_max: { max: number };
  /**
   * 名单里这个地区的学生人数（只在人数可以显示、且不少于 min_group_size 时出现）与整份名单的人数。
   * 这是这位主办方自己的学生，不是当地需求。
   */
  roster_region_students: { region: RegionRef; students: number; roster_total: number; min_group_size: number };
}

// ───────────────────────────── 不下结论 ─────────────────────────────

export interface NotConcludedParams {
  /** 计入的机会少于 min_total 条：数据不足，不找任何空白（计数照常给出）。 */
  catalog_too_small: { counted: number; min_total: number };
  /** 这个类别参与形式已知的机会不到 min_known_format 条（total = 该类别条数，known_format = 其中形式已知的）：不判断有没有线上。 */
  category_too_small: { category: OpportunityCategory; total: number; known_format: number; min_known_format: number };
  /** 名单不到 min_group_size 名学生：不做任何地区对照。 */
  roster_too_small: { student_count: number; min_group_size: number };
  /**
   * 这个地区的学生人数不显示（少于 min_group_size 人，或为保护另一个小地区而一起不显示）：不给数字、不做判断。
   * 不能写成「少于 10 人」。
   */
  roster_region_count_hidden: { region: RegionRef; min_group_size: number };
  /** 名单里国家没填，或美国学生的州没填 / 不是州代码：不知道在哪里，不做判断。students = 人数（受保护）。 */
  roster_region_unknown: { students: ProtectedCount };
}

export type FindingCode = keyof FindingParams;
export type BasisCode = keyof BasisParams;
export type NotConcludedCode = keyof NotConcludedParams;

const FINDING_CODE_SET: Record<FindingCode, true> = {
  category_without_online: true,
  us_states_few_local: true,
  roster_region_few_local: true,
};
const BASIS_CODE_SET: Record<BasisCode, true> = {
  catalog_counted: true,
  evaluation_date: true,
  catalog_excluded: true,
  category_formats: true,
  category_min_known_format: true,
  us_state_local_summary: true,
  region_local: true,
  us_state_unknown_local: true,
  location_unknown_local: true,
  online_region_requirements: true,
  region_online: true,
  few_local_max: true,
  roster_region_students: true,
};
const NOT_CONCLUDED_CODE_SET: Record<NotConcludedCode, true> = {
  catalog_too_small: true,
  category_too_small: true,
  roster_too_small: true,
  roster_region_count_hidden: true,
  roster_region_unknown: true,
};

/** 全部代码（界面层的测试用它们检查每个代码都有文案）。 */
export const FINDING_CODES = Object.keys(FINDING_CODE_SET) as FindingCode[];
export const BASIS_CODES = Object.keys(BASIS_CODE_SET) as BasisCode[];
export const NOT_CONCLUDED_CODES = Object.keys(NOT_CONCLUDED_CODE_SET) as NotConcludedCode[];

/** 一条依据。 */
export type Basis = { [C in BasisCode]: { code: C; params: BasisParams[C] } }[BasisCode];

/** 一条发现（值得进一步调查的地方）。basis 非空。 */
export type Finding = { [C in FindingCode]: { code: C; params: FindingParams[C]; basis: Basis[] } }[FindingCode];

/** 一条「不下结论」。 */
export type NotConcluded = { [C in NotConcludedCode]: { code: C; params: NotConcludedParams[C] } }[NotConcludedCode];

/**
 * 名单里每个地区的状态：
 * - flagged：人数显示且不少于 10，目录里这里的线下 + 混合机会不超过 FEW_LOCAL_MAX 条 → 有一条 roster_region_few_local；
 * - not_flagged：人数显示且不少于 10，目录里这里的线下 + 混合机会多于门槛；
 * - count_hidden：人数不显示 → 不判断（对应 roster_region_count_hidden）；
 * - region_unknown：地区不明 → 不判断（对应 roster_region_unknown）；
 * - catalog_insufficient：目录数据不足 → 不判断（对应 catalog_too_small）。
 */
export type RosterRegionStatus = 'flagged' | 'not_flagged' | 'count_hidden' | 'region_unknown' | 'catalog_insufficient';

export const ROSTER_REGION_STATUSES: readonly RosterRegionStatus[] = [
  'flagged',
  'not_flagged',
  'count_hidden',
  'region_unknown',
  'catalog_insufficient',
];

export function makeBasis<C extends BasisCode>(code: C, params: BasisParams[C]): Extract<Basis, { code: C }> {
  return { code, params } as Extract<Basis, { code: C }>;
}

export function makeFinding<C extends FindingCode>(code: C, params: FindingParams[C], basis: Basis[]): Extract<Finding, { code: C }> {
  if (basis.length === 0) throw new Error(`makeFinding: finding "${code}" needs at least one basis item`);
  return { code, params, basis } as Extract<Finding, { code: C }>;
}

export function makeNotConcluded<C extends NotConcludedCode>(code: C, params: NotConcludedParams[C]): Extract<NotConcluded, { code: C }> {
  return { code, params } as Extract<NotConcluded, { code: C }>;
}

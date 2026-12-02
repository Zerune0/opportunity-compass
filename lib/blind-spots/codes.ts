/**
 * 盲点报告里的「代码 + 参数」（C3）：数据层不拼任何英文句子，句子在界面层的文案表里拼，以后接翻译时只换那边。
 * 做法同 lib/organizer-import/messages.ts：每类代码一个参数接口；Record<Code, true> 保证代码清单一个不漏、一个不多；
 * 导出的 FINDING_CODES / BASIS_CODES / NOT_CONCLUDED_CODES / ROSTER_REGION_STATUSES 给界面层的测试检查「每个代码都有文案」。
 *
 * 三类：
 * - Finding（发现）：「值得进一步调查的地方」，不是结论。每条都带 basis（依据，非空）。
 * - Basis（依据）：页面逐条显示「依据什么数据」：用到的计数、目录条数、评估日、排除了多少条、判断门槛。
 * - NotConcluded（不下结论）：为什么某处不判断（数据不足、地区太小或不明……）。
 *
 * 写文案时注意：
 * - 计数都是「本站目录里收录的、官网核实过的真实机会」，不是现实中所有的机会；目录没收录 ≠ 当地没有。
 * - 名单是这位主办方自己的学生，不是当地需求（平台上的人数不能当作当地需求）。报告对名单只说「这里至少有
 *   min_group_size 名学生」，不给任何地区的人数。
 */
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
   * （只描述目录，不论有没有导入名单都出）美国各州 / 特区 / 属地里，目录中线下 + 混合机会为 0（none）
   * 或只有 1..few_max 条（few）的地区；线下 + 混合不超过 few_max、但有形式未知机会的地区单列在 format_unknown
   * （不知道那几条是不是线下，不放进 none / few）。considered = 看了多少个（US_REGION_CODES，56 个）；
   * counted_local = 计入的、有美国州代码的线下 + 混合机会条数（不少于 MIN_US_LOCAL_TOTAL 才出这一条）；
   * 三个列表都是州代码，按 US_REGION_CODES 的顺序。完整的分布表在 report.catalog.regions.us_states。
   */
  us_states_few_local: {
    considered: number;
    counted_local: number;
    none: string[];
    few: string[];
    format_unknown: string[];
    few_max: number;
  };
  /**
   * （有导入名单时，在 us_states_few_local 之外再出）名单里至少有 min_group_size 名学生在这个地区（名单部分列出的
   * 地区才判断；卡在门槛上、列出会让人算出小数字的地区不列也不判断），目录里这里的
   * 线下 + 混合机会只有 in_person + hybrid 条（不超过 few_max，可以是 0），且这里没有形式未知的机会。
   * 只是并列，不是「需求」；不给这个地区的人数。
   */
  roster_region_few_local: { region: RegionRef; min_group_size: number; in_person: number; hybrid: number; few_max: number };
}

// ───────────────────────────── 依据 ─────────────────────────────

export interface BasisParams {
  /** 计入的机会条数（官网核实、不是示例、没过截止日）；min_total = 找空白需要的最少条数。 */
  catalog_counted: { counted: number; min_total: number };
  /** 评估日：截止日期早于这一天的机会不计入。 */
  evaluation_date: { date: ISODate };
  /**
   * 传入的机会共 input_total 条，没计入的：已过截止日 / 示例 / 来源不是官网核实的（可信汇总站、用户发布）。
   * counted + expired + sample + unverified_source = input_total。
   */
  catalog_excluded: { input_total: number; expired: number; sample: number; unverified_source: number };
  /** 某类别按参与形式的条数。 */
  category_formats: { category: OpportunityCategory; total: number; online: number; in_person: number; hybrid: number; unknown: number };
  /** 判断「某类别没有线上形式」的门槛：参与形式已知的机会至少 min 条。 */
  category_min_known_format: { min: number };
  /**
   * 美国各州 / 特区 / 属地的线下 + 混合机会：considered 个里，0 条的 with_none 个，1..few_max 条的 with_few 个，
   * 不超过 few_max 但有形式未知机会的 with_format_unknown 个，更多的 with_more 个（四项合计 = considered）。
   */
  us_state_local_summary: { considered: number; with_none: number; with_few: number; with_more: number; with_format_unknown: number };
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
   * 名单里至少有 min_group_size 名学生在这个地区（不给确切人数）；roster_total = 整份名单的人数。
   * 这是这位主办方自己的学生，不是当地需求。
   */
  roster_region_students: { region: RegionRef; min_group_size: number; roster_total: number };
}

// ───────────────────────────── 不下结论 ─────────────────────────────

export interface NotConcludedParams {
  /** 计入的机会少于 min_total 条：数据不足，不找任何空白（计数照常给出）。 */
  catalog_too_small: { counted: number; min_total: number };
  /**
   * 这个类别没有线上机会，但参与形式已知的机会不到 min_known_format 条（total = 该类别条数，known_format = 其中形式
   * 已知的）：不判断。有线上机会的类别、0 条的类别不出这一条。
   */
  category_too_small: { category: OpportunityCategory; total: number; known_format: number; min_known_format: number };
  /**
   * 有美国州代码的线下 + 混合机会只有 counted_local 条，不到 min_local：不判断「某地区几乎没有线下机会」
   * （不出 us_states_few_local / roster_region_few_local，名单地区状态是 local_insufficient）。
   */
  us_local_too_few: { counted_local: number; min_local: number };
  /** 名单不到 min_group_size 名学生：不做任何地区对照。 */
  roster_too_small: { student_count: number; min_group_size: number };
  /**
   * 名单状态是 ok 时总是给出（不论是否真有这样的学生，所以看不出有没有）：学生少于 min_group_size 的地区和
   * 地点不明的学生不逐个列出、不比较。
   */
  roster_other_places: { min_group_size: number };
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
  us_local_too_few: true,
  roster_too_small: true,
  roster_other_places: true,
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
 * 名单里每个（学生不少于 min_group_size 的）地区的状态：
 * - flagged：目录里这里的线下 + 混合机会不超过 FEW_LOCAL_MAX 条、且没有形式未知的机会 → 有一条 roster_region_few_local；
 * - not_flagged：线下 + 混合多于门槛，或这里有形式未知的机会（说不准，不标；数在 catalog_local.format_unknown）；
 * - catalog_insufficient：目录数据不足 → 不判断（对应 catalog_too_small）；
 * - local_insufficient：有美国州代码的线下 + 混合机会太少 → 不判断（对应 us_local_too_few）。
 */
export type RosterRegionStatus = 'flagged' | 'not_flagged' | 'catalog_insufficient' | 'local_insufficient';

export const ROSTER_REGION_STATUSES: readonly RosterRegionStatus[] = ['flagged', 'not_flagged', 'catalog_insufficient', 'local_insufficient'];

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

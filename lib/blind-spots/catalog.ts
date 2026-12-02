/**
 * 目录分布（C3，纯函数）：summarizeCatalog(opportunities, evaluation_date)。
 *
 * 一、算哪些机会（调用方传入机会数组，这里不读目录）——每条只落进一个去处，按下面的先后判断：
 *   1. is_sample === true → 不计入（excluded.sample）；
 *   2. 来源等级（source_tier，缺省按 official）不是 official / trusted_aggregator → 不计入（excluded.unverified_source，
 *      即用户发布的机会）；
 *   3. 截止日期早于评估日 → 不计入「现在的分布」（excluded.expired）。截止日当天照常计入；没有截止日（滚动录取 / 官网
 *      没写）照常计入；截止日格式不对的按「没过期」计入（目录经过 lib/validation 校验，不会出现）。
 *   其余计入（counted），按来源等级拆成 official / trusted_aggregator。
 *
 * 二、计数（只数计入的机会）：
 *   - 按参与形式：online / in_person / hybrid / unknown（不在这四种里的按 unknown）；
 *   - 按类别 × 形式：每个类别一行（OPPORTUNITY_CATEGORIES 的顺序，0 也列出），total = 该类别的条数；
 *     不在类别清单里的按 other；
 *   - 按地区：
 *     · 线下、混合、形式未知的机会按地点数：美国的按州（location.state 是州代码）；在美国但州没写或不是州代码的进
 *       us_state_unknown（如「地点因实验室而异」）；美国以外的只按国家（州 / 省不看）；没写国家的进 location_unknown。
 *       形式未知的机会单列一栏 format_unknown：不知道它算不算线下，不能当线下数，但地点在这里，页面应该一并说出来。
 *     · 线上机会不按地点数（location.country 只是主办方所在地），按地区资格要求分三栏：
 *       no_region_requirement = 没有硬性的地区要求（requirements 里没有 hard 的 region；偏好性的 region、
 *       公民身份要求都不算地区限制——公民身份不是住在哪里）；region_limited = 至少一条硬性 region 要求；
 *       region_unclear = 硬性 region 要求写得看不懂（countries 为空 / 不是字符串数组），如实归为看不出来，不猜。
 *
 * 三、数据够不够：计入的机会少于 MIN_CATALOG_TOTAL 条时 status = 'insufficient'（由报告决定不产出任何发现），
 *    计数照常给出，作为页面上的依据。
 *
 * 结果里只有代码、数字、ISO 代码，没有任何英文句子。纯函数：不读时钟（评估日由调用方传入）、无随机、无 IO、不修改输入。
 */
import { compareYMD, parseISODate } from '../eligibility/dates';
import type { ISODate, Opportunity, OpportunityCategory, OpportunityFormat } from '../types';
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_FORMATS } from '../validation';
import { US_REGION_CODES, normalizeCountry, normalizeUsState, type RegionRef } from './regions';

/** 计入的机会少于这么多条时不找空白（只给计数）：全国目录太小，「某处没有」多半只是没收录。 */
export const MIN_CATALOG_TOTAL = 40;

/** ok = 数据够，可以找空白；insufficient = 数据不足，不下结论。 */
export type DataStatus = 'ok' | 'insufficient';

export const DATA_STATUSES: readonly DataStatus[] = ['ok', 'insufficient'];

/** 某个地点的线下 / 混合机会条数，以及地点在这里但参与形式未知的条数。 */
export interface LocalCounts {
  in_person: number;
  hybrid: number;
  format_unknown: number;
}

/** 按参与形式的条数（键是 OpportunityFormat）。 */
export type FormatCounts = Record<OpportunityFormat, number>;

/** 类别 × 形式的一行。total = online + in_person + hybrid + unknown。 */
export interface CategoryFormatRow extends FormatCounts {
  category: OpportunityCategory;
  total: number;
}

export interface UsStateLocalRow extends LocalCounts {
  /** 州代码（US_REGION_CODES 之一）。 */
  state: string;
}

export interface CountryLocalRow extends LocalCounts {
  /** 美国以外的国家代码（两个大写字母）。 */
  country: string;
}

/** 线上机会按地区资格要求分三栏（合计 = by_format.online）。 */
export interface OnlineRegionCounts {
  no_region_requirement: number;
  region_limited: number;
  region_unclear: number;
}

export interface CatalogRegions {
  /** 美国每个州 / 特区 / 属地一行（US_REGION_CODES 的顺序，0 也列出）。 */
  us_states: UsStateLocalRow[];
  /** 在美国、但州没写或不是州代码。 */
  us_state_unknown: LocalCounts;
  /** 美国以外：只列出现过的国家，按代码排序。 */
  other_countries: CountryLocalRow[];
  /** 线下 / 混合 / 形式未知、但没写国家。 */
  location_unknown: LocalCounts;
  online: OnlineRegionCounts;
}

/** 没计入的条数（每条只算一处，按「示例 → 来源 → 过期」的先后）。 */
export interface CatalogExcluded {
  expired: number;
  sample: number;
  unverified_source: number;
}

export interface CatalogDistribution {
  status: DataStatus;
  /** = MIN_CATALOG_TOTAL。 */
  min_total: number;
  /** 传入的机会条数（含没计入的）。 */
  input_total: number;
  /** 计入的条数。 */
  counted: number;
  counted_by_tier: { official: number; trusted_aggregator: number };
  excluded: CatalogExcluded;
  by_format: FormatCounts;
  /** OPPORTUNITY_CATEGORIES 的顺序，0 也列出。 */
  by_category: CategoryFormatRow[];
  regions: CatalogRegions;
}

/** 线下 / 混合 / 形式未知的机会的地点。 */
export type Place =
  | { kind: 'us_state'; state: string }
  | { kind: 'us_state_unknown' }
  | { kind: 'country'; country: string }
  | { kind: 'unknown' };

/** 一条硬性地区要求（规范化后，代码都是大写）：countries 非空；states 为空 = 不限州 / 省。 */
export interface RegionRule {
  countries: string[];
  states: string[];
}

/** 线上机会的地区资格要求：none = 没有硬性地区要求；limited = 有（多条时都要满足）；unclear = 写得看不懂。 */
export type OnlineRegion = { kind: 'none' } | { kind: 'limited'; rules: RegionRule[] } | { kind: 'unclear' };

/** 计入的一条机会（内部用：报告据此算名单各地区的计数）。 */
export interface CountedOpportunity {
  id: string;
  category: OpportunityCategory;
  format: OpportunityFormat;
  /** 线下 / 混合 / 形式未知的机会的地点；线上机会为 null（线上不按地点数）。 */
  place: Place | null;
  /** 线上机会的地区要求；其他形式为 null。 */
  online_region: OnlineRegion | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const zeroLocal = (): LocalCounts => ({ in_person: 0, hybrid: 0, format_unknown: 0 });

function addLocal(target: LocalCounts, format: OpportunityFormat): void {
  if (format === 'in_person') target.in_person += 1;
  else if (format === 'hybrid') target.hybrid += 1;
  else if (format === 'unknown') target.format_unknown += 1;
}

function formatOf(o: Opportunity): OpportunityFormat {
  const f: unknown = isRecord(o.location) ? o.location.format : undefined;
  return (OPPORTUNITY_FORMATS as readonly unknown[]).includes(f) ? (f as OpportunityFormat) : 'unknown';
}

function categoryOf(o: Opportunity): OpportunityCategory {
  return (OPPORTUNITY_CATEGORIES as readonly unknown[]).includes(o.category) ? o.category : 'other';
}

/** 线下 / 混合 / 形式未知的机会在哪里：美国按州，其他国家只按国家，没写国家的 unknown。 */
export function placeOf(o: Opportunity): Place {
  const loc: Record<string, unknown> = isRecord(o.location) ? o.location : {};
  const country = normalizeCountry(loc.country);
  if (country === null) return { kind: 'unknown' };
  if (country === 'US') {
    const state = normalizeUsState(loc.state);
    return state === null ? { kind: 'us_state_unknown' } : { kind: 'us_state', state };
  }
  return { kind: 'country', country };
}

/** 代码清单：每项都是非空字符串时返回规范化（去空白、大写）后的数组，否则 null。 */
function codeList(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string' || x.trim() === '') return null;
    out.push(x.trim().toUpperCase());
  }
  return out;
}

/** 线上机会的地区要求：只看硬性的 region 要求（偏好、公民身份都不算地区限制）。 */
export function onlineRegionOf(o: Opportunity): OnlineRegion {
  const requirements: unknown = o.requirements;
  if (!Array.isArray(requirements)) return { kind: 'none' };
  const rules: RegionRule[] = [];
  for (const r of requirements) {
    if (!isRecord(r) || r.type !== 'region' || r.hard !== true) continue;
    const countries = codeList(r.countries);
    const states = r.states == null ? [] : codeList(r.states);
    if (countries === null || countries.length === 0 || states === null) return { kind: 'unclear' };
    rules.push({ countries, states });
  }
  return rules.length === 0 ? { kind: 'none' } : { kind: 'limited', rules };
}

/** 线上机会对某个地区：没有地区要求 / 要求明确包含这里 / 明确不包含 / 只包含一部分或看不出来。 */
export type OnlineAccess = 'no_region_requirement' | 'includes_region' | 'excludes_region' | 'partial_or_unclear';

/**
 * 一条线上机会对某个地区开不开放（与资格引擎的 region 规则同一口径：国家要在 countries 里；states 非空时州也要在里面）。
 * 国家级的地区（非美国）遇到限州 / 省的要求：只开放给这个国家的一部分 → partial_or_unclear（名单里非美国学生的
 * 州 / 省是自由文字，不比较）。unknown 地区不判断，返回 null。
 */
export function onlineAccessFor(region: OnlineRegion, target: RegionRef): OnlineAccess | null {
  if (target.kind === 'unknown') return null;
  if (region.kind === 'none') return 'no_region_requirement';
  if (region.kind === 'unclear') return 'partial_or_unclear';
  const country = target.kind === 'us_state' ? 'US' : target.country;
  let partial = false;
  for (const rule of region.rules) {
    if (!rule.countries.includes(country)) return 'excludes_region';
    if (rule.states.length === 0) continue;
    if (target.kind === 'us_state') {
      if (!rule.states.includes(target.state)) return 'excludes_region';
    } else {
      partial = true;
    }
  }
  return partial ? 'partial_or_unclear' : 'includes_region';
}

export interface CatalogSummary {
  distribution: CatalogDistribution;
  /** 计入的机会（按传入的顺序）。 */
  counted: CountedOpportunity[];
}

/**
 * 统计目录分布（规则见文件头）。evaluation_date 不是合法的 `YYYY-MM-DD` 时抛错（调用方的程序错误）。
 */
export function summarizeCatalog(opportunities: readonly Opportunity[], evaluation_date: ISODate): CatalogSummary {
  const evalDate = parseISODate(evaluation_date);
  if (evalDate === null) throw new Error('summarizeCatalog: evaluation_date must be a valid YYYY-MM-DD date');

  const excluded: CatalogExcluded = { expired: 0, sample: 0, unverified_source: 0 };
  const byTier = { official: 0, trusted_aggregator: 0 };
  const counted: CountedOpportunity[] = [];

  for (const o of opportunities) {
    if (o.is_sample === true) {
      excluded.sample += 1;
      continue;
    }
    const tier: unknown = o.source_tier ?? 'official';
    if (tier !== 'official' && tier !== 'trusted_aggregator') {
      excluded.unverified_source += 1;
      continue;
    }
    const deadline = parseISODate(o.deadline);
    if (deadline !== null && compareYMD(deadline, evalDate) < 0) {
      excluded.expired += 1;
      continue;
    }
    byTier[tier] += 1;
    const format = formatOf(o);
    counted.push({
      id: o.id,
      category: categoryOf(o),
      format,
      place: format === 'online' ? null : placeOf(o),
      online_region: format === 'online' ? onlineRegionOf(o) : null,
    });
  }

  const byFormat: FormatCounts = { online: 0, in_person: 0, hybrid: 0, unknown: 0 };
  const byCategory = new Map<OpportunityCategory, CategoryFormatRow>(
    OPPORTUNITY_CATEGORIES.map((category) => [category, { category, total: 0, online: 0, in_person: 0, hybrid: 0, unknown: 0 }]),
  );
  const usStates = new Map<string, UsStateLocalRow>(US_REGION_CODES.map((state) => [state, { state, ...zeroLocal() }]));
  const usStateUnknown = zeroLocal();
  const countries = new Map<string, CountryLocalRow>();
  const locationUnknown = zeroLocal();
  const online: OnlineRegionCounts = { no_region_requirement: 0, region_limited: 0, region_unclear: 0 };

  for (const c of counted) {
    byFormat[c.format] += 1;
    const row = byCategory.get(c.category)!;
    row.total += 1;
    row[c.format] += 1;
    if (c.online_region !== null) {
      if (c.online_region.kind === 'none') online.no_region_requirement += 1;
      else if (c.online_region.kind === 'limited') online.region_limited += 1;
      else online.region_unclear += 1;
    }
    if (c.place !== null) {
      switch (c.place.kind) {
        case 'us_state':
          addLocal(usStates.get(c.place.state)!, c.format);
          break;
        case 'us_state_unknown':
          addLocal(usStateUnknown, c.format);
          break;
        case 'country': {
          let entry = countries.get(c.place.country);
          if (entry === undefined) {
            entry = { country: c.place.country, ...zeroLocal() };
            countries.set(c.place.country, entry);
          }
          addLocal(entry, c.format);
          break;
        }
        case 'unknown':
          addLocal(locationUnknown, c.format);
          break;
      }
    }
  }

  const distribution: CatalogDistribution = {
    status: counted.length < MIN_CATALOG_TOTAL ? 'insufficient' : 'ok',
    min_total: MIN_CATALOG_TOTAL,
    input_total: opportunities.length,
    counted: counted.length,
    counted_by_tier: byTier,
    excluded,
    by_format: byFormat,
    by_category: [...byCategory.values()],
    regions: {
      us_states: [...usStates.values()],
      us_state_unknown: usStateUnknown,
      other_countries: [...countries.values()].sort((a, b) => (a.country < b.country ? -1 : a.country > b.country ? 1 : 0)),
      location_unknown: locationUnknown,
      online,
    },
  };
  return { distribution, counted };
}

/** 计入的机会里，地点在某个地区（美国某州 / 某国）的线下 / 混合 / 形式未知的条数。unknown 地区返回 null。 */
export function localCountsFor(counted: readonly CountedOpportunity[], target: RegionRef): LocalCounts | null {
  if (target.kind === 'unknown') return null;
  const out = zeroLocal();
  for (const c of counted) {
    const p = c.place;
    if (p === null) continue;
    const here =
      (target.kind === 'us_state' && p.kind === 'us_state' && p.state === target.state) ||
      (target.kind === 'country' && p.kind === 'country' && p.country === target.country);
    if (here) addLocal(out, c.format);
  }
  return out;
}

/** 线上机会对某个地区的四栏计数（合计 = 计入的线上机会条数）。 */
export interface RegionOnlineCounts {
  no_region_requirement: number;
  includes_region: number;
  excludes_region: number;
  partial_or_unclear: number;
}

/** 计入的线上机会对某个地区的开放情况；unknown 地区返回 null。 */
export function onlineCountsFor(counted: readonly CountedOpportunity[], target: RegionRef): RegionOnlineCounts | null {
  if (target.kind === 'unknown') return null;
  const out: RegionOnlineCounts = { no_region_requirement: 0, includes_region: 0, excludes_region: 0, partial_or_unclear: 0 };
  for (const c of counted) {
    if (c.online_region === null) continue;
    const access = onlineAccessFor(c.online_region, target);
    if (access !== null) out[access] += 1;
  }
  return out;
}

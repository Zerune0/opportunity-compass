/**
 * 盲点报告的测试 fixture（明显虚构：example.com、「Fictional」标题）。为了测「计入 / 不计入」，大多数 fixture 机会
 * 标 is_sample: false（只在测试里用，不是真实机会，也不进目录）。评估日 2026-12-01。
 *
 * normalCatalog()：86 条，全部计入（official、不是示例、没过期；≥ MIN_CATALOG_TOTAL）。前 44 条如下，最后 42 条是
 * 加在加州的线下 research（CA_PADDING），只为让有州代码的线下 + 混合达到 MIN_US_LOCAL_TOTAL（56）。
 *   research        online ×6、in_person CA ×2（另 + CA_PADDING）
 *   internship      in_person CA ×2、NY、TX、美国没写州；hybrid NY            → 没有线上（命中）
 *   hackathon       online ×4、in_person MA
 *   scholarship     online ×5（其中一条截止日 = 评估日，一条没有截止日）
 *   competition     in_person CA ×2、形式未知 ×1（没有线上，形式已知 2 条 < 5） → 不判断
 *   fellowship      形式未知 ×3                                                 → 不判断
 *   summer_program  hybrid TX ×3、hybrid CA、in_person 加拿大（ON）             → 没有线上（命中）
 *   public_service  online ×4（无地区要求）、online 仅限美国、online 仅限 TX
 *   project         online ×3（有线上，不到 5 条也不提）
 *   other           0 条
 *   各州线下 + 混合：CA 49（7 + 42）、TX 4、NY 2、MA 1（很少），其余 52 个为 0；有州代码的线下 + 混合合计 56。
 *   前 44 条里有州代码的线下 + 混合只有 14 条（slice 前 40 条的测试用它测「数据够、地区不判断」）。
 * excludedExtras()：示例、非示例的 user_posted、trusted_aggregator、已过截止日各 1 条（都不计入）。
 */
import type { Opportunity, OpportunityCategory, OpportunityLocation, OrganizerImportRow, Requirement } from '../../types';

export const EVAL_DATE = '2026-12-01';

export function makeOpp(
  id: string,
  category: OpportunityCategory,
  location: OpportunityLocation,
  overrides: Partial<Opportunity> = {},
): Opportunity {
  return {
    id,
    title: `Fictional test opportunity ${id}`,
    organizer: 'Example Org (fictional)',
    category,
    fields: ['computer_science'],
    summary: 'Fictional opportunity for unit tests only.',
    official_url: `https://example.com/${id}`,
    verified_on: EVAL_DATE,
    verified_by: 'test-fixture',
    deadline: '2027-03-01',
    location,
    cost: { fee_usd: 0, requires_travel_expense: false },
    time_commitment: { hours_per_week: 5, total_weeks: 6 },
    required_devices: [],
    requirements: [],
    preparation: [],
    is_sample: false,
    ...overrides,
  };
}

export const ONLINE: OpportunityLocation = { format: 'online', country: null, state: null };
export const inPerson = (country: string | null, state: string | null = null): OpportunityLocation => ({ format: 'in_person', country, state });
export const hybrid = (country: string | null, state: string | null = null): OpportunityLocation => ({ format: 'hybrid', country, state });
export const unknownFormat = (country: string | null = null, state: string | null = null): OpportunityLocation => ({ format: 'unknown', country, state });

export function regionRequirement(countries: string[], states?: string[], hard = true): Requirement {
  return {
    id: 'req-region',
    type: 'region',
    countries,
    ...(states === undefined ? {} : { states }),
    label: 'Region (fictional)',
    hard,
    source_text: 'Fictional region requirement.',
  };
}

export function many(prefix: string, n: number, category: OpportunityCategory, location: OpportunityLocation): Opportunity[] {
  return Array.from({ length: n }, (_, k) => makeOpp(`${prefix}-${k + 1}`, category, location));
}

/** 加在加州的线下 research 条数（让有州代码的线下 + 混合合计正好 56）。 */
export const CA_PADDING = 42;

/** 86 条计入的机会（见文件头）。 */
export function normalCatalog(): Opportunity[] {
  return [
    ...many('research-online', 6, 'research', ONLINE),
    ...many('research-ca', 2, 'research', inPerson('US', 'CA')),
    ...many('internship-ca', 2, 'internship', inPerson('US', 'CA')),
    makeOpp('internship-ny', 'internship', inPerson('US', 'NY')),
    makeOpp('internship-tx', 'internship', inPerson('US', 'TX')),
    makeOpp('internship-us-any-lab', 'internship', inPerson('US', null)),
    makeOpp('internship-ny-hybrid', 'internship', hybrid('US', 'NY')),
    ...many('hackathon-online', 4, 'hackathon', ONLINE),
    makeOpp('hackathon-ma', 'hackathon', inPerson('US', 'MA')),
    ...many('scholarship-online', 3, 'scholarship', ONLINE),
    makeOpp('scholarship-due-today', 'scholarship', ONLINE, { deadline: EVAL_DATE }),
    makeOpp('scholarship-rolling', 'scholarship', ONLINE, { deadline: null }),
    ...many('competition-ca', 2, 'competition', inPerson('US', 'CA')),
    makeOpp('competition-unknown', 'competition', unknownFormat()),
    ...many('fellowship-unknown', 3, 'fellowship', unknownFormat()),
    ...many('summer-tx', 3, 'summer_program', hybrid('US', 'TX')),
    makeOpp('summer-ca-hybrid', 'summer_program', hybrid('US', 'CA')),
    makeOpp('summer-canada', 'summer_program', inPerson('CA', 'ON')),
    ...many('service-online', 4, 'public_service', ONLINE),
    makeOpp('service-us-only', 'public_service', ONLINE, { requirements: [regionRequirement(['US'])] }),
    makeOpp('service-tx-only', 'public_service', ONLINE, { requirements: [regionRequirement(['US'], ['TX'])] }),
    ...many('project-online', 3, 'project', ONLINE),
    ...many('research-ca-padding', CA_PADDING, 'research', inPerson('US', 'CA')),
  ];
}

/** 不计入的四条：示例、非示例的 user_posted、trusted_aggregator、已过截止日。 */
export function excludedExtras(): Opportunity[] {
  return [
    makeOpp('sample-online', 'other', ONLINE, { is_sample: true }),
    makeOpp('posted-online', 'other', ONLINE, { source_tier: 'user_posted', posted_by: 'sample-publisher' }),
    makeOpp('aggregator-ma', 'internship', inPerson('US', 'MA'), { source_tier: 'trusted_aggregator' }),
    makeOpp('expired-ma', 'internship', inPerson('US', 'MA'), { deadline: '2026-11-30' }),
  ];
}

/** n 行名单（只填 country / state，其余为 null）。 */
export function rosterRows(n: number, country: string | null, state: string | null): OrganizerImportRow[] {
  return Array.from({ length: n }, () => ({
    row: 0,
    grade: null,
    age_band: null,
    country,
    state,
    hours_per_week_available: null,
    budget_usd: null,
    transport_level: null,
    devices: null,
    statuses: null,
  }));
}

/** 把若干组名单拼起来，行号从 2 开始连续编。 */
export function roster(...groups: OrganizerImportRow[][]): { imported_on: string; rows: OrganizerImportRow[] } {
  const rows = groups.flat().map((r, k) => ({ ...r, row: k + 2 }));
  return { imported_on: EVAL_DATE, rows };
}

/** 收集一个值里的全部字符串值（不含对象的键）。 */
export function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) allStrings(v, out);
  else if (typeof value === 'object' && value !== null) for (const v of Object.values(value)) allStrings(v, out);
  return out;
}

/** 收集一个值里的全部数字及其所在的键（数组元素沿用数组的键）。 */
export function numericLeaves(value: unknown, key = '', out: [string, number][] = []): [string, number][] {
  if (typeof value === 'number') out.push([key, value]);
  else if (Array.isArray(value)) for (const v of value) numericLeaves(v, key, out);
  else if (typeof value === 'object' && value !== null) for (const [k, v] of Object.entries(value)) numericLeaves(v, k, out);
  return out;
}

/** 深冻结（测试「不修改输入」）。 */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

/**
 * 主办方云端汇总（./summary）：
 * 1. 键的清单（./summary-keys）= 由 lib/joint 的常量和 BARRIER_CELL 重新算出的清单；真实汇总的每个档位都有键，
 *    tallyBarriers 的每个格子 id 都在清单里，每个键的档位就是 tallyBarriers 那一格的档位。
 * 2. 往返：许多导入名单（示例场景的机会、目录里的机会、主办方描述的项目，学生 10–60 名，另有随机名单）上
 *    barrierSummaryFromCloud(buildCloudSummary(s, d)) 与 s 完全相同（也经过一次 JSON 序列化，模拟存进数据库再读回）。
 *    ProtectedBarrierSummary 里没有不能重建的字段（UNREBUILDABLE_FIELDS 为空）。
 * 3. 小名单：学生少于 10 名不保存。
 * 4. isOrganizerCloudSummary 的严格检查：学生的行、多的键、确切的小数目、不认识的格子、档位里的字符串……都不合法。
 * 5. 上限：导入页能给出的最大名单在 ORGANIZER_LIST_MAX 之内（真的建一份 2,000 名学生 × 整个目录的汇总）；
 *    名单和每个档位都取最大值的汇总也能建出来、合法、远小于 ORGANIZER_SUMMARY_MAX_SIZE；summarySize 的量法和边界。
 * 全部是虚构数据。
 */
import { describe, expect, it } from 'vitest';
import { catalogOpportunities } from '../data';
import {
  BARRIER_CELL,
  BARRIER_ROW_ORDER,
  ELIGIBILITY_DETAIL_ORDER,
  MATERIALS_BURDEN_ORDER,
  MISSING_INFO_CATEGORIES,
  NOT_REMOVABLE_REASONS,
  OVERALL_ELIGIBILITY_ORDER,
  PARTICIPATION_FORMAT_ORDER,
  TEAM_REQUIREMENT_ORDER,
  tallyBarriers,
} from '../joint/barrier-report';
import { summarizeImportedBarriers, type ProtectedBarrierSummary } from '../joint/barrier-report-imported';
import { bandCount, type CountBand } from '../joint/bands';
import { buildOrganizerProgram, type OrganizerProgramInput } from '../joint/organizer-program';
import { SCENARIOS } from '../joint/scenarios';
import { lcg } from '../joint/testing/fixtures';
import { PROGRAM_INPUT, READY, THREE_MEASURES, importRows, variedRow, type RosterRow } from '../joint/testing/imported-fixtures';
import { rosterToScenario } from '../organizer-import/convert';
import { MAX_STUDENT_ROWS } from '../organizer-import/import';
import { buildImportedScenario } from '../organizer-import/scenario';
import type { Scenario } from '../types';
import {
  ORGANIZER_LIST_MAX,
  ORGANIZER_SUMMARY_MAX_SIZE,
  barrierSummaryFromCloud,
  buildCloudSummary,
  isCalendarDate,
  isCloudBand,
  isOrganizerCloudSummary,
  summaryProblem,
  summarySize,
  type OrganizerCloudSummary,
} from './summary';
import { ORGANIZER_SUMMARY_KEYS } from './summary-keys';

const EVAL = '2026-12-01';

/**
 * ProtectedBarrierSummary 里不能从云端汇总（格子 + 名单大小）重建的字段。现在没有：small_list 由学生数推出
 * （存下来的名单都不小于 10 名，所以是 false），文字都是固定的，两处重复的格子用同一个键。
 */
const UNREBUILDABLE_FIELDS: readonly string[] = [];

// ───────────────────────────── 名单 ─────────────────────────────

const rowsOf = (n: number, offset = 0): RosterRow[] => Array.from({ length: n }, (_, k) => variedRow(k + offset));

/** 导入的名单 + 示例场景的机会和措施（rosterToScenario，与 lib/joint/imported-reports.test.ts 的写法相同）。 */
function withSampleInputs(rows: RosterRow[], base: Scenario): Scenario {
  return rosterToScenario(importRows(rows), {
    id: 'imported-list',
    title: 'imported-list',
    evaluation_date: base.evaluation_date,
    opportunities: base.opportunities,
    interventions: base.interventions,
    budget_usd: base.budget_usd,
    opportunity_time_slots: base.opportunity_time_slots,
  });
}

/** 导入的名单 + 目录里的一批机会（格式、组队要求、材料各不相同），没有措施。 */
function withCatalog(rows: RosterRow[], count: number, offset = 0): Scenario {
  return rosterToScenario(importRows(rows), {
    id: 'imported-catalog',
    title: 'imported-catalog',
    evaluation_date: EVAL,
    opportunities: catalogOpportunities().slice(offset, offset + count),
    interventions: [],
    budget_usd: 0,
  });
}

function program(input: Partial<OrganizerProgramInput> = {}, n = 1) {
  const r = buildOrganizerProgram({ ...PROGRAM_INPUT, ...input }, n);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r.problems));
  return r.opportunity;
}

/** 主办方描述的项目 + 三项措施（buildImportedScenario）。 */
function withOrganizerInputs(rows: RosterRow[], input: Partial<OrganizerProgramInput> = {}): Scenario {
  const r = buildImportedScenario({ rows: importRows(rows), evaluation_date: EVAL, opportunities: [program(input)], measures: THREE_MEASURES, budget_usd: 5000 });
  if (r.status !== 'ok') throw new Error(JSON.stringify(r));
  return r.scenario;
}

const ONLINE: Partial<OrganizerProgramInput> = { format: 'online', requires_paid_travel: null, city: null, state: null, fee_usd: 0, hours_per_week: 2 };

const SCENARIO_CASES: [string, () => Scenario][] = [
  ...SCENARIOS.flatMap((entry) =>
    [10, 23, 57].map((n): [string, () => Scenario] => [`${entry.id} opportunities, ${n} students`, () => withSampleInputs(rowsOf(n, n), entry.scenario)]),
  ),
  ['12 catalog opportunities, 30 students', () => withCatalog(rowsOf(30), 12)],
  ['20 other catalog opportunities, 11 students', () => withCatalog(rowsOf(11, 5), 20, 12)],
  ['an in-person program with three measures, 10 ready students', () => withOrganizerInputs(Array.from({ length: 10 }, () => READY))],
  ['an in-person program with three measures, 45 varied students', () => withOrganizerInputs(rowsOf(45, 3))],
  ['an online program, 19 varied students', () => withOrganizerInputs(rowsOf(19, 7), ONLINE)],
];

/** 随机名单（固定种子）：学生 10–60 名，机会是目录里随机的一段。 */
function randomScenarios(count: number): [string, Scenario][] {
  const rnd = lcg(20261205);
  const all = catalogOpportunities().length;
  return Array.from({ length: count }, (_, i) => {
    const n = 10 + Math.floor(rnd() * 51);
    const rows = Array.from({ length: n }, () => variedRow(Math.floor(rnd() * 1000)));
    const opps = 1 + Math.floor(rnd() * 6);
    const offset = Math.floor(rnd() * Math.max(1, all - opps));
    return [`random list ${i}: ${n} students, ${opps} opportunities from ${offset}`, withCatalog(rows, opps, offset)];
  });
}

// ───────────────────────────── 工具 ─────────────────────────────

const isBand = (v: unknown): v is CountBand =>
  typeof v === 'object' && v !== null && ['zero', 'fewer_than', 'range'].includes((v as { kind?: unknown }).kind as string);

function bandsIn(value: unknown, out: CountBand[] = []): CountBand[] {
  if (isBand(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => bandsIn(v, out));
  else if (typeof value === 'object' && value !== null) Object.values(value).forEach((v) => bandsIn(v, out));
  return out;
}

function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null) {
    Object.values(v).forEach(deepFreeze);
    Object.freeze(v);
  }
  return v;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function built(s: Scenario): { summary: ProtectedBarrierSummary; cloud: OrganizerCloudSummary } {
  const summary = summarizeImportedBarriers(s);
  const cloud = buildCloudSummary(summary, s.evaluation_date);
  if (cloud === null) throw new Error('buildCloudSummary returned null');
  return { summary, cloud };
}

/**
 * 汇总里每个档位按它的意思应当对应的键（由所在的字段和那一行自己的 status / key / format… 推出，不经过 ./summary 的拼装）。
 * 两处重复的格子：R0_count → summary.reachable_now，summary.not_eligible → eligibility.not_eligible.pairs。
 */
function bandsByMeaning(s: ProtectedBarrierSummary): [string, CountBand][] {
  const out: [string, CountBand][] = [['summary.reachable_now', s.R0_count]];
  for (const r of s.eligibility) {
    for (const col of ['pairs', 'with_unresolved_barrier', 'could_become_reachable', 'not_removable'] as const) out.push([`eligibility.${r.status}.${col}`, r[col]]);
  }
  for (const r of s.eligibility_detail) {
    for (const col of ['not_eligible_pairs', 'unknown_pairs'] as const) out.push([`eligibility_detail.${r.requirement_type}.${col}`, r[col]]);
  }
  for (const r of s.barrier_rows) {
    for (const col of ['affected_pairs', 'removable_by_approved_measure', 'not_removable'] as const) out.push([`barrier.${r.key}.${col}`, r[col]]);
    for (const x of r.not_removable_by_reason) out.push([`barrier.${r.key}.reason.${x.reason}`, x.pairs]);
  }
  for (const r of s.participation.rows) {
    for (const col of ['pairs', 'transport_limited_or_none', 'transport_not_recorded', 'home_internet_not_listed', 'devices_not_recorded'] as const) {
      const b = r[col];
      if (b !== undefined) out.push([`participation.${r.format}.${col}`, b]);
    }
  }
  for (const r of s.other_demands.team_requirement) {
    for (const col of ['pairs', 'eligible_pairs'] as const) out.push([`team_requirement.${r.status}.${col}`, r[col]]);
  }
  for (const r of s.other_demands.materials) {
    for (const col of ['pairs', 'eligible_pairs'] as const) out.push([`materials.${r.band}.${col}`, r[col]]);
  }
  const sm = s.summary;
  out.push(['summary.reachable_now', sm.reachable_now], ['eligibility.not_eligible.pairs', sm.not_eligible], ['summary.reachability_unknown', sm.reachability_unknown]);
  for (const r of sm.reachability_unknown_by_category) out.push([`summary.reachability_unknown_by_category.${r.category}`, r.pairs]);
  out.push(
    ['summary.with_unresolved_barrier', sm.with_unresolved_barrier],
    ['summary.with_barrier_resolved_by_existing_support', sm.with_barrier_resolved_by_existing_support],
    ['summary.could_become_reachable', sm.could_become_reachable],
  );
  return out;
}

/** 由 lib/joint 的常量独立算出的键（不经过 ./summary 的拼装）。 */
function keysFromJoint(): string[] {
  const keys: string[] = [];
  for (const col of ['reachable_now', 'reachability_unknown', 'with_unresolved_barrier', 'with_barrier_resolved_by_existing_support', 'could_become_reachable'] as const) {
    keys.push(BARRIER_CELL.summary(col));
  }
  for (const c of MISSING_INFO_CATEGORIES) keys.push(BARRIER_CELL.missing(c));
  for (const s of OVERALL_ELIGIBILITY_ORDER) {
    for (const col of ['pairs', 'with_unresolved_barrier', 'could_become_reachable', 'not_removable'] as const) keys.push(BARRIER_CELL.eligibility(s, col));
  }
  for (const t of [...ELIGIBILITY_DETAIL_ORDER, 'other' as const]) {
    for (const col of ['not_eligible_pairs', 'unknown_pairs'] as const) keys.push(BARRIER_CELL.detail(t, col));
  }
  for (const k of [...BARRIER_ROW_ORDER, 'other' as const]) {
    for (const col of ['affected_pairs', 'removable_by_approved_measure', 'not_removable'] as const) keys.push(BARRIER_CELL.barrier(k, col));
    for (const r of NOT_REMOVABLE_REASONS) keys.push(BARRIER_CELL.reason(k, r));
  }
  for (const f of PARTICIPATION_FORMAT_ORDER) {
    keys.push(BARRIER_CELL.format(f, 'pairs'));
    if (f === 'in_person' || f === 'hybrid') {
      keys.push(BARRIER_CELL.format(f, 'transport_limited_or_none'), BARRIER_CELL.format(f, 'transport_not_recorded'));
    }
    if (f === 'online' || f === 'hybrid') {
      keys.push(BARRIER_CELL.format(f, 'home_internet_not_listed'), BARRIER_CELL.format(f, 'devices_not_recorded'));
    }
  }
  for (const st of TEAM_REQUIREMENT_ORDER) for (const col of ['pairs', 'eligible_pairs'] as const) keys.push(BARRIER_CELL.team(st, col));
  for (const b of MATERIALS_BURDEN_ORDER) for (const col of ['pairs', 'eligible_pairs'] as const) keys.push(BARRIER_CELL.materials(b, col));
  return keys;
}

// ───────────────────────────── 1. 键 ─────────────────────────────

describe('ORGANIZER_SUMMARY_KEYS', () => {
  it('is sorted (byte order), unique, in the key format, and equals the list rebuilt from the lib/joint constants', () => {
    const keys = [...ORGANIZER_SUMMARY_KEYS];
    expect(keys).toEqual([...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^[a-z0-9_]+(\.[a-z0-9_]+){1,4}$/);
    const fromJoint = keysFromJoint();
    expect(new Set(fromJoint).size).toBe(fromJoint.length);
    expect([...fromJoint].sort()).toEqual(keys);
    expect(keys).toHaveLength(121);
  });

  it('every cell id tallyBarriers produces is a key, and every key holds the band of that tallyBarriers cell', () => {
    const tallyIds = new Set<string>();
    for (const [, make] of SCENARIO_CASES) {
      const s = make();
      const { cells } = tallyBarriers(s);
      for (const id of cells.keys()) tallyIds.add(id);
      const { cloud } = built(s);
      for (const { key, band } of cloud.cells) expect(band, key).toEqual(bandCount(cells.get(key)?.size ?? 0));
    }
    for (const id of tallyIds) expect(ORGANIZER_SUMMARY_KEYS).toContain(id);
  });

  it('every band in a real summary has a key, by what the band means; the key list is exactly those keys; each band is its tallyBarriers cell', () => {
    for (const [name, make] of SCENARIO_CASES) {
      const s = make();
      const summary = summarizeImportedBarriers(s);
      const { cells } = tallyBarriers(s);
      const placed = bandsByMeaning(summary);
      expect(placed, name).toHaveLength(bandsIn(summary).length);
      expect([...new Set(placed.map(([k]) => k))].sort(), name).toEqual(ORGANIZER_SUMMARY_KEYS);
      for (const [key, band] of placed) expect(band, `${name}: ${key}`).toEqual(bandCount(cells.get(key)?.size ?? 0));
    }
  });

  it('123 band positions, 121 keys (R0_count and summary.not_eligible repeat a cell)', () => {
    const { summary, cloud } = built(SCENARIO_CASES[0][1]());
    expect(bandsIn(summary)).toHaveLength(123);
    expect(cloud.cells.map((c) => c.key)).toEqual(ORGANIZER_SUMMARY_KEYS);
    const byKey = new Map(cloud.cells.map((c) => [c.key, c.band]));
    expect(summary.R0_count).toEqual(byKey.get('summary.reachable_now'));
    expect(summary.summary.not_eligible).toEqual(byKey.get('eligibility.not_eligible.pairs'));
  });
});

// ───────────────────────────── 2. 往返 ─────────────────────────────

describe('barrierSummaryFromCloud(buildCloudSummary(s, d)) deep-equals s', () => {
  it('no field of ProtectedBarrierSummary is left out of the round trip', () => {
    expect(UNREBUILDABLE_FIELDS).toEqual([]);
  });

  const cases: [string, () => Scenario][] = [...SCENARIO_CASES, ...randomScenarios(12).map(([name, s]): [string, () => Scenario] => [name, () => s])];

  it.each(cases)('%s', (_, make) => {
    const s = make();
    const { summary, cloud } = built(s);
    expect(summary.student_count).toBeGreaterThanOrEqual(10);
    expect(cloud.evaluation_date).toBe(s.evaluation_date);
    expect(cloud.list).toEqual({ students: s.students.length, opportunities: s.opportunities.length, pairs: summary.pair_count });
    expect(isOrganizerCloudSummary(cloud)).toBe(true);
    expect(barrierSummaryFromCloud(cloud)).toEqual(summary);
    // 存进数据库（jsonb）再读回：同样的结果；读回时格子的顺序不重要。
    const stored = clone(cloud);
    stored.cells.reverse();
    expect(isOrganizerCloudSummary(stored)).toBe(true);
    expect(barrierSummaryFromCloud(stored)).toEqual(summary);
    expect(JSON.stringify(barrierSummaryFromCloud(clone(cloud)))).toBe(JSON.stringify(summary));
  });

  it('the scenarios cover all three band shapes', () => {
    const kinds = new Set<string>();
    for (const [, make] of cases) for (const { band } of built(make()).cloud.cells) kinds.add(band.kind);
    expect([...kinds].sort()).toEqual(['fewer_than', 'range', 'zero']);
  });

  it('a summary with a different band in every cell: every band lands where its key says, and build ∘ rebuild is the identity', () => {
    const { cloud } = built(SCENARIO_CASES[0][1]());
    const bandOf = (i: number): CountBand => ({ kind: 'range', low: 10 * (i + 1), high: 10 * (i + 1) + 9 });
    const distinct: OrganizerCloudSummary = {
      ...cloud,
      list: { students: 2000, opportunities: 500, pairs: 1_000_000 },
      cells: ORGANIZER_SUMMARY_KEYS.map((key, i) => ({ key, band: bandOf(i) })),
    };
    const rebuilt = barrierSummaryFromCloud(distinct);
    expect(rebuilt).not.toBeNull();
    const placed = bandsByMeaning(rebuilt!);
    expect(placed).toHaveLength(123);
    for (const [key, band] of placed) expect(band, key).toEqual(bandOf(ORGANIZER_SUMMARY_KEYS.indexOf(key)));
    expect(buildCloudSummary(rebuilt!, distinct.evaluation_date)).toEqual(distinct);
  });

  it('does not change its input and shares no object with it', () => {
    const { summary } = built(SCENARIO_CASES[1][1]());
    const frozen = deepFreeze(clone(summary));
    const cloud = buildCloudSummary(frozen, EVAL)!;
    expect(cloud).not.toBeNull();
    const before = JSON.stringify(frozen);
    cloud.cells[0].band = { kind: 'zero' };
    cloud.list.students = 99;
    expect(JSON.stringify(frozen)).toBe(before);

    const frozenCloud = deepFreeze(buildCloudSummary(summary, EVAL)!);
    const rebuilt = barrierSummaryFromCloud(frozenCloud)!;
    (rebuilt.summary.reachable_now as { kind: string }).kind = 'zero';
    rebuilt.eligibility[0].pairs = { kind: 'zero' };
    expect(barrierSummaryFromCloud(frozenCloud)).toEqual(summary);
  });
});

// ───────────────────────────── 3. 小名单与不能保存的汇总 ─────────────────────────────

describe('buildCloudSummary refuses what must not be saved', () => {
  it.each([8, 9])('%i students: not saved (null)', (n) => {
    const s = withSampleInputs(rowsOf(n), SCENARIOS[0].scenario);
    const summary = summarizeImportedBarriers(s);
    expect(summary.student_count).toBe(n);
    expect(summary.small_list).toBe(true);
    expect(buildCloudSummary(summary, EVAL)).toBeNull();
  });

  it('10 students: saved', () => {
    const summary = summarizeImportedBarriers(withSampleInputs(rowsOf(10), SCENARIOS[0].scenario));
    expect(summary.small_list).toBe(false);
    expect(buildCloudSummary(summary, EVAL)).not.toBeNull();
  });

  it('a small_list flag that contradicts the student count, sizes out of range, or pairs ≠ students × opportunities: null', () => {
    const { summary } = built(SCENARIO_CASES[0][1]());
    const sized = (students: number, opportunities: number, pairs = students * opportunities) => ({
      ...summary,
      student_count: students,
      opportunity_count: opportunities,
      pair_count: pairs,
    });
    const MAX = ORGANIZER_LIST_MAX;
    expect(buildCloudSummary({ ...summary, small_list: true }, EVAL)).toBeNull();
    expect(buildCloudSummary(sized(9, 3), EVAL)).toBeNull();
    expect(buildCloudSummary(sized(MAX.students + 1, 1), EVAL)).toBeNull();
    expect(buildCloudSummary(sized(10, MAX.opportunities + 1), EVAL)).toBeNull();
    expect(buildCloudSummary(sized(10, 3, 31), EVAL)).toBeNull();
    expect(buildCloudSummary(sized(10, 3, 29), EVAL)).toBeNull();
    expect(buildCloudSummary({ ...summary, pair_count: summary.pair_count + 1 }, EVAL)).toBeNull();
    expect(buildCloudSummary(sized(10, 1.5, 15), EVAL)).toBeNull();
    expect(buildCloudSummary(sized(MAX.students, MAX.opportunities), EVAL)).not.toBeNull();
    expect(MAX.students * MAX.opportunities).toBe(MAX.pairs);
  });

  it('the largest list the import page can produce is inside the caps', () => {
    // 导入页：最多 MAX_STUDENT_ROWS 名学生；机会 = 目录里挑的（这里连示例都算上）+ 主办方自己的一个项目。
    const opportunities = catalogOpportunities({ demo: true }).length + 1;
    expect(MAX_STUDENT_ROWS).toBeLessThanOrEqual(ORGANIZER_LIST_MAX.students);
    expect(opportunities).toBeLessThanOrEqual(ORGANIZER_LIST_MAX.opportunities);
    expect(MAX_STUDENT_ROWS * opportunities).toBeLessThanOrEqual(ORGANIZER_LIST_MAX.pairs);
  });

  it(`a real list of ${MAX_STUDENT_ROWS} students and the whole catalog: built, valid, and well under the size cap`, () => {
    const s = withCatalog(rowsOf(MAX_STUDENT_ROWS), catalogOpportunities().length);
    const { summary, cloud } = built(s);
    expect(cloud.list).toEqual({ students: MAX_STUDENT_ROWS, opportunities: s.opportunities.length, pairs: MAX_STUDENT_ROWS * s.opportunities.length });
    expect(summaryProblem(cloud)).toBeNull();
    expect(barrierSummaryFromCloud(cloud)).toEqual(summary);
    expect(summarySize(cloud)).toBeLessThan(ORGANIZER_SUMMARY_MAX_SIZE / 2);
  }, 60_000);

  it('at the maximum: the largest list and the largest band in every cell is built, valid, and under the size cap', () => {
    const { cloud } = built(SCENARIO_CASES[0][1]());
    const top = ORGANIZER_LIST_MAX.pairs;
    const largest: OrganizerCloudSummary = {
      ...cloud,
      evaluation_date: '2028-12-31',
      list: { ...ORGANIZER_LIST_MAX },
      cells: ORGANIZER_SUMMARY_KEYS.map((key) => ({ key, band: { kind: 'range', low: top, high: top + 9 } })),
    };
    const rebuilt = barrierSummaryFromCloud(largest);
    expect(rebuilt).not.toBeNull();
    expect(buildCloudSummary(rebuilt!, largest.evaluation_date)).toEqual(largest);
    expect(summaryProblem(largest)).toBeNull();
    // 合法的汇总最大也只有约 14 KB：大小上限只挡超大的输入，碰不到合法的汇总。
    expect(summarySize(largest)).toBeGreaterThan(13_000);
    expect(summarySize(largest)).toBeLessThan(ORGANIZER_SUMMARY_MAX_SIZE / 2);
  });

  it.each(['2026-02-30', '2026-13-01', '2026-1-1', ' 2026-12-01', '2026-12-01T00:00:00Z', '', null, 20261201])(
    'evaluation date %j: null',
    (date) => {
      const { summary } = built(SCENARIO_CASES[0][1]());
      expect(buildCloudSummary(summary, date as string)).toBeNull();
    },
  );

  it('a summary whose shape or fixed text differs from what lib/joint generates: null', () => {
    const { summary } = built(SCENARIO_CASES[0][1]());
    const variants: [string, (s: ProtectedBarrierSummary) => void][] = [
      ['a changed label', (s) => void ((s.eligibility[0] as { label: string }).label = 'Eligible (edited)')],
      ['an extra note', (s) => void ((s as unknown as Record<string, unknown>).organizer_note = 'Lincoln High, room 12')],
      ['a missing row', (s) => void s.barrier_rows.pop()],
      ['an extra row', (s) => void s.eligibility_detail.push({ ...s.eligibility_detail[0] })],
      ['an exact count in a cell', (s) => void ((s.barrier_rows[0] as unknown as Record<string, unknown>).affected_pairs = 3)],
      ['an exact band', (s) => void ((s.summary as unknown as Record<string, unknown>).reachable_now = { kind: 'exact', n: 4 })],
      ['a range of width 1', (s) => void ((s.summary as unknown as Record<string, unknown>).reachable_now = { kind: 'range', low: 3, high: 3 })],
      ['R0_count differs from summary.reachable_now', (s) => void (s.R0_count = s.R0_count.kind === 'zero' ? { kind: 'fewer_than', limit: 10 } : { kind: 'zero' })],
      ['summary.not_eligible differs from the eligibility row', (s) => void (s.summary.not_eligible = s.summary.not_eligible.kind === 'zero' ? { kind: 'fewer_than', limit: 10 } : { kind: 'zero' })],
      ['a transport column on the online row', (s) => void (s.participation.rows[0].transport_not_recorded = { kind: 'zero' })],
      ['the sample caveat kept', (s) => void (s as { caveats: string[] }).caveats.unshift('Sample data. Not a measure of real need.')],
      ['origin sample', (s) => void ((s as { origin: string }).origin = 'sample')],
    ];
    for (const [name, change] of variants) {
      const s = clone(summary);
      change(s);
      expect(buildCloudSummary(s, EVAL), name).toBeNull();
    }
    expect(buildCloudSummary(null as unknown as ProtectedBarrierSummary, EVAL)).toBeNull();
    expect(buildCloudSummary('summary' as unknown as ProtectedBarrierSummary, EVAL)).toBeNull();
  });
});

// ───────────────────────────── 4. 严格检查 ─────────────────────────────

describe('isOrganizerCloudSummary / summaryProblem', () => {
  const base = () => clone(built(SCENARIO_CASES[0][1]()).cloud);
  type Loose = Record<string, unknown> & { list: Record<string, unknown>; cells: Record<string, unknown>[] };
  const variant = (change: (v: Loose) => void): unknown => {
    const v = base() as unknown as Loose;
    change(v);
    return v;
  };

  const NOT_SUMMARY: [string, unknown][] = [
    ['null', null],
    ['an array', []],
    ['a string', 'summary'],
    ['student rows instead of cells', variant((v) => void (v.cells = [{ row: 2, grade: '10', state: 'CA', devices: 'none' }]))],
    ['student rows next to the cells', variant((v) => void (v.rows = [{ row: 2, grade: '10' }]))],
    ['an extra top-level key (a label)', variant((v) => void (v.title = 'Spring cohort'))],
    ['a missing top-level key', variant((v) => void delete v.band_width)],
    ['schema_version 2', variant((v) => void (v.schema_version = 2))],
    ['schema_version "1"', variant((v) => void (v.schema_version = '1'))],
    ['another kind', variant((v) => void (v.kind = 'barrier_summary'))],
    ['band_width 5', variant((v) => void (v.band_width = 5))],
    ['band_width "10"', variant((v) => void (v.band_width = '10'))],
    ['evaluation_date not a date', variant((v) => void (v.evaluation_date = '2026-02-30'))],
    ['evaluation_date with time', variant((v) => void (v.evaluation_date = '2026-12-01T00:00:00Z'))],
    ['evaluation_date null', variant((v) => void (v.evaluation_date = null))],
    ['list with an extra key', variant((v) => void (v.list.schools = 3))],
    ['list without pairs', variant((v) => void delete v.list.pairs)],
    ['list students negative', variant((v) => void (v.list.students = -1))],
    ['list students fractional', variant((v) => void (v.list.students = 10.5))],
    ['list students a string', variant((v) => void (v.list.students = '20'))],
    ['list pairs one more than students × opportunities', variant((v) => void (v.list.pairs = Number(v.list.pairs) + 1))],
    ['list pairs one less than students × opportunities', variant((v) => void (v.list.pairs = Number(v.list.pairs) - 1))],
    ['list students above the cap', variant((v) => void (v.list = { students: ORGANIZER_LIST_MAX.students + 1, opportunities: 1, pairs: ORGANIZER_LIST_MAX.students + 1 }))],
    ['list opportunities above the cap', variant((v) => void (v.list = { students: 10, opportunities: ORGANIZER_LIST_MAX.opportunities + 1, pairs: 10 * (ORGANIZER_LIST_MAX.opportunities + 1) }))],
    ['larger than the size cap (an extra key)', variant((v) => void (v.padding = 'x'.repeat(ORGANIZER_SUMMARY_MAX_SIZE)))],
    ['larger than the size cap (a long date)', variant((v) => void (v.evaluation_date = `2026-12-01${' '.repeat(ORGANIZER_SUMMARY_MAX_SIZE)}`))],
    ['list an array', variant((v) => void (v.list = [10, 1, 10] as unknown as Record<string, unknown>))],
    ['cells not an array', variant((v) => void (v.cells = {} as unknown as Record<string, unknown>[]))],
    ['no cells', variant((v) => void (v.cells = []))],
    ['a cell missing', variant((v) => void v.cells.pop())],
    ['a cell repeated', variant((v) => void v.cells.push(v.cells[0]))],
    ['a cell repeated in place of another', variant((v) => void (v.cells[1] = v.cells[0]))],
    ['an unknown cell key', variant((v) => void (v.cells[0].key = 'summary.students_named'))],
    ['a cell key in another case', variant((v) => void (v.cells[0].key = String(v.cells[0].key).toUpperCase()))],
    ['a cell key that is a number', variant((v) => void (v.cells[0].key = 7))],
    ['a cell with a label', variant((v) => void (v.cells[0].label = 'Cost'))],
    ['a cell without a band', variant((v) => void delete v.cells[0].band)],
    ['an exact small count {range 3–3}', variant((v) => void (v.cells[0].band = { kind: 'range', low: 3, high: 3 }))],
    ['an exact count {exact 4}', variant((v) => void (v.cells[0].band = { kind: 'exact', n: 4 }))],
    ['a bare number', variant((v) => void (v.cells[0].band = 4))],
    ['a string band', variant((v) => void (v.cells[0].band = 'fewer than 10'))],
    ['zero with a count', variant((v) => void (v.cells[0].band = { kind: 'zero', n: 0 }))],
    ['fewer_than 9', variant((v) => void (v.cells[0].band = { kind: 'fewer_than', limit: 9 }))],
    ['fewer_than "10"', variant((v) => void (v.cells[0].band = { kind: 'fewer_than', limit: '10' }))],
    ['fewer_than without limit', variant((v) => void (v.cells[0].band = { kind: 'fewer_than' }))],
    ['range 0–9', variant((v) => void (v.cells[0].band = { kind: 'range', low: 0, high: 9 }))],
    ['range 15–24', variant((v) => void (v.cells[0].band = { kind: 'range', low: 15, high: 24 }))],
    ['range 10–20', variant((v) => void (v.cells[0].band = { kind: 'range', low: 10, high: 20 }))],
    ['range with string bounds', variant((v) => void (v.cells[0].band = { kind: 'range', low: '10', high: '19' }))],
    ['range with an extra key', variant((v) => void (v.cells[0].band = { kind: 'range', low: 10, high: 19, n: 12 }))],
    ['range above the pairs cap', variant((v) => void (v.cells[0].band = { kind: 'range', low: ORGANIZER_LIST_MAX.pairs + 10, high: ORGANIZER_LIST_MAX.pairs + 19 }))],
    ['a huge range whose +9 is lost in floating point', variant((v) => void (v.cells[0].band = { kind: 'range', low: 1e21, high: 1e21 }))],
    ['kind in another case', variant((v) => void (v.cells[0].band = { kind: 'Zero' }))],
    ['a band null', variant((v) => void (v.cells[0].band = null))],
  ];

  it.each(NOT_SUMMARY)('%s → not_summary', (_, v) => {
    expect(isOrganizerCloudSummary(v)).toBe(false);
    expect(summaryProblem(v)).toBe('not_summary');
  });

  it.each([0, 9])('a list of %i students (otherwise well formed) → list_too_small', (n) => {
    const v = variant((x) => void (x.list = { students: n, opportunities: 3, pairs: 3 * n }));
    expect(isOrganizerCloudSummary(v)).toBe(false);
    expect(summaryProblem(v)).toBe('list_too_small');
  });

  it('accepted: the built summary, any cell order, the largest sizes and bands, 10 students, 0 opportunities and pairs', () => {
    const top = ORGANIZER_LIST_MAX.pairs;
    const ok: unknown[] = [
      base(),
      variant((v) => void v.cells.reverse()),
      variant((v) => void (v.list = { ...ORGANIZER_LIST_MAX })),
      variant((v) => void (v.list = { students: ORGANIZER_LIST_MAX.students, opportunities: 1, pairs: ORGANIZER_LIST_MAX.students })),
      variant((v) => void (v.cells[0].band = { kind: 'range', low: top, high: top + 9 })),
      variant((v) => void (v.list = { students: 10, opportunities: 0, pairs: 0 })),
      variant((v) => void (v.evaluation_date = '2028-02-29')),
    ];
    for (const v of ok) {
      expect(isOrganizerCloudSummary(v)).toBe(true);
      expect(summaryProblem(v)).toBeNull();
    }
  });

  it('isCloudBand and isCalendarDate', () => {
    expect([{ kind: 'zero' }, { kind: 'fewer_than', limit: 10 }, { kind: 'range', low: 10, high: 19 }, { kind: 'range', low: 990, high: 999 }].every(isCloudBand)).toBe(true);
    expect([{ kind: 'range', low: 20, high: 19 }, { kind: 'range', low: -10, high: -1 }, { kind: 'range', low: 10.0000001, high: 19.0000001 }, undefined].some(isCloudBand)).toBe(false);
    expect(['2026-12-01', '2024-02-29', '0001-01-01'].every(isCalendarDate)).toBe(true);
    expect(['2025-02-29', '2026-04-31', '2026-00-10', '2026-12-1', '26-12-01', 'x'].some(isCalendarDate)).toBe(false);
  });

  it('barrierSummaryFromCloud: anything that is not a valid cloud summary gives null', () => {
    for (const [, v] of NOT_SUMMARY) expect(barrierSummaryFromCloud(v as OrganizerCloudSummary)).toBeNull();
    expect(barrierSummaryFromCloud(variant((v) => void (v.list = { students: 9, opportunities: 3, pairs: 27 })) as OrganizerCloudSummary)).toBeNull();
  });

  it('the size is measured on what would be sent (JSON.stringify): own keys that look right do not help when the JSON is huge', () => {
    const v = base();
    expect(summaryProblem(v)).toBeNull();
    // toJSON 放在原型上：自己的键和值都对，JSON.stringify 发出去的却是 4 万个字符。
    const sneaky = Object.assign(Object.create({ toJSON: () => 'x'.repeat(40_000) }) as object, v);
    expect(Object.keys(sneaky).sort()).toEqual(Object.keys(v).sort());
    expect(summarySize(sneaky)).toBeGreaterThan(ORGANIZER_SUMMARY_MAX_SIZE);
    expect(summaryProblem(sneaky)).toBe('not_summary');
  });
});

describe('summarySize: the bytes of the jsonb text the database measures', () => {
  it('is the UTF-8 bytes of JSON.stringify plus one space after each colon and comma', () => {
    expect(summarySize({})).toBe(2);
    expect(summarySize({ a: 1, b: [1, 2] })).toBe('{"a": 1, "b": [1, 2]}'.length);
    expect(summarySize({ k: 'é' })).toBe('{"k": "é"}'.length + 1);
    expect(summarySize({ k: '\u{1F600}' })).toBe('{"k": ""}'.length + 4);
  });

  it('the boundary: 32,768 is the largest size summaryProblem lets through to the other checks', () => {
    const pad = (n: number) => ({ pad: 'x'.repeat(n) });
    // {"pad": "x…x"} = 11 + n 字节。
    expect(summarySize(pad(ORGANIZER_SUMMARY_MAX_SIZE - 11))).toBe(ORGANIZER_SUMMARY_MAX_SIZE);
    expect(summarySize(pad(ORGANIZER_SUMMARY_MAX_SIZE - 10))).toBe(ORGANIZER_SUMMARY_MAX_SIZE + 1);
    expect(ORGANIZER_SUMMARY_MAX_SIZE).toBe(32_768);
  });

  it('values that are not JSON measure as Infinity (and are not summaries)', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const v of [cyclic, undefined, () => 1, BigInt(10)]) {
      expect(summarySize(v)).toBe(Number.POSITIVE_INFINITY);
      expect(summaryProblem(v)).toBe('not_summary');
    }
  });
});

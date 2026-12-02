/**
 * 盲点报告：空数据、样本不足、正常三种情况；名单对照与小组保护；每条发现都有依据；输出里只有代码和参数。
 */
import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../data';
import { MIN_GROUP_SIZE } from '../joint/small-cells';
import {
  BASIS_CODES,
  FEW_LOCAL_MAX,
  FINDING_CODES,
  MIN_CATALOG_TOTAL,
  MIN_CATEGORY_KNOWN_FORMAT,
  NOT_CONCLUDED_CODES,
  REGION_KINDS,
  ROSTER_REGION_STATUSES,
  US_REGION_CODES,
  buildBlindSpotReport,
  type BlindSpotReport,
  type Finding,
} from './index';
import { EVAL_DATE, allStrings, deepFreeze, excludedExtras, normalCatalog, roster, rosterRows } from './testing/fixtures';

/** 输出里的每个字符串都是代码、ISO 代码或日期：没有空白，只有字母、数字、下划线、连字符、冒号。 */
function expectOnlyCodes(report: BlindSpotReport): void {
  for (const s of allStrings(report)) expect(s, s).toMatch(/^[A-Za-z0-9_:-]+$/);
}

function expectEveryFindingHasBasis(report: BlindSpotReport): void {
  for (const f of report.findings) {
    expect(f.basis.length, f.code).toBeGreaterThan(0);
    const codes = f.basis.map((b) => b.code);
    // 每条发现都带：目录条数（含门槛）、评估日、排除了多少条。
    expect(codes, f.code).toEqual(expect.arrayContaining(['catalog_counted', 'evaluation_date', 'catalog_excluded']));
    for (const b of f.basis) expect(BASIS_CODES).toContain(b.code);
  }
}

const findingCodes = (r: BlindSpotReport) => r.findings.map((f) => f.code);
const find = <C extends Finding['code']>(r: BlindSpotReport, code: C) => r.findings.filter((f): f is Extract<Finding, { code: C }> => f.code === code);

describe('代码清单', () => {
  it('各清单不重复、非空', () => {
    for (const list of [FINDING_CODES, BASIS_CODES, NOT_CONCLUDED_CODES, ROSTER_REGION_STATUSES, REGION_KINDS]) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
    }
  });
});

describe('空数据', () => {
  it('0 条机会：数据不足，没有发现，计数照常（全是 0）', () => {
    const r = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE });
    expect(r.catalog.status).toBe('insufficient');
    expect(r.catalog.counted).toBe(0);
    expect(r.findings).toEqual([]);
    expect(r.not_concluded).toEqual([{ code: 'catalog_too_small', params: { counted: 0, min_total: MIN_CATALOG_TOTAL } }]);
    expect(r.roster).toBeNull();
    expect(r.catalog.regions.us_states).toHaveLength(US_REGION_CODES.length);
    expect(r.thresholds).toEqual({
      min_catalog_total: MIN_CATALOG_TOTAL,
      min_category_known_format: MIN_CATEGORY_KNOWN_FORMAT,
      few_local_max: FEW_LOCAL_MAX,
      min_group_size: MIN_GROUP_SIZE,
    });
    expectOnlyCodes(r);
  });

  it('0 条机会 + 不少于 10 人的名单：名单分布照常（受保护），地区状态是「目录数据不足」，没有发现', () => {
    const r = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE, roster: roster(rosterRows(12, 'US', 'MA')) });
    expect(r.findings).toEqual([]);
    expect(r.roster).toEqual({
      status: 'ok',
      student_count: 12,
      min_group_size: MIN_GROUP_SIZE,
      regions: [
        {
          region: { kind: 'us_state', state: 'MA' },
          students: { kind: 'exact', count: 12 },
          catalog_local: { in_person: 0, hybrid: 0, format_unknown: 0 },
          catalog_online: { no_region_requirement: 0, includes_region: 0, excludes_region: 0, partial_or_unclear: 0 },
          status: 'catalog_insufficient',
        },
      ],
    });
    expectOnlyCodes(r);
  });
});

describe('样本不足', () => {
  it('39 条（少于 40）：没有任何发现，状态是数据不足，计数仍在', () => {
    const opportunities = normalCatalog().slice(0, MIN_CATALOG_TOTAL - 1);
    const r = buildBlindSpotReport({ opportunities: [...opportunities, ...excludedExtras()], evaluation_date: EVAL_DATE });
    expect(r.catalog.status).toBe('insufficient');
    expect(r.catalog.counted).toBe(39);
    expect(r.catalog.excluded).toEqual({ expired: 1, sample: 1, unverified_source: 1 });
    expect(Object.values(r.catalog.by_format).reduce((s, n) => s + n, 0)).toBe(39);
    expect(r.catalog.by_category.reduce((s, row) => s + row.total, 0)).toBe(39);
    expect(r.findings).toEqual([]);
    // 只有「目录太小」一条：不判断类别（不出 category_too_small），也不出地区汇总。
    expect(r.not_concluded).toEqual([{ code: 'catalog_too_small', params: { counted: 39, min_total: MIN_CATALOG_TOTAL } }]);
    expectOnlyCodes(r);
  });

  it('示例、用户发布、过期的机会不能凑数：40 条里有 3 条不计入 → 仍然数据不足', () => {
    const opportunities = [...normalCatalog().slice(0, 37), ...excludedExtras()];
    expect(opportunities).toHaveLength(40);
    const r = buildBlindSpotReport({ opportunities, evaluation_date: EVAL_DATE });
    expect(r.catalog.counted).toBe(37);
    expect(r.catalog.status).toBe('insufficient');
    expect(r.findings).toEqual([]);
  });

  it('恰好 40 条：数据够', () => {
    const r = buildBlindSpotReport({ opportunities: normalCatalog().slice(0, MIN_CATALOG_TOTAL), evaluation_date: EVAL_DATE });
    expect(r.catalog.status).toBe('ok');
    expect(r.not_concluded.some((n) => n.code === 'catalog_too_small')).toBe(false);
  });

  it('评估日往后挪，截止日已过的机会退出分布：同一份目录可以从「够」变成「不足」', () => {
    const late = normalCatalog().map((o) => (o.deadline === null ? o : { ...o, deadline: '2026-12-01' }));
    expect(buildBlindSpotReport({ opportunities: late, evaluation_date: '2026-12-01' }).catalog.status).toBe('ok');
    const r = buildBlindSpotReport({ opportunities: late, evaluation_date: '2026-12-02' });
    expect(r.catalog.counted).toBe(1); // 只剩没有截止日的那一条
    expect(r.catalog.excluded.expired).toBe(42);
    expect(r.catalog.status).toBe('insufficient');
    expect(r.findings).toEqual([]);
  });
});

describe('正常（没有名单）', () => {
  const r = buildBlindSpotReport({ opportunities: [...normalCatalog(), ...excludedExtras()], evaluation_date: EVAL_DATE });

  it('发现：两个没有线上形式的类别 + 一条美国各州的汇总（不逐州出发现）', () => {
    expect(r.catalog.status).toBe('ok');
    expect(findingCodes(r)).toEqual(['category_without_online', 'category_without_online', 'us_states_few_local']);
    expect(find(r, 'category_without_online').map((f) => f.params)).toEqual([
      { category: 'internship', total: 6, in_person: 5, hybrid: 1, unknown: 0, min_known_format: MIN_CATEGORY_KNOWN_FORMAT },
      { category: 'summer_program', total: 4, in_person: 1, hybrid: 3, unknown: 0, min_known_format: MIN_CATEGORY_KNOWN_FORMAT },
    ]);
  });

  it('不命中：有线上机会的类别不出发现；0 条的类别不提', () => {
    const flagged = find(r, 'category_without_online').map((f) => f.params.category);
    for (const c of ['research', 'hackathon', 'scholarship', 'public_service', 'project', 'other'] as const) expect(flagged).not.toContain(c);
    expect(JSON.stringify(r.not_concluded)).not.toContain('"other"');
  });

  it('形式已知的条数不到门槛的类别不判断（即使没有线上）：competition 2 条已知 + 1 条未知，fellowship 全部未知', () => {
    expect(r.not_concluded).toEqual([
      { code: 'category_too_small', params: { category: 'competition', total: 3, known_format: 2, min_known_format: 3 } },
      { code: 'category_too_small', params: { category: 'fellowship', total: 3, known_format: 0, min_known_format: 3 } },
    ]);
  });

  it('美国各州汇总：MA 只有 1 条（很少），CA / TX / NY 不命中，其余 52 个为 0；依据里有州不明、地点不明、线上、门槛', () => {
    const [f] = find(r, 'us_states_few_local');
    expect(f.params.considered).toBe(56);
    expect(f.params.few).toEqual(['MA']);
    expect(f.params.few_max).toBe(FEW_LOCAL_MAX);
    expect(f.params.none).toHaveLength(52);
    for (const s of ['CA', 'TX', 'NY', 'MA']) expect(f.params.none).not.toContain(s);
    expect(f.params.none).toEqual(US_REGION_CODES.filter((s) => !['CA', 'TX', 'NY', 'MA'].includes(s)));
    expect(f.basis).toEqual([
      { code: 'catalog_counted', params: { counted: 43, official: 42, trusted_aggregator: 1, min_total: 40 } },
      { code: 'evaluation_date', params: { date: EVAL_DATE } },
      { code: 'catalog_excluded', params: { input_total: 46, expired: 1, sample: 1, unverified_source: 1 } },
      { code: 'us_state_local_summary', params: { considered: 56, with_none: 52, with_few: 1, with_more: 3 } },
      { code: 'us_state_unknown_local', params: { in_person: 1, hybrid: 0, format_unknown: 0 } },
      { code: 'online_region_requirements', params: { no_region_requirement: 22, region_limited: 2, region_unclear: 0 } },
      { code: 'location_unknown_local', params: { in_person: 0, hybrid: 0, format_unknown: 4 } },
      { code: 'few_local_max', params: { max: FEW_LOCAL_MAX } },
    ]);
  });

  it('类别发现的依据：该类别的形式计数与门槛', () => {
    const [internship] = find(r, 'category_without_online');
    expect(internship.basis.slice(3)).toEqual([
      { code: 'category_formats', params: { category: 'internship', total: 6, online: 0, in_person: 5, hybrid: 1, unknown: 0 } },
      { code: 'category_min_known_format', params: { min: MIN_CATEGORY_KNOWN_FORMAT } },
    ]);
  });

  it('每条发现都有非空依据；输出里没有英文句子；没有名单时 roster 为 null', () => {
    expectEveryFindingHasBasis(r);
    expectOnlyCodes(r);
    expect(r.roster).toBeNull();
  });

  it('不修改输入，同输入同输出', () => {
    const input = deepFreeze({ opportunities: [...normalCatalog(), ...excludedExtras()], evaluation_date: EVAL_DATE, roster: null });
    expect(buildBlindSpotReport(input)).toEqual(buildBlindSpotReport(input));
  });

  it('评估日不合法时抛错', () => {
    expect(() => buildBlindSpotReport({ opportunities: normalCatalog(), evaluation_date: 'today' })).toThrow();
  });
});

describe('名单对照', () => {
  const catalog = normalCatalog();

  it('名单不到 10 人：不做任何地区对照，状态是数据不足；全国汇总照常（只描述目录）', () => {
    const r = buildBlindSpotReport({ opportunities: catalog, evaluation_date: EVAL_DATE, roster: roster(rosterRows(8, 'US', 'MA')) });
    expect(r.roster).toEqual({ status: 'insufficient', student_count: 8, min_group_size: MIN_GROUP_SIZE, regions: [] });
    expect(r.not_concluded).toContainEqual({ code: 'roster_too_small', params: { student_count: 8, min_group_size: MIN_GROUP_SIZE } });
    expect(findingCodes(r)).toEqual(['category_without_online', 'category_without_online', 'us_states_few_local']);
    expectOnlyCodes(r);
  });

  it('全国汇总与名单无关：有没有名单、名单是什么，这一条都一模一样', () => {
    const summary = (list: Parameters<typeof buildBlindSpotReport>[0]['roster']) =>
      find(buildBlindSpotReport({ opportunities: catalog, evaluation_date: EVAL_DATE, roster: list }), 'us_states_few_local');
    const without = summary(null);
    expect(without).toHaveLength(1);
    expect(summary(undefined)).toEqual(without);
    expect(summary({ rows: [] })).toEqual(without);
    expect(summary(roster(rosterRows(8, 'US', 'MA')))).toEqual(without);
    expect(summary(roster(rosterRows(15, 'US', 'CA'), rosterRows(12, 'US', 'MA'), rosterRows(3, 'US', 'WY')))).toEqual(without);
  });

  it('空名单：0 人，数据不足', () => {
    const r = buildBlindSpotReport({ opportunities: catalog, evaluation_date: EVAL_DATE, roster: { rows: [] } });
    expect(r.roster).toMatchObject({ status: 'insufficient', student_count: 0, regions: [] });
  });

  describe('CA 15、MA 12、WY 3、加拿大 11、地区不明 2', () => {
    const list = roster(
      rosterRows(15, 'US', 'CA'),
      rosterRows(12, 'US', 'MA'),
      rosterRows(3, 'US', 'WY'),
      rosterRows(11, 'CA', 'ON'),
      rosterRows(2, 'US', null),
    );
    const r = buildBlindSpotReport({ opportunities: catalog, evaluation_date: EVAL_DATE, roster: list });
    const rows = r.roster!.regions;

    it('全国汇总之外，再对人数显示、不少于 10 的地区逐个判断：MA 命中，CA 不命中', () => {
      expect(findingCodes(r)).toEqual(['category_without_online', 'category_without_online', 'us_states_few_local', 'roster_region_few_local']);
      const [ma] = find(r, 'roster_region_few_local');
      expect(ma.params).toEqual({ region: { kind: 'us_state', state: 'MA' }, students: 12, in_person: 1, hybrid: 0, few_max: FEW_LOCAL_MAX });
      expect(rows.map((x) => [x.region, x.status])).toEqual([
        [{ kind: 'us_state', state: 'CA' }, 'not_flagged'],
        [{ kind: 'us_state', state: 'MA' }, 'flagged'],
        [{ kind: 'us_state', state: 'WY' }, 'count_hidden'],
        [{ kind: 'country', country: 'CA' }, 'count_hidden'],
        [{ kind: 'unknown' }, 'region_unknown'],
      ]);
      expect(rows[0].catalog_local).toEqual({ in_person: 6, hybrid: 1, format_unknown: 0 });
    });

    it('命中的依据：学生人数（确切、≥10）与名单总人数、这里的线下机会、州不明的线下机会、线上机会对这里的开放情况、门槛', () => {
      const [ma] = find(r, 'roster_region_few_local');
      const region = { kind: 'us_state', state: 'MA' };
      expect(ma.basis.slice(3)).toEqual([
        { code: 'roster_region_students', params: { region, students: 12, roster_total: 43, min_group_size: MIN_GROUP_SIZE } },
        { code: 'region_local', params: { region, in_person: 1, hybrid: 0, format_unknown: 0 } },
        { code: 'us_state_unknown_local', params: { in_person: 1, hybrid: 0, format_unknown: 0 } },
        // 22 条没有地区要求；「仅限美国」包含 MA；「仅限 TX」不包含。
        { code: 'region_online', params: { region, no_region_requirement: 22, includes_region: 1, excludes_region: 1, partial_or_unclear: 0 } },
        { code: 'location_unknown_local', params: { in_person: 0, hybrid: 0, format_unknown: 4 } },
        { code: 'few_local_max', params: { max: FEW_LOCAL_MAX } },
      ]);
      expectEveryFindingHasBasis(r);
    });

    it('小地区不给数字、不下判断；加拿大 11 人但被互补抑制，同样不判断（只说「人数不显示」）', () => {
      expect(rows[2].students).toEqual({ kind: 'suppressed' });
      expect(rows[3].students).toEqual({ kind: 'suppressed' });
      expect(r.not_concluded.filter((n) => n.code.startsWith('roster_'))).toEqual([
        { code: 'roster_region_count_hidden', params: { region: { kind: 'us_state', state: 'WY' }, min_group_size: MIN_GROUP_SIZE } },
        { code: 'roster_region_count_hidden', params: { region: { kind: 'country', country: 'CA' }, min_group_size: MIN_GROUP_SIZE } },
        { code: 'roster_region_unknown', params: { students: { kind: 'suppressed' } } },
      ]);
      const judged = find(r, 'roster_region_few_local').map((f) => f.params.region);
      expect(judged).not.toContainEqual({ kind: 'us_state', state: 'WY' });
      expect(judged).not.toContainEqual({ kind: 'country', country: 'CA' });
    });

    it('从输出 JSON 里算不出 WY 的人数：不显示的地区合计不少于 10、且至少两个；输出里没有 3 这个人数', () => {
      const json = JSON.parse(JSON.stringify(r)) as BlindSpotReport;
      const regions = json.roster!.regions;
      const shown = regions.reduce((s, x) => s + (x.students.kind === 'exact' ? x.students.count : 0), 0);
      const hidden = regions.filter((x) => x.students.kind === 'suppressed');
      expect(json.roster!.student_count - shown).toBe(16);
      expect(json.roster!.student_count - shown).toBeGreaterThanOrEqual(MIN_GROUP_SIZE);
      expect(hidden.length).toBeGreaterThanOrEqual(2);
      // 不显示的格子里没有任何数字；发现与不下结论里也不出现它们的人数。
      for (const x of hidden) expect(Object.keys(x.students)).toEqual(['kind']);
      const text = JSON.stringify(json.roster) + JSON.stringify(json.findings) + JSON.stringify(json.not_concluded);
      expect(text).not.toMatch(/"(count|students)":(3|2|5|11|14|16)\b/);
    });

    it('输出里没有英文句子；名单里的自由文字不出现', () => {
      expectOnlyCodes(r);
      expect(JSON.stringify(r)).not.toContain('"ON"');
    });
  });

  it('非美国学生只按国家：加拿大 10 人显示时照常判断（目录里加拿大只有 1 条线下 → 命中）', () => {
    const r = buildBlindSpotReport({
      opportunities: catalog,
      evaluation_date: EVAL_DATE,
      roster: roster(rosterRows(4, 'CA', 'Ontario'), rosterRows(6, 'CA', 'BC'), rosterRows(10, 'US', 'TX')),
    });
    expect(r.roster!.regions.map((x) => [x.region, x.students, x.status])).toEqual([
      [{ kind: 'us_state', state: 'TX' }, { kind: 'exact', count: 10 }, 'not_flagged'],
      [{ kind: 'country', country: 'CA' }, { kind: 'exact', count: 10 }, 'flagged'],
    ]);
    const [canada] = find(r, 'roster_region_few_local');
    expect(canada.params).toEqual({ region: { kind: 'country', country: 'CA' }, students: 10, in_person: 1, hybrid: 0, few_max: FEW_LOCAL_MAX });
    // 国家级地区不带「美国州不明」那条依据；线上：22 条无地区要求，仅限美国 / 仅限 TX 都不包含加拿大。
    expect(canada.basis.map((b) => b.code)).not.toContain('us_state_unknown_local');
    expect(canada.basis).toContainEqual({
      code: 'region_online',
      params: { region: { kind: 'country', country: 'CA' }, no_region_requirement: 22, includes_region: 0, excludes_region: 2, partial_or_unclear: 0 },
    });
    expect(JSON.stringify(r)).not.toContain('Ontario');
    expect(JSON.stringify(r)).not.toContain('"BC"');
    expectOnlyCodes(r);
  });

  it('地区不明的学生不少于 10 人时显示人数，但不判断', () => {
    const r = buildBlindSpotReport({
      opportunities: catalog,
      evaluation_date: EVAL_DATE,
      roster: roster(rosterRows(10, null, null), rosterRows(10, 'US', 'MA')),
    });
    expect(r.roster!.regions.map((x) => [x.region, x.students, x.status, x.catalog_local])).toEqual([
      [{ kind: 'us_state', state: 'MA' }, { kind: 'exact', count: 10 }, 'flagged', { in_person: 1, hybrid: 0, format_unknown: 0 }],
      [{ kind: 'unknown' }, { kind: 'exact', count: 10 }, 'region_unknown', null],
    ]);
    expect(r.not_concluded).toContainEqual({ code: 'roster_region_unknown', params: { students: { kind: 'exact', count: 10 } } });
  });
});

describe('真实目录 data/opportunities.json', () => {
  it('跑一遍：计入的条数与独立算的一致；不到 40 条时是数据不足、没有发现', () => {
    const all = loadCatalog().opportunities;
    const r = buildBlindSpotReport({ opportunities: all, evaluation_date: '2026-12-01' });
    const expected = all.filter(
      (o) => o.is_sample !== true && (o.source_tier ?? 'official') !== 'user_posted' && (o.deadline === null || o.deadline >= '2026-12-01'),
    ).length;
    expect(r.catalog.counted).toBe(expected);
    expect(r.catalog.excluded.sample).toBe(all.filter((o) => o.is_sample === true).length);
    expect(r.catalog.status).toBe(expected < MIN_CATALOG_TOTAL ? 'insufficient' : 'ok');
    if (expected < MIN_CATALOG_TOTAL) {
      expect(r.findings).toEqual([]);
      expect(r.not_concluded).toEqual([{ code: 'catalog_too_small', params: { counted: expected, min_total: MIN_CATALOG_TOTAL } }]);
    }
    expectEveryFindingHasBasis(r);
    expectOnlyCodes(r);
  });
});

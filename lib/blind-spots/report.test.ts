/**
 * 盲点报告：空数据、样本不足、正常三种情况；地区门槛；名单对照与隐私（不给任何地区的人数）；每条发现都有依据；
 * 输出里只有代码和参数。
 */
import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../data';
import type { Opportunity } from '../types';
import {
  BASIS_CODES,
  FEW_LOCAL_MAX,
  FINDING_CODES,
  MIN_CATALOG_TOTAL,
  MIN_CATEGORY_KNOWN_FORMAT,
  MIN_GROUP_SIZE,
  MIN_US_LOCAL_TOTAL,
  NOT_CONCLUDED_CODES,
  REGION_KINDS,
  ROSTER_REGION_STATUSES,
  US_REGION_CODES,
  buildBlindSpotReport,
  type BlindSpotInput,
  type BlindSpotReport,
  type Finding,
  type LocalCounts,
} from './index';
import {
  CA_PADDING,
  EVAL_DATE,
  ONLINE,
  allStrings,
  deepFreeze,
  excludedExtras,
  inPerson,
  makeOpp,
  many,
  normalCatalog,
  numericLeaves,
  roster,
  rosterRows,
  unknownFormat,
} from './testing/fixtures';

/** 输出里的每个字符串都是代码、ISO 代码或日期：没有空白，只有字母、数字、下划线、连字符、冒号。 */
function expectOnlyCodes(report: BlindSpotReport): void {
  for (const s of allStrings(report)) expect(s, s).toMatch(/^[A-Za-z0-9_:-]+$/);
}

function expectEveryFindingHasBasis(report: BlindSpotReport): void {
  for (const f of report.findings) {
    expect(f.basis.length, f.code).toBeGreaterThan(0);
    // 每条发现都带：目录条数（含门槛）、评估日、排除了多少条。
    expect(f.basis.map((b) => b.code), f.code).toEqual(expect.arrayContaining(['catalog_counted', 'evaluation_date', 'catalog_excluded']));
    for (const b of f.basis) expect(BASIS_CODES).toContain(b.code);
  }
}

const findingCodes = (r: BlindSpotReport) => r.findings.map((f) => f.code);
const find = <C extends Finding['code']>(r: BlindSpotReport, code: C) => r.findings.filter((f): f is Extract<Finding, { code: C }> => f.code === code);
const report = (opportunities: readonly Opportunity[], rosterInput?: BlindSpotInput['roster']) =>
  buildBlindSpotReport({ opportunities, evaluation_date: EVAL_DATE, roster: rosterInput });

/** 40 条线上机会（每个类别都有线上），没有任何线下。 */
const allOnline = (): Opportunity[] => many('online', 40, 'research', ONLINE);

describe('代码清单', () => {
  it('各清单不重复、非空；名单地区状态与地区种类是定稿的那几个', () => {
    for (const list of [FINDING_CODES, BASIS_CODES, NOT_CONCLUDED_CODES, ROSTER_REGION_STATUSES, REGION_KINDS]) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
    }
    expect([...ROSTER_REGION_STATUSES]).toEqual(['flagged', 'not_flagged', 'catalog_insufficient', 'local_insufficient']);
    expect([...REGION_KINDS]).toEqual(['us_state', 'country']);
    expect([...NOT_CONCLUDED_CODES]).toEqual(['catalog_too_small', 'category_too_small', 'us_local_too_few', 'roster_too_small', 'roster_other_places']);
  });
});

describe('空数据', () => {
  it('0 条机会：数据不足，没有发现，计数照常（全是 0）', () => {
    const r = report([]);
    expect(r.catalog.status).toBe('insufficient');
    expect(r.catalog.counted).toBe(0);
    expect(r.findings).toEqual([]);
    expect(r.not_concluded).toEqual([{ code: 'catalog_too_small', params: { counted: 0, min_total: MIN_CATALOG_TOTAL } }]);
    expect(r.roster).toBeNull();
    expect(r.catalog.regions.us_states).toHaveLength(US_REGION_CODES.length);
    expect(r.thresholds).toEqual({
      min_catalog_total: 40,
      min_category_known_format: 5,
      few_local_max: 1,
      min_group_size: 10,
      min_us_local_total: 56,
    });
    expect(MIN_US_LOCAL_TOTAL).toBe(US_REGION_CODES.length);
    expectOnlyCodes(r);
  });

  it('0 条机会 + 不少于 10 人的名单：列出 ≥ 10 人的地区（不带人数），状态是「目录数据不足」，没有发现', () => {
    const r = report([], roster(rosterRows(20, 'US', 'MA')));
    expect(r.findings).toEqual([]);
    expect(r.roster).toEqual({
      status: 'ok',
      student_count: 20,
      min_group_size: MIN_GROUP_SIZE,
      regions: [
        {
          region: { kind: 'us_state', state: 'MA' },
          catalog_local: { in_person: 0, hybrid: 0, format_unknown: 0 },
          catalog_online: { no_region_requirement: 0, includes_region: 0, excludes_region: 0, partial_or_unclear: 0 },
          status: 'catalog_insufficient',
        },
      ],
    });
    expect(r.not_concluded).toEqual([
      { code: 'catalog_too_small', params: { counted: 0, min_total: MIN_CATALOG_TOTAL } },
      { code: 'roster_other_places', params: { min_group_size: MIN_GROUP_SIZE } },
    ]);
    expectOnlyCodes(r);
  });
});

describe('样本不足', () => {
  it('39 条（少于 40）：没有任何发现，状态是数据不足，计数仍在', () => {
    const r = report([...normalCatalog().slice(0, MIN_CATALOG_TOTAL - 1), ...excludedExtras()]);
    expect(r.catalog.status).toBe('insufficient');
    expect(r.catalog.counted).toBe(39);
    expect(r.catalog.excluded).toEqual({ expired: 1, sample: 1, unverified_source: 2 });
    expect(Object.values(r.catalog.by_format).reduce((s, n) => s + n, 0)).toBe(39);
    expect(r.catalog.by_category.reduce((s, row) => s + row.total, 0)).toBe(39);
    expect(r.findings).toEqual([]);
    // 只有「目录太小」一条：不判断类别，也不判断地区。
    expect(r.not_concluded).toEqual([{ code: 'catalog_too_small', params: { counted: 39, min_total: MIN_CATALOG_TOTAL } }]);
    expectOnlyCodes(r);
  });

  it('示例、可信汇总站、用户发布、过期的机会不能凑数：40 条里有 4 条不计入 → 仍然数据不足', () => {
    const opportunities = [...normalCatalog().slice(0, 36), ...excludedExtras()];
    expect(opportunities).toHaveLength(40);
    const r = report(opportunities);
    expect(r.catalog.counted).toBe(36);
    expect(r.catalog.status).toBe('insufficient');
    expect(r.findings).toEqual([]);
  });

  it('恰好 40 条：数据够', () => {
    const r = report(normalCatalog().slice(0, MIN_CATALOG_TOTAL));
    expect(r.catalog.status).toBe('ok');
    expect(r.not_concluded.some((n) => n.code === 'catalog_too_small')).toBe(false);
  });

  it('评估日往后挪，截止日已过的机会退出分布：同一份目录可以从「够」变成「不足」', () => {
    const late = normalCatalog().map((o) => (o.deadline === null ? o : { ...o, deadline: '2026-12-01' }));
    expect(buildBlindSpotReport({ opportunities: late, evaluation_date: '2026-12-01' }).catalog.status).toBe('ok');
    const r = buildBlindSpotReport({ opportunities: late, evaluation_date: '2026-12-02' });
    expect(r.catalog.counted).toBe(1); // 只剩没有截止日的那一条
    expect(r.catalog.excluded.expired).toBe(85);
    expect(r.catalog.status).toBe('insufficient');
    expect(r.findings).toEqual([]);
  });
});

describe('正常（没有名单）', () => {
  const r = report([...normalCatalog(), ...excludedExtras()]);

  it('发现：两个没有线上形式的类别 + 一条美国各州的汇总（不逐州出发现）', () => {
    expect(r.catalog.status).toBe('ok');
    expect(findingCodes(r)).toEqual(['category_without_online', 'category_without_online', 'us_states_few_local']);
    expect(find(r, 'category_without_online').map((f) => f.params)).toEqual([
      { category: 'internship', total: 6, in_person: 5, hybrid: 1, unknown: 0, min_known_format: MIN_CATEGORY_KNOWN_FORMAT },
      { category: 'summer_program', total: 5, in_person: 1, hybrid: 4, unknown: 0, min_known_format: MIN_CATEGORY_KNOWN_FORMAT },
    ]);
  });

  it('不命中：有线上机会的类别（不论条数）不出发现也不出「不下结论」；0 条的类别不提', () => {
    const flagged = find(r, 'category_without_online').map((f) => f.params.category);
    for (const c of ['research', 'hackathon', 'scholarship', 'public_service', 'project', 'other'] as const) expect(flagged).not.toContain(c);
    const text = JSON.stringify(r.not_concluded);
    for (const c of ['project', 'scholarship', 'other']) expect(text).not.toContain(`"${c}"`);
  });

  it('没有线上、但形式已知的不到 5 条的类别不判断：competition 2 条已知 + 1 条未知，fellowship 全部未知', () => {
    expect(r.not_concluded).toEqual([
      { code: 'category_too_small', params: { category: 'competition', total: 3, known_format: 2, min_known_format: 5 } },
      { code: 'category_too_small', params: { category: 'fellowship', total: 3, known_format: 0, min_known_format: 5 } },
    ]);
  });

  it('美国各州汇总：MA 只有 1 条（很少），CA / TX / NY 不命中，其余 52 个为 0；依据里有州不明、地点不明、线上、门槛', () => {
    const [f] = find(r, 'us_states_few_local');
    expect(f.params).toEqual({
      considered: 56,
      counted_local: 56,
      none: US_REGION_CODES.filter((s) => !['CA', 'TX', 'NY', 'MA'].includes(s)),
      few: ['MA'],
      format_unknown: [],
      few_max: FEW_LOCAL_MAX,
    });
    expect(f.params.none).toHaveLength(52);
    expect(f.basis).toEqual([
      { code: 'catalog_counted', params: { counted: 86, min_total: 40 } },
      { code: 'evaluation_date', params: { date: EVAL_DATE } },
      { code: 'catalog_excluded', params: { input_total: 90, expired: 1, sample: 1, unverified_source: 2 } },
      { code: 'us_state_local_summary', params: { considered: 56, with_none: 52, with_few: 1, with_more: 3, with_format_unknown: 0 } },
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
    const input = deepFreeze({ opportunities: [...normalCatalog(), ...excludedExtras()], evaluation_date: EVAL_DATE, roster: roster(rosterRows(12, 'US', 'MA')) });
    expect(buildBlindSpotReport(input)).toEqual(buildBlindSpotReport(input));
  });

  it('评估日不合法时抛错', () => {
    expect(() => buildBlindSpotReport({ opportunities: normalCatalog(), evaluation_date: 'today' })).toThrow();
  });
});

describe('形式未知的州单独列', () => {
  it('线下 + 混合不超过门槛、但有形式未知机会的州放进 format_unknown，不放进 none / few；名单里这样的地区不标', () => {
    const opportunities = [...normalCatalog(), makeOpp('unknown-wy', 'other', unknownFormat('US', 'WY')), makeOpp('unknown-ma', 'other', unknownFormat('US', 'MA'))];
    const r = report(opportunities);
    const [f] = find(r, 'us_states_few_local');
    expect(f.params.format_unknown).toEqual(['MA', 'WY']);
    expect(f.params.few).toEqual([]);
    expect(f.params.none).toHaveLength(51);
    expect(f.params.none).not.toContain('WY');
    expect(f.basis).toContainEqual({
      code: 'us_state_local_summary',
      params: { considered: 56, with_none: 51, with_few: 0, with_more: 3, with_format_unknown: 2 },
    });

    const withRoster = report(opportunities, roster(rosterRows(22, 'US', 'MA'), rosterRows(10, 'US', 'WY'), rosterRows(10, 'US', 'AK')));
    expect(withRoster.roster!.regions.map((x) => [x.region, x.status, x.catalog_local])).toEqual([
      [{ kind: 'us_state', state: 'AK' }, 'flagged', { in_person: 0, hybrid: 0, format_unknown: 0 }],
      [{ kind: 'us_state', state: 'MA' }, 'not_flagged', { in_person: 1, hybrid: 0, format_unknown: 1 }],
      [{ kind: 'us_state', state: 'WY' }, 'not_flagged', { in_person: 0, hybrid: 0, format_unknown: 1 }],
    ]);
    expect(find(withRoster, 'roster_region_few_local').map((x) => x.params.region)).toEqual([{ kind: 'us_state', state: 'AK' }]);
  });
});

describe('地区门槛：有州代码的线下 + 混合少于地区数（56）', () => {
  it('40 条全是线上：数据够，但没有任何发现；地区不判断（us_local_too_few），名单地区状态 local_insufficient', () => {
    const r = report(allOnline(), roster(rosterRows(20, 'US', 'TX')));
    expect(r.catalog.status).toBe('ok');
    expect(r.findings).toEqual([]);
    expect(r.not_concluded).toEqual([
      { code: 'us_local_too_few', params: { counted_local: 0, min_local: MIN_US_LOCAL_TOTAL } },
      { code: 'roster_other_places', params: { min_group_size: MIN_GROUP_SIZE } },
    ]);
    expect(r.roster!.regions.map((x) => x.status)).toEqual(['local_insufficient']);
    expectOnlyCodes(r);
  });

  it('只算有州代码的：州不明、美国以外、形式未知的不算；55 条不够，56 条够（汇总里带 counted_local）', () => {
    const extras = [
      ...many('nostate', 5, 'internship', inPerson('US', null)),
      ...many('canada', 5, 'internship', inPerson('CA', 'ON')),
      ...many('unknown-tx', 5, 'internship', unknownFormat('US', 'TX')),
    ];
    const below = report([...allOnline(), ...extras, ...many('tx', MIN_US_LOCAL_TOTAL - 1, 'internship', inPerson('US', 'TX'))], roster(rosterRows(10, 'US', 'AK')));
    expect(below.not_concluded).toContainEqual({ code: 'us_local_too_few', params: { counted_local: 55, min_local: MIN_US_LOCAL_TOTAL } });
    expect(findingCodes(below)).not.toContain('us_states_few_local');
    expect(findingCodes(below)).not.toContain('roster_region_few_local');
    expect(below.roster!.regions[0].status).toBe('local_insufficient');

    const enough = report([...allOnline(), ...extras, ...many('tx', MIN_US_LOCAL_TOTAL, 'internship', inPerson('US', 'TX'))], roster(rosterRows(10, 'US', 'AK')));
    expect(enough.not_concluded.some((n) => n.code === 'us_local_too_few')).toBe(false);
    expect(findingCodes(enough)).toEqual(expect.arrayContaining(['us_states_few_local', 'roster_region_few_local']));
    expect(find(enough, 'us_states_few_local')[0].params.counted_local).toBe(56);
    expect(enough.roster!.regions[0].status).toBe('flagged');
  });

  it('数据够、每个州都有 2 条线下：没有任何发现，也没有任何「不下结论」', () => {
    const everywhere = US_REGION_CODES.flatMap((s) => many(`local-${s}`, 2, 'research', inPerson('US', s)));
    const r = report([...everywhere, makeOpp('one-online', 'research', ONLINE)]);
    expect(r.catalog.status).toBe('ok');
    expect(r.findings).toEqual([]);
    expect(r.not_concluded).toEqual([]);
    const withRoster = report([...everywhere, makeOpp('one-online', 'research', ONLINE)], roster(rosterRows(10, 'US', 'TX')));
    expect(withRoster.findings).toEqual([]);
    expect(withRoster.roster!.regions.map((x) => x.status)).toEqual(['not_flagged']);
  });
});

describe('名单对照', () => {
  const catalog = normalCatalog();

  it('名单不到 10 人：不做任何地区对照，状态是数据不足；全国汇总照常（只描述目录）', () => {
    const r = report(catalog, roster(rosterRows(8, 'US', 'MA')));
    expect(r.roster).toEqual({ status: 'insufficient', student_count: 8, min_group_size: MIN_GROUP_SIZE, regions: [] });
    expect(r.not_concluded).toContainEqual({ code: 'roster_too_small', params: { student_count: 8, min_group_size: MIN_GROUP_SIZE } });
    expect(r.not_concluded.some((n) => n.code === 'roster_other_places')).toBe(false);
    expect(findingCodes(r)).toEqual(['category_without_online', 'category_without_online', 'us_states_few_local']);
    expectOnlyCodes(r);
  });

  it('空名单：0 人，数据不足', () => {
    expect(report(catalog, { rows: [] }).roster).toEqual({ status: 'insufficient', student_count: 0, min_group_size: MIN_GROUP_SIZE, regions: [] });
  });

  it('全国汇总与名单无关：有没有名单、名单是什么，这一条都一模一样', () => {
    const summary = (list: BlindSpotInput['roster']) => find(report(catalog, list), 'us_states_few_local');
    const without = summary(null);
    expect(without).toHaveLength(1);
    expect(summary(undefined)).toEqual(without);
    expect(summary({ rows: [] })).toEqual(without);
    expect(summary(roster(rosterRows(8, 'US', 'MA')))).toEqual(without);
    expect(summary(roster(rosterRows(15, 'US', 'CA'), rosterRows(12, 'US', 'MA'), rosterRows(3, 'US', 'WY')))).toEqual(without);
  });

  describe('CA 15、MA 12、WY 3、加拿大 11、美国没填州 2', () => {
    const r = report(
      catalog,
      roster(rosterRows(15, 'US', 'CA'), rosterRows(12, 'US', 'MA'), rosterRows(3, 'US', 'WY'), rosterRows(11, 'CA', 'ON'), rosterRows(2, 'US', null)),
    );
    const rows = r.roster!.regions;

    it('只列 ≥ 10 人的地区，不带人数；全国汇总之外逐个判断：MA、加拿大命中，CA 不命中', () => {
      expect(r.roster!.student_count).toBe(43);
      expect(rows.map((x) => [x.region, x.status])).toEqual([
        [{ kind: 'us_state', state: 'CA' }, 'not_flagged'],
        [{ kind: 'us_state', state: 'MA' }, 'flagged'],
        [{ kind: 'country', country: 'CA' }, 'flagged'],
      ]);
      for (const x of rows) expect(Object.keys(x).sort()).toEqual(['catalog_local', 'catalog_online', 'region', 'status']);
      expect(rows[0].catalog_local).toEqual({ in_person: 6 + CA_PADDING, hybrid: 1, format_unknown: 0 });
      expect(findingCodes(r)).toEqual([
        'category_without_online',
        'category_without_online',
        'us_states_few_local',
        'roster_region_few_local',
        'roster_region_few_local',
      ]);
      expect(find(r, 'roster_region_few_local').map((f) => f.params)).toEqual([
        { region: { kind: 'us_state', state: 'MA' }, min_group_size: MIN_GROUP_SIZE, in_person: 1, hybrid: 0, few_max: FEW_LOCAL_MAX },
        { region: { kind: 'country', country: 'CA' }, min_group_size: MIN_GROUP_SIZE, in_person: 1, hybrid: 0, few_max: FEW_LOCAL_MAX },
      ]);
    });

    it('命中的依据：名单里至少 10 名学生（不给人数）与名单总人数、这里的线下机会、州不明的机会、线上机会对这里的开放情况、门槛', () => {
      const [ma, canada] = find(r, 'roster_region_few_local');
      const region = { kind: 'us_state', state: 'MA' };
      expect(ma.basis).toEqual([
        { code: 'catalog_counted', params: { counted: 86, min_total: 40 } },
        { code: 'evaluation_date', params: { date: EVAL_DATE } },
        { code: 'catalog_excluded', params: { input_total: 86, expired: 0, sample: 0, unverified_source: 0 } },
        { code: 'roster_region_students', params: { region, min_group_size: MIN_GROUP_SIZE, roster_total: 43 } },
        { code: 'region_local', params: { region, in_person: 1, hybrid: 0, format_unknown: 0 } },
        { code: 'us_state_unknown_local', params: { in_person: 1, hybrid: 0, format_unknown: 0 } },
        // 22 条没有地区要求；「仅限美国」包含 MA；「仅限 TX」不包含。
        { code: 'region_online', params: { region, no_region_requirement: 22, includes_region: 1, excludes_region: 1, partial_or_unclear: 0 } },
        { code: 'location_unknown_local', params: { in_person: 0, hybrid: 0, format_unknown: 4 } },
        { code: 'few_local_max', params: { max: FEW_LOCAL_MAX } },
      ]);
      // 国家级地区不带「美国州不明」那条；仅限美国 / 仅限 TX 都不包含加拿大。
      expect(canada.basis.map((b) => b.code)).not.toContain('us_state_unknown_local');
      expect(canada.basis).toContainEqual({
        code: 'region_online',
        params: { region: { kind: 'country', country: 'CA' }, no_region_requirement: 22, includes_region: 0, excludes_region: 2, partial_or_unclear: 0 },
      });
      expectEveryFindingHasBasis(r);
    });

    it('小地区与地点不明的学生不逐个列出，只有一条 roster_other_places；名单里的自由文字不出现', () => {
      expect(r.not_concluded.filter((n) => n.code.startsWith('roster_'))).toEqual([{ code: 'roster_other_places', params: { min_group_size: MIN_GROUP_SIZE } }]);
      // WY（3 人）在名单部分与名单地区的发现里都不出现（目录的 56 州分布表里照常有 WY 一行，那是目录数据）。
      expect(JSON.stringify(r.roster)).not.toContain('"WY"');
      expect(JSON.stringify(find(r, 'roster_region_few_local'))).not.toContain('"WY"');
      expect(JSON.stringify(r)).not.toContain('"ON"');
      expectOnlyCodes(r);
    });
  });

  it('地点不明的学生即使不少于 10 人也不列', () => {
    const r = report(catalog, roster(rosterRows(10, null, null), rosterRows(10, 'US', null), rosterRows(10, 'US', 'MA')));
    expect(r.roster!.regions.map((x) => x.region)).toEqual([{ kind: 'us_state', state: 'MA' }]);
  });

  it('卡在门槛上不列的地区不留任何痕迹（例 1：TX 10 + 1 名国家没填）：与「本来就没有 ≥ 10 人的地区」的同样大小的名单输出完全相同', () => {
    const removed = report(catalog, roster(rosterRows(10, 'US', 'TX'), rosterRows(1, null, null)));
    const neverListed = report(catalog, roster(rosterRows(9, 'US', 'TX'), rosterRows(1, 'US', 'AK'), rosterRows(1, null, null)));
    expect(removed.roster).toEqual({ status: 'ok', student_count: 11, min_group_size: MIN_GROUP_SIZE, regions: [] });
    expect(removed).toEqual(neverListed);
    expect(removed.not_concluded.filter((n) => n.code.startsWith('roster_'))).toEqual([{ code: 'roster_other_places', params: { min_group_size: MIN_GROUP_SIZE } }]);
    expect(findingCodes(removed)).not.toContain('roster_region_few_local');
  });
});

describe('名单隐私：不给任何地区的人数（第一轮审查的三个例子）', () => {
  // 每组里的名单只在少于 10 人的地区（或地点不明的学生）上不同，总人数相同。
  // 加了「卡在门槛上不列」的规则以后，「只在小地区上不同 → 输出相同」不再对所有名单成立：输出还取决于导入页
  // country / state 两列留空数的档位（读者本来就看得到；反例见 roster.test.ts 最后一条）。下面三组里列出的地区都不卡在
  // 门槛上（按档位下界算，s 分别是 20、20、30），所以这一条仍然成立；一般的表述是：名单总人数、不少于 10 人的地区、
  // 导入页两列留空数的档位都相同的名单，输出完全相同。
  const cases: { name: string; total: number; small: number[]; lists: ReturnType<typeof roster>[] }[] = [
    {
      name: 'A：TX 25、AK 3、美国没填州 12',
      total: 40,
      small: [25, 3, 12, 15],
      lists: [
        roster(rosterRows(25, 'US', 'TX'), rosterRows(3, 'US', 'AK'), rosterRows(12, 'US', null)),
        roster(rosterRows(25, 'US', 'TX'), rosterRows(3, 'US', 'WY'), rosterRows(12, 'US', null)),
        roster(rosterRows(25, 'US', 'TX'), rosterRows(1, 'US', 'AK'), rosterRows(2, 'US', 'HI'), rosterRows(12, 'US', null)),
        roster(rosterRows(12, 'US', null), rosterRows(3, null, null), rosterRows(25, 'US', 'TX')),
      ],
    },
    {
      name: 'B：没填国家 10、美国没填州 3、TX 27',
      total: 40,
      small: [27, 3, 13],
      lists: [
        roster(rosterRows(10, null, null), rosterRows(3, 'US', null), rosterRows(27, 'US', 'TX')),
        roster(rosterRows(13, null, null), rosterRows(27, 'US', 'TX')),
        roster(rosterRows(5, null, null), rosterRows(8, 'US', null), rosterRows(27, 'US', 'TX')),
      ],
    },
    {
      name: 'C：TX 20、GB 18（3 人没填省）、美国没填州 12',
      total: 50,
      small: [20, 18, 12, 15, 3],
      lists: [
        roster(rosterRows(20, 'US', 'TX'), rosterRows(15, 'GB', 'Scotland'), rosterRows(3, 'GB', null), rosterRows(12, 'US', null)),
        roster(rosterRows(20, 'US', 'TX'), rosterRows(18, 'GB', 'Wales'), rosterRows(5, 'FR', null), rosterRows(7, 'US', null)),
      ],
    },
  ];
  const THRESHOLD_KEYS = ['min_total', 'min_catalog_total', 'min_category_known_format', 'few_local_max', 'min_group_size', 'min_us_local_total'];

  for (const c of cases) {
    describe(c.name, () => {
      it('目录为空时，输出里除了阈值和名单总人数，所有数字都是 0（地区人数无从出现）', () => {
        for (const list of c.lists) {
          const r = report([], list);
          expect(r.roster!.student_count).toBe(c.total);
          for (const [key, value] of numericLeaves(r)) {
            if (value === 0) continue;
            expect(THRESHOLD_KEYS.includes(key) || key === 'student_count', `${key}=${value}`).toBe(true);
            if (key === 'student_count') expect(value).toBe(c.total);
            if (THRESHOLD_KEYS.includes(key)) expect(c.small, `${key}=${value}`).not.toContain(value);
          }
        }
      });

      it('只在少于 10 人的地区上不同的名单：输出完全相同（空目录与正常目录都是）', () => {
        for (const catalog of [[], normalCatalog()]) {
          const [first, ...rest] = c.lists.map((list) => report(catalog, list));
          for (const other of rest) expect(other).toEqual(first);
        }
      });

      it('名单部分只有名单总人数一个由名单算出的数字；各地区的数字都是目录的计数', () => {
        const r = report(normalCatalog(), c.lists[0]);
        const roster = r.roster!;
        expect(numericLeaves({ student_count: roster.student_count, min_group_size: roster.min_group_size })).toEqual([
          ['student_count', c.total],
          ['min_group_size', MIN_GROUP_SIZE],
        ]);
        for (const row of roster.regions) {
          expect(Object.keys(row).sort()).toEqual(['catalog_local', 'catalog_online', 'region', 'status']);
          const fromCatalog: LocalCounts | undefined =
            row.region.kind === 'us_state'
              ? r.catalog.regions.us_states.find((s) => s.state === (row.region as { state: string }).state)
              : r.catalog.regions.other_countries.find((s) => s.country === (row.region as { country: string }).country);
          const { in_person, hybrid, format_unknown } = fromCatalog ?? { in_person: 0, hybrid: 0, format_unknown: 0 };
          expect(row.catalog_local).toEqual({ in_person, hybrid, format_unknown });
        }
        for (const f of find(r, 'roster_region_few_local')) {
          expect(Object.keys(f.params).sort()).toEqual(['few_max', 'hybrid', 'in_person', 'min_group_size', 'region']);
          for (const b of f.basis) if (b.code === 'roster_region_students') expect(b.params.roster_total).toBe(c.total);
        }
      });
    });
  }
});

describe('真实目录 data/opportunities.json', () => {
  it('跑一遍：结构不变量成立（计入 + 排除 = 传入；各栏合计相等；状态与门槛一致）', () => {
    const all = loadCatalog().opportunities;
    const r = buildBlindSpotReport({ opportunities: all, evaluation_date: '2026-12-01' });
    const c = r.catalog;
    expect(c.input_total).toBe(all.length);
    expect(c.counted + c.excluded.expired + c.excluded.sample + c.excluded.unverified_source).toBe(c.input_total);
    expect(c.excluded.sample).toBe(all.filter((o) => o.is_sample === true).length);
    const formats = c.by_format;
    expect(formats.online + formats.in_person + formats.hybrid + formats.unknown).toBe(c.counted);
    expect(c.by_category.reduce((s, row) => s + row.total, 0)).toBe(c.counted);
    for (const row of c.by_category) expect(row.online + row.in_person + row.hybrid + row.unknown).toBe(row.total);
    const local: LocalCounts[] = [...c.regions.us_states, c.regions.us_state_unknown, ...c.regions.other_countries, c.regions.location_unknown];
    expect(local.reduce((s, x) => s + x.in_person, 0)).toBe(formats.in_person);
    expect(local.reduce((s, x) => s + x.hybrid, 0)).toBe(formats.hybrid);
    expect(local.reduce((s, x) => s + x.format_unknown, 0)).toBe(formats.unknown);
    const o = c.regions.online;
    expect(o.no_region_requirement + o.region_limited + o.region_unclear).toBe(formats.online);
    expect(c.status).toBe(c.counted < MIN_CATALOG_TOTAL ? 'insufficient' : 'ok');
    if (c.status === 'insufficient') {
      expect(r.findings).toEqual([]);
      expect(r.not_concluded).toEqual([{ code: 'catalog_too_small', params: { counted: c.counted, min_total: MIN_CATALOG_TOTAL } }]);
    }
    expectEveryFindingHasBasis(r);
    expectOnlyCodes(r);
  });
});

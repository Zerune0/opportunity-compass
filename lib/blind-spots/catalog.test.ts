/**
 * 目录分布：算哪些机会（只算官网核实的；示例 / 可信汇总站 / 用户发布 / 过期不计入）、按形式 / 类别 / 地区计数、
 * 线上机会的地区要求。
 */
import { describe, expect, it } from 'vitest';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import {
  MIN_CATALOG_TOTAL,
  onlineAccessFor,
  onlineRegionOf,
  placeOf,
  summarizeCatalog,
  usLocalTotal,
  type BlindSpotOpportunityInput,
  type LocalCounts,
} from './catalog';
import { US_REGION_CODES } from './regions';
import { CA_PADDING, EVAL_DATE, ONLINE, deepFreeze, excludedExtras, inPerson, makeOpp, normalCatalog, regionRequirement } from './testing/fixtures';

const sumLocal = (rows: LocalCounts[], key: keyof LocalCounts) => rows.reduce((s, r) => s + r[key], 0);

describe('summarizeCatalog：空数据', () => {
  it('0 条：数据不足，计数全是 0，表的形状照常（56 个州、10 个类别）', () => {
    const { distribution: d, counted } = summarizeCatalog([], EVAL_DATE);
    expect(counted).toEqual([]);
    expect(d.status).toBe('insufficient');
    expect(d.counted).toBe(0);
    expect(d.input_total).toBe(0);
    expect(d.min_total).toBe(MIN_CATALOG_TOTAL);
    expect(d.excluded).toEqual({ expired: 0, sample: 0, unverified_source: 0 });
    expect(d.by_format).toEqual({ online: 0, in_person: 0, hybrid: 0, unknown: 0 });
    expect(d.by_category.map((r) => r.category)).toEqual([...OPPORTUNITY_CATEGORIES]);
    expect(d.by_category.every((r) => r.total === 0)).toBe(true);
    expect(d.regions.us_states.map((r) => r.state)).toEqual([...US_REGION_CODES]);
    expect(US_REGION_CODES).toHaveLength(56);
    expect(d.regions.other_countries).toEqual([]);
    expect(d.regions.online).toEqual({ no_region_requirement: 0, region_limited: 0, region_unclear: 0 });
    expect(usLocalTotal(d)).toBe(0);
  });

  it('评估日不合法时抛错（调用方的程序错误）', () => {
    expect(() => summarizeCatalog([], '2026-13-01')).toThrow();
    expect(() => summarizeCatalog([], '')).toThrow();
  });
});

describe('summarizeCatalog：算哪些机会', () => {
  it('示例、可信汇总站、用户发布、已过截止日的不计入，各自计数；截止日当天、没有截止日的照常计入', () => {
    const { distribution: d, counted } = summarizeCatalog([...normalCatalog(), ...excludedExtras()], EVAL_DATE);
    expect(d.input_total).toBe(90);
    expect(d.counted).toBe(86);
    expect(d.excluded).toEqual({ expired: 1, sample: 1, unverified_source: 2 });
    expect(d.counted + d.excluded.expired + d.excluded.sample + d.excluded.unverified_source).toBe(d.input_total);
    const ids = counted.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['scholarship-due-today', 'scholarship-rolling']));
    for (const id of ['sample-online', 'posted-online', 'aggregator-ma', 'expired-ma']) expect(ids).not.toContain(id);
  });

  it('只算官网核实的：official（含缺省）计入；trusted_aggregator、user_posted 都归入 unverified_source', () => {
    const list = [
      makeOpp('a', 'research', ONLINE),
      makeOpp('b', 'research', ONLINE, { source_tier: 'official' }),
      makeOpp('c', 'research', ONLINE, { source_tier: 'trusted_aggregator' }),
      makeOpp('d', 'research', ONLINE, { source_tier: 'user_posted' }),
    ];
    const { distribution: d, counted } = summarizeCatalog(list, EVAL_DATE);
    expect(counted.map((c) => c.id)).toEqual(['a', 'b']);
    expect(d.excluded).toEqual({ expired: 0, sample: 0, unverified_source: 2 });
    expect(d).not.toHaveProperty('counted_by_tier');
  });

  it('示例同时是 user_posted、又过期时只算在 sample 一处（每条只落进一个去处）', () => {
    const x = makeOpp('x', 'other', ONLINE, { is_sample: true, source_tier: 'user_posted', deadline: '2020-01-01' });
    expect(summarizeCatalog([x], EVAL_DATE).distribution.excluded).toEqual({ expired: 0, sample: 1, unverified_source: 0 });
  });

  it('只要库读的字段就够（完整的 Opportunity 也能直接传）', () => {
    const slim: BlindSpotOpportunityInput = {
      id: 'slim',
      category: 'internship',
      deadline: null,
      location: { format: 'in_person', country: 'US', state: 'TX' },
      requirements: [{ type: 'grade' }, { type: 'region', hard: true, countries: ['US'] }],
    };
    const full = makeOpp('slim', 'internship', inPerson('US', 'TX'), { deadline: null, requirements: [regionRequirement(['US'])] });
    expect(summarizeCatalog([slim], EVAL_DATE)).toEqual(summarizeCatalog([full], EVAL_DATE));
  });

  it('不修改输入，同输入同输出', () => {
    const input = deepFreeze([...normalCatalog(), ...excludedExtras()]);
    expect(summarizeCatalog(input, EVAL_DATE)).toEqual(summarizeCatalog(input, EVAL_DATE));
  });
});

describe('summarizeCatalog：计数', () => {
  const { distribution: d } = summarizeCatalog(normalCatalog(), EVAL_DATE);

  it('86 条：数据够；按形式、按类别的计数', () => {
    expect(d.status).toBe('ok');
    expect(d.by_format).toEqual({ online: 24, in_person: 11 + CA_PADDING, hybrid: 5, unknown: 4 });
    const row = (c: string) => d.by_category.find((r) => r.category === c)!;
    expect(row('internship')).toEqual({ category: 'internship', total: 6, online: 0, in_person: 5, hybrid: 1, unknown: 0 });
    expect(row('summer_program')).toEqual({ category: 'summer_program', total: 5, online: 0, in_person: 1, hybrid: 4, unknown: 0 });
    expect(row('competition')).toEqual({ category: 'competition', total: 3, online: 0, in_person: 2, hybrid: 0, unknown: 1 });
    expect(row('other').total).toBe(0);
    expect(d.by_category.reduce((s, r) => s + r.total, 0)).toBe(86);
  });

  it('地区：美国按州，没写州的单列，加拿大只按国家，没写国家的归 location_unknown；各栏加起来与按形式的计数一致', () => {
    const state = (s: string) => d.regions.us_states.find((r) => r.state === s)!;
    expect(state('CA')).toEqual({ state: 'CA', in_person: 6 + CA_PADDING, hybrid: 1, format_unknown: 0 });
    expect(state('TX')).toEqual({ state: 'TX', in_person: 1, hybrid: 3, format_unknown: 0 });
    expect(state('NY')).toEqual({ state: 'NY', in_person: 1, hybrid: 1, format_unknown: 0 });
    expect(state('MA')).toEqual({ state: 'MA', in_person: 1, hybrid: 0, format_unknown: 0 });
    expect(state('WY')).toEqual({ state: 'WY', in_person: 0, hybrid: 0, format_unknown: 0 });
    expect(d.regions.us_state_unknown).toEqual({ in_person: 1, hybrid: 0, format_unknown: 0 });
    expect(d.regions.other_countries).toEqual([{ country: 'CA', in_person: 1, hybrid: 0, format_unknown: 0 }]);
    expect(d.regions.location_unknown).toEqual({ in_person: 0, hybrid: 0, format_unknown: 4 });
    expect(usLocalTotal(d)).toBe(56);

    const all: LocalCounts[] = [...d.regions.us_states, d.regions.us_state_unknown, ...d.regions.other_countries, d.regions.location_unknown];
    expect(sumLocal(all, 'in_person')).toBe(d.by_format.in_person);
    expect(sumLocal(all, 'hybrid')).toBe(d.by_format.hybrid);
    expect(sumLocal(all, 'format_unknown')).toBe(d.by_format.unknown);
    const o = d.regions.online;
    expect(o).toEqual({ no_region_requirement: 22, region_limited: 2, region_unclear: 0 });
    expect(o.no_region_requirement + o.region_limited + o.region_unclear).toBe(d.by_format.online);
  });

  it('输出里没有机会的标题、网址或 id（只有计数）', () => {
    const json = JSON.stringify(d);
    expect(json).not.toContain('Fictional');
    expect(json).not.toContain('example.com');
    expect(json).not.toContain('research-online');
  });
});

describe('地点与线上机会的地区要求', () => {
  it('placeOf：州代码不分大小写；州写全称不转换（州不明）；国家代码不分大小写；没写国家 → unknown', () => {
    expect(placeOf(makeOpp('a', 'other', { format: 'in_person', country: 'us', state: ' tx ' }))).toEqual({ kind: 'us_state', state: 'TX' });
    expect(placeOf(makeOpp('b', 'other', { format: 'in_person', country: 'US', state: 'Texas' }))).toEqual({ kind: 'us_state_unknown' });
    expect(placeOf(makeOpp('c', 'other', { format: 'hybrid', country: 'ca', state: 'Ontario' }))).toEqual({ kind: 'country', country: 'CA' });
    expect(placeOf(makeOpp('d', 'other', { format: 'in_person', country: null, state: 'TX' }))).toEqual({ kind: 'unknown' });
    expect(placeOf(makeOpp('e', 'other', { format: 'in_person', country: 'USA' }))).toEqual({ kind: 'unknown' });
  });

  it('placeOf：属地写成国家代码（PR 等）时按对应的美国地区，与 country = US、state = PR 同一处', () => {
    for (const code of ['PR', 'GU', 'VI', 'AS', 'MP']) {
      expect(placeOf(makeOpp(code, 'other', inPerson(code, 'Somewhere')))).toEqual({ kind: 'us_state', state: code });
      expect(placeOf(makeOpp(code, 'other', inPerson('US', code)))).toEqual({ kind: 'us_state', state: code });
    }
  });

  it('onlineRegionOf：只看硬性的 region 要求；偏好、公民身份不算；多条都留下；写不清的如实归为 unclear', () => {
    expect(onlineRegionOf(makeOpp('a', 'other', ONLINE))).toEqual({ kind: 'none' });
    expect(onlineRegionOf(makeOpp('b', 'other', ONLINE, { requirements: [regionRequirement(['US'], undefined, false)] }))).toEqual({ kind: 'none' });
    const citizenship = { id: 'c', type: 'citizenship' as const, countries: ['US'], label: 'c', hard: true, source_text: 'c' };
    expect(onlineRegionOf(makeOpp('c', 'other', ONLINE, { requirements: [citizenship] }))).toEqual({ kind: 'none' });
    expect(onlineRegionOf(makeOpp('d', 'other', ONLINE, { requirements: [regionRequirement(['us'], ['tx'])] }))).toEqual({
      kind: 'limited',
      rules: [{ countries: ['US'], states: ['TX'] }],
    });
    expect(
      onlineRegionOf(makeOpp('e', 'other', ONLINE, { requirements: [regionRequirement(['US']), regionRequirement(['US', 'CA'], ['TX', 'ON'])] })),
    ).toEqual({ kind: 'limited', rules: [{ countries: ['US'], states: [] }, { countries: ['US', 'CA'], states: ['TX', 'ON'] }] });
    expect(onlineRegionOf(makeOpp('f', 'other', ONLINE, { requirements: [regionRequirement([])] }))).toEqual({ kind: 'unclear' });
  });

  it('onlineAccessFor：与资格引擎同一口径；国家级地区遇到限州 / 省的要求 → 部分', () => {
    const usOnly = { kind: 'limited' as const, rules: [{ countries: ['US'], states: [] }] };
    const txOnly = { kind: 'limited' as const, rules: [{ countries: ['US'], states: ['TX'] }] };
    const onOnly = { kind: 'limited' as const, rules: [{ countries: ['CA'], states: ['ON'] }] };
    const tx = { kind: 'us_state' as const, state: 'TX' };
    const ma = { kind: 'us_state' as const, state: 'MA' };
    const canada = { kind: 'country' as const, country: 'CA' };
    expect(onlineAccessFor({ kind: 'none' }, ma)).toBe('no_region_requirement');
    expect(onlineAccessFor(usOnly, ma)).toBe('includes_region');
    expect(onlineAccessFor(txOnly, tx)).toBe('includes_region');
    expect(onlineAccessFor(txOnly, ma)).toBe('excludes_region');
    expect(onlineAccessFor(usOnly, canada)).toBe('excludes_region');
    expect(onlineAccessFor(onOnly, canada)).toBe('partial_or_unclear');
    expect(onlineAccessFor({ kind: 'unclear' }, ma)).toBe('partial_or_unclear');
  });

  it('onlineAccessFor：多条 region 要求必须同时满足', () => {
    const tx = { kind: 'us_state' as const, state: 'TX' };
    const ma = { kind: 'us_state' as const, state: 'MA' };
    const canada = { kind: 'country' as const, country: 'CA' };
    // 美国 且 （美国 TX 或 加拿大 ON）：TX 两条都满足；MA 第二条不满足；加拿大第一条不满足。
    const both = { kind: 'limited' as const, rules: [{ countries: ['US'], states: [] }, { countries: ['US', 'CA'], states: ['TX', 'ON'] }] };
    expect(onlineAccessFor(both, tx)).toBe('includes_region');
    expect(onlineAccessFor(both, ma)).toBe('excludes_region');
    expect(onlineAccessFor(both, canada)).toBe('excludes_region');
    // 美国 且 加拿大：没有地方同时满足。
    const contradictory = { kind: 'limited' as const, rules: [{ countries: ['US'], states: [] }, { countries: ['CA'], states: [] }] };
    expect(onlineAccessFor(contradictory, tx)).toBe('excludes_region');
    expect(onlineAccessFor(contradictory, canada)).toBe('excludes_region');
    // 一条包含、一条只包含一部分 → 部分。
    const partial = { kind: 'limited' as const, rules: [{ countries: ['CA'], states: [] }, { countries: ['CA'], states: ['ON'] }] };
    expect(onlineAccessFor(partial, canada)).toBe('partial_or_unclear');
  });

  it('onlineAccessFor：属地（PR）与资格引擎同一口径——两种写法的学生结果相同才算确定，否则算部分', () => {
    // PR 地区里可能有 country = US、state = PR 的学生，也可能有 country = PR 的学生；引擎逐字比较国家代码。
    const pr = { kind: 'us_state' as const, state: 'PR' };
    const access = (countries: string[], states: string[] = []) => onlineAccessFor({ kind: 'limited', rules: [{ countries, states }] }, pr);
    expect(access(['US'])).toBe('partial_or_unclear'); // 只通过 US 命中：country = PR 的学生判不满足
    expect(access(['US'], ['PR'])).toBe('partial_or_unclear'); // 同上
    expect(access(['PR'])).toBe('partial_or_unclear'); // country = US、state = PR 的学生判不满足
    expect(access(['US', 'PR'])).toBe('includes_region'); // 两种写法都满足
    expect(access(['US', 'PR'], ['PR'])).toBe('partial_or_unclear'); // country = PR 的学生的州 / 省是自由文字
    expect(access(['PR'], ['SAN JUAN'])).toBe('partial_or_unclear');
    expect(access(['US'], ['TX'])).toBe('excludes_region');
    expect(access(['CA'])).toBe('excludes_region');
    // 不是属地的州照旧：只通过 US 命中就是包含；写成 PR 的要求不包含 TX。
    expect(onlineAccessFor({ kind: 'limited', rules: [{ countries: ['US'], states: [] }] }, { kind: 'us_state', state: 'TX' })).toBe('includes_region');
    expect(onlineAccessFor({ kind: 'limited', rules: [{ countries: ['PR'], states: [] }] }, { kind: 'us_state', state: 'TX' })).toBe('excludes_region');
  });
});

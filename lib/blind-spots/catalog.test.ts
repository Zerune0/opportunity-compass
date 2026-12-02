/**
 * 目录分布：算哪些机会（示例 / 用户发布 / 过期不计入）、按形式 / 类别 / 地区计数、线上机会的地区要求。
 */
import { describe, expect, it } from 'vitest';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import { MIN_CATALOG_TOTAL, onlineAccessFor, onlineRegionOf, placeOf, summarizeCatalog, type LocalCounts } from './catalog';
import { US_REGION_CODES } from './regions';
import { EVAL_DATE, deepFreeze, excludedExtras, makeOpp, normalCatalog, regionRequirement } from './testing/fixtures';

const sumLocal = (rows: LocalCounts[], key: keyof LocalCounts) => rows.reduce((s, r) => s + r[key], 0);

describe('summarizeCatalog：空数据', () => {
  it('0 条：数据不足，计数全是 0，表的形状照常（56 个州、10 个类别）', () => {
    const { distribution: d, counted } = summarizeCatalog([], EVAL_DATE);
    expect(counted).toEqual([]);
    expect(d.status).toBe('insufficient');
    expect(d.counted).toBe(0);
    expect(d.input_total).toBe(0);
    expect(d.min_total).toBe(MIN_CATALOG_TOTAL);
    expect(d.by_format).toEqual({ online: 0, in_person: 0, hybrid: 0, unknown: 0 });
    expect(d.by_category.map((r) => r.category)).toEqual([...OPPORTUNITY_CATEGORIES]);
    expect(d.by_category.every((r) => r.total === 0)).toBe(true);
    expect(d.regions.us_states.map((r) => r.state)).toEqual([...US_REGION_CODES]);
    expect(US_REGION_CODES).toHaveLength(56);
    expect(d.regions.other_countries).toEqual([]);
    expect(d.regions.online).toEqual({ no_region_requirement: 0, region_limited: 0, region_unclear: 0 });
  });

  it('评估日不合法时抛错（调用方的程序错误）', () => {
    expect(() => summarizeCatalog([], '2026-13-01')).toThrow();
    expect(() => summarizeCatalog([], '')).toThrow();
  });
});

describe('summarizeCatalog：算哪些机会', () => {
  it('示例、用户发布、已过截止日的不计入，各自计数；截止日当天、没有截止日、可信汇总站的照常计入', () => {
    const { distribution: d, counted } = summarizeCatalog([...normalCatalog(), ...excludedExtras()], EVAL_DATE);
    expect(d.input_total).toBe(46);
    expect(d.counted).toBe(43);
    expect(d.excluded).toEqual({ expired: 1, sample: 1, unverified_source: 1 });
    expect(d.counted_by_tier).toEqual({ official: 42, trusted_aggregator: 1 });
    const ids = counted.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['scholarship-due-today', 'scholarship-rolling', 'scholarship-aggregator']));
    expect(ids).not.toContain('sample-online');
    expect(ids).not.toContain('posted-online');
    expect(ids).not.toContain('expired-ma');
  });

  it('示例同时是 user_posted 时只算在 sample 一处（每条只落进一个去处）', () => {
    const sampleAndPosted = makeOpp('x', 'other', { format: 'online' }, { is_sample: true, source_tier: 'user_posted', deadline: '2020-01-01' });
    const { distribution: d } = summarizeCatalog([sampleAndPosted], EVAL_DATE);
    expect(d.excluded).toEqual({ expired: 0, sample: 1, unverified_source: 0 });
  });

  it('不修改输入，同输入同输出', () => {
    const input = deepFreeze([...normalCatalog(), ...excludedExtras()]);
    const a = summarizeCatalog(input, EVAL_DATE);
    const b = summarizeCatalog(input, EVAL_DATE);
    expect(a).toEqual(b);
  });
});

describe('summarizeCatalog：计数', () => {
  const { distribution: d } = summarizeCatalog(normalCatalog(), EVAL_DATE);

  it('43 条：数据够；按形式、按类别的计数', () => {
    expect(d.status).toBe('ok');
    expect(d.by_format).toEqual({ online: 24, in_person: 11, hybrid: 4, unknown: 4 });
    const row = (c: string) => d.by_category.find((r) => r.category === c)!;
    expect(row('internship')).toEqual({ category: 'internship', total: 6, online: 0, in_person: 5, hybrid: 1, unknown: 0 });
    expect(row('summer_program')).toEqual({ category: 'summer_program', total: 4, online: 0, in_person: 1, hybrid: 3, unknown: 0 });
    expect(row('competition')).toEqual({ category: 'competition', total: 3, online: 0, in_person: 2, hybrid: 0, unknown: 1 });
    expect(row('other').total).toBe(0);
    expect(d.by_category.reduce((s, r) => s + r.total, 0)).toBe(43);
  });

  it('地区：美国按州，没写州的单列，加拿大只按国家，没写国家的归 location_unknown；各栏加起来与按形式的计数一致', () => {
    const state = (s: string) => d.regions.us_states.find((r) => r.state === s)!;
    expect(state('CA')).toEqual({ state: 'CA', in_person: 6, hybrid: 1, format_unknown: 0 });
    expect(state('TX')).toEqual({ state: 'TX', in_person: 1, hybrid: 2, format_unknown: 0 });
    expect(state('NY')).toEqual({ state: 'NY', in_person: 1, hybrid: 1, format_unknown: 0 });
    expect(state('MA')).toEqual({ state: 'MA', in_person: 1, hybrid: 0, format_unknown: 0 });
    expect(state('WY')).toEqual({ state: 'WY', in_person: 0, hybrid: 0, format_unknown: 0 });
    expect(d.regions.us_state_unknown).toEqual({ in_person: 1, hybrid: 0, format_unknown: 0 });
    expect(d.regions.other_countries).toEqual([{ country: 'CA', in_person: 1, hybrid: 0, format_unknown: 0 }]);
    expect(d.regions.location_unknown).toEqual({ in_person: 0, hybrid: 0, format_unknown: 4 });

    const all: LocalCounts[] = [...d.regions.us_states, d.regions.us_state_unknown, ...d.regions.other_countries, d.regions.location_unknown];
    expect(sumLocal(all, 'in_person')).toBe(d.by_format.in_person);
    expect(sumLocal(all, 'hybrid')).toBe(d.by_format.hybrid);
    expect(sumLocal(all, 'format_unknown')).toBe(d.by_format.unknown);
    const o = d.regions.online;
    expect(o).toEqual({ no_region_requirement: 22, region_limited: 2, region_unclear: 0 });
    expect(o.no_region_requirement + o.region_limited + o.region_unclear).toBe(d.by_format.online);
  });

  it('输出里没有机会的标题或网址（只有计数）', () => {
    const json = JSON.stringify(d);
    expect(json).not.toContain('Fictional');
    expect(json).not.toContain('example.com');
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

  it('onlineRegionOf：只看硬性的 region 要求；偏好、公民身份不算；写不清的如实归为 unclear', () => {
    const online = { format: 'online' as const };
    expect(onlineRegionOf(makeOpp('a', 'other', online))).toEqual({ kind: 'none' });
    expect(onlineRegionOf(makeOpp('b', 'other', online, { requirements: [regionRequirement(['US'], undefined, false)] }))).toEqual({ kind: 'none' });
    const citizenship = { id: 'c', type: 'citizenship' as const, countries: ['US'], label: 'c', hard: true, source_text: 'c' };
    expect(onlineRegionOf(makeOpp('c', 'other', online, { requirements: [citizenship] }))).toEqual({ kind: 'none' });
    expect(onlineRegionOf(makeOpp('d', 'other', online, { requirements: [regionRequirement(['us'], ['tx'])] }))).toEqual({
      kind: 'limited',
      rules: [{ countries: ['US'], states: ['TX'] }],
    });
    expect(onlineRegionOf(makeOpp('e', 'other', online, { requirements: [regionRequirement([])] }))).toEqual({ kind: 'unclear' });
  });

  it('onlineAccessFor：与资格引擎同一口径；国家级地区遇到限州 / 省的要求 → 部分；地区不明不判断', () => {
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
    expect(onlineAccessFor(usOnly, { kind: 'unknown' })).toBeNull();
  });
});

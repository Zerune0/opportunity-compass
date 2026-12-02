/**
 * 盲区报告的呈现层（./present）与交给浏览器的目录（./catalog-input）：
 * - lib/blind-spots 的每个代码（发现、依据、不下结论、名单地区的状态、地区种类）都有文案键；代码清单变了这里会失败；
 * - 措辞：人数不显示的地区不写成「少于 10 人」；美国是 56 个州、特区和属地，州代码原样；某类别没有线上时一并说出
 *   形式未知的条数；名单地区只并列两个数；整组文字没有 sample / simulat、没有破折号；
 * - 精简过的目录机会只带库要用的字段，算出的报告与完整机会算出的完全相同。
 * 有参数的文字逐条对目录与示例参数的检查在 ../import/present.test.ts（并入 ./test-lines 的 blindSpotReportLines）。
 */
import { describe, expect, it } from 'vitest';
import {
  BASIS_CODES,
  FINDING_CODES,
  NOT_CONCLUDED_CODES,
  REGION_KINDS,
  ROSTER_REGION_STATUSES,
  US_REGION_CODES,
  buildBlindSpotReport,
  type RegionRef,
} from '@/lib/blind-spots';
import { EVAL_DATE, excludedExtras, makeOpp, normalCatalog, regionRequirement, roster, rosterRows } from '@/lib/blind-spots/testing/fixtures';
import { catalogOpportunities } from '@/lib/data';
import { OPPORTUNITY_CATEGORIES } from '@/lib/validation';
import { IMPORT_MESSAGES, isImportMessageKey, type ImportMessageKey } from '../import/messages.en';
import type { ImportLine } from '../import/present';
import { formatImportMessage } from '../import/text';
import { asReportInput, slimOpportunity } from './catalog-input';
import {
  ROSTER_STATUS_KEY,
  basisLine,
  catalogBasis,
  categoryLabel,
  findingDetailLines,
  findingTitleLine,
  notConcludedLine,
  placeLine,
  placeTable,
  zeroStatesLine,
} from './present';
import {
  BASIS_FIXTURES,
  FINDING_FIXTURES,
  NOT_CONCLUDED_FIXTURES,
  basisOf,
  findingOf,
  notConcludedOf,
  okReport,
  rosterReport,
} from './test-lines';

const t = formatImportMessage;
const say = (line: ImportLine) => t(line.key, line.values);
const BLIND_KEYS = (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter((k) => k.startsWith('import.blindspots.'));

describe('每个代码都有文案', () => {
  it('样例参数覆盖每个代码，一个不多（lib 的代码清单变了这里会失败）', () => {
    expect(Object.keys(FINDING_FIXTURES).sort()).toEqual([...FINDING_CODES].sort());
    expect(Object.keys(BASIS_FIXTURES).sort()).toEqual([...BASIS_CODES].sort());
    expect(Object.keys(NOT_CONCLUDED_FIXTURES).sort()).toEqual([...NOT_CONCLUDED_CODES].sort());
    expect(Object.keys(ROSTER_STATUS_KEY).sort()).toEqual([...ROSTER_REGION_STATUSES].sort());
  });

  it('发现：标题与说明的键都在 import.blindspots.finding.<代码>. 下，且在目录里', () => {
    for (const code of FINDING_CODES) {
      const f = findingOf(code);
      const lines = [findingTitleLine(f, t), ...findingDetailLines(f)];
      expect(lines[0].key, code).toBe(`import.blindspots.finding.${code}.title`);
      for (const line of lines) {
        expect(line.key.startsWith(`import.blindspots.finding.${code}.`), `${code} ${line.key}`).toBe(true);
        expect(isImportMessageKey(line.key), line.key).toBe(true);
      }
    }
  });

  it('依据：每个代码一句，键是 import.blindspots.basis.<代码>', () => {
    for (const code of BASIS_CODES) expect(basisLine(basisOf(code), t).key).toBe(`import.blindspots.basis.${code}`);
  });

  it('不下结论：每个代码一句，键是 import.blindspots.not_concluded.<代码>；地区不明的人数不显示时另有一句', () => {
    for (const code of NOT_CONCLUDED_CODES) expect(notConcludedLine(notConcludedOf(code), t).key).toBe(`import.blindspots.not_concluded.${code}`);
    expect(notConcludedLine({ code: 'roster_region_unknown', params: { students: { kind: 'suppressed' } } }, t).key).toBe(
      'import.blindspots.not_concluded.roster_region_unknown_hidden',
    );
  });

  it('名单地区的状态：每种一句短文案', () => {
    for (const s of ROSTER_REGION_STATUSES) {
      expect(ROSTER_STATUS_KEY[s]).toBe(`import.blindspots.roster.status.${s}`);
      expect(isImportMessageKey(ROSTER_STATUS_KEY[s]), s).toBe(true);
    }
    expect(new Set(ROSTER_REGION_STATUSES.map((s) => t(ROSTER_STATUS_KEY[s]))).size).toBe(ROSTER_REGION_STATUSES.length);
  });

  it('地区：每种都有写法；州代码、国家代码原样（不翻译），美国的州和国家代码 CA 分得开', () => {
    const examples: Record<RegionRef['kind'], RegionRef> = {
      us_state: { kind: 'us_state', state: 'CA' },
      country: { kind: 'country', country: 'CA' },
      unknown: { kind: 'unknown' },
    };
    for (const kind of REGION_KINDS) expect(placeLine(examples[kind]).key).toBe(`import.blindspots.place.${kind}`);
    expect(say(placeLine(examples.us_state))).toBe('CA (US)');
    expect(say(placeLine(examples.country))).toBe('CA (country)');
    expect(say(placeLine(examples.unknown))).toBe('Place not known');
  });

  it('类别：每个类别都有英文名（沿用 lib/connect/labels 的 CATEGORY_LABELS）', () => {
    for (const c of OPPORTUNITY_CATEGORIES) {
      expect(categoryLabel(c), c).not.toBe(c);
      expect(categoryLabel(c), c).toMatch(/^[A-Z]/);
    }
    expect(categoryLabel('summer_program')).toBe('Summer program');
  });
});

describe('措辞', () => {
  it('人数不显示的地区：不写成「少于 10 人」，写「少于 10 人，或为保护另一个小组而不显示」', () => {
    expect(say(notConcludedLine(notConcludedOf('roster_region_count_hidden'), t))).toBe(
      'TX (US): the number of your students here is not shown. It is either fewer than 10, or it is hidden to protect another small group. This place is not judged.',
    );
    expect(t('import.blindspots.roster.status.count_hidden')).not.toMatch(/fewer than/);
  });

  it('美国：看的是 56 个州、特区和属地（不是 50 个州）；州代码用逗号分隔、原样', () => {
    const f = findingOf('us_states_few_local');
    const text = findingDetailLines(f).map(say);
    expect(text[0]).toBe('This looks at all 56 US states, DC and territories. The codes are US postal codes.');
    expect(text).toContain('With none (3): AL, AK, AZ.');
    expect(text).toContain('With at least 1 but no more than 1 (1): MA.');
    expect(US_REGION_CODES).toHaveLength(56);
    expect(text.join(' ')).not.toMatch(/50 states/);
  });

  it('某类别没有线上：一并说出形式未知的条数，并提醒形式未知的可能是线上、混合不算线上', () => {
    const text = [findingTitleLine(findingOf('category_without_online'), t), ...findingDetailLines(findingOf('category_without_online'))].map(say);
    expect(text[0]).toBe('Internship: no online opportunities in the catalog');
    expect(text[1]).toBe('In this category the catalog lists 7 opportunities: 5 in person, 1 hybrid, 0 online and 1 with a format that is not known.');
    expect(text).toContain(t('import.blindspots.finding.category_without_online.unknown'));
    expect(text).toContain(t('import.blindspots.finding.category_without_online.hybrid'));
    // 没有形式未知、没有混合的条数时不说这两句。
    const plain = findingDetailLines({
      code: 'category_without_online',
      params: { ...FINDING_FIXTURES.category_without_online, hybrid: 0, unknown: 0 },
      basis: [],
    });
    expect(plain.map((l) => l.key)).toEqual([
      'import.blindspots.finding.category_without_online.counts',
      'import.blindspots.finding.category_without_online.check',
    ]);
  });

  it('名单地区：只并列「名单里有几名学生」和「目录里有几条线下 / 混合」，不说需求、缺口、人均', () => {
    const f = findingOf('roster_region_few_local');
    const text = [findingTitleLine(f, t), ...findingDetailLines(f)].map(say).join(' ');
    expect(text).toContain('Students in your list who are here: 12. In-person opportunities in the catalog here: 0. Hybrid opportunities in the catalog here: 1.');
    expect(text).toContain('Your list is not a measure of need here');
    expect(text).not.toMatch(/demand|shortage|underserved|per student|gap|because/i);
  });

  it('盲区报告的文字：没有 sample / simulat（正式模式的页面检查这些词），没有破折号，没有叫人上传', () => {
    expect(BLIND_KEYS.length).toBeGreaterThan(90);
    for (const key of BLIND_KEYS) {
      expect(IMPORT_MESSAGES[key], key).not.toMatch(/sample|simulat/i);
      expect(IMPORT_MESSAGES[key], key).not.toMatch(/[—–]| - /);
      expect(IMPORT_MESSAGES[key], key).not.toMatch(/\bupload/i);
    }
  });

  it('页头说明：只是线索不是结论；只含本站核实收录的；名单不是当地需求，本站注册人数也不是', () => {
    expect(t('import.blindspots.intro.leads')).toMatch(/not conclusions/);
    expect(t('import.blindspots.intro.catalog_only')).toMatch(/does not mean the place has no opportunities/);
    expect(t('import.blindspots.intro.not_demand')).toMatch(/your own students only/);
    expect(t('import.blindspots.intro.not_demand')).toMatch(/never uses its own sign-up numbers as a measure of need/);
  });
});

describe('数据不足时的依据与按地区表', () => {
  it('依据就是每条发现都带的那三条目录依据（计入几条、至少几条、评估日、没计入的）', () => {
    const report = okReport();
    const fromFinding = report.findings[0].basis.slice(0, 3);
    expect(catalogBasis(report)).toEqual(fromFinding);
    const empty = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE });
    expect(catalogBasis(empty).map((b) => say(basisLine(b, t)))).toEqual([
      'Verified opportunities counted: 0 (0 checked on official sites, 0 from trusted listing sites). At least 40 are needed before this page points to any gap.',
      'Date used: 2026-12-01. Opportunities with a deadline before this day are not counted.',
      'Opportunities in the catalog: 0. Not counted: 0 past their deadline, 0 made-up examples and 0 from sources this site has not verified.',
    ]);
  });

  it('按地区表：只列有计数的州（按州代码清单的顺序），两行「没写」总是列出，其他国家按代码；其余的州一句说明是 0', () => {
    const { rows, listedStates, zeroStates } = placeTable(okReport().catalog);
    expect(rows.map((r) => say(r.label))).toEqual(['CA (US)', 'MA (US)', 'NY (US)', 'TX (US)', 'In the US, no state given', 'CA (country)', 'No country given']);
    expect([listedStates, zeroStates]).toEqual([4, 52]);
    expect(say(zeroStatesLine(listedStates, zeroStates)!)).toBe('Every other US state, DC and territory has 0 in every column (52 places).');
    const empty = placeTable(buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE }).catalog);
    expect(empty.rows.map((r) => r.key)).toEqual(['us_state_unknown', 'location_unknown']);
    expect(say(zeroStatesLine(empty.listedStates, empty.zeroStates)!)).toBe('Every one of the 56 US states, DC and territories has 0 in every column.');
    expect(zeroStatesLine(56, 0)).toBeNull();
  });

  it('名单地区：MA 有 12 人但为保护 TX（3 人）一起不显示，句子不说它少于 10 人', () => {
    const report = rosterReport();
    const hidden = report.not_concluded.filter((n) => n.code === 'roster_region_count_hidden').map((n) => say(notConcludedLine(n, t)));
    expect(hidden).toEqual([
      'MA (US): the number of your students here is not shown. It is either fewer than 10, or it is hidden to protect another small group. This place is not judged.',
      'TX (US): the number of your students here is not shown. It is either fewer than 10, or it is hidden to protect another small group. This place is not judged.',
    ]);
  });
});

describe('交给浏览器的目录：只带库要用的字段，算出的报告与完整机会相同', () => {
  const ALLOWED = ['id', 'category', 'deadline', 'is_sample', 'source_tier', 'location', 'requirements'];

  it('虚构目录（示例、用户发布、过期、线上的地区要求：限国家、限州、看不懂、偏好性的）', () => {
    const online = { format: 'online' as const, country: null, state: null };
    const full = [
      ...normalCatalog(),
      ...excludedExtras(),
      makeOpp('online-unclear', 'project', online, { requirements: [regionRequirement([])] }),
      makeOpp('online-preferred', 'project', online, { requirements: [regionRequirement(['MX'], undefined, false)] }),
      makeOpp('online-mx-state', 'research', online, { requirements: [regionRequirement(['MX'], ['JAL'])] }),
    ];
    const slim = full.map(slimOpportunity);
    for (const r of [null, roster(rosterRows(20, 'US', 'TX'), rosterRows(12, 'MX', 'Jalisco'), rosterRows(4, null, null))]) {
      expect(buildBlindSpotReport({ opportunities: asReportInput(slim), evaluation_date: EVAL_DATE, roster: r })).toEqual(
        buildBlindSpotReport({ opportunities: full, evaluation_date: EVAL_DATE, roster: r }),
      );
    }
  });

  it('真实目录（演示模式下的完整目录，含示例机会）：报告相同；精简后没有标题、简介、链接、要求原文', () => {
    const full = catalogOpportunities({ demo: true });
    expect(full.some((o) => o.is_sample === true)).toBe(true);
    const slim = full.map(slimOpportunity);
    expect(buildBlindSpotReport({ opportunities: asReportInput(slim), evaluation_date: EVAL_DATE })).toEqual(
      buildBlindSpotReport({ opportunities: full, evaluation_date: EVAL_DATE }),
    );
    for (const s of slim) {
      for (const key of Object.keys(s)) expect(ALLOWED, key).toContain(key);
      expect(Object.keys(s.location).sort()).toEqual(['country', 'format', 'state']);
      for (const r of s.requirements) expect(Object.keys(r).every((k) => ['type', 'hard', 'countries', 'states'].includes(k))).toBe(true);
    }
    const json = JSON.stringify(slim);
    expect(json).not.toMatch(/"(title|summary|official_url|organizer|source_text|label|preparation|note)"/);
    for (const o of full) expect(json, o.id).not.toContain(o.title);
  });
});

/**
 * 盲区报告的呈现层（./present）与交给浏览器的目录（./catalog-input）：
 * - lib/blind-spots 的每个代码（发现、依据、不下结论、名单地区的状态、地区种类）都有文案键；代码清单变了这里会失败；
 * - 措辞：只给线索、从不下结论（不暗示「数据够了就下结论」）；美国是 56 个州、特区和属地，州代码原样；门槛都是参数，
 *   句子不依赖门槛的值；某类别没有线上时一并说出形式未知的条数；名单地区不出人数、只并列；整组文字没有
 *   sample / simulat、没有破折号；
 * - 精简过的目录机会（lib 的 BlindSpotOpportunityInput，没有类型强转）算出的报告与完整机会算出的完全相同。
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
import { EVAL_DATE, ONLINE, excludedExtras, makeOpp, normalCatalog, regionRequirement, roster, rosterRows } from '@/lib/blind-spots/testing/fixtures';
import { catalogOpportunities } from '@/lib/data';
import { OPPORTUNITY_CATEGORIES } from '@/lib/validation';
import { IMPORT_MESSAGES, isImportMessageKey, type ImportMessageKey } from '../import/messages.en';
import type { ImportLine } from '../import/present';
import { formatImportMessage } from '../import/text';
import { slimOpportunity } from './catalog-input';
import {
  basisLine,
  catalogBasis,
  categoryLabel,
  findingDetailLines,
  findingTitleLine,
  insufficientBodyLine,
  notConcludedLine,
  placeLine,
  placeTable,
  rosterListedLine,
  rosterStatusLine,
  zeroStatesLine,
} from './present';
import {
  BASIS_FIXTURES,
  FINDING_FIXTURES,
  NOT_CONCLUDED_FIXTURES,
  THRESHOLDS,
  basisOf,
  findingOf,
  noneListedReport,
  notConcludedOf,
  okReport,
} from './test-lines';

const t = formatImportMessage;
const say = (line: ImportLine) => t(line.key, line.values);
const BLIND_KEYS = (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter((k) => k.startsWith('import.blindspots.'));

describe('每个代码都有文案', () => {
  it('样例参数覆盖每个代码，一个不多（lib 的代码清单变了这里会失败）', () => {
    expect(Object.keys(FINDING_FIXTURES).sort()).toEqual([...FINDING_CODES].sort());
    expect(Object.keys(BASIS_FIXTURES).sort()).toEqual([...BASIS_CODES].sort());
    expect(Object.keys(NOT_CONCLUDED_FIXTURES).sort()).toEqual([...NOT_CONCLUDED_CODES].sort());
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
    for (const code of BASIS_CODES) expect(basisLine(basisOf(code), t, THRESHOLDS).key).toBe(`import.blindspots.basis.${code}`);
  });

  it('不下结论：每个代码一句，键是 import.blindspots.not_concluded.<代码>', () => {
    for (const code of NOT_CONCLUDED_CODES) expect(notConcludedLine(notConcludedOf(code)).key).toBe(`import.blindspots.not_concluded.${code}`);
  });

  it('名单地区的状态：四种各一句短文案，键是 import.blindspots.roster.status.<状态>', () => {
    expect([...ROSTER_REGION_STATUSES].sort()).toEqual(['catalog_insufficient', 'flagged', 'local_insufficient', 'not_flagged']);
    for (const s of ROSTER_REGION_STATUSES) expect(rosterStatusLine(s, THRESHOLDS).key).toBe(`import.blindspots.roster.status.${s}`);
    expect(new Set(ROSTER_REGION_STATUSES.map((s) => say(rosterStatusLine(s, THRESHOLDS)))).size).toBe(ROSTER_REGION_STATUSES.length);
  });

  it('地区：每种都有写法；州代码、国家代码原样（不翻译），美国的州和国家代码 CA 分得开', () => {
    const examples: Record<RegionRef['kind'], RegionRef> = { us_state: { kind: 'us_state', state: 'CA' }, country: { kind: 'country', country: 'CA' } };
    expect([...REGION_KINDS].sort()).toEqual(['country', 'us_state']);
    for (const kind of REGION_KINDS) expect(placeLine(examples[kind]).key).toBe(`import.blindspots.place.${kind}`);
    expect(say(placeLine(examples.us_state))).toBe('CA (US)');
    expect(say(placeLine(examples.country))).toBe('CA (country)');
  });

  it('类别：每个类别都有英文名（沿用 lib/connect/labels 的 CATEGORY_LABELS）', () => {
    for (const c of OPPORTUNITY_CATEGORIES) {
      expect(categoryLabel(c), c).not.toBe(c);
      expect(categoryLabel(c), c).toMatch(/^[A-Z]/);
    }
    expect(categoryLabel('summer_program')).toBe('Summer program');
  });

  it('删掉的代码与键不再出现（地区人数、地点不明的学生、Too few to show）', () => {
    for (const key of [
      'import.blindspots.not_concluded.roster_region_count_hidden',
      'import.blindspots.not_concluded.roster_region_unknown',
      'import.blindspots.not_concluded.roster_region_unknown_hidden',
      'import.blindspots.roster.col_students',
      'import.blindspots.roster.status.count_hidden',
      'import.blindspots.roster.status.region_unknown',
      'import.blindspots.place.unknown',
    ]) {
      expect(isImportMessageKey(key), key).toBe(false);
    }
  });
});

describe('措辞', () => {
  it('只给线索、从不下结论：说到「结论」的句子都是否定的；不说「数据够了就下结论」', () => {
    const conclusion = BLIND_KEYS.filter((k) => /conclusion/i.test(IMPORT_MESSAGES[k]));
    expect(conclusion.length).toBeGreaterThan(0);
    for (const key of conclusion) expect(IMPORT_MESSAGES[key], key).toMatch(/never conclusions|not a conclusion|not conclusions/);
    expect(t('import.blindspots.meta_description')).toMatch(/It lists leads to check, never conclusions\.$/);
    for (const key of BLIND_KEYS) expect(IMPORT_MESSAGES[key], key).not.toMatch(/draws? no conclusions until|enough data to (draw|reach)/i);
    expect(say(insufficientBodyLine(okReport().catalog))).toBe(
      'This page points to no possible gaps until the catalog has at least 40 counted opportunities.',
    );
  });

  it('门槛都是参数：句子不依赖门槛的值（没有「at least 1 but no more than 1」「a few」）', () => {
    const f = findingOf('us_states_few_local');
    const text = findingDetailLines(f).map(say);
    expect(text).toContain('With 1 or fewer, but not none (1): MA.');
    expect(text.join(' ')).not.toMatch(/at least 1 but no more than/);
    expect(say(basisLine(basisOf('us_state_local_summary'), t, THRESHOLDS))).toBe(
      'US states, DC and territories by in-person and hybrid opportunities in the catalog (56 places in all): none in 50; 1 or fewer but not none in 1; 1 or fewer plus some whose format is not known in 2; more in 3.',
    );
    for (const key of BLIND_KEYS) expect(IMPORT_MESSAGES[key], key).not.toMatch(/\ba few\b|more than a few/);
    // 「不列」：多于门槛（参数），也可能是因为这里有形式未知的机会。
    expect(say(rosterStatusLine('not_flagged', THRESHOLDS))).toBe(
      'Not listed: the catalog has more than 1 in-person or hybrid opportunities here, or has opportunities here whose format is not known.',
    );
  });

  it('美国：看的是 56 个州、特区和属地（不是 50 个州）；州代码用逗号分隔、原样；形式未知的地方单独一行，没有时不显示', () => {
    const f = findingOf('us_states_few_local');
    const text = findingDetailLines(f).map(say);
    expect(text[0]).toBe('This looks at all 56 US states, DC and territories. The codes are US postal codes.');
    expect(text).toContain('With none (3): AL, AK, AZ.');
    expect(text).toContain('With 1 or fewer, plus some opportunities whose format is not known and could be in person (2): NM, WY.');
    expect(US_REGION_CODES).toHaveLength(56);
    expect(text.join(' ')).not.toMatch(/50 states/);
    const without = findingDetailLines({ code: 'us_states_few_local', params: { ...FINDING_FIXTURES.us_states_few_local, format_unknown: [] }, basis: [] });
    expect(without.map((l) => l.key)).not.toContain('import.blindspots.finding.us_states_few_local.format_unknown');
  });

  it('某类别没有线上：目录「counts」几条，一并说出形式未知的条数，并提醒形式未知的可能是线上、混合不算线上', () => {
    const text = [findingTitleLine(findingOf('category_without_online'), t), ...findingDetailLines(findingOf('category_without_online'))].map(say);
    expect(text[0]).toBe('Internship: no online opportunities in the catalog');
    expect(text[1]).toBe('In this category the catalog counts 7 opportunities: 5 in person, 1 hybrid, 0 online and 1 with a format that is not known.');
    expect(text).toContain(t('import.blindspots.finding.category_without_online.unknown'));
    expect(text).toContain(t('import.blindspots.finding.category_without_online.hybrid'));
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

  it('名单地区：不出确切人数，只说「至少有 10 名学生」，并列目录的条数；不说需求、缺口、人均', () => {
    const f = findingOf('roster_region_few_local');
    const text = [findingTitleLine(f, t), ...findingDetailLines(f)].map(say).join(' ');
    expect(text).toContain('At least 10 of your students are here. In-person opportunities in the catalog here: 0. Hybrid opportunities in the catalog here: 1.');
    expect(text).toContain('This only puts your list next to the catalog. Your list is not a measure of need here');
    expect(text).not.toMatch(/demand|shortage|underserved|per student|gap|because|These two numbers/i);
    expect(say(basisLine(basisOf('roster_region_students'), t, THRESHOLDS))).toBe(
      'Your list has 40 students, and at least 10 of them are in TX (US). Only places with at least 10 of your students are looked at. Your students are not a measure of need in that place.',
    );
  });

  it('只算在官方网站上核对过的：依据与排除表都这么说', () => {
    expect(say(basisLine(basisOf('catalog_counted'), t, THRESHOLDS))).toBe(
      'Opportunities counted: 44. Each one was checked on its official website. At least 40 are needed before this page points to possible gaps.',
    );
    expect(say(basisLine(basisOf('catalog_excluded'), t, THRESHOLDS))).toBe(
      'Opportunities in the catalog: 48. Not counted: past their deadline 1; made-up examples 1; not checked on their official websites 2.',
    );
    expect(t('import.blindspots.excluded.unverified_source')).toBe('Not checked on its official website');
  });

  it('不下结论的新代码：其余的地方与地点不明的学生不列出；有州代码的线下机会太少时不判断任何地方', () => {
    expect(say(notConcludedLine(notConcludedOf('roster_other_places')))).toBe(
      'Places with fewer than 10 of your students, and students whose place is not known, are not listed one by one and are not compared. A place is also left out when listing it would let someone work out a small number of students.',
    );
    expect(say(notConcludedLine(notConcludedOf('us_local_too_few')))).toBe(
      'In-person and hybrid opportunities in the catalog with a US state: 14, needed at least 56. So this page does not say whether any place has few in-person or hybrid opportunities.',
    );
  });

  it('页头说明：线索不是结论；只含在官方网站上核对过的；名单不是当地需求，这页也不拿本站的注册人数当需求', () => {
    expect(t('import.blindspots.intro.leads')).toMatch(/never conclusions/);
    expect(t('import.blindspots.intro.catalog_only')).toMatch(/checked on their official websites.*does not mean the place has no opportunities/);
    expect(t('import.blindspots.intro.not_demand')).toMatch(/your own students only/);
    expect(t('import.blindspots.intro.not_demand')).toMatch(/This page does not use this site's sign-up numbers as a measure of need\.$/);
  });

  it('没列出不等于不到 10 人：「一个都没列出」不断言原因；表下与不下结论里都说列出会让人算出小数字的地方也不列', () => {
    expect(t('import.blindspots.roster.none_listed')).toBe('No place is listed for your list.');
    const leftOut = 'A place is also left out when listing it would let someone work out a small number of students.';
    expect(t('import.blindspots.roster.others_note', { min: 10 })).toContain(leftOut);
    expect(say(notConcludedLine(notConcludedOf('roster_other_places')))).toContain(leftOut);
    // 「列出的都至少有 {min} 名」仍然成立；没有一句说「所有 ≥ {min} 的地方都列出了」。
    expect(t('import.blindspots.roster.listed_only', { min: 10 })).toMatch(/^Only places with at least 10 of your students are listed below\./);
    for (const key of BLIND_KEYS) expect(IMPORT_MESSAGES[key], key).not.toMatch(/\b(every|all|each) places? (with|that has|that have) at least|no place in your list has/i);
  });

  it('美国汇总：intro 之后、州代码清单之前明说目录小（带州代码的线下 / 混合一共几条）', () => {
    const lines = findingDetailLines(findingOf('us_states_few_local'));
    expect(lines.map((l) => l.key.replace('import.blindspots.finding.us_states_few_local.', ''))).toEqual([
      'intro',
      'small_catalog',
      'none',
      'few',
      'format_unknown',
      'check',
    ]);
    expect(say(lines[1])).toBe(
      'In-person or hybrid opportunities with a US state in the catalog: 60, across 56 places. Many places have none simply because the catalog is small.',
    );
  });

  it('数量是 1 时也通顺：句子不依赖单复数（类别只有 1 条、只剩 1 个州、只有 1 条没计入）', () => {
    const one = say(notConcludedLine({ code: 'category_too_small', params: { category: 'fellowship', total: 1, known_format: 0, min_known_format: 5 } }));
    expect(one).toBe('Fellowship: opportunities counted 1, none of them online. With a known format: 0; at least 5 are needed. So this page does not say it has no online opportunities.');
    expect(say(zeroStatesLine(55, 1)!)).toBe('Every other US state, DC and territory has 0 in every column. Places not shown: 1.');
    const excluded = say(basisLine({ code: 'catalog_excluded', params: { input_total: 3, expired: 1, sample: 1, unverified_source: 1 } }, t, THRESHOLDS));
    expect(excluded).not.toMatch(/\b1 (places|opportunities|made-up examples|past their)/);
    for (const text of [one, excluded]) expect(text).not.toMatch(/of its 1 opportunities|\(1 places\)/);
  });

  it('盲区报告的文字：没有 sample / simulat（正式模式的页面检查这些词），没有破折号，没有叫人上传', () => {
    expect(BLIND_KEYS.length).toBeGreaterThan(90);
    for (const key of BLIND_KEYS) {
      expect(IMPORT_MESSAGES[key], key).not.toMatch(/sample|simulat/i);
      expect(IMPORT_MESSAGES[key], key).not.toMatch(/[—–]| - /);
      expect(IMPORT_MESSAGES[key], key).not.toMatch(/\bupload/i);
    }
  });
});

describe('依据、名单与按地区表', () => {
  it('「不下结论」框与「没有发现」时的依据就是每条发现都带的那三条目录依据', () => {
    const r = okReport();
    expect(catalogBasis(r)).toEqual(r.findings[0].basis.slice(0, 3));
    const empty = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE });
    expect(catalogBasis(empty).map((b) => say(basisLine(b, t, empty.thresholds)))).toEqual([
      'Opportunities counted: 0. Each one was checked on its official website. At least 40 are needed before this page points to possible gaps.',
      'Date used: 2026-12-01. Opportunities with a deadline before this day are not counted.',
      'Opportunities in the catalog: 0. Not counted: past their deadline 0; made-up examples 0; not checked on their official websites 0.',
    ]);
  });

  it('名单里没有哪个地方达到 10 人：换成一句，不出表', () => {
    const r = noneListedReport();
    expect(r.roster?.status).toBe('ok');
    expect(r.roster?.regions).toEqual([]);
    expect(say(rosterListedLine(r.roster!))).toBe('No place is listed for your list.');
  });

  it('按地区表：只列有计数的州（按州代码清单的顺序），两行「没写」总是列出，其他国家按代码；其余的州一句说明是 0', () => {
    const { rows, listedStates, zeroStates } = placeTable(okReport().catalog);
    expect(rows.map((r) => say(r.label))).toEqual(['CA (US)', 'MA (US)', 'NY (US)', 'TX (US)', 'WY (US)', 'In the US, no state given', 'CA (country)', 'No country given']);
    expect([listedStates, zeroStates]).toEqual([5, 51]);
    expect(say(zeroStatesLine(listedStates, zeroStates)!)).toBe('Every other US state, DC and territory has 0 in every column. Places not shown: 51.');
    const empty = placeTable(buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE }).catalog);
    expect(empty.rows.map((r) => r.key)).toEqual(['us_state_unknown', 'location_unknown']);
    expect(say(zeroStatesLine(empty.listedStates, empty.zeroStates)!)).toBe('Every US state, DC and territory has 0 in every column. Places in all: 56.');
    expect(zeroStatesLine(56, 0)).toBeNull();
  });
});

describe('交给浏览器的目录：只带库要用的字段（lib 的 BlindSpotOpportunityInput），算出的报告与完整机会相同', () => {
  const ALLOWED = ['id', 'category', 'deadline', 'is_sample', 'source_tier', 'location', 'requirements'];

  it('虚构目录（示例、用户发布、可信汇总站、过期、线上的地区要求：限国家、限州、看不懂、偏好性的）', () => {
    const full = [
      ...normalCatalog(),
      ...excludedExtras(),
      makeOpp('online-unclear', 'project', ONLINE, { requirements: [regionRequirement([])] }),
      makeOpp('online-preferred', 'project', ONLINE, { requirements: [regionRequirement(['MX'], undefined, false)] }),
      makeOpp('online-mx-state', 'research', ONLINE, { requirements: [regionRequirement(['MX'], ['JAL'])] }),
    ];
    const slim = full.map(slimOpportunity);
    for (const r of [null, roster(rosterRows(20, 'US', 'TX'), rosterRows(12, 'MX', 'Jalisco'), rosterRows(4, null, null))]) {
      expect(buildBlindSpotReport({ opportunities: slim, evaluation_date: EVAL_DATE, roster: r })).toEqual(
        buildBlindSpotReport({ opportunities: full, evaluation_date: EVAL_DATE, roster: r }),
      );
    }
  });

  it('真实目录（演示模式下的完整目录，含示例机会）：报告相同；精简后没有标题、简介、链接、要求原文', () => {
    const full = catalogOpportunities({ demo: true });
    expect(full.some((o) => o.is_sample === true)).toBe(true);
    const slim = full.map(slimOpportunity);
    expect(buildBlindSpotReport({ opportunities: slim, evaluation_date: EVAL_DATE })).toEqual(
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

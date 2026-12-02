/**
 * 盲区报告（C3）渲染成静态 HTML 后的检查（node 环境，没有 DOM）：
 * - 空目录、数据不足：醒目的「不指出可能的空白」框，写明依据（计入几条、至少几条、评估日、没计入的）；没有任何发现；
 *   分布表照常（如实的计数），并说明这些表只是现有收录情况。
 * - 数据够（lib/blind-spots 的虚构 fixture）：每条发现是一个列表项，标题是 h3，下面「Based on」逐条依据；
 *   数据够但没有发现时，那一句下面同样附上目录的依据。
 * - 名单：不到 10 人不出表；只列学生不少于 10 名的地方，表里没有学生数一列；页面上除了整份名单的人数（在名单状态小节，
 *   不在这里）没有任何名单地区的人数（审查的例子：40 人 = TX 25、AK 3、美国没填州 12）；没有哪个地方达到 10 人时一句话；
 *   有州代码的线下机会太少时状态是 local_insufficient；表下固定一句其余的地方不列出、不比较；没有「Too few to show」。
 * - 客户端组件在服务器端渲染时（还没读本机数据）：页头说明、名单状态「正在读」与去导入页的链接，没有表格。
 * - 无障碍：每张表有 caption、表头有 scope；标题层级 h2 → h3；没有 sample / simulat 字样。
 * - 源码守卫：不碰浏览器存储、网络、console、时钟和随机数；不直接 import lib/data（目录经 ../imported-catalog）；
 *   页面不读 searchParams；报告在 setTimeout 里算；没有类型强转；界面上没有写死的英文。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildBlindSpotReport, type BlindSpotReport } from '@/lib/blind-spots';
import { EVAL_DATE, normalCatalog } from '@/lib/blind-spots/testing/fixtures';
import type { ImportLine } from '../import/present';
import { formatImportMessage } from '../import/text';
import BlindSpots from './blind-spots';
import { slimOpportunity } from './catalog-input';
import { basisLine, catalogBasis, findingTitleLine, notConcludedLine, rosterStatusLine } from './present';
import { BlindSpotReportView } from './report-view';
import {
  emptySmallReport,
  flaggedRosterReport,
  leftOutReport,
  localInsufficientReport,
  noneListedReport,
  okReport,
  reviewRosterReport,
  smallCatalog,
} from './test-lines';

const t = formatImportMessage;
const say = (line: ImportLine) => t(line.key, line.values);
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const textOf = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const render = (report: BlindSpotReport) => renderToStaticMarkup(createElement(BlindSpotReportView, { report }));
const ROSTER_CAPTION = t('import.blindspots.roster.caption');

/** 某张表（按表题找）：表头文字与每一行（行头文字与各数据格子的文字）。 */
function table(html: string, caption: string): { headers: string[]; rows: { header: string; cells: string[] }[] } {
  const found = (html.match(/<table[\s\S]*?<\/table>/g) ?? []).find((tb) => textOf(tb.match(/<caption[^>]*>([\s\S]*?)<\/caption>/)?.[1] ?? '') === caption);
  if (found === undefined) throw new Error(`no table "${caption}"`);
  const head = found.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? '';
  const body = found.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? '';
  return {
    headers: [...head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1])),
    rows: (body.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).map((tr) => ({
      header: textOf(tr.match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? ''),
      cells: [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1])),
    })),
  };
}
const tableRows = (html: string, caption: string) => table(html, caption).rows;

/** 表格与标题的通用检查：每张表有表题，表头格子都有 scope；没有 h1、h4 以下；没有 sample / simulat；没有被隐藏的格子。 */
function expectAccessibleTables(html: string) {
  expect((html.match(/<table/g) ?? []).length).toBe((html.match(/<caption/g) ?? []).length);
  for (const th of html.match(/<th(?:\s[^>]*)?>/g) ?? []) expect(th).toMatch(/scope="(col|row)"/);
  expect(html).not.toMatch(/<h1|<h4|<h5|<h6/);
  expect(html).not.toMatch(/sample|simulat/i);
  expect(html).not.toContain(t('import.protected.too_few'));
}

const CATALOG_CAPTIONS = [
  'import.blindspots.format.caption',
  'import.blindspots.category.caption',
  'import.blindspots.places.caption',
  'import.blindspots.online.caption',
  'import.blindspots.excluded.caption',
] as const;

describe('数据不足', () => {
  it('空目录：醒目的标题与依据（0 条、至少 40 条、评估日、没计入的）；没有发现；分布表都在、全是 0', () => {
    const report = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE });
    const html = render(report);
    const text = textOf(html);
    expect(html).toContain(`>${t('import.blindspots.insufficient.heading')}</h2>`);
    expect(text).toContain('This page points to no possible gaps until the catalog has at least 40 counted opportunities.');
    for (const b of catalogBasis(report)) expect(text).toContain(say(basisLine(b, t, report.thresholds)));
    expect(html).not.toContain(t('import.blindspots.findings.heading'));
    expect(html).not.toContain('<h3');
    for (const key of CATALOG_CAPTIONS) expect(html).toContain(t(key));
    expect(tableRows(html, t('import.blindspots.format.caption')).map((r) => r.cells)).toEqual([['0'], ['0'], ['0'], ['0'], ['0']]);
    expect(tableRows(html, t('import.blindspots.category.caption'))).toHaveLength(10);
    expect(text).toContain('Every US state, DC and territory has 0 in every column. Places in all: 56.');
    expectAccessibleTables(html);
  });

  it('目录不到 40 条（真实目录上线时就是这样）：不显示任何发现；有依据；有分布表；说明这些表只是现有收录', () => {
    const report = buildBlindSpotReport({ opportunities: smallCatalog(), evaluation_date: EVAL_DATE });
    expect(report.catalog.status).toBe('insufficient');
    const html = render(report);
    const text = textOf(html);
    expect(html).toContain(`>${t('import.blindspots.insufficient.heading')}</h2>`);
    expect(text).toContain(t('import.blindspots.based_on'));
    expect(text).toContain(
      'Opportunities counted: 30. Each one was checked on its official website. At least 40 are needed before this page points to possible gaps.',
    );
    expect(text).toContain('Date used: 2026-12-01.');
    expect(report.findings).toEqual([]);
    expect(html).not.toContain(t('import.blindspots.findings.heading'));
    expect(html).not.toContain('<h3');
    expect(text).not.toContain('no online opportunities in the catalog');
    expect(text).toContain(t('import.blindspots.not_concluded.heading'));
    expect(text).toContain('The whole catalog: opportunities counted 30, needed at least 40.');
    expect(text).toContain(t('import.blindspots.catalog.as_listed'));
    expect(text).toContain(t('import.blindspots.insufficient.tables'));
    expect(tableRows(html, t('import.blindspots.format.caption')).at(-1)).toEqual({ header: t('import.blindspots.format.total'), cells: ['30'] });
    expectAccessibleTables(html);
  });
});

describe('数据够', () => {
  const report = okReport();
  const html = render(report);
  const text = textOf(html);

  it('有发现：标题 h2，每条发现一个列表项（标题 h3），下面「Based on」逐条依据', () => {
    expect(report.findings.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain(`>${t('import.blindspots.findings.heading')}</h2>`);
    expect(html).not.toContain(t('import.blindspots.insufficient.heading'));
    const h3 = [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => textOf(m[1]));
    expect(h3).toEqual(report.findings.map((f) => say(findingTitleLine(f, t))));
    expect(text.split(t('import.blindspots.based_on')).length - 1).toBe(report.findings.length);
    const decoded = decode(html);
    report.findings.forEach((f, i) => {
      const start = decoded.indexOf(`>${say(findingTitleLine(f, t))}</h3>`);
      const next = i + 1 < report.findings.length ? decoded.indexOf(`>${say(findingTitleLine(report.findings[i + 1], t))}</h3>`) : decoded.length;
      const item = decoded.slice(start, next);
      expect(f.basis.length, f.code).toBeGreaterThan(0);
      for (const b of f.basis) expect(item, `${f.code} ${b.code}`).toContain(say(basisLine(b, t, report.thresholds)));
    });
  });

  it('三种发现都在：两个没有线上的类别、美国州的汇总（56 个，州代码原样；形式未知的州单独一行）', () => {
    expect(text).toContain('Internship: no online opportunities in the catalog');
    expect(text).toContain('Summer program: no online opportunities in the catalog');
    expect(text).toContain(t('import.blindspots.finding.us_states_few_local.title'));
    expect(text).toContain('This looks at all 56 US states, DC and territories.');
    expect(text).toContain('With 1 or fewer, but not none (1): MA.');
    expect(text).toContain('With 1 or fewer, plus some opportunities whose format is not known and could be in person (1): WY.');
    expect(text).toMatch(/With none \(51\): AL, AK, AZ, AR, /);
  });

  it('不下结论：没有线上、但形式已知的条数不到门槛的类别', () => {
    expect(text).toContain(
      'Competition: opportunities counted 3, none of them online. With a known format: 2; at least 5 are needed. So this page does not say it has no online opportunities.',
    );
    expect(text).toContain('Fellowship: opportunities counted 3, none of them online. With a known format: 0;');
  });

  it('分布表：按形式（合计 = 计入条数）、类别 × 形式、按地区、线上的地区要求、没计入的（过期一行带评估日）', () => {
    const c = report.catalog;
    expect(tableRows(html, t('import.blindspots.format.caption')).map((r) => r.cells[0])).toEqual([
      String(c.by_format.online),
      String(c.by_format.in_person),
      String(c.by_format.hybrid),
      String(c.by_format.unknown),
      String(c.counted),
    ]);
    const internship = tableRows(html, t('import.blindspots.category.caption')).find((r) => r.header === 'Internship')!;
    expect(internship.cells).toEqual(['6', '0', '5', '1', '0']);
    const places = tableRows(html, t('import.blindspots.places.caption'));
    expect(places.find((r) => r.header === 'CA (US)')!.cells).toEqual(['48', '1', '0']);
    expect(places.find((r) => r.header === 'CA (country)')!.cells).toEqual(['1', '0', '0']);
    expect(places.find((r) => r.header === 'WY (US)')!.cells).toEqual(['0', '0', '1']);
    expect(places.find((r) => r.header === t('import.blindspots.places.location_unknown'))!.cells).toEqual(['0', '0', '4']);
    expect(tableRows(html, t('import.blindspots.online.caption')).map((r) => r.cells[0])).toEqual(['22', '2', '0']);
    expect(tableRows(html, t('import.blindspots.excluded.caption'))).toEqual([
      { header: 'Deadline before 2026-12-01', cells: [String(c.excluded.expired)] },
      { header: t('import.blindspots.excluded.sample'), cells: [String(c.excluded.sample)] },
      { header: t('import.blindspots.excluded.unverified_source'), cells: [String(c.excluded.unverified_source)] },
    ]);
    expect(c.excluded.unverified_source).toBe(2);
    expect(text).toContain(t('import.blindspots.catalog.totals', { input_total: c.input_total, counted: c.counted }));
    expectAccessibleTables(html);
  });

  it('没有名单：没有地区对照小节', () => {
    expect(report.roster).toBeNull();
    expect(html).not.toContain(t('import.blindspots.roster.heading'));
  });

  it('数据够但没有发现：一句话，下面同样附上目录的依据', () => {
    const none = localInsufficientReport(false);
    expect(none.catalog.status).toBe('ok');
    expect(none.findings).toEqual([]);
    const noneHtml = render(none);
    const noneText = textOf(noneHtml);
    expect(noneHtml).toContain(`>${t('import.blindspots.findings.heading')}</h2>`);
    expect(noneText).toContain(t('import.blindspots.findings.none'));
    expect(noneText).toContain(t('import.blindspots.based_on'));
    for (const b of catalogBasis(none)) expect(noneText).toContain(say(basisLine(b, t, none.thresholds)));
    expect(noneHtml).not.toContain('<h3');
    expectAccessibleTables(noneHtml);
  });
});

describe('名单的地区对照', () => {
  it('名单不到 10 人：不出地区对照表，只说明不做；不下结论里也有一条', () => {
    const report = emptySmallReport();
    const html = render(report);
    const text = textOf(html);
    expect(html).toContain(`>${t('import.blindspots.roster.heading')}</h2>`);
    expect(text).toContain('Students in your list: 5. A place-by-place comparison needs at least 10, so this page does not compare places.');
    expect(text).toContain('Students in your list: 5. Comparing places needs at least 10, so no place is compared.');
    expect(html).not.toContain(ROSTER_CAPTION);
    expectAccessibleTables(html);
  });

  it('审查的例子（40 人 = TX 25、AK 3、美国没填州 12）：只列 TX，没有学生数一列；页面上没有 25，也没有 AK', () => {
    for (const full of [false, true]) {
      const report = reviewRosterReport(full);
      const html = render(report);
      const text = textOf(html);
      const { headers, rows } = table(html, ROSTER_CAPTION);
      expect(headers).toEqual([
        t('import.blindspots.roster.col_place'),
        t('import.blindspots.roster.col_in_person'),
        t('import.blindspots.roster.col_hybrid'),
        t('import.blindspots.roster.col_unknown'),
        t('import.blindspots.roster.col_status'),
      ]);
      expect(rows.map((r) => r.header)).toEqual(['TX (US)']);
      expect(rows[0].cells).toHaveLength(4);
      expect(rows[0].cells.at(-1)).toBe(say(rosterStatusLine(full ? 'not_flagged' : 'catalog_insufficient', report.thresholds)));
      // 评估日 2026-12-01 里的数字不算（去掉日期再查）。
      expect(text.replaceAll(EVAL_DATE, ''), `full=${full}`).not.toMatch(/\b25\b/);
      expect(text).not.toMatch(/\b12 of your|\b3 of your/);
      expect(text).toContain('Only places with at least 10 of your students are listed below. The number of students in each place is not shown.');
      expect(text).toContain('Places with fewer than 10 of your students, and students whose place is not known, are not listed and are not compared. A place is also left out when listing it would let someone work out a small number of students.');
      expect(text).toContain(say(notConcludedLine({ code: 'roster_other_places', params: { min_group_size: 10 } })));
      // 地区人数的规则（Too few to show）这页用不到。
      expect(text).not.toContain(t('import.protected.rule', { min: 10 }));
      expectAccessibleTables(html);
    }
    // 数据不足的目录不列各州：AK 不出现在页面上任何地方。
    expect(render(reviewRosterReport(false))).not.toContain('AK');
  });

  it('列出的地方几乎没有线下机会：标「Few…」，发现里只说「至少 10 名学生」，并列目录的条数，不出人数', () => {
    const report = flaggedRosterReport();
    const html = render(report);
    const text = textOf(html);
    const rows = tableRows(html, ROSTER_CAPTION);
    expect(rows.map((r) => r.header)).toEqual(['MA (US)', 'CA (country)']);
    expect(rows.map((r) => r.cells)).toEqual([
      ['1', '0', '0', t('import.blindspots.roster.status.flagged')],
      ['1', '0', '0', t('import.blindspots.roster.status.flagged')],
    ]);
    expect(text).toContain('CA (country): few in-person or hybrid opportunities in the catalog');
    expect(text).toContain('At least 10 of your students are here. In-person opportunities in the catalog here: 1. Hybrid opportunities in the catalog here: 0.');
    expect(text).toContain('Your list has 30 students, and at least 10 of them are in CA (country).');
    expect(text).not.toMatch(/\b(12|15) of your|students here: (12|15)/);
    expectAccessibleTables(html);
  });

  it('有州代码的线下机会太少：名单地区状态是 local_insufficient，不下结论里说明；没有发现', () => {
    const report = localInsufficientReport();
    const html = render(report);
    const text = textOf(html);
    const status =
      'Not judged: the catalog has fewer than 56 in-person or hybrid opportunities with a US state, so this page does not judge in-person opportunities in any place.';
    expect(tableRows(html, ROSTER_CAPTION)).toEqual([
      { header: 'MA (US)', cells: ['0', '0', '0', status] },
      { header: 'TX (US)', cells: ['0', '0', '0', status] },
    ]);
    expect(text.replaceAll(EVAL_DATE, '')).not.toMatch(/\b20\b/);
    expect(text).toContain(
      'In-person and hybrid opportunities in the catalog with a US state: 0, needed at least 56. So this page does not say whether any place has few in-person or hybrid opportunities.',
    );
    expect(html).not.toContain('<h3');
  });

  it('名单里没有哪个地方达到 10 人：不出表，一句话；表下那句照常', () => {
    const report = noneListedReport();
    const html = render(report);
    const text = textOf(html);
    expect(html).not.toContain(ROSTER_CAPTION);
    expect(text).toContain('No place is listed for your list.');
    expect(text).toContain(t('import.blindspots.roster.others_note', { min: 10 }));
    expect(text).not.toMatch(/\b5 of your/);
  });

  it('有地方人数够 10 也可能不列（12 人全在 MA，lib 为保护小组去掉了它）：页面不断言「没列出 = 不到 10 人」', () => {
    const report = leftOutReport();
    expect(report.roster?.status).toBe('ok');
    expect(report.roster?.regions).toEqual([]);
    const html = render(report);
    const text = textOf(html);
    expect(html).not.toContain(ROSTER_CAPTION);
    expect(text).toContain('No place is listed for your list.');
    expect(text).toContain('A place is also left out when listing it would let someone work out a small number of students.');
    expect(text).not.toMatch(/no place in your list has|fewer than 10 students in|has fewer than 10 of your students/i);
    expect(text).not.toContain('MA (US): few');
  });

  it('目录数据不足、名单够大：地方照常列出（不带人数），状态是「目录数据不足」，没有发现', () => {
    const report = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE, roster: { rows: Array.from({ length: 50 }, () => ({ country: 'US', state: 'CA' })) } });
    const html = render(report);
    expect(tableRows(html, ROSTER_CAPTION)).toEqual([
      { header: 'CA (US)', cells: ['0', '0', '0', t('import.blindspots.roster.status.catalog_insufficient')] },
    ]);
    expect(textOf(html)).not.toMatch(/\b50\b/);
    expect(html).not.toContain('<h3');
  });
});

describe('客户端组件的服务器端渲染（还没读本机数据）', () => {
  it('页头说明（没有日期时只说规则）、名单状态「正在读」与去导入页的链接；没有表格、没有 Computing', () => {
    const html = renderToStaticMarkup(createElement(BlindSpots, { catalog: normalCatalog().map(slimOpportunity) }));
    const text = textOf(html);
    for (const key of ['import.blindspots.intro.leads', 'import.blindspots.intro.catalog_only', 'import.blindspots.intro.not_demand', 'import.blindspots.intro.deadline'] as const) {
      expect(text).toContain(t(key));
    }
    expect(html).toMatch(/<div role="note"/);
    expect(text).toContain(t('import.saved.checking'));
    expect(html).toMatch(new RegExp(`href="/organizer/import"[^>]*>${t('import.entry.import_link')}</a>`));
    expect(html).not.toMatch(/<table|<h1|Computing|sample|simulat/i);
  });
});

describe('源码守卫', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url));
  /** 去掉注释（注释里会提到这些名字）。 */
  const read = (p: string) =>
    readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  const sources = readdirSync(dir)
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts') && f !== 'test-lines.ts')
    .map((f) => ({ file: f, src: read(`./${f}`) }));

  it('不碰浏览器存储、网络、console、时钟和随机数（名单经 ../imported/saved-list → lib/store，日期经 ../today）', () => {
    expect(sources.map((s) => s.file).sort()).toEqual(['blind-spots.tsx', 'catalog-input.ts', 'entry-link.tsx', 'page.tsx', 'present.ts', 'report-view.tsx']);
    const forbidden = [/localStorage/, /sessionStorage/, /indexedDB/, /document\.cookie/, /\bfetch\(/, /XMLHttpRequest/, /sendBeacon/, /\bconsole\./, /Math\.random/, /new Date\b/, /Date\.now/];
    for (const { file, src } of sources) for (const re of forbidden) expect(src, `${file} ${re}`).not.toMatch(re);
    expect(read('./blind-spots.tsx')).toMatch(/useSavedList\(\)/);
  });

  it('不直接 import lib/data、示例场景或 data/*.json；目录口径与 C2 相同（../imported-catalog）；没有类型强转', () => {
    for (const { file, src } of sources) {
      expect(src, file).not.toMatch(/@\/lib\/data["']|lib\/joint\/scenarios|@\/data\/|\.json["']/);
      expect(src, file).not.toMatch(/as unknown as/);
    }
    expect(read('./page.tsx')).toMatch(/importedFlowOpportunities\(\)\.map\(slimOpportunity\)/);
    // 地区的键用 lib 的 regionKey，不在页面里重写一份。
    expect(read('./report-view.tsx')).toMatch(/key=\{regionKey\(row\.region\)\}/);
  });

  it('useImportText 只在客户端调用：服务器组件 page.tsx 不调用它，也不引用调用它的组件；调用它的文件要么带 use client，要么只被客户端文件引用', () => {
    expect(read('./page.tsx')).not.toMatch(/useImportText|\.\/report-view|BlindSpotsLink/);
    for (const { file, src } of sources) {
      if (!/useImportText\(/.test(src) || /^"use client";/.test(src)) continue;
      expect(['report-view.tsx', 'entry-link.tsx'], file).toContain(file);
    }
    const users: [string, string][] = [
      ['./blind-spots.tsx', './report-view'],
      ['../what-if.tsx', './blind-spots/entry-link'],
      ['../imported/what-if-imported.tsx', '../blind-spots/entry-link'],
      ['../imported/barriers-imported.tsx', '../blind-spots/entry-link'],
      ['../import/import-page.tsx', '../blind-spots/entry-link'],
    ];
    for (const [user, target] of users) {
      const src = read(user);
      expect(src, user).toContain(`"${target}"`);
      expect(src, user).toMatch(/^"use client";/);
    }
  });

  it('页面保持静态：不读 searchParams，也不按模式分开渲染', () => {
    const page = read('./page.tsx');
    expect(page).not.toMatch(/searchParams|isDemoMode|headers\(|cookies\(/);
    expect(page).toMatch(/export const metadata: Metadata/);
  });

  it('报告不在渲染里同步算：先显示「Computing…」，在 setTimeout 里算', () => {
    const src = read('./blind-spots.tsx');
    expect(src).toMatch(/^"use client";/);
    expect(src).toMatch(/window\.setTimeout\(\(\) => setComputed\(\{ saved, report: reportFor\(catalog, saved\) \}\)\)/);
    expect(src).not.toMatch(/useMemo/);
    expect(src).toMatch(/<Computing \/>/);
  });

  it('界面上没有写死的英文（JSX 标签之间只有 {…}；属性里没有写死的 aria-label）', () => {
    for (const file of ['./blind-spots.tsx', './report-view.tsx', './page.tsx', './entry-link.tsx']) {
      const src = read(file);
      expect(src, file).not.toMatch(/(?<!=)>\s*[A-Za-z][^<>{}]*</);
      expect(src, file).not.toMatch(/aria-label="/);
    }
  });
});

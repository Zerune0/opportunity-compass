/**
 * 盲区报告（C3）渲染成静态 HTML 后的检查（node 环境，没有 DOM）：
 * - 空目录、数据不足：醒目的「不下结论」框，写明依据（计入几条、至少几条、评估日、没计入的）；没有任何发现；
 *   分布表照常（如实的计数），并说明这些表只是现有收录情况。
 * - 数据够（lib/blind-spots 的虚构 fixture）：每条发现是一个列表项，标题是 h3，下面「Based on」逐条依据。
 * - 名单不到 10 人：不出地区对照表，只说明不做；有小地区：那个地区的人数不出现在页面上（格子是「Too few to show」），
 *   为保护它而一起不显示的地区也一样；最小人数规则的说明在表下。
 * - 客户端组件在服务器端渲染时（还没读本机数据）：页头说明、名单状态「正在读」与去导入页的链接，没有表格。
 * - 无障碍：每张表有 caption、表头有 scope；标题层级 h2 → h3；没有 sample / simulat 字样。
 * - 源码守卫：不碰浏览器存储、网络、console、时钟和随机数；只有 page.tsx import lib/data；页面不读 searchParams；
 *   报告在 setTimeout 里算；界面上没有写死的英文。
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
import { basisLine, catalogBasis, findingTitleLine, notConcludedLine } from './present';
import { BlindSpotReportView } from './report-view';
import { emptySmallReport, okReport, rosterReport, unknownRegionReport } from './test-lines';

const t = formatImportMessage;
const say = (line: ImportLine) => t(line.key, line.values);
const TOO_FEW = t('import.protected.too_few');
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const textOf = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const render = (report: BlindSpotReport) => renderToStaticMarkup(createElement(BlindSpotReportView, { report }));

/** 某张表（按表题找）的每一行：行头文字与各数据格子的文字。 */
function tableRows(html: string, caption: string): { header: string; cells: string[] }[] {
  const table = (html.match(/<table[\s\S]*?<\/table>/g) ?? []).find((tb) => textOf(tb.match(/<caption[^>]*>([\s\S]*?)<\/caption>/)?.[1] ?? '') === caption);
  if (table === undefined) throw new Error(`no table "${caption}"`);
  const body = table.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? '';
  return (body.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).map((tr) => ({
    header: textOf(tr.match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? ''),
    cells: [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1])),
  }));
}

/** 表格与标题的通用检查：每张表有表题，表头格子都有 scope；没有 h1、h4 以下；没有 sample / simulat。 */
function expectAccessibleTables(html: string) {
  expect((html.match(/<table/g) ?? []).length).toBe((html.match(/<caption/g) ?? []).length);
  for (const th of html.match(/<th(?:\s[^>]*)?>/g) ?? []) expect(th).toMatch(/scope="(col|row)"/);
  expect(html).not.toMatch(/<h1|<h4|<h5|<h6/);
  expect(html).not.toMatch(/sample|simulat/i);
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
    for (const b of catalogBasis(report)) expect(text).toContain(say(basisLine(b, t)));
    expect(text).toContain('Verified opportunities counted: 0 (0 checked on official sites, 0 from trusted listing sites). At least 40 are needed');
    expect(html).not.toContain(t('import.blindspots.findings.heading'));
    expect(html).not.toContain('<h3');
    for (const key of CATALOG_CAPTIONS) expect(html).toContain(t(key));
    expect(tableRows(html, t('import.blindspots.format.caption')).map((r) => r.cells)).toEqual([['0'], ['0'], ['0'], ['0'], ['0']]);
    expect(tableRows(html, t('import.blindspots.category.caption'))).toHaveLength(10);
    expect(text).toContain('Every one of the 56 US states, DC and territories has 0 in every column.');
    expectAccessibleTables(html);
  });

  it('目录不到 40 条（真实目录上线时就是这样）：不显示任何发现；有依据；有分布表；说明这些表只是现有收录', () => {
    const report = buildBlindSpotReport({ opportunities: normalCatalog().slice(0, 30), evaluation_date: EVAL_DATE });
    expect(report.catalog.status).toBe('insufficient');
    const html = render(report);
    const text = textOf(html);
    expect(html).toContain(`>${t('import.blindspots.insufficient.heading')}</h2>`);
    expect(text).toContain(t('import.blindspots.insufficient.body'));
    expect(text).toContain(t('import.blindspots.based_on'));
    expect(text).toContain(
      'Verified opportunities counted: 30 (29 checked on official sites, 1 from trusted listing sites). At least 40 are needed before this page points to any gap.',
    );
    expect(text).toContain('Date used: 2026-12-01.');
    // 没有发现：没有发现小节，没有 h3，没有任何发现的标题。
    expect(report.findings).toEqual([]);
    expect(html).not.toContain(t('import.blindspots.findings.heading'));
    expect(html).not.toContain('<h3');
    expect(text).not.toContain('no online opportunities in the catalog');
    // 不下结论：整份目录那一条。
    expect(text).toContain(t('import.blindspots.not_concluded.heading'));
    expect(text).toContain('The whole catalog: verified opportunities counted 30, needed at least 40.');
    // 分布表照常（如实的计数），并说明只是现有收录。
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
    // 每条发现的依据都在它的标题之后、下一条发现的标题之前，一条不少。
    const decoded = decode(html);
    report.findings.forEach((f, i) => {
      const start = decoded.indexOf(`>${say(findingTitleLine(f, t))}</h3>`);
      const next = i + 1 < report.findings.length ? decoded.indexOf(`>${say(findingTitleLine(report.findings[i + 1], t))}</h3>`) : decoded.length;
      const item = decoded.slice(start, next);
      expect(f.basis.length, f.code).toBeGreaterThan(0);
      for (const b of f.basis) expect(item, `${f.code} ${b.code}`).toContain(say(basisLine(b, t)));
    });
  });

  it('三种发现都在：两个没有线上的类别、美国州的汇总（56 个，州代码原样）', () => {
    expect(text).toContain('Internship: no online opportunities in the catalog');
    expect(text).toContain('Summer program: no online opportunities in the catalog');
    expect(text).toContain(t('import.blindspots.finding.us_states_few_local.title'));
    expect(text).toContain('This looks at all 56 US states, DC and territories.');
    expect(text).toContain('With at least 1 but no more than 1 (1): MA.');
    expect(text).toMatch(/With none \(52\): AL, AK, AZ, AR, /);
  });

  it('不下结论：形式已知的条数不到门槛的类别', () => {
    expect(text).toContain('Competition: of its 3 opportunities, the number with a known format is 2, and at least 3 are needed.');
    expect(text).toContain('Fellowship: of its 3 opportunities, the number with a known format is 0');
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
    expect(places.find((r) => r.header === 'CA (US)')!.cells).toEqual(['6', '1', '0']);
    expect(places.find((r) => r.header === 'CA (country)')!.cells).toEqual(['1', '0', '0']);
    expect(places.find((r) => r.header === t('import.blindspots.places.location_unknown'))!.cells).toEqual(['0', '0', '4']);
    expect(tableRows(html, t('import.blindspots.online.caption')).map((r) => r.cells[0])).toEqual(['22', '2', '0']);
    expect(tableRows(html, t('import.blindspots.excluded.caption'))).toEqual([
      { header: 'Deadline before 2026-12-01', cells: ['1'] },
      { header: t('import.blindspots.excluded.sample'), cells: ['1'] },
      { header: t('import.blindspots.excluded.unverified_source'), cells: ['1'] },
    ]);
    expect(text).toContain(t('import.blindspots.catalog.totals', { input_total: 46, counted: 43 }));
    expectAccessibleTables(html);
  });

  it('没有名单：没有地区对照小节', () => {
    expect(report.roster).toBeNull();
    expect(html).not.toContain(t('import.blindspots.roster.heading'));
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
    expect(html).not.toContain(t('import.blindspots.roster.caption'));
    expect(text).not.toContain(t('import.protected.rule', { min: 10 }));
  });

  it('有小地区：TX（3 人）与为保护它而一起不显示的 MA（12 人）在页面上都没有人数；显示的地区有确切人数；规则在表下', () => {
    const report = rosterReport();
    const html = render(report);
    const text = textOf(html);
    const rows = tableRows(html, t('import.blindspots.roster.caption'));
    expect(rows.map((r) => r.header)).toEqual(['MA (US)', 'TX (US)', 'CA (country)']);
    const byPlace = new Map(rows.map((r) => [r.header, r.cells]));
    expect(byPlace.get('MA (US)')).toEqual([TOO_FEW, '1', '0', '0', t('import.blindspots.roster.status.count_hidden')]);
    expect(byPlace.get('TX (US)')).toEqual([TOO_FEW, '1', '2', '0', t('import.blindspots.roster.status.count_hidden')]);
    expect(byPlace.get('CA (country)')).toEqual(['15', '1', '0', '0', t('import.blindspots.roster.status.flagged')]);
    // 人数不显示的地区：没有任何一句带出它的人数。
    expect(text).not.toMatch(/students are in (MA|TX) \(US\)/);
    expect(text).not.toMatch(/\b(12|3) of your 30 students/);
    for (const n of report.not_concluded.filter((x) => x.code === 'roster_region_count_hidden')) {
      expect(text).toContain(say(notConcludedLine(n, t)));
    }
    // 显示的地区：发现只并列两个数，依据里有名单人数（不是需求）。
    expect(text).toContain('CA (country): few in-person or hybrid opportunities in the catalog');
    expect(text).toContain('Students in your list who are here: 15. In-person opportunities in the catalog here: 1. Hybrid opportunities in the catalog here: 0.');
    expect(text).toContain('Your list: 15 of your 30 students are in CA (country).');
    expect(text.split(t('import.protected.rule', { min: 10 })).length - 1).toBe(1);
    expect(html).toContain(`aria-label="${t('import.blindspots.roster.region')}"`);
    expectAccessibleTables(html);
  });

  it('地区不明的学生：一行「Place not known」，目录计数格子写 Not applicable；不下结论里说人数（可以显示时）', () => {
    const report = unknownRegionReport();
    const html = render(report);
    const row = tableRows(html, t('import.blindspots.roster.caption')).find((r) => r.header === t('import.blindspots.place.unknown'))!;
    const na = t('import.blindspots.roster.not_applicable');
    expect(row.cells).toEqual(['12', na, na, na, t('import.blindspots.roster.status.region_unknown')]);
    expect(textOf(html)).toContain('Students in your list with no known place: 12. Without a place, they are not compared.');
  });

  it('目录数据不足、名单够大：地区照常列出（人数受保护），状态是「目录数据不足」，没有发现', () => {
    const report = buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE, roster: { rows: rosterRowsOf(12) } });
    const html = render(report);
    const rows = tableRows(html, t('import.blindspots.roster.caption'));
    expect(rows).toEqual([{ header: 'CA (US)', cells: ['12', '0', '0', '0', t('import.blindspots.roster.status.catalog_insufficient')] }]);
    expect(html).not.toContain('<h3');
  });
});

/** n 行加州学生（只填 country / state）。 */
function rosterRowsOf(n: number) {
  return Array.from({ length: n }, () => ({ country: 'US', state: 'CA' }));
}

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

  it('只有 page.tsx import lib/data；客户端组件与它 import 的文件都不 import 示例场景或 data/*.json', () => {
    for (const { file, src } of sources) {
      if (file !== 'page.tsx') expect(src, file).not.toMatch(/@\/lib\/data["']/);
      expect(src, file).not.toMatch(/lib\/joint\/scenarios|@\/data\/|\.json["']/);
    }
    expect(read('./page.tsx')).toMatch(/catalogOpportunities\(\{ demo: false \}\)\.map\(slimOpportunity\)/);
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

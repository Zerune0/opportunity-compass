/**
 * 导入名单上的两份报告（C2）渲染成静态 HTML 后的检查（node 环境，没有 DOM）：
 * - 8 名学生：障碍汇总的表格里每格都是「0」或「fewer than 10」（包括「现在可达」）；总数行只有名单的大小是确切的；
 *   一句话说明为什么；表格有表题、表头有 scope。
 * - 对抗性的名单（重叠的分组、两样都缺的小组）：两份报告渲染出来的文字里没有任何小组的确切人数。
 * - 50 名学生：What-if 结果里的档位与 runImportedWhatIf 的视图逐个对得上；「仍未覆盖」每个原因只有一个档位（对数），
 *   没有学生数一列；整段标记里没有「sample」；没有「回到学生端的桥」；复核各项只有名称。
 * - 第 3 步：基线对比来自 runImportedBaselines（还在算时「Computing…」，名单太大时一句说明）；假设开头是 lib 的说明代码。
 * - 服务器端渲染时（还没读本机数据）两个客户端组件只显示「正在读」与去导入页的链接，没有任何结果。
 * - 数据来源选择是两个链接，当前的 aria-current="page"。
 * - 源码守卫：导入名单的组件只用受保护的视图类型，不 import 未保护的内部函数、示例场景、lib/data，不直接碰存储。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { summarizeImportedBarriers } from '@/lib/joint/barrier-report-imported';
import { defaultWhatIfInput } from '@/lib/joint/whatif';
import { runImportedBaselines, runImportedWhatIf, type ImportedWhatIfView } from '@/lib/joint/whatif-imported';
import { formatImportMessage } from '../import/text';
import type { ImportMessageKey } from '../import/messages.en';
import OrganizerShell from '../organizer-shell';
import BarrierShell from '../barriers/barrier-shell';
import { ImportedBarrierReport } from './barrier-tables';
import ImportedBarriers from './barriers-imported';
import { bandText, measureNames, netText, noteLine, protectedRuleLine } from './present';
import { resetSettings, resolveSettings } from './settings';
import { SourceChoice } from './source-choice';
import { READY, importRows, type RosterRow } from '@/lib/joint/testing/imported-fixtures';
import { EVAL_DATE, fullSettings, recordOf } from './test-lines';
import ImportedWhatIf from './what-if-imported';
import { ImportedReference, ImportedResults, RESULTS_HEADING_ID } from './whatif-results';

afterEach(() => resetSettings());

/** 档位的文字（与页面同一个写法）。 */
const bt = (b: Parameters<typeof bandText>[1]) => bandText(formatImportMessage, b);
const RULE = formatImportMessage(protectedRuleLine().key, protectedRuleLine().values);
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const textOf = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const kindLabel = (kind: string) => formatImportMessage(`import.whatif.uncovered_kind.${kind}` as ImportMessageKey);

/** 每个表格行：行头文字与各数据格子的文字。 */
function tableRows(html: string): { header: string; cells: string[] }[] {
  const out: { header: string; cells: string[] }[] = [];
  for (const tbody of html.match(/<tbody>[\s\S]*?<\/tbody>/g) ?? []) {
    for (const tr of tbody.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []) {
      const header = textOf(tr.match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? '');
      const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1]));
      out.push({ header, cells });
    }
  }
  return out;
}

/**
 * n 名学生的场景（fullSettings）。名单不到 10 人时不设年级范围：年级范围排除了一些人、只留下不到 10 名学生时，
 * 这次查询不给任何结果（programScopeProblems）。
 */
function scenarioFor(n: number) {
  const record = recordOf(n);
  const settings = fullSettings();
  const r = resolveSettings(n < 10 ? { ...settings, program: { ...settings.program, gradeMin: '', gradeMax: '' } } : settings, record.rows, EVAL_DATE, []);
  if (r.scenario === null) throw new Error('settings did not resolve');
  return r.scenario;
}

describe('障碍汇总（导入的名单）', () => {
  it('8 名学生：表格里一个数字都没有（包括「现在可达」）；总数行只有名单的大小；一句话说明为什么', () => {
    const summary = summarizeImportedBarriers(scenarioFor(8));
    expect(summary.small_list).toBe(true);
    const html = renderToStaticMarkup(createElement(ImportedBarrierReport, { summary, evaluationDate: EVAL_DATE }));
    const rows = tableRows(html);
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.some((r) => r.header === formatImportMessage('import.barriers.summary.reachable'))).toBe(true);
    for (const row of rows) {
      for (const cell of row.cells) {
        // 每个计数格子只能是「0」或「fewer than 10」（其余的格子是「为什么」的按钮）。
        // 计数只能是「0」或「fewer than 10」：去掉这两种写法后不剩任何数字。
        expect(cell.replace(/fewer than 10/g, '').replace(/\b0\b/g, ''), `${row.header}: ${cell}`).not.toMatch(/\d/);
        expect(cell, `${row.header}: empty cell`).not.toBe('');
      }
    }
    const text = textOf(html);
    expect(text).toContain(formatImportMessage('import.protected.all_suppressed', { min: 10 }));
    // 规则只说一次。
    expect(text.split(RULE).length - 1).toBe(1);
    // 名单的大小照常显示（在总数行，不在表格里）；现在可达的对数只有档位。
    expect(text).toContain(formatImportMessage('import.barriers.totals', { students: 8, opportunities: 1, pairs: 8, date: EVAL_DATE }));
    expect(['zero', 'fewer_than']).toContain(summary.R0_count.kind);
    expect(text).toContain(formatImportMessage('import.barriers.reachable_now_total', { count: bt(summary.R0_count) }));
    // 表格：每张都有表题，表头格子都有 scope。
    expect((html.match(/<table/g) ?? []).length).toBe((html.match(/<caption/g) ?? []).length);
    const ths = html.match(/<th(?:\s[^>]*)?>/g) ?? [];
    expect(ths.length).toBeGreaterThan(30);
    for (const th of ths) expect(th).toMatch(/scope="(col|row)"/);
    // 不是示例：没有「Sample data」那两句，也不叫示例学生 / 示例场景。
    expect(html).not.toMatch(/Sample data|sample student|sample scenario/i);
  });

  it('总数行的「现在可达」与 What-if 的「Reachable before」是同一个档位', () => {
    const scenario = scenarioFor(30);
    const summary = summarizeImportedBarriers(scenario);
    const view = runImportedWhatIf(scenario, defaultWhatIfInput(scenario));
    expect(summary.R0_count).toEqual(view.R0_count);
    expect(summary.summary.reachable_now).toEqual(view.R0_count);
  });

  it('30 名学生：每格是一个档位（0、fewer than 10、10–19……），与 lib 的结果一致', () => {
    const summary = summarizeImportedBarriers(scenarioFor(30));
    expect(summary.small_list).toBe(false);
    const html = renderToStaticMarkup(createElement(ImportedBarrierReport, { summary, evaluationDate: EVAL_DATE }));
    const eligible = summary.eligibility[0].pairs;
    const row = tableRows(html).find((r) => r.header === summary.eligibility[0].label)!;
    expect(row.cells[0]).toBe(bt(eligible));
    const readWhy = formatImportMessage('import.report.read_why');
    for (const r of tableRows(html)) {
      for (const c of r.cells) expect(/^(0|fewer than 10|\d+0–\d+9)$/.test(c) || c.includes('—') || c.includes(readWhy), `${r.header}: ${c}`).toBe(true);
    }
    expect(textOf(html)).not.toContain(formatImportMessage('import.protected.all_suppressed', { min: 10 }));
  });
});

describe('What-if（导入的名单）', () => {
  const scenario = scenarioFor(50);
  const view: ImportedWhatIfView = runImportedWhatIf(scenario, defaultWhatIfInput(scenario));
  const baselines = runImportedBaselines(scenario, defaultWhatIfInput(scenario));
  const names = measureNames(fullSettings(), formatImportMessage);
  const results = renderToStaticMarkup(createElement(ImportedResults, { view, names }));
  const reference = renderToStaticMarkup(createElement(ImportedReference, { view, baselines }));

  it('方案总数只有档位：状态、G / L、N 的比较、方案前后可达、成本范围、每项措施服务的人数', () => {
    const text = textOf(results);
    expect(text).toContain(formatImportMessage('import.whatif.status', { status: view.status_label, code: view.status }));
    expect(text).toContain(`${formatImportMessage('import.whatif.r0')} ${bt(view.R0_count)}`);
    expect(text).toContain(`${formatImportMessage('import.whatif.r1')} ${bt(view.R1_count)}`);
    expect(text).toContain(`${formatImportMessage('import.whatif.g')} ${bt(view.G)}`);
    expect(text).toContain(`${formatImportMessage('import.whatif.n')} ${netText(formatImportMessage, view.net)}`);
    expect(view.selected.length).toBeGreaterThan(0);
    for (const s of view.selected) expect(text).toContain(`students served ${bt(s.students_served)};`);
    expect(text).toContain(RULE);
    expect(text).toContain(formatImportMessage('import.protected.per_query'));
    expect(text).toContain(formatImportMessage('import.whatif.verification_passed'));
    // 求解状态播报给读屏软件；结果标题可以接收焦点（算完后焦点移到这里）。
    expect(results).toMatch(/aria-live="polite"/);
    expect(results).toMatch(new RegExp(`<h2 id="${RESULTS_HEADING_ID}" tabindex="-1"`));
  });

  it('达到搜索上限时醒目地说「搜索提前停止，不是证明过的最好方案」；用了贪心方案、规模超过测试范围时各补一句', () => {
    const plain = textOf(results);
    expect(plain).not.toContain(formatImportMessage('import.whatif.search_limit'));
    const stopped: ImportedWhatIfView = {
      ...view,
      status: 'SEARCH_LIMIT_REACHED',
      status_label: 'Search limit reached',
      search: { limit_reached: true, greedy_used: true },
      size_warning: { pairs: 42000, tested_pairs: 40000 },
    };
    const html = renderToStaticMarkup(createElement(ImportedResults, { view: stopped, names }));
    const text = textOf(html);
    expect(text).toContain(formatImportMessage('import.whatif.search_limit'));
    expect(text).toContain('This is the best plan it found, not a proven best plan.');
    expect(text).toContain(formatImportMessage('import.whatif.search_limit_greedy'));
    expect(text).toContain(formatImportMessage('import.whatif.size_warning', { pairs: 42000, tested: 40000 }));
    // 在状态框里（醒目），用粗体。
    expect(html).toMatch(/<p class="mt-2 font-semibold">The search stopped early/);
  });

  it('复核各项只有名称与是否通过（没有 detail 句子）', () => {
    const items = [...results.matchAll(/<li class="break-words font-medium">([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1]));
    expect(items).toEqual(view.verification.checks.map((c) => formatImportMessage(c.passed ? 'import.whatif.check_passed' : 'import.whatif.check_failed', { label: c.label })));
  });

  it('「仍未覆盖」：总对数、没有可达机会的学生数与每个原因都是档位（对数），没有学生数一列', () => {
    const text = textOf(results);
    const u = view.uncovered!;
    expect(text).toContain(`${formatImportMessage('import.whatif.uncovered_pairs_label')} ${bt(u.pairs)}`);
    expect(text).toContain(`${formatImportMessage('import.whatif.uncovered_none_label')} ${bt(u.students_with_none_reachable)}`);
    const rows = tableRows(results);
    for (const r of u.reasons) {
      const row = rows.find((x) => x.header === kindLabel(r.kind))!;
      expect(row.cells).toEqual([bt(r.pairs)]);
    }
    expect(results).not.toContain('>Students<');
  });

  it('不叫「sample」，没有回到学生端的桥；结果标为模拟', () => {
    for (const html of [results, reference]) {
      expect(html).not.toMatch(/sample/i);
      // 「回到学生端的桥」的标题与按钮（../student-bridge.tsx）不出现。
      expect(html).not.toMatch(/Send approved support|Write simulated support|loaded sample profile/i);
    }
    expect(textOf(results)).toContain(formatImportMessage('import.whatif.results_heading'));
    expect(textOf(reference)).toContain(formatImportMessage('import.whatif.reference_heading'));
  });

  it('第 3 步：基线对比每一行都在，带表题与横向滚动区域的标签；说明代码换成目录里的文字', () => {
    if (baselines.status !== 'ok') throw new Error(`expected baselines, got ${baselines.status}`);
    expect(reference).toContain(`<caption class="pb-1 text-left font-semibold">${formatImportMessage('import.whatif.baselines_caption')}</caption>`);
    expect(reference).toContain(`aria-label="${formatImportMessage('import.whatif.baselines_region')}"`);
    for (const row of baselines.baselines.rows) expect(decode(reference)).toContain(row.label);
    for (const n of baselines.baselines.note_codes) expect(decode(reference)).toContain(formatImportMessage(noteLine(n).key, noteLine(n).values));
  });

  it('第 3 步：基线表只有复核后的数，没有「声称可达」一列；说明讲清楚为什么不显示声称的数', () => {
    if (baselines.status !== 'ok') throw new Error(baselines.status);
    const headers = [...(reference.match(/<thead>[\s\S]*?<\/thead>/)?.[0] ?? '').matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]));
    expect(headers).toEqual([
      'Approach',
      'Executable check',
      'Verified reachable (pairs)',
      'New G',
      'Lost L',
      'Net change N',
      'Cost',
      'After first-come-first-served truncation',
      'Meets organizer requirements',
    ]);
    expect(reference).not.toMatch(/Claimed/i);
    expect(textOf(reference)).toContain(
      'It does not show how many pairs each approach claims it can reach, because that number could reveal a small group of students.',
    );
    // 每行一个格子对一个表头（不可执行的行合并 5 格）。
    for (const row of tableRows(reference)) expect(row.cells.length === 8 || row.cells.length === 4, row.header).toBe(true);
    if (baselines.baselines.withheld_note_count > 0) {
      expect(textOf(reference)).toContain(formatImportMessage('import.whatif.baselines_withheld', { count: baselines.baselines.withheld_note_count }));
    }
  });

  it('50 名学生、3 人年级不够：第 3 步的页面上看不出 47（符合资格的对数）', () => {
    const rows: RosterRow[] = [
      ...Array.from({ length: 3 }, () => ({ ...READY, grade: '8' })),
      ...Array.from({ length: 20 }, () => ({ ...READY, devices: 'smartphone;home_internet' })),
      ...Array.from({ length: 27 }, () => ({ ...READY })),
    ];
    const r = resolveSettings(
      {
        ...fullSettings(),
        program: { ...fullSettings().program, fee: '40' },
        measures: [{ ...fullSettings().measures[0], quantity: '5', fixedCost: '' }],
      },
      importRows(rows),
      EVAL_DATE,
      [],
    );
    if (r.scenario === null) throw new Error('did not resolve');
    const s = r.scenario;
    const b = runImportedBaselines(s, defaultWhatIfInput(s));
    if (b.status !== 'ok') throw new Error(b.status);
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    // 现在可达 27 → 20–29；方案后 32 → 30–39；新增 5 → fewer than 10。
    expect([v.R0_count, v.R1_count, v.G]).toEqual([
      { kind: 'range', low: 20, high: 29 },
      { kind: 'range', low: 30, high: 39 },
      { kind: 'fewer_than', limit: 10 },
    ]);
    const text = textOf(renderToStaticMarkup(createElement(ImportedReference, { view: v, baselines: b })));
    for (const n of [47, 3, 27, 32, 5]) expect(text).not.toMatch(new RegExp(`(^|[^\\d–])${n}([^\\d–]|$)`));
  });

  it('第 3 步：假设说明开头是 lib 的说明代码（导入名单的说法），然后是通用的假设', () => {
    const text = textOf(reference);
    expect(view.assumption_codes.map((n) => n.code)).toContain('data_imported_list');
    for (const n of view.assumption_codes) expect(text).toContain(formatImportMessage(noteLine(n).key, noteLine(n).values));
    expect(text).toContain(formatImportMessage('import.note.data_imported_list'));
    expect(text).toContain(formatImportMessage('import.note.program_no_deadline'));
  });

  it('第 3 步：基线对比还在算时显示「Computing…」（role=status）；名单太大时说不做，并给上限与这份名单的对数', () => {
    const computing = renderToStaticMarkup(createElement(ImportedReference, { view, baselines: null }));
    expect(computing).toMatch(/<p role="status"[^>]*>Computing…<\/p>/);
    const tooLarge = renderToStaticMarkup(createElement(ImportedReference, { view, baselines: { status: 'too_large', pairs: 4000, limit: 3000 } }));
    expect(textOf(tooLarge)).toContain('The comparison is not run for lists with more than 3000 (student, opportunity) pairs. This list has 4000.');
    expect(tooLarge).not.toContain('<table');
    const notAvailable = renderToStaticMarkup(createElement(ImportedReference, { view, baselines: { status: 'not_available' } }));
    expect(notAvailable).not.toContain(formatImportMessage('import.whatif.baselines_heading'));
  });

  it('8 名学生：方案总数与「仍未覆盖」的每个原因都只是「0」或「fewer than 10」', () => {
    const small = scenarioFor(8);
    const v = runImportedWhatIf(small, defaultWhatIfInput(small));
    const html = renderToStaticMarkup(createElement(ImportedResults, { view: v, names }));
    for (const r of v.uncovered!.reasons) expect(['zero', 'fewer_than']).toContain(r.pairs.kind);
    const labels = new Set(v.uncovered!.reasons.map((r) => kindLabel(r.kind)));
    for (const row of tableRows(html).filter((x) => labels.has(x.header))) expect(row.cells[0]).toMatch(/^(0|fewer than 10)$/);
    for (const c of [v.R0_count, v.R1_count, v.G, v.L]) expect(['zero', 'fewer_than']).toContain(c?.kind);
    for (const label of ['import.whatif.r0', 'import.whatif.r1'] as const) expect(textOf(html)).toMatch(new RegExp(`${formatImportMessage(label).replace(/[()]/g, '\\$&')} (0|fewer than 10)`));
    expect(textOf(html)).toContain(formatImportMessage('import.protected.all_suppressed', { min: 10 }));
  });

  it('对抗性名单（40 人：12 人只缺笔记本、3 人两样都缺、10 人只缺交通）：两份报告的文字里没有 3、12、13、15、25 这些确切人数', () => {
    // 线下项目（需要笔记本）+ 借笔记本 + 交通补助（每人 $20 / $50，不限名额），预算 $5000。
    const rows: RosterRow[] = [
      ...Array.from({ length: 12 }, () => ({ ...READY, devices: 'smartphone;home_internet' })),
      ...Array.from({ length: 3 }, () => ({ ...READY, devices: 'smartphone;home_internet', transport: 'none' })),
      ...Array.from({ length: 10 }, () => ({ ...READY, transport: 'none' })),
      ...Array.from({ length: 15 }, () => READY),
    ];
    const settings = fullSettings();
    const r = resolveSettings(
      {
        ...settings,
        program: { ...settings.program, fee: '0', gradeMin: '', gradeMax: '' },
        measures: [
          { ...settings.measures[0], quantity: '', unlimited: true, unitCost: '20', fixedCost: '' },
          { ...settings.measures[1], type: 'transport_subsidy', feeMode: '', amount: '', unitCost: '50', label: '' },
        ],
        budget: '5000',
      },
      importRows(rows),
      EVAL_DATE,
      [],
    );
    if (r.scenario === null) throw new Error(JSON.stringify([r.programProblems, r.measureProblems, r.scenarioProblems]));
    const s = r.scenario;
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    const b = runImportedBaselines(s, defaultWhatIfInput(s));
    const summary = summarizeImportedBarriers(s);
    const pages = [
      renderToStaticMarkup(createElement(ImportedBarrierReport, { summary, evaluationDate: EVAL_DATE })),
      renderToStaticMarkup(createElement(ImportedResults, { view: v, names: {} })),
      renderToStaticMarkup(createElement(ImportedReference, { view: v, baselines: b })),
    ]
      // 去掉评估日期与固定的行名（材料负担的「1–2 items」「3 or more items」）。
      .map((html) => textOf(html).replace(/\b\d{4}-\d{2}-\d{2}\b/g, '').replace(/1–2 items|3 or more items/g, ''));
    for (const text of pages) {
      // 数字只能是：档位的上下界（x0 / x9）、名单大小 40 与对数 40、机会数 1、0、设置里的金额与小时数。
      for (const n of [3, 12, 13, 15, 25]) {
        const m = text.match(new RegExp(`.{0,60}(^|[^\\d.$])${n}([^\\d]|$).{0,40}`));
        expect(m?.[0] ?? null, `${n}`).toBeNull();
      }
    }
  });
});

describe('服务器端渲染（还没读本机数据）', () => {
  it('What-if（正式模式）：没有大标题、没有步骤与结果；只有名单状态「正在读」和去导入页的链接', () => {
    const html = renderToStaticMarkup(createElement(ImportedWhatIf, { demo: false, catalog: [] }));
    expect(textOf(html)).toContain(formatImportMessage('import.saved.checking'));
    expect(html).toMatch(new RegExp(`href="/organizer/import"[^>]*>${formatImportMessage('import.entry.import_link')}</a>`));
    expect(html).not.toContain('<h1');
    expect(html).not.toMatch(/What-if|<table|sample|simulat/i);
  });

  it('What-if（演示模式）：大标题是导入名单的 What-if', () => {
    const html = renderToStaticMarkup(createElement(ImportedWhatIf, { demo: true, catalog: [] }));
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe('Organizer');
    expect(html).toContain(formatImportMessage('import.whatif.heading'));
  });

  it('障碍汇总（正式模式）：没有表格、没有大标题', () => {
    const html = renderToStaticMarkup(createElement(ImportedBarriers, { demo: false, catalog: [] }));
    expect(textOf(html)).toContain(formatImportMessage('import.saved.checking'));
    expect(html).not.toMatch(/<table|<h1|sample|simulat/i);
  });

  it('演示模式的两个外壳：来源由服务器端决定；导入的名单时不渲染示例场景', () => {
    const sample = renderToStaticMarkup(createElement(OrganizerShell, { source: 'sample', entries: [], catalog: [] }));
    expect(sample).toContain('No sample scenarios available.');
    const imported = renderToStaticMarkup(createElement(OrganizerShell, { source: 'imported', entries: [], catalog: [] }));
    expect(imported.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe('Organizer');
    expect(imported).toContain(formatImportMessage('import.whatif.heading'));
    expect(imported).not.toContain('No sample scenarios available.');
    const barriersSample = renderToStaticMarkup(createElement(BarrierShell, { source: 'sample', sample: createElement('p', null, 'sample-marker'), catalog: [] }));
    expect(barriersSample).toContain('sample-marker');
    const barriersImported = renderToStaticMarkup(createElement(BarrierShell, { source: 'imported', sample: createElement('p', null, 'sample-marker'), catalog: [] }));
    expect(barriersImported).not.toContain('sample-marker');
    expect(barriersImported).toContain(`>${formatImportMessage('import.barriers.heading')}</h1>`);
  });

  it('数据来源选择：两个链接（换来源回到第 1 步），当前的 aria-current="page"，说明连在 aria-describedby 上', () => {
    const html = renderToStaticMarkup(createElement(SourceChoice, { source: 'imported', path: '/organizer/barriers' }));
    expect(html).toMatch(/<nav aria-labelledby="data-source-label" aria-describedby="data-source-hint"/);
    const links = [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].map((m) => ({ attrs: m[1], text: m[2].replace(/<[^>]*>/g, '') }));
    expect(links.map((l) => l.text)).toEqual([formatImportMessage('import.source.sample'), formatImportMessage('import.source.imported')]);
    expect(links[0].attrs).toContain('href="/organizer/barriers"');
    expect(links[0].attrs).not.toContain('aria-current');
    expect(links[1].attrs).toContain('href="/organizer/barriers?source=imported"');
    expect(links[1].attrs).toContain('aria-current="page"');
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
  const shells = ['../organizer-shell.tsx', '../barriers/barrier-shell.tsx', '../steps.ts'].map((f) => ({ file: f, src: read(f) }));

  it('只用受保护的视图：不 import 未保护的内部函数或示例场景用的报告函数', () => {
    for (const { file, src } of [...sources, ...shells]) {
      for (const name of ['computeWhatIf', 'tallyBarriers', 'protectBarrierCells', 'runWhatIf', 'runWhatIfWithPlan', 'summarizeBarriers(', 'compareBaselines', 'runImportedBaselinesWithLimit']) {
        expect(src, `${file} ${name}`).not.toContain(name);
      }
    }
  });

  it('不 import lib/data、lib/joint/scenarios 或 data/*.json；不直接碰浏览器存储、网络或 console', () => {
    const forbidden = [/@\/lib\/data["']/, /lib\/joint\/scenarios/, /@\/data\//, /localStorage/, /sessionStorage/, /indexedDB/, /document\.cookie/, /\bfetch\(/, /XMLHttpRequest/, /sendBeacon/, /\bconsole\./, /Math\.random/];
    for (const { file, src } of [...sources, ...shells]) for (const re of forbidden) expect(src, `${file} ${re}`).not.toMatch(re);
  });

  it('只有 ../today.ts 读时钟（日期由页面取了再交给 lib）', () => {
    for (const { file, src } of [...sources, ...shells]) expect(src, file).not.toMatch(/new Date\b|Date\.now/);
    expect(read('../today.ts')).toMatch(/new Date\(\)/);
  });

  it('结果组件只接受受保护的视图类型', () => {
    const results = read('./whatif-results.tsx');
    expect(results).toMatch(/export function ImportedResults\(\{ view, names \}: \{ view: ImportedWhatIfView;/);
    expect(results).toMatch(/export function ImportedReference\(\{ view, baselines \}: \{ view: ImportedWhatIfView; baselines: ImportedBaselinesResult \| null \}\)/);
    expect(results).not.toMatch(/\bWhatIfView\b/);
    const tables = read('./barrier-tables.tsx');
    expect(tables).toMatch(/summary: ProtectedBarrierSummary/);
    expect(tables).not.toMatch(/\bBarrierSummary\b/);
  });

  it('计算不在渲染里同步做：What-if、基线对比、障碍汇总都在 setTimeout 里算（先显示「Computing…」）', () => {
    const whatIf = read('./what-if-imported.tsx');
    expect(whatIf).toMatch(/window\.setTimeout\(\(\) => setComputed\(\{ scenario, view: whatIfFor\(scenario\) \}\)\)/);
    expect(whatIf).toMatch(/window\.setTimeout\(\(\) => setBaselines\(\{ scenario, result: baselinesFor\(scenario\) \}\)\)/);
    expect(whatIf).not.toMatch(/useMemo\([^)]*whatIfFor/);
    const barriers = read('./barriers-imported.tsx');
    expect(barriers).toMatch(/window\.setTimeout\(\(\) => setComputed\(\{ scenario, summary: summaryFor\(scenario\) \}\)\)/);
    expect(barriers).not.toMatch(/useMemo\([^)]*summarizeImportedBarriers/);
  });

  it('第 1 步的设置不写任何存储（没有 lib/store 的写函数）', () => {
    expect(read('./settings.ts')).not.toMatch(/@\/lib\/store/);
    expect(read('./what-if-imported.tsx')).not.toMatch(/@\/lib\/store/);
  });
});

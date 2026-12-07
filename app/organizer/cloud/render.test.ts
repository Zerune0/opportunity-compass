/**
 * 主办方云端页（C6）渲染成静态 HTML 后的检查（node 环境，没有 DOM；界面组件 ./cloud-view 只吃普通状态对象）：
 * - 四种状态：没配置云端（一句说明 + 去导入页，没有任何控件）、没登录（说明登录后多了什么 + 去 /account）、
 *   不是主办方（只有一句，什么都不列）、主办方（四个小节，各有 h2）；另有「正在查」与「读账号失败」。
 * - 名单不到 10 人：说这么小的名单不能保存，没有标题框和保存按钮；没有名单、没有 What-if 设置时各一句和链接。
 * - 学生自述的结果：被压制的格子写「hidden: fewer than 10 students」，不给数字；整个月被压制时一句话、没有表。
 * - 模拟结果与学生自述分开：打开的汇总是一个小节（标题说是模拟结果，用导入名单障碍汇总的表格），学生自述是另一个
 *   小节（自己的边框和标题），说明（标签 + 合同原文）在学生自述小节里、在数字上面，不在模拟结果的小节里。
 * - 页面上没有任何账号 id：成员只写「Member n, joined …」和（owner / you）；移除按钮也只用编号。
 * - 无障碍：一个 h1；每个输入框和下拉框都有 label；状态行在 role="status" 里；表格有表题（中性的，表里有自述和模拟两列）、
 *   表头有 scope，滚动区域由表题命名；删除、移除、离开的确认在页面里（不是 window.confirm），由问题句命名。
 * - 不是主办方但以前存过汇总：「没有主办方权限」一句下面是只能删除的清单；没有或读不到时什么都不多显示。
 * - 从右往左的标题、团队名（带数字）：嵌进句子和属性时包 FSI … PDI，单独出现时在 <bdi> 或 dir="auto" 的选项里。
 * - 中文、西班牙文下的 lang 见 ./lang.test.ts。
 * - 容器（./cloud-page）在服务器端渲染时：没配置云端 → 「不可用」那一句；配置了 → 「正在查登录」，没有别的；
 *   导入页上的入口链接只在配置了云端时出现。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarizeImportedBarriers } from '@/lib/joint/barrier-report-imported';
import type { OrganizerSummaryListItem, OrganizerTeam } from '@/lib/organizer-cloud/client';
import { buildCloudSummary } from '@/lib/organizer-cloud/summary';
import { outcomeSummary } from '@/lib/organizer-cloud/test-fixtures';
import { aggregateOutcomeSummaries, OUTCOME_AGGREGATE_DISCLAIMER, type OutcomeAggregate } from '@/lib/outcomes';
import type { ImportMessageKey } from '../import/messages.en';
import { formatImportMessage } from '../import/text';
import { resolveSettings } from '../imported/settings';
import { EVAL_DATE, fullSettings, recordOf } from '../imported/test-lines';
import { CloudView } from './cloud-view';
import {
  IDLE_ACTIONS,
  LOADING,
  failed,
  leftoverItems,
  ready,
  sharedLine,
  summaryDeletedLine,
  summaryItems,
  teamView,
  type CloudViewState,
  type LeftoverView,
  type OrganizerView,
} from './present';

const t = (key: ImportMessageKey, values?: Record<string, string | number>) => formatImportMessage(key, values);
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** 看得见的文字（双向文字的隔离符 FSI / PDI 看不见，去掉；它们由 bidi 的测试单独检查）。 */
const textOf = (html: string) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/[⁨⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const render = (state: CloudViewState) => renderToStaticMarkup(createElement(CloudView, { state, actions: IDLE_ACTIONS }));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 页面上的每个 <section aria-labelledby>：标题文字与整段标记（按嵌套配对）。 */
function sections(html: string): { heading: string; html: string }[] {
  const out: { heading: string; html: string }[] = [];
  for (const m of html.matchAll(/<section aria-labelledby="([^"]+)"/g)) {
    const start = m.index ?? 0;
    const re = /<section\b|<\/section>/g;
    re.lastIndex = start;
    let depth = 0;
    let end = html.length;
    for (let tag = re.exec(html); tag !== null; tag = re.exec(html)) {
      depth += tag[0] === '</section>' ? -1 : 1;
      if (depth === 0) {
        end = tag.index + tag[0].length;
        break;
      }
    }
    const body = html.slice(start, end);
    const heading = new RegExp(`<h2 id="${escapeRe(m[1])}"[^>]*>([\\s\\S]*?)</h2>`).exec(body)?.[1] ?? '';
    out.push({ heading: textOf(heading), html: body });
  }
  return out;
}
function section(html: string, heading: string): string {
  const found = sections(html).filter((s) => s.heading === heading);
  if (found.length !== 1) throw new Error(`expected one section "${heading}", found ${found.length}`);
  return found[0].html;
}

/** 每个表格行：行头文字与各数据格子的文字。 */
function tableRows(html: string): { header: string; cells: string[] }[] {
  return (html.match(/<tbody>[\s\S]*?<\/tbody>/g) ?? []).flatMap((tbody) =>
    (tbody.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).map((tr) => ({
      header: textOf(tr.match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1] ?? ''),
      cells: [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => textOf(m[1])),
    })),
  );
}

/** 无障碍的通用检查。 */
function expectAccessible(html: string) {
  expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
  const labelled = new Set([...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
    const id = /\bid="([^"]+)"/.exec(m[0])?.[1];
    expect(id !== undefined && labelled.has(id), m[0]).toBe(true);
  }
  expect((html.match(/<table/g) ?? []).length).toBe((html.match(/<caption/g) ?? []).length);
  for (const th of html.match(/<th(?:\s[^>]*)?>/g) ?? []) expect(th).toMatch(/scope="(col|row)"/);
  for (const b of html.match(/<button\b[^>]*>/g) ?? []) expect(b).toMatch(/type="(button|submit)"/);
  // Links only go to other pages.
  for (const a of html.match(/<a\b[^>]*>/g) ?? []) expect(a).toMatch(/href="\/[^"]*"/);
}

// ───────────────────────────── 测试数据（全部虚构） ─────────────────────────────

const ME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const THIRD = '00000000-0000-4000-8000-0000000000c3';
const TEAM = '11111111-1111-4111-8111-111111111111';
const TEAM2 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333331';
const S2 = '33333333-3333-4333-8333-333333333332';
const S3 = '33333333-3333-4333-8333-333333333333';
const CODE = '44444444-4444-4444-8444-444444444444';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

function cloudOf(n: number) {
  const record = recordOf(n);
  const r = resolveSettings(fullSettings(), record.rows, EVAL_DATE, []);
  if (r.scenario === null) throw new Error('settings did not resolve');
  const cloud = buildCloudSummary(summarizeImportedBarriers(r.scenario), EVAL_DATE);
  if (cloud === null) throw new Error('no cloud summary');
  return cloud;
}
const CLOUD = cloudOf(50);

const TEAMS: OrganizerTeam[] = [
  {
    id: TEAM,
    name: 'Spring mentors',
    created_at: '2026-11-02T10:00:00Z',
    my_role: 'owner',
    members: [
      { account_id: ME, role: 'owner', joined_at: '2026-11-02T10:00:00Z' },
      { account_id: OTHER, role: 'member', joined_at: '2026-11-05T09:00:00+00:00' },
      { account_id: THIRD, role: 'member', joined_at: '2026-11-20T18:30:00.123456+00:00' },
    ],
  },
  {
    id: TEAM2,
    name: 'Coaches',
    created_at: '2026-11-03T10:00:00Z',
    my_role: 'member',
    members: [
      { account_id: OTHER, role: 'owner', joined_at: '2026-11-03T10:00:00Z' },
      { account_id: ME, role: 'member', joined_at: '2026-11-04T10:00:00Z' },
    ],
  },
];
const LIST: OrganizerSummaryListItem[] = [
  { id: S1, team_id: TEAM, title: 'Fall list', label: { evaluation_date: '2026-12-02', students: 50 }, created_at: '2026-12-02T10:00:00Z', mine: true },
  // Someone else's summary: the database gives no title, the page shows a label made of fixed fields.
  { id: S2, team_id: TEAM2, title: null, label: { evaluation_date: '2026-11-28', students: 31 }, created_at: '2026-12-01T10:00:00Z', mine: false },
  { id: S3, team_id: null, title: 'Draft', label: { evaluation_date: '2026-11-30', students: 12 }, created_at: '2026-11-30T10:00:00Z', mine: true },
];

/**
 * 2026-11：12 名学生分享；「发现新机会」每人 2（自述 24），「提交申请」只有 3 名学生有（被压制），
 * 其余自述各 1（12），模拟一律 0。
 */
const MONTH: OutcomeAggregate = aggregateOutcomeSummaries(
  Array.from({ length: 12 }, (_, i) =>
    outcomeSummary('2026-11', (cell) => {
      if (cell >= 10) return 0; // categories
      if (cell % 2 === 1) return 0; // simulated
      if (cell === 0) return 2; // discovered_new, self-reported
      if (cell === 6) return i < 3 ? 1 : 0; // applied, self-reported
      return 1;
    }),
  ),
);
/** 只有 4 名学生分享的月份：整个月被压制。 */
const SMALL_MONTH: OutcomeAggregate = aggregateOutcomeSummaries(Array.from({ length: 4 }, () => outcomeSummary('2026-10', () => 3)));

function organizer(over: Partial<OrganizerView> = {}): CloudViewState {
  const view: OrganizerView = {
    busy: false,
    formsVersion: 0,
    save: { panel: { kind: 'ready', cloud: CLOUD }, notice: null },
    summaries: { list: ready(summaryItems(LIST, TEAMS)), open: null, confirmDelete: null, notice: null },
    teams: { list: ready(TEAMS.map((team) => teamView(team, ME, null))), confirm: null, notice: null },
    outcomes: { months: ready(['2026-11', '2026-10']), month: { period: '2026-11', data: ready(MONTH) } },
    ...over,
  };
  return { kind: 'organizer', organizer: view };
}
const withPanel = (panel: OrganizerView['save']['panel']) => organizer({ save: { panel, notice: null } });

const SAVE = t('import.cloud.save.heading');
const LIST_HEADING = t('import.cloud.list.heading');
const TEAMS_HEADING = t('import.cloud.teams.heading');
const OUTCOMES = t('import.cloud.outcomes.heading');

// ───────────────────────────── 测试 ─────────────────────────────

describe('the four states', () => {
  it('cloud not configured: one sentence and a link back to the import page, nothing else', () => {
    const html = render({ kind: 'not_configured' });
    const text = textOf(html);
    expect(text).toContain(t('import.cloud.heading'));
    expect(text).toContain('Cloud saving is not set up on this site, so everything stays in this browser.');
    expect(html).toContain('href="/organizer/import"');
    expect(html).not.toMatch(/<section|<button|<input|<select|<form/);
    expectAccessible(html);
  });

  it('signed out: what signing in adds, and a link to the account page', () => {
    const html = render({ kind: 'signed_out' });
    expect(textOf(html)).toContain(t('import.cloud.signed_out'));
    expect(html).toMatch(/<a[^>]*href="\/account"[^>]*>Sign in on the account page<\/a>/);
    expect(html).not.toMatch(/<section|<button|<input|<form/);
    expectAccessible(html);
  });

  it('signed in, not an organizer: no organizer access, given by the site team; nothing else shown', () => {
    const html = render({ kind: 'not_organizer', leftover: null });
    const text = textOf(html);
    expect(text).toBe(
      `${t('import.cloud.back_link')} ${t('import.cloud.heading')} This account does not have organizer access. Organizer access is given by the site team.`,
    );
    expect(html).not.toMatch(/<section|<button|<input|<form|<table/);
    expectAccessible(html);
  });

  it('organizer: four labelled sections, each with an h2', () => {
    const html = render(organizer());
    expect(sections(html).map((s) => s.heading)).toEqual([SAVE, LIST_HEADING, TEAMS_HEADING, OUTCOMES]);
    expect(textOf(html)).toContain(t('import.cloud.intro'));
    expectAccessible(html);
    // Every section has a status line.
    for (const h of [SAVE, LIST_HEADING, TEAMS_HEADING]) expect(section(html, h)).toContain('role="status"');
  });

  it('checking and account errors', () => {
    expect(render({ kind: 'checking' })).toMatch(/<p role="status"[^>]*>Checking whether you are signed in…<\/p>/);
    const error = render({ kind: 'account_error' });
    expect(textOf(error)).toContain(`Problem: ${t('import.cloud.account_error')}`);
    expect(error).toMatch(/<button type="button"[^>]*>Try again<\/button>/);
  });
});

describe('a. save a summary of the list on this device', () => {
  it('ready: says exactly what will be saved, that the rows stay here, and asks for a title with the warning', () => {
    const save = section(render(organizer()), SAVE);
    const text = textOf(save);
    expect(text).toContain('What will be saved');
    expect(text).toContain('Students in the list: 50');
    expect(text).toContain(`Evaluation date: ${EVAL_DATE}`);
    expect(text).toContain(`${CLOUD.cells.length} grouped counts from the barrier summary, each only as a band of 10`);
    expect(text).toContain('No rows and nothing written in the file are saved. The row-by-row list stays on this device.');
    expect(text).toContain(t('import.cloud.save.title_private'));
    expect(save).toMatch(/<label[^>]*>Title<\/label>/);
    // The title field is described by the hint and the warning.
    const input = /<input[^>]*>/.exec(save)?.[0] ?? '';
    const described = /aria-describedby="([^"]+)"/.exec(input)?.[1].split(' ') ?? [];
    expect(described).toHaveLength(2);
    for (const id of described) expect(save).toContain(`id="${id}"`);
    // Team picker: no team first, then my teams.
    expect([...save.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])).toEqual(['No team: only you can see it', 'Spring mentors', 'Coaches']);
    expect(save).toMatch(/<button type="submit"[^>]*>Save summary<\/button>/);
    // Nothing from a row: no grade, state or device values appear.
    expect(text).not.toMatch(/\bCA\b|laptop|high_school_student|13_17/);
  });

  it('fewer than 10 students: a list this small cannot be saved, and there is no button or title field', () => {
    const save = section(render(withPanel({ kind: 'too_small' })), SAVE);
    expect(textOf(save)).toContain(
      'This list has fewer than 10 students, so a summary of it cannot be saved: counts from so few students could point to one of them.',
    );
    expect(save).not.toMatch(/<button|<input|<form/);
  });

  it('no list, no What-if settings, a list problem, computing', () => {
    const none = section(render(withPanel({ kind: 'no_list' })), SAVE);
    expect(textOf(none)).toContain(t('import.cloud.save.no_list'));
    expect(none).toContain('href="/organizer/import"');
    const settings = section(render(withPanel({ kind: 'no_settings', edited: false, step1Href: '/organizer?source=imported' })), SAVE);
    expect(textOf(settings)).toContain(t('import.barriers.no_settings'));
    expect(settings).toMatch(/href="\/organizer\?source=imported"[^>]*>Go to step 1 of the What-if</);
    const problem = section(render(withPanel({ kind: 'list_problem', lines: [{ key: 'import.cloud.save.cannot_build', values: {} }], reimport: true })), SAVE);
    expect(textOf(problem)).toContain(`Problem: ${t('import.cloud.save.cannot_build')}`);
    expect(problem).toContain('>Import the list again<');
    expect(section(render(withPanel({ kind: 'computing' })), SAVE)).toMatch(/role="status"[^>]*>Computing…/);
  });

  it('a problem from the server is in the status line, with "Problem:" in front', () => {
    const state = organizer({ save: { panel: { kind: 'ready', cloud: CLOUD }, notice: { tone: 'problem', line: { key: 'import.cloud.save.error.limit_reached', values: { max: 50 } } } } });
    const status = /<p role="status"[^>]*>([\s\S]*?)<\/p>/.exec(section(render(state), SAVE).split('Save summary</button>')[1] ?? '')?.[1] ?? '';
    expect(textOf(status)).toBe(`Problem: ${t('import.cloud.save.error.limit_reached', { max: 50 })}`);
  });
});

describe('b. saved summaries', () => {
  it('title, saved date and whose it is; share, stop sharing and delete only on my own', () => {
    const list = section(render(organizer()), LIST_HEADING);
    const items = (list.match(/<li\b[\s\S]*?<\/li>/g) ?? []).map(textOf);
    expect(items).toHaveLength(3);
    expect(items[0]).toBe('Fall list Saved on 2026-12-02 Yours, shared with Spring mentors Open Stop sharing Delete');
    expect(items[1]).toBe('Shared summary · 2026-11-28 · 31 students Saved on 2026-12-01 Saved by another member of Coaches Open');
    expect(items[2]).toMatch(/^Draft Saved on 2026-11-30 Yours, not shared Open Delete Team to share with Spring mentors Coaches Share$/);
  });

  it('delete asks in the page first', () => {
    const state = organizer();
    if (state.kind !== 'organizer') throw new Error();
    state.organizer.summaries.confirmDelete = S3;
    const list = section(render(state), LIST_HEADING);
    // The confirmation is named by its question (aria-labelledby), so the name carries the question's own language.
    const group = /<div role="group" aria-labelledby="([^"]+)"/.exec(list);
    expect(group).not.toBeNull();
    const question = new RegExp(`<p id="${escapeRe(group![1])}"[^>]*>([\\s\\S]*?)</p>`).exec(list)?.[1] ?? '';
    expect(textOf(question)).toBe('Delete "Draft"? This cannot be undone.');
    expect(textOf(list)).toContain('Delete "Draft"? This cannot be undone. Yes, delete it Cancel');
  });

  it('loading and failure of the list', () => {
    const loading = organizer({ summaries: { list: LOADING, open: null, confirmDelete: null, notice: null } });
    expect(section(render(loading), LIST_HEADING)).toMatch(/role="status">Loading saved summaries…/);
    const fail = organizer({ summaries: { list: failed('error'), open: null, confirmDelete: null, notice: null } });
    const failedHtml = section(render(fail), LIST_HEADING);
    expect(textOf(failedHtml)).toContain(`Problem: ${t('import.cloud.error.error')}`);
    expect(failedHtml).toMatch(/<button type="button"[^>]*>Try again<\/button>/);
  });
});

describe('simulated results and what students reported are kept apart', () => {
  const opened = (body: NonNullable<OrganizerView['summaries']['open']>['body']) =>
    organizer({ summaries: { list: ready(summaryItems(LIST, TEAMS)), open: { id: S1, title: 'Fall list', label: { date: '2026-12-02', students: 50 }, body }, confirmDelete: null, notice: null } });

  it('two separate regions with their own headings; the self-reported disclaimer is only in its own region, above the numbers', () => {
    const html = render(opened(ready(CLOUD)));
    const headings = sections(html).map((s) => s.heading);
    const SIMULATED = 'Simulated results: Fall list';
    expect(headings).toContain(SIMULATED);
    expect(headings).toContain(OUTCOMES);
    const sim = section(html, SIMULATED);
    const reported = section(html, OUTCOMES);
    // Neither region is inside the other.
    expect(sim).not.toContain(OUTCOMES);
    expect(reported).not.toContain(SIMULATED);
    expect(reported).not.toContain(t('import.barriers.section_heading'));
    // Simulated: the note, then the barrier tables of the imported list (bands of 10).
    expect(textOf(sim)).toContain(t('import.cloud.open.note'));
    expect(sections(sim).map((s) => s.heading)).toContain(t('import.barriers.section_heading'));
    expect(textOf(sim)).toContain(`Students in the list: 50.`);
    expect(sim).not.toContain(OUTCOME_AGGREGATE_DISCLAIMER);
    expect(textOf(sim)).not.toContain(t('import.cloud.outcomes.label'));
    // Self-reported: its own border, the label and the contract's disclaimer above the table.
    expect(reported).toMatch(/^<section aria-labelledby="[^"]+" class="[^"]*border-2/);
    const text = textOf(reported);
    expect(text).toContain(t('import.cloud.outcomes.label'));
    expect(text).toContain(OUTCOME_AGGREGATE_DISCLAIMER);
    expect(reported.indexOf(OUTCOME_AGGREGATE_DISCLAIMER.slice(0, 40))).toBeLessThan(reported.indexOf('<table'));
    expect(reported.indexOf('Reported by students themselves')).toBeLessThan(reported.indexOf('<table'));
    // The region of opened results sits between the saved summaries and the teams.
    expect(headings).toEqual([SAVE, LIST_HEADING, SIMULATED, t('import.barriers.section_heading'), TEAMS_HEADING, OUTCOMES]);
    expectAccessible(html);
  });

  it('an opened summary that cannot be displayed, still loading, or failed to load', () => {
    const SIMULATED = 'Simulated results: Fall list';
    expect(textOf(section(render(opened(ready(null))), SIMULATED))).toContain(t('import.cloud.open.cannot_display'));
    expect(section(render(opened(LOADING)), SIMULATED)).toMatch(/role="status">Loading the summary…/);
    expect(textOf(section(render(opened(failed('not_found'))), SIMULATED))).toContain(`Problem: ${t('import.cloud.error.not_found')}`);
    // A stored summary that is not a valid cloud summary is not shown either.
    const broken = { ...CLOUD, cells: CLOUD.cells.slice(1) };
    const html = section(render(opened(ready(broken))), SIMULATED);
    expect(textOf(html)).toContain(t('import.cloud.open.cannot_display'));
    expect(html).not.toContain('<table');
  });
});

describe('d. what students reported', () => {
  it('stage table: self-reported and simulated in separate columns; a cell from fewer than 10 students says so and gives no number', () => {
    const reported = section(render(organizer()), OUTCOMES);
    // Counts are bands of 10, never exact numbers.
    expect(textOf(reported)).toContain('Students who shared results for 2026-11: 10–19');
    // A neutral caption (the table has a self-reported and a simulated column); the self-reported label stays above the table.
    const caption = /<caption id="([^"]+)"[^>]*>Stages reached in 2026-11, by source<\/caption>/.exec(reported);
    expect(caption).not.toBeNull();
    expect(reported.indexOf(t('import.cloud.outcomes.label'))).toBeLessThan(reported.indexOf('<caption'));
    // The scrolling region can be focused and is named by the caption.
    expect(reported).toMatch(new RegExp(`<div class="[^"]*overflow-x-auto[^"]*" tabindex="0" role="region" aria-labelledby="${escapeRe(caption![1])}">`));
    const rows = tableRows(reported);
    const HIDDEN = 'hidden: fewer than 10 students';
    expect(rows).toEqual([
      { header: t('import.cloud.outcomes.stage.discovered_new'), cells: ['20–29', '0'] },
      { header: t('import.cloud.outcomes.stage.understood_eligibility'), cells: ['10–19', '0'] },
      { header: t('import.cloud.outcomes.stage.prepared_materials'), cells: ['10–19', '0'] },
      { header: t('import.cloud.outcomes.stage.applied'), cells: [HIDDEN, '0'] },
      { header: t('import.cloud.outcomes.stage.participated'), cells: ['10–19', '0'] },
    ]);
    // The hidden cell has no number of its own (3 students reached it).
    expect(rows[3].cells[0]).not.toMatch(/\b3\b/);
    expect(textOf(reported)).toContain('Each number counts opportunities, not students, and one student counts at most 5 in any row.');
    expect(textOf(reported)).toContain(t('import.cloud.outcomes.band_note', { width: 10, max: 9 }));
    // Month picker with a label.
    expect([...reported.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])).toEqual(['2026-11', '2026-10']);
    expect(reported).toMatch(/<label[^>]*>Month<\/label>/);
  });

  it('a month with fewer than 10 students: one sentence, no table, no number', () => {
    const html = render(organizer({ outcomes: { months: ready(['2026-10']), month: { period: '2026-10', data: ready(SMALL_MONTH) } } }));
    const reported = section(html, OUTCOMES);
    expect(SMALL_MONTH.suppressed).toBe(true);
    expect(textOf(reported)).toContain('Fewer than 10 students shared results for 2026-10, so no numbers are shown.');
    expect(reported).not.toContain('<table');
    // Only the "10" of the rule and the month: no count of the 4 students, nor their values.
    const digits = textOf(reported).replace(/2026-10/g, '').match(/\d+/g) ?? [];
    expect(new Set(digits)).toEqual(new Set(['10']));
  });

  it('no month yet: results appear only for an ended month with at least 10 students', () => {
    const reported = section(render(organizer({ outcomes: { months: ready([]), month: null } })), OUTCOMES);
    expect(textOf(reported)).toContain(
      'No month has results yet. Results appear only for a month that has ended and in which at least 10 students shared their results.',
    );
    expect(textOf(reported)).toContain(OUTCOME_AGGREGATE_DISCLAIMER);
    expect(reported).not.toMatch(/<table|<select/);
  });
});

describe('c. teams, and no account id anywhere on the page', () => {
  const withTeams = (codes: Record<string, string>, confirm: OrganizerView['teams']['confirm'] = null) =>
    organizer({ teams: { list: ready(TEAMS.map((team) => teamView(team, ME, codes[team.id] ?? null))), confirm, notice: null } });

  it('members are Member n with the joined date, marked owner and you; owners see the code tools and the two notes', () => {
    const teams = section(render(withTeams({})), TEAMS_HEADING);
    const text = textOf(teams);
    expect(text).toContain('Spring mentors You are the owner. Members: 3 Member 1, joined 2026-11-02 (owner, you) Member 2, joined 2026-11-05 Remove');
    expect(text).toContain('Member 3, joined 2026-11-20 Remove');
    expect(text).toContain(t('import.cloud.teams.remove_note'));
    expect(text).toContain(t('import.cloud.teams.leave_note'));
    expect(text).toContain('Show join code Reset join code Delete team');
    expect(text).toContain('Coaches You are a member. Members: 2 Member 1, joined 2026-11-03 (owner) Member 2, joined 2026-11-04 (you) Leave team');
    // Remove buttons name the member by number only.
    expect(teams).toContain('aria-label="Remove: Member 2, joined 2026-11-05"');
    // Create and join forms, with labels and the team-name warning.
    expect(teams).toMatch(/<label[^>]*>New team name<\/label>/);
    expect(teams).toMatch(/<label[^>]*>Join code<\/label>/);
    expect(text).toContain(t('import.cloud.teams.name_warning'));
  });

  it('no account id is rendered: only Member n labels (team ids only as option values, the join code only when asked)', () => {
    for (const confirm of [null, { kind: 'remove_member' as const, teamId: TEAM, n: 2 }]) {
      const html = render(withTeams({}, confirm));
      for (const id of [ME, OTHER, THIRD]) expect(html).not.toContain(id);
      expect(new Set(html.match(UUID) ?? [])).toEqual(new Set([TEAM, TEAM2]));
      for (const m of html.matchAll(UUID)) expect(html.slice(Math.max(0, (m.index ?? 0) - 15), m.index)).toMatch(/<option value="$/);
    }
    const shown = render(withTeams({ [TEAM]: CODE }));
    expect(new Set(shown.match(UUID) ?? [])).toEqual(new Set([TEAM, TEAM2, CODE]));
    expect(textOf(section(shown, TEAMS_HEADING))).toContain(`Join code: ${CODE} ${t('import.cloud.teams.code_hint')} Hide join code`);
    // Summary ids are not rendered either.
    for (const id of [S1, S2, S3]) expect(shown).not.toContain(id);
  });

  it('remove, leave and delete ask in the page, naming the member by number', () => {
    const remove = textOf(section(render(withTeams({}, { kind: 'remove_member', teamId: TEAM, n: 2 })), TEAMS_HEADING));
    expect(remove).toContain('Remove Member 2 from "Spring mentors"? Summaries they shared with this team stop being shared. Yes, remove Cancel');
    const leave = textOf(section(render(withTeams({}, { kind: 'leave_team', teamId: TEAM2 })), TEAMS_HEADING));
    expect(leave).toContain('Leave "Coaches"? Your summaries shared with it stop being shared. Yes, leave Cancel');
    const del = textOf(section(render(withTeams({}, { kind: 'delete_team', teamId: TEAM })), TEAMS_HEADING));
    expect(del).toContain('Delete the team "Spring mentors"?');
    expect(del).toContain('Yes, delete the team Cancel');
  });

  it('busy: action buttons are disabled while a request runs', () => {
    const state = organizer();
    if (state.kind !== 'organizer') throw new Error();
    state.organizer.busy = true;
    const html = render(state);
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>Save summary<\/button>/);
    expect(html).toMatch(/<button type="button"[^>]*disabled=""[^>]*>Open<\/button>/);
  });
});

describe('signed in without organizer access: summaries saved earlier can only be deleted', () => {
  const OWN: OrganizerSummaryListItem[] = [
    { id: S3, team_id: null, title: 'Draft', label: { evaluation_date: '2026-11-30', students: 12 }, created_at: '2026-11-30T10:00:00Z', mine: true },
    { id: S1, team_id: null, title: 'Fall list', label: { evaluation_date: '2026-11-20', students: 50 }, created_at: '2026-11-20T10:00:00Z', mine: true },
  ];
  const HEADING = t('import.cloud.leftover.heading');
  const leftover = (over: Partial<LeftoverView> = {}): CloudViewState => ({
    kind: 'not_organizer',
    leftover: { items: leftoverItems(OWN), confirmDelete: null, busy: false, notice: null, ...over },
  });

  it('the no-access sentence, then one sentence and the list with title, saved date and Delete; nothing else', () => {
    const html = render(leftover());
    const text = textOf(html);
    expect(text.startsWith(`${t('import.cloud.back_link')} ${t('import.cloud.heading')} ${t('import.cloud.not_organizer')} ${HEADING}`)).toBe(true);
    const sec = section(html, HEADING);
    expect(textOf(sec)).toContain('These summaries were saved while this account had organizer access. You can delete them.');
    expect((sec.match(/<li\b[\s\S]*?<\/li>/g) ?? []).map(textOf)).toEqual(['Draft Saved on 2026-11-30 Delete', 'Fall list Saved on 2026-11-20 Delete']);
    // Only Delete buttons: no open, share, teams, outcomes or save form.
    expect([...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map((m) => textOf(m[1]))).toEqual(['Delete', 'Delete']);
    expect(html).not.toMatch(/<form|<input|<select|<table/);
    for (const other of [t('import.cloud.list.open'), t('import.cloud.list.share'), t('import.cloud.teams.heading'), t('import.cloud.outcomes.heading'), t('import.cloud.save.heading')]) {
      expect(text).not.toContain(other);
    }
    expect(sec).toContain('role="status"');
    expectAccessible(html);
  });

  it('delete asks in the page first; the result is in the status line; after the last one only the heading and the status line stay', () => {
    const asking = section(render(leftover({ confirmDelete: S3 })), HEADING);
    expect(textOf(asking)).toContain('Delete "Draft"? This cannot be undone. Yes, delete it Cancel');
    expect(asking).toMatch(/<div role="group" aria-labelledby="/);
    const busy = render(leftover({ confirmDelete: S3, busy: true }));
    expect(busy).toMatch(/<button type="button"[^>]*disabled=""[^>]*>Yes, delete it<\/button>/);
    const last = section(render(leftover({ items: [], notice: { tone: 'done', line: summaryDeletedLine('Draft') } })), HEADING);
    expect(textOf(last)).toBe(`${HEADING} Deleted "Draft".`);
  });

  it('an empty list, a list that could not be read, or only other people’s summaries: nothing extra', () => {
    const plain = render({ kind: 'not_organizer', leftover: null });
    expect(render(leftover({ items: [] }))).toBe(plain);
    expect(render(leftover({ items: leftoverItems(OWN.map((s) => ({ ...s, mine: false }))) }))).toBe(plain);
  });
});

describe('right-to-left titles and team names', () => {
  const HEB = 'צוות-7';
  const TITLE = 'רשימה 12';

  it('a Hebrew name with digits is isolated inside sentences and attributes, and stands alone in <bdi> or an option with dir="auto"', () => {
    const teams: OrganizerTeam[] = [{ ...TEAMS[0], name: HEB }];
    const list: OrganizerSummaryListItem[] = [
      { id: S2, team_id: TEAM, title: null, label: { evaluation_date: '2026-12-01', students: 20 }, created_at: '2026-12-01T10:00:00Z', mine: false },
      { id: S1, team_id: TEAM, title: TITLE, label: { evaluation_date: '2026-12-01', students: 20 }, created_at: '2026-12-01T10:00:00Z', mine: true },
      { id: S3, team_id: null, title: 'Draft', label: { evaluation_date: '2026-11-30', students: 12 }, created_at: '2026-11-30T10:00:00Z', mine: true },
    ];
    const html = decode(
      render(
        organizer({
          summaries: { list: ready(summaryItems(list, teams)), open: null, confirmDelete: null, notice: { tone: 'done', line: sharedLine(TITLE, HEB) } },
          teams: { list: ready(teams.map((team) => teamView(team, ME, null))), confirm: { kind: 'remove_member', teamId: TEAM, n: 2 }, notice: null },
        }),
      ),
    );
    expect(html).toContain(`Saved by another member of ⁨${HEB}⁩`);
    expect(html).toContain(`Shared "⁨${TITLE}⁩" with ⁨${HEB}⁩.`);
    expect(html).toContain(`Remove Member 2 from "⁨${HEB}⁩"? Summaries they shared`);
    expect(html).toContain(`<bdi>${HEB}</bdi>`);
    expect(html).toContain(`<bdi>${TITLE}</bdi>`);
    expect(html).toMatch(new RegExp(`<option value="${TEAM}"[^>]*dir="auto"[^>]*>${HEB}</option>`));
    // Every place the name or the title appears: isolated in a sentence, or on its own in <bdi> / an auto-direction option.
    for (const value of [HEB, TITLE]) {
      const at = [...html.matchAll(new RegExp(value, 'g'))];
      expect(at.length).toBeGreaterThanOrEqual(2);
      for (const m of at) {
        const before = html.slice(Math.max(0, (m.index ?? 0) - 80), m.index);
        const after = html.slice((m.index ?? 0) + value.length, (m.index ?? 0) + value.length + 9);
        const alone = (before.endsWith('<bdi>') && after.startsWith('</bdi>')) || (/<option [^>]*dir="auto"[^>]*>$/.test(before) && after.startsWith('</option>'));
        expect(alone || (before.endsWith('⁨') && after.startsWith('⁩')), `${before}|${value}|${after}`).toBe(true);
      }
    }
  });
});

describe('the container and the entry link, rendered on the server', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function load(configured: boolean) {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', configured ? 'https://example.supabase.co' : '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', configured ? 'public-anon-key' : '');
    vi.resetModules();
    const page = await import('./cloud-page');
    const entry = await import('./entry-link');
    return {
      page: renderToStaticMarkup(createElement(page.default, { demo: true, catalog: [] })),
      entry: renderToStaticMarkup(createElement(entry.CloudEntryLink) as ReactElement),
    };
  }

  it('not configured: the "not set up" sentence; the import page has no link to this page', async () => {
    const { page, entry } = await load(false);
    expect(textOf(page)).toContain(t('import.cloud.not_configured'));
    expect(page).not.toContain(t('import.cloud.checking'));
    expect(entry).toBe('');
  });

  it('configured: only "checking whether you are signed in" until the browser has checked; the entry link appears', async () => {
    const { page, entry } = await load(true);
    expect(textOf(page)).toBe(`${t('import.cloud.back_link')} ${t('import.cloud.heading')} ${t('import.cloud.checking')}`);
    expect(entry).toBe(`<p class="text-sm"><a class="inline-flex min-h-11 items-center underline" href="/organizer/cloud">${t('import.cloud.entry.link')}</a></p>`);
  });

  it('the page metadata', async () => {
    const page = await import('./page');
    expect(page.metadata.title).toBe('Cloud summaries for organizers · Opportunity Compass');
    expect(String(page.metadata.description)).not.toMatch(/sample/i);
  });
});

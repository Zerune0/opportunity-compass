/**
 * 主办方云端页（C6）在中文、西班牙文下的语言标记（lang）。服务器渲染时真正的 useTranslation 是英文，所以换成测试选的语言
 * （同 ../imported/barrier-tables-i18n.test.ts）；../import/text 包一层，可以模拟译者把本页的键部分或全部并入字典之后。
 *
 * 规则：每段看得见的文字、每个 aria-label 所在位置的 lang 必须是这段文字自己的语言——
 * - 现在（本页的键都还没翻译）：整页 lang="en"，本页的句子是英文、标 en；复用的已翻译的键（「Problem:」、名单检查中、
 *   What-if 设置、Computing、导入名单的障碍汇总）是站点语言，标站点语言。
 * - 部分并入：已并入的句子单独标站点语言，其余仍是 en。
 * - 全部并入：整页是站点语言，没有多余的标记。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarizeImportedBarriers } from '@/lib/joint/barrier-report-imported';
import type { OrganizerSummaryListItem, OrganizerTeam } from '@/lib/organizer-cloud/client';
import { buildCloudSummary } from '@/lib/organizer-cloud/summary';
import { outcomeSummary } from '@/lib/organizer-cloud/test-fixtures';
import { aggregateOutcomeSummaries } from '@/lib/outcomes';
import { dictionaries, type Locale } from '@/messages/catalog';
import { IMPORT_MESSAGES, type ImportMessageKey } from '../import/messages.en';
import { resolveSettings } from '../imported/settings';
import { EVAL_DATE, fullSettings, recordOf } from '../imported/test-lines';
import type { CloudViewState, OrganizerView } from './present';

const state = vi.hoisted(() => ({ locale: 'en' as Locale, merged: (() => false) as (key: string) => boolean }));

vi.mock('@/components/rpg/translation', async () => {
  const { translate: tr, translateLabel } = await import('@/messages/catalog');
  return {
    useTranslation: () => ({
      locale: state.locale,
      t: (key: Parameters<typeof tr>[1], values?: Record<string, string | number>) => tr(state.locale, key, values),
      label: (text: string) => translateLabel(state.locale, text),
    }),
  };
});

/** 模拟并入字典：merged 的键算已翻译，非英文时显示「译：」加英文源（含汉字，便于检查）。 */
vi.mock('../import/text', async (importOriginal) => {
  const real = await importOriginal<typeof import('../import/text')>();
  return {
    ...real,
    isImportKeyTranslated: (key: ImportMessageKey) => real.isImportKeyTranslated(key) || state.merged(key),
    formatImportMessageIn: (locale: Locale, key: ImportMessageKey, values?: Record<string, string | number>) =>
      locale !== 'en' && !real.isImportKeyTranslated(key) && state.merged(key)
        ? `译：${real.formatImportMessageIn('en', key, values)}`
        : real.formatImportMessageIn(locale, key, values),
  };
});

const { CloudView } = await import('./cloud-view');
const P = await import('./present');

afterEach(() => {
  state.locale = 'en';
  state.merged = () => false;
});

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** 每段文字和每个 aria-label，连同它所在位置的 lang（最近的 lang 属性）。 */
function langRuns(html: string): { lang: string; text: string; where: string }[] {
  const out: { lang: string; text: string; where: string }[] = [];
  const stack: { tag: string; lang: string }[] = [];
  const current = () => stack[stack.length - 1]?.lang ?? '';
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"]|"[^"]*")*)>|([^<]+)/g)) {
    if (m[4] !== undefined) {
      const text = decode(m[4]).replace(/[⁨⁩]/g, '').trim();
      if (text !== '') out.push({ lang: current(), text, where: stack.map((s) => s.tag).join('>') });
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1] === '/') {
      stack.pop();
      continue;
    }
    const attrs = m[3];
    const lang = /\slang="([^"]*)"/.exec(attrs)?.[1] ?? current();
    for (const a of attrs.matchAll(/\saria-label="([^"]*)"/g)) out.push({ lang, text: decode(a[1]).replace(/[⁨⁩]/g, ''), where: `${tag}[aria-label]` });
    if (!VOID.has(tag)) stack.push({ tag, lang });
  }
  return out;
}

const CJK = /[㐀-鿿　-〿＀-￯]/;

// ───────────────────────────── 测试数据（全部虚构） ─────────────────────────────

const ME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const TEAM = '11111111-1111-4111-8111-111111111111';
const S1 = '33333333-3333-4333-8333-333333333331';
const S2 = '33333333-3333-4333-8333-333333333332';
const S3 = '33333333-3333-4333-8333-333333333333';

function cloud() {
  const record = recordOf(50);
  const r = resolveSettings(fullSettings(), record.rows, EVAL_DATE, []);
  if (r.scenario === null) throw new Error('settings did not resolve');
  const c = buildCloudSummary(summarizeImportedBarriers(r.scenario), EVAL_DATE);
  if (c === null) throw new Error('no cloud summary');
  return c;
}
const CLOUD = cloud();
const TEAMS: OrganizerTeam[] = [
  {
    id: TEAM,
    name: 'Mentors',
    created_at: '2026-11-02T10:00:00Z',
    my_role: 'owner',
    members: [
      { account_id: ME, role: 'owner', joined_at: '2026-11-02T10:00:00Z' },
      { account_id: OTHER, role: 'member', joined_at: '2026-11-05T10:00:00Z' },
    ],
  },
];
const LIST: OrganizerSummaryListItem[] = [
  { id: S1, team_id: TEAM, title: 'Fall', label: { evaluation_date: '2026-12-02', students: 25 }, created_at: '2026-12-02T10:00:00Z', mine: true },
  { id: S2, team_id: null, title: 'Draft', label: { evaluation_date: '2026-11-30', students: 12 }, created_at: '2026-11-30T10:00:00Z', mine: true },
  { id: S3, team_id: TEAM, title: null, label: { evaluation_date: '2026-11-28', students: 40 }, created_at: '2026-11-28T10:00:00Z', mine: false },
];
const MONTH = aggregateOutcomeSummaries(
  Array.from({ length: 12 }, (_, i) => outcomeSummary('2026-11', (cell) => (cell >= 10 || cell % 2 === 1 ? 0 : cell === 6 ? (i < 3 ? 1 : 0) : 1))),
);
/** 用户打的字（这里是英文的虚构标题、团队名）：不属于任何键，不检查它们的语言。 */
const USER_TEXT = new Set(['Fall', 'Draft', 'Mentors']);

/** 一页上尽量多的东西：每个小节、打开的汇总（导入名单的障碍汇总；withOpen = false 时不打开）、确认框、问题行、移除按钮。 */
function fullPage(withOpen = true): string[] {
  const organizer: OrganizerView = {
    busy: false,
    formsVersion: 0,
    save: { panel: { kind: 'ready', cloud: CLOUD }, notice: { tone: 'problem', line: P.errorLine('save', 'limit_reached') } },
    summaries: {
      list: P.ready(P.summaryItems(LIST, TEAMS)),
      open: withOpen ? { id: S1, title: 'Fall', label: { date: '2026-12-02', students: 25 }, body: P.ready(CLOUD) } : null,
      confirmDelete: S2,
      notice: { tone: 'done', line: P.sharedLine('Fall', 'Mentors') },
    },
    teams: {
      list: P.ready(TEAMS.map((t) => P.teamView(t, ME, null))),
      confirm: { kind: 'remove_member', teamId: TEAM, n: 2 },
      notice: { tone: 'problem', line: P.listChangedLine() },
    },
    outcomes: { months: P.ready(['2026-11']), month: { period: '2026-11', data: P.ready(MONTH) } },
  };
  const states: CloudViewState[] = [
    { kind: 'organizer', organizer },
    { kind: 'organizer', organizer: { ...organizer, save: { panel: { kind: 'no_settings', edited: true, step1Href: '/organizer' }, notice: null } } },
    { kind: 'organizer', organizer: { ...organizer, save: { panel: { kind: 'computing' }, notice: null } } },
    { kind: 'organizer', organizer: { ...organizer, save: { panel: { kind: 'checking' }, notice: null }, teams: { ...organizer.teams, list: P.failed('error') } } },
    { kind: 'account_error' },
    { kind: 'not_organizer', leftover: { items: P.leftoverItems(LIST), confirmDelete: S2, busy: false, notice: null } },
  ];
  return states.map((s) => renderToStaticMarkup(createElement(CloudView, { state: s, actions: P.IDLE_ACTIONS })));
}

/** 英文源（本页的键，不带参数的那些）。 */
const ENGLISH_CLOUD = new Set<string>(
  (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter((k) => k.startsWith('import.cloud.') && !/\{\w+\}/.test(IMPORT_MESSAGES[k])).map((k) => IMPORT_MESSAGES[k]),
);

describe('lang in Chinese and Spanish while the keys of this page are not translated yet', () => {
  it('zh: the root is English; every run of Chinese is marked zh and every run of English is marked en', () => {
    state.locale = 'zh';
    const pages = fullPage();
    let chinese = 0;
    for (const html of pages) {
      expect(html.startsWith('<div lang="en"')).toBe(true);
      for (const run of langRuns(html)) {
        if (USER_TEXT.has(run.text)) continue;
        if (CJK.test(run.text)) {
          chinese += 1;
          expect(run.lang, `${run.where}: ${run.text}`).toBe('zh');
        } else if (/[A-Za-z]{3,}/.test(run.text)) {
          expect(run.lang, `${run.where}: ${run.text}`).toBe('en');
        }
      }
    }
    // The reused, already translated keys are really there: "Problem:", the What-if settings, Computing, the barrier report.
    expect(chinese).toBeGreaterThan(30);
    const all = pages.join('');
    expect(all).toContain(`<span class="font-semibold" lang="zh">${dictionaries.zh['import.form.problem']}</span>`);
    expect(all).toMatch(/<div lang="zh"><p role="status"/);
  });

  it('es: the root is English; the translated reused texts are marked es, the English sentences of this page are not', () => {
    state.locale = 'es';
    const SPANISH = new Set<string>(
      (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[])
        .filter((k) => !k.startsWith('import.cloud.') && !/\{\w+\}/.test(IMPORT_MESSAGES[k]))
        .map((k) => (dictionaries.es as Record<string, string>)[k])
        .filter((text) => text !== undefined),
    );
    let spanish = 0;
    for (const html of fullPage()) {
      expect(html.startsWith('<div lang="en"')).toBe(true);
      for (const run of langRuns(html)) {
        if (ENGLISH_CLOUD.has(run.text)) expect(run.lang, `${run.where}: ${run.text}`).toBe('en');
        // Runs with words only (a lone "0" is the same in every language).
        if (SPANISH.has(run.text) && !ENGLISH_CLOUD.has(run.text) && /\p{L}{3,}/u.test(run.text)) {
          spanish += 1;
          expect(run.lang, `${run.where}: ${run.text}`).toBe('es');
        }
      }
    }
    expect(spanish).toBeGreaterThan(5);
  });

  it('en: one lang="en" at the root and no other marking from this page', () => {
    // Without the opened summary: the reused barrier report marks its own info tips lang="en" in every language.
    for (const html of fullPage(false)) {
      expect(html.startsWith('<div lang="en"')).toBe(true);
      expect((html.match(/\slang="/g) ?? []).length, html.slice(0, 80)).toBe(1);
    }
  });
});

describe('lang once the translator merges the keys of this page', () => {
  it('part of them merged: the root stays English; the merged sentences are marked zh one by one', () => {
    state.locale = 'zh';
    const merged = new Set<string>(['import.cloud.heading', 'import.cloud.teams.remove_label', 'import.cloud.cancel', 'import.cloud.list.delete_confirm']);
    state.merged = (key) => merged.has(key);
    for (const html of fullPage()) {
      expect(html.startsWith('<div lang="en"')).toBe(true);
      for (const run of langRuns(html)) {
        if (USER_TEXT.has(run.text)) continue;
        if (CJK.test(run.text)) expect(run.lang, `${run.where}: ${run.text}`).toBe('zh');
        else if (/[A-Za-z]{3,}/.test(run.text)) expect(run.lang, `${run.where}: ${run.text}`).toBe('en');
      }
    }
    const page = fullPage()[0];
    expect(page).toContain('<h1 class="text-2xl font-bold"><span lang="zh">译：Cloud summaries for organizers</span></h1>');
    // The remove button carries the language of its accessible name; its visible word ("Remove", not merged) is marked en inside it.
    expect(page).toMatch(/<button type="button" class="[^"]*" lang="zh" aria-label="译：Remove: Member 2, joined 2026-11-05"><span lang="en">Remove<\/span><\/button>/);
  });

  it('all of them merged: the whole page is in the site language, with no extra marking from this page', () => {
    state.locale = 'zh';
    state.merged = (key) => key.startsWith('import.cloud.');
    for (const html of fullPage()) {
      expect(html.startsWith('<div lang="zh"')).toBe(true);
      expect(html).not.toMatch(/<div lang="zh">/);
      for (const run of langRuns(html)) {
        if (USER_TEXT.has(run.text)) continue;
        if (CJK.test(run.text)) expect(run.lang, `${run.where}: ${run.text}`).toBe('zh');
      }
    }
  });
});

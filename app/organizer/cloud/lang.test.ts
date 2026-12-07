/** 主办方云端页（C6）的可见文字和辅助名称跟随站点语言。 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarizeImportedBarriers } from '@/lib/joint/barrier-report-imported';
import type { OrganizerSummaryListItem, OrganizerTeam } from '@/lib/organizer-cloud/client';
import { buildCloudSummary } from '@/lib/organizer-cloud/summary';
import { outcomeSummary } from '@/lib/organizer-cloud/test-fixtures';
import { aggregateOutcomeSummaries } from '@/lib/outcomes';
import { dictionaries, type Locale } from '@/messages/catalog';
import { resolveSettings } from '../imported/settings';
import { EVAL_DATE, fullSettings, recordOf } from '../imported/test-lines';
import type { CloudViewState, OrganizerView } from './present';

const state = vi.hoisted(() => ({ locale: 'en' as Locale }));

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

const { CloudView } = await import('./cloud-view');
const P = await import('./present');

afterEach(() => {
  state.locale = 'en';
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
  { id: S1, team_id: TEAM, title: 'Fall', created_at: '2026-12-02T10:00:00Z', mine: true },
  { id: S2, team_id: null, title: 'Draft', created_at: '2026-11-30T10:00:00Z', mine: true },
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
      open: withOpen ? { id: S1, title: 'Fall', body: P.ready(CLOUD) } : null,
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

describe('organizer cloud language markers after the C6 translations are merged', () => {
  it('zh: the page and its translated text use Chinese', () => {
    state.locale = 'zh';
    const pages = fullPage();
    let chinese = 0;
    for (const html of pages) {
      expect(html.startsWith('<div lang="zh"')).toBe(true);
      for (const run of langRuns(html)) {
        if (USER_TEXT.has(run.text)) continue;
        if (CJK.test(run.text)) {
          chinese += 1;
          expect(run.lang, `${run.where}: ${run.text}`).toBe('zh');
        }
      }
    }
    expect(chinese).toBeGreaterThan(30);
    expect(pages.join('')).toContain(dictionaries.zh['import.cloud.heading']);
  });

  it('es: the page and its translated heading use Spanish', () => {
    state.locale = 'es';
    for (const html of fullPage()) {
      expect(html.startsWith('<div lang="es"')).toBe(true);
      const heading = langRuns(html).find((run) => run.text === dictionaries.es['import.cloud.heading']);
      if (heading) expect(heading.lang).toBe('es');
    }
    expect(fullPage()[0]).toContain(dictionaries.es['import.cloud.heading']);
  });

  it('en: the page root remains English', () => {
    for (const html of fullPage(false)) {
      expect(html.startsWith('<div lang="en"')).toBe(true);
    }
  });
});

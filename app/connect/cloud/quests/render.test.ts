/**
 * /connect/cloud/quests 的界面（./quests-view）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关和语言换成测试控制的值（同 ../render.test.ts）。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable。
 * - 两个年龄段：最上面的「Before you apply」（用户发的、先看官方链接、永远不要付钱、13–17 岁和家长……谈 / 成年和信任的人谈）。
 * - 每个任务：标题、要做什么、谁可以申请、类别、形式和地点、时间安排、日期、时间、得到什么、报酬、费用、截止日期、
 *   谁发的（名称、种类、「已核实只代表审核人核对过机构身份」），决定 8 的文字标记（一直看得见，不只靠颜色），
 *   官方链接（新标签页、rel="noopener noreferrer"、文字里说会在新标签页打开）和地址。
 * - 读的各种状态（读中 role="status"、出错 role="alert"「Problem:」+「Try again」、空的）、一次 20 个和「Show more」。
 * - 举报：两个按钮、就地展开的表单（理由单选、说明有上限、每日上限、问题 role="alert"）；自己发的任务不能举报；结果在卡片上。
 * - 「Your reports」只有 Open / Closed（决定 5）。
 * - 页面上没有任何账号 id（看页面的学生、发布者）；一个 h1，标题按顺序，控件都有标签。
 * - 中文：本包的键已并入字典，显示字典里的中文并标 lang="zh"（期望值从字典取，且不等于英文源）；复用的已翻译的键标 zh。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadyIdentity } from '../access';
import { ALL_READY, ME, STUDENT_13_17, STUDENT_18_PLUS } from '../fixtures';
import type { IdentityState } from '../use-identity';
import type { CloudMessageKey } from '../messages';
import { formatCloudMessage, formatCloudMessageIn } from '../text';
import { manyQuests, OTHER_PUBLISHER, ownReport, questRow } from './fixtures';
import type { ReportActions } from './present';
import { openReportForm, questAnchor } from './present';
import { expectAbsent, expectAccessible, links, textOf } from './render-helpers';

const state = vi.hoisted(() => ({ open: true, locale: 'en' as 'en' | 'zh' | 'es' }));

vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => state.open }));
vi.mock('@/components/rpg/translation', async () => {
  const { translate: tr, translateLabel } = await import('@/messages/catalog');
  const React = await import('react');
  const useTranslation = () => ({
    locale: state.locale,
    t: (key: Parameters<typeof tr>[1], values?: Record<string, string | number>) => tr(state.locale, key, values),
    label: (text: string) => translateLabel(state.locale, text),
  });
  const T = ({ id, values }: { id: Parameters<typeof tr>[1]; values?: Record<string, string | number> }) =>
    React.createElement('span', { lang: state.locale }, tr(state.locale, id, values));
  return { useTranslation, T };
});

const { QuestsView } = await import('./quests-view');
const { ConnectUnavailable } = await import('../../unavailable');
type Data = Parameters<typeof QuestsView>[0]['data'];

afterEach(() => {
  state.open = true;
  state.locale = 'en';
});

const noop = () => {};
const REPORT: ReportActions = { open: noop, reason: noop, details: noop, cancel: noop, submit: noop };
const ACTIONS = { reloadQuests: noop, reloadReports: noop, showMoreQuests: noop, showMoreReports: noop, report: REPORT };
const ready = (identity: ReadyIdentity): IdentityState => ({ kind: 'ready', identity });

function data(over: Partial<Data> = {}): Data {
  return {
    quests: { kind: 'ready', value: [questRow()] },
    reports: { kind: 'ready', value: [] },
    shownQuests: 20,
    shownReports: 20,
    notice: null,
    focus: null,
    form: null,
    reportedToday: 2,
    busy: false,
    ...over,
  };
}

const render = (identity: IdentityState, d: Data = data()) =>
  renderToStaticMarkup(createElement(QuestsView, { identity, onRetry: noop, data: d, actions: ACTIONS }));
const unavailable = () => renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement);
const NOT_READY: IdentityState[] = [{ kind: 'loading' }, { kind: 'signed_out' }, { kind: 'no_account' }, { kind: 'error', code: 'error' }];
const EVERY_STATE: IdentityState[] = [{ kind: 'closed' }, ...NOT_READY, ...Object.values(ALL_READY).map(ready)];
const STUDENTS: [string, ReadyIdentity][] = [
  ['13–17', STUDENT_13_17],
  ['18+', STUDENT_18_PLUS],
];

describe('gate closed: every state renders exactly ConnectUnavailable', () => {
  for (const identity of EVERY_STATE) {
    it(identity.kind === 'ready' ? `ready (${identity.identity.account.ageBand})` : identity.kind, () => {
      state.open = false;
      expect(render(identity)).toBe(unavailable());
    });
  }
});

describe('gate open, identity not ready: no quest, no report form', () => {
  for (const identity of NOT_READY) {
    it(identity.kind, () => {
      const html = render(identity);
      expect(html).not.toContain('Summer water-quality survey');
      expect(html).not.toContain('Before you apply');
      expect(html).not.toContain('Your reports');
      expectAccessible(html);
    });
  }
});

describe('every account can use the page', () => {
  for (const [name, me] of Object.entries(ALL_READY)) {
    it(name, () => {
      const html = render(ready(me));
      expect(html).toContain('Summer water-quality survey');
      expect(html).not.toContain('not available');
      expectAccessible(html);
    });
  }
});

for (const [band, me] of STUDENTS) {
  describe(`ready, ${band}`, () => {
    const html = render(ready(me));
    const text = textOf(html);

    it('the note at the top: user-posted, check the official link, never pay, talk with someone', () => {
      expect(text).toContain('Before you apply');
      expect(text).toContain('Every quest here was posted by a user of this site. It is not officially verified by Opportunity Compass.');
      expect(text).toContain('Check the details on the official link before you apply.');
      expect(text).toContain('Never pay to apply.');
      if (me === STUDENT_13_17) {
        expect(text).toContain('Talk with a parent, guardian or teacher before you apply to anything here.');
        expect(text).not.toContain('someone you trust');
      } else {
        expect(text).toContain('talk it over with someone you trust');
        expect(text).not.toContain('parent, guardian or teacher before you apply');
      }
      // The note comes before the list.
      expect(text.indexOf('Before you apply')).toBeLessThan(text.indexOf('Summer water-quality survey'));
    });

    it('a quest shows every detail, who posted it, and the decision 8 marker in words', () => {
      for (const part of [
        'Summer water-quality survey',
        'Posted by Riverside Ecology Lab · Research group',
        "This publisher is marked verified: a reviewer checked its organization's identity, nothing more.",
        'What you would do Help a lab sample river water every Saturday.',
        'Who can apply High school students who can travel to the river.',
        'Category Research',
        'Format and place In person · Riverside Park',
        'Schedule Saturdays, 9:00 to 12:00',
        'Dates 2027-06-01 to 2027-08-15',
        'Time About 3 hours a week',
        'What you get A certificate and a reference letter.',
        'Cost The publisher stated that there is no fee and no payment in advance.',
        'Apply by 2027-05-01',
        'Posted on 2026-12-01',
        'User-posted Not officially verified by Opportunity Compass.',
        'Link address: https://example.org/water-survey',
      ]) {
        expect(text, part).toContain(part);
      }
      expect(text).not.toContain('Pay ');
      const official = links(html).filter((l) => l.href === 'https://example.org/water-survey');
      expect(official).toHaveLength(1);
      expect(official[0].tag).toMatch(/target="_blank"/);
      expect(official[0].tag).toMatch(/rel="noopener noreferrer"/);
      expect(official[0].text).toBe('Official link (opens in a new tab)');
      // User-typed text is marked so its direction is its own.
      expect(html).toMatch(/<h3 id="quest-[^"]+-title" dir="auto"/);
    });

    it('report buttons for the quest and the publisher; no account id anywhere', () => {
      expect(text).toContain('Report this quest');
      expect(text).toContain('Report this publisher');
      expectAbsent(html, [ME, OTHER_PUBLISHER]);
      expectAccessible(html);
    });
  });
}

describe('the list', () => {
  const me = ready(STUDENT_18_PLUS);

  it('loading, error, empty', () => {
    expect(render(me, data({ quests: { kind: 'loading' } }))).toMatch(/<p role="status"><span lang="en">Loading posted quests…<\/span><\/p>/);
    const failed = render(me, data({ quests: { kind: 'error', code: 'error' } }));
    expect(failed).toMatch(/role="alert"/);
    expect(textOf(failed)).toContain('Problem:');
    expect(textOf(failed)).toContain('Try again');
    expect(textOf(render(me, data({ quests: { kind: 'ready', value: [] } })))).toContain('No quests are posted right now.');
    for (const d of [data({ quests: { kind: 'loading' } }), data({ quests: { kind: 'error', code: 'bad_response' } })]) expectAccessible(render(me, d));
  });

  it('20 at a time, with "Show more"', () => {
    const quests = manyQuests(45);
    const first = render(me, data({ quests: { kind: 'ready', value: quests } }));
    expect((first.match(/<article /g) ?? []).length).toBe(20);
    expect(textOf(first)).toContain('Showing 20 of 45 quests.');
    expect(textOf(first)).toContain('Show more quests');
    const all = render(me, data({ quests: { kind: 'ready', value: quests }, shownQuests: 60 }));
    expect((all.match(/<article /g) ?? []).length).toBe(45);
    expect(textOf(all)).not.toContain('Show more quests');
    expectAccessible(first);
  });

  it('optional details are left out when not given; pay is shown when given', () => {
    const html = render(me, data({ quests: { kind: 'ready', value: [questRow({ hours_per_week: null, location: null, pay_usd: 120, start_date: null, end_date: null })] } }));
    const text = textOf(html);
    expect(text).not.toContain('hours a week');
    expect(text).toContain('Format and place In person Schedule');
    expect(text).toContain('Pay 120 US dollars');
    expect(text).toContain('Dates Not given');
  });

  it('a quest the viewer posted cannot be reported', () => {
    const html = render(me, data({ quests: { kind: 'ready', value: [questRow({ publisher_id: ME })] } }));
    expect(textOf(html)).toContain('You posted this quest, so you cannot report it.');
    expect(html).not.toContain('Report this quest');
    expectAbsent(html, [ME]);
  });

  it('L6: an official link whose address looks unsafe is neither a link nor shown; the rest of the quest is', () => {
    const unsafe = [
      'https://example.org/\u202efdp.exe', // right-to-left override
      'https://example.org/\u2066x', // isolate
      'https://exa\u200bmple.org', // zero-width space
      'https://\u0435\u0445ample.org', // Cyrillic look-alike letters
      'https://exa mple.org',
      'https://good.example@evil.example/',
      'http://example.org/apply',
    ];
    for (const url of unsafe) {
      const html = render(me, data({ quests: { kind: 'ready', value: [questRow({ source_url: url })] } }));
      const text = textOf(html);
      // Only the page's own navigation is left.
      expect(links(html).filter((l) => !l.href.startsWith('/connect/cloud')), url).toEqual([]);
      expect(text, url).toContain('The link is not shown because its address looks unsafe.');
      expect(text, url).not.toContain('Link address');
      expect(text, url).not.toContain('Official link');
      expect(html, url).not.toContain(url);
      expect(text, url).toContain('Summer water-quality survey');
      expect(text, url).toContain('Report this quest');
      expectAccessible(html);
    }
  });

  it('L7: the list heading and the "Your reports" heading can take the focus after "Try again"', () => {
    const html = render(me);
    expect(html).toMatch(/<h2 id="posted-quests-heading" tabindex="-1"/);
    expect(html).toMatch(/<h2 id="your-reports-heading" tabindex="-1"/);
  });
});

describe('the report form', () => {
  const me = ready(STUDENT_13_17);
  const quest = questRow();
  const anchor = questAnchor(quest.id);
  const target = { kind: 'quest' as const, id: quest.id, anchor, own: false };

  it('opens in place: reasons, details with a limit, the daily limit; the opened button is replaced by the form heading', () => {
    const html = render(me, data({ form: openReportForm(target) }));
    const text = textOf(html);
    expect(html).toMatch(new RegExp(`<form id="${anchor}-report-quest"`));
    expect(html).toMatch(/<h4 id="[^"]+-heading" tabindex="-1"[^>]*><span lang="en">Report this quest<\/span><\/h4>/);
    expect(html).not.toMatch(new RegExp(`id="${anchor}-report-quest-open"`));
    expect(html).toMatch(new RegExp(`id="${anchor}-report-publisher-open"`));
    expect((html.match(/type="radio"/g) ?? []).length).toBe(7);
    expect(text).toContain('What is wrong? (required)');
    expect(text).toContain('Asks for money, a fee or a payment in advance');
    expect(html).toMatch(/<textarea[^>]*maxlength="1000"/i);
    expect(text).toContain('Up to 1000 characters.');
    expect(text).toContain('You can send up to 10 reports a day. You have sent 2 today.');
    expect(text).toContain('The publisher cannot see your report.');
    expect(html).toMatch(/<button type="submit"[^>]*><span lang="en">Send report<\/span><\/button>/);
    expect(textOf(render(me, data({ form: openReportForm(target), reportedToday: null })))).toContain('You can send up to 10 reports a day.');
    expectAccessible(html);
  });

  it('a problem is an alert with "Problem:"; busy disables the controls', () => {
    const form = { ...openReportForm(target), problem: { key: 'connect.cloud.error.daily_limit' as const, values: {} } };
    const html = render(me, data({ form, busy: true }));
    expect(html).toMatch(new RegExp(`<p id="${anchor}-report-quest-problem" role="alert" tabindex="-1"`));
    expect(textOf(html)).toContain('Problem:');
    for (const b of html.match(/<button\b[^>]*>/g) ?? []) {
      // The (i) button next to "Your reports" only shows an explanation; it is never disabled.
      if (b.includes('info-tip__button')) continue;
      if (/report|Send|Cancel/.test(b) || b.includes('submit')) expect(b).toMatch(/disabled=""/);
    }
    expect(html).toMatch(/<textarea[^>]*disabled=""/);
  });

  it('the result is shown on the quest as a status', () => {
    const html = render(me, data({ notice: { anchor, tone: 'done', line: { key: 'connect.cloud.quests.report.sent', values: {} } } }));
    expect(html).toMatch(new RegExp(`<p id="${anchor}-notice" tabindex="-1" role="status"`));
    expect(textOf(html)).toContain('Report sent to the reviewers of this site.');
  });
});

describe('your reports (decision 5)', () => {
  const me = ready(STUDENT_18_PLUS);

  it('Open or Closed only', () => {
    const html = render(me, data({ reports: { kind: 'ready', value: [ownReport(), ownReport({ id: 'r2', status: 'closed', target_kind: 'publisher', reason: 'spam' })] } }));
    const text = textOf(html);
    expect(text).toContain('Your reports');
    expect(text).toContain('About a quest Reason Asks for money, a fee or a payment in advance Sent on 2026-12-05 Status Open');
    expect(text).toContain('About a publisher Reason Spam Sent on 2026-12-05 Status Closed');
    expect(text).not.toMatch(/upheld|dismissed|uphold|dismiss/i);
    expectAccessible(html);
  });

  it('loading, error, empty, show more', () => {
    expect(render(me, data({ reports: { kind: 'loading' } }))).toContain('Loading your reports…');
    expect(textOf(render(me, data({ reports: { kind: 'error', code: 'error' } })))).toMatch(/Problem: .* Try again/);
    expect(textOf(render(me, data()))).toContain('You have not sent any reports.');
    const many = Array.from({ length: 25 }, (_, i) => ownReport({ id: `r${i}` }));
    const html = render(me, data({ reports: { kind: 'ready', value: many } }));
    expect(textOf(html)).toContain('Showing 20 of 25 reports.');
    expect(html).toContain('id="your-reports-19"');
    expect(html).not.toContain('id="your-reports-20"');
  });
});

/** 与 React 渲染文字时的转义一致，用来在 HTML 里找从字典取出的句子。 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
/** 中文模式下这个键：字典里的中文（不等于英文源，证明真的翻译了），在标 lang="zh" 的 span 里。 */
const zhSpan = (key: CloudMessageKey): string => {
  const zh = formatCloudMessageIn('zh', key);
  expect(zh, key).not.toBe(formatCloudMessage(key));
  return `<span lang="zh">${escapeHtml(zh)}</span>`;
};

describe('Chinese: this package\'s keys are translated (Chinese, marked lang="zh"); reused translated keys are zh', () => {
  it('quests page', () => {
    state.locale = 'zh';
    const html = render(ready(STUDENT_13_17));
    expect(html).toContain(zhSpan('connect.cloud.quests.before.heading'));
    expect(html).toContain(zhSpan('connect.cloud.quests.not_verified'));
    expect(html).not.toContain('<span lang="en">Not officially verified by Opportunity Compass.</span>');
    expect(html).toContain('<span lang="zh">用户发布</span>');
    expect(html).toContain('<span lang="zh">研究小组</span>');
  });
});

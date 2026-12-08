/**
 * /connect/cloud/review 的界面（./review-view）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关和语言换成测试控制的值（同 ../quests/render.test.ts）。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable；身份没准备好：没有任何一节；不是审核人：「不能用这个页面」。
 * - 七节各自的读中 / 出错（Problem: + Try again）/ 空 / 有内容 / 一次 20 条和「Show more」。
 * - 发布者：整行（名称、种类、状态、网址文字 + 新标签页链接、简介、时间）；每种状态能做的决定；查找按状态和名称。
 * - 任务：每一项内容、发布者名称 / 种类 / 状态、付钱的词（文字）、发布者没核实的警告；截止日期已过（第 11 条，connect_0004）：
 *   审核中的批准按钮是灰的，卡片上说为什么（开着拒绝的面板时也在），已发布的有警告；任务没有「Reason」一行。
 * - 原因（connect_0004）：发布者那一行的原因；面板里的原因下拉（每一项标 lang，没选原因时 aria-invalid）；审核记录里
 *   说明前面的 [代码] 用词说出来。
 * - 举报：举报人只编号（Reporter A / B、You、已删除），证据（举报时 / 现在）每种形状、维持会做什么、自己的举报不能处理，
 *   读证据时 own_record 与 not_found 同一句（第 24 条）。
 * - 锁定的卡片、审核记录（你 / 另一位审核人 / 自动，不显示 id）。
 * - 每个决定的就地确认面板（决定 10）：重读中不能确认、重读后的「上面就是现在的样子」、变了的提醒、说明框（必须写时标明）、
 *   不要写学生名字或联系方式的提醒、问题；verify 有要核对的几件事。
 * - 页面上没有任何账号 id 或 share_handle；一个 h1，标题按顺序，控件都有标签。
 * - 中文：本包的键已并入字典，显示字典里的中文并标 lang="zh"（期望值从字典取，且不等于英文源）；复用的已翻译的键标 zh。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadyIdentity } from '../access';
import { ALL_READY, ME, REVIEWER } from '../fixtures';
import type { IdentityState } from '../use-identity';
import type { CloudMessageKey } from '../messages';
import { formatCloudMessage, formatCloudMessageIn } from '../text';
import {
  cardReport,
  cardSnapshot,
  hiddenPublisherSnapshot,
  hiddenQuestSnapshot,
  HANDLE_1,
  HANDLE_2,
  invitationReport,
  loadingData,
  lockedHandle,
  logRow,
  manyPublishers,
  NO_ACTIONS,
  OTHER_REVIEWER,
  PUB_A,
  PUB_B,
  PUB_C,
  postedQuest,
  publisherReport,
  publisherSnapshot,
  QUEST_1,
  QUEST_2,
  questSnapshot,
  readyData,
  report,
  REPORT_1,
  REPORT_2,
  REPORT_3,
  REPORT_4,
  REPORTER_2,
  reviewQuest,
  SECRET_IDS,
  suspendedPublisher,
  talentCard,
  verifiedPublisher,
  waitingPublisher,
} from './fixtures';
import {
  currentRow,
  LOADING,
  openDecision,
  valueOf,
  type DecisionState,
  type DecisionTarget,
  type Evidence,
  type Loadable,
  type NowRows,
  type ReviewData,
  type ReviewLists,
} from './present';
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

const { ReviewView } = await import('./review-view');
const { ConnectUnavailable } = await import('../../unavailable');

afterEach(() => {
  state.open = true;
  state.locale = 'en';
});

const noop = () => {};
const ready = (identity: ReadyIdentity): IdentityState => ({ kind: 'ready', identity });
const ME_READY = ready(REVIEWER);
const render = (d: ReviewData = readyData(), identity: IdentityState = ME_READY) =>
  renderToStaticMarkup(createElement(ReviewView, { identity, onRetry: noop, data: d, actions: NO_ACTIONS }));
const unavailable = () => renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement);
const NOT_READY: IdentityState[] = [{ kind: 'loading' }, { kind: 'signed_out' }, { kind: 'no_account' }, { kind: 'error', code: 'error' }];
const EVERY_STATE: IdentityState[] = [{ kind: 'closed' }, ...NOT_READY, ...Object.values(ALL_READY).map(ready)];
const SECTION_HEADINGS = [
  'Publishers waiting for an identity check',
  'Look up other publishers',
  'Quests waiting for review',
  'Posted quests',
  'Open reports',
  'Locked talent cards',
  'Review log',
];

/** 七节的 h2 文字（按页面顺序）。 */
const h2s = (html: string): string[] => [...html.matchAll(/<h2 id="review-[^"]+-heading"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1]));

const listsOf = (d: ReviewData): ReviewLists => ({
  publishers: valueOf(d.publishers),
  quests: valueOf(d.quests),
  reports: valueOf(d.reports),
  locked: valueOf(d.locked),
  lookup: d.lookup,
  keys: d.keys,
  evidence: d.evidence,
});

/** 「Now」按 id 读到的行（没给的为 null：没读或读不到）。 */
const nowRows = (rows: Partial<NowRows> = {}): Loadable<NowRows> => ({ kind: 'ready', value: { publisher: null, quest: null, card: null, ...rows } });
/** report() 的「Now」：发布者已核实、任务已发布。 */
const NOW_POSTED = nowRows({ publisher: verifiedPublisher(), quest: postedQuest() });
const evidenceOf = (reportId: string, snapshot: Evidence['snapshot'], now: Evidence['now'] = NOW_POSTED): Evidence => ({ reportId, snapshot, now });

/** 打开一个决定（重读完了的样子，或者 over 里改成别的样子）。 */
function withDecision(d: ReviewData, target: DecisionTarget, over: Partial<DecisionState> = {}): ReviewData {
  const now = currentRow(target, listsOf(d));
  if (now === null) throw new Error('no such row');
  const decision: DecisionState = { ...openDecision(target, now), phase: 'ready', seen: now.seen, ...over };
  const evidence: Evidence | null =
    target.kind === 'report' ? (d.evidence ?? evidenceOf(target.id, { kind: 'ready', value: questSnapshot })) : d.evidence;
  return { ...d, decision, evidence };
}

/** 一个元素（按 id）的开始标签。 */
const tagOf = (html: string, id: string): string => {
  const m = new RegExp(`<[a-z0-9]+ [^>]*id="${id}"[^>]*>`).exec(html);
  if (m === null) throw new Error(`no element ${id}`);
  return m[0];
};

/** 一张卡片（article，按 id）的 HTML。 */
const cardOf = (html: string, id: string): string => {
  const start = html.indexOf(`<article id="${id}"`);
  if (start < 0) throw new Error(`no card ${id}`);
  return html.slice(start, html.indexOf('</article>', start) + '</article>'.length);
};

describe('gate closed: every state renders exactly ConnectUnavailable', () => {
  for (const identity of EVERY_STATE) {
    it(identity.kind === 'ready' ? `ready (${identity.identity.account.roles.join(', ')})` : identity.kind, () => {
      state.open = false;
      expect(render(readyData(), identity)).toBe(unavailable());
    });
  }
});

describe('gate open, identity not ready: no section, nothing read is shown', () => {
  for (const identity of NOT_READY) {
    it(identity.kind, () => {
      const html = render(readyData(), identity);
      expect(html).not.toContain('<section id="review-');
      expect(html).not.toContain('Riverside Robotics Club');
      expect(html).toContain('<h1');
      expectAccessible(html);
    });
  }
});

describe('only reviewers can use the page', () => {
  for (const [name, me] of Object.entries(ALL_READY)) {
    it(name, () => {
      const html = render(readyData(), ready(me));
      const text = textOf(html);
      if (me.reviewer) {
        expect(h2s(html)).toEqual(SECTION_HEADINGS);
        expect(text).not.toContain('Your account cannot use this page.');
      } else {
        expect(text).toContain('Your account cannot use this page.');
        expect(html).not.toContain('<section id="review-');
        // (A publisher's own name is in the shell's "who you are" line; the review data is not shown.)
        for (const shown of ['Harbor Ecology Lab', 'Summer water-quality survey', 'Reporter A', 'Locked card A']) expect(text).not.toContain(shown);
      }
      expectAccessible(html);
    });
  }
});

describe('the page frame', () => {
  const html = render();
  const text = textOf(html);

  it('one h1, the intro, seven sections each named by its h2, in order', () => {
    expect(html).toMatch(/<h1[^>]*>.*Review.*<\/h1>/);
    expect(text).toContain('Every decision here is written to the review log with your note, and with the reason when there is one.');
    expect(text).toContain('Other reviewers can read your notes; publishers and reporters cannot.');
    expect(h2s(html)).toEqual(SECTION_HEADINGS);
    for (const id of ['review-waiting', 'review-lookup', 'review-in-review', 'review-posted', 'review-reports', 'review-locked', 'review-log']) {
      expect(tagOf(html, id)).toMatch(new RegExp(`<section id="${id}" aria-labelledby="${id}-heading"`));
      expect(html).toContain(`<h2 id="${id}-heading"`);
    }
    expectAccessible(html);
  });

  it('no account id or share handle anywhere, even with every panel and the evidence open', () => {
    expectAbsent(html, SECRET_IDS);
    expectAbsent(html, [ME]);
    const busy = withDecision(readyData({ reports: { kind: 'ready', value: [report(), publisherReport(), cardReport(), invitationReport()] } }), {
      kind: 'report',
      id: REPORT_1,
      decision: 'uphold',
    });
    for (const d of [
      busy,
      withDecision(readyData(), { kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'verify' }),
      withDecision(readyData(), { kind: 'unlock', id: HANDLE_2 }),
      readyData({
        reports: { kind: 'ready', value: [cardReport()] },
        evidence: evidenceOf(REPORT_3, { kind: 'ready', value: cardSnapshot }, nowRows({ card: talentCard() })),
        log: { kind: 'ready', value: [logRow({ action: 'lock_talent', target_kind: 'talent', target_id: HANDLE_2, note: 'Card text broke the rules.' })] },
      }),
    ]) {
      const h = render(d);
      expectAbsent(h, SECRET_IDS);
      expectAbsent(h, [ME]);
      expectAccessible(h);
    }
  });

  it('no student age, no window.confirm, no wording that promises or endorses', () => {
    expect(text).not.toMatch(/13[–-]17|18 or over|aged/);
    expect(html).not.toMatch(/confirm\(/);
    expect(text).not.toMatch(/verified opportunit|guarantee|approved by Opportunity Compass/i);
  });
});

describe('every list: loading, problem, empty', () => {
  it('loading: each section says so in role="status", no decision buttons', () => {
    const html = render(loadingData());
    expect(html.match(/<p role="status"><span lang="en">Loading…<\/span><\/p>/g)).toHaveLength(7);
    expect(textOf(html)).not.toMatch(/\b(Verify|Approve|Uphold|Unlock)\b/);
    expectAccessible(html);
  });

  it('problem: "Problem:" and the read sentence in role="alert", and Try again, in each section', () => {
    const error = { kind: 'error', code: 'error' } as const;
    const html = render(readyData({ publishers: error, quests: error, reports: error, locked: error, log: { kind: 'error', code: 'not_reviewer' } }));
    expect(html.match(/<p role="alert">/g)).toHaveLength(7);
    expect(textOf(html).match(/Problem:/g)).toHaveLength(7);
    expect(textOf(html).match(/Try again/g)).toHaveLength(7);
    expectAccessible(html);
  });

  it('empty: a sentence for each list', () => {
    const empty = readyData({
      publishers: { kind: 'ready', value: { unverified: [], verified: [], suspended: [] } },
      quests: { kind: 'ready', value: { inReview: [], published: [] } },
      reports: { kind: 'ready', value: [] },
      locked: { kind: 'ready', value: [] },
      log: { kind: 'ready', value: [] },
    });
    const text = textOf(render(empty));
    for (const sentence of [
      'No publishers are waiting for an identity check.',
      'No publishers match.',
      'No quests are waiting for review.',
      'No quests are posted.',
      'No reports are open.',
      'No talent cards are locked.',
      'No decisions yet.',
    ]) {
      expect(text).toContain(sentence);
    }
    expectAccessible(render(empty));
  });

  it('rows that could not be read, and a list cut at the cap, are said in each section; the rest is shown (B1, B5)', () => {
    const note = { unreadable: 2, capped: true };
    const d = readyData();
    const html = render(
      readyData({
        publishers: { ...(d.publishers as { kind: 'ready'; value: never }), note },
        quests: { ...(d.quests as { kind: 'ready'; value: never }), note },
        reports: { kind: 'ready', value: [], note },
        locked: { kind: 'ready', value: [lockedHandle()], note },
        log: { kind: 'ready', value: [logRow()], note: { unreadable: 1, capped: false } },
      }),
    );
    const text = textOf(html);
    // Publishers: waiting and lookup; quests: in review and posted; reports; locked cards: 6 sections, plus the log's one line.
    expect(text.match(/Entries that could not be read: 2\. They are not shown here\./g)).toHaveLength(6);
    expect(text.match(/Entries that could not be read: 1\. They are not shown here\./g)).toHaveLength(1);
    expect(text.match(/This list is very long, so only part of it is shown here\./g)).toHaveLength(6);
    expect(text).toContain('Riverside Robotics Club');
    expect(text).toContain('No reports are open.');
    expect(textOf(render())).not.toMatch(/could not be read|very long/);
    expectAccessible(html);
  });

  it('an address that does not look safe is neither a link nor shown (../safe-link)', () => {
    const unsafe = [
      'javascript:alert(1)',
      'http://example.org/plain',
      'https://example.org/\u202egnp.exe',
      'https://good.example@evil.example/',
      'https://exa mple.org',
    ];
    for (const url of unsafe) {
      const html = render(
        readyData({
          publishers: { kind: 'ready', value: { unverified: [waitingPublisher({ organization_url: url })], verified: [], suspended: [] } },
          quests: { kind: 'ready', value: { inReview: [reviewQuest({ source_url: url })], published: [] } },
        }),
      );
      const text = textOf(html);
      expect(text.match(/The link is not shown because its address looks unsafe\./g), url).toHaveLength(2);
      expect(html, url).not.toContain(url);
      expect(links(html).filter((l) => /^(https?|javascript):/i.test(l.href)), url).toEqual([]);
    }
    // A safe address is still a link, shown as text too.
    expect(links(render()).map((l) => l.href)).toContain('https://example.org/robotics');
  });
});

describe('publishers waiting for an identity check', () => {
  const html = render();
  const card = cardOf(html, 'review-waiting-1');
  const text = textOf(card);

  it('shows the whole row: name, kind, status, website as text and as a new-tab link, description, dates', () => {
    expect(card).toMatch(/<h3 id="review-waiting-1-title" dir="auto"[^>]*>Riverside Robotics Club<\/h3>/);
    for (const part of [
      'Kind Student club',
      "Status Not verified: the organization's identity is not marked as checked by a reviewer.",
      'Organization website Address: https://example.org/robotics Organization website (opens in a new tab)',
      'Description A school robotics club.',
      'Signed up 2026-12-01 at 10:00 UTC',
      'Profile last changed 2026-12-01 at 10:00 UTC',
    ]) {
      expect(text).toContain(part);
    }
    const link = links(card).find((l) => l.href === 'https://example.org/robotics');
    expect(link?.tag).toMatch(/target="_blank"/);
    expect(link?.tag).toMatch(/rel="noopener noreferrer"/);
    // The address text is isolated (written by the publisher).
    expect(card).toContain('Address: ⁨https://example.org/robotics⁩');
  });

  it('two decisions: Verify and Suspend', () => {
    expect(card).toContain('id="review-waiting-1-verify"');
    expect(card).toContain('id="review-waiting-1-suspend"');
    expect(card).not.toMatch(/-(unverify|reinstate)"/);
  });

  it('no website or description given', () => {
    const t = textOf(render(readyData({ publishers: { kind: 'ready', value: { unverified: [waitingPublisher({ organization_url: null, description: '  ' })], verified: [], suspended: [] } } })));
    expect(t).toContain('Organization website No website given');
    expect(t).toContain('Description No description given');
  });

  it('20 at a time with Show more (decision 11)', () => {
    const many = readyData({ publishers: { kind: 'ready', value: { unverified: manyPublishers(25), verified: [], suspended: [] } } });
    const h = render(many);
    // Row keys count from 1 in the order the rows were first read.
    expect(h).toContain('id="review-waiting-20"');
    expect(h).not.toContain('id="review-waiting-21"');
    expect(textOf(h)).toContain('Showing 20 of 25. Show more publishers waiting');
    const all = render({ ...many, shown: { ...many.shown, waiting: 40 } });
    expect(all).toContain('id="review-waiting-25"');
    expect(textOf(all)).not.toContain('Show more publishers waiting');
  });
});

describe('look up other publishers', () => {
  it('verified by default: the row and its decisions (Withdraw verification, Suspend)', () => {
    const html = render();
    const card = cardOf(html, 'review-lookup-2');
    expect(textOf(card)).toContain('Harbor Ecology Lab');
    expect(textOf(card)).toContain("Status Verified: a reviewer checked the organization's identity, nothing more.");
    expect(textOf(card)).toContain('Identity checked on 2026-11-20 at 09:15 UTC');
    expect(card).toContain('id="review-lookup-2-unverify"');
    expect(card).toContain('id="review-lookup-2-suspend"');
    expect(textOf(html)).toContain('Matching publishers: 1');
    const radios = html.match(/<input type="radio" name="review-lookup-status"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    expect(radios.find((r) => r.includes('value="verified"'))).toMatch(/checked/);
    expect(radios.find((r) => r.includes('value="suspended"'))).not.toMatch(/checked/);
    expect(html).toContain('<label for="review-lookup-query"');
  });

  it('suspended: Reinstate only', () => {
    const html = render(readyData({ lookup: { status: 'suspended', query: '' } }));
    const card = cardOf(html, 'review-lookup-3');
    expect(textOf(card)).toContain('Quick Cash Tutors');
    expect(textOf(card)).toContain('Suspended on 2026-11-25 at 12:00 UTC');
    expect(textOf(card)).toContain('Organization website No website given');
    expect(card).toContain('id="review-lookup-3-reinstate"');
    expect(card).not.toMatch(/-(verify|unverify|suspend)"/);
  });

  it('connect_0004: the stored reason of a publisher is shown in words, also an automatic one or one this page does not know', () => {
    const CASES: [Parameters<typeof suspendedPublisher>[0], string][] = [
      [{ status_reason: 'rules_broken' }, 'Reason Broke the posting rules'],
      [{ status_reason: 'upheld_reports' }, 'Reason Suspended automatically after a review upheld what was reported'],
      [{ status_reason: 'unknown' }, 'Reason A reason this page does not know'],
    ];
    for (const [over, line] of CASES) {
      const html = render(readyData({ lookup: { status: 'suspended', query: '' }, publishers: { kind: 'ready', value: { unverified: [], verified: [], suspended: [suspendedPublisher(over)] } } }));
      expect(textOf(cardOf(html, 'review-lookup-1')), line).toContain(line);
    }
    const waiting = render(readyData({ publishers: { kind: 'ready', value: { unverified: [waitingPublisher({ status_reason: 'profile_changed' })], verified: [], suspended: [] } } }));
    expect(textOf(cardOf(waiting, 'review-waiting-1'))).toContain('Reason The profile changed, so the identity has to be checked again');
    // No reason stored: no Reason row.
    expect(textOf(cardOf(render(), 'review-waiting-1'))).not.toMatch(/\bReason\b/);
  });

  it('the name filter', () => {
    expect(textOf(render(readyData({ lookup: { status: 'verified', query: '  harbor ' } })))).toContain('Matching publishers: 1');
    const none = render(readyData({ lookup: { status: 'verified', query: 'zzz' } }));
    expect(textOf(none)).toContain('No publishers match.');
    expect(none).not.toMatch(/id="review-lookup-\d+"/);
    expect(none).toMatch(/<p role="status" class="text-sm"><span lang="en">No publishers match\.<\/span><\/p>/);
  });
});

describe('quests waiting for review and posted quests', () => {
  it('every field, the publisher with kind and status, the no-fee statements, the dates', () => {
    const html = render();
    const card = cardOf(html, `quest-${QUEST_1}`);
    const text = textOf(card);
    for (const part of [
      'Summer water-quality survey',
      "Publisher Harbor Ecology Lab · Research group Verified: a reviewer checked the organization's identity, nothing more.",
      'Title Summer water-quality survey',
      'Goal Help a lab sample river water every Saturday.',
      'Category Research',
      'Who can take part High school students who can travel to the river.',
      'Format In person',
      'Location Riverside Park',
      'Schedule Saturdays, 9:00 to 12:00',
      'Start date 2027-06-01',
      'End date 2027-08-15',
      'Hours per week 3 hours a week',
      'Compensation A certificate and a reference letter.',
      'Pay Not given',
      'Application deadline 2027-05-01',
      'Official link Address: https://example.org/water-survey Official link (opens in a new tab)',
      'Says there is no fee Yes',
      'Says there is no payment in advance Yes',
      'Submitted 2026-12-02 at 08:00 UTC',
    ]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain('First submitted');
    expect(card).toContain(`id="quest-${QUEST_1}-approve"`);
    expect(card).toContain(`id="quest-${QUEST_1}-reject"`);
    expect(text).not.toContain('Warning:');
    const posted = cardOf(html, `quest-${QUEST_2}`);
    expect(textOf(posted)).toContain('Posted 2026-12-03 at 10:00 UTC');
    expect(posted).toContain(`id="quest-${QUEST_2}-remove"`);
    expect(posted).not.toMatch(/-(approve|reject)"/);
  });

  it('words that may mean paying are listed in words (not only colour)', () => {
    const q = reviewQuest({ goal: 'Pay a deposit to join.', compensation: 'No fee.', pay_usd: 50, no_upfront_payment: false });
    const text = textOf(cardOf(render(readyData({ quests: { kind: 'ready', value: { inReview: [q], published: [] } } })), `quest-${QUEST_1}`));
    expect(text).toContain('Words that may mean students are asked to pay');
    expect(text).toContain('“deposit” in the goal');
    expect(text).toContain('“fee” in the compensation');
    expect(text).toContain('“no fee” is listed too');
    expect(text).toContain('Pay 50 US dollars');
    expect(text).toContain('Says there is no payment in advance No');
  });

  it('trap 11 (connect_0004): a passed deadline in review disables Approve, with a sentence next to it; Reject still works; not when the deadline is today or the day is unknown', () => {
    const late = render(readyData({ today: '2027-05-02' }));
    const blockedId = `quest-${QUEST_1}-decision-blocked`;
    const approve = tagOf(late, `quest-${QUEST_1}-approve`);
    expect(approve).toContain('disabled=""');
    expect(approve).toContain(`aria-describedby="${blockedId}"`);
    const reject = tagOf(late, `quest-${QUEST_1}-reject`);
    expect(reject).not.toContain('disabled=""');
    expect(reject).not.toContain('aria-describedby');
    expect(textOf(cardOf(late, `quest-${QUEST_1}`))).toContain(
      'Warning: The application deadline, 2027-05-01, has passed, so this quest cannot be approved. Students do not see a quest whose deadline has passed.',
    );
    // The sentence comes before the buttons it explains.
    expect(late.indexOf(`id="${blockedId}"`)).toBeLessThan(late.indexOf(`id="quest-${QUEST_1}-approve"`));
    // A posted quest keeps its own warning (removing it is still possible).
    expect(textOf(cardOf(late, `quest-${QUEST_2}`))).toContain(
      'Warning: The application deadline, 2027-05-01, has passed, so students no longer see this quest.',
    );
    expect(tagOf(late, `quest-${QUEST_2}-remove`)).not.toContain('disabled=""');
    expectAccessible(late);
    for (const today of ['2027-05-01', null]) {
      const html = render(readyData({ today }));
      expect(textOf(cardOf(html, `quest-${QUEST_1}`))).not.toContain('Warning:');
      expect(tagOf(html, `quest-${QUEST_1}-approve`)).not.toContain('disabled=""');
      expect(html).not.toContain(blockedId);
    }
  });

  it('L2: the passed-deadline sentence stays on the card while the Reject panel is open (the buttons are hidden then)', () => {
    const late = readyData({ today: '2027-05-02' });
    const html = render(withDecision(late, { kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'reject' }));
    const card = cardOf(html, `quest-${QUEST_1}`);
    expect(card).not.toContain(`id="quest-${QUEST_1}-approve"`);
    expect(card).toContain(`id="quest-${QUEST_1}-decision-blocked"`);
    expect(textOf(card)).toContain('Warning: The application deadline, 2027-05-01, has passed, so this quest cannot be approved.');
    expect(card.indexOf(`id="quest-${QUEST_1}-decision-blocked"`)).toBeLessThan(card.indexOf('<form'));
    expectAccessible(html);
  });

  it('L9: a quest has no Reason row (only quests in review or posted are shown here, and their stored reason is always empty)', () => {
    // Even with fixtures that cannot happen, nothing is shown: the reason of a quest is only in the review log.
    for (const q of [reviewQuest({ review_reason: 'duplicate' }), postedQuest({ review_reason: 'upheld_report' })]) {
      const html = render(readyData({ quests: { kind: 'ready', value: q.status === 'in_review' ? { inReview: [q], published: [] } : { inReview: [], published: [q] } } }));
      expect(textOf(cardOf(html, `quest-${q.id}`))).not.toMatch(/\bReason\b/);
    }
  });

  it('a publisher that is not verified now: a warning in words; an unreadable publisher says so', () => {
    const q = reviewQuest({ publisher: { display_name: 'Harbor Ecology Lab', kind: 'research_group', status: 'suspended' } });
    const text = textOf(cardOf(render(readyData({ quests: { kind: 'ready', value: { inReview: [q], published: [] } } })), `quest-${QUEST_1}`));
    expect(text).toContain("Warning: Its publisher is not verified now (the organization's identity is not marked as checked by a reviewer), so this quest cannot be approved.");
    expect(text).toContain('Suspended: cannot change its profile, submit quests or invite students.');
    const gone = reviewQuest({ publisher: null });
    expect(textOf(render(readyData({ quests: { kind: 'ready', value: { inReview: [gone], published: [] } } })))).toContain(
      "Publisher The publisher's details could not be read.",
    );
  });

  it('a quest resubmitted after a withdrawal shows when it was first submitted', () => {
    const q = reviewQuest({ first_submitted_at: '2026-11-01T08:00:00Z' });
    expect(textOf(render(readyData({ quests: { kind: 'ready', value: { inReview: [q], published: [] } } })))).toContain(
      'First submitted 2026-11-01 at 08:00 UTC',
    );
  });
});

describe('decisions: inline confirmation showing the row just read again (decision 10)', () => {
  const ALL: [DecisionTarget, string, string, boolean, ReviewData?][] = [
    [{ kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'verify' }, 'Verify Riverside Robotics Club?', 'Yes, verify', false],
    [{ kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'suspend' }, 'Suspend Riverside Robotics Club?', 'Yes, suspend', false],
    [{ kind: 'publisher', section: 'lookup', id: PUB_B, decision: 'unverify' }, 'Withdraw verification from Harbor Ecology Lab?', 'Yes, withdraw verification', false],
    [{ kind: 'publisher', section: 'lookup', id: PUB_B, decision: 'suspend' }, 'Suspend Harbor Ecology Lab?', 'Yes, suspend', false],
    [
      { kind: 'publisher', section: 'lookup', id: PUB_C, decision: 'reinstate' },
      'Reinstate Quick Cash Tutors?',
      'Yes, reinstate',
      // 第二轮：恢复的说明必须写。
      true,
      readyData({ lookup: { status: 'suspended', query: '' } }),
    ],
    [{ kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'approve' }, 'Approve and post Summer water-quality survey?', 'Yes, approve and post', false],
    [{ kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'reject' }, 'Reject Summer water-quality survey?', 'Yes, reject', false],
    [{ kind: 'quest', section: 'published', id: QUEST_2, decision: 'remove' }, 'Remove Weekend coding mentor?', 'Yes, remove', false],
    [{ kind: 'report', id: REPORT_1, decision: 'uphold' }, 'Uphold this report?', 'Yes, uphold', true],
    [{ kind: 'report', id: REPORT_1, decision: 'dismiss' }, 'Dismiss this report?', 'Yes, dismiss', true],
    [{ kind: 'unlock', id: HANDLE_2 }, 'Unlock this card?', 'Yes, unlock', true],
  ];

  for (const [target, question, yes, required, base] of ALL) {
    const name = target.kind === 'unlock' ? 'unlock' : target.decision;
    it(`${target.kind} ${name}`, () => {
      const d = withDecision(base ?? readyData(), target);
      const html = render(d);
      const anchor = d.decision!.anchor;
      const form = html.slice(html.indexOf(`<form id="${anchor}-decision"`), html.indexOf('</form>', html.indexOf(`<form id="${anchor}-decision"`)));
      const text = textOf(form);
      expect(form).toMatch(new RegExp(`<form id="${anchor}-decision" novalidate="" aria-labelledby="${anchor}-decision-question"`, 'i'));
      expect(text).toContain(question);
      // The question is the user's text isolated.
      if (target.kind === 'publisher' || target.kind === 'quest') expect(form).toMatch(/⁨[^⁩]+⁩/);
      expect(text).toContain('The details above were just read again: this is what you are deciding on.');
      expect(text).toContain(required ? 'Note (required)' : 'Note (optional)');
      expect(form).toMatch(new RegExp(`<textarea id="[^"]+-note" rows="3" maxlength="1000"[^>]*aria-required="${required}"`, 'i'));
      // connect_0004: reject, remove, unverify and suspend need a reason from the list; the others have none.
      const needsReason = ['reject', 'remove', 'unverify', 'suspend'].includes(name);
      expect(form.includes(`<select id="${anchor}-decision-reason"`), name).toBe(needsReason);
      expect(text.includes('Reason (required)'), name).toBe(needsReason);
      if (needsReason) {
        expect(form).toMatch(new RegExp(`<label for="${anchor}-decision-reason"`));
        expect(tagOf(form, `${anchor}-decision-reason`)).toMatch(/aria-required="true"/);
        expect(tagOf(form, `${anchor}-decision-reason`)).toContain(`aria-describedby="${anchor}-decision-reason-hint"`);
        expect(text).toContain('The publisher sees this reason on its own page. Your note is only for reviewers.');
        expect(text.indexOf('Reason (required)')).toBeLessThan(text.indexOf('Note (optional)'));
      }
      expect(text).toContain("Do not write any student's name or contact details in the note.");
      expect(text).toContain('At most 1000 characters. Other reviewers can read it in the review log; publishers and reporters cannot.');
      expect(form).toMatch(new RegExp(`<button type="submit"[^>]*min-h-11[^>]*><span lang="en">${yes}</span></button>`));
      expect(text).toContain('Cancel');
      // The buttons that open a decision are hidden on this card while its panel is open.
      expect(html).not.toContain(`id="${anchor}-${name}"`);
      expect(text.indexOf(question)).toBeLessThan(text.indexOf(yes));
      expectAccessible(html);
    });
  }

  it('connect_0004: the reason list offers only the reasons a reviewer can choose, after "Choose a reason…"; the chosen one is selected', () => {
    const selectOf = (html: string, anchor: string): string => {
      const start = html.indexOf(`<select id="${anchor}-decision-reason"`);
      return html.slice(start, html.indexOf('</select>', start));
    };
    const optionsOf = (html: string, anchor: string): string[][] =>
      [...selectOf(html, anchor).matchAll(/<option value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)].map((m) => [m[1], textOf(m[3]), /selected/.test(m[2]) ? 'selected' : '']);
    const langsOf = (html: string, anchor: string): string[] =>
      [...selectOf(html, anchor).matchAll(/<option value="[^"]*"([^>]*)>/g)].map((m) => /lang="([^"]+)"/.exec(m[1])?.[1] ?? 'none');
    const QUEST_REASONS = [
      ['missing_information', 'Required information is missing or unclear'],
      ['fee_or_upfront_payment', 'Charges a fee or asks students to pay first'],
      ['source_not_official', 'The source link is not an official page, or does not open'],
      ['eligibility_unclear', 'It is not clear who can take part'],
      ['not_an_opportunity', 'Not an opportunity for students'],
      ['unsafe_or_inappropriate', 'Unsafe or inappropriate content'],
      ['duplicate', 'Duplicates another quest'],
    ];
    // 第二轮：deadline_passed 只在拒绝的下拉里（移除没有它）。
    const REJECT_REASONS = [...QUEST_REASONS, ['deadline_passed', 'The application deadline has passed']];
    const PUBLISHER_REASONS = [
      ['identity_not_confirmed', "The organization's identity cannot be confirmed"],
      ['website_mismatch', 'The website does not match the details given'],
      ['email_domain_mismatch', 'The email domain does not match the organization'],
      ['contact_person_unclear', 'It is not clear who is responsible'],
      ['rules_broken', 'Broke the posting rules'],
    ];
    const none = ['', 'Choose a reason…'];
    for (const [i, reasons] of [[6, REJECT_REASONS], [7, QUEST_REASONS], [1, PUBLISHER_REASONS], [2, PUBLISHER_REASONS]] as const) {
      const d = withDecision(ALL[i][4] ?? readyData(), ALL[i][0]);
      const html = render(d);
      expect(optionsOf(html, d.decision!.anchor), String(i)).toEqual([[...none, 'selected'], ...reasons.map(([v, t]) => [v, t, ''])]);
      // Every option is marked with the language it is shown in (the reason texts are not translated yet), and so is
      // the closed list (the language of the chosen option).
      expect(langsOf(html, d.decision!.anchor), String(i)).toEqual(Array(reasons.length + 1).fill('en'));
      expect(tagOf(html, `${d.decision!.anchor}-decision-reason`)).toContain('lang="en"');
    }
    // The automatic reasons are never offered.
    const html = render(withDecision(readyData(), ALL[1][0]));
    for (const auto of ['profile_changed', 'upheld_reports', 'account_not_eligible', 'reinstated', 'upheld_report']) expect(html).not.toContain(`value="${auto}"`);
    const chosen = withDecision(readyData(), ALL[6][0], { reason: 'duplicate' });
    expect(optionsOf(render(chosen), chosen.decision!.anchor).find(([v]) => v === 'duplicate')?.[2]).toBe('selected');
  });

  it('verify: the checklist (a reminder, not saved) and what verifying means', () => {
    const text = textOf(render(withDecision(readyData(), ALL[0][0])));
    for (const part of [
      'Before you verify, check that:',
      'the organization has an official website that matches the name, kind and description above;',
      "the organization uses email addresses on its own domain (the same as its website's);",
      'a named adult at the organization is responsible for what it posts here.',
      'This list is a reminder only and is not saved.',
      "The publisher is marked verified, which only means a reviewer checked the organization's identity.",
    ]) {
      expect(text).toContain(part);
    }
    expect(textOf(render(withDecision(readyData(), ALL[1][0])))).not.toContain('Before you verify');
  });

  it('effects in plain words for every decision', () => {
    const EFFECTS: Record<string, string> = {
      verify: "only means a reviewer checked the organization's identity",
      unverify:
        "The publisher is no longer marked verified (organization's identity checked). Its pending invitations are withdrawn, and students stop seeing its posted quests until a reviewer checks its identity again. The publisher sees the reason you choose, but not your note.",
      suspend:
        'Its pending invitations are withdrawn, and its posted quests go back to waiting for review. The publisher sees the reason you choose, but not your note.',
      reinstate: "it is not verified: its organization's identity has to be checked again. Its quests are not posted again.",
      approve: 'The quest is posted. Students see it while its publisher stays verified',
      reject: 'The quest is not posted. The publisher sees that it was rejected and the reason you choose, but not your note.',
      remove: 'The quest is taken down and cannot be posted again. Pending invitations to it are withdrawn. The publisher sees that it was removed and the reason you choose, but not your note.',
      uphold: 'The report is closed as upheld. What that changes is listed above.',
      dismiss: 'The report is closed and nothing else changes.',
      unlock: 'The card is unlocked, but sharing stays off until the student turns it back on.',
    };
    for (const [target, , , , base] of ALL) {
      const name = target.kind === 'unlock' ? 'unlock' : target.decision;
      expect(textOf(render(withDecision(base ?? readyData(), target))), name).toContain(EFFECTS[name]);
    }
    // Suspension never says who suspended.
    const html = render(withDecision(readyData(), ALL[1][0]));
    const form = textOf(html.slice(html.indexOf('<form id="review-waiting-1-decision"'), html.indexOf('</form>')));
    expect(form).toContain('Suspend Riverside Robotics Club?');
    expect(form).not.toMatch(/suspended by|by a reviewer|by Opportunity Compass/i);
  });

  it('while the row is read again: role="status", and the confirm button is disabled', () => {
    const html = render(withDecision(readyData(), ALL[5][0], { phase: 'checking' }));
    expect(html).toMatch(/<p role="status" class="text-sm"><span lang="en">Reading this again so that you decide on the current version…<\/span><\/p>/);
    expect(html).toMatch(/<button type="submit" class="[^"]*" disabled=""><span lang="en">Yes, approve and post<\/span><\/button>/);
    expect(html).not.toContain('The details above were just read again');
  });

  it('changed since it was opened (or stale): an alert that can take focus', () => {
    const html = render(withDecision(readyData(), ALL[0][0], { changed: true }));
    expect(tagOf(html, 'review-waiting-1-decision-changed')).toMatch(/role="alert" tabindex="-1"/);
    expect(textOf(html)).toContain('This changed since you opened it. Read the details above again before you decide.');
  });

  it('a problem stays in the panel with "Problem:"', () => {
    const html = render(withDecision(readyData(), ALL[1][0], { problem: { key: 'connect.cloud.review.note.required', values: {} } }));
    expect(tagOf(html, 'review-waiting-1-decision-problem')).toMatch(/role="alert" tabindex="-1"/);
    expect(textOf(html)).toContain('Problem: Write a note: this decision needs one.');
  });

  it('L1: a problem about the reason or the note marks that control invalid and points it at the problem; other problems mark nothing', () => {
    const problemId = 'review-waiting-1-decision-problem';
    const reasonTag = (html: string) => tagOf(html, 'review-waiting-1-decision-reason');
    const noteTag = (html: string) => tagOf(html, 'review-waiting-1-decision-note');
    const noReason = render(withDecision(readyData(), ALL[1][0], { problem: { key: 'connect.cloud.error.reason_required', values: {} } }));
    expect(reasonTag(noReason)).toContain('aria-invalid="true"');
    expect(reasonTag(noReason)).toContain(`aria-describedby="review-waiting-1-decision-reason-hint ${problemId}"`);
    expect(noteTag(noReason)).not.toContain('aria-invalid');
    expect(textOf(noReason)).toContain('Problem: Choose a reason for this decision.');
    const tooLong = render(withDecision(readyData(), ALL[1][0], { problem: { key: 'connect.cloud.review.note.too_long', values: { max: 1000 } } }));
    expect(noteTag(tooLong)).toContain('aria-invalid="true"');
    expect(noteTag(tooLong)).toContain(`aria-describedby="review-waiting-1-decision-note-warning review-waiting-1-decision-note-hint ${problemId}"`);
    expect(reasonTag(tooLong)).not.toContain('aria-invalid');
    const unclear = render(withDecision(readyData(), ALL[1][0], { problem: { key: 'connect.cloud.error.error_write', values: {} } }));
    for (const tag of [reasonTag(unclear), noteTag(unclear)]) {
      expect(tag).not.toContain('aria-invalid');
      expect(tag).not.toContain(problemId);
    }
    expectAccessible(noReason);
  });

  it('busy: every decision button and the note are disabled', () => {
    const html = render(withDecision(readyData({ busy: true }), ALL[1][0], { note: 'Fake organization.' }));
    expect(html).toMatch(/<textarea[^>]*disabled=""[^>]*>Fake organization\.<\/textarea>/);
    const opening = html.match(/<button id="[^"]+" type="button"[^>]*>/g) ?? [];
    expect(opening.length).toBeGreaterThan(5);
    for (const b of opening) expect(b).toContain('disabled=""');
    for (const r of html.match(/<input type="radio"[^>]*>/g) ?? []) expect(r).toContain('disabled=""');
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""/);
  });
});

describe('notices', () => {
  it('done: role="status" at the top of its section, can take focus', () => {
    const d = readyData({ notice: { section: 'in_review', tone: 'done', line: { key: 'connect.cloud.review.done.approve', values: { name: '⁨Summer water-quality survey⁩' } } } });
    const html = render(d);
    expect(tagOf(html, 'review-in-review-notice')).toMatch(/role="status"/);
    expect(textOf(html)).toContain('Summer water-quality survey is approved and posted.');
  });

  it('problem: role="alert" with "Problem:"', () => {
    const d = readyData({ notice: { section: 'reports', tone: 'problem', line: { key: 'connect.cloud.review.problem.not_available', values: {} } } });
    const html = render(d);
    expect(tagOf(html, 'review-reports-notice')).toMatch(/role="alert"/);
    expect(textOf(html)).toContain('Problem: This is not available: it no longer exists, or it involves your own account.');
  });
});

describe('open reports', () => {
  const all = [report(), publisherReport(), cardReport(), invitationReport(), report({ id: '00000000-0000-4000-8000-00000000d005', reporter_id: null })];
  const d = readyData({ reports: { kind: 'ready', value: all } });
  const html = render(d);

  it('kind, reporter by letter only, reason, details, when; the evidence is behind a button', () => {
    const card = textOf(cardOf(html, `report-${REPORT_1}`));
    for (const part of [
      'Report about a quest',
      'Reported by Reporter A',
      'Reason Asks for money, a fee or a payment in advance',
      "Reporter's details They asked for a deposit by message.",
      'Sent 2026-12-05 at 08:30 UTC',
      'Look at the evidence',
    ]) {
      expect(card).toContain(part);
    }
    expect(textOf(cardOf(html, `report-${REPORT_2}`))).toContain('Reported by Reporter B');
    expect(textOf(cardOf(html, `report-${REPORT_2}`))).toContain("Reporter's details No details given");
    expect(textOf(cardOf(html, `report-${REPORT_3}`))).toContain('Reported by Reporter C');
    // The same reporter keeps the same letter.
    expect(textOf(cardOf(html, `report-${REPORT_4}`))).toContain('Reported by Reporter A');
    expect(textOf(cardOf(html, 'report-00000000-0000-4000-8000-00000000d005'))).toContain('Reported by A reporter whose account was deleted');
    expect(html).toContain(`id="report-${REPORT_1}-evidence-open"`);
    // No decision before the evidence is open.
    expect(html).not.toContain(`id="report-${REPORT_1}-uphold"`);
    expectAbsent(html, SECRET_IDS);
    expectAccessible(html);
  });

  it('a report the reviewer sent: "You", and it cannot be handled here', () => {
    const own = readyData({ reports: { kind: 'ready', value: [report({ reporter_id: ME })] } });
    const opened = render({ ...own, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }) });
    expect(textOf(opened)).toContain('Reported by You');
    expect(textOf(opened)).toContain('You sent this report, so another reviewer has to handle it.');
    expect(opened).not.toMatch(/-(uphold|dismiss)"/);
  });

  it('quest report evidence: when reported next to now, and what upholding does', () => {
    const h = render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }) });
    const card = cardOf(h, `report-${REPORT_1}`);
    const text = textOf(card);
    expect(tagOf(h, `report-${REPORT_1}-evidence`)).toMatch(/tabindex="-1"/);
    expect(card).toMatch(/<h4[^>]*><span lang="en">When it was reported<\/span><\/h4>/);
    expect(card).toMatch(/<h4[^>]*><span lang="en">Now<\/span><\/h4>/);
    expect(text).toContain('Title Weekend coding mentor (as reported)');
    expect(text).toContain('Goal Pay a deposit to join.');
    expect(text).toContain('Status Posted');
    expect(text).toContain('Title Weekend coding mentor');
    expect(text.indexOf('(as reported)')).toBeLessThan(text.indexOf('Status Posted'));
    expect(text).toContain('What upholding this report does');
    // B9: worded as "if it is still posted when you decide".
    expect(text).toContain(
      'If the quest is still posted when you decide, it is removed and cannot be posted again, and pending invitations to it are withdrawn.',
    );
    expect(text).toContain('The publisher may be suspended.');
    // Another open report about the same publisher (REPORT_2 by another reporter): may, never certain.
    expect(text).toContain('This publisher has other open reports. If this one and those are upheld, the publisher may be suspended.');
    expect(text).toContain('The reporter only sees that the report was handled, not your decision or note.');
    expect(text).not.toMatch(/will be suspended|is suspended\b/);
    expect(h).toContain(`id="report-${REPORT_1}-uphold"`);
    expect(h).toContain(`id="report-${REPORT_1}-dismiss"`);
    expect(text).toContain('Close the evidence');
    expectAccessible(h);
  });

  it('R2-6: while "Now" is loading, Uphold and Dismiss are disabled and a sentence next to them says why', () => {
    const loading = render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }, { kind: 'loading' }) });
    const card = cardOf(loading, `report-${REPORT_1}`);
    const waitId = `report-${REPORT_1}-decision-wait`;
    for (const name of ['uphold', 'dismiss']) {
      const button = tagOf(loading, `report-${REPORT_1}-${name}`);
      expect(button, name).toContain('disabled=""');
      expect(button, name).toContain(`aria-describedby="${waitId}"`);
    }
    expect(tagOf(loading, waitId)).toMatch(/role="status"/);
    expect(textOf(card)).toContain('Uphold and Dismiss can be used once “Now” has loaded.');
    expectAccessible(loading);

    // Loaded (also when it could not be read: that has its own sentence and "Try again"): the buttons can be pressed.
    for (const now of [NOW_POSTED, { kind: 'error', code: 'error' } as const]) {
      const ready = render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }, now) });
      const button = tagOf(ready, `report-${REPORT_1}-uphold`);
      expect(button).not.toContain('disabled=""');
      expect(button).not.toContain('aria-describedby');
      expect(ready).not.toContain(waitId);
      expect(textOf(ready)).not.toContain('can be used once');
    }
  });

  it('publisher report evidence, including a snapshot the reporter could not see', () => {
    const NOW_PUB = nowRows({ publisher: verifiedPublisher() });
    const shown = textOf(render({ ...d, evidence: evidenceOf(REPORT_2, { kind: 'ready', value: publisherSnapshot }, NOW_PUB) }));
    expect(shown).toContain('Name Harbor Ecology Lab (old name)');
    expect(shown).toContain('Address: https://example.org/old');
    expect(shown).toContain("Status Verified: a reviewer checked the organization's identity, nothing more.");
    const hidden = textOf(render({ ...d, evidence: evidenceOf(REPORT_2, { kind: 'ready', value: hiddenPublisherSnapshot }, NOW_PUB) }));
    expect(hidden).toContain("The reporter could not see this publisher's details at that time, so none were stored.");
    // The publisher read by id for "Now" is suspended (B5: whatever the lists say).
    const already = readyData({
      publishers: { kind: 'ready', value: { unverified: [], verified: [], suspended: [] } },
      reports: { kind: 'ready', value: [publisherReport({ target_id: PUB_C, publisher_id: PUB_C })] },
      evidence: evidenceOf(REPORT_2, { kind: 'ready', value: publisherSnapshot }, nowRows({ publisher: suspendedPublisher() })),
    });
    expect(textOf(render(already))).toContain('The publisher is suspended now. If it still is when you decide, nothing more happens to it.');
    expect(textOf(render(already))).toContain('Status Suspended');
    const missing = readyData({
      reports: { kind: 'ready', value: [publisherReport({ publisher_id: null })] },
      evidence: evidenceOf(REPORT_2, { kind: 'ready', value: publisherSnapshot }, nowRows()),
    });
    expect(textOf(render(missing))).toContain('No publisher is involved, so no publisher is suspended.');
  });

  it('quest snapshot the reporter could not see; nothing stored; quest no longer listed', () => {
    const hidden = textOf(render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: hiddenQuestSnapshot }) }));
    expect(hidden).toContain("The reporter could not see this quest's details at that time, so none were stored.");
    const none = textOf(render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: null }) }));
    expect(none).toContain('Nothing was stored when this was reported.');
    const gone = readyData({
      reports: { kind: 'ready', value: [report()] },
      evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }, nowRows({ publisher: verifiedPublisher() })),
    });
    const t = textOf(render(gone));
    expect(t).toContain('This quest is not waiting for review or posted now.');
    expect(t).toContain('The quest is not posted now. If it is still not posted when you decide, it does not change.');
  });

  it('"Now" comes from the rows read by id, not from the lists, which may be cut (B5)', () => {
    const cut = readyData({
      quests: { kind: 'ready', value: { inReview: [], published: [] }, note: { unreadable: 0, capped: true } },
      publishers: { kind: 'ready', value: { unverified: [], verified: [], suspended: [] }, note: { unreadable: 0, capped: true } },
      reports: { kind: 'ready', value: [report(), cardReport()] },
    });
    const quest = textOf(cardOf(render({ ...cut, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }) }), `report-${REPORT_1}`));
    expect(quest).toContain('Status Posted');
    expect(quest).toContain('If the quest is still posted when you decide, it is removed');
    expect(quest).not.toContain('This quest is not waiting for review or posted now.');
    const card = textOf(render({ ...cut, evidence: evidenceOf(REPORT_3, { kind: 'ready', value: cardSnapshot }, nowRows({ card: talentCard() })) }));
    expect(card).toContain('Skills python · Advanced');
    expect(card).not.toContain('This card is not shared now');
  });

  it('invitation report: the invitation is not shown, the quest is; the invitation itself does not change', () => {
    const t = textOf(render({ ...d, evidence: evidenceOf(REPORT_4, { kind: 'ready', value: questSnapshot }) }));
    expect(t).toContain('The invitation itself is not shown here. This is the quest it was about.');
    expect(t).toContain('The invitation itself does not change.');
  });

  it('talent card report: the card then and now; upholding locks it and suspends no publisher', () => {
    const t = textOf(render({ ...d, evidence: evidenceOf(REPORT_3, { kind: 'ready', value: cardSnapshot }, nowRows({ card: talentCard() })) }));
    expect(t).toContain('Skills python · Intermediate');
    expect(t).toContain('Collaboration note Weekends only, as reported.');
    expect(t).toContain('Skills python · Advanced');
    expect(t).toContain('Interests Not shared');
    expect(t).toContain('Evidence Project · Self-reported · Skills: python');
    expect(t).toContain('The card is taken down and locked');
    expect(t).not.toContain('may be suspended');
    const gone = textOf(render({ ...d, evidence: evidenceOf(REPORT_3, { kind: 'ready', value: cardSnapshot }, nowRows()) }));
    expect(gone).toContain('This card is not shared now: the student stopped sharing it, it is locked, or it no longer exists.');
  });

  it('evidence loading and problems; trap 24: own_record and not_found read the same', () => {
    const loading = render({ ...d, evidence: { reportId: REPORT_3, snapshot: LOADING, now: LOADING } });
    expect(loading).toMatch(/<p role="status"><span lang="en">Loading what was stored when it was reported…<\/span><\/p>/);
    const of = (code: 'own_record' | 'not_found' | 'error') =>
      cardOf(render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'error', code }) }), `report-${REPORT_1}`);
    expect(of('own_record')).toBe(of('not_found'));
    expect(textOf(of('not_found'))).toContain('Problem: This is not available: it no longer exists, or it involves your own account. Try again');
    expect(textOf(of('error'))).not.toContain('This is not available');
    const unreadable = textOf(render({ ...d, evidence: evidenceOf(REPORT_1, { kind: 'ready', value: questSnapshot }, { kind: 'error', code: 'error' }) }));
    expect(unreadable).toContain('The current details could not be read.');
    expect(unreadable).toContain('If the quest is posted when you decide, it is removed and cannot be posted again.');
  });

  it('20 at a time', () => {
    const many = Array.from({ length: 21 }, (_, i) => report({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, reporter_id: i % 2 === 0 ? REPORTER_2 : null }));
    const h = render(readyData({ reports: { kind: 'ready', value: many } }));
    expect(textOf(h)).toContain('Showing 20 of 21. Show more reports');
    expect(h).not.toContain('id="report-00000000-0000-4000-8000-000000000021"');
  });
});

describe('locked talent cards', () => {
  it('numbered, not named; when; the note from the log; Unlock; sharing stays off', () => {
    const d = readyData({
      locked: { kind: 'ready', value: [lockedHandle(), lockedHandle({ shareHandle: HANDLE_1, lockedAt: '2026-12-05T09:00:00+00:00' })] },
      log: { kind: 'ready', value: [logRow({ action: 'lock_talent', target_kind: 'talent', target_id: HANDLE_2, note: 'Card text broke the rules.' })] },
    });
    const html = render(d);
    // Row keys: the three publishers are 1 to 3, then the cards 4 and 5 (B10).
    const first = textOf(cardOf(html, 'review-locked-4'));
    expect(first).toContain('Locked card A');
    expect(first).toContain('Locked since 2026-12-04 at 15:20 UTC');
    expect(first).toContain('Note when it was locked Card text broke the rules.');
    const second = textOf(cardOf(html, 'review-locked-5'));
    expect(second).toContain('Locked card B');
    expect(second).not.toContain('Note when it was locked');
    expect(html).toContain('id="review-locked-4-unlock"');
    expect(textOf(html)).toContain('Unlocking does not share a card again: sharing stays off until the student turns it back on.');
    expectAbsent(html, [HANDLE_1, HANDLE_2]);
  });
});

describe('review log', () => {
  const rows = [
    logRow({ id: 6, reviewer_id: ME, action: 'verify_publisher', target_kind: 'publisher', target_id: PUB_A, note: 'Website and email domain match.' }),
    logRow({ id: 5, reviewer_id: OTHER_REVIEWER, action: 'remove_quest', target_kind: 'quest', target_id: QUEST_2, note: 'Asked for a deposit.' }),
    logRow({ id: 4, reviewer_id: null, action: 'suspend_publisher', target_kind: 'publisher', target_id: PUB_C }),
    logRow({ id: 3, reviewer_id: ME, action: 'auto_suspend_publisher', target_kind: 'publisher', target_id: PUB_B }),
    logRow({ id: 2, reviewer_id: REPORTER_2, action: 'auto_suspend_publisher', target_kind: 'publisher', target_id: PUB_B }),
    logRow({ id: 1, reviewer_id: OTHER_REVIEWER, action: 'unlock_talent', target_kind: 'talent', target_id: HANDLE_1, note: '' }),
  ];
  const html = render(readyData({ log: { kind: 'ready', value: rows } }));
  const items = [...html.matchAll(/<li id="review-log-(\d+)" tabindex="-1"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[2]));

  it('action, about, when, by (you / another reviewer / automatic), note; never a reviewer id', () => {
    expect(textOf(html)).toContain('The latest 200 decisions, newest first. Reviewers are not named.');
    expect(items[0]).toContain("Publisher verified (a reviewer checked the organization's identity)");
    expect(items[0]).toContain('About A publisher · Riverside Robotics Club');
    expect(items[0]).toContain('When 2026-12-03 at 10:00 UTC');
    expect(items[0]).toContain('By You');
    expect(items[0]).toContain('Note Website and email domain match.');
    expect(items[1]).toContain('Quest removed');
    expect(items[1]).toContain('About A quest · Weekend coding mentor');
    expect(items[1]).toContain('By Another reviewer');
    expect(items[2]).toContain('By Automatic');
    expect(items[2]).toContain('Note No note');
    expect(items[3]).toContain('Publisher suspended automatically after upheld reports');
    expect(items[3]).toContain('By Automatic, after you upheld a report');
    expect(items[4]).toContain('By Automatic, after another reviewer upheld a report');
    expect(items[5]).toContain('Talent card unlocked');
    expect(items[5]).toContain('About A talent card');
    expect(items[5]).toContain('Note No note');
    expectAbsent(html, SECRET_IDS);
    expectAbsent(html, [ME]);
  });

  it('M5 (connect_0004): the [code] in front of a note is shown as the reason in words, never as raw text', () => {
    const withReasons = [
      logRow({ id: 6, action: 'suspend_publisher', target_kind: 'publisher', target_id: PUB_C, note: '[rules_broken] Fake site' }),
      logRow({ id: 5, action: 'reject_quest', target_kind: 'quest', target_id: QUEST_1, note: '[duplicate]' }),
      logRow({ id: 4, action: 'remove_quest', target_kind: 'quest', target_id: QUEST_2, note: '[some_new_code] Taken down.' }),
      logRow({ id: 3, action: 'unverify_publisher', target_kind: 'publisher', target_id: PUB_B, note: '[website_mismatch]' }),
      logRow({ id: 2, action: 'uphold_report', target_kind: 'report', target_id: REPORT_1, note: '[duplicate] Same as before.' }),
      logRow({ id: 1, action: 'remove_quest', target_kind: 'quest', target_id: QUEST_2, note: 'Removed after an upheld report.' }),
    ];
    const page = render(readyData({ log: { kind: 'ready', value: withReasons } }));
    const shown = [...page.matchAll(/<li id="review-log-(\d+)" tabindex="-1"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[2]));
    expect(shown[0]).toContain('Reason Broke the posting rules Note Fake site');
    expect(shown[1]).toContain('Reason Duplicates another quest Note No note');
    expect(shown[2]).toContain('Reason A reason this page does not know Note Taken down.');
    expect(shown[3]).toContain('Reason The website does not match the details given Note No note');
    // Other actions, and a note without a code in front: the note exactly as written, no Reason row.
    expect(shown[4]).toContain('Note [duplicate] Same as before.');
    expect(shown[4]).not.toMatch(/\bReason\b/);
    expect(shown[5]).toContain('Note Removed after an upheld report.');
    expect(shown[5]).not.toMatch(/\bReason\b/);
    for (const raw of ['[rules_broken]', '[some_new_code]', '[website_mismatch]']) expect(textOf(page)).not.toContain(raw);
    expect(shown.slice(0, 4).join(' ')).not.toContain('Note [duplicate]');
    expectAccessible(page);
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
  it('reviewer page', () => {
    state.locale = 'zh';
    const html = render(withDecision(readyData(), { kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'verify' }));
    expect(html).toContain(zhSpan('connect.cloud.review.waiting.heading'));
    expect(html).toContain(zhSpan('connect.cloud.review.checklist.heading'));
    expect(html).not.toContain('<span lang="en">Before you verify, check that:</span>');
    expect(html).toContain('<span lang="zh">学生社团</span>');
    expect(html).toContain('<span lang="zh">研究小组</span>');
  });
});

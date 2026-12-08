/**
 * /connect/cloud/talent 的界面（./talent-view）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关和语言的替换同 ../render.test.ts。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable。不是有效发布者的身份只看到一句和回首页的链接。
 * - 卡片：每次 20 张和「Show more」、按标签筛选（决定 11）；只显示分享了的项；不评论年龄（决定 6）；没有名字、句柄全文。
 * - 邀请：只能选自己列出的任务；已经邀请过的选不了；没有列出的任务时说明并链到自己的任务；问题在 role="alert"。
 * - 举报卡片：理由（必填）和说明；逐项问题；结果在卡片上（role="status"）。
 * - 发出的邀请：状态按接口说明 4(d)（接受的那句与决定 6 一字不差）；等回应的可以撤回，先在页面里确认。
 * - 自己的举报：只有 Open / Closed（决定 5），只有关于卡片的。
 * - 可访问性同 ../publisher/render.test.ts。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QuestRow, SentInvitationRow, TalentCardRow } from '@/lib/connect/cloud/client';
import type { ReadyIdentity } from '../access';
import { ALL_READY, ME, PUBLISHER_13_17, PUBLISHER_SUSPENDED, PUBLISHER_UNVERIFIED, PUBLISHER_VERIFIED, REVIEWER, REVIEWER_ROLE_PUBLISHER, STUDENT_13_17, STUDENT_18_PLUS } from '../fixtures';
import type { CloudMessageKey } from '../messages';
import { cardRow, questRow, reportRow, sentRow, TODAY } from '../publisher/fixtures';
import { cloudLine, formatCloudMessage } from '../text';
import type { IdentityState } from '../use-identity';
import { done, IDLE_TALENT_ACTIONS, initialTalentState, PAGE_SIZE, problem, refusalLine, type TalentPageState } from './present';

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

const { TalentView } = await import('./talent-view');
const { ConnectUnavailable } = await import('../../unavailable');

afterEach(() => {
  state.open = true;
  state.locale = 'en';
});

const t = (key: CloudMessageKey, values?: Record<string, string | number>) => formatCloudMessage(key, values);
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const textOf = (html: string) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/[⁨⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const ready = (identity: ReadyIdentity): IdentityState => ({ kind: 'ready', identity });
const unavailable = () => renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement);
const body = (html: string) => (html.includes('</nav>') ? html.slice(html.indexOf('</nav>') + 6) : '');
const from = (html: string, id: string) => {
  const at = html.indexOf(`id="${id}"`);
  expect(at, id).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf('<', at));
};
/**
 * The page's own buttons. The (i) buttons of InfoTip (components/rpg/InfoTip: 24 px, named by aria-label, checked in
 * expectAccessible and e2e/info-tip.spec.ts) and the step bar (../step-flow) are not part of what a test lists.
 */
const allButtons = (html: string) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ tag: m[1], text: textOf(m[2]) }));
const withoutStepBar = (html: string) => html.replace(/<nav id="[a-z]+-steps"[\s\S]*?<\/nav>/g, '');
const buttons = (html: string) => allButtons(withoutStepBar(html)).filter((b) => !/class="info-tip__button"/.test(b.tag));
/** The (i) buttons: a name that says what they explain, aria-expanded and aria-controls pointing at their panel. */
function expectInfoTips(html: string) {
  for (const b of allButtons(html).filter((x) => /class="info-tip__button"/.test(x.tag))) {
    expect(b.tag).toMatch(/type="button"/);
    expect(b.tag).toMatch(/aria-label="More about: [^"]+"/);
    expect(b.tag).toMatch(/aria-expanded="false"/);
    const id = /aria-controls="([^"]+)"/.exec(b.tag)?.[1];
    expect(html).toContain(`id="${id}"`);
  }
}
const buttonTexts = (html: string) => buttons(html).map((b) => b.text);
const alerts = (html: string) => [...html.matchAll(/<(\w+)[^>]*role="alert"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2]));
const statuses = (html: string) => [...html.matchAll(/<(\w+)[^>]*role="status"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2]));
const h3s = (html: string) => [...html.matchAll(/<h3 [^>]*>([\s\S]*?)<\/h3>/g)].map((m) => textOf(m[1]));

/** A page whose lists are all loaded. */
type Lists = { cards?: TalentCardRow[]; sent?: SentInvitationRow[]; quests?: QuestRow[]; reports?: ReturnType<typeof reportRow>[] };
function loaded(over: Lists & Omit<Partial<TalentPageState>, keyof Lists> = {}): Partial<TalentPageState> {
  const { cards = [], sent = [], quests = [], reports = [], ...rest } = over;
  return {
    today: TODAY,
    cards: { status: 'ready', value: cards },
    sent: { status: 'ready', value: sent },
    quests: { status: 'ready', value: quests },
    reports: { status: 'ready', value: reports },
    ...rest,
  };
}
const page = (identity: IdentityState, s: Partial<TalentPageState> = {}) =>
  renderToStaticMarkup(
    createElement(TalentView, { identity, onRetry: () => {}, state: { ...initialTalentState(PAGE_SIZE), ...s }, actions: IDLE_TALENT_ACTIONS }),
  );
const verified = (s: Partial<TalentPageState> = {}) => page(ready(PUBLISHER_VERIFIED), s);

function expectAccessible(html: string) {
  expectInfoTips(html);
  expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
  const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], levels.join(',')).toBeLessThanOrEqual(1);
  for (const b of buttons(body(html))) {
    expect(b.tag, b.text).toMatch(/type="(button|submit)"/);
    expect(b.tag, b.text).toMatch(/min-h-11/);
    expect(b.text.length, b.tag).toBeGreaterThan(0);
  }
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    expect(m[1], m[0]).toMatch(/href="(\/[a-z]|#)/);
    expect(m[1], m[0]).toMatch(/min-h-11/);
    expect(textOf(m[2]).length, m[0]).toBeGreaterThan(0);
  }
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const id = /\bid="([^"]+)"/.exec(m[2])?.[1];
    expect(id, m[0]).toBeDefined();
    expect(html, m[0]).toContain(`for="${id}"`);
  }
  for (const m of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) {
    for (const id of m[1].split(' ')) expect(html, id).toContain(`id="${id}"`);
  }
  expect(textOf(html)).not.toMatch(/\{\w+\}/);
  expect(html).not.toContain(ME);
}

/** Decision 6: the publisher side never comments on a student's age. */
function expectNoAgeComment(html: string) {
  expect(textOf(body(html))).not.toMatch(/\b(age|aged|ages|adults?|minors?|teens?|years old|under 18|13|17|18)\b/i);
}

const NOT_READY: IdentityState[] = [{ kind: 'loading' }, { kind: 'signed_out' }, { kind: 'no_account' }, { kind: 'error', code: 'error' }];

describe('gate closed, and who can use the page', () => {
  it('gate closed: every state renders exactly ConnectUnavailable', () => {
    state.open = false;
    for (const identity of [{ kind: 'closed' } as IdentityState, ...NOT_READY, ...Object.values(ALL_READY).map(ready)]) {
      expect(page(identity, loaded({ cards: [cardRow()] }))).toBe(unavailable());
    }
  });

  it('only active publishers: everyone else sees "cannot use this page" and no cards', () => {
    for (const me of [PUBLISHER_UNVERIFIED, PUBLISHER_SUSPENDED, PUBLISHER_13_17, STUDENT_13_17, STUDENT_18_PLUS, REVIEWER]) {
      const html = page(ready(me), loaded({ cards: [cardRow()] }));
      expect(textOf(html)).toContain(t('connect.cloud.common.not_for_you'));
      expect(textOf(html)).not.toContain('Anonymous card');
      expectAccessible(html);
    }
    expect(textOf(page(ready(REVIEWER_ROLE_PUBLISHER), loaded()))).toContain(t('connect.cloud.talent.cards.heading'));
  });

  it('the shell states: heading and intro only', () => {
    for (const identity of NOT_READY) {
      const html = page(identity);
      expect(html).toMatch(/<h1 class="text-2xl font-bold"><span lang="en">Talent cards<\/span><\/h1>/);
      expect(textOf(html)).toContain(t('connect.cloud.talent.intro'));
      expect(textOf(html)).not.toContain(t('connect.cloud.talent.cards.heading'));
      expectAccessible(html);
    }
  });
});

describe('loading, failing, empty', () => {
  it('loading: each list says so in role="status"', () => {
    const html = verified();
    for (const key of ['connect.cloud.talent.cards.loading', 'connect.cloud.talent.sent.loading', 'connect.cloud.talent.reports.loading'] as const) {
      expect(statuses(html), key).toContain(t(key));
    }
    expect([...html.matchAll(/<h2 [^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1]))).toEqual([
      'Cards you can see',
      'Invitations you sent',
      'Your reports about talent cards',
    ]);
    expectAccessible(html);
  });

  it('failed: "Problem:" and the sentence in role="alert", with Try again', () => {
    const failed = { status: 'failed', code: 'error' } as const;
    const html = verified({ cards: failed, sent: failed, reports: failed, quests: failed });
    expect(alerts(html).filter((a) => a === `Problem: ${t('connect.cloud.error.error')}`)).toHaveLength(3);
    expect(buttonTexts(body(html)).filter((b) => b === 'Try again')).toHaveLength(3);
    expectAccessible(html);
  });

  it('empty lists', () => {
    const text = textOf(verified(loaded()));
    expect(text).toContain(t('connect.cloud.talent.cards.empty'));
    expect(text).toContain(t('connect.cloud.talent.sent.empty'));
    expect(text).toContain(t('connect.cloud.talent.reports.empty'));
  });
});

describe('cards', () => {
  it('lists cut at the read cap say so: cards, sent invitations, the quests to invite to (B5)', () => {
    const quest = questRow({ status: 'published', published_at: '2026-12-03T10:00:00+00:00' });
    const card = cardRow();
    const sent = [sentRow({ share_handle: card.share_handle, quest_id: quest.id, status: 'declined', responded_at: '2026-12-05T08:00:00+00:00' })];
    // The quest note sits in the invite panel, so with no panel open the cards and sent notes show.
    const cut = verified(loaded({ cards: [card], quests: [quest], sent, capped: { cards: true, sent: true, quests: true } }));
    const text = textOf(cut);
    expect(text.match(/This list is very long, so only part of it is shown here\./g)).toHaveLength(2);
    expect(textOf(verified(loaded({ cards: [card], quests: [quest], sent, capped: { cards: false, sent: true, quests: false } }))).match(/This list is very long, so only part of it is shown here\./g)).toHaveLength(1);
    const open = verified(loaded({ cards: [card], quests: [quest], capped: { cards: false, sent: false, quests: true }, panel: { handle: card.share_handle, kind: 'invite' } }));
    expect(textOf(open).match(/This list is very long, so only part of it is shown here\./g)).toHaveLength(1);
    expect(textOf(verified(loaded({ cards: [card] })))).not.toContain('very long');
    expectAccessible(cut);
    expectAccessible(open);
  });

  it('a card shows only what was shared, with a short code instead of any name; no age comment (decision 6)', () => {
    const full = cardRow({ share_handle: '3f2a9c1b-0000-4000-8000-000000000001' });
    const interestsOnly = cardRow({ share_handle: '4a4a4a4a-0000-4000-8000-000000000002', skills: null, evidence: [], collaboration_note: null, interests: ['robotics'] });
    const html = verified(loaded({ cards: [full, interestsOnly] }));
    expect(h3s(html).slice(0, 2)).toEqual(['Anonymous card 3f2a9c1b', 'Anonymous card 4a4a4a4a']);
    const first = from(html, `cloud-card-${full.share_handle}`);
    const firstText = textOf(first.slice(0, first.indexOf('</li>', first.indexOf('Note from the student'))));
    expect(firstText).toContain('Updated 2026-12-02');
    expect(firstText).toContain('Skills python ( Intermediate )');
    expect(first).toContain('<bdi>python</bdi> (<span lang="en">Intermediate</span>)');
    expect(firstText).toContain('Interests robotics data science');
    expect(firstText).toContain('Evidence Project · Self-reported · Skills: python, electronics');
    expect(firstText).toContain('Note from the student I can help on weekends.');
    const second = from(html, `cloud-card-${interestsOnly.share_handle}`);
    const secondText = textOf(second.slice(0, second.indexOf('</li>', second.indexOf('Interests'))));
    expect(secondText).toContain('Interests robotics');
    expect(secondText).not.toMatch(/Skills|Evidence|Note from the student/);
    // The full handle is never shown as text.
    expect(textOf(html)).not.toContain(full.share_handle);
    expect(buttonTexts(first).slice(0, 2)).toEqual(['Invite to a quest', 'Report this card']);
    expectAccessible(html);
    expectNoAgeComment(html);
  });

  it('20 at a time, with Show more and a count in role="status" (decision 11)', () => {
    const cards = Array.from({ length: 25 }, () => cardRow());
    const html = verified(loaded({ cards }));
    expect((html.match(/>Anonymous card /g) ?? []).length).toBe(20);
    expect(statuses(html)).toContain('Showing 20 of 25 cards.');
    expect(buttonTexts(body(html)).filter((b) => b === 'Show more')).toHaveLength(1);
    const all = verified(loaded({ cards, shownCards: 40 }));
    expect((all.match(/>Anonymous card /g) ?? []).length).toBe(25);
    expect(statuses(all)).toContain('Showing 25 of 25 cards.');
    expect(buttonTexts(body(all))).not.toContain('Show more');
    expectAccessible(html);
  });

  it('filter by tag in the page: all tags, sorted, labelled; a tag no card has says so', () => {
    const a = cardRow({ skills: null, evidence: null, interests: ['robotics'] });
    const b = cardRow({ skills: null, evidence: null, interests: ['data_science'] });
    const html = verified(loaded({ cards: [a, b], tag: 'data_science' }));
    expect(html).toContain('<label for="cloud-talent-filter"');
    const select = /<select id="cloud-talent-filter"[\s\S]*?<\/select>/.exec(html)?.[0] ?? '';
    expect([...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])).toEqual(['All tags', 'data science', 'robotics']);
    expect(select).toMatch(/<option value="data_science" selected="">/);
    expect(h3s(html).filter((h) => h.startsWith('Anonymous card'))).toHaveLength(1);
    expect(statuses(html)).toContain('Showing 1 of 1 cards.');
    const none = verified(loaded({ cards: [a, b], tag: 'chemistry' }));
    expect(textOf(none)).toContain(t('connect.cloud.talent.cards.empty_filter'));
  });

  it('a card with an invitation waiting for an answer says so', () => {
    const card = cardRow();
    const html = verified(loaded({ cards: [card], sent: [sentRow({ share_handle: card.share_handle })] }));
    expect(textOf(html)).toContain(t('connect.cloud.talent.card.pending'));
  });

  it('a result on the card in role="status"', () => {
    const card = cardRow();
    const html = verified(loaded({ cards: [card], cardNotice: { handle: card.share_handle, notice: done(cloudLine('connect.cloud.talent.invite.sent')) } }));
    expect(statuses(html)).toContain(t('connect.cloud.talent.invite.sent'));
  });
});

describe('invite a card', () => {
  const card = cardRow();
  const posted = questRow({ status: 'published', title: 'Build an air-quality sensor', deadline: '2027-01-05' });
  const invited = questRow({ status: 'published', title: 'Robot camp', deadline: '2027-02-01' });
  const past = questRow({ status: 'published', title: 'Old quest', deadline: '2026-12-06' });
  const draft = questRow({ status: 'draft', title: 'A draft' });
  const panel = { panel: { handle: card.share_handle, kind: 'invite' as const } };

  it('only own posted quests whose deadline has not passed; one already invited cannot be chosen', () => {
    const html = verified(
      loaded({
        cards: [card],
        quests: [posted, invited, past, draft],
        sent: [sentRow({ share_handle: card.share_handle, quest_id: invited.id, status: 'declined' })],
        counts: { questSubmissions: 0, invitations: 3, reports: 0 },
        ...panel,
      }),
    );
    const form = from(html, `cloud-card-${card.share_handle}-panel`);
    expect(form).toMatch(/<h4 [^>]*><span lang="en">Invite to a quest<\/span><\/h4>/);
    expect(textOf(form)).toContain(t('connect.cloud.talent.invite.what_student_sees'));
    const select = /<select[\s\S]*?<\/select>/.exec(form)?.[0] ?? '';
    expect([...select.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => [m[2].replace(/[⁨⁩]/g, ''), /disabled/.test(m[1])])).toEqual([
      ['Choose one of your posted quests…', false],
      ['Build an air-quality sensor', false],
      ['Robot camp (already invited)', true],
    ]);
    expect(textOf(form)).toContain('Invitations left today: 7 of 10. The day is counted in UTC.');
    expect(buttonTexts(form).slice(0, 2)).toEqual(['Send invitation', 'Cancel']);
    // While the form is open, the card's own buttons are not repeated.
    expect(buttonTexts(body(html))).not.toContain('Invite to a quest');
    expectAccessible(html);
    expectNoAgeComment(html);
  });

  it('no posted quest: says so and links to the publisher page; no send button', () => {
    const html = verified(loaded({ cards: [card], quests: [past, draft], ...panel }));
    const form = from(html, `cloud-card-${card.share_handle}-panel`);
    expect(textOf(form)).toContain(t('connect.cloud.talent.invite.no_quests'));
    expect(form).toMatch(/<a class="inline-flex min-h-11 items-center font-semibold underline" href="\/connect\/cloud\/publisher">/);
    expect(buttonTexts(form).slice(0, 1)).toEqual(['Cancel']);
    expectAccessible(html);
  });

  it('problems in role="alert": already invited and pending explained in plain words', () => {
    for (const code of ['already_invited', 'pending_exists', 'daily_limit', 'nothing_shared'] as const) {
      const html = verified(loaded({ cards: [card], quests: [posted], ...panel, panelNotice: problem(refusalLine(code)) }));
      expect(alerts(html), code).toContain(`Problem: ${t(`connect.cloud.error.${code}`)}`);
      expectAccessible(html);
    }
  });
});

describe('report a card', () => {
  const card = cardRow();
  const panel = { panel: { handle: card.share_handle, kind: 'report' as const } };

  it('a reason (required) from the list and optional details', () => {
    const html = verified(loaded({ cards: [card], counts: { questSubmissions: 0, invitations: 0, reports: 1 }, ...panel }));
    const form = from(html, `cloud-card-${card.share_handle}-panel`);
    expect(form).toMatch(/<h4 [^>]*><span lang="en">Report this card<\/span><\/h4>/);
    expect(textOf(form)).toContain(t('connect.cloud.talent.report.about'));
    const select = /<select[\s\S]*?<\/select>/.exec(form)?.[0] ?? '';
    expect([...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])).toEqual([
      'Choose a reason…',
      'It asks for payment',
      'It asks for or gives contact details',
      'It is misleading',
      'It is inappropriate',
      'It pretends to be someone else',
      'It is spam',
      'Something else',
    ]);
    expect(textOf(form)).toContain('Details (optional)');
    expect(textOf(form)).toContain('Reports left today: 9 of 10. The day is counted in UTC.');
    expect(buttonTexts(form).slice(0, 2)).toEqual(['Send report', 'Cancel']);
    expectAccessible(html);
  });

  it('problems: under each field and in role="alert"', () => {
    const html = verified(
      loaded({
        cards: [card],
        ...panel,
        reportProblems: [{ field: 'reason', line: cloudLine('connect.cloud.talent.report.reason_required') }],
        panelNotice: problem(cloudLine('connect.cloud.talent.report.check_fields')),
      }),
    );
    expect(alerts(html)).toContain(`Problem: ${t('connect.cloud.talent.report.check_fields')}`);
    expect(textOf(from(html, `cloud-card-${card.share_handle}-panel-reason-notes`))).toMatch(/^Problem: Choose a reason\./);
    expect(html).toMatch(new RegExp(`<select id="cloud-card-${card.share_handle}-panel-reason"[^>]*aria-invalid="true"`));
    const already = verified(loaded({ cards: [card], ...panel, panelNotice: problem(refusalLine('already_reported')) }));
    expect(alerts(already)).toContain(`Problem: ${t('connect.cloud.error.already_reported')}`);
    expectAccessible(html);
  });
});

describe('invitations you sent (interface 4(d))', () => {
  it('each status in plain words; accepted says exactly the sentence of decision 6; Withdraw only while waiting', () => {
    const q = questRow({ status: 'published', title: 'Robot camp' });
    const rows = (['pending', 'accepted', 'declined', 'blocked', 'withdrawn'] as const).map((status) =>
      sentRow({ share_handle: `${status.slice(0, 1)}0000000-0000-4000-8000-000000000001`.replace(/^[^0-9a-f]/, 'a'), quest_id: q.id, status, responded_at: status === 'pending' ? null : '2026-12-05T08:00:00+00:00' }),
    );
    const html = verified(loaded({ sent: rows, quests: [q] }));
    const section = from(html, 'cloud-talent-sent-heading');
    const items = [...section.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => textOf(m[0]));
    expect(items).toHaveLength(5);
    expect(items[0]).toBe('To anonymous card a0000000 Quest: Robot camp Sent 2026-12-03 Waiting for an answer. Withdraw invitation');
    expect(items[1]).toBe("To anonymous card a0000000 Quest: Robot camp Sent 2026-12-03 Status changed 2026-12-05 Accepted. Continue through the opportunity's official link.");
    expect(items[2]).toMatch(/Declined or no longer available\.$/);
    expect(items[3]).toMatch(/Blocked\. The student blocked you, so you cannot invite this card again\.$/);
    expect(items[4]).toMatch(/Withdrawn: by you, or because the quest or your profile stopped being listed before an answer\.$/);
    expect(buttonTexts(section)).toEqual(['Withdraw invitation']);
    expect(section).toContain('Quest: ⁨Robot camp⁩');
    expectAccessible(html);
    expectNoAgeComment(html);
  });

  it('withdrawing asks in the page first', () => {
    const row = sentRow();
    const html = verified(loaded({ sent: [row], confirmWithdraw: row.id }));
    const confirm = from(html, `cloud-sent-${row.id}-confirm`);
    expect(textOf(confirm.slice(0, confirm.indexOf('</p>')))).toBe(t('connect.cloud.talent.sent.withdraw_question'));
    expect(buttonTexts(confirm).slice(0, 2)).toEqual(['Withdraw invitation', 'Cancel']);
    expectAccessible(html);
  });

  it('a quest title that is not available, results and problems', () => {
    const row = sentRow();
    expect(textOf(verified(loaded({ sent: [row] })))).toContain('Quest title not available.');
    const ok = verified(loaded({ sent: [row], sentNotice: done(cloudLine('connect.cloud.talent.sent.withdrawn')) }));
    expect(statuses(ok)).toContain(t('connect.cloud.talent.sent.withdrawn'));
    const bad = verified(loaded({ sent: [row], sentNotice: problem(cloudLine('connect.cloud.error.error_write')) }));
    expect(alerts(bad)).toContain(`Problem: ${t('connect.cloud.error.error_write')}`);
  });

  it('20 at a time, with Show more', () => {
    const rows = Array.from({ length: 21 }, () => sentRow({ status: 'declined' }));
    const html = verified(loaded({ sent: rows }));
    expect((from(html, 'cloud-talent-sent-heading').match(/>To anonymous card /g) ?? []).length).toBe(20);
    expect(buttonTexts(from(html, 'cloud-talent-sent-heading'))).toContain('Show more');
  });
});

describe('your reports about talent cards', () => {
  it('only Open or Closed (decision 5); reports about other things are not listed here', () => {
    const html = verified(
      loaded({
        reports: [reportRow({ reason: 'spam' }), reportRow({ status: 'closed', reason: 'asks_for_contact' }), reportRow({ target_kind: 'quest' })],
      }),
    );
    const section = html.slice(html.lastIndexOf('<section'));
    const items = [...section.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => textOf(m[0]));
    expect(items).toEqual(['It is spam · Open · Sent 2026-12-04', 'It asks for or gives contact details · Closed · Sent 2026-12-04']);
    expect(textOf(section)).toContain(t('connect.cloud.talent.reports.intro'));
    expect(textOf(section)).not.toMatch(/upheld|dismissed|action taken|no action/i);
    expectAccessible(html);
  });

  it('20 at a time, with Show more', () => {
    const html = verified(loaded({ reports: Array.from({ length: 22 }, () => reportRow()) }));
    const section = html.slice(html.lastIndexOf('<section'));
    expect((section.match(/<li /g) ?? []).length).toBe(20);
    expect(buttonTexts(section)).toEqual(['Show more']);
  });
});

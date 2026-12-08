/**
 * ./present 的纯函数：卡片的标签和筛选、可以邀请到哪些任务、邀请和举报的预先检查、发出的邀请的状态（接口说明 4(d)）、
 * 自己的举报（只有 Open / Closed，决定 5）。每一句产生的话都检查键、参数与占位符、示例的类型。
 */
import { describe, expect, it } from 'vitest';
import { CONNECT_LIMITS, CONNECT_MAX } from '@/lib/connect/cloud/rules';
import { CONNECT_CLOUD_MESSAGES, CONNECT_CLOUD_META } from '../messages';
import { cardRow, questRow, reportRow, sentRow, TODAY } from '../publisher/fixtures';
import { formatCloudMessage, type CloudLine } from '../text';
import {
  allTags,
  cardCode,
  cardParts,
  cardReports,
  cardTags,
  dateOf,
  filterCards,
  hasPending,
  initialTalentState,
  inviteLeftLine,
  inviteOptionLine,
  inviteRefusal,
  invitedQuestIds,
  listedQuests,
  loadableOf,
  PAGE_SIZE,
  questTitleOf,
  refusalLine,
  REPORT_REASON_KEYS,
  REPORT_REASON_LIST,
  REPORT_STATUS_KEYS,
  reportDetailsOf,
  reportLeftLine,
  reportProblems,
  reportRefusal,
  SENT_STATUS_KEYS,
  sentLines,
  tagLabel,
} from './present';

const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
function expectWellFormed(line: CloudLine) {
  expect(Object.prototype.hasOwnProperty.call(CONNECT_CLOUD_MESSAGES, line.key), line.key).toBe(true);
  expect(Object.keys(line.values).sort(), line.key).toEqual(placeholders(CONNECT_CLOUD_MESSAGES[line.key]));
  const sample = CONNECT_CLOUD_META[line.key].sample;
  for (const [name, value] of Object.entries(line.values)) expect(typeof value, `${line.key} ${name}`).toBe(typeof sample[name]);
}
const say = (line: CloudLine) => formatCloudMessage(line.key, line.values).replace(/[⁨⁩]/g, '');

describe('cards', () => {
  it('a card is named by the first 8 characters of its handle', () => {
    expect(cardCode('3f2a9c1b-0000-4000-8000-000000000001')).toBe('3f2a9c1b');
  });

  it('tags: skills, interests and evidence skills, without repeats; all tags sorted; underscores shown as spaces', () => {
    const a = cardRow({ skills: [{ name: 'python', level: 'beginner' }], interests: ['robotics'], evidence: [{ kind: 'course', status: 'unverified', skills: ['python', 'statistics'] }] });
    const b = cardRow({ skills: null, interests: ['data_science'], evidence: null });
    expect(cardTags(a)).toEqual(['python', 'robotics', 'statistics']);
    expect(allTags([a, b])).toEqual(['data_science', 'python', 'robotics', 'statistics']);
    expect(filterCards([a, b], '')).toEqual([a, b]);
    expect(filterCards([a, b], 'statistics')).toEqual([a]);
    expect(filterCards([a, b], 'chemistry')).toEqual([]);
    expect(tagLabel('data_science')).toBe('data science');
  });

  it('only what was shared, and not empty, is a part of the card', () => {
    expect(cardParts(cardRow())).toEqual({ skills: true, interests: true, evidence: true, note: true });
    expect(cardParts(cardRow({ skills: null, interests: [], evidence: null, collaboration_note: '  ' }))).toEqual({
      skills: false,
      interests: false,
      evidence: false,
      note: false,
    });
  });
});

describe('invitations', () => {
  const published = questRow({ status: 'published', deadline: '2027-01-05' });
  const quests = [
    published,
    questRow({ status: 'published', deadline: TODAY }),
    questRow({ status: 'published', deadline: '2026-12-06' }),
    questRow({ status: 'draft' }),
    questRow({ status: 'in_review' }),
  ];

  it('the quests a card can be invited to: own, posted, deadline not passed (UTC today)', () => {
    expect(listedQuests(quests, TODAY)).toEqual([quests[0], quests[1]]);
    expect(listedQuests(quests, null)).toEqual([]);
  });

  it('already invited (any status) and waiting for an answer', () => {
    const card = cardRow();
    const sent = [sentRow({ share_handle: card.share_handle, quest_id: published.id, status: 'withdrawn' }), sentRow({ status: 'pending' })];
    expect([...invitedQuestIds(sent, card.share_handle)]).toEqual([published.id]);
    expect(hasPending(sent, card.share_handle)).toBe(false);
    expect(hasPending([sentRow({ share_handle: card.share_handle, status: 'pending' })], card.share_handle)).toBe(true);
    const line = inviteOptionLine(published, true)!;
    expectWellFormed(line);
    expect(say(line)).toBe('Build an air-quality sensor (already invited)');
    expect(inviteOptionLine(published, false)).toBeNull();
  });

  it('the check before sending follows the database order', () => {
    const handle = cardRow().share_handle;
    const facts = { publisherStatus: 'verified' as const, quest: published, today: TODAY, handle, sent: [], counts: null };
    expect(inviteRefusal(facts)).toBeNull();
    expect(inviteRefusal({ ...facts, publisherStatus: 'unverified' })).toBe('not_verified');
    expect(inviteRefusal({ ...facts, quest: quests[2] })).toBe('quest_required');
    expect(inviteRefusal({ ...facts, quest: null })).toBe('quest_required');
    expect(inviteRefusal({ ...facts, sent: [sentRow({ share_handle: handle, quest_id: published.id, status: 'declined' })] })).toBe('already_invited');
    expect(inviteRefusal({ ...facts, sent: [sentRow({ share_handle: handle, status: 'pending' })] })).toBe('pending_exists');
    const atLimit = { questSubmissions: 0, invitations: CONNECT_LIMITS.invitations_per_day, reports: 0 };
    expect(inviteRefusal({ ...facts, counts: atLimit })).toBe('daily_limit');
    expect(say(refusalLine('already_invited'))).toMatch(/only once, even after a withdrawal or a decline/);
    expect(say(refusalLine('pending_exists'))).toMatch(/has not been answered\. Wait for an answer, or withdraw it first\./);
  });

  it('invitations left today', () => {
    expect(inviteLeftLine(null, null)).toBeNull();
    const line = inviteLeftLine(null, { questSubmissions: 0, invitations: 3, reports: 0 })!;
    expectWellFormed(line);
    expect(say(line)).toBe(`Invitations left today: ${CONNECT_LIMITS.invitations_per_day - 3} of ${CONNECT_LIMITS.invitations_per_day}. The day is counted in UTC.`);
    expect(inviteLeftLine({ questSubmissions: 5, invitations: 2, reports: 10 }, { questSubmissions: 0, invitations: 3, reports: 0 })!.values).toEqual({ left: 0, limit: 2 });
  });
});

describe('sent invitations (interface 4(d))', () => {
  it('each status in plain words, never a guessed cause; accepted says exactly what decision 6 says', () => {
    expect(Object.fromEntries(Object.entries(SENT_STATUS_KEYS).map(([status, key]) => [status, formatCloudMessage(key)]))).toEqual({
      pending: 'Waiting for an answer.',
      accepted: "Accepted. Continue through the opportunity's official link.",
      declined: 'Declined or no longer available.',
      blocked: 'Blocked. The student blocked you, so you cannot invite this card again.',
      withdrawn: 'Withdrawn: by you, or because the quest or your profile stopped being listed before an answer.',
    });
  });

  it('the lines of one invitation: quest title (isolated), sent date, changed date when it changed, the status', () => {
    const q = questRow({ status: 'published', title: 'מועדון 42' });
    const row = sentRow({ quest_id: q.id, status: 'accepted', responded_at: '2026-12-05T08:00:00+00:00' });
    const lines = sentLines(row, [q]);
    lines.forEach(expectWellFormed);
    expect(lines.map(say)).toEqual([
      'Quest: מועדון 42',
      'Sent 2026-12-03',
      'Status changed 2026-12-05',
      "Accepted. Continue through the opportunity's official link.",
    ]);
    expect(formatCloudMessage(lines[0].key, lines[0].values)).toBe('Quest: ⁨מועדון 42⁩');
    const unknown = sentLines(sentRow(), []);
    expect(unknown.map(say)).toEqual(['Quest title not available.', 'Sent 2026-12-03', 'Waiting for an answer.']);
    expect(questTitleOf([questRow({ title: '  ' })], 'x')).toBeNull();
    expect(dateOf('2026-12-03T23:59:59.123456+00:00')).toBe('2026-12-03');
  });
});

describe('reports', () => {
  it('a reason is required; the details are at most 1000 characters after trimming spaces (as the database counts)', () => {
    expect(reportProblems({ reason: '', details: '' }).map((p) => p.field)).toEqual(['reason']);
    expect(reportProblems({ reason: 'spam', details: ` ${'x'.repeat(CONNECT_MAX.report_details)} ` })).toEqual([]);
    const long = reportProblems({ reason: 'spam', details: 'x'.repeat(CONNECT_MAX.report_details + 1) });
    expect(long.map((p) => p.field)).toEqual(['details']);
    long.forEach((p) => expectWellFormed(p.line));
    expect(say(long[0].line)).toBe('Keep the details to 1000 characters or fewer.');
    expect(reportDetailsOf('   ')).toBeNull();
    expect(reportDetailsOf(' a ')).toBe(' a ');
  });

  it('the check before sending: the daily limit; whether it was already reported is left to the database', () => {
    expect(reportRefusal({ reason: 'spam', details: '' }, null)).toBeNull();
    expect(reportRefusal({ reason: '', details: '' }, null)).toBe('invalid_input');
    expect(reportRefusal({ reason: 'spam', details: '' }, { questSubmissions: 0, invitations: 0, reports: CONNECT_LIMITS.reports_per_day })).toBe('daily_limit');
    const left = reportLeftLine(null, { questSubmissions: 0, invitations: 0, reports: 4 })!;
    expectWellFormed(left);
    expect(say(left)).toBe(`Reports left today: ${CONNECT_LIMITS.reports_per_day - 4} of ${CONNECT_LIMITS.reports_per_day}. The day is counted in UTC.`);
    expect(reportLeftLine(null, null)).toBeNull();
  });

  it('own reports: only those about talent cards, and only Open or Closed (decision 5)', () => {
    const mine = [reportRow(), reportRow({ target_kind: 'quest' }), reportRow({ status: 'closed' })];
    expect(cardReports(mine)).toEqual([mine[0], mine[2]]);
    expect(Object.values(REPORT_STATUS_KEYS).map((k) => formatCloudMessage(k))).toEqual(['Open', 'Closed']);
    expect(REPORT_REASON_LIST.map((r) => formatCloudMessage(REPORT_REASON_KEYS[r]))).toEqual([
      'It asks for payment',
      'It asks for or gives contact details',
      'It is misleading',
      'It is inappropriate',
      'It pretends to be someone else',
      'It is spam',
      'Something else',
    ]);
  });
});

describe('page state', () => {
  it('starts loading, 20 at a time, nothing open', () => {
    expect(initialTalentState(PAGE_SIZE)).toMatchObject({
      today: null,
      busy: false,
      cards: { status: 'loading' },
      sent: { status: 'loading' },
      quests: { status: 'loading' },
      reports: { status: 'loading' },
      tag: '',
      shownCards: 20,
      shownSent: 20,
      shownReports: 20,
      panel: null,
      confirmWithdraw: null,
    });
    expect(loadableOf({ ok: true, value: [1] })).toEqual({ status: 'ready', value: [1] });
    expect(loadableOf({ ok: false, code: 'not_signed_in' })).toEqual({ status: 'failed', code: 'not_signed_in' });
  });
});

/**
 * ./present 的纯函数：读取状态、分页、时间、发布者 / 任务 / 举报 / 卡片 / 审核记录的呈现，和审核的决定
 * （打开时重读、看到的那一版原样传回、发送之前的检查、被拒绝时的一句）。
 */
import { describe, expect, it } from 'vitest';
import {
  CONNECT_LIMITS,
  CONNECT_PUBLISHER_REASONS,
  CONNECT_QUEST_REASONS,
  PUBLISHER_DECISIONS,
  PUBLISHER_REASONS,
  QUEST_REASONS,
  PUBLISHER_STATUSES,
  publisherTransition,
  REPORT_REASONS,
  REPORT_TARGET_KINDS,
  REVIEW_LOG_ACTIONS,
  REVIEW_LOG_TARGET_KINDS,
} from '@/lib/connect/cloud/rules';
import type { ReviewLogRow, ReviewRows } from '@/lib/connect/cloud/client';
import { ME, REVIEWER } from '../fixtures';
import { CLOUD_REVIEW_MESSAGES } from '../messages/review.en';
import {
  cardReport,
  HANDLE_1,
  HANDLE_2,
  invitationReport,
  keysOf,
  lockedHandle,
  logRow,
  manyPublishers,
  OTHER_REVIEWER,
  postedQuest,
  PUB_A,
  PUB_B,
  PUB_C,
  publisherReport,
  QUEST_1,
  QUEST_2,
  readyData,
  report,
  REPORT_1,
  REPORT_2,
  REPORT_3,
  REPORTER_1,
  REPORTER_2,
  reviewQuest,
  suspendedPublisher,
  talentCard,
  verifiedPublisher,
  waitingPublisher,
} from './fixtures';
import {
  addressLine,
  approveBlockedLine,
  cardGone,
  cardKeys,
  closesDecision,
  countLine,
  currentRow,
  DECISION_BUTTON_KEYS,
  DECISION_EFFECT_KEYS,
  DECISION_YES_KEYS,
  decisionBlocked,
  decisionButtonId,
  decisionChangedId,
  decisionFormId,
  decisionName,
  decisionProblemId,
  decisionQuestionId,
  decisionRefusal,
  deadlinePassed,
  doneLine,
  evidenceButtonId,
  evidenceId,
  findPublisher,
  findQuest,
  firstNewItemId,
  focusOn,
  itemAnchor,
  letterOf,
  listLoaded,
  listNoteLines,
  loaded,
  LOADING,
  lockedAnchor,
  lockNote,
  LOG_ACTION_KEYS,
  LOG_LIMIT,
  LOG_TARGET_KEYS,
  logAnchor,
  logByKey,
  logLoaded,
  logIntroLine,
  logNoteParts,
  logTargetName,
  lookupMatches,
  matchesLine,
  NO_ROW_KEYS,
  noteHintLine,
  noteOf,
  noteRequired,
  noteToSend,
  noticeId,
  nowIds,
  nowOf,
  openDecision,
  PAGE_SIZE,
  paged,
  paymentLines,
  problemField,
  PUBLISHER_DECISIONS_BY_STATUS,
  publisherAnchor,
  PUBLISHER_REASON_KEYS,
  publisherReasonToSend,
  publisherKeys,
  publisherListsOf,
  questAnchor,
  questionLine,
  questListsOf,
  QUEST_REASON_KEYS,
  questReasonToSend,
  reasonOptions,
  reasonRequired,
  recheckOutcome,
  refusalLine,
  REPORT_KIND_KEYS,
  reportNowLoading,
  REPORT_REASON_KEYS,
  reportAnchor,
  reporterLines,
  sameItem,
  sectionOf,
  SECTION_IDS,
  showMore,
  timeLine,
  upholdLines,
  valueOf,
  withoutGone,
  withRowKeys,
  type DecisionState,
  type DecisionTarget,
  type Evidence,
  type NowRows,
  type PublisherLists,
  type QuestLists,
  type ReviewLists,
  type UpholdContext,
} from './present';

const english = (key: keyof typeof CLOUD_REVIEW_MESSAGES): string => CLOUD_REVIEW_MESSAGES[key];
/** 容器取到的今天（UTC）。 */
const TODAY = '2026-12-07';
/** report() 的「Now」：发布者已核实、任务已发布。 */
const NOW_POSTED: NowRows = { publisher: verifiedPublisher(), quest: postedQuest(), card: null };
const evidenceWith = (now: NowRows, reportId = REPORT_1): Evidence => ({ reportId, snapshot: { kind: 'ready', value: null }, now: { kind: 'ready', value: now } });
/** 读到的一个列表（client 的 ReviewRows）。 */
const rowsOk = <T>(rows: T[], unreadable = 0, capped = false): { ok: true; value: ReviewRows<T> } => ({ ok: true, value: { rows, unreadable, capped } });

const PUBLISHERS: PublisherLists = { unverified: [waitingPublisher()], verified: [verifiedPublisher()], suspended: [suspendedPublisher()] };
const QUESTS: QuestLists = { inReview: [reviewQuest()], published: [postedQuest()] };
/** 页面读到的数据；keys 没给时按这些列表给号（同容器）。 */
const lists = (over: Partial<ReviewLists> = {}): ReviewLists => {
  const base: ReviewLists = {
    publishers: PUBLISHERS,
    quests: QUESTS,
    reports: [report(), publisherReport(), cardReport()],
    locked: [lockedHandle()],
    lookup: { status: 'verified', query: '' },
    keys: NO_ROW_KEYS,
    evidence: null,
    ...over,
  };
  if (over.keys !== undefined) return base;
  const ready = <T>(v: T | null) => (v === null ? LOADING : { kind: 'ready' as const, value: v });
  return { ...base, keys: keysOf(ready(base.publishers), ready(base.locked)) };
};
const keys = (ls: { key: string }[]) => ls.map((l) => l.key);

/** 打开并重读完的决定。 */
function opened(target: DecisionTarget, l: ReviewLists = lists(), over: Partial<DecisionState> = {}): DecisionState {
  const now = currentRow(target, l);
  if (now === null) throw new Error('no row');
  return { ...openDecision(target, now), phase: 'ready', seen: now.seen, ...over };
}

describe('loading, paging, focus', () => {
  it('loaded / valueOf', () => {
    expect(loaded({ ok: true, value: [1] })).toEqual({ kind: 'ready', value: [1] });
    expect(loaded({ ok: false, code: 'not_reviewer' })).toEqual({ kind: 'error', code: 'not_reviewer' });
    expect(valueOf(LOADING)).toBeNull();
    expect(valueOf({ kind: 'error', code: 'error' })).toBeNull();
    expect(valueOf({ kind: 'ready', value: 3 })).toBe(3);
  });

  it('a list read keeps its rows and says how many could not be read and whether it was cut (B1, B5)', () => {
    expect(listLoaded(rowsOk([report()], 2, true))).toEqual({ kind: 'ready', value: [report()], note: { unreadable: 2, capped: true } });
    expect(listLoaded({ ok: false, code: 'bad_response' })).toEqual({ kind: 'error', code: 'bad_response' });
    expect(noteOf(listLoaded(rowsOk([], 1)))).toEqual({ unreadable: 1, capped: false });
    expect(noteOf(LOADING)).toBeUndefined();
    // The log says "the latest 200" already: its cap is not repeated, unreadable rows still are.
    expect(logLoaded(rowsOk([logRow()], 1, true))).toEqual({ kind: 'ready', value: [logRow()], note: { unreadable: 1, capped: false } });
    expect(logLoaded({ ok: false, code: 'error' })).toEqual({ kind: 'error', code: 'error' });
    expect(listNoteLines(undefined)).toEqual([]);
    expect(listNoteLines({ unreadable: 0, capped: false })).toEqual([]);
    expect(listNoteLines({ unreadable: 3, capped: true })).toEqual([
      { key: 'connect.cloud.review.unreadable', values: { count: 3 } },
      { key: 'connect.cloud.review.capped', values: {} },
    ]);
  });

  it('20 at a time (decision 11)', () => {
    const all = Array.from({ length: 45 }, (_, i) => i);
    expect(PAGE_SIZE).toBe(20);
    expect(paged(all, 20)).toEqual({ items: all.slice(0, 20), total: 45, more: true });
    expect(paged(all, 60)).toEqual({ items: all, total: 45, more: false });
    expect(paged(all, 0).items).toHaveLength(20);
    expect(paged(all, Number.NaN).items).toHaveLength(20);
    expect(showMore(20)).toBe(40);
    expect(showMore(-3)).toBe(40);
    expect(countLine(20, 45)).toEqual({ key: 'connect.cloud.review.count', values: { shown: 20, total: 45 } });
  });

  it('focus requests count up so the same id is focused again', () => {
    const a = focusOn('x', null);
    expect(a).toEqual({ id: 'x', n: 1 });
    expect(focusOn('x', a)).toEqual({ id: 'x', n: 2 });
  });

  it('DOM ids use section names, quest ids, report ids, log ids and row keys only', () => {
    expect(noticeId('in_review')).toBe('review-in-review-notice');
    expect(itemAnchor('waiting', 3)).toBe('review-waiting-3');
    expect(logAnchor(logRow({ id: 42 }))).toBe('review-log-42');
    expect(questAnchor(QUEST_1)).toBe(`quest-${QUEST_1}`);
    expect(reportAnchor(REPORT_1)).toBe(`report-${REPORT_1}`);
    expect(decisionButtonId('a', 'verify')).toBe('a-verify');
    expect(decisionFormId('a')).toBe('a-decision');
    expect(decisionQuestionId('a')).toBe('a-decision-question');
    expect(decisionProblemId('a')).toBe('a-decision-problem');
    expect(decisionChangedId('a')).toBe('a-decision-changed');
  });

  it('row keys: given when a row is first seen, never changed by a re-read, never an account id or share handle (B10)', () => {
    const first = publisherKeys(NO_ROW_KEYS, PUBLISHERS);
    expect(publisherAnchor('waiting', first, PUB_A)).toBe('review-waiting-1');
    expect(publisherAnchor('lookup', first, PUB_B)).toBe('review-lookup-2');
    expect(publisherAnchor('lookup', first, PUB_C)).toBe('review-lookup-3');
    // A re-read with a new publisher in front and PUB_A gone: the old rows keep their keys, the new one gets the next.
    const again = publisherKeys(first, { unverified: [waitingPublisher({ account_id: REPORTER_1 })], verified: [verifiedPublisher()], suspended: [suspendedPublisher()] });
    expect(publisherAnchor('waiting', again, REPORTER_1)).toBe('review-waiting-4');
    expect(publisherAnchor('lookup', again, PUB_B)).toBe('review-lookup-2');
    expect(publisherAnchor('waiting', again, PUB_A)).toBe('review-waiting-1');
    // Nothing new: the same map.
    expect(publisherKeys(again, PUBLISHERS)).toBe(again);
    expect(withRowKeys(again, 'publisher', [PUB_A, PUB_A])).toBe(again);
    // Cards are numbered in the same counter, apart from publishers even for the same id.
    const cards = cardKeys(again, [lockedHandle(), lockedHandle({ shareHandle: HANDLE_1 }), lockedHandle({ shareHandle: PUB_A })]);
    expect(lockedAnchor(cards, HANDLE_2)).toBe('review-locked-5');
    expect(lockedAnchor(cards, HANDLE_1)).toBe('review-locked-6');
    expect(lockedAnchor(cards, PUB_A)).toBe('review-locked-7');
    expect(publisherAnchor('waiting', cards, PUB_A)).toBe('review-waiting-1');
    // A row without a key yet: 0, which no row ever has.
    expect(lockedAnchor(NO_ROW_KEYS, HANDLE_2)).toBe('review-locked-0');
    expect(JSON.stringify([...cards.values()])).not.toMatch(/0000-4000/);
    expect(evidenceButtonId('a')).toBe('a-evidence-open');
    expect(evidenceId('a')).toBe('a-evidence');
    expect(new Set(Object.values(SECTION_IDS)).size).toBe(7);
  });
});

describe('time and dates', () => {
  it('timestamps are read from the string, never through Date', () => {
    expect(timeLine('2026-12-01T10:00:00.123456+00:00').values).toEqual({ date: '2026-12-01', time: '10:00' });
    expect(timeLine('2026-12-01T10:00:00Z').key).toBe('connect.cloud.review.time_utc');
    expect(timeLine('2026-12-01 23:59:59+00').values).toEqual({ date: '2026-12-01', time: '23:59' });
    expect(timeLine('2026-12-01T10:00+0000').key).toBe('connect.cloud.review.time_utc');
    expect(timeLine('2026-12-01T10:00:00+05:30')).toEqual({
      key: 'connect.cloud.review.time_offset',
      values: { date: '2026-12-01', time: '10:00', offset: '+05:30' },
    });
    expect(timeLine('yesterday')).toEqual({ key: 'connect.cloud.review.time_offset', values: { date: 'yesterday', time: '?', offset: '?' } });
  });

  it('deadlinePassed: strictly before today, only with two real dates', () => {
    expect(deadlinePassed('2026-12-06', '2026-12-07')).toBe(true);
    expect(deadlinePassed('2026-12-07', '2026-12-07')).toBe(false);
    expect(deadlinePassed('2026-12-08', '2026-12-07')).toBe(false);
    expect(deadlinePassed('2026-12-06', null)).toBe(false);
    expect(deadlinePassed(null, '2026-12-07')).toBe(false);
    expect(deadlinePassed('2026-02-30', '2026-12-07')).toBe(false);
  });
});

describe('publishers', () => {
  it('three reads become one list; the first failure wins; unreadable rows add up and any cap is reported (B1, B5)', () => {
    expect(publisherListsOf(rowsOk([waitingPublisher()]), rowsOk([]), rowsOk([]))).toEqual({
      kind: 'ready',
      value: { unverified: [waitingPublisher()], verified: [], suspended: [] },
      note: { unreadable: 0, capped: false },
    });
    expect(publisherListsOf(rowsOk([], 2), rowsOk([verifiedPublisher()], 1, true), rowsOk([]))).toEqual({
      kind: 'ready',
      value: { unverified: [], verified: [verifiedPublisher()], suspended: [] },
      note: { unreadable: 3, capped: true },
    });
    expect(publisherListsOf(rowsOk([]), { ok: false, code: 'not_reviewer' }, { ok: false, code: 'error' })).toEqual({ kind: 'error', code: 'not_reviewer' });
    expect(publisherListsOf(rowsOk([]), rowsOk([]), { ok: false, code: 'error' })).toEqual({ kind: 'error', code: 'error' });
  });

  it('findPublisher in any status', () => {
    expect(findPublisher(PUBLISHERS, PUB_C)?.display_name).toBe('Quick Cash Tutors');
    expect(findPublisher(PUBLISHERS, ME)).toBeNull();
    expect(findPublisher(null, PUB_A)).toBeNull();
    expect(findPublisher(PUBLISHERS, null)).toBeNull();
  });

  it('the decisions offered for each status are exactly the allowed transitions', () => {
    for (const status of PUBLISHER_STATUSES) {
      const allowed = PUBLISHER_DECISIONS.filter((d) => publisherTransition(status, d) !== null);
      expect([...PUBLISHER_DECISIONS_BY_STATUS[status]].sort(), status).toEqual([...allowed].sort());
    }
  });

  it('lookup: by status, then by name (trimmed, any case)', () => {
    const l: PublisherLists = { unverified: [], verified: [verifiedPublisher(), verifiedPublisher({ account_id: PUB_A, display_name: 'City Library' })], suspended: [suspendedPublisher()] };
    expect(lookupMatches(l, { status: 'verified', query: '' })).toHaveLength(2);
    expect(lookupMatches(l, { status: 'verified', query: '  LIBRARY ' }).map((p) => p.display_name)).toEqual(['City Library']);
    expect(lookupMatches(l, { status: 'suspended', query: '' }).map((p) => p.display_name)).toEqual(['Quick Cash Tutors']);
    expect(lookupMatches(l, { status: 'suspended', query: 'library' })).toEqual([]);
    expect(matchesLine(2)).toEqual({ key: 'connect.cloud.review.lookup.matches', values: { count: 2 } });
  });

  it('the address is shown as isolated text', () => {
    expect(addressLine('https://example.org')).toEqual({ key: 'connect.cloud.review.address', values: { url: '⁨https://example.org⁩' } });
  });
});

describe('quests', () => {
  it('two reads become one list; findQuest in either list', () => {
    expect(questListsOf(rowsOk([reviewQuest()], 1), rowsOk([postedQuest()], 0, true))).toEqual({
      kind: 'ready',
      value: QUESTS,
      note: { unreadable: 1, capped: true },
    });
    expect(questListsOf(rowsOk([reviewQuest()]), { ok: false, code: 'bad_response' })).toEqual({ kind: 'error', code: 'bad_response' });
    expect(questListsOf({ ok: false, code: 'error' }, { ok: false, code: 'bad_response' })).toEqual({ kind: 'error', code: 'error' });
    expect(findQuest(QUESTS, QUEST_2)?.title).toBe('Weekend coding mentor');
    expect(findQuest(QUESTS, 'nope')).toBeNull();
    expect(findQuest(null, QUEST_1)).toBeNull();
  });

  it('payment words, one line each, with the field they were found in', () => {
    expect(paymentLines(reviewQuest())).toEqual([]);
    const lines = paymentLines(reviewQuest({ title: 'Tuition help', eligibility: 'Buy a kit first.', compensation: 'Application fee waived', schedule: null }));
    expect(lines).toEqual([
      { key: 'connect.cloud.review.payment.in_title', values: { term: 'tuition' } },
      { key: 'connect.cloud.review.payment.in_eligibility', values: { term: 'buy' } },
      { key: 'connect.cloud.review.payment.in_compensation', values: { term: 'application fee' } },
    ]);
  });
});

describe('reports', () => {
  it('every kind and reason has a sentence', () => {
    expect(Object.keys(REPORT_KIND_KEYS).sort()).toEqual([...REPORT_TARGET_KINDS].sort());
    expect(Object.keys(REPORT_REASON_KEYS).sort()).toEqual([...REPORT_REASONS].sort());
  });

  it('letters: A … Z, AA, AB …', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(letterOf)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
    expect(letterOf(-1)).toBe('A');
    expect(letterOf(1.5)).toBe('A');
  });

  it('reporters are lettered by first appearance; the reviewer is "you"; deleted accounts are said so; no id', () => {
    const rows = [
      report({ reporter_id: REPORTER_2 }),
      report({ reporter_id: REPORTER_1 }),
      report({ reporter_id: ME }),
      report({ reporter_id: null }),
      report({ reporter_id: REPORTER_2 }),
      report({ reporter_id: PUB_B }),
    ];
    expect(reporterLines(rows, ME)).toEqual([
      { key: 'connect.cloud.review.report.reporter', values: { letter: 'A' } },
      { key: 'connect.cloud.review.report.reporter', values: { letter: 'B' } },
      { key: 'connect.cloud.review.report.reporter_you', values: {} },
      { key: 'connect.cloud.review.report.reporter_deleted', values: {} },
      { key: 'connect.cloud.review.report.reporter', values: { letter: 'A' } },
      { key: 'connect.cloud.review.report.reporter', values: { letter: 'C' } },
    ]);
    expect(JSON.stringify(reporterLines(rows, ME))).not.toMatch(/0000-4000/);
  });

  describe('what upholding does (from the rows read by id for "Now"; B5, B9)', () => {
    const NOW: NowRows = { publisher: verifiedPublisher(), quest: postedQuest(), card: null };
    const ctx: UpholdContext = { now: NOW, reports: [report()] };

    it('a talent card: locked, no publisher involved', () => {
      expect(keys(upholdLines(cardReport(), { ...ctx, reports: [cardReport()] }))).toEqual([
        'connect.cloud.review.uphold.lock_card',
        'connect.cloud.review.uphold.reporter',
      ]);
    });

    it('a posted quest: removed if still posted when deciding; the publisher may be suspended (never certain)', () => {
      const lines = upholdLines(report(), ctx);
      expect(keys(lines)).toEqual([
        'connect.cloud.review.uphold.remove_quest',
        'connect.cloud.review.uphold.may_suspend',
        'connect.cloud.review.uphold.reporter',
      ]);
      expect(lines[1].values).toEqual({ count: CONNECT_LIMITS.upheld_reports_to_suspend });
    });

    it('a quest that is not posted now (in review, gone, or another quest read), or "Now" not read', () => {
      expect(keys(upholdLines(report(), { ...ctx, now: { ...NOW, quest: reviewQuest({ id: QUEST_2 }) } }))[0]).toBe('connect.cloud.review.uphold.quest_not_posted');
      expect(keys(upholdLines(report(), { ...ctx, now: { ...NOW, quest: null } }))[0]).toBe('connect.cloud.review.uphold.quest_not_posted');
      expect(keys(upholdLines(report({ quest_id: QUEST_1, target_id: QUEST_1 }), ctx))[0]).toBe('connect.cloud.review.uphold.quest_not_posted');
      expect(keys(upholdLines(report(), { ...ctx, now: null }))[0]).toBe('connect.cloud.review.uphold.remove_if_posted');
    });

    it('the consequences are worded as "if it is still so when you decide" (B9)', () => {
      expect(english('connect.cloud.review.uphold.remove_quest')).toMatch(/^If the quest is still posted when you decide/);
      expect(english('connect.cloud.review.uphold.remove_if_posted')).toMatch(/when you decide/);
      expect(english('connect.cloud.review.uphold.quest_not_posted')).toMatch(/If it is still not posted when you decide/);
      expect(english('connect.cloud.review.uphold.already_suspended')).toMatch(/If it still is when you decide/);
    });

    it('an invitation: the invitation does not change', () => {
      expect(keys(upholdLines(invitationReport(), { ...ctx, reports: [invitationReport()] }))).toEqual([
        'connect.cloud.review.uphold.invitation',
        'connect.cloud.review.uphold.may_suspend',
        'connect.cloud.review.uphold.reporter',
      ]);
    });

    it('a publisher suspended now, or no publisher any more', () => {
      const r = publisherReport({ target_id: PUB_C, publisher_id: PUB_C });
      const suspendedNow: UpholdContext = { now: { publisher: suspendedPublisher(), quest: null, card: null }, reports: [r] };
      expect(keys(upholdLines(r, suspendedNow))).toEqual(['connect.cloud.review.uphold.already_suspended', 'connect.cloud.review.uphold.reporter']);
      const gone = publisherReport({ publisher_id: null });
      expect(keys(upholdLines(gone, { ...ctx, reports: [gone] }))).toEqual(['connect.cloud.review.uphold.no_publisher', 'connect.cloud.review.uphold.reporter']);
      // "Now" not read, or another publisher read: not known to be suspended, so "may".
      expect(keys(upholdLines(r, { now: null, reports: [r] }))).toContain('connect.cloud.review.uphold.may_suspend');
      expect(keys(upholdLines(r, { ...suspendedNow, now: { publisher: suspendedPublisher({ account_id: PUB_A }), quest: null, card: null } }))).toContain(
        'connect.cloud.review.uphold.may_suspend',
      );
    });

    it('other open reports about the same publisher: "may" again, only when together they would reach the rule', () => {
      const other = publisherReport();
      expect(keys(upholdLines(report(), { ...ctx, reports: [report(), other] }))).toContain('connect.cloud.review.uphold.may_suspend_others');
      // The same reporter about the same quest twice: one reporter, one incident, below the rule.
      const twin = report({ id: REPORT_2 });
      expect(keys(upholdLines(report(), { ...ctx, reports: [report(), twin] }))).not.toContain('connect.cloud.review.uphold.may_suspend_others');
      // Another publisher's report does not count.
      const elsewhere = report({ id: REPORT_3, reporter_id: REPORTER_2, publisher_id: PUB_C, quest_id: null, target_id: PUB_C, target_kind: 'publisher' });
      expect(keys(upholdLines(report(), { ...ctx, reports: [report(), elsewhere] }))).not.toContain('connect.cloud.review.uphold.may_suspend_others');
    });
  });
});

describe('"Now" read by id (B5)', () => {
  it('which rows are read for each kind of report', () => {
    expect(nowIds(report())).toEqual({ publisherId: PUB_B, questId: QUEST_2, shareHandle: null });
    expect(nowIds(invitationReport())).toEqual({ publisherId: PUB_B, questId: QUEST_2, shareHandle: null });
    expect(nowIds(publisherReport())).toEqual({ publisherId: PUB_B, questId: null, shareHandle: null });
    expect(nowIds(publisherReport({ publisher_id: null }))).toEqual({ publisherId: PUB_B, questId: null, shareHandle: null });
    expect(nowIds(cardReport())).toEqual({ publisherId: null, questId: null, shareHandle: HANDLE_1 });
    expect(nowIds(report({ publisher_id: null, quest_id: null }))).toEqual({ publisherId: null, questId: null, shareHandle: null });
  });

  it('three reads become one; the first failure wins', () => {
    const ok = <T>(value: T) => ({ ok: true as const, value });
    expect(nowOf(ok(verifiedPublisher()), ok(postedQuest()), ok(null))).toEqual({ kind: 'ready', value: NOW_POSTED });
    expect(nowOf(ok(null), ok(null), ok(talentCard()))).toEqual({ kind: 'ready', value: { publisher: null, quest: null, card: talentCard() } });
    expect(nowOf(ok(null), { ok: false, code: 'bad_response' }, { ok: false, code: 'error' })).toEqual({ kind: 'error', code: 'bad_response' });
    expect(nowOf({ ok: false, code: 'not_reviewer' }, ok(null), ok(null))).toEqual({ kind: 'error', code: 'not_reviewer' });
  });
});

describe('locked cards and the review log', () => {
  it('cards found gone when unlocking are left out (B8)', () => {
    const l = listLoaded(rowsOk([lockedHandle(), lockedHandle({ shareHandle: HANDLE_1 })], 1));
    expect(withoutGone(l, new Set())).toBe(l);
    expect(withoutGone(l, new Set([HANDLE_2]))).toEqual({ kind: 'ready', value: [lockedHandle({ shareHandle: HANDLE_1 })], note: { unreadable: 1, capped: false } });
    expect(withoutGone(LOADING, new Set([HANDLE_2]))).toBe(LOADING);
  });

  it('the lock note is the latest lock_talent entry for that card in the log that was read', () => {
    const log = [
      logRow({ id: 3, action: 'lock_talent', target_kind: 'talent', target_id: HANDLE_2, note: 'Second lock.' }),
      logRow({ id: 2, action: 'unlock_talent', target_kind: 'talent', target_id: HANDLE_2, note: 'Fixed.' }),
      logRow({ id: 1, action: 'lock_talent', target_kind: 'talent', target_id: HANDLE_2, note: 'First lock.' }),
    ];
    expect(lockNote(HANDLE_2, log)).toBe('Second lock.');
    expect(lockNote(HANDLE_1, log)).toBeNull();
    expect(lockNote(HANDLE_2, null)).toBeNull();
  });

  it('every action and target kind has a sentence; the intro says how many are read', () => {
    expect(Object.keys(LOG_ACTION_KEYS).sort()).toEqual([...REVIEW_LOG_ACTIONS].sort());
    expect(Object.keys(LOG_TARGET_KEYS).sort()).toEqual([...REVIEW_LOG_TARGET_KINDS].sort());
    expect(logIntroLine()).toEqual({ key: 'connect.cloud.review.log.intro', values: { max: LOG_LIMIT } });
    expect(LOG_LIMIT).toBeLessThanOrEqual(1000);
  });

  it('by: you, another reviewer or automatic; trap 10: auto-suspension records the handling reviewer', () => {
    expect(logByKey({ reviewer_id: ME, action: 'verify_publisher' }, ME)).toBe('connect.cloud.review.log.by.you');
    expect(logByKey({ reviewer_id: OTHER_REVIEWER, action: 'verify_publisher' }, ME)).toBe('connect.cloud.review.log.by.other');
    expect(logByKey({ reviewer_id: null, action: 'suspend_publisher' }, ME)).toBe('connect.cloud.review.log.by.automatic');
    expect(logByKey({ reviewer_id: null, action: 'auto_suspend_publisher' }, ME)).toBe('connect.cloud.review.log.by.automatic');
    expect(logByKey({ reviewer_id: ME, action: 'auto_suspend_publisher' }, ME)).toBe('connect.cloud.review.log.by.auto_after_you');
    expect(logByKey({ reviewer_id: OTHER_REVIEWER, action: 'auto_suspend_publisher' }, ME)).toBe('connect.cloud.review.log.by.auto_after_other');
  });

  it('names publishers and quests that were read; never reports or cards', () => {
    expect(logTargetName({ target_kind: 'publisher', target_id: PUB_B }, PUBLISHERS, QUESTS)).toBe('Harbor Ecology Lab');
    expect(logTargetName({ target_kind: 'quest', target_id: QUEST_1 }, PUBLISHERS, QUESTS)).toBe('Summer water-quality survey');
    expect(logTargetName({ target_kind: 'quest', target_id: 'gone' }, PUBLISHERS, QUESTS)).toBeNull();
    expect(logTargetName({ target_kind: 'publisher', target_id: PUB_B }, null, null)).toBeNull();
    expect(logTargetName({ target_kind: 'report', target_id: REPORT_1 }, PUBLISHERS, QUESTS)).toBeNull();
    expect(logTargetName({ target_kind: 'talent', target_id: HANDLE_1 }, PUBLISHERS, QUESTS)).toBeNull();
  });
});

describe('decisions', () => {
  const VERIFY: DecisionTarget = { kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'verify' };
  const SUSPEND: DecisionTarget = { kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'suspend' };
  const UNVERIFY: DecisionTarget = { kind: 'publisher', section: 'lookup', id: PUB_B, decision: 'unverify' };
  const APPROVE: DecisionTarget = { kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'approve' };
  const REJECT: DecisionTarget = { kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'reject' };
  const REMOVE: DecisionTarget = { kind: 'quest', section: 'published', id: QUEST_2, decision: 'remove' };
  const UPHOLD: DecisionTarget = { kind: 'report', id: REPORT_1, decision: 'uphold' };
  const UNLOCK: DecisionTarget = { kind: 'unlock', id: HANDLE_2 };

  it('names, sections, same item', () => {
    expect(decisionName(VERIFY)).toBe('verify');
    expect(decisionName(UNLOCK)).toBe('unlock');
    expect([VERIFY, UNVERIFY, APPROVE, REMOVE, UPHOLD, UNLOCK].map(sectionOf)).toEqual(['waiting', 'lookup', 'in_review', 'published', 'reports', 'locked']);
    expect(sameItem(VERIFY, SUSPEND)).toBe(true);
    expect(sameItem(APPROVE, REMOVE)).toBe(false);
    for (const map of [DECISION_BUTTON_KEYS, DECISION_EFFECT_KEYS, DECISION_YES_KEYS]) {
      expect(Object.keys(map).sort()).toEqual(['approve', 'dismiss', 'reinstate', 'reject', 'remove', 'suspend', 'unlock', 'unverify', 'uphold', 'verify']);
    }
  });

  it('currentRow: where the row is, its version, and the seen value exactly as read (trap 1)', () => {
    expect(currentRow(VERIFY, lists())).toEqual({
      anchor: 'review-waiting-1',
      version: 'unverified|2026-12-01T10:00:00.123456+00:00',
      seen: '2026-12-01T10:00:00.123456+00:00',
      name: 'Riverside Robotics Club',
    });
    expect(currentRow(SUSPEND, lists())?.seen).toBeNull();
    expect(currentRow(UNVERIFY, lists())?.anchor).toBe('review-lookup-2');
    // The anchor follows the row's key, not its position: another row in front and a filter do not move it (B10).
    const two = lists({
      publishers: { ...PUBLISHERS, verified: [verifiedPublisher({ account_id: PUB_C, display_name: 'Aardvark Club' }), verifiedPublisher()] },
      lookup: { status: 'verified', query: 'harbor' },
      keys: lists().keys,
    });
    expect(currentRow(UNVERIFY, two)?.anchor).toBe('review-lookup-2');
    expect(currentRow(UNVERIFY, { ...two, lookup: { status: 'verified', query: '' } })?.anchor).toBe('review-lookup-2');
    // Not in the list, or the decision does not apply to its status now.
    expect(currentRow({ ...VERIFY, id: PUB_B }, lists())).toBeNull();
    expect(currentRow(UNVERIFY, lists({ lookup: { status: 'suspended', query: '' } }))).toBeNull();
    expect(currentRow(VERIFY, lists({ publishers: null }))).toBeNull();

    const q = currentRow(APPROVE, lists());
    expect(q).toEqual({
      anchor: `quest-${QUEST_1}`,
      version: 'in_review|2026-12-02T08:00:00.654321+00:00|2026-12-02T08:00:00.654321+00:00|verified',
      seen: '2026-12-02T08:00:00.654321+00:00',
      name: 'Summer water-quality survey',
    });
    expect(currentRow(REMOVE, lists())?.seen).toBeNull();
    expect(currentRow({ ...REMOVE, id: QUEST_1 }, lists())).toBeNull();
    // A report's version includes its "Now" when its evidence is open (B9); otherwise a mark.
    expect(currentRow(UPHOLD, lists())).toEqual({ anchor: `report-${REPORT_1}`, version: 'open|-', seen: null, name: null });
    // R2-7: only the report's status, the targets' statuses and whether the card is there.
    expect(currentRow(UPHOLD, lists({ evidence: evidenceWith(NOW_POSTED) }))?.version).toBe('open|verified|published|no card');
    expect(currentRow(UPHOLD, lists({ evidence: evidenceWith({ publisher: null, quest: null, card: talentCard() }) }))?.version).toBe(
      'open|no publisher|no quest|card',
    );
    expect(currentRow(UPHOLD, lists({ evidence: { ...evidenceWith(NOW_POSTED), now: LOADING } }))?.version).toBe('open|loading');
    expect(currentRow(UPHOLD, lists({ evidence: { ...evidenceWith(NOW_POSTED), reportId: REPORT_2 } }))?.version).toBe('open|-');
    expect(currentRow({ ...UPHOLD, id: 'gone' }, lists())).toBeNull();
    expect(currentRow(UNLOCK, lists())).toEqual({ anchor: 'review-locked-4', version: '2026-12-04T15:20:00+00:00', seen: null, name: null });
    expect(currentRow(UNLOCK, lists({ locked: null }))).toBeNull();
  });

  it('openDecision starts by reading the row again', () => {
    const d = openDecision(VERIFY, currentRow(VERIFY, lists())!);
    expect(d).toEqual({ target: VERIFY, anchor: 'review-waiting-1', version: 'unverified|2026-12-01T10:00:00.123456+00:00', phase: 'checking', seen: null, changed: false, note: '', reason: '', problem: null });
  });

  describe('recheckOutcome (decision 10, trap 25)', () => {
    it('unchanged: ready, the seen value from the fresh read, the note kept', () => {
      const d = { ...openDecision(VERIFY, currentRow(VERIFY, lists())!), note: 'Checked the website.' };
      const out = recheckOutcome(d, lists(), false);
      expect(out).toEqual({ kind: 'ready', state: { ...d, phase: 'ready', seen: '2026-12-01T10:00:00.123456+00:00', changed: false } });
    });

    it('changed since opened, or the database said stale: "changed", with the new seen value', () => {
      const d = opened(VERIFY);
      const edited = lists({ publishers: { ...PUBLISHERS, unverified: [waitingPublisher({ updated_at: '2026-12-06T09:00:00.000001+00:00', description: 'New.' })] } });
      const out = recheckOutcome(d, edited, false);
      expect(out.kind === 'ready' && out.state.changed).toBe(true);
      expect(out.kind === 'ready' && out.state.seen).toBe('2026-12-06T09:00:00.000001+00:00');
      const stale = recheckOutcome(d, lists(), true);
      expect(stale.kind === 'ready' && stale.state.changed).toBe(true);
      // A quest's publisher changing status changes the quest's version too.
      const q = opened(APPROVE);
      const pub = lists({ quests: { ...QUESTS, inReview: [reviewQuest({ publisher: { display_name: 'Harbor Ecology Lab', kind: 'research_group', status: 'unverified' } })] } });
      const outQ = recheckOutcome(q, pub, false);
      expect(outQ.kind === 'ready' && outQ.state.changed).toBe(true);
    });

    it('a report: "changed" when its "Now" changed between opening and the re-read (B9)', () => {
      const open = lists({ evidence: evidenceWith(NOW_POSTED) });
      const d = opened(UPHOLD, open);
      const same = recheckOutcome(d, lists({ evidence: evidenceWith(NOW_POSTED) }), false);
      expect(same.kind === 'ready' && same.state.changed).toBe(false);
      const withdrawn = lists({ evidence: evidenceWith({ ...NOW_POSTED, quest: null }) });
      const out = recheckOutcome(d, withdrawn, false);
      expect(out.kind === 'ready' && out.state.changed).toBe(true);
      const suspended = lists({ evidence: evidenceWith({ ...NOW_POSTED, publisher: verifiedPublisher({ status: 'suspended' }) }) });
      const out2 = recheckOutcome(d, suspended, false);
      expect(out2.kind === 'ready' && out2.state.changed).toBe(true);
    });

    it('R2-7: a report is not "changed" when only details of its targets changed; a status or the card coming or going is', () => {
      const d = opened(UPHOLD, lists({ evidence: evidenceWith(NOW_POSTED) }));
      const changed = (now: NowRows) => {
        const out = recheckOutcome(d, lists({ evidence: evidenceWith(now) }), false);
        return out.kind === 'ready' ? out.state.changed : out.kind;
      };
      // The publisher edited its description, the quest was touched: the same decision applies.
      expect(
        changed({
          publisher: verifiedPublisher({ description: 'A new description.', updated_at: '2026-12-06T09:00:00+00:00', display_name: 'Harbor Lab' }),
          quest: postedQuest({ title: 'New title', updated_at: '2026-12-06T09:00:00+00:00' }),
          card: null,
        }),
      ).toBe(false);
      expect(changed({ ...NOW_POSTED, publisher: verifiedPublisher({ status: 'unverified' }) })).toBe(true);
      expect(changed({ ...NOW_POSTED, quest: postedQuest({ status: 'removed' }) })).toBe(true);
      expect(changed({ ...NOW_POSTED, publisher: null })).toBe(true);
      expect(changed({ ...NOW_POSTED, card: talentCard() })).toBe(true);
      // The card's own details are not part of it, only whether it is there.
      const withCard = opened(UPHOLD, lists({ evidence: evidenceWith({ publisher: null, quest: null, card: talentCard() }) }));
      const out = recheckOutcome(withCard, lists({ evidence: evidenceWith({ publisher: null, quest: null, card: talentCard({ collaboration_note: 'Evenings now.', updated_on: '2026-12-06' }) }) }), false);
      expect(out.kind === 'ready' && out.state.changed).toBe(false);
      const gone = recheckOutcome(withCard, lists({ evidence: evidenceWith({ publisher: null, quest: null, card: null }) }), false);
      expect(gone.kind === 'ready' && gone.state.changed).toBe(true);
    });

    it('R2-6: reportNowLoading is true only while this report\'s "Now" is loading', () => {
      expect(reportNowLoading(null, REPORT_1)).toBe(false);
      expect(reportNowLoading({ ...evidenceWith(NOW_POSTED), now: LOADING }, REPORT_1)).toBe(true);
      expect(reportNowLoading({ ...evidenceWith(NOW_POSTED), now: LOADING }, REPORT_2)).toBe(false);
      expect(reportNowLoading(evidenceWith(NOW_POSTED), REPORT_1)).toBe(false);
      expect(reportNowLoading({ ...evidenceWith(NOW_POSTED), now: { kind: 'error', code: 'error' } }, REPORT_1)).toBe(false);
    });

    it('gone: one sentence for each kind; a publisher gone or not readable says the same as own_record (trap 24)', () => {
      const line = (target: DecisionTarget, l: ReviewLists) => {
        const out = recheckOutcome(opened(target), l, false);
        return out.kind === 'gone' ? out.line.key : null;
      };
      expect(line(VERIFY, lists({ publishers: { ...PUBLISHERS, unverified: [] } }))).toBe('connect.cloud.review.problem.not_available');
      expect(line(VERIFY, lists({ publishers: { ...PUBLISHERS, unverified: [], verified: [waitingPublisher({ status: 'verified' })] } }))).toBe(
        'connect.cloud.review.problem.publisher_changed',
      );
      expect(line(APPROVE, lists({ quests: { ...QUESTS, inReview: [] } }))).toBe('connect.cloud.review.problem.quest_moved');
      expect(line(UPHOLD, lists({ reports: [] }))).toBe('connect.cloud.review.problem.report_handled');
      expect(line(UNLOCK, lists({ locked: [] }))).toBe('connect.cloud.review.problem.already_unlocked');
    });
  });

  it('which notes are required (same as the database, connect_0004 second round): reports, unlocking and reinstating; the other publisher and quest notes are optional', () => {
    expect([VERIFY, SUSPEND, UNVERIFY, APPROVE, REJECT, REMOVE, UPHOLD, { ...UPHOLD, decision: 'dismiss' as const }, UNLOCK].map(noteRequired)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
    expect(noteRequired({ ...VERIFY, decision: 'reinstate' })).toBe(true);
  });

  it('which decisions need a reason (connect_0004): unverify, suspend, reject, remove; only the reviewer reasons are offered', () => {
    const REINSTATE: DecisionTarget = { ...SUSPEND, section: 'lookup', id: PUB_C, decision: 'reinstate' };
    expect([VERIFY, SUSPEND, UNVERIFY, REINSTATE, APPROVE, REJECT, REMOVE, UPHOLD, UNLOCK].map(reasonRequired)).toEqual([
      false,
      true,
      true,
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    const values = (t: DecisionTarget) => reasonOptions(t).map((o) => o.value);
    expect(values(SUSPEND)).toEqual([...CONNECT_PUBLISHER_REASONS.reviewer]);
    expect(values(UNVERIFY)).toEqual([...CONNECT_PUBLISHER_REASONS.reviewer]);
    expect(values(REJECT)).toEqual([...CONNECT_QUEST_REASONS.reviewer]);
    // 第二轮：deadline_passed 只用于拒绝，移除的下拉里没有。
    expect(values(REJECT)).toContain('deadline_passed');
    expect(values(REMOVE)).toEqual(CONNECT_QUEST_REASONS.reviewer.filter((r) => r !== 'deadline_passed'));
    expect(reasonOptions(REJECT).at(-1)).toEqual({ value: 'deadline_passed', label: 'connect.cloud.review.reason.quest.deadline_passed' });
    for (const t of [VERIFY, REINSTATE, APPROVE, UPHOLD, UNLOCK]) expect(reasonOptions(t), decisionName(t)).toEqual([]);
    // Automatic reasons are never offered.
    for (const t of [SUSPEND, REJECT]) {
      for (const auto of [...CONNECT_PUBLISHER_REASONS.automatic, ...CONNECT_QUEST_REASONS.automatic]) expect(values(t)).not.toContain(auto);
    }
    expect(reasonOptions(SUSPEND)[0]).toEqual({ value: 'identity_not_confirmed', label: 'connect.cloud.review.reason.publisher.identity_not_confirmed' });
    expect(reasonOptions(REJECT)[1]).toEqual({ value: 'fee_or_upfront_payment', label: 'connect.cloud.review.reason.quest.fee_or_upfront_payment' });
  });

  it('every stored publisher reason, every reason a reviewer can choose for a quest, and an unknown one, has a sentence', () => {
    expect(Object.keys(PUBLISHER_REASON_KEYS).sort()).toEqual([...PUBLISHER_REASONS, 'unknown'].sort());
    // L9: a quest's stored reason is never on this page (only quests in review or posted are shown, and their reason is
    // always empty); quest reasons appear only in the list and in the review log, where only the reviewer ones are written.
    expect(Object.keys(QUEST_REASON_KEYS).sort()).toEqual([...CONNECT_QUEST_REASONS.reviewer, 'unknown'].sort());
    expect(QUEST_REASONS.filter((r) => !(CONNECT_QUEST_REASONS.reviewer as readonly string[]).includes(r))).toEqual(['upheld_report']);
    expect(PUBLISHER_REASON_KEYS.unknown).toBe('connect.cloud.review.reason.unknown');
    expect(QUEST_REASON_KEYS.unknown).toBe('connect.cloud.review.reason.unknown');
  });

  it('the reason sent: the chosen one for decisions that need one (nothing chosen = null), always null for the others', () => {
    expect(publisherReasonToSend('suspend', 'rules_broken')).toBe('rules_broken');
    expect(publisherReasonToSend('unverify', 'website_mismatch')).toBe('website_mismatch');
    expect(publisherReasonToSend('suspend', '')).toBeNull();
    expect(publisherReasonToSend('suspend', 'upheld_reports')).toBeNull();
    expect(publisherReasonToSend('suspend', 'duplicate')).toBeNull();
    expect(publisherReasonToSend('verify', 'rules_broken')).toBeNull();
    expect(publisherReasonToSend('reinstate', 'rules_broken')).toBeNull();
    expect(questReasonToSend('reject', 'duplicate')).toBe('duplicate');
    expect(questReasonToSend('remove', 'unsafe_or_inappropriate')).toBe('unsafe_or_inappropriate');
    expect(questReasonToSend('reject', '')).toBeNull();
    expect(questReasonToSend('remove', 'upheld_report')).toBeNull();
    expect(questReasonToSend('approve', 'duplicate')).toBeNull();
    // 第二轮：deadline_passed 只用于拒绝；移除时留在状态里的这一项不发（发送之前的检查说 reason_required）。
    expect(questReasonToSend('reject', 'deadline_passed')).toBe('deadline_passed');
    expect(questReasonToSend('remove', 'deadline_passed')).toBeNull();
  });

  it('approve is blocked once the deadline has passed (connect_0004); reject and posted quests are not', () => {
    const late = reviewQuest({ deadline: '2026-12-06' });
    expect(approveBlockedLine(late, TODAY)).toEqual({ key: 'connect.cloud.review.quest.deadline_passed', values: { deadline: '2026-12-06' } });
    expect(approveBlockedLine(reviewQuest({ deadline: TODAY }), TODAY)).toBeNull();
    expect(approveBlockedLine(late, null)).toBeNull();
    expect(approveBlockedLine({ ...late, status: 'published' }, TODAY)).toBeNull();
    expect(approveBlockedLine({ ...late, deadline: null }, TODAY)).toBeNull();
    const l = lists({ quests: { ...QUESTS, inReview: [late] } });
    expect(decisionBlocked(APPROVE, l, TODAY)).toBe(true);
    expect(decisionBlocked(REJECT, l, TODAY)).toBe(false);
    expect(decisionBlocked(APPROVE, lists(), TODAY)).toBe(false);
    expect(decisionBlocked(APPROVE, l, null)).toBe(false);
    expect(decisionBlocked(VERIFY, l, TODAY)).toBe(false);
  });

  it('noteToSend: only spaces is no note (like SQL btrim); otherwise exactly as written', () => {
    expect(noteToSend('')).toBeNull();
    expect(noteToSend('   ')).toBeNull();
    expect(noteToSend('  ok ')).toBe('  ok ');
    expect(noteToSend('\n')).toBe('\n');
  });

  describe('decisionRefusal: the same checks as the database, before sending', () => {
    const me = REVIEWER;
    it('publishers: unverify and suspend need a reviewer reason (connect_0004); the note is optional', () => {
      expect(decisionRefusal(opened(VERIFY), me, lists(), TODAY)).toBeNull();
      expect(decisionRefusal(opened(SUSPEND), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(SUSPEND, lists(), { note: 'Fake organization.' }), me, lists(), TODAY)).toBe('reason_required');
      // An automatic reason, or one from the quest list, cannot be chosen.
      expect(decisionRefusal(opened(SUSPEND, lists(), { reason: 'upheld_reports' }), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(SUSPEND, lists(), { reason: 'duplicate' }), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(SUSPEND, lists(), { reason: 'rules_broken' }), me, lists(), TODAY)).toBeNull();
      expect(decisionRefusal(opened(SUSPEND, lists(), { reason: 'rules_broken', note: 'x'.repeat(1001) }), me, lists(), TODAY)).toBe('invalid_input');
      expect(decisionRefusal(opened(UNVERIFY), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(UNVERIFY, lists(), { reason: 'website_mismatch' }), me, lists(), TODAY)).toBeNull();
      // A reason left in the state for verify is never sent: not refused.
      expect(decisionRefusal(opened(VERIFY, lists(), { reason: 'rules_broken' }), me, lists(), TODAY)).toBeNull();
      // The seen value no longer matches the row on the page: stale (read again).
      expect(decisionRefusal(opened(VERIFY, lists(), { seen: '2026-12-01T10:00:00+00:00' }), me, lists(), TODAY)).toBe('stale');
      expect(decisionRefusal(opened(VERIFY), me, lists({ publishers: { ...PUBLISHERS, unverified: [] } }), TODAY)).toBe('not_found');
      expect(decisionRefusal(opened(VERIFY), { ...me, reviewer: false }, lists(), TODAY)).toBe('not_reviewer');
    });

    it('quests: approve needs a verified publisher and a deadline not passed; reject and remove need a reviewer reason', () => {
      expect(decisionRefusal(opened(APPROVE), me, lists(), TODAY)).toBeNull();
      const suspended = lists({ quests: { ...QUESTS, inReview: [reviewQuest({ publisher: { display_name: 'H', kind: 'research_group', status: 'suspended' } })] } });
      expect(decisionRefusal(opened(APPROVE, suspended), me, suspended, TODAY)).toBe('not_verified');
      expect(decisionRefusal(opened(REJECT), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(REJECT, lists(), { note: 'Asks for a deposit.' }), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(REJECT, lists(), { reason: 'fee_or_upfront_payment' }), me, lists(), TODAY)).toBeNull();
      expect(decisionRefusal(opened(REJECT, lists(), { reason: 'upheld_report' }), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(REMOVE), me, lists(), TODAY)).toBe('reason_required');
      expect(decisionRefusal(opened(REMOVE, lists(), { reason: 'duplicate' }), me, lists(), TODAY)).toBeNull();
      expect(decisionRefusal(opened(APPROVE, lists(), { seen: null }), me, lists(), TODAY)).toBe('stale');
      // connect_0004 (was trap 11): approving a quest whose deadline has passed is refused, as the database does.
      const late = lists({ quests: { ...QUESTS, inReview: [reviewQuest({ deadline: '2026-12-06' })] } });
      expect(decisionRefusal(opened(APPROVE, late), me, late, TODAY)).toBe('deadline_passed');
      expect(decisionRefusal(opened(APPROVE, late), me, late, '2026-12-06')).toBeNull();
      // Rejecting does not look at the deadline.
      expect(decisionRefusal(opened(REJECT, late, { reason: 'missing_information' }), me, late, TODAY)).toBeNull();
      // A publisher that is not verified is said first (same order as the database).
      const both = lists({
        quests: { ...QUESTS, inReview: [reviewQuest({ deadline: '2026-12-06', publisher: { display_name: 'H', kind: 'research_group', status: 'unverified' } })] },
      });
      expect(decisionRefusal(opened(APPROVE, both), me, both, TODAY)).toBe('not_verified');
    });

    it('reports: not your own; a note is required', () => {
      expect(decisionRefusal(opened(UPHOLD), me, lists(), TODAY)).toBe('note_required');
      expect(decisionRefusal(opened(UPHOLD, lists(), { note: 'Confirmed.' }), me, lists(), TODAY)).toBeNull();
      const own = lists({ reports: [report({ reporter_id: ME })] });
      expect(decisionRefusal(opened(UPHOLD, own, { note: 'x' }), me, own, TODAY)).toBe('own_record');
      expect(decisionRefusal(opened(UPHOLD, lists(), { note: 'x' }), me, lists({ reports: [] }), TODAY)).toBe('not_found');
      expect(decisionRefusal(opened(UPHOLD, lists(), { note: 'y'.repeat(1001) }), me, lists(), TODAY)).toBe('invalid_input');
    });

    it('unlock: a note is required', () => {
      expect(decisionRefusal(opened(UNLOCK), me, lists(), TODAY)).toBe('note_required');
      expect(decisionRefusal(opened(UNLOCK, lists(), { note: 'Card fixed.' }), me, lists(), TODAY)).toBeNull();
      expect(decisionRefusal(opened(UNLOCK, lists(), { note: 'Card fixed.' }), { ...me, reviewer: false }, lists(), TODAY)).toBe('not_reviewer');
    });
  });

  it('refusalLine: trap 24 (own_record = not_found), already unlocked, notes, not verified, the rest from the common sentences', () => {
    expect(refusalLine('own_record', UPHOLD)).toEqual(refusalLine('not_found', UPHOLD));
    expect(refusalLine('own_record', VERIFY).key).toBe('connect.cloud.review.problem.not_available');
    // B8: unlocking a card that no longer exists says so (and the container removes it from the list).
    expect(refusalLine('not_found', UNLOCK).key).toBe('connect.cloud.review.problem.card_gone');
    expect(refusalLine('own_record', UNLOCK).key).toBe('connect.cloud.review.problem.not_available');
    expect(english('connect.cloud.review.problem.card_gone')).toBe('This card no longer exists.');
    expect(cardGone('not_found', UNLOCK)).toBe(true);
    expect(cardGone('not_found', UPHOLD)).toBe(false);
    expect(cardGone('bad_transition', UNLOCK)).toBe(false);
    expect(refusalLine('bad_transition', UNLOCK).key).toBe('connect.cloud.review.problem.already_unlocked');
    expect(refusalLine('bad_transition', UPHOLD).key).toBe('connect.cloud.review.problem.changed_state');
    expect(refusalLine('note_required', REJECT).key).toBe('connect.cloud.review.note.required');
    expect(refusalLine('invalid_input', REJECT)).toEqual({ key: 'connect.cloud.review.note.too_long', values: { max: 1000 } });
    expect(refusalLine('not_verified', APPROVE).key).toBe('connect.cloud.review.problem.not_verified');
    expect(refusalLine('error', APPROVE).key).toBe('connect.cloud.error.error_write');
    expect(refusalLine('bad_response', APPROVE).key).toBe('connect.cloud.error.bad_response_write');
    expect(refusalLine('not_reviewer', APPROVE).key).toBe('connect.cloud.error.not_reviewer');
    expect(refusalLine('adults_only', VERIFY).key).toBe('connect.cloud.error.adults_only');
    // connect_0004: no reason chosen, and approving after the deadline, use the common sentences.
    expect(refusalLine('reason_required', REJECT).key).toBe('connect.cloud.error.reason_required');
    expect(refusalLine('deadline_passed', APPROVE).key).toBe('connect.cloud.error.deadline_passed');
    expect(closesDecision('reason_required')).toBe(false);
    // A passed deadline closes the panel (the card then shows Approve disabled, with why).
    expect(closesDecision('deadline_passed')).toBe(true);
    expect(['own_record', 'not_found', 'bad_transition'].every((c) => closesDecision(c as 'own_record'))).toBe(true);
    expect(closesDecision('stale')).toBe(false);
    expect(closesDecision('error')).toBe(false);
  });

  it('problemField (L1): which control a panel problem is about; other problems are about none', () => {
    expect(problemField(refusalLine('reason_required', REJECT))).toBe('reason');
    expect(problemField(refusalLine('note_required', UPHOLD))).toBe('note');
    expect(problemField(refusalLine('invalid_input', UPHOLD))).toBe('note');
    for (const code of ['error', 'bad_response', 'not_verified', 'not_reviewer', 'deadline_passed'] as const) {
      expect(problemField(refusalLine(code, APPROVE)), code).toBeNull();
    }
    expect(problemField(null)).toBeNull();
  });

  describe('logNoteParts (M5): the reason the database puts in front of the note', () => {
    const row = (action: ReviewLogRow['action'], note: string | null) => ({ action, note });
    it('the four decisions with a reason: the reason in words, the rest is the note ("No note" when only the reason was stored)', () => {
      expect(logNoteParts(row('suspend_publisher', '[rules_broken] Fake site'))).toEqual({
        reason: 'connect.cloud.review.reason.publisher.rules_broken',
        note: 'Fake site',
      });
      expect(logNoteParts(row('unverify_publisher', '[website_mismatch]'))).toEqual({
        reason: 'connect.cloud.review.reason.publisher.website_mismatch',
        note: null,
      });
      expect(logNoteParts(row('reject_quest', '[duplicate]'))).toEqual({ reason: 'connect.cloud.review.reason.quest.duplicate', note: null });
      expect(logNoteParts(row('remove_quest', '[unsafe_or_inappropriate] Line one\n[two]'))).toEqual({
        reason: 'connect.cloud.review.reason.quest.unsafe_or_inappropriate',
        note: 'Line one\n[two]',
      });
      // A publisher reason on a quest decision (and the reverse), "unknown" itself, or a code this page does not know:
      // the neutral sentence.
      for (const r of [row('reject_quest', '[rules_broken] x'), row('suspend_publisher', '[duplicate]'), row('remove_quest', '[some_new_code] x'), row('suspend_publisher', '[unknown]')]) {
        expect(logNoteParts(r).reason, r.note ?? '').toBe('connect.cloud.review.reason.unknown');
      }
      expect(logNoteParts(row('remove_quest', '[some_new_code] x')).note).toBe('x');
    });

    it('anything else is the note as it is: no prefix, other actions (even when they start with "["), no note', () => {
      expect(logNoteParts(row('remove_quest', 'Removed after an upheld report.'))).toEqual({ reason: null, note: 'Removed after an upheld report.' });
      expect(logNoteParts(row('suspend_publisher', null))).toEqual({ reason: null, note: null });
      expect(logNoteParts(row('reject_quest', '[Duplicate] x'))).toEqual({ reason: null, note: '[Duplicate] x' });
      expect(logNoteParts(row('reject_quest', '[duplicate]x'))).toEqual({ reason: null, note: '[duplicate]x' });
      for (const action of ['verify_publisher', 'approve_quest', 'uphold_report', 'dismiss_report', 'lock_talent', 'unlock_talent', 'auto_suspend_publisher'] as const) {
        expect(logNoteParts(row(action, '[duplicate] text')), action).toEqual({ reason: null, note: '[duplicate] text' });
      }
    });
  });

  it('questions and results name publishers and quests (isolated), never reports or cards', () => {
    expect(questionLine(VERIFY, 'Riverside Robotics Club')).toEqual({ key: 'connect.cloud.review.question.verify', values: { name: '⁨Riverside Robotics Club⁩' } });
    expect(doneLine(REMOVE, 'Weekend coding mentor')).toEqual({ key: 'connect.cloud.review.done.remove', values: { name: '⁨Weekend coding mentor⁩' } });
    expect(questionLine(UPHOLD, 'ignored')).toEqual({ key: 'connect.cloud.review.question.uphold', values: {} });
    expect(doneLine(UNLOCK, null)).toEqual({ key: 'connect.cloud.review.done.unlock', values: {} });
    expect(noteHintLine()).toEqual({ key: 'connect.cloud.review.note.hint', values: { max: 1000 } });
  });

  it('firstNewItemId: the first item a "Show more" adds, or null', () => {
    const d = readyData({ publishers: { kind: 'ready', value: { unverified: manyPublishers(25), verified: manyPublishers(3, { status: 'verified' }), suspended: [] } } });
    const locked = [lockedHandle(), lockedHandle({ shareHandle: HANDLE_1 })];
    const l: ReviewLists = {
      publishers: valueOf(d.publishers),
      quests: QUESTS,
      reports: [report(), publisherReport()],
      locked,
      lookup: { status: 'verified', query: '' },
      keys: keysOf(d.publishers, { kind: 'ready', value: locked }),
      evidence: null,
    };
    // Keys: the 25 waiting publishers 1..25 (the 3 verified ones are the same accounts), the two cards 26 and 27.
    expect(firstNewItemId('waiting', l, null, 20)).toBe('review-waiting-21');
    expect(firstNewItemId('waiting', l, null, 25)).toBeNull();
    expect(firstNewItemId('lookup', l, null, 2)).toBe('review-lookup-3');
    expect(firstNewItemId('lookup', l, null, 3)).toBeNull();
    expect(firstNewItemId('in_review', l, null, 0)).toBe(`quest-${QUEST_1}`);
    expect(firstNewItemId('published', l, null, 1)).toBeNull();
    expect(firstNewItemId('reports', l, null, 1)).toBe(`report-${REPORT_2}`);
    expect(firstNewItemId('locked', l, null, 1)).toBe('review-locked-27');
    expect(firstNewItemId('log', l, [logRow(), logRow({ id: 7 })], 1)).toBe('review-log-7');
    expect(firstNewItemId('log', l, null, 0)).toBeNull();
    expect(firstNewItemId('waiting', { ...l, publishers: null }, null, 0)).toBeNull();
  });
});

/**
 * 审核页面的容器（./review-page）的行为测试（审核 B 的 B4）：通过 ./container-harness 调用真的容器和真的
 * lib/connect/cloud/client（fakeSupabase 记下每个请求，按这里的「数据库」回答），执行打开、确认、取消这些处理函数。
 * - 打开决定先重读这一行；面板里的「看到的那一版」就是重读到的字符串，原样发给数据库（不重读、或忽略重读到的行都会失败）。
 * - 数据库说 stale，或页面上的列表比面板新：先重读、说「变了」，这一次不发送。
 * - 举报：「Now」按 id 读（B5）；打开和确认之间「Now」变了 → 说「变了」，这一次不发送（B9）。
 * - 解锁时卡片不存在了：从列表里拿掉，说「这张卡片已经不存在」（B8）。
 * - 焦点的 id 按行的号，重读之后行的位置变了也不变（B10）；读不懂的行不让列表读不了（B1）。
 * - connect_0004：要原因的四个决定没选原因时什么都不发，数据库说 reason_required 时留在面板里、原因留着；
 *   今天在打开、重读、发送之前重新取（过了 UTC 午夜也按今天判断）；数据库说 deadline_passed 时关掉面板、重读任务。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewLogRow, ReviewQuestRow } from '@/lib/connect/cloud/client';
import { fakeSupabase, type Answer, type QueryCall } from '@/lib/connect/cloud/client-fixtures';
import { ME, REVIEWER } from '../fixtures';
import { answerFrom, newRuntime, renderPage, settle, type Runtime, type TableDb } from './container-harness';
import {
  cardReport,
  HANDLE_1,
  HANDLE_2,
  logRow,
  postedQuest,
  PUB_A,
  PUB_B,
  PUB_C,
  QUEST_1,
  QUEST_2,
  report,
  REPORT_1,
  REPORT_3,
  reviewQuest,
  suspendedPublisher,
  talentCard,
  verifiedPublisher,
  waitingPublisher,
} from './fixtures';
import {
  approveBlockedLine,
  decisionBlockedId,
  decisionButtonId,
  decisionChangedId,
  decisionProblemId,
  noticeId,
  publisherAnchor,
  questAnchor,
  valueOf,
  type DecisionTarget,
  type ReviewActions,
  type ReviewData,
} from './present';

const h = vi.hoisted(() => ({
  rt: null as unknown as import('./container-harness').Runtime,
  sb: null as unknown,
  identity: null as unknown,
  /** What cloudToday() answers (a test moves it past UTC midnight). */
  today: '2026-12-07',
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('./container-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/app/connect/cloud/use-identity', () => ({ useIdentity: () => ({ identity: h.identity, retry: () => {}, refresh: () => {} }) }));
// The containers take the client ./use-identity already loaded (../supabase-client; see its comment).
vi.mock('@/app/connect/cloud/supabase-client', () => ({ getSupabase: () => h.sb, loadSupabase: async () => h.sb }));
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('@/app/connect/cloud/today', () => ({ cloudToday: () => h.today }));

const { default: ReviewPage } = await import('./review-page');

const T1 = '2026-12-01T10:00:00.123456+00:00';
const T2 = '2026-12-06T09:00:00.000001+00:00';
const VERIFY: DecisionTarget = { kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'verify' };
const APPROVE: DecisionTarget = { kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'approve' };
const UPHOLD: DecisionTarget = { kind: 'report', id: REPORT_1, decision: 'uphold' };
const UNLOCK: DecisionTarget = { kind: 'unlock', id: HANDLE_2 };
const LOCK_ENTRY: ReviewLogRow = logRow({ id: 9, action: 'lock_talent', target_kind: 'talent', target_id: HANDLE_2, created_at: '2026-12-04T15:20:00+00:00' });

/** 数据库里的任务没有 publisher（client 另读发布者）。 */
const questRow = (q: ReviewQuestRow): Record<string, unknown> => {
  const row: Record<string, unknown> = { ...q };
  delete row.publisher;
  return row;
};

type Props = { data: ReviewData; actions: ReviewActions };

let rt: Runtime;
let calls: QueryCall[];
let tables: TableDb['tables'];
/** 下一次调用这个函数时回答的错误（connect:<code>），每个用一次。 */
let failNext: Record<string, string[]>;
/** Who the browser client is signed in as (read on every getSession; a test changes it to switch accounts, R2-1). */
let session: { session: string | null };
/** How many times the browser client's session was read (accountChanged reads it just before a decision is sent). */
let sessionReads: () => number;
/** A call to this rpc or table waits for this before it is answered. */
let gates: Record<string, Promise<void>>;
const SOMEONE_ELSE = '00000000-0000-4000-8000-0000000000e9';

/** The rpc or table read waits until the returned function is called. */
function hold(name: string): () => void {
  let release = () => {};
  gates[name] = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    delete gates[name];
    release();
  };
}

const render = (): Props => renderPage<Props>(rt, ReviewPage);
/** 计时器和 promise 走完，再渲染（状态改了之后）；两轮，读之后的再读也走完。 */
async function settled(): Promise<Props> {
  await settle(rt);
  render();
  await settle(rt);
  return render();
}
const load = async (): Promise<Props> => {
  render();
  return settled();
};
/** 发给数据库的写（不算读证据的 connect_report_snapshot）。 */
const writes = () => calls.filter((c) => c.kind === 'rpc' && c.target !== 'connect_report_snapshot');
const reads = (table: string) => calls.filter((c) => c.kind === 'select' && c.target === table);

beforeEach(() => {
  rt = newRuntime();
  h.rt = rt;
  h.identity = { kind: 'ready', identity: REVIEWER };
  h.today = '2026-12-07';
  failNext = {};
  tables = {
    connect_publishers: [waitingPublisher(), verifiedPublisher(), suspendedPublisher()],
    connect_quests: [questRow(reviewQuest()), questRow(postedQuest())],
    connect_reports: [report()],
    connect_review_log: [LOCK_ENTRY],
    connect_talent_cards: [],
  };
  const db: TableDb = {
    tables,
    rpc: (name): Answer => {
      const code = failNext[name]?.shift();
      if (code !== undefined) return { data: null, error: { message: `connect:${code}` } };
      return { data: null, error: null };
    },
  };
  session = { session: ME };
  gates = {};
  const answer = answerFrom(db);
  const fake = fakeSupabase(async (call) => {
    const gate = gates[call.target];
    if (gate !== undefined) await gate;
    return answer(call);
  }, session);
  h.sb = fake.sb;
  calls = fake.calls;
  sessionReads = fake.sessionReads;
  vi.stubGlobal('window', {
    setTimeout: (fn: () => void) => rt.timers.push(fn),
    clearTimeout: () => {},
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a decision is made on the row just read again, and sends exactly what was read (B4, trap 1)', () => {
  it('the row changed after the list was read: the panel shows the re-read row, says it changed, and sends its updated_at as is', async () => {
    let p = await load();
    expect(valueOf(p.data.publishers)?.unverified.map((x) => x.updated_at)).toEqual([T1]);
    tables.connect_publishers[0] = waitingPublisher({ updated_at: T2, description: 'Changed after the list was read.' });
    const before = reads('connect_publishers').length;

    p.actions.ask(VERIFY);
    p = render();
    expect(p.data.decision).toMatchObject({ phase: 'checking', seen: null });
    // Too early: nothing can be confirmed while the row is read again.
    p.actions.decide();

    p = await settled();
    expect(reads('connect_publishers').length).toBeGreaterThan(before);
    expect(p.data.decision).toMatchObject({ phase: 'ready', seen: T2, changed: true });
    expect(valueOf(p.data.publishers)?.unverified[0].description).toBe('Changed after the list was read.');
    expect(p.data.focus?.id).toBe(decisionChangedId(p.data.decision!.anchor));
    expect(writes()).toEqual([]);

    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.target, c.args])).toEqual([
      ['connect_review_publisher', { p_account: PUB_A, p_decision: 'verify', p_reason: null, p_note: null, p_seen_updated_at: T2 }],
    ]);
  });

  it('nothing changed: not "changed", and the seen value sent is the one shown', async () => {
    let p = await load();
    p.actions.ask(VERIFY);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready', seen: T1, changed: false });
    p.actions.decide();
    p = await settled();
    expect(writes().map((c) => c.args?.p_seen_updated_at)).toEqual([T1]);
    expect(p.data.decision).toBeNull();
    expect(p.data.notice?.tone).toBe('done');
  });

  it('a quest sent for review again: approve sends the re-read submitted_at as is', async () => {
    let p = await load();
    tables.connect_quests[0] = questRow(reviewQuest({ submitted_at: T2, updated_at: T2, title: 'Summer water-quality survey (edited)' }));
    p.actions.ask(APPROVE);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready', seen: T2, changed: true });
    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.target, c.args])).toEqual([
      ['connect_review_quest', { p_quest: QUEST_1, p_decision: 'approve', p_reason: null, p_note: null, p_seen_submitted_at: T2 }],
    ]);
  });

  it('the database says stale: read again, say it changed, send nothing more until the reviewer confirms again', async () => {
    let p = await load();
    p.actions.ask(VERIFY);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready', seen: T1, changed: false });
    tables.connect_publishers[0] = waitingPublisher({ updated_at: T2 });
    failNext.connect_review_publisher = ['stale'];

    p.actions.decide();
    p = await settled();
    expect(writes()).toHaveLength(1);
    expect(p.data.decision).toMatchObject({ phase: 'ready', seen: T2, changed: true });

    p.actions.decide();
    await settled();
    expect(writes().map((c) => c.args?.p_seen_updated_at)).toEqual([T1, T2]);
  });

  it('the list on the page is newer than the panel: read the row again instead of sending (stale before sending)', async () => {
    let p = await load();
    p.actions.ask(VERIFY);
    p = await settled();
    expect(p.data.decision?.seen).toBe(T1);
    tables.connect_publishers[0] = waitingPublisher({ updated_at: T2 });
    p.actions.reload('publishers');
    p = await settled();
    expect(valueOf(p.data.publishers)?.unverified[0].updated_at).toBe(T2);
    expect(p.data.decision?.seen).toBe(T1);

    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.data.decision).toMatchObject({ phase: 'ready', seen: T2, changed: true });
  });

  it('the row is gone when read again: the panel closes with one sentence, nothing is sent', async () => {
    let p = await load();
    tables.connect_publishers.splice(0, 1);
    p.actions.ask(VERIFY);
    p = await settled();
    expect(p.data.decision).toBeNull();
    expect(p.data.notice).toEqual({ section: 'waiting', tone: 'problem', line: { key: 'connect.cloud.review.problem.not_available', values: {} } });
    p.actions.decide();
    await settled();
    expect(writes()).toEqual([]);
  });
});

describe('connect_0004: reject, remove, unverify and suspend need a reason chosen from the list', () => {
  const REJECT: DecisionTarget = { kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'reject' };
  const REMOVE: DecisionTarget = { kind: 'quest', section: 'published', id: QUEST_2, decision: 'remove' };
  const SUSPEND: DecisionTarget = { kind: 'publisher', section: 'waiting', id: PUB_A, decision: 'suspend' };
  const UNVERIFY: DecisionTarget = { kind: 'publisher', section: 'lookup', id: PUB_B, decision: 'unverify' };
  const CASES: [DecisionTarget, string, string, string][] = [
    [REJECT, 'reject', 'connect_review_quest', 'duplicate'],
    [REMOVE, 'remove', 'connect_review_quest', 'unsafe_or_inappropriate'],
    [SUSPEND, 'suspend', 'connect_review_publisher', 'rules_broken'],
    [UNVERIFY, 'unverify', 'connect_review_publisher', 'website_mismatch'],
  ];

  for (const [target, decision, rpc, chosen] of CASES) {
    it(`${target.kind} ${decision}: no reason chosen, the panel says so and nothing is sent (the session is not even read); with a reason it is sent`, async () => {
      let p = await load();
      p.actions.ask(target);
      p = await settled();
      expect(p.data.decision).toMatchObject({ phase: 'ready', reason: '' });
      p.actions.note('Checked twice.');
      p = render();
      const sessions = sessionReads();

      p.actions.decide();
      p = await settled();
      expect(writes()).toEqual([]);
      expect(sessionReads()).toBe(sessions);
      expect(p.data.decision).toMatchObject({ phase: 'ready', note: 'Checked twice.', problem: { key: 'connect.cloud.error.reason_required' } });
      expect(p.data.focus?.id).toBe(decisionProblemId(p.data.decision!.anchor));

      // A reason that only the system records (not on the reviewer's list) is not accepted either.
      p.actions.reason(target.kind === 'quest' ? 'upheld_report' : 'upheld_reports');
      p = render();
      p.actions.decide();
      p = await settled();
      expect(writes()).toEqual([]);
      expect(sessionReads()).toBe(sessions);

      p.actions.reason(chosen);
      p = render();
      p.actions.decide();
      p = await settled();
      expect(writes().map((c) => [c.target, c.args?.p_decision, c.args?.p_reason, c.args?.p_note])).toEqual([
        [rpc, decision, chosen, 'Checked twice.'],
      ]);
      expect(p.data.decision).toBeNull();
      expect(p.data.notice?.tone).toBe('done');
    });
  }

  it('verify, approve and reinstate send no reason, even with one left in the state', async () => {
    let p = await load();
    p.actions.ask(APPROVE);
    p = await settled();
    p.actions.reason('duplicate');
    p = render();
    p.actions.decide();
    p = await settled();
    p.actions.ask(VERIFY);
    p = await settled();
    p.actions.reason('rules_broken');
    p = render();
    p.actions.decide();
    p = await settled();
    p.actions.lookupStatus('suspended');
    p = render();
    p.actions.ask({ kind: 'publisher', section: 'lookup', id: PUB_C, decision: 'reinstate' });
    p = await settled();
    p.actions.reason('rules_broken');
    // 第二轮：恢复的说明必须写。
    p.actions.note('Appeal accepted.');
    p = render();
    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.args?.p_decision, c.args?.p_reason])).toEqual([
      ['approve', null],
      ['verify', null],
      ['reinstate', null],
    ]);
  });

  it('second round: reinstate without a note sends nothing and the panel asks for a note; with one it is sent', async () => {
    let p = await load();
    p.actions.lookupStatus('suspended');
    p = render();
    p.actions.ask({ kind: 'publisher', section: 'lookup', id: PUB_C, decision: 'reinstate' });
    p = await settled();
    const sessions = sessionReads();
    p.actions.note('   ');
    p = render();
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(sessionReads()).toBe(sessions);
    expect(p.data.decision).toMatchObject({ phase: 'ready', problem: { key: 'connect.cloud.review.note.required' } });
    p.actions.note('Appeal accepted.');
    p = render();
    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.target, c.args?.p_decision, c.args?.p_reason, c.args?.p_note])).toEqual([
      ['connect_review_publisher', 'reinstate', null, 'Appeal accepted.'],
    ]);
  });

  it('second round: deadline_passed can be chosen to reject, not to remove (nothing is sent)', async () => {
    let p = await load();
    p.actions.ask(REMOVE);
    p = await settled();
    p.actions.reason('deadline_passed');
    p = render();
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.data.decision).toMatchObject({ phase: 'ready', problem: { key: 'connect.cloud.error.reason_required' } });
    p.actions.cancel();
    p = render();
    p.actions.ask(REJECT);
    p = await settled();
    p.actions.reason('deadline_passed');
    p = render();
    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.target, c.args?.p_decision, c.args?.p_reason])).toEqual([['connect_review_quest', 'reject', 'deadline_passed']]);
  });

  it('L1: choosing a reason clears "Choose a reason"; typing a note does not; a note problem is cleared by typing, not by a reason', async () => {
    let p = await load();
    p.actions.ask(REJECT);
    p = await settled();
    p.actions.decide();
    p = await settled();
    expect(p.data.decision?.problem?.key).toBe('connect.cloud.error.reason_required');
    p.actions.note('Same as another quest.');
    p = render();
    expect(p.data.decision?.problem?.key).toBe('connect.cloud.error.reason_required');
    p.actions.reason('duplicate');
    p = render();
    expect(p.data.decision).toMatchObject({ reason: 'duplicate', note: 'Same as another quest.', problem: null });

    p.actions.cancel();
    p = render();
    p.actions.ask(UPHOLD);
    p = await settled();
    p.actions.decide();
    p = await settled();
    expect(p.data.decision?.problem?.key).toBe('connect.cloud.review.note.required');
    p.actions.reason('duplicate');
    p = render();
    expect(p.data.decision?.problem?.key).toBe('connect.cloud.review.note.required');
    p.actions.note('Confirmed.');
    p = render();
    expect(p.data.decision?.problem).toBeNull();
    expect(writes()).toEqual([]);
  });

  it('the database says reason_required (after a stale re-read): the problem stays in the panel and the chosen reason is kept', async () => {
    let p = await load();
    p.actions.ask(REJECT);
    p = await settled();
    p.actions.reason('missing_information');
    p = render();
    failNext.connect_review_quest = ['stale', 'reason_required'];
    p.actions.decide();
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready', changed: true, reason: 'missing_information' });
    p.actions.decide();
    p = await settled();
    expect(p.data.decision).toMatchObject({ reason: 'missing_information', problem: { key: 'connect.cloud.error.reason_required' } });
    expect(p.data.focus?.id).toBe(decisionProblemId(p.data.decision!.anchor));
    expect(writes().map((c) => [c.target, c.args?.p_reason])).toEqual([
      ['connect_review_quest', 'missing_information'],
      ['connect_review_quest', 'missing_information'],
    ]);
  });

  it('the chosen reason does not carry over to another row or to a panel opened again', async () => {
    let p = await load();
    p.actions.ask(REJECT);
    p = await settled();
    p.actions.reason('duplicate');
    p = render();
    p.actions.ask(REMOVE);
    p = await settled();
    expect(p.data.decision).toMatchObject({ target: REMOVE, reason: '' });
    p.actions.ask(REJECT);
    p = await settled();
    p.actions.reason('duplicate');
    p = render();
    p.actions.cancel();
    p = render();
    p.actions.ask(REJECT);
    p = await settled();
    expect(p.data.decision).toMatchObject({ target: REJECT, reason: '' });
  });
});

describe('connect_0004: a quest in review whose deadline has passed cannot be approved', () => {
  const REJECT: DecisionTarget = { kind: 'quest', section: 'in_review', id: QUEST_1, decision: 'reject' };

  it('Approve does not open (nothing read again, nothing sent); Reject still opens', async () => {
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-06' }));
    let p = await load();
    const before = calls.length;
    const sessions = sessionReads();
    p.actions.ask(APPROVE);
    p = await settled();
    expect(p.data.decision).toBeNull();
    expect(calls.length).toBe(before);
    expect(sessionReads()).toBe(sessions);

    p.actions.ask(REJECT);
    p = await settled();
    expect(p.data.decision).toMatchObject({ target: REJECT, phase: 'ready' });
  });

  it('the deadline is today: Approve opens and is sent', async () => {
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-07' }));
    let p = await load();
    p.actions.ask(APPROVE);
    p = await settled();
    expect(p.data.decision).toMatchObject({ target: APPROVE, phase: 'ready' });
    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.target, c.args?.p_decision])).toEqual([['connect_review_quest', 'approve']]);
  });

  /** The sentence on the card (and whether Approve is disabled) for the quest in review, as the view computes it. */
  const blockedNow = (p: Props) => approveBlockedLine(valueOf(p.data.quests)!.inReview[0], p.data.today);
  const DEADLINE_NOTICE = { section: 'in_review', tone: 'problem', line: { key: 'connect.cloud.error.deadline_passed', values: {} } };

  it('the list read again after the panel opened shows a passed deadline: confirming closes the panel with why, nothing is sent', async () => {
    let p = await load();
    p.actions.ask(APPROVE);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready' });
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-06', updated_at: T2 }));
    p.actions.reload('quests');
    p = await settled();
    const sessions = sessionReads();

    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(sessionReads()).toBe(sessions);
    expect(p.data.decision).toBeNull();
    expect(p.data.notice).toEqual(DEADLINE_NOTICE);
    expect(blockedNow(p)).toEqual({ key: 'connect.cloud.review.quest.deadline_passed', values: { deadline: '2026-12-06' } });
  });

  it('M4: past UTC midnight with the page still open, Approve does not open: today is taken again when it is clicked', async () => {
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-07' }));
    let p = await load();
    expect(p.data.today).toBe('2026-12-07');
    expect(blockedNow(p)).toBeNull();
    const before = calls.length;
    const sessions = sessionReads();

    h.today = '2026-12-08';
    p.actions.ask(APPROVE);
    p = await settled();
    expect(p.data.decision).toBeNull();
    expect(calls.length).toBe(before);
    expect(sessionReads()).toBe(sessions);
    expect(p.data.today).toBe('2026-12-08');
    // The card now shows Approve disabled and why; focus goes to that sentence.
    expect(blockedNow(p)).toEqual({ key: 'connect.cloud.review.quest.deadline_passed', values: { deadline: '2026-12-07' } });
    expect(p.data.focus?.id).toBe(decisionBlockedId(questAnchor(QUEST_1)));
  });

  it('M4: the panel was opened before UTC midnight and confirmed after it: nothing is sent, the panel closes with why', async () => {
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-07' }));
    let p = await load();
    p.actions.ask(APPROVE);
    p = await settled();
    expect(p.data.decision).toMatchObject({ target: APPROVE, phase: 'ready' });
    const sessions = sessionReads();

    h.today = '2026-12-08';
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(sessionReads()).toBe(sessions);
    expect(p.data.decision).toBeNull();
    expect(p.data.notice).toEqual(DEADLINE_NOTICE);
    expect(p.data.today).toBe('2026-12-08');
    expect(blockedNow(p)).not.toBeNull();
  });

  it('M4: the quest re-read (here after the database says stale) takes today again too; confirming again is refused by the page', async () => {
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-07' }));
    let p = await load();
    p.actions.ask(APPROVE);
    p = await settled();
    failNext.connect_review_quest = ['stale'];
    p.actions.decide();
    // UTC midnight passes while the answer is on its way; only the re-read after "stale" can see it.
    h.today = '2026-12-08';
    p = await settled();
    expect(writes()).toHaveLength(1);
    expect(p.data.decision).toMatchObject({ target: APPROVE, phase: 'ready', changed: true });
    expect(p.data.today).toBe('2026-12-08');
    expect(blockedNow(p)).not.toBeNull();

    p.actions.decide();
    p = await settled();
    expect(writes()).toHaveLength(1);
    expect(p.data.decision).toBeNull();
    expect(p.data.notice).toEqual(DEADLINE_NOTICE);
  });

  it('M4: the database says deadline_passed (the page did not know): the panel closes with why and the quests are read again', async () => {
    tables.connect_quests[0] = questRow(reviewQuest({ deadline: '2026-12-07' }));
    let p = await load();
    p.actions.ask(APPROVE);
    p = await settled();
    failNext.connect_review_quest = ['deadline_passed'];
    const questReads = reads('connect_quests').length;
    // The page checks with its own today (still the 7th) and sends; the database already counts the 8th. By the time
    // the list is read again, the page's clock has passed midnight too.
    p.actions.decide();
    h.today = '2026-12-08';
    p = await settled();
    expect(writes().map((c) => [c.target, c.args?.p_decision])).toEqual([['connect_review_quest', 'approve']]);
    expect(p.data.decision).toBeNull();
    expect(p.data.notice).toEqual(DEADLINE_NOTICE);
    expect(p.data.focus?.id).toBe(noticeId('in_review'));
    expect(reads('connect_quests').length).toBeGreaterThan(questReads);
    expect(p.data.today).toBe('2026-12-08');
    expect(blockedNow(p)).not.toBeNull();
  });
});

describe('reports: "Now" is read by id, and a change before confirming is shown (B5, B9)', () => {
  it('opening the evidence reads the quest and the publisher by id, not the lists', async () => {
    let p = await load();
    const listReads = reads('connect_quests').length;
    p.actions.openEvidence(REPORT_1);
    p = await settled();
    expect(p.data.evidence?.now).toMatchObject({ kind: 'ready', value: { quest: { id: QUEST_2, status: 'published' }, publisher: { account_id: PUB_B }, card: null } });
    const byId = reads('connect_quests').slice(listReads);
    expect(byId.map((c) => c.filters)).toEqual([[{ op: 'eq', column: 'id', value: QUEST_2 }, { op: 'in', column: 'status', value: ['in_review', 'published'] }]]);
    expect(reads('connect_publishers').some((c) => c.filters.some((f) => f.op === 'eq' && f.column === 'account_id' && f.value === PUB_B))).toBe(true);
  });

  it('a card report reads that one card by its handle', async () => {
    tables.connect_reports = [cardReport()];
    tables.connect_talent_cards = [{ ...talentCard() }];
    let p = await load();
    p.actions.openEvidence(REPORT_3);
    p = await settled();
    expect(p.data.evidence?.now).toEqual({ kind: 'ready', value: { publisher: null, quest: null, card: talentCard() } });
    expect(reads('connect_talent_cards').map((c) => c.filters)).toEqual([[{ op: 'eq', column: 'share_handle', value: HANDLE_1 }]]);
  });

  it('the quest is withdrawn between opening the decision and confirming: "changed", nothing sent; confirming again sends', async () => {
    let p = await load();
    p.actions.openEvidence(REPORT_1);
    p = await settled();
    p.actions.ask(UPHOLD);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready', changed: false });
    p.actions.note('Asked for a deposit.');
    p = render();

    // The publisher withdraws the quest before the reviewer presses "Yes, uphold".
    tables.connect_quests = tables.connect_quests.filter((q) => (q as { id: string }).id !== QUEST_2);
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.data.decision).toMatchObject({ phase: 'ready', changed: true, note: 'Asked for a deposit.' });
    expect(p.data.evidence?.now).toMatchObject({ kind: 'ready', value: { quest: null } });

    p.actions.decide();
    await settled();
    expect(writes().map((c) => [c.target, c.args])).toEqual([
      ['connect_handle_report', { p_report: REPORT_1, p_decision: 'uphold', p_note: 'Asked for a deposit.' }],
    ]);
  });

  it('the publisher is suspended meanwhile: "changed" as well', async () => {
    let p = await load();
    p.actions.openEvidence(REPORT_1);
    p = await settled();
    p.actions.ask(UPHOLD);
    p = await settled();
    p.actions.note('Asked for a deposit.');
    tables.connect_publishers[1] = verifiedPublisher({ status: 'suspended', suspended_at: T2, updated_at: T2 });
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.data.decision?.changed).toBe(true);
  });

  it('R2-7: the publisher only edits its description and the quest its wording meanwhile: not "changed", the decision is sent', async () => {
    let p = await load();
    p.actions.openEvidence(REPORT_1);
    p = await settled();
    p.actions.ask(UPHOLD);
    p = await settled();
    p.actions.note('Asked for a deposit.');
    tables.connect_publishers[1] = verifiedPublisher({ description: 'Edited while the reviewer was reading.', updated_at: T2 });
    tables.connect_quests[1] = questRow(postedQuest({ goal: 'Edited goal.', updated_at: T2 }));
    p.actions.decide();
    p = await settled();
    expect(writes().map((c) => [c.target, c.args])).toEqual([
      ['connect_handle_report', { p_report: REPORT_1, p_decision: 'uphold', p_note: 'Asked for a deposit.' }],
    ]);
    expect(p.data.notice?.tone).toBe('done');
  });

  it('R2-6: Uphold and Dismiss cannot be opened while "Now" is still loading; once it has loaded they can', async () => {
    let p = await load();
    const release = hold('connect_report_snapshot');
    p.actions.openEvidence(REPORT_1);
    p = await settled();
    expect(p.data.evidence?.now).toEqual({ kind: 'loading' });
    const readsBefore = calls.length;
    p.actions.ask(UPHOLD);
    p = await settled();
    expect(p.data.decision).toBeNull();
    // Nothing was read again for a decision either.
    expect(calls.length).toBe(readsBefore);
    p.actions.ask({ ...UPHOLD, decision: 'dismiss' });
    p = await settled();
    expect(p.data.decision).toBeNull();

    release();
    p = await settled();
    expect(p.data.evidence?.now).toMatchObject({ kind: 'ready' });
    p.actions.ask(UPHOLD);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready', changed: false });
  });
});

describe('R2-1: a decision started for one reviewer is never sent, or shown, for another account', () => {
  it('signed in as someone else before confirming: nothing is sent (a publisher, and a report after its re-read)', async () => {
    let p = await load();
    p.actions.ask(VERIFY);
    p = await settled();
    expect(p.data.decision).toMatchObject({ phase: 'ready' });
    session.session = SOMEONE_ELSE;
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.data.busy).toBe(false);
    expect(p.data.notice).toBeNull();

    session.session = ME;
    p.actions.openEvidence(REPORT_1);
    p = await settled();
    p.actions.ask(UPHOLD);
    p = await settled();
    p.actions.note('Asked for a deposit.');
    session.session = SOMEONE_ELSE;
    p.actions.decide();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.data.busy).toBe(false);

    // Control: the same reviewer still signed in, the decision is sent.
    session.session = ME;
    p.actions.decide();
    p = await settled();
    expect(writes().map((c) => c.target)).toEqual(['connect_handle_report']);
  });

  it('the account changes while the decision is in flight: the answer is not shown (and it is shown when nothing changed)', async () => {
    // Control: same account, the answer is shown.
    let release = hold('connect_review_publisher');
    let p = await load();
    p.actions.ask(VERIFY);
    p = await settled();
    p.actions.decide();
    await settle(rt, 2);
    expect(writes().map((c) => c.target)).toEqual(['connect_review_publisher']);
    release();
    p = await settled();
    expect(p.data.decision).toBeNull();
    expect(p.data.notice?.tone).toBe('done');

    // Another account signs in while the answer is on its way.
    release = hold('connect_review_publisher');
    p.actions.ask(VERIFY);
    p = await settled();
    expect(p.data.notice).toBeNull();
    p.actions.decide();
    await settle(rt, 2);
    expect(writes()).toHaveLength(2);
    session.session = SOMEONE_ELSE;
    release();
    p = await settled();
    expect(p.data.notice).toBeNull();
    expect(p.data.busy).toBe(false);
  });
});

describe('unlocking a card that no longer exists (B8)', () => {
  it('the card leaves the list with "This card no longer exists.", also after the lists are read again', async () => {
    let p = await load();
    expect(valueOf(p.data.locked)).toEqual([{ shareHandle: HANDLE_2, lockedAt: '2026-12-04T15:20:00+00:00' }]);
    p.actions.ask(UNLOCK);
    p = await settled();
    p.actions.note('Card fixed.');
    failNext.connect_unlock_talent = ['not_found'];
    const lockReads = reads('connect_review_log').length;
    p.actions.decide();
    p = await settled();
    expect(writes().map((c) => c.target)).toEqual(['connect_unlock_talent']);
    expect(p.data.decision).toBeNull();
    expect(p.data.notice).toEqual({ section: 'locked', tone: 'problem', line: { key: 'connect.cloud.review.problem.card_gone', values: {} } });
    // The lock entry is still in the log and the lists were read again: the card stays out.
    expect(reads('connect_review_log').length).toBeGreaterThan(lockReads);
    expect(valueOf(p.data.locked)).toEqual([]);
  });

  it('other refusals keep the card', async () => {
    let p = await load();
    p.actions.ask(UNLOCK);
    p = await settled();
    p.actions.note('Card fixed.');
    failNext.connect_unlock_talent = ['bad_transition'];
    p.actions.decide();
    p = await settled();
    expect(p.data.notice?.line.key).toBe('connect.cloud.review.problem.already_unlocked');
    expect(valueOf(p.data.locked)).toHaveLength(1);
  });
});

describe('focus ids follow the row, not its position (B10)', () => {
  it('a publisher read again behind a new one keeps its anchor; Cancel focuses its own button', async () => {
    let p = await load();
    const anchor = publisherAnchor('waiting', p.data.keys, PUB_A);
    expect(anchor).not.toContain(PUB_A);
    // A new publisher signs up and sorts before PUB_A (older updated_at).
    const NEW = '00000000-0000-4000-8000-0000000000b9';
    tables.connect_publishers.unshift(waitingPublisher({ account_id: NEW, display_name: 'Lakeside Chess Club', updated_at: '2026-11-30T08:00:00+00:00' }));
    p.actions.ask(VERIFY);
    p = await settled();
    expect(valueOf(p.data.publishers)?.unverified.map((x) => x.account_id)).toEqual([NEW, PUB_A]);
    expect(p.data.decision?.anchor).toBe(anchor);
    expect(publisherAnchor('waiting', p.data.keys, NEW)).not.toBe(anchor);
    p.actions.cancel();
    p = render();
    expect(p.data.focus?.id).toBe(decisionButtonId(anchor, 'verify'));
  });
});

describe('a row the page cannot read does not take the queue down (B1)', () => {
  it('the readable publishers are shown, and how many were left out', async () => {
    tables.connect_publishers.push({ ...waitingPublisher({ account_id: PUB_C }), display_name: 42 }, { account_id: 'not an id', status: 'unverified' });
    const p = await load();
    expect(p.data.publishers).toMatchObject({ kind: 'ready', note: { unreadable: 2, capped: false } });
    expect(valueOf(p.data.publishers)?.unverified.map((x) => x.account_id)).toEqual([PUB_A]);
  });
});

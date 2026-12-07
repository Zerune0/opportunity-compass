/**
 * 审核页面的容器（./review-page）的行为测试（审核 B 的 B4）：通过 ./container-harness 调用真的容器和真的
 * lib/connect/cloud/client（fakeSupabase 记下每个请求，按这里的「数据库」回答），执行打开、确认、取消这些处理函数。
 * - 打开决定先重读这一行；面板里的「看到的那一版」就是重读到的字符串，原样发给数据库（不重读、或忽略重读到的行都会失败）。
 * - 数据库说 stale，或页面上的列表比面板新：先重读、说「变了」，这一次不发送。
 * - 举报：「Now」按 id 读（B5）；打开和确认之间「Now」变了 → 说「变了」，这一次不发送（B9）。
 * - 解锁时卡片不存在了：从列表里拿掉，说「这张卡片已经不存在」（B8）。
 * - 焦点的 id 按行的号，重读之后行的位置变了也不变（B10）；读不懂的行不让列表读不了（B1）。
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
  decisionButtonId,
  decisionChangedId,
  publisherAnchor,
  valueOf,
  type DecisionTarget,
  type ReviewActions,
  type ReviewData,
} from './present';

const h = vi.hoisted(() => ({ rt: null as unknown as import('./container-harness').Runtime, sb: null as unknown, identity: null as unknown }));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('./container-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/app/connect/cloud/use-identity', () => ({ useIdentity: () => ({ identity: h.identity, retry: () => {}, refresh: () => {} }) }));
vi.mock('@/lib/auth/supabase', () => ({ getSupabase: () => h.sb, cloudConfigured: () => true }));
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('@/app/connect/cloud/today', () => ({ cloudToday: () => '2026-12-07' }));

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
      ['connect_review_publisher', { p_account: PUB_A, p_decision: 'verify', p_note: null, p_seen_updated_at: T2 }],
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
      ['connect_review_quest', { p_quest: QUEST_1, p_decision: 'approve', p_note: null, p_seen_submitted_at: T2 }],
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

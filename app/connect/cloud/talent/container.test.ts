/**
 * 「找学生」页面的容器（./talent-page）的行为测试（审核 B 的 B7、B4）：通过 ../review/container-harness 调用真的容器和
 * 真的 lib/connect/cloud/client（fakeSupabase 按这里的「数据库」回答），执行发邀请、举报这些处理函数。
 * 发之前的检查用的发出的邀请和今天的计数，都是刚重读到的：学生已经回复了的邀请、昨天的计数，不会挡住数据库会接受的
 * 邀请或举报；现在真的不行的，照样在页面上拒绝、不发送。
 * 审核 R2-1：换了登录的人（getSession 给的是另一个账号）时，邀请、举报、撤回都不发；写在路上时换了人，回答不显示。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Answer, type QueryCall } from '@/lib/connect/cloud/client-fixtures';
import { CONNECT_LIMITS } from '@/lib/connect/cloud/rules';
import { ME, PUBLISHER_VERIFIED, publisherRow } from '../fixtures';
import { cardRow, questRow, sentRow, TODAY, uuid } from '../publisher/fixtures';
import { answerFrom, newRuntime, renderPage, settle, type Runtime, type TableDb } from '../review/container-harness';
import type { TalentActions, TalentPageState } from './present';

const h = vi.hoisted(() => ({
  rt: null as unknown as import('../review/container-harness').Runtime,
  sb: null as unknown,
  identity: null as unknown,
  today: '2026-12-07',
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('../review/container-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/app/connect/cloud/use-identity', () => ({ useIdentity: () => ({ identity: h.identity, retry: () => {}, refresh: () => {} }) }));
// The containers take the client ./use-identity already loaded (../supabase-client; see its comment).
vi.mock('@/app/connect/cloud/supabase-client', () => ({ getSupabase: () => h.sb, loadSupabase: async () => h.sb }));
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('@/app/connect/cloud/today', () => ({ cloudToday: () => h.today }));

const { default: TalentPage } = await import('./talent-page');

type Props = { state: TalentPageState; actions: TalentActions };

const CARD = cardRow();
const QUEST = questRow({
  status: 'published',
  submitted_at: '2026-12-02T10:00:00+00:00',
  first_submitted_at: '2026-12-02T10:00:00+00:00',
  reviewed_at: '2026-12-03T10:00:00+00:00',
  published_at: '2026-12-03T10:00:00+00:00',
});
const OTHER_QUEST = uuid('c');

let rt: Runtime;
let calls: QueryCall[];
let tables: TableDb['tables'];
/** Who the browser client is signed in as (read on every getSession; a test changes it to switch accounts). */
let session: { session: string | null };
/** An rpc waits for this before it is answered. */
let gates: Record<string, Promise<void>>;

const SOMEONE_ELSE = '00000000-0000-4000-8000-0000000000e9';
const WRITE_RPCS = ['connect_send_invitation', 'connect_file_report', 'connect_withdraw_invitation'];
const writes = () => calls.filter((c) => c.kind === 'rpc' && WRITE_RPCS.includes(c.target));

/** The rpc waits until the returned function is called. */
function hold(name: string): () => void {
  let release = () => {};
  gates[name] = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => release();
}

const render = (): Props => renderPage<Props>(rt, TalentPage);
async function settled(): Promise<Props> {
  await settle(rt);
  render();
  await settle(rt);
  return render();
}
async function load(): Promise<Props> {
  render();
  return settled();
}
const rpcs = (name: string) => calls.filter((c) => c.kind === 'rpc' && c.target === name);
const pending = () => ({ ...sentRow({ share_handle: CARD.share_handle, quest_id: OTHER_QUEST, status: 'pending' }), publisher_id: ME });

async function invite(): Promise<Props> {
  let p = render();
  p.actions.openInvite(CARD.share_handle);
  p = render();
  p.actions.chooseQuest(QUEST.id);
  p = render();
  p.actions.sendInvite();
  return settled();
}

async function report(): Promise<Props> {
  let p = render();
  p.actions.openReport(CARD.share_handle);
  p = render();
  p.actions.reportReason('asks_for_contact');
  p = render();
  p.actions.sendReport();
  return settled();
}

beforeEach(() => {
  rt = newRuntime();
  h.rt = rt;
  h.today = TODAY;
  h.identity = { kind: 'ready', identity: PUBLISHER_VERIFIED };
  tables = {
    connect_talent_cards: [{ ...CARD }],
    connect_invitations: [],
    connect_quests: [{ ...QUEST }],
    connect_reports: [],
    connect_daily_counts: [],
    connect_publishers: [publisherRow({ status: 'verified' })],
  };
  const db: TableDb = {
    tables,
    rpc: (name): Answer => {
      switch (name) {
        case 'connect_limit':
          return { data: 10, error: null };
        case 'connect_send_invitation':
        case 'connect_file_report':
          return { data: uuid('e'), error: null };
        default:
          return { data: null, error: null };
      }
    },
  };
  session = { session: ME };
  gates = {};
  const answer = answerFrom(db);
  const fake = fakeSupabase(async (call) => {
    const gate = call.kind === 'rpc' ? gates[call.target] : undefined;
    if (gate !== undefined) await gate;
    return answer(call);
  }, session);
  h.sb = fake.sb;
  calls = fake.calls;
  vi.stubGlobal('window', { setTimeout: (fn: () => void) => rt.timers.push(fn), clearTimeout: () => {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('inviting re-reads the sent invitations and today\'s count first (B7)', () => {
  it('the student answered the pending invitation after the page was read: the new invitation is sent', async () => {
    tables.connect_invitations = [pending()];
    let p = await load();
    expect(p.state.sent).toMatchObject({ status: 'ready', value: [{ status: 'pending' }] });
    tables.connect_invitations = [{ ...pending(), status: 'declined', responded_at: '2026-12-07T08:00:00+00:00' }];
    p = await invite();
    expect(rpcs('connect_send_invitation').map((c) => c.args)).toEqual([{ p_share_handle: CARD.share_handle, p_quest: QUEST.id }]);
    expect(p.state.cardNotice?.notice?.tone).toBe('done');
  });

  it('still pending when re-read: refused on the page, nothing sent', async () => {
    let p = await load();
    tables.connect_invitations = [pending()];
    p = await invite();
    expect(rpcs('connect_send_invitation')).toEqual([]);
    expect(p.state.panelNotice?.tone).toBe('problem');
    expect(p.state.sent).toMatchObject({ status: 'ready', value: [{ status: 'pending' }] });
  });

  it('the daily limit was reached yesterday: after UTC midnight the invitation is sent', async () => {
    tables.connect_daily_counts = [{ day: TODAY, kind: 'invitation', n: CONNECT_LIMITS.invitations_per_day }];
    let p = await load();
    expect(p.state.counts?.invitations).toBe(CONNECT_LIMITS.invitations_per_day);
    h.today = '2026-12-08';
    p = await invite();
    expect(rpcs('connect_send_invitation')).toHaveLength(1);
    expect(p.state.counts?.invitations).toBe(0);
  });
});

describe('reporting re-reads today\'s count first (B7)', () => {
  it('the daily limit was reached yesterday: after UTC midnight the report is sent', async () => {
    tables.connect_daily_counts = [{ day: TODAY, kind: 'report', n: CONNECT_LIMITS.reports_per_day }];
    await load();
    h.today = '2026-12-08';
    const p = await report();
    expect(rpcs('connect_file_report')).toHaveLength(1);
    expect(p.state.cardNotice?.notice?.tone).toBe('done');
  });

  it('the limit is reached today: refused on the page, nothing sent', async () => {
    await load();
    tables.connect_daily_counts = [{ day: TODAY, kind: 'report', n: CONNECT_LIMITS.reports_per_day }];
    const p = await report();
    expect(rpcs('connect_file_report')).toEqual([]);
    expect(p.state.panelNotice?.tone).toBe('problem');
  });
});

describe('R2-1: a write started for one account is never sent, or shown, for another', () => {
  it('signed in as someone else before pressing: invite, report and withdraw send nothing', async () => {
    const mine = pending();
    tables.connect_invitations = [mine];
    let p = await load();
    expect(p.state.sent).toMatchObject({ status: 'ready', value: [{ id: mine.id }] });
    session.session = SOMEONE_ELSE;
    p = await invite();
    p = await report();
    p.actions.askWithdraw(mine.id);
    p = render();
    p.actions.confirmWithdraw();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.state.busy).toBe(false);
    expect(p.state.cardNotice).toBeNull();
    expect(p.state.sentNotice).toBeNull();
  });

  it('the account changes while an invitation is in flight: the answer is not shown (and it is shown when nothing changed)', async () => {
    // Control: same account, the answer is shown.
    let release = hold('connect_send_invitation');
    let p = await load();
    p.actions.openInvite(CARD.share_handle);
    p = render();
    p.actions.chooseQuest(QUEST.id);
    p = render();
    p.actions.sendInvite();
    await settle(rt, 2);
    expect(writes().map((c) => c.target)).toEqual(['connect_send_invitation']);
    release();
    p = await settled();
    expect(p.state.cardNotice?.notice?.tone).toBe('done');

    // Another account signs in while the answer is on its way.
    release = hold('connect_send_invitation');
    p.actions.openInvite(CARD.share_handle);
    p = render();
    expect(p.state.cardNotice).toBeNull();
    p.actions.chooseQuest(QUEST.id);
    p = render();
    p.actions.sendInvite();
    await settle(rt, 2);
    expect(writes()).toHaveLength(2);
    session.session = SOMEONE_ELSE;
    release();
    p = await settled();
    expect(p.state.cardNotice).toBeNull();
    expect(p.state.panelNotice).toBeNull();
    expect(p.state.busy).toBe(false);
  });
});

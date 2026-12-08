/**
 * 真的容器（./quests-page）的行为：用 ./hook-harness 在 node 里跑它的 effect 和事件处理，读它交给 QuestsView 的
 * props（不渲染界面）。lib/connect/cloud/client 换成假函数（同 ../sharing/container.test.ts 的做法和理由）。
 *
 * - 举报：检查通过后只发一次；成功时关掉表单、显示结果、重读「你的举报」；同一刻按两次只发一次。
 * - L2：换了登录的人就不发；回答到的时候换了人就不显示。
 * - L7：「Try again」后焦点在那一节的标题上。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectClientError } from '@/lib/connect/cloud/client';
import type { ReadyIdentity } from '../access';
import { ME, STUDENT_13_17, STUDENT_18_PLUS } from '../fixtures';
import type { IdentityState } from '../use-identity';
import { questRow } from './fixtures';
import { newRuntime, runEffects, settle, stubWindow, type Runtime } from './hook-harness';
import { questAnchor } from './present';
import type { QuestsActions, QuestsData } from './quests-view';

interface Call {
  fn: string;
  args: unknown[];
  asUser: string | null;
}
interface Server {
  user: string | null;
  answers: Partial<Record<string, { ok: false; code: ConnectClientError }>>;
  gates: Partial<Record<string, Promise<void>>>;
  calls: Call[];
}

const h = vi.hoisted(() => ({
  rt: null as unknown as Runtime,
  identity: { kind: 'loading' } as unknown,
  sb: null as unknown,
  server: null as unknown as Server,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('@/app/connect/cloud/quests/hook-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/app/connect/cloud/use-identity', () => ({ useIdentity: () => ({ identity: h.identity, retry: () => {}, refresh: () => {} }) }));
// The containers take the client ./use-identity already loaded (../supabase-client; see its comment).
vi.mock('@/app/connect/cloud/supabase-client', () => ({ getSupabase: () => h.sb, loadSupabase: async () => h.sb }));
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('@/app/connect/cloud/today', () => ({ cloudToday: () => '2026-12-07' }));
vi.mock('@/lib/connect/cloud/client', () => {
  const ok = <T>(value: T) => ({ ok: true as const, value });
  const record = (fn: string, args: unknown[]) => h.server.calls.push({ fn, args, asUser: h.server.user });
  return {
    fetchPublishedQuests: async () => {
      record('fetchPublishedQuests', []);
      return ok([questRow()]);
    },
    fetchMyReports: async (_sb: unknown, accountId: string) => {
      record('fetchMyReports', [accountId]);
      return ok([]);
    },
    fetchDailyCounts: async (_sb: unknown, day: string) => {
      record('fetchDailyCounts', [day]);
      return ok({ questSubmissions: 0, invitations: 0, reports: 1 });
    },
    fileReport: async (_sb: unknown, input: unknown) => {
      record('fileReport', [input]);
      const gate = h.server.gates.fileReport;
      if (gate !== undefined) await gate;
      return h.server.answers.fileReport ?? ok('00000000-0000-4000-8000-00000000d0d0');
    },
  };
});

const { default: QuestsPage } = await import('./quests-page');

interface View {
  identity: IdentityState;
  data: QuestsData;
  actions: QuestsActions;
}

let rt: Runtime;

function render(): View {
  rt.i = 0;
  const page = QuestsPage() as unknown as { type: (props: unknown) => { props: View }; props: unknown };
  const view = page.type(page.props).props;
  runEffects(rt);
  return view;
}

async function after(): Promise<View> {
  await settle(rt);
  render();
  await settle(rt);
  return render();
}

async function load(identity: ReadyIdentity): Promise<View> {
  h.identity = { kind: 'ready', identity };
  render();
  return after();
}

const QUEST = questRow();
const TARGET = { kind: 'quest' as const, id: QUEST.id, anchor: questAnchor(QUEST.id), own: false };
const SOMEONE_ELSE = '00000000-0000-4000-8000-0000000000e9';
const sent = (fn: string) => h.server.calls.filter((c) => c.fn === fn);

/** Opens the report form on the quest and chooses a reason. */
async function readyToSend(identity: ReadyIdentity = STUDENT_18_PLUS): Promise<View> {
  let v = await load(identity);
  v.actions.report.open(TARGET);
  v = render();
  v.actions.report.reason('asks_for_payment');
  v.actions.report.details('They asked for a fee.');
  return render();
}

function hold(fn: string): () => void {
  let release = () => {};
  h.server.gates[fn] = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => release();
}

beforeEach(() => {
  rt = newRuntime();
  h.rt = rt;
  h.identity = { kind: 'loading' };
  h.server = { user: ME, answers: {}, gates: {}, calls: [] };
  h.sb = {
    auth: {
      getSession: async () => ({ data: { session: h.server.user === null ? null : { user: { id: h.server.user } } }, error: null }),
    },
  };
  vi.stubGlobal('window', stubWindow(() => h.rt));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reporting a quest', () => {
  it('sends once, closes the form, shows the result on the quest and reads "Your reports" again', async () => {
    let v = await readyToSend(STUDENT_13_17);
    expect(v.data.reportedToday).toBe(1);
    const readsBefore = sent('fetchMyReports').length;
    v.actions.report.submit();
    v.actions.report.submit();
    v = await after();
    expect(sent('fileReport').map((c) => c.args)).toEqual([
      [{ targetKind: 'quest', targetId: QUEST.id, reason: 'asks_for_payment', details: 'They asked for a fee.' }],
    ]);
    expect(v.data.form).toBeNull();
    expect(v.data.notice).toMatchObject({ anchor: TARGET.anchor, tone: 'done', line: { key: 'connect.cloud.quests.report.sent' } });
    expect(v.data.focus?.id).toBe(`${TARGET.anchor}-notice`);
    expect(sent('fetchMyReports').length).toBeGreaterThan(readsBefore);
  });

  it('no reason chosen: refused before any request', async () => {
    let v = await load(STUDENT_18_PLUS);
    v.actions.report.open(TARGET);
    v = render();
    v.actions.report.submit();
    v = await after();
    expect(sent('fileReport')).toEqual([]);
    expect(v.data.form?.problem).not.toBeNull();
  });
});

describe('L2: a report started for one account is never sent, or shown, for another', () => {
  it('signed in as someone else before pressing Send: nothing is sent, the form stays', async () => {
    let v = await readyToSend();
    h.server.user = SOMEONE_ELSE;
    v.actions.report.submit();
    v = await after();
    expect(sent('fileReport')).toEqual([]);
    expect(v.data.busy).toBe(false);
    expect(v.data.notice).toBeNull();
  });

  it('the account changes before the answer arrives: the answer is not shown', async () => {
    const release = hold('fileReport');
    let v = await readyToSend();
    v.actions.report.submit();
    await settle(rt, 2);
    expect(sent('fileReport')).toHaveLength(1);
    expect(sent('fileReport')[0].asUser).toBe(ME);
    h.server.user = SOMEONE_ELSE;
    release();
    v = await after();
    expect(v.data.notice).toBeNull();
    expect(v.data.form).not.toBeNull();
  });
});

describe('L7: "Try again" moves the focus to the heading of that section', () => {
  it('the list of quests and "Your reports"', async () => {
    let v = await load(STUDENT_18_PLUS);
    v.actions.reloadQuests();
    v = render();
    expect(v.data.focus?.id).toBe('posted-quests-heading');
    expect(v.data.quests.kind).toBe('loading');
    v.actions.reloadReports();
    v = render();
    expect(v.data.focus?.id).toBe('your-reports-heading');
    expect(v.data.reports.kind).toBe('loading');
    v = await after();
    expect(v.data.quests.kind).toBe('ready');
    expect(v.data.reports.kind).toBe('ready');
  });
});

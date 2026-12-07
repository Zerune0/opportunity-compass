/**
 * 发布者页面的容器（./publisher-page）的行为测试（审核 B 的 B4、B2、B7）：通过 ../review/container-harness 调用真的容器和
 * 真的 lib/connect/cloud/client（fakeSupabase 按这里的「数据库」回答），执行保存资料、送审这些处理函数。
 * - 保存资料之前重读自己的发布者资料，按重读到的状态决定要不要先问（决定 9）：页面上还是未核实、数据库里已经核实了，
 *   也要先问；不问就保存会失败这些测试。
 * - 送审之前重读今天的计数：跨过 UTC 午夜之后，昨天的计数不会挡住送审（B7）。
 * - 审核 R2-1：换了登录的人（getSession 给的是另一个账号）时，任何写都不发；写在路上时换了人，回答不显示。
 * - 审核 T-1：学生和审核人看不到的链接（../safe-link 不认的）在保存之前就挡住：任务草稿、送审、注册、保存资料。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublisherRow } from '@/lib/connect/cloud/client';
import { fakeSupabase, type Answer, type QueryCall } from '@/lib/connect/cloud/client-fixtures';
import { CONNECT_LIMITS } from '@/lib/connect/cloud/rules';
import type { ReadyIdentity } from '../access';
import { ME, PUBLISHER_UNVERIFIED, PUBLISHER_VERIFIED, publisherRow, STUDENT_18_PLUS } from '../fixtures';
import { answerFrom, newRuntime, renderPage, settle, type Runtime, type TableDb } from '../review/container-harness';
import { questRow, TODAY } from './fixtures';
import { FOCUS_IDS, type PublisherActions, type PublisherPageState } from './present';

const h = vi.hoisted(() => ({
  rt: null as unknown as import('../review/container-harness').Runtime,
  sb: null as unknown,
  identity: null as unknown,
  today: '2026-12-07',
  refreshes: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('../review/container-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/app/connect/cloud/use-identity', () => ({
  useIdentity: () => ({ identity: h.identity, retry: () => {}, refresh: () => (h.refreshes += 1) }),
}));
vi.mock('@/lib/auth/supabase', () => ({ getSupabase: () => h.sb, cloudConfigured: () => true }));
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('@/app/connect/cloud/today', () => ({ cloudToday: () => h.today }));

const { default: PublisherPage } = await import('./publisher-page');

type Props = { state: PublisherPageState; actions: PublisherActions };

let rt: Runtime;
let calls: QueryCall[];
let tables: TableDb['tables'];
let identityFails: boolean;
/** Who the browser client is signed in as (read on every getSession; a test changes it to switch accounts). */
let session: { session: string | null };
/** An rpc waits for this before it is answered. */
let gates: Record<string, Promise<void>>;

const SOMEONE_ELSE = '00000000-0000-4000-8000-0000000000e9';
const WRITE_RPCS = ['connect_register_publisher', 'connect_update_publisher', 'connect_submit_quest', 'connect_withdraw_quest', 'connect_delete_quest'];
/** Every write the page sent: the five write functions and drafts saved straight into connect_quests. */
const writes = () => calls.filter((c) => c.kind === 'insert' || c.kind === 'update' || (c.kind === 'rpc' && WRITE_RPCS.includes(c.target)));

/** The rpc waits until the returned function is called. */
function hold(name: string): () => void {
  let release = () => {};
  gates[name] = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => release();
}

const VERIFIED_ROW = (over: Partial<PublisherRow> = {}) => publisherRow({ status: 'verified', verified_at: '2026-12-02T10:00:00.5+00:00', ...over });

const render = (): Props => renderPage<Props>(rt, PublisherPage);
async function settled(): Promise<Props> {
  await settle(rt);
  render();
  await settle(rt);
  return render();
}
async function load(identity: ReadyIdentity): Promise<Props> {
  h.identity = { kind: 'ready', identity };
  render();
  return settled();
}
const rpcs = (name: string) => calls.filter((c) => c.kind === 'rpc' && c.target === name);

/** 打开资料表单、把名称改掉、按保存。 */
async function editNameAndSave(): Promise<Props> {
  let p = render();
  p.actions.profileEdit();
  p = render();
  p.actions.profileChange('display_name', 'Riverside Robotics and Coding Club');
  p = render();
  p.actions.profileSave();
  return settled();
}

beforeEach(() => {
  rt = newRuntime();
  h.rt = rt;
  h.today = TODAY;
  h.refreshes = 0;
  identityFails = false;
  tables = {
    accounts: [{ id: ME, age_band: '18_plus', roles: ['student'] }],
    connect_publishers: [publisherRow()],
    connect_quests: [],
    connect_daily_counts: [],
  };
  const db: TableDb = {
    tables,
    rpc: (name): Answer => {
      switch (name) {
        case 'connect_is_reviewer':
          return identityFails ? { data: null, error: { message: 'network' } } : { data: false, error: null };
        case 'connect_is_active_publisher':
          return { data: (tables.connect_publishers[0] as { status?: string } | undefined)?.status === 'verified', error: null };
        case 'connect_limit':
          return { data: 5, error: null };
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

describe('saving the profile decides the confirmation from the profile read just before (B2, decision 9)', () => {
  it('not verified on the page, verified in the database meanwhile: asks first, saves only after "save anyway"', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    await load(PUBLISHER_UNVERIFIED);
    let p = await editNameAndSave();
    expect(p.state.profile.confirmReset).toBe(true);
    expect(p.state.focus?.target).toBe(FOCUS_IDS.profileConfirm);
    expect(rpcs('connect_update_publisher')).toEqual([]);
    // The page's own identity is read again too (the status on the page was out of date).
    expect(h.refreshes).toBeGreaterThan(0);

    p.actions.profileConfirmReset();
    p = await settled();
    expect(rpcs('connect_update_publisher')).toHaveLength(1);
    expect(rpcs('connect_update_publisher')[0].args).toMatchObject({ p_display_name: 'Riverside Robotics and Coding Club' });
    expect(p.state.profileNotice).toEqual({ tone: 'done', lines: [{ key: 'connect.cloud.publisher.profile.saved_reset', values: {} }] });
  });

  it('verified on the page and in the database: asks first', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    await load(PUBLISHER_VERIFIED);
    const p = await editNameAndSave();
    expect(p.state.profile.confirmReset).toBe(true);
    expect(rpcs('connect_update_publisher')).toEqual([]);
  });

  it('verified on the page, no longer verified in the database: saves without asking, and does not say it was reset', async () => {
    tables.connect_publishers = [publisherRow()];
    await load(PUBLISHER_VERIFIED);
    const p = await editNameAndSave();
    expect(p.state.profile.confirmReset).toBe(false);
    expect(rpcs('connect_update_publisher')).toHaveLength(1);
    expect(p.state.profileNotice).toEqual({ tone: 'done', lines: [{ key: 'connect.cloud.publisher.profile.saved', values: {} }] });
  });

  it('the profile cannot be read just before saving: nothing is saved, a problem is shown', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    await load(PUBLISHER_VERIFIED);
    identityFails = true;
    const p = await editNameAndSave();
    expect(rpcs('connect_update_publisher')).toEqual([]);
    expect(p.state.profile.confirmReset).toBe(false);
    expect(p.state.profileNotice?.tone).toBe('problem');
  });
});

describe('sending a quest for review re-reads today\'s count first (B7)', () => {
  it('the limit was reached yesterday: after UTC midnight the quest is sent (the database decides)', async () => {
    const draft = questRow({ deadline: '2027-01-05' });
    tables.connect_quests = [{ ...draft }];
    tables.connect_publishers = [VERIFIED_ROW()];
    tables.connect_daily_counts = [{ day: TODAY, kind: 'quest_submission', n: CONNECT_LIMITS.quest_submissions_per_day }];
    let p = await load(PUBLISHER_VERIFIED);
    expect(p.state.counts?.questSubmissions).toBe(CONNECT_LIMITS.quest_submissions_per_day);

    h.today = '2026-12-08';
    p.actions.questSubmit(draft.id);
    p = await settled();
    expect(calls.some((c) => c.target === 'connect_daily_counts' && c.filters.some((f) => f.value === '2026-12-08'))).toBe(true);
    expect(rpcs('connect_submit_quest').map((c) => c.args)).toEqual([{ p_quest: draft.id }]);
    expect(p.state.questNotice?.tone).toBe('done');
  });

  it('the limit is reached today: refused on the page, nothing sent', async () => {
    const draft = questRow();
    tables.connect_quests = [{ ...draft }];
    tables.connect_publishers = [VERIFIED_ROW()];
    let p = await load(PUBLISHER_VERIFIED);
    tables.connect_daily_counts = [{ day: TODAY, kind: 'quest_submission', n: CONNECT_LIMITS.quest_submissions_per_day }];
    p.actions.questSubmit(draft.id);
    p = await settled();
    expect(rpcs('connect_submit_quest')).toEqual([]);
    expect(p.state.questNotice?.tone).toBe('problem');
    expect(p.state.counts?.questSubmissions).toBe(CONNECT_LIMITS.quest_submissions_per_day);
  });
});

describe('R2-1: a write started for one account is never sent, or shown, for another', () => {
  const draft = () => questRow({ title: 'Draft to send' });
  const inReview = () =>
    questRow({ title: 'In review', status: 'in_review', submitted_at: '2026-12-02T10:00:00+00:00', first_submitted_at: '2026-12-02T10:00:00+00:00' });

  it('signed in as someone else before pressing: sign-up sends nothing', async () => {
    let p = await load(STUDENT_18_PLUS);
    p.actions.signupChange('display_name', 'Lakeside Chess Club');
    p = render();
    p.actions.signupChange('kind', 'student_club');
    p = render();
    session.session = SOMEONE_ELSE;
    p.actions.signupSubmit();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.state.signup.done).toBe(false);
    expect(p.state.profileNotice).toBeNull();
    expect(p.state.busy).toBe(false);
  });

  it('signed in as someone else before pressing: send for review, withdraw, delete, save a draft, save and send, save the profile send nothing', async () => {
    const a = draft();
    const b = inReview();
    tables.connect_quests = [{ ...a }, { ...b }];
    tables.connect_publishers = [VERIFIED_ROW()];
    let p = await load(PUBLISHER_VERIFIED);
    expect(p.state.quests).toMatchObject({ status: 'ready', value: [{ id: a.id }, { id: b.id }] });
    session.session = SOMEONE_ELSE;
    const presses: ((p: Props) => void)[] = [
      (v) => v.actions.questSubmit(a.id),
      (v) => v.actions.askWithdraw(b.id),
      (v) => v.actions.confirmYes(),
      (v) => v.actions.askDelete(a.id),
      (v) => v.actions.confirmYes(),
      (v) => v.actions.questNew(),
      (v) => v.actions.questChange('title', 'Robot club open day'),
      (v) => v.actions.questSaveDraft(),
      (v) => v.actions.questSaveAndSubmit(),
      (v) => v.actions.profileEdit(),
      (v) => v.actions.profileChange('display_name', 'Riverside Robotics and Coding Club'),
      (v) => v.actions.profileSave(),
      (v) => v.actions.profileConfirmReset(),
    ];
    for (const press of presses) {
      press(p);
      p = await settled();
      expect(p.state.busy).toBe(false);
    }
    expect(writes()).toEqual([]);
    expect(p.state.questNotice).toBeNull();
  });

  it('the account changes while a withdraw is in flight: the answer is not shown (and it is shown when nothing changed)', async () => {
    const b = inReview();
    tables.connect_quests = [{ ...b }];
    tables.connect_publishers = [VERIFIED_ROW()];

    // Control: same account, the answer is shown.
    let release = hold('connect_withdraw_quest');
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.askWithdraw(b.id);
    p = render();
    p.actions.confirmYes();
    await settle(rt, 2);
    expect(writes().map((c) => c.target)).toEqual(['connect_withdraw_quest']);
    release();
    p = await settled();
    expect(p.state.questNotice).toEqual({ tone: 'done', lines: [{ key: 'connect.cloud.publisher.done.withdrawn', values: {} }] });

    // Another account signs in while the answer is on its way.
    release = hold('connect_withdraw_quest');
    p.actions.askWithdraw(b.id);
    p = render();
    expect(p.state.questNotice).toBeNull();
    p.actions.confirmYes();
    await settle(rt, 2);
    expect(writes()).toHaveLength(2);
    session.session = SOMEONE_ELSE;
    release();
    p = await settled();
    expect(p.state.questNotice).toBeNull();
    expect(p.state.busy).toBe(false);
  });
});

describe('T-1: a link students and reviewers would not see is refused before anything is saved', () => {
  // The database accepts it (https://, no spaces); a browser would write the site name in lower case.
  const NOT_EXACT = 'https://EXAMPLE.org/Robotics%20Club';

  it('a quest draft (save, and save and send): nothing is written, the problem is next to the official link', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questNew();
    p = render();
    p.actions.questChange('title', 'Robot club open day');
    p = render();
    p.actions.questChange('source_url', NOT_EXACT);
    p = render();
    for (const press of [() => p.actions.questSaveDraft(), () => p.actions.questSaveAndSubmit()]) {
      press();
      p = await settled();
      expect(writes()).toEqual([]);
      expect(p.state.editor?.problems).toEqual([{ field: 'source_url', code: 'link_not_exact' }]);
      expect(p.state.editor?.heading).toBe('not_saved');
      expect(p.state.focus?.target).toBe(FOCUS_IDS.questProblems);
    }
    // Pasted as the address bar copies it: saved.
    p.actions.questChange('source_url', 'https://example.org/Robotics%20Club');
    p = render();
    p.actions.questSaveDraft();
    p = await settled();
    expect(writes().map((c) => c.kind)).toEqual(['insert']);
  });

  it('a draft saved before this check, sent from the list: the form opens with the problem, nothing is sent', async () => {
    const old = questRow({ source_url: 'https://example.org/café' });
    tables.connect_quests = [{ ...old }];
    tables.connect_publishers = [VERIFIED_ROW()];
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questSubmit(old.id);
    p = await settled();
    expect(rpcs('connect_submit_quest')).toEqual([]);
    expect(p.state.editor).toMatchObject({ questId: old.id, problems: [{ field: 'source_url', code: 'link_not_exact' }], heading: 'not_sent' });
  });

  it('the organization website, at sign-up and when the profile is saved: nothing is sent', async () => {
    let p = await load(STUDENT_18_PLUS);
    p.actions.signupChange('display_name', 'Lakeside Chess Club');
    p = render();
    p.actions.signupChange('kind', 'student_club');
    p = render();
    p.actions.signupChange('organization_url', 'https://lakeside.example\@chess.example/');
    p = render();
    p.actions.signupSubmit();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.state.signup.problems).toEqual([{ field: 'organization_url', code: 'link_not_exact' }]);
    expect(p.state.focus?.target).toBe(FOCUS_IDS.signupProblems);

    // Signed up as a publisher: the profile form refuses it too.
    tables.connect_publishers = [publisherRow()];
    h.identity = { kind: 'ready', identity: PUBLISHER_UNVERIFIED };
    p = await settled();
    p.actions.profileEdit();
    p = render();
    p.actions.profileChange('organization_url', '  https://EXAMPLE.org  ');
    p = render();
    p.actions.profileSave();
    p = await settled();
    expect(writes()).toEqual([]);
    expect(p.state.profile.problems).toEqual([{ field: 'organization_url', code: 'link_not_exact' }]);
  });
});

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
import { ME, PUBLISHER_SUSPENDED, PUBLISHER_UNVERIFIED, PUBLISHER_VERIFIED, publisherRow, STUDENT_18_PLUS } from '../fixtures';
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
// The containers take the client ./use-identity already loaded (../supabase-client; see its comment).
vi.mock('@/app/connect/cloud/supabase-client', () => ({ getSupabase: () => h.sb, loadSupabase: async () => h.sb }));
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
/** How many times the browser client's session was read (the page reads it just before every write). */
let sessionReads: () => number;
/** How the database answers a draft written straight into connect_quests (insert or update); null = not used in this test. */
let draftAnswer: ((call: QueryCall) => Answer) | null;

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
  draftAnswer = null;
  const answer = answerFrom(db);
  const fake = fakeSupabase(async (call) => {
    const gate = call.kind === 'rpc' ? gates[call.target] : undefined;
    if (gate !== undefined) await gate;
    if ((call.kind === 'insert' || call.kind === 'update') && draftAnswer !== null) return draftAnswer(call);
    return answer(call);
  }, session);
  h.sb = fake.sb;
  calls = fake.calls;
  sessionReads = fake.sessionReads;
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

describe('connect_0004: a suspended publisher cannot start or save a draft; nothing is sent', () => {
  const SUSPENDED_ROW = publisherRow({ status: 'suspended', suspended_at: '2026-12-03T10:00:00+00:00', status_reason: 'rules_broken' });
  const SUSPENDED: ReadyIdentity = { ...PUBLISHER_SUSPENDED, publisher: SUSPENDED_ROW };
  const refused = { tone: 'problem', lines: [{ key: 'connect.cloud.publisher.suspended_refused', values: {} }] };

  it('"Write a new quest" opens no form; it says why instead', async () => {
    tables.connect_publishers = [SUSPENDED_ROW];
    tables.connect_quests = [{ ...questRow() }];
    let p = await load(SUSPENDED);
    const sessions = sessionReads();
    p.actions.questNew();
    p = await settled();
    expect(p.state.editor).toBeNull();
    expect(p.state.questNotice).toEqual({ tone: 'problem', lines: [{ key: 'connect.cloud.publisher.quests.suspended', values: {} }] });
    expect(p.state.focus?.target).toBe(FOCUS_IDS.questStatus);
    expect(writes()).toEqual([]);
    expect(sessionReads()).toBe(sessions);
  });

  it('suspended while a form is open (a new quest, or a draft being changed): saving sends nothing, not even a session read', async () => {
    const draft = questRow();
    tables.connect_publishers = [VERIFIED_ROW()];
    tables.connect_quests = [{ ...draft }];
    for (const open of [(v: Props) => v.actions.questNew(), (v: Props) => v.actions.questEdit(draft.id)]) {
      h.identity = { kind: 'ready', identity: PUBLISHER_VERIFIED };
      let p = await settled();
      open(p);
      p = render();
      p.actions.questChange('title', 'Robot club open day');
      p = render();
      expect(p.state.editor?.form.title).toBe('Robot club open day');

      // The identity is read again and says suspended.
      tables.connect_publishers = [SUSPENDED_ROW];
      h.identity = { kind: 'ready', identity: SUSPENDED };
      p = await settled();
      const sessions = sessionReads();
      for (const press of [() => p.actions.questSaveDraft(), () => p.actions.questSaveAndSubmit()]) {
        press();
        p = await settled();
        expect(writes()).toEqual([]);
        expect(sessionReads()).toBe(sessions);
        expect(p.state.questNotice).toEqual(refused);
        expect(p.state.focus?.target).toBe(FOCUS_IDS.questStatus);
      }
      p.actions.questClose();
      p = render();
      expect(p.state.focus?.target).toBe(FOCUS_IDS.questNewUnavailable);
      tables.connect_publishers = [VERIFIED_ROW()];
    }
  });

  it('the database says suspended (the page did not know yet): its sentence, and the identity is read again', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    draftAnswer = () => ({ data: null, error: { message: 'connect:suspended' } });
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questNew();
    p = render();
    p.actions.questChange('title', 'Robot club open day');
    p = render();
    const refreshes = h.refreshes;
    p.actions.questSaveDraft();
    p = await settled();
    expect(writes().map((c) => c.kind)).toEqual(['insert']);
    expect(p.state.questNotice).toEqual(refused);
    expect(h.refreshes).toBeGreaterThan(refreshes);
    // L7: the form and what was typed stay (the view shows it read-only once the identity says suspended).
    expect(p.state.editor?.form.title).toBe('Robot club open day');
  });
});

describe('connect_0004: at most 20 drafts per publisher', () => {
  const LIMIT = CONNECT_LIMITS.drafts_per_publisher;
  const full = { tone: 'problem', lines: [{ key: 'connect.cloud.publisher.quests.draft_limit', values: { limit: LIMIT } }] };

  it('at the limit, "Write a new quest" opens no form and says why; nothing is sent', async () => {
    expect(LIMIT).toBe(20);
    tables.connect_publishers = [VERIFIED_ROW()];
    tables.connect_quests = Array.from({ length: LIMIT }, () => ({ ...questRow() }));
    let p = await load(PUBLISHER_VERIFIED);
    expect(p.state.quests.status === 'ready' ? p.state.quests.value.length : -1).toBe(LIMIT);
    const sessions = sessionReads();
    p.actions.questNew();
    p = await settled();
    expect(p.state.editor).toBeNull();
    expect(p.state.questNotice).toEqual(full);
    expect(writes()).toEqual([]);
    expect(sessionReads()).toBe(sessions);
  });

  // 第二轮改了这一条：撤回成草稿的不算进上限（同数据库：只数 first_submitted_at 为空的草稿）。
  it('a draft withdrawn after it was sent for review does not count toward the limit (as in the database): 19 + 5 withdrawn still opens a new one', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    const withdrawn = questRow({ status: 'draft', first_submitted_at: '2026-12-02T10:00:00+00:00' });
    tables.connect_quests = [...Array.from({ length: LIMIT - 1 }, () => ({ ...questRow() })), ...Array.from({ length: 5 }, () => ({ ...withdrawn }))];
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questNew();
    p = await settled();
    expect(p.state.editor).not.toBeNull();
    expect(p.state.questNotice).not.toEqual(full);
  });

  it('20 drafts never sent for review block a new one, with or without withdrawn drafts besides', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    const withdrawn = questRow({ status: 'draft', first_submitted_at: '2026-12-02T10:00:00+00:00' });
    tables.connect_quests = [...Array.from({ length: LIMIT }, () => ({ ...questRow() })), { ...withdrawn }];
    let p = await load(PUBLISHER_VERIFIED);
    const sessions = sessionReads();
    p.actions.questNew();
    p = await settled();
    expect(p.state.editor).toBeNull();
    expect(p.state.questNotice).toEqual(full);
    expect(writes()).toEqual([]);
    expect(sessionReads()).toBe(sessions);
  });

  it('a new quest opened at 19 drafts, saved after the list shows 20: not sent, not even a session read; a posted quest does not count', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    const posted = questRow({ status: 'published', first_submitted_at: '2026-12-02T10:00:00+00:00' });
    tables.connect_quests = [...Array.from({ length: LIMIT - 1 }, () => ({ ...questRow() })), { ...posted }];
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questNew();
    p = render();
    expect(p.state.editor).not.toBeNull();
    p.actions.questChange('title', 'Robot club open day');
    p = render();

    // Another draft was saved meanwhile (another tab): the list read again has 20.
    tables.connect_quests.push({ ...questRow() });
    p.actions.retryData();
    p = await settled();
    expect(p.state.editor?.form.title).toBe('Robot club open day');
    const sessions = sessionReads();
    for (const press of [() => p.actions.questSaveDraft(), () => p.actions.questSaveAndSubmit()]) {
      press();
      p = await settled();
      expect(writes()).toEqual([]);
      expect(sessionReads()).toBe(sessions);
      // L3: the same sentence as above the disabled "Write a new quest".
      expect(p.state.questNotice).toEqual(full);
      // The form stays, with what was typed.
      expect(p.state.editor?.form.title).toBe('Robot club open day');
    }
  });

  it('at the limit, a draft that already exists can still be changed and saved', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    const drafts = Array.from({ length: LIMIT }, () => questRow());
    tables.connect_quests = drafts.map((d) => ({ ...d }));
    draftAnswer = (call) => ({ data: call.kind === 'update' ? [{ ...drafts[0], title: 'Robot club open day' }] : null, error: null });
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questEdit(drafts[0].id);
    p = render();
    p.actions.questChange('title', 'Robot club open day');
    p = render();
    p.actions.questSaveDraft();
    p = await settled();
    expect(writes().map((c) => c.kind)).toEqual(['update']);
    expect(p.state.questNotice).toEqual({ tone: 'done', lines: [{ key: 'connect.cloud.publisher.done.saved', values: {} }] });
  });

  it('the database refuses a new draft at the limit (the page could not count them all): the same draft-limit sentence; the form and the text stay', async () => {
    tables.connect_publishers = [VERIFIED_ROW()];
    draftAnswer = () => ({ data: null, error: { message: 'connect:draft_limit' } });
    let p = await load(PUBLISHER_VERIFIED);
    p.actions.questNew();
    p = render();
    p.actions.questChange('title', 'Robot club open day');
    p = render();
    p.actions.questSaveDraft();
    p = await settled();
    expect(writes().map((c) => c.kind)).toEqual(['insert']);
    expect(p.state.questNotice).toEqual(full);
    expect(p.state.editor?.form.title).toBe('Robot club open day');
  });
});

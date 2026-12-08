/**
 * ./client 的单元测试，用记录调用的假 Supabase（./client-fixtures 的 fakeSupabase）：
 * - 每个函数读哪张表、哪些列、怎么过滤和排序，调哪个数据库函数、传什么参数——参数名逐个与迁移文件里的函数定义比对
 *   （每个参数都传，没用到的传 null）；
 * - 本机能判断的问题不发请求；数据库的 connect:<code> 原样交回，别的错误、抛异常都是 'error'；
 * - 读回来的数据先检查：uuid、枚举、数据库写的时间戳、标签……；用户写得进去的文字、网址、日期只查是文字（数据库存得下的
 *   都收，是不是链接由页面决定）。发布者和学生的列表任何一行不对 → bad_response；审核人的列表不对的行只数（unreadable）。
 *   交给页面的对象只有约定的字段；时间戳原样保留（审核时原样传回，带微秒）。
 * - 列表分页读（.range，一页 500 行，直到一页不满，最多 5000 行：capped），排序最后按一个不重复的列；.in() 的 id 分组发。
 *   两页之间行挪了位置（同一个键读到两次）：只留后读到的一份，从头再读一遍，最多一次（审核 R2-2）。所以这里的假数据里
 *   不同的行有不同的键。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONNECT_IN_CHUNK,
  CONNECT_PAGING,
  deleteQuest,
  deleteTalentSettings,
  fetchDailyCounts,
  fetchIdentity,
  fetchLimits,
  fetchLockedHandles,
  fetchMyBlocks,
  fetchMyInvitations,
  fetchMyQuests,
  fetchMyReports,
  fetchMyTalentCard,
  fetchMyTalentSettings,
  fetchOpenReports,
  fetchPublishedQuests,
  fetchPublishersForReview,
  fetchQuestsForReview,
  fetchReportSnapshot,
  fetchReviewCard,
  fetchReviewLog,
  fetchReviewPublisher,
  fetchReviewQuest,
  fetchSentInvitations,
  fetchTalentCards,
  fetchVocabulary,
  fileReport,
  handleReport,
  insertQuestDraft,
  registerPublisher,
  respondInvitation,
  reviewPublisher,
  reviewQuest,
  saveTalentSettings,
  sendInvitation,
  stopSharing,
  submitQuest,
  unblockPublisher,
  unlockTalent,
  updatePublisher,
  updateQuestDraft,
  withdrawInvitation,
  withdrawQuest,
  type ConnectResult,
  type ConnectSupabase,
  type PublisherProfileInput,
} from './client';
import { fakeSupabase, rangeOf, type Answer, type QueryCall } from './client-fixtures';
import { CLOUD_QUEST_CONTENT_FIELDS, type CloudQuestContent, type CloudTalentSettings } from './rules';

// ───────────────────────────── 样例 ─────────────────────────────

const ME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const QUEST = '11111111-1111-4111-8111-111111111111';
const QUEST2 = '11111111-1111-4111-8111-111111111112';
const HANDLE = '22222222-2222-4222-8222-222222222222';
const HANDLE2 = '22222222-2222-4222-8222-222222222223';
const INVITATION = '33333333-3333-4333-8333-333333333333';
const REPORT = '44444444-4444-4444-8444-444444444444';
/** PostgREST 给的 timestamptz：带微秒。 */
const TS = '2026-12-07T10:34:22.123456+00:00';
const TS2 = '2026-12-07T11:00:00.000001+00:00';
const TODAY = '2026-12-07';

type Data = Record<string, unknown>;

const ok = (data: unknown): Answer => ({ data, error: null });
const refused = (code: string): Answer => ({ data: null, error: { message: `connect:${code}`, code: 'P0001' } });
const BAD = { ok: false, code: 'bad_response' } as const;

const PUBLISHER_ROW: Data = {
  account_id: ME,
  display_name: 'Harbor Science Lab',
  kind: 'research_group',
  organization_url: 'https://lab.example.org',
  description: null,
  status: 'verified',
  // connect_0004 加了这一列。
  status_reason: null,
  verified_at: TS,
  suspended_at: null,
  created_at: TS,
  updated_at: TS,
};

const CONTENT: CloudQuestContent = {
  title: 'Ocean data helper',
  goal: 'Clean and label sensor data with a mentor.',
  category: 'research',
  eligibility: 'Ages 16 and up.',
  format: 'online',
  location: null,
  schedule: 'Two hours on weekends.',
  start_date: '2027-01-04',
  end_date: '2027-02-28',
  hours_per_week: 2.5,
  compensation: 'Unpaid; a certificate of participation.',
  pay_usd: null,
  no_fee: true,
  no_upfront_payment: true,
  deadline: '2027-01-01',
  source_url: 'https://lab.example.org/quest',
};

const QUEST_ROW: Data = {
  id: QUEST,
  publisher_id: ME,
  status: 'draft',
  ...CONTENT,
  created_at: TS,
  updated_at: TS2,
  submitted_at: null,
  first_submitted_at: null,
  reviewed_at: null,
  published_at: null,
  // connect_0004 加了这一列。
  review_reason: null,
};

const CARD_ROW: Data = {
  share_handle: HANDLE,
  skills: [{ name: 'python', level: 'beginner' }],
  interests: ['ocean_science'],
  evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
  collaboration_note: 'Free on weekends.',
  updated_on: TODAY,
};

const SETTINGS: CloudTalentSettings = {
  sharing_on: true,
  share_skills: true,
  skills: [{ name: 'python', level: 'beginner' }],
  share_interests: true,
  interests: ['ocean_science'],
  share_evidence: true,
  evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
  share_note: false,
  collaboration_note: null,
};

const SETTINGS_ROW: Data = { account_id: ME, share_handle: HANDLE, ...SETTINGS, locked_by_review: false, updated_at: TS };

const PUBLISHED_ROW: Data = {
  id: QUEST,
  title: 'Ocean data helper',
  goal: 'Clean and label sensor data with a mentor.',
  category: 'research',
  eligibility: 'Ages 16 and up.',
  format: 'hybrid',
  location: 'Harbor campus',
  schedule: 'Two hours on weekends.',
  start_date: null,
  end_date: null,
  hours_per_week: null,
  compensation: 'Unpaid.',
  pay_usd: 0,
  deadline: '2027-01-01',
  source_url: 'https://lab.example.org/quest',
  published_at: TS,
  publisher_id: OTHER,
  publisher_name: 'Harbor Science Lab',
  publisher_kind: 'research_group',
};

const MY_INVITATION_ROW: Data = {
  id: INVITATION,
  status: 'pending',
  sent_at: TS,
  responded_at: null,
  quest_id: QUEST,
  quest_title: 'Ocean data helper',
  quest_deadline: '2027-01-01',
  quest_source_url: 'https://lab.example.org/quest',
  quest_status: 'published',
  publisher_id: OTHER,
  publisher_name: 'Harbor Science Lab',
  publisher_kind: 'research_group',
  publisher_status: 'verified',
};

const REPORT_ROW: Data = {
  id: REPORT,
  reporter_id: ME,
  target_kind: 'quest',
  target_id: QUEST,
  publisher_id: OTHER,
  quest_id: QUEST,
  share_handle: null,
  reason: 'asks_for_payment',
  details: null,
  status: 'open',
  created_at: TS,
  handled_at: null,
};

const LOG_ROW: Data = {
  id: 7,
  reviewer_id: OTHER,
  action: 'verify_publisher',
  target_kind: 'publisher',
  target_id: ME,
  note: null,
  created_at: TS,
};

const PROFILE: PublisherProfileInput = {
  displayName: 'Harbor Science Lab',
  kind: 'research_group',
  organizationUrl: null,
  description: null,
};

const QUEST_COLUMNS =
  'id, publisher_id, status, title, goal, category, eligibility, format, location, schedule, start_date, end_date, ' +
  'hours_per_week, compensation, pay_usd, no_fee, no_upfront_payment, deadline, source_url, ' +
  'created_at, updated_at, submitted_at, first_submitted_at, reviewed_at, published_at, review_reason';
const PUBLISHER_COLUMNS =
  'account_id, display_name, kind, organization_url, description, status, status_reason, verified_at, suspended_at, created_at, updated_at';
const CARD_COLUMNS = 'share_handle, skills, interests, evidence, collaboration_note, updated_on';
const REPORT_COLUMNS =
  'id, reporter_id, target_kind, target_id, publisher_id, quest_id, share_handle, reason, details, status, created_at, handled_at';

// 期望的调用（QueryCall 的写法）。
const rpcCall = (target: string, args: Data) => ({ kind: 'rpc', target, args, filters: [], order: [] });
const selectCall = (target: string, columns: string, extra: Partial<QueryCall> = {}) => ({
  kind: 'select',
  target,
  columns,
  filters: [],
  order: [],
  ...extra,
});
const eq = (column: string, value: unknown) => ({ op: 'eq' as const, column, value });
const asc = (column: string) => ({ column, ascending: true });
const desc = (column: string) => ({ column, ascending: false });
/** 列表的第一页：.range(0, 499)（两头都包括）。 */
const FIRST_PAGE = { from: 0, to: CONNECT_PAGING.pageSize - 1 };
/** 一个列表的结果（发布者的列表 / 审核人的列表）。 */
const listed = <T>(rows: T[], capped = false) => ({ ok: true, value: { rows, capped } });
const reviewed = <T>(rows: T[], unreadable = 0, capped = false) => ({ ok: true, value: { rows, unreadable, capped } });

/** 按调用的表 / 函数给数据（没列出的 → 成功、没有数据）。 */
const byTarget = (data: Record<string, unknown>) => (call: QueryCall) => ok(data[call.target] ?? null);

/** 把 base 的一行按 changes 逐个改坏，每一个都要得到 bad_response。 */
async function expectBad(base: Data, changes: Data[], run: (row: Data) => Promise<ConnectResult<unknown>>): Promise<void> {
  for (const change of changes) expect(await run({ ...base, ...change }), JSON.stringify(change)).toEqual(BAD);
}

// ───────────────────────────── 迁移里的函数参数 ─────────────────────────────

const MIGRATIONS = [
  'connect_0001_publishers_and_quests.sql',
  'connect_0002_talent_and_invitations.sql',
  'connect_0003_reports.sql',
  'connect_0004_reasons_and_guards.sql',
];

/** 迁移文件里每个 public.connect_* 函数的参数名（同名的取最后一次定义）。 */
const SQL_PARAMS: Map<string, string[]> = (() => {
  const out = new Map<string, string[]>();
  for (const file of MIGRATIONS) {
    const text = readFileSync(join(__dirname, '../../../supabase/migrations', file), 'utf8');
    for (const m of text.matchAll(/create or replace function public\.(connect_\w+)\s*\(([^)]*)\)/g)) {
      const params = m[2].trim() === '' ? [] : m[2].split(',').map((p) => p.trim().split(/\s+/)[0]);
      out.set(m[1], params);
    }
  }
  return out;
})();

// ───────────────────────────── 每个数据库函数：参数齐全、错误照传 ─────────────────────────────

type RpcCase = [label: string, run: (sb: ConnectSupabase) => Promise<ConnectResult<unknown>>, fn: string, data: unknown];

const RPC_CASES: RpcCase[] = [
  ['registerPublisher', (sb) => registerPublisher(sb, PROFILE), 'connect_register_publisher', null],
  ['updatePublisher', (sb) => updatePublisher(sb, PROFILE), 'connect_update_publisher', null],
  ['submitQuest', (sb) => submitQuest(sb, QUEST), 'connect_submit_quest', null],
  ['withdrawQuest', (sb) => withdrawQuest(sb, QUEST), 'connect_withdraw_quest', null],
  ['deleteQuest', (sb) => deleteQuest(sb, QUEST), 'connect_delete_quest', null],
  ['sendInvitation', (sb) => sendInvitation(sb, HANDLE, QUEST), 'connect_send_invitation', INVITATION],
  ['withdrawInvitation', (sb) => withdrawInvitation(sb, INVITATION), 'connect_withdraw_invitation', null],
  ['fetchPublishedQuests', (sb) => fetchPublishedQuests(sb), 'connect_published_quests', []],
  ['saveTalentSettings', (sb) => saveTalentSettings(sb, SETTINGS, true), 'connect_save_talent_settings', null],
  ['stopSharing', (sb) => stopSharing(sb), 'connect_stop_sharing', null],
  ['deleteTalentSettings', (sb) => deleteTalentSettings(sb), 'connect_delete_talent_settings', null],
  ['fetchMyInvitations', (sb) => fetchMyInvitations(sb), 'connect_my_invitations', []],
  ['respondInvitation', (sb) => respondInvitation(sb, INVITATION, 'decline'), 'connect_respond_invitation', null],
  ['unblockPublisher', (sb) => unblockPublisher(sb, OTHER), 'connect_unblock_publisher', null],
  [
    'fileReport',
    (sb) => fileReport(sb, { targetKind: 'quest', targetId: QUEST, reason: 'misleading', details: null }),
    'connect_file_report',
    REPORT,
  ],
  [
    'reviewPublisher',
    (sb) => reviewPublisher(sb, { accountId: OTHER, decision: 'verify', reason: null, note: null, seenUpdatedAt: TS }),
    'connect_review_publisher',
    null,
  ],
  [
    'reviewQuest',
    (sb) => reviewQuest(sb, { questId: QUEST, decision: 'approve', reason: null, note: null, seenSubmittedAt: TS }),
    'connect_review_quest',
    null,
  ],
  ['fetchReportSnapshot', (sb) => fetchReportSnapshot(sb, REPORT), 'connect_report_snapshot', null],
  ['handleReport', (sb) => handleReport(sb, { reportId: REPORT, decision: 'dismiss', note: 'Not a problem.' }), 'connect_handle_report', null],
  ['unlockTalent', (sb) => unlockTalent(sb, HANDLE, 'Reviewed again.'), 'connect_unlock_talent', null],
];

describe('every database function the client calls', () => {
  it('the migration files were read', () => {
    // connect_0004 改了这一条：审核函数多了 p_reason（第三个参数）。
    expect(SQL_PARAMS.get('connect_review_publisher')).toEqual(['p_account', 'p_decision', 'p_reason', 'p_note', 'p_seen_updated_at']);
    expect(SQL_PARAMS.get('connect_review_quest')).toEqual(['p_quest', 'p_decision', 'p_reason', 'p_note', 'p_seen_submitted_at']);
    expect(SQL_PARAMS.get('connect_respond_invitation')).toEqual(['p_invitation', 'p_action']);
    expect(SQL_PARAMS.get('connect_stop_sharing')).toEqual([]);
  });

  it.each(RPC_CASES)('%s: one call, with every parameter of the SQL function by name (null where unused)', async (_, run, fn, data) => {
    const f = fakeSupabase(() => ok(data));
    const r = await run(f.sb);
    expect(r.ok).toBe(true);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].kind).toBe('rpc');
    expect(f.calls[0].target).toBe(fn);
    expect(Object.keys(f.calls[0].args ?? {}).sort()).toEqual([...(SQL_PARAMS.get(fn) ?? ['missing'])].sort());
    for (const v of Object.values(f.calls[0].args ?? {})) expect(v).not.toBeUndefined();
  });

  it.each(RPC_CASES)('%s: connect:<code> comes back as the code; other errors and network failures as error', async (_, run) => {
    expect(await run(fakeSupabase(() => refused('suspended')).sb)).toEqual({ ok: false, code: 'suspended' });
    expect(await run(fakeSupabase(() => refused('daily_limit')).sb)).toEqual({ ok: false, code: 'daily_limit' });
    // Not a connect code: a missing argument (PostgREST), a permission error, a check violation, an unknown code.
    for (const message of [
      'Could not find the function public.x(p_a) in the schema cache',
      'permission denied for function connect_x',
      'new row for relation "connect_quests" violates check constraint',
      'connect:made_up_code',
    ]) {
      expect(await run(fakeSupabase(() => ({ data: null, error: { message } })).sb), message).toEqual({ ok: false, code: 'error' });
    }
    expect(await run(fakeSupabase(() => Promise.reject(new Error('offline'))).sb)).toEqual({ ok: false, code: 'error' });
    expect(await run(fakeSupabase(undefined, { throws: true }).sb)).toEqual({ ok: false, code: 'error' });
  });

  it('functions that return an id refuse an answer that is not a uuid', async () => {
    for (const data of [null, 'not-a-uuid', 42, { id: INVITATION }]) {
      expect(await sendInvitation(fakeSupabase(() => ok(data)).sb, HANDLE, QUEST)).toEqual(BAD);
      expect(await fileReport(fakeSupabase(() => ok(data)).sb, { targetKind: 'quest', targetId: QUEST, reason: 'spam', details: null })).toEqual(BAD);
    }
    expect(await sendInvitation(fakeSupabase(() => ok(INVITATION)).sb, HANDLE, QUEST)).toEqual({ ok: true, value: INVITATION });
  });
});

// ───────────────────────────── 我是谁 ─────────────────────────────

describe('fetchIdentity', () => {
  const full = {
    accounts: { id: ME, age_band: '18_plus', roles: ['student'] },
    connect_publishers: PUBLISHER_ROW,
    connect_is_reviewer: false,
    connect_is_active_publisher: true,
  };

  it('signed out: only the local session is read, no request is sent', async () => {
    const f = fakeSupabase();
    expect(await fetchIdentity(f.sb)).toEqual({ ok: true, value: { signedIn: false } });
    expect(f.calls).toEqual([]);
    expect(f.sessionReads()).toBe(1);
  });

  it('signed in without an account: one read of the own account row', async () => {
    const f = fakeSupabase(() => ok(null), { session: ME });
    expect(await fetchIdentity(f.sb)).toEqual({ ok: true, value: { signedIn: true, accountId: ME, account: null } });
    expect(f.calls).toEqual([selectCall('accounts', 'id, age_band, roles', { filters: [eq('id', ME)], single: 'maybe' })]);
  });

  it('with an account: the own publisher row and the two role checks from the database', async () => {
    const f = fakeSupabase(byTarget(full), { session: ME });
    expect(await fetchIdentity(f.sb)).toEqual({
      ok: true,
      value: {
        signedIn: true,
        accountId: ME,
        account: { ageBand: '18_plus', roles: ['student'] },
        publisher: PUBLISHER_ROW,
        reviewer: false,
        activePublisher: true,
      },
    });
    expect(f.calls).toEqual([
      selectCall('accounts', 'id, age_band, roles', { filters: [eq('id', ME)], single: 'maybe' }),
      selectCall('connect_publishers', PUBLISHER_COLUMNS, { filters: [eq('account_id', ME)], single: 'maybe' }),
      rpcCall('connect_is_reviewer', {}),
      rpcCall('connect_is_active_publisher', {}),
    ]);
    const student = await fetchIdentity(
      fakeSupabase(byTarget({ ...full, accounts: { id: ME, age_band: '13_17', roles: ['student', 'reviewer'] }, connect_publishers: null, connect_is_reviewer: false, connect_is_active_publisher: false }), { session: ME }).sb,
    );
    expect(student).toEqual({
      ok: true,
      value: { signedIn: true, accountId: ME, account: { ageBand: '13_17', roles: ['student', 'reviewer'] }, publisher: null, reviewer: false, activePublisher: false },
    });
  });

  it('a broken session, an error or a malformed answer never yields an identity', async () => {
    expect(await fetchIdentity(fakeSupabase(undefined, { sessionError: true }).sb)).toEqual({ ok: false, code: 'error' });
    expect(await fetchIdentity(fakeSupabase(undefined, { throws: true }).sb)).toEqual({ ok: false, code: 'error' });
    for (const raw of [{ session: { user: { id: 'me' } } }, { session: {} }, { session: { user: null } }]) {
      expect(await fetchIdentity(fakeSupabase(undefined, { rawSession: raw }).sb), JSON.stringify(raw)).toEqual(BAD);
    }
    expect(await fetchIdentity(fakeSupabase(() => ({ data: null, error: { message: 'permission denied for table accounts' } }), { session: ME }).sb)).toEqual({
      ok: false,
      code: 'error',
    });
    const broken: Record<string, unknown>[] = [
      { accounts: { ...full.accounts, id: OTHER } },
      { accounts: { ...full.accounts, age_band: 'under_13' } },
      { accounts: { ...full.accounts, age_band: null } },
      { accounts: { ...full.accounts, roles: 'student' } },
      { accounts: { ...full.accounts, roles: ['student', 'superuser'] } },
      { accounts: [full.accounts] },
      { connect_publishers: { ...PUBLISHER_ROW, account_id: OTHER } },
      { connect_publishers: { ...PUBLISHER_ROW, kind: 'company' } },
      { connect_publishers: { ...PUBLISHER_ROW, updated_at: '2026-12-07' } },
      { connect_publishers: { ...PUBLISHER_ROW, organization_url: 5 } },
      { connect_is_reviewer: 'false' },
      { connect_is_active_publisher: null },
    ];
    for (const change of broken) {
      expect(await fetchIdentity(fakeSupabase(byTarget({ ...full, ...change }), { session: ME }).sb), JSON.stringify(change)).toEqual(BAD);
    }
  });

  it('an organisation address the database stored is passed on as text (the page decides whether it becomes a link)', async () => {
    for (const url of ['javascript:alert(1)', 'https://lab.example.org ', '﻿https://lab.example.org']) {
      const r = await fetchIdentity(fakeSupabase(byTarget({ ...full, connect_publishers: { ...PUBLISHER_ROW, organization_url: url } }), { session: ME }).sb);
      expect(r.ok && r.value.signedIn && r.value.account !== null ? r.value.publisher?.organization_url : 'missing', JSON.stringify(url)).toBe(url);
    }
  });
});

// ───────────────────────────── 上限、计数、词表 ─────────────────────────────

describe('limits, today’s counts, vocabulary', () => {
  it('fetchLimits reads connect_limit for the three daily limits', async () => {
    const limits: Record<string, unknown> = { quest_submissions_per_day: 5, invitations_per_day: 10, reports_per_day: 10 };
    const f = fakeSupabase((c) => ok(limits[c.args?.p_name as string]));
    expect(await fetchLimits(f.sb)).toEqual({ ok: true, value: { questSubmissions: 5, invitations: 10, reports: 10 } });
    expect(f.calls).toEqual([
      rpcCall('connect_limit', { p_name: 'quest_submissions_per_day' }),
      rpcCall('connect_limit', { p_name: 'invitations_per_day' }),
      rpcCall('connect_limit', { p_name: 'reports_per_day' }),
    ]);
    for (const bad of [null, 0, -1, 1.5, '5']) expect(await fetchLimits(fakeSupabase(() => ok(bad)).sb), String(bad)).toEqual(BAD);
  });

  it('fetchDailyCounts reads the own rows of today; missing kinds are 0', async () => {
    const f = fakeSupabase(() =>
      ok([
        { day: TODAY, kind: 'invitation', n: 3 },
        { day: TODAY, kind: 'report', n: 1 },
      ]),
    );
    expect(await fetchDailyCounts(f.sb, TODAY)).toEqual({ ok: true, value: { questSubmissions: 0, invitations: 3, reports: 1 } });
    expect(f.calls).toEqual([
      selectCall('connect_daily_counts', 'day, kind, n', {
        filters: [eq('day', TODAY), { op: 'in', column: 'kind', value: ['quest_submission', 'invitation', 'report'] }],
      }),
    ]);
    expect(await fetchDailyCounts(fakeSupabase(() => ok([])).sb, TODAY)).toEqual({ ok: true, value: { questSubmissions: 0, invitations: 0, reports: 0 } });
    const row = { day: TODAY, kind: 'invitation', n: 3 };
    await expectBad(row, [{ day: '2026-12-06' }, { kind: 'login' }, { n: -1 }, { n: 1.5 }, { n: '3' }], (r) => fetchDailyCounts(fakeSupabase(() => ok([r])).sb, TODAY));
    expect(await fetchDailyCounts(fakeSupabase(() => ok([row, row])).sb, TODAY)).toEqual(BAD);
    const none = fakeSupabase();
    for (const day of ['2026-13-01', '', ' 2026-12-07', '2026-12-07T00:00:00Z']) expect(await fetchDailyCounts(none.sb, day)).toEqual({ ok: false, code: 'invalid_input' });
    expect(none.calls).toEqual([]);
  });

  it('fetchVocabulary reads the tags in order and checks their written form', async () => {
    const f = fakeSupabase(() => ok([{ tag: 'ocean_science' }, { tag: 'python' }]));
    expect(await fetchVocabulary(f.sb)).toEqual({ ok: true, value: ['ocean_science', 'python'] });
    expect(f.calls).toEqual([selectCall('connect_tag_vocabulary', 'tag', { order: [asc('tag')], range: FIRST_PAGE })]);
    await expectBad({ tag: 'python' }, [{ tag: 'Python' }, { tag: 'ocean science' }, { tag: '' }, { tag: 'a'.repeat(41) }, { tag: null }], (r) =>
      fetchVocabulary(fakeSupabase(() => ok([r])).sb),
    );
  });
});

// ───────────────────────────── 发布者 ─────────────────────────────

describe('publisher profile', () => {
  it('register and update send the four fields as typed (the database trims); empty optional ones as null', async () => {
    const f = fakeSupabase();
    const input: PublisherProfileInput = { displayName: '  Harbor Lab ', kind: 'nonprofit', organizationUrl: ' https://x.example ', description: 'About us' };
    expect(await registerPublisher(f.sb, input)).toEqual({ ok: true, value: null });
    expect(await updatePublisher(f.sb, PROFILE)).toEqual({ ok: true, value: null });
    expect(f.calls).toEqual([
      rpcCall('connect_register_publisher', { p_display_name: '  Harbor Lab ', p_kind: 'nonprofit', p_organization_url: ' https://x.example ', p_description: 'About us' }),
      rpcCall('connect_update_publisher', { p_display_name: 'Harbor Science Lab', p_kind: 'research_group', p_organization_url: null, p_description: null }),
    ]);
  });

  it('an invalid profile is refused without a request (invalid_input)', async () => {
    const f = fakeSupabase();
    const bad: Partial<PublisherProfileInput>[] = [
      { displayName: 'A' },
      { displayName: '   ' },
      { displayName: 'x'.repeat(81) },
      { kind: 'company' as PublisherProfileInput['kind'] },
      { organizationUrl: 'http://lab.example.org' },
      { organizationUrl: `https://${'a'.repeat(300)}` },
      { description: 'x'.repeat(1001) },
    ];
    for (const change of bad) {
      expect(await registerPublisher(f.sb, { ...PROFILE, ...change }), JSON.stringify(change)).toEqual({ ok: false, code: 'invalid_input' });
      expect(await updatePublisher(f.sb, { ...PROFILE, ...change }), JSON.stringify(change)).toEqual({ ok: false, code: 'invalid_input' });
    }
    expect(await registerPublisher(f.sb, null as unknown as PublisherProfileInput)).toEqual({ ok: false, code: 'invalid_input' });
    expect(f.calls).toEqual([]);
  });
});

describe('quests (publisher)', () => {
  it('fetchMyQuests reads the own quests, newest first (then by id), page by page, and checks every row', async () => {
    const f = fakeSupabase(() => ok([QUEST_ROW]));
    expect(await fetchMyQuests(f.sb, ME)).toEqual(listed([QUEST_ROW]));
    expect(f.calls).toEqual([
      selectCall('connect_quests', QUEST_COLUMNS, { filters: [eq('publisher_id', ME)], order: [desc('created_at'), asc('id')], range: FIRST_PAGE }),
    ]);
    await expectBad(
      QUEST_ROW,
      [
        { id: 'q1' },
        { publisher_id: OTHER },
        { status: 'archived' },
        { title: 5 },
        { category: 'party' },
        { format: 'unknown' },
        { start_date: 20270101 },
        { hours_per_week: '2' },
        { pay_usd: Number.NaN },
        { no_fee: null },
        { source_url: 5 },
        { created_at: null },
        { updated_at: '2026-12-07' },
        { submitted_at: 'yesterday' },
        { published_at: undefined },
      ],
      (r) => fetchMyQuests(fakeSupabase(() => ok([r])).sb, ME),
    );
    expect(await fetchMyQuests(fakeSupabase(() => ok({ rows: [] })).sb, ME)).toEqual(BAD);
    const none = fakeSupabase();
    expect(await fetchMyQuests(none.sb, 'me')).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });

  it('fetchMyQuests: dates and addresses the database stored are passed on as text', async () => {
    // Postgres keeps dates the client's calendar check refused (year 10000, BC) and URLs whose "\S" JS does not share.
    for (const change of [
      { start_date: '2027-02-30' },
      { end_date: '10000-01-01' },
      { deadline: '0044-03-15 BC' },
      { source_url: 'http://lab.example.org' },
      { source_url: 'https://lab.example.org/ quest' },
      { source_url: '﻿https://lab.example.org' },
    ]) {
      expect(await fetchMyQuests(fakeSupabase(() => ok([{ ...QUEST_ROW, ...change }])).sb, ME), JSON.stringify(change)).toEqual(listed([{ ...QUEST_ROW, ...change }]));
    }
  });

  it('only the listed columns reach the page, and timestamps stay exactly as received', async () => {
    const r = await fetchMyQuests(fakeSupabase(() => ok([{ ...QUEST_ROW, secret: 'x' }])).sb, ME);
    expect(r).toEqual(listed([QUEST_ROW]));
    if (r.ok) expect(r.value.rows[0].updated_at).toBe('2026-12-07T11:00:00.000001+00:00');
  });

  it('insertQuestDraft writes publisher_id and the 16 content columns (blanks as null) and returns the stored row', async () => {
    const f = fakeSupabase(() => ok(QUEST_ROW));
    const content = { ...CONTENT, location: '   ', category: '' as unknown as CloudQuestContent['category'], start_date: '' };
    expect(await insertQuestDraft(f.sb, ME, content)).toEqual({ ok: true, value: QUEST_ROW });
    expect(f.calls).toHaveLength(1);
    const call = f.calls[0];
    expect(call).toMatchObject({ kind: 'insert', target: 'connect_quests', columns: QUEST_COLUMNS, single: 'single', filters: [] });
    expect(Object.keys(call.values ?? {}).sort()).toEqual(['publisher_id', ...CLOUD_QUEST_CONTENT_FIELDS].sort());
    expect(call.values).toEqual({ publisher_id: ME, ...CONTENT, location: null, category: null, start_date: null });
  });

  it('insertQuestDraft: values the columns cannot hold are refused without a request; required fields are not needed for a draft', async () => {
    const f = fakeSupabase(() => ok(QUEST_ROW));
    const bad: Data[] = [
      { title: 'x'.repeat(121) },
      { category: 'party' },
      { format: 'remote' },
      { source_url: 'http://lab.example.org' },
      { start_date: '2027-02-30' },
      { start_date: '2027-03-01', end_date: '2027-02-01' },
      { hours_per_week: 0 },
      { hours_per_week: 169 },
      { pay_usd: -1 },
      { pay_usd: Number.POSITIVE_INFINITY },
      { hours_per_week: '2' },
      { no_fee: 'yes' },
      { no_upfront_payment: undefined },
      { title: 5 },
    ];
    for (const change of bad) {
      expect(await insertQuestDraft(f.sb, ME, { ...CONTENT, ...change } as CloudQuestContent), JSON.stringify(change)).toEqual({ ok: false, code: 'invalid_input' });
    }
    expect(await insertQuestDraft(f.sb, 'me', CONTENT)).toEqual({ ok: false, code: 'not_found' });
    expect(f.calls).toEqual([]);
    // 一份几乎是空的草稿可以存（提交时才要求填完整）。
    const empty = { ...Object.fromEntries(CLOUD_QUEST_CONTENT_FIELDS.map((k) => [k, null])), no_fee: false, no_upfront_payment: false } as CloudQuestContent;
    expect((await insertQuestDraft(f.sb, ME, empty)).ok).toBe(true);
    expect(f.calls).toHaveLength(1);
  });

  it('insertQuestDraft: the stored row must be this publisher’s draft', async () => {
    for (const row of [{ ...QUEST_ROW, publisher_id: OTHER }, { ...QUEST_ROW, status: 'in_review' }, [QUEST_ROW], null]) {
      expect(await insertQuestDraft(fakeSupabase(() => ok(row)).sb, ME, CONTENT), JSON.stringify(row)).toEqual(BAD);
    }
    // Not a publisher: a foreign-key error, not a connect code.
    expect(
      await insertQuestDraft(fakeSupabase(() => ({ data: null, error: { message: 'insert or update on table "connect_quests" violates foreign key constraint', code: '23503' } })).sb, ME, CONTENT),
    ).toEqual({ ok: false, code: 'error' });
  });

  it('updateQuestDraft writes only the 16 content columns of that quest; no row changed means it is no longer a draft', async () => {
    const f = fakeSupabase(() => ok([QUEST_ROW]));
    expect(await updateQuestDraft(f.sb, QUEST, CONTENT)).toEqual({ ok: true, value: QUEST_ROW });
    expect(f.calls).toEqual([
      { kind: 'update', target: 'connect_quests', values: { ...CONTENT }, columns: QUEST_COLUMNS, filters: [eq('id', QUEST)], order: [] },
    ]);
    expect(await updateQuestDraft(fakeSupabase(() => ok([])).sb, QUEST, CONTENT)).toEqual({ ok: false, code: 'bad_transition' });
    for (const rows of [[QUEST_ROW, QUEST_ROW], [{ ...QUEST_ROW, id: QUEST2 }], [{ ...QUEST_ROW, status: 'published' }], QUEST_ROW]) {
      expect(await updateQuestDraft(fakeSupabase(() => ok(rows)).sb, QUEST, CONTENT)).toEqual(BAD);
    }
    const none = fakeSupabase();
    expect(await updateQuestDraft(none.sb, 'q', CONTENT)).toEqual({ ok: false, code: 'not_found' });
    expect(await updateQuestDraft(none.sb, QUEST, { ...CONTENT, title: 'x'.repeat(121) })).toEqual({ ok: false, code: 'invalid_input' });
    expect(none.calls).toEqual([]);
  });

  it('submit / withdraw / delete pass the quest id; a non-uuid id is not_found without a request', async () => {
    const f = fakeSupabase();
    await submitQuest(f.sb, QUEST);
    await withdrawQuest(f.sb, QUEST);
    await deleteQuest(f.sb, QUEST);
    expect(f.calls).toEqual([
      rpcCall('connect_submit_quest', { p_quest: QUEST }),
      rpcCall('connect_withdraw_quest', { p_quest: QUEST }),
      rpcCall('connect_delete_quest', { p_quest: QUEST }),
    ]);
    const none = fakeSupabase();
    for (const run of [submitQuest, withdrawQuest, deleteQuest]) expect(await run(none.sb, 'not-an-id')).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });
});

describe('talent cards and invitations (publisher)', () => {
  it('fetchTalentCards: the visible cards, newest first, without the caller’s own card and without anything but the card columns', async () => {
    const f = fakeSupabase((c) =>
      ok(c.target === 'connect_talent_settings' ? { share_handle: HANDLE2 } : [{ ...CARD_ROW, account_id: ME }, { ...CARD_ROW, share_handle: HANDLE2 }]),
    );
    expect(await fetchTalentCards(f.sb)).toEqual(listed([CARD_ROW]));
    expect(f.calls).toEqual([
      selectCall('connect_talent_settings', 'share_handle', { single: 'maybe' }),
      selectCall('connect_talent_cards', CARD_COLUMNS, { order: [desc('updated_on'), asc('share_handle')], range: FIRST_PAGE }),
    ]);
    const notShared = { share_handle: HANDLE, skills: null, interests: null, evidence: null, collaboration_note: null, updated_on: TODAY };
    expect(await fetchTalentCards(fakeSupabase((c) => ok(c.target === 'connect_talent_cards' ? [notShared] : null)).sb)).toEqual(listed([notShared]));
    await expectBad(
      CARD_ROW,
      [
        { share_handle: 'h' },
        { skills: [{ name: 'Python', level: 'beginner' }] },
        { skills: [{ name: 'python', level: 'expert' }] },
        { skills: 'python' },
        { interests: ['ocean science'] },
        { evidence: [{ kind: 'project', status: 'reviewed', skills: [] }] },
        { evidence: [{ kind: 'diary', status: 'self_reported', skills: [] }] },
        { evidence: [{ kind: 'project', status: 'self_reported', skills: 'python' }] },
        { collaboration_note: 5 },
        { updated_on: null },
      ],
      (r) => fetchTalentCards(fakeSupabase((c) => ok(c.target === 'connect_talent_cards' ? [r] : null)).sb),
    );
    expect(await fetchTalentCards(fakeSupabase(() => ok({ share_handle: 'x' })).sb)).toEqual(BAD);
  });

  it('fetchSentInvitations: the caller’s own sent invitations (needs a session), newest first, without the publisher id', async () => {
    const row = { id: INVITATION, publisher_id: ME, share_handle: HANDLE, quest_id: QUEST, status: 'withdrawn', sent_at: TS, responded_at: null };
    const f = fakeSupabase(() => ok([row]), { session: ME });
    expect(await fetchSentInvitations(f.sb)).toEqual(
      listed([{ id: INVITATION, share_handle: HANDLE, quest_id: QUEST, status: 'withdrawn', sent_at: TS, responded_at: null }]),
    );
    expect(f.calls).toEqual([
      selectCall('connect_invitations', 'id, publisher_id, share_handle, quest_id, status, sent_at, responded_at', {
        filters: [eq('publisher_id', ME)],
        order: [desc('sent_at'), asc('id')],
        range: FIRST_PAGE,
      }),
    ]);
    await expectBad(row, [{ publisher_id: OTHER }, { status: 'lost' }, { share_handle: null }, { sent_at: null }, { responded_at: 'now' }], (r) =>
      fetchSentInvitations(fakeSupabase(() => ok([r]), { session: ME }).sb),
    );
    const out = fakeSupabase();
    expect(await fetchSentInvitations(out.sb)).toEqual({ ok: false, code: 'not_signed_in' });
    expect(out.calls).toEqual([]);
  });

  it('sendInvitation / withdrawInvitation pass the ids; ids that cannot exist get the database’s code without a request', async () => {
    const f = fakeSupabase((c) => ok(c.target === 'connect_send_invitation' ? INVITATION : null));
    expect(await sendInvitation(f.sb, HANDLE, QUEST)).toEqual({ ok: true, value: INVITATION });
    expect(await withdrawInvitation(f.sb, INVITATION)).toEqual({ ok: true, value: null });
    expect(f.calls).toEqual([
      rpcCall('connect_send_invitation', { p_share_handle: HANDLE, p_quest: QUEST }),
      rpcCall('connect_withdraw_invitation', { p_invitation: INVITATION }),
    ]);
    const none = fakeSupabase();
    expect(await sendInvitation(none.sb, HANDLE, 'q')).toEqual({ ok: false, code: 'quest_required' });
    expect(await sendInvitation(none.sb, 'h', QUEST)).toEqual({ ok: false, code: 'nothing_shared' });
    expect(await withdrawInvitation(none.sb, 'i')).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });
});

// ───────────────────────────── 学生 / 任何账号 ─────────────────────────────

describe('published quests and the inbox', () => {
  it('fetchPublishedQuests checks every row: complete content, a link as text, verified publisher fields; read page by page', async () => {
    const f = fakeSupabase(() => ok([PUBLISHED_ROW]));
    expect(await fetchPublishedQuests(f.sb)).toEqual({ ok: true, value: [PUBLISHED_ROW] });
    expect(f.calls).toEqual([{ ...rpcCall('connect_published_quests', {}), order: [desc('published_at'), asc('id')], range: FIRST_PAGE }]);
    // Text the database stored is passed on; the page decides whether an address becomes a link.
    for (const change of [{ start_date: '2027-1-1' }, { deadline: '10000-01-01' }, { source_url: 'javascript:alert(1)' }, { source_url: 'https://x.example/ ' }]) {
      expect(await fetchPublishedQuests(fakeSupabase(() => ok([{ ...PUBLISHED_ROW, ...change }])).sb), JSON.stringify(change)).toEqual({
        ok: true,
        value: [{ ...PUBLISHED_ROW, ...change }],
      });
    }
    await expectBad(
      PUBLISHED_ROW,
      [
        { id: null },
        { title: null },
        { goal: undefined },
        { category: 'party' },
        { format: 'unknown' },
        { location: 3 },
        { deadline: null },
        { start_date: 1 },
        { hours_per_week: '4' },
        { source_url: null },
        { published_at: '2026-12-07' },
        { publisher_id: 'p' },
        { publisher_name: null },
        { publisher_kind: 'company' },
      ],
      (r) => fetchPublishedQuests(fakeSupabase(() => ok([r])).sb),
    );
    expect(await fetchPublishedQuests(fakeSupabase(() => refused('no_account')).sb)).toEqual({ ok: false, code: 'no_account' });
  });

  it('fetchMyInvitations keeps the raw statuses and the nulls; a withdrawn row is a bad response; read page by page', async () => {
    const hidden = { ...MY_INVITATION_ROW, id: '33333333-3333-4333-8333-333333333334', quest_title: null, quest_deadline: null, quest_source_url: null, quest_status: 'removed', publisher_name: null, publisher_kind: null, publisher_status: 'suspended', status: 'accepted', responded_at: TS2 };
    const f = fakeSupabase(() => ok([MY_INVITATION_ROW, hidden]));
    expect(await fetchMyInvitations(f.sb)).toEqual({ ok: true, value: [MY_INVITATION_ROW, hidden] });
    expect(f.calls).toEqual([{ ...rpcCall('connect_my_invitations', {}), order: [desc('sent_at'), asc('id')], range: FIRST_PAGE }]);
    const odd = { ...MY_INVITATION_ROW, quest_source_url: 'ftp://x', quest_deadline: TS };
    expect(await fetchMyInvitations(fakeSupabase(() => ok([odd])).sb)).toEqual({ ok: true, value: [odd] });
    await expectBad(
      MY_INVITATION_ROW,
      [
        { status: 'withdrawn' },
        { status: 'maybe' },
        { quest_source_url: 4 },
        { quest_status: 'archived' },
        { publisher_status: 'banned' },
        { publisher_kind: 'company' },
        { quest_deadline: false },
        { sent_at: null },
        { student_contact: undefined, quest_id: 'q' },
      ],
      (r) => fetchMyInvitations(fakeSupabase(() => ok([r])).sb),
    );
  });

  it('respondInvitation passes the id and the action; an unknown action is bad_action without a request', async () => {
    const f = fakeSupabase();
    for (const action of ['accept', 'decline', 'block'] as const) await respondInvitation(f.sb, INVITATION, action);
    expect(f.calls).toEqual(['accept', 'decline', 'block'].map((a) => rpcCall('connect_respond_invitation', { p_invitation: INVITATION, p_action: a })));
    const none = fakeSupabase();
    expect(await respondInvitation(none.sb, INVITATION, 'ignore' as 'accept')).toEqual({ ok: false, code: 'bad_action' });
    expect(await respondInvitation(none.sb, 'i', 'decline')).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });
});

describe('sharing settings (student)', () => {
  it('fetchMyTalentSettings: null before the first save, else the checked row', async () => {
    const f = fakeSupabase(() => ok(SETTINGS_ROW));
    expect(await fetchMyTalentSettings(f.sb)).toEqual({ ok: true, value: SETTINGS_ROW });
    expect(f.calls).toEqual([
      selectCall(
        'connect_talent_settings',
        'account_id, share_handle, sharing_on, share_skills, skills, share_interests, interests, share_evidence, evidence, share_note, collaboration_note, locked_by_review, updated_at',
        { single: 'maybe' },
      ),
    ]);
    expect(await fetchMyTalentSettings(fakeSupabase(() => ok(null)).sb)).toEqual({ ok: true, value: null });
    await expectBad(
      SETTINGS_ROW,
      [
        { account_id: null },
        { share_handle: 'h' },
        { sharing_on: 'true' },
        { share_note: null },
        { skills: null },
        { interests: [3] },
        { evidence: [{ kind: 'project', status: 'evidence_attached', skills: [] }] },
        { locked_by_review: undefined },
        { updated_at: 12 },
      ],
      (r) => fetchMyTalentSettings(fakeSupabase(() => ok(r)).sb),
    );
  });

  it('fetchMyTalentCard: looks up the own handle, then that one card', async () => {
    const f = fakeSupabase((c) => ok(c.target === 'connect_talent_settings' ? { share_handle: HANDLE } : CARD_ROW));
    expect(await fetchMyTalentCard(f.sb)).toEqual({ ok: true, value: CARD_ROW });
    expect(f.calls).toEqual([
      selectCall('connect_talent_settings', 'share_handle', { single: 'maybe' }),
      selectCall('connect_talent_cards', CARD_COLUMNS, { filters: [eq('share_handle', HANDLE)], single: 'maybe' }),
    ]);
    const noSettings = fakeSupabase(() => ok(null));
    expect(await fetchMyTalentCard(noSettings.sb)).toEqual({ ok: true, value: null });
    expect(noSettings.calls).toHaveLength(1);
    expect(await fetchMyTalentCard(fakeSupabase((c) => ok(c.target === 'connect_talent_settings' ? { share_handle: HANDLE } : null)).sb)).toEqual({ ok: true, value: null });
    expect(await fetchMyTalentCard(fakeSupabase((c) => ok(c.target === 'connect_talent_settings' ? { share_handle: HANDLE2 } : CARD_ROW)).sb)).toEqual(BAD);
  });

  it('saveTalentSettings sends exactly the nine keys and true only when confirmedWithAdult is exactly true', async () => {
    const f = fakeSupabase();
    await saveTalentSettings(f.sb, SETTINGS, true);
    await saveTalentSettings(f.sb, SETTINGS, false);
    await saveTalentSettings(f.sb, SETTINGS, 'yes' as unknown as boolean);
    expect(f.calls.map((c) => c.args)).toEqual([
      { p_settings: SETTINGS, p_confirmed_with_adult: true },
      { p_settings: SETTINGS, p_confirmed_with_adult: false },
      { p_settings: SETTINGS, p_confirmed_with_adult: false },
    ]);
    expect(Object.keys(f.calls[0].args?.p_settings as object).sort()).toEqual(
      ['collaboration_note', 'evidence', 'interests', 'share_evidence', 'share_interests', 'share_note', 'share_skills', 'sharing_on', 'skills'],
    );
  });

  it('saveTalentSettings: a wrong shape or a note that looks like contact details is refused without a request; tags are left to the database', async () => {
    const f = fakeSupabase();
    const wrong: unknown[] = [
      { ...SETTINGS, extra: true },
      { ...SETTINGS, sharing_on: 'yes' },
      { ...SETTINGS, skills: [{ name: 'python', level: 'beginner', title: 'My project' }] },
      { ...SETTINGS, evidence: [{ kind: 'project', status: 'reviewed', skills: [] }] },
      null,
    ];
    for (const s of wrong) expect(await saveTalentSettings(f.sb, s as CloudTalentSettings, true), JSON.stringify(s)).toEqual({ ok: false, code: 'invalid_input' });
    expect(await saveTalentSettings(f.sb, { ...SETTINGS, share_note: true, collaboration_note: 'Write to jane at gmail dot com' }, true)).toEqual({
      ok: false,
      code: 'contact_details',
    });
    expect(f.calls).toEqual([]);
    // A tag the bundled vocabulary does not know: the database's vocabulary may have it, so the request goes out.
    expect(await saveTalentSettings(f.sb, { ...SETTINGS, interests: ['underwater_basket_weaving'] }, false)).toEqual({ ok: true, value: null });
    expect(f.calls).toHaveLength(1);
    expect(await saveTalentSettings(fakeSupabase(() => refused('tag_not_allowed')).sb, { ...SETTINGS, interests: ['underwater_basket_weaving'] }, false)).toEqual({
      ok: false,
      code: 'tag_not_allowed',
    });
  });

  it('stopSharing / deleteTalentSettings take no parameters', async () => {
    const f = fakeSupabase();
    expect(await stopSharing(f.sb)).toEqual({ ok: true, value: null });
    expect(await deleteTalentSettings(f.sb)).toEqual({ ok: true, value: null });
    expect(f.calls).toEqual([rpcCall('connect_stop_sharing', {}), rpcCall('connect_delete_talent_settings', {})]);
  });
});

describe('blocks and reports (student / any account)', () => {
  it('fetchMyBlocks: the blocks, then the names of those publishers that are verified now', async () => {
    const blocks = [
      { share_handle: HANDLE, publisher_id: OTHER, created_at: TS2 },
      { share_handle: HANDLE, publisher_id: ME, created_at: TS },
      { share_handle: HANDLE, publisher_id: QUEST, created_at: TS },
    ];
    const pubs = [
      { account_id: OTHER, display_name: 'Harbor Science Lab', status: 'verified' },
      { account_id: ME, display_name: 'Hidden Name', status: 'suspended' },
    ];
    const f = fakeSupabase((c) => ok(c.target === 'connect_blocks' ? blocks : pubs));
    expect(await fetchMyBlocks(f.sb)).toEqual({
      ok: true,
      value: [
        { publisher_id: OTHER, publisher_name: 'Harbor Science Lab', created_at: TS2 },
        { publisher_id: ME, publisher_name: null, created_at: TS },
        { publisher_id: QUEST, publisher_name: null, created_at: TS },
      ],
    });
    expect(f.calls).toEqual([
      selectCall('connect_blocks', 'share_handle, publisher_id, created_at', { order: [desc('created_at'), asc('publisher_id')], range: FIRST_PAGE }),
      selectCall('connect_publishers', 'account_id, display_name, status', { filters: [{ op: 'in', column: 'account_id', value: [OTHER, ME, QUEST] }] }),
    ]);
    const empty = fakeSupabase(() => ok([]));
    expect(await fetchMyBlocks(empty.sb)).toEqual({ ok: true, value: [] });
    expect(empty.calls).toHaveLength(1);
    expect(await fetchMyBlocks(fakeSupabase(() => ok([{ ...blocks[0], publisher_id: 'p' }])).sb)).toEqual(BAD);
    expect(await fetchMyBlocks(fakeSupabase((c) => ok(c.target === 'connect_blocks' ? blocks : [{ ...pubs[0], status: 'gone' }])).sb)).toEqual(BAD);
    // More publisher rows than ids asked for: not an answer to this question.
    expect(await fetchMyBlocks(fakeSupabase((c) => ok(c.target === 'connect_blocks' ? [blocks[0]] : pubs)).sb)).toEqual(BAD);
  });

  it('fetchMyBlocks: the names are read in groups of 100 ids (the ids travel in the address)', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `00000000-0000-4000-8000-${String(1000 + i).padStart(12, '0')}`);
    const blocks = ids.map((id) => ({ share_handle: HANDLE, publisher_id: id, created_at: TS }));
    const f = fakeSupabase((c) => {
      if (c.target === 'connect_blocks') return ok(rangeOf(blocks, c));
      const asked = c.filters[0].value as string[];
      return ok(asked.map((id) => ({ account_id: id, display_name: `Lab ${id.slice(-4)}`, status: 'verified' })));
    });
    const r = await fetchMyBlocks(f.sb);
    expect(r.ok && r.value.length).toBe(250);
    expect(r.ok && r.value.every((b) => b.publisher_name === `Lab ${b.publisher_id.slice(-4)}`)).toBe(true);
    const groups = f.calls.filter((c) => c.target === 'connect_publishers').map((c) => (c.filters[0].value as string[]).length);
    expect(groups).toEqual([CONNECT_IN_CHUNK, CONNECT_IN_CHUNK, 50]);
  });

  it('unblockPublisher passes the publisher id', async () => {
    const f = fakeSupabase();
    await unblockPublisher(f.sb, OTHER);
    expect(f.calls).toEqual([rpcCall('connect_unblock_publisher', { p_publisher: OTHER })]);
    expect(await unblockPublisher(f.sb, 'p')).toEqual({ ok: false, code: 'not_found' });
    expect(f.calls).toHaveLength(1);
  });

  it('fileReport passes the four parameters; bad reason, long details, unknown kind or a non-uuid target are refused without a request', async () => {
    const f = fakeSupabase(() => ok(REPORT));
    expect(await fileReport(f.sb, { targetKind: 'talent_card', targetId: HANDLE, reason: 'asks_for_contact', details: ' It asks for a phone number. ' })).toEqual({
      ok: true,
      value: REPORT,
    });
    expect(await fileReport(f.sb, { targetKind: 'publisher', targetId: OTHER, reason: 'other', details: null })).toEqual({ ok: true, value: REPORT });
    expect(f.calls).toEqual([
      rpcCall('connect_file_report', { p_target_kind: 'talent_card', p_target_id: HANDLE, p_reason: 'asks_for_contact', p_details: ' It asks for a phone number. ' }),
      rpcCall('connect_file_report', { p_target_kind: 'publisher', p_target_id: OTHER, p_reason: 'other', p_details: null }),
    ]);
    const none = fakeSupabase();
    const base = { targetKind: 'quest', targetId: QUEST, reason: 'spam', details: null } as const;
    expect(await fileReport(none.sb, { ...base, reason: 'rude' as 'spam' })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await fileReport(none.sb, { ...base, details: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await fileReport(none.sb, { ...base, targetKind: 'comment' as 'quest' })).toEqual({ ok: false, code: 'bad_target' });
    expect(await fileReport(none.sb, { ...base, targetId: 'q' })).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
    // 1000 characters after trimming the spaces is allowed.
    expect((await fileReport(f.sb, { ...base, details: `  ${'x'.repeat(1000)}  ` })).ok).toBe(true);
  });

  it('fetchMyReports: the own reports with the status folded to open / closed (never upheld or dismissed)', async () => {
    const rows = [
      { id: REPORT, reporter_id: ME, target_kind: 'quest', reason: 'spam', status: 'open', created_at: TS2 },
      { id: QUEST, reporter_id: ME, target_kind: 'invitation', reason: 'misleading', status: 'upheld', created_at: TS },
      { id: QUEST2, reporter_id: ME, target_kind: 'talent_card', reason: 'other', status: 'dismissed', created_at: TS },
    ];
    const f = fakeSupabase(() => ok(rows));
    const r = await fetchMyReports(f.sb, ME);
    expect(r).toEqual({
      ok: true,
      value: [
        { id: REPORT, target_kind: 'quest', reason: 'spam', status: 'open', created_at: TS2 },
        { id: QUEST, target_kind: 'invitation', reason: 'misleading', status: 'closed', created_at: TS },
        { id: QUEST2, target_kind: 'talent_card', reason: 'other', status: 'closed', created_at: TS },
      ],
    });
    expect(JSON.stringify(r)).not.toMatch(/upheld|dismissed/);
    expect(f.calls).toEqual([
      selectCall('connect_reports', 'id, reporter_id, target_kind, reason, status, created_at', {
        filters: [eq('reporter_id', ME)],
        order: [desc('created_at'), asc('id')],
        range: FIRST_PAGE,
      }),
    ]);
    await expectBad(rows[0], [{ reporter_id: OTHER }, { status: 'closed' }, { reason: 'rude' }, { target_kind: 'comment' }], (row) =>
      fetchMyReports(fakeSupabase(() => ok([row])).sb, ME),
    );
    expect(await fetchMyReports(fakeSupabase().sb, 'me')).toEqual({ ok: false, code: 'not_found' });
  });
});

// ───────────────────────────── 审核人 ─────────────────────────────

describe('reviewer', () => {
  it('fetchPublishersForReview reads one status, oldest change first (then by account), page by page', async () => {
    const row = { ...PUBLISHER_ROW, status: 'unverified', verified_at: null };
    const f = fakeSupabase(() => ok([row]));
    expect(await fetchPublishersForReview(f.sb, 'unverified')).toEqual(reviewed([row]));
    expect(f.calls).toEqual([
      selectCall('connect_publishers', PUBLISHER_COLUMNS, { filters: [eq('status', 'unverified')], order: [asc('updated_at'), asc('account_id')], range: FIRST_PAGE }),
    ]);
    expect(await fetchPublishersForReview(fakeSupabase().sb, 'pending' as 'verified')).toEqual({ ok: false, code: 'invalid_input' });
    expect(await fetchPublishersForReview(fakeSupabase(() => ok({ rows: [] })).sb, 'unverified')).toEqual(BAD);
  });

  it('fetchPublishersForReview: a row the client cannot read is counted, not shown, and the queue still loads (B1)', async () => {
    const honest = { ...PUBLISHER_ROW, account_id: OTHER, status: 'unverified', verified_at: null };
    const odd = { ...honest, account_id: ME, organization_url: 'https://evil.example ', description: '﻿' };
    // Each row is another publisher (one account is one row: the same key twice would be one row read twice, R2-2).
    const another = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const broken = [{ ...honest, account_id: 'p' }, { ...honest, account_id: another(3), status: 'verified' }, { ...honest, account_id: another(4), updated_at: 'now' }, 'not a row'];
    const r = await fetchPublishersForReview(fakeSupabase(() => ok([odd, ...broken, honest])).sb, 'unverified');
    expect(r).toEqual(reviewed([odd, honest], broken.length));
  });

  // connect_0004 改了这一条：多传 p_reason；没选原因是 reason_required（以前没写说明是 note_required），说明都可以不写。
  it('reviewPublisher: verify sends the seen updated_at byte for byte; other decisions send null for it; the reason goes as p_reason', async () => {
    const f = fakeSupabase();
    await reviewPublisher(f.sb, { accountId: OTHER, decision: 'verify', reason: null, note: null, seenUpdatedAt: TS });
    await reviewPublisher(f.sb, { accountId: OTHER, decision: 'suspend', reason: 'rules_broken', note: 'Asked for a fee.', seenUpdatedAt: TS });
    await reviewPublisher(f.sb, { accountId: OTHER, decision: 'reinstate', reason: null, note: 'Appeal accepted.', seenUpdatedAt: null });
    await reviewPublisher(f.sb, { accountId: OTHER, decision: 'unverify', reason: 'website_mismatch', note: '  ', seenUpdatedAt: null });
    expect(f.calls).toEqual([
      rpcCall('connect_review_publisher', {
        p_account: OTHER,
        p_decision: 'verify',
        p_reason: null,
        p_note: null,
        p_seen_updated_at: '2026-12-07T10:34:22.123456+00:00',
      }),
      rpcCall('connect_review_publisher', { p_account: OTHER, p_decision: 'suspend', p_reason: 'rules_broken', p_note: 'Asked for a fee.', p_seen_updated_at: null }),
      rpcCall('connect_review_publisher', { p_account: OTHER, p_decision: 'reinstate', p_reason: null, p_note: 'Appeal accepted.', p_seen_updated_at: null }),
      rpcCall('connect_review_publisher', { p_account: OTHER, p_decision: 'unverify', p_reason: 'website_mismatch', p_note: '  ', p_seen_updated_at: null }),
    ]);
    const none = fakeSupabase();
    const base = { accountId: OTHER, decision: 'verify', reason: null, note: null, seenUpdatedAt: TS } as const;
    expect(await reviewPublisher(none.sb, { ...base, seenUpdatedAt: null })).toEqual({ ok: false, code: 'stale' });
    expect(await reviewPublisher(none.sb, { ...base, seenUpdatedAt: 'yesterday' })).toEqual({ ok: false, code: 'stale' });
    expect(await reviewPublisher(none.sb, { ...base, decision: 'unverify', note: '   ' })).toEqual({ ok: false, code: 'reason_required' });
    expect(await reviewPublisher(none.sb, { ...base, decision: 'suspend', note: 'Asked for a fee.' })).toEqual({ ok: false, code: 'reason_required' });
    // 自动原因、不认识的值都不是审核人可选的。
    for (const reason of ['upheld_reports', 'reinstated', 'other', '']) {
      expect(await reviewPublisher(none.sb, { ...base, decision: 'suspend', reason: reason as 'rules_broken' }), reason).toEqual({ ok: false, code: 'reason_required' });
    }
    expect(await reviewPublisher(none.sb, { ...base, reason: 'rules_broken' })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await reviewPublisher(none.sb, { ...base, decision: 'reinstate', reason: 'rules_broken' })).toEqual({ ok: false, code: 'invalid_input' });
    // 顺序与数据库相同：stale → 原因 → 说明。
    expect(await reviewPublisher(none.sb, { ...base, seenUpdatedAt: null, reason: 'rules_broken' })).toEqual({ ok: false, code: 'stale' });
    expect(await reviewPublisher(none.sb, { ...base, decision: 'suspend', note: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'reason_required' });
    expect(await reviewPublisher(none.sb, { ...base, note: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await reviewPublisher(none.sb, { ...base, decision: 'ban' as 'verify' })).toEqual({ ok: false, code: 'bad_transition' });
    expect(await reviewPublisher(none.sb, { ...base, accountId: 'p' })).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });

  it('fetchQuestsForReview: one status (in review oldest first, published newest first) with each publisher’s name, kind and status', async () => {
    const inReview = { ...QUEST_ROW, publisher_id: OTHER, status: 'in_review', submitted_at: TS, first_submitted_at: TS };
    const orphan = { ...inReview, id: QUEST2, publisher_id: ME };
    const f = fakeSupabase((c) =>
      ok(c.target === 'connect_quests' ? [inReview, orphan] : [{ account_id: OTHER, display_name: 'Harbor Science Lab', kind: 'research_group', status: 'verified' }]),
    );
    expect(await fetchQuestsForReview(f.sb, 'in_review')).toEqual(
      reviewed([
        { ...inReview, publisher: { display_name: 'Harbor Science Lab', kind: 'research_group', status: 'verified' } },
        { ...orphan, publisher: null },
      ]),
    );
    expect(f.calls).toEqual([
      selectCall('connect_quests', QUEST_COLUMNS, { filters: [eq('status', 'in_review')], order: [asc('submitted_at'), asc('id')], range: FIRST_PAGE }),
      selectCall('connect_publishers', 'account_id, display_name, kind, status', { filters: [{ op: 'in', column: 'account_id', value: [OTHER, ME] }] }),
    ]);
    const published = fakeSupabase(() => ok([]));
    expect(await fetchQuestsForReview(published.sb, 'published')).toEqual(reviewed([]));
    expect(published.calls).toEqual([
      selectCall('connect_quests', QUEST_COLUMNS, { filters: [eq('status', 'published')], order: [desc('published_at'), asc('id')], range: FIRST_PAGE }),
    ]);
    expect(await fetchQuestsForReview(fakeSupabase().sb, 'draft' as 'published')).toEqual({ ok: false, code: 'invalid_input' });
  });

  it('fetchQuestsForReview: unreadable quests are counted, an unreadable publisher row is shown as no publisher (B1)', async () => {
    const inReview = { ...QUEST_ROW, publisher_id: OTHER, status: 'in_review', submitted_at: TS, first_submitted_at: TS };
    const odd = { ...inReview, id: QUEST2, end_date: '10000-01-01', source_url: 'https://lab.example.org/ ' };
    const f = fakeSupabase((c) =>
      ok(
        c.target === 'connect_quests'
          ? [{ ...QUEST_ROW, id: '11111111-1111-4111-8111-111111111113' }, odd, { ...inReview, id: 'q' }, inReview]
          : [{ account_id: OTHER, display_name: 'Lab', kind: 'company', status: 'verified' }],
      ),
    );
    expect(await fetchQuestsForReview(f.sb, 'in_review')).toEqual(
      reviewed(
        [
          { ...odd, publisher: null },
          { ...inReview, publisher: null },
        ],
        2,
      ),
    );
  });

  // connect_0004 改了这一条：多传 p_reason；没选原因是 reason_required（以前没写说明是 note_required），说明都可以不写。
  it('reviewQuest: approve / reject send the seen submitted_at byte for byte; remove sends null; the reason goes as p_reason', async () => {
    const f = fakeSupabase();
    await reviewQuest(f.sb, { questId: QUEST, decision: 'approve', reason: null, note: null, seenSubmittedAt: TS });
    await reviewQuest(f.sb, { questId: QUEST, decision: 'reject', reason: 'missing_information', note: 'Missing details.', seenSubmittedAt: TS2 });
    await reviewQuest(f.sb, { questId: QUEST, decision: 'remove', reason: 'fee_or_upfront_payment', note: null, seenSubmittedAt: TS });
    expect(f.calls).toEqual([
      rpcCall('connect_review_quest', { p_quest: QUEST, p_decision: 'approve', p_reason: null, p_note: null, p_seen_submitted_at: TS }),
      rpcCall('connect_review_quest', { p_quest: QUEST, p_decision: 'reject', p_reason: 'missing_information', p_note: 'Missing details.', p_seen_submitted_at: TS2 }),
      rpcCall('connect_review_quest', { p_quest: QUEST, p_decision: 'remove', p_reason: 'fee_or_upfront_payment', p_note: null, p_seen_submitted_at: null }),
    ]);
    const none = fakeSupabase();
    const base = { questId: QUEST, decision: 'approve', reason: null, note: null, seenSubmittedAt: TS } as const;
    expect(await reviewQuest(none.sb, { ...base, seenSubmittedAt: null })).toEqual({ ok: false, code: 'stale' });
    expect(await reviewQuest(none.sb, { ...base, decision: 'reject', note: 'Missing details.' })).toEqual({ ok: false, code: 'reason_required' });
    expect(await reviewQuest(none.sb, { ...base, decision: 'remove', note: ' ', seenSubmittedAt: null })).toEqual({ ok: false, code: 'reason_required' });
    for (const reason of ['upheld_report', 'other', '']) {
      expect(await reviewQuest(none.sb, { ...base, decision: 'reject', reason: reason as 'duplicate' }), reason).toEqual({ ok: false, code: 'reason_required' });
    }
    expect(await reviewQuest(none.sb, { ...base, reason: 'duplicate' })).toEqual({ ok: false, code: 'invalid_input' });
    // 顺序与数据库相同：stale → 原因 → 说明。截止日期、发布者状态只有数据库知道（not_verified、deadline_passed 照传）。
    expect(await reviewQuest(none.sb, { ...base, seenSubmittedAt: null, reason: 'duplicate' })).toEqual({ ok: false, code: 'stale' });
    expect(await reviewQuest(none.sb, { ...base, decision: 'reject', note: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'reason_required' });
    expect(await reviewQuest(none.sb, { ...base, note: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await reviewQuest(fakeSupabase(() => refused('deadline_passed')).sb, base)).toEqual({ ok: false, code: 'deadline_passed' });
    expect(await reviewQuest(none.sb, { ...base, decision: 'publish' as 'approve' })).toEqual({ ok: false, code: 'bad_transition' });
    expect(await reviewQuest(none.sb, { ...base, questId: 'q' })).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });

  it('fetchOpenReports lists the twelve readable columns (never * and never the snapshot), oldest first, page by page', async () => {
    const f = fakeSupabase(() => ok([REPORT_ROW]));
    expect(await fetchOpenReports(f.sb)).toEqual(reviewed([REPORT_ROW]));
    expect(f.calls).toEqual([
      selectCall('connect_reports', REPORT_COLUMNS, { filters: [eq('status', 'open')], order: [asc('created_at'), asc('id')], range: FIRST_PAGE }),
    ]);
    expect(f.calls[0].columns).not.toMatch(/snapshot|\*/);
    // A row that cannot be read is counted; the rest of the queue still loads.
    for (const change of [{ status: 'upheld' }, { reporter_id: 'r' }, { target_kind: 'comment' }, { share_handle: 4 }, { handled_at: 'later' }]) {
      const other = { ...REPORT_ROW, id: '44444444-4444-4444-8444-444444444445', ...change };
      expect(await fetchOpenReports(fakeSupabase(() => ok([other, REPORT_ROW])).sb), JSON.stringify(change)).toEqual(reviewed([REPORT_ROW], 1));
    }
    const card = { ...REPORT_ROW, target_kind: 'talent_card', target_id: HANDLE, publisher_id: null, quest_id: null, share_handle: HANDLE, reporter_id: null };
    expect(await fetchOpenReports(fakeSupabase(() => ok([card])).sb)).toEqual(reviewed([card]));
    expect(await fetchOpenReports(fakeSupabase(() => ok('rows')).sb)).toEqual(BAD);
  });

  it('fetchReportSnapshot recognises the three shapes by their keys; JSON null is null; anything else is a bad response', async () => {
    const publisher = { display_name: null, kind: null, organization_url: null, description: null };
    const quest = {
      title: 'Ocean data helper',
      goal: 'Goal',
      category: 'research',
      eligibility: 'All',
      format: 'online',
      location: null,
      schedule: 'Weekends',
      start_date: null,
      end_date: '2027-02-01',
      hours_per_week: 3,
      compensation: 'Unpaid',
      pay_usd: null,
      deadline: '2027-01-01',
      source_url: 'https://lab.example.org/quest',
      publisher_display_name: 'Harbor Science Lab',
    };
    const card = { skills: [{ name: 'python', level: 'advanced' }], interests: null, evidence: null, collaboration_note: null };
    const f = fakeSupabase(() => ok(quest));
    expect(await fetchReportSnapshot(f.sb, REPORT)).toEqual({ ok: true, value: { shape: 'quest', snapshot: quest } });
    expect(f.calls).toEqual([rpcCall('connect_report_snapshot', { p_report: REPORT })]);
    expect(await fetchReportSnapshot(fakeSupabase(() => ok(publisher)).sb, REPORT)).toEqual({ ok: true, value: { shape: 'publisher', snapshot: publisher } });
    expect(await fetchReportSnapshot(fakeSupabase(() => ok(card)).sb, REPORT)).toEqual({ ok: true, value: { shape: 'talent_card', snapshot: card } });
    expect(await fetchReportSnapshot(fakeSupabase(() => ok(null)).sb, REPORT)).toEqual({ ok: true, value: null });
    // What the database stored is shown as text (the page decides about links).
    const odd = { ...quest, source_url: 'javascript:x', deadline: '0044-03-15 BC' };
    expect(await fetchReportSnapshot(fakeSupabase(() => ok(odd)).sb, REPORT)).toEqual({ ok: true, value: { shape: 'quest', snapshot: odd } });
    for (const bad of [
      'text',
      [],
      {},
      { ...publisher, extra: 1 },
      { ...publisher, kind: 'company' },
      { ...quest, source_url: 7 },
      { ...quest, publisher_display_name: undefined },
      { ...quest, hours_per_week: '3' },
      { ...card, skills: [{ name: 'Python', level: 'advanced' }] },
      { ...card, collaboration_note: 4 },
    ]) {
      expect(await fetchReportSnapshot(fakeSupabase(() => ok(bad)).sb, REPORT), JSON.stringify(bad)).toEqual(BAD);
    }
    expect(await fetchReportSnapshot(fakeSupabase().sb, 'r')).toEqual({ ok: false, code: 'not_found' });
  });

  it('handleReport: both decisions need a note', async () => {
    const f = fakeSupabase();
    await handleReport(f.sb, { reportId: REPORT, decision: 'uphold', note: 'Confirmed.' });
    expect(f.calls).toEqual([rpcCall('connect_handle_report', { p_report: REPORT, p_decision: 'uphold', p_note: 'Confirmed.' })]);
    const none = fakeSupabase();
    expect(await handleReport(none.sb, { reportId: REPORT, decision: 'dismiss', note: '  ' })).toEqual({ ok: false, code: 'note_required' });
    expect(await handleReport(none.sb, { reportId: REPORT, decision: 'uphold', note: null as unknown as string })).toEqual({ ok: false, code: 'note_required' });
    expect(await handleReport(none.sb, { reportId: REPORT, decision: 'ignore' as 'uphold', note: 'x' })).toEqual({ ok: false, code: 'bad_transition' });
    expect(await handleReport(none.sb, { reportId: REPORT, decision: 'uphold', note: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await handleReport(none.sb, { reportId: 'r', decision: 'uphold', note: 'x' })).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });

  it('fetchReviewLog: newest first, optional filters, at most limit entries (read page by page)', async () => {
    const f = fakeSupabase(() => ok([LOG_ROW]));
    expect(await fetchReviewLog(f.sb, { limit: 50 })).toEqual(reviewed([LOG_ROW]));
    expect(await fetchReviewLog(f.sb, { targetKind: 'publisher', targetId: ME, limit: 1 })).toEqual(reviewed([LOG_ROW]));
    const columns = 'id, reviewer_id, action, target_kind, target_id, note, created_at';
    // One more row than the limit is asked for: it only tells whether there is more (capped).
    expect(f.calls).toEqual([
      selectCall('connect_review_log', columns, { order: [desc('id')], range: { from: 0, to: 50 } }),
      selectCall('connect_review_log', columns, { filters: [eq('target_kind', 'publisher'), eq('target_id', ME)], order: [desc('id')], range: { from: 0, to: 1 } }),
    ]);
    for (const change of [{ id: '7' }, { id: 0 }, { action: 'delete_all' }, { target_kind: 'account' }, { target_id: 'x' }, { reviewer_id: 'r' }, { note: 1 }]) {
      expect(await fetchReviewLog(fakeSupabase(() => ok([{ ...LOG_ROW, ...change }])).sb, { limit: 5 }), JSON.stringify(change)).toEqual(reviewed([], 1));
    }
    expect(await fetchReviewLog(fakeSupabase(() => ok([LOG_ROW])).sb, { targetKind: 'quest', limit: 5 })).toEqual(reviewed([], 1));
    const none = fakeSupabase();
    for (const q of [{ limit: 0 }, { limit: 1001 }, { limit: 1.5 }, { limit: 5, targetKind: 'account' }, { limit: 5, targetId: 'x' }]) {
      expect(await fetchReviewLog(none.sb, q as { limit: number }), JSON.stringify(q)).toEqual({ ok: false, code: 'invalid_input' });
    }
    expect(none.calls).toEqual([]);
    // A reviewer action without a reviewer (the age-band trigger's automatic suspension) is allowed.
    const auto = { ...LOG_ROW, reviewer_id: null, action: 'auto_suspend_publisher', note: 'Account age band changed.' };
    expect(await fetchReviewLog(fakeSupabase(() => ok([auto])).sb, { limit: 5 })).toEqual(reviewed([auto]));
  });

  it('fetchReviewLog: more entries than the limit → the newest limit entries and capped', async () => {
    const log = Array.from({ length: 30 }, (_, i) => ({ ...LOG_ROW, id: 30 - i }));
    const f = fakeSupabase((c) => ok(rangeOf(log, c)));
    const r = await fetchReviewLog(f.sb, { limit: 25 }, { pageSize: 10 });
    expect(r.ok && r.value.rows.map((e) => e.id)).toEqual(log.slice(0, 25).map((e) => e.id));
    expect(r.ok && r.value.capped).toBe(true);
    expect(f.calls.map((c) => c.range)).toEqual([
      { from: 0, to: 9 },
      { from: 10, to: 19 },
      { from: 20, to: 25 },
    ]);
    expect(await fetchReviewLog(fakeSupabase((c) => ok(rangeOf(log, c))).sb, { limit: 30 }, { pageSize: 10 })).toEqual(reviewed(log));
  });

  it('fetchLockedHandles: per card, the newest lock_talent / unlock_talent decides; read newest first; listed by when they were locked', async () => {
    const at = (n: number) => `2026-12-07T10:00:0${n}.000000+00:00`;
    const log = [
      { id: 1, action: 'lock_talent', target_kind: 'talent', target_id: HANDLE, created_at: at(1) },
      { id: 2, action: 'lock_talent', target_kind: 'talent', target_id: HANDLE2, created_at: at(2) },
      { id: 3, action: 'unlock_talent', target_kind: 'talent', target_id: HANDLE, created_at: at(3) },
      { id: 4, action: 'lock_talent', target_kind: 'talent', target_id: QUEST, created_at: at(4) },
      { id: 5, action: 'unlock_talent', target_kind: 'talent', target_id: QUEST, created_at: at(5) },
      { id: 6, action: 'lock_talent', target_kind: 'talent', target_id: QUEST, created_at: at(6) },
    ];
    const expected = reviewed([
      { shareHandle: HANDLE2, lockedAt: at(2) },
      { shareHandle: QUEST, lockedAt: at(6) },
    ]);
    const f = fakeSupabase(() => ok([...log].reverse()));
    expect(await fetchLockedHandles(f.sb)).toEqual(expected);
    // The answer does not depend on the order the rows arrive in.
    expect(await fetchLockedHandles(fakeSupabase(() => ok(log)).sb)).toEqual(expected);
    expect(f.calls).toEqual([
      selectCall('connect_review_log', 'id, action, target_kind, target_id, created_at', {
        filters: [eq('target_kind', 'talent'), { op: 'in', column: 'action', value: ['lock_talent', 'unlock_talent'] }],
        order: [desc('id')],
        range: FIRST_PAGE,
      }),
    ]);
    // An entry that cannot be read is counted and left out; the others still decide.
    expect(await fetchLockedHandles(fakeSupabase(() => ok([{ ...log[0], action: 'approve_quest' }, log[1]])).sb)).toEqual(
      reviewed([{ shareHandle: HANDLE2, lockedAt: at(2) }], 1),
    );
    expect(await fetchLockedHandles(fakeSupabase(() => ok([{ ...log[0], target_id: 'h' }])).sb)).toEqual(reviewed([], 1));
  });

  it('fetchLockedHandles: the probe — 1002 entries behind a 1000-row server cap; the newest entry still decides', async () => {
    // Old pattern: a lock at id 1 for HANDLE, then 1000 lock/unlock pairs on other cards, then an unlock for HANDLE at 1002.
    // A single ascending read capped at 1000 rows never saw the unlock and listed HANDLE as locked.
    const at = '2026-12-07T10:00:00.000000+00:00';
    const filler = (i: number) => `55555555-5555-4555-8555-${String(i).padStart(12, '0')}`;
    const asc1002 = [
      { id: 1, action: 'lock_talent', target_kind: 'talent', target_id: HANDLE, created_at: at },
      ...Array.from({ length: 1000 }, (_, i) => ({ id: i + 2, action: i % 2 === 0 ? 'lock_talent' : 'unlock_talent', target_kind: 'talent', target_id: filler(Math.floor(i / 2)), created_at: at })),
      { id: 1002, action: 'unlock_talent', target_kind: 'talent', target_id: HANDLE, created_at: at },
    ];
    const newestFirst = [...asc1002].reverse();
    const f = fakeSupabase((c) => ok(rangeOf(newestFirst, c, 1000)));
    const r = await fetchLockedHandles(f.sb);
    expect(r).toEqual(reviewed([]));
    expect(f.calls.map((c) => c.range)).toEqual([
      { from: 0, to: 499 },
      { from: 500, to: 999 },
      { from: 1000, to: 1499 },
    ]);
    // With a small cap the oldest entries are the ones left out, and the result says so.
    const capped = await fetchLockedHandles(fakeSupabase((c) => ok(rangeOf(newestFirst, c, 1000))).sb, { pageSize: 100, cap: 300 });
    expect(capped).toEqual(reviewed([], 0, true));
  });

  it('fetchReviewPublisher / fetchReviewQuest / fetchReviewCard: one row by its key, null when it is not there', async () => {
    const f = fakeSupabase((c) => {
      if (c.target === 'connect_publishers' && c.single === 'maybe') return ok(PUBLISHER_ROW);
      if (c.target === 'connect_publishers') return ok([{ account_id: ME, display_name: 'Harbor Science Lab', kind: 'research_group', status: 'verified' }]);
      if (c.target === 'connect_quests') return ok({ ...QUEST_ROW, status: 'published', published_at: TS });
      return ok(CARD_ROW);
    });
    expect(await fetchReviewPublisher(f.sb, ME)).toEqual({ ok: true, value: PUBLISHER_ROW });
    expect(await fetchReviewQuest(f.sb, QUEST)).toEqual({
      ok: true,
      value: { ...QUEST_ROW, status: 'published', published_at: TS, publisher: { display_name: 'Harbor Science Lab', kind: 'research_group', status: 'verified' } },
    });
    expect(await fetchReviewCard(f.sb, HANDLE)).toEqual({ ok: true, value: CARD_ROW });
    expect(f.calls).toEqual([
      selectCall('connect_publishers', PUBLISHER_COLUMNS, { filters: [eq('account_id', ME)], single: 'maybe' }),
      selectCall('connect_quests', QUEST_COLUMNS, { filters: [eq('id', QUEST), { op: 'in', column: 'status', value: ['in_review', 'published'] }], single: 'maybe' }),
      selectCall('connect_publishers', 'account_id, display_name, kind, status', { filters: [{ op: 'in', column: 'account_id', value: [ME] }] }),
      selectCall('connect_talent_cards', CARD_COLUMNS, { filters: [eq('share_handle', HANDLE)], single: 'maybe' }),
    ]);
    const gone = fakeSupabase(() => ok(null));
    expect(await fetchReviewPublisher(gone.sb, ME)).toEqual({ ok: true, value: null });
    expect(await fetchReviewQuest(gone.sb, QUEST)).toEqual({ ok: true, value: null });
    expect(await fetchReviewCard(gone.sb, HANDLE)).toEqual({ ok: true, value: null });
    // Another row than the one asked for, or a quest the reviewer should not see here: a bad response.
    expect(await fetchReviewPublisher(fakeSupabase(() => ok({ ...PUBLISHER_ROW, account_id: OTHER })).sb, ME)).toEqual(BAD);
    expect(await fetchReviewQuest(fakeSupabase(() => ok({ ...QUEST_ROW, id: QUEST2 })).sb, QUEST)).toEqual(BAD);
    expect(await fetchReviewQuest(fakeSupabase(() => ok(QUEST_ROW)).sb, QUEST)).toEqual(BAD);
    expect(await fetchReviewCard(fakeSupabase(() => ok(CARD_ROW)).sb, HANDLE2)).toEqual(BAD);
    const none = fakeSupabase();
    expect(await fetchReviewPublisher(none.sb, 'p')).toEqual({ ok: false, code: 'not_found' });
    expect(await fetchReviewQuest(none.sb, 'q')).toEqual({ ok: false, code: 'not_found' });
    expect(await fetchReviewCard(none.sb, 'h')).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toEqual([]);
  });

  it('unlockTalent: a note is required', async () => {
    const f = fakeSupabase();
    await unlockTalent(f.sb, HANDLE, 'Card fixed.');
    expect(f.calls).toEqual([rpcCall('connect_unlock_talent', { p_share_handle: HANDLE, p_note: 'Card fixed.' })]);
    expect(await unlockTalent(f.sb, HANDLE, ' ')).toEqual({ ok: false, code: 'note_required' });
    expect(await unlockTalent(f.sb, 'h', 'x')).toEqual({ ok: false, code: 'not_found' });
    expect(f.calls).toHaveLength(1);
  });
});

// ───────────────────────────── 分页（B3 / B5 / B6） ─────────────────────────────

describe('lists are read page by page', () => {
  const quests = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...QUEST_ROW, id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}` }));

  it('the server cap (max_rows) no longer hides rows: 1203 quests behind a 1000-row cap all arrive, in three pages', async () => {
    const all = quests(1203);
    const f = fakeSupabase((c) => ok(rangeOf(all, c, 1000)));
    const r = await fetchMyQuests(f.sb, ME);
    expect(r.ok && r.value.rows.length).toBe(1203);
    expect(r.ok && r.value.rows.map((q) => q.id)).toEqual(all.map((q) => q.id));
    expect(r.ok && r.value.capped).toBe(false);
    expect(f.calls.map((c) => c.range)).toEqual([
      { from: 0, to: 499 },
      { from: 500, to: 999 },
      { from: 1000, to: 1499 },
    ]);
  });

  it('a list that exactly fills its pages asks once more and gets an empty page', async () => {
    const all = quests(4);
    const f = fakeSupabase((c) => ok(rangeOf(all, c)));
    expect(await fetchMyQuests(f.sb, ME, { pageSize: 2 })).toEqual(listed(all));
    expect(f.calls.map((c) => c.range)).toEqual([
      { from: 0, to: 1 },
      { from: 2, to: 3 },
      { from: 4, to: 5 },
    ]);
  });

  it('past the cap: the first cap rows and capped; one row more than the cap is read only to know there is more', async () => {
    const all = quests(7);
    const f = fakeSupabase((c) => ok(rangeOf(all, c)));
    expect(await fetchMyQuests(f.sb, ME, { pageSize: 2, cap: 5 })).toEqual(listed(all.slice(0, 5), true));
    expect(f.calls.map((c) => c.range)).toEqual([
      { from: 0, to: 1 },
      { from: 2, to: 3 },
      { from: 4, to: 5 },
    ]);
    expect(await fetchMyQuests(fakeSupabase((c) => ok(rangeOf(quests(5), c))).sb, ME, { pageSize: 2, cap: 5 })).toEqual(listed(quests(5)));
    // Reviewer lists say the same.
    const pubs = Array.from({ length: 3 }, (_, i) => ({ ...PUBLISHER_ROW, account_id: `00000000-0000-4000-8000-${String(10 + i).padStart(12, '0')}` }));
    expect(await fetchPublishersForReview(fakeSupabase((c) => ok(rangeOf(pubs, c))).sb, 'verified', { pageSize: 1, cap: 2 })).toEqual(reviewed(pubs.slice(0, 2), 0, true));
  });

  it('a page longer than asked for, a page that is not a list, or a failing later page: no partial list', async () => {
    const all = quests(5);
    expect(await fetchMyQuests(fakeSupabase(() => ok(all)).sb, ME, { pageSize: 2 })).toEqual(BAD);
    expect(await fetchMyQuests(fakeSupabase((c) => ok(c.range?.from === 0 ? rangeOf(all, c) : { rows: [] })).sb, ME, { pageSize: 2 })).toEqual(BAD);
    expect(
      await fetchMyQuests(fakeSupabase((c) => (c.range?.from === 0 ? ok(rangeOf(all, c)) : { data: null, error: { message: 'timeout' } })).sb, ME, { pageSize: 2 }),
    ).toEqual({ ok: false, code: 'error' });
    expect(await fetchOpenReports(fakeSupabase(() => ok([REPORT_ROW, REPORT_ROW, REPORT_ROW])).sb, { pageSize: 2 })).toEqual(BAD);
  });

  it('student lists keep their shape and read every page (no cap signal: the default cap is 5000 rows)', async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({ ...PUBLISHED_ROW, id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}` }));
    const f = fakeSupabase((c) => ok(rangeOf(rows, c, 1000)));
    const r = await fetchPublishedQuests(f.sb);
    expect(r.ok && r.value.length).toBe(1001);
    expect(f.calls).toHaveLength(3);
  });

  describe('R2-2: rows that move between two page reads are listed once, and the list is read again from the start', () => {
    const published = (n: number, prefix = '11111111-1111-4111-8111-') =>
      Array.from({ length: n }, (_, i) => ({ ...PUBLISHED_ROW, id: `${prefix}${String(i).padStart(12, '0')}` }));
    const NEW_QUEST = '55555555-5555-4555-8555-555555555555';

    it('a quest is published while the student list is read: no quest twice, and the new one is there (probe scenario 1)', async () => {
      let table = published(CONNECT_PAGING.pageSize + 1);
      let changed = false;
      const f = fakeSupabase((c) => {
        const page = rangeOf(table, c);
        if (!changed && c.range?.from === 0) {
          changed = true;
          table = [{ ...PUBLISHED_ROW, id: NEW_QUEST }, ...table];
        }
        return ok(page);
      });
      const r = await fetchPublishedQuests(f.sb);
      const ids = r.ok ? r.value.map((q) => q.id) : [];
      expect(ids).toEqual(table.map((q) => q.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(NEW_QUEST);
      // Read once (a row came back on page 2), then once more from the start.
      expect(f.calls.map((c) => c.range)).toEqual([
        { from: 0, to: 499 },
        { from: 500, to: 999 },
        { from: 0, to: 499 },
        { from: 500, to: 999 },
      ]);
    });

    it('a publisher edits its profile while the queue is read: listed once, as it is now, and no other publisher is skipped (probe scenario 2)', async () => {
      const at = (i: number) => `2026-11-01T00:00:00.${String(i).padStart(6, '0')}+00:00`;
      const id = (i: number) => `00000000-0000-4000-8000-${String(100 + i).padStart(12, '0')}`;
      let table: Data[] = Array.from({ length: 7 }, (_, i) => ({ ...PUBLISHER_ROW, account_id: id(i), status: 'unverified', verified_at: null, updated_at: at(i) }));
      let changed = false;
      const f = fakeSupabase((c) => {
        const page = rangeOf(table, c);
        if (!changed && c.range?.from === 0) {
          changed = true;
          // Sorted by updated_at, oldest first: the edited publisher moves to the end.
          const [first, ...rest] = table;
          table = [...rest, { ...first, description: 'Edited.', updated_at: '2026-12-07T00:00:00+00:00' }];
        }
        return ok(page);
      });
      const r = await fetchPublishersForReview(f.sb, 'unverified', { pageSize: 3 });
      expect(r).toEqual(reviewed(table));
      const rows = r.ok ? r.value.rows : [];
      expect(rows.filter((p) => p.account_id === id(0))).toEqual([expect.objectContaining({ description: 'Edited.', updated_at: '2026-12-07T00:00:00+00:00' })]);
      expect(rows.map((p) => p.account_id)).toContain(id(6));
      // Two pages and the last short one, then the same again from the start.
      expect(f.calls.map((c) => c.range?.from)).toEqual([0, 3, 6, 0, 3, 6]);
    });

    it('read again at most once: if rows still move, the second read is used as it is, each row once, the later copy kept', async () => {
      // Every first page moves the oldest publisher to the end again.
      const id = (i: number) => `00000000-0000-4000-8000-${String(200 + i).padStart(12, '0')}`;
      let table: Data[] = Array.from({ length: 5 }, (_, i) => ({ ...PUBLISHER_ROW, account_id: id(i), status: 'unverified', verified_at: null, description: `v0 ${i}` }));
      let version = 0;
      const f = fakeSupabase((c) => {
        const page = rangeOf(table, c);
        if (c.range?.from === 0) {
          version += 1;
          const [first, ...rest] = table;
          table = [...rest, { ...first, description: `v${version} ${first.account_id}` }];
        }
        return ok(page);
      });
      const r = await fetchPublishersForReview(f.sb, 'unverified', { pageSize: 3 });
      expect(f.calls.map((c) => c.range?.from)).toEqual([0, 3, 0, 3]);
      const rows = r.ok ? r.value.rows : [];
      const ids = rows.map((p) => p.account_id);
      expect(new Set(ids).size).toBe(ids.length);
      // Second read: page 1 is 1, 2, 3; then 1 moves to the end, so page 2 is 0 (v1) and 1 again (v2: read later, kept at its
      // later place). 4 moved into page 1 after it was read and is not in this read: no third read (it is there next time).
      expect(rows.map((p) => [p.account_id, p.description])).toEqual([
        [id(2), 'v0 2'],
        [id(3), 'v0 3'],
        [id(0), `v1 ${id(0)}`],
        [id(1), `v2 ${id(1)}`],
      ]);
      expect(r.ok && r.value.capped).toBe(false);
    });

    it('the next page starts after the rows read (as the database counts them), not after the rows kept', async () => {
      const id = (i: number) => `00000000-0000-4000-8000-${String(300 + i).padStart(12, '0')}`;
      let table: Data[] = Array.from({ length: 6 }, (_, i) => ({ ...PUBLISHER_ROW, account_id: id(i), status: 'unverified', verified_at: null }));
      let changed = false;
      const f = fakeSupabase((c) => {
        const page = rangeOf(table, c);
        if (!changed && c.range?.from === 0) {
          changed = true;
          const [p0, p1, p2, ...rest] = table;
          table = [p1, p2, { ...p0, description: 'Edited.' }, ...rest];
        }
        return ok(page);
      });
      const r = await fetchPublishersForReview(f.sb, 'unverified', { pageSize: 2 });
      expect(f.calls.map((c) => c.range)).toEqual([
        { from: 0, to: 1 },
        { from: 2, to: 3 },
        { from: 4, to: 5 },
        { from: 6, to: 7 },
        { from: 0, to: 1 },
        { from: 2, to: 3 },
        { from: 4, to: 5 },
        { from: 6, to: 7 },
      ]);
      expect(r).toEqual(reviewed(table));
    });

    it('the same key twice is one row read twice; rows without a key are never merged (each is counted); nothing twice: one read', async () => {
      const rows = [REPORT_ROW, 'not a row', 'not a row', { ...REPORT_ROW, id: 7 }, { ...REPORT_ROW, id: 7 }];
      const f = fakeSupabase((c) => ok(rangeOf(rows, c)));
      const r = await fetchOpenReports(f.sb, { pageSize: 2 });
      // The two copies of id 7 (a number: not a report id) are one row read twice; the two strings have no key.
      expect(r).toEqual(reviewed([REPORT_ROW], 3));
      expect(f.calls.map((c) => c.range?.from)).toEqual([0, 2, 4, 0, 2, 4]);
      const clean = fakeSupabase((c) => ok(rangeOf([REPORT_ROW, { ...REPORT_ROW, id: '44444444-4444-4444-8444-444444444445' }], c)));
      await fetchOpenReports(clean.sb, { pageSize: 2 });
      expect(clean.calls.map((c) => c.range?.from)).toEqual([0, 2]);
    });

    it('a key of several columns: a block is one share handle and one publisher together', async () => {
      const block = (handle: string, publisher: string) => ({ share_handle: handle, publisher_id: publisher, created_at: TS });
      const f = fakeSupabase((c) =>
        ok(c.target === 'connect_blocks' ? rangeOf([block(HANDLE, ME), block(HANDLE2, ME), block(HANDLE, OTHER)], c) : []),
      );
      const r = await fetchMyBlocks(f.sb);
      expect(r.ok && r.value.length).toBe(3);
      expect(f.calls.filter((c) => c.target === 'connect_blocks')).toHaveLength(1);
    });
  });

  it('strange paging values fall back to the defaults', async () => {
    const f = fakeSupabase(() => ok([]));
    await fetchMyQuests(f.sb, ME, { pageSize: 0, cap: -1 });
    await fetchMyQuests(f.sb, ME, { pageSize: 1.5, cap: Number.NaN });
    expect(f.calls.map((c) => c.range)).toEqual([FIRST_PAGE, FIRST_PAGE]);
  });

  it('fetchQuestsForReview: the publishers are read in groups of 100 ids', async () => {
    const owners = Array.from({ length: 201 }, (_, i) => `00000000-0000-4000-8000-${String(100 + i).padStart(12, '0')}`);
    const rows = owners.map((p, i) => ({ ...QUEST_ROW, id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`, publisher_id: p, status: 'in_review', submitted_at: TS }));
    const f = fakeSupabase((c) =>
      c.target === 'connect_quests'
        ? ok(rangeOf(rows, c))
        : ok((c.filters[0].value as string[]).map((id) => ({ account_id: id, display_name: 'Lab', kind: 'nonprofit', status: 'verified' }))),
    );
    const r = await fetchQuestsForReview(f.sb, 'in_review');
    expect(r.ok && r.value.rows.every((q) => q.publisher?.display_name === 'Lab')).toBe(true);
    expect(f.calls.filter((c) => c.target === 'connect_publishers').map((c) => (c.filters[0].value as string[]).length)).toEqual([100, 100, 1]);
  });
});

// ───────────────────────────── connect_0004：原因、草稿的两道关 ─────────────────────────────

describe('reasons and draft guards (connect_0004)', () => {
  it('a publisher row: the reason is passed on when the client knows it, as unknown when it does not, and a non-text reason makes the row unreadable', async () => {
    const read = (row: Data) => fetchReviewPublisher(fakeSupabase(() => ok(row)).sb, ME);
    const suspended = { ...PUBLISHER_ROW, status: 'suspended', verified_at: null, suspended_at: TS };
    for (const reason of ['identity_not_confirmed', 'rules_broken', 'upheld_reports', 'account_not_eligible', 'reinstated', 'profile_changed']) {
      expect(await read({ ...suspended, status_reason: reason }), reason).toEqual({ ok: true, value: { ...suspended, status_reason: reason } });
    }
    // 数据库以后加的原因（这一版的客户端还不认识）：行照样读，原因记作 unknown，页面说一句泛泛的话。
    for (const reason of ['brand_new_reason', '', 'unknown', 'RULES_BROKEN']) {
      expect(await read({ ...suspended, status_reason: reason }), reason).toEqual({ ok: true, value: { ...suspended, status_reason: 'unknown' } });
    }
    expect(await read({ ...suspended, status_reason: null })).toEqual({ ok: true, value: { ...suspended, status_reason: null } });
    await expectBad(suspended, [{ status_reason: 42 }, { status_reason: undefined }, { status_reason: ['rules_broken'] }], read);
    // 「我是谁」里自己的发布者行也带原因。
    const own = { ...suspended, status_reason: 'upheld_reports' };
    const identity = fakeSupabase(
      byTarget({
        accounts: { id: ME, age_band: '18_plus', roles: ['student'] },
        connect_publishers: own,
        connect_is_reviewer: false,
        connect_is_active_publisher: false,
      }),
      { session: ME },
    );
    expect(await fetchIdentity(identity.sb)).toEqual({
      ok: true,
      value: { signedIn: true, accountId: ME, account: { ageBand: '18_plus', roles: ['student'] }, publisher: own, reviewer: false, activePublisher: false },
    });
  });

  it('a quest row: the reason is passed on, unknown values become unknown, a non-text reason makes the row unreadable', async () => {
    const rejected = { ...QUEST_ROW, status: 'rejected', submitted_at: TS, first_submitted_at: TS, reviewed_at: TS };
    const mine = (row: Data) => fetchMyQuests(fakeSupabase(() => ok([row])).sb, ME);
    for (const reason of ['missing_information', 'duplicate', 'upheld_report']) {
      expect(await mine({ ...rejected, review_reason: reason }), reason).toEqual(listed([{ ...rejected, review_reason: reason }]));
    }
    expect(await mine({ ...rejected, review_reason: 'not_listed_yet' })).toEqual(listed([{ ...rejected, review_reason: 'unknown' }]));
    // 撤回成草稿后原因还在（发布者改的时候看得到）。
    expect(await mine({ ...QUEST_ROW, review_reason: 'eligibility_unclear' })).toEqual(listed([{ ...QUEST_ROW, review_reason: 'eligibility_unclear' }]));
    await expectBad(rejected, [{ review_reason: 7 }, { review_reason: undefined }, { review_reason: {} }], mine);
  });

  it('insertQuestDraft / updateQuestDraft pass on the two refusals of the database triggers: suspended and draft_limit', async () => {
    for (const code of ['suspended', 'draft_limit']) {
      expect(await insertQuestDraft(fakeSupabase(() => refused(code)).sb, ME, CONTENT), code).toEqual({ ok: false, code });
      expect(await updateQuestDraft(fakeSupabase(() => refused(code)).sb, QUEST, CONTENT), code).toEqual({ ok: false, code });
    }
  });
});

/**
 * connect_0003（举报与处理、解锁学生卡片）的数据库测试：每个函数的每条路径和它能抛出的每个 connect:<代码>、表约束、
 * 谁能读举报；另外检查三个文件合起来的结果：每个 connect 函数的执行权限和 search_path、登录用户的表权限，
 * 以及在已经有各种数据的库上把三个文件按顺序再运行一遍，数据一行不变、函数照常工作。
 * 在进程内的 Postgres 里执行真正的迁移文件（./test-db）。acceptance.db.test.ts 已经验收过的内容这里不重复，
 * 只在需要时用作准备步骤。每个 describe 共用一个数据库；每个测试自己新建要用的账号，互不影响。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminRow,
  connectTableNames,
  handleOf,
  invite,
  MISSING_ID,
  newDraft,
  newPublishedQuest,
  newPublisher,
  newReviewer,
  newSharingStudent,
  NO_USER,
  respond,
  saveSettings,
  SHARE_ALL,
  tableSnapshot,
  utcDay,
} from './db-fixtures';
import { CONNECT_LIMITS } from './rules';
import { CONNECT_MIGRATIONS, createTestDb, migrationSql, type TestDb } from './test-db';

const TIMEOUT = 60_000;

const CLIENT_FUNCTIONS = [
  'connect_delete_quest(uuid)',
  'connect_delete_talent_settings()',
  'connect_file_report(text,uuid,text,text)',
  'connect_handle_report(uuid,text,text)',
  'connect_has_blocked_me(uuid)',
  'connect_is_active_publisher()',
  'connect_is_reviewer()',
  'connect_limit(text)',
  'connect_looks_like_contact(text)',
  'connect_my_invitations()',
  'connect_published_quests()',
  'connect_register_publisher(text,text,text,text)',
  'connect_respond_invitation(uuid,text,text)',
  'connect_review_publisher(uuid,text,text,timestamp with time zone)',
  'connect_review_quest(uuid,text,text,timestamp with time zone)',
  'connect_save_talent_settings(jsonb,boolean)',
  'connect_send_invitation(uuid,uuid)',
  'connect_stop_sharing()',
  'connect_submit_quest(uuid)',
  'connect_unblock_publisher(uuid)',
  'connect_unlock_talent(uuid,text)',
  'connect_update_publisher(text,text,text,text)',
  'connect_withdraw_invitation(uuid)',
  'connect_withdraw_quest(uuid)',
];
const INTERNAL_FUNCTIONS = [
  'connect_accounts_minor_cleanup()',
  'connect_bump_daily(text,integer)',
  'connect_normalize_tag(text)',
  'connect_publishers_status_changed()',
  'connect_quests_stamp()',
  'connect_quests_status_changed()',
  'connect_talent_sync_card()',
];
/** 任务和邀请举报的 snapshot 里存的任务列（另加 publisher_display_name）。 */
const SNAPSHOT_QUEST_COLUMNS = [
  'title',
  'goal',
  'category',
  'eligibility',
  'format',
  'location',
  'schedule',
  'start_date',
  'end_date',
  'hours_per_week',
  'compensation',
  'pay_usd',
  'deadline',
  'source_url',
];
const QUEST_CONTENT_COLUMNS = [
  'category',
  'compensation',
  'deadline',
  'eligibility',
  'end_date',
  'format',
  'goal',
  'hours_per_week',
  'location',
  'no_fee',
  'no_upfront_payment',
  'pay_usd',
  'schedule',
  'source_url',
  'start_date',
  'title',
];

describe('the three connect files together', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('signed-in accounts may call exactly the client functions; the internal ones nobody; every function pins an empty search_path', async () => {
    const rows = await db.admin<{ fn: string; auth: boolean; config: string[] | null }>(
      `select p.oid::regprocedure::text as fn, has_function_privilege('authenticated', p.oid, 'execute') as auth, p.proconfig as config
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'connect\\_%'`,
    );
    expect(rows.filter((r) => r.auth).map((r) => r.fn).sort()).toEqual(CLIENT_FUNCTIONS);
    expect(rows.filter((r) => !r.auth).map((r) => r.fn).sort()).toEqual(INTERNAL_FUNCTIONS);
    expect(rows.filter((r) => JSON.stringify(r.config) !== JSON.stringify(['search_path=""'])).map((r) => r.fn)).toEqual([]);
  });

  it('signed-in accounts get select on every connect table and nothing else, except inserting and updating quest drafts by column', async () => {
    const tables = await db.admin<{ name: string; privileges: string }>(
      `select table_name as name, string_agg(privilege_type, ',' order by privilege_type) as privileges
       from information_schema.role_table_grants
       where grantee = 'authenticated' and table_schema = 'public' and table_name like 'connect\\_%'
       group by table_name order by 1`,
    );
    const all = await connectTableNames(db);
    expect(tables).toEqual(all.map((name) => ({ name, privileges: 'SELECT' })));
    const columns = await db.admin<{ privilege: string; columns: string }>(
      `select privilege_type as privilege, string_agg(column_name, ',' order by column_name) as columns
       from information_schema.column_privileges
       where grantee = 'authenticated' and table_schema = 'public' and table_name = 'connect_quests' and privilege_type in ('INSERT', 'UPDATE')
       group by privilege_type order by 1`,
    );
    expect(columns).toEqual([
      { privilege: 'INSERT', columns: [...QUEST_CONTENT_COLUMNS, 'publisher_id'].sort().join(',') },
      { privilege: 'UPDATE', columns: QUEST_CONTENT_COLUMNS.join(',') },
    ]);
  });

  it('running all three files again on a database full of data changes no row, and everything still works', async () => {
    // 每张表都放进数据：发布者、任务、学生设置和卡片、邀请（含联系方式）、屏蔽、举报、审核记录、每日计数、词表。
    const publisher = await newPublisher(db, reviewer);
    const blocked = await newPublisher(db, reviewer, { name: 'Blocked Lab' });
    const quest = await newPublishedQuest(db, reviewer, publisher);
    const blockedQuest = await newPublishedQuest(db, reviewer, blocked);
    const student = await newSharingStudent(db, '18_plus');
    const minor = await newSharingStudent(db, '13_17');
    const accepted = await invite(db, publisher, student.handle, quest);
    await respond(db, student.id, accepted, 'accept', 'me@example.org');
    await invite(db, publisher, minor.handle, quest);
    const toBlock = await invite(db, blocked, student.handle, blockedQuest);
    await respond(db, student.id, toBlock, 'block');
    const [report] = await db.as<{ id: string }>(student.id, `select public.connect_file_report('invitation', $1, 'spam', 'Odd.') as id`, [
      toBlock,
    ]);
    await db.as(reviewer, `select public.connect_handle_report($1, 'dismiss', 'Not spam.')`, [report.id]);
    await db.as(publisher, `select public.connect_file_report('talent_card', $1, 'inappropriate', null)`, [minor.handle]);

    const tables = await connectTableNames(db);
    expect(tables).toHaveLength(10);
    const before = await tableSnapshot(db, tables);
    for (const table of tables) expect(before[table], table).not.toMatch(/^0:/);
    for (const file of CONNECT_MIGRATIONS) await db.exec(migrationSql(file));
    expect(await tableSnapshot(db, tables)).toEqual(before);

    const after = await newSharingStudent(db, '18_plus');
    expect(await db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [after.handle, quest])).toBeNull();
  });
});

describe('connect_0003 reports', () => {
  let db: TestDb;
  let reviewer: string;
  let reviewer2: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    reviewer2 = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  const file = (uid: string, kind: string | null, target: string, reason: string | null = 'misleading', details: string | null = null) =>
    db.refusal(uid, 'select public.connect_file_report($1, $2, $3, $4)', [kind, target, reason, details]);
  async function fileId(uid: string, kind: string, target: string, reason = 'misleading', details: string | null = null): Promise<string> {
    const rows = await db.as<{ id: string }>(uid, 'select public.connect_file_report($1, $2, $3, $4) as id', [kind, target, reason, details]);
    return rows[0].id;
  }
  const reportRow = (id: string) =>
    adminRow(
      db,
      `select reporter_id, target_kind, target_id, publisher_id, quest_id, share_handle, reason, details, status, handled_at
       from public.connect_reports where id = $1`,
      [id],
    );
  const handle = (uid: string, report: string, decision: string | null, note: string | null = 'Checked.') =>
    db.refusal(uid, 'select public.connect_handle_report($1, $2, $3)', [report, decision, note]);
  const unlock = (uid: string, shareHandle: string, note: string | null = 'Text removed.') =>
    db.refusal(uid, 'select public.connect_unlock_talent($1, $2)', [shareHandle, note]);
  const logFor = (target: string) =>
    db.as<{ reviewer_id: string | null; action: string; target_kind: string; note: string | null }>(
      reviewer,
      'select reviewer_id, action, target_kind, note from public.connect_review_log where target_id = $1 order by id',
      [target],
    );
  const publisherStatus = async (id: string) =>
    (await adminRow<{ status: string }>(db, 'select status from public.connect_publishers where account_id = $1', [id]))?.status;
  const reviewPublisher = (account: string, decision: string, note: string) =>
    db.as(reviewer, 'select public.connect_review_publisher($1, $2, $3, null)', [account, decision, note]);
  const invitationStatus = async (id: string) =>
    (await adminRow<{ status: string }>(db, 'select status from public.connect_invitations where id = $1', [id]))?.status;

  describe('connect_file_report', () => {
    it('refuses a session without a user id (not_signed_in) and a user without an account (no_account)', async () => {
      const publisher = await newPublisher(db, reviewer);
      expect(await file(NO_USER, 'publisher', publisher)).toBe('connect:not_signed_in');
      expect(await file(await db.newSignIn(), 'publisher', publisher)).toBe('connect:no_account');
    });

    it('refuses a reason outside the list or details over 1000 characters with invalid_input, before looking at the target', async () => {
      const student = await db.newAccount('18_plus');
      const publisher = await newPublisher(db, reviewer);
      expect(await file(student, 'publisher', publisher, null)).toBe('connect:invalid_input');
      expect(await file(student, 'publisher', publisher, 'boring')).toBe('connect:invalid_input');
      expect(await file(student, 'publisher', publisher, 'spam', 'x'.repeat(1001))).toBe('connect:invalid_input');
      expect(await file(student, 'person', MISSING_ID, 'boring')).toBe('connect:invalid_input');
      expect(await file(student, 'publisher', publisher, 'spam', `  ${'x'.repeat(1000)}  `)).toBeNull();
    });

    it('refuses an unknown or missing target kind with bad_target', async () => {
      const student = await db.newAccount('18_plus');
      expect(await file(student, 'person', MISSING_ID)).toBe('connect:bad_target');
      expect(await file(student, null, MISSING_ID)).toBe('connect:bad_target');
    });

    it('a verified publisher is reported by its account id; unknown ids and non-publishers are not_found; a publisher cannot report itself', async () => {
      const student = await db.newAccount('18_plus');
      const publisher = await newPublisher(db, reviewer);
      expect(await file(student, 'publisher', MISSING_ID)).toBe('connect:not_found');
      expect(await file(student, 'publisher', student)).toBe('connect:not_found');
      expect(await file(publisher, 'publisher', publisher)).toBe('connect:own_record');
      const id = await fileId(student, 'publisher', publisher, 'impersonation', '  Uses a real lab\'s name.  ');
      expect(await reportRow(id)).toEqual({
        reporter_id: student,
        target_kind: 'publisher',
        target_id: publisher,
        publisher_id: publisher,
        quest_id: null,
        share_handle: null,
        reason: 'impersonation',
        details: 'Uses a real lab\'s name.',
        status: 'open',
        handled_at: null,
      });
    });

    it('a publisher that is not verified can be reported only by a student it invited (invitation not withdrawn); not_found otherwise, even for itself', async () => {
      const unverified = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await file(await db.newAccount('18_plus'), 'publisher', unverified)).toBe('connect:not_found');
      expect(await file(unverified, 'publisher', unverified)).toBe('connect:not_found');
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const declined = await newSharingStudent(db, '18_plus');
      await respond(db, declined.id, await invite(db, publisher, declined.handle, quest), 'decline');
      const pending = await newSharingStudent(db, '18_plus');
      await invite(db, publisher, pending.handle, quest);
      await reviewPublisher(publisher, 'suspend', 'Asked for money.');
      expect(await file(declined.id, 'publisher', publisher)).toBeNull();
      // 停用时待回应的邀请被撤回：这个学生看不到这个发布者了。
      expect(await file(pending.id, 'publisher', publisher)).toBe('connect:not_found');
      expect(await file(await db.newAccount('18_plus'), 'publisher', publisher)).toBe('connect:not_found');
    });

    it('a listed quest can be reported; drafts, quests in review and unknown ids are not_found; the publisher cannot report its own', async () => {
      const student = await db.newAccount('18_plus');
      const publisher = await newPublisher(db, reviewer);
      const published = await newPublishedQuest(db, reviewer, publisher);
      const draft = await newDraft(db, publisher);
      const inReview = await newDraft(db, publisher);
      await db.as(publisher, 'select public.connect_submit_quest($1)', [inReview]);
      for (const quest of [draft, inReview, MISSING_ID]) expect(await file(student, 'quest', quest)).toBe('connect:not_found');
      expect(await file(publisher, 'quest', draft)).toBe('connect:not_found');
      expect(await file(publisher, 'quest', published)).toBe('connect:own_record');
      const id = await fileId(student, 'quest', published, 'asks_for_payment', '   ');
      expect(await reportRow(id)).toMatchObject({ target_kind: 'quest', target_id: published, publisher_id: publisher, quest_id: published, share_handle: null, details: null });
    });

    it('a published quest that is past its deadline or whose publisher is not verified is not listed: only an invited student can report it', async () => {
      const publisher = await newPublisher(db, reviewer);
      const pastDue = await newPublishedQuest(db, reviewer, publisher);
      const invited = await newSharingStudent(db, '18_plus');
      await respond(db, invited.id, await invite(db, publisher, invited.handle, pastDue), 'decline');
      await db.admin('update public.connect_quests set deadline = $2::date where id = $1', [pastDue, await utcDay(db, -1)]);
      expect(await file(await db.newAccount('18_plus'), 'quest', pastDue)).toBe('connect:not_found');
      expect(await file(invited.id, 'quest', pastDue)).toBeNull();

      const other = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, other);
      const accepted = await newSharingStudent(db, '18_plus');
      await respond(db, accepted.id, await invite(db, other, accepted.handle, quest), 'accept');
      await reviewPublisher(other, 'unverify', 'Check again.');
      expect(await file(await db.newAccount('18_plus'), 'quest', quest)).toBe('connect:not_found');
      expect(await file(accepted.id, 'quest', quest)).toBeNull();
    });

    it('a quest that is no longer published can be reported only by a student invited to it, unless the invitation was withdrawn', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const invited = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, invited.handle, quest);
      await respond(db, invited.id, inv, 'decline');
      const withdrawnFrom = await newSharingStudent(db, '18_plus');
      const withdrawn = await invite(db, publisher, withdrawnFrom.handle, quest);
      await db.as(publisher, 'select public.connect_withdraw_invitation($1)', [withdrawn]);
      await db.as(publisher, 'select public.connect_withdraw_quest($1)', [quest]);
      expect(await file(invited.id, 'quest', quest)).toBeNull();
      expect(await file(withdrawnFrom.id, 'quest', quest)).toBe('connect:not_found');
      expect(await file(await db.newAccount('18_plus'), 'quest', quest)).toBe('connect:not_found');
    });

    it('an invitation is reported by the invited student with its publisher and quest; a withdrawn or unknown one is not_found', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, quest);
      const id = await fileId(student.id, 'invitation', inv, 'asks_for_contact');
      expect(await reportRow(id)).toMatchObject({ target_kind: 'invitation', target_id: inv, publisher_id: publisher, quest_id: quest, share_handle: null });
      expect(await file(publisher, 'invitation', inv)).toBe('connect:not_found');
      expect(await file(student.id, 'invitation', MISSING_ID)).toBe('connect:not_found');
      const other = await newSharingStudent(db, '18_plus');
      const withdrawn = await invite(db, publisher, other.handle, quest);
      await db.as(publisher, 'select public.connect_withdraw_invitation($1)', [withdrawn]);
      expect(await file(other.id, 'invitation', withdrawn)).toBe('connect:not_found');
    });

    it('a card can be reported only by a verified publisher who can see it (not_found otherwise); never one\'s own card', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const silent = await newSharingStudent(db, '18_plus');
      await db.as(silent.id, 'select public.connect_stop_sharing()');
      const publisher = await newPublisher(db, reviewer);
      const blockedPublisher = await newPublisher(db, reviewer);
      const inv = await invite(db, blockedPublisher, student.handle, await newPublishedQuest(db, reviewer, blockedPublisher));
      await respond(db, student.id, inv, 'block');
      expect(await file(await db.newAccount('18_plus'), 'talent_card', student.handle)).toBe('connect:not_found');
      expect(await file(await newPublisher(db, reviewer, { status: 'unverified' }), 'talent_card', student.handle)).toBe('connect:not_found');
      expect(await file(await newPublisher(db, reviewer, { status: 'suspended' }), 'talent_card', student.handle)).toBe('connect:not_found');
      expect(await file(publisher, 'talent_card', silent.handle)).toBe('connect:not_found');
      expect(await file(publisher, 'talent_card', MISSING_ID)).toBe('connect:not_found');
      expect(await file(blockedPublisher, 'talent_card', student.handle)).toBe('connect:not_found');
      await saveSettings(db, publisher, SHARE_ALL);
      expect(await file(publisher, 'talent_card', await handleOf(db, publisher))).toBe('connect:own_record');
      const id = await fileId(publisher, 'talent_card', student.handle, 'inappropriate');
      expect(await reportRow(id)).toMatchObject({ target_kind: 'talent_card', target_id: student.handle, publisher_id: null, quest_id: null, share_handle: student.handle });
    });

    it('once a report is handled, the same person may report the same thing again', async () => {
      const student = await db.newAccount('18_plus');
      const publisher = await newPublisher(db, reviewer);
      const first = await fileId(student, 'publisher', publisher, 'spam');
      expect(await file(student, 'publisher', publisher, 'other')).toBe('connect:already_reported');
      await handle(reviewer, first, 'dismiss');
      expect(await file(student, 'publisher', publisher, 'other')).toBeNull();
    });

    it(`a person can file ${CONNECT_LIMITS.reports_per_day} reports a day, not one more; refused reports do not count`, async () => {
      const reporter = await db.newAccount('18_plus');
      await file(reporter, 'publisher', MISSING_ID);
      await file(reporter, 'person', MISSING_ID);
      expect(await db.as(reporter, 'select n from public.connect_daily_counts')).toEqual([]);
      const targets: string[] = [];
      for (let i = 0; i <= CONNECT_LIMITS.reports_per_day; i++) targets.push(await newPublisher(db, reviewer));
      for (let i = 0; i < CONNECT_LIMITS.reports_per_day; i++) expect(await file(reporter, 'publisher', targets[i], 'spam')).toBeNull();
      expect(await file(reporter, 'publisher', targets[CONNECT_LIMITS.reports_per_day], 'spam')).toBe('connect:daily_limit');
      expect(await db.as(reporter, 'select count(*)::int as n from public.connect_reports')).toEqual([{ n: CONNECT_LIMITS.reports_per_day }]);
      expect(await db.as(reporter, `select n from public.connect_daily_counts where kind = 'report'`)).toEqual([{ n: CONNECT_LIMITS.reports_per_day }]);
    });

    it('the table ties the share handle to card reports and keeps publishers off them, even for direct writes; other kinds may have no publisher', async () => {
      const publisher = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const insert = (kind: string, publisherId: string | null, shareHandle: string | null) =>
        db.admin(
          `insert into public.connect_reports (target_kind, target_id, publisher_id, share_handle, reason) values ($1, $2, $3, $4, 'spam')`,
          [kind, MISSING_ID, publisherId, shareHandle],
        );
      await expect(insert('talent_card', null, null)).rejects.toThrow(/connect_reports_card_has_handle/);
      await expect(insert('talent_card', publisher, student.handle)).rejects.toThrow(/connect_reports_card_has_no_publisher/);
      await expect(insert('publisher', publisher, student.handle)).rejects.toThrow(/connect_reports_card_has_handle/);
      await expect(insert('publisher', publisher, null)).resolves.toEqual([]);
      // 发布者删除账号后，其他种类的举报 publisher_id 变为空。
      for (const kind of ['publisher', 'quest', 'invitation']) await expect(insert(kind, null, null), kind).resolves.toEqual([]);
    });

    it('clients can neither write a snapshot nor change a report', async () => {
      const student = await db.newAccount('18_plus');
      const id = await fileId(student, 'publisher', await newPublisher(db, reviewer), 'spam');
      expect(await db.refusal(student, `update public.connect_reports set snapshot = '{}'::jsonb where id = $1`, [id])).toMatch(/permission denied/);
      expect(await db.refusal(reviewer, `update public.connect_reports set snapshot = null where id = $1`, [id])).toMatch(/permission denied/);
      expect(
        await db.refusal(
          student,
          `insert into public.connect_reports (reporter_id, target_kind, target_id, publisher_id, reason, snapshot) values ($1, 'publisher', $2, $2, 'spam', '{}'::jsonb)`,
          [student, MISSING_ID],
        ),
      ).toMatch(/permission denied/);
    });

    it('a reported student cannot read the report about their card; other accounts read none; reviewers read it, with no reviewer note in it', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const publisher = await newPublisher(db, reviewer);
      const id = await fileId(publisher, 'talent_card', student.handle, 'spam');
      await handle(reviewer, id, 'dismiss', 'Nothing wrong.');
      expect(await db.as(student.id, 'select * from public.connect_reports')).toEqual([]);
      expect(await db.as(await db.newAccount('18_plus'), 'select * from public.connect_reports')).toEqual([]);
      expect((await db.as(reviewer2, 'select id from public.connect_reports where id = $1', [id])).length).toBe(1);
      const [own] = await db.as(publisher, 'select * from public.connect_reports where id = $1', [id]);
      expect(own.status).toBe('dismissed');
      expect(JSON.stringify(own)).not.toContain('Nothing wrong.');
    });
  });

  describe('connect_handle_report', () => {
    async function openReport(kind: 'publisher' | 'quest' = 'publisher') {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const reporter = await db.newAccount('18_plus');
      const id = await fileId(reporter, kind, kind === 'quest' ? quest : publisher, 'asks_for_payment');
      return { publisher, quest, reporter, id };
    }

    it('refuses an unknown report with not_found', async () => {
      expect(await handle(reviewer, MISSING_ID, 'uphold')).toBe('connect:not_found');
    });

    it('refuses a decision other than uphold or dismiss, or a report already handled, with bad_transition', async () => {
      const { id } = await openReport();
      expect(await handle(reviewer, id, 'ban')).toBe('connect:bad_transition');
      expect(await handle(reviewer, id, null)).toBe('connect:bad_transition');
      expect(await handle(reviewer, id, 'dismiss')).toBeNull();
      expect(await handle(reviewer, id, 'dismiss')).toBe('connect:bad_transition');
      expect(await handle(reviewer, id, 'uphold')).toBe('connect:bad_transition');
    });

    it('a reviewer cannot handle a report they filed or one about their own card (own_record)', async () => {
      const publisher = await newPublisher(db, reviewer);
      const filedByReviewer = await fileId(reviewer, 'publisher', publisher, 'spam');
      expect(await handle(reviewer, filedByReviewer, 'dismiss')).toBe('connect:own_record');
      expect(await handle(reviewer2, filedByReviewer, 'dismiss')).toBeNull();

      const sharing = await newReviewer(db);
      await saveSettings(db, sharing, SHARE_ALL);
      const aboutCard = await fileId(publisher, 'talent_card', await handleOf(db, sharing), 'spam');
      expect(await handle(sharing, aboutCard, 'uphold')).toBe('connect:own_record');
      expect(await reportRow(aboutCard)).toMatchObject({ status: 'open' });
    });

    it('a reviewer with a card does not read reports about that card and cannot rule on them, but reads every other report', async () => {
      const sharing = await newReviewer(db);
      await saveSettings(db, sharing, SHARE_ALL);
      const publisher = await newPublisher(db, reviewer);
      const aboutCard = await fileId(publisher, 'talent_card', await handleOf(db, sharing), 'spam');
      const aboutPublisher = await fileId(await db.newAccount('18_plus'), 'publisher', publisher, 'spam');
      const aboutOtherCard = await fileId(publisher, 'talent_card', (await newSharingStudent(db, '18_plus')).handle, 'spam');
      const all = [aboutCard, aboutPublisher, aboutOtherCard];
      const visible = async (uid: string) =>
        (await db.as<{ id: string }>(uid, 'select id from public.connect_reports where id in ($1, $2, $3)', all)).map((r) => r.id).sort();
      expect(await visible(sharing)).toEqual([aboutPublisher, aboutOtherCard].sort());
      expect(await visible(reviewer2)).toEqual([...all].sort());
      // 没有设置行的审核人照样读得到所有举报（包括不涉及卡片的）。
      expect(await visible(await newReviewer(db))).toEqual([...all].sort());
      expect(await handle(sharing, aboutCard, 'dismiss')).toBe('connect:own_record');
      expect(await reportRow(aboutCard)).toMatchObject({ status: 'open' });
      const [policy] = await db.admin<{ qual: string }>(
        `select qual from pg_policies where tablename = 'connect_reports' and policyname = 'connect_reports: reviewers read all'`,
      );
      expect(policy.qual).toMatch(/publisher_id IS DISTINCT FROM auth\.uid\(\)/);
    });

    it('an account with the reviewer role and a publisher record is no reviewer: it reads no reports or cards and cannot handle or unlock', async () => {
      const both = await newPublisher(db, reviewer, { status: 'unverified' });
      await db.admin(`update public.accounts set roles = array['student', 'reviewer'] where id = $1`, [both]);
      const { id } = await openReport();
      const student = await newSharingStudent(db, '18_plus');
      expect(await db.as(both, 'select * from public.connect_reports')).toEqual([]);
      expect(await db.as(both, 'select * from public.connect_talent_cards')).toEqual([]);
      expect(await db.as(both, 'select * from public.connect_review_log')).toEqual([]);
      expect(await handle(both, id, 'dismiss')).toBe('connect:not_reviewer');
      const aboutItself = await fileId(await db.newAccount('18_plus'), 'publisher', await newPublisher(db, reviewer), 'spam');
      expect(await handle(both, aboutItself, 'uphold')).toBe('connect:not_reviewer');
      await db.admin('update public.connect_talent_settings set locked_by_review = true where account_id = $1', [student.id]);
      expect(await unlock(both, student.handle)).toBe('connect:not_reviewer');
    });

    it('needs a note of at most 1000 characters (note_required / invalid_input), and a refused decision writes nothing', async () => {
      const { id } = await openReport();
      expect(await handle(reviewer, id, 'dismiss', null)).toBe('connect:note_required');
      expect(await handle(reviewer, id, 'uphold', 'x'.repeat(1001))).toBe('connect:invalid_input');
      expect(await reportRow(id)).toMatchObject({ status: 'open', handled_at: null });
      expect(await logFor(id)).toEqual([]);
    });

    it('dismissing sets the status and time and logs it, with no other effect', async () => {
      const { publisher, quest, id } = await openReport('quest');
      expect(await handle(reviewer, id, 'dismiss', '  Fee is optional merchandise.  ')).toBeNull();
      expect(await adminRow(db, 'select status, handled_at is not null as handled from public.connect_reports where id = $1', [id])).toEqual({
        status: 'dismissed',
        handled: true,
      });
      expect(await logFor(id)).toEqual([{ reviewer_id: reviewer, action: 'dismiss_report', target_kind: 'report', note: 'Fee is optional merchandise.' }]);
      expect(await publisherStatus(publisher)).toBe('verified');
      expect(await adminRow(db, 'select status from public.connect_quests where id = $1', [quest])).toEqual({ status: 'published' });
    });

    it('upholding a quest report removes the quest if it is still published and logs the removal', async () => {
      const { publisher, quest, id } = await openReport('quest');
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, quest);
      expect(await handle(reviewer, id, 'uphold', 'Asked for a fee.')).toBeNull();
      expect(await adminRow(db, 'select status from public.connect_quests where id = $1', [quest])).toEqual({ status: 'removed' });
      expect(await logFor(quest)).toEqual(
        expect.arrayContaining([{ reviewer_id: reviewer, action: 'remove_quest', target_kind: 'quest', note: 'Asked for a fee.' }]),
      );
      expect(await logFor(id)).toEqual([{ reviewer_id: reviewer, action: 'uphold_report', target_kind: 'report', note: 'Asked for a fee.' }]);
      expect(await invitationStatus(inv)).toBe('withdrawn');
    });

    it('upholding a report about a quest that is no longer published removes nothing', async () => {
      const { publisher, quest, id } = await openReport('quest');
      await db.as(publisher, 'select public.connect_withdraw_quest($1)', [quest]);
      expect(await handle(reviewer, id, 'uphold')).toBeNull();
      expect(await adminRow(db, 'select status from public.connect_quests where id = $1', [quest])).toEqual({ status: 'draft' });
      expect((await logFor(quest)).map((r) => r.action)).not.toContain('remove_quest');
    });

    it('upheld reports of different kinds about one publisher add up to a suspension, logged once', async () => {
      const { publisher, quest, id } = await openReport('publisher');
      const questReport = await fileId(await db.newAccount('18_plus'), 'quest', quest, 'misleading');
      const third = await fileId(await db.newAccount('18_plus'), 'publisher', publisher, 'spam');
      expect(await handle(reviewer, id, 'uphold')).toBeNull();
      expect(await publisherStatus(publisher)).toBe('verified');
      expect(await handle(reviewer, questReport, 'uphold')).toBeNull();
      expect(await publisherStatus(publisher)).toBe('suspended');
      expect(await handle(reviewer, third, 'uphold')).toBeNull();
      expect((await logFor(publisher)).filter((r) => r.action === 'auto_suspend_publisher')).toEqual([
        { reviewer_id: reviewer, action: 'auto_suspend_publisher', target_kind: 'publisher', note: 'Checked.' },
      ]);
    });

    it('upholding a card report turns sharing off and locks it, leaves its invitations as they are, and logs lock_talent with the share handle', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const accepted = await invite(db, publisher, student.handle, quest);
      await respond(db, student.id, accepted, 'accept');
      const other = await newPublisher(db, reviewer);
      const pending = await invite(db, other, student.handle, await newPublishedQuest(db, reviewer, other));
      const id = await fileId(publisher, 'talent_card', student.handle, 'inappropriate');
      expect(await handle(reviewer, id, 'uphold', 'Rude text.')).toBeNull();
      expect(await adminRow(db, 'select sharing_on, locked_by_review from public.connect_talent_settings where share_handle = $1', [student.handle])).toEqual({
        sharing_on: false,
        locked_by_review: true,
      });
      // 待回应的邀请不改成 withdrawn：发布者从邀请上看不出学生被处理过。
      expect(await invitationStatus(pending)).toBe('pending');
      expect(await db.as(other, 'select status from public.connect_invitations where id = $1', [pending])).toEqual([{ status: 'pending' }]);
      expect(await invitationStatus(accepted)).toBe('accepted');
      expect(await logFor(student.handle)).toEqual([{ reviewer_id: reviewer, action: 'lock_talent', target_kind: 'talent', note: 'Rude text.' }]);
    });

    it('while locked, the student cannot accept a pending invitation (sharing_locked, after adults_only_accept); after unlocking they can', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const lockCard = async (handleToLock: string) =>
        handle(reviewer, await fileId(await newPublisher(db, reviewer), 'talent_card', handleToLock, 'inappropriate'), 'uphold', 'Rude text.');
      const adult = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, adult.handle, quest);
      await lockCard(adult.handle);
      expect(await respond(db, adult.id, inv, 'accept', 'me@example.org')).toBe('connect:sharing_locked');
      expect(await invitationStatus(inv)).toBe('pending');
      expect(await unlock(reviewer, adult.handle)).toBeNull();
      expect(await respond(db, adult.id, inv, 'accept', 'me@example.org')).toBeNull();
      expect(await invitationStatus(inv)).toBe('accepted');

      const minor = await newSharingStudent(db, '13_17');
      const minorInv = await invite(db, publisher, minor.handle, quest);
      await lockCard(minor.handle);
      expect(await respond(db, minor.id, minorInv, 'accept')).toBe('connect:adults_only_accept');
      expect(await respond(db, minor.id, minorInv, 'decline')).toBeNull();
    });
  });

  describe('evidence in the report (snapshot) and reports about deleted publishers', () => {
    const NOTHING_SEEN = Object.fromEntries(SNAPSHOT_QUEST_COLUMNS.map((c) => [c, null]));
    const snapshotOf = async (id: string) =>
      (await adminRow<{ snapshot: unknown }>(db, 'select snapshot from public.connect_reports where id = $1', [id]))?.snapshot;
    const questContent = async (quest: string) =>
      (
        await adminRow<{ j: Record<string, unknown> }>(
          db,
          `select to_jsonb(x) as j from (select ${SNAPSHOT_QUEST_COLUMNS.join(', ')} from public.connect_quests where id = $1) x`,
          [quest],
        )
      )?.j;
    const FULL_QUEST = { location: 'Harbor Library', start_date: '2027-01-10', end_date: '2027-02-10', hours_per_week: 4, pay_usd: 15 };

    it('a quest report keeps the quest and publisher name the reporter saw, whatever the publisher changes afterwards', async () => {
      const publisher = await newPublisher(db, reviewer, { name: 'Snapshot Lab' });
      const quest = await newPublishedQuest(db, reviewer, publisher, FULL_QUEST);
      const seen = { ...(await questContent(quest)), publisher_display_name: 'Snapshot Lab' };
      expect(Object.values(seen).filter((v) => v === null)).toEqual([]);
      const student = await db.newAccount('18_plus');
      const id = await fileId(student, 'quest', quest, 'misleading');
      await db.as(publisher, 'select public.connect_withdraw_quest($1)', [quest]);
      await db.as(publisher, `update public.connect_quests set title = 'Something else', goal = 'Changed.' where id = $1`, [quest]);
      await db.as(publisher, `select public.connect_update_publisher('Renamed Lab', 'research_group', 'https://lab.example.org', null)`);
      expect(await snapshotOf(id)).toEqual(seen);
      // 举报人和审核人能读，被举报的发布者读不到。
      expect(await db.as(student, 'select snapshot from public.connect_reports where id = $1', [id])).toEqual([{ snapshot: seen }]);
      expect(await db.as(reviewer2, 'select snapshot from public.connect_reports where id = $1', [id])).toEqual([{ snapshot: seen }]);
      expect(await db.as(publisher, 'select snapshot from public.connect_reports')).toEqual([]);
    });

    it('an invitation report keeps the quest the student was invited to', async () => {
      const publisher = await newPublisher(db, reviewer, { name: 'Invite Lab' });
      const quest = await newPublishedQuest(db, reviewer, publisher, FULL_QUEST);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, quest);
      const id = await fileId(student.id, 'invitation', inv, 'asks_for_contact');
      expect(await snapshotOf(id)).toEqual({ ...(await questContent(quest)), publisher_display_name: 'Invite Lab' });
    });

    it('what the reporter could not see stays out of the snapshot: content of a quest that is not published, details of a publisher that is not verified', async () => {
      const publisher = await newPublisher(db, reviewer, { name: 'Hidden Lab' });
      const quest = await newPublishedQuest(db, reviewer, publisher, FULL_QUEST);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, quest);
      await respond(db, student.id, inv, 'decline');
      // 撤回成草稿再改写：收件箱里这个任务的内容是空的，举报的 snapshot 里也是。
      await db.as(publisher, 'select public.connect_withdraw_quest($1)', [quest]);
      await db.as(publisher, `update public.connect_quests set goal = 'Send me your phone number.' where id = $1`, [quest]);
      const aboutInvitation = await fileId(student.id, 'invitation', inv, 'asks_for_contact');
      const aboutQuest = await fileId(student.id, 'quest', quest, 'misleading');
      for (const id of [aboutInvitation, aboutQuest]) expect(await snapshotOf(id)).toEqual({ ...NOTHING_SEEN, publisher_display_name: 'Hidden Lab' });
      // 发布者不再是已核实：名字和资料也看不到。
      const second = await newSharingStudent(db, '18_plus');
      const other = await newPublisher(db, reviewer);
      const otherQuest = await newPublishedQuest(db, reviewer, other);
      const otherInv = await invite(db, other, second.handle, otherQuest);
      await respond(db, second.id, otherInv, 'decline');
      await reviewPublisher(other, 'unverify', 'Check again.');
      expect(await snapshotOf(await fileId(second.id, 'publisher', other))).toEqual({
        display_name: null,
        kind: null,
        organization_url: null,
        description: null,
      });
      expect(await snapshotOf(await fileId(second.id, 'invitation', otherInv))).toEqual({ ...NOTHING_SEEN, publisher_display_name: null });
    });

    it('a publisher report keeps the details shown at filing time', async () => {
      const publisher = await newPublisher(db, reviewer, { name: 'Detail Lab' });
      const id = await fileId(await db.newAccount('18_plus'), 'publisher', publisher, 'impersonation');
      await db.as(publisher, `select public.connect_update_publisher('Other Name', 'nonprofit', null, 'New text.')`);
      expect(await snapshotOf(id)).toEqual({
        display_name: 'Detail Lab',
        kind: 'research_group',
        organization_url: 'https://lab.example.org',
        description: null,
      });
    });

    it('a card report keeps the card as the publisher saw it, after the student changes or clears their settings', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const [card] = await db.admin('select skills, interests, evidence, collaboration_note from public.connect_talent_cards where share_handle = $1', [
        student.handle,
      ]);
      expect(card.collaboration_note).toBe('Free on weekends.');
      const id = await fileId(await newPublisher(db, reviewer), 'talent_card', student.handle, 'inappropriate');
      await saveSettings(db, student.id, { ...SHARE_ALL, interests: ['ecology'], collaboration_note: 'Different now.' });
      await db.as(student.id, 'select public.connect_delete_talent_settings()');
      expect(await snapshotOf(id)).toEqual(card);
    });

    it('reports survive the reported publisher deleting their account (publisher_id becomes empty), and can still be upheld or dismissed', async () => {
      const publisher = await newPublisher(db, reviewer, { name: 'Gone Lab' });
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, quest);
      const aboutPublisher = await fileId(await db.newAccount('18_plus'), 'publisher', publisher, 'spam');
      const aboutQuest = await fileId(await db.newAccount('18_plus'), 'quest', quest, 'asks_for_payment');
      const aboutInvitation = await fileId(student.id, 'invitation', inv, 'asks_for_contact');
      const ids = [aboutPublisher, aboutQuest, aboutInvitation];
      const snapshots = await Promise.all(ids.map(snapshotOf));
      await db.admin('delete from auth.users where id = $1', [publisher]);
      expect(await adminRow(db, 'select 1 as x from public.connect_publishers where account_id = $1', [publisher])).toBeUndefined();
      for (const [i, id] of ids.entries()) {
        expect(await reportRow(id)).toMatchObject({ publisher_id: null, quest_id: null, status: 'open' });
        expect(await snapshotOf(id)).toEqual(snapshots[i]);
      }
      expect(await handle(reviewer, aboutPublisher, 'uphold', 'Was a scam.')).toBeNull();
      expect(await handle(reviewer, aboutQuest, 'uphold', 'Asked for a fee.')).toBeNull();
      expect(await handle(reviewer, aboutInvitation, 'dismiss', 'Nothing more to do.')).toBeNull();
      expect(await Promise.all(ids.map(async (id) => (await reportRow(id))?.status))).toEqual(['upheld', 'upheld', 'dismissed']);
      expect((await logFor(aboutPublisher)).map((r) => r.action)).toEqual(['uphold_report']);
      expect((await logFor(aboutInvitation)).map((r) => r.action)).toEqual(['dismiss_report']);
      // 两条维持的举报，但发布者已经不在了：没有什么可停用的。
      expect((await logFor(publisher)).map((r) => r.action)).not.toContain('auto_suspend_publisher');
    });
  });

  describe('connect_unlock_talent', () => {
    async function lockedStudent() {
      const student = await newSharingStudent(db, '18_plus');
      const publisher = await newPublisher(db, reviewer);
      const id = await fileId(publisher, 'talent_card', student.handle, 'inappropriate');
      await handle(reviewer, id, 'uphold', 'Rude text.');
      return student;
    }

    it('only a reviewer can unlock (not_reviewer), and only an existing card (not_found)', async () => {
      const student = await lockedStudent();
      expect(await unlock(student.id, student.handle)).toBe('connect:not_reviewer');
      expect(await unlock(await newPublisher(db, reviewer), student.handle)).toBe('connect:not_reviewer');
      expect(await unlock(reviewer, MISSING_ID)).toBe('connect:not_found');
    });

    it('a reviewer cannot unlock their own card (own_record), and a card that is not locked cannot be unlocked (bad_transition)', async () => {
      const own = await newReviewer(db);
      await saveSettings(db, own, SHARE_ALL);
      await db.admin('update public.connect_talent_settings set locked_by_review = true where account_id = $1', [own]);
      expect(await unlock(own, await handleOf(db, own))).toBe('connect:own_record');
      const free = await newSharingStudent(db, '18_plus');
      expect(await unlock(reviewer, free.handle)).toBe('connect:bad_transition');
    });

    it('needs a note of at most 1000 characters (note_required / invalid_input)', async () => {
      const student = await lockedStudent();
      expect(await unlock(reviewer, student.handle, '  ')).toBe('connect:note_required');
      expect(await unlock(reviewer, student.handle, 'x'.repeat(1001))).toBe('connect:invalid_input');
      expect(await adminRow(db, 'select locked_by_review from public.connect_talent_settings where share_handle = $1', [student.handle])).toEqual({
        locked_by_review: true,
      });
    });

    it('unlocking keeps sharing off until the student turns it on, and is logged', async () => {
      const student = await lockedStudent();
      expect(await unlock(reviewer2, student.handle, '  Text removed.  ')).toBeNull();
      expect(await adminRow(db, 'select sharing_on, locked_by_review from public.connect_talent_settings where share_handle = $1', [student.handle])).toEqual({
        sharing_on: false,
        locked_by_review: false,
      });
      expect(await db.admin('select 1 as x from public.connect_talent_cards where share_handle = $1', [student.handle])).toEqual([]);
      expect((await logFor(student.handle)).at(-1)).toEqual({ reviewer_id: reviewer2, action: 'unlock_talent', target_kind: 'talent', note: 'Text removed.' });
    });

    it('a locked student who clears their settings keeps the same handle, the lock and the report; sharing comes back only after unlocking', async () => {
      const student = await lockedStudent();
      expect(await db.refusal(student.id, 'select public.connect_delete_talent_settings()')).toBeNull();
      expect(await handleOf(db, student.id)).toBe(student.handle);
      expect(await adminRow(db, 'select locked_by_review from public.connect_talent_settings where account_id = $1', [student.id])).toEqual({
        locked_by_review: true,
      });
      expect(await db.admin('select status from public.connect_reports where share_handle = $1', [student.handle])).toEqual([{ status: 'upheld' }]);
      expect(await saveSettings(db, student.id, SHARE_ALL)).toBe('connect:sharing_locked');
      await unlock(reviewer, student.handle);
      expect(await saveSettings(db, student.id, SHARE_ALL)).toBeNull();
      expect(await handleOf(db, student.id)).toBe(student.handle);
    });

    it('an open report about a card survives the student clearing their settings, and can still be upheld', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const id = await fileId(await newPublisher(db, reviewer), 'talent_card', student.handle, 'inappropriate');
      await db.as(student.id, 'select public.connect_delete_talent_settings()');
      expect(await reportRow(id)).toMatchObject({ status: 'open', share_handle: student.handle });
      expect(await handle(reviewer, id, 'uphold', 'Rude text.')).toBeNull();
      expect(await adminRow(db, 'select locked_by_review from public.connect_talent_settings where account_id = $1', [student.id])).toEqual({
        locked_by_review: true,
      });
    });
  });
});

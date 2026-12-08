/**
 * connect_0001（发布者、任务、审核记录、每日计数）的数据库测试：每个函数的每条路径和它能抛出的每个 connect:<代码>、
 * 表约束、列级授权、时间戳触发器，以及这个文件单独接在主导的三个迁移之后也能运行、在有数据的库上重复运行不丢数据。
 * 在进程内的 Postgres 里执行真正的迁移文件（./test-db）。acceptance.db.test.ts 已经验收过的整体流程这里不重复，
 * 只在需要时用作准备步骤。每个 describe 共用一个数据库；每个测试自己新建要用的账号，互不影响。
 * 日期一律用数据库的当前日期（规则按 UTC 当天判断）。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminRow,
  AUTO_REASON,
  connectTableNames,
  invite,
  MISSING_ID,
  newDraft,
  newPublishedQuest,
  newPublisher,
  newReviewer,
  newSharingStudent,
  NO_USER,
  publisherReasonFor,
  questReasonFor,
  seenSubmittedAt,
  seenUpdatedAt,
  tableSnapshot,
  utcDay,
  type ReasonArg,
} from './db-fixtures';
import { CONNECT_LIMITS } from './rules';
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, createTestDb, migrationSql, type TestDb } from './test-db';

const TIMEOUT = 60_000;
const CHECK_VIOLATION = /violates check constraint/;
const FILE_1_TABLES = ['connect_daily_counts', 'connect_publishers', 'connect_quests', 'connect_review_log'];
/** 用审核人现在能看到的值（核实发布者时的 updated_at、审核任务时的 submitted_at）。 */
const CURRENT = Symbol('current');
type Seen = string | null | typeof CURRENT;

describe('connect_0001 on its own, right after the base migrations', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb([...BASE_MIGRATIONS, CONNECT_MIGRATIONS[0]]);
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('creates only its own four tables', async () => {
    expect(await connectTableNames(db)).toEqual(FILE_1_TABLES);
  });

  it('works without the later files: register, verify, submit, approve, list', async () => {
    const publisher = await newPublisher(db, reviewer);
    const quest = await newPublishedQuest(db, reviewer, publisher);
    const student = await db.newAccount('13_17');
    expect((await db.as<{ id: string }>(student, 'select id from public.connect_published_quests()')).map((r) => r.id)).toEqual([quest]);
    expect(await db.refusal(publisher, 'select public.connect_withdraw_quest($1)', [quest])).toBeNull();
  });

  it('connect_delete_quest works without the invitations and reports tables', async () => {
    const publisher = await newPublisher(db, reviewer);
    const draft = await newDraft(db, publisher);
    expect(await db.refusal(publisher, 'select public.connect_delete_quest($1)', [draft])).toBeNull();
    expect(await adminRow(db, 'select 1 as x from public.connect_quests where id = $1', [draft])).toBeUndefined();
    const published = await newPublishedQuest(db, reviewer, publisher);
    expect(await db.refusal(publisher, 'select public.connect_delete_quest($1)', [published])).toBe('connect:bad_transition');
    await db.as(publisher, 'select public.connect_withdraw_quest($1)', [published]);
    expect(await db.refusal(publisher, 'select public.connect_delete_quest($1)', [published])).toBe('connect:bad_transition');
  });

  it('can run again on a database that has data, without changing it', async () => {
    const before = await tableSnapshot(db, FILE_1_TABLES);
    expect(before.connect_quests).toMatch(/^2:/);
    expect(before.connect_publishers).toMatch(/^2:/);
    await db.exec(migrationSql(CONNECT_MIGRATIONS[0]));
    expect(await tableSnapshot(db, FILE_1_TABLES)).toEqual(before);
    expect(await connectTableNames(db)).toEqual(FILE_1_TABLES);
  });
});

describe('connect_0001 functions, tables and triggers', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  const publisherRow = (id: string) =>
    adminRow(
      db,
      `select status, verified_at is not null as verified_at, suspended_at is not null as suspended_at
       from public.connect_publishers where account_id = $1`,
      [id],
    );
  const questStatus = async (id: string) => (await adminRow<{ status: string }>(db, 'select status from public.connect_quests where id = $1', [id]))?.status;
  const submit = (uid: string, quest: string) => db.refusal(uid, 'select public.connect_submit_quest($1)', [quest]);
  // connect_0004：审核函数是 5 个参数（多 p_reason）。reason 缺省时，要原因的决定用 db-fixtures 的测试原因、别的决定为 null。
  async function reviewQuest(
    uid: string,
    quest: string,
    decision: string | null,
    note: string | null = null,
    seen: Seen = CURRENT,
    reason: ReasonArg = AUTO_REASON,
  ) {
    const value = seen === CURRENT ? await seenSubmittedAt(db, quest) : seen;
    return db.refusal(uid, 'select public.connect_review_quest($1, $2, $3, $4, $5::timestamptz)', [
      quest,
      decision,
      questReasonFor(decision, reason),
      note,
      value,
    ]);
  }
  async function reviewPublisher(
    uid: string,
    account: string,
    decision: string | null,
    note: string | null = null,
    seen: Seen = CURRENT,
    reason: ReasonArg = AUTO_REASON,
  ) {
    const value = seen === CURRENT ? ((await adminRow<{ t: string }>(db, 'select updated_at::text as t from public.connect_publishers where account_id = $1', [account]))?.t ?? null) : seen;
    return db.refusal(uid, 'select public.connect_review_publisher($1, $2, $3, $4, $5::timestamptz)', [
      account,
      decision,
      publisherReasonFor(decision, reason),
      note,
      value,
    ]);
  }
  const register = (uid: string, name: unknown, kind: unknown = 'research_group', url: unknown = null, description: unknown = null) =>
    db.refusal(uid, 'select public.connect_register_publisher($1, $2, $3, $4)', [name, kind, url, description]);
  const update = (uid: string, name: unknown, kind: unknown = 'research_group', url: unknown = 'https://lab.example.org', description: unknown = null) =>
    db.refusal(uid, 'select public.connect_update_publisher($1, $2, $3, $4)', [name, kind, url, description]);
  const deleteQuest = (uid: string, quest: string) => db.refusal(uid, 'select public.connect_delete_quest($1)', [quest]);
  /** 账号有 reviewer 角色、而且（由 admin 直接写入）有发布者身份。 */
  async function reviewerWithPublisherRow(status: 'unverified' | 'verified' = 'unverified'): Promise<string> {
    const id = await newPublisher(db, reviewer, { status });
    await db.admin(`update public.accounts set roles = array['student', 'reviewer'] where id = $1`, [id]);
    return id;
  }

  describe('limits and helpers', () => {
    // connect_0004 改了这一条：多了第五个上限 drafts_per_publisher。
    it('connect_limit gives the five limits and null for an unknown name', async () => {
      const student = await db.newAccount('18_plus');
      const rows = await db.as(
        student,
        `select public.connect_limit('quest_submissions_per_day') as quest_submissions_per_day,
                public.connect_limit('invitations_per_day') as invitations_per_day,
                public.connect_limit('reports_per_day') as reports_per_day,
                public.connect_limit('upheld_reports_to_suspend') as upheld_reports_to_suspend,
                public.connect_limit('drafts_per_publisher') as drafts_per_publisher,
                public.connect_limit('no_such_limit') as unknown`,
      );
      expect(rows).toEqual([{ ...CONNECT_LIMITS, unknown: null }]);
    });

    it('connect_is_reviewer is true only for an adult account with the reviewer role and no publisher record', async () => {
      const ask = async (uid: string) => (await db.as<{ v: boolean }>(uid, 'select public.connect_is_reviewer() as v'))[0].v;
      expect(await ask(reviewer)).toBe(true);
      expect(await ask(await db.newAccount('18_plus'))).toBe(false);
      expect(await ask(NO_USER)).toBe(false);
      expect(await ask(await db.newAccount('13_17', ['student', 'reviewer']))).toBe(false);
      expect(await ask(await reviewerWithPublisherRow())).toBe(false);
    });

    it('connect_is_active_publisher is true only for a verified publisher whose account is adult', async () => {
      const ask = async (uid: string) => (await db.as<{ v: boolean }>(uid, 'select public.connect_is_active_publisher() as v'))[0].v;
      expect(await ask(await db.newAccount('18_plus'))).toBe(false);
      expect(await ask(await newPublisher(db, reviewer, { status: 'unverified' }))).toBe(false);
      expect(await ask(await newPublisher(db, reviewer, { status: 'verified' }))).toBe(true);
      expect(await ask(await newPublisher(db, reviewer, { status: 'suspended' }))).toBe(false);
      // 年龄段改成 13–17 时触发器会停用发布者；这里由 admin 再直接改回已核实，检查函数自己的年龄条件。
      const minor = await newPublisher(db, reviewer);
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [minor]);
      // 已核验的行不能有原因（connect_0004 的表约束），所以 admin 改回已核验时一起清掉年龄段触发器写的原因。
      await db.admin(`update public.connect_publishers set status = 'verified', status_reason = null where account_id = $1`, [minor]);
      expect(await ask(minor)).toBe(false);
    });
  });

  describe('connect_register_publisher', () => {
    it('refuses a session without a user id with not_signed_in', async () => {
      expect(await register(NO_USER, 'Harbor Lab')).toBe('connect:not_signed_in');
    });

    it('refuses a signed-in user who has no account yet with no_account', async () => {
      expect(await register(await db.newSignIn(), 'Harbor Lab')).toBe('connect:no_account');
    });

    it('a reviewer cannot become a publisher (reviewers_cannot_publish), checked after the age and before already_registered', async () => {
      expect(await register(reviewer, 'Reviewer Lab')).toBe('connect:reviewers_cannot_publish');
      expect(await register(reviewer, 'x')).toBe('connect:reviewers_cannot_publish');
      expect(await register(await db.newAccount('13_17', ['student', 'reviewer']), 'Teen Lab')).toBe('connect:adults_only');
      expect(await register(await reviewerWithPublisherRow(), 'Second Lab')).toBe('connect:reviewers_cannot_publish');
      expect(await db.admin('select 1 as x from public.connect_publishers where account_id = $1', [reviewer])).toEqual([]);
    });

    it('refuses invalid input with invalid_input and stores nothing', async () => {
      const adult = await db.newAccount('18_plus');
      const cases: [unknown, unknown, unknown, unknown][] = [
        [' A ', 'research_group', null, null],
        ['x'.repeat(81), 'research_group', null, null],
        [null, 'research_group', null, null],
        ['Harbor Lab', 'company', null, null],
        ['Harbor Lab', null, null, null],
        ['Harbor Lab', 'research_group', 'http://lab.example.org', null],
        ['Harbor Lab', 'research_group', 'https://lab.example.org/a b', null],
        ['Harbor Lab', 'research_group', 'https://' + 'a'.repeat(293), null],
        ['Harbor Lab', 'research_group', null, 'x'.repeat(1001)],
      ];
      for (const [name, kind, url, description] of cases) {
        expect(await register(adult, name, kind, url, description), JSON.stringify([name, kind, url])).toBe('connect:invalid_input');
      }
      expect(await db.admin('select 1 as x from public.connect_publishers where account_id = $1', [adult])).toEqual([]);
    });

    it('stores the name trimmed, a blank url or description as null, starts unverified and stamps updated_at', async () => {
      const adult = await db.newAccount('18_plus');
      expect(await register(adult, '  Harbor Lab  ', 'nonprofit', '  https://harbor.example.org  ', '   ')).toBeNull();
      expect(
        await db.as(
          adult,
          `select display_name, kind, organization_url, description, status, verified_at, updated_at = created_at as stamped
           from public.connect_publishers where account_id = auth.uid()`,
        ),
      ).toEqual([
        {
          display_name: 'Harbor Lab',
          kind: 'nonprofit',
          organization_url: 'https://harbor.example.org',
          description: null,
          status: 'unverified',
          verified_at: null,
          stamped: true,
        },
      ]);
    });

    it('accepts names of 2 and 80 characters and an organization url of 300 characters', async () => {
      expect(await register(await db.newAccount('18_plus'), 'AB')).toBeNull();
      expect(await register(await db.newAccount('18_plus'), 'x'.repeat(80), 'individual', 'https://' + 'a'.repeat(292))).toBeNull();
    });

    it('refuses a second registration with already_registered, checked before the input', async () => {
      const publisher = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await register(publisher, 'Another Name')).toBe('connect:already_registered');
      expect(await register(publisher, 'x')).toBe('connect:already_registered');
    });
  });

  describe('connect_update_publisher', () => {
    it('refuses an account that is not a publisher, and a session without a user id, with not_publisher', async () => {
      expect(await update(await db.newAccount('18_plus'), 'Harbor Lab')).toBe('connect:not_publisher');
      expect(await update(NO_USER, 'Harbor Lab')).toBe('connect:not_publisher');
    });

    it('refuses a suspended publisher with suspended', async () => {
      const publisher = await newPublisher(db, reviewer, { status: 'suspended' });
      expect(await update(publisher, 'Harbor Science Lab', 'research_group', 'https://lab.example.org', 'New text')).toBe('connect:suspended');
    });

    it('refuses invalid input with invalid_input and leaves the row unchanged', async () => {
      const publisher = await newPublisher(db, reviewer);
      const before = await seenUpdatedAt(db, publisher);
      expect(await update(publisher, 'H')).toBe('connect:invalid_input');
      expect(await update(publisher, 'Harbor Science Lab', 'club')).toBe('connect:invalid_input');
      expect(await update(publisher, 'Harbor Science Lab', 'research_group', 'ftp://lab.example.org')).toBe('connect:invalid_input');
      expect(await update(publisher, 'Harbor Science Lab', 'research_group', null, 'x'.repeat(1001))).toBe('connect:invalid_input');
      expect(await publisherRow(publisher)).toEqual({ status: 'verified', verified_at: true, suspended_at: false });
      expect(await seenUpdatedAt(db, publisher)).toBe(before);
    });

    it('a verified publisher that changes its name, kind, url or description goes back to unverified', async () => {
      const changes: [unknown, unknown, unknown, unknown][] = [
        ['Harbor Lab Renamed', 'research_group', 'https://lab.example.org', null],
        ['Harbor Science Lab', 'nonprofit', 'https://lab.example.org', null],
        ['Harbor Science Lab', 'research_group', null, null],
        ['Harbor Science Lab', 'research_group', 'https://lab.example.org', 'We study tides.'],
      ];
      for (const [name, kind, url, description] of changes) {
        const publisher = await newPublisher(db, reviewer);
        expect(await update(publisher, name, kind, url, description)).toBeNull();
        expect(await publisherRow(publisher), JSON.stringify([name, kind, url, description])).toEqual({
          status: 'unverified',
          verified_at: false,
          suspended_at: false,
        });
      }
    });

    it('a verified publisher that sends the same details again stays verified', async () => {
      const publisher = await newPublisher(db, reviewer);
      expect(await update(publisher, '  Harbor Science Lab ', 'research_group', 'https://lab.example.org', '  ')).toBeNull();
      expect(await publisherRow(publisher)).toEqual({ status: 'verified', verified_at: true, suspended_at: false });
    });

    it('every successful call sets updated_at to now, even when nothing changed', async () => {
      const publisher = await newPublisher(db, reviewer);
      await db.admin(`update public.connect_publishers set updated_at = '2000-01-01' where account_id = $1`, [publisher]);
      expect(await update(publisher, 'Harbor Science Lab')).toBeNull();
      expect(await adminRow(db, `select updated_at > '2001-01-01' as now from public.connect_publishers where account_id = $1`, [publisher])).toEqual({
        now: true,
      });
    });

    it('an unverified publisher can change its name and stays unverified', async () => {
      const publisher = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await update(publisher, '  New Name  ')).toBeNull();
      expect(await adminRow(db, 'select display_name, status from public.connect_publishers where account_id = $1', [publisher])).toEqual({
        display_name: 'New Name',
        status: 'unverified',
      });
    });
  });

  describe('connect_review_publisher', () => {
    it('a reviewer cannot review their own account (own_record), checked before looking the record up', async () => {
      expect(await reviewPublisher(reviewer, reviewer, 'verify', null, null)).toBe('connect:own_record');
    });

    it('refuses an account that is not a publisher and an unknown id with not_found', async () => {
      expect(await reviewPublisher(reviewer, await db.newAccount('18_plus'), 'verify')).toBe('connect:not_found');
      expect(await reviewPublisher(reviewer, MISSING_ID, 'verify')).toBe('connect:not_found');
    });

    it('allows each decision only from its starting status (bad_transition otherwise)', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      for (const decision of ['unverify', 'reinstate', 'approve', null]) {
        expect(await reviewPublisher(reviewer, p, decision, 'note'), String(decision)).toBe('connect:bad_transition');
      }
      expect(await reviewPublisher(reviewer, p, 'verify')).toBeNull();
      for (const decision of ['verify', 'reinstate']) {
        expect(await reviewPublisher(reviewer, p, decision, 'note'), decision).toBe('connect:bad_transition');
      }
      expect(await reviewPublisher(reviewer, p, 'suspend', 'note')).toBeNull();
      for (const decision of ['verify', 'unverify', 'suspend']) {
        expect(await reviewPublisher(reviewer, p, decision, 'note'), decision).toBe('connect:bad_transition');
      }
    });

    it('verify needs the updated_at the reviewer saw (stale otherwise); the other decisions ignore it', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      // 把审核人看到的那一版放到过去，保证发布者随后的修改一定得到不同的时间。
      await db.admin(`update public.connect_publishers set updated_at = '2000-01-01 00:00:00.123456+00' where account_id = $1`, [p]);
      const seen = await seenUpdatedAt(db, p);
      expect(await reviewPublisher(reviewer, p, 'verify', null, null)).toBe('connect:stale');
      await db.as(p, `select public.connect_update_publisher('Harbor Science Lab', 'research_group', null, 'Changed while in review.')`);
      expect(await reviewPublisher(reviewer, p, 'verify', null, seen)).toBe('connect:stale');
      expect(await publisherRow(p)).toEqual({ status: 'unverified', verified_at: false, suspended_at: false });
      expect(await reviewPublisher(reviewer, p, 'verify', null, await seenUpdatedAt(db, p))).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'unverify', 'Check again.', null)).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'suspend', 'Fake.', '2000-01-01')).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'reinstate', 'Appeal.', null)).toBeNull();
    });

    it('checks the transition before staleness, and staleness before the note', async () => {
      const p = await newPublisher(db, reviewer);
      expect(await reviewPublisher(reviewer, p, 'verify', null, null)).toBe('connect:bad_transition');
      const q = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await reviewPublisher(reviewer, q, 'verify', 'x'.repeat(1001), null)).toBe('connect:stale');
    });

    it('a reviewer\'s decisions do not change updated_at, so a reviewer can verify again with the same value', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      const seen = await seenUpdatedAt(db, p);
      expect(await reviewPublisher(reviewer, p, 'verify', null, seen)).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'unverify', 'Check again.')).toBeNull();
      expect(await seenUpdatedAt(db, p)).toBe(seen);
      expect(await reviewPublisher(reviewer, p, 'verify', null, seen)).toBeNull();
    });

    it('verify refuses a publisher whose account is not adult (adults_only)', async () => {
      const p = await newPublisher(db, reviewer);
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [p]);
      expect(await publisherRow(p)).toMatchObject({ status: 'suspended' });
      expect(await reviewPublisher(reviewer, p, 'reinstate', 'Age was wrong, still checking.')).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'verify')).toBe('connect:adults_only');
      expect(await publisherRow(p)).toMatchObject({ status: 'unverified' });
    });

    // connect_0004 改了这一条：以前 unverify / suspend / reinstate 要写说明（note_required）；现在说明都可选，
    // unverify / suspend 要选审核人可选的原因（reason_required），verify / reinstate 不能带原因（invalid_input）。
    // 第二轮：reinstate 的说明仍然必须写（note_required）。
    it('unverify and suspend need a reviewer reason (reason_required); verify and reinstate take none (invalid_input); the note is optional except for reinstate', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      for (const reason of [null, '', 'other', 'profile_changed', 'upheld_reports', 'reinstated', 'Rules_broken']) {
        expect(await reviewPublisher(reviewer, p, 'suspend', 'Fake documents.', CURRENT, reason), String(reason)).toBe('connect:reason_required');
      }
      expect(await reviewPublisher(reviewer, p, 'verify', null, CURRENT, 'rules_broken')).toBe('connect:invalid_input');
      expect(await reviewPublisher(reviewer, p, 'verify', null)).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'unverify', null, CURRENT, null)).toBe('connect:reason_required');
      expect(await reviewPublisher(reviewer, p, 'unverify', '   ', CURRENT, 'website_mismatch')).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'suspend', '', CURRENT, 'identity_not_confirmed')).toBeNull();
      expect(await reviewPublisher(reviewer, p, 'reinstate', null, CURRENT, 'reinstated')).toBe('connect:invalid_input');
      expect(await reviewPublisher(reviewer, p, 'reinstate', ' ')).toBe('connect:note_required');
      expect(await reviewPublisher(reviewer, p, 'reinstate', null)).toBe('connect:note_required');
      expect(await reviewPublisher(reviewer, p, 'reinstate', 'Appeal accepted.')).toBeNull();
      expect(await publisherRow(p)).toEqual({ status: 'unverified', verified_at: false, suspended_at: false });
    });

    it('refuses a note longer than 1000 characters with invalid_input, even on verify', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await reviewPublisher(reviewer, p, 'verify', 'x'.repeat(1001))).toBe('connect:invalid_input');
      expect(await reviewPublisher(reviewer, p, 'verify', 'x'.repeat(1000))).toBeNull();
    });

    it('each decision sets the status and times and writes one log row with the trimmed note', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      await reviewPublisher(reviewer, p, 'verify', '  Documents checked.  ');
      expect(await publisherRow(p)).toEqual({ status: 'verified', verified_at: true, suspended_at: false });
      await reviewPublisher(reviewer, p, 'unverify', 'Address changed.');
      expect(await publisherRow(p)).toEqual({ status: 'unverified', verified_at: false, suspended_at: false });
      await reviewPublisher(reviewer, p, 'verify');
      await reviewPublisher(reviewer, p, 'suspend', 'Asked for money.');
      expect(await publisherRow(p)).toEqual({ status: 'suspended', verified_at: true, suspended_at: true });
      await reviewPublisher(reviewer, p, 'reinstate', 'Appeal accepted.');
      expect(await publisherRow(p)).toEqual({ status: 'unverified', verified_at: false, suspended_at: false });
      expect(
        await db.as(reviewer, 'select reviewer_id, action, target_kind, note from public.connect_review_log where target_id = $1 order by id', [p]),
      ).toEqual([
        // connect_0004：审核人选的原因写在说明前面（unverify / suspend 用的是测试原因 rules_broken）。
        { reviewer_id: reviewer, action: 'verify_publisher', target_kind: 'publisher', note: 'Documents checked.' },
        { reviewer_id: reviewer, action: 'unverify_publisher', target_kind: 'publisher', note: '[rules_broken] Address changed.' },
        { reviewer_id: reviewer, action: 'verify_publisher', target_kind: 'publisher', note: null },
        { reviewer_id: reviewer, action: 'suspend_publisher', target_kind: 'publisher', note: '[rules_broken] Asked for money.' },
        { reviewer_id: reviewer, action: 'reinstate_publisher', target_kind: 'publisher', note: 'Appeal accepted.' },
      ]);
    });

    it('a refused decision changes nothing and writes no log row', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      // connect_0004：以前这里靠空白的说明被拒绝（note_required）；现在说明可选，改为不给原因（reason_required）。
      await reviewPublisher(reviewer, p, 'suspend', ' ', CURRENT, null);
      await reviewPublisher(reviewer, p, 'unverify', 'x');
      await reviewPublisher(reviewer, p, 'verify', null, null);
      expect(await publisherRow(p)).toEqual({ status: 'unverified', verified_at: false, suspended_at: false });
      expect(await db.admin('select 1 as x from public.connect_review_log where target_id = $1', [p])).toEqual([]);
    });

    // connect_0004 改了这一条：以前只有 4 个参数的版本；现在只有 5 个参数的版本（多 p_reason），4 个参数的被 drop。
    it('only the five-argument version exists (the old three- and four-argument ones are dropped)', async () => {
      const rows = await db.admin<{ fn: string }>(
        `select p.oid::regprocedure::text as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in ('connect_review_publisher', 'connect_review_quest') order by 1`,
      );
      expect(rows.map((r) => r.fn)).toEqual([
        'connect_review_publisher(uuid,text,text,text,timestamp with time zone)',
        'connect_review_quest(uuid,text,text,text,timestamp with time zone)',
      ]);
    });
  });

  describe('reviewers and publishers are different people', () => {
    it('an account given the reviewer role after registering as a publisher is not a reviewer: it reads nothing a reviewer reads', async () => {
      const both = await reviewerWithPublisherRow();
      const other = await newPublisher(db, reviewer, { status: 'unverified', name: 'Other Unverified Lab' });
      const inReview = await newDraft(db, await newPublisher(db, reviewer));
      await db.admin(`update public.connect_quests set status = 'in_review', submitted_at = now() where id = $1`, [inReview]);
      expect(await db.as(both, 'select * from public.connect_review_log')).toEqual([]);
      expect(await db.as(both, 'select * from public.connect_publishers where account_id = $1', [other])).toEqual([]);
      expect(await db.as(both, 'select * from public.connect_quests where id = $1', [inReview])).toEqual([]);
      // 同样的读法，真正的审核人读得到。
      expect(await db.as(reviewer, 'select account_id from public.connect_publishers where account_id = $1', [other])).toHaveLength(1);
      expect(await db.as(reviewer, 'select id from public.connect_quests where id = $1', [inReview])).toHaveLength(1);
    });

    it('such an account cannot call the review functions (not_reviewer)', async () => {
      const both = await reviewerWithPublisherRow('verified');
      const target = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await reviewPublisher(both, target, 'verify')).toBe('connect:not_reviewer');
      expect(await reviewPublisher(both, both, 'unverify', 'Self.')).toBe('connect:not_reviewer');
      const quest = await newDraft(db, both);
      expect(await submit(both, quest)).toBeNull();
      expect(await reviewQuest(both, quest, 'approve')).toBe('connect:not_reviewer');
      expect(await questStatus(quest)).toBe('in_review');
    });
  });

  describe('connect_review_log', () => {
    it('only reviewers read it, and nobody writes it or uses its id sequence directly', async () => {
      const p = await newPublisher(db, reviewer);
      expect(await db.as(p, 'select * from public.connect_review_log')).toEqual([]);
      expect((await db.as(reviewer, 'select 1 as x from public.connect_review_log')).length).toBeGreaterThan(0);
      expect(
        await db.refusal(reviewer, `insert into public.connect_review_log (action, target_kind, target_id) values ('verify_publisher', 'publisher', 'x')`),
      ).toMatch(/permission denied/);
      expect(await db.refusal(reviewer, `select nextval('public.connect_review_log_id_seq')`)).toMatch(/permission denied/);
      expect(await db.refusal(reviewer, 'delete from public.connect_review_log')).toMatch(/permission denied/);
    });

    it('accepts only the listed actions and target kinds', async () => {
      await expect(
        db.admin(`insert into public.connect_review_log (action, target_kind, target_id) values ('ban_publisher', 'publisher', 'x')`),
      ).rejects.toThrow(CHECK_VIOLATION);
      await expect(
        db.admin(`insert into public.connect_review_log (action, target_kind, target_id) values ('verify_publisher', 'account', 'x')`),
      ).rejects.toThrow(CHECK_VIOLATION);
    });

    it('keeps who made a decision after that reviewer\'s account is deleted (no foreign key on reviewer_id)', async () => {
      const leaving = await newReviewer(db);
      const p = await newPublisher(db, leaving);
      await db.admin('delete from auth.users where id = $1', [leaving]);
      expect(await db.admin('select 1 as x from public.accounts where id = $1', [leaving])).toEqual([]);
      expect(await db.admin(`select reviewer_id from public.connect_review_log where target_id = $1 and action = 'verify_publisher'`, [p])).toEqual([
        { reviewer_id: leaving },
      ]);
      expect(
        await db.admin(`select conname from pg_constraint where conrelid = 'public.connect_review_log'::regclass and contype = 'f'`),
      ).toEqual([]);
    });
  });

  describe('connect_quests: direct writes by the publisher', () => {
    it('a publisher can insert a partial draft for itself, not for another publisher', async () => {
      const p = await newPublisher(db, reviewer);
      const other = await newPublisher(db, reviewer);
      const id = await newDraft(db, p, { title: 'Only a title' }, { complete: false });
      expect(await adminRow(db, 'select status, title, goal from public.connect_quests where id = $1', [id])).toEqual({
        status: 'draft',
        title: 'Only a title',
        goal: null,
      });
      expect(await db.refusal(p, `insert into public.connect_quests (publisher_id, title) values ($1, 'x')`, [other])).toMatch(/row-level security/);
    });

    it('an account that is not a publisher cannot insert a draft', async () => {
      const student = await db.newAccount('18_plus');
      expect(await db.refusal(student, `insert into public.connect_quests (publisher_id, title) values ($1, 'x')`, [student])).toMatch(
        /foreign key/,
      );
    });

    it('clients cannot write the id, status or bookkeeping columns, or move a draft to another publisher', async () => {
      const p = await newPublisher(db, reviewer);
      const other = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      for (const column of ['id', 'created_at', 'updated_at', 'submitted_at', 'first_submitted_at', 'reviewed_at', 'published_at']) {
        const value = column === 'id' ? 'gen_random_uuid()' : 'now()';
        expect(await db.refusal(p, `insert into public.connect_quests (publisher_id, ${column}) values ($1, ${value})`, [p]), column).toMatch(
          /permission denied/,
        );
      }
      for (const set of [
        `status = 'in_review'`,
        'publisher_id = $2',
        'updated_at = now()',
        'published_at = now()',
        'reviewed_at = now()',
        'first_submitted_at = null',
        'first_submitted_at = now()',
      ]) {
        const params = set.includes('$2') ? [id, other] : [id];
        expect(await db.refusal(p, `update public.connect_quests set ${set} where id = $1`, params), set).toMatch(/permission denied/);
      }
    });

    it('created_at and updated_at are filled by the database', async () => {
      const p = await newPublisher(db, reviewer);
      const [row] = await db.admin<{ id: string }>(
        `insert into public.connect_quests (publisher_id, title, created_at, updated_at)
         values ($1, 'Backdated', '2000-01-01', '2000-01-01') returning id`,
        [p],
      );
      expect(
        await adminRow(
          db,
          `select created_at > '2001-01-01' as created_now, updated_at > '2001-01-01' as updated_now from public.connect_quests where id = $1`,
          [row.id],
        ),
      ).toEqual({ created_now: true, updated_now: true });
      await db.admin(`update public.connect_quests set updated_at = '2000-01-01', title = 'Edited' where id = $1`, [row.id]);
      expect(await adminRow(db, `select updated_at > '2001-01-01' as updated_now from public.connect_quests where id = $1`, [row.id])).toEqual({
        updated_now: true,
      });
    });

    it('a publisher edits only its own drafts', async () => {
      const p = await newPublisher(db, reviewer);
      const other = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await db.as(other, `update public.connect_quests set title = 'Taken over' where id = $1 returning id`, [id])).toEqual([]);
      expect(await db.as(other, 'select id from public.connect_quests where id = $1', [id])).toEqual([]);
      expect(await db.as(p, `update public.connect_quests set title = 'Renamed' where id = $1 returning title`, [id])).toEqual([{ title: 'Renamed' }]);
    });

    it('nobody can delete a quest directly, not even their own draft', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await db.refusal(p, 'delete from public.connect_quests where id = $1', [id])).toMatch(/permission denied/);
      expect(await questStatus(id)).toBe('draft');
    });

    it('a draft is invisible to other publishers and to reviewers', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await db.as(await newPublisher(db, reviewer), 'select id from public.connect_quests where id = $1', [id])).toEqual([]);
      expect(await db.as(reviewer, 'select id from public.connect_quests where id = $1', [id])).toEqual([]);
    });
  });

  describe('connect_delete_quest', () => {
    it('refuses another publisher\'s quest, an unknown id and a session without a user id with not_found', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await deleteQuest(await newPublisher(db, reviewer), id)).toBe('connect:not_found');
      expect(await deleteQuest(p, MISSING_ID)).toBe('connect:not_found');
      expect(await deleteQuest(NO_USER, id)).toBe('connect:not_found');
      expect(await deleteQuest(reviewer, id)).toBe('connect:not_found');
      expect(await questStatus(id)).toBe('draft');
    });

    it('only a draft can be deleted (bad_transition for every other status)', async () => {
      const p = await newPublisher(db, reviewer);
      const inReview = await newDraft(db, p);
      await submit(p, inReview);
      const published = await newPublishedQuest(db, reviewer, p);
      const rejected = await newDraft(db, p);
      await submit(p, rejected);
      await reviewQuest(reviewer, rejected, 'reject', 'Unclear.');
      const removed = await newPublishedQuest(db, reviewer, p);
      await reviewQuest(reviewer, removed, 'remove', 'Off topic.');
      for (const [status, id] of [['in_review', inReview], ['published', published], ['rejected', rejected], ['removed', removed]]) {
        expect(await deleteQuest(p, id), status).toBe('connect:bad_transition');
        expect(await questStatus(id)).toBe(status);
      }
    });

    it('a draft that was ever submitted cannot be deleted (bad_transition), the same whether or not an invitation or report points to it', async () => {
      const p = await newPublisher(db, reviewer);
      const withdraw = (quest: string) => db.as(p, 'select public.connect_withdraw_quest($1)', [quest]);
      // 什么都没指向它：只提交过一次就撤回。
      const plain = await newDraft(db, p);
      await submit(p, plain);
      await withdraw(plain);
      const rejected = await newDraft(db, p);
      await submit(p, rejected);
      await reviewQuest(reviewer, rejected, 'reject', 'Unclear.');
      await withdraw(rejected);
      const invited = await newPublishedQuest(db, reviewer, p);
      const inv = await invite(db, p, (await newSharingStudent(db, '18_plus')).handle, invited);
      await withdraw(invited);
      expect(await adminRow(db, 'select status from public.connect_invitations where id = $1', [inv])).toEqual({ status: 'withdrawn' });
      const reported = await newPublishedQuest(db, reviewer, p);
      await db.as(await db.newAccount('18_plus'), `select public.connect_file_report('quest', $1, 'misleading', null)`, [reported]);
      await withdraw(reported);
      for (const id of [plain, rejected, invited, reported]) {
        expect(await deleteQuest(p, id)).toBe('connect:bad_transition');
        expect(await questStatus(id)).toBe('draft');
      }
    });

    it('a draft that was never submitted is deleted, complete or not', async () => {
      const p = await newPublisher(db, reviewer);
      const complete = await newDraft(db, p);
      const partial = await newDraft(db, p, { title: 'Only a title' }, { complete: false });
      for (const id of [complete, partial]) {
        expect(await deleteQuest(p, id)).toBeNull();
        expect(await questStatus(id)).toBeUndefined();
      }
    });
  });

  describe('connect_quests.first_submitted_at', () => {
    const first = async (id: string) =>
      (await adminRow<{ t: string | null }>(db, 'select first_submitted_at::text as t from public.connect_quests where id = $1', [id]))?.t;

    it('is empty on a new draft and set by the first submission', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await first(id)).toBeNull();
      await submit(p, id);
      expect(
        await adminRow(db, 'select first_submitted_at is not null and first_submitted_at = submitted_at as same from public.connect_quests where id = $1', [id]),
      ).toEqual({ same: true });
    });

    it('is also filled when a quest leaves draft through a direct write by the table owner, so that quest cannot be deleted either', async () => {
      const p = await newPublisher(db, reviewer);
      const updated = await newDraft(db, p);
      await db.admin(`update public.connect_quests set status = 'in_review' where id = $1`, [updated]);
      const [inserted] = await db.admin<{ id: string }>(
        `insert into public.connect_quests (publisher_id, status, submitted_at, title, goal, category, eligibility, format, schedule,
           compensation, no_fee, no_upfront_payment, deadline, source_url)
         select publisher_id, 'published', '2000-01-01 00:00:00.123456+00', title, goal, category, eligibility, format, schedule,
           compensation, no_fee, no_upfront_payment, deadline, source_url
         from public.connect_quests where id = $1 returning id`,
        [updated],
      );
      expect(await first(updated)).not.toBeNull();
      expect(await first(inserted.id)).toBe('2000-01-01 00:00:00.123456+00');
      for (const id of [updated, inserted.id]) {
        await db.as(p, 'select public.connect_withdraw_quest($1)', [id]);
        expect(await deleteQuest(p, id)).toBe('connect:bad_transition');
      }
    });

    it('survives withdrawal and resubmission, and not even a direct write can change or clear it', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      // 先由 admin 填一个可以分辨的旧值（为空时可以填），之后它就不能再变。
      await db.admin(`update public.connect_quests set first_submitted_at = '2000-01-01 00:00:00.123456+00' where id = $1`, [id]);
      const old = '2000-01-01 00:00:00.123456+00';
      expect(await first(id)).toBe(old);
      await submit(p, id);
      expect(await first(id)).toBe(old);
      await db.as(p, 'select public.connect_withdraw_quest($1)', [id]);
      expect(await adminRow(db, 'select submitted_at from public.connect_quests where id = $1', [id])).toEqual({ submitted_at: null });
      expect(await first(id)).toBe(old);
      await submit(p, id);
      expect(await first(id)).toBe(old);
      for (const value of ['null', 'now()']) {
        await db.admin(`update public.connect_quests set first_submitted_at = ${value} where id = $1`, [id]);
        expect(await first(id), value).toBe(old);
      }
    });
  });

  describe('connect_quests: table checks', () => {
    it('content columns have length, list and range limits', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p, {}, { complete: false });
      const bad: [string, unknown][] = [
        ['title = $2', 'x'.repeat(121)],
        ['goal = $2', 'x'.repeat(1001)],
        ['category = $2', 'party'],
        ['eligibility = $2', 'x'.repeat(1001)],
        ['format = $2', 'unknown'],
        ['location = $2', 'x'.repeat(201)],
        ['schedule = $2', 'x'.repeat(501)],
        ['compensation = $2', 'x'.repeat(501)],
        ['source_url = $2', 'http://lab.example.org'],
        ['source_url = $2', 'https://lab.example.org/a b'],
        ['source_url = $2', 'https://' + 'a'.repeat(293)],
        ['hours_per_week = $2::numeric', '0'],
        ['hours_per_week = $2::numeric', '168.5'],
        ['hours_per_week = $2::numeric', 'NaN'],
        ['hours_per_week = $2::numeric', 'Infinity'],
        ['hours_per_week = $2::numeric', '-Infinity'],
        ['pay_usd = $2::numeric', '-1'],
        ['pay_usd = $2::numeric', '1000000.01'],
        ['pay_usd = $2::numeric', 'NaN'],
        ['pay_usd = $2::numeric', 'Infinity'],
        ['pay_usd = $2::numeric', '-Infinity'],
        [`start_date = '2027-02-01', end_date = $2::date`, '2027-01-31'],
      ];
      for (const [set, value] of bad) {
        expect(await db.refusal(p, `update public.connect_quests set ${set} where id = $1`, [id, value]), `${set} ${String(value).slice(0, 20)}`).toMatch(
          CHECK_VIOLATION,
        );
      }
      const good: [string, unknown][] = [
        ['hours_per_week = $2::numeric', '168'],
        ['hours_per_week = $2::numeric', '0.5'],
        ['pay_usd = $2::numeric', '0'],
        ['pay_usd = $2::numeric', '1000000'],
        [`start_date = '2027-02-01', end_date = $2::date`, '2027-02-01'],
        ['source_url = $2', 'https://' + 'a'.repeat(292)],
      ];
      for (const [set, value] of good) {
        expect(await db.refusal(p, `update public.connect_quests set ${set} where id = $1`, [id, value]), set).toBeNull();
      }
    });

    it('a quest cannot leave draft with any required field missing or blank, even when written directly', async () => {
      const p = await newPublisher(db, reviewer);
      const holes = [
        'title = null',
        `title = '   '`,
        'goal = null',
        `goal = ''`,
        'category = null',
        'eligibility = null',
        'format = null',
        'schedule = null',
        `compensation = ' '`,
        'deadline = null',
        'source_url = null',
        'no_upfront_payment = false',
        `format = 'in_person', location = null`,
        `format = 'hybrid', location = '  '`,
      ];
      for (const hole of holes) {
        const id = await newDraft(db, p);
        await expect(db.admin(`update public.connect_quests set status = 'in_review', ${hole} where id = $1`, [id]), hole).rejects.toThrow(
          /connect_quests_complete/,
        );
      }
      const ok = await newDraft(db, p, { format: 'in_person', location: 'Harbor Library' });
      await expect(db.admin(`update public.connect_quests set status = 'in_review' where id = $1`, [ok])).resolves.toEqual([]);
    });
  });

  describe('connect_submit_quest', () => {
    it('refuses another publisher\'s quest, an unknown id and a caller who is not a publisher with not_found', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await submit(await newPublisher(db, reviewer), id)).toBe('connect:not_found');
      expect(await submit(p, MISSING_ID)).toBe('connect:not_found');
      expect(await submit(await db.newAccount('18_plus'), id)).toBe('connect:not_found');
      expect(await submit(NO_USER, id)).toBe('connect:not_found');
    });

    it('refuses a quest that is not a draft with bad_transition', async () => {
      const p = await newPublisher(db, reviewer);
      const inReview = await newDraft(db, p);
      expect(await submit(p, inReview)).toBeNull();
      expect(await submit(p, inReview)).toBe('connect:bad_transition');
      const published = await newPublishedQuest(db, reviewer, p);
      expect(await submit(p, published)).toBe('connect:bad_transition');
    });

    it('a suspended publisher gets suspended, before the content is checked', async () => {
      const p = await newPublisher(db, reviewer);
      const incomplete = await newDraft(db, p, { title: null });
      await reviewPublisher(reviewer, p, 'suspend', 'Test.');
      expect(await submit(p, incomplete)).toBe('connect:suspended');
    });

    it('an unverified publisher gets not_verified, before the content is checked', async () => {
      const p = await newPublisher(db, reviewer, { status: 'unverified' });
      expect(await submit(p, await newDraft(db, p, { title: null }))).toBe('connect:not_verified');
    });

    it('every required field must be filled and not blank (incomplete otherwise)', async () => {
      const p = await newPublisher(db, reviewer);
      const holes: Record<string, unknown>[] = [
        { title: null },
        { title: '   ' },
        { goal: null },
        { goal: ' ' },
        { category: null },
        { eligibility: null },
        { eligibility: '  ' },
        { format: null },
        { schedule: null },
        { schedule: ' ' },
        { compensation: null },
        { compensation: '  ' },
        { source_url: null },
        { deadline: null },
        { format: 'in_person', location: null },
        { format: 'hybrid', location: '   ' },
      ];
      for (const hole of holes) {
        const id = await newDraft(db, p, hole);
        expect(await submit(p, id), JSON.stringify(hole)).toBe('connect:incomplete');
        expect(await questStatus(id)).toBe('draft');
      }
    });

    it('an online quest needs no location; an in-person quest with a location is complete', async () => {
      const p = await newPublisher(db, reviewer);
      expect(await submit(p, await newDraft(db, p, { format: 'online', location: null }))).toBeNull();
      expect(await submit(p, await newDraft(db, p, { format: 'in_person', location: 'Harbor Library' }))).toBeNull();
    });

    it('checks completeness before the deadline, then refuses a deadline before today (UTC); today is fine', async () => {
      const p = await newPublisher(db, reviewer);
      const yesterday = await utcDay(db, -1);
      expect(await submit(p, await newDraft(db, p, { title: null, deadline: yesterday }))).toBe('connect:incomplete');
      expect(await submit(p, await newDraft(db, p, { deadline: yesterday }))).toBe('connect:deadline_passed');
      expect(await submit(p, await newDraft(db, p, { deadline: await utcDay(db, 0) }))).toBeNull();
    });

    it('a successful submission sets in_review and submitted_at and counts once for today', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newDraft(db, p);
      expect(await submit(p, id)).toBeNull();
      expect(
        await adminRow(db, 'select status, submitted_at is not null as submitted, published_at from public.connect_quests where id = $1', [id]),
      ).toEqual({ status: 'in_review', submitted: true, published_at: null });
      expect(await db.as(p, `select day::text as day, kind, n from public.connect_daily_counts`)).toEqual([
        { day: await utcDay(db, 0), kind: 'quest_submission', n: 1 },
      ]);
    });

    it('refused submissions, including the one over the limit, do not raise the counter', async () => {
      const p = await newPublisher(db, reviewer);
      await submit(p, await newDraft(db, p, { title: null }));
      await submit(p, await newDraft(db, p, { deadline: await utcDay(db, -1) }));
      expect(await db.as(p, 'select n from public.connect_daily_counts')).toEqual([]);
      for (let i = 0; i < CONNECT_LIMITS.quest_submissions_per_day; i++) {
        expect(await submit(p, await newDraft(db, p))).toBeNull();
      }
      expect(await submit(p, await newDraft(db, p))).toBe('connect:daily_limit');
      expect(await db.as(p, 'select n from public.connect_daily_counts')).toEqual([{ n: CONNECT_LIMITS.quest_submissions_per_day }]);
    });

    it('another account cannot read a publisher\'s daily counter', async () => {
      const p = await newPublisher(db, reviewer);
      await submit(p, await newDraft(db, p));
      expect(await db.as(reviewer, 'select * from public.connect_daily_counts where account_id = $1', [p])).toEqual([]);
    });
  });

  describe('connect_withdraw_quest', () => {
    const withdraw = (uid: string, quest: string) => db.refusal(uid, 'select public.connect_withdraw_quest($1)', [quest]);

    it('refuses another publisher\'s quest and an unknown id with not_found', async () => {
      const p = await newPublisher(db, reviewer);
      const id = await newPublishedQuest(db, reviewer, p);
      expect(await withdraw(await newPublisher(db, reviewer), id)).toBe('connect:not_found');
      expect(await withdraw(p, MISSING_ID)).toBe('connect:not_found');
      expect(await questStatus(id)).toBe('published');
    });

    it('refuses a draft and a removed quest with bad_transition', async () => {
      const p = await newPublisher(db, reviewer);
      expect(await withdraw(p, await newDraft(db, p))).toBe('connect:bad_transition');
      const removed = await newPublishedQuest(db, reviewer, p);
      await reviewQuest(reviewer, removed, 'remove', 'Off topic.');
      expect(await withdraw(p, removed)).toBe('connect:bad_transition');
    });

    it('in-review, published and rejected quests go back to draft with the review times cleared', async () => {
      const p = await newPublisher(db, reviewer);
      const inReview = await newDraft(db, p);
      await submit(p, inReview);
      const published = await newPublishedQuest(db, reviewer, p);
      const rejected = await newDraft(db, p);
      await submit(p, rejected);
      await reviewQuest(reviewer, rejected, 'reject', 'Goal unclear.');
      for (const id of [inReview, published, rejected]) {
        expect(await withdraw(p, id)).toBeNull();
        expect(
          await adminRow(db, 'select status, submitted_at, reviewed_at, published_at from public.connect_quests where id = $1', [id]),
        ).toEqual({ status: 'draft', submitted_at: null, reviewed_at: null, published_at: null });
      }
    });
  });

  describe('connect_review_quest', () => {
    it('refuses an unknown id and a draft with not_found', async () => {
      const p = await newPublisher(db, reviewer);
      expect(await reviewQuest(reviewer, MISSING_ID, 'approve')).toBe('connect:not_found');
      expect(await reviewQuest(reviewer, await newDraft(db, p), 'approve')).toBe('connect:not_found');
    });

    it('refuses an unknown decision or one that does not fit the status with bad_transition', async () => {
      const p = await newPublisher(db, reviewer);
      const inReview = await newDraft(db, p);
      await submit(p, inReview);
      for (const decision of ['remove', 'publish', null]) {
        expect(await reviewQuest(reviewer, inReview, decision, 'note'), String(decision)).toBe('connect:bad_transition');
      }
      const published = await newPublishedQuest(db, reviewer, p);
      for (const decision of ['approve', 'reject']) {
        expect(await reviewQuest(reviewer, published, decision, 'note'), decision).toBe('connect:bad_transition');
      }
      await reviewQuest(reviewer, inReview, 'reject', 'Unclear.');
      for (const decision of ['approve', 'reject', 'remove']) {
        expect(await reviewQuest(reviewer, inReview, decision, 'note'), decision).toBe('connect:bad_transition');
      }
    });

    it('approve and reject need the submitted_at the reviewer saw (stale otherwise); remove ignores it', async () => {
      const p = await newPublisher(db, reviewer);
      const a = await newDraft(db, p);
      await submit(p, a);
      // 把审核人看到的那一版放到过去，保证重新提交一定得到不同的时间。
      await db.admin(`update public.connect_quests set submitted_at = '2000-01-01 00:00:00.123456+00' where id = $1`, [a]);
      const seen = await seenSubmittedAt(db, a);
      expect(await reviewQuest(reviewer, a, 'approve', null, null)).toBe('connect:stale');
      expect(await reviewQuest(reviewer, a, 'reject', 'Unclear.', null)).toBe('connect:stale');
      // 微秒也要对上：只到毫秒的值（JS 的 Date 就是这样）算过期。
      expect(await reviewQuest(reviewer, a, 'approve', null, '2000-01-01 00:00:00.123+00')).toBe('connect:stale');
      // 发布者撤回、改了内容、重新提交：审核人手里那一版过期了。
      await db.as(p, 'select public.connect_withdraw_quest($1)', [a]);
      await db.as(p, `update public.connect_quests set goal = 'Send a deposit first.' where id = $1`, [a]);
      expect(await submit(p, a)).toBeNull();
      expect(await reviewQuest(reviewer, a, 'approve', null, seen)).toBe('connect:stale');
      expect(await reviewQuest(reviewer, a, 'reject', 'Unclear.', seen)).toBe('connect:stale');
      expect(await questStatus(a)).toBe('in_review');
      expect(await reviewQuest(reviewer, a, 'approve', null, await seenSubmittedAt(db, a))).toBeNull();
      expect(await reviewQuest(reviewer, a, 'remove', 'Asked for a deposit.', null)).toBeNull();
      expect(await questStatus(a)).toBe('removed');
    });

    it('checks the transition before staleness, and staleness before the note', async () => {
      const p = await newPublisher(db, reviewer);
      expect(await reviewQuest(reviewer, await newPublishedQuest(db, reviewer, p), 'approve', null, null)).toBe('connect:bad_transition');
      const a = await newDraft(db, p);
      await submit(p, a);
      expect(await reviewQuest(reviewer, a, 'reject', null, null)).toBe('connect:stale');
    });

    // connect_0004 改了这一条：以前 reject / remove 要写说明（note_required）；现在说明可选，reject / remove 要选审核人
    // 可选的原因（reason_required），approve 不能带原因（invalid_input）。
    it('reject and remove need a reviewer reason (reason_required); approve takes none (invalid_input); the note is optional', async () => {
      const p = await newPublisher(db, reviewer);
      const a = await newDraft(db, p);
      await submit(p, a);
      for (const reason of [null, '', 'other', 'upheld_report', 'Duplicate']) {
        expect(await reviewQuest(reviewer, a, 'reject', 'Unclear.', CURRENT, reason), String(reason)).toBe('connect:reason_required');
      }
      expect(await reviewQuest(reviewer, a, 'approve', null, CURRENT, 'duplicate')).toBe('connect:invalid_input');
      expect(await reviewQuest(reviewer, a, 'approve', null)).toBeNull();
      expect(await reviewQuest(reviewer, a, 'remove', 'Fee.', CURRENT, null)).toBe('connect:reason_required');
      expect(await questStatus(a)).toBe('published');
      expect(await reviewQuest(reviewer, a, 'remove', '  ', CURRENT, 'fee_or_upfront_payment')).toBeNull();
      expect(await questStatus(a)).toBe('removed');
    });

    it('refuses a note longer than 1000 characters with invalid_input', async () => {
      const p = await newPublisher(db, reviewer);
      const a = await newDraft(db, p);
      await submit(p, a);
      expect(await reviewQuest(reviewer, a, 'reject', 'x'.repeat(1001))).toBe('connect:invalid_input');
      expect(await questStatus(a)).toBe('in_review');
    });

    it('approve needs the publisher to be verified at the time of approval (not_verified)', async () => {
      const p = await newPublisher(db, reviewer);
      const a = await newDraft(db, p);
      await submit(p, a);
      await reviewPublisher(reviewer, p, 'unverify', 'Check again.');
      expect(await reviewQuest(reviewer, a, 'approve')).toBe('connect:not_verified');
      expect(await questStatus(a)).toBe('in_review');
    });

    it('each decision sets the times and writes one log row with the trimmed note', async () => {
      const p = await newPublisher(db, reviewer);
      const approved = await newDraft(db, p);
      const rejected = await newDraft(db, p);
      await submit(p, approved);
      await submit(p, rejected);
      await reviewQuest(reviewer, approved, 'approve', '  Looks fine.  ');
      await reviewQuest(reviewer, rejected, 'reject', 'Deadline unclear.');
      await reviewQuest(reviewer, approved, 'remove', 'Asked for a deposit.');
      const times = `select status, reviewed_at is not null as reviewed, published_at is not null as published from public.connect_quests where id = $1`;
      expect(await adminRow(db, times, [approved])).toEqual({ status: 'removed', reviewed: true, published: true });
      expect(await adminRow(db, times, [rejected])).toEqual({ status: 'rejected', reviewed: true, published: false });
      expect(
        await db.as(
          reviewer,
          `select target_id, action, target_kind, note from public.connect_review_log where target_id in ($1, $2) order by id`,
          [approved, rejected],
        ),
      ).toEqual([
        // connect_0004：审核人选的原因写在说明前面（reject / remove 用的是测试原因 missing_information）。
        { target_id: approved, action: 'approve_quest', target_kind: 'quest', note: 'Looks fine.' },
        { target_id: rejected, action: 'reject_quest', target_kind: 'quest', note: '[missing_information] Deadline unclear.' },
        { target_id: approved, action: 'remove_quest', target_kind: 'quest', note: '[missing_information] Asked for a deposit.' },
      ]);
    });
  });

  describe('locking', () => {
    it('no function locks a connect_publishers row with FOR UPDATE (it would block foreign-key checks); FOR NO KEY UPDATE is used', async () => {
      const rows = await db.admin<{ name: string; src: string }>(
        `select p.proname as name, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname like 'connect\\_%'`,
      );
      const offenders: string[] = [];
      let noKey = 0;
      for (const { name, src } of rows) {
        for (const statement of src.split(';')) {
          if (!/public\.connect_publishers\b/.test(statement)) continue;
          if (/\bfor\s+update\b/i.test(statement)) offenders.push(`${name}: ${statement.trim().slice(0, 80)}`);
          if (/\bfor\s+no\s+key\s+update\b/i.test(statement)) noKey += 1;
        }
      }
      expect(offenders).toEqual([]);
      expect(noKey).toBeGreaterThanOrEqual(5);
    });
  });

  describe('connect_published_quests', () => {
    it('refuses a session without a user id with not_signed_in', async () => {
      expect(await db.refusal(NO_USER, 'select * from public.connect_published_quests()')).toBe('connect:not_signed_in');
    });

    it('refuses a signed-in session without an account row with no_account; it also reads no verified publishers', async () => {
      const p = await newPublisher(db, reviewer, { name: 'Account Check Lab' });
      await newPublishedQuest(db, reviewer, p);
      const signInOnly = await db.newSignIn();
      expect(await db.refusal(signInOnly, 'select * from public.connect_published_quests()')).toBe('connect:no_account');
      expect(await db.as(signInOnly, 'select account_id from public.connect_publishers')).toEqual([]);
      // 有账号的学生照常能读。
      const student = await db.newAccount('18_plus');
      expect((await db.as(student, 'select id from public.connect_published_quests() where publisher_id = $1', [p])).length).toBe(1);
      expect(await db.as(student, 'select account_id from public.connect_publishers where account_id = $1', [p])).toEqual([{ account_id: p }]);
    });

    it('lists published quests of verified publishers due today or later, newest first, with exactly the public columns', async () => {
      const p = await newPublisher(db, reviewer, { name: 'Listing Lab' });
      const older = await newPublishedQuest(db, reviewer, p, { title: 'Older' });
      const newer = await newPublishedQuest(db, reviewer, p, { title: 'Newer' });
      const pastDue = await newPublishedQuest(db, reviewer, p, { title: 'Past due' });
      await db.admin('update public.connect_quests set deadline = $2::date where id = $1', [pastDue, await utcDay(db, -1)]);
      await db.admin('update public.connect_quests set deadline = $2::date where id = $1', [older, await utcDay(db, 0)]);
      const inReview = await newDraft(db, p, { title: 'In review' });
      await submit(p, inReview);
      const student = await db.newAccount('13_17');
      const rows = await db.as(student, 'select * from public.connect_published_quests() where publisher_id = $1', [p]);
      expect(rows.map((r) => r.title)).toEqual(['Newer', 'Older']);
      expect(rows[0]).toMatchObject({ id: newer, publisher_id: p, publisher_name: 'Listing Lab', publisher_kind: 'research_group' });
      expect(Object.keys(rows[0])).toEqual([
        'id',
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
        'published_at',
        'publisher_id',
        'publisher_name',
        'publisher_kind',
      ]);
    });

    it('hides the quests of a publisher that is suspended or unverified', async () => {
      const p = await newPublisher(db, reviewer);
      await newPublishedQuest(db, reviewer, p);
      const student = await db.newAccount('18_plus');
      const count = async () => (await db.as(student, 'select id from public.connect_published_quests() where publisher_id = $1', [p])).length;
      expect(await count()).toBe(1);
      await reviewPublisher(reviewer, p, 'suspend', 'Test.');
      expect(await count()).toBe(0);
      await reviewPublisher(reviewer, p, 'reinstate', 'Test.');
      expect(await count()).toBe(0);
    });
  });
});

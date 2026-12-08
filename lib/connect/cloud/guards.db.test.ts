/**
 * connect_0004（原因与防护）的数据库测试，在进程内的 Postgres 里执行真正的迁移文件（./test-db）：
 * - 被暂停的发布者不能直接写任务表（只拦客户端的直接写入；撤回、删除等 security definer 函数不受影响）；
 * - 每个发布者最多 20 条草稿（只在新建时检查；撤回成草稿不受限）；和 rules.ts 的 saveQuestDraftRefusal 逐项对照；
 *   别的登录账号替发布者新建：不管对方有几条草稿都是同一个行级权限的错误，也不锁对方的行；
 * - 原因只有本人和审核人读得到，已核验的行原因为空，客户端写不了原因；
 * - 过期任务的批准按契约的顺序被拒（deadline_passed）；
 * - 卡片消失（保存时关掉分享 / 什么都没分享、停止分享、清空设置、审核人锁定、年龄段改为未成年）时待回应的邀请改为
 *   已拒绝，发布者读到的行和学生自己拒绝时逐列相同（id、share_handle 和时间除外）；学生照样能删除账号；
 * - 每个原因在哪里写入、在哪里清空（三种暂停都换掉已有的原因），审核记录的说明格式；
 * - 在已经有数据的库上运行 connect_0004：补上能确定的原因（任务只认举报处理自己在同一个事务里做的下架，时间相同不算）、
 *   别的一行不改，再运行一次什么都不改。
 * 草稿上限的并发（两个连接同时新建）在这里测不了：PGlite 只有一个连接，只能做顺序的测试；由主导在 Supabase 测试项目上
 * 用两个连接验证一次（见迁移文件里的说明）。
 * 每个 describe 共用一个数据库；每个测试自己新建要用的账号，互不影响。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminRow,
  COMPLETE_QUEST,
  connectTableNames,
  hasReviewReasons,
  invite,
  MISSING_ID,
  newDraft,
  newPublishedQuest,
  newPublisher,
  newReviewer,
  newSharingStudent,
  respond,
  reviewPublisherAs,
  reviewQuestAs,
  saveSettings,
  seenSubmittedAt,
  seenUpdatedAt,
  SHARE_ALL,
  tableSnapshot,
} from './db-fixtures';
import {
  CONNECT_LIMITS,
  CONNECT_PUBLISHER_REASONS,
  CONNECT_QUEST_REASONS,
  PUBLISHER_REASONS,
  QUEST_REASONS,
  saveQuestDraftRefusal,
  type PublisherStatus,
} from './rules';
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, createTestDb, migrationSql, type Row, type TestDb } from './test-db';

const TIMEOUT = 60_000;
const V4 = 'connect_0004_reasons_and_guards.sql';

// ───────── 小工具（都只走迁移里的函数或以表所有者身份读写，写明了的准备步骤除外）─────────

type PublisherState = { status: string; status_reason: string | null };
type QuestState = { status: string; review_reason: string | null };

function publisherState(db: TestDb, account: string) {
  return adminRow<PublisherState>(db, 'select status, status_reason from public.connect_publishers where account_id = $1', [account]);
}

function questState(db: TestDb, quest: string) {
  return adminRow<QuestState>(db, 'select status, review_reason from public.connect_quests where id = $1', [quest]);
}

/** 这个对象最新的一条审核记录。 */
function lastLog(db: TestDb, target: string) {
  return adminRow<{ reviewer_id: string | null; action: string; note: string | null }>(
    db,
    'select reviewer_id, action, note from public.connect_review_log where target_id = $1 order by id desc limit 1',
    [target],
  );
}

function reviewPublisher(
  db: TestDb,
  reviewer: string,
  account: string,
  decision: string,
  reason: string | null,
  note: string | null,
  seen: string | null = null,
) {
  return db.refusal(reviewer, 'select public.connect_review_publisher($1, $2, $3, $4, $5::timestamptz)', [account, decision, reason, note, seen]);
}

function reviewQuest(
  db: TestDb,
  reviewer: string,
  quest: string,
  decision: string,
  reason: string | null,
  note: string | null,
  seen: string | null,
) {
  return db.refusal(reviewer, 'select public.connect_review_quest($1, $2, $3, $4, $5::timestamptz)', [quest, decision, reason, note, seen]);
}

async function submit(db: TestDb, publisher: string, quest: string) {
  await db.exec('delete from public.connect_daily_counts');
  return db.refusal(publisher, 'select public.connect_submit_quest($1)', [quest]);
}

async function fileReport(db: TestDb, reporter: string, kind: string, target: string, reason = 'misleading'): Promise<string> {
  await db.exec('delete from public.connect_daily_counts');
  const rows = await db.as<{ id: string }>(reporter, 'select public.connect_file_report($1, $2, $3, $4) as id', [kind, target, reason, null]);
  return rows[0].id;
}

function handleReport(db: TestDb, reviewer: string, report: string, decision: string, note: string | null) {
  return db.refusal(reviewer, 'select public.connect_handle_report($1, $2, $3)', [report, decision, note]);
}

function updateProfile(db: TestDb, publisher: string, name: string) {
  return db.refusal(publisher, 'select public.connect_update_publisher($1, $2, $3, $4)', [name, 'research_group', 'https://lab.example.org', null]);
}

/** 以发布者身份直接新建一份草稿（和客户端的 insertQuestDraft 一样直接写表）；返回拒绝信息（成功为 null）。 */
function draftAs(db: TestDb, publisher: string, title = 'Draft') {
  return db.refusal(publisher, 'insert into public.connect_quests (publisher_id, title) values ($1, $2)', [publisher, title]);
}

/** 以发布者身份直接改草稿的标题（和客户端的 updateQuestDraft 一样直接写表）；返回拒绝信息（成功为 null）。 */
function editAs(db: TestDb, publisher: string, quest: string, title: string) {
  return db.refusal(publisher, 'update public.connect_quests set title = $2 where id = $1', [quest, title]);
}

/** 草稿上限数的那些：从未提交过审核的草稿（第二轮：撤回成草稿的不算）。 */
async function draftCount(db: TestDb, publisher: string): Promise<number> {
  const rows = await db.admin<{ n: number }>(
    `select count(*)::int as n from public.connect_quests where publisher_id = $1 and status = 'draft' and first_submitted_at is null`,
    [publisher],
  );
  return rows[0].n;
}

/** 撤回成草稿的（提交过审核、现在又是草稿）：不算进上限。 */
async function withdrawnCount(db: TestDb, publisher: string): Promise<number> {
  const rows = await db.admin<{ n: number }>(
    `select count(*)::int as n from public.connect_quests where publisher_id = $1 and status = 'draft' and first_submitted_at is not null`,
    [publisher],
  );
  return rows[0].n;
}

/** 准备步骤：以表所有者身份插入 n 份撤回成草稿的任务（先插成退回，first_submitted_at 由 connect_quests_stamp 写上、之后不变，再改回草稿）。 */
async function addWithdrawnDrafts(db: TestDb, publisher: string, n: number): Promise<string[]> {
  const ids = await addQuests(db, publisher, 'rejected', n);
  await db.admin(
    `update public.connect_quests set status = 'draft', submitted_at = null, reviewed_at = null where id = any($1::uuid[])`,
    [ids],
  );
  return ids;
}

/** 准备步骤：以表所有者身份（服务端密钥）一次插入 n 份只有标题的草稿（同样受草稿上限限制）。 */
async function addDrafts(db: TestDb, publisher: string, n: number): Promise<string[]> {
  const rows = await db.admin<{ id: string }>(
    `insert into public.connect_quests (publisher_id, title)
     select $1::uuid, 'Draft ' || g from generate_series(1, $2::int) g returning id`,
    [publisher, n],
  );
  return rows.map((r) => r.id);
}

/** 准备步骤：以表所有者身份插入 n 条填完整的、不是草稿的任务（不受草稿上限限制）。 */
async function addQuests(db: TestDb, publisher: string, status: 'in_review' | 'published' | 'rejected' | 'removed', n: number) {
  const q = COMPLETE_QUEST;
  const rows = await db.admin<{ id: string }>(
    `insert into public.connect_quests (publisher_id, status, submitted_at, published_at, title, goal, category, eligibility,
       format, schedule, compensation, source_url, no_fee, no_upfront_payment, deadline)
     select $1::uuid, $2::text, now(), case when $2::text = 'published' then now() end, $3::text, $4::text, $5::text, $6::text,
       $7::text, $8::text, $9::text, $10::text, true, true, (now() at time zone 'utc')::date + 30
     from generate_series(1, $11::int) returning id`,
    [publisher, status, q.title, q.goal, q.category, q.eligibility, q.format, q.schedule, q.compensation, q.source_url, n],
  );
  return rows.map((r) => r.id);
}

/**
 * 准备步骤：让发布者正好有 n 份从未提交过的草稿（可以超过上限，像 connect_0004 之前就有的数据）：暂时关掉草稿上限的
 * 触发器再插。（第二轮以前的写法是先插成退回再改回草稿；但 first_submitted_at 一旦有值就改不回空，那样得到的是撤回成
 * 草稿的，不算进上限。）
 */
async function setDrafts(db: TestDb, publisher: string, n: number) {
  await db.admin('alter table public.connect_quests disable trigger connect_quests_draft_limit');
  try {
    await addDrafts(db, publisher, n);
  } finally {
    await db.admin('alter table public.connect_quests enable trigger connect_quests_draft_limit');
  }
}

/** 拒绝信息去掉 'connect:' 前缀（不是 connect: 开头的错误原样留着，对照时会不相等）。 */
const code = (refusal: string | null) => (refusal === null ? null : refusal.replace(/^connect:/, ''));

function without(row: Row, keys: readonly string[]): Row {
  return Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));
}

// ───────────────────────────── 被暂停的发布者 ─────────────────────────────

describe('a suspended publisher cannot write the quest table directly (connect_0004)', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('refuses a new draft and an edit with suspended; withdrawing and deleting through the functions still work', async () => {
    const p = await newPublisher(db, reviewer);
    const draft = await newDraft(db, p, { title: 'Old draft' });
    const published = await newPublishedQuest(db, reviewer, p);
    expect(await reviewPublisher(db, reviewer, p, 'suspend', 'rules_broken', null)).toBeNull();
    // The suspension's own update of the quest table (published → in review, inside a security definer function) is not blocked.
    expect((await questState(db, published))?.status).toBe('in_review');

    expect(await draftAs(db, p, 'New draft')).toBe('connect:suspended');
    expect(await editAs(db, p, draft, 'Edited')).toBe('connect:suspended');
    const rows = await db.admin<{ id: string; title: string }>('select id, title from public.connect_quests where publisher_id = $1', [p]);
    expect(rows.map((r) => r.title).sort()).toEqual(['Ocean data helper', 'Old draft']);

    expect(await db.refusal(p, 'select public.connect_withdraw_quest($1)', [published])).toBeNull();
    expect((await questState(db, published))?.status).toBe('draft');
    expect(await editAs(db, p, published, 'Edited after withdrawing')).toBe('connect:suspended');
    expect(await db.refusal(p, 'select public.connect_delete_quest($1)', [draft])).toBeNull();
    expect(await questState(db, draft)).toBeUndefined();
    // The rules those functions already had are unchanged: a quest that was submitted once cannot be deleted; submitting says suspended.
    expect(await db.refusal(p, 'select public.connect_delete_quest($1)', [published])).toBe('connect:bad_transition');
    expect(await submit(db, p, published)).toBe('connect:suspended');
  }, TIMEOUT);

  it('does not block the service role', async () => {
    const p = await newPublisher(db, reviewer, { status: 'suspended' });
    const [id] = await addDrafts(db, p, 1);
    await db.admin('update public.connect_quests set title = $2 where id = $1', [id, 'Written by the service role']);
    expect(await adminRow(db, 'select status, title from public.connect_quests where id = $1', [id])).toEqual({
      status: 'draft',
      title: 'Written by the service role',
    });
    // The publisher itself still cannot touch it.
    expect(await editAs(db, p, id, 'Mine')).toBe('connect:suspended');
  }, TIMEOUT);

  it('only suspended publishers: unverified, verified and reinstated publishers write drafts as before', async () => {
    const unverified = await newPublisher(db, reviewer, { status: 'unverified' });
    const verified = await newPublisher(db, reviewer);
    const reinstated = await newPublisher(db, reviewer, { status: 'suspended' });
    expect(await draftAs(db, reinstated)).toBe('connect:suspended');
    expect(await reviewPublisher(db, reviewer, reinstated, 'reinstate', null, 'Appeal accepted.')).toBeNull();
    for (const p of [unverified, verified, reinstated]) {
      expect(await draftAs(db, p, 'Allowed')).toBeNull();
      const [{ id }] = await db.admin<{ id: string }>(`select id from public.connect_quests where publisher_id = $1 and title = 'Allowed'`, [p]);
      expect(await editAs(db, p, id, 'Allowed, edited')).toBeNull();
    }
  }, TIMEOUT);

  it('automatic suspensions block too (an account that became a minor account, upheld reports)', async () => {
    const minor = await newPublisher(db, reviewer);
    await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [minor]);
    expect(await publisherState(db, minor)).toEqual({ status: 'suspended', status_reason: 'account_not_eligible' });
    expect(await draftAs(db, minor)).toBe('connect:suspended');

    const reported = await newPublisher(db, reviewer);
    for (const reporter of [await db.newAccount('18_plus'), await db.newAccount('18_plus')]) {
      expect(await handleReport(db, reviewer, await fileReport(db, reporter, 'publisher', reported), 'uphold', 'Asked for money.')).toBeNull();
    }
    expect(await publisherState(db, reported)).toEqual({ status: 'suspended', status_reason: 'upheld_reports' });
    expect(await draftAs(db, reported)).toBe('connect:suspended');
  }, TIMEOUT);

  it('the guard runs as the caller (so current_user tells a direct write from a function); the other two new triggers run as the owner', async () => {
    const rows = await db.admin<{ name: string; definer: boolean }>(
      `select p.proname as name, p.prosecdef as definer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('connect_quests_block_suspended', 'connect_quests_draft_limit', 'connect_talent_cards_decline_pending')
       order by 1`,
    );
    expect(rows).toEqual([
      { name: 'connect_quests_block_suspended', definer: false },
      { name: 'connect_quests_draft_limit', definer: true },
      { name: 'connect_talent_cards_decline_pending', definer: true },
    ]);
  }, TIMEOUT);
});

// ───────────────────────────── 草稿上限 ─────────────────────────────

describe('at most 20 drafts per publisher (connect_0004)', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('the limit is 20 in the database and in rules.ts', async () => {
    const p = await newPublisher(db, reviewer);
    const [{ n }] = await db.as<{ n: number }>(p, `select public.connect_limit('drafts_per_publisher') as n`);
    expect(n).toBe(20);
    expect(CONNECT_LIMITS.drafts_per_publisher).toBe(n);
  }, TIMEOUT);

  it('the 20th draft is saved and the 21st is refused with draft_limit; editing a draft is not limited', async () => {
    const p = await newPublisher(db, reviewer);
    await addDrafts(db, p, 19);
    expect(await draftAs(db, p, 'Twentieth')).toBeNull();
    expect(await draftCount(db, p)).toBe(20);
    expect(await draftAs(db, p, 'Twenty-first')).toBe('connect:draft_limit');
    expect(await draftCount(db, p)).toBe(20);
    const [{ id }] = await db.admin<{ id: string }>(`select id from public.connect_quests where publisher_id = $1 and title = 'Twentieth'`, [p]);
    expect(await editAs(db, p, id, 'Twentieth, edited')).toBeNull();
    // A complete draft through the same insert as the client (newDraft) is refused the same way.
    await expect(newDraft(db, p)).rejects.toThrow('connect:draft_limit');
  }, TIMEOUT);

  it("counts only this publisher's drafts: other statuses and other publishers do not count, and submitting makes room", async () => {
    const p = await newPublisher(db, reviewer);
    for (const status of ['in_review', 'published', 'rejected', 'removed'] as const) await addQuests(db, p, status, 2);
    await addDrafts(db, p, 19);
    const complete = await newDraft(db, p);
    expect(await draftCount(db, p)).toBe(20);
    expect(await draftAs(db, p)).toBe('connect:draft_limit');

    const other = await newPublisher(db, reviewer);
    expect(await draftAs(db, other)).toBeNull();

    expect(await submit(db, p, complete)).toBeNull();
    expect(await draftCount(db, p)).toBe(19);
    expect(await draftAs(db, p)).toBeNull();
    expect(await draftAs(db, p)).toBe('connect:draft_limit');
  }, TIMEOUT);

  // 第二轮改了这一条：撤回成草稿的不算进上限（它们删不掉，算进去会让未核验的发布者永远卡住）。
  it('withdrawing to draft is not limited, and withdrawn drafts do not count; deleting a never-submitted draft makes room', async () => {
    const p = await newPublisher(db, reviewer);
    const published = await newPublishedQuest(db, reviewer, p);
    const drafts = await addDrafts(db, p, 20);
    expect(await db.refusal(p, 'select public.connect_withdraw_quest($1)', [published])).toBeNull();
    expect(await draftCount(db, p)).toBe(20);
    expect(await withdrawnCount(db, p)).toBe(1);
    expect(await draftAs(db, p)).toBe('connect:draft_limit');
    expect(await editAs(db, p, published, 'Edited after withdrawing')).toBeNull();
    // 撤回的删不掉（connect_0001 的规则不变）。
    expect(await db.refusal(p, 'select public.connect_delete_quest($1)', [published])).toBe('connect:bad_transition');

    for (const id of drafts.slice(0, 2)) expect(await db.refusal(p, 'select public.connect_delete_quest($1)', [id])).toBeNull();
    expect(await draftCount(db, p)).toBe(18);
    expect(await draftAs(db, p, 'Nineteenth again')).toBeNull();
    expect(await draftAs(db, p, 'Twentieth again')).toBeNull();
    expect(await draftAs(db, p, 'One too many')).toBe('connect:draft_limit');
    expect(await draftCount(db, p)).toBe(20);
  }, TIMEOUT);

  it('second round: 20 never-submitted drafts → the 21st is refused; any number of withdrawn drafts does not count', async () => {
    // 未核验的发布者：提交不了，只能删从未提交过的草稿；撤回的再多也不挡新建。
    const p = await newPublisher(db, reviewer, { status: 'unverified' });
    await addWithdrawnDrafts(db, p, 25);
    expect(await withdrawnCount(db, p)).toBe(25);
    expect(await draftCount(db, p)).toBe(0);
    await addDrafts(db, p, 19);
    expect(await draftAs(db, p, 'Twentieth')).toBeNull();
    expect(await draftCount(db, p)).toBe(20);
    expect(await draftAs(db, p, 'Twenty-first')).toBe('connect:draft_limit');
    expect(await draftCount(db, p)).toBe(20);
    expect(await withdrawnCount(db, p)).toBe(25);
    // rules.ts 和发布者页面数的也是这一个数。
    expect(saveQuestDraftRefusal({ publisherStatus: 'unverified', isNew: true, draftCount: await draftCount(db, p) })).toBe('draft_limit');
    expect(saveQuestDraftRefusal({ publisherStatus: 'unverified', isNew: true, draftCount: 19 })).toBeNull();
  }, TIMEOUT);

  it("applies to every insert of a draft (the service role's, and one statement inserting many rows), not to other statuses", async () => {
    const p = await newPublisher(db, reviewer);
    await expect(addDrafts(db, p, 21)).rejects.toThrow('connect:draft_limit');
    expect(await draftCount(db, p)).toBe(0);
    await addDrafts(db, p, 20);
    await expect(addDrafts(db, p, 1)).rejects.toThrow('connect:draft_limit');
    await addQuests(db, p, 'in_review', 1);
    const [{ n }] = await db.admin<{ n: number }>('select count(*)::int as n from public.connect_quests where publisher_id = $1', [p]);
    expect(n).toBe(21);
  }, TIMEOUT);

  it('an account that is not a publisher still gets the foreign-key error, not draft_limit', async () => {
    const student = await db.newAccount('18_plus');
    expect(await draftAs(db, student)).toMatch(/foreign key/);
  }, TIMEOUT);

  it("another account inserting a draft for a publisher gets the same row-level security error whatever that publisher's draft count, and locks nothing of theirs", async () => {
    const none = await newPublisher(db, reviewer);
    const full = await newPublisher(db, reviewer);
    await addDrafts(db, full, 20);
    // A row lock writes the locking transaction into the row's xmax, and it stays there after that transaction fails:
    // an unchanged xmax means nobody locked the row.
    const lockMark = async (p: string) =>
      (await adminRow<{ x: string }>(db, 'select xmax::text as x from public.connect_publishers where account_id = $1', [p]))?.x;
    const insertFor = (uid: string, publisher: string) =>
      db.refusal(uid, `insert into public.connect_quests (publisher_id, title) values ($1, 'Not mine')`, [publisher]);
    for (const uid of [await db.newAccount('18_plus'), await newPublisher(db, reviewer, { name: 'Other Lab' })]) {
      const marks = [await lockMark(none), await lockMark(full)];
      const refusals = [await insertFor(uid, none), await insertFor(uid, full)];
      expect(refusals[0]).toMatch(/row-level security/);
      expect(refusals[1]).toBe(refusals[0]);
      expect([await lockMark(none), await lockMark(full)]).toEqual(marks);
    }
    expect(await draftCount(db, none)).toBe(0);
    expect(await draftCount(db, full)).toBe(20);
    // The check above would see a lock: the publisher's own refused insert locks its row (and no foreign-key check runs for it).
    const before = await lockMark(full);
    expect(await draftAs(db, full)).toBe('connect:draft_limit');
    expect(await lockMark(full)).not.toBe(before);
  }, TIMEOUT);

  // 并发（同一个发布者在两个连接里同时新建）这里测不了：PGlite 只有一个连接。迁移里先锁发布者行再数（migration.test.ts
  // 检查了这个顺序），两个连接的情况由主导在 Supabase 测试项目上验证一次。

  // 第二轮：草稿上限的触发器锁住发布者行之后再查一次暂停。暂停恰好在 connect_quests_block_suspended 读完之后提交的竞态
  // 在一个连接里造不出来；这里把那个触发器暂时关掉，单独看草稿上限的触发器：被暂停的发布者直接新建同样是 suspended
  // （和那个触发器同一个错误，在 draft_limit 之前），服务端密钥不拦，替别人新建照旧是行级权限的错误。
  it('second round: the draft-limit trigger itself refuses a suspended publisher (connect:suspended, before draft_limit), only when acting for the publisher', async () => {
    const p = await newPublisher(db, reviewer);
    await addDrafts(db, p, 3);
    const full = await newPublisher(db, reviewer);
    await addDrafts(db, full, 20);
    for (const x of [p, full]) expect(await reviewPublisher(db, reviewer, x, 'suspend', 'rules_broken', null)).toBeNull();
    // 两个触发器都在时：被暂停的发布者直接新建 → suspended（满 20 条的也是 suspended，不是 draft_limit）。
    expect(await draftAs(db, p)).toBe('connect:suspended');
    expect(await draftAs(db, full)).toBe('connect:suspended');
    await db.admin('alter table public.connect_quests disable trigger connect_quests_block_suspended');
    try {
      expect(await draftAs(db, p)).toBe('connect:suspended');
      expect(await draftAs(db, full)).toBe('connect:suspended');
      expect(await draftCount(db, p)).toBe(3);
      // 服务端密钥（auth.uid() 为空）不拦，同 connect_quests_block_suspended；上限照旧。
      await addDrafts(db, p, 1);
      expect(await draftCount(db, p)).toBe(4);
      await expect(addDrafts(db, full, 1)).rejects.toThrow('connect:draft_limit');
      // 别的账号替这个发布者新建：触发器先放行，由行级权限拒绝（不说 suspended，不透露对方的状态）。
      const other = await db.newAccount('18_plus');
      expect(await db.refusal(other, `insert into public.connect_quests (publisher_id, title) values ($1, 'Not mine')`, [p])).toMatch(/row-level security/);
      // 恢复之后照常。
      expect(await reviewPublisher(db, reviewer, p, 'reinstate', null, 'Appeal accepted.')).toBeNull();
      expect(await draftAs(db, p)).toBeNull();
    } finally {
      await db.admin('alter table public.connect_quests enable trigger connect_quests_block_suspended');
    }
    expect(await draftAs(db, full)).toBe('connect:suspended');
  }, TIMEOUT);

  // parity.db.test.ts 对照到上限为止；这里另加「已经超过上限」（connect_0004 之前就有的数据）和真正经由审核函数暂停的发布者。
  it('saveQuestDraftRefusal (rules.ts) gives the same answer as the database, also above the limit and for a publisher suspended by a reviewer', async () => {
    const statuses: PublisherStatus[] = ['unverified', 'verified', 'suspended'];
    for (const status of statuses) {
      for (const count of [0, 1, 19, 20, 21]) {
        const p = await newPublisher(db, reviewer, { status: status === 'unverified' ? 'unverified' : 'verified' });
        await setDrafts(db, p, count);
        if (status === 'suspended') expect(await reviewPublisher(db, reviewer, p, 'suspend', 'rules_broken', null)).toBeNull();
        expect(await draftCount(db, p)).toBe(count);
        const label = `${status}, ${count} drafts`;
        if (count > 0) {
          const [{ id }] = await db.admin<{ id: string }>(`select id from public.connect_quests where publisher_id = $1 limit 1`, [p]);
          expect(code(await editAs(db, p, id, 'Edited')), `${label}, edit`).toBe(
            saveQuestDraftRefusal({ publisherStatus: status, isNew: false, draftCount: count }),
          );
        }
        expect(code(await draftAs(db, p)), `${label}, new`).toBe(saveQuestDraftRefusal({ publisherStatus: status, isNew: true, draftCount: count }));
      }
    }
  }, TIMEOUT);
});

// ───────────────────────────── 谁读得到原因 ─────────────────────────────

describe('who can read the reasons (connect_0004)', () => {
  let db: TestDb;
  let reviewer: string;
  let verified: string;
  let unverified: string;
  let suspended: string;
  let rejectedQuest: string;
  let student: string;
  let otherPublisher: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    verified = await newPublisher(db, reviewer, { name: 'Open Lab' });
    unverified = await newPublisher(db, reviewer, { name: 'Checked Lab' });
    await reviewPublisherAs(db, reviewer, unverified, 'unverify', null, null, 'website_mismatch');
    suspended = await newPublisher(db, reviewer, { name: 'Closed Lab' });
    await reviewPublisherAs(db, reviewer, suspended, 'suspend', null, null, 'identity_not_confirmed');
    rejectedQuest = await newDraft(db, verified);
    expect(await submit(db, verified, rejectedQuest)).toBeNull();
    await reviewQuestAs(db, reviewer, rejectedQuest, 'reject', null, await seenSubmittedAt(db, rejectedQuest), 'duplicate');
    student = await db.newAccount('18_plus');
    otherPublisher = await newPublisher(db, reviewer, { name: 'Neighbour Lab' });
  }, TIMEOUT);
  afterAll(() => db.close());

  const readPublishers = (uid: string) =>
    db.as<Row>(
      uid,
      'select display_name, status, status_reason from public.connect_publishers where account_id = any($1::uuid[]) order by display_name',
      [[verified, unverified, suspended]],
    );

  it('other accounts read only verified rows, and those never have a reason; signed-out visitors cannot read the table', async () => {
    for (const uid of [student, otherPublisher]) {
      expect(await readPublishers(uid)).toEqual([{ display_name: 'Open Lab', status: 'verified', status_reason: null }]);
    }
    expect(await db.refusal(null, 'select status_reason from public.connect_publishers')).toMatch(/permission denied/);
  }, TIMEOUT);

  it('the publisher reads its own reason and reviewers read every reason', async () => {
    expect(await db.as(unverified, 'select status, status_reason from public.connect_publishers where account_id = $1', [unverified])).toEqual([
      { status: 'unverified', status_reason: 'website_mismatch' },
    ]);
    expect(await db.as(suspended, 'select status, status_reason from public.connect_publishers where account_id = $1', [suspended])).toEqual([
      { status: 'suspended', status_reason: 'identity_not_confirmed' },
    ]);
    expect(await readPublishers(reviewer)).toEqual([
      { display_name: 'Checked Lab', status: 'unverified', status_reason: 'website_mismatch' },
      { display_name: 'Closed Lab', status: 'suspended', status_reason: 'identity_not_confirmed' },
      { display_name: 'Open Lab', status: 'verified', status_reason: null },
    ]);
  }, TIMEOUT);

  it('a verified row cannot have a reason, and both columns take only the listed values (table constraints)', async () => {
    await expect(db.admin(`update public.connect_publishers set status_reason = 'rules_broken' where account_id = $1`, [verified])).rejects.toThrow(
      /connect_publishers_verified_has_no_reason/,
    );
    await expect(db.admin(`update public.connect_publishers set status_reason = 'other' where account_id = $1`, [unverified])).rejects.toThrow(
      /connect_publishers_status_reason_check/,
    );
    await expect(db.admin(`update public.connect_quests set review_reason = 'other' where id = $1`, [rejectedQuest])).rejects.toThrow(
      /connect_quests_review_reason_check/,
    );
    // Every value in the TS lists passes the table constraints (the migration text is compared with them in migration.test.ts).
    for (const reason of PUBLISHER_REASONS) {
      await db.admin('update public.connect_publishers set status_reason = $2 where account_id = $1', [unverified, reason]);
    }
    for (const reason of QUEST_REASONS) await db.admin('update public.connect_quests set review_reason = $2 where id = $1', [rejectedQuest, reason]);
    await db.admin(`update public.connect_publishers set status_reason = 'website_mismatch' where account_id = $1`, [unverified]);
    await db.admin(`update public.connect_quests set review_reason = 'duplicate' where id = $1`, [rejectedQuest]);
  }, TIMEOUT);

  it('a quest reason is read by its publisher and reviewers only, and no student-facing function returns a reason', async () => {
    const readQuest = (uid: string) => db.as(uid, 'select status, review_reason from public.connect_quests where id = $1', [rejectedQuest]);
    for (const uid of [verified, reviewer]) expect(await readQuest(uid)).toEqual([{ status: 'rejected', review_reason: 'duplicate' }]);
    for (const uid of [student, otherPublisher]) expect(await readQuest(uid)).toEqual([]);
    expect(await db.refusal(null, 'select review_reason from public.connect_quests')).toMatch(/permission denied/);

    const results = await db.admin<{ name: string; result: string }>(
      `select p.proname as name, pg_get_function_result(p.oid) as result from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('connect_published_quests', 'connect_my_invitations') order by 1`,
    );
    expect(results.map((r) => r.name)).toEqual(['connect_my_invitations', 'connect_published_quests']);
    for (const r of results) expect(r.result, r.name).not.toMatch(/reason/);
  }, TIMEOUT);

  it('clients cannot write either reason', async () => {
    const draft = await newDraft(db, otherPublisher);
    expect(await db.refusal(otherPublisher, 'update public.connect_quests set review_reason = null where id = $1', [draft])).toMatch(/permission denied/);
    expect(
      await db.refusal(otherPublisher, `insert into public.connect_quests (publisher_id, title, review_reason) values ($1, 'X', 'duplicate')`, [otherPublisher]),
    ).toMatch(/permission denied/);
    for (const uid of [unverified, reviewer]) {
      expect(await db.refusal(uid, 'update public.connect_publishers set status_reason = null where account_id = $1', [unverified])).toMatch(
        /permission denied/,
      );
    }
    expect(await publisherState(db, unverified)).toEqual({ status: 'unverified', status_reason: 'website_mismatch' });
  }, TIMEOUT);
});

// ───────────────────────────── 过期任务的批准 ─────────────────────────────

describe('approving a quest whose deadline has passed (connect_0004)', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  const setDeadline = (quest: string, offsetDays: number) =>
    db.admin(`update public.connect_quests set deadline = (now() at time zone 'utc')::date + $2::int where id = $1`, [quest, offsetDays]);

  it('is refused with deadline_passed, after every earlier check in the documented order', async () => {
    const p = await newPublisher(db, reviewer);
    const q = await newDraft(db, p, {}, { deadlineInDays: 0 });
    expect(await submit(db, p, q)).toBeNull();
    const seen = await seenSubmittedAt(db, q);
    await setDeadline(q, -1);
    const approve = (uid: string, quest: string, reason: string | null, note: string | null, seenAt: string | null) =>
      reviewQuest(db, uid, quest, 'approve', reason, note, seenAt);

    expect(await approve(await db.newAccount('18_plus'), q, null, null, seen)).toBe('connect:not_reviewer');
    expect(await approve(reviewer, MISSING_ID, null, null, seen)).toBe('connect:not_found');
    expect(await approve(reviewer, q, null, null, '2000-01-01T00:00:00Z')).toBe('connect:stale');
    expect(await approve(reviewer, q, 'duplicate', null, seen)).toBe('connect:invalid_input');
    expect(await approve(reviewer, q, null, 'x'.repeat(1001), seen)).toBe('connect:invalid_input');
    await reviewPublisherAs(db, reviewer, p, 'unverify', null, null, 'website_mismatch');
    expect(await approve(reviewer, q, null, null, seen)).toBe('connect:not_verified');
    await reviewPublisherAs(db, reviewer, p, 'verify', null, await seenUpdatedAt(db, p));
    expect(await approve(reviewer, q, null, null, seen)).toBe('connect:deadline_passed');
    expect(await questState(db, q)).toEqual({ status: 'in_review', review_reason: null });

    // A deadline of today (UTC) is still open.
    await setDeadline(q, 0);
    expect(await approve(reviewer, q, null, null, seen)).toBeNull();
    expect((await questState(db, q))?.status).toBe('published');
    // bad_transition comes before the deadline: approving it again is bad_transition even after the deadline passes.
    await setDeadline(q, -1);
    expect(await approve(reviewer, q, null, null, seen)).toBe('connect:bad_transition');
  }, TIMEOUT);

  it('rejecting and removing do not look at the deadline', async () => {
    const p = await newPublisher(db, reviewer);
    const inReview = await newDraft(db, p, { title: 'To reject' }, { deadlineInDays: 0 });
    expect(await submit(db, p, inReview)).toBeNull();
    await setDeadline(inReview, -3);
    expect(await reviewQuest(db, reviewer, inReview, 'reject', 'missing_information', null, await seenSubmittedAt(db, inReview))).toBeNull();
    expect(await questState(db, inReview)).toEqual({ status: 'rejected', review_reason: 'missing_information' });

    const published = await newPublishedQuest(db, reviewer, p, { title: 'To remove' });
    await setDeadline(published, -3);
    expect(await reviewQuest(db, reviewer, published, 'remove', 'not_an_opportunity', null, null)).toBeNull();
    expect(await questState(db, published)).toEqual({ status: 'removed', review_reason: 'not_an_opportunity' });
  }, TIMEOUT);
});

// ───────────────────────────── 卡片消失 → 待回应的邀请改为已拒绝 ─────────────────────────────

describe('a card that disappears declines pending invitations exactly as the student would (connect_0004)', () => {
  let db: TestDb;
  let reviewer: string;
  let publisher: string;
  let quest: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    publisher = await newPublisher(db, reviewer, { name: 'Tide Lab' });
    quest = await newPublishedQuest(db, reviewer, publisher);
  }, TIMEOUT);
  afterAll(() => db.close());

  type Student = { id: string; handle: string };

  const send = async (handle: string, from = publisher, about = quest) => {
    await db.exec('delete from public.connect_daily_counts');
    return invite(db, from, handle, about);
  };
  const ok = async (refusal: Promise<string | null>) => expect(await refusal).toBeNull();

  const saveSharingOff = (s: Student) => ok(saveSettings(db, s.id, { ...SHARE_ALL, sharing_on: false }));
  const lockByReview = async (s: Student) => {
    const reporter = await newPublisher(db, reviewer, { name: 'Reporting Lab' });
    await ok(handleReport(db, reviewer, await fileReport(db, reporter, 'talent_card', s.handle, 'inappropriate'), 'uphold', 'Rude text.'));
  };

  /** 学生自己拒绝放在第一个：别的路径都和它比。 */
  const PATHS: readonly [string, (s: Student, invitation: string) => Promise<void>][] = [
    ['the student declines', (s, inv) => ok(respond(db, s.id, inv, 'decline'))],
    ['the student saves with sharing off', (s) => saveSharingOff(s)],
    [
      'the student saves with nothing shared',
      (s) => ok(saveSettings(db, s.id, { ...SHARE_ALL, share_skills: false, share_interests: false, share_evidence: false, share_note: false })),
    ],
    ['the student stops sharing', (s) => ok(db.refusal(s.id, 'select public.connect_stop_sharing()'))],
    ['the student clears the settings', (s) => ok(db.refusal(s.id, 'select public.connect_delete_talent_settings()'))],
    ['a reviewer upholds a card report and locks the card', (s) => lockByReview(s)],
    ['the account becomes a 13–17 account', async (s) => void (await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [s.id]))],
  ];

  it('the publisher reads the same row in every case: every column but id, share_handle and the two times is equal', async () => {
    const ids: string[] = [];
    for (const [label, run] of PATHS) {
      const s = await newSharingStudent(db, '18_plus');
      const inv = await send(s.handle);
      await run(s, inv);
      const [{ cards }] = await db.admin<{ cards: number }>('select count(*)::int as cards from public.connect_talent_cards where share_handle = $1', [
        s.handle,
      ]);
      // Every path but the student's own answer removes the card.
      expect(cards, label).toBe(label === 'the student declines' ? 1 : 0);
      ids.push(inv);
    }
    const rows = await db.as<Row>(publisher, 'select * from public.connect_invitations where id = any($1::uuid[])', [ids]);
    expect(rows).toHaveLength(PATHS.length);
    // The columns the publisher reads (a new column would have to be added here, and compared, on purpose).
    expect(Object.keys(rows[0]).sort()).toEqual(['id', 'publisher_id', 'quest_id', 'responded_at', 'sent_at', 'share_handle', 'status']);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const compared = ids.map((id) => without(byId.get(id) as Row, ['id', 'share_handle', 'sent_at', 'responded_at']));
    PATHS.forEach(([label], i) => expect(compared[i], label).toEqual(compared[0]));
    expect(compared[0]).toEqual({ publisher_id: publisher, quest_id: quest, status: 'declined' });
    PATHS.forEach(([label], i) => {
      const row = byId.get(ids[i]) as Row;
      expect(row.responded_at, label).toBeInstanceOf(Date);
      expect((row.responded_at as Date).getTime(), label).toBeGreaterThanOrEqual((row.sent_at as Date).getTime());
    });
  }, TIMEOUT);

  it('accepted invitations stay accepted (same answer time) when sharing is turned off or the card is locked', async () => {
    const other = await newPublisher(db, reviewer, { name: 'Second Lab' });
    const otherQuest = await newPublishedQuest(db, reviewer, other);
    for (const run of [saveSharingOff, lockByReview]) {
      const s = await newSharingStudent(db, '18_plus');
      const accepted = await send(s.handle);
      await ok(respond(db, s.id, accepted, 'accept'));
      const pending = await send(s.handle, other, otherQuest);
      const read = (id: string) => adminRow(db, 'select status, responded_at::text as responded_at from public.connect_invitations where id = $1', [id]);
      const before = await read(accepted);
      expect(before?.status).toBe('accepted');
      await run(s);
      expect(await read(accepted)).toEqual(before);
      expect((await read(pending))?.status).toBe('declined');
    }
  }, TIMEOUT);

  it('a student with a card, a pending and an accepted invitation can delete the account; the card and both invitations go with it', async () => {
    const other = await newPublisher(db, reviewer, { name: 'Third Lab' });
    const otherQuest = await newPublishedQuest(db, reviewer, other);
    const s = await newSharingStudent(db, '18_plus');
    const accepted = await send(s.handle);
    await ok(respond(db, s.id, accepted, 'accept'));
    const pending = await send(s.handle, other, otherQuest);
    await ok(db.refusal(s.id, 'select public.delete_my_account()'));
    expect(
      await adminRow(
        db,
        `select (select count(*)::int from public.accounts where id = $1) as accounts,
                (select count(*)::int from public.connect_talent_settings where share_handle = $2) as settings,
                (select count(*)::int from public.connect_talent_cards where share_handle = $2) as cards,
                (select count(*)::int from public.connect_invitations where id = any($3::uuid[])) as invitations`,
        [s.id, s.handle, [accepted, pending]],
      ),
    ).toEqual({ accounts: 0, settings: 0, cards: 0, invitations: 0 });
  }, TIMEOUT);
});

// ───────────────────────────── 原因在哪里写入、在哪里清空 ─────────────────────────────

describe('where each reason is written and cleared (connect_0004)', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('publisher: each reviewer reason is stored, verify clears it, reinstate writes reinstated; the log note starts with the chosen reason', async () => {
    const p = await newPublisher(db, reviewer);
    const seen = await seenUpdatedAt(db, p);
    for (const reason of CONNECT_PUBLISHER_REASONS.reviewer) {
      expect(await reviewPublisher(db, reviewer, p, 'unverify', reason, null)).toBeNull();
      expect(await publisherState(db, p)).toEqual({ status: 'unverified', status_reason: reason });
      expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'unverify_publisher', note: `[${reason}]` });
      expect(await reviewPublisher(db, reviewer, p, 'verify', null, null, seen)).toBeNull();
      expect(await publisherState(db, p)).toEqual({ status: 'verified', status_reason: null });
      expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'verify_publisher', note: null });
    }
    expect(await reviewPublisher(db, reviewer, p, 'suspend', 'rules_broken', '  Posted a paid course.  ')).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'suspended', status_reason: 'rules_broken' });
    expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'suspend_publisher', note: '[rules_broken] Posted a paid course.' });

    expect(await reviewPublisher(db, reviewer, p, 'reinstate', null, 'Talked to them.')).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'unverified', status_reason: 'reinstated' });
    expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'reinstate_publisher', note: 'Talked to them.' });

    // An unverified publisher that edits its profile keeps its reason (only a verified one gets profile_changed).
    expect(await updateProfile(db, p, 'Harbor Science Lab (new name)')).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'unverified', status_reason: 'reinstated' });
    expect(await reviewPublisher(db, reviewer, p, 'verify', null, 'Looks right.', await seenUpdatedAt(db, p))).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'verified', status_reason: null });
    expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'verify_publisher', note: 'Looks right.' });
  }, TIMEOUT);

  it('reviewers must pick one of their own reasons for unverify and suspend, and give none for verify and reinstate (reinstate still needs a note)', async () => {
    const p = await newPublisher(db, reviewer);
    for (const decision of ['unverify', 'suspend']) {
      for (const reason of [...CONNECT_PUBLISHER_REASONS.automatic, null, '', 'other', 'RULES_BROKEN']) {
        expect(await reviewPublisher(db, reviewer, p, decision, reason, 'Note.'), `${decision} ${reason}`).toBe('connect:reason_required');
      }
    }
    expect(await reviewPublisher(db, reviewer, p, 'suspend', 'rules_broken', null)).toBeNull();
    expect(await reviewPublisher(db, reviewer, p, 'reinstate', 'reinstated', null)).toBe('connect:invalid_input');
    // 第二轮：reinstate 没有原因代码，说明是唯一的理由记录：仍然必须写。
    for (const note of [null, '', '   ']) expect(await reviewPublisher(db, reviewer, p, 'reinstate', null, note), String(note)).toBe('connect:note_required');
    expect(await publisherState(db, p)).toEqual({ status: 'suspended', status_reason: 'rules_broken' });
    expect(await reviewPublisher(db, reviewer, p, 'reinstate', null, 'Talked to them.')).toBeNull();
    expect(await reviewPublisher(db, reviewer, p, 'verify', 'rules_broken', null, await seenUpdatedAt(db, p))).toBe('connect:invalid_input');
    expect(await publisherState(db, p)).toEqual({ status: 'unverified', status_reason: 'reinstated' });
  }, TIMEOUT);

  it('a verified publisher that changes its profile goes back to unverified with profile_changed; saving it unchanged keeps it verified', async () => {
    const p = await newPublisher(db, reviewer);
    expect(await updateProfile(db, p, 'Harbor Science Lab')).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'verified', status_reason: null });
    expect(await updateProfile(db, p, 'Harbor Science Lab 2')).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'unverified', status_reason: 'profile_changed' });
    // No review log entry for this (as before).
    expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'verify_publisher', note: null });
  }, TIMEOUT);

  it('upheld reports: the removed quest gets upheld_report and the automatic suspension upheld_reports; log notes are the reviewer note as before', async () => {
    const p = await newPublisher(db, reviewer);
    const q = await newPublishedQuest(db, reviewer, p);
    const [a, b] = [await db.newAccount('18_plus'), await db.newAccount('18_plus')];
    const aboutQuest = await fileReport(db, a, 'quest', q);
    expect(await handleReport(db, reviewer, aboutQuest, 'uphold', null)).toBe('connect:note_required');
    expect(await handleReport(db, reviewer, aboutQuest, 'uphold', 'Paid course.')).toBeNull();
    expect(await questState(db, q)).toEqual({ status: 'removed', review_reason: 'upheld_report' });
    expect(await lastLog(db, q)).toEqual({ reviewer_id: reviewer, action: 'remove_quest', note: 'Paid course.' });
    expect(await publisherState(db, p)).toEqual({ status: 'verified', status_reason: null });

    expect(await handleReport(db, reviewer, await fileReport(db, b, 'publisher', p), 'uphold', 'Asked for money.')).toBeNull();
    expect(await publisherState(db, p)).toEqual({ status: 'suspended', status_reason: 'upheld_reports' });
    expect(await lastLog(db, p)).toEqual({ reviewer_id: reviewer, action: 'auto_suspend_publisher', note: 'Asked for money.' });
  }, TIMEOUT);

  it("an account that becomes a minor account: account_not_eligible; a publisher already suspended keeps the reviewer's reason", async () => {
    const p = await newPublisher(db, reviewer);
    await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [p]);
    expect(await publisherState(db, p)).toEqual({ status: 'suspended', status_reason: 'account_not_eligible' });
    expect(await lastLog(db, p)).toEqual({ reviewer_id: null, action: 'auto_suspend_publisher', note: 'The account is no longer an adult account.' });

    const s = await newPublisher(db, reviewer);
    expect(await reviewPublisher(db, reviewer, s, 'suspend', 'identity_not_confirmed', null)).toBeNull();
    await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [s]);
    expect(await publisherState(db, s)).toEqual({ status: 'suspended', status_reason: 'identity_not_confirmed' });
  }, TIMEOUT);

  it('each kind of suspension replaces the reason an unverified publisher already has (reviewer, upheld reports, minor account)', async () => {
    const unverifiedWith = async (p: string, reason: string) => {
      expect(await reviewPublisher(db, reviewer, p, 'unverify', reason, null)).toBeNull();
      expect(await publisherState(db, p)).toEqual({ status: 'unverified', status_reason: reason });
    };

    const byReviewer = await newPublisher(db, reviewer);
    await unverifiedWith(byReviewer, 'website_mismatch');
    expect(await reviewPublisher(db, reviewer, byReviewer, 'suspend', 'rules_broken', null)).toBeNull();
    expect(await publisherState(db, byReviewer)).toEqual({ status: 'suspended', status_reason: 'rules_broken' });

    // Reports about a publisher can only be filed while it is verified, so it is unverified between filing and upholding.
    const byReports = await newPublisher(db, reviewer);
    const reports: string[] = [];
    for (const reporter of [await db.newAccount('18_plus'), await db.newAccount('18_plus')]) {
      reports.push(await fileReport(db, reporter, 'publisher', byReports));
    }
    await unverifiedWith(byReports, 'email_domain_mismatch');
    expect(await handleReport(db, reviewer, reports[0], 'uphold', 'Asked for money.')).toBeNull();
    expect(await publisherState(db, byReports)).toEqual({ status: 'unverified', status_reason: 'email_domain_mismatch' });
    expect(await handleReport(db, reviewer, reports[1], 'uphold', 'Asked for money.')).toBeNull();
    expect(await publisherState(db, byReports)).toEqual({ status: 'suspended', status_reason: 'upheld_reports' });

    const byAgeBand = await newPublisher(db, reviewer);
    await unverifiedWith(byAgeBand, 'contact_person_unclear');
    await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [byAgeBand]);
    expect(await publisherState(db, byAgeBand)).toEqual({ status: 'suspended', status_reason: 'account_not_eligible' });
  }, TIMEOUT);

  it('quest: reject stores each reviewer reason, withdrawing and editing keep it, submitting clears it; approve clears; remove stores', async () => {
    const p = await newPublisher(db, reviewer);
    const q = await newDraft(db, p);
    for (const reason of CONNECT_QUEST_REASONS.reviewer) {
      expect(await submit(db, p, q)).toBeNull();
      expect(await questState(db, q)).toEqual({ status: 'in_review', review_reason: null });
      expect(await reviewQuest(db, reviewer, q, 'reject', reason, null, await seenSubmittedAt(db, q))).toBeNull();
      expect(await questState(db, q)).toEqual({ status: 'rejected', review_reason: reason });
      expect(await lastLog(db, q)).toEqual({ reviewer_id: reviewer, action: 'reject_quest', note: `[${reason}]` });
      expect(await db.refusal(p, 'select public.connect_withdraw_quest($1)', [q])).toBeNull();
      expect(await db.as(p, 'select status, review_reason from public.connect_quests where id = $1', [q])).toEqual([
        { status: 'draft', review_reason: reason },
      ]);
    }
    const last = CONNECT_QUEST_REASONS.reviewer[CONNECT_QUEST_REASONS.reviewer.length - 1];
    expect(await editAs(db, p, q, 'Ocean data helper, fixed')).toBeNull();
    expect(await questState(db, q)).toEqual({ status: 'draft', review_reason: last });
    expect(await submit(db, p, q)).toBeNull();
    expect(await questState(db, q)).toEqual({ status: 'in_review', review_reason: null });

    // approve clears the reason. No function leaves a reason on a quest in review (submitting clears it), so the
    // service role puts one there for this check.
    await db.admin(`update public.connect_quests set review_reason = 'duplicate' where id = $1`, [q]);
    expect(await reviewQuest(db, reviewer, q, 'approve', null, null, await seenSubmittedAt(db, q))).toBeNull();
    expect(await questState(db, q)).toEqual({ status: 'published', review_reason: null });
    expect(await lastLog(db, q)).toEqual({ reviewer_id: reviewer, action: 'approve_quest', note: null });

    expect(await reviewQuest(db, reviewer, q, 'remove', 'unsafe_or_inappropriate', '  Unsafe meeting place. ', null)).toBeNull();
    expect(await questState(db, q)).toEqual({ status: 'removed', review_reason: 'unsafe_or_inappropriate' });
    expect(await lastLog(db, q)).toEqual({ reviewer_id: reviewer, action: 'remove_quest', note: '[unsafe_or_inappropriate] Unsafe meeting place.' });
  }, TIMEOUT);

  it('reviewers cannot pick upheld_report or leave the reason out for reject and remove; approve takes none', async () => {
    const p = await newPublisher(db, reviewer);
    const inReview = await newDraft(db, p);
    expect(await submit(db, p, inReview)).toBeNull();
    const seen = await seenSubmittedAt(db, inReview);
    const published = await newPublishedQuest(db, reviewer, p, { title: 'Published' });
    for (const reason of [...CONNECT_QUEST_REASONS.automatic, null, '', 'other']) {
      expect(await reviewQuest(db, reviewer, inReview, 'reject', reason, 'Note.', seen), `reject ${reason}`).toBe('connect:reason_required');
      expect(await reviewQuest(db, reviewer, published, 'remove', reason, 'Note.', null), `remove ${reason}`).toBe('connect:reason_required');
    }
    expect(await reviewQuest(db, reviewer, inReview, 'approve', 'duplicate', null, seen)).toBe('connect:invalid_input');
    expect(await questState(db, inReview)).toEqual({ status: 'in_review', review_reason: null });
    expect(await questState(db, published)).toEqual({ status: 'published', review_reason: null });
  }, TIMEOUT);

  it('running connect_0004 again on this database (every kind of reason is in it now) changes no row', async () => {
    const tables = await connectTableNames(db);
    const before = await tableSnapshot(db, tables);
    await db.exec(migrationSql(V4));
    expect(await tableSnapshot(db, tables)).toEqual(before);
  }, TIMEOUT);
});

// ───────────────────────────── 旧数据：在 connect_0001–0003 的库上运行 connect_0004 ─────────────────────────────

describe('running connect_0004 on a database that already has connect_0001–0003 data', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDb([...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS.slice(0, 3)]);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('fills in only the reasons the database can be sure of, changes nothing else, and a second run changes nothing', async () => {
    expect(CONNECT_MIGRATIONS[3]).toBe(V4);
    expect(await hasReviewReasons(db)).toBe(false);
    const reviewer = await newReviewer(db);
    // The fixtures call the 4-parameter review functions that this database still has (they need a note, except verify / approve).
    const review = (p: string, decision: string) => reviewPublisherAs(db, reviewer, p, decision, 'Checked.', null);
    const verify = async (p: string) => reviewPublisherAs(db, reviewer, p, 'verify', null, await seenUpdatedAt(db, p));
    const uphold = async (report: string) => expect(await handleReport(db, reviewer, report, 'uphold', 'Confirmed.')).toBeNull();
    const reporters = [await db.newAccount('18_plus'), await db.newAccount('18_plus')];
    const autoSuspend = async (p: string) => {
      for (const r of reporters) await uphold(await fileReport(db, r, 'publisher', p));
    };
    const edit = async (p: string) => expect(await updateProfile(db, p, 'Renamed Lab')).toBeNull();
    const makeMinor = (p: string) => db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [p]);

    const P: Record<string, string> = {};
    const steps: Record<string, ((p: string) => Promise<unknown>)[]> = {
      verified: [],
      neverReviewed: [],
      profileChanged: [edit],
      suspendedByReviewer: [(p) => review(p, 'suspend')],
      unverifiedByReviewer: [(p) => review(p, 'unverify')],
      reinstated: [(p) => review(p, 'suspend'), (p) => review(p, 'reinstate')],
      autoSuspended: [autoSuspend],
      minorAccount: [makeMinor],
      reinstatedThenVerified: [(p) => review(p, 'suspend'), (p) => review(p, 'reinstate'), verify],
      autoSuspendedThenReinstated: [autoSuspend, (p) => review(p, 'reinstate')],
      profileChangedThenSuspended: [edit, (p) => review(p, 'suspend')],
      reinstatedThenEdited: [(p) => review(p, 'suspend'), (p) => review(p, 'reinstate'), edit],
      suspendedThenMinorAccount: [(p) => review(p, 'suspend'), makeMinor],
    };
    for (const [name, run] of Object.entries(steps)) {
      P[name] = await newPublisher(db, reviewer, { status: name === 'neverReviewed' ? 'unverified' : 'verified', name: `Lab ${name}` });
      for (const step of run) await step(P[name]);
    }

    // Quests. Each publisher has at most one upheld quest report (two would suspend it): qp has the quest the report removed;
    // qa, qb and qc each have one quest a reviewer removed by hand, made as hard as possible to tell from that one (see blur).
    const qp = await newPublisher(db, reviewer, { name: 'Quest Lab' });
    const [qa, qb, qc] = [
      await newPublisher(db, reviewer, { name: 'Quest Lab A' }),
      await newPublisher(db, reviewer, { name: 'Quest Lab B' }),
      await newPublisher(db, reviewer, { name: 'Quest Lab C' }),
    ];
    const published = async (publisher: string, title: string) => {
      await db.exec('delete from public.connect_daily_counts');
      return newPublishedQuest(db, reviewer, publisher, { title });
    };
    const submitted = async (title: string) => {
      const id = await newDraft(db, qp, { title });
      expect(await submit(db, qp, id)).toBeNull();
      return id;
    };
    const Q: Record<string, string> = {};
    Q.removedByUpheldReport = await published(qp, 'Reported away');
    await uphold(await fileReport(db, reporters[0], 'quest', Q.removedByUpheldReport));
    Q.removedByReviewer = await published(qp, 'Removed by a reviewer');
    await reviewQuestAs(db, reviewer, Q.removedByReviewer, 'remove', 'Removed.', null);
    Q.rejected = await submitted('Rejected');
    await reviewQuestAs(db, reviewer, Q.rejected, 'reject', 'Not clear.', await seenSubmittedAt(db, Q.rejected));
    Q.rejectedThenWithdrawn = await submitted('Rejected then withdrawn');
    await reviewQuestAs(db, reviewer, Q.rejectedThenWithdrawn, 'reject', 'Not clear.', await seenSubmittedAt(db, Q.rejectedThenWithdrawn));
    expect(await db.refusal(qp, 'select public.connect_withdraw_quest($1)', [Q.rejectedThenWithdrawn])).toBeNull();
    Q.published = await published(qp, 'Published');
    Q.draft = await newDraft(db, qp, { title: 'Draft' });

    /**
     * A manual removal made to look like connect_handle_report's own as far as the data allows: the quest's reviewed_at becomes
     * the report's handled_at, the remove_quest log row gets the uphold_report row's note and time (sameTime: false puts it
     * one second later), and with sameTransaction both log rows are rewritten in one statement, so their xmin is the same too
     * (as in a database restored from a logical backup, where one transaction loads the whole table). The times are set
     * rather than left to the clock: PGlite's now() has millisecond resolution and often repeats across transactions.
     */
    const blur = async (quest: string, report: string, opts: { sameTransaction: boolean; sameTime: boolean }) => {
      const [{ u, m }] = await db.admin<{ u: string; m: string }>(
        `select u.id::text as u, m.id::text as m from public.connect_review_log u, public.connect_review_log m
         where u.action = 'uphold_report' and u.target_id = $2 and m.action = 'remove_quest' and m.target_id = $1`,
        [quest, report],
      );
      await db.admin(
        `update public.connect_review_log l
            set note = u.note,
                created_at = u.created_at + case when l.id = $2::bigint and not $4::boolean then interval '1 second' else interval '0 seconds' end
           from public.connect_review_log u
          where u.id = $1::bigint and l.id = any(case when $3::boolean then array[$1::bigint, $2::bigint] else array[$2::bigint] end)`,
        [u, m, opts.sameTransaction, opts.sameTime],
      );
      await db.admin('update public.connect_quests q set reviewed_at = r.handled_at from public.connect_reports r where q.id = $1 and r.id = $2', [
        quest,
        report,
      ]);
    };
    /** The report is upheld while the quest is withdrawn (nothing to remove); then the quest is published again and a reviewer removes it. */
    const upheldThenRemoved = async (publisher: string, title: string) => {
      const id = await published(publisher, title);
      const report = await fileReport(db, reporters[0], 'quest', id);
      expect(await db.refusal(publisher, 'select public.connect_withdraw_quest($1)', [id])).toBeNull();
      await uphold(report);
      expect(await submit(db, publisher, id)).toBeNull();
      await reviewQuestAs(db, reviewer, id, 'approve', null, await seenSubmittedAt(db, id));
      await reviewQuestAs(db, reviewer, id, 'remove', 'Removed.', null);
      return { id, report };
    };
    // Removed by hand, then the report was upheld: same xmin, time and note, so only the order of the log rows tells.
    Q.removedThenReportUpheld = await published(qa, 'Removed, then the report was upheld');
    const late = await fileReport(db, reporters[1], 'quest', Q.removedThenReportUpheld);
    await reviewQuestAs(db, reviewer, Q.removedThenReportUpheld, 'remove', 'Removed.', null);
    await uphold(late);
    await blur(Q.removedThenReportUpheld, late, { sameTransaction: true, sameTime: true });
    // Upheld first, removed by hand later: same order, time and note as the real thing, so only xmin tells.
    const b = await upheldThenRemoved(qb, 'Upheld while withdrawn, removed later');
    Q.upheldThenRemoved = b.id;
    await blur(b.id, b.report, { sameTransaction: false, sameTime: true });
    // The same after a restore (same xmin): only the time tells.
    const c = await upheldThenRemoved(qc, 'Upheld while withdrawn, removed later, restored');
    Q.upheldThenRemovedRestored = c.id;
    await blur(c.id, c.report, { sameTransaction: true, sameTime: false });

    const tables = await connectTableNames(db);
    const otherTables = tables.filter((t) => t !== 'connect_publishers' && t !== 'connect_quests');
    expect(otherTables.length).toBeGreaterThan(0);
    const othersBefore = await tableSnapshot(db, otherTables);
    const publishersBefore = await db.admin('select * from public.connect_publishers order by account_id');
    const questsBefore = await db.admin('select * from public.connect_quests order by id');
    const stampsBefore = await db.admin<{ id: string; t: string }>('select id, updated_at::text as t from public.connect_quests order by id');

    await db.exec(migrationSql(V4));

    // Every other table is unchanged; in the two tables only the new column (and, for the one filled quest, updated_at) differ.
    expect(await tableSnapshot(db, otherTables)).toEqual(othersBefore);
    const publishersAfter = await db.admin('select * from public.connect_publishers order by account_id');
    expect(publishersAfter.map((r) => without(r, ['status_reason']))).toEqual(publishersBefore);
    const questsAfter = await db.admin('select * from public.connect_quests order by id');
    expect(questsAfter.map((r) => without(r, ['review_reason', 'updated_at']))).toEqual(questsBefore.map((r) => without(r, ['updated_at'])));
    const stampsAfter = await db.admin<{ id: string; t: string }>('select id, updated_at::text as t from public.connect_quests order by id');
    expect(stampsAfter.filter((r, i) => r.t !== stampsBefore[i].t).map((r) => r.id)).toEqual([Q.removedByUpheldReport]);

    const stateOf = (rows: Row[], key: string, id: string, reason: string) => {
      const row = rows.find((r) => r[key] === id) as Row;
      return `${row.status} / ${row[reason] ?? '-'}`;
    };
    expect(Object.fromEntries(Object.entries(P).map(([k, id]) => [k, stateOf(publishersAfter, 'account_id', id, 'status_reason')]))).toEqual({
      verified: 'verified / -',
      neverReviewed: 'unverified / -',
      profileChanged: 'unverified / profile_changed',
      suspendedByReviewer: 'suspended / -',
      unverifiedByReviewer: 'unverified / -',
      reinstated: 'unverified / reinstated',
      autoSuspended: 'suspended / upheld_reports',
      minorAccount: 'suspended / account_not_eligible',
      reinstatedThenVerified: 'verified / -',
      autoSuspendedThenReinstated: 'unverified / reinstated',
      profileChangedThenSuspended: 'suspended / -',
      reinstatedThenEdited: 'unverified / reinstated',
      suspendedThenMinorAccount: 'suspended / -',
    });
    expect(Object.fromEntries(Object.entries(Q).map(([k, id]) => [k, stateOf(questsAfter, 'id', id, 'review_reason')]))).toEqual({
      removedByUpheldReport: 'removed / upheld_report',
      removedByReviewer: 'removed / -',
      rejected: 'rejected / -',
      rejectedThenWithdrawn: 'draft / -',
      published: 'published / -',
      draft: 'draft / -',
      removedThenReportUpheld: 'removed / -',
      upheldThenRemoved: 'removed / -',
      upheldThenRemovedRestored: 'removed / -',
    });
    for (const id of [qp, qa, qb, qc]) expect(stateOf(publishersAfter, 'account_id', id, 'status_reason')).toBe('verified / -');

    // A second run changes nothing.
    const all = await tableSnapshot(db, tables);
    await db.exec(migrationSql(V4));
    expect(await tableSnapshot(db, tables)).toEqual(all);

    // Only the 5-parameter review functions are left; the old call shape no longer exists, the new one works.
    const procs = await db.admin<{ fn: string }>(
      `select p.oid::regprocedure::text as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('connect_review_publisher', 'connect_review_quest') order by 1`,
    );
    expect(procs.map((r) => r.fn)).toEqual([
      'connect_review_publisher(uuid,text,text,text,timestamp with time zone)',
      'connect_review_quest(uuid,text,text,text,timestamp with time zone)',
    ]);
    expect(await hasReviewReasons(db)).toBe(true);
    const seen = await seenUpdatedAt(db, P.reinstated);
    expect(await db.refusal(reviewer, 'select public.connect_review_publisher($1, $2, $3, $4::timestamptz)', [P.reinstated, 'verify', null, seen])).toMatch(
      /does not exist/,
    );
    expect(await reviewPublisher(db, reviewer, P.reinstated, 'verify', null, null, seen)).toBeNull();
    expect(await publisherState(db, P.reinstated)).toEqual({ status: 'verified', status_reason: null });
  }, TIMEOUT);
});

// ───────────────────────────── 旧数据：没有卡片却还有待回应的邀请（第二轮）─────────────────────────────

describe('running connect_0004 declines the pending invitations of students who no longer have a card (second round)', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDb([...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS.slice(0, 3)]);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('pending → declined with responded_at set, like the trigger; accepted ones and students who still have a card are untouched; a second run changes nothing', async () => {
    const reviewer = await newReviewer(db);
    const publisher = await newPublisher(db, reviewer, { name: 'Old Lab' });
    const other = await newPublisher(db, reviewer, { name: 'Other Old Lab' });
    const quest = await newPublishedQuest(db, reviewer, publisher);
    await db.exec('delete from public.connect_daily_counts');
    const otherQuest = await newPublishedQuest(db, reviewer, other);
    const send = async (handle: string, from = publisher, about = quest) => {
      await db.exec('delete from public.connect_daily_counts');
      return invite(db, from, handle, about);
    };

    // Locked by a reviewer under connect_0003: the card is deleted, the pending invitation stays pending.
    const locked = await newSharingStudent(db, '18_plus');
    const lockedPending = await send(locked.handle);
    const reporter = await newPublisher(db, reviewer, { name: 'Reporting Lab' });
    expect(await handleReport(db, reviewer, await fileReport(db, reporter, 'talent_card', locked.handle, 'inappropriate'), 'uphold', 'Rude text.')).toBeNull();
    // A card removed some other way before connect_0004 (here directly by the service role): one accepted, one pending.
    const gone = await newSharingStudent(db, '18_plus');
    const goneAccepted = await send(gone.handle);
    expect(await respond(db, gone.id, goneAccepted, 'accept')).toBeNull();
    const gonePending = await send(gone.handle, other, otherQuest);
    await db.admin('delete from public.connect_talent_cards where share_handle = $1', [gone.handle]);
    // Still sharing: the pending invitation stays pending.
    const sharing = await newSharingStudent(db, '18_plus');
    const sharingPending = await send(sharing.handle);

    const read = (id: string) =>
      adminRow<{ status: string; responded_at: string | null }>(db, 'select status, responded_at::text as responded_at from public.connect_invitations where id = $1', [id]);
    const cards = async (handle: string) =>
      (await adminRow<{ n: number }>(db, 'select count(*)::int as n from public.connect_talent_cards where share_handle = $1', [handle]))?.n;
    expect([await cards(locked.handle), await cards(gone.handle), await cards(sharing.handle)]).toEqual([0, 0, 1]);
    for (const id of [lockedPending, gonePending, sharingPending]) expect(await read(id)).toEqual({ status: 'pending', responded_at: null });
    const acceptedBefore = await read(goneAccepted);
    expect(acceptedBefore?.status).toBe('accepted');

    await db.exec(migrationSql(V4));

    for (const id of [lockedPending, gonePending]) {
      const row = await read(id);
      expect(row?.status).toBe('declined');
      expect(row?.responded_at).not.toBeNull();
    }
    expect(await read(goneAccepted)).toEqual(acceptedBefore);
    expect(await read(sharingPending)).toEqual({ status: 'pending', responded_at: null });

    // A second run changes nothing (not even responded_at of the rows declined by the first run).
    const tables = await connectTableNames(db);
    const all = await tableSnapshot(db, tables);
    await db.exec(migrationSql(V4));
    expect(await tableSnapshot(db, tables)).toEqual(all);
  }, TIMEOUT);
});

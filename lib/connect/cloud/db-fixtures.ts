/**
 * 只给数据库测试用（*.db.test.ts）：在 ./test-db 的进程内数据库里造 Connect 的账号、发布者、任务、学生分享和邀请。
 * 这里的函数只走迁移里的公开函数（和真实客户端一样）；需要绕过规则的准备步骤由测试自己用 db.admin / db.exec 写明。
 * 日期一律交给数据库算（迁移里的规则按 UTC 当天判断），这里不读系统时钟。
 *
 * 不是 `*.test.ts`，vitest 不会把它当测试文件；不要从页面或别的非测试代码里引用。
 */
import type { Row, TestDb } from './test-db';

/** 任何表里都没有的 uuid（test-db 生成的账号 id 不会到这么大）。 */
export const MISSING_ID = '00000000-0000-4000-8000-ffffffffffff';

/**
 * 「已登录但没有用户 id」的会话：角色是 authenticated，auth.uid() 为 null（例如 JWT 里没有 sub）。
 * 未登录的 anon 连函数都调不了，只有这样才能走到函数里的 not_signed_in。
 */
export const NO_USER = '';

export type Settings = Row;

/** 什么都分享的设置（成年学生的合作说明会进卡片）。标签都是词表里的写法（见 ./vocabulary）。 */
export const SHARE_ALL: Settings = {
  sharing_on: true,
  share_skills: true,
  skills: [{ name: 'python', level: 'beginner' }],
  share_interests: true,
  interests: ['ocean_science'],
  share_evidence: true,
  evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
  share_note: true,
  collaboration_note: 'Free on weekends.',
};

/** 只分享技能的设置。 */
export const SHARE_SKILLS: Settings = {
  ...SHARE_ALL,
  share_interests: false,
  share_evidence: false,
  share_note: false,
  collaboration_note: null,
};

/** 填完整的任务内容（截止日期另由 newDraft 按数据库日期填）。 */
export const COMPLETE_QUEST: Row = {
  title: 'Ocean data helper',
  goal: 'Clean and label sensor data with a mentor.',
  category: 'research',
  eligibility: 'Ages 16 and up.',
  format: 'online',
  schedule: 'Two hours on weekends.',
  compensation: 'Unpaid; a certificate of participation.',
  source_url: 'https://lab.example.org/quest',
  no_fee: true,
  no_upfront_payment: true,
};

export async function newReviewer(db: TestDb): Promise<string> {
  return db.newAccount('18_plus', ['student', 'reviewer']);
}

/**
 * 发布者资料现在的 updated_at（文本，保留微秒）：审核人核实时要带上它（connect_review_publisher 的 p_seen_updated_at）。
 * 不要用 JS 的 Date 传回去：Date 只到毫秒，和数据库里的值对不上，会被当成 stale。
 */
export async function seenUpdatedAt(db: TestDb, publisher: string): Promise<string> {
  const rows = await db.admin<{ t: string }>('select updated_at::text as t from public.connect_publishers where account_id = $1', [publisher]);
  return rows[0].t;
}

/** 任务现在的 submitted_at（文本，保留微秒）：审核人通过 / 退回时要带上它（connect_review_quest 的 p_seen_submitted_at）。 */
export async function seenSubmittedAt(db: TestDb, quest: string): Promise<string | null> {
  const rows = await db.admin<{ t: string | null }>('select submitted_at::text as t from public.connect_quests where id = $1', [quest]);
  return rows[0]?.t ?? null;
}

/**
 * 测试没写原因时用的原因（connect_0004 起 unverify / suspend / reject / remove 必须选审核人可选的一项）：
 * 要原因的决定给这一项，别的决定给 null。专门测原因的测试自己传。
 */
export const AUTO_REASON = Symbol('auto reason');
export type ReasonArg = string | null | typeof AUTO_REASON;

export function publisherReasonFor(decision: unknown, reason: ReasonArg = AUTO_REASON): string | null {
  if (reason !== AUTO_REASON) return reason;
  return decision === 'unverify' || decision === 'suspend' ? 'rules_broken' : null;
}

export function questReasonFor(decision: unknown, reason: ReasonArg = AUTO_REASON): string | null {
  if (reason !== AUTO_REASON) return reason;
  return decision === 'reject' || decision === 'remove' ? 'missing_information' : null;
}

/**
 * 库里的审核函数是不是 connect_0004 的 5 个参数的版本。单独测试 connect_0001–0003 的库（没跑 connect_0004）里还是
 * 4 个参数的版本，下面的准备步骤按库里有的那个调用。每次都查（有的测试在同一个库上之后才跑 connect_0004）。
 */
export async function hasReviewReasons(db: TestDb): Promise<boolean> {
  const rows = await db.admin<{ n: number }>(
    `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'connect_review_publisher' and p.pronargs = 5`,
  );
  return rows[0].n > 0;
}

/** 以审核人身份审核发布者（准备步骤用；按库里有的版本调用，4 个参数的版本没有原因）。出错时抛出。 */
export async function reviewPublisherAs(
  db: TestDb,
  reviewer: string,
  account: string,
  decision: string,
  note: string | null,
  seenUpdated: string | null,
  reason: ReasonArg = AUTO_REASON,
): Promise<void> {
  if (await hasReviewReasons(db)) {
    await db.as(reviewer, 'select public.connect_review_publisher($1, $2, $3, $4, $5::timestamptz)', [
      account,
      decision,
      publisherReasonFor(decision, reason),
      note,
      seenUpdated,
    ]);
  } else {
    await db.as(reviewer, 'select public.connect_review_publisher($1, $2, $3, $4::timestamptz)', [account, decision, note, seenUpdated]);
  }
}

/** 以审核人身份审核任务（准备步骤用；按库里有的版本调用）。出错时抛出。 */
export async function reviewQuestAs(
  db: TestDb,
  reviewer: string,
  quest: string,
  decision: string,
  note: string | null,
  seenSubmitted: string | null,
  reason: ReasonArg = AUTO_REASON,
): Promise<void> {
  if (await hasReviewReasons(db)) {
    await db.as(reviewer, 'select public.connect_review_quest($1, $2, $3, $4, $5::timestamptz)', [
      quest,
      decision,
      questReasonFor(decision, reason),
      note,
      seenSubmitted,
    ]);
  } else {
    await db.as(reviewer, 'select public.connect_review_quest($1, $2, $3, $4::timestamptz)', [quest, decision, note, seenSubmitted]);
  }
}

/** 新的成年账号注册成发布者；缺省由 reviewer 核实。 */
export async function newPublisher(
  db: TestDb,
  reviewer: string,
  opts: { status?: 'unverified' | 'verified' | 'suspended'; name?: string } = {},
): Promise<string> {
  const id = await db.newAccount('18_plus');
  await db.as(id, 'select public.connect_register_publisher($1, $2, $3, $4)', [
    opts.name ?? 'Harbor Science Lab',
    'research_group',
    'https://lab.example.org',
    null,
  ]);
  const status = opts.status ?? 'verified';
  if (status !== 'unverified') {
    await reviewPublisherAs(db, reviewer, id, 'verify', null, await seenUpdatedAt(db, id));
  }
  if (status === 'suspended') {
    await reviewPublisherAs(db, reviewer, id, 'suspend', 'Suspended for the test.', null);
  }
  return id;
}

/**
 * 以发布者身份存一份草稿，返回任务 id。缺省是填完整的任务、截止日期在 UTC 今天之后 30 天；
 * `fields` 覆盖内容列（含 deadline 时就用它）；`complete: false` 时只写 `fields` 里的列。
 */
export async function newDraft(
  db: TestDb,
  publisher: string,
  fields: Row = {},
  opts: { complete?: boolean; deadlineInDays?: number } = {},
): Promise<string> {
  const content: Row = opts.complete === false ? { ...fields } : { ...COMPLETE_QUEST, ...fields };
  const names = ['publisher_id', ...Object.keys(content)];
  const params: unknown[] = [publisher, ...Object.values(content)];
  const values = params.map((_, i) => `$${i + 1}`);
  if (opts.complete !== false && !('deadline' in content)) {
    names.push('deadline');
    params.push(opts.deadlineInDays ?? 30);
    values.push(`(now() at time zone 'utc')::date + $${params.length}::int`);
  }
  const rows = await db.as<{ id: string }>(
    publisher,
    `insert into public.connect_quests (${names.join(', ')}) values (${values.join(', ')}) returning id`,
    params,
  );
  return rows[0].id;
}

/** 草稿 → 提交 → 审核通过。 */
export async function newPublishedQuest(db: TestDb, reviewer: string, publisher: string, fields: Row = {}): Promise<string> {
  const id = await newDraft(db, publisher, fields);
  await db.as(publisher, 'select public.connect_submit_quest($1)', [id]);
  await reviewQuestAs(db, reviewer, id, 'approve', null, await seenSubmittedAt(db, id));
  return id;
}

/** 保存分享设置；返回拒绝信息（成功为 null）。 */
export function saveSettings(db: TestDb, uid: string, settings: unknown, confirmedWithAdult: boolean | null = true) {
  return db.refusal(uid, 'select public.connect_save_talent_settings($1::jsonb, $2)', [JSON.stringify(settings), confirmedWithAdult]);
}

/** 账号的分享句柄（以表所有者身份读）。 */
export async function handleOf(db: TestDb, accountId: string): Promise<string> {
  const rows = await db.admin<{ share_handle: string }>(
    'select share_handle from public.connect_talent_settings where account_id = $1',
    [accountId],
  );
  return rows[0].share_handle;
}

/** 新学生 + 分享设置（13–17 岁时带上「已和大人谈过」的确认）。 */
export async function newSharingStudent(
  db: TestDb,
  ageBand: '13_17' | '18_plus',
  settings: Settings = SHARE_ALL,
): Promise<{ id: string; handle: string }> {
  const id = await db.newAccount(ageBand);
  const refused = await saveSettings(db, id, settings, true);
  if (refused !== null) throw new Error(`setup: saving settings was refused: ${refused}`);
  return { id, handle: await handleOf(db, id) };
}

export async function invite(db: TestDb, publisher: string, handle: string, quest: string): Promise<string> {
  const rows = await db.as<{ id: string }>(publisher, 'select public.connect_send_invitation($1, $2) as id', [handle, quest]);
  return rows[0].id;
}

/** 学生回应邀请（第一版没有联系方式交换，回应不带联系方式）；返回拒绝信息（成功为 null）。 */
export function respond(db: TestDb, student: string, invitation: string, action: string | null) {
  return db.refusal(student, 'select public.connect_respond_invitation($1, $2)', [invitation, action]);
}

/** UTC 今天加 n 天（YYYY-MM-DD），由数据库算。 */
export async function utcDay(db: TestDb, offsetDays = 0): Promise<string> {
  const rows = await db.admin<{ d: string }>(`select ((now() at time zone 'utc')::date + $1::int)::text as d`, [offsetDays]);
  return rows[0].d;
}

/** public 里 connect_ 开头的表名（按字母顺序）。 */
export async function connectTableNames(db: TestDb): Promise<string[]> {
  const rows = await db.admin<{ name: string }>(
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'connect\\_%' order by 1`,
  );
  return rows.map((r) => r.name);
}

/** 每张表的「行数:内容摘要」（整行文本排序后取 md5），用来确认重复运行迁移不改任何数据。 */
export async function tableSnapshot(db: TestDb, tables: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const table of tables) {
    const rows = await db.admin<{ s: string }>(
      `select count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') as s from public.${table} x`,
    );
    out[table] = rows[0].s;
  }
  return out;
}

/** 以表所有者身份读一行的几个列（测试里核对结果用）。 */
export async function adminRow<T extends Row = Row>(db: TestDb, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await db.admin<T>(sql, params))[0];
}

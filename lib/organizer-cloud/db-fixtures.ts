/**
 * 只给测试用（不是 *.test.ts，vitest 不把它当测试文件；不要从页面引用）：
 * organizer_0001 / organizer_0002 两个迁移的数据库测试（teams-summaries.db.test.ts、outcome-months.db.test.ts）共用的准备工作。
 * 全部是虚构数据。
 *
 * - 迁移清单写明（有 Connect / 没有 Connect 两种），测试把清单显式传给 createTestDb。
 * - 已经结束的月份里不能正常提交结果（0003 的触发器只收当前月份），所以测试数据以表所有者的身份、
 *   在 session_replication_role = replica（触发器不运行）下直接写入，写完立刻恢复 origin。迁移本身不为测试放宽任何东西。
 */
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, type Row, type TestDb } from '@/lib/connect/cloud/test-db';
import { OUTCOME_SUMMARY_SCHEMA_VERSION, type AnonymizedOutcomeSummary } from '@/lib/outcomes';
import { OUTCOME_STAGES, type OpportunityCategory } from '@/lib/types';
import { OPPORTUNITY_CATEGORIES } from '@/lib/validation';
import { ORGANIZER_SUMMARY_KEYS } from './summary-keys';

// ───────────────────────────── 迁移 ─────────────────────────────

export const ORGANIZER_0001 = 'organizer_0001_teams_and_summaries.sql';
export const ORGANIZER_0002 = 'organizer_0002_outcome_stats.sql';
export const ORGANIZER_MIGRATIONS: readonly string[] = [ORGANIZER_0001, ORGANIZER_0002];

/** 上线时的顺序：主导的三个 → Connect 的三个 → 主办方的两个。 */
export const WITH_CONNECT: readonly string[] = [...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS, ...ORGANIZER_MIGRATIONS];
/** 没有 Connect：主导的三个 → 主办方的两个。 */
export const WITHOUT_CONNECT: readonly string[] = [...BASE_MIGRATIONS, ...ORGANIZER_MIGRATIONS];

// ───────────────────────────── 调用者 ─────────────────────────────

/** 已登录（authenticated 角色），但 auth.uid() 为空：函数的第一道检查 not_signed_in。 */
export const NO_USER = '';

/** 数据库抛出的拒绝信息。 */
export const refused = (code: string) => `organizer:${code}`;

/** anon 调用被收回执行权限的函数时 Postgres 的报错。 */
export const PERMISSION_DENIED = /permission denied/;

export function newOrganizer(db: TestDb): Promise<string> {
  return db.newAccount('18_plus', ['student', 'organizer']);
}

export interface Outsider {
  label: string;
  uid: string | null;
  /** 期望的报错：anon 没有执行权限；其余的被函数的前三道检查拒绝。 */
  expected: string | RegExp;
}

/** 不是主办方的各种调用者（每次新建）。 */
export async function newOutsiders(db: TestDb): Promise<Outsider[]> {
  return [
    { label: 'signed-out visitor (anon)', uid: null, expected: PERMISSION_DENIED },
    { label: 'authenticated without a user id', uid: NO_USER, expected: refused('not_signed_in') },
    { label: 'signed in, no account', uid: await db.newSignIn(), expected: refused('no_account') },
    { label: 'student', uid: await db.newAccount('18_plus', ['student']), expected: refused('not_organizer') },
    { label: '13–17 account with the organizer role', uid: await db.newAccount('13_17', ['student', 'organizer']), expected: refused('not_organizer') },
    { label: 'adult reviewer and admin', uid: await db.newAccount('18_plus', ['reviewer', 'admin']), expected: refused('not_organizer') },
  ];
}

// ───────────────────────────── 函数调用 ─────────────────────────────

/** 每个客户端函数的调用语句（返回一列 v）。 */
export const SQL = {
  createTeam: 'select public.organizer_create_team($1) as v',
  teamCode: 'select public.organizer_team_code($1) as v',
  resetCode: 'select public.organizer_reset_team_code($1) as v',
  join: 'select public.organizer_join_team($1) as v',
  leave: 'select public.organizer_leave_team($1) as v',
  remove: 'select public.organizer_remove_member($1, $2) as v',
  deleteTeam: 'select public.organizer_delete_team($1) as v',
  save: 'select public.organizer_save_summary($1, $2::jsonb, $3) as v',
  share: 'select public.organizer_share_summary($1, $2) as v',
  deleteSummary: 'select public.organizer_delete_summary($1) as v',
  outcomeMonth: 'select public.organizer_outcome_month($1) as v',
  outcomeMonths: 'select m.period from public.organizer_outcome_months() as m',
} as const;

/** 以 uid 调用，返回第一行的 v。 */
export async function one<T = unknown>(db: TestDb, uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
  const rows = await db.as<Row>(uid, sql, params);
  return rows[0]?.v as T;
}

/** 以表所有者的身份数一张表（不受 RLS 限制）。 */
export async function countRows(db: TestDb, table: string, where = 'true', params: unknown[] = []): Promise<number> {
  const rows = await db.admin<{ n: number }>(`select count(*)::int as n from ${table} where ${where}`, params);
  return rows[0].n;
}

/** 一个没有人用过的 uuid。 */
export const randomId = () => crypto.randomUUID();

// ───────────────────────────── 云端汇总 ─────────────────────────────

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type CloudSummaryJson = { [k: string]: Json };

const SAMPLE_BANDS: readonly Json[] = [
  { kind: 'zero' },
  { kind: 'fewer_than', limit: 10 },
  { kind: 'range', low: 10, high: 19 },
  { kind: 'range', low: 120, high: 129 },
  { kind: 'range', low: 1000000, high: 1000009 },
];

/** 一份合法的云端汇总（OrganizerCloudSummary v1）：ORGANIZER_SUMMARY_KEYS 的每个键一格，三种档位轮流出现。 */
export function cloudSummary(students = 25): CloudSummaryJson {
  return {
    schema_version: 1,
    kind: 'imported_barrier_summary',
    evaluation_date: '2026-11-30',
    band_width: 10,
    list: { students, opportunities: 12, pairs: students * 12 },
    cells: ORGANIZER_SUMMARY_KEYS.map((key, i) => ({ key, band: SAMPLE_BANDS[i % SAMPLE_BANDS.length] })),
  };
}

/** 复制一份合法的汇总再改动。 */
export function changedSummary(change: (s: CloudSummaryJson & { list: { [k: string]: Json }; cells: { key: Json; band: Json }[] }) => void): CloudSummaryJson {
  const s = structuredClone(cloudSummary()) as CloudSummaryJson & { list: { [k: string]: Json }; cells: { key: Json; band: Json }[] };
  change(s);
  return s;
}

// ───────────────────────────── 匿名结果汇总 ─────────────────────────────

/** 固定种子的伪随机数（0 ≤ x < 1）。 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SOURCES = ['self_reported', 'simulated'] as const;

/** 格子总数：5 个阶段 × 2 个来源 + 2 个来源 × 10 个类别。 */
export const OUTCOME_CELL_COUNT = OUTCOME_STAGES.length * SOURCES.length + SOURCES.length * OPPORTUNITY_CATEGORIES.length;

/** 一份匿名结果汇总：格子按「阶段 × 来源」、再「来源 × 类别」的顺序编号，值由 value(编号) 给出。 */
export function outcomeSummary(period: string | null, value: (cell: number) => number): AnonymizedOutcomeSummary {
  let cell = 0;
  const stages = {} as AnonymizedOutcomeSummary['stages'];
  for (const stage of OUTCOME_STAGES) stages[stage] = { self_reported: value(cell++), simulated: value(cell++) };
  const categories = { self_reported: {}, simulated: {} } as Record<(typeof SOURCES)[number], Record<OpportunityCategory, number>>;
  for (const source of SOURCES) {
    for (const c of OPPORTUNITY_CATEGORIES) categories[source][c] = value(cell++);
  }
  return { schema_version: OUTCOME_SUMMARY_SCHEMA_VERSION, period, stages, categories };
}

/** count 份随机的匿名汇总：每格以 zeroRate 的概率为 0，否则是 1–maxValue（大于 5 时测得到截断）。 */
export function randomOutcomeSummaries(
  seed: number,
  count: number,
  period: string | null,
  options: { maxValue?: number; zeroRate?: number } = {},
): AnonymizedOutcomeSummary[] {
  const rnd = seeded(seed);
  const max = options.maxValue ?? 8;
  const zeroRate = options.zeroRate ?? 0.5;
  return Array.from({ length: count }, () => outcomeSummary(period, () => (rnd() < zeroRate ? 0 : 1 + Math.floor(rnd() * max))));
}

// ───────────────────────────── 结果提交（测试数据）─────────────────────────────

export interface OutcomeRow {
  account: string;
  period: string;
  summary: unknown;
}

/** 测试账号「早就建立、早就同意分享」的日期（早于测试用的所有月份）。 */
export const LONG_AGO = '2000-01-01';

/**
 * 让这些账号在 organizer_0002 里计入（organizer_outcome_counted）：账号的建立时间改成 LONG_AGO，再加一份 LONG_AGO
 * 给出的 share_outcomes 同意（已有这样一份时不加）。以表所有者的身份、在触发器不运行时写入（同意日期平常由数据库填今天）。
 */
export async function makeCounted(db: TestDb, accounts: readonly string[]): Promise<void> {
  if (accounts.length === 0) return;
  await db.exec('set session_replication_role = replica');
  try {
    await db.admin(`update public.accounts set created_at = $2::timestamptz where id = any ($1::uuid[]) and created_at > $2::timestamptz`, [
      [...new Set(accounts)],
      `${LONG_AGO}T00:00:00Z`,
    ]);
    await db.admin(
      `insert into public.consents (account_id, document, version, accepted_on)
       select a.id, 'share_outcomes', 'test', $2::date from unnest($1::uuid[]) as a(id)
       where not exists (
         select 1 from public.consents c
         where c.account_id = a.id and c.document = 'share_outcomes' and c.withdrawn_on is null and c.accepted_on <= $2::date
       )`,
      [[...new Set(accounts)], LONG_AGO],
    );
  } finally {
    await db.exec('set session_replication_role = origin');
  }
}

/**
 * 以表所有者的身份写入结果提交，写入时触发器不运行（session_replication_role = replica），写完立刻恢复 origin。
 * 用来把行放进已经结束的月份，或放进 0003 不收的不合法汇总（只可能来自服务端密钥的直接写入）。
 * 表的约束（主键、period 的写法）仍然有效。
 * 默认先 makeCounted（账号和同意都早于月初，计入统计）；options.counted = false 时不改账号（今天建立、没有同意：
 * 不计入已经结束的月份）。
 */
export async function insertOutcomeRows(db: TestDb, rows: readonly OutcomeRow[], options: { counted?: boolean } = {}): Promise<void> {
  if (rows.length === 0) return;
  if (options.counted !== false) await makeCounted(db, rows.map((r) => r.account));
  const payload = JSON.stringify(rows.map((r) => ({ account_id: r.account, period: r.period, summary: r.summary })));
  await db.exec('set session_replication_role = replica');
  try {
    await db.admin(
      `insert into public.outcome_submissions (account_id, period, summary)
       select x.account_id, x.period, x.summary
       from jsonb_to_recordset($1::jsonb) as x(account_id uuid, period text, summary jsonb)`,
      [payload],
    );
  } finally {
    await db.exec('set session_replication_role = origin');
  }
}

/** 把 summaries 依次分给 accounts 的前几个账号，写进 period 这个月。 */
export function rowsFor(accounts: readonly string[], period: string, summaries: readonly unknown[]): OutcomeRow[] {
  if (summaries.length > accounts.length) throw new Error(`need ${summaries.length} accounts, have ${accounts.length}`);
  return summaries.map((summary, i) => ({ account: accounts[i], period, summary }));
}

/** 新建 n 个学生账号（13–17 和成年交替）。 */
export async function newStudents(db: TestDb, n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i += 1) ids.push(await db.newAccount(i % 2 === 0 ? '13_17' : '18_plus', ['student']));
  return ids;
}

// ───────────────────────────── 月份 ─────────────────────────────

/** 数据库认为还没结束的最早月份：to_char(UTC 现在 − 14 小时, 'YYYY-MM')。早于它的月份都已经结束。 */
export async function openMonth(db: TestDb): Promise<string> {
  const rows = await db.admin<{ m: string }>(`select to_char((now() at time zone 'utc') - interval '14 hours', 'YYYY-MM') as m`);
  return rows[0].m;
}

/** 'YYYY-MM' 加 k 个月（k 可以为负）。 */
export function addMonths(period: string, k: number): string {
  const [y, m] = period.split('-').map(Number);
  const index = y * 12 + (m - 1) + k;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

// ───────────────────────────── 结构快照（重复运行前后比对）─────────────────────────────

/** organizer_* 的表、列、约束、索引、触发器、策略、函数（含源码、设置和权限）。 */
export async function organizerSchema(db: TestDb): Promise<Record<string, Row[]>> {
  const q = (sql: string) => db.admin(sql);
  return {
    tables: await q(`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity,
             (select array_agg(a::text order by a::text) from unnest(c.relacl) a) as acl
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'organizer%'
      order by c.relname`),
    columns: await q(`
      select table_name, column_name, data_type, is_nullable, column_default
      from information_schema.columns
      where table_schema = 'public' and table_name like 'organizer%'
      order by table_name, ordinal_position`),
    constraints: await q(`
      select conrelid::regclass::text as tbl, conname, pg_get_constraintdef(oid) as def
      from pg_constraint
      where connamespace = 'public'::regnamespace and conrelid::regclass::text like '%organizer%'
      order by 1, 2`),
    indexes: await q(`select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' and tablename like 'organizer%' order by 1, 2`),
    triggers: await q(`
      select tgrelid::regclass::text as tbl, tgname, pg_get_triggerdef(oid) as def
      from pg_trigger
      where not tgisinternal and tgfoid::regproc::text like '%organizer%'
      order by 1, 2`),
    policies: await q(`
      select tablename, policyname, permissive, roles::text[] as roles, cmd, qual, with_check
      from pg_policies where schemaname = 'public' and tablename like 'organizer%'
      order by 1, 2`),
    functions: await q(`
      select p.oid::regprocedure::text as sig, p.prosrc, p.prosecdef, p.provolatile, p.proconfig,
             (select array_agg(a::text order by a::text) from unnest(p.proacl) a) as acl
      from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname like 'organizer%'
      order by 1`),
  };
}

/** organizer_* 五张表和 outcome_submissions 的全部行（按主键排好）。 */
export async function organizerData(db: TestDb): Promise<Record<string, Row[]>> {
  const q = (sql: string) => db.admin(sql);
  return {
    teams: await q('select * from public.organizer_teams order by id'),
    members: await q('select * from public.organizer_team_members order by team_id, account_id'),
    codes: await q('select * from public.organizer_team_codes order by team_id'),
    summaries: await q('select * from public.organizer_summaries order by id'),
    snapshots: await q('select * from public.organizer_outcome_month_snapshots order by period'),
    outcomes: await q('select * from public.outcome_submissions order by account_id, period'),
  };
}

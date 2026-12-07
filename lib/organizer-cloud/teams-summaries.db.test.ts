/**
 * organizer_0001（团队、云端汇总）的数据库测试：在 PGlite 里真正执行迁移（lib/connect/cloud/test-db 的测试库），
 * 逐个函数检查规则。迁移清单显式传入：上线顺序（主导 → Connect → 主办方）和没有 Connect 的顺序都跑，
 * 还证明两个主办方文件可以单独按顺序运行、在有数据的库上重复运行不改变任何东西。
 * 规则见 supabase/migrations/organizer_0001_teams_and_summaries.sql 的文件头。全部是虚构数据。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASE_MIGRATIONS, createTestDb, migrationSql, type TestDb } from '@/lib/connect/cloud/test-db';
import {
  TEXT_COMBINING_RANGES,
  TEXT_FORBIDDEN_RANGES,
  TEXT_LETTER_RANGES,
  TEXT_MAX_COMBINING_RUN,
  teamNameProblem,
  titleProblem,
} from './rules';
import { ORGANIZER_SUMMARY_KEYS } from './summary-keys';
import {
  ORGANIZER_LIST_MAX,
  ORGANIZER_SUMMARY_MAX_SIZE,
  barrierSummaryFromCloud,
  buildCloudSummary,
  summaryProblem,
  summarySize,
  type OrganizerCloudSummary,
} from './summary';
import {
  ORGANIZER_0001,
  ORGANIZER_0002,
  PERMISSION_DENIED,
  SQL,
  WITH_CONNECT,
  WITHOUT_CONNECT,
  changedSummary,
  cloudSummary,
  countRows,
  insertOutcomeRows,
  newOrganizer,
  newOutsiders,
  one,
  organizerData,
  organizerSchema,
  outcomeSummary,
  randomId,
  refused,
  type Json,
  type Outsider,
} from './db-fixtures';

const CLIENT_FUNCTIONS = [
  'organizer_create_team(text)',
  'organizer_delete_summary(uuid)',
  'organizer_delete_team(uuid)',
  'organizer_is_member(uuid)',
  'organizer_is_organizer()',
  'organizer_join_team(uuid)',
  'organizer_leave_team(uuid)',
  'organizer_limit(text)',
  'organizer_my_summary_titles()',
  'organizer_outcome_month(text)',
  'organizer_outcome_months()',
  'organizer_remove_member(uuid,uuid)',
  'organizer_reset_team_code(uuid)',
  'organizer_save_summary(text,jsonb,uuid)',
  'organizer_share_summary(uuid,uuid)',
  'organizer_team_code(uuid)',
];
const INTERNAL_FUNCTIONS = [
  'organizer_account_caller()',
  'organizer_accounts_lost_organizer()',
  'organizer_caller()',
  'organizer_drop_access(uuid)',
  'organizer_outcome_aggregate(text)',
  'organizer_outcome_band(bigint)',
  'organizer_outcome_cell(jsonb,integer,boolean)',
  'organizer_outcome_counted(text)',
  'organizer_outcome_frozen(text)',
  'organizer_outcome_keys()',
  'organizer_outcome_snapshots_guard()',
  'organizer_outcome_summary_ok(jsonb)',
  'organizer_summaries_guard()',
  'organizer_summary_guard(jsonb)',
  'organizer_team_members_owner_gone()',
  'organizer_text_problem(text,integer,integer)',
];
/** security definer 的函数（其余都是 security invoker）。 */
const DEFINER_FUNCTIONS = [
  'organizer_account_caller()',
  'organizer_accounts_lost_organizer()',
  'organizer_caller()',
  'organizer_create_team(text)',
  'organizer_delete_summary(uuid)',
  'organizer_delete_team(uuid)',
  'organizer_drop_access(uuid)',
  'organizer_is_member(uuid)',
  'organizer_is_organizer()',
  'organizer_join_team(uuid)',
  'organizer_leave_team(uuid)',
  'organizer_my_summary_titles()',
  'organizer_outcome_month(text)',
  'organizer_outcome_months()',
  'organizer_remove_member(uuid,uuid)',
  'organizer_reset_team_code(uuid)',
  'organizer_save_summary(text,jsonb,uuid)',
  'organizer_share_summary(uuid,uuid)',
  'organizer_team_code(uuid)',
  'organizer_team_members_owner_gone()',
];
const TABLES = ['organizer_outcome_month_snapshots', 'organizer_summaries', 'organizer_team_codes', 'organizer_team_members', 'organizer_teams'];
const READABLE_TABLES = ['organizer_summaries', 'organizer_team_members', 'organizer_teams'];
/** organizer_summaries 上客户端能读的列（没有 title）。 */
const SUMMARY_COLUMNS = 'id, owner_id, team_id, summary, created_at';

const sortedSigs = async (db: TestDb, where: string) =>
  (
    await db.admin<{ sig: string }>(
      `select replace(p.oid::regprocedure::text, ' ', '') as sig from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname like 'organizer%' and ${where} order by 1`,
    )
  ).map((r) => r.sig.replace(/^public\./, ''));

const publicTables = async (db: TestDb) =>
  (await db.admin<{ t: string }>(`select c.relname as t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)).map(
    (r) => r.t,
  );

/** 一份合法汇总的 JSON 文本。 */
const summaryJson = (students = 25) => JSON.stringify(cloudSummary(students));

/** 建团队，返回团队 id 和邀请码。 */
async function newTeam(db: TestDb, owner: string, name = 'Spring fair team'): Promise<{ team: string; code: string }> {
  const team = await one<string>(db, owner, SQL.createTeam, [name]);
  const code = await one<string>(db, owner, SQL.teamCode, [team]);
  return { team, code };
}

async function saveSummary(db: TestDb, owner: string, team: string | null = null, title = 'Fall cohort'): Promise<string> {
  return one<string>(db, owner, SQL.save, [title, summaryJson(), team]);
}

const visibleSummaryIds = async (db: TestDb, uid: string) =>
  (await db.as<{ id: string }>(uid, 'select id from public.organizer_summaries order by id')).map((r) => r.id);

// ───────────────────────────── 迁移 ─────────────────────────────

describe('organizer migrations run in every supported order and re-run without change', () => {
  /** 建一个团队、一个队员、一份分享的汇总和一份私有的汇总、一条已关闭月份的结果提交（publish 时这个月也发布：存了快照）。 */
  async function populate(db: TestDb, publish = true) {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    await saveSummary(db, owner, team, 'Shared');
    await saveSummary(db, member, null, 'Private');
    await insertOutcomeRows(db, [{ account: member, period: '2001-01', summary: outcomeSummary('2001-01', () => 1) }]);
    // 一个已经发布（存了快照）的月份：重复运行迁移不改它。
    if (publish) await one(db, owner, SQL.outcomeMonth, ['2001-01']);
    return { owner, member, team };
  }

  it('run after the base and the Connect migrations (launch order)', async () => {
    const db = await createTestDb(WITH_CONNECT);
    try {
      const tables = await publicTables(db);
      expect(tables.filter((t) => t.startsWith('organizer'))).toEqual(TABLES);
      expect(tables.some((t) => t.startsWith('connect_'))).toBe(true);
      await populate(db);
    } finally {
      await db.close();
    }
  });

  it('run without the Connect migrations: base, then the two organizer files in order', async () => {
    const db = await createTestDb(WITHOUT_CONNECT);
    try {
      const tables = await publicTables(db);
      expect(tables.filter((t) => t.startsWith('organizer'))).toEqual(TABLES);
      expect(tables.some((t) => t.startsWith('connect_'))).toBe(false);
      const { member, team } = await populate(db);
      expect(await db.as(member, 'select name from public.organizer_teams where id = $1', [team])).toEqual([{ name: 'Spring fair team' }]);
    } finally {
      await db.close();
    }
  });

  it('file 1 runs on its own; file 2 then adds functions and the one snapshot table (no view or sequence anywhere)', async () => {
    const db = await createTestDb([...BASE_MIGRATIONS, ORGANIZER_0001]);
    try {
      const relations = `select count(*)::int as n from pg_class where relkind in ('r', 'p', 'v', 'm', 'S', 'f')`;
      const before = await db.admin<{ n: number }>(relations);
      expect(await sortedSigs(db, `p.proname like 'organizer_outcome%'`)).toEqual([]);
      await populate(db, false);
      await db.exec(migrationSql(ORGANIZER_0002));
      expect(await db.admin<{ n: number }>(relations)).toEqual([{ n: before[0].n + 1 }]);
      expect((await publicTables(db)).filter((t) => t.startsWith('organizer_outcome'))).toEqual(['organizer_outcome_month_snapshots']);
      expect(await sortedSigs(db, `p.proname like 'organizer_outcome%'`)).toEqual([
        'organizer_outcome_aggregate(text)',
        'organizer_outcome_band(bigint)',
        'organizer_outcome_cell(jsonb,integer,boolean)',
        'organizer_outcome_counted(text)',
        'organizer_outcome_frozen(text)',
        'organizer_outcome_keys()',
        'organizer_outcome_month(text)',
        'organizer_outcome_months()',
        'organizer_outcome_snapshots_guard()',
        'organizer_outcome_summary_ok(jsonb)',
      ]);
    } finally {
      await db.close();
    }
  });

  it.each([
    ['with Connect', WITH_CONNECT],
    ['without Connect', WITHOUT_CONNECT],
  ])('re-running both files on a populated database (%s) changes neither the schema nor the data', async (_label, migrations) => {
    const db = await createTestDb(migrations);
    try {
      const { owner, team } = await populate(db);
      const schema = await organizerSchema(db);
      const data = await organizerData(db);
      // 快照不是空的：比对确实覆盖了全部对象。
      expect(schema.tables).toHaveLength(5);
      expect(schema.functions).toHaveLength(CLIENT_FUNCTIONS.length + INTERNAL_FUNCTIONS.length);
      expect(schema.policies).toHaveLength(4);
      expect(schema.triggers).toHaveLength(4);
      expect(schema.indexes.length).toBeGreaterThanOrEqual(9);
      expect(schema.constraints.length).toBeGreaterThanOrEqual(12);
      expect(schema.columns).toHaveLength(18);
      expect(data.outcomes).toHaveLength(1);
      expect(data.snapshots).toHaveLength(1);
      expect(data.teams).toHaveLength(1);
      expect(data.members).toHaveLength(2);
      expect(data.summaries).toHaveLength(2);

      await db.exec(migrationSql(ORGANIZER_0001));
      await db.exec(migrationSql(ORGANIZER_0002));
      await db.exec(migrationSql(ORGANIZER_0001));
      await db.exec(migrationSql(ORGANIZER_0002));

      expect(await organizerSchema(db)).toEqual(schema);
      expect(await organizerData(db)).toEqual(data);
      // 重复运行后照常工作。
      expect(await one(db, owner, SQL.teamCode, [team])).toBe(data.codes[0].code);
    } finally {
      await db.close();
    }
  });
});

// ───────────────────────────── 权限与约定 ─────────────────────────────

describe('grants and conventions', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
  });
  afterAll(async () => {
    await db.close();
  });

  it('the organizer functions are exactly the client list plus the internal list', async () => {
    expect(await sortedSigs(db, 'true')).toEqual([...CLIENT_FUNCTIONS, ...INTERNAL_FUNCTIONS].sort());
  });

  it("every function pins search_path = ''; exactly the expected ones are security definer", async () => {
    const rows = await db.admin<{ sig: string; config: string[] | null; definer: boolean }>(
      `select replace(p.oid::regprocedure::text, ' ', '') as sig, p.proconfig as config, p.prosecdef as definer
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'organizer%' order by 1`,
    );
    for (const r of rows) expect(r.config, r.sig).toEqual(['search_path=""']);
    expect(rows.filter((r) => r.definer).map((r) => r.sig)).toEqual(DEFINER_FUNCTIONS);
  });

  it('anon can execute no organizer function; authenticated can execute exactly the client functions', async () => {
    const rows = await db.admin<{ sig: string; anon: boolean; authed: boolean; pub: boolean }>(
      `select replace(p.oid::regprocedure::text, ' ', '') as sig,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authed,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as pub
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'organizer%' order by 1`,
    );
    expect(rows.filter((r) => r.anon).map((r) => r.sig)).toEqual([]);
    expect(rows.filter((r) => r.pub).map((r) => r.sig)).toEqual([]);
    expect(rows.filter((r) => r.authed).map((r) => r.sig)).toEqual(CLIENT_FUNCTIONS);
  });

  it('internal functions refuse a direct call from a signed-in organizer', async () => {
    const organizer = await newOrganizer(db);
    for (const call of [
      'select public.organizer_caller()',
      'select public.organizer_account_caller()',
      `select public.organizer_text_problem('Spring team', 2, 80)`,
      `select public.organizer_drop_access('${organizer}'::uuid)`,
      `select public.organizer_summary_guard('{}'::jsonb)`,
      `select public.organizer_outcome_summary_ok('{}'::jsonb)`,
      'select * from public.organizer_outcome_keys()',
      'select public.organizer_outcome_band(3)',
      `select public.organizer_outcome_cell('[10, 20]'::jsonb, 10, false)`,
      `select * from public.organizer_outcome_counted('2001-01')`,
      `select public.organizer_outcome_aggregate('2001-01')`,
      `select public.organizer_outcome_frozen('2001-01')`,
    ]) {
      expect(await db.refusal(organizer, call), call).toMatch(PERMISSION_DENIED);
    }
  });

  it('anon has no privilege on any organizer table; authenticated may only select (the code and snapshot tables: nothing)', async () => {
    const privileges = ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'];
    for (const table of TABLES) {
      for (const p of privileges) {
        const [r] = await db.admin<{ anon: boolean; authed: boolean }>(
          `select has_table_privilege('anon', $1, $2) as anon, has_table_privilege('authenticated', $1, $2) as authed`,
          [`public.${table}`, p],
        );
        expect(r.anon, `anon ${p} ${table}`).toBe(false);
        // The summaries table is granted column by column (no title), so there is no table-wide select.
        expect(r.authed, `authenticated ${p} ${table}`).toBe(p === 'select' && READABLE_TABLES.includes(table) && table !== 'organizer_summaries');
      }
    }
    const columns = await db.admin<{ c: string; authed: boolean; anon: boolean }>(
      `select a.attname as c, has_column_privilege('authenticated', 'public.organizer_summaries', a.attname, 'select') as authed,
              has_column_privilege('anon', 'public.organizer_summaries', a.attname, 'select') as anon
       from pg_attribute a where a.attrelid = 'public.organizer_summaries'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum`,
    );
    expect(columns).toEqual([
      { c: 'id', authed: true, anon: false },
      { c: 'owner_id', authed: true, anon: false },
      { c: 'team_id', authed: true, anon: false },
      { c: 'title', authed: false, anon: false },
      { c: 'summary', authed: true, anon: false },
      { c: 'created_at', authed: true, anon: false },
    ]);
  });

  it('row level security is on for all five tables; every policy is a select policy for authenticated only', async () => {
    const rls = await db.admin<{ t: string; on: boolean }>(
      `select relname as t, relrowsecurity as on from pg_class where relnamespace = 'public'::regnamespace and relname = any ($1) order by 1`,
      [TABLES],
    );
    expect(rls).toEqual(TABLES.map((t) => ({ t, on: true })));
    const policies = await db.admin<{ tablename: string; roles: string[]; cmd: string }>(
      `select tablename, roles::text[] as roles, cmd from pg_policies where schemaname = 'public' and tablename like 'organizer%' order by 1, policyname`,
    );
    expect(policies.map((p) => p.tablename)).toEqual(['organizer_summaries', 'organizer_summaries', 'organizer_team_members', 'organizer_teams']);
    for (const p of policies) {
      expect(p.roles).toEqual(['authenticated']);
      expect(p.cmd).toBe('SELECT');
    }
  });

  it('the limits are defined once: 50 summaries and 5 teams per account, 20 members per team', async () => {
    const [r] = await db.admin(
      `select public.organizer_limit('summaries_per_account') as s, public.organizer_limit('teams_per_account') as t,
              public.organizer_limit('members_per_team') as m, public.organizer_limit('other') as other`,
    );
    expect(r).toEqual({ s: 50, t: 5, m: 20, other: null });
  });

  it('the guard lists ORGANIZER_SUMMARY_KEYS between the markers, one per line, in the same order', () => {
    const sql = migrationSql(ORGANIZER_0001);
    const block = /-- summary-keys:begin\n([\s\S]*?)\n\s*-- summary-keys:end/.exec(sql.replace(/\r\n/g, '\n'));
    expect(block).not.toBeNull();
    const lines = block![1].split('\n').map((l) => l.trim());
    expect(lines).toEqual(ORGANIZER_SUMMARY_KEYS.map((k, i) => `'${k}'${i < ORGANIZER_SUMMARY_KEYS.length - 1 ? ',' : ''}`));
  });

  it('functions that count against a limit lock the caller row first, with for no key update; the lock order is documented', () => {
    const sql = migrationSql(ORGANIZER_0001);
    const body = (name: string) => {
      const start = sql.indexOf(`create or replace function public.${name}(`);
      return sql.slice(start, sql.indexOf('$$;', start));
    };
    const accountLock = 'from public.accounts a where a.id = v_uid for no key update';
    const teamLock = /from public\.organizer_teams t where t\.id = (p_team|v_team) for no key update/;
    for (const fn of ['organizer_create_team', 'organizer_join_team', 'organizer_save_summary']) expect(body(fn), fn).toContain(accountLock);
    for (const fn of ['organizer_reset_team_code', 'organizer_join_team', 'organizer_leave_team', 'organizer_remove_member', 'organizer_save_summary', 'organizer_share_summary']) {
      expect(body(fn), fn).toMatch(teamLock);
    }
    // 账号行先于团队行。
    for (const fn of ['organizer_join_team', 'organizer_save_summary']) {
      expect(body(fn).indexOf(accountLock), fn).toBeLessThan(body(fn).search(teamLock));
    }
    expect(body('organizer_delete_team')).toMatch(/from public\.organizer_teams t where t\.id = p_team for update;/);
    expect(sql).toContain('加锁顺序');
  });
});

// ───────────────────────────── 谁能调用 ─────────────────────────────

describe('non-organizers can do nothing (except leave a team and delete their own summary)', () => {
  let db: TestDb;
  let owner: string;
  let team: string;
  let code: string;
  let summary: string;
  let outsiders: Outsider[];

  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
    owner = await newOrganizer(db);
    ({ team, code } = await newTeam(db, owner));
    summary = await saveSummary(db, owner, team);
    outsiders = await newOutsiders(db);
  });
  afterAll(async () => {
    await db.close();
  });

  /** 每个客户端函数的一次调用，参数都指向真实存在的团队、邀请码、汇总。 */
  const calls = (): [string, string, unknown[]][] => [
    ['create team', SQL.createTeam, ['Another team']],
    ['team code', SQL.teamCode, [team]],
    ['reset code', SQL.resetCode, [team]],
    ['join', SQL.join, [code]],
    ['leave', SQL.leave, [team]],
    ['remove member', SQL.remove, [team, owner]],
    ['delete team', SQL.deleteTeam, [team]],
    ['save summary', SQL.save, ['Title', summaryJson(), null]],
    ['share summary', SQL.share, [summary, team]],
    ['delete summary', SQL.deleteSummary, [summary]],
    ['outcome month', SQL.outcomeMonth, ['2001-01']],
    ['outcome months', SQL.outcomeMonths, []],
  ];

  it('every client function refuses each kind of non-organizer with the first failing check', async () => {
    // 离开团队、删除汇总不看主办方角色：有账号的人走到下一道检查（不是成员 / 不是自己的汇总）。
    const accountOnly: Record<string, string> = { leave: refused('not_member'), 'delete summary': refused('not_found') };
    for (const o of outsiders) {
      for (const [label, sql, params] of calls()) {
        const message = await db.refusal(o.uid, sql, params);
        const expected = o.expected === refused('not_organizer') && label in accountOnly ? accountOnly[label] : o.expected;
        if (typeof expected === 'string') expect(message, `${o.label}: ${label}`).toBe(expected);
        else expect(message, `${o.label}: ${label}`).toMatch(expected);
      }
    }
    // 什么都没有改变。
    expect(await countRows(db, 'public.organizer_teams')).toBe(1);
    expect(await countRows(db, 'public.organizer_team_members')).toBe(1);
    expect(await countRows(db, 'public.organizer_summaries')).toBe(1);
    expect(await one(db, owner, SQL.teamCode, [team])).toBe(code);
  });

  it('my summary titles: only signed-in callers with an account; a non-organizer gets only their own (none here)', async () => {
    const titles = 'select id, title from public.organizer_my_summary_titles()';
    for (const o of outsiders) {
      if (o.expected === refused('not_organizer')) expect(await db.as(o.uid, titles), o.label).toEqual([]);
      else if (typeof o.expected === 'string') expect(await db.refusal(o.uid, titles), o.label).toBe(o.expected);
      else expect(await db.refusal(o.uid, titles), o.label).toMatch(o.expected);
    }
    expect(await db.as(owner, titles)).toEqual([{ id: summary, title: 'Fall cohort' }]);
  });

  it('leaving and deleting your own summary need only an account: a non-organizer still listed in a team can leave it', async () => {
    const student = await db.newAccount('18_plus', ['student']);
    // 只有服务端密钥能写出这种状态（触发器在失去角色时已经删掉成员关系）。
    await db.admin(`insert into public.organizer_team_members (team_id, account_id, role) values ($1, $2, 'member')`, [team, student]);
    expect(await db.as(student, 'select * from public.organizer_team_members')).toEqual([]);
    await one(db, student, SQL.leave, [team]);
    expect(await countRows(db, 'public.organizer_team_members', 'account_id = $1', [student])).toBe(0);
    expect(await db.refusal(student, SQL.leave, [team])).toBe(refused('not_member'));
  });

  it('non-organizers read no row of any organizer table, and nobody reads the code table', async () => {
    for (const o of outsiders) {
      for (const table of READABLE_TABLES) {
        const columns = table === 'organizer_summaries' ? SUMMARY_COLUMNS : '*';
        if (o.uid === null) expect(await db.refusal(null, `select ${columns} from public.${table}`), table).toMatch(PERMISSION_DENIED);
        else expect(await db.as(o.uid, `select ${columns} from public.${table}`), `${o.label}: ${table}`).toEqual([]);
      }
      expect(await db.refusal(o.uid, 'select * from public.organizer_team_codes')).toMatch(PERMISSION_DENIED);
      expect(await db.refusal(o.uid, 'select * from public.organizer_outcome_month_snapshots')).toMatch(PERMISSION_DENIED);
      // Nobody reads the title column directly, not even with select *.
      expect(await db.refusal(o.uid, 'select title from public.organizer_summaries')).toMatch(PERMISSION_DENIED);
      expect(await db.refusal(o.uid, 'select * from public.organizer_summaries')).toMatch(PERMISSION_DENIED);
    }
    expect(await db.refusal(owner, 'select * from public.organizer_team_codes')).toMatch(PERMISSION_DENIED);
  });

  it('an organizer who loses the role, or whose account stops being adult, is refused at once and reads only their own summary, unshared', async () => {
    for (const change of [`update public.accounts set roles = array['student'] where id = $1`, `update public.accounts set age_band = '13_17' where id = $1`]) {
      const member = await newOrganizer(db);
      // 前面有人离开或失去角色时邀请码已经换过：用现在的码。
      await one(db, member, SQL.join, [await one<string>(db, owner, SQL.teamCode, [team])]);
      const own = await saveSummary(db, member, team, 'Mine');
      expect(await visibleSummaryIds(db, member)).toEqual([summary, own].sort());

      await db.admin(change, [member]);
      expect(await db.refusal(member, SQL.save, ['Title', summaryJson(), null])).toBe(refused('not_organizer'));
      expect(await db.refusal(member, SQL.share, [own, null])).toBe(refused('not_organizer'));
      // 成员关系已经被触发器删掉：离开得到 not_member。
      expect(await db.refusal(member, SQL.leave, [team])).toBe(refused('not_member'));
      expect(await db.as(member, 'select * from public.organizer_teams')).toEqual([]);
      expect(await db.as(member, 'select * from public.organizer_team_members')).toEqual([]);
      // 自己的汇总还读得到（已经不分享），队长分享的那份读不到。
      expect(await db.as(member, 'select id, team_id from public.organizer_summaries')).toEqual([{ id: own, team_id: null }]);

      // 角色恢复：自己的汇总读得到（没有再分享），团队读不到了（要重新加入）。
      await db.admin(`update public.accounts set roles = array['student', 'organizer'], age_band = '18_plus' where id = $1`, [member]);
      expect(await visibleSummaryIds(db, member)).toEqual([own]);
      expect(await db.admin('select team_id from public.organizer_summaries where id = $1', [own])).toEqual([{ team_id: null }]);
      expect(await db.as(member, 'select * from public.organizer_teams')).toEqual([]);
      await one(db, member, SQL.deleteSummary, [own]);
    }
  });
});

// ───────────────────────────── 不再是主办方 ─────────────────────────────

describe('losing the organizer role frees seats, unshares, and deletes owned teams (trigger on accounts)', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
  });
  afterAll(async () => {
    await db.close();
  });

  const DEMOTIONS: [string, string][] = [
    ['the organizer role is taken away', `update public.accounts set roles = array['student'] where id = $1`],
    ['the account is moved to 13_17', `update public.accounts set age_band = '13_17' where id = $1`],
    ['both at once', `update public.accounts set roles = array['reviewer'], age_band = '13_17' where id = $1`],
  ];
  const restore = (db: TestDb, uid: string) =>
    db.admin(`update public.accounts set roles = array['student', 'organizer'], age_band = '18_plus' where id = $1`, [uid]);

  it.each(DEMOTIONS)('a demoted owner (%s): the team is gone, the old code is dead, teammates get their summaries back unshared', async (_label, change) => {
    const owner = await newOrganizer(db);
    const mate = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, mate, SQL.join, [code]);
    const ownerShared = await saveSummary(db, owner, team, 'Owner shared');
    const mateShared = await saveSummary(db, mate, team, 'Mate shared');
    const other = await newTeam(db, mate, 'Mate own team');
    await one(db, owner, SQL.join, [other.code]);
    const ownerInOther = await saveSummary(db, owner, other.team, 'Owner in mate team');

    await db.admin(change, [owner]);

    expect(await countRows(db, 'public.organizer_teams', 'id = $1', [team])).toBe(0);
    expect(await countRows(db, 'public.organizer_team_codes', 'team_id = $1', [team])).toBe(0);
    expect(await countRows(db, 'public.organizer_team_members', 'account_id = $1', [owner])).toBe(0);
    const late = await newOrganizer(db);
    expect(await db.refusal(late, SQL.join, [code])).toBe(refused('not_found'));
    // 队友的汇总还在、回到主人手里、不再分享；队友自己的团队还在，但这个人已经不在里面。
    expect(await db.admin('select id, team_id from public.organizer_summaries where owner_id = $1', [mate])).toEqual([{ id: mateShared, team_id: null }]);
    expect(await visibleSummaryIds(db, mate)).toEqual([mateShared]);
    expect(await db.as(mate, 'select account_id from public.organizer_team_members where team_id = $1', [other.team])).toEqual([{ account_id: mate }]);
    // 他自己的汇总都还存着、都不分享。
    expect(
      (await db.admin<{ id: string; team_id: string | null }>('select id, team_id from public.organizer_summaries where owner_id = $1 order by id', [owner])),
    ).toEqual([ownerShared, ownerInOther].sort().map((id) => ({ id, team_id: null })));
    // 降级之后他读得到的正好是这两份；队友读不到。
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerShared, ownerInOther].sort());
    expect(await visibleSummaryIds(db, mate)).toEqual([mateShared]);

    await restore(db, owner);
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerShared, ownerInOther].sort());
    expect(await db.as(owner, 'select * from public.organizer_teams')).toEqual([]);
  });

  it.each(DEMOTIONS)('a demoted member (%s): the seat is freed, teammates stop reading their summaries, they can still delete their own', async (_label, change) => {
    const owner = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    const members: string[] = [];
    for (let i = 0; i < 19; i += 1) {
      const m = await newOrganizer(db);
      await one(db, m, SQL.join, [code]);
      members.push(m);
    }
    const twentyFirst = await newOrganizer(db);
    expect(await db.refusal(twentyFirst, SQL.join, [code])).toBe(refused('team_full'));

    const demoted = members[0];
    const shared = await saveSummary(db, demoted, team, 'Shared by the demoted member');
    const sharedKept = await saveSummary(db, demoted, team, 'Also shared');
    const kept = await saveSummary(db, demoted, null, 'Private');
    const ownerShared = await saveSummary(db, owner, team, 'Owner shared');
    expect(await visibleSummaryIds(db, owner)).toEqual([shared, sharedKept, ownerShared].sort());

    await db.admin(change, [demoted]);

    expect(await db.as(owner, 'select account_id from public.organizer_team_members where account_id = $1', [demoted])).toEqual([]);
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerShared]);
    expect(await visibleSummaryIds(db, members[1])).toEqual([ownerShared]);
    // 失去角色的成员手里的码作废（同离开，换了新码）；拿新码的人可以加入空出来的位置。
    const newCode = await one<string>(db, owner, SQL.teamCode, [team]);
    expect(newCode).not.toBe(code);
    expect(await db.refusal(twentyFirst, SQL.join, [code])).toBe(refused('not_found'));
    expect(await one(db, twentyFirst, SQL.join, [newCode])).toBe(team);
    // 自己的东西拿得出来：读得到自己的三份（都不分享）、读不到队长的；删除自己的汇总（按 id），别人的不行。
    expect(await visibleSummaryIds(db, demoted)).toEqual([shared, sharedKept, kept].sort());
    expect(await db.refusal(demoted, SQL.deleteSummary, [randomId()])).toBe(refused('not_found'));
    expect(await db.refusal(demoted, SQL.deleteSummary, [ownerShared])).toBe(refused('not_found'));
    await one(db, demoted, SQL.deleteSummary, [shared]);
    expect(await countRows(db, 'public.organizer_summaries', 'id = $1', [shared])).toBe(0);
    expect(await visibleSummaryIds(db, demoted)).toEqual([sharedKept, kept].sort());
    // 角色恢复：剩下的两份读得到，都没有再分享；团队要重新加入（现在满员了）。
    await restore(db, demoted);
    expect(await visibleSummaryIds(db, demoted)).toEqual([sharedKept, kept].sort());
    expect(await db.admin('select team_id from public.organizer_summaries where id = $1', [sharedKept])).toEqual([{ team_id: null }]);
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerShared]);
    expect(await db.refusal(demoted, SQL.join, [code])).toBe(refused('not_found'));
    expect(await db.refusal(demoted, SQL.join, [newCode])).toBe(refused('team_full'));
  });

  it.each(DEMOTIONS)(
    'a demoted person (%s) reads exactly their own summaries, unshared, can delete each, and can do nothing else',
    async (_label, change) => {
      const person = await newOrganizer(db);
      const lead = await newOrganizer(db);
      const mate = await newOrganizer(db);
      const own = await newTeam(db, person, 'Own team');
      const theirs = await newTeam(db, lead, 'Lead team');
      await one(db, person, SQL.join, [theirs.code]);
      await one(db, mate, SQL.join, [own.code]);
      await one(db, mate, SQL.join, [theirs.code]);
      const mine = [
        await saveSummary(db, person, null, 'Private'),
        await saveSummary(db, person, own.team, 'Shared in own team'),
        await saveSummary(db, person, theirs.team, 'Shared in lead team'),
      ].sort();
      const others = [
        await saveSummary(db, lead, theirs.team, 'Lead shared'),
        await saveSummary(db, lead, null, 'Lead private'),
        await saveSummary(db, mate, theirs.team, 'Mate shared'),
      ];
      const stranger = await newOrganizer(db);
      const strangers = await saveSummary(db, stranger, null, 'Stranger private');

      await db.admin(change, [person]);

      const visible = await db.as<{ id: string; owner_id: string; team_id: string | null }>(
        person,
        'select id, owner_id, team_id from public.organizer_summaries order by id',
      );
      expect(visible).toEqual(mine.map((id) => ({ id, owner_id: person, team_id: null })));
      expect(await db.as(person, 'select * from public.organizer_teams')).toEqual([]);
      expect(await db.as(person, 'select * from public.organizer_team_members')).toEqual([]);
      expect(await db.refusal(person, 'select * from public.organizer_team_codes')).toMatch(PERMISSION_DENIED);
      // 只读到自己的：别人的汇总（分享的、私有的）一份也没有。
      for (const id of [...others, strangers]) expect(visible.map((r) => r.id)).not.toContain(id);

      const notOrganizer = refused('not_organizer');
      expect(await db.refusal(person, SQL.save, ['Title', summaryJson(), null])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.save, ['Title', summaryJson(), theirs.team])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.share, [mine[0], theirs.team])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.share, [mine[0], null])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.createTeam, ['Another team'])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.join, [theirs.code])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.teamCode, [theirs.team])).toBe(notOrganizer);
      expect(await db.refusal(person, SQL.outcomeMonths)).toBe(notOrganizer);
      // 别人的汇总删不了；自己的每一份都删得掉。
      for (const id of [...others, strangers]) expect(await db.refusal(person, SQL.deleteSummary, [id])).toBe(refused('not_found'));
      for (const id of mine) await one(db, person, SQL.deleteSummary, [id]);
      expect(await visibleSummaryIds(db, person)).toEqual([]);
      expect(await countRows(db, 'public.organizer_summaries', 'owner_id = $1', [person])).toBe(0);
      // 别人的都还在，队长读得到自己的和队友分享的。
      expect(await countRows(db, 'public.organizer_summaries', 'id = any ($1)', [[...others, strangers]])).toBe(4);
      expect(await visibleSummaryIds(db, lead)).toEqual([others[0], others[1], others[2]].sort());
    },
  );

  it('a demotion made while triggers were off (restore, replica job) is cleaned up by running organizer_0001 again; nothing else changes', async () => {
    const fresh = await createTestDb(WITH_CONNECT);
    try {
      const owner = await newOrganizer(fresh);
      const mate = await newOrganizer(fresh);
      const bystander = await newOrganizer(fresh);
      const { team, code } = await newTeam(fresh, owner, 'Restored team');
      await one(fresh, mate, SQL.join, [code]);
      const ownerShared = await saveSummary(fresh, owner, team, 'Owner shared');
      const mateShared = await saveSummary(fresh, mate, team, 'Mate shared');
      const other = await newTeam(fresh, bystander, 'Bystander team');
      await one(fresh, mate, SQL.join, [other.code]);
      const bystanderShared = await saveSummary(fresh, bystander, other.team, 'Bystander shared');
      const mateInOther = await saveSummary(fresh, mate, other.team, 'Mate in bystander team');

      // a3 第 3 段：触发器关着时降级，什么都没有清理。
      await fresh.exec(`
        set session_replication_role = replica;
        update public.accounts set roles = array['student'] where id = '${owner}';
        set session_replication_role = origin;
      `);
      expect(await countRows(fresh, 'public.organizer_teams', 'id = $1', [team])).toBe(1);
      expect(await fresh.as(mate, 'select id from public.organizer_summaries where id = $1', [ownerShared])).toEqual([{ id: ownerShared }]);
      const before = await organizerData(fresh);
      const schema = await organizerSchema(fresh);

      await fresh.exec(migrationSql(ORGANIZER_0001));

      // 团队、邀请码、成员关系都没了；队友的汇总回到私有；降级者自己的汇总也不分享了。
      expect(await countRows(fresh, 'public.organizer_teams', 'id = $1', [team])).toBe(0);
      expect(await countRows(fresh, 'public.organizer_team_codes', 'team_id = $1', [team])).toBe(0);
      expect(await countRows(fresh, 'public.organizer_team_members', 'team_id = $1 or account_id = $2', [team, owner])).toBe(0);
      expect(await fresh.admin('select team_id from public.organizer_summaries where id = $1', [mateShared])).toEqual([{ team_id: null }]);
      expect(await fresh.admin('select team_id from public.organizer_summaries where id = $1', [ownerShared])).toEqual([{ team_id: null }]);
      expect(await visibleSummaryIds(fresh, mate)).toEqual([mateShared, bystanderShared, mateInOther].sort());
      expect(await visibleSummaryIds(fresh, owner)).toEqual([ownerShared]);
      expect(await fresh.refusal(await newOrganizer(fresh), SQL.join, [code])).toBe(refused('not_found'));

      // 除此之外什么都没变：另一个团队、它的成员、邀请码、汇总、结果提交，和函数、表、规则本身。
      const after = await organizerData(fresh);
      const without = (rows: Record<string, unknown>[], drop: (r: Record<string, unknown>) => boolean) => rows.filter((r) => !drop(r));
      expect(after.teams).toEqual(without(before.teams, (r) => r.id === team));
      expect(after.codes).toEqual(without(before.codes, (r) => r.team_id === team));
      expect(after.members).toEqual(without(before.members, (r) => r.team_id === team));
      expect(after.summaries).toEqual(
        before.summaries.map((r) => ([ownerShared, mateShared].includes(r.id as string) ? { ...r, team_id: null } : r)),
      );
      expect(after.outcomes).toEqual(before.outcomes);
      expect(await organizerSchema(fresh)).toEqual(schema);

      // 再运行一次：不再有任何变化。
      await fresh.exec(migrationSql(ORGANIZER_0001));
      expect(await organizerData(fresh)).toEqual(after);
    } finally {
      await fresh.close();
    }
  });

  it('changes that keep the person an organizer, or that never made them one, change nothing', async () => {
    const owner = await newOrganizer(db);
    const mate = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, mate, SQL.join, [code]);
    const s = await saveSummary(db, mate, team);
    const before = await organizerData(db);
    for (const change of [
      `update public.accounts set roles = array['organizer', 'reviewer'] where id = $1`,
      `update public.accounts set roles = roles where id = $1`,
      `update public.accounts set age_band = '18_plus' where id = $1`,
    ]) {
      await db.admin(change, [mate]);
      await db.admin(change, [owner]);
    }
    // 从来不是主办方的人改角色：没有任何关系可删。
    const student = await db.newAccount('13_17', ['student']);
    await db.admin(`update public.accounts set roles = array['student', 'organizer'] where id = $1`, [student]);
    await db.admin(`update public.accounts set roles = array['student'] where id = $1`, [student]);
    expect(await organizerData(db)).toEqual(before);
    expect(await visibleSummaryIds(db, owner)).toContain(s);
  });
});

// ───────────────────────────── 团队 ─────────────────────────────

describe('teams', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
  });
  afterAll(async () => {
    await db.close();
  });

  it('create: trims the name, makes the caller the only owner, issues a code; returns the team id', async () => {
    const a = await newOrganizer(db);
    const team = await one<string>(db, a, SQL.createTeam, ['  River schools  ']);
    expect(await db.as(a, 'select name from public.organizer_teams')).toEqual([{ name: 'River schools' }]);
    expect(await db.as(a, 'select account_id, role from public.organizer_team_members')).toEqual([{ account_id: a, role: 'owner' }]);
    expect(await countRows(db, 'public.organizer_team_codes', 'team_id = $1', [team])).toBe(1);
    expect(await one(db, a, SQL.teamCode, [team])).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('create: the name must be 2–80 characters after trimming, with no control or invisible characters and 2 letters or digits (invalid_input)', async () => {
    const a = await newOrganizer(db);
    for (const name of [null, '', ' ', 'x', '  x  ', 'x'.repeat(81), '--', '\tSpring', 'Spring\nteam', 'Spring\u{A0}team', 'Spring\u{200B}', '\u{202E}Spring', '\u{1F600}\u{1F600}']) {
      expect(await db.refusal(a, SQL.createTeam, [name]), JSON.stringify(name)).toBe(refused('invalid_input'));
      expect(teamNameProblem(name), JSON.stringify(name)).not.toBeNull();
    }
    await one(db, a, SQL.createTeam, ['ab']);
    await one(db, a, SQL.createTeam, [` ${'y'.repeat(80)} `]);
    await one(db, a, SQL.createTeam, ['春季  team 2']);
    expect(await countRows(db, 'public.organizer_team_members', 'account_id = $1', [a])).toBe(3);
  });

  it('create and join: at most 5 teams per account, owned and joined together (limit_reached)', async () => {
    const a = await newOrganizer(db);
    const other = await newOrganizer(db);
    const { code } = await newTeam(db, other);
    await one(db, a, SQL.join, [code]);
    for (let i = 0; i < 4; i += 1) await one(db, a, SQL.createTeam, [`Team ${i}`]);
    expect(await db.refusal(a, SQL.createTeam, ['One too many'])).toBe(refused('limit_reached'));
    const { code: code2 } = await newTeam(db, await newOrganizer(db));
    expect(await db.refusal(a, SQL.join, [code2])).toBe(refused('limit_reached'));
    // 离开一个之后可以再加入或再建：上限是同时属于的团队数。
    const joined = await one<string>(db, other, 'select id as v from public.organizer_teams');
    await one(db, a, SQL.leave, [joined]);
    await one(db, a, SQL.join, [code2]);
    expect(await countRows(db, 'public.organizer_team_members', 'account_id = $1', [a])).toBe(5);
  });

  it('team code: owner only; a member gets not_owner; a non-member and a missing team get the same not_found', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    expect(await db.refusal(member, SQL.teamCode, [team])).toBe(refused('not_owner'));
    expect(await db.refusal(member, SQL.resetCode, [team])).toBe(refused('not_owner'));
    for (const id of [team, randomId(), null]) {
      expect(await db.refusal(stranger, SQL.teamCode, [id])).toBe(refused('not_found'));
      expect(await db.refusal(stranger, SQL.resetCode, [id])).toBe(refused('not_found'));
    }
    expect(await one(db, owner, SQL.teamCode, [team])).toBe(code);
  });

  it('reset code: returns a new code; the old one stops working at once and reveals nothing', async () => {
    const owner = await newOrganizer(db);
    const joiner = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    const fresh = await one<string>(db, owner, SQL.resetCode, [team]);
    expect(fresh).not.toBe(code);
    expect(await one(db, owner, SQL.teamCode, [team])).toBe(fresh);
    expect(await db.refusal(joiner, SQL.join, [code])).toBe(refused('not_found'));
    expect(await one(db, joiner, SQL.join, [fresh])).toBe(team);
  });

  it('join: a wrong or null code gets not_found and nothing else; joining returns the team id', async () => {
    const owner = await newOrganizer(db);
    const joiner = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    for (const wrong of [randomId(), null, team]) expect(await db.refusal(joiner, SQL.join, [wrong])).toBe(refused('not_found'));
    expect(await one(db, joiner, SQL.join, [code])).toBe(team);
    expect(await db.as(joiner, 'select role from public.organizer_team_members where account_id = $1', [joiner])).toEqual([{ role: 'member' }]);
    expect(await db.refusal(joiner, SQL.join, [code])).toBe(refused('already_member'));
    expect(await db.refusal(owner, SQL.join, [code])).toBe(refused('already_member'));
  });

  it('join: at most 20 members per team, the owner included (team_full)', async () => {
    const owner = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    for (let i = 0; i < 19; i += 1) await one(db, await newOrganizer(db), SQL.join, [code]);
    expect(await countRows(db, 'public.organizer_team_members', 'team_id = $1', [team])).toBe(20);
    const late = await newOrganizer(db);
    expect(await db.refusal(late, SQL.join, [code])).toBe(refused('team_full'));
    // 一个人离开之后又能加入（用离开时换的新码）。
    const someone = await one<string>(db, owner, `select account_id as v from public.organizer_team_members where role = 'member' and team_id = $1 limit 1`, [team]);
    await one(db, someone, SQL.leave, [team]);
    expect(await one(db, late, SQL.join, [await one<string>(db, owner, SQL.teamCode, [team])])).toBe(team);
  });

  it('teammates read the team name and member account ids, role and join time only; codes and accounts stay hidden', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner, 'Harbour district');
    await one(db, member, SQL.join, [code]);

    expect(await db.as(member, 'select id, name from public.organizer_teams')).toEqual([{ id: team, name: 'Harbour district' }]);
    const rows = await db.as(member, 'select * from public.organizer_team_members order by role desc');
    expect(rows.map((r) => Object.keys(r).sort())).toEqual([
      ['account_id', 'joined_at', 'role', 'team_id'],
      ['account_id', 'joined_at', 'role', 'team_id'],
    ]);
    expect(rows.map((r) => [r.account_id, r.role])).toEqual([
      [owner, 'owner'],
      [member, 'member'],
    ]);
    expect(await db.as(member, 'select * from public.accounts where id = $1', [owner])).toEqual([]);
    expect(await db.refusal(member, 'select * from public.organizer_team_codes')).toMatch(PERMISSION_DENIED);
    expect(await db.as(stranger, 'select * from public.organizer_teams')).toEqual([]);
    expect(await db.as(stranger, 'select * from public.organizer_team_members')).toEqual([]);
  });

  it('leave: not_member for a stranger or a missing team; the owner cannot leave', async () => {
    const owner = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const { team } = await newTeam(db, owner);
    for (const id of [team, randomId(), null]) expect(await db.refusal(stranger, SQL.leave, [id])).toBe(refused('not_member'));
    expect(await db.refusal(owner, SQL.leave, [team])).toBe(refused('owner_cannot_leave'));
    expect(await countRows(db, 'public.organizer_team_members', 'team_id = $1', [team])).toBe(1);
  });

  it('leave: the leaver stops reading the team at once; what they shared is unshared at once and stays unshared after re-joining', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    const ownerSummary = await saveSummary(db, owner, team);
    const memberSummary = await saveSummary(db, member, team);
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerSummary, memberSummary].sort());

    await one(db, member, SQL.leave, [team]);
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerSummary]);
    expect(await visibleSummaryIds(db, member)).toEqual([memberSummary]);
    expect(await db.as(member, 'select * from public.organizer_teams')).toEqual([]);
    expect(await db.as(member, 'select team_id from public.organizer_summaries')).toEqual([{ team_id: null }]);

    // 离开时邀请码自动换了：离开的人不能用旧码再加入；拿到新码才能回来。
    expect(await db.refusal(member, SQL.join, [code])).toBe(refused('not_found'));
    const newCode = await one<string>(db, owner, SQL.teamCode, [team]);
    expect(newCode).not.toBe(code);
    await one(db, member, SQL.join, [newCode]);
    expect(await visibleSummaryIds(db, owner)).toEqual([ownerSummary]);
    expect(await visibleSummaryIds(db, member)).toEqual([ownerSummary, memberSummary].sort());
    await one(db, member, SQL.leave, [team]);
    expect(await db.refusal(member, SQL.join, [newCode])).toBe(refused('not_found'));
  });

  it('remove: owner only (not_owner / not_found), never the owner (owner_cannot_leave), only a member (not_member)', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    expect(await db.refusal(member, SQL.remove, [team, owner])).toBe(refused('not_owner'));
    for (const id of [team, randomId(), null]) expect(await db.refusal(stranger, SQL.remove, [id, member])).toBe(refused('not_found'));
    expect(await db.refusal(owner, SQL.remove, [team, owner])).toBe(refused('owner_cannot_leave'));
    for (const target of [stranger, randomId(), null]) expect(await db.refusal(owner, SQL.remove, [team, target])).toBe(refused('not_member'));
    expect(await countRows(db, 'public.organizer_team_members', 'team_id = $1', [team])).toBe(2);
    expect(await one(db, owner, SQL.teamCode, [team])).toBe(code);
  });

  it('remove: access stops at once, the removed member’s summaries leave the team, and the code changes', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const other = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    await one(db, other, SQL.join, [code]);
    const ownerSummary = await saveSummary(db, owner, team);
    const memberSummary = await saveSummary(db, member, team);
    expect(await visibleSummaryIds(db, other)).toEqual([ownerSummary, memberSummary].sort());

    await one(db, owner, SQL.remove, [team, member]);
    expect(await visibleSummaryIds(db, member)).toEqual([memberSummary]);
    expect(await visibleSummaryIds(db, other)).toEqual([ownerSummary]);
    expect(await db.as(member, 'select * from public.organizer_teams')).toEqual([]);
    const fresh = await one<string>(db, owner, SQL.teamCode, [team]);
    expect(fresh).not.toBe(code);
    expect(await db.refusal(member, SQL.join, [code])).toBe(refused('not_found'));
    // 拥有者把新码给谁，谁才能加入。
    expect(await one(db, member, SQL.join, [fresh])).toBe(team);
    expect(await visibleSummaryIds(db, other)).toEqual([ownerSummary]);
  });

  it('delete team: owner only; members and code go; shared summaries return to their owners unshared', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    const ownerSummary = await saveSummary(db, owner, team);
    const memberSummary = await saveSummary(db, member, team);

    expect(await db.refusal(member, SQL.deleteTeam, [team])).toBe(refused('not_owner'));
    for (const id of [team, randomId(), null]) expect(await db.refusal(stranger, SQL.deleteTeam, [id])).toBe(refused('not_found'));
    await one(db, owner, SQL.deleteTeam, [team]);

    expect(await countRows(db, 'public.organizer_teams', 'id = $1', [team])).toBe(0);
    expect(await countRows(db, 'public.organizer_team_members', 'team_id = $1', [team])).toBe(0);
    expect(await countRows(db, 'public.organizer_team_codes', 'team_id = $1', [team])).toBe(0);
    expect(await db.as(owner, 'select id, team_id from public.organizer_summaries')).toEqual([{ id: ownerSummary, team_id: null }]);
    expect(await db.as(member, 'select id, team_id from public.organizer_summaries')).toEqual([{ id: memberSummary, team_id: null }]);
    expect(await db.refusal(member, SQL.join, [code])).toBe(refused('not_found'));
    expect(await db.refusal(owner, SQL.deleteTeam, [team])).toBe(refused('not_found'));
  });

  it("deleting the owner's account deletes the team; deleting a member's account removes the membership and their summaries", async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const leaver = await newOrganizer(db);
    const { team, code } = await newTeam(db, owner);
    await one(db, member, SQL.join, [code]);
    await one(db, leaver, SQL.join, [code]);
    const memberSummary = await saveSummary(db, member, team);
    await saveSummary(db, leaver, team);

    await db.as(leaver, 'select public.delete_my_account()');
    expect(await countRows(db, 'public.organizer_team_members', 'account_id = $1', [leaver])).toBe(0);
    expect(await countRows(db, 'public.organizer_summaries', 'owner_id = $1', [leaver])).toBe(0);
    expect(await visibleSummaryIds(db, owner)).toEqual([memberSummary]);

    await db.as(owner, 'select public.delete_my_account()');
    expect(await countRows(db, 'public.organizer_teams', 'id = $1', [team])).toBe(0);
    expect(await countRows(db, 'public.organizer_team_members', 'team_id = $1', [team])).toBe(0);
    expect(await countRows(db, 'public.organizer_team_codes', 'team_id = $1', [team])).toBe(0);
    expect(await db.as(member, 'select id, team_id from public.organizer_summaries')).toEqual([{ id: memberSummary, team_id: null }]);
  });
});

// ───────────────────────────── 云端汇总 ─────────────────────────────

describe('summaries', () => {
  let db: TestDb;
  let organizer: string;
  beforeAll(async () => {
    db = await createTestDb(WITHOUT_CONNECT);
    organizer = await newOrganizer(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('save: stores exactly the summary with a trimmed title; the database sets created_at; returns the id', async () => {
    const id = await one<string>(db, organizer, SQL.save, ['  Fall cohort  ', summaryJson(), null]);
    const [row] = await db.as(organizer, `select ${SUMMARY_COLUMNS} from public.organizer_summaries where id = $1`, [id]);
    expect(Object.keys(row).sort()).toEqual(['created_at', 'id', 'owner_id', 'summary', 'team_id']);
    expect(row).toMatchObject({ id, owner_id: organizer, team_id: null, summary: cloudSummary() });
    expect(row.created_at).toBeInstanceOf(Date);
    // The owner reads the trimmed title through the function only.
    expect(await db.as(organizer, 'select id, title from public.organizer_my_summary_titles()')).toEqual([{ id, title: 'Fall cohort' }]);
    expect(await db.admin('select title from public.organizer_summaries where id = $1', [id])).toEqual([{ title: 'Fall cohort' }]);
  });

  it('(iv) a teammate cannot read the owner’s title: not from the table, not through the function; they see only the fixed fields', async () => {
    const owner = await newOrganizer(db);
    const mate = await newOrganizer(db);
    const team = await one<string>(db, owner, SQL.createTeam, ['Harbour team']);
    await one(db, mate, SQL.join, [await one<string>(db, owner, SQL.teamCode, [team])]);
    const id = await one<string>(db, owner, SQL.save, ['Ana Lee and friends', summaryJson(31), team]);
    // The teammate sees the shared summary…
    expect(await db.as(mate, 'select id from public.organizer_summaries where id = $1', [id])).toEqual([{ id }]);
    // …but not its title, in any way the client can ask.
    for (const sql of [
      'select title from public.organizer_summaries',
      'select * from public.organizer_summaries',
      'select id, title from public.organizer_summaries where id = $1',
      `select count(*) from public.organizer_summaries where title like 'Ana%'`,
      'select s.id from public.organizer_summaries s order by s.title',
    ]) {
      const params = sql.includes('$1') ? [id] : [];
      expect(await db.refusal(mate, sql, params), sql).toMatch(PERMISSION_DENIED);
    }
    expect(await db.as(mate, 'select id, title from public.organizer_my_summary_titles()')).toEqual([]);
    // What the page uses for the label: the evaluation date and the list size from the summary itself.
    expect(
      await db.as(mate, `select summary->>'evaluation_date' as d, summary->'list'->'students' as n from public.organizer_summaries where id = $1`, [id]),
    ).toEqual([{ d: '2026-11-30', n: 31 }]);
    // The owner still reads it.
    expect(await db.as(owner, 'select id, title from public.organizer_my_summary_titles()')).toEqual([{ id, title: 'Ana Lee and friends' }]);
  });

  it('save: the title must be 1–80 characters after trimming, with no control or invisible characters and 2 letters or digits (invalid_input, checked before the summary)', async () => {
    for (const title of [null, '', '   ', 'x', 'x'.repeat(81), '!!', 'Fall\tcohort', 'Fall\u{2028}cohort', '\u{FEFF}Fall', 'Fall\u{3000}']) {
      expect(await db.refusal(organizer, SQL.save, [title, summaryJson(), null]), JSON.stringify(title)).toBe(refused('invalid_input'));
      expect(await db.refusal(organizer, SQL.save, [title, '{}', null]), JSON.stringify(title)).toBe(refused('invalid_input'));
      expect(titleProblem(title), JSON.stringify(title)).not.toBeNull();
    }
    await one(db, organizer, SQL.save, ['xy', summaryJson(), null]);
    await one(db, organizer, SQL.save, [` ${'t'.repeat(80)} `, summaryJson(), null]);
  });

  /** 只有合法的汇总能存。每一项同时和 TypeScript 的 summaryProblem 比对（数据库再查一遍同样的形状）。 */
  const guardCases: [string, Json, 'not_summary' | 'list_too_small'][] = [
    ['student rows instead of a summary', [{ name: 'Ana Lee', school: 'North High', grade: 11 }], 'not_summary'],
    ['student rows under an extra top-level key', changedSummary((s) => (s.students = [{ name: 'Ana Lee', note: 'needs a laptop' }])), 'not_summary'],
    ['a student name as a cell key', changedSummary((s) => (s.cells[0].key = 'student.ana_lee')), 'not_summary'],
    ['a note added to a cell', changedSummary((s) => Object.assign(s.cells[0], { note: 'Ana Lee' })), 'not_summary'],
    ['names added to the list', changedSummary((s) => (s.list.names = ['Ana Lee'])), 'not_summary'],
    ['an exact small count {kind:range, low:3, high:3}', changedSummary((s) => (s.cells[0].band = { kind: 'range', low: 3, high: 3 })), 'not_summary'],
    ['an exact count {kind:exact, n:4}', changedSummary((s) => (s.cells[0].band = { kind: 'exact', n: 4 })), 'not_summary'],
    ['a range not starting on a multiple of 10', changedSummary((s) => (s.cells[0].band = { kind: 'range', low: 15, high: 24 })), 'not_summary'],
    ['a range wider than one band', changedSummary((s) => (s.cells[0].band = { kind: 'range', low: 10, high: 29 })), 'not_summary'],
    ['a range below 10', changedSummary((s) => (s.cells[0].band = { kind: 'range', low: 0, high: 9 })), 'not_summary'],
    ['a range above 10,000,000', changedSummary((s) => (s.cells[0].band = { kind: 'range', low: 10000010, high: 10000019 })), 'not_summary'],
    ['a range with strings for numbers', changedSummary((s) => (s.cells[0].band = { kind: 'range', low: '10', high: '19' })), 'not_summary'],
    ['fewer_than with another limit', changedSummary((s) => (s.cells[0].band = { kind: 'fewer_than', limit: 5 })), 'not_summary'],
    ['an extra key in a band', changedSummary((s) => (s.cells[0].band = { kind: 'zero', n: 0 })), 'not_summary'],
    ['a band written as a string', changedSummary((s) => (s.cells[0].band = 'zero')), 'not_summary'],
    ['a band written as a number in a string', changedSummary((s) => (s.cells[0].band = '3')), 'not_summary'],
    ['a band written as a number', changedSummary((s) => (s.cells[0].band = 3)), 'not_summary'],
    ['an unknown cell key', changedSummary((s) => (s.cells[0].key = 'summary.reachable_later')), 'not_summary'],
    ['a repeated cell key', changedSummary((s) => (s.cells[1].key = s.cells[0].key)), 'not_summary'],
    ['a missing cell', changedSummary((s) => s.cells.pop()), 'not_summary'],
    ['an extra cell', changedSummary((s) => s.cells.push({ key: 'summary.reachable_now', band: { kind: 'zero' } })), 'not_summary'],
    ['a cell that is a string', changedSummary((s) => (s.cells[0] = 'summary.reachable_now' as never)), 'not_summary'],
    ['cells as an object', changedSummary((s) => ((s as { cells: Json }).cells = {})), 'not_summary'],
    ['schema_version 2', changedSummary((s) => (s.schema_version = 2)), 'not_summary'],
    ['another kind', changedSummary((s) => (s.kind = 'student_list')), 'not_summary'],
    ['band_width 5', changedSummary((s) => (s.band_width = 5)), 'not_summary'],
    ['an evaluation date that does not exist', changedSummary((s) => (s.evaluation_date = '2026-02-29')), 'not_summary'],
    ['an evaluation date with month 13', changedSummary((s) => (s.evaluation_date = '2026-13-01')), 'not_summary'],
    ['an evaluation date with spaces', changedSummary((s) => (s.evaluation_date = ' 2026-01-01')), 'not_summary'],
    ['an evaluation date with a time', changedSummary((s) => (s.evaluation_date = '2026-01-01T00:00:00Z')), 'not_summary'],
    ['a missing list size', changedSummary((s) => delete s.list.pairs), 'not_summary'],
    ['a list size written as a string', changedSummary((s) => (s.list.students = '25')), 'not_summary'],
    ['a list size that is not an integer', changedSummary((s) => (s.list.students = 10.5)), 'not_summary'],
    ['a negative list size', changedSummary((s) => (s.list.opportunities = -1)), 'not_summary'],
    ['pairs one more than students × opportunities', changedSummary((s) => (s.list.pairs = 25 * 12 + 1)), 'not_summary'],
    ['pairs one less than students × opportunities', changedSummary((s) => (s.list.pairs = 25 * 12 - 1)), 'not_summary'],
    ['pairs = 0 with students and opportunities', changedSummary((s) => (s.list.pairs = 0)), 'not_summary'],
    ['students above 10,000', changedSummary((s) => (s.list = { students: 10001, opportunities: 1, pairs: 10001 })), 'not_summary'],
    ['opportunities above 1,000', changedSummary((s) => (s.list = { students: 10, opportunities: 1001, pairs: 10010 })), 'not_summary'],
    ['a list size above the 8 digits', changedSummary((s) => (s.list = { students: 100000000, opportunities: 0, pairs: 0 })), 'not_summary'],
    ['larger than 32,768 bytes (padding in an extra key)', changedSummary((s) => (s.padding = 'x'.repeat(32768))), 'not_summary'],
    ['a missing top-level key', changedSummary((s) => delete s.band_width), 'not_summary'],
    ['JSON null', null, 'not_summary'],
    ['a string', 'imported_barrier_summary', 'not_summary'],
    ['a number', 25, 'not_summary'],
    ['an empty object', {}, 'not_summary'],
    ['a list of 9 students', changedSummary((s) => (s.list = { students: 9, opportunities: 12, pairs: 108 })), 'list_too_small'],
    ['a list of 0 students', changedSummary((s) => (s.list = { students: 0, opportunities: 12, pairs: 0 })), 'list_too_small'],
    [
      '9 students and a bad band: the shape is checked first',
      changedSummary((s) => {
        s.list = { students: 9, opportunities: 12, pairs: 108 };
        s.cells[0].band = { kind: 'exact', n: 4 };
      }),
      'not_summary',
    ],
  ];

  it.each(guardCases)('guard refuses %s', async (_label, summary, code) => {
    expect(summaryProblem(summary)).toBe(code);
    const before = await countRows(db, 'public.organizer_summaries');
    expect(await db.refusal(organizer, SQL.save, ['Title', JSON.stringify(summary), null])).toBe(refused(code));
    expect(await countRows(db, 'public.organizer_summaries')).toBe(before);
  });

  /** 把一份合法汇总的 JSON 文字里的一处写法换掉（JSON.stringify 写不出这些写法，只有直接发请求的人能）。 */
  const respelled = (from: string, to: string) => {
    const text = summaryJson();
    expect(text).toContain(from);
    return text.replace(from, to);
  };

  it('guard: SQL null, and numbers written with a decimal point or padded with zeros, are refused (the client never sends them)', async () => {
    expect(await db.refusal(organizer, SQL.save, ['Title', null, null])).toBe(refused('not_summary'));
    const zeros = (n: number) => '0'.repeat(n);
    const payloads = [
      respelled('"students":25', '"students":25.0'),
      respelled('"schema_version":1', '"schema_version":1.0'),
      respelled('"band_width":10', '"band_width":10.0'),
      respelled('"band_width":10', `"band_width":10.${zeros(16383)}`),
      respelled('"limit":10', '"limit":10.0'),
      respelled('"limit":10', `"limit":10.${zeros(100)}`),
      respelled('"low":120,"high":129', '"low":120.0,"high":129'),
      respelled('"low":120,"high":129', `"low":120,"high":129.${zeros(16383)}`),
    ];
    for (const p of payloads) {
      // 两边都会把这种写法当成合法的数字读出来（jsonb 的 = 也认为它们相等）；数据库按文字比，所以拒绝。
      expect(summaryProblem(JSON.parse(p))).toBeNull();
      expect(await db.refusal(organizer, SQL.save, ['Title', p, null]), p.slice(0, 80)).toBe(refused('not_summary'));
    }
    // 小数点后 16384 位已经超出 numeric 能读的范围：jsonb 读不进来，函数根本没运行（一般错误，同样没存下）。
    expect(await db.refusal(organizer, SQL.save, ['Title', respelled('"band_width":10', `"band_width":10.${zeros(16384)}`), null])).toMatch(/overflows numeric/);
    expect(await db.admin(`select '10.0'::jsonb = '10'::jsonb as same`)).toEqual([{ same: true }]);
  });

  it('guard: the text of every stored number is its canonical digits (an exponent the parser folds away is fine)', async () => {
    const folded = [
      respelled('"band_width":10', '"band_width":1e1'),
      respelled('"schema_version":1', '"schema_version":1E0'),
      respelled('"limit":10', '"limit":1.0e1'),
      respelled('"students":25', '"students":2.5e1'),
    ];
    for (const p of folded) {
      const id = await one<string>(db, organizer, SQL.save, ['Folded', p, null]);
      const [row] = await db.admin<{ text: string }>('select summary::text as text from public.organizer_summaries where id = $1', [id]);
      expect(row.text).toBe((await db.admin<{ t: string }>('select $1::jsonb::text as t', [summaryJson()]))[0].t);
    }
    // 存下来的每个数字（任何一份）都是规范的写法：没有小数点、没有指数、没有前导 0。
    const numbers = await db.admin<{ n: string }>(
      `select distinct v #>> '{}' as n
       from public.organizer_summaries s, jsonb_path_query(s.summary, 'strict $.**') as v
       where jsonb_typeof(v) = 'number'`,
    );
    expect(numbers.length).toBeGreaterThan(5);
    for (const { n } of numbers) expect(n).toMatch(/^(0|[1-9][0-9]*)$/);
  });

  it('guard accepts the edges: exactly 10 students, 29 February of a leap year, the largest list, a range at 10,000,000, every key in any order', async () => {
    const edges = [
      cloudSummary(10),
      changedSummary((s) => (s.evaluation_date = '2024-02-29')),
      changedSummary((s) => (s.evaluation_date = '2000-02-29')),
      changedSummary((s) => s.cells.reverse()),
      changedSummary((s) => (s.list = { ...ORGANIZER_LIST_MAX })),
      changedSummary((s) => (s.list = { students: 10, opportunities: 0, pairs: 0 })),
      changedSummary((s) => (s.cells[0].band = { kind: 'range', low: 10000000, high: 10000009 })),
    ];
    for (const s of edges) {
      expect(summaryProblem(s)).toBeNull();
      await one(db, organizer, SQL.save, ['Edge', JSON.stringify(s), null]);
    }
    expect(summaryProblem(changedSummary((s) => (s.evaluation_date = '1900-02-29')))).toBe('not_summary');
    expect(await db.refusal(organizer, SQL.save, ['Edge', JSON.stringify(changedSummary((s) => (s.evaluation_date = '1900-02-29'))), null])).toBe(
      refused('not_summary'),
    );
  });

  it('guard also applies to direct inserts with the server key; created_at is set by the database', async () => {
    const insert = `insert into public.organizer_summaries (owner_id, title, summary, created_at) values ($1, 'Direct', $2::jsonb, '2000-01-01') returning id, created_at`;
    await expect(db.admin(insert, [organizer, JSON.stringify(changedSummary((s) => (s.cells[0].band = { kind: 'exact', n: 4 })))])).rejects.toThrow(
      refused('not_summary'),
    );
    await expect(db.admin(insert, [organizer, JSON.stringify(cloudSummary(9))])).rejects.toThrow(refused('list_too_small'));
    const [row] = await db.admin<{ id: string; created_at: Date }>(insert, [organizer, summaryJson()]);
    expect(row.created_at.getUTCFullYear()).not.toBe(2000);
  });

  it('a stored summary never changes: an update may change team_id and nothing else, whoever writes (invalid_input)', async () => {
    const team = await one<string>(db, organizer, SQL.createTeam, ['Update rules']);
    const id = await saveSummary(db, organizer);
    const before = await db.admin('select * from public.organizer_summaries where id = $1', [id]);
    const other = await newOrganizer(db);
    for (const set of [
      `summary = summary || '{"rows": []}'::jsonb`,
      `summary = jsonb_set(summary, '{band_width}', '10.0'::jsonb)`,
      `summary = jsonb_set(summary, '{list,students}', '26'::jsonb)`,
      `title = 'Renamed'`,
      `title = title || ' '`,
      `owner_id = '${other}'`,
      `created_at = '2000-01-01'`,
      `created_at = created_at + interval '1 microsecond'`,
      `id = gen_random_uuid()`,
    ]) {
      await expect(db.admin(`update public.organizer_summaries set ${set} where id = $1`, [id]), set).rejects.toThrow(refused('invalid_input'));
    }
    expect(await db.admin('select * from public.organizer_summaries where id = $1', [id])).toEqual(before);
    // 只改 team_id（以及原样写回其他列）可以。
    await db.admin(`update public.organizer_summaries set team_id = $2, summary = summary, title = title where id = $1`, [id, team]);
    await db.admin('update public.organizer_summaries set team_id = null where id = $1', [id]);
    expect(await db.admin('select * from public.organizer_summaries where id = $1', [id])).toEqual(before);
  });

  it('a stricter guard installed later does not stop unshare, leave, demotion, remove, delete team or account deletion for rows saved before it', async () => {
    const fresh = await createTestDb(WITHOUT_CONNECT);
    try {
      const owner = await newOrganizer(fresh);
      const [m1, m2, m3, m4] = [await newOrganizer(fresh), await newOrganizer(fresh), await newOrganizer(fresh), await newOrganizer(fresh)];
      const { team, code } = await newTeam(fresh, owner);
      for (const m of [m1, m2, m3, m4]) await one(fresh, m, SQL.join, [code]);
      const s1 = await saveSummary(fresh, m1, team);
      const s2 = await saveSummary(fresh, m2, team);
      const s3 = await saveSummary(fresh, m3, team);
      const s5 = await saveSummary(fresh, m4, team);
      const own = await saveSummary(fresh, owner, team);
      const second = await newTeam(fresh, m3, 'Second team');
      await one(fresh, owner, SQL.join, [second.code]);
      const s4 = await saveSummary(fresh, m3, second.team);
      const ownSecond = await saveSummary(fresh, owner, second.team);

      // 「以后的迁移」：检查多要求一个键，存下来的行都不再通过它。
      const file = migrationSql(ORGANIZER_0001).replace(/\r\n/g, '\n');
      const start = file.indexOf('create or replace function public.organizer_summary_guard');
      const stricter = file
        .slice(start, file.indexOf('$$;', file.indexOf('as $$', start)) + 3)
        .replace("'team_requirement.unclear.pairs'\n", "'team_requirement.unclear.pairs',\n    'zz_future.new_key'\n");
      expect(stricter).toContain('zz_future.new_key');
      await fresh.exec(stricter);
      expect(await fresh.refusal(m1, SQL.save, ['New', summaryJson(), null])).toBe(refused('not_summary'));

      await one(fresh, m1, SQL.share, [s1, null]);
      await one(fresh, m2, SQL.leave, [team]);
      await fresh.admin(`update public.accounts set roles = array['student'] where id = $1`, [m4]);
      await one(fresh, owner, SQL.remove, [team, m3]);
      await one(fresh, owner, SQL.deleteTeam, [team]);
      expect(await fresh.admin('select id, team_id from public.organizer_summaries where team_id is not null order by id')).toEqual(
        [s4, ownSecond].sort().map((id) => ({ id, team_id: second.team })),
      );
      // m3 删除账号：他的汇总删除；他拥有的第二个团队删除，拥有者分享进去的那份回到拥有者手里。
      await fresh.as(m3, 'select public.delete_my_account()');
      expect(await countRows(fresh, 'public.organizer_summaries', 'id = any ($1)', [[s3, s4]])).toBe(0);
      expect(await fresh.admin('select id, team_id from public.organizer_summaries order by id')).toEqual(
        [s1, s2, s5, own, ownSecond].sort().map((id) => ({ id, team_id: null })),
      );
      await fresh.as(owner, 'select public.delete_my_account()');
      expect(await countRows(fresh, 'public.organizer_summaries', 'owner_id = $1', [owner])).toBe(0);
      expect(await countRows(fresh, 'public.organizer_summaries')).toBe(3);
    } finally {
      await fresh.close();
    }
  });

  it('clients cannot write any organizer table directly', async () => {
    const id = await saveSummary(db, organizer);
    const team = await one<string>(db, organizer, SQL.createTeam, ['Direct writes']);
    const writes = [
      [`insert into public.organizer_summaries (owner_id, title, summary) values ($1, 'x', '{}')`, [organizer]],
      [`update public.organizer_summaries set title = 'x' where id = $1`, [id]],
      [`delete from public.organizer_summaries where id = $1`, [id]],
      [`insert into public.organizer_teams (name) values ('x')`, []],
      [`update public.organizer_teams set name = 'xx' where id = $1`, [team]],
      [`delete from public.organizer_teams where id = $1`, [team]],
      [`insert into public.organizer_team_members (team_id, account_id, role) values ($1, $2, 'member')`, [team, organizer]],
      [`update public.organizer_team_members set role = 'member' where team_id = $1`, [team]],
      [`delete from public.organizer_team_members where team_id = $1`, [team]],
      [`insert into public.organizer_team_codes (team_id) values ($1)`, [team]],
      [`update public.organizer_team_codes set code = gen_random_uuid() where team_id = $1`, [team]],
    ] as const;
    for (const [sql, params] of writes) expect(await db.refusal(organizer, sql, [...params]), sql).toMatch(PERMISSION_DENIED);
    expect(await countRows(db, 'public.organizer_summaries', 'id = $1', [id])).toBe(1);
  });

  it('save: at most 50 summaries per account (limit_reached); deleting one frees a place', async () => {
    const a = await newOrganizer(db);
    const ids: string[] = [];
    for (let i = 0; i < 50; i += 1) ids.push(await saveSummary(db, a, null, `Summary ${i}`));
    expect(await db.refusal(a, SQL.save, ['One too many', summaryJson(), null])).toBe(refused('limit_reached'));
    // 上限之前先查团队成员资格和汇总本身。
    expect(await db.refusal(a, SQL.save, ['One too many', '{}', null])).toBe(refused('not_summary'));
    await one(db, a, SQL.deleteSummary, [ids[0]]);
    await saveSummary(db, a, null, 'Fits again');
    expect(await countRows(db, 'public.organizer_summaries', 'owner_id = $1', [a])).toBe(50);
  });

  it('save into a team: only a member may (not_member, also for a missing team); teammates read it at once', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const team = await one<string>(db, owner, SQL.createTeam, ['Valley group']);
    await one(db, member, SQL.join, [await one<string>(db, owner, SQL.teamCode, [team])]);
    for (const id of [team, randomId()]) expect(await db.refusal(stranger, SQL.save, ['Title', summaryJson(), id])).toBe(refused('not_member'));
    const id = await saveSummary(db, member, team);
    expect(await visibleSummaryIds(db, owner)).toEqual([id]);
    expect(await visibleSummaryIds(db, stranger)).toEqual([]);
  });

  it('share and unshare: own summaries only (not_found), member teams only (not_member); access follows at once', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const stranger = await newOrganizer(db);
    const team = await one<string>(db, owner, SQL.createTeam, ['Coast group']);
    const strangerTeam = await one<string>(db, stranger, SQL.createTeam, ['Elsewhere']);
    await one(db, member, SQL.join, [await one<string>(db, owner, SQL.teamCode, [team])]);
    const mine = await saveSummary(db, owner);
    const privateOne = await saveSummary(db, owner);

    expect(await visibleSummaryIds(db, member)).toEqual([]);
    await one(db, owner, SQL.share, [mine, team]);
    expect(await visibleSummaryIds(db, member)).toEqual([mine]);
    // 队友不能转分享、取消分享或删除别人的汇总；不存在的汇总也一样是 not_found。
    for (const id of [mine, randomId(), null]) {
      expect(await db.refusal(member, SQL.share, [id, null])).toBe(refused('not_found'));
      expect(await db.refusal(member, SQL.deleteSummary, [id])).toBe(refused('not_found'));
    }
    expect(await db.refusal(stranger, SQL.share, [mine, strangerTeam])).toBe(refused('not_found'));
    for (const id of [strangerTeam, randomId()]) expect(await db.refusal(owner, SQL.share, [mine, id])).toBe(refused('not_member'));

    await one(db, owner, SQL.share, [mine, null]);
    expect(await visibleSummaryIds(db, member)).toEqual([]);
    expect(await visibleSummaryIds(db, owner)).toEqual([mine, privateOne].sort());
    expect(await visibleSummaryIds(db, stranger)).toEqual([]);
  });

  it('delete summary: own only, with the same not_found for someone else’s and a missing id', async () => {
    const owner = await newOrganizer(db);
    const other = await newOrganizer(db);
    const id = await saveSummary(db, owner);
    for (const target of [id, randomId(), null]) expect(await db.refusal(other, SQL.deleteSummary, [target])).toBe(refused('not_found'));
    await one(db, owner, SQL.deleteSummary, [id]);
    expect(await countRows(db, 'public.organizer_summaries', 'id = $1', [id])).toBe(0);
    expect(await db.refusal(owner, SQL.deleteSummary, [id])).toBe(refused('not_found'));
  });

  it('the team read policy also requires the owner to still be a member (a membership removed with the server key)', async () => {
    const owner = await newOrganizer(db);
    const member = await newOrganizer(db);
    const team = await one<string>(db, owner, SQL.createTeam, ['Policy check']);
    await one(db, member, SQL.join, [await one<string>(db, owner, SQL.teamCode, [team])]);
    const id = await saveSummary(db, member, team);
    expect(await visibleSummaryIds(db, owner)).toEqual([id]);
    await db.admin('delete from public.organizer_team_members where team_id = $1 and account_id = $2', [team, member]);
    expect(await db.admin('select team_id from public.organizer_summaries where id = $1', [id])).toEqual([{ team_id: team }]);
    expect(await visibleSummaryIds(db, owner)).toEqual([]);
  });
});

// ───────────────────────────── 大小 ─────────────────────────────

describe('size: summarySize measures what the database measures, and no valid summary comes near the cap', () => {
  let db: TestDb;
  let organizer: string;
  beforeAll(async () => {
    db = await createTestDb(WITHOUT_CONNECT);
    organizer = await newOrganizer(db);
  });
  afterAll(async () => {
    await db.close();
  });

  const dbSize = async (v: unknown) => (await db.admin<{ n: number }>('select octet_length($1::jsonb::text) as n', [JSON.stringify(v)]))[0].n;

  /** 名单和每个格子都取最大值，经过 barrierSummaryFromCloud → buildCloudSummary 建出来的汇总。 */
  function largestBuilt() {
    const top = ORGANIZER_LIST_MAX.pairs;
    const largest = {
      ...cloudSummary(),
      evaluation_date: '2028-12-31',
      list: { ...ORGANIZER_LIST_MAX },
      cells: ORGANIZER_SUMMARY_KEYS.map((key) => ({ key, band: { kind: 'range', low: top, high: top + 9 } })),
    } as unknown as OrganizerCloudSummary;
    const built = buildCloudSummary(barrierSummaryFromCloud(largest)!, largest.evaluation_date);
    expect(built).toEqual(largest);
    return built!;
  }

  it('summarySize equals octet_length(summary::text) for real, largest and odd values', async () => {
    const values: unknown[] = [
      cloudSummary(),
      cloudSummary(10),
      largestBuilt(),
      { pad: 'x'.repeat(32757) },
      { pad: 'x'.repeat(32758) },
      { a: [1, 2, { b: 'é', c: '春' }], d: null, e: true },
      { emoji: '\u{1F600}', nested: [[], {}] },
    ];
    for (const v of values) expect(await dbSize(v), JSON.stringify(v).slice(0, 60)).toBe(summarySize(v));
    expect(summarySize({ pad: 'x'.repeat(32757) })).toBe(ORGANIZER_SUMMARY_MAX_SIZE);
  });

  it('the largest valid summary buildCloudSummary can produce is stored, and it is under half the cap', async () => {
    const built = largestBuilt();
    expect(summaryProblem(built)).toBeNull();
    const id = await one<string>(db, organizer, SQL.save, ['Largest', JSON.stringify(built), null]);
    const [row] = await db.admin<{ n: number }>('select octet_length(summary::text) as n from public.organizer_summaries where id = $1', [id]);
    expect(row.n).toBe(summarySize(built));
    expect(row.n).toBeLessThan(ORGANIZER_SUMMARY_MAX_SIZE / 2);
  });

  it('a payload above the cap is refused before anything else is looked at', async () => {
    const huge = { ...cloudSummary(), padding: 'x'.repeat(ORGANIZER_SUMMARY_MAX_SIZE) };
    expect(summaryProblem(huge)).toBe('not_summary');
    expect(await db.refusal(organizer, SQL.save, ['Huge', JSON.stringify(huge), null])).toBe(refused('not_summary'));
    // 不是对象也一样：先看大小。
    expect(await db.refusal(organizer, SQL.save, ['Huge', JSON.stringify('x'.repeat(ORGANIZER_SUMMARY_MAX_SIZE)), null])).toBe(refused('not_summary'));
  });
});

// ───────────────────────────── 名称和标题 ─────────────────────────────

describe('names and titles: organizer_text_problem gives exactly what titleProblem / teamNameProblem give', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb(WITHOUT_CONNECT);
  });
  afterAll(async () => {
    await db.close();
  });

  /** 每个范围两端和两端外侧的码点（不含代理项和 U+0000：Postgres 的文字放不下）。 */
  function boundaryCodePoints(): number[] {
    const cps = new Set<number>();
    for (const [a, b] of [...TEXT_FORBIDDEN_RANGES, ...TEXT_COMBINING_RANGES, ...TEXT_LETTER_RANGES]) {
      for (const cp of [a - 1, a, a + 1, b - 1, b, b + 1]) cps.add(cp);
    }
    for (const cp of [0x20, 0x41, 0x7a, 0xbf, 0xd7, 0xf7, 0x2bff, 0x2c00, 0xd7ff, 0xe000, 0xf8ff, 0xffff, 0x10000, 0x1f600, 0x10ffff]) cps.add(cp);
    return [...cps].filter((cp) => cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)).sort((x, y) => x - y);
  }

  /**
   * 复审第 2 轮 a2 探针表里的每个例子，和两边应给的结果：只有「这些规则挡不住的」（另一种文字的形近字母、文字区块里
   * 还没分配的码点、很宽的字形）和正常的希伯来文能过，其余都是 bad_characters。
   */
  const A2_EXAMPLES: [string, string, 'bad_characters' | null][] = [
    ['Hangul filler x2 (U+3164)', '\u{3164}\u{3164}', 'bad_characters'],
    ['Hangul choseong+jungseong filler (U+115F U+1160)', '\u{115F}\u{1160}', 'bad_characters'],
    ['Halfwidth Hangul filler x2 (U+FFA0)', '\u{FFA0}\u{FFA0}', 'bad_characters'],
    ['Khmer inherent vowels (U+17B4 U+17B5)', '\u{17B4}\u{17B5}', 'bad_characters'],
    ['Mongolian free variation selectors (U+180B U+180C)', '\u{180B}\u{180C}', 'bad_characters'],
    ['Musical null notehead x2 (U+1D159)', '\u{1D159}\u{1D159}', 'bad_characters'],
    ['Cyrillic enclosing marks only (U+0488 U+0489)', '\u{488}\u{489}', 'bad_characters'],
    ['Zalgo: a + 39 marks + b + 39 marks', `a${'\u{301}'.repeat(39)}b${'\u{336}'.repeat(39)}`, 'bad_characters'],
    ['Hangul filler padding around real text', `Fall list${'\u{3164}'.repeat(60)}`, 'bad_characters'],
    ['Braille blank only (U+2800 x2)', '\u{2800}\u{2800}', 'bad_characters'],
    ['ZWSP between letters', 'a\u{200B}b', 'bad_characters'],
    ['Cyrillic look-alike of "Harbor team" (not stopped: look-alike letters)', 'H\u{430}rb\u{43E}r te\u{430}m', null],
    ['unassigned U+0378 U+0379 (not stopped: unassigned inside a script block)', '\u{378}\u{379}', null],
    ['Bismillah ligature x80 (not stopped: very wide glyph)', '\u{FDFD}'.repeat(80), null],
    ['Hebrew letters + digits (ordinary text)', '\u{5E6}\u{5D5}\u{5D5}\u{5EA} 7', null],
  ];

  function texts(): string[] {
    const out = new Set<string>(['', ' ', '  ', 'A', 'AB', ' AB ', 'A B', 'A  B', 'x'.repeat(80), 'x'.repeat(81), ` ${'x'.repeat(80)} `, '春', '春季', '--', '1-']);
    for (const cp of boundaryCodePoints()) {
      const c = String.fromCodePoint(cp);
      for (const t of [c, c + c, `A${c}`, `${c}A`, `AB${c}`, `${c}AB`, ` ${c}${c} `, `A${c}B`, c.repeat(80), c.repeat(81)]) out.add(t);
    }
    // 组合记号连续 3 个（可以）、4 个（不行），连在字母后面、开头、两段之间隔一个字母。
    const run = TEXT_MAX_COMBINING_RUN;
    for (const [a, b] of TEXT_COMBINING_RANGES) {
      for (const cp of new Set([a, b])) {
        const m = String.fromCodePoint(cp);
        for (const t of [`ab${m.repeat(run)}`, `ab${m.repeat(run + 1)}`, `${m.repeat(run + 1)}ab`, `a${m.repeat(run)}b${m.repeat(run)}`, `a${m}${'\u{301}'.repeat(run)}`]) out.add(t);
      }
    }
    for (const [, t] of A2_EXAMPLES) out.add(t);
    return [...out];
  }

  it('every example of the round-2 a2 probe: refused, except what these rules cannot stop and ordinary Hebrew', async () => {
    for (const [label, text, expected] of A2_EXAMPLES) {
      for (const [min, mirror] of [[1, titleProblem], [2, teamNameProblem]] as const) {
        const [row] = await db.admin<{ p: string | null }>('select public.organizer_text_problem($1, $2, 80) as p', [text, min]);
        expect(row.p, `${label} (${min}–80)`).toBe(expected);
        expect(mirror(text), `${label} (${min}–80)`).toBe(expected);
      }
    }
  });

  it(`the SQL function and the TypeScript rules agree on ${'every'} range boundary, for titles (1–80) and team names (2–80)`, async () => {
    const list = texts();
    expect(list.length).toBeGreaterThan(1500);
    for (const [min, max, mirror] of [
      [1, 80, titleProblem],
      [2, 80, teamNameProblem],
    ] as const) {
      const rows = await db.admin<{ i: number; p: string | null }>(
        `select x.i::int as i, public.organizer_text_problem(x.t, $2, $3) as p from unnest($1::text[]) with ordinality as x(t, i) order by x.i`,
        [list, min, max],
      );
      expect(rows).toHaveLength(list.length);
      const mismatches = rows
        .map((r) => ({ text: list[r.i - 1], sql: r.p, ts: mirror(list[r.i - 1]) }))
        .filter((m) => m.sql !== m.ts)
        .map((m) => `${[...m.text].map((c) => c.codePointAt(0)!.toString(16)).join(' ')}: sql ${m.sql} ts ${m.ts}`);
      expect(mismatches, `${min}–${max}`).toEqual([]);
    }
    // null：两边都是 missing。
    expect(await db.admin(`select public.organizer_text_problem(null, 1, 80) as p`)).toEqual([{ p: 'missing' }]);
    expect(titleProblem(null)).toBe('missing');
  });

  // 从数据库里存着的函数源码取出三个字符类：禁止的、组合记号（后面跟 {n}）、字母（regexp_replace 里的 [^...]）。
  const CLASSES = `(select substring(prosrc from 'p_text ~ ''\\[([^]'']*)\\]''') as f,
                           substring(prosrc from 'p_text ~ ''\\[([^]'']*)\\]\\{[0-9]+\\}''') as c,
                           substring(prosrc from 'p_text ~ ''\\[[^]'']*\\]\\{([0-9]+)\\}''')::int as run,
                           substring(prosrc from 'regexp_replace\\(p_text, ''\\[\\^([^]'']*)\\]''') as l
                    from pg_proc where proname = 'organizer_text_problem') as r`;

  it('the combining-mark run in SQL is refused from TEXT_MAX_COMBINING_RUN + 1 on', async () => {
    const [r] = await db.admin<{ run: number; c: string }>(`select r.run, r.c from ${CLASSES}`);
    expect(r.run).toBe(TEXT_MAX_COMBINING_RUN + 1);
    expect(r.c.length).toBeGreaterThan(0);
  });

  it('every code point: forbidden / combining / a letter in SQL exactly when it is in TEXT_FORBIDDEN_RANGES / TEXT_COMBINING_RANGES / TEXT_LETTER_RANGES', async () => {
    // 每个码点单独对三个字符类各查一次，整个码点空间在一条语句里查完：第 i 位是 all[i] 在不在这个类里（'1' / '0'），
    // 按 all 的顺序拼成一串，再在这里逐位和范围比对。三个类先从函数源码里取出一次（materialized；
    // 直接 join 子查询时，每一行都会把 prosrc 重新匹配一遍，整个测试要慢几十倍）。
    const all = Array.from({ length: 0x110000 }, (_, cp) => cp).filter((cp) => cp > 0 && (cp < 0xd800 || cp > 0xdfff));
    const [flags] = await db.admin<{ bad: string; mark: string; letter: string }>(
      `with r as materialized (select * from ${CLASSES})
       select string_agg((chr(x.cp) ~ ('[' || r.f || ']'))::int::text, '' order by x.i) as bad,
              string_agg((chr(x.cp) ~ ('[' || r.c || ']'))::int::text, '' order by x.i) as mark,
              string_agg((chr(x.cp) ~ ('[' || r.l || ']'))::int::text, '' order by x.i) as letter
       from unnest($1::int[]) with ordinality as x(cp, i), r`,
      [all],
    );
    // 每个码点正好一位（null 会被 string_agg 跳过，长度就对不上）。
    for (const bits of [flags.bad, flags.mark, flags.letter]) {
      expect(bits).toHaveLength(all.length);
      expect(/^[01]*$/.test(bits)).toBe(true);
    }
    const inRanges = (ranges: readonly (readonly [number, number])[], cp: number) => ranges.some(([a, b]) => cp >= a && cp <= b);
    const disagree = (bits: string, ranges: readonly (readonly [number, number])[]) => all.filter((cp, i) => (bits[i] === '1') !== inRanges(ranges, cp));
    expect(disagree(flags.bad, TEXT_FORBIDDEN_RANGES)).toEqual([]);
    expect(disagree(flags.mark, TEXT_COMBINING_RANGES)).toEqual([]);
    expect(disagree(flags.letter, TEXT_LETTER_RANGES)).toEqual([]);
    expect(flags.mark.split('1').length - 1).toBeGreaterThan(400);
  }, 180_000);

  it('U+0000: the TypeScript rules refuse it before any request; Postgres cannot hold it in text at all', async () => {
    expect(titleProblem('Fall\u{0}cohort')).toBe('bad_characters');
    expect(teamNameProblem('Spring\u{0}team')).toBe('bad_characters');
    await expect(db.admin('select public.organizer_text_problem($1, 1, 80) as p', ['Fall\u{0}cohort'])).rejects.toThrow(/0x00|null character|invalid byte sequence/i);
  });
});

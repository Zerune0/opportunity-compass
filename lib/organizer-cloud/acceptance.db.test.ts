/**
 * C6 验收：在进程内的 Postgres（PGlite）里真正执行迁移，有 Connect 的迁移和没有 Connect 的迁移各跑一遍。
 * 1. 云端只存汇总：学生的行、多的键、确切的小数目、不认识的格子键、档位里的字符串、9 名学生的名单……一律被拒绝，
 *    拒绝代码与 ./summary 的 summaryProblem 相同（随机改坏的汇总也逐个比对）；服务端密钥直接写表也过不了触发器。
 *    真实导入名单的汇总存进去、读回来原样不变，barrierSummaryFromCloud 还原出同一份 ProtectedBarrierSummary。
 * 2. 不是主办方的人什么都做不了：未登录（anon）、登录了但没有用户 id、没有账号、学生、有主办方角色的 13–17 岁账号、
 *    审核员 / 管理员、被收回主办方角色的人、账号改成 13–17 岁的主办方——每个函数都拒绝（代码与 callerRefusal 相同；
 *    离开团队、删除汇总只看登录和账号，代码与 leaveTeamRefusal / deleteSummaryRefusal 相同），别人的行一行也读不到，
 *    数据一行没变。失去主办方身份的那一刻，他们就离开了团队、分享过的汇总都收回；之后只读得到自己存过的汇总（可以删除），
 *    恢复角色也不会自动回去。
 * 3. 分享：队友读得到分享给团队的汇总，非成员读不到；离开、被移除、取消分享、删除团队、拥有者的账号被删除之后立即读不到。
 * 4. 拒绝的镜像：建团队、加入、保存、分享、离开、移除、只有所有者能做的事——数据库的代码与 ./rules 的镜像函数
 *    （用数据库里的事实算）相同。
 * 5. ./client 接到数据库上走一遍（PostgREST 的替身：按参数名调用函数，返回值经过一次 JSON）：参数名、返回的形状、读回来的检查。
 * 全部是虚构数据。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, createTestDb, type Row, type TestDb } from '@/lib/connect/cloud/test-db';
import { catalogOpportunities } from '../data';
import { summarizeImportedBarriers, type ProtectedBarrierSummary } from '../joint/barrier-report-imported';
import { lcg } from '../joint/testing/fixtures';
import { importRows, variedRow } from '../joint/testing/imported-fixtures';
import { rosterToScenario } from '../organizer-import/convert';
import * as client from './client';
import {
  ORGANIZER_LIMITS,
  callerRefusal,
  createTeamRefusal,
  deleteSummaryRefusal,
  joinTeamRefusal,
  leaveTeamRefusal,
  organizerErrorCode,
  ownerActionRefusal,
  removeMemberRefusal,
  saveSummaryRefusal,
  shareSummaryRefusal,
  teamNameProblem,
  titleProblem,
  type OrganizerCaller,
  type TeamRole,
} from './rules';
import { ORGANIZER_LIST_MAX, barrierSummaryFromCloud, buildCloudSummary, isOrganizerCloudSummary, summaryProblem, type OrganizerCloudSummary } from './summary';
import { ORGANIZER_SUMMARY_KEYS } from './summary-keys';

// ───────────────────────────── 数据库 ─────────────────────────────

const ORGANIZER_MIGRATIONS = ['organizer_0001_teams_and_summaries.sql', 'organizer_0002_outcome_stats.sql'];
const SETUPS: [string, readonly string[]][] = [
  ['after the Connect migrations', [...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS, ...ORGANIZER_MIGRATIONS]],
  ['without the Connect migrations', [...BASE_MIGRATIONS, ...ORGANIZER_MIGRATIONS]],
];

/** 已登录（authenticated 角色）但没有用户 id：auth.uid() 为空。 */
const NO_USER = '';
/** 没有人用过的 uuid。 */
const NOBODY = '00000000-0000-4000-8000-ffffffffffff';

type Outcome = { ok: true; value: unknown } | { ok: false; code: string };

/** 每个函数的参数类型（按顺序）。 */
const PARAMS = {
  create_team: ['text'],
  team_code: ['uuid'],
  reset_team_code: ['uuid'],
  join_team: ['uuid'],
  leave_team: ['uuid'],
  remove_member: ['uuid', 'uuid'],
  delete_team: ['uuid'],
  save_summary: ['text', 'jsonb', 'uuid'],
  share_summary: ['uuid', 'uuid'],
  delete_summary: ['uuid'],
  outcome_month: ['text'],
  outcome_months: [],
} as const;
type FnName = keyof typeof PARAMS;

/** JSON 参数照 HTTP 的样子先序列化；其余按文字传，由数据库转换类型（同 PostgREST）。 */
function paramValues(types: readonly string[], args: readonly unknown[]): (string | null)[] {
  return types.map((t, i) => {
    const a = args[i];
    if (a === null || a === undefined) return null;
    return t === 'jsonb' ? JSON.stringify(a) : String(a);
  });
}

/**
 * 以 uid 调用 public.organizer_<name>。被拒绝时 code 是 `organizer:<code>` 里的代码；别的错误（例如没有执行权限）是整条信息。
 */
async function call(db: TestDb, uid: string | null, name: FnName, ...args: unknown[]): Promise<Outcome> {
  const types: readonly string[] = PARAMS[name];
  const sql = `select public.organizer_${name}(${types.map((t, i) => `$${i + 1}::text::${t}`).join(', ')}) as v`;
  try {
    const rows = await db.as<Row>(uid, sql, paramValues(types, args));
    return { ok: true, value: name === 'outcome_months' ? rows.map((r) => r.v) : rows[0]?.v };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const code = organizerErrorCode(message);
    return { ok: false, code: code === 'unknown' ? message : code };
  }
}

const codeOf = (o: Outcome): string | null => (o.ok ? null : o.code);

/** 成功时的返回值（uuid）；被拒绝时测试失败并显示代码。 */
async function id(db: TestDb, uid: string, name: FnName, ...args: unknown[]): Promise<string> {
  const o = await call(db, uid, name, ...args);
  if (!o.ok) throw new Error(`${name}: ${o.code}`);
  return o.value as string;
}

/** 以表所有者的身份（服务端密钥）执行，返回错误信息（成功为 null）。 */
async function adminRefusal(db: TestDb, sql: string, params: unknown[] = []): Promise<string | null> {
  try {
    await db.admin(sql, params);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

// 数据库里的事实（以表所有者的身份读），给 ./rules 的镜像函数用。

async function callerOf(db: TestDb, uid: string | null): Promise<OrganizerCaller> {
  if (uid === null || uid === NO_USER) return { signedIn: false, account: null };
  const rows = await db.admin<{ age_band: unknown; roles: unknown }>('select age_band, roles from public.accounts where id = $1', [uid]);
  return { signedIn: true, account: rows[0] ?? null };
}

async function roleOf(db: TestDb, team: string, account: string): Promise<TeamRole | null> {
  const rows = await db.admin<{ role: TeamRole }>(
    'select role from public.organizer_team_members where team_id = $1::text::uuid and account_id = $2::text::uuid',
    [team, account],
  );
  return rows[0]?.role ?? null;
}

async function count(db: TestDb, sql: string, params: unknown[] = []): Promise<number> {
  return (await db.admin<{ n: number }>(`select count(*)::int as n ${sql}`, params))[0].n;
}

const teamCount = (db: TestDb, account: string) => count(db, 'from public.organizer_team_members where account_id = $1', [account]);
const memberCount = (db: TestDb, team: string) => count(db, 'from public.organizer_team_members where team_id = $1', [team]);
const ownSummaries = (db: TestDb, account: string) => count(db, 'from public.organizer_summaries where owner_id = $1', [account]);

async function codeOfTeam(db: TestDb, team: string): Promise<string> {
  return (await db.admin<{ code: string }>('select code from public.organizer_team_codes where team_id = $1', [team]))[0].code;
}

/** uid 读得到的汇总 id（排好序）。 */
async function visibleSummaries(db: TestDb, uid: string): Promise<string[]> {
  return (await db.as<{ id: string }>(uid, 'select id from public.organizer_summaries order by id')).map((r) => r.id);
}

async function visibleTeams(db: TestDb, uid: string): Promise<string[]> {
  return (await db.as<{ id: string }>(uid, 'select id from public.organizer_teams order by id')).map((r) => r.id);
}

async function visibleMembers(db: TestDb, uid: string): Promise<string[]> {
  return (await db.as<{ k: string }>(uid, `select team_id || '/' || account_id as k from public.organizer_team_members order by 1`)).map((r) => r.k);
}

const sorted = (xs: readonly string[]) => [...xs].sort();

/** organizer_* 四张表的全部行（表所有者读）。 */
async function snapshot(db: TestDb): Promise<Record<string, Row[]>> {
  return {
    teams: await db.admin('select * from public.organizer_teams order by id'),
    members: await db.admin('select * from public.organizer_team_members order by team_id, account_id'),
    codes: await db.admin('select * from public.organizer_team_codes order by team_id'),
    summaries: await db.admin('select * from public.organizer_summaries order by id'),
  };
}

const newOrganizer = (db: TestDb) => db.newAccount('18_plus', ['student', 'organizer']);

// ───────────────────────────── 汇总 ─────────────────────────────

const EVAL = '2026-11-30';

/** 导入的名单（variedRow）+ 目录里的一段机会 → 受保护的障碍汇总。 */
function importedSummary(students: number, opportunities: number, offset: number): ProtectedBarrierSummary {
  const rows = importRows(Array.from({ length: students }, (_, k) => variedRow(k + offset)));
  return summarizeImportedBarriers(
    rosterToScenario(rows, {
      id: 'imported-list',
      title: 'imported-list',
      evaluation_date: EVAL,
      opportunities: catalogOpportunities().slice(offset, offset + opportunities),
      interventions: [],
      budget_usd: 0,
    }),
  );
}

function cloudOf(s: ProtectedBarrierSummary): OrganizerCloudSummary {
  const c = buildCloudSummary(s, EVAL);
  if (c === null) throw new Error('buildCloudSummary returned null');
  return c;
}

const SAMPLE_BANDS = [
  { kind: 'zero' },
  { kind: 'fewer_than', limit: 10 },
  { kind: 'range', low: 10, high: 19 },
  { kind: 'range', low: 120, high: 129 },
  { kind: 'range', low: 1000000, high: 1000009 },
] as const;

/** 一份合法的汇总：每个键一格，几种档位轮流出现。 */
function validSummary(students = 25): OrganizerCloudSummary {
  return {
    schema_version: 1,
    kind: 'imported_barrier_summary',
    evaluation_date: EVAL,
    band_width: 10,
    list: { students, opportunities: 12, pairs: students * 12 },
    cells: ORGANIZER_SUMMARY_KEYS.map((key, i) => ({ key, band: structuredClone(SAMPLE_BANDS[i % SAMPLE_BANDS.length]) as OrganizerCloudSummary['cells'][number]['band'] })),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

function changed(change: (s: Loose) => void): unknown {
  const s = structuredClone(validSummary()) as Loose;
  change(s);
  return s;
}

/** 真实的导入名单的行（导入器的输出）。 */
const ROSTER = importRows(Array.from({ length: 12 }, (_, k) => variedRow(k)));

/** 各种不能存的东西。 */
const NOT_STORABLE: [string, unknown][] = [
  ['the imported rows themselves', ROSTER],
  ['one imported row', ROSTER[0]],
  ['the rows under an extra key', changed((s) => (s.rows = ROSTER))],
  ['the rows as the list of students', changed((s) => (s.list.students = ROSTER))],
  ['the rows in place of the cells', changed((s) => (s.cells = ROSTER))],
  ['121 rows in place of the cells', changed((s) => (s.cells = ORGANIZER_SUMMARY_KEYS.map((_, i) => ROSTER[i % ROSTER.length])))],
  ['a row inside a cell', changed((s) => (s.cells[0].row = ROSTER[0]))],
  ['a student name inside a band', changed((s) => (s.cells[0].band = { kind: 'zero', student: 'Student A' }))],
  ['a cell key that names a student', changed((s) => (s.cells[0].key = 'student.alice'))],
  ['free-text notes', changed((s) => (s.notes = 'the list from school X'))],
  ['an extra key in list', changed((s) => (s.list.school = 'School X'))],
  ['an exact small count as a range of width 1', changed((s) => (s.cells[0].band = { kind: 'range', low: 3, high: 3 }))],
  ['an exact count', changed((s) => (s.cells[0].band = { kind: 'exact', n: 4 }))],
  ['an exact count above 10 as a range of width 1', changed((s) => (s.cells[0].band = { kind: 'range', low: 13, high: 13 }))],
  ['a range off the multiples of 10', changed((s) => (s.cells[0].band = { kind: 'range', low: 15, high: 24 }))],
  ['a range of the wrong width', changed((s) => (s.cells[0].band = { kind: 'range', low: 10, high: 20 }))],
  ['a range from 0', changed((s) => (s.cells[0].band = { kind: 'range', low: 0, high: 9 }))],
  ['a range above 10,000,000 (the largest possible list)', changed((s) => (s.cells[0].band = { kind: 'range', low: 10000010, high: 10000019 }))],
  ['fewer than 5', changed((s) => (s.cells[0].band = { kind: 'fewer_than', limit: 5 }))],
  ['a zero band with a count', changed((s) => (s.cells[0].band = { kind: 'zero', n: 0 }))],
  ['an unknown cell key', changed((s) => (s.cells[0].key = 'summary.reachable_soon'))],
  ['a missing cell', changed((s) => s.cells.pop())],
  ['a repeated cell instead of another', changed((s) => (s.cells[1] = structuredClone(s.cells[0])))],
  ['one cell too many (a repeat)', changed((s) => s.cells.push(structuredClone(s.cells[0])))],
  ['no cells', changed((s) => (s.cells = []))],
  ['cells as an object', changed((s) => (s.cells = Object.fromEntries(s.cells.map((c: Loose) => [c.key, c.band]))))],
  ['a band as a string', changed((s) => (s.cells[0].band = 'zero'))],
  ['strings in a range band', changed((s) => (s.cells[0].band = { kind: 'range', low: '10', high: '19' }))],
  ['a string limit', changed((s) => (s.cells[0].band = { kind: 'fewer_than', limit: '10' }))],
  ['a fractional range', changed((s) => (s.cells[0].band = { kind: 'range', low: 10.5, high: 19.5 }))],
  ['a null band', changed((s) => (s.cells[0].band = null))],
  ['a cell as a string', changed((s) => (s.cells[0] = 'summary.reachable_now'))],
  ['a numeric cell key', changed((s) => (s.cells[0].key = 7))],
  ['schema_version 2', changed((s) => (s.schema_version = 2))],
  ['schema_version as a string', changed((s) => (s.schema_version = '1'))],
  ['another kind', changed((s) => (s.kind = 'student_rows'))],
  ['band width 5', changed((s) => (s.band_width = 5))],
  ['an impossible date', changed((s) => (s.evaluation_date = '2026-02-29'))],
  ['a date with a time', changed((s) => (s.evaluation_date = '2026-11-30T00:00:00Z'))],
  ['a date with a leading space', changed((s) => (s.evaluation_date = ' 2026-11-30'))],
  ['month 13', changed((s) => (s.evaluation_date = '2026-13-01'))],
  ['a negative size', changed((s) => (s.list.pairs = -1))],
  ['a fractional size', changed((s) => (s.list.opportunities = 1.5))],
  ['pairs that are not students × opportunities', changed((s) => (s.list.pairs = s.list.pairs + 1))],
  [
    'more students than the cap',
    changed((s) => {
      s.list.students = ORGANIZER_LIST_MAX.students + 1;
      s.list.pairs = s.list.students * s.list.opportunities;
    }),
  ],
  [
    'more opportunities than the cap',
    changed((s) => {
      s.list.opportunities = ORGANIZER_LIST_MAX.opportunities + 1;
      s.list.pairs = s.list.students * s.list.opportunities;
    }),
  ],  ['a size as a string', changed((s) => (s.list.students = '25'))],
  ['a huge size', changed((s) => (s.list.pairs = 1e21))],
  ['an array', []],
  ['a string', 'a summary'],
  ['a number', 10],
  ['nothing (null)', null],
  ['a list of 9 students', validSummary(9)],
  ['a list of 0 students', validSummary(0)],
  ['a list of 9 students whose pairs do not match', changed((s) => (s.list.students = 9))],
  [
    '9 students and an unknown cell key',
    changed((s) => {
      s.list.students = 9;
      s.cells[0].key = 'x.y';
    }),
  ],
];

/** 经过 JSON（数据库收到的就是这个）。 */
const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

// 随机改坏（或者不改坏）一份汇总，用来比对数据库的检查和 summaryProblem。

const POOL: unknown[] = [
  0, 1, 9, 10, 11, 19, 20, 99, 100, 1000, 1001, 10000, 10001, 1000000, 1000001, 1000009, 1000010, 10000000, 10000009, 10000010, -10, 10.5, 1e21, '10', '', 'zero', 'fewer_than', 'range',
  null, true, false, [], {}, { kind: 'zero' }, { kind: 'fewer_than', limit: 10 }, { kind: 'range', low: 10, high: 19 },
  { kind: 'range', low: 20, high: 29 }, { kind: 'range', low: 20, high: 30 }, 'summary.reachable_now', ORGANIZER_SUMMARY_KEYS[7],
];
const DATES = ['2026-02-28', '2024-02-29', '2023-02-29', '1900-02-29', '2000-02-29', '0000-02-29', '2026-04-31', '2026-12-31', '9999-12-31', '2026-1-01', '2026-11-30 ', '20261130'];

function mutate(rnd: () => number, base: OrganizerCloudSummary): unknown {
  const s = structuredClone(base) as Loose;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const value = () => structuredClone(pick(POOL));
  const cell = () => s.cells[Math.floor(rnd() * s.cells.length)];
  const steps = 1 + Math.floor(rnd() * 2);
  for (let k = 0; k < steps; k += 1) {
    const which = Math.floor(rnd() * 12);
    try {
      step(which);
    } catch {
      // 前一步已经把这里改成别的类型（例如 cells 成了数字）：这一步不适用，跳过。
    }
  }
  return s;

  function step(which: number): void {
    switch (which) {
      case 0:
        s[pick(['schema_version', 'kind', 'band_width', 'evaluation_date', 'list', 'cells', 'extra'])] = value();
        break;
      case 1:
        s.list[pick(['students', 'opportunities', 'pairs', 'extra'])] = value();
        break;
      case 2:
        // 名单大小一致（pairs = students × opportunities），只是学生可能少于 10 个。
        s.list.students = Math.floor(rnd() * 21);
        s.list.pairs = s.list.students * s.list.opportunities;
        break;
      case 3:
        cell().band = value();
        break;
      case 4:
        cell().band[pick(['kind', 'limit', 'low', 'high', 'n'])] = value();
        break;
      case 5:
        cell().key = pick([value(), pick(ORGANIZER_SUMMARY_KEYS), 'summary.unknown']);
        break;
      case 6:
        delete s[pick(['schema_version', 'kind', 'band_width', 'evaluation_date', 'list', 'cells'])];
        break;
      case 7:
        s.cells.splice(Math.floor(rnd() * s.cells.length), 1);
        break;
      case 8:
        s.cells.push(structuredClone(cell()));
        break;
      case 9:
        // 换个顺序：仍然合法。
        s.cells.reverse();
        break;
      case 10:
        s.evaluation_date = pick(DATES);
        break;
      default:
        cell().band = structuredClone(pick(SAMPLE_BANDS));
        break;
    }
  }
}

// ───────────────────────────── ./client 接到数据库上 ─────────────────────────────

/**
 * ./client 用到的 SupabaseClient 的一小部分，直接打到测试数据库上（PostgREST 的替身）：
 * - rpc(name, args)：按参数名调用 public.<name>（参数名和函数对不上时，和 PostgREST 一样找不到函数）；
 *   返回表的函数给行的数组，其余给那个值；数据库报错 → { error: { message } }。
 * - from(table).select(columns).order(column, { ascending })、from(table).select(columns).eq(column, value).maybeSingle()：
 *   以调用者的身份查询（RLS 生效；maybeSingle 没有行时给 null）。
 * 返回的数据经过一次 JSON（PostgREST 走 HTTP：时间戳变成字符串）。
 */
function restClient(db: TestDb, uid: string | null): SupabaseClient {
  const failure = (e: unknown) => ({ data: null, error: { message: e instanceof Error ? e.message : String(e) } });
  async function rpc(name: string, args: Record<string, unknown> = {}) {
    const found = await db.admin<{ args: string; retset: boolean }>(
      `select pg_get_function_identity_arguments(p.oid) as args, p.proretset as retset
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
      [name],
    );
    const params =
      found.length === 1 && found[0].args !== ''
        ? found[0].args.split(', ').map((a) => {
            const [n, ...t] = a.split(' ');
            return { name: n, type: t.join(' ') };
          })
        : [];
    const given = Object.keys(args).sort();
    if (found.length !== 1 || given.join(',') !== params.map((p) => p.name).sort().join(',')) {
      return { data: null, error: { message: `Could not find the function public.${name}(${given.join(', ')}) in the schema cache`, code: 'PGRST202' } };
    }
    const named = params.map((p, i) => `${p.name} => $${i + 1}::text::${p.type}`).join(', ');
    const values = paramValues(
      params.map((p) => p.type),
      params.map((p) => args[p.name]),
    );
    try {
      if (found[0].retset) return { data: wire(await db.as(uid, `select * from public.${name}(${named})`, values)), error: null };
      const rows = await db.as<Row>(uid, `select public.${name}(${named}) as v`, values);
      return { data: wire(rows[0]?.v ?? null), error: null };
    } catch (e) {
      return failure(e);
    }
  }
  /**
   * PostgREST 的列写法 → SQL：`alias:column->a->>b` 读 JSON 路径（PostgREST 照这样翻译，读的仍是 column 这一列的权限）。
   */
  const selectList = (columns: string) =>
    columns
      .split(',')
      .map((c) => c.trim())
      .map((c) => {
        const m = /^(\w+):(\w+)((?:->>?\w+)+)$/.exec(c);
        if (m === null) return c;
        const path = m[3].replace(/(->>?)(\w+)/g, (_x, arrow: string, key: string) => `${arrow}'${key}'`);
        return `${m[2]}${path} as ${m[1]}`;
      })
      .join(', ');
  return {
    rpc,
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (column: string, value: unknown) => ({
          maybeSingle: async () => {
            try {
              const rows = await db.as(uid, `select ${selectList(columns)} from public.${table} where ${column} = $1::text::uuid`, [value]);
              return { data: wire(rows[0] ?? null), error: null };
            } catch (e) {
              return failure(e);
            }
          },
        }),
        order: async (column: string, options?: { ascending?: boolean }) => {
          try {
            const rows = await db.as(uid, `select ${selectList(columns)} from public.${table} order by ${column} ${options?.ascending === false ? 'desc' : 'asc'}`);
            return { data: wire(rows), error: null };
          } catch (e) {
            return failure(e);
          }
        },
      }),
    }),
  } as unknown as SupabaseClient;
}

// ───────────────────────────── 测试 ─────────────────────────────

describe.each(SETUPS)('C6 acceptance, %s', (_, migrations) => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb(migrations);
  }, 120_000);
  afterAll(async () => {
    await db?.close();
  });

  describe('the cloud stores summaries only', () => {
    let organizer: string;
    beforeAll(async () => {
      organizer = await newOrganizer(db);
    });

    it.each(NOT_STORABLE)('%s: refused, with the code summaryProblem gives', async (_, value) => {
      const expected = summaryProblem(wire(value));
      expect(expected).not.toBeNull();
      expect(isOrganizerCloudSummary(wire(value))).toBe(false);
      expect(codeOf(await call(db, organizer, 'save_summary', 'A list', value, null))).toBe(expected);
    });

    it('both codes occur above, and nothing was stored', async () => {
      const codes = new Set(NOT_STORABLE.map(([, v]) => summaryProblem(wire(v))));
      expect([...codes].sort()).toEqual(['list_too_small', 'not_summary']);
      expect(await count(db, 'from public.organizer_summaries')).toBe(0);
    });

    it('the database check and summaryProblem agree on 400 random changes of a valid summary', async () => {
      const rnd = lcg(20261206);
      const base = validSummary();
      const seen = { valid: 0, not_summary: 0, list_too_small: 0 };
      for (let i = 0; i < 400; i += 1) {
        const v = wire(mutate(rnd, base));
        const expected = summaryProblem(v);
        const message = await adminRefusal(db, 'select public.organizer_summary_guard($1::text::jsonb)', [JSON.stringify(v)]);
        const got = message === null ? null : organizerErrorCode(message) === 'unknown' ? message : organizerErrorCode(message);
        expect(got, JSON.stringify(v).slice(0, 400)).toBe(expected);
        expect(isOrganizerCloudSummary(v)).toBe(expected === null);
        seen[expected ?? 'valid'] += 1;
      }
      // 三种结果都出现过，比对才有意义。
      expect(seen.valid).toBeGreaterThan(20);
      expect(seen.not_summary).toBeGreaterThan(100);
      expect(seen.list_too_small).toBeGreaterThan(5);
    });

    it('even the service key cannot write anything else into organizer_summaries, nor change a stored summary', async () => {
      const insert = 'insert into public.organizer_summaries (owner_id, title, summary) values ($1, $2, $3::text::jsonb) returning id';
      expect(await adminRefusal(db, insert, [organizer, 'rows', JSON.stringify(ROSTER)])).toMatch(/organizer:not_summary/);
      expect(await adminRefusal(db, insert, [organizer, 'small', JSON.stringify(validSummary(9))])).toMatch(/organizer:list_too_small/);
      const [{ id: row }] = await db.admin<{ id: string }>(insert, [organizer, 'ok', JSON.stringify(validSummary())]);
      // 存下之后汇总不能再改（只有 team_id 能变）：改坏的、改成别的合法汇总的，一律 invalid_input。
      const update = 'update public.organizer_summaries set summary = $2::text::jsonb where id = $1';
      expect(await adminRefusal(db, update, [row, JSON.stringify(changed((s) => (s.rows = ROSTER)))])).toMatch(/organizer:invalid_input/);
      expect(await adminRefusal(db, update, [row, JSON.stringify(changed((s) => (s.cells[0].band = { kind: 'range', low: 3, high: 3 })))])).toMatch(
        /organizer:invalid_input/,
      );
      expect(await adminRefusal(db, update, [row, JSON.stringify(validSummary(9))])).toMatch(/organizer:invalid_input/);
      expect(await adminRefusal(db, update, [row, JSON.stringify(validSummary(30))])).toMatch(/organizer:invalid_input/);
      expect((await db.admin('select summary from public.organizer_summaries where id = $1', [row]))[0].summary).toEqual(validSummary());
      await db.admin('delete from public.organizer_summaries where id = $1', [row]);
    });

    const LISTS: [string, () => ProtectedBarrierSummary][] = [
      ['30 students, 12 catalog opportunities', () => importedSummary(30, 12, 0)],
      ['10 students, 5 catalog opportunities', () => importedSummary(10, 5, 20)],
      ['57 students, 3 catalog opportunities', () => importedSummary(57, 3, 9)],
    ];

    it.each(LISTS)('a real imported list (%s) is stored as sent and rebuilds the same summary', async (_, make) => {
      const protectedSummary = make();
      const cloud = cloudOf(protectedSummary);
      const saved = await id(db, organizer, 'save_summary', '  Spring list  ', cloud, null);
      const [row] = await db.as<{ summary: unknown; team_id: string | null; owner_id: string }>(
        organizer,
        'select summary, team_id, owner_id from public.organizer_summaries where id = $1',
        [saved],
      );
      expect(row).toEqual({ summary: cloud, team_id: null, owner_id: organizer });
      // The trimmed title: the owner reads it through organizer_my_summary_titles (the column is not granted).
      expect(await db.as(organizer, 'select title from public.organizer_my_summary_titles() where id = $1', [saved])).toEqual([{ title: 'Spring list' }]);
      expect(isOrganizerCloudSummary(row.summary)).toBe(true);
      expect(barrierSummaryFromCloud(row.summary as OrganizerCloudSummary)).toEqual(protectedSummary);
    });

    it('a list of 9 students is not built, and a hand-made 9-student summary is refused', async () => {
      expect(buildCloudSummary(importedSummary(9, 4, 0), EVAL)).toBeNull();
      const before = await ownSummaries(db, organizer);
      expect(codeOf(await call(db, organizer, 'save_summary', 'Nine', validSummary(9), null))).toBe('list_too_small');
      expect(await ownSummaries(db, organizer)).toBe(before);
    });

    it('what is stored has only the summary columns: no column can hold a row of the list', async () => {
      const cols = await db.admin<{ column_name: string; data_type: string }>(
        `select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'organizer_summaries' order by ordinal_position`,
      );
      expect(cols).toEqual([
        { column_name: 'id', data_type: 'uuid' },
        { column_name: 'owner_id', data_type: 'uuid' },
        { column_name: 'team_id', data_type: 'uuid' },
        { column_name: 'title', data_type: 'text' },
        { column_name: 'summary', data_type: 'jsonb' },
        { column_name: 'created_at', data_type: 'timestamp with time zone' },
      ]);
    });
  });

  describe('someone who is not an organizer can do nothing', () => {
    let owner: string;
    let team: string;
    let code: string;
    let shared: string;
    let former: string;
    let minor: string;
    let outsiders: { label: string; uid: string | null }[];
    let before: Record<string, Row[]>;

    beforeAll(async () => {
      owner = await newOrganizer(db);
      team = await id(db, owner, 'create_team', 'Outsider test team');
      code = await codeOfTeam(db, team);
      shared = await id(db, owner, 'save_summary', 'Shared', validSummary(), team);

      // 曾经是主办方、在团队里、分享过汇总的两个人：一个被收回角色，一个账号改成 13–17 岁。
      former = await newOrganizer(db);
      minor = await newOrganizer(db);
      for (const who of [former, minor]) {
        await id(db, who, 'join_team', code);
        await id(db, who, 'save_summary', 'Mine', validSummary(), team);
      }
      await db.admin(`update public.accounts set roles = array['student'] where id = $1`, [former]);
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [minor]);

      outsiders = [
        { label: 'signed-out visitor (anon)', uid: null },
        { label: 'authenticated without a user id', uid: NO_USER },
        { label: 'signed in, no account', uid: await db.newSignIn() },
        { label: 'adult student', uid: await db.newAccount('18_plus', ['student']) },
        { label: '13–17 account with the organizer role', uid: await db.newAccount('13_17', ['student', 'organizer']) },
        { label: 'adult reviewer and admin', uid: await db.newAccount('18_plus', ['reviewer', 'admin']) },
        { label: 'organizer whose role was taken away', uid: former },
        { label: 'organizer whose account is now 13–17', uid: minor },
      ];
      before = await snapshot(db);
    });

    it('losing the role (or the adult age band) took them out of the team at once and unshared what they had shared', async () => {
      for (const who of [former, minor]) {
        expect(await teamCount(db, who)).toBe(0);
        expect(await ownSummaries(db, who)).toBe(1);
        expect(await count(db, 'from public.organizer_summaries where owner_id = $1 and team_id is not null', [who])).toBe(0);
      }
      expect(await memberCount(db, team)).toBe(1);
      expect(await visibleSummaries(db, owner)).toEqual([shared]);
    });

    it('every function refuses with the code callerRefusal gives (leave and delete a summary: the account-only mirrors; anon has no execute right at all)', async () => {
      const attempts: [FnName, unknown[]][] = [
        ['create_team', ['New team']],
        ['team_code', [team]],
        ['reset_team_code', [team]],
        ['join_team', [code]],
        ['leave_team', [team]],
        ['remove_member', [team, owner]],
        ['delete_team', [team]],
        ['save_summary', ['A list', validSummary(), null]],
        ['save_summary', ['A list', validSummary(), team]],
        ['share_summary', [shared, null]],
        ['delete_summary', [shared]],
        ['outcome_month', ['2001-01']],
        ['outcome_months', []],
      ];
      const seen = new Set<string>();
      for (const o of outsiders) {
        const caller = await callerOf(db, o.uid);
        expect(callerRefusal(caller) === null, o.label).toBe(false);
        // 离开团队、删除汇总不看角色：有账号的人得到 not_member / not_found（他们不在团队里，shared 也不是他们的）。
        const role = o.uid === null || o.uid === NO_USER ? null : await roleOf(db, team, o.uid);
        const expectedFor = (name: FnName): string | null =>
          name === 'leave_team'
            ? leaveTeamRefusal({ caller, role })
            : name === 'delete_summary'
              ? deleteSummaryRefusal({ caller, ownSummary: false })
              : callerRefusal(caller);
        for (const [name, args] of attempts) {
          const got = codeOf(await call(db, o.uid, name, ...args));
          if (o.uid === null) expect(got, `${o.label}: ${name}`).toMatch(/permission denied for function organizer_/);
          else expect(got, `${o.label}: ${name}`).toBe(expectedFor(name));
          if (o.uid !== null && (name === 'leave_team' || name === 'delete_summary')) seen.add(`${name}:${got}`);
        }
      }
      // 每种结果都比对过。
      expect([...seen].sort()).toEqual(
        ['delete_summary:no_account', 'delete_summary:not_found', 'delete_summary:not_signed_in', 'leave_team:no_account', 'leave_team:not_member', 'leave_team:not_signed_in'].sort(),
      );
    });

    it('no table shows them anyone else’s row (the two who lost the role: only their own summary, unshared); the invitation codes cannot be read by anyone', async () => {
      for (const o of outsiders) {
        for (const table of ['organizer_teams', 'organizer_team_members', 'organizer_summaries']) {
          // organizer_summaries: every column but title (the title column is not granted to anyone).
          const sql = `select ${table === 'organizer_summaries' ? 'id, owner_id, team_id, summary, created_at' : '*'} from public.${table}`;
          if (o.uid === null) expect(await db.refusal(null, sql), `${o.label}: ${table}`).toMatch(/permission denied/);
          else if (table === 'organizer_summaries' && (o.uid === former || o.uid === minor)) {
            const rows = await db.as<{ id: string; owner_id: string; team_id: string | null }>(o.uid, sql);
            expect(rows.map((r) => ({ owner_id: r.owner_id, team_id: r.team_id })), o.label).toEqual([{ owner_id: o.uid, team_id: null }]);
            // Their own title, through the function.
            expect(await db.as(o.uid, 'select id, title from public.organizer_my_summary_titles()'), o.label).toEqual([{ id: rows[0].id, title: 'Mine' }]);
          } else expect(await db.as(o.uid, sql), `${o.label}: ${table}`).toEqual([]);
        }
        if (o.uid !== null) expect(await db.refusal(o.uid, 'select title from public.organizer_summaries'), o.label).toMatch(/permission denied/);
        expect(await db.refusal(o.uid, 'select * from public.organizer_team_codes'), o.label).toMatch(/permission denied/);
      }
      expect(await db.refusal(owner, 'select * from public.organizer_team_codes')).toMatch(/permission denied/);
    });

    it('nothing changed', async () => {
      expect(await snapshot(db)).toEqual(before);
    });

    it('without the role they still read and can delete their own summary; giving the role back does not put them back in the team or re-share anything', async () => {
      const ownOf = async (who: string) =>
        (await db.admin<{ id: string; team_id: string | null }>('select id, team_id from public.organizer_summaries where owner_id = $1', [who]));
      // 还是 13–17 岁：读得到自己的那一份；删除自己的汇总只看账号。
      const [minorOwn] = await ownOf(minor);
      expect(await visibleSummaries(db, minor)).toEqual([minorOwn.id]);
      expect(await visibleSummaries(db, former)).toEqual([(await ownOf(former))[0].id]);
      expect(deleteSummaryRefusal({ caller: await callerOf(db, minor), ownSummary: true })).toBeNull();
      expect((await call(db, minor, 'delete_summary', minorOwn.id)).ok).toBe(true);
      expect(await ownSummaries(db, minor)).toBe(0);
      expect(await visibleSummaries(db, minor)).toEqual([]);

      await db.admin(`update public.accounts set roles = array['student', 'organizer'] where id = $1`, [former]);
      await db.admin(`update public.accounts set age_band = '18_plus' where id = $1`, [minor]);
      const formerOwn = await ownOf(former);
      expect(formerOwn).toEqual([{ id: expect.any(String), team_id: null }]);
      expect(await visibleTeams(db, former)).toEqual([]);
      expect(await visibleTeams(db, minor)).toEqual([]);
      expect(await visibleSummaries(db, former)).toEqual([formerOwn[0].id]);
      expect(await visibleSummaries(db, minor)).toEqual([]);
      expect(await visibleSummaries(db, owner)).toEqual([shared]);

      // 降级时换了邀请码（和离开一样）：旧码不能再加入；拿到新码之后可以，读得到分享给团队的；自己的汇总仍然没分享。
      expect(codeOf(await call(db, former, 'join_team', code))).toBe('not_found');
      await id(db, former, 'join_team', await codeOfTeam(db, team));
      expect(await visibleSummaries(db, former)).toEqual(sorted([shared, formerOwn[0].id]));
      expect(await visibleSummaries(db, owner)).toEqual([shared]);
    });
  });

  describe('sharing: teammates read shared summaries; access stops at once', () => {
    let a: string; // 拥有者
    let b: string; // 成员
    let c: string; // 不在团队里的主办方
    let team: string;
    let sharedA: string;
    let privateA: string;
    let sharedB: string;

    beforeAll(async () => {
      [a, b, c] = [await newOrganizer(db), await newOrganizer(db), await newOrganizer(db)];
      team = await id(db, a, 'create_team', 'Sharing team');
      await id(db, b, 'join_team', await codeOfTeam(db, team));
      sharedA = await id(db, a, 'save_summary', 'A shared', validSummary(), team);
      privateA = await id(db, a, 'save_summary', 'A private', validSummary(), null);
      sharedB = await id(db, b, 'save_summary', 'B shared', validSummary(), team);
    });

    it('a teammate reads what is shared with the team, and the team; a non-member reads nothing', async () => {
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA, sharedB]));
      expect(await visibleSummaries(db, b)).toEqual(sorted([sharedA, sharedB]));
      expect(await visibleSummaries(db, c)).toEqual([]);
      expect(await visibleTeams(db, b)).toEqual([team]);
      expect(await visibleTeams(db, c)).toEqual([]);
      expect(await visibleMembers(db, b)).toEqual(sorted([`${team}/${a}`, `${team}/${b}`]));
      expect(await visibleMembers(db, c)).toEqual([]);
      // 队友读不到彼此的账号行。
      expect(await db.as(b, 'select id from public.accounts where id = $1', [a])).toEqual([]);
    });

    it('leaving stops access both ways at once; the leaver keeps their own summary, unshared', async () => {
      expect((await call(db, b, 'leave_team', team)).ok).toBe(true);
      expect(await visibleSummaries(db, b)).toEqual([sharedB]);
      expect(await visibleTeams(db, b)).toEqual([]);
      expect(await visibleMembers(db, b)).toEqual([]);
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA]));
      expect((await db.admin('select team_id from public.organizer_summaries where id = $1', [sharedB]))[0].team_id).toBeNull();
    });

    it('joining again shows what is shared now, but does not re-share what was unshared', async () => {
      await id(db, b, 'join_team', await codeOfTeam(db, team));
      expect(await visibleSummaries(db, b)).toEqual(sorted([sharedA, sharedB]));
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA]));
    });

    it('removal stops access at once and the old invitation code stops working', async () => {
      expect((await call(db, b, 'share_summary', sharedB, team)).ok).toBe(true);
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA, sharedB]));
      const oldCode = await codeOfTeam(db, team);
      expect((await call(db, a, 'remove_member', team, b)).ok).toBe(true);
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA]));
      expect(await visibleSummaries(db, b)).toEqual([sharedB]);
      expect(await visibleTeams(db, b)).toEqual([]);
      expect(codeOf(await call(db, b, 'join_team', oldCode))).toBe('not_found');
      const newCode = await codeOfTeam(db, team);
      expect(newCode).not.toBe(oldCode);
      await id(db, b, 'join_team', newCode);
    });

    it('unsharing stops access at once', async () => {
      expect(await visibleSummaries(db, b)).toContain(sharedA);
      expect((await call(db, a, 'share_summary', sharedA, null)).ok).toBe(true);
      expect(await visibleSummaries(db, b)).toEqual([sharedB]);
      expect((await call(db, a, 'share_summary', sharedA, team)).ok).toBe(true);
      expect(await visibleSummaries(db, b)).toContain(sharedA);
    });

    it('a membership removed behind the functions’ back (service key) also stops access: the policy checks the owner is still in the team', async () => {
      expect((await call(db, b, 'share_summary', sharedB, team)).ok).toBe(true);
      expect(await visibleSummaries(db, a)).toContain(sharedB);
      await db.admin('delete from public.organizer_team_members where team_id = $1 and account_id = $2', [team, b]);
      // team_id 还指着这个团队，但 b 已经不是成员：a 读不到，b 也读不到 a 的。
      expect((await db.admin('select team_id from public.organizer_summaries where id = $1', [sharedB]))[0].team_id).toBe(team);
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA]));
      expect(await visibleSummaries(db, b)).toEqual([sharedB]);
      await id(db, b, 'join_team', await codeOfTeam(db, team));
    });

    it('deleting the team stops access; every summary stays with its owner, unshared', async () => {
      expect(await visibleSummaries(db, b)).toEqual(sorted([sharedA, sharedB]));
      expect((await call(db, a, 'delete_team', team)).ok).toBe(true);
      expect(await visibleSummaries(db, a)).toEqual(sorted([sharedA, privateA]));
      expect(await visibleSummaries(db, b)).toEqual([sharedB]);
      expect(await count(db, 'from public.organizer_summaries where id = any($1::uuid[]) and team_id is not null', [[sharedA, privateA, sharedB]])).toBe(0);
      expect(await count(db, 'from public.organizer_team_codes where team_id = $1', [team])).toBe(0);
    });

    it('when the owner’s account is deleted, the team goes too and the members lose access', async () => {
      const owner = await newOrganizer(db);
      const member = await newOrganizer(db);
      const t = await id(db, owner, 'create_team', 'Short-lived');
      await id(db, member, 'join_team', await codeOfTeam(db, t));
      const s = await id(db, owner, 'save_summary', 'Owner list', validSummary(), t);
      expect(await visibleSummaries(db, member)).toEqual([s]);
      await db.admin('delete from public.accounts where id = $1', [owner]);
      expect(await visibleTeams(db, member)).toEqual([]);
      expect(await visibleSummaries(db, member)).toEqual([]);
      expect(await count(db, 'from public.organizer_teams where id = $1', [t])).toBe(0);
      expect(await count(db, 'from public.organizer_summaries where id = $1', [s])).toBe(0);
    });
  });

  describe('refusals equal the ./rules mirrors, computed from the facts in the database', () => {
    it('create a team: names, then the team limit', async () => {
      const p = await newOrganizer(db);
      const names: unknown[] = [
        '',
        '   ',
        'a',
        ' a ',
        null,
        'ab', // 第 1 个团队
        'x'.repeat(81),
        '\tab', // 制表符：控制字符，不允许
        '😀'.repeat(81),
        '\u{a0}ab\u{a0}', // 不换行空格：不允许（也不算首尾空格）
        'é'.repeat(41), // 82 个码点
        '😀'.repeat(80), // 80 个码点，但没有字母或数字
        'a\u{200b}b', // 零宽空格：不允许
        'a\u{202e}bc', // 双向控制符：不允许
        '😀 ab', // 2：可以有表情，另有两个字母
        `${' '.repeat(5)}ab${' '.repeat(100)}`, // 3：去掉空格后 2 个字符
        'x'.repeat(80), // 4
        'é'.repeat(40),
        '  ab  ', // 已经 5 个（第 5 个是上一行的 é × 40）→ limit_reached
        'a', // 名字不对仍然先报 invalid_input
        '\tab',
      ];
      const seen = new Set<string | null>();
      for (const name of names) {
        const expected = createTeamRefusal({ caller: await callerOf(db, p), name, teamCount: await teamCount(db, p) });
        expect(codeOf(await call(db, p, 'create_team', name)), JSON.stringify(name)).toBe(expected);
        seen.add(expected);
      }
      expect([...seen].sort()).toEqual(['invalid_input', 'limit_reached', null].sort());
      expect(await teamCount(db, p)).toBe(ORGANIZER_LIMITS.teams_per_account);
      // 存的是去掉首尾空格的名字；被拒绝的一个也没存下。
      const stored = (await db.admin<{ name: string }>('select t.name from public.organizer_teams t join public.organizer_team_members m on m.team_id = t.id where m.account_id = $1', [p])).map((r) => r.name);
      expect(stored).toHaveLength(5);
      expect(stored.filter((n) => n === 'ab')).toHaveLength(2);
      expect(stored).toContain('😀 ab');
      expect(stored.every((n) => teamNameProblem(n) === null)).toBe(true);
    });

    // Postgres 的 text 放不下 U+0000：镜像先拒绝（bad_characters → invalid_input），./client 不发请求。
    // 真的发出去，数据库在函数运行之前就报一般错误（不是 organizer:<code>）。两边都不会存下它。
    it('a team name or title containing U+0000: the mirrors refuse it before any request; the database cannot even receive it', async () => {
      const p = await newOrganizer(db);
      const caller = await callerOf(db, p);
      const withNul = 'ab\u{0}cd';
      expect(teamNameProblem(withNul)).toBe('bad_characters');
      expect(titleProblem(withNul)).toBe('bad_characters');
      expect(createTeamRefusal({ caller, name: withNul, teamCount: 0 })).toBe('invalid_input');
      expect(saveSummaryRefusal({ caller, title: withNul, summary: validSummary(), teamMember: null, ownSummaries: 0 })).toBe('invalid_input');
      expect(await client.createTeam(restClient(db, p), withNul)).toEqual({ ok: false, code: 'invalid_input' });
      expect(await client.saveSummary(restClient(db, p), { title: withNul, summary: validSummary(), teamId: null })).toEqual({ ok: false, code: 'invalid_input' });
      expect(codeOf(await call(db, p, 'create_team', withNul))).toMatch(/0x00|null character|invalid byte sequence/i);
      expect(codeOf(await call(db, p, 'save_summary', withNul, validSummary(), null))).toMatch(/0x00|null character|invalid byte sequence/i);
      expect(await teamCount(db, p)).toBe(0);
      expect(await ownSummaries(db, p)).toBe(0);
    });

    it('join a team: unknown code, already a member, full team, team limit — in that order', async () => {
      async function joinFacts(uid: string, code: string) {
        const team = (await db.admin<{ team_id: string }>('select team_id from public.organizer_team_codes where code = $1::text::uuid', [code]))[0]?.team_id ?? null;
        return {
          caller: await callerOf(db, uid),
          codeFound: team !== null,
          alreadyMember: team !== null && (await roleOf(db, team, uid)) !== null,
          memberCount: team === null ? 0 : await memberCount(db, team),
          teamCount: await teamCount(db, uid),
        };
      }
      const seen = new Set<string | null>();
      async function join(uid: string, code: string) {
        const expected = joinTeamRefusal(await joinFacts(uid, code));
        expect(codeOf(await call(db, uid, 'join_team', code))).toBe(expected);
        seen.add(expected);
        return expected;
      }

      const owner = await newOrganizer(db);
      const full = await id(db, owner, 'create_team', 'Full team');
      const fullCode = await codeOfTeam(db, full);
      const members: string[] = [];
      for (let i = 1; i < ORGANIZER_LIMITS.members_per_team; i += 1) {
        const m = await newOrganizer(db);
        members.push(m);
        expect(await join(m, fullCode)).toBeNull();
      }
      expect(await memberCount(db, full)).toBe(ORGANIZER_LIMITS.members_per_team);

      const late = await newOrganizer(db);
      expect(await join(late, fullCode)).toBe('team_full');
      expect(await join(members[3], fullCode)).toBe('already_member');
      expect(await join(owner, fullCode)).toBe('already_member');
      expect(await join(late, NOBODY)).toBe('not_found');

      // 已经属于 5 个团队的人：满员的团队 → team_full（先查满员），没满的 → limit_reached。
      const busy = await newOrganizer(db);
      for (let i = 0; i < ORGANIZER_LIMITS.teams_per_account; i += 1) await id(db, busy, 'create_team', `Busy ${i}`);
      expect(await join(busy, fullCode)).toBe('team_full');
      const other = await newOrganizer(db);
      const open = await id(db, other, 'create_team', 'Open team');
      expect(await join(busy, await codeOfTeam(db, open))).toBe('limit_reached');

      // 换码之后旧码 → not_found，新码可以用。
      const oldCode = await codeOfTeam(db, open);
      const newCode = await id(db, other, 'reset_team_code', open);
      expect(newCode).not.toBe(oldCode);
      expect(await join(late, oldCode)).toBe('not_found');
      expect(await join(late, newCode)).toBeNull();
      expect([...seen].sort()).toEqual(['already_member', 'limit_reached', 'not_found', 'team_full', null].sort());
    });

    it('save a summary: title, then the summary, then the team, then the limit', async () => {
      const q = await newOrganizer(db);
      const own = await id(db, q, 'create_team', 'Q team');
      const other = await id(db, await newOrganizer(db), 'create_team', 'Not Q’s team');
      const teamOf = { own, other, random: NOBODY, none: null } as const;
      const seen = new Set<string | null>();
      async function save(title: unknown, summary: unknown, team: keyof typeof teamOf) {
        const t = teamOf[team];
        const expected = saveSummaryRefusal({
          caller: await callerOf(db, q),
          title,
          summary: wire(summary),
          teamMember: t === null ? null : (await roleOf(db, t, q)) !== null,
          ownSummaries: await ownSummaries(db, q),
        });
        expect(codeOf(await call(db, q, 'save_summary', title, summary, t)), `${JSON.stringify(title)} / ${team}`).toBe(expected);
        seen.add(expected);
        return expected;
      }
      const valid = validSummary();
      const small = validSummary(9);
      expect(await save('   ', ROSTER, 'none')).toBe('invalid_input');
      expect(await save(null, valid, 'none')).toBe('invalid_input');
      expect(await save('x'.repeat(81), valid, 'none')).toBe('invalid_input');
      expect(await save('ok', ROSTER, 'other')).toBe('not_summary');
      expect(await save('ok', small, 'other')).toBe('list_too_small');
      expect(await save('ok', valid, 'other')).toBe('not_member');
      expect(await save('ok', valid, 'random')).toBe('not_member');
      expect(await save(' ok ', valid, 'own')).toBeNull();
      expect(await save('x'.repeat(80), valid, 'none')).toBeNull();
      expect(await save('\t', valid, 'none')).toBe('invalid_input');
      expect(await save('A', valid, 'none')).toBe('invalid_input');
      expect(await save('a\u{feff}b', valid, 'none')).toBe('invalid_input');
      expect(await save('😀'.repeat(80), valid, 'none')).toBe('invalid_input');
      expect(await save(`${'😀'.repeat(78)}ok`, valid, 'none')).toBeNull();
      while ((await ownSummaries(db, q)) < ORGANIZER_LIMITS.summaries_per_account) await id(db, q, 'save_summary', 'filler', valid, null);
      expect(await save('ok', valid, 'none')).toBe('limit_reached');
      expect(await save('ok', valid, 'own')).toBe('limit_reached');
      expect(await save('ok', ROSTER, 'none')).toBe('not_summary');
      expect(await save('ok', valid, 'other')).toBe('not_member');
      expect(await save('', valid, 'none')).toBe('invalid_input');
      expect(await ownSummaries(db, q)).toBe(ORGANIZER_LIMITS.summaries_per_account);
      expect([...seen].sort()).toEqual(['invalid_input', 'limit_reached', 'list_too_small', 'not_member', 'not_summary', null].sort());
      // 删掉一份就能再存一份（上限是同时存在的数量）。
      const [{ id: one }] = await db.admin<{ id: string }>('select id from public.organizer_summaries where owner_id = $1 limit 1', [q]);
      expect((await call(db, q, 'delete_summary', one)).ok).toBe(true);
      expect(await save('ok', valid, 'none')).toBeNull();
    });

    it('share and delete a summary: only your own, only to a team you are in', async () => {
      const q = await newOrganizer(db);
      const r = await newOrganizer(db);
      const team = await id(db, q, 'create_team', 'Share team');
      await id(db, r, 'join_team', await codeOfTeam(db, team));
      const other = await id(db, await newOrganizer(db), 'create_team', 'Elsewhere');
      const mine = await id(db, q, 'save_summary', 'Mine', validSummary(), null);
      const theirs = await id(db, r, 'save_summary', 'Theirs', validSummary(), team);
      const seen = new Set<string | null>();
      async function share(summary: string, t: string | null) {
        const owned = (await count(db, 'from public.organizer_summaries where id = $1 and owner_id = $2', [summary, q])) === 1;
        const expected = shareSummaryRefusal({
          caller: await callerOf(db, q),
          ownSummary: owned,
          teamMember: t === null ? null : (await roleOf(db, t, q)) !== null,
        });
        expect(codeOf(await call(db, q, 'share_summary', summary, t))).toBe(expected);
        seen.add(expected);
        return expected;
      }
      expect(await share(mine, team)).toBeNull();
      expect(await share(mine, other)).toBe('not_member');
      expect(await share(mine, NOBODY)).toBe('not_member');
      expect(await share(mine, null)).toBeNull();
      expect(await share(theirs, null)).toBe('not_found');
      expect(await share(theirs, team)).toBe('not_found');
      expect(await share(NOBODY, null)).toBe('not_found');
      expect(await share(NOBODY, other)).toBe('not_found');
      expect([...seen].sort()).toEqual(['not_found', 'not_member', null].sort());
      // 删除：只能删自己的（队友分享进来的也不行）。
      expect(codeOf(await call(db, q, 'delete_summary', theirs))).toBe('not_found');
      expect(codeOf(await call(db, q, 'delete_summary', NOBODY))).toBe('not_found');
      expect(await count(db, 'from public.organizer_summaries where id = $1', [theirs])).toBe(1);
      expect((await call(db, q, 'delete_summary', mine)).ok).toBe(true);
    });

    it('leave, remove, and the owner-only actions', async () => {
      const owner = await newOrganizer(db);
      const member = await newOrganizer(db);
      const stranger = await newOrganizer(db);
      const team = await id(db, owner, 'create_team', 'Roles team');
      await id(db, member, 'join_team', await codeOfTeam(db, team));
      const seen = new Set<string | null>();
      const note = (code: string | null) => {
        seen.add(code);
        return code;
      };

      async function leave(uid: string, t: string) {
        const expected = leaveTeamRefusal({ caller: await callerOf(db, uid), role: await roleOf(db, t, uid) });
        expect(codeOf(await call(db, uid, 'leave_team', t))).toBe(expected);
        return note(expected);
      }
      async function remove(uid: string, t: string, target: string) {
        const expected = removeMemberRefusal({
          caller: await callerOf(db, uid),
          role: await roleOf(db, t, uid),
          targetIsSelf: target === uid,
          targetRole: await roleOf(db, t, target),
        });
        expect(codeOf(await call(db, uid, 'remove_member', t, target))).toBe(expected);
        return note(expected);
      }
      async function ownerAction(uid: string, name: 'team_code' | 'reset_team_code' | 'delete_team', t: string) {
        const expected = ownerActionRefusal({ caller: await callerOf(db, uid), role: await roleOf(db, t, uid) });
        expect(codeOf(await call(db, uid, name, t)), `${name}`).toBe(expected);
        return note(expected);
      }

      for (const name of ['team_code', 'reset_team_code', 'delete_team'] as const) {
        expect(await ownerAction(stranger, name, team)).toBe('not_found');
        expect(await ownerAction(stranger, name, NOBODY)).toBe('not_found');
        expect(await ownerAction(member, name, team)).toBe('not_owner');
      }
      expect(await ownerAction(owner, 'team_code', team)).toBeNull();
      expect(await ownerAction(owner, 'reset_team_code', team)).toBeNull();

      expect(await leave(owner, team)).toBe('owner_cannot_leave');
      expect(await leave(stranger, team)).toBe('not_member');
      expect(await leave(stranger, NOBODY)).toBe('not_member');

      expect(await remove(stranger, team, member)).toBe('not_found');
      expect(await remove(member, team, owner)).toBe('not_owner');
      expect(await remove(member, team, member)).toBe('not_owner');
      expect(await remove(owner, team, owner)).toBe('owner_cannot_leave');
      expect(await remove(owner, team, stranger)).toBe('not_member');
      expect(await remove(owner, team, NOBODY)).toBe('not_member');
      expect(await remove(owner, NOBODY, member)).toBe('not_found');
      expect(await remove(owner, team, member)).toBeNull();

      await id(db, member, 'join_team', await codeOfTeam(db, team));
      expect(await leave(member, team)).toBeNull();
      expect(await leave(member, team)).toBe('not_member');
      expect(await ownerAction(owner, 'delete_team', team)).toBeNull();
      expect(await ownerAction(owner, 'delete_team', team)).toBe('not_found');
      expect([...seen].sort()).toEqual(['not_found', 'not_member', 'not_owner', 'owner_cannot_leave', null].sort());
    });
  });

  describe('./client against the database', () => {
    it('a whole round: team, code, join, save, read back, leave', async () => {
      const [a, b, c] = [await newOrganizer(db), await newOrganizer(db), await newOrganizer(db)];
      const [sa, sb, sc] = [restClient(db, a), restClient(db, b), restClient(db, c)];

      const created = await client.createTeam(sa, '  Spring team  ');
      if (!created.ok) throw new Error(created.code);
      const teams = await client.fetchMyTeams(sa, a);
      expect(teams).toMatchObject({ ok: true, teams: [{ id: created.teamId, name: 'Spring team', my_role: 'owner', members: [{ account_id: a, role: 'owner' }] }] });

      const code = await client.teamCode(sa, created.teamId);
      if (!code.ok) throw new Error(code.code);
      expect(await client.resetTeamCode(sb, created.teamId)).toEqual({ ok: false, code: 'not_found' });
      expect(await client.joinTeam(sb, ` ${code.code.toUpperCase()} `)).toEqual({ ok: true, teamId: created.teamId });
      expect(await client.joinTeam(sb, code.code)).toEqual({ ok: false, code: 'already_member' });
      const bTeams = await client.fetchMyTeams(sb, b);
      expect(bTeams).toMatchObject({ ok: true, teams: [{ id: created.teamId, my_role: 'member', members: [{ account_id: a, role: 'owner' }, { account_id: b, role: 'member' }] }] });

      const protectedSummary = importedSummary(23, 8, 4);
      const cloud = cloudOf(protectedSummary);
      const saved = await client.saveSummary(sa, { title: 'Imported list', summary: cloud, teamId: created.teamId });
      if (!saved.ok) throw new Error(saved.code);
      const read = await client.fetchSummaries(sb, b);
      if (!read.ok) throw new Error(read.code);
      expect(read.summaries).toHaveLength(1);
      // A teammate gets no title, only the fixed fields for the automatic label.
      expect(read.summaries[0]).toMatchObject({ id: saved.id, team_id: created.teamId, title: null, label: { evaluation_date: EVAL, students: 23 }, mine: false });
      expect(Object.keys(read.summaries[0]).sort()).toEqual(['created_at', 'id', 'label', 'mine', 'team_id', 'title']);
      expect(JSON.stringify(read)).not.toContain('Imported list');
      expect(typeof read.summaries[0].created_at).toBe('string');
      expect(await client.fetchSummaries(sa, a)).toMatchObject({ ok: true, summaries: [{ id: saved.id, mine: true, title: 'Imported list', label: { evaluation_date: EVAL, students: 23 } }] });
      const body = await client.fetchSummary(sb, saved.id);
      if (!body.ok) throw new Error(body.code);
      expect(body.summary).toEqual(cloud);
      expect(barrierSummaryFromCloud(body.summary!)).toEqual(protectedSummary);

      expect(await client.fetchSummaries(sc, c)).toEqual({ ok: true, summaries: [] });
      expect(await client.fetchSummary(sc, saved.id)).toEqual({ ok: false, code: 'not_found' });
      expect(await client.fetchMyTeams(sc, c)).toEqual({ ok: true, teams: [] });
      expect(await client.shareSummary(sc, saved.id, null)).toEqual({ ok: false, code: 'not_found' });

      expect(await client.leaveTeam(sa, created.teamId)).toEqual({ ok: false, code: 'owner_cannot_leave' });
      expect(await client.leaveTeam(sb, created.teamId)).toEqual({ ok: true });
      expect(await client.fetchSummaries(sb, b)).toEqual({ ok: true, summaries: [] });
      expect(await client.fetchSummary(sb, saved.id)).toEqual({ ok: false, code: 'not_found' });
      expect(await client.fetchMyTeams(sb, b)).toEqual({ ok: true, teams: [] });

      expect(await client.removeMember(sa, created.teamId, b)).toEqual({ ok: false, code: 'not_member' });
      expect(await client.shareSummary(sa, saved.id, null)).toEqual({ ok: true });
      expect(await client.deleteSummary(sa, saved.id)).toEqual({ ok: true });
      expect(await client.deleteTeam(sa, created.teamId)).toEqual({ ok: true });
      expect(await client.fetchMyTeams(sa, a)).toEqual({ ok: true, teams: [] });
    });

    it('outcome statistics through the client: an empty closed month is fully suppressed; the open month is refused', async () => {
      const a = restClient(db, await newOrganizer(db));
      const month = await client.fetchOutcomeMonth(a, '2001-01');
      expect(month).toMatchObject({ ok: true, aggregate: { suppressed: true, record_count: { suppressed: true } } });
      expect(await client.fetchOutcomeMonths(a)).toEqual({ ok: true, periods: [] });
      expect(await client.fetchOutcomeMonth(a, '9999-12')).toEqual({ ok: false, code: 'period_not_closed' });
    });

    it('callers who are not organizers get the code (anon: a permission error, reported as error)', async () => {
      const studentId = await db.newAccount('18_plus', ['student']);
      const student = restClient(db, studentId);
      const anon = restClient(db, null);
      expect(await client.createTeam(student, 'Team')).toEqual({ ok: false, code: 'not_organizer' });
      expect(await client.fetchSummaries(student, studentId)).toEqual({ ok: true, summaries: [] });
      expect(await client.fetchOutcomeMonths(student)).toEqual({ ok: false, code: 'not_organizer' });
      // 离开团队、删除汇总不看角色：没有这个团队 / 汇总。
      expect(await client.leaveTeam(student, NOBODY)).toEqual({ ok: false, code: 'not_member' });
      expect(await client.deleteSummary(student, NOBODY)).toEqual({ ok: false, code: 'not_found' });
      expect(await client.createTeam(anon, 'Team')).toEqual({ ok: false, code: 'error' });
      expect(await client.fetchSummaries(anon, NOBODY)).toEqual({ ok: false, code: 'error' });
      expect(await client.fetchMyTeams(anon, NOBODY)).toEqual({ ok: false, code: 'error' });
    });
  });
});

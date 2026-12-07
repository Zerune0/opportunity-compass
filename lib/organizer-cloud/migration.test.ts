/**
 * 主办方的两个迁移（supabase/migrations/organizer_000*.sql）与 TypeScript 的一致性：只读 SQL 文本，不跑数据库。
 * - 全部 `raise exception 'organizer:<code>'` 的代码集合 = ORGANIZER_ERROR_CODES；organizer_limit() = ORGANIZER_LIMITS；
 * - organizer_summary_guard 的格子键清单（`-- summary-keys:begin` 与 `-- summary-keys:end` 之间，一行一个）
 *   = ./summary-keys 的 ORGANIZER_SUMMARY_KEYS（同样的顺序）；guard 里的键集合、版本、档宽（数字都按文字比）、整份的字节上限、
 *   名单上限和「对数 = 学生数 × 机会数」、档位上限、格子上限、最少学生数 = ./summary；汇总只在 insert 时检查，update 只能改 team_id；
 * - 团队角色、团队名和标题的长度 = ./rules；organizer_text_problem 的三个正则的码点范围 = TEXT_FORBIDDEN_RANGES、
 *   TEXT_COMBINING_RANGES（连着最多 TEXT_MAX_COMBINING_RUN 个）、TEXT_LETTER_RANGES；
 * - 不再是主办方时的触发器（organizer_accounts_lost_organizer）的条件与 organizer_is_organizer 相同，清理在 organizer_drop_access，
 *   文件末尾的补做用同一个函数；离开团队、删除汇总只做 organizer_account_caller()（不看角色），其余客户端函数先做
 *   organizer_caller()；锁账号行的函数在拿到锁之后再查一次角色（并发只能看源码，PGlite 只有一个连接）；
 * - organizer_outcome_keys 的阶段和类别清单 = OUTCOME_STAGES、OPPORTUNITY_CATEGORIES（字节序），也与 0003 的守卫相同；
 *   最小组规模、每格上限、压制值、返回 JSON 的键 = lib/outcomes；月份写法与 isOutcomePeriod 相同；14 小时、24 个月；
 * - 惯例：每张表开 RLS、先收回 anon / authenticated 的全部权限再只授权 select；策略都是 for select to authenticated、
 *   除了「自己读自己存的汇总」都要求 organizer_is_organizer()；邀请码表没有任何授权和策略；文件 1 末尾的补做；每个函数 `set search_path = ''`、收回 public 和 anon 的执行权限，
 *   内部函数和触发器函数连 authenticated 也收回；客户端函数是 security definer、第一件事是检查调用者；
 *   可以重复运行（if not exists / or replace / 先 drop 再 create）；不引用 connect_* 的任何东西；
 * - ./client 调用的每个函数和每张表都存在，参数名、列名与 SQL 相同（PostgREST 按名字对参数）。
 * 失败时：要么 SQL 改了没同步 TS，要么 TS 改了没写新迁移——两边要一起改。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { BAND_WIDTH } from '../joint/bands';
import { OUTCOME_CELL_CAP, OUTCOME_MIN_GROUP_SIZE, OUTCOME_SUMMARY_SCHEMA_VERSION, SUPPRESSED, aggregateOutcomeSummaries } from '../outcomes';
import { OUTCOME_STAGES } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import {
  createTeam,
  deleteSummary,
  deleteTeam,
  fetchMyTeams,
  fetchOutcomeMonth,
  fetchOutcomeMonths,
  fetchSummaries,
  fetchSummary,
  joinTeam,
  leaveTeam,
  removeMember,
  resetTeamCode,
  saveSummary,
  shareSummary,
  teamCode,
} from './client';
import {
  ORGANIZER_ERROR_CODES,
  ORGANIZER_LIMITS,
  ORGANIZER_TEXT,
  TEAM_ROLES,
  TEXT_COMBINING_RANGES,
  TEXT_FORBIDDEN_RANGES,
  TEXT_LETTER_RANGES,
  TEXT_MAX_COMBINING_RUN,
  TEXT_MIN_LETTERS,
  isOutcomePeriod,
  type CodePointRange,
} from './rules';
import {
  ORGANIZER_LIST_MAX,
  ORGANIZER_SUMMARY_KIND,
  ORGANIZER_SUMMARY_MAX_CELLS,
  ORGANIZER_SUMMARY_MAX_SIZE,
  ORGANIZER_SUMMARY_MIN_STUDENTS,
  ORGANIZER_SUMMARY_SCHEMA_VERSION,
  isOrganizerCloudSummary,
  type OrganizerCloudSummary,
} from './summary';
import { ORGANIZER_SUMMARY_KEYS } from './summary-keys';
import { outcomeSummary } from './test-fixtures';

// ───────────────────────────── 读 SQL ─────────────────────────────

const MIGRATIONS = join(__dirname, '../../supabase/migrations');
const FILE_1 = 'organizer_0001_teams_and_summaries.sql';
const FILE_2 = 'organizer_0002_outcome_stats.sql';

const RAW_1 = readFileSync(join(MIGRATIONS, FILE_1), 'utf8').replace(/\r\n/g, '\n');
const RAW_2 = readFileSync(join(MIGRATIONS, FILE_2), 'utf8').replace(/\r\n/g, '\n');
const RAW_0003 = readFileSync(join(MIGRATIONS, '0003_outcome_submissions.sql'), 'utf8').replace(/\r\n/g, '\n');

/** 去掉 `--` 注释：注释里的示例（如 'organizer:<代码>'、connect_*）不算语句。这两个文件的字符串里没有 `--`。 */
const stripComments = (s: string) => s.replace(/--[^\n]*/g, '');

const SQL_1 = stripComments(RAW_1);
const SQL_2 = stripComments(RAW_2);
const SQL = `${SQL_1}\n${SQL_2}`;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 把一段 SQL 写法变成正则：空白可多可少，`#` 是一个整数（捕获）。 */
function pattern(text: string, flags = 'g'): RegExp {
  const parts = text.split('#').map((p) => escapeRe(p).replace(/\s+/g, '\\s+'));
  return new RegExp(parts.join('(\\d+)'), flags);
}

/** text 里 pattern 的每一处匹配的数字。 */
function numbersOf(text: string, sqlText: string): number[][] {
  return [...text.matchAll(pattern(sqlText))].map((m) => m.slice(1).map(Number));
}

/** 单引号里的字符串。 */
const literals = (s: string) => [...s.matchAll(/'([^']*)'/g)].map((m) => m[1]);

/** 按 collate "C"（字节序）排序。 */
const byteOrder = (xs: readonly string[]) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

function tableBlock(name: string): string {
  const m = SQL.match(new RegExp(`create table if not exists public\\.${name} \\(([\\s\\S]*?)\\n\\);`));
  if (!m) throw new Error(`table ${name} not found`);
  return m[1];
}

/** 表的列名（每行第一个词，跳过 primary key 之类的表约束）。 */
function columnsOf(table: string): string[] {
  return tableBlock(table)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !/^(primary key|unique|check|constraint|foreign key)\b/.test(l))
    .map((l) => l.split(/\s+/)[0]);
}

interface SqlFunction {
  name: string;
  file: string;
  /** 输入参数的名字和类型（不含 out 参数）。 */
  params: { name: string; type: string }[];
  /** `create or replace function` 到函数体开始的 `$$` 之间。 */
  header: string;
  body: string;
  returnsTrigger: boolean;
}

function functionsIn(sql: string, file: string): SqlFunction[] {
  return [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)\$\$([\s\S]*?)\$\$;/g)].map((m) => ({
    name: m[1],
    file,
    params: m[2]
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p !== '' && !/^out\s/.test(p))
      .map((p) => {
        const [name, ...type] = p.split(/\s+/);
        return { name, type: type.join(' ') };
      }),
    header: m[3],
    body: m[4],
    returnsTrigger: /returns\s+trigger\b/.test(m[3]),
  }));
}

const FUNCTIONS: SqlFunction[] = [...functionsIn(SQL_1, FILE_1), ...functionsIn(SQL_2, FILE_2)];

function fn(name: string): SqlFunction {
  const found = FUNCTIONS.filter((f) => f.name === name);
  if (found.length !== 1) throw new Error(`function ${name}: found ${found.length}`);
  return found[0];
}

const signature = (f: SqlFunction) => `public.${f.name}(${f.params.map((p) => p.type).join(', ')})`;

/** 函数体里 `<name> constant text[] := array[...]` 的清单。 */
function constantArray(body: string, name: string): string[] {
  const m = body.match(new RegExp(`${name} constant text\\[\\] := array\\[([^\\]]*)\\]`));
  if (!m) throw new Error(`${name} not found`);
  return literals(m[1]);
}

/** 客户端可以调用的函数（授权给 authenticated）。 */
const CLIENT_FUNCTIONS = [
  'organizer_create_team',
  'organizer_team_code',
  'organizer_reset_team_code',
  'organizer_join_team',
  'organizer_leave_team',
  'organizer_remove_member',
  'organizer_delete_team',
  'organizer_save_summary',
  'organizer_share_summary',
  'organizer_delete_summary',
  'organizer_my_summary_titles',
  'organizer_outcome_month',
  'organizer_outcome_months',
];
/** 不要求主办方角色的客户端函数（只检查登录和账号）：任何人都能把自己的东西拿出来（自己的标题也能读）。 */
const ACCOUNT_ONLY = ['organizer_leave_team', 'organizer_delete_summary', 'organizer_my_summary_titles'];
/** 策略里用、所以登录用户可以执行的辅助函数（只能查到调用者自己），以及上限。 */
const POLICY_HELPERS = ['organizer_is_organizer', 'organizer_is_member', 'organizer_limit'];
/** 只在函数内部用的函数：客户端不能执行。 */
const INTERNAL = [
  'organizer_account_caller',
  'organizer_caller',
  'organizer_drop_access',
  'organizer_text_problem',
  'organizer_summary_guard',
  'organizer_outcome_keys',
  'organizer_outcome_summary_ok',
  'organizer_outcome_band',
  'organizer_outcome_cell',
  'organizer_outcome_counted',
  'organizer_outcome_aggregate',
  'organizer_outcome_frozen',
];
/** 触发器函数。 */
const TRIGGERS = ['organizer_team_members_owner_gone', 'organizer_summaries_guard', 'organizer_accounts_lost_organizer', 'organizer_outcome_snapshots_guard'];

const TABLES_1 = ['organizer_teams', 'organizer_team_members', 'organizer_team_codes', 'organizer_summaries'];
const TABLES = [...TABLES_1, 'organizer_outcome_month_snapshots'];

/** 一份合法的云端汇总（全部是 0 档，学生 10 名）。 */
const VALID_SUMMARY: OrganizerCloudSummary = {
  schema_version: 1,
  kind: 'imported_barrier_summary',
  evaluation_date: '2026-11-30',
  band_width: 10,
  list: { students: 10, opportunities: 1, pairs: 10 },
  cells: ORGANIZER_SUMMARY_KEYS.map((key) => ({ key, band: { kind: 'zero' } })),
};

// ───────────────────────────── 测试 ─────────────────────────────

describe('organizer migrations: the text parses as expected', () => {
  it('finds every function exactly once, each in one of the four groups', () => {
    const names = FUNCTIONS.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
    expect(byteOrder(names)).toEqual(byteOrder([...CLIENT_FUNCTIONS, ...POLICY_HELPERS, ...INTERNAL, ...TRIGGERS]));
  });

  it('finds the four tables of the first file, and the one snapshot table of the second', () => {
    expect(byteOrder([...SQL_1.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]))).toEqual(byteOrder(TABLES_1));
    expect([...SQL_2.matchAll(/create\s+table if not exists public\.(\w+)/g)].map((m) => m[1])).toEqual(['organizer_outcome_month_snapshots']);
    expect((SQL.match(/create\s+table/g) ?? []).length).toBe(TABLES.length);
  });
});

describe('error codes and limits', () => {
  it('every raise is exactly `raise exception \'organizer:<code>\'`', () => {
    const raises = [...SQL.matchAll(/raise\s+exception\s+([^;]*);/g)].map((m) => m[1]);
    expect(raises.length).toBeGreaterThan(30);
    for (const r of raises) expect(r, r).toMatch(/^'organizer:[a-z_]+'$/);
  });

  it('the codes raised across the two files are exactly ORGANIZER_ERROR_CODES', () => {
    const codes = new Set([...SQL.matchAll(/raise exception 'organizer:([a-z_]+)'/g)].map((m) => m[1]));
    expect(byteOrder([...codes])).toEqual(byteOrder(ORGANIZER_ERROR_CODES));
  });

  it('organizer_limit() returns exactly ORGANIZER_LIMITS, and is immutable', () => {
    const f = fn('organizer_limit');
    const found = Object.fromEntries([...f.body.matchAll(/when '(\w+)' then (\d+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(found).toEqual(ORGANIZER_LIMITS);
    expect(f.header).toMatch(/\bimmutable\b/);
  });

  it('every organizer_limit(...) call names a known limit, and every limit is used', () => {
    const used = [...SQL.matchAll(/organizer_limit\('(\w+)'\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const u of used) expect(Object.keys(ORGANIZER_LIMITS)).toContain(u);
    expect(byteOrder([...new Set(used)])).toEqual(byteOrder(Object.keys(ORGANIZER_LIMITS)));
  });
});

describe('the summary guard uses the same rules as ./summary', () => {
  const guard = fn('organizer_summary_guard');

  it('the key list between the markers equals ORGANIZER_SUMMARY_KEYS, one per line, in the same order', () => {
    const m = RAW_1.match(/summary_keys constant text\[\] := array\[\n\s*-- summary-keys:begin\n([\s\S]*?)\n\s*-- summary-keys:end\n\s*\];/);
    expect(m).not.toBeNull();
    const lines = m![1].split('\n');
    const keys = lines.map((line, i) => {
      const k = line.match(/^\s*'([a-z0-9_.]+)'(,?)$/);
      expect(k, line).not.toBeNull();
      expect(k![2], `comma after line ${i + 1}`).toBe(i === lines.length - 1 ? '' : ',');
      return k![1];
    });
    expect(keys).toEqual([...ORGANIZER_SUMMARY_KEYS]);
    // 只有一处写了清单。
    expect(RAW_1.match(/-- summary-keys:begin/g)).toHaveLength(1);
    expect(RAW_1.match(/-- summary-keys:end/g)).toHaveLength(1);
  });

  it('the key list is checked by membership and its length is the number of cells', () => {
    expect(guard.body).toMatch(/not \(v_key = any \(summary_keys\)\) or v_key = any \(v_seen\)/);
    expect(guard.body).toMatch(/jsonb_array_length\(s -> 'cells'\) <> cardinality\(summary_keys\)/);
  });

  it('top-level keys, list keys, cell keys and the three band shapes', () => {
    const sample = VALID_SUMMARY as unknown as Record<string, Record<string, unknown>>;
    const arrays = [...guard.body.matchAll(/array\[('[^\]]*')\]/g)].map((m) => literals(m[1]));
    expect(arrays).toContainEqual(byteOrder(Object.keys(sample)));
    expect(arrays).toContainEqual(byteOrder(Object.keys(sample.list)));
    expect(arrays).toContainEqual(['band', 'key']);
    expect(arrays).toContainEqual(['kind']);
    expect(arrays).toContainEqual(['kind', 'limit']);
    expect(arrays).toContainEqual(['high', 'kind', 'low']);
    expect(guard.body).toContain(`v_band -> 'kind' = '"zero"'::jsonb`);
    expect(guard.body).toContain(`v_band -> 'kind' = '"fewer_than"'::jsonb`);
    expect(guard.body).toContain(`v_band -> 'kind' = '"range"'::jsonb`);
  });

  it('schema version, kind and band width; every number is compared as text, never with jsonb =', () => {
    expect(guard.body).toContain(
      `jsonb_typeof(s -> 'schema_version') is distinct from 'number' or (s ->> 'schema_version') is distinct from '${ORGANIZER_SUMMARY_SCHEMA_VERSION}'`,
    );
    expect(guard.body).toContain(`s -> 'kind' is distinct from '"${ORGANIZER_SUMMARY_KIND}"'::jsonb`);
    expect(numbersOf(guard.body, `jsonb_typeof(s -> 'band_width') is distinct from 'number' or (s ->> 'band_width') is distinct from '#'`)).toEqual([
      [BAND_WIDTH],
    ]);
    expect(numbersOf(guard.body, `jsonb_typeof(v_band -> 'limit') = 'number' and (v_band ->> 'limit') = '#'`)).toEqual([[BAND_WIDTH]]);
    // jsonb 的 = 不看写法（10.0 = 10），所以数字不能写成 '<数字>'::jsonb 来比。
    expect(guard.body).not.toMatch(/'-?[0-9.e+]+'::jsonb/);
  });

  it(`the whole summary is at most ORGANIZER_SUMMARY_MAX_SIZE (${ORGANIZER_SUMMARY_MAX_SIZE}) bytes of jsonb text, checked before anything else`, () => {
    expect(numbersOf(guard.body, 'if octet_length(s::text) > # then')).toEqual([[ORGANIZER_SUMMARY_MAX_SIZE]]);
    expect(guard.body.indexOf('octet_length(s::text)')).toBeLessThan(guard.body.indexOf(`'organizer:`));
    expect(guard.body).toMatch(/s jsonb := p_summary;/);
  });

  it('list sizes: integers written without a decimal point or exponent, within ORGANIZER_LIST_MAX, pairs = students × opportunities', () => {
    // 这里的 SQL 自己含有 `#>>`，不能用 pattern() 的 `#` 占位符。
    const found = [...guard.body.matchAll(/jsonb_typeof\(n\) is distinct from 'number' or \(n #>> '\{\}'\) !~ '\^\[0-9\]\{1,(\d+)\}\$'/g)];
    expect(found.map((m) => Number(m[1]))).toEqual([String(ORGANIZER_LIST_MAX.pairs).length]);
    expect(numbersOf(guard.body, `(v_list ->> 'students')::integer > #`)).toEqual([[ORGANIZER_LIST_MAX.students]]);
    expect(numbersOf(guard.body, `(v_list ->> 'opportunities')::integer > #`)).toEqual([[ORGANIZER_LIST_MAX.opportunities]]);
    expect(guard.body).toContain(`(v_list ->> 'pairs')::bigint <> (v_list ->> 'students')::bigint * (v_list ->> 'opportunities')::bigint`);
    expect(ORGANIZER_LIST_MAX.pairs).toBe(ORGANIZER_LIST_MAX.students * ORGANIZER_LIST_MAX.opportunities);
  });

  it('range bands: low a multiple of the band width between the band width and the pairs cap, high = low + width − 1', () => {
    expect(numbersOf(guard.body, `v_low >= # and v_low <= # and v_low % # = 0 and (v_band ->> 'high')::integer = v_low + #`)).toEqual([
      [BAND_WIDTH, ORGANIZER_LIST_MAX.pairs, BAND_WIDTH, BAND_WIDTH - 1],
    ]);
    // low 和 high 的写法：2–8 位数字（10 ≤ low ≤ 10,000,000，high ≤ 10,000,009）。
    expect(numbersOf(guard.body, `(v_band ->> 'low') ~ '^[0-9]{#,#}$'`)).toEqual([[2, String(ORGANIZER_LIST_MAX.pairs).length]]);
    expect(numbersOf(guard.body, `(v_band ->> 'high') ~ '^[0-9]{#,#}$'`)).toEqual([[2, String(ORGANIZER_LIST_MAX.pairs + 9).length]]);
  });

  it(`at most ${ORGANIZER_SUMMARY_MAX_CELLS} cells, and the key list fits`, () => {
    expect(numbersOf(guard.body, 'cardinality(summary_keys) > #')).toEqual([[ORGANIZER_SUMMARY_MAX_CELLS]]);
    expect(ORGANIZER_SUMMARY_KEYS.length).toBeLessThanOrEqual(ORGANIZER_SUMMARY_MAX_CELLS);
  });

  it(`list_too_small below ${ORGANIZER_SUMMARY_MIN_STUDENTS} students, checked last`, () => {
    expect(numbersOf(guard.body, `if (v_list ->> 'students')::integer < # then raise exception 'organizer:list_too_small';`)).toEqual([
      [ORGANIZER_SUMMARY_MIN_STUDENTS],
    ]);
    const lastNotSummary = guard.body.lastIndexOf(`'organizer:not_summary'`);
    expect(guard.body.indexOf(`'organizer:list_too_small'`)).toBeGreaterThan(lastNotSummary);
  });

  it('the guard runs on every insert of organizer_summaries, whoever writes; an update may change team_id and nothing else', () => {
    expect(SQL_1).toContain('create trigger organizer_summaries_guard before insert or update on public.organizer_summaries');
    const body = fn('organizer_summaries_guard').body;
    expect(body).toMatch(/if tg_op = 'INSERT' then\s+perform public\.organizer_summary_guard\(new\.summary\);\s+new\.created_at := now\(\);\s+return new;\s+end if;/);
    expect(body.match(/organizer_summary_guard/g)).toHaveLength(1);
    expect(fn('organizer_save_summary').body).toContain('perform public.organizer_summary_guard(p_summary);');
    // update：除了 team_id，每一列都比对（summary 按文字比），有一列不同就拒绝。
    const update = body.slice(body.indexOf('end if;'));
    const compared = [...update.matchAll(/new\.(\w+)(::text)? is distinct from old\.(\w+)(::text)?/g)].map((m) => {
      expect(m[1]).toBe(m[3]);
      expect(m[2]).toBe(m[4]);
      return m[1];
    });
    expect(byteOrder(compared)).toEqual(byteOrder(columnsOf('organizer_summaries').filter((c) => c !== 'team_id')));
    expect(update).toContain('new.summary::text is distinct from old.summary::text');
    expect(update).toMatch(/then\s+raise exception 'organizer:invalid_input';/);
  });

  it('the summary the TS side builds for these tests is itself valid', () => {
    expect(isOrganizerCloudSummary(VALID_SUMMARY)).toBe(true);
  });
});

describe('team roles and text lengths equal ./rules', () => {
  it('team roles', () => {
    const m = tableBlock('organizer_team_members').match(/check \(role in \(([^)]*)\)\)/);
    expect(m).not.toBeNull();
    expect(literals(m![1])).toEqual([...TEAM_ROLES]);
    expect(SQL_1).toContain(`create unique index if not exists organizer_team_members_one_owner on public.organizer_team_members (team_id) where role = 'owner';`);
  });

  const T = ORGANIZER_TEXT;
  const CASES: [where: string, sqlText: string, expected: number[]][] = [
    ['organizer_teams', 'check (char_length(btrim(name)) between # and #)', [T.team_name_min, T.team_name_max]],
    ['organizer_summaries', 'check (char_length(btrim(title)) between # and #)', [T.title_min, T.title_max]],
    ['organizer_create_team', 'if public.organizer_text_problem(p_name, #, #) is not null then', [T.team_name_min, T.team_name_max]],
    ['organizer_save_summary', 'if public.organizer_text_problem(p_title, #, #) is not null then', [T.title_min, T.title_max]],
  ];

  it.each(CASES)('%s: %s', (where, sqlText, expected) => {
    const text = FUNCTIONS.some((f) => f.name === where) ? fn(where).body : tableBlock(where);
    expect(numbersOf(text, sqlText)).toEqual([expected]);
  });

  it('every char_length and every organizer_text_problem call in the SQL is one of the cases above, or inside organizer_text_problem', () => {
    const inside = fn('organizer_text_problem').body;
    const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
    const counted = (re: RegExp) => CASES.reduce((n, [, sqlText]) => n + count(sqlText, re), 0);
    expect(count(SQL, /char_length\(/g) - count(inside, /char_length\(/g)).toBe(counted(/char_length\(/g));
    // 调用（不算定义本身 organizer_text_problem(p_text text, …)）。
    expect(count(SQL, /organizer_text_problem\((?!p_text text)/g) - count(SQL, /on function public\.organizer_text_problem\(/g)).toBe(
      counted(/organizer_text_problem\(/g),
    );
  });

  /** 方括号表达式里的字符（`\uXXXX`、`\UXXXXXXXX` 或一个 ASCII 字符）和范围 → 码点范围。 */
  function bracketRanges(text: string): CodePointRange[] {
    const atoms = [...text.matchAll(/\\u([0-9A-F]{4})|\\U([0-9A-F]{8})|(-)|([0-9A-Za-z])/g)];
    expect(atoms.map((m) => m[0]).join('')).toBe(text);
    const out: [number, number][] = [];
    for (let i = 0; i < atoms.length; i++) {
      const cp = (m: RegExpMatchArray) => (m[4] !== undefined ? m[4].codePointAt(0)! : parseInt(m[1] ?? m[2], 16));
      expect(atoms[i][3]).toBeUndefined();
      if (atoms[i + 1]?.[3] === '-') {
        out.push([cp(atoms[i]), cp(atoms[i + 2])]);
        i += 2;
      } else {
        out.push([cp(atoms[i]), cp(atoms[i])]);
      }
    }
    return out;
  }

  it('organizer_text_problem: the forbidden characters, the combining marks and the letters are exactly TEXT_FORBIDDEN_RANGES, TEXT_COMBINING_RANGES and TEXT_LETTER_RANGES', () => {
    const body = fn('organizer_text_problem').body;
    const forbidden = body.match(/when p_text ~ '\[([^\]']*)\]'\s+then 'bad_characters'/);
    const combining = body.match(/when p_text ~ '\[([^\]']*)\]\{(\d+)\}'\s+then 'bad_characters'/);
    const letters = body.match(/char_length\(regexp_replace\(p_text, '\[\^([^\]']*)\]', '', 'g'\)\) < (\d+)\s+then 'bad_characters'/);
    expect(forbidden).not.toBeNull();
    expect(combining).not.toBeNull();
    expect(letters).not.toBeNull();
    expect(bracketRanges(forbidden![1])).toEqual(TEXT_FORBIDDEN_RANGES);
    expect(bracketRanges(combining![1])).toEqual(TEXT_COMBINING_RANGES);
    expect(Number(combining![2])).toBe(TEXT_MAX_COMBINING_RUN + 1);
    expect(bracketRanges(letters![1])).toEqual(TEXT_LETTER_RANGES);
    expect(Number(letters![2])).toBe(TEXT_MIN_LETTERS);
    // 顺序与 ./rules 相同：不允许的字符 → 组合符号连着太多 → 字母或数字太少。
    expect(forbidden!.index!).toBeLessThan(combining!.index!);
    expect(combining!.index!).toBeLessThan(letters!.index!);
  });

  it('organizer_text_problem: missing → too_short → too_long → bad_characters, on the text trimmed of spaces like btrim in ./rules', () => {
    const f = fn('organizer_text_problem');
    expect(f.header).toMatch(/\bimmutable\b/);
    expect(literals(f.body.replace(/'\[[^']*\](\{\d+\})?'|''/g, '')).filter((l) => !['g'].includes(l))).toEqual([
      'missing',
      'too_short',
      'too_long',
      'bad_characters',
      'bad_characters',
      'bad_characters',
    ]);
    expect(f.body).toContain('when p_text is null then');
    expect(f.body).toContain('when char_length(btrim(p_text)) < p_min then');
    expect(f.body).toContain('when char_length(btrim(p_text)) > p_max then');
  });

  it('the functions trim with btrim (spaces only, like ./rules) and store the trimmed text', () => {
    expect(fn('organizer_create_team').body).toContain('v_name text := btrim(p_name);');
    expect(fn('organizer_create_team').body).toContain('insert into public.organizer_teams (name) values (v_name)');
    expect(fn('organizer_save_summary').body).toContain('v_title text := btrim(p_title);');
    expect(fn('organizer_save_summary').body).toMatch(/values \(v_uid, p_team, v_title, p_summary\)/);
  });
});

describe('outcome statistics use the same lists and numbers as lib/outcomes', () => {
  const keys = fn('organizer_outcome_keys');
  const month = fn('organizer_outcome_month');
  const months = fn('organizer_outcome_months');
  const ok = fn('organizer_outcome_summary_ok');
  const aggregate = fn('organizer_outcome_aggregate');
  const cell = fn('organizer_outcome_cell');
  const band = fn('organizer_outcome_band');
  const counted = fn('organizer_outcome_counted');
  const frozen = fn('organizer_outcome_frozen');

  it('stage keys equal OUTCOME_STAGES and category keys equal OPPORTUNITY_CATEGORIES, in byte order, as in 0003', () => {
    expect(constantArray(keys.body, 'stage_keys')).toEqual(byteOrder(OUTCOME_STAGES));
    expect(constantArray(keys.body, 'category_keys')).toEqual(byteOrder(OPPORTUNITY_CATEGORIES));
    expect(constantArray(keys.body, 'stage_keys')).toEqual(constantArray(RAW_0003, 'stage_keys'));
    expect(constantArray(keys.body, 'category_keys')).toEqual(constantArray(RAW_0003, 'category_keys'));
  });

  it('the two sources, written once in each function that needs them', () => {
    expect(constantArray(ok.body, 'source_keys')).toEqual(['self_reported', 'simulated']);
    expect(constantArray(aggregate.body, 'source_keys')).toEqual(['self_reported', 'simulated']);
  });

  it('the summary check has the top-level keys and schema version of AnonymizedOutcomeSummary', () => {
    const sample = outcomeSummary('2026-01', () => 0);
    expect(ok.body).toContain(`array[${byteOrder(Object.keys(sample)).map((k) => `'${k}'`).join(', ')}]`);
    expect(ok.body).toContain(`s -> 'schema_version' is distinct from '${OUTCOME_SUMMARY_SCHEMA_VERSION}'::jsonb`);
  });

  it('minimum group size, cell cap and the suppressed value', () => {
    expect(numbersOf(aggregate.body, 'min_group constant integer := #;')).toEqual([[OUTCOME_MIN_GROUP_SIZE]]);
    expect(numbersOf(cell.body, 'min_group constant integer := #;')).toEqual([[OUTCOME_MIN_GROUP_SIZE]]);
    expect(numbersOf(aggregate.body, 'cell_cap constant integer := #;')).toEqual([[OUTCOME_CELL_CAP]]);
    const m = aggregate.body.match(/suppressed constant jsonb := '([^']*)'::jsonb;/);
    expect(JSON.parse(m![1])).toEqual(SUPPRESSED);
    for (const s of cell.body.matchAll(/return '([^']*)'::jsonb;/g)) expect(JSON.parse(s[1])).toEqual(SUPPRESSED);
    // 列出的月份 = 快照没有整份压制的月份（快照里的结果就是 organizer_outcome_month 返回的）。
    expect(months.body).toContain(`s.result -> 'suppressed' = 'false'::jsonb`);
    expect(months.body).not.toMatch(/having count/);
  });

  it('the cell rule is the one of aggregateOutcomeSummaries: zero band, fewer than 10 contributors hidden, 1 to 9 non-contributors hidden, else the band', () => {
    const at = (s: string) => cell.body.indexOf(s);
    expect(at('if p_too_few then')).toBeGreaterThan(0);
    expect(at('if v_contributors = 0 then\n    return public.organizer_outcome_band(0);')).toBeGreaterThan(at('if p_too_few then'));
    expect(at('if v_contributors < min_group then')).toBeGreaterThan(at('if v_contributors = 0 then'));
    expect(at('if p_count - v_contributors between 1 and min_group - 1 then')).toBeGreaterThan(at('if v_contributors < min_group then'));
    expect(at('return public.organizer_outcome_band((p_stat ->> 1)::numeric::bigint);')).toBeGreaterThan(at('between 1 and min_group - 1'));
    // 档位与 lib/joint/bands 的 bandCount 相同（宽度 10）。
    expect(band.body).toContain(`when p_n = 0 then jsonb_build_object('kind', 'zero')`);
    expect(band.body).toContain(`when p_n < 10 then jsonb_build_object('kind', 'fewer_than', 'limit', 10)`);
    expect(band.body).toContain(`else jsonb_build_object('kind', 'range', 'low', (p_n / 10) * 10, 'high', (p_n / 10) * 10 + 9)`);
  });

  it('only submissions from accounts created, and with a share_outcomes consent given, before the month began are counted', () => {
    expect(counted.body).toContain(`v_start_date := (p_period || '-01')::date;`);
    expect(counted.body).toContain(`v_start := v_start_date::timestamp at time zone 'utc';`);
    expect(counted.body).toContain('and a.created_at < v_start');
    expect(counted.body).toContain(`c.document = 'share_outcomes'`);
    expect(counted.body).toContain('c.withdrawn_on is null');
    expect(counted.body).toContain('c.accepted_on < v_start_date');
    expect(aggregate.body).toContain('from public.organizer_outcome_counted(p_period) as c(summary)');
    expect(aggregate.body).not.toContain('public.outcome_submissions');
  });

  it('a closed month is computed once and served from the snapshot from then on; the snapshot table is insert-only and not granted', () => {
    expect(month.body).toMatch(/return public\.organizer_outcome_frozen\(p_period\);\nend;\n$/);
    expect(frozen.body.indexOf('from public.organizer_outcome_month_snapshots s where s.period = p_period')).toBeLessThan(frozen.body.indexOf('organizer_outcome_aggregate'));
    expect(frozen.body).toContain('on conflict (period) do nothing');
    expect(months.body).toContain('perform public.organizer_outcome_frozen(v_period);');
    const guard = fn('organizer_outcome_snapshots_guard');
    expect(SQL_2).toMatch(/create trigger organizer_outcome_snapshots_guard before insert or update or delete on public\.organizer_outcome_month_snapshots/);
    expect(guard.body).toMatch(/if tg_op = 'INSERT' then[\s\S]*return new;\s+end if;\s+raise exception 'organizer:invalid_input';/);
    expect(SQL).not.toMatch(/create policy [^;]* on public\.organizer_outcome_month_snapshots/);
    expect(SQL).not.toMatch(/grant [^;]* on public\.organizer_outcome_month_snapshots/);
  });

  it('the returned JSON has exactly the keys of OutcomeAggregate; each stage has verified: null', () => {
    const block = aggregate.body.slice(aggregate.body.indexOf('return jsonb_build_object('));
    const returned = [...block.slice(0, block.indexOf('\n  );')).matchAll(/\n\s*'(\w+)',/g)].map((m) => m[1]);
    expect(byteOrder(returned)).toEqual(byteOrder(Object.keys(aggregateOutcomeSummaries([]))));
    expect(aggregate.body).toContain(`jsonb_build_object('verified', null)`);
  });

  it('the period pattern is the one isOutcomePeriod and isAnonymizedOutcomeSummary use', () => {
    const patterns = new Set([...SQL_2.matchAll(/~ '(\^\[0-9\]\{4\}[^']*)'/g)].map((m) => m[1]));
    expect([...patterns]).toEqual(['^[0-9]{4}-(0[1-9]|1[0-2])$']);
    const re = new RegExp([...patterns][0]);
    const samples = ['2026-01', '2026-12', '0000-01', '9999-09', '2026-00', '2026-13', '2026-1', '26-01', '2026/01', ' 2026-01', '2026-01 ', '2026-01\n', '２０２６-01', '2026-01-01', ''];
    for (const s of samples) expect(re.test(s), s).toBe(isOutcomePeriod(s));
  });

  it('closed = earlier than the month of (UTC now − 14 hours), in both functions and the same 14 hours as 0003', () => {
    expect(month.body).toContain(`p_period collate "C" < to_char((now() at time zone 'utc') - interval '14 hours', 'YYYY-MM')`);
    expect(months.body).toContain(`v_utc timestamp := (now() at time zone 'utc') - interval '14 hours';`);
    expect(months.body).toContain(`v_open text := to_char(v_utc, 'YYYY-MM');`);
    expect(RAW_0003).toContain(`to_char(utc_now - interval '14 hours', 'YYYY-MM')`);
  });

  it('the month list covers the last 24 closed months', () => {
    expect(numbersOf(months.body, `date_trunc('month', v_utc) - interval '# months'`)).toEqual([[24]]);
    expect(months.body).toMatch(/o\.period collate "C" < v_open\s+and o\.period collate "C" >= v_oldest/);
    expect(months.body).toMatch(/s\.period collate "C" < v_open\s+and s\.period collate "C" >= v_oldest/);
    expect(months.body).toMatch(/order by s\.period collate "C" desc/);
  });

  it('outcome_submissions is only read inside internal functions and the month list, and never granted', () => {
    const readers = FUNCTIONS.filter((f) => f.body.includes('public.outcome_submissions')).map((f) => f.name);
    expect(byteOrder(readers)).toEqual(['organizer_outcome_counted', 'organizer_outcome_frozen', 'organizer_outcome_months']);
    for (const r of readers) expect(INTERNAL.includes(r) || fn(r).header.includes('security definer'), r).toBe(true);
    expect(SQL).not.toMatch(/grant [^;]* on public\.outcome_submissions/);
    expect(SQL).not.toMatch(/alter table public\.outcome_submissions/);
    expect(SQL).not.toMatch(/policy [^;]* on public\.outcome_submissions/);
  });
});

describe('row level security and grants', () => {
  /** `revoke all on public.a, public.b from anon, authenticated;` → 每张表第一次出现的位置。 */
  function revokedAt(table: string): number {
    for (const m of SQL.matchAll(/revoke all on ((?:public\.\w+(?:,\s*)?)+) from anon, authenticated;/g)) {
      if (m[1].split(/,\s*/).includes(`public.${table}`)) return m.index;
    }
    return -1;
  }

  it.each(TABLES)('%s: RLS on, and everything revoked from anon and authenticated, after the table is created', (t) => {
    const created = SQL.indexOf(`create table if not exists public.${t} (`);
    const rls = SQL.indexOf(`alter table public.${t} enable row level security;`);
    const revoked = revokedAt(t);
    expect(created).toBeGreaterThanOrEqual(0);
    expect(rls).toBeGreaterThan(created);
    expect(revoked).toBeGreaterThan(created);
    const firstGrant = SQL.search(new RegExp(`grant [^;]* on [^;]*public\\.${t}\\b`));
    if (firstGrant >= 0) expect(firstGrant).toBeGreaterThan(revoked);
  });

  it('no statement grants anything to anon or public; every grant goes to authenticated only', () => {
    const grants = [...SQL.matchAll(/\bgrant\b[^;]*;/g)].map((m) => m[0]);
    expect(grants.length).toBeGreaterThan(10);
    for (const g of grants) {
      expect(g, g).not.toMatch(/\banon\b|\bpublic\s*;|to\s+public\b/);
      expect(g, g).toMatch(/\sto authenticated;$/);
    }
  });

  it('tables are read-only for clients (select only), and the invitation codes are not granted at all', () => {
    const granted: string[] = [];
    for (const m of SQL.matchAll(/\bgrant ([^;]*?) on ((?:public\.\w+(?:,\s*)?)+) to authenticated;/g)) {
      // 汇总表只给不含 title 的列（标题只有主人读得到，走 organizer_my_summary_titles）。
      if (m[2] === 'public.organizer_summaries') expect(m[1], m[0]).toBe('select (id, owner_id, team_id, summary, created_at)');
      else expect(m[1], m[0]).toBe('select');
      granted.push(...m[2].split(/,\s*/).map((t) => t.replace('public.', '')));
    }
    expect(byteOrder(granted)).toEqual(byteOrder(['organizer_teams', 'organizer_team_members', 'organizer_summaries']));
    expect(byteOrder(columnsOf('organizer_summaries').filter((c) => c !== 'title'))).toEqual(byteOrder(['id', 'owner_id', 'team_id', 'summary', 'created_at']));
  });

  it('only the owner reads a title: the function returns the caller’s own rows only', () => {
    const f = fn('organizer_my_summary_titles');
    expect(f.header).toMatch(/\bsecurity definer\b/);
    expect(f.body).toContain('v_uid uuid := public.organizer_account_caller();');
    expect(f.body).toMatch(/select s\.id, s\.title from public\.organizer_summaries s where s\.owner_id = v_uid/);
    // 别的函数只在触发器里比较新旧标题（不改）、保存时写入，从不把标题读出去。
    const readers = FUNCTIONS.filter((x) => /select[^;]*\btitle\b[^;]*from/.test(x.body)).map((x) => x.name);
    expect(readers).toEqual(['organizer_my_summary_titles']);
  });

  const POLICIES = [...SQL.matchAll(/create policy "([^"]+)" on public\.(\w+)\s+for (\w+) to (\w+) using \(([\s\S]*?)\);\n/g)].map((m) => ({
    name: m[1],
    table: m[2],
    cmd: m[3],
    role: m[4],
    using: m[5],
  }));

  it('finds every policy: two on summaries, one each on teams and members, none on the codes', () => {
    expect((SQL.match(/create policy/g) ?? []).length).toBe(POLICIES.length);
    expect(POLICIES.map((p) => p.table).sort()).toEqual(['organizer_summaries', 'organizer_summaries', 'organizer_team_members', 'organizer_teams']);
  });

  /** 不要求主办方角色的策略：自己存的汇总自己总能读（不再是主办方的人也能列出、删除）。 */
  const OWN_ROWS = 'organizer_summaries: owner reads own';

  it.each(POLICIES.map((p) => [p.name, p] as const))('%s: for select to authenticated, requires organizer_is_organizer() (except the owner reading their own summaries), dropped before it is created', (_, p) => {
    expect(p.cmd).toBe('select');
    expect(p.role).toBe('authenticated');
    if (p.name === OWN_ROWS) expect(p.using).toBe('owner_id = auth.uid()');
    else expect(p.using).toMatch(/^\s*public\.organizer_is_organizer\(\)\s+and\s/);
    const drop = SQL.indexOf(`drop policy if exists "${p.name}" on public.${p.table};`);
    expect(drop).toBeGreaterThanOrEqual(0);
    expect(drop).toBeLessThan(SQL.indexOf(`create policy "${p.name}"`));
  });

  it('the owner-reads-own policy is the only one without the role check', () => {
    expect(POLICIES.filter((p) => !/organizer_is_organizer\(\)/.test(p.using)).map((p) => p.name)).toEqual([OWN_ROWS]);
  });

  it('members read shared summaries only while the owner of the summary is still in the team', () => {
    const shared = POLICIES.find((p) => p.name === 'organizer_summaries: team members read shared');
    expect(shared?.using).toMatch(/public\.organizer_is_member\(team_id\)/);
    expect(shared?.using).toMatch(/m\.team_id = organizer_summaries\.team_id and m\.account_id = organizer_summaries\.owner_id/);
  });
});

describe('functions', () => {
  it.each(FUNCTIONS.map((f) => [f.name, f] as const))("%s: set search_path = ''", (_, f) => {
    expect(f.header).toMatch(/\bset search_path = ''/);
  });

  it.each(FUNCTIONS.map((f) => [signature(f), f] as const))('%s: execute revoked from public and anon; internal ones from authenticated too', (sig, f) => {
    expect(SQL).toContain(`revoke all on function ${sig} from public;`);
    expect(SQL).toContain(`revoke all on function ${sig} from anon;`);
    const grants = SQL.split(`grant execute on function ${sig} to authenticated;`).length - 1;
    if (INTERNAL.includes(f.name) || TRIGGERS.includes(f.name)) {
      expect(f.returnsTrigger).toBe(TRIGGERS.includes(f.name));
      expect(SQL).toContain(`revoke all on function ${sig} from authenticated;`);
      expect(grants).toBe(0);
    } else {
      expect(grants).toBe(1);
      // 授权在收回之后。
      expect(SQL.indexOf(`grant execute on function ${sig} to authenticated;`)).toBeGreaterThan(SQL.indexOf(`revoke all on function ${sig} from anon;`));
    }
  });

  it.each(CLIENT_FUNCTIONS)('%s: security definer, and the first thing it does is check the caller (organizer_caller(), or organizer_account_caller() for leave and delete summary)', (name) => {
    const f = fn(name);
    expect(f.header).toMatch(/\bsecurity definer\b/);
    const check = ACCOUNT_ONLY.includes(name) ? 'organizer_account_caller' : 'organizer_caller';
    const declare = f.body.match(/\ndeclare\n([\s\S]*?)\nbegin\n/);
    const firstDeclared = declare?.[1].split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('#'));
    const firstStatement = f.body.slice(f.body.indexOf('\nbegin\n') + 7).split('\n').find((l) => l.trim() !== '');
    const callsFirst = firstDeclared?.trim() === `v_uid uuid := public.${check}();` || firstStatement?.trim() === `perform public.${check}();`;
    expect(callsFirst, `${name}: ${firstDeclared} / ${firstStatement}`).toBe(true);
    // 声明区里在检查调用者之前只能是不读表的常量计算。
    if (firstStatement?.trim() === `perform public.${check}();`) expect(declare?.[1] ?? '').not.toMatch(/\bfrom\b|\bselect\b/);
    // 只调用一种检查。
    expect(f.body.match(/public\.organizer_(account_)?caller\(\)/g)).toHaveLength(1);
  });

  it('organizer_account_caller checks not_signed_in, then no_account; organizer_caller calls it first, then checks not_organizer', () => {
    const account = fn('organizer_account_caller').body;
    const at = (body: string, code: string) => body.indexOf(`'organizer:${code}'`);
    expect(at(account, 'not_signed_in')).toBeGreaterThan(0);
    expect(at(account, 'no_account')).toBeGreaterThan(at(account, 'not_signed_in'));
    expect(account).not.toMatch(/not_organizer|organizer_is_organizer/);
    const caller = fn('organizer_caller').body;
    expect(caller).toMatch(/\ndeclare\n\s*v_uid uuid := public\.organizer_account_caller\(\);\nbegin\n\s*if not public\.organizer_is_organizer\(\) then\s+raise exception 'organizer:not_organizer';/);
    expect([...caller.matchAll(/'organizer:([a-z_]+)'/g)].map((m) => m[1])).toEqual(['not_organizer']);
  });

  it('losing the organizer role (roles or age_band changed away from organizer + 18_plus) frees the seats and unshares, by trigger', () => {
    expect(SQL_1).toMatch(
      /create trigger organizer_accounts_lost_organizer after update of roles, age_band on public\.accounts\s+for each row\s+when \(\s*coalesce\('organizer' = any \(old\.roles\) and old\.age_band = '18_plus', false\)\s+and not coalesce\('organizer' = any \(new\.roles\) and new\.age_band = '18_plus', false\)\s*\)\s+execute function public\.organizer_accounts_lost_organizer\(\);/,
    );
    const trigger = fn('organizer_accounts_lost_organizer');
    expect(trigger.header).toMatch(/\bsecurity definer\b/);
    expect(trigger.body).toMatch(/\nbegin\n\s*perform public\.organizer_drop_access\(new\.id\);\n\s*return null;\nend;\n/);
    // 清理本身：账号行 → 现在仍是主办方就什么都不做 → 团队行（按 id 排序）→ 成员行 → 汇总取消分享（不删除）。
    const f = fn('organizer_drop_access');
    expect(f.header).toMatch(/\bsecurity definer\b/);
    expect(f.params).toEqual([{ name: 'p_account', type: 'uuid' }]);
    const at = (s: string) => f.body.indexOf(s);
    expect(at('perform 1 from public.accounts a where a.id = p_account for no key update;')).toBeGreaterThan(0);
    expect(f.body).toMatch(/if not found or exists \(\s*select 1 from public\.accounts a\s+where a\.id = p_account and 'organizer' = any \(a\.roles\) and a\.age_band = '18_plus'\s*\) then\s+return;\s+end if;/);
    expect(at('order by t.id')).toBeGreaterThan(at('return;'));
    expect(at('for no key update;\n  select coalesce(array_agg(m.team_id order by m.team_id)')).toBeGreaterThan(at('order by t.id'));
    expect(at('delete from public.organizer_team_members where account_id = p_account;')).toBeGreaterThan(at('order by t.id'));
    // 他作为成员所在的团队换邀请码（同离开），在删除成员行之后、取消分享之前。
    expect(at('insert into public.organizer_team_codes (team_id)')).toBeGreaterThan(at('delete from public.organizer_team_members'));
    expect(at('update public.organizer_summaries set team_id = null where owner_id = p_account and team_id is not null;')).toBeGreaterThan(
      at('insert into public.organizer_team_codes (team_id)'),
    );
    expect(f.body).not.toMatch(/delete from public\.organizer_summaries/);
  });

  it('the file ends with the backfill: every account that is not an organizer now but still has memberships or shared summaries goes through organizer_drop_access', () => {
    const tail = SQL_1.slice(SQL_1.lastIndexOf('\ndo $$'));
    expect(SQL_1.trimEnd().endsWith('end\n$$;')).toBe(true);
    expect(tail).toMatch(/where not coalesce\('organizer' = any \(a\.roles\) and a\.age_band = '18_plus', false\)/);
    expect(tail).toMatch(/exists \(select 1 from public\.organizer_team_members m where m\.account_id = a\.id\)/);
    expect(tail).toMatch(/exists \(select 1 from public\.organizer_summaries s where s\.owner_id = a\.id and s\.team_id is not null\)/);
    expect(tail).toMatch(/order by a\.id\s+loop\s+perform public\.organizer_drop_access\(v_account\);\s+end loop;/);
    // 只有这一个 do 块，在最后（所有函数都已经建好）。
    expect(SQL.match(/\bdo \$\$/g)).toHaveLength(1);
  });

  // 函数开头查过角色（organizer_caller）之后、拿到账号行的锁之前，降级可能已经提交（READ COMMITTED）。所以锁账号行的函数
  // 拿到锁之后要再查一次。PGlite 只有一个连接，模拟不出这种并发，只能看源码。
  const ACCOUNT_LOCK = 'perform 1 from public.accounts a where a.id = v_uid for no key update;';
  const RECHECK = /^\s*if not public\.organizer_is_organizer\(\) then\s+raise exception 'organizer:not_organizer';\s+end if;/;

  it('every function that locks the caller’s account row and needs the role checks the role again right after the lock', () => {
    const locking = FUNCTIONS.filter((f) => f.body.includes(ACCOUNT_LOCK)).map((f) => f.name);
    expect(byteOrder(locking)).toEqual(byteOrder(['organizer_create_team', 'organizer_join_team', 'organizer_save_summary']));
    for (const name of locking) {
      const body = fn(name).body;
      expect(body.split(ACCOUNT_LOCK)).toHaveLength(2);
      const after = body.slice(body.indexOf(ACCOUNT_LOCK) + ACCOUNT_LOCK.length).replace(/^\s*--[^\n]*\n/, '\n');
      expect(after, name).toMatch(RECHECK);
    }
  });

  it('the other functions that need the role and write lock the team row before reading the membership (the demotion locks the same rows)', () => {
    for (const name of ['organizer_share_summary', 'organizer_reset_team_code', 'organizer_remove_member', 'organizer_delete_team']) {
      const body = fn(name).body;
      const lock = body.search(/from public\.organizer_teams t where t\.id = p_team for (no key )?update;/);
      expect(lock, name).toBeGreaterThan(0);
      expect(lock, name).toBeLessThan(body.indexOf('from public.organizer_team_members m'));
    }
  });

  it("an organizer is an adult account with the organizer role (as isOrganizerAccount)", () => {
    expect(fn('organizer_is_organizer').body).toMatch(/a\.id = auth\.uid\(\) and 'organizer' = any \(a\.roles\) and a\.age_band = '18_plus'/);
    for (const name of ['organizer_is_organizer', 'organizer_is_member']) {
      expect(fn(name).header).toMatch(/\bstable\b/);
      expect(fn(name).header).toMatch(/\bsecurity definer\b/);
    }
  });

  it('the SQL checks run in the order the ./rules mirrors use (the role re-check after the account lock only differs under concurrency)', () => {
    const order = (name: string) => [...fn(name).body.matchAll(/'organizer:([a-z_]+)'/g)].map((m) => m[1]);
    expect(order('organizer_create_team')).toEqual(['invalid_input', 'not_organizer', 'limit_reached']);
    expect(order('organizer_team_code')).toEqual(['not_found', 'not_owner', 'not_found']);
    expect(order('organizer_reset_team_code')).toEqual(['not_found', 'not_owner']);
    expect(order('organizer_join_team')).toEqual(['not_found', 'not_organizer', 'not_found', 'already_member', 'team_full', 'limit_reached']);
    expect(order('organizer_leave_team')).toEqual(['not_member', 'owner_cannot_leave']);
    expect(order('organizer_remove_member')).toEqual(['not_found', 'not_owner', 'owner_cannot_leave', 'not_member']);
    expect(order('organizer_delete_team')).toEqual(['not_found', 'not_owner']);
    // 保存：标题 → 汇总检查（organizer_summary_guard）→ 团队 → 上限。
    const save = fn('organizer_save_summary').body;
    expect(order('organizer_save_summary')).toEqual(['invalid_input', 'not_organizer', 'not_member', 'limit_reached']);
    expect(save.indexOf('organizer_summary_guard')).toBeGreaterThan(save.indexOf(`'organizer:invalid_input'`));
    expect(save.indexOf('organizer_summary_guard')).toBeLessThan(save.indexOf(`'organizer:not_member'`));
    expect(order('organizer_share_summary')).toEqual(['not_found', 'not_member']);
    expect(order('organizer_delete_summary')).toEqual(['not_found']);
    expect(order('organizer_outcome_month')).toEqual(['bad_period', 'period_not_closed']);
  });
});

describe('the migrations can run again and do not depend on Connect', () => {
  it('every create is idempotent', () => {
    expect(SQL).not.toMatch(/create table (?!if not exists)/);
    expect(SQL).not.toMatch(/create (unique )?index (?!if not exists)/);
    expect(SQL).not.toMatch(/create function/);
    for (const m of SQL.matchAll(/create trigger (\w+) [\s\S]*? on (public\.\w+)/g)) {
      const drop = SQL.indexOf(`drop trigger if exists ${m[1]} on ${m[2]};`);
      expect(drop, m[1]).toBeGreaterThanOrEqual(0);
      expect(drop).toBeLessThan(m.index);
    }
  });

  it('no statement refers to connect_* objects', () => {
    expect(SQL).not.toMatch(/connect_/);
  });
});

describe('./client calls exist in the SQL with the same parameter and column names', () => {
  type Call =
    | { kind: 'rpc'; name: string; args: string[] }
    | { kind: 'select'; table: string; columns: string[]; orderBy: string | null; filters: string[] };

  const OWN_ID = '00000000-0000-4000-8000-000000000001';
  /** 只记下调用，不连数据库（rpc 一律返回错误，select 返回空表 / 没有这一行；汇总清单返回一行自己的）。 */
  function recorder() {
    const calls: Call[] = [];
    const sb = {
      rpc(name: string, args?: Record<string, unknown>) {
        calls.push({ kind: 'rpc', name, args: Object.keys(args ?? {}) });
        return Promise.resolve({ data: null, error: { message: 'recorded' } });
      },
      from(table: string) {
        return {
          select(columns: string) {
            const call: Extract<Call, { kind: 'select' }> = { kind: 'select', table, columns: columns.split(',').map((c) => c.trim()), orderBy: null, filters: [] };
            calls.push(call);
            const query = {
              order(orderBy: string) {
                call.orderBy = orderBy;
                // 汇总清单给一行自己的汇总，fetchSummaries 才会去取自己的标题。
                const rows = table === 'organizer_summaries' ? [{ id: OWN_ID, owner_id: OWN_ID, team_id: null, created_at: '2026-01-01T00:00:00Z' }] : [];
                return Promise.resolve({ data: rows, error: null });
              },
              eq(column: string) {
                call.filters.push(column);
                return query;
              },
              maybeSingle() {
                return Promise.resolve({ data: null, error: null });
              },
            };
            return query;
          },
        };
      },
    } as unknown as SupabaseClient;
    return { sb, calls };
  }

  async function everyCall(): Promise<Call[]> {
    const { sb, calls } = recorder();
    const id = '00000000-0000-4000-8000-000000000001';
    await fetchMyTeams(sb, id);
    await createTeam(sb, 'Team name');
    await teamCode(sb, id);
    await resetTeamCode(sb, id);
    await joinTeam(sb, id);
    await leaveTeam(sb, id);
    await removeMember(sb, id, id);
    await deleteTeam(sb, id);
    await saveSummary(sb, { title: 'A list', summary: VALID_SUMMARY, teamId: id });
    await fetchSummaries(sb, id);
    await fetchSummary(sb, id);
    await shareSummary(sb, id, id);
    await deleteSummary(sb, id);
    await fetchOutcomeMonths(sb);
    await fetchOutcomeMonth(sb, '2026-01');
    return calls;
  }

  it('every client function is called, and every rpc name and argument name matches a client function in the SQL', async () => {
    const calls = await everyCall();
    const rpcs = calls.filter((c): c is Extract<Call, { kind: 'rpc' }> => c.kind === 'rpc');
    expect(byteOrder(rpcs.map((c) => c.name))).toEqual(byteOrder(CLIENT_FUNCTIONS));
    for (const c of rpcs) {
      expect(byteOrder(c.args), c.name).toEqual(byteOrder(fn(c.name).params.map((p) => p.name)));
    }
  });

  it('every select names a granted table, existing columns, and orders or filters by an existing column', async () => {
    const calls = await everyCall();
    const selects = calls.filter((c): c is Extract<Call, { kind: 'select' }> => c.kind === 'select');
    expect(selects.map((c) => c.table)).toEqual(['organizer_teams', 'organizer_team_members', 'organizer_summaries', 'organizer_summaries']);
    /** `alias:column->path` → column（PostgREST 的 JSON 路径只读那一列）。 */
    const columnOf = (c: string) => c.replace(/^\w+:/, '').replace(/->.*$/, '');
    for (const c of selects) {
      const cols = columnsOf(c.table);
      for (const col of [...c.columns.map(columnOf), ...(c.orderBy === null ? [] : [c.orderBy]), ...c.filters]) expect(cols, `${c.table}.${col}`).toContain(col);
      expect(c.orderBy !== null || c.filters.length > 0, c.table).toBe(true);
      // 没有一次读 title（客户端没有这一列的权限）。
      expect(c.columns.map(columnOf), c.table).not.toContain('title');
    }
    // 汇总：清单只取元数据和汇总里的两个固定字段（评估日期、学生数），打开一份时按 id 取 summary；
    // 两次合起来是表里除了 title 的全部列。
    const [list, one] = selects.filter((c) => c.table === 'organizer_summaries');
    expect(list.columns).not.toContain('summary');
    expect(list.columns.filter((c) => c.includes('->'))).toEqual(['evaluation_date:summary->>evaluation_date', 'students:summary->list->students']);
    expect(one.columns).toContain('summary');
    expect(one.filters).toEqual(['id']);
    expect(byteOrder([...new Set([...list.columns, ...one.columns].map(columnOf))])).toEqual(byteOrder(columnsOf('organizer_summaries').filter((c) => c !== 'title')));
  });
});

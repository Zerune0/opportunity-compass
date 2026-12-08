/**
 * Connect 的四个迁移（supabase/migrations/connect_000*.sql）与 ./rules 的一致性：只读 SQL 文本，不跑数据库。
 * - connect_limit() 的五个上限 = CONNECT_LIMITS；全部 `raise exception 'connect:<code>'` 的代码集合 = CONNECT_ERROR_CODES；
 * - 表的 CHECK 清单、函数里写死的清单 = TS 的清单（键数组按 collate "C" 的字节序写）；长度与数量上限 = CONNECT_MAX；
 *   举报 snapshot 的键（connect_file_report 的 jsonb_build_object）= REPORT_*_SNAPSHOT_FIELDS；
 * - 标签词表的种子（`-- vocabulary:begin` 与 `-- vocabulary:end` 之间）= ./vocabulary 的 CONNECT_TAG_VOCABULARY，
 *   每个词都符合表的 CHECK、已经是归一化写法、不含三个以上的数字、不像联系方式；
 * - 每张表都开 RLS 并收回 anon / authenticated 的全部权限；没有任何授权给 anon 或 public；任务表没有删除权限；
 * - 每个函数都 `set search_path = ''`，都收回 public 和 anon 的执行权限；触发器函数和内部函数连 authenticated 也收回。
 * - connect_0004 用 create or replace 重新定义的函数：和前一版逐行比较，只改了说明里列出的那几行；原因的清单 = TS 的清单。
 * 同一个函数定义了不止一次时（connect_0004 重新定义的），fn() 取最后一次（四个文件都跑完后生效的那一版）。
 * 失败时：要么 SQL 改了没同步 TS，要么 TS 改了没写新迁移——两边要一起改。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeTag } from '../../tags';
import type { StudentSkill } from '../../types';
import { EVIDENCE_KINDS, OPPORTUNITY_CATEGORIES, SKILL_LEVELS } from '../../validation';
import { PUBLISHER_KINDS } from '../publishers';
import { TALENT_NOTE_MAX } from '../talent';
import { CONNECT_TAG_VOCABULARY } from './vocabulary';
import {
  CLOUD_EVIDENCE_STATUSES,
  CLOUD_INVITATION_STATUSES,
  CLOUD_QUEST_FORMATS,
  CLOUD_TALENT_SETTINGS_KEYS,
  CONNECT_ERROR_CODES,
  CONNECT_LIMITS,
  CONNECT_MAX,
  CONNECT_PUBLISHER_REASONS,
  CONNECT_QUEST_REASONS,
  INVITATION_RESPONSES,
  PUBLISHER_DECISIONS,
  PUBLISHER_REASONS,
  PUBLISHER_STATUSES,
  QUEST_ACTIONS,
  QUEST_REASONS,
  QUEST_REASONS_REJECT_ONLY,
  QUEST_STATUSES,
  REPORT_CARD_SNAPSHOT_FIELDS,
  REPORT_PUBLISHER_SNAPSHOT_FIELDS,
  REPORT_QUEST_SNAPSHOT_FIELDS,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_KINDS,
  REVIEW_LOG_ACTIONS,
  REVIEW_LOG_TARGET_KINDS,
  isAllowedTag,
  noteLooksLikeContact,
  reviewerQuestReasonsFor,
  type CloudTalentEvidence,
} from './rules';

// ───────────────────────────── 读 SQL ─────────────────────────────

/** 与 ./test-db 的 CONNECT_MIGRATIONS 相同（这里不引用它，免得静态测试加载数据库）。 */
const FILES = [
  'connect_0001_publishers_and_quests.sql',
  'connect_0002_talent_and_invitations.sql',
  'connect_0003_reports.sql',
  'connect_0004_reasons_and_guards.sql',
] as const;
const V4 = 'connect_0004_reasons_and_guards.sql';

/** 去掉 `--` 注释：注释里的示例（如 'connect:<代码>'）不算语句。SQL 的字符串里没有 `--`。 */
const stripComments = (s: string) => s.replace(/--[^\n]*/g, '');

const RAW: Record<(typeof FILES)[number], string> = Object.fromEntries(
  FILES.map((f) => [f, readFileSync(join(__dirname, '../../../supabase/migrations', f), 'utf8')]),
) as Record<(typeof FILES)[number], string>;
const SQL = FILES.map((f) => stripComments(RAW[f])).join('\n');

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

/** 同一组值（顺序不论），SQL 的清单里没有重复。 */
function expectSameValues(sqlList: readonly string[], tsList: readonly string[]) {
  expect(byteOrder(sqlList)).toEqual(byteOrder(tsList));
  expect(new Set(sqlList).size).toBe(sqlList.length);
}

function tableBlock(name: string): string {
  const m = SQL.match(new RegExp(`create table if not exists public\\.${name} \\(([\\s\\S]*?)\\n\\);`));
  if (!m) throw new Error(`table ${name} not found`);
  return m[1];
}

/** 表里某个 text 列的 `check (col in (...))` 清单（允许 `col is null or`）。 */
function columnList(table: string, col: string): string[] {
  const m = tableBlock(table).match(
    new RegExp(`\\n\\s*${col} text[^\\n]*?check \\((?:${col} is null or \\(?)?${col} in \\(([^)]*)\\)`),
  );
  if (!m) throw new Error(`${table}.${col}: no check list`);
  return literals(m[1]);
}

interface SqlFunction {
  /** 定义在哪个文件里。 */
  file: (typeof FILES)[number];
  name: string;
  /** 参数类型，如 ['uuid', 'text']。 */
  args: string[];
  /** `create or replace function` 到函数体开始的 `$$` 之间。 */
  header: string;
  body: string;
  returnsTrigger: boolean;
}

const FUNCTIONS: SqlFunction[] = FILES.flatMap((file) =>
  [...stripComments(RAW[file]).matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)\$\$([\s\S]*?)\$\$;/g)].map((m) => ({
  file,
  name: m[1],
  args: m[2]
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '')
    .map((p) => p.split(/\s+/).slice(1).join(' ')),
  header: m[3],
  body: m[4],
  returnsTrigger: /returns\s+trigger\b/.test(m[3]),
})),
);

/** 这个名字的全部定义，按文件顺序。 */
function defs(name: string): SqlFunction[] {
  const found = FUNCTIONS.filter((f) => f.name === name);
  if (found.length === 0) throw new Error(`function ${name}: not found`);
  return found;
}

/** 四个文件都跑完后生效的那一版（最后一次定义）。 */
const fn = (name: string): SqlFunction => defs(name).at(-1) as SqlFunction;

const signature = (f: SqlFunction) => `public.${f.name}(${f.args.join(', ')})`;

/** 函数体的语句行：去掉注释、首尾空白，空白合并成一个空格，跳过空行。 */
const bodyLines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim().replace(/\s+/g, ' '))
    .filter((l) => l !== '');

/** 两版逐行比较（最长公共子序列，顺序也算）：新版多出来的行、旧版去掉的行。 */
function lineDiff(before: string[], after: string[]): { added: string[]; removed: string[] } {
  const n = before.length;
  const m = after.length;
  const common = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      common[i][j] = before[i] === after[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const added: string[] = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      i += 1;
      j += 1;
    } else if (common[i + 1][j] >= common[i][j + 1]) removed.push(before[i++]);
    else added.push(after[j++]);
  }
  while (i < n) removed.push(before[i++]);
  while (j < m) added.push(after[j++]);
  return { added, removed };
}

/** 函数体里 `<prefix> not in (...)` 的清单。 */
function inlineList(body: string, prefix: string): string[] {
  const m = body.match(new RegExp(`${escapeRe(prefix)}\\s+not in \\(([^)]*)\\)`));
  if (!m) throw new Error(`no list after ${prefix}`);
  return literals(m[1]);
}

/**
 * 函数体里每个 `jsonb_build_object(...)` 的 [键, 值] 对（值是去掉首尾空白、空白合并成一个空格的 SQL）。
 * 按最外层的逗号切分参数（括号和单引号里的逗号不算）；键必须是字符串字面量。
 */
function jsonbBuildObjects(body: string): [string, string][][] {
  const out: [string, string][][] = [];
  for (const m of body.matchAll(/jsonb_build_object\(/g)) {
    const args: string[] = [];
    let depth = 1;
    let start = m.index + m[0].length;
    let i = start;
    for (; depth > 0; i++) {
      if (i >= body.length) throw new Error('jsonb_build_object: no closing parenthesis');
      const c = body[i];
      if (c === "'") i = body.indexOf("'", i + 1);
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) args.push(body.slice(start, i));
      else if (c === ',' && depth === 1) {
        args.push(body.slice(start, i));
        start = i + 1;
      }
    }
    const tidy = args.map((a) => a.trim().replace(/\s+/g, ' '));
    if (tidy.length % 2 !== 0) throw new Error(`jsonb_build_object with ${tidy.length} arguments`);
    const pairs: [string, string][] = [];
    for (let k = 0; k < tidy.length; k += 2) {
      const key = tidy[k].match(/^'([^']*)'$/);
      if (!key) throw new Error(`jsonb_build_object key is not a literal: ${tidy[k]}`);
      pairs.push([key[1], tidy[k + 1]]);
    }
    out.push(pairs);
  }
  return out;
}

/** 只给内部用的函数（客户端不能执行）：触发器函数，以及 connect_bump_daily、connect_normalize_tag。 */
const INTERNAL = new Set(['connect_bump_daily', 'connect_normalize_tag']);

/** 词表里一个词最多几个字符（表 connect_tag_vocabulary 的 CHECK；学生写的标签另有 1–60 个字符的上限）。 */
const TAG_MAX = 40;
/** 表 connect_tag_vocabulary 的 CHECK 里的写法规则。 */
const TAG_SHAPE = '^[a-z0-9]+(_[a-z0-9]+)*$';
/** connect_looks_like_contact 里「去掉日期后这么多个数字就是电话号码」的门槛（定义的一部分，TS 一侧同一个数）。 */
const CONTACT_MIN_DIGITS = 7;

// ───────────────────────────── 测试 ─────────────────────────────

describe('connect migrations: the text parses as expected', () => {
  it('the three files exist and define the functions the parity tests rely on', () => {
    for (const f of FILES) expect(RAW[f].length, f).toBeGreaterThan(1000);
    for (const name of [
      'connect_limit',
      'connect_bump_daily',
      'connect_register_publisher',
      'connect_update_publisher',
      'connect_review_publisher',
      'connect_submit_quest',
      'connect_delete_quest',
      'connect_review_quest',
      'connect_looks_like_contact',
      'connect_normalize_tag',
      'connect_save_talent_settings',
      'connect_delete_talent_settings',
      'connect_talent_sync_card',
      'connect_send_invitation',
      'connect_respond_invitation',
      'connect_file_report',
      'connect_report_snapshot',
      'connect_has_account',
      'connect_publishers_suspend_quests',
      'connect_handle_report',
      'connect_quests_block_suspended',
      'connect_quests_draft_limit',
      'connect_talent_cards_decline_pending',
    ]) {
      expect(() => fn(name), name).not.toThrow();
    }
  });

  // connect_0004 改了这一条：两个审核函数现在是 5 个参数（多 p_reason），4 个参数的版本在 connect_0004 里先删掉。
  it('the review functions take a reason and what the reviewer saw (connect_0004); the old versions are dropped before', () => {
    expect(signature(fn('connect_review_publisher'))).toBe('public.connect_review_publisher(uuid, text, text, text, timestamptz)');
    expect(signature(fn('connect_review_quest'))).toBe('public.connect_review_quest(uuid, text, text, text, timestamptz)');
    expect(fn('connect_review_publisher').file).toBe(V4);
    expect(fn('connect_review_quest').file).toBe(V4);
    const v4 = stripComments(RAW[V4]);
    for (const name of ['connect_review_publisher', 'connect_review_quest']) {
      const drop = v4.indexOf(`drop function if exists public.${name}(uuid, text, text, timestamptz);`);
      expect(drop, name).toBeGreaterThanOrEqual(0);
      expect(drop, name).toBeLessThan(v4.indexOf(`create or replace function public.${name}(`));
      // connect_0001 的 4 个参数的版本（它自己又删掉了更早的 3 个参数的版本）。
      expect(signature(defs(name)[0])).toBe(`public.${name}(uuid, text, text, timestamptz)`);
      expect(SQL).toContain(`drop function if exists public.${name}(uuid, text, text);`);
    }
  });

  it('no contact exchange: no student_contact column, acceptance takes no contact, and the old versions are dropped', () => {
    expect(signature(fn('connect_respond_invitation'))).toBe('public.connect_respond_invitation(uuid, text)');
    expect(SQL).toContain('drop function if exists public.connect_respond_invitation(uuid, text, text);');
    expect(SQL).toContain('alter table public.connect_invitations drop column if exists student_contact;');
    expect(tableBlock('connect_invitations')).not.toMatch(/contact/);
    for (const f of FUNCTIONS) expect(f.body, f.name).not.toMatch(/student_contact|p_contact|v_contact/);
    // 收件箱的返回类型变了：先删掉再建。
    expect(SQL.indexOf('drop function if exists public.connect_my_invitations();')).toBeGreaterThanOrEqual(0);
    expect(SQL.indexOf('drop function if exists public.connect_my_invitations();')).toBeLessThan(
      SQL.indexOf('create or replace function public.connect_my_invitations()'),
    );
  });
});

describe('the tag vocabulary', () => {
  /** `-- vocabulary:begin` 与 `-- vocabulary:end` 之间的种子（注释标记只在原文里，所以读原文）。 */
  function seed(): string[] {
    const m = RAW['connect_0002_talent_and_invitations.sql'].match(/-- vocabulary:begin\n([\s\S]*?)\n-- vocabulary:end/);
    if (!m) throw new Error('vocabulary markers not found');
    const block = m[1];
    expect(block).toMatch(/^insert into public\.connect_tag_vocabulary \(tag\) values\n/);
    expect(block).toMatch(/\non conflict \(tag\) do nothing;$/);
    const rows = block.split('\n').slice(1, -1);
    for (const row of rows) expect(row, row).toMatch(/^ {2}\('[^']*'\),?$/);
    return rows.map((row) => row.replace(/^ {2}\('|'\),?$/g, ''));
  }

  it('the seed equals CONNECT_TAG_VOCABULARY, in the same order, without duplicates', () => {
    const tags = seed();
    expect(tags).toEqual([...CONNECT_TAG_VOCABULARY]);
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags).toEqual(byteOrder(tags));
    expect(tags.length).toBeGreaterThan(200);
  });

  it('the table check is the shape the TS side tests below, with the same length limit', () => {
    const block = tableBlock('connect_tag_vocabulary');
    expect(block).toContain(`tag ~ '${TAG_SHAPE}'`);
    expect(numbersOf(block, 'char_length(tag) <= #')).toEqual([[TAG_MAX]]);
  });

  it.each([...CONNECT_TAG_VOCABULARY])('%s: shape, length, normalized, at most two digits, not contact-like, allowed', (tag) => {
    expect(tag).toMatch(new RegExp(TAG_SHAPE));
    expect(tag.length).toBeLessThanOrEqual(TAG_MAX);
    expect(normalizeTag(tag)).toBe(tag);
    expect(tag).not.toMatch(/[0-9]{3}/);
    // vocabulary.ts 的规则更严：连续或不连续，一共最多两个数字。
    expect((tag.match(/[0-9]/g) ?? []).length).toBeLessThanOrEqual(2);
    expect(noteLooksLikeContact(tag)).toBe(false);
    expect(isAllowedTag(tag)).toBe(true);
  });
});

describe('connect_looks_like_contact uses the same constants as noteLooksLikeContact', () => {
  const body = () => fn('connect_looks_like_contact').body;

  it('the domain endings: every one the SQL lists is caught by the TS side, and nothing else', () => {
    const m = body().match(/\\\.\(([a-z|]+)\)\(\?!\[A-Za-z0-9_\]\)/);
    if (!m) throw new Error('domain endings not found');
    const endings = m[1].split('|');
    expect(endings.length).toBeGreaterThan(20);
    for (const e of endings) expect(noteLooksLikeContact(`see a-b.${e} now`), e).toBe(true);
    for (const e of ['js', 'txt', 'pdf', 'de', 'fr', 'py', 'html', 'jp', 'cn', 'mx']) {
      expect(endings, e).not.toContain(e);
      expect(noteLooksLikeContact(`see a-b.${e} now`), e).toBe(false);
    }
  });

  it('the characters dropped and turned into spaces are the ones the TS side uses', () => {
    const codes = (sqlText: string) => [...sqlText.matchAll(/chr\((\d+)\)/g)].map((m) => Number(m[1]));
    const [dropped, spaced] = [...body().matchAll(/translate\(\s*n,\s*([^']*?),\s*(?:''|repeat\(' ', (\d+)\))/g)].map((m) => ({
      codes: codes(m[1]),
      repeat: m[2] === undefined ? null : Number(m[2]),
    }));
    expect(dropped.codes).toEqual([0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0xad]);
    expect(spaced.codes).toEqual([9, 10, 11, 12, 13, 0x85, 0x1680, 0x2028, 0x2029]);
    expect(spaced.repeat).toBe(spaced.codes.length);
    // 删掉的字符不再隔开域名；1001 个这样的字符删完什么都不剩、换完只剩空格，所以不算「超过 1000 个字符」。
    for (const c of dropped.codes) {
      expect(noteLooksLikeContact(`gmail${String.fromCodePoint(c)}.com`), c.toString(16)).toBe(true);
      expect(noteLooksLikeContact(String.fromCodePoint(c).repeat(1001)), c.toString(16)).toBe(false);
    }
    for (const c of spaced.codes) expect(noteLooksLikeContact(String.fromCodePoint(c).repeat(1001)), c.toString(16)).toBe(false);
  });

  it(`the phone-number threshold is ${CONTACT_MIN_DIGITS} digits`, () => {
    expect(numbersOf(body(), "'[^0-9]', '', 'g')) >= #")).toEqual([[CONTACT_MIN_DIGITS]]);
    expect(noteLooksLikeContact('1'.repeat(CONTACT_MIN_DIGITS - 1))).toBe(false);
    expect(noteLooksLikeContact('1'.repeat(CONTACT_MIN_DIGITS))).toBe(true);
  });
});

describe('limits and error codes', () => {
  // connect_0004 改了这一条：connect_limit 在 connect_0004 里重新定义（加 drafts_per_publisher），以前只定义一次。
  it('connect_limit() returns exactly CONNECT_LIMITS (the connect_0004 version; the connect_0001 one had all but drafts_per_publisher)', () => {
    const limitsOf = (f: SqlFunction) => Object.fromEntries([...f.body.matchAll(/when '(\w+)' then (\d+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(defs('connect_limit').map((f) => f.file)).toEqual(['connect_0001_publishers_and_quests.sql', V4]);
    expect(limitsOf(fn('connect_limit'))).toEqual(CONNECT_LIMITS);
    expect(limitsOf(defs('connect_limit')[0])).toEqual(Object.fromEntries(Object.entries(CONNECT_LIMITS).filter(([k]) => k !== 'drafts_per_publisher')));
  });

  it('every connect_limit(...) call names a known limit, and every limit is used', () => {
    const used = new Set([...SQL.matchAll(/connect_limit\('(\w+)'\)/g)].map((m) => m[1]));
    expect([...used].sort()).toEqual(Object.keys(CONNECT_LIMITS).sort());
  });

  it('the daily-count kinds in the table check are exactly the kinds bumped by the functions', () => {
    const bumped = new Set([...SQL.matchAll(/connect_bump_daily\('(\w+)'/g)].map((m) => m[1]));
    expect(byteOrder([...bumped])).toEqual(byteOrder(columnList('connect_daily_counts', 'kind')));
  });

  it('every raise is exactly `raise exception \'connect:<code>\'`', () => {
    const raises = [...SQL.matchAll(/\braise\b[^;]*;/g)].map((m) => m[0]);
    expect(raises.length).toBeGreaterThan(50);
    for (const r of raises) expect(r).toMatch(/^raise exception 'connect:[a-z0-9_]+';$/);
  });

  it('the codes raised across the four files are exactly CONNECT_ERROR_CODES', () => {
    const raised = new Set([...SQL.matchAll(/raise exception 'connect:([a-z0-9_]+)'/g)].map((m) => m[1]));
    expect([...raised].sort()).toEqual([...CONNECT_ERROR_CODES].sort());
  });
});

describe('value lists in the SQL equal the TypeScript lists', () => {
  it('publishers: kind and status', () => {
    expectSameValues(columnList('connect_publishers', 'kind'), PUBLISHER_KINDS);
    expectSameValues(columnList('connect_publishers', 'status'), PUBLISHER_STATUSES);
    for (const name of ['connect_register_publisher', 'connect_update_publisher']) {
      expectSameValues(inlineList(fn(name).body, 'p_kind is null or p_kind'), PUBLISHER_KINDS);
    }
  });

  it('publisher decisions in connect_review_publisher', () => {
    const decisions = [...fn('connect_review_publisher').body.matchAll(/p_decision = '(\w+)'/g)].map((m) => m[1]);
    expectSameValues(decisions, PUBLISHER_DECISIONS);
  });

  it('quests: status, category, format, and the review decisions', () => {
    expectSameValues(columnList('connect_quests', 'status'), QUEST_STATUSES);
    expectSameValues(columnList('connect_quests', 'category'), OPPORTUNITY_CATEGORIES);
    expectSameValues(columnList('connect_quests', 'format'), CLOUD_QUEST_FORMATS);
    const decisions = [...fn('connect_review_quest').body.matchAll(/p_decision = '(\w+)'/g)].map((m) => m[1]);
    expectSameValues(decisions, QUEST_ACTIONS.filter((a) => a !== 'submit' && a !== 'withdraw'));
  });

  it('review log: action and target kind lists, and every action / target kind the functions write', () => {
    expectSameValues(columnList('connect_review_log', 'action'), REVIEW_LOG_ACTIONS);
    expectSameValues(columnList('connect_review_log', 'target_kind'), REVIEW_LOG_TARGET_KINDS);
    const inserts = [
      ...SQL.matchAll(/insert into public\.connect_review_log \(reviewer_id, action, target_kind, target_id, note\)\s+values \(([^,]+), ([^,]+), ([^,]+),/g),
    ];
    expect(inserts.length).toBeGreaterThan(5);
    const actions = new Set<string>([...SQL.matchAll(/v_action := '(\w+)'/g)].map((m) => m[1]));
    const kinds = new Set<string>();
    for (const m of inserts) {
      for (const a of literals(m[2])) actions.add(a);
      for (const k of literals(m[3])) kinds.add(k);
    }
    expect(byteOrder([...actions])).toEqual(byteOrder(REVIEW_LOG_ACTIONS));
    expect(byteOrder([...kinds])).toEqual(byteOrder(REVIEW_LOG_TARGET_KINDS));
  });

  it('talent settings: the nine keys, the skill and evidence keys (byte order), levels, evidence kinds and statuses', () => {
    const body = fn('connect_save_talent_settings').body;
    const keyArrays = [...body.matchAll(/is distinct from array\[([^\]]*)\]/g)].map((m) => literals(m[1]));
    const skillKeys = Object.keys({ name: true, level: true } satisfies Record<keyof StudentSkill, true>);
    const evidenceKeys = Object.keys({ kind: true, status: true, skills: true } satisfies Record<keyof CloudTalentEvidence, true>);
    expect(keyArrays).toEqual([byteOrder(CLOUD_TALENT_SETTINGS_KEYS), byteOrder(skillKeys), byteOrder(evidenceKeys)]);
    expectSameValues(inlineList(body, "(v_item ->> 'level')"), SKILL_LEVELS);
    expectSameValues(inlineList(body, "(v_item ->> 'kind')"), EVIDENCE_KINDS);
    // 只有学生能如实声明的两种（CLOUD_EVIDENCE_STATUSES）：evidence_attached、reviewed 客户端写不进来。
    expectSameValues(inlineList(body, "(v_item ->> 'status')"), CLOUD_EVIDENCE_STATUSES);
    // 五个开关都检查了是布尔值。
    const flags = [...body.matchAll(/jsonb_typeof\(p_settings -> '(\w+)'\) is distinct from 'boolean'/g)].map((m) => m[1]);
    expect(byteOrder(flags)).toEqual(byteOrder(['sharing_on', 'share_skills', 'share_interests', 'share_evidence', 'share_note']));
  });

  it('invitations: status list and the response actions', () => {
    expectSameValues(columnList('connect_invitations', 'status'), CLOUD_INVITATION_STATUSES);
    expectSameValues(inlineList(fn('connect_respond_invitation').body, 'p_action is null or p_action'), INVITATION_RESPONSES);
  });

  it('reports: target kinds, reasons and statuses (table and connect_file_report)', () => {
    expectSameValues(columnList('connect_reports', 'target_kind'), REPORT_TARGET_KINDS);
    expectSameValues(columnList('connect_reports', 'reason'), REPORT_REASONS);
    expectSameValues(columnList('connect_reports', 'status'), REPORT_STATUSES);
    const body = fn('connect_file_report').body;
    expectSameValues(inlineList(body, 'p_reason is null or p_reason'), REPORT_REASONS);
    expectSameValues(inlineList(body, 'p_target_kind is null or p_target_kind'), REPORT_TARGET_KINDS);
  });

  it('reports: the snapshots connect_file_report builds have exactly the keys of CloudReportSnapshotByKind, each copied from the column of that name', () => {
    const objects = jsonbBuildObjects(fn('connect_file_report').body);
    const keyLists = (lists: readonly (readonly string[])[]) => lists.map((keys) => byteOrder(keys).join(', ')).sort();
    expect(keyLists(objects.map((o) => o.map(([key]) => key)))).toEqual(
      keyLists([REPORT_PUBLISHER_SNAPSHOT_FIELDS, [...REPORT_QUEST_SNAPSHOT_FIELDS, 'publisher_display_name'], REPORT_CARD_SNAPSHOT_FIELDS]),
    );
    for (const [key, value] of objects.flat()) {
      if (key === 'publisher_display_name') expect(value).toBe(`case when p.status = 'verified' then p.display_name end`);
      else expect(value, key).toMatch(new RegExp(`^[a-z]\\.${key}$`));
    }
  });
});

describe('length and count limits equal CONNECT_MAX', () => {
  const M = CONNECT_MAX;
  /** [在哪里找, SQL 写法（# = 数字）, 期望的数字, 至少出现几次]。 */
  const CASES: [string, string, number[], number][] = [
    ['connect_publishers', 'char_length(btrim(display_name)) between # and #', [M.publisher_name_min, M.publisher_name], 1],
    ['connect_publishers', 'char_length(organization_url) <= #', [M.publisher_url], 1],
    ['connect_publishers', 'char_length(description) <= #', [M.publisher_description], 1],
    ['connect_register_publisher', 'char_length(v_name) < # or char_length(v_name) > #', [M.publisher_name_min, M.publisher_name], 1],
    ['connect_register_publisher', 'char_length(v_url) > #', [M.publisher_url], 1],
    ['connect_register_publisher', 'char_length(v_desc) > #', [M.publisher_description], 1],
    ['connect_update_publisher', 'char_length(v_name) < # or char_length(v_name) > #', [M.publisher_name_min, M.publisher_name], 1],
    ['connect_update_publisher', 'char_length(v_url) > #', [M.publisher_url], 1],
    ['connect_update_publisher', 'char_length(v_desc) > #', [M.publisher_description], 1],
    ['connect_review_publisher', 'char_length(v_note) > #', [M.review_note], 1],
    ['connect_review_quest', 'char_length(v_note) > #', [M.review_note], 1],
    ['connect_handle_report', 'char_length(v_note) > #', [M.review_note], 1],
    ['connect_unlock_talent', 'char_length(v_note) > #', [M.review_note], 1],
    ['connect_quests', 'char_length(title) <= #', [M.quest_title], 1],
    ['connect_quests', 'char_length(goal) <= #', [M.quest_goal], 1],
    ['connect_quests', 'char_length(eligibility) <= #', [M.quest_eligibility], 1],
    ['connect_quests', 'char_length(location) <= #', [M.quest_location], 1],
    ['connect_quests', 'char_length(schedule) <= #', [M.quest_schedule], 1],
    ['connect_quests', 'char_length(compensation) <= #', [M.quest_compensation], 1],
    ['connect_quests', 'char_length(source_url) <= #', [M.quest_source_url], 1],
    ['connect_quests', 'hours_per_week > 0 and hours_per_week <= #', [M.quest_hours_per_week], 1],
    ['connect_quests', 'pay_usd >= 0 and pay_usd <= #', [M.quest_pay_usd], 1],
    ['connect_looks_like_contact', 'char_length(p) > #', [TALENT_NOTE_MAX], 1],
    [
      'connect_looks_like_contact',
      "char_length(regexp_replace( regexp_replace(n, '(?<![A-Za-z0-9_])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![A-Za-z0-9_])', ' ', 'g'), '[^0-9]', '', 'g')) >= #",
      [CONTACT_MIN_DIGITS],
      1,
    ],
    ['connect_tag_vocabulary', 'char_length(tag) <= #', [TAG_MAX], 1],
    ['connect_talent_settings', 'char_length(collaboration_note) <= #', [M.collaboration_note], 1],
    ['connect_save_talent_settings', 'jsonb_array_length(v_skills) > #', [M.talent_skills], 1],
    ['connect_save_talent_settings', 'jsonb_array_length(v_interests) > #', [M.talent_interests], 1],
    ['connect_save_talent_settings', 'jsonb_array_length(v_evidence) > #', [M.talent_evidence], 1],
    ['connect_save_talent_settings', "jsonb_array_length(v_item -> 'skills') > #", [M.talent_evidence_skills], 1],
    ['connect_save_talent_settings', 'char_length(v_str) < # or char_length(v_str) > #', [1, M.talent_text], 3],
    ['connect_save_talent_settings', 'char_length(v_note) > #', [M.collaboration_note], 1],
    ['connect_reports', 'char_length(details) <= #', [M.report_details], 1],
    ['connect_file_report', 'char_length(v_details) > #', [M.report_details], 1],
  ];

  /** 在哪里找：表，或者这个函数的每一次定义（connect_0004 重新定义的函数，新旧两版都查）。 */
  const textsOf = (where: string) => (FUNCTIONS.some((f) => f.name === where) ? defs(where).map((f) => f.body) : [tableBlock(where)]);

  it.each(CASES)('%s: %s', (where, sqlText, expected, atLeast) => {
    for (const text of textsOf(where)) {
      const found = numbersOf(text, sqlText);
      expect(found.length, 'occurrences').toBeGreaterThanOrEqual(atLeast);
      for (const nums of found) expect(nums).toEqual(expected);
    }
  });

  it('every char_length comparison and every jsonb_array_length upper bound in the SQL is one of the cases above', () => {
    // 「非空」用的是 btrim(...) <> '' 和 jsonb_array_length(...) > 0，不算上限，不计。
    const total = (SQL.match(/char_length\(|jsonb_array_length\([^)]*\) > (?!0\b)\d+/g) ?? []).length;
    let matched = 0;
    for (const [where, sqlText] of CASES) {
      const perMatch = (sqlText.match(/char_length\(|jsonb_array_length\(/g) ?? []).length;
      for (const text of textsOf(where)) matched += numbersOf(text, sqlText).length * perMatch;
    }
    expect(matched).toBe(total);
  });
});

describe('row level security and grants', () => {
  const TABLES = [...SQL.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);

  it('finds every Connect table', () => {
    expect(byteOrder(TABLES)).toEqual(
      byteOrder([
        'connect_daily_counts',
        'connect_publishers',
        'connect_review_log',
        'connect_quests',
        'connect_tag_vocabulary',
        'connect_talent_settings',
        'connect_talent_cards',
        'connect_blocks',
        'connect_invitations',
        'connect_reports',
      ]),
    );
  });

  it.each(TABLES)('%s: RLS on, and everything revoked from anon and authenticated, after the table is created', (t) => {
    const created = SQL.indexOf(`create table if not exists public.${t} (`);
    const rls = SQL.indexOf(`alter table public.${t} enable row level security;`);
    const revoked = SQL.indexOf(`revoke all on public.${t} from anon, authenticated;`);
    expect(created).toBeGreaterThanOrEqual(0);
    expect(rls).toBeGreaterThan(created);
    expect(revoked).toBeGreaterThan(created);
    // 授权只能在收回之后。
    const firstGrant = SQL.search(new RegExp(`grant [^;]* on public\\.${t}\\b`));
    if (firstGrant >= 0) expect(firstGrant).toBeGreaterThan(revoked);
  });

  it('serial sequences are revoked from anon and authenticated', () => {
    for (const t of TABLES) {
      for (const m of tableBlock(t).matchAll(/\n\s*(\w+) bigserial/g)) {
        expect(SQL).toContain(`revoke all on sequence public.${t}_${m[1]}_seq from anon, authenticated;`);
      }
    }
  });

  it('no statement grants anything to anon or public; every grant goes to authenticated only', () => {
    const grants = [...SQL.matchAll(/\bgrant\b[^;]*;/g)].map((m) => m[0]);
    expect(grants.length).toBeGreaterThan(20);
    for (const g of grants) {
      expect(g, g).not.toMatch(/\banon\b|\bpublic\s*;|to\s+public\b/);
      expect(g, g).toMatch(/\sto authenticated;$/);
    }
  });

  it('tables are readable at most (select), except the quest draft columns (insert and update, never delete)', () => {
    const quests: string[] = [];
    for (const g of [...SQL.matchAll(/\bgrant ([^;]*?) on public\.(\w+) to authenticated;/g)]) {
      const [, what, table] = g;
      if (table === 'connect_quests') {
        quests.push(what);
        expect(what, what).toMatch(/^(select|insert \([^)]*\)|update \([^)]*\))$/);
      } else if (table === 'connect_reports') {
        // 举报：除 snapshot 以外的列（snapshot 只有审核人经由 connect_report_snapshot 读）。
        expect(what, what).toMatch(/^select \([^)]*\)$/);
        const cols = what.slice('select ('.length, -1).split(',').map((c) => c.trim());
        expect(cols).not.toContain('snapshot');
        const tableCols = [...tableBlock('connect_reports').matchAll(/\n  (\w+) (?:uuid|text|jsonb|timestamptz)\b/g)].map((m) => m[1]);
        expect(byteOrder(cols)).toEqual(byteOrder(tableCols.filter((c) => c !== 'snapshot')));
      } else expect(what, `${table}: ${what}`).toBe('select');
    }
    expect(quests.map((w) => w.split(' ')[0])).toEqual(['select', 'insert', 'update']);
    // 删除只走 connect_delete_quest：没有删除策略（旧的那条在重新运行时删掉）。
    expect(SQL).not.toMatch(/create policy [^;]*on public\.connect_quests\s+for delete/);
    expect(SQL).toContain('drop policy if exists "connect_quests: publisher deletes own draft" on public.connect_quests;');
  });
});

describe('functions', () => {
  // connect_0004 改了这一条：以前每个名字只定义一次；现在 connect_0004 重新定义了几个（每个文件里仍然不重复）。
  it('finds the functions; a name is defined twice only when connect_0004 redefines it', () => {
    expect(FUNCTIONS.length).toBeGreaterThan(25);
    for (const file of FILES) {
      const names = FUNCTIONS.filter((f) => f.file === file).map((f) => f.name);
      expect(new Set(names).size, file).toBe(names.length);
    }
    const redefined = FUNCTIONS.filter((f) => defs(f.name)[0] !== f);
    expect(redefined.every((f) => f.file === V4)).toBe(true);
    expect(byteOrder(redefined.map((f) => f.name))).toEqual(byteOrder(REDEFINED_IN_V4));
  });

  it.each(FUNCTIONS.map((f) => [f.name, f] as const))('%s: set search_path = \'\'', (_, f) => {
    expect(f.header).toMatch(/\bset search_path = ''/);
  });

  it.each(FUNCTIONS.map((f) => [signature(f), f] as const))('%s: execute revoked from public and anon', (sig, f) => {
    expect(SQL).toContain(`revoke all on function ${sig} from public;`);
    expect(SQL).toContain(`revoke all on function ${sig} from anon;`);
    const granted = SQL.includes(`grant execute on function ${sig} to authenticated;`);
    if (f.returnsTrigger || INTERNAL.has(f.name)) {
      // 触发器函数、内部函数：客户端不能执行。
      expect(SQL).toContain(`revoke all on function ${sig} from authenticated;`);
      expect(granted).toBe(false);
    } else {
      expect(granted).toBe(true);
    }
  });

  it('every security definer function checks the caller itself (uses auth.uid() or a helper that does)', () => {
    for (const f of FUNCTIONS) {
      if (!/\bsecurity definer\b/.test(f.header) || f.returnsTrigger) continue;
      expect(f.body, f.name).toMatch(/auth\.uid\(\)|connect_is_reviewer\(\)|connect_is_active_publisher\(\)/);
    }
  });
});

// ───────────────────────────── connect_0004 ─────────────────────────────

/** connect_0004 用 create or replace 重新定义的函数（照抄旧的函数体，只改几行）。 */
const REDEFINED_IN_V4 = [
  'connect_accounts_minor_cleanup',
  'connect_handle_report',
  'connect_limit',
  'connect_review_publisher',
  'connect_review_quest',
  'connect_submit_quest',
  'connect_update_publisher',
];

describe('connect_0004: reasons and guards', () => {
  const v4 = stripComments(RAW[V4]);

  it('the two reason columns are added if missing, and their check lists equal PUBLISHER_REASONS / QUEST_REASONS (dropped first, so a rerun checks again)', () => {
    expect(v4).toContain('alter table public.connect_publishers add column if not exists status_reason text;');
    expect(v4).toContain('alter table public.connect_quests add column if not exists review_reason text;');
    const check = (table: string, name: string, col: string) => {
      const drop = v4.indexOf(`alter table public.${table} drop constraint if exists ${name};`);
      const m = v4.match(new RegExp(`alter table public\\.${table} add constraint ${name} check \\(${col} is null or ${col} in \\(([^)]*)\\)\\);`));
      if (!m || m.index === undefined) throw new Error(`${name} not found`);
      expect(drop, name).toBeGreaterThanOrEqual(0);
      expect(drop, name).toBeLessThan(m.index);
      return literals(m[1]);
    };
    expect(check('connect_publishers', 'connect_publishers_status_reason_check', 'status_reason')).toEqual([...PUBLISHER_REASONS]);
    expect(check('connect_quests', 'connect_quests_review_reason_check', 'review_reason')).toEqual([...QUEST_REASONS]);
    // 已核验的行没有原因：别人读得到的发布者行里这一列一定为空。
    expect(v4).toContain('alter table public.connect_publishers drop constraint if exists connect_publishers_verified_has_no_reason;');
    expect(v4).toContain(
      "alter table public.connect_publishers add constraint connect_publishers_verified_has_no_reason check (status <> 'verified' or status_reason is null);",
    );
    // 客户端不能写原因：connect_0004 不加任何表的授权。
    expect(v4).not.toMatch(/\bgrant\b[^;]*\bon public\./);
  });

  it('the review functions accept exactly the reviewer reasons, and refuse the rest with reason_required', () => {
    expect(inlineList(fn('connect_review_publisher').body, 'p_reason is null or p_reason')).toEqual([...CONNECT_PUBLISHER_REASONS.reviewer]);
    expect(inlineList(fn('connect_review_quest').body, 'p_reason is null or p_reason')).toEqual([...CONNECT_QUEST_REASONS.reviewer]);
    for (const name of ['connect_review_publisher', 'connect_review_quest']) {
      expect(fn(name).body, name).toContain("raise exception 'connect:reason_required';");
    }
    // 第二轮：remove 不能选的原因 = QUEST_REASONS_REJECT_ONLY（同 reviewerQuestReasonsFor('remove')）。
    const rejectOnly = fn('connect_review_quest').body.match(
      /if v_action = 'remove_quest' and p_reason in \(([^)]*)\) then\s+raise exception 'connect:reason_required';\s+end if;/,
    );
    expect(rejectOnly).not.toBeNull();
    expect(literals(rejectOnly![1])).toEqual([...QUEST_REASONS_REJECT_ONLY]);
    expect(reviewerQuestReasonsFor('remove')).toEqual(CONNECT_QUEST_REASONS.reviewer.filter((r) => !literals(rejectOnly![1]).includes(r)));
    // 说明：任务的决定都可以不写；发布者只有 reinstate 必须写（第二轮），在原因的检查之后、说明长度之前。
    expect(fn('connect_review_quest').body).not.toContain('note_required');
    const pub = fn('connect_review_publisher').body;
    const reasonCheck = pub.indexOf("raise exception 'connect:reason_required';");
    const noteCheck = pub.search(/if v_action = 'reinstate_publisher' and v_note is null then\s+raise exception 'connect:note_required';\s+end if;/);
    const lengthCheck = pub.indexOf('if v_note is not null and char_length(v_note) > 1000 then');
    expect(noteCheck).toBeGreaterThan(reasonCheck);
    expect(lengthCheck).toBeGreaterThan(noteCheck);
    expect(pub.match(/note_required/g)).toHaveLength(1);
  });

  it('every reason literal the SQL writes is in the lists, and each automatic reason is written where the contract says', () => {
    const written = (col: string, text: string) => [...text.matchAll(new RegExp(`${col} = '(\\w+)'`, 'g'))].map((m) => m[1]);
    for (const r of written('status_reason', v4)) expect(PUBLISHER_REASONS, r).toContain(r);
    for (const r of written('review_reason', v4)) expect(QUEST_REASONS, r).toContain(r);
    expect(written('status_reason', fn('connect_update_publisher').body)).toEqual(['profile_changed']);
    expect(written('status_reason', fn('connect_handle_report').body)).toEqual(['upheld_reports']);
    expect(written('review_reason', fn('connect_handle_report').body)).toEqual(['upheld_report']);
    expect(written('status_reason', fn('connect_accounts_minor_cleanup').body)).toEqual(['account_not_eligible']);
    expect(written('status_reason', fn('connect_review_publisher').body)).toEqual(['reinstated']);
    const automatic = [...CONNECT_PUBLISHER_REASONS.automatic, ...CONNECT_QUEST_REASONS.automatic];
    for (const r of automatic) expect(v4, r).toMatch(new RegExp(`(status|review)_reason = '${r}'`));
  });

  it('approving checks the deadline after not_verified, with the code submitting uses', () => {
    const body = fn('connect_review_quest').body;
    const notVerified = body.indexOf("raise exception 'connect:not_verified';");
    const deadline = body.indexOf('if v_deadline is null or v_deadline < v_today then');
    expect(notVerified).toBeGreaterThan(0);
    expect(deadline).toBeGreaterThan(notVerified);
    expect(body.slice(deadline)).toMatch(/^if v_deadline is null or v_deadline < v_today then\s+raise exception 'connect:deadline_passed';/);
  });

  it('the suspended guard blocks only the client writing directly (current_user = authenticated, its own quest), and is not security definer', () => {
    const f = fn('connect_quests_block_suspended');
    expect(f.returnsTrigger).toBe(true);
    expect(f.header).not.toMatch(/security definer/);
    expect(f.body).toMatch(/if current_user = 'authenticated'\s+and new\.publisher_id = auth\.uid\(\)\s+and exists \(/);
    expect(f.body).toContain("p.status = 'suspended'");
    expect(f.body).toContain("raise exception 'connect:suspended';");
    expect(v4).toMatch(/create trigger connect_quests_block_suspended before insert or update on public\.connect_quests\s+for each row execute function public\.connect_quests_block_suspended\(\);/);
  });

  it('the draft limit locks the publisher row before counting, only on insert of a draft, and says concurrency is checked elsewhere', () => {
    const f = fn('connect_quests_draft_limit');
    expect(f.returnsTrigger).toBe(true);
    expect(f.header).toMatch(/security definer/);
    expect(f.body).toContain("v_limit integer := public.connect_limit('drafts_per_publisher');");
    // 登录用户替别人新建时，先放行（不锁、不数），交给行级权限拒绝。
    const notMine = f.body.search(/if v_uid is not null and new\.publisher_id is distinct from v_uid then\s+return new;\s+end if;/);
    const lock = f.body.indexOf(
      'select p.status into v_pub_status from public.connect_publishers p where p.account_id = new.publisher_id for no key update;',
    );
    // 第二轮：加锁之后再查一次暂停（只在操作者就是发布者时；替别人的已经在上面放行了）。
    const suspended = f.body.search(/if v_uid is not null and v_pub_status = 'suspended' then\s+raise exception 'connect:suspended';\s+end if;/);
    // 第二轮：只数从未提交过审核的草稿。
    const count = f.body.search(
      /select count\(\*\) into v_drafts from public\.connect_quests q\s+where q\.publisher_id = new\.publisher_id and q\.status = 'draft' and q\.first_submitted_at is null;/,
    );
    expect(f.body).toContain('v_uid uuid := auth.uid();');
    expect(notMine).toBeGreaterThan(0);
    expect(lock).toBeGreaterThan(notMine);
    expect(suspended).toBeGreaterThan(lock);
    expect(count).toBeGreaterThan(suspended);
    // 以后不得新增替别人新建任务的 security definer 函数：文件里写明了。
    expect(RAW[V4]).toContain('以后不得新增「替别的账号新建任务」的 security definer 函数');
    expect(f.body).toContain('if v_limit is null or v_drafts >= v_limit then');
    expect(f.body).toContain("raise exception 'connect:draft_limit';");
    expect(v4).toMatch(
      /create trigger connect_quests_draft_limit before insert on public\.connect_quests\s+for each row when \(new\.status = 'draft'\) execute function public\.connect_quests_draft_limit\(\);/,
    );
    // 本机只有一个连接，测不了并发：文件里写明了，由主导用两个连接验证。
    expect(RAW[V4]).toContain('本机的测试库（PGlite）只有一个连接，只能做顺序的测试；两个连接的并发由主导在 Supabase 测试项目上验证一次。');
    // 触发器按名字的顺序执行：先 suspended，再 draft_limit，最后 connect_0001 的 connect_quests_stamp。
    const names = ['connect_quests_block_suspended', 'connect_quests_draft_limit', 'connect_quests_stamp'];
    expect(byteOrder(names)).toEqual(names);
  });

  it('a card that disappears declines its pending invitations exactly as a student decline does (status and responded_at)', () => {
    const f = fn('connect_talent_cards_decline_pending');
    expect(f.returnsTrigger).toBe(true);
    expect(bodyLines(f.body)).toEqual([
      'begin',
      'update public.connect_invitations',
      "set status = 'declined', responded_at = now()",
      "where share_handle = old.share_handle and status = 'pending';",
      'return null;',
      'end;',
    ]);
    expect(v4).toMatch(/create trigger connect_talent_cards_decline_pending after delete on public\.connect_talent_cards\s+for each row execute function public\.connect_talent_cards_decline_pending\(\);/);
    // connect_respond_invitation（学生自己拒绝）写的是同样的两列。
    expect(fn('connect_respond_invitation').body).toMatch(/set status = 'declined', responded_at = now\(\)/);
  });

  it('every trigger is dropped if it exists before it is created (the file runs twice)', () => {
    const created = [...v4.matchAll(/create trigger (\w+) [^;]* on (public\.\w+)/g)];
    expect(created.map((m) => m[1])).toEqual(['connect_quests_block_suspended', 'connect_quests_draft_limit', 'connect_talent_cards_decline_pending']);
    for (const m of created) {
      const drop = v4.indexOf(`drop trigger if exists ${m[1]} on ${m[2]};`);
      expect(drop, m[1]).toBeGreaterThanOrEqual(0);
      expect(drop, m[1]).toBeLessThan(m.index ?? 0);
    }
  });

  it('old rows: only rows still without a reason are filled in, so a rerun changes nothing', () => {
    expect(v4).toContain('where p.status_reason is null and p.status <> \'verified\'');
    expect(v4).toMatch(/update public\.connect_quests q\s+set review_reason = 'upheld_report'\s+where q\.status = 'removed'\s+and q\.review_reason is null/);
    // 任务只认同一个事务写的两条审核记录（xmin），uphold_report 在前、时间相同；不再只比时间。
    expect(v4).toMatch(/and m\.xmin = u\.xmin\s+and m\.id > u\.id\s+and m\.created_at = u\.created_at\s+\);/);
    expect(v4).not.toContain('r.handled_at = q.reviewed_at');
  });

  it('old invitations (second round): pending ones to a student without a card are declined like the trigger does, after the trigger exists', () => {
    const backfill = v4.search(
      /update public\.connect_invitations i\s+set status = 'declined', responded_at = now\(\)\s+where i\.status = 'pending'\s+and not exists \(select 1 from public\.connect_talent_cards c where c\.share_handle = i\.share_handle\);/,
    );
    const trigger = v4.indexOf('create trigger connect_talent_cards_decline_pending after delete on public.connect_talent_cards');
    expect(trigger).toBeGreaterThan(0);
    expect(backfill).toBeGreaterThan(trigger);
  });

  /**
   * 重新定义的函数和前一版逐行比较：只多了 / 少了下面这些行（顺序也对得上）。其余每一行照抄——行为不变的另一半证据是
   * 已有的数据库测试照样通过。审核函数的签名变了（多 p_reason），其余函数的参数和函数头一字不差。
   */
  const EXPECTED_CHANGES: Record<string, { added: string[]; removed: string[] }> = {
    connect_limit: { added: ["when 'drafts_per_publisher' then 20"], removed: [] },
    connect_update_publisher: {
      added: ["status = 'unverified', status_reason = 'profile_changed', verified_at = null, updated_at = now()"],
      removed: ["status = 'unverified', verified_at = null, updated_at = now()"],
    },
    connect_review_publisher: {
      added: [
        "if v_action in ('unverify_publisher', 'suspend_publisher') then",
        'if p_reason is null or p_reason not in (',
        "'identity_not_confirmed', 'website_mismatch', 'email_domain_mismatch', 'contact_person_unclear', 'rules_broken'",
        ') then',
        "raise exception 'connect:reason_required';",
        'end if;',
        'elsif p_reason is not null then',
        "raise exception 'connect:invalid_input';",
        'end if;',
        "if v_action = 'reinstate_publisher' and v_note is null then",
        "update public.connect_publishers set status = 'verified', status_reason = null, verified_at = now() where account_id = p_account;",
        "update public.connect_publishers set status = 'unverified', status_reason = p_reason, verified_at = null where account_id = p_account;",
        "update public.connect_publishers set status = 'suspended', status_reason = p_reason, suspended_at = now() where account_id = p_account;",
        'update public.connect_publishers',
        "set status = 'unverified', status_reason = 'reinstated', verified_at = null, suspended_at = null",
        'where account_id = p_account;',
        "values (v_uid, v_action, 'publisher', p_account::text,",
        "case when p_reason is null then v_note else '[' || p_reason || ']' || coalesce(' ' || v_note, '') end);",
      ],
      removed: [
        "if v_action <> 'verify_publisher' and v_note is null then",
        "update public.connect_publishers set status = 'verified', verified_at = now() where account_id = p_account;",
        "update public.connect_publishers set status = 'unverified', verified_at = null where account_id = p_account;",
        "update public.connect_publishers set status = 'suspended', suspended_at = now() where account_id = p_account;",
        "update public.connect_publishers set status = 'unverified', verified_at = null, suspended_at = null where account_id = p_account;",
        "values (v_uid, v_action, 'publisher', p_account::text, v_note);",
      ],
    },
    connect_submit_quest: {
      added: ['reviewed_at = null, published_at = null, review_reason = null'],
      removed: ['reviewed_at = null, published_at = null'],
    },
    connect_review_quest: {
      added: [
        "v_today date := (now() at time zone 'utc')::date;",
        'v_deadline date;',
        'select q.status, q.publisher_id, q.submitted_at, q.deadline into v_status, v_publisher, v_submitted_at, v_deadline',
        "if v_action in ('reject_quest', 'remove_quest') then",
        'if p_reason is null or p_reason not in (',
        "'missing_information', 'fee_or_upfront_payment', 'source_not_official', 'eligibility_unclear',",
        "'not_an_opportunity', 'unsafe_or_inappropriate', 'duplicate', 'deadline_passed'",
        ') then',
        "raise exception 'connect:reason_required';",
        "if v_action = 'remove_quest' and p_reason in ('deadline_passed') then",
        "raise exception 'connect:reason_required';",
        'end if;',
        'elsif p_reason is not null then',
        "raise exception 'connect:invalid_input';",
        'end if;',
        'if v_deadline is null or v_deadline < v_today then',
        "raise exception 'connect:deadline_passed';",
        'end if;',
        "set status = 'published', review_reason = null, reviewed_at = now(), published_at = now()",
        "update public.connect_quests set status = 'rejected', review_reason = p_reason, reviewed_at = now() where id = p_quest;",
        "update public.connect_quests set status = 'removed', review_reason = p_reason, reviewed_at = now() where id = p_quest;",
        "values (v_uid, v_action, 'quest', p_quest::text,",
        "case when p_reason is null then v_note else '[' || p_reason || ']' || coalesce(' ' || v_note, '') end);",
      ],
      removed: [
        'select q.status, q.publisher_id, q.submitted_at into v_status, v_publisher, v_submitted_at',
        "if v_action <> 'approve_quest' and v_note is null then",
        "raise exception 'connect:note_required';",
        "set status = 'published', reviewed_at = now(), published_at = now()",
        "update public.connect_quests set status = 'rejected', reviewed_at = now() where id = p_quest;",
        "update public.connect_quests set status = 'removed', reviewed_at = now() where id = p_quest;",
        "values (v_uid, v_action, 'quest', p_quest::text, v_note);",
      ],
    },
    connect_handle_report: {
      added: [
        "set status = 'removed', review_reason = 'upheld_report', reviewed_at = now()",
        "set status = 'suspended', status_reason = 'upheld_reports', suspended_at = now()",
      ],
      removed: ["set status = 'removed', reviewed_at = now()", "set status = 'suspended', suspended_at = now()"],
    },
    connect_accounts_minor_cleanup: {
      added: ["set status = 'suspended', status_reason = 'account_not_eligible', suspended_at = now()"],
      removed: ["set status = 'suspended', suspended_at = now()"],
    },
  };

  it('the list of changes covers exactly the redefined functions', () => {
    expect(byteOrder(Object.keys(EXPECTED_CHANGES))).toEqual(byteOrder(REDEFINED_IN_V4));
  });

  it.each(REDEFINED_IN_V4)('%s: only the listed lines differ from the previous version; the header is the same', (name) => {
    const all = defs(name);
    expect(all).toHaveLength(2);
    const [before, after] = all;
    expect(after.file).toBe(V4);
    expect(bodyLines(after.header).join(' ')).toBe(bodyLines(before.header).join(' '));
    const signatureChanged = name === 'connect_review_publisher' || name === 'connect_review_quest';
    if (signatureChanged) {
      // 第三个参数是新加的 p_reason text，其余参数不变。
      expect([...after.args.slice(0, 2), ...after.args.slice(3)]).toEqual(before.args);
      expect(after.args[2]).toBe('text');
    } else {
      expect(after.args).toEqual(before.args);
    }
    expect(lineDiff(bodyLines(before.body), bodyLines(after.body))).toEqual(EXPECTED_CHANGES[name]);
    // 签名不变的函数：重新定义后照旧收回 public / anon，客户端函数照旧授权给 authenticated。
    const sig = signature(after);
    expect(v4).toContain(`revoke all on function ${sig} from public;`);
    expect(v4).toContain(`revoke all on function ${sig} from anon;`);
    if (after.returnsTrigger || INTERNAL.has(name)) expect(v4).toContain(`revoke all on function ${sig} from authenticated;`);
    else expect(v4).toContain(`grant execute on function ${sig} to authenticated;`);
  });
});

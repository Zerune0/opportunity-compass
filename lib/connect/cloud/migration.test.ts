/**
 * Connect 的三个迁移（supabase/migrations/connect_000*.sql）与 ./rules 的一致性：只读 SQL 文本，不跑数据库。
 * - connect_limit() 的四个上限 = CONNECT_LIMITS；全部 `raise exception 'connect:<code>'` 的代码集合 = CONNECT_ERROR_CODES；
 * - 表的 CHECK 清单、函数里写死的清单 = TS 的清单（键数组按 collate "C" 的字节序写）；长度与数量上限 = CONNECT_MAX；
 *   举报 snapshot 的键（connect_file_report 的 jsonb_build_object）= REPORT_*_SNAPSHOT_FIELDS；
 * - 标签词表的种子（`-- vocabulary:begin` 与 `-- vocabulary:end` 之间）= ./vocabulary 的 CONNECT_TAG_VOCABULARY，
 *   每个词都符合表的 CHECK、已经是归一化写法、不含三个以上的数字、不像联系方式；
 * - 每张表都开 RLS 并收回 anon / authenticated 的全部权限；没有任何授权给 anon 或 public；任务表没有删除权限；
 * - 每个函数都 `set search_path = ''`，都收回 public 和 anon 的执行权限；触发器函数和内部函数连 authenticated 也收回。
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
  INVITATION_RESPONSES,
  PUBLISHER_DECISIONS,
  PUBLISHER_STATUSES,
  QUEST_ACTIONS,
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
  type CloudTalentEvidence,
} from './rules';

// ───────────────────────────── 读 SQL ─────────────────────────────

/** 与 ./test-db 的 CONNECT_MIGRATIONS 相同（这里不引用它，免得静态测试加载数据库）。 */
const FILES = [
  'connect_0001_publishers_and_quests.sql',
  'connect_0002_talent_and_invitations.sql',
  'connect_0003_reports.sql',
] as const;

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
  name: string;
  /** 参数类型，如 ['uuid', 'text']。 */
  args: string[];
  /** `create or replace function` 到函数体开始的 `$$` 之间。 */
  header: string;
  body: string;
  returnsTrigger: boolean;
}

const FUNCTIONS: SqlFunction[] = [
  ...SQL.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)\$\$([\s\S]*?)\$\$;/g),
].map((m) => ({
  name: m[1],
  args: m[2]
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '')
    .map((p) => p.split(/\s+/).slice(1).join(' ')),
  header: m[3],
  body: m[4],
  returnsTrigger: /returns\s+trigger\b/.test(m[3]),
}));

function fn(name: string): SqlFunction {
  const found = FUNCTIONS.filter((f) => f.name === name);
  if (found.length !== 1) throw new Error(`function ${name}: found ${found.length}`);
  return found[0];
}

const signature = (f: SqlFunction) => `public.${f.name}(${f.args.join(', ')})`;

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
    ]) {
      expect(() => fn(name), name).not.toThrow();
    }
  });

  it('the review functions take what the reviewer saw (a timestamptz), and the old three-argument versions are dropped', () => {
    expect(signature(fn('connect_review_publisher'))).toBe('public.connect_review_publisher(uuid, text, text, timestamptz)');
    expect(signature(fn('connect_review_quest'))).toBe('public.connect_review_quest(uuid, text, text, timestamptz)');
    expect(SQL).toContain('drop function if exists public.connect_review_publisher(uuid, text, text);');
    expect(SQL).toContain('drop function if exists public.connect_review_quest(uuid, text, text);');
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
  it('connect_limit() returns exactly CONNECT_LIMITS, and is defined once', () => {
    const body = fn('connect_limit').body;
    const limits = Object.fromEntries([...body.matchAll(/when '(\w+)' then (\d+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(limits).toEqual(CONNECT_LIMITS);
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

  it('the codes raised across the three files are exactly CONNECT_ERROR_CODES', () => {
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

  it.each(CASES)('%s: %s', (where, sqlText, expected, atLeast) => {
    const text = FUNCTIONS.some((f) => f.name === where) ? fn(where).body : tableBlock(where);
    const found = numbersOf(text, sqlText);
    expect(found.length, 'occurrences').toBeGreaterThanOrEqual(atLeast);
    for (const nums of found) expect(nums).toEqual(expected);
  });

  it('every char_length comparison and every jsonb_array_length upper bound in the SQL is one of the cases above', () => {
    // 「非空」用的是 btrim(...) <> '' 和 jsonb_array_length(...) > 0，不算上限，不计。
    const total = (SQL.match(/char_length\(|jsonb_array_length\([^)]*\) > (?!0\b)\d+/g) ?? []).length;
    let matched = 0;
    for (const [where, sqlText] of CASES) {
      const text = FUNCTIONS.some((f) => f.name === where) ? fn(where).body : tableBlock(where);
      const perMatch = (sqlText.match(/char_length\(|jsonb_array_length\(/g) ?? []).length;
      matched += numbersOf(text, sqlText).length * perMatch;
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
  it('finds the functions', () => {
    expect(FUNCTIONS.length).toBeGreaterThan(25);
    expect(new Set(FUNCTIONS.map((f) => f.name)).size).toBe(FUNCTIONS.length);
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

/**
 * TS 规则（./rules）与数据库（supabase/migrations/connect_*.sql，在进程内的 Postgres 里真正执行）逐条对照：
 * 同一组输入，两边给出同一个答案——同一个拒绝代码，或者都接受（存进去的内容也相同）。
 * - 表驱动：空字符串、只有空格、只有制表符或换行；长度在上限与上限 + 1；emoji 与非 ASCII 字母；null 与空字符串；不认识的值。
 * - 每个 describe 共用一个数据库（建一个约 2 秒）；每个用例前清掉每日计数等会互相影响的状态，或者用新的账号。
 * - 「像联系方式吗」两边是同一个定义（rules.ts 的 noteLooksLikeContact = connect_looks_like_contact），没有任何接受的差别：
 *   一份长清单加上逐个码点的扫描，结果必须完全相同。两边的 NFKC 表是同一个 Unicode 版本（下面也逐个码点比对）。
 * - 标签：isAllowedTag / normalizeCloudTag 与 connect_normalize_tag + 词表逐个码点比对「在不在词表里」；
 *   归一化后的写法在词表里、或者输入只有 ASCII 时也必须相同（其余非 ASCII 的写法按设计可以不同，反正都不在词表里）。
 * - 仍然接受的差别只有任务的两条（TS 更严，见 QUEST_DIFFERENCES）。
 * - 审核时带回的时间戳两边都按微秒比较：用例里把 updated_at / submitted_at 设成固定的时刻，
 *   同一时刻的几种写法都通过，截到毫秒（JS 的 Date）或差一微秒都是 stale。
 * 这个文件不修改 SQL。绕过规则的准备步骤（直接改状态、改时间戳、暂时停用触发器）都以表所有者身份写明。
 * PGlite 的数据库是 datcollate = C、datctype = C.UTF-8；联系方式和标签的模式都写明了 ASCII 范围，不依赖 locale。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES, type AccountRole } from '../../types';
import { EVIDENCE_KINDS, EVIDENCE_STATUSES, OPPORTUNITY_CATEGORIES } from '../../validation';
import {
  MISSING_ID,
  handleOf,
  invite,
  newDraft,
  newPublisher,
  newReviewer,
  publisherReasonFor,
  questReasonFor,
  respond,
  saveSettings,
  seenSubmittedAt,
  seenUpdatedAt,
  utcDay,
} from './db-fixtures';
import {
  CLOUD_QUEST_CONTENT_FIELDS,
  CLOUD_QUEST_FORMATS,
  CONNECT_LIMITS,
  CONNECT_MAX,
  CONNECT_PUBLISHER_REASONS,
  CONNECT_QUEST_REASONS,
  PUBLISHER_DECISIONS,
  PUBLISHER_STATUSES,
  QUEST_ACTIONS,
  QUEST_REASONS_REJECT_ONLY,
  QUEST_STATUSES,
  REPORT_CARD_SNAPSHOT_FIELDS,
  REPORT_PUBLISHER_SNAPSHOT_FIELDS,
  REPORT_QUEST_SNAPSHOT_FIELDS,
  REPORT_REASONS,
  canRegisterPublisher,
  cardFromSettings,
  connectErrorCode,
  deleteQuestRefusal,
  fileReportRefusal,
  isAllowedTag,
  normalizeCloudTag,
  noteLooksLikeContact,
  publisherTransition,
  publisherUpdateResets,
  questIsComplete,
  questProblems,
  questTransition,
  respondInvitationRefusal,
  reviewPublisherRefusal,
  reviewQuestRefusal,
  saveQuestDraftRefusal,
  saveTalentSettingsRefusal,
  sendInvitationRefusal,
  settingsForAgeBand,
  submitQuestRefusal,
  suspensionDue,
  upheldReportCounts,
  validateTalentSettings,
  type CloudInvitation,
  type CloudInvitationStatus,
  type CloudPublisher,
  type CloudQuest,
  type CloudQuestContent,
  type CloudReport,
  type CloudReportPublisherSnapshot,
  type CloudReportQuestSnapshot,
  type CloudReportSnapshotByKind,
  type CloudTalentCard,
  type CloudTalentSettings,
  type CloudTalentSettingsRow,
  type ConnectErrorCode,
  type DeleteQuestFacts,
  type FileReportFacts,
  type PublisherProfileFields,
  type PublisherStatus,
  type QuestStatus,
  type RespondInvitationFacts,
  type ReviewPublisherFacts,
  type ReportTargetKind,
  type ReviewQuestFacts,
  type SendInvitationFacts,
} from './rules';
import { createTestDb, type AgeBandInDb, type Row, type TestDb } from './test-db';
import { CONNECT_TAG_VOCABULARY } from './vocabulary';

// ───────────────────────────── 工具 ─────────────────────────────

const TIMEOUT = 60_000;

type Code = ConnectErrorCode | 'unknown' | null;

/** 数据库的回答：拒绝代码（不是 connect: 开头的错误为 'unknown'）和原始信息（放进断言说明里，出错时看得到）。 */
interface DbAnswer {
  code: Code;
  message: string | null;
}
const answer = (message: string | null): DbAnswer => ({ code: message === null ? null : connectErrorCode(message), message });

/** 以表所有者身份执行；返回错误信息（成功为 null）。 */
async function adminRefusal(db: TestDb, sql: string, params: unknown[] = []): Promise<string | null> {
  try {
    await db.admin(sql, params);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** 故意传错类型的值。 */
const bad = <T,>(v: unknown): T => v as T;

/** 用例名里的值：太长时截断，看得出长度。 */
function show(v: unknown): string {
  const s = v === undefined ? 'undefined' : JSON.stringify(v);
  return s.length > 48 ? `${s.slice(0, 30)}…(${s.length} chars)` : s;
}

const EMOJI = '\u{1F600}';
const repeat = (n: number, s = 'a') => s.repeat(n);
const NBSP = '\u{A0}';
const ZWSP = '\u{200B}';
const TAGS: readonly string[] = CONNECT_TAG_VOCABULARY;

/** 每日计数只留这一条（先清空全部）。 */
async function setUsedToday(db: TestDb, account: string, kind: 'quest_submission' | 'invitation' | 'report', n: number) {
  await db.exec('delete from public.connect_daily_counts');
  if (n > 0) {
    await db.admin(
      `insert into public.connect_daily_counts (account_id, day, kind, n) values ($1, (now() at time zone 'utc')::date, $2, $3)`,
      [account, kind, n],
    );
  }
}

/** 填完整的任务内容（截止日期由用例按数据库的 UTC 日期填）。 */
const QUEST: CloudQuestContent = {
  title: 'Ocean data helper',
  goal: 'Clean and label sensor data with a mentor.',
  category: 'research',
  eligibility: 'Ages 16 and up.',
  format: 'online',
  location: null,
  schedule: 'Two hours on weekends.',
  start_date: null,
  end_date: null,
  hours_per_week: 4,
  compensation: 'Unpaid; a certificate of participation.',
  pay_usd: 0,
  no_fee: true,
  no_upfront_payment: true,
  deadline: null,
  source_url: 'https://lab.example.org/quest',
};

/**
 * 以表所有者身份直接插入一个任务（全部内容列），状态不是草稿时表约束照样检查，submitted_at 设为现在（草稿为 null）。
 * 出错时抛出。
 */
async function insertQuest(db: TestDb, publisher: string, content: Row, status: QuestStatus = 'draft'): Promise<string> {
  const values = CLOUD_QUEST_CONTENT_FIELDS.map((f) => {
    const v = content[f];
    if (v !== undefined) return v;
    return f === 'no_fee' || f === 'no_upfront_payment' ? false : null;
  });
  const placeholders = CLOUD_QUEST_CONTENT_FIELDS.map((_, i) => `$${i + 3}`).join(', ');
  const rows = await db.admin<{ id: string }>(
    `insert into public.connect_quests (publisher_id, status, submitted_at, ${CLOUD_QUEST_CONTENT_FIELDS.join(', ')})
     values ($1, $2::text, case when $2::text = 'draft' then null else now() end, ${placeholders}) returning id`,
    [publisher, status, ...values],
  );
  return rows[0].id;
}

async function questStatusOf(db: TestDb, id: string): Promise<string | null> {
  const rows = await db.admin<{ status: string }>('select status from public.connect_quests where id = $1', [id]);
  return rows[0]?.status ?? null;
}

async function publisherStatusOf(db: TestDb, id: string): Promise<string | null> {
  const rows = await db.admin<{ status: string }>('select status from public.connect_publishers where account_id = $1', [id]);
  return rows[0]?.status ?? null;
}

/** 存下来的分享设置（九个键，与 CloudTalentSettings 相同）；没有设置行时为 undefined。 */
async function storedSettings(db: TestDb, uid: string): Promise<Row | undefined> {
  const rows = await db.admin(
    `select sharing_on, share_skills, skills, share_interests, interests, share_evidence, evidence, share_note, collaboration_note
     from public.connect_talent_settings where account_id = $1`,
    [uid],
  );
  return rows[0];
}

/** 学生的名片（四项内容）；没有名片时为 null。 */
async function cardOf(db: TestDb, uid: string): Promise<Row | null> {
  const rows = await db.admin(
    `select c.skills, c.interests, c.evidence, c.collaboration_note
     from public.connect_talent_cards c join public.connect_talent_settings s on s.share_handle = c.share_handle
     where s.account_id = $1`,
    [uid],
  );
  return rows[0] ?? null;
}

const lockSettings = (db: TestDb, uid: string, locked = true) =>
  db.admin('update public.connect_talent_settings set locked_by_review = $2 where account_id = $1', [uid, locked]);

/** 什么都分享的设置（标签都在词表里）。 */
const SETTINGS: CloudTalentSettings = {
  sharing_on: true,
  share_skills: true,
  skills: [{ name: 'python', level: 'intermediate' }],
  share_interests: true,
  interests: ['climate'],
  share_evidence: true,
  evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
  share_note: true,
  collaboration_note: 'Free on weekends.',
};

/** 审核时带回的时间戳：用例先把 updated_at / submitted_at 设成这个时刻（过去的固定时刻，有微秒）。 */
const T = '2026-01-15 10:00:00.123456+00';
/** 和 T 是同一个时刻的写法：两边都算「没变」。 */
const T_SAME: [string, string][] = [
  ['the text the database returns', T],
  ['ISO with +00:00', '2026-01-15T10:00:00.123456+00:00'],
  ['ISO with Z', '2026-01-15T10:00:00.123456Z'],
  ['the same instant at +05:30', '2026-01-15T15:30:00.123456+05:30'],
  ['the same instant at -0800', '2026-01-15T02:00:00.123456-0800'],
];
/** 不是 T 的时刻：两边都是 stale。 */
const T_OTHER: [string, string][] = [
  ['cut to milliseconds (what a JS Date gives)', '2026-01-15T10:00:00.123Z'],
  ['one microsecond later', '2026-01-15 10:00:00.123457+00'],
  ['one microsecond earlier', '2026-01-15 10:00:00.123455+00'],
  ['the same clock time at +01', '2026-01-15 10:00:00.123456+01'],
  ['no fraction', '2026-01-15 10:00:00+00'],
];

// ───────────────────────────── 像联系方式吗 ─────────────────────────────

/** 绕过尝试（与 rules.test.ts 相同）：两边都必须认出来。 */
const CONTACT_BYPASSES: string[] = [
  'jane @ gmail . com',
  'jane at gmail dot com',
  'jane(at)gmail(dot)com',
  'jane\u{FF20}gmail\u{FF0E}com',
  '555 - 123 - 4567',
  '555  123  4567',
  '555/123/4567',
  '555_123_4567',
  '555,123,4567',
  `555${ZWSP}123${ZWSP}4567`,
  '\u{FF15}\u{FF15}\u{FF15}\u{FF11}\u{FF12}\u{FF13}\u{FF14}\u{FF15}\u{FF16}\u{FF17}',
  'linktr.ee/jane',
  'example.xyz',
  `gmail${ZWSP}.com`,
];

/** 普通句子（与 rules.test.ts 相同）：两边都不算。 */
const CONTACT_PLAIN: string[] = [
  'Free on weekends, I like climate data.',
  'Available from 2026-12-20 to 2027-01-15',
  'I am good at math and at chess.',
  'I work at a lab and like polka dot art',
  'meet at noon, then dot the i',
  '\u{622A}\u{6B62}2026-12-20',
  'Grade 11, 3 years of robotics',
];

/** 定义本身会当成联系方式的普通句子（报告里列出）：两边都是 true。 */
const CONTACT_SURPRISES: string[] = [
  'GPA 3.95, SAT 1520',
  'Ranked 1st of 2000 students in 2025',
  'Free 12/20/2026 to 1/15/2027',
  'I know ASP.NET',
  'React/Next.js/Node',
];

/** Unicode 的各种空白：NFKC 变成空格的、换成空格的、删掉的，还有 NFKC 不动的 U+0085。 */
const UNICODE_SPACES: string[] = ['\u{A0}', '\u{1680}', '\u{2007}', '\u{202F}', '\u{FEFF}', '\u{85}', '\u{2028}', '\u{3000}', '\u{2003}', ZWSP, '\u{2060}', '\u{AD}'];

/** 两边必须给出相同结果的字符串（结果是 true 还是 false 都可以）。 */
const CONTACT_CASES: string[] = [
  // 空、空白
  '',
  ' ',
  '   ',
  '\t',
  '\n',
  '\r\n',
  ' \t\n ',
  '\u{3000}',
  '\u{2028}',
  ZWSP,
  '\u{AD}\u{FEFF}\u{2060}',
  repeat(1001, ' '),
  repeat(1001, '\t'),
  repeat(1001, '\n'),
  repeat(1001, ZWSP),
  // 普通文字（含非 ASCII 字母与 emoji）
  'python',
  'Free on weekends.',
  'I like 3D printing and robotics',
  'Team of 5, since 2019',
  'caf\u{E9}',
  'na\u{EF}ve r\u{E9}sum\u{E9}',
  '\u{4E2D}\u{6587}\u{8BF4}\u{660E}',
  '\u{41F}\u{440}\u{438}\u{432}\u{435}\u{442}',
  EMOJI,
  repeat(500, EMOJI),
  'e.g. this',
  'i.e. that',
  'U.S. history',
  'version 2.0',
  'v1.2.3',
  'node.js',
  'file.txt',
  'Mr.Smith',
  // 长度（按原文的字符数）
  repeat(1000),
  repeat(1001),
  `a${repeat(1000, ' ')}`,
  `${repeat(500, ' ')}a${repeat(500, ' ')}`,
  repeat(1000, '\u{4E2D}'),
  repeat(1001, '\u{4E2D}'),
  repeat(1001, '\u{E9}'),
  repeat(1000, EMOJI),
  repeat(1001, EMOJI),
  `a${repeat(999, EMOJI)}`,
  `a${repeat(1000, ZWSP)}`,
  // 邮箱
  'me@example.com',
  'ME@EXAMPLE.COM',
  'a@b.c',
  'first.last+tag@sub.domain.org',
  'write to me@example.com today',
  'a@b',
  '@b.c',
  'a@b.',
  'a @b.c',
  'a@ b.c',
  'a@b .c',
  'a@b\t.c',
  'me[at]example[dot]com',
  'name@localhost',
  'a@@b.c',
  '\u{E9}@\u{E9}.\u{E9}',
  'me@\u{4F8B}\u{5B50}.\u{4E2D}\u{56FD}',
  'me@\u{E9}xample.com',
  '\u{FE6B}',
  '\u{FF20}',
  'me\u{AD}@example.com',
  // 网址
  'https://x',
  'http://x',
  'HTTPS://X',
  'https:// x',
  'https://',
  'https://\u{E9}',
  `https://${ZWSP}x`,
  'https:\u{FF0F}\u{FF0F}x',
  'www.x',
  'WWW.X',
  'www.',
  'www. x',
  'www.\u{E9}',
  `www${ZWSP}.example.org`,
  '\u{FF57}\u{FF57}\u{FF57}.x',
  'wwwx.com',
  'example.com',
  'EXAMPLE.COM',
  'Example.Org',
  'sub.example.org',
  'my-site.io',
  'site.app',
  'x.ly',
  'a.us',
  'example.comm',
  'example.c',
  'example .com',
  'example. com',
  '_example.com',
  'example.com_',
  'example.com.',
  '(example.com)',
  'example.com/path',
  '-example.com',
  'see example.com!',
  '\u{E9} example.com',
  'example.com \u{E9}',
  'a\u{301}example.com',
  `${EMOJI}example.com`,
  `example.com${EMOJI}`,
  'example.com\u{3002}',
  'example.\u{E7}om',
  'example\u{2024}com',
  'example\u{FF0E}com',
  'example\u{FEFF}.com',
  '\u{FB01}le.com',
  'caf\u{E9}example.com',
  '\u{E9}example.com',
  'example.com\u{E9}',
  'ex\u{E4}mple.com',
  '\u{8054}\u{7CFB}example.com',
  'example.com\u{5F88}\u{597D}',
  'mailto:me',
  'ftp://files',
  '\u{FF45}\u{FF58}\u{FF41}\u{FF4D}\u{FF50}\u{FF4C}\u{FF45}\u{FF0E}\u{FF43}\u{FF4F}\u{FF4D}',
  '\u{FF21}\u{FF22}\u{FF23}.com',
  '\u{212A}.com',
  '\u{17F}.com',
  '\u{130}.com',
  'my.page/me',
  'a.b/c',
  'ab.c/d',
  // (at) / [dot]、「单词 at、空格、一个 1–40 个字符的词、空格、单词 dot」
  '(at)',
  '[ dot ]',
  '( AT )',
  '\u{FF08}at\u{FF09}',
  '\u{2474}',
  'jane at gmail dot com',
  'JANE AT GMAIL DOT COM',
  'Jane At Gmail Dot Com',
  'at x dot',
  'at   gmail   dot',
  'at\tgmail\ndot',
  `at${ZWSP} gmail dot`,
  'at\u{3000}gmail\u{A0}dot',
  'at g.mail dot',
  'at gmail dot.',
  `at ${repeat(40)} dot`,
  `at ${repeat(41)} dot`,
  `at ${repeat(40, EMOJI)} dot`,
  `at ${repeat(41, EMOJI)} dot`,
  `at ${repeat(39, '\u{E9}')}\u{301} dot`,
  `at ${repeat(20, '\u{FB01}')} dot`,
  `at ${repeat(21, '\u{FB01}')} dot`,
  `at ${repeat(40, '\u{FF41}')} dot`,
  'at \u{FDFA} dot',
  'at dot',
  'at  dot',
  'atgmail dot',
  'at gmaildot',
  'cat gmail dot',
  'at gmail dotty',
  'at gmail dot_',
  'at_x dot',
  'meet at noon, then dot the i',
  'dot then at',
  'cat and dotted lines',
  'at\u{E9}dot',
  'at \u{E9} dot',
  '\u{E9}at x dot\u{E9}',
  'at.dot',
  'at_dot',
  'at x dot at y dot',
  'look at the dot',
  // 电话号码
  '5551234567',
  '555 123 4567',
  '555-123-4567',
  '(555) 123-4567',
  '555.123.4567',
  '+1 555 123 4567',
  'call 555 123 4567',
  '123456',
  '1234567',
  '12 34 56 7',
  '1  234567',
  '1--234567',
  '1\t2\t3\t4\t5\t6\t7',
  '1\n2\n3\n4\n5\n6\n7',
  '1\v2\f3\r4 5 6 7',
  '1_2_3_4_5_6_7',
  '1/2/3/4/5/6/7',
  '\u{FF11}\u{FF12}\u{FF13}\u{FF14}\u{FF15}\u{FF16}\u{FF17}\u{FF18}',
  '\u{B9}\u{B2}\u{B3}\u{2074}\u{2075}\u{2076}\u{2077}',
  '\u{2460}\u{2461}\u{2462}\u{2463}\u{2464}\u{2465}\u{2466}',
  '\u{661}\u{662}\u{663}\u{664}\u{665}\u{666}\u{667}\u{668}',
  '\u{1D7CE}\u{1D7CF}\u{1D7D0}\u{1D7D1}\u{1D7D2}\u{1D7D3}\u{1D7D4}',
  ...UNICODE_SPACES.flatMap((c) => [`555${c}123${c}4567`, `a@b${c}.c`, `www.${c}x`, `example${c}.com`, `at${c}dot`, `(${c}at${c})`]),
  // 日期（先去掉 YYYY-MM-DD，再数数字）
  '2026-12-05',
  'from 2026-12-20 to 2027-01-05',
  '20261205',
  '2026-12-05 1234567',
  '2026-12-051',
  '2026/12/05',
  'x2026-12-05y 1234567',
  'x_2026-12-05 1',
  '(2026-12-05)',
  '2026-12-05.',
  `2026-12-05${EMOJI}`,
  `${EMOJI}2026-12-05`,
  '\u{E9}2026-12-05',
  '2026-12-05\u{E9}',
  '\u{622A}\u{6B62}2026-12-20',
  '2026-12-20\u{53F7}',
  '\u{FF12}\u{FF10}\u{FF12}\u{FF16}-12-05',
  '2026\u{2011}12\u{2011}05',
  '2026-12-05 2027-01-05 12',
  ...CONTACT_BYPASSES,
  ...CONTACT_PLAIN,
  ...CONTACT_SURPRISES,
];

/** 一批字符串交给 connect_looks_like_contact（一次查询一批，按原来的顺序返回）。不能有 NUL 或单独的代理项。 */
async function sqlContactMany(db: TestDb, inputs: readonly string[]): Promise<boolean[]> {
  const out: boolean[] = [];
  for (let i = 0; i < inputs.length; i += 5000) {
    const rows = await db.admin<{ a: boolean[] | null }>(
      `select jsonb_agg(public.connect_looks_like_contact(t.x) order by t.i) as a
       from jsonb_array_elements_text($1::jsonb) with ordinality as t(x, i)`,
      [JSON.stringify(inputs.slice(i, i + 5000))],
    );
    out.push(...(rows[0].a ?? []));
  }
  return out;
}

/** 两边回答不同的字符串（附上两边的回答）。 */
async function contactDifferences(db: TestDb, inputs: readonly string[]): Promise<{ differ: string[]; found: number }> {
  const sql = await sqlContactMany(db, inputs);
  expect(sql).toHaveLength(inputs.length);
  const differ: string[] = [];
  inputs.forEach((s, i) => {
    const ts = noteLooksLikeContact(s);
    if (sql[i] !== ts) differ.push(`${show(s)} [${Array.from(s, (ch) => ch.codePointAt(0)?.toString(16)).join(' ')}]: sql ${sql[i]}, ts ${ts}`);
  });
  return { differ, found: sql.filter(Boolean).length };
}

/** 扫描用的码点：ASCII、NFKC 会改变的、JS 的空白、Unicode 的空白 / 控制 / 格式字符（不含 NUL 和代理项）。 */
function interestingCodePoints(): number[] {
  const out: number[] = [];
  for (let c = 1; c <= 0x10ffff; c += 1) {
    if (c >= 0xd800 && c <= 0xdfff) continue;
    const ch = String.fromCodePoint(c);
    if (c < 0x80 || ch.normalize('NFKC') !== ch || /\s/u.test(ch) || /[\p{Z}\p{Cc}\p{Cf}]/u.test(ch)) out.push(c);
  }
  return out;
}

/** 每个码点放进这些位置：单独一个、凑成 7 个数字、跟在 www. 后面、做域名的一部分或边界、隔开 at 和 dot、在括号里。 */
const CONTACT_TEMPLATES: ((c: string) => string)[] = [
  (c) => c,
  (c) => `${c}123456`,
  (c) => `www.${c}`,
  (c) => `https:/${c}/x`,
  (c) => `example.co${c}`,
  (c) => `${c}example.com`,
  (c) => `example.com${c}`,
  (c) => `example${c}com`,
  (c) => `at${c}dot`,
  (c) => `at ${c} dot`,
  (c) => `at ${c}${repeat(39)} dot`,
  (c) => `(${c}at)`,
  (c) => `2026-12-05${c}1`,
  (c) => `my.page${c}me`,
];

describe('noteLooksLikeContact ↔ connect_looks_like_contact (one definition, no accepted differences)', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
  }, TIMEOUT);
  afterAll(() => db.close());

  it(`agrees on ${CONTACT_CASES.length} strings`, async () => {
    const { differ, found } = await contactDifferences(db, CONTACT_CASES);
    expect(differ).toEqual([]);
    // 清单两边都有：不是全部 false 或全部 true。
    expect(found).toBeGreaterThan(100);
    expect(CONTACT_CASES.length - found).toBeGreaterThan(80);
  }, TIMEOUT);

  it('null is false on both sides', async () => {
    const rows = await db.admin<{ v: boolean }>('select public.connect_looks_like_contact(null) as v');
    expect(rows[0].v).toBe(false);
    expect(noteLooksLikeContact(bad<string>(null))).toBe(false);
  });

  it('every bypass attempt is caught on both sides', async () => {
    const sql = await sqlContactMany(db, CONTACT_BYPASSES);
    CONTACT_BYPASSES.forEach((s, i) => {
      expect(sql[i], `sql ${show(s)}`).toBe(true);
      expect(noteLooksLikeContact(s), `ts ${show(s)}`).toBe(true);
    });
  });

  it('plain sentences are left alone on both sides', async () => {
    const sql = await sqlContactMany(db, CONTACT_PLAIN);
    CONTACT_PLAIN.forEach((s, i) => {
      expect(sql[i], `sql ${show(s)}`).toBe(false);
      expect(noteLooksLikeContact(s), `ts ${show(s)}`).toBe(false);
    });
  });

  it('the definition flags these ordinary sentences, on both sides (listed in the report)', async () => {
    const sql = await sqlContactMany(db, CONTACT_SURPRISES);
    CONTACT_SURPRISES.forEach((s, i) => {
      expect(sql[i], `sql ${show(s)}`).toBe(true);
      expect(noteLooksLikeContact(s), `ts ${show(s)}`).toBe(true);
    });
  });

  it('NFKC gives the same result on both sides for every code point (the definition starts with NFKC)', async () => {
    const [{ u }] = await db.admin<{ u: string }>('select unicode_version() as u');
    const chars: string[] = [];
    for (let c = 1; c <= 0x10ffff; c += 1) if (c < 0xd800 || c > 0xdfff) chars.push(String.fromCodePoint(c));
    const differ: string[] = [];
    for (let i = 0; i < chars.length; i += 50_000) {
      const batch = chars.slice(i, i + 50_000);
      const rows = await db.admin<{ a: string[] }>(
        `select jsonb_agg(normalize(t.x, nfkc) order by t.i) as a from jsonb_array_elements_text($1::jsonb) with ordinality as t(x, i)`,
        [JSON.stringify(batch)],
      );
      batch.forEach((ch, j) => {
        if (rows[0].a[j] !== ch.normalize('NFKC')) differ.push(`U+${ch.codePointAt(0)?.toString(16)}`);
      });
    }
    expect(differ, `Postgres Unicode ${u}, Node Unicode ${process.versions.unicode}`).toEqual([]);
  }, TIMEOUT);

  it(`sweep: every ASCII, NFKC-changing, whitespace, control or format code point in ${CONTACT_TEMPLATES.length} positions`, async () => {
    const points = interestingCodePoints();
    const inputs = points.flatMap((c) => CONTACT_TEMPLATES.map((t) => t(String.fromCodePoint(c))));
    const { differ, found } = await contactDifferences(db, inputs);
    expect(differ.slice(0, 50), `${differ.length} differences`).toEqual([]);
    expect(points.length).toBeGreaterThan(5000);
    expect(found).toBeGreaterThan(points.length * 3);
    expect(inputs.length - found).toBeGreaterThan(points.length * 3);
  }, TIMEOUT);

  it('the database runs with collation C and ctype C.UTF-8 (the patterns spell out ASCII ranges, so they do not depend on it)', async () => {
    const rows = await db.admin<{ datcollate: string; datctype: string }>(
      'select datcollate, datctype from pg_database where datname = current_database()',
    );
    expect(rows[0]).toEqual({ datcollate: 'C', datctype: 'C.UTF-8' });
  });
});

// ───────────────────────────── 标签词表 ─────────────────────────────

describe('tags: normalizeCloudTag / isAllowedTag ↔ connect_normalize_tag and connect_tag_vocabulary', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
  }, TIMEOUT);
  afterAll(() => db.close());

  /**
   * 每个输入的 [归一化后的写法, 在不在词表里]（connect_normalize_tag 是内部函数，以表所有者身份调用）。
   * 子查询里的 offset 0 让每个输入只归一化一次（不然子查询被展开，s.n 的两处各算一遍；结果相同，只是慢）。
   */
  async function sqlTags(inputs: readonly string[]): Promise<[string, boolean][]> {
    const out: [string, boolean][] = [];
    for (let i = 0; i < inputs.length; i += 20_000) {
      const rows = await db.admin<{ a: [string, boolean][] | null }>(
        `select jsonb_agg(jsonb_build_array(s.n, exists (select 1 from public.connect_tag_vocabulary v where v.tag = s.n)) order by s.i) as a
         from (select t.i, public.connect_normalize_tag(t.x) as n from jsonb_array_elements_text($1::jsonb) with ordinality as t(x, i) offset 0) s`,
        [JSON.stringify(inputs.slice(i, i + 20_000))],
      );
      out.push(...(rows[0].a ?? []));
    }
    return out;
  }

  /** 「在不在词表里」必须相同；在词表里或输入只有 ASCII 时，归一化后的写法也必须相同。 */
  async function tagDifferences(inputs: readonly string[]): Promise<{ differ: string[]; allowed: number }> {
    const sql = await sqlTags(inputs);
    expect(sql).toHaveLength(inputs.length);
    const differ: string[] = [];
    let allowed = 0;
    inputs.forEach((x, i) => {
      const [n, inVocabulary] = sql[i];
      const ts = isAllowedTag(x);
      if (ts) allowed += 1;
      if (inVocabulary !== ts) differ.push(`${show(x)}: in the vocabulary sql ${inVocabulary} (${show(n)}), ts ${ts} (${show(normalizeCloudTag(x))})`);
      else if ((ts || /^[\x01-\x7f]*$/.test(x)) && n !== normalizeCloudTag(x)) differ.push(`${show(x)}: sql ${show(n)}, ts ${show(normalizeCloudTag(x))}`);
    });
    return { differ, allowed };
  }

  it('the table holds exactly CONNECT_TAG_VOCABULARY', async () => {
    const rows = await db.admin<{ tag: string }>('select tag from public.connect_tag_vocabulary order by tag collate "C"');
    expect(rows.map((r) => r.tag)).toEqual([...TAGS].sort());
  });

  it('agrees on many spellings of every vocabulary tag', async () => {
    const inputs = TAGS.flatMap((t) => {
      const spaced = t.replace(/_/g, ' ');
      return [
        t,
        t.toUpperCase(),
        ` ${t} `,
        spaced,
        spaced.replace(/\b\w/g, (ch) => ch.toUpperCase()),
        t.replace(/_/g, '-'),
        t.replace(/_/g, ' - '),
        t.replace(/_/g, '__'),
        `\t${spaced.toUpperCase()}\n`,
        `${NBSP}${t}\u{3000}`,
        `\u{FEFF}${t}\u{2028}`,
        t.replace(/_/g, '\u{2003}'),
        t.replace(/_/g, ZWSP),
        t.replace(/_/g, '\u{85}'),
        t.replace(/k/g, '\u{212A}'),
        t.replace(/i/g, '\u{130}'),
        t.replace(/s/g, '\u{17F}'),
        t.replace(/a/g, '\u{FF41}'),
        `_${t}`,
        `${t}-`,
        `${t}s`,
      ];
    });
    const { differ, allowed } = await tagDifferences(inputs);
    expect(differ).toEqual([]);
    expect(allowed).toBeGreaterThan(TAGS.length * 12);
    expect(inputs.length - allowed).toBeGreaterThan(TAGS.length * 3);
  }, TIMEOUT);

  it('agrees on every BMP code point in data?science, networ?ing and ?python?', async () => {
    const inputs: string[] = [];
    for (let c = 1; c <= 0xffff; c += 1) {
      if (c >= 0xd800 && c <= 0xdfff) continue;
      const ch = String.fromCodePoint(c);
      inputs.push(`data${ch}science`, `networ${ch}ing`, `${ch}python${ch}`);
    }
    const { differ, allowed } = await tagDifferences(inputs);
    expect(differ.slice(0, 50), `${differ.length} differences`).toEqual([]);
    // 在词表里的只有：data?science 里 JS 的 25 个空白字符和 _、-（27 个）；networ?ing 里 k、K、开尔文符号（3 个）；
    // ?python? 里两头的 25 个空白字符（被去掉）。
    expect(allowed).toBe(27 + 3 + 25);
  }, TIMEOUT);
});

// ───────────────────────────── 发布者与任务 ─────────────────────────────

describe('publishers and quests', () => {
  let db: TestDb;
  let reviewer: string;
  let verified: string;
  let unverified: string;
  let suspended: string;
  let other: string;
  let student: string;
  /** 注册成发布者之后才拿到 reviewer 角色的账号：不算审核人。 */
  let publisherReviewer: string;
  /** 有 reviewer 角色的 13–17 岁账号：不算审核人。 */
  let minorReviewer: string;
  let today: string;
  let yesterday: string;
  let later: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    verified = await newPublisher(db, reviewer);
    unverified = await newPublisher(db, reviewer, { status: 'unverified' });
    suspended = await newPublisher(db, reviewer, { status: 'suspended' });
    other = await newPublisher(db, reviewer);
    student = await db.newAccount('18_plus');
    publisherReviewer = await newPublisher(db, reviewer, { status: 'unverified', name: 'Reviewer Lab' });
    await db.admin('update public.accounts set roles = $2 where id = $1', [publisherReviewer, ['student', 'reviewer']]);
    minorReviewer = await db.newAccount('13_17', ['student', 'reviewer']);
    today = await utcDay(db, 0);
    yesterday = await utcDay(db, -1);
    later = await utcDay(db, 30);
  }, TIMEOUT);
  afterAll(() => db.close());

  const callers = () => ({ reviewer, student, publisherReviewer, minorReviewer });
  type CallerKind = keyof ReturnType<typeof callers>;
  /**
   * connect_0004 起每个发布者最多 20 条草稿（对表所有者也算）。下面表驱动的用例给同一个发布者插很多条，所以插草稿之前
   * 先清掉它已有的草稿——只是准备步骤；草稿上限本身由 saveQuestDraftRefusal 的用例比对。
   */
  const insertFreshQuest = async (publisher: string, content: Row, status: QuestStatus = 'draft') => {
    if (status === 'draft') await db.admin(`delete from public.connect_quests where publisher_id = $1 and status = 'draft'`, [publisher]);
    return insertQuest(db, publisher, content, status);
  };
  const register = (uid: string) =>
    db.refusal(uid, 'select public.connect_register_publisher($1, $2, $3, $4)', ['Tide Pool Club', 'student_club', null, null]);

  it('canRegisterPublisher ↔ connect_register_publisher: every age band × role set', async () => {
    const ROLE_SETS: AccountRole[][] = [
      [],
      ['student'],
      ['organizer'],
      ['admin'],
      ['reviewer'],
      ['student', 'reviewer'],
      ['organizer', 'admin'],
      ['admin', 'reviewer'],
      [...ACCOUNT_ROLES],
    ];
    const seen = new Set<Code>();
    for (const band of ['13_17', '18_plus'] as const) {
      for (const roles of ROLE_SETS) {
        const id = await db.newAccount(band, roles);
        const db_ = answer(await register(id));
        expect(db_.code, `${band}, ${JSON.stringify(roles)}: ${db_.message}`).toBe(canRegisterPublisher(band, roles));
        seen.add(db_.code);
      }
    }
    expect([...seen].sort()).toEqual(['adults_only', null, 'reviewers_cannot_publish'].sort());
  });

  it('canRegisterPublisher ↔ connect_register_publisher: registered first, given the reviewer role later', async () => {
    const id = await db.newAccount('18_plus');
    expect(await register(id)).toBeNull();
    await db.admin('update public.accounts set roles = $2 where id = $1', [id, ['student', 'reviewer']]);
    // reviewers_cannot_publish 在 already_registered 之前。
    expect(answer(await register(id)).code).toBe(canRegisterPublisher('18_plus', ['student', 'reviewer']));
    expect(canRegisterPublisher('18_plus', ['student', 'reviewer'])).toBe('reviewers_cannot_publish');
    // 这个账号也不算审核人（有发布者身份）。
    const target = await newPublisher(db, reviewer, { status: 'unverified' });
    const db_ = answer(await db.refusal(id, `select public.connect_review_publisher($1, 'suspend', 'rules_broken', 'x', null)`, [target]));
    expect(db_.code, String(db_.message)).toBe('not_reviewer');
  });

  it('publisherTransition ↔ connect_review_publisher: every status × decision, and unknown decisions', async () => {
    const target = await newPublisher(db, reviewer, { status: 'unverified' });
    let checked = 0;
    for (const status of PUBLISHER_STATUSES) {
      for (const decision of [...PUBLISHER_DECISIONS, 'approve', 'VERIFY', '']) {
        // connect_0004：已核验的行原因必须为空（表约束），准备步骤一起清掉；要原因的决定带一个审核人可选的原因。
        await db.admin('update public.connect_publishers set status = $2, status_reason = null where account_id = $1', [target, status]);
        const db_ = answer(
          await db.refusal(reviewer, 'select public.connect_review_publisher($1, $2, $3, $4, $5::timestamptz)', [
            target,
            decision,
            publisherReasonFor(decision),
            'Checked by the review team.',
            await seenUpdatedAt(db, target),
          ]),
        );
        const after = await publisherStatusOf(db, target);
        const next = publisherTransition(status, bad(decision));
        const label = `${status} + ${show(decision)}: ${db_.message}`;
        if (next === null) {
          expect(db_.code, label).toBe('bad_transition');
          expect(after, label).toBe(status);
        } else {
          expect(db_.code, label).toBeNull();
          expect(after, label).toBe(next);
        }
        checked += 1;
      }
    }
    expect(checked).toBe(PUBLISHER_STATUSES.length * (PUBLISHER_DECISIONS.length + 3));
  }, TIMEOUT);

  interface ReviewPublisherCase {
    label: string;
    expected: ConnectErrorCode | null;
    caller?: CallerKind;
    /** 缺省是一个新的发布者；missing = 不存在的账号；self = 调用者自己。 */
    target?: 'missing' | 'self';
    /** 目标发布者的状态（缺省 unverified）。 */
    status?: PublisherStatus;
    /** 目标账号的年龄段改成了 13_17（触发器停用它之后，再由表所有者把状态改回 status）。 */
    minor?: boolean;
    decision: unknown;
    note?: unknown;
    /** 原因（缺省：unverify / suspend 用 rules_broken，其余 null）。 */
    reason?: unknown;
    /** 带回的 updated_at（缺省 T，与资料现在的 updated_at 相同）。 */
    seen?: string | null;
  }
  const rp = (label: string, expected: ConnectErrorCode | null, c: Omit<ReviewPublisherCase, 'label' | 'expected'>): ReviewPublisherCase => ({
    label,
    expected,
    ...c,
  });
  const TOO_LONG = repeat(CONNECT_MAX.review_note + 1);

  const REVIEW_PUBLISHER_CASES: ReviewPublisherCase[] = [
    ...T_SAME.map(([name, seen]) => rp(`verify, seen = ${name}`, null, { decision: 'verify', seen })),
    ...T_OTHER.map(([name, seen]) => rp(`verify, seen = ${name}`, 'stale', { decision: 'verify', seen })),
    rp('verify, no seen value', 'stale', { decision: 'verify', seen: null }),
    rp('verify with a note', null, { decision: 'verify', note: 'Checked the website.' }),
    rp('verify with a blank note', null, { decision: 'verify', note: '   ' }),
    rp(`verify, a note of ${CONNECT_MAX.review_note} characters with spaces around it`, null, {
      decision: 'verify',
      note: `  ${repeat(CONNECT_MAX.review_note)}  `,
    }),
    rp('verify, a note of 1000 emoji', null, { decision: 'verify', note: repeat(CONNECT_MAX.review_note, EMOJI) }),
    rp('verify, a note that is too long', 'invalid_input', { decision: 'verify', note: TOO_LONG }),
    rp('verify, a tab and 1000 characters (btrim keeps the tab)', 'invalid_input', { decision: 'verify', note: `\t${repeat(1000)}` }),
    rp('verify, stale and a note that is too long (stale first)', 'stale', { decision: 'verify', seen: null, note: TOO_LONG }),
    rp('verify a 13–17 account', 'adults_only', { decision: 'verify', minor: true }),
    rp('verify a 13–17 account, stale (stale first)', 'stale', { decision: 'verify', minor: true, seen: T_OTHER[0][1] }),
    rp('verify a 13–17 account, a note that is too long (invalid_input first)', 'invalid_input', { decision: 'verify', minor: true, note: TOO_LONG }),
    rp('verify a verified publisher, no seen value (bad_transition first)', 'bad_transition', { decision: 'verify', status: 'verified', seen: null }),
    rp('verify a suspended publisher', 'bad_transition', { decision: 'verify', status: 'suspended' }),
    rp('unverify with a note (seen is not looked at)', null, { decision: 'unverify', status: 'verified', note: 'Checking again.', seen: null }),
    rp('unverify, an old seen value is not looked at', null, { decision: 'unverify', status: 'verified', note: 'Checking again.', seen: T_OTHER[1][1] }),
    // connect_0004 改了这三条和下面 suspend、reinstate 各一条：备注改为可选（以前是 note_required）。
    rp('unverify without a note', null, { decision: 'unverify', status: 'verified' }),
    rp('unverify with a blank note', null, { decision: 'unverify', status: 'verified', note: '   ' }),
    rp('unverify with an empty note', null, { decision: 'unverify', status: 'verified', note: '' }),
    rp('unverify, a note that is too long', 'invalid_input', { decision: 'unverify', status: 'verified', note: TOO_LONG }),
    rp('unverify an unverified publisher', 'bad_transition', { decision: 'unverify', note: 'x' }),
    rp('suspend an unverified publisher', null, { decision: 'suspend', note: 'Spam.' }),
    rp('suspend a verified publisher', null, { decision: 'suspend', status: 'verified', note: 'Spam.' }),
    rp('suspend without a note', null, { decision: 'suspend' }),
    rp('suspend a suspended publisher', 'bad_transition', { decision: 'suspend', status: 'suspended', note: 'x' }),
    rp('reinstate a suspended publisher', null, { decision: 'reinstate', status: 'suspended', note: 'Appeal accepted.' }),
    rp('reinstate a suspended 13–17 account (only verify looks at the age band)', null, {
      decision: 'reinstate',
      status: 'suspended',
      minor: true,
      note: 'Appeal accepted.',
    }),
    rp('reinstate a verified publisher', 'bad_transition', { decision: 'reinstate', status: 'verified', note: 'x' }),
    // 第二轮：reinstate 的说明仍然必须写（没有原因代码，说明是唯一的理由记录）；在原因的检查之后、说明长度之前。
    rp('reinstate without a note', 'note_required', { decision: 'reinstate', status: 'suspended' }),
    rp('reinstate with a blank note', 'note_required', { decision: 'reinstate', status: 'suspended', note: '   ' }),
    rp('reinstate with an empty note', 'note_required', { decision: 'reinstate', status: 'suspended', note: '' }),
    rp('reinstate, a note that is too long', 'invalid_input', { decision: 'reinstate', status: 'suspended', note: TOO_LONG }),
    rp('reinstate a verified publisher without a note (bad_transition first)', 'bad_transition', { decision: 'reinstate', status: 'verified' }),
    rp('reinstate with a reason and no note (invalid_input first)', 'invalid_input', { decision: 'reinstate', status: 'suspended', reason: 'rules_broken' }),
    rp('a student, reinstate without a note (not_reviewer first)', 'not_reviewer', { caller: 'student', decision: 'reinstate', status: 'suspended' }),
    // connect_0004：原因。审核人可选的每一项都能用；其余（空、大小写不同、自动的那几项）都是 reason_required。
    ...CONNECT_PUBLISHER_REASONS.reviewer.flatMap((reason) => [
      rp(`unverify, reason ${reason}`, null, { decision: 'unverify', status: 'verified', reason }),
      rp(`suspend, reason ${reason}`, null, { decision: 'suspend', reason }),
    ]),
    ...[null, '', '  ', 'RULES_BROKEN', ' rules_broken', 'other', ...CONNECT_PUBLISHER_REASONS.automatic].flatMap((reason) => [
      rp(`unverify, reason ${show(reason)}`, 'reason_required', { decision: 'unverify', status: 'verified', note: 'x', reason }),
      rp(`suspend, reason ${show(reason)}`, 'reason_required', { decision: 'suspend', note: 'x', reason }),
    ]),
    ...['rules_broken', 'reinstated', '', 'x'].flatMap((reason) => [
      rp(`verify with reason ${show(reason)}`, 'invalid_input', { decision: 'verify', reason }),
      rp(`reinstate with reason ${show(reason)}`, 'invalid_input', { decision: 'reinstate', status: 'suspended', reason }),
    ]),
    rp('unverify, no reason and a note that is too long (reason first)', 'reason_required', {
      decision: 'unverify',
      status: 'verified',
      reason: null,
      note: TOO_LONG,
    }),
    rp('verify, stale and a reason (stale first)', 'stale', { decision: 'verify', seen: null, reason: 'rules_broken' }),
    rp('verify a verified publisher with a reason (bad_transition first)', 'bad_transition', { decision: 'verify', status: 'verified', reason: 'x' }),
    rp('verify a 13–17 account with a reason (invalid_input before adults_only)', 'invalid_input', { decision: 'verify', minor: true, reason: 'x' }),
    rp('unverify an unverified publisher without a reason (bad_transition first)', 'bad_transition', { decision: 'unverify', reason: null }),
    rp('an unknown decision with a reason (bad_transition first)', 'bad_transition', { decision: 'x', reason: 'rules_broken' }),
    rp('a student, suspend without a reason (not_reviewer first)', 'not_reviewer', { caller: 'student', decision: 'suspend', reason: null }),
    ...['approve', 'VERIFY', '', null].map((decision) => rp(`decision ${show(decision)}`, 'bad_transition', { decision, note: 'x' })),
    rp('a publisher that does not exist', 'not_found', { decision: 'verify', target: 'missing' }),
    rp('the reviewer reviews themselves (own_record before not_found)', 'own_record', { decision: 'verify', target: 'self' }),
    rp('a student', 'not_reviewer', { caller: 'student', decision: 'verify' }),
    rp('a student reviewing themselves (not_reviewer first)', 'not_reviewer', { caller: 'student', target: 'self', decision: 'verify' }),
    rp('a reviewer who is also a publisher', 'not_reviewer', { caller: 'publisherReviewer', decision: 'verify' }),
    rp('a 13–17 account with the reviewer role', 'not_reviewer', { caller: 'minorReviewer', decision: 'suspend', note: 'x' }),
    rp('not a reviewer, a missing publisher and an unknown decision (not_reviewer first)', 'not_reviewer', {
      caller: 'student',
      target: 'missing',
      decision: 'x',
    }),
  ];

  it.each(REVIEW_PUBLISHER_CASES.map((c) => [c.label, c] as const))('reviewPublisherRefusal ↔ connect_review_publisher: %s', async (_, c) => {
    const callerKind = c.caller ?? 'reviewer';
    const caller = callers()[callerKind];
    const status = c.status ?? 'unverified';
    let target = MISSING_ID;
    let publisher: ReviewPublisherFacts['publisher'] = null;
    if (c.target === 'self') {
      target = caller;
    } else if (c.target !== 'missing') {
      target = await newPublisher(db, reviewer, { status: 'unverified' });
      if (c.minor) await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [target]);
      await db.admin('update public.connect_publishers set status = $2, updated_at = $3::timestamptz where account_id = $1', [target, status, T]);
      publisher = { status, updated_at: await seenUpdatedAt(db, target) };
    }
    const seen = 'seen' in c ? (c.seen ?? null) : T;
    const note = 'note' in c ? c.note : null;
    const reason = 'reason' in c ? c.reason : publisherReasonFor(c.decision);
    const db_ = answer(
      await db.refusal(caller, 'select public.connect_review_publisher($1, $2, $3, $4, $5::timestamptz)', [target, c.decision, reason, note, seen]),
    );
    const ts = reviewPublisherRefusal({
      isReviewer: callerKind === 'reviewer',
      ownRecord: c.target === 'self',
      publisher,
      ageBand: c.minor ? '13_17' : '18_plus',
      decision: bad(c.decision),
      reason: bad(reason),
      note: bad(note),
      seenUpdatedAt: seen,
    });
    expect(ts, 'ts').toBe(c.expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(c.expected);
    if (publisher !== null) {
      const next = publisherTransition(status, bad(c.decision));
      expect(await publisherStatusOf(db, target)).toBe(c.expected === null ? next : status);
      // 接受时存下的原因：核验清空，恢复自动填 reinstated，其余是审核人选的那一项。
      if (c.expected === null) {
        const [{ status_reason }] = await db.admin<{ status_reason: string | null }>(
          'select status_reason from public.connect_publishers where account_id = $1',
          [target],
        );
        expect(status_reason).toBe(next === 'verified' ? null : c.decision === 'reinstate' ? 'reinstated' : reason);
      }
    }
  });

  it('publisherUpdateResets ↔ connect_update_publisher: a verified publisher whose profile changes goes back to unverified', async () => {
    const BEFORE: PublisherProfileFields = {
      display_name: 'Harbor Science Lab',
      kind: 'research_group',
      organization_url: 'https://lab.example.org',
      description: null,
    };
    const AFTERS: [string, Row][] = [
      ['the same values', {}],
      ['the name with spaces around it', { display_name: '  Harbor Science Lab  ' }],
      ['the url with spaces around it', { organization_url: '  https://lab.example.org ' }],
      ['an empty description (stored as null)', { description: '' }],
      ['a blank description', { description: '   ' }],
      ['another name', { display_name: 'Harbor Science Lab 2' }],
      ['the name in lower case', { display_name: 'harbor science lab' }],
      ['a tab before the name (btrim keeps it)', { display_name: '\tHarbor Science Lab' }],
      ['another kind', { kind: 'nonprofit' }],
      ['no url', { organization_url: null }],
      ['a blank url', { organization_url: '   ' }],
      ['another url', { organization_url: 'https://lab.example.org/' }],
      ['a description', { description: 'We study tides.' }],
    ];
    const [{ t: oldText }] = await db.admin<{ t: string }>('select $1::timestamptz::text as t', [T]);
    let resets = 0;
    for (const status of ['verified', 'unverified'] as const) {
      for (const [name, patch] of AFTERS) {
        const after = { ...BEFORE, ...patch } as Row;
        const p = await newPublisher(db, reviewer, { status });
        await db.admin('update public.connect_publishers set updated_at = $2::timestamptz where account_id = $1', [p, T]);
        const before = await db.admin('select display_name, kind, organization_url, description, status from public.connect_publishers where account_id = $1', [p]);
        const label = `${status}, ${name}`;
        const message = await db.refusal(p, 'select public.connect_update_publisher($1, $2, $3, $4)', [
          after.display_name,
          after.kind,
          after.organization_url,
          after.description,
        ]);
        expect(message, label).toBeNull();
        const expected = publisherUpdateResets(bad(before[0]), bad(after));
        expect(await publisherStatusOf(db, p), label).toBe(expected ? 'unverified' : status);
        if (expected) resets += 1;
        // 每次保存都换一个 updated_at：审核人手里的旧值（T）随即过期。
        expect(await seenUpdatedAt(db, p), label).not.toBe(oldText);
      }
    }
    // 已核实的发布者：名称（大小写、制表符也算）、种类、网址、简介真的变了的 8 种；未核实的从不「退回」。
    expect(resets).toBe(8);
  }, TIMEOUT);

  it('reviewPublisherRefusal ↔ connect_review_publisher: the profile changed while the reviewer was reading it', async () => {
    // 审核人读到的是 T（过去的固定时刻）；之后发布者保存了资料，updated_at 变成现在。
    // （不拿注册时的 updated_at 当「旧值」：PGlite 的 now() 只到毫秒，注册和保存可能落在同一毫秒里。）
    const p = await newPublisher(db, reviewer, { status: 'unverified' });
    await db.admin('update public.connect_publishers set updated_at = $2::timestamptz where account_id = $1', [p, T]);
    expect(await db.refusal(p, 'select public.connect_update_publisher($1, $2, $3, $4)', ['Harbor Science Lab', 'nonprofit', null, null])).toBeNull();
    const fresh = await seenUpdatedAt(db, p);
    for (const [seen, expected] of [
      [T, 'stale'],
      [fresh, null],
    ] as const) {
      const facts: ReviewPublisherFacts = {
        isReviewer: true,
        ownRecord: false,
        publisher: { status: 'unverified', updated_at: fresh },
        ageBand: '18_plus',
        decision: 'verify',
        reason: null,
        note: null,
        seenUpdatedAt: seen,
      };
      const db_ = answer(await db.refusal(reviewer, `select public.connect_review_publisher($1, 'verify', null, null, $2::timestamptz)`, [p, seen]));
      expect(reviewPublisherRefusal(facts), `ts, seen ${seen}`).toBe(expected);
      expect(db_.code, `sql, seen ${seen}: ${db_.message}`).toBe(expected);
    }
    expect(await publisherStatusOf(db, p)).toBe('verified');
  });

  it('questTransition ↔ connect_submit_quest / connect_withdraw_quest / connect_review_quest: every status × action', async () => {
    let checked = 0;
    for (const status of QUEST_STATUSES) {
      for (const action of [...QUEST_ACTIONS, 'publish']) {
        await db.exec('delete from public.connect_daily_counts');
        const id = await insertQuest(db, verified, { ...QUEST, deadline: later }, status);
        const byPublisher = action === 'submit' || action === 'withdraw';
        const message =
          action === 'submit'
            ? await db.refusal(verified, 'select public.connect_submit_quest($1)', [id])
            : action === 'withdraw'
              ? await db.refusal(verified, 'select public.connect_withdraw_quest($1)', [id])
              : await db.refusal(reviewer, 'select public.connect_review_quest($1, $2, $3, $4, $5::timestamptz)', [
                  id,
                  action,
                  questReasonFor(action),
                  'Checked by the review team.',
                  await seenSubmittedAt(db, id),
                ]);
        const db_ = answer(message);
        const after = await questStatusOf(db, id);
        const next = questTransition(status, bad(action));
        const label = `${status} + ${action}: ${db_.message}`;
        if (next === null) {
          // 草稿对审核人等于不存在。
          expect(db_.code, label).toBe(!byPublisher && status === 'draft' ? 'not_found' : 'bad_transition');
          expect(after, label).toBe(status);
        } else {
          expect(db_.code, label).toBeNull();
          expect(after, label).toBe(next);
        }
        checked += 1;
      }
    }
    expect(checked).toBe(QUEST_STATUSES.length * (QUEST_ACTIONS.length + 1));
  }, TIMEOUT);

  interface ReviewQuestCase {
    label: string;
    expected: ConnectErrorCode | null;
    caller?: CallerKind;
    missing?: boolean;
    /** 任务的状态（缺省 in_review）。 */
    status?: QuestStatus;
    /** 任务的 submitted_at（缺省 T）。 */
    submittedAt?: string | null;
    /** 审核时发布者的状态（缺省 verified）。 */
    publisherStatus?: PublisherStatus;
    decision: unknown;
    note?: unknown;
    /** 原因（缺省：reject / remove 用 missing_information，其余 null）。 */
    reason?: unknown;
    /** 任务的截止日期（缺省 UTC 今天之后 30 天）。 */
    deadline?: 'yesterday' | 'today';
    /** 带回的 submitted_at（缺省 T）。 */
    seen?: string | null;
  }
  const rq = (label: string, expected: ConnectErrorCode | null, c: Omit<ReviewQuestCase, 'label' | 'expected'>): ReviewQuestCase => ({
    label,
    expected,
    ...c,
  });

  const REVIEW_QUEST_CASES: ReviewQuestCase[] = [
    ...T_SAME.map(([name, seen]) => rq(`approve, seen = ${name}`, null, { decision: 'approve', seen })),
    ...T_OTHER.map(([name, seen]) => rq(`approve, seen = ${name}`, 'stale', { decision: 'approve', seen })),
    rq('approve, no seen value', 'stale', { decision: 'approve', seen: null }),
    rq('approve a quest in review that has no submitted_at', 'stale', { decision: 'approve', submittedAt: null }),
    rq('approve with a note', null, { decision: 'approve', note: 'Looks good.' }),
    rq('approve, a note that is too long', 'invalid_input', { decision: 'approve', note: TOO_LONG }),
    rq('approve, the publisher is unverified', 'not_verified', { decision: 'approve', publisherStatus: 'unverified' }),
    rq('approve, the publisher is suspended', 'not_verified', { decision: 'approve', publisherStatus: 'suspended' }),
    rq('approve, publisher unverified and a note that is too long (invalid_input first)', 'invalid_input', {
      decision: 'approve',
      publisherStatus: 'unverified',
      note: TOO_LONG,
    }),
    rq('approve, publisher unverified and stale (stale first)', 'stale', { decision: 'approve', publisherStatus: 'unverified', seen: null }),
    rq('reject with a note', null, { decision: 'reject', note: 'Add the official link.' }),
    // connect_0004 改了这两条和下面 remove 的一条：备注改为可选（以前是 note_required）。
    rq('reject without a note', null, { decision: 'reject' }),
    rq('reject with a blank note', null, { decision: 'reject', note: '  ' }),
    rq('reject, a note that is too long', 'invalid_input', { decision: 'reject', note: TOO_LONG }),
    rq('reject, stale and no note (stale first)', 'stale', { decision: 'reject', seen: null }),
    rq('reject, seen cut to milliseconds', 'stale', { decision: 'reject', note: 'x', seen: T_OTHER[0][1] }),
    rq('reject, the publisher is unverified (only approve looks)', null, { decision: 'reject', note: 'x', publisherStatus: 'unverified' }),
    rq('remove a published quest (seen is not looked at)', null, { decision: 'remove', status: 'published', note: 'Out of date.', seen: null }),
    rq('remove, an old seen value is not looked at', null, { decision: 'remove', status: 'published', note: 'Out of date.', seen: T_OTHER[1][1] }),
    rq('remove a published quest that has no submitted_at', null, { decision: 'remove', status: 'published', note: 'x', submittedAt: null }),
    rq('remove without a note', null, { decision: 'remove', status: 'published' }),
    rq('approve a published quest, no seen value (bad_transition first)', 'bad_transition', { decision: 'approve', status: 'published', seen: null }),
    rq('reject a published quest', 'bad_transition', { decision: 'reject', status: 'published', note: 'x' }),
    rq('remove a quest in review', 'bad_transition', { decision: 'remove', note: 'x' }),
    rq('approve a rejected quest', 'bad_transition', { decision: 'approve', status: 'rejected' }),
    rq('remove a removed quest', 'bad_transition', { decision: 'remove', status: 'removed', note: 'x' }),
    ...['publish', 'APPROVE', '', null].map((decision) => rq(`decision ${show(decision)}`, 'bad_transition', { decision, note: 'x' })),
    // connect_0004：原因。
    // 第二轮：deadline_passed 只能用于 reject；remove 选它是 reason_required。
    ...CONNECT_QUEST_REASONS.reviewer.flatMap((reason) => [
      rq(`reject, reason ${reason}`, null, { decision: 'reject', reason }),
      rq(`remove, reason ${reason}`, (QUEST_REASONS_REJECT_ONLY as readonly string[]).includes(reason) ? 'reason_required' : null, {
        decision: 'remove',
        status: 'published',
        reason,
      }),
    ]),
    rq('reject, reason deadline_passed, the deadline was yesterday', null, { decision: 'reject', deadline: 'yesterday', reason: 'deadline_passed' }),
    rq('remove, reason deadline_passed and a note that is too long (reason first)', 'reason_required', {
      decision: 'remove',
      status: 'published',
      reason: 'deadline_passed',
      note: TOO_LONG,
    }),
    rq('approve with reason deadline_passed', 'invalid_input', { decision: 'approve', reason: 'deadline_passed' }),
    ...[null, '', ' ', 'DUPLICATE', 'other', ...CONNECT_QUEST_REASONS.automatic].flatMap((reason) => [
      rq(`reject, reason ${show(reason)}`, 'reason_required', { decision: 'reject', note: 'x', reason }),
      rq(`remove, reason ${show(reason)}`, 'reason_required', { decision: 'remove', status: 'published', note: 'x', reason }),
    ]),
    ...['duplicate', 'upheld_report', ''].map((reason) => rq(`approve with reason ${show(reason)}`, 'invalid_input', { decision: 'approve', reason })),
    rq('reject, no reason and a note that is too long (reason first)', 'reason_required', { decision: 'reject', reason: null, note: TOO_LONG }),
    rq('reject, stale and no reason (stale first)', 'stale', { decision: 'reject', reason: null, seen: null }),
    rq('reject a published quest without a reason (bad_transition first)', 'bad_transition', { decision: 'reject', status: 'published', reason: null }),
    rq('approve with a reason, the publisher unverified (invalid_input first)', 'invalid_input', {
      decision: 'approve',
      reason: 'duplicate',
      publisherStatus: 'unverified',
    }),
    // connect_0004：批准时检查截止日期（在 not_verified 之后）；拒绝和移除不看。
    rq('approve, the deadline was yesterday', 'deadline_passed', { decision: 'approve', deadline: 'yesterday' }),
    rq('approve, the deadline is today', null, { decision: 'approve', deadline: 'today' }),
    rq('approve, deadline passed and the publisher unverified (not_verified first)', 'not_verified', {
      decision: 'approve',
      deadline: 'yesterday',
      publisherStatus: 'unverified',
    }),
    rq('approve, deadline passed and stale (stale first)', 'stale', { decision: 'approve', deadline: 'yesterday', seen: null }),
    rq('approve, deadline passed and a note that is too long (invalid_input first)', 'invalid_input', {
      decision: 'approve',
      deadline: 'yesterday',
      note: TOO_LONG,
    }),
    rq('approve, deadline passed and a reason (invalid_input first)', 'invalid_input', { decision: 'approve', deadline: 'yesterday', reason: 'duplicate' }),
    rq('approve a published quest whose deadline passed (bad_transition first)', 'bad_transition', {
      decision: 'approve',
      status: 'published',
      deadline: 'yesterday',
    }),
    rq('reject, the deadline was yesterday (only approve looks)', null, { decision: 'reject', deadline: 'yesterday' }),
    rq('remove a published quest whose deadline was yesterday', null, { decision: 'remove', status: 'published', deadline: 'yesterday' }),
    rq('a draft (drafts do not exist for reviewers)', 'not_found', { decision: 'approve', status: 'draft', submittedAt: null }),
    rq('a draft with an unknown decision (not_found first)', 'not_found', { decision: 'publish', status: 'draft', submittedAt: null }),
    rq('a quest that does not exist', 'not_found', { decision: 'approve', missing: true }),
    rq('a student', 'not_reviewer', { caller: 'student', decision: 'approve' }),
    rq('a reviewer who is also a publisher', 'not_reviewer', { caller: 'publisherReviewer', decision: 'approve' }),
    rq('a 13–17 account with the reviewer role', 'not_reviewer', { caller: 'minorReviewer', decision: 'approve' }),
    rq('a student, a quest that does not exist (not_reviewer first)', 'not_reviewer', { caller: 'student', missing: true, decision: 'approve' }),
  ];

  it.each(REVIEW_QUEST_CASES.map((c) => [c.label, c] as const))('reviewQuestRefusal ↔ connect_review_quest: %s', async (_, c) => {
    const callerKind = c.caller ?? 'reviewer';
    const status = c.status ?? 'in_review';
    const publisherStatus = c.publisherStatus ?? 'verified';
    let quest = MISSING_ID;
    let questFacts: ReviewQuestFacts['quest'] = null;
    const deadline = c.deadline === 'yesterday' ? yesterday : c.deadline === 'today' ? today : later;
    if (!c.missing) {
      const owner = await newPublisher(db, reviewer);
      quest = await insertQuest(db, owner, { ...QUEST, deadline }, status);
      await db.admin('update public.connect_quests set submitted_at = $2::timestamptz where id = $1', [quest, 'submittedAt' in c ? (c.submittedAt ?? null) : T]);
      if (publisherStatus !== 'verified') {
        await db.admin('update public.connect_publishers set status = $2 where account_id = $1', [owner, publisherStatus]);
      }
      questFacts = { status, submitted_at: await seenSubmittedAt(db, quest) };
    }
    const seen = 'seen' in c ? (c.seen ?? null) : T;
    const note = 'note' in c ? c.note : null;
    const reason = 'reason' in c ? c.reason : questReasonFor(c.decision);
    const db_ = answer(
      await db.refusal(callers()[callerKind], 'select public.connect_review_quest($1, $2, $3, $4, $5::timestamptz)', [
        quest,
        c.decision,
        reason,
        note,
        seen,
      ]),
    );
    const ts = reviewQuestRefusal({
      isReviewer: callerKind === 'reviewer',
      quest: questFacts,
      ownRecord: false,
      decision: bad(c.decision),
      reason: bad(reason),
      note: bad(note),
      seenSubmittedAt: seen,
      publisherStatus: c.missing ? null : publisherStatus,
      deadline: c.missing ? null : deadline,
      today,
    });
    expect(ts, 'ts').toBe(c.expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(c.expected);
    if (!c.missing) expect(await questStatusOf(db, quest)).toBe(c.expected === null ? questTransition(status, bad(c.decision)) : status);
    // 接受时存下的原因：批准清空，拒绝和移除是审核人选的那一项。
    if (!c.missing && c.expected === null) {
      const [{ review_reason }] = await db.admin<{ review_reason: string | null }>('select review_reason from public.connect_quests where id = $1', [quest]);
      expect(review_reason).toBe(c.decision === 'approve' ? null : reason);
    }
  });

  it('reviewQuestRefusal ↔ connect_review_quest: withdrawn and submitted again while the reviewer was reading it', async () => {
    const owner = await newPublisher(db, reviewer);
    const id = await newDraft(db, owner);
    await db.exec('delete from public.connect_daily_counts');
    expect(await db.refusal(owner, 'select public.connect_submit_quest($1)', [id])).toBeNull();
    await db.admin('update public.connect_quests set submitted_at = $2::timestamptz where id = $1', [id, T]);
    const first = await seenSubmittedAt(db, id);
    expect(await db.refusal(owner, 'select public.connect_withdraw_quest($1)', [id])).toBeNull();

    const [{ deadline }] = await db.admin<{ deadline: string }>(`select to_char(deadline, 'YYYY-MM-DD') as deadline from public.connect_quests where id = $1`, [id]);
    const review = async (seen: string | null, quest: ReviewQuestFacts['quest'], expected: ConnectErrorCode | null) => {
      const db_ = answer(await db.refusal(reviewer, `select public.connect_review_quest($1, 'approve', null, null, $2::timestamptz)`, [id, seen]));
      const facts: ReviewQuestFacts = {
        isReviewer: true,
        quest,
        ownRecord: false,
        decision: 'approve',
        reason: null,
        note: null,
        seenSubmittedAt: seen,
        publisherStatus: 'verified',
        deadline,
        today,
      };
      expect(reviewQuestRefusal(facts), `ts, seen ${seen}`).toBe(expected);
      expect(db_.code, `sql, seen ${seen}: ${db_.message}`).toBe(expected);
    };
    // 撤回之后是草稿：审核人看不到。
    await review(first, { status: 'draft', submitted_at: null }, 'not_found');
    expect(await db.refusal(owner, 'select public.connect_submit_quest($1)', [id])).toBeNull();
    const second = await seenSubmittedAt(db, id);
    expect(second).not.toBeNull();
    await review(first, { status: 'in_review', submitted_at: second }, 'stale');
    await review(second, { status: 'in_review', submitted_at: second }, null);
    expect(await questStatusOf(db, id)).toBe('published');
  });

  it('saveQuestDraftRefusal ↔ the connect_quests triggers (connect_0004): publisher status × new or edited draft × drafts already there', async () => {
    const LIMIT = CONNECT_LIMITS.drafts_per_publisher;
    const seenCodes = new Set<Code>();
    let checked = 0;
    for (const status of PUBLISHER_STATUSES) {
      for (const [isNew, drafts] of [
        [true, 0],
        [true, LIMIT - 1],
        [true, LIMIT],
        [false, 1],
        [false, LIMIT],
      ] as const) {
        const p = await newPublisher(db, reviewer, { status: 'unverified' });
        // 已有的草稿由表所有者放进去（触发器只拦登录用户自己写；上限对谁都算，这里不超过）。
        const ids: string[] = [];
        for (let i = 0; i < drafts; i += 1) ids.push(await insertQuest(db, p, { ...QUEST, title: `Draft ${i}`, deadline: later }));
        await db.admin('update public.connect_publishers set status = $2, status_reason = null where account_id = $1', [p, status]);
        const message = isNew
          ? await db.refusal(p, `insert into public.connect_quests (publisher_id, title) values ($1, 'New draft')`, [p])
          : await db.refusal(p, `update public.connect_quests set title = 'Edited draft' where id = $1`, [ids[0]]);
        const db_ = answer(message);
        const label = `${status}, ${isNew ? 'new' : 'edited'}, ${drafts} drafts: ${db_.message}`;
        expect(saveQuestDraftRefusal({ publisherStatus: status, isNew, draftCount: drafts }), label).toBe(db_.code);
        const [{ n }] = await db.admin<{ n: number }>(`select count(*)::int as n from public.connect_quests where publisher_id = $1 and status = 'draft'`, [p]);
        expect(n, label).toBe(db_.code === null && isNew ? drafts + 1 : drafts);
        seenCodes.add(db_.code);
        checked += 1;
      }
    }
    expect(checked).toBe(PUBLISHER_STATUSES.length * 5);
    expect([...seenCodes].sort()).toEqual(['draft_limit', null, 'suspended'].sort());
  }, TIMEOUT);

  it('questIsComplete ↔ the connect_quests_complete check (an owner update of a draft to in_review)', async () => {
    const BLANKS: (string | null)[] = [null, '', ' ', '   ', '\t', '\n', ' \t\n ', NBSP, '\u{3000}'];
    const TEXTS = ['x', '  x  ', EMOJI, '\u{E9}', '\u{4E2D}\u{6587}'];
    const cases: [string, Row][] = [['complete', {}]];
    for (const f of ['title', 'goal', 'eligibility', 'schedule', 'compensation'] as const) {
      for (const v of [...BLANKS, ...TEXTS]) cases.push([`${f} = ${show(v)}`, { [f]: v }]);
    }
    for (const format of ['in_person', 'hybrid'] as const) {
      for (const v of [...BLANKS, ...TEXTS]) cases.push([`${format}, location = ${show(v)}`, { format, location: v }]);
    }
    for (const v of [null, '', '   ', 'Room 4']) cases.push([`online, location = ${show(v)}`, { format: 'online', location: v }]);
    cases.push(['category = null', { category: null }]);
    for (const category of OPPORTUNITY_CATEGORIES) cases.push([`category = ${category}`, { category }]);
    cases.push(['format = null', { format: null }], ['format = null with a location', { format: null, location: 'Room 4' }]);
    for (const format of CLOUD_QUEST_FORMATS) cases.push([`format = ${format} with a location`, { format, location: 'Room 4' }]);
    cases.push(
      ['deadline = null', { deadline: null }],
      ['deadline = today', { deadline: today }],
      ['deadline = yesterday (the check does not look at the date)', { deadline: yesterday }],
      ['source_url = null', { source_url: null }],
      ['source_url = https://x', { source_url: 'https://x' }],
      ['no_fee = false', { no_fee: false }],
      ['no_upfront_payment = false', { no_upfront_payment: false }],
      ['both statements false', { no_fee: false, no_upfront_payment: false }],
      [`title of ${CONNECT_MAX.quest_title} emoji`, { title: repeat(CONNECT_MAX.quest_title, EMOJI) }],
      ['an empty draft', Object.fromEntries(CLOUD_QUEST_CONTENT_FIELDS.map((f) => [f, f === 'no_fee' || f === 'no_upfront_payment' ? false : null]))],
    );

    let complete = 0;
    for (const [label, patch] of cases) {
      const quest: Row = { ...QUEST, deadline: later, ...patch };
      const id = await insertFreshQuest(verified, quest);
      const message = await adminRefusal(db, `update public.connect_quests set status = 'in_review' where id = $1`, [id]);
      if (message !== null) expect(message, label).toContain('connect_quests_complete');
      expect(message === null, `${label}: ${message}`).toBe(questIsComplete(bad(quest)));
      if (message === null) complete += 1;
    }
    expect(complete).toBeGreaterThan(30);
    expect(cases.length - complete).toBeGreaterThan(30);
  }, TIMEOUT);

  /** questProblems 里表示「这一列存不进去」的代码（其余的 required / must_confirm / deadline_passed 只在提交时才算）。 */
  const COLUMN_CODES = new Set(['too_long', 'out_of_range', 'not_https', 'bad_date', 'end_before_start']);

  it('questProblems column codes ↔ the column checks (can the draft be stored at all), blank choices and links included', async () => {
    const cases: [string, Row][] = [['complete', {}]];
    const lengths = [
      ['title', CONNECT_MAX.quest_title],
      ['goal', CONNECT_MAX.quest_goal],
      ['eligibility', CONNECT_MAX.quest_eligibility],
      ['location', CONNECT_MAX.quest_location],
      ['schedule', CONNECT_MAX.quest_schedule],
      ['compensation', CONNECT_MAX.quest_compensation],
    ] as const;
    for (const [f, max] of lengths) {
      for (const v of [repeat(max), repeat(max + 1), repeat(max, EMOJI), repeat(max + 1, EMOJI), repeat(max + 1, ' '), repeat(max + 1, '\u{E9}')]) {
        cases.push([`${f} = ${show(v)}`, { [f]: v }]);
      }
    }
    const https = 'https://';
    for (const v of [
      `${https}${repeat(CONNECT_MAX.quest_source_url - https.length)}`,
      `${https}${repeat(CONNECT_MAX.quest_source_url - https.length + 1)}`,
      `${https}${repeat(CONNECT_MAX.quest_source_url - https.length, EMOJI)}`,
      'https://x',
      'https://\u{E9}',
      `https://${EMOJI}`,
      'http://x',
      'HTTPS://x',
      'ftp://x',
      'https://',
      'https:// x',
      'https://a b',
      'https://a\tb',
      'https://a\u{3000}b',
      ' https://x',
      'https://x ',
      // 空白的链接：不是 null，表的 https 检查不让存（TS 报 not_https）。
      '',
      ' ',
      '   ',
      '\t',
    ]) {
      cases.push([`source_url = ${show(v)}`, { source_url: v }]);
    }
    for (const v of [0, 0.0001, 1, 168, 168.0001, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      cases.push([`hours_per_week = ${v}`, { hours_per_week: v }]);
    }
    for (const v of [0, -0, 0.01, -0.01, 999_999.99, 1_000_000, 1_000_000.01, 1e7, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      cases.push([`pay_usd = ${v}`, { pay_usd: v }]);
    }
    // 空白的选择：不是 null，表的清单检查不让存（TS 报 out_of_range）。
    for (const v of ['other', 'Research', 'research ', 'unknown', 'sports', '', ' ', '  ', '\t']) cases.push([`category = ${show(v)}`, { category: v }]);
    for (const v of ['hybrid', 'Online', 'unknown', 'remote', '', ' ', '\t']) cases.push([`format = ${show(v)}`, { format: v, location: 'Room 4' }]);
    for (const v of ['2028-02-29', '2027-02-29', '2027-13-01', '2027-00-10', 'soon']) cases.push([`start_date = ${v}`, { start_date: v }]);
    cases.push(
      ['deadline = 2027-02-30', { deadline: '2027-02-30' }],
      ['end before start', { start_date: '2027-03-10', end_date: '2027-03-09' }],
      ['end on the start day', { start_date: '2027-03-10', end_date: '2027-03-10' }],
      ['only an end date', { end_date: '2027-03-10' }],
    );

    let refused = 0;
    for (const [label, patch] of cases) {
      const quest: Row = { ...QUEST, deadline: later, ...patch };
      const problems = questProblems(bad(quest), today).filter((p) => COLUMN_CODES.has(p.code));
      let message: string | null = null;
      try {
        await insertFreshQuest(verified, quest);
      } catch (e) {
        message = e instanceof Error ? e.message : String(e);
      }
      expect(message !== null, `${label}: ts ${JSON.stringify(problems)}, sql ${message}`).toBe(problems.length > 0);
      if (message !== null) refused += 1;
    }
    expect(refused).toBeGreaterThan(40);
    expect(cases.length - refused).toBeGreaterThan(20);
  }, TIMEOUT);

  /** 已接受的差别：TS 更严，对存储没有坏处。 */
  const QUEST_DIFFERENCES: [string, Row, { tsRefuses: boolean; sqlRefuses: boolean }][] = [
    [
      'source_url with a no-break space (Postgres \\S matches U+00A0, JS \\S does not); TS is stricter',
      { source_url: `https://a${NBSP}b` },
      { tsRefuses: true, sqlRefuses: false },
    ],
    [
      'a date not written as YYYY-MM-DD (Postgres reads 2027-1-5); TS is stricter',
      { start_date: '2027-1-5' },
      { tsRefuses: true, sqlRefuses: false },
    ],
  ];
  for (const [label, patch, expected] of QUEST_DIFFERENCES) {
    it(`documented difference: ${label}`, async () => {
      const quest: Row = { ...QUEST, deadline: later, ...patch };
      expect(questProblems(bad(quest), today).some((p) => COLUMN_CODES.has(p.code))).toBe(expected.tsRefuses);
      let sqlRefuses = false;
      try {
        await insertFreshQuest(verified, quest);
      } catch {
        sqlRefuses = true;
      }
      expect(sqlRefuses).toBe(expected.sqlRefuses);
    });
  }

  interface SubmitCase {
    label: string;
    caller?: 'verified' | 'unverified' | 'suspended' | 'student';
    /** 任务的主人是调用者自己（缺省）还是另一个发布者。 */
    owner?: 'caller' | 'other';
    missing?: boolean;
    status?: QuestStatus;
    patch?: Row;
    deadline?: 'today' | 'yesterday' | 'later';
    used?: number;
    expected: ConnectErrorCode | null;
  }
  const LIMIT = CONNECT_LIMITS.quest_submissions_per_day;
  const SUBMIT_CASES: SubmitCase[] = [
    { label: 'a complete draft', expected: null },
    { label: 'deadline today', deadline: 'today', expected: null },
    { label: `${LIMIT - 1} submitted today`, used: LIMIT - 1, expected: null },
    { label: 'a tab counts as text (btrim removes spaces only)', patch: { format: 'in_person', location: '\t' }, expected: null },
    { label: 'emoji-only title', patch: { title: EMOJI }, expected: null },
    { label: `${LIMIT} submitted today`, used: LIMIT, expected: 'daily_limit' },
    { label: 'deadline yesterday', deadline: 'yesterday', expected: 'deadline_passed' },
    { label: 'deadline yesterday and the limit reached', deadline: 'yesterday', used: LIMIT, expected: 'deadline_passed' },
    { label: 'blank title', patch: { title: '   ' }, expected: 'incomplete' },
    { label: 'empty title', patch: { title: '' }, expected: 'incomplete' },
    { label: 'no goal', patch: { goal: null }, expected: 'incomplete' },
    { label: 'in person with a blank location', patch: { format: 'in_person', location: ' ' }, expected: 'incomplete' },
    { label: 'no format', patch: { format: null }, expected: 'incomplete' },
    { label: 'no category', patch: { category: null }, expected: 'incomplete' },
    { label: 'no_fee not confirmed', patch: { no_fee: false }, expected: 'incomplete' },
    { label: 'no deadline', patch: { deadline: null }, expected: 'incomplete' },
    { label: 'incomplete, deadline passed and limit reached', patch: { title: null }, deadline: 'yesterday', used: LIMIT, expected: 'incomplete' },
    { label: 'unverified publisher', caller: 'unverified', expected: 'not_verified' },
    { label: 'unverified publisher, incomplete draft', caller: 'unverified', patch: { goal: null }, expected: 'not_verified' },
    { label: 'suspended publisher', caller: 'suspended', expected: 'suspended' },
    {
      label: 'suspended publisher, incomplete and past deadline',
      caller: 'suspended',
      patch: { goal: ' ' },
      deadline: 'yesterday',
      expected: 'suspended',
    },
    ...(['in_review', 'published', 'rejected', 'removed'] as const).map(
      (status): SubmitCase => ({ label: `a quest that is ${status}`, status, expected: 'bad_transition' }),
    ),
    { label: 'a removed quest of a suspended publisher', caller: 'suspended', status: 'removed', expected: 'bad_transition' },
    { label: "another publisher's draft", owner: 'other', expected: 'not_found' },
    { label: "another publisher's draft, caller suspended", caller: 'suspended', owner: 'other', expected: 'not_found' },
    { label: 'a quest id that does not exist', missing: true, expected: 'not_found' },
    { label: 'an account that is not a publisher', caller: 'student', missing: true, expected: 'not_found' },
  ];

  it.each(SUBMIT_CASES.map((c) => [c.label, c] as const))('submitQuestRefusal ↔ connect_submit_quest: %s', async (_, c) => {
    const callerKind = c.caller ?? 'verified';
    const caller = { verified, unverified, suspended, student }[callerKind];
    const publisherStatus: PublisherStatus | null = callerKind === 'student' ? null : callerKind;
    const deadline = { today, yesterday, later }[c.deadline ?? 'later'];
    const status = c.status ?? 'draft';
    const content: Row = { ...QUEST, deadline, ...c.patch };
    let questId = MISSING_ID;
    if (!c.missing) questId = await insertFreshQuest(c.owner === 'other' ? other : caller, content, status);
    await setUsedToday(db, caller, 'quest_submission', c.used ?? 0);

    const db_ = answer(await db.refusal(caller, 'select public.connect_submit_quest($1)', [questId]));
    const ts = submitQuestRefusal({
      publisherStatus,
      quest: c.missing || c.owner === 'other' ? null : { ...bad<CloudQuestContent>(content), status },
      today,
      submittedToday: c.used ?? 0,
    });
    expect(ts, 'ts').toBe(c.expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(c.expected);
    if (c.expected === null) expect(await questStatusOf(db, questId)).toBe('in_review');
  });
});

// ───────────────────────────── 删除草稿 ─────────────────────────────

describe('deleting a draft (connect_delete_quest)', () => {
  let db: TestDb;
  let reviewer: string;
  let later: string;
  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    later = await utcDay(db, 30);
  }, TIMEOUT);
  afterAll(() => db.close());

  const published = (publisher: string) => insertQuest(db, publisher, { ...QUEST, deadline: later }, 'published');
  const draftOf = (publisher: string) => insertQuest(db, publisher, { ...QUEST, deadline: later });
  async function sharingStudent() {
    const id = await db.newAccount('18_plus');
    const refused = await saveSettings(db, id, SETTINGS, true);
    if (refused !== null) throw new Error(`setup: ${refused}`);
    return { id, handle: await handleOf(db, id) };
  }
  const withdrawQuest = async (publisher: string, quest: string) =>
    expect(await db.refusal(publisher, 'select public.connect_withdraw_quest($1)', [quest])).toBeNull();
  async function fileReport(reporter: string, kind: string, target: string): Promise<string> {
    await db.exec('delete from public.connect_daily_counts');
    const rows = await db.as<{ id: string }>(reporter, 'select public.connect_file_report($1, $2, $3, $4) as id', [kind, target, 'misleading', null]);
    return rows[0].id;
  }

  const submit = async (publisher: string, quest: string) => {
    await db.exec('delete from public.connect_daily_counts');
    expect(await db.refusal(publisher, 'select public.connect_submit_quest($1)', [quest])).toBeNull();
  };
  const reject = async (quest: string) =>
    expect(
      await db.refusal(reviewer, `select public.connect_review_quest($1, 'reject', 'missing_information', 'Please add a schedule.', $2::timestamptz)`, [
        quest,
        await seenSubmittedAt(db, quest),
      ]),
    ).toBeNull();

  /**
   * connect_delete_quest 看到的事实，从数据库里读：调用者自己的任务（别人的、不存在的为 null）和
   * first_submitted_at 是否不为空（别人的任务也照实读出来，用例由此表明 not_found 在前）。
   */
  async function deleteFactsOf(caller: string, quest: string): Promise<DeleteQuestFacts> {
    const rows = await db.admin<{ publisher_id: string; status: QuestStatus; ever_submitted: boolean }>(
      'select publisher_id, status, first_submitted_at is not null as ever_submitted from public.connect_quests where id = $1',
      [quest],
    );
    const row = rows[0];
    if (row === undefined) return { quest: null, everSubmitted: false };
    return { quest: row.publisher_id === caller ? { status: row.status } : null, everSubmitted: row.ever_submitted };
  }

  interface DeleteSetup {
    caller: string;
    quest: string;
  }
  type DeleteCase = [name: string, expected: ConnectErrorCode | null, everSubmitted: boolean, setup: () => Promise<DeleteSetup>];

  const DELETE_CASES: DeleteCase[] = [
    [
      'an own draft never submitted',
      null,
      false,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, quest: await draftOf(p) };
      },
    ],
    [
      'an own empty draft',
      null,
      false,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, quest: await insertQuest(db, p, {}) };
      },
    ],
    [
      'an own draft saved and edited through the client, never submitted',
      null,
      false,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await newDraft(db, p);
        await db.as(p, 'update public.connect_quests set title = $2 where id = $1', [q, 'Ocean data helper (edited)']);
        return { caller: p, quest: q };
      },
    ],
    ...(['unverified', 'suspended'] as const).map((status): DeleteCase => [
      `an own draft of a ${status} publisher`,
      null,
      false,
      async () => {
        const p = await newPublisher(db, reviewer, { status });
        return { caller: p, quest: await draftOf(p) };
      },
    ]),
    [
      'an own never-submitted draft while a report about the publisher exists',
      null,
      false,
      async () => {
        const p = await newPublisher(db, reviewer);
        await fileReport(await db.newAccount('18_plus'), 'publisher', p);
        return { caller: p, quest: await draftOf(p) };
      },
    ],
    ...(['in_review', 'published', 'rejected', 'removed'] as const).map((status): DeleteCase => [
      `an own quest that is ${status} (the stamp trigger fills first_submitted_at)`,
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, quest: await insertQuest(db, p, { ...QUEST, deadline: later }, status) };
      },
    ]),
    [
      'an own draft submitted and then withdrawn',
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await newDraft(db, p);
        await submit(p, q);
        await withdrawQuest(p, q);
        return { caller: p, quest: q };
      },
    ],
    [
      'an own draft submitted, rejected, withdrawn and edited again',
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await newDraft(db, p);
        await submit(p, q);
        await reject(q);
        await withdrawQuest(p, q);
        await db.as(p, 'update public.connect_quests set schedule = $2 where id = $1', [q, 'Saturdays, 10:00 to 12:00.']);
        return { caller: p, quest: q };
      },
    ],
    [
      'an own draft that was published and then withdrawn, nothing points to it',
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await published(p);
        await withdrawQuest(p, q);
        return { caller: p, quest: q };
      },
    ],
    [
      'an own draft that was published, invited (the invitation still pending) and withdrawn',
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await published(p);
        await invite(db, p, (await sharingStudent()).handle, q);
        await withdrawQuest(p, q);
        return { caller: p, quest: q };
      },
    ],
    [
      'an own draft that was published, reported and withdrawn',
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await published(p);
        await fileReport(await db.newAccount('18_plus'), 'quest', q);
        await withdrawQuest(p, q);
        return { caller: p, quest: q };
      },
    ],
    [
      'an own draft whose first_submitted_at the table owner set directly (no submitted_at, nothing points to it)',
      'bad_transition',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const q = await draftOf(p);
        await db.admin(`update public.connect_quests set first_submitted_at = $2::timestamptz where id = $1`, [q, T]);
        return { caller: p, quest: q };
      },
    ],
    [
      "another publisher's draft",
      'not_found',
      false,
      async () => {
        const p = await newPublisher(db, reviewer);
        const p2 = await newPublisher(db, reviewer);
        return { caller: p, quest: await draftOf(p2) };
      },
    ],
    [
      "another publisher's draft that was submitted and withdrawn (not_found first)",
      'not_found',
      true,
      async () => {
        const p = await newPublisher(db, reviewer);
        const p2 = await newPublisher(db, reviewer);
        const q = await newDraft(db, p2);
        await submit(p2, q);
        await withdrawQuest(p2, q);
        return { caller: p, quest: q };
      },
    ],
    [
      'a quest that does not exist',
      'not_found',
      false,
      async () => ({ caller: await newPublisher(db, reviewer), quest: MISSING_ID }),
    ],
    [
      'an account that is not a publisher',
      'not_found',
      false,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: await db.newAccount('18_plus'), quest: await draftOf(p) };
      },
    ],
  ];

  it.each(DELETE_CASES)('deleteQuestRefusal ↔ connect_delete_quest: %s', async (_, expected, everSubmitted, setup) => {
    const s = await setup();
    const facts = await deleteFactsOf(s.caller, s.quest);
    expect(facts.everSubmitted, 'first_submitted_at is not null').toBe(everSubmitted);
    const existed = (await questStatusOf(db, s.quest)) !== null;
    const db_ = answer(await db.refusal(s.caller, 'select public.connect_delete_quest($1)', [s.quest]));
    expect(deleteQuestRefusal(facts), 'ts').toBe(expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(expected);
    expect((await questStatusOf(db, s.quest)) !== null, 'the row is still there').toBe(existed && expected !== null);
  });

  it('first_submitted_at is set on the first submit and then never changes: not by withdraw, resubmit, the table owner or a client', async () => {
    const firstSubmittedAt = async (q: string) =>
      (await db.admin<{ t: string | null }>('select first_submitted_at::text as t from public.connect_quests where id = $1', [q]))[0].t;
    const p = await newPublisher(db, reviewer);
    const q = await newDraft(db, p);
    expect(await firstSubmittedAt(q)).toBeNull();
    await submit(p, q);
    const first = await firstSubmittedAt(q);
    expect(first).not.toBeNull();
    expect(first).toBe(await seenSubmittedAt(db, q));
    await withdrawQuest(p, q);
    expect(await seenSubmittedAt(db, q)).toBeNull();
    expect(await firstSubmittedAt(q)).toBe(first);
    await submit(p, q);
    await withdrawQuest(p, q);
    expect(await firstSubmittedAt(q)).toBe(first);
    expect(await adminRefusal(db, 'update public.connect_quests set first_submitted_at = null where id = $1', [q])).toBeNull();
    expect(await adminRefusal(db, `update public.connect_quests set first_submitted_at = $2::timestamptz where id = $1`, [q, T])).toBeNull();
    expect(await firstSubmittedAt(q)).toBe(first);
    expect(await db.refusal(p, 'update public.connect_quests set first_submitted_at = null where id = $1', [q])).toMatch(/permission denied/);
    expect(await firstSubmittedAt(q)).toBe(first);
    expect(
      await db.refusal(p, 'insert into public.connect_quests (publisher_id, first_submitted_at) values ($1, now())', [p]),
    ).toMatch(/permission denied/);
    expect(deleteQuestRefusal(await deleteFactsOf(p, q))).toBe('bad_transition');
  });

  it('a plain delete of an own draft is refused (no delete grant, no policy): only connect_delete_quest deletes', async () => {
    const p = await newPublisher(db, reviewer);
    const q = await draftOf(p);
    const message = await db.refusal(p, 'delete from public.connect_quests where id = $1', [q]);
    expect(message).toMatch(/permission denied/);
    expect(await questStatusOf(db, q)).toBe('draft');
  });
});

// ───────────────────────────── 学生的分享设置与名片 ─────────────────────────────

describe('talent settings and cards', () => {
  let db: TestDb;
  let adult: string;
  let minor: string;
  beforeAll(async () => {
    db = await createTestDb();
    adult = await db.newAccount('18_plus');
    minor = await db.newAccount('13_17');
  }, TIMEOUT);
  afterAll(() => db.close());

  const S = SETTINGS as unknown as Row;
  const FLAGS = ['sharing_on', 'share_skills', 'share_interests', 'share_evidence', 'share_note'] as const;
  const omit = (o: Row, key: string): Row => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
  const skill = (name: unknown, level: unknown = 'beginner') => ({ name, level });
  const ev = (patch: Row = {}): Row => ({ kind: 'project', status: 'self_reported', skills: ['python'], ...patch });
  const many = <T,>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
  /** 词表里的标签写成学生可能写的样子：大写、空格代替下划线。 */
  const spelled = (i: number) => TAGS[i].replace(/_/g, ' ').toUpperCase();

  function validateCases(): [string, unknown][] {
    const hole: unknown[] = [];
    hole.length = 1;
    const out: [string, unknown][] = [['valid', S]];
    for (const v of [null, [], 'x', 1, true, {}]) out.push([`settings = ${show(v)}`, v]);
    out.push(
      ['a key missing', omit(S, 'share_note')],
      ['an extra key', { ...S, title: 'My robot' }],
      ['an extra key named __proto__', JSON.parse(`{"__proto__": 1, ${JSON.stringify(S).slice(1)}`)],
      ['a key in another case', { ...omit(S, 'skills'), Skills: [] }],
    );
    for (const k of FLAGS) for (const v of [null, 'true', 1]) out.push([`${k} = ${show(v)}`, { ...S, [k]: v }]);
    // skills
    for (const v of [null, {}, 'python']) out.push([`skills = ${show(v)}`, { ...S, skills: v }]);
    out.push(
      ['no skills', { ...S, skills: [] }],
      [`${CONNECT_MAX.talent_skills} skills`, { ...S, skills: many(CONNECT_MAX.talent_skills, (i) => skill(TAGS[i])) }],
      [`${CONNECT_MAX.talent_skills} skills, spelled differently`, { ...S, skills: many(CONNECT_MAX.talent_skills, (i) => skill(spelled(i))) }],
      [`${CONNECT_MAX.talent_skills + 1} skills`, { ...S, skills: many(CONNECT_MAX.talent_skills + 1, (i) => skill(TAGS[i])) }],
      ['a hole in skills', { ...S, skills: hole }],
      ['the same skill twice', { ...S, skills: [skill('python'), skill('python')] }],
      ['the same skill in two spellings', { ...S, skills: [skill('Data Science'), skill('data-science', 'advanced')] }],
    );
    for (const item of [
      null,
      'python',
      ['python'],
      { name: 'python', level: 'beginner', years: 2 },
      { name: 'python' },
      { level: 'beginner' },
      skill('python', 'expert'),
      skill('python', 'Beginner'),
      skill('python', null),
      skill(5),
      skill(null),
    ]) {
      out.push([`skill ${show(item)}`, { ...S, skills: [item] }]);
    }
    for (const name of [
      '',
      ' ',
      '\t',
      '\n',
      repeat(60),
      repeat(61),
      repeat(60, EMOJI),
      repeat(61, EMOJI),
      repeat(60, '\u{E9}'),
      repeat(61, '\u{4E2D}'),
      repeat(61, ' '),
      `python${repeat(54, ' ')}`,
      `python${repeat(55, ' ')}`,
      'Python',
      ' PYTHON ',
      '\tpython\n',
      `python${NBSP}`,
      'networ\u{212A}ing',
      'Data Science',
      'data--science',
      'data\u{3000}science',
      `data${ZWSP}science`,
      '\u{FF50}ython',
      '_python_',
      'C++',
      'c plus plus',
      'oceans',
      'juggling',
      'me@example.com',
    ]) {
      out.push([`skill name ${show(name)}`, { ...S, skills: [skill(name)] }]);
    }
    // interests
    for (const v of [null, 'climate', {}]) out.push([`interests = ${show(v)}`, { ...S, interests: v }]);
    for (const v of ['', ' ', '\t', repeat(60), repeat(61), repeat(60, EMOJI), repeat(61, EMOJI), 5, null, true, ['climate'], 'Ocean Science', 'ocean', 'example.com']) {
      out.push([`interest ${show(v)}`, { ...S, interests: [v] }]);
    }
    out.push(
      ['no interests', { ...S, interests: [] }],
      [`${CONNECT_MAX.talent_interests} interests`, { ...S, interests: many(CONNECT_MAX.talent_interests, (i) => TAGS[i]) }],
      [`${CONNECT_MAX.talent_interests + 1} interests`, { ...S, interests: many(CONNECT_MAX.talent_interests + 1, (i) => TAGS[i]) }],
      ['an interest repeated in three spellings', { ...S, interests: ['Climate', 'climate', ' CLIMATE '] }],
      ['one unknown interest among known ones', { ...S, interests: ['climate', 'oceans', 'robotics'] }],
    );
    // evidence
    for (const v of [null, 'project', {}]) out.push([`evidence = ${show(v)}`, { ...S, evidence: v }]);
    for (const item of [
      null,
      'project',
      ev({ title: 'My robot' }),
      ev({ id: 'e1' }),
      omit(ev(), 'skills'),
      ev({ kind: 'essay' }),
      ev({ kind: 'Project' }),
      ev({ status: 'verified' }),
      ev({ kind: null }),
      ev({ status: 5 }),
      ev({ skills: null }),
      ev({ skills: 'python' }),
      ev({ skills: [] }),
      ev({ skills: [''] }),
      ev({ skills: [' '] }),
      ev({ skills: [repeat(60)] }),
      ev({ skills: [repeat(61)] }),
      ev({ skills: [repeat(60, EMOJI)] }),
      ev({ skills: [repeat(61, EMOJI)] }),
      ev({ skills: many(CONNECT_MAX.talent_evidence_skills, (i) => TAGS[i]) }),
      ev({ skills: many(CONNECT_MAX.talent_evidence_skills + 1, (i) => TAGS[i]) }),
      ev({ skills: ['Python', 'python', 'SQL'] }),
      ev({ skills: ['python', 'sketching'] }),
      ev({ skills: ['555-123-4567'] }),
      ev({ skills: [5] }),
      ev({ skills: [null] }),
    ]) {
      out.push([`evidence item ${show(item)}`, { ...S, evidence: [item] }]);
    }
    out.push(
      ['every evidence kind', { ...S, evidence: EVIDENCE_KINDS.map((kind) => ev({ kind })) }],
      ['every evidence status', { ...S, evidence: EVIDENCE_STATUSES.map((status) => ev({ status })) }],
      ...EVIDENCE_STATUSES.map((status): [string, unknown] => [`evidence status ${status}`, { ...S, evidence: [ev({ status })] }]),
      [`${CONNECT_MAX.talent_evidence} evidence items`, { ...S, evidence: many(CONNECT_MAX.talent_evidence, () => ev()) }],
      [`${CONNECT_MAX.talent_evidence + 1} evidence items`, { ...S, evidence: many(CONNECT_MAX.talent_evidence + 1, () => ev()) }],
    );
    // collaboration_note
    for (const note of [
      null,
      '',
      ' ',
      '   ',
      '\t\n',
      repeat(1000),
      repeat(1001),
      repeat(1001, ' '),
      repeat(1000, EMOJI),
      repeat(1001, EMOJI),
      repeat(1000, '\u{E9}'),
      repeat(1000, '\t'),
      5,
      true,
      {},
      [],
    ]) {
      out.push([`note ${show(note)}`, { ...S, collaboration_note: note }]);
    }
    // 合作说明像联系方式（不论开关）；标签里的「联系方式」只是不在词表里。
    out.push(
      ['phone number in the note', { ...S, collaboration_note: 'Call 555 123 4567' }],
      ['web address in the note', { ...S, collaboration_note: 'see www.example.org' }],
      ['dates in the note are fine', { ...S, collaboration_note: 'Free from 2026-12-20 to 2027-01-05.' }],
      ['an 8-digit date without dashes is a number', { ...S, collaboration_note: 'Free from 20261220.' }],
      ['zero-width spaces in an email in the note', { ...S, collaboration_note: `jane${ZWSP}@${ZWSP}gmail${ZWSP}.com` }],
      ['contact in the note while share_note is off', { ...S, share_note: false, collaboration_note: 'me@example.com' }],
      ['contact-like text in an interest (not in the vocabulary)', { ...S, interests: ['example.com'] }],
      ['contact-like text in an interest while share_interests is off', { ...S, share_interests: false, interests: ['https://x.y'] }],
      ['contact-like text in a skill while sharing is off', { ...S, sharing_on: false, skills: [skill('a@b.co')] }],
      // 顺序：形状 → 标签 → 合作说明。
      ['an unknown tag and an extra key (invalid_input first)', { ...S, skills: [skill('juggling')], title: 'x' }],
      ['an unknown interest, then a bad evidence kind (invalid_input first)', { ...S, interests: ['oceans'], evidence: [ev({ kind: 'essay' })] }],
      ['an unknown skill, then a note that is not a string (invalid_input first)', { ...S, skills: [skill('juggling')], collaboration_note: 5 }],
      ['an unknown skill and a note that is too long (invalid_input first)', { ...S, skills: [skill('juggling')], collaboration_note: repeat(1001) }],
      ['an unknown tag and contact details in the note (tag_not_allowed first)', { ...S, interests: ['oceans'], collaboration_note: 'me@example.com' }],
      ['contact details in a note that is too long (invalid_input first)', { ...S, collaboration_note: `me@example.com ${repeat(1000)}` }],
    );
    return out;
  }

  it('validateTalentSettings ↔ connect_save_talent_settings for an adult', async () => {
    const cases = validateCases();
    const tally: Record<string, number> = { ok: 0, invalid_input: 0, tag_not_allowed: 0, contact_details: 0 };
    for (const [label, input] of cases) {
      const ts = validateTalentSettings(input);
      const db_ = answer(await saveSettings(db, adult, input, true));
      expect(db_.code, `${label}: ts ${ts}, sql ${db_.message}`).toBe(ts);
      tally[ts ?? 'ok'] += 1;
    }
    expect(tally.ok).toBeGreaterThan(25);
    expect(tally.invalid_input).toBeGreaterThan(60);
    expect(tally.tag_not_allowed).toBeGreaterThan(15);
    expect(tally.contact_details).toBeGreaterThan(3);
  }, TIMEOUT);

  it('a missing settings object (SQL null) is invalid_input on both sides', async () => {
    expect(validateTalentSettings(null)).toBe('invalid_input');
    expect(validateTalentSettings(undefined)).toBe('invalid_input');
    const db_ = answer(await db.refusal(adult, 'select public.connect_save_talent_settings(null, true)'));
    expect(db_.code, String(db_.message)).toBe('invalid_input');
  });

  const BANDS = () =>
    [
      ['18_plus', adult],
      ['13_17', minor],
    ] as const;

  it('saveTalentSettingsRefusal and settingsForAgeBand ↔ what connect_save_talent_settings stores (both age bands)', async () => {
    let saved = 0;
    let refused = 0;
    for (const [band, uid] of BANDS()) {
      for (const sharing_on of [true, false]) {
        for (const confirmed of [true, false, null]) {
          for (const share_note of [true, false]) {
            for (const note of [null, '', '   ', '\t', 'Free on weekends.', '  Free on weekends.  ', 'me@example.com', repeat(1001)]) {
              const settings: CloudTalentSettings = { ...SETTINGS, sharing_on, share_note, collaboration_note: note };
              const label = `${band}, sharing ${sharing_on}, confirmed ${confirmed}, share_note ${share_note}, note ${show(note)}`;
              const ts = saveTalentSettingsRefusal({ ageBand: band, settings, confirmedWithAdult: bad(confirmed), locked: false });
              const db_ = answer(await saveSettings(db, uid, settings, confirmed));
              expect(db_.code, `${label}: ${db_.message}`).toBe(ts);
              if (db_.code === null) {
                expect(await storedSettings(db, uid), label).toEqual(settingsForAgeBand(settings, band));
                saved += 1;
              } else {
                refused += 1;
              }
            }
          }
        }
      }
    }
    expect(saved).toBeGreaterThan(40);
    expect(refused).toBeGreaterThan(40);
  }, TIMEOUT);

  it('tags are stored normalised and de-duplicated (first one kept) ↔ settingsForAgeBand, and the card shows them', async () => {
    const MESSY: CloudTalentSettings = {
      ...SETTINGS,
      skills: [
        { name: 'Python', level: 'beginner' },
        { name: ' PYTHON ', level: 'advanced' },
        { name: 'Data Science', level: 'intermediate' },
        { name: 'data-science', level: 'beginner' },
        { name: 'networ\u{212A}ing', level: 'advanced' },
      ],
      interests: ['Climate', 'climate', ' ocean science ', 'Ocean_Science', 'ocean--science', 'robotics', `ROBOTICS${NBSP}`],
      evidence: [
        { kind: 'project', status: 'self_reported', skills: ['Python', 'python', 'SQL', ' sql '] },
        { kind: 'project', status: 'self_reported', skills: ['python'] },
        { kind: 'certificate', status: 'unverified', skills: [] },
      ],
    };
    for (const [band, uid] of BANDS()) {
      expect(saveTalentSettingsRefusal({ ageBand: band, settings: MESSY, confirmedWithAdult: true, locked: false })).toBeNull();
      expect(await saveSettings(db, uid, MESSY, true), band).toBeNull();
      const stored = settingsForAgeBand(MESSY, band);
      expect(stored.skills.map((s) => `${s.name}:${s.level}`)).toEqual(['python:beginner', 'data_science:intermediate', 'networking:advanced']);
      expect(stored.interests).toEqual(['climate', 'ocean_science', 'robotics']);
      expect(stored.evidence.map((e) => e.skills)).toEqual([['python', 'sql'], ['python'], []]);
      expect(await storedSettings(db, uid), band).toEqual(stored);
      expect(await cardOf(db, uid), band).toEqual(cardFromSettings(stored, band, false));
    }
  });

  it('sharing_locked ↔ a locked settings row (13–17 confirmation and tags are checked first; turning sharing off still works)', async () => {
    for (const [band, uid] of BANDS()) {
      expect(await saveSettings(db, uid, { ...SETTINGS, sharing_on: false }, true)).toBeNull();
      await lockSettings(db, uid);
      try {
        for (const sharing_on of [true, false]) {
          for (const confirmed of [true, false]) {
            for (const interests of [['climate'], ['oceans']]) {
              const settings: CloudTalentSettings = { ...SETTINGS, sharing_on, interests };
              const label = `${band}, sharing ${sharing_on}, confirmed ${confirmed}, interests ${interests}`;
              const ts = saveTalentSettingsRefusal({ ageBand: band, settings, confirmedWithAdult: confirmed, locked: true });
              const db_ = answer(await saveSettings(db, uid, settings, confirmed));
              expect(db_.code, `${label}: ${db_.message}`).toBe(ts);
            }
          }
        }
      } finally {
        await lockSettings(db, uid, false);
      }
    }
  });

  it('cardFromSettings ↔ the connect_talent_cards row (no row ↔ null): every switch combination, both age bands', async () => {
    let cards = 0;
    for (const [band, uid] of BANDS()) {
      for (let mask = 0; mask < 1 << FLAGS.length; mask += 1) {
        const flags = Object.fromEntries(FLAGS.map((k, i) => [k, (mask & (1 << i)) !== 0]));
        const settings: CloudTalentSettings = { ...SETTINGS, ...flags };
        const label = `${band}, ${JSON.stringify(flags)}`;
        expect(await saveSettings(db, uid, settings, true), label).toBeNull();
        const expected = cardFromSettings(settingsForAgeBand(settings, band), band, false);
        expect(await cardOf(db, uid), label).toEqual(expected);
        if (expected !== null) cards += 1;
      }
    }
    expect(cards).toBeGreaterThan(20);
  }, TIMEOUT);

  it('cardFromSettings ↔ the card: empty lists, blank notes, notes on their own, locked rows', async () => {
    const onlyNote = { share_skills: false, share_interests: false, share_evidence: false };
    const cases: [string, Row][] = [
      ['every list empty, no note', { skills: [], interests: [], evidence: [], collaboration_note: null }],
      ['no skills', { skills: [] }],
      ['no interests and no evidence', { interests: [], evidence: [] }],
      ...['', ' ', '   ', '\t', '\n', 'Free on weekends.', '  Free  ', repeat(1000, EMOJI), repeat(1000, '\t')].map(
        (note): [string, Row] => [`only the note ${show(note)}`, { ...onlyNote, collaboration_note: note }],
      ),
      ['only the note, but share_note off', { ...onlyNote, share_note: false }],
    ];
    for (const [band, uid] of BANDS()) {
      for (const [name, patch] of cases) {
        const settings = bad<CloudTalentSettings>({ ...SETTINGS, ...patch });
        const label = `${band}, ${name}`;
        expect(await saveSettings(db, uid, settings, true), label).toBeNull();
        expect(await cardOf(db, uid), label).toEqual(cardFromSettings(settingsForAgeBand(settings, band), band, false));
      }
      // 锁定：名片删除；解锁后（分享仍打开时）名片回来。
      expect(await saveSettings(db, uid, SETTINGS, true)).toBeNull();
      await lockSettings(db, uid);
      expect(await cardOf(db, uid), `${band}, locked`).toEqual(cardFromSettings(SETTINGS, band, true));
      await lockSettings(db, uid, false);
      expect(await cardOf(db, uid), `${band}, unlocked`).toEqual(cardFromSettings(settingsForAgeBand(SETTINGS, band), band, false));
    }
  }, TIMEOUT);

  it('a note written straight into the table: contact details and 13–17 notes never reach the card', async () => {
    for (const [band, uid] of BANDS()) {
      for (const note of ['me@example.com', 'call 555 123 4567', `jane${ZWSP}@gmail.com`, 'Free on weekends.', '   ']) {
        expect(await saveSettings(db, uid, SETTINGS, true)).toBeNull();
        await db.admin(
          'update public.connect_talent_settings set share_note = true, collaboration_note = $2 where account_id = $1',
          [uid, note],
        );
        const settings: CloudTalentSettings = { ...SETTINGS, share_note: true, collaboration_note: note };
        expect(await cardOf(db, uid), `${band}, ${show(note)}`).toEqual(cardFromSettings(settings, band, false));
      }
    }
  });
});

// ───────────────────────────── 邀请 ─────────────────────────────

describe('invitations', () => {
  let db: TestDb;
  let reviewer: string;
  let today: string;
  let yesterday: string;
  let later: string;
  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    today = await utcDay(db, 0);
    yesterday = await utcDay(db, -1);
    later = await utcDay(db, 30);
  }, TIMEOUT);
  afterAll(() => db.close());

  const published = (publisher: string, deadline = later) => insertQuest(db, publisher, { ...QUEST, deadline }, 'published');

  async function sharingStudent(band: AgeBandInDb = '18_plus', settings: Row = SETTINGS as unknown as Row) {
    const id = await db.newAccount(band);
    const refused = await saveSettings(db, id, settings, true);
    if (refused !== null) throw new Error(`setup: ${refused}`);
    return { id, handle: await handleOf(db, id) };
  }

  /** 暂时停用一个触发器做准备步骤（例如发布者降级但待回应的邀请不撤回），做完马上恢复。 */
  async function withoutTrigger(table: 'connect_publishers' | 'connect_quests', trigger: string, run: () => Promise<void>) {
    await db.exec(`alter table public.${table} disable trigger ${trigger}`);
    try {
      await run();
    } finally {
      await db.exec(`alter table public.${table} enable trigger ${trigger}`);
    }
  }

  interface SendSetup {
    caller: string;
    handle: string;
    quest: string;
    facts?: Partial<SendInvitationFacts>;
    /** 最后一次调用前，调用者今天已发出的邀请数。 */
    used?: number;
  }
  const SENT_LIMIT = CONNECT_LIMITS.invitations_per_day;

  const SEND_CASES: [string, ConnectErrorCode | null, () => Promise<SendSetup>][] = [
    [
      "an adult's card",
      null,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p) };
      },
    ],
    [
      "a 13–17 student's card (exactly the same rules)",
      null,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent('13_17')).handle, quest: await published(p) };
      },
    ],
    [
      'the deadline is today',
      null,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p, today), facts: { quest: { status: 'published', deadline: today } } };
      },
    ],
    [
      `${SENT_LIMIT - 1} sent today`,
      null,
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p), used: SENT_LIMIT - 1 };
      },
    ],
    [
      `${SENT_LIMIT} sent today`,
      'daily_limit',
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p), used: SENT_LIMIT };
      },
    ],
    [
      'the caller is not a publisher',
      'not_publisher',
      async () => {
        const p = await newPublisher(db, reviewer);
        const caller = await db.newAccount('18_plus');
        return { caller, handle: (await sharingStudent()).handle, quest: await published(p), facts: { publisherStatus: null, quest: null } };
      },
    ],
    [
      'an unverified publisher',
      'not_verified',
      async () => {
        const p = await newPublisher(db, reviewer, { status: 'unverified' });
        const q = await insertQuest(db, p, { ...QUEST, deadline: later });
        return { caller: p, handle: (await sharingStudent()).handle, quest: q, facts: { publisherStatus: 'unverified', quest: { status: 'draft', deadline: later } } };
      },
    ],
    [
      'a suspended publisher with a published quest',
      'suspended',
      async () => {
        const p = await newPublisher(db, reviewer, { status: 'suspended' });
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p), facts: { publisherStatus: 'suspended' } };
      },
    ],
    [
      'a quest id that does not exist',
      'quest_required',
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: MISSING_ID, facts: { quest: null } };
      },
    ],
    [
      "another publisher's published quest",
      'quest_required',
      async () => {
        const p = await newPublisher(db, reviewer);
        const p2 = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p2), facts: { quest: null } };
      },
    ],
    ...(['draft', 'in_review', 'rejected', 'removed'] as const).map(
      (status): [string, ConnectErrorCode | null, () => Promise<SendSetup>] => [
        `an own quest that is ${status}`,
        'quest_required',
        async () => {
          const p = await newPublisher(db, reviewer);
          const q = await insertQuest(db, p, { ...QUEST, deadline: later }, status);
          return { caller: p, handle: (await sharingStudent()).handle, quest: q, facts: { quest: { status, deadline: later } } };
        },
      ],
    ),
    [
      'an own published quest whose deadline was yesterday',
      'quest_required',
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: (await sharingStudent()).handle, quest: await published(p, yesterday), facts: { quest: { status: 'published', deadline: yesterday } } };
      },
    ],
    [
      'no quest, and the own card (quest_required first)',
      'quest_required',
      async () => {
        const p = await newPublisher(db, reviewer);
        expect(await saveSettings(db, p, SETTINGS, true)).toBeNull();
        return { caller: p, handle: await handleOf(db, p), quest: MISSING_ID, facts: { quest: null, ownCard: true } };
      },
    ],
    [
      'the own card',
      'own_card',
      async () => {
        const p = await newPublisher(db, reviewer);
        expect(await saveSettings(db, p, SETTINGS, true)).toBeNull();
        return { caller: p, handle: await handleOf(db, p), quest: await published(p), facts: { ownCard: true } };
      },
    ],
    [
      'own settings without a card (own_card first)',
      'own_card',
      async () => {
        const p = await newPublisher(db, reviewer);
        expect(await saveSettings(db, p, { ...SETTINGS, sharing_on: false }, true)).toBeNull();
        return { caller: p, handle: await handleOf(db, p), quest: await published(p), facts: { ownCard: true, cardVisible: false } };
      },
    ],
    [
      'a handle that does not exist',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        return { caller: p, handle: MISSING_ID, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      'the student turned sharing off',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent('18_plus', { ...SETTINGS, sharing_on: false });
        return { caller: p, handle: s.handle, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      'sharing on, but nothing switched on',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent('18_plus', { ...SETTINGS, share_skills: false, share_interests: false, share_evidence: false, share_note: false });
        return { caller: p, handle: s.handle, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      '13–17: only a note was switched on (it is never stored, so there is no card)',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent('13_17', { ...SETTINGS, share_skills: false, share_interests: false, share_evidence: false });
        return { caller: p, handle: s.handle, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      'a card locked by review',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        await lockSettings(db, s.id);
        return { caller: p, handle: s.handle, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      'the student deleted their settings (the row and handle stay, the card is gone)',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        expect(await db.refusal(s.id, 'select public.connect_delete_talent_settings()')).toBeNull();
        return { caller: p, handle: s.handle, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      'the student blocked this publisher (same code: the block is not revealed)',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        const inv = await invite(db, p, s.handle, await published(p));
        expect(await respond(db, s.id, inv, 'block')).toBeNull();
        return { caller: p, handle: s.handle, quest: await published(p), facts: { cardVisible: false } };
      },
    ],
    [
      'blocked, and already invited for this quest (nothing_shared first)',
      'nothing_shared',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        const q = await published(p);
        expect(await respond(db, s.id, await invite(db, p, s.handle, q), 'block')).toBeNull();
        return { caller: p, handle: s.handle, quest: q, facts: { cardVisible: false, alreadyInvited: true } };
      },
    ],
    [
      'already invited for this quest, and declined',
      'already_invited',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        const q = await published(p);
        expect(await respond(db, s.id, await invite(db, p, s.handle, q), 'decline')).toBeNull();
        return { caller: p, handle: s.handle, quest: q, facts: { alreadyInvited: true } };
      },
    ],
    [
      'already invited for this quest and still pending (already_invited first)',
      'already_invited',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        const q = await published(p);
        await invite(db, p, s.handle, q);
        return { caller: p, handle: s.handle, quest: q, facts: { alreadyInvited: true, pendingExists: true }, used: SENT_LIMIT };
      },
    ],
    [
      'a pending invitation for another quest',
      'pending_exists',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        await invite(db, p, s.handle, await published(p));
        return { caller: p, handle: s.handle, quest: await published(p), facts: { pendingExists: true } };
      },
    ],
    [
      'a pending invitation for another quest and the limit reached (pending_exists first)',
      'pending_exists',
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        await invite(db, p, s.handle, await published(p));
        return { caller: p, handle: s.handle, quest: await published(p), facts: { pendingExists: true }, used: SENT_LIMIT };
      },
    ],
    [
      'declined earlier for another quest: no longer pending',
      null,
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        expect(await respond(db, s.id, await invite(db, p, s.handle, await published(p)), 'decline')).toBeNull();
        return { caller: p, handle: s.handle, quest: await published(p) };
      },
    ],
    [
      'withdrawn earlier by the publisher for another quest',
      null,
      async () => {
        const p = await newPublisher(db, reviewer);
        const s = await sharingStudent();
        const inv = await invite(db, p, s.handle, await published(p));
        await db.as(p, 'select public.connect_withdraw_invitation($1)', [inv]);
        return { caller: p, handle: s.handle, quest: await published(p) };
      },
    ],
  ];

  it.each(SEND_CASES)('sendInvitationRefusal ↔ connect_send_invitation: %s', async (_, expected, setup) => {
    const s = await setup();
    await setUsedToday(db, s.caller, 'invitation', s.used ?? 0);
    const facts: SendInvitationFacts = {
      publisherStatus: 'verified',
      quest: { status: 'published', deadline: later },
      today,
      cardVisible: true,
      ownCard: false,
      alreadyInvited: false,
      pendingExists: false,
      sentToday: s.used ?? 0,
      ...s.facts,
    };
    const db_ = answer(await db.refusal(s.caller, 'select public.connect_send_invitation($1, $2)', [s.handle, s.quest]));
    expect(sendInvitationRefusal(facts), 'ts').toBe(expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(expected);
  });

  interface RespondSetup {
    student: string;
    invitation: string;
    action: string | null;
    facts?: Partial<RespondInvitationFacts>;
  }

  /** 新发布者 + 已发布的任务 + 新学生 + 一条待回应的邀请。 */
  async function invited(band: AgeBandInDb = '18_plus') {
    const p = await newPublisher(db, reviewer);
    const q = await published(p);
    const s = await sharingStudent(band);
    const inv = await invite(db, p, s.handle, q);
    return { p, q, s, inv };
  }
  const setInvitationStatus = (id: string, status: string) =>
    db.admin('update public.connect_invitations set status = $2 where id = $1', [id, status]);
  /**
   * connect_0004：加锁让卡片消失，待回应的邀请随即改为已拒绝（connect_talent_cards_decline_pending）。下面几条比对的是
   * connect_respond_invitation 自己的「已锁定」这一道关，所以加锁后由表所有者把邀请改回待回应。
   */
  const lockKeepingPending = async (student: string, invitation: string) => {
    await lockSettings(db, student);
    await db.admin(`update public.connect_invitations set status = 'pending', responded_at = null where id = $1`, [invitation]);
  };

  type RespondCase = [string, ConnectErrorCode | null, () => Promise<RespondSetup>];
  const fromStatus = (action: 'accept' | 'decline' | 'block', status: 'accepted' | 'declined' | 'blocked', expected: ConnectErrorCode | null): RespondCase => [
    `${action} an invitation that is ${status}`,
    expected,
    async () => {
      const w = await invited();
      await setInvitationStatus(w.inv, status);
      return { student: w.s.id, invitation: w.inv, action, facts: { status } };
    },
  ];

  const RESPOND_CASES: RespondCase[] = [
    [
      'accept (no contact: the first version has no contact exchange)',
      null,
      async () => {
        const w = await invited();
        return { student: w.s.id, invitation: w.inv, action: 'accept' };
      },
    ],
    ...(['maybe', 'ACCEPT', '', null] as const).map(
      (action): RespondCase => [
        `action ${show(action)}`,
        'bad_action',
        async () => {
          const w = await invited();
          return { student: w.s.id, invitation: w.inv, action };
        },
      ],
    ),
    [
      'decline',
      null,
      async () => {
        const w = await invited();
        return { student: w.s.id, invitation: w.inv, action: 'decline' };
      },
    ],
    [
      'block',
      null,
      async () => {
        const w = await invited();
        return { student: w.s.id, invitation: w.inv, action: 'block' };
      },
    ],
    [
      "another student's invitation",
      'not_found',
      async () => {
        const w = await invited();
        const other = await sharingStudent();
        return { student: other.id, invitation: w.inv, action: 'accept', facts: { status: null } };
      },
    ],
    [
      'an invitation id that does not exist',
      'not_found',
      async () => {
        const s = await sharingStudent();
        return { student: s.id, invitation: MISSING_ID, action: 'accept', facts: { status: null } };
      },
    ],
    [
      'a student with no settings row',
      'not_found',
      async () => {
        const w = await invited();
        const nobody = await db.newAccount('18_plus');
        return { student: nobody, invitation: w.inv, action: 'decline', facts: { status: null } };
      },
    ],
    [
      'withdrawn by the publisher',
      'not_found',
      async () => {
        const w = await invited();
        await db.as(w.p, 'select public.connect_withdraw_invitation($1)', [w.inv]);
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { status: 'withdrawn' } };
      },
    ],
    [
      'withdrawn, with an unknown action (not_found first)',
      'not_found',
      async () => {
        const w = await invited();
        await db.as(w.p, 'select public.connect_withdraw_invitation($1)', [w.inv]);
        return { student: w.s.id, invitation: w.inv, action: 'maybe', facts: { status: 'withdrawn' } };
      },
    ],
    fromStatus('accept', 'accepted', 'bad_transition'),
    fromStatus('accept', 'declined', 'bad_transition'),
    fromStatus('accept', 'blocked', 'bad_transition'),
    fromStatus('decline', 'accepted', null),
    fromStatus('decline', 'declined', 'bad_transition'),
    fromStatus('decline', 'blocked', 'bad_transition'),
    fromStatus('block', 'accepted', null),
    fromStatus('block', 'declined', null),
    fromStatus('block', 'blocked', null),
    [
      'an unknown action on a blocked invitation (bad_action first)',
      'bad_action',
      async () => {
        const w = await invited();
        await setInvitationStatus(w.inv, 'blocked');
        return { student: w.s.id, invitation: w.inv, action: 'unblock', facts: { status: 'blocked' } };
      },
    ],
    ...(['accept', 'decline', 'block'] as const).map(
      (action): RespondCase => [
        `13–17: ${action}`,
        action === 'accept' ? 'adults_only_accept' : null,
        async () => {
          const w = await invited('13_17');
          return { student: w.s.id, invitation: w.inv, action, facts: { ageBand: '13_17' } };
        },
      ],
    ),
    [
      '13–17: accept a declined invitation (bad_transition first)',
      'bad_transition',
      async () => {
        const w = await invited('13_17');
        await setInvitationStatus(w.inv, 'declined');
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { ageBand: '13_17', status: 'declined' } };
      },
    ],
    ...(['accept', 'decline', 'block'] as const).map(
      (action): RespondCase => [
        `settings locked by review: ${action}`,
        action === 'accept' ? 'sharing_locked' : null,
        async () => {
          const w = await invited();
          await lockKeepingPending(w.s.id, w.inv);
          return { student: w.s.id, invitation: w.inv, action, facts: { locked: true } };
        },
      ],
    ),
    [
      'locked: accept an accepted invitation (bad_transition first)',
      'bad_transition',
      async () => {
        const w = await invited();
        await setInvitationStatus(w.inv, 'accepted');
        await lockSettings(db, w.s.id);
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { locked: true, status: 'accepted' } };
      },
    ],
    [
      '13–17 and locked: accept (adults_only_accept first)',
      'adults_only_accept',
      async () => {
        const w = await invited('13_17');
        await lockKeepingPending(w.s.id, w.inv);
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { ageBand: '13_17', locked: true } };
      },
    ],
    [
      'locked and the quest removed (sharing_locked first; status trigger off)',
      'sharing_locked',
      async () => {
        const w = await invited();
        await lockKeepingPending(w.s.id, w.inv);
        await withoutTrigger('connect_quests', 'connect_quests_status_changed', async () => {
          await db.admin(`update public.connect_quests set status = 'removed' where id = $1`, [w.q]);
        });
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { locked: true, questStatus: 'removed' } };
      },
    ],
    [
      'unlocked again: accept works',
      null,
      async () => {
        const w = await invited();
        await lockKeepingPending(w.s.id, w.inv);
        await lockSettings(db, w.s.id, false);
        return { student: w.s.id, invitation: w.inv, action: 'accept' };
      },
    ],
    ...(['unverified', 'suspended'] as const).map(
      (status): RespondCase => [
        `the publisher is now ${status} (status triggers off, so the invitation is still pending)`,
        'no_longer_available',
        async () => {
          const w = await invited();
          // 停用时另一个触发器把已发布的任务退回审核中（任务的触发器又会撤回邀请），这里也关掉。
          await withoutTrigger('connect_publishers', 'connect_publishers_status_changed', () =>
            withoutTrigger('connect_publishers', 'connect_publishers_suspend_quests', async () => {
              await db.admin('update public.connect_publishers set status = $2 where account_id = $1', [w.p, status]);
            }),
          );
          return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { publisherStatus: status } };
        },
      ],
    ),
    ...(['draft', 'removed'] as const).map(
      (status): RespondCase => [
        `the quest is now ${status} (status trigger off)`,
        'no_longer_available',
        async () => {
          const w = await invited();
          await withoutTrigger('connect_quests', 'connect_quests_status_changed', async () => {
            await db.admin('update public.connect_quests set status = $2 where id = $1', [w.q, status]);
          });
          return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { questStatus: status } };
        },
      ],
    ),
    [
      '13–17 and the publisher unverified (adults_only_accept first)',
      'adults_only_accept',
      async () => {
        const w = await invited('13_17');
        await withoutTrigger('connect_publishers', 'connect_publishers_status_changed', async () => {
          await db.admin(`update public.connect_publishers set status = 'unverified' where account_id = $1`, [w.p]);
        });
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { ageBand: '13_17', publisherStatus: 'unverified' } };
      },
    ],
    [
      'with the triggers on, unverifying the publisher withdraws the invitation (the student sees not_found)',
      'not_found',
      async () => {
        const w = await invited();
        await db.as(reviewer, `select public.connect_review_publisher($1, 'unverify', 'rules_broken', 'Checking again.', null)`, [w.p]);
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { status: 'withdrawn', publisherStatus: 'unverified' } };
      },
    ],
    [
      'with the triggers on, removing the quest withdraws the invitation',
      'not_found',
      async () => {
        const w = await invited();
        await db.as(reviewer, `select public.connect_review_quest($1, 'remove', 'missing_information', 'Out of date.', null)`, [w.q]);
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { status: 'withdrawn', questStatus: 'removed' } };
      },
    ],
    [
      'locked with the triggers on: the pending invitation is declined, as if the student had (connect_0004)',
      'bad_transition',
      async () => {
        const w = await invited();
        await lockSettings(db, w.s.id);
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { locked: true, status: 'declined' } };
      },
    ],
    [
      'after the student deleted their settings: the pending invitation is declined',
      'bad_transition',
      async () => {
        const w = await invited();
        expect(await db.refusal(w.s.id, 'select public.connect_delete_talent_settings()')).toBeNull();
        return { student: w.s.id, invitation: w.inv, action: 'accept', facts: { status: 'declined' } };
      },
    ],
  ];

  it.each(RESPOND_CASES)('respondInvitationRefusal ↔ connect_respond_invitation: %s', async (_, expected, setup) => {
    const s = await setup();
    const facts: RespondInvitationFacts = {
      ageBand: '18_plus',
      action: bad(s.action),
      status: 'pending',
      publisherStatus: 'verified',
      questStatus: 'published',
      locked: false,
      ...s.facts,
    };
    const db_ = answer(await respond(db, s.student, s.invitation, s.action));
    expect(respondInvitationRefusal(facts), 'ts').toBe(expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(expected);
  });

  /** 学生收到的邀请：pending、accepted、declined、blocked、withdrawn 各一条，来自不同的发布者。 */
  async function invitationsOfEveryStatus(s: { id: string; handle: string }) {
    const make = async () => {
      const p = await newPublisher(db, reviewer);
      return invite(db, p, s.handle, await published(p));
    };
    const pending = await make();
    const accepted = await make();
    expect(await respond(db, s.id, accepted, 'accept')).toBeNull();
    const declined = await make();
    expect(await respond(db, s.id, declined, 'decline')).toBeNull();
    const blocked = await make();
    expect(await respond(db, s.id, blocked, 'block')).toBeNull();
    const withdrawn = await make();
    const [{ publisher_id }] = await db.admin<{ publisher_id: string }>('select publisher_id from public.connect_invitations where id = $1', [withdrawn]);
    await db.as(publisher_id, 'select public.connect_withdraw_invitation($1)', [withdrawn]);
    return { pending, accepted, declined, blocked, withdrawn };
  }

  async function invitationRow(id: string) {
    const rows = await db.admin<{ status: string; responded: boolean }>(
      'select status, responded_at is not null as responded from public.connect_invitations where id = $1',
      [id],
    );
    return rows[0];
  }

  it('connect_delete_talent_settings is a wipe: nothing shared, row, handle and lock kept, pending and accepted invitations declined', async () => {
    for (const locked of [false, true]) {
      const s = await sharingStudent();
      const inv = await invitationsOfEveryStatus(s);
      if (locked) await lockSettings(db, s.id);
      const keep = 'select share_handle, locked_by_review from public.connect_talent_settings where account_id = $1';
      const before = await db.admin(keep, [s.id]);
      expect(before[0].locked_by_review).toBe(locked);

      expect(await db.refusal(s.id, 'select public.connect_delete_talent_settings()'), `locked ${locked}`).toBeNull();

      expect(await db.admin(keep, [s.id])).toEqual(before);
      // 剩下的是「什么都不分享」：settingsForAgeBand 对不是对象的设置给出的就是它。
      const wiped = settingsForAgeBand(bad(null), '18_plus');
      expect(await storedSettings(db, s.id)).toEqual(wiped);
      expect(await cardOf(db, s.id)).toBeNull();
      expect(cardFromSettings(wiped, '18_plus', locked)).toBeNull();
      // 清空不会因为锁定被拒绝：分享是关着的。
      expect(saveTalentSettingsRefusal({ ageBand: '18_plus', settings: wiped, confirmedWithAdult: false, locked })).toBeNull();
      expect(await saveSettings(db, s.id, wiped, false)).toBeNull();

      expect(await invitationRow(inv.pending)).toEqual({ status: 'declined', responded: true });
      expect(await invitationRow(inv.accepted)).toEqual({ status: 'declined', responded: true });
      expect(await invitationRow(inv.declined)).toEqual({ status: 'declined', responded: true });
      expect(await invitationRow(inv.blocked)).toEqual({ status: 'blocked', responded: true });
      expect((await invitationRow(inv.withdrawn)).status).toBe('withdrawn');
    }
    // 没有设置行：什么都不做，也不报错。
    const nobody = await db.newAccount('18_plus');
    expect(await db.refusal(nobody, 'select public.connect_delete_talent_settings()')).toBeNull();
    expect(await storedSettings(db, nobody)).toBeUndefined();
  }, TIMEOUT);

  it('an age band corrected to 13–17: sharing off, the note cleared (settingsForAgeBand), accepted and pending invitations declined', async () => {
    const s = await sharingStudent();
    const inv = await invitationsOfEveryStatus(s);
    const before = await storedSettings(db, s.id);
    expect(before?.sharing_on).toBe(true);
    expect(before?.collaboration_note).toBe('Free on weekends.');

    await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [s.id]);

    const after = { ...settingsForAgeBand(bad(before), '13_17'), sharing_on: false };
    expect(await storedSettings(db, s.id)).toEqual(after);
    expect(await cardOf(db, s.id)).toEqual(cardFromSettings(after, '13_17', false));
    expect(await cardOf(db, s.id)).toBeNull();
    expect(await invitationRow(inv.accepted)).toEqual({ status: 'declined', responded: true });
    // connect_0004 改了这一条：卡片消失，待回应的邀请也改为已拒绝（以前保持待回应）。
    expect(await invitationRow(inv.pending)).toEqual({ status: 'declined', responded: true });
    expect((await invitationRow(inv.declined)).status).toBe('declined');
    expect((await invitationRow(inv.blocked)).status).toBe('blocked');

    // 原来待回应的那条已经是已拒绝：两边都是 bad_transition。
    const declinedFacts: RespondInvitationFacts = {
      ageBand: '13_17',
      action: 'accept',
      status: 'declined',
      publisherStatus: 'verified',
      questStatus: 'published',
      locked: false,
    };
    expect(respondInvitationRefusal(declinedFacts)).toBe('bad_transition');
    expect(answer(await respond(db, s.id, inv.pending, 'accept')).code).toBe('bad_transition');
    // 由表所有者改回待回应，再比对 13–17 这一道关：不能接受，可以拒绝。
    await db.admin(`update public.connect_invitations set status = 'pending', responded_at = null where id = $1`, [inv.pending]);
    const facts: RespondInvitationFacts = { ...declinedFacts, status: 'pending' };
    expect(respondInvitationRefusal(facts)).toBe('adults_only_accept');
    expect(answer(await respond(db, s.id, inv.pending, 'accept')).code).toBe('adults_only_accept');
    // 再打开分享要先确认和大人谈过。
    expect(saveTalentSettingsRefusal({ ageBand: '13_17', settings: SETTINGS, confirmedWithAdult: false, locked: false })).toBe(
      'adult_confirmation_required',
    );
    expect(answer(await saveSettings(db, s.id, SETTINGS, false)).code).toBe('adult_confirmation_required');
    expect(respondInvitationRefusal({ ...facts, action: 'decline' })).toBeNull();
    expect(await respond(db, s.id, inv.pending, 'decline')).toBeNull();
  }, TIMEOUT);
});

// ───────────────────────────── 举报与自动暂停 ─────────────────────────────

describe('reports and automatic suspension', () => {
  let db: TestDb;
  let reviewer: string;
  let later: string;
  /** 举报用例共用的对象，beforeAll 里建好。 */
  const w = {} as {
    pub: string;
    q: string;
    draft: string;
    withdrawnQuest: string;
    pastQuest: string;
    pastInvitedQuest: string;
    reporter: string;
    noSettings: string;
    inv: string;
    otherStudent: string;
    withdrawnInv: string;
    cardHandle: string;
    noCardHandle: string;
    blockedHandle: string;
    unverifiedPub: string;
    unverifiedQuest: string;
    suspendedInviter: string;
    suspendedInviterQuest: string;
    withdrawnInviter: string;
    withdrawnInviterQuest: string;
    pubWithCard: string;
    pubWithCardHandle: string;
  };

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
    later = await utcDay(db, 30);
    const yesterday = await utcDay(db, -1);
    const published = (p: string, deadline = later) => insertQuest(db, p, { ...QUEST, deadline }, 'published');
    const sharing = async (settings: Row = SETTINGS as unknown as Row) => {
      const id = await db.newAccount('18_plus');
      const refused = await saveSettings(db, id, settings, true);
      if (refused !== null) throw new Error(`setup: ${refused}`);
      return { id, handle: await handleOf(db, id) };
    };

    w.pub = await newPublisher(db, reviewer);
    w.q = await published(w.pub);
    w.draft = await insertQuest(db, w.pub, { ...QUEST, deadline: later });
    const reporter = await sharing();
    w.reporter = reporter.id;
    w.noSettings = await db.newAccount('18_plus');
    w.inv = await invite(db, w.pub, reporter.handle, w.q);
    // 接受了一个任务的邀请之后，任务被撤回成草稿：举报人仍然看得到它。
    expect(await respond(db, w.reporter, w.inv, 'accept')).toBeNull();
    w.withdrawnQuest = await published(w.pub);
    expect(await respond(db, w.reporter, await invite(db, w.pub, reporter.handle, w.withdrawnQuest), 'accept')).toBeNull();
    await db.as(w.pub, 'select public.connect_withdraw_quest($1)', [w.withdrawnQuest]);
    // 截止日期已过的已发布任务：一个谁都没邀请过，一个邀请过举报人（拒绝了）。
    w.pastQuest = await published(w.pub, yesterday);
    w.pastInvitedQuest = await published(w.pub);
    expect(await respond(db, w.reporter, await invite(db, w.pub, reporter.handle, w.pastInvitedQuest), 'decline')).toBeNull();
    await db.admin('update public.connect_quests set deadline = $2::date where id = $1', [w.pastInvitedQuest, yesterday]);

    const other = await sharing();
    w.otherStudent = other.id;
    w.withdrawnInv = await invite(db, w.pub, other.handle, w.q);
    await db.as(w.pub, 'select public.connect_withdraw_invitation($1)', [w.withdrawnInv]);

    w.cardHandle = (await sharing()).handle;
    w.noCardHandle = (await sharing({ ...SETTINGS, sharing_on: false })).handle;
    const blocker = await sharing();
    w.blockedHandle = blocker.handle;
    expect(await respond(db, blocker.id, await invite(db, w.pub, blocker.handle, w.q), 'block')).toBeNull();

    // 从来没联系过任何人的未核实发布者，和它（以表所有者身份插入的）已发布任务。
    w.unverifiedPub = await newPublisher(db, reviewer, { status: 'unverified' });
    w.unverifiedQuest = await published(w.unverifiedPub);
    // 邀请过举报人（举报人拒绝了）、之后被停用的发布者。
    w.suspendedInviter = await newPublisher(db, reviewer);
    w.suspendedInviterQuest = await published(w.suspendedInviter);
    expect(await respond(db, w.reporter, await invite(db, w.suspendedInviter, reporter.handle, w.suspendedInviterQuest), 'decline')).toBeNull();
    await db.as(reviewer, `select public.connect_review_publisher($1, 'suspend', 'rules_broken', 'Suspended for the test.', null)`, [w.suspendedInviter]);
    // 只给另一个学生发过一条、又撤回了的发布者，之后被退回未核实。
    w.withdrawnInviter = await newPublisher(db, reviewer);
    w.withdrawnInviterQuest = await published(w.withdrawnInviter);
    const inv3 = await invite(db, w.withdrawnInviter, other.handle, w.withdrawnInviterQuest);
    await db.as(w.withdrawnInviter, 'select public.connect_withdraw_invitation($1)', [inv3]);
    await db.as(reviewer, `select public.connect_review_publisher($1, 'unverify', 'rules_broken', 'Checking again.', null)`, [w.withdrawnInviter]);

    w.pubWithCard = await newPublisher(db, reviewer);
    expect(await saveSettings(db, w.pubWithCard, SETTINGS, true)).toBeNull();
    w.pubWithCardHandle = await handleOf(db, w.pubWithCard);
  }, TIMEOUT);
  afterAll(() => db.close());

  interface ReportCase {
    label: string;
    expected: ConnectErrorCode | null;
    caller: () => string;
    kind: unknown;
    target: () => string;
    reason?: unknown;
    details?: unknown;
    facts?: Partial<FileReportFacts>;
    used?: number;
    /** 准备步骤（在清空举报和计数之后）。 */
    prepare?: () => Promise<void>;
  }
  const LIMIT = CONNECT_LIMITS.reports_per_day;
  const fileAs = (caller: string, kind: unknown, target: string, reason: unknown = 'misleading', details: unknown = null) =>
    db.refusal(caller, 'select public.connect_file_report($1, $2, $3, $4)', [kind, target, reason, details]);
  const HIDDEN = { targetVisible: false };

  const REPORT_CASES: ReportCase[] = [
    // 发布者：已核实的，或给举报人发过没撤回的邀请的。
    { label: 'a verified publisher', expected: null, caller: () => w.reporter, kind: 'publisher', target: () => w.pub },
    { label: 'a verified publisher, by an account with no settings row', expected: null, caller: () => w.noSettings, kind: 'publisher', target: () => w.pub },
    { label: 'an unverified publisher that never invited the reporter', expected: 'not_found', caller: () => w.reporter, kind: 'publisher', target: () => w.unverifiedPub, facts: HIDDEN },
    { label: 'an unverified publisher, by an account with no settings row', expected: 'not_found', caller: () => w.noSettings, kind: 'publisher', target: () => w.unverifiedPub, facts: HIDDEN },
    { label: 'a suspended publisher that invited the reporter (declined)', expected: null, caller: () => w.reporter, kind: 'publisher', target: () => w.suspendedInviter },
    { label: 'a suspended publisher, by a student it never invited', expected: 'not_found', caller: () => w.otherStudent, kind: 'publisher', target: () => w.suspendedInviter, facts: HIDDEN },
    { label: 'an unverified publisher whose only invitation to the reporter was withdrawn', expected: 'not_found', caller: () => w.otherStudent, kind: 'publisher', target: () => w.withdrawnInviter, facts: HIDDEN },
    { label: 'a publisher that does not exist', expected: 'not_found', caller: () => w.reporter, kind: 'publisher', target: () => MISSING_ID, facts: HIDDEN },
    { label: 'the own publisher record', expected: 'own_record', caller: () => w.pub, kind: 'publisher', target: () => w.pub, facts: { ownTarget: true } },
    { label: 'the own unverified publisher record (not_found first)', expected: 'not_found', caller: () => w.unverifiedPub, kind: 'publisher', target: () => w.unverifiedPub, facts: { targetVisible: false, ownTarget: true } },
    // 任务：在列表里的，或举报人收到过没撤回的邀请的。
    { label: 'a listed quest', expected: null, caller: () => w.reporter, kind: 'quest', target: () => w.q },
    { label: 'a listed quest, by an account with no settings row', expected: null, caller: () => w.noSettings, kind: 'quest', target: () => w.q },
    { label: 'a quest that does not exist', expected: 'not_found', caller: () => w.reporter, kind: 'quest', target: () => MISSING_ID, facts: HIDDEN },
    { label: 'a draft the reporter was never invited to', expected: 'not_found', caller: () => w.otherStudent, kind: 'quest', target: () => w.draft, facts: HIDDEN },
    { label: 'a draft the reporter accepted an invitation for', expected: null, caller: () => w.reporter, kind: 'quest', target: () => w.withdrawnQuest },
    { label: 'a published quest whose deadline has passed', expected: 'not_found', caller: () => w.reporter, kind: 'quest', target: () => w.pastQuest, facts: HIDDEN },
    { label: 'a past-deadline quest the reporter was invited to (declined)', expected: null, caller: () => w.reporter, kind: 'quest', target: () => w.pastInvitedQuest },
    { label: 'a published quest of an unverified publisher', expected: 'not_found', caller: () => w.reporter, kind: 'quest', target: () => w.unverifiedQuest, facts: HIDDEN },
    { label: 'a quest of a suspended publisher the reporter was invited to', expected: null, caller: () => w.reporter, kind: 'quest', target: () => w.suspendedInviterQuest },
    { label: 'the same quest, by a student never invited', expected: 'not_found', caller: () => w.otherStudent, kind: 'quest', target: () => w.suspendedInviterQuest, facts: HIDDEN },
    { label: 'a quest whose invitation to the reporter was withdrawn (publisher now unverified)', expected: 'not_found', caller: () => w.otherStudent, kind: 'quest', target: () => w.withdrawnInviterQuest, facts: HIDDEN },
    { label: 'the own listed quest', expected: 'own_record', caller: () => w.pub, kind: 'quest', target: () => w.q, facts: { ownTarget: true } },
    { label: 'the own draft (not_found first)', expected: 'not_found', caller: () => w.pub, kind: 'quest', target: () => w.draft, facts: { targetVisible: false, ownTarget: true } },
    { label: 'the own past-deadline quest (not_found first)', expected: 'not_found', caller: () => w.pub, kind: 'quest', target: () => w.pastQuest, facts: { targetVisible: false, ownTarget: true } },
    // 邀请
    { label: 'an invitation sent to the reporter', expected: null, caller: () => w.reporter, kind: 'invitation', target: () => w.inv },
    { label: "another student's invitation", expected: 'not_found', caller: () => w.otherStudent, kind: 'invitation', target: () => w.inv, facts: HIDDEN },
    { label: 'an invitation, by the publisher who sent it', expected: 'not_found', caller: () => w.pub, kind: 'invitation', target: () => w.inv, facts: HIDDEN },
    { label: 'a withdrawn invitation', expected: 'not_found', caller: () => w.otherStudent, kind: 'invitation', target: () => w.withdrawnInv, facts: HIDDEN },
    // 名片
    { label: 'a card, by a verified publisher', expected: null, caller: () => w.pub, kind: 'talent_card', target: () => w.cardHandle },
    { label: 'a card, by an account that is not a publisher', expected: 'not_found', caller: () => w.reporter, kind: 'talent_card', target: () => w.cardHandle, facts: HIDDEN },
    { label: 'a card, by an unverified publisher', expected: 'not_found', caller: () => w.unverifiedPub, kind: 'talent_card', target: () => w.cardHandle, facts: HIDDEN },
    { label: 'a card, by a suspended publisher', expected: 'not_found', caller: () => w.suspendedInviter, kind: 'talent_card', target: () => w.cardHandle, facts: HIDDEN },
    { label: 'a handle with sharing off (no card)', expected: 'not_found', caller: () => w.pub, kind: 'talent_card', target: () => w.noCardHandle, facts: HIDDEN },
    { label: 'a card whose student blocked the reporter', expected: 'not_found', caller: () => w.pub, kind: 'talent_card', target: () => w.blockedHandle, facts: HIDDEN },
    { label: 'a handle that does not exist', expected: 'not_found', caller: () => w.pub, kind: 'talent_card', target: () => MISSING_ID, facts: HIDDEN },
    { label: 'the own card', expected: 'own_record', caller: () => w.pubWithCard, kind: 'talent_card', target: () => w.pubWithCardHandle, facts: { ownTarget: true } },
    // 理由、补充说明、种类、顺序、重复、每日上限
    ...REPORT_REASONS.map((reason): ReportCase => ({ label: `reason ${reason}`, expected: null, caller: () => w.reporter, kind: 'publisher', target: () => w.pub, reason })),
    ...['rude', 'SPAM', '', null].map(
      (reason): ReportCase => ({ label: `reason ${show(reason)}`, expected: 'invalid_input', caller: () => w.reporter, kind: 'publisher', target: () => w.pub, reason }),
    ),
    ...[null, '', '   ', '\t', repeat(1000), repeat(1000, EMOJI), `   ${repeat(1000)}   `, repeat(1000, '\u{4E2D}')].map(
      (details): ReportCase => ({ label: `details ${show(details)}`, expected: null, caller: () => w.reporter, kind: 'publisher', target: () => w.pub, details }),
    ),
    ...[repeat(1001), repeat(1001, EMOJI), `\t${repeat(1000)}`, repeat(1001, '\u{4E2D}')].map(
      (details): ReportCase => ({ label: `details ${show(details)}`, expected: 'invalid_input', caller: () => w.reporter, kind: 'publisher', target: () => w.pub, details }),
    ),
    ...['user', 'Publisher', '', null].map(
      (kind): ReportCase => ({ label: `kind ${show(kind)}`, expected: 'bad_target', caller: () => w.reporter, kind, target: () => w.pub }),
    ),
    { label: 'unknown reason and unknown kind (invalid_input first)', expected: 'invalid_input', caller: () => w.reporter, kind: 'user', target: () => w.pub, reason: 'rude' },
    { label: 'details too long and unknown kind (invalid_input first)', expected: 'invalid_input', caller: () => w.reporter, kind: 'user', target: () => w.pub, details: repeat(1001) },
    { label: 'unknown kind and a missing target (bad_target first)', expected: 'bad_target', caller: () => w.reporter, kind: 'user', target: () => MISSING_ID, facts: HIDDEN },
    {
      label: 'already reported and still open',
      expected: 'already_reported',
      caller: () => w.reporter,
      kind: 'publisher',
      target: () => w.pub,
      facts: { alreadyReported: true },
      prepare: async () => {
        expect(await fileAs(w.reporter, 'publisher', w.pub)).toBeNull();
      },
    },
    {
      label: 'reported before, and the report was dismissed',
      expected: null,
      caller: () => w.reporter,
      kind: 'publisher',
      target: () => w.pub,
      prepare: async () => {
        const [{ id }] = await db.as<{ id: string }>(w.reporter, 'select public.connect_file_report($1, $2, $3, $4) as id', ['publisher', w.pub, 'spam', null]);
        await db.as(reviewer, `select public.connect_handle_report($1, 'dismiss', 'Not a problem.')`, [id]);
      },
    },
    {
      label: 'already reported, and the limit reached (already_reported first)',
      expected: 'already_reported',
      caller: () => w.reporter,
      kind: 'publisher',
      target: () => w.pub,
      facts: { alreadyReported: true },
      used: LIMIT,
      prepare: async () => {
        expect(await fileAs(w.reporter, 'publisher', w.pub)).toBeNull();
      },
    },
    { label: `${LIMIT - 1} reports today`, expected: null, caller: () => w.reporter, kind: 'publisher', target: () => w.pub, used: LIMIT - 1 },
    { label: `${LIMIT} reports today`, expected: 'daily_limit', caller: () => w.reporter, kind: 'publisher', target: () => w.pub, used: LIMIT },
    { label: 'a missing target and the limit reached (not_found first)', expected: 'not_found', caller: () => w.reporter, kind: 'publisher', target: () => MISSING_ID, used: LIMIT, facts: HIDDEN },
    { label: 'a hidden publisher and the limit reached (not_found first)', expected: 'not_found', caller: () => w.reporter, kind: 'publisher', target: () => w.unverifiedPub, used: LIMIT, facts: HIDDEN },
  ];

  it.each(REPORT_CASES.map((c) => [c.label, c] as const))('fileReportRefusal ↔ connect_file_report: %s', async (_, c) => {
    await db.exec('delete from public.connect_reports');
    await db.exec('delete from public.connect_daily_counts');
    await c.prepare?.();
    const caller = c.caller();
    await setUsedToday(db, caller, 'report', c.used ?? 0);
    const reason = 'reason' in c ? c.reason : 'misleading';
    const details = 'details' in c ? c.details : null;
    const facts: FileReportFacts = {
      targetKind: bad(c.kind),
      reason: bad(reason),
      details: bad(details),
      targetVisible: true,
      ownTarget: false,
      alreadyReported: false,
      reportedToday: c.used ?? 0,
      ...c.facts,
    };
    const db_ = answer(await fileAs(caller, c.kind, c.target(), reason, details));
    expect(fileReportRefusal(facts), 'ts').toBe(c.expected);
    expect(db_.code, `sql: ${db_.message}`).toBe(c.expected);
  });

  /** 提交一条举报（先清空每日计数），返回 id。 */
  async function fileReport(caller: string, kind: ReportTargetKind, target: string, reason = 'misleading'): Promise<string> {
    await db.exec('delete from public.connect_daily_counts');
    const rows = await db.as<{ id: string }>(caller, 'select public.connect_file_report($1, $2, $3, $4) as id', [kind, target, reason, null]);
    return rows[0].id;
  }
  type StoredReport = Pick<CloudReport, 'publisher_id' | 'quest_id' | 'snapshot' | 'status'>;
  async function storedReport(id: string): Promise<StoredReport> {
    const rows = await db.admin<StoredReport>('select publisher_id, quest_id, snapshot, status from public.connect_reports where id = $1', [id]);
    return rows[0];
  }

  it('the snapshot keeps what the reporter could see when filing (CloudReportSnapshotByKind); hidden parts are null', async () => {
    await db.exec('delete from public.connect_reports');
    const PUB: CloudReportPublisherSnapshot = {
      display_name: 'Harbor Science Lab',
      kind: 'research_group',
      organization_url: 'https://lab.example.org',
      description: null,
    };
    const HIDDEN_PUB: CloudReportPublisherSnapshot = { display_name: null, kind: null, organization_url: null, description: null };
    const questSnapshot = (content: CloudQuestContent | null, name: string | null): CloudReportQuestSnapshot =>
      ({
        ...Object.fromEntries(REPORT_QUEST_SNAPSHOT_FIELDS.map((f) => [f, content === null ? null : content[f]])),
        publisher_display_name: name,
      }) as CloudReportQuestSnapshot;
    const listed = questSnapshot({ ...QUEST, deadline: later }, PUB.display_name);
    const [{ d: pastDeadline }] = await db.admin<{ d: string }>('select deadline::text as d from public.connect_quests where id = $1', [w.pastInvitedQuest]);
    const card = cardFromSettings(settingsForAgeBand(SETTINGS, '18_plus'), '18_plus', false);
    if (card === null) throw new Error('setup: SETTINGS gives no card');
    const KEYS: { [K in ReportTargetKind]: readonly string[] } = {
      publisher: REPORT_PUBLISHER_SNAPSHOT_FIELDS,
      quest: [...REPORT_QUEST_SNAPSHOT_FIELDS, 'publisher_display_name'],
      invitation: [...REPORT_QUEST_SNAPSHOT_FIELDS, 'publisher_display_name'],
      talent_card: REPORT_CARD_SNAPSHOT_FIELDS,
    };
    type SnapshotCase = {
      [K in ReportTargetKind]: {
        label: string;
        caller: string;
        kind: K;
        target: string;
        stored: Omit<StoredReport, 'snapshot' | 'status'> & { snapshot: CloudReportSnapshotByKind[K] };
      };
    }[ReportTargetKind];
    const cases: SnapshotCase[] = [
      { label: 'a verified publisher', caller: w.reporter, kind: 'publisher', target: w.pub, stored: { publisher_id: w.pub, quest_id: null, snapshot: PUB } },
      {
        label: 'a suspended publisher that invited the reporter: the profile is hidden',
        caller: w.reporter,
        kind: 'publisher',
        target: w.suspendedInviter,
        stored: { publisher_id: w.suspendedInviter, quest_id: null, snapshot: HIDDEN_PUB },
      },
      { label: 'a listed quest', caller: w.noSettings, kind: 'quest', target: w.q, stored: { publisher_id: w.pub, quest_id: w.q, snapshot: listed } },
      {
        label: 'a published past-deadline quest the reporter was invited to',
        caller: w.reporter,
        kind: 'quest',
        target: w.pastInvitedQuest,
        stored: { publisher_id: w.pub, quest_id: w.pastInvitedQuest, snapshot: questSnapshot({ ...QUEST, deadline: pastDeadline }, PUB.display_name) },
      },
      {
        label: 'a quest withdrawn to a draft: the content is hidden, the verified publisher named',
        caller: w.reporter,
        kind: 'quest',
        target: w.withdrawnQuest,
        stored: { publisher_id: w.pub, quest_id: w.withdrawnQuest, snapshot: questSnapshot(null, PUB.display_name) },
      },
      {
        label: 'a quest of a suspended publisher: everything is hidden',
        caller: w.reporter,
        kind: 'quest',
        target: w.suspendedInviterQuest,
        stored: { publisher_id: w.suspendedInviter, quest_id: w.suspendedInviterQuest, snapshot: questSnapshot(null, null) },
      },
      { label: 'an invitation: the quest it points to', caller: w.reporter, kind: 'invitation', target: w.inv, stored: { publisher_id: w.pub, quest_id: w.q, snapshot: listed } },
      { label: 'a card', caller: w.pub, kind: 'talent_card', target: w.cardHandle, stored: { publisher_id: null, quest_id: null, snapshot: card } },
    ];
    for (const c of cases) {
      const row = await storedReport(await fileReport(c.caller, c.kind, c.target));
      expect(Object.keys(row.snapshot ?? {}).sort(), c.label).toEqual([...KEYS[c.kind]].sort());
      expect(row, c.label).toEqual({ ...c.stored, status: 'open' });
    }
  });

  it('a report outlives the reported publisher: later edits do not reach the snapshot, deleting the account nulls publisher_id and quest_id, and it can still be handled', async () => {
    const x = await newPublisher(db, reviewer, { name: 'Short Lived Lab' });
    const q = await insertQuest(db, x, { ...QUEST, deadline: later }, 'published');
    const reporter = await db.newAccount('18_plus');
    const questReport = await fileReport(reporter, 'quest', q);
    const publisherReport = await fileReport(reporter, 'publisher', x);
    const before = [await storedReport(questReport), await storedReport(publisherReport)];
    expect(before.map((r) => r.publisher_id)).toEqual([x, x]);
    expect(before[0].snapshot).toMatchObject({ title: QUEST.title, publisher_display_name: 'Short Lived Lab' });
    expect(before[1].snapshot).toMatchObject({ display_name: 'Short Lived Lab' });
    await db.admin('update public.connect_quests set title = $2 where id = $1', [q, 'Renamed after the report']);
    await db.admin('update public.connect_publishers set description = $2 where account_id = $1', [x, 'Changed after the report.']);
    expect([await storedReport(questReport), await storedReport(publisherReport)]).toEqual(before);
    await db.admin('delete from public.accounts where id = $1', [x]);
    expect(await publisherStatusOf(db, x)).toBeNull();
    expect(await questStatusOf(db, q)).toBeNull();
    expect([await storedReport(questReport), await storedReport(publisherReport)]).toEqual(
      before.map((r) => ({ ...r, publisher_id: null, quest_id: null })),
    );
    expect(await db.refusal(reviewer, `select public.connect_handle_report($1, 'uphold', 'Confirmed.')`, [questReport])).toBeNull();
    expect(await db.refusal(reviewer, `select public.connect_handle_report($1, 'dismiss', 'Nothing more to do.')`, [publisherReport])).toBeNull();
    expect([(await storedReport(questReport)).status, (await storedReport(publisherReport)).status]).toEqual(['upheld', 'dismissed']);
  });

  it('upholding a card report locks sharing and declines pending invitations as if the student had; put back to pending: accept → sharing_locked, decline still works', async () => {
    const student = await db.newAccount('18_plus');
    expect(await saveSettings(db, student, SETTINGS, true)).toBeNull();
    const handle = await handleOf(db, student);
    // 两个发布者各发一条（同一个发布者对同一个学生同时只能有一条待回应的邀请）。
    const pendingFrom = async () => {
      const inviter = await newPublisher(db, reviewer);
      return invite(db, inviter, handle, await insertQuest(db, inviter, { ...QUEST, deadline: later }, 'published'));
    };
    const toAccept = await pendingFrom();
    const toDecline = await pendingFrom();
    const report = await fileReport(w.pub, 'talent_card', handle, 'inappropriate');
    expect(await db.refusal(reviewer, `select public.connect_handle_report($1, 'uphold', 'Not allowed on a card.')`, [report])).toBeNull();

    const [{ locked, sharing_on }] = await db.admin<{ locked: boolean; sharing_on: boolean }>(
      'select locked_by_review as locked, sharing_on from public.connect_talent_settings where account_id = $1',
      [student],
    );
    expect({ locked, sharing_on }).toEqual({ locked: true, sharing_on: false });
    expect(await cardOf(db, student)).toBeNull();
    const invitationOf = async (id: string) =>
      (await db.admin<{ status: CloudInvitationStatus; responded_at: string | null }>('select status, responded_at from public.connect_invitations where id = $1', [id]))[0];
    // connect_0004 改了这一条：以前两条都保持待回应；现在卡片消失，两条都改为已拒绝、写上 responded_at。
    for (const id of [toAccept, toDecline]) expect(await invitationOf(id)).toEqual({ status: 'declined', responded_at: expect.anything() });
    // 由表所有者改回待回应，再比对 connect_respond_invitation 自己的「已锁定」这一道关。
    await db.admin(`update public.connect_invitations set status = 'pending', responded_at = null where id = any($1::uuid[])`, [[toAccept, toDecline]]);

    const factsFor = async (id: string, action: 'accept' | 'decline'): Promise<RespondInvitationFacts> => ({
      ageBand: '18_plus',
      action,
      status: (await invitationOf(id)).status,
      publisherStatus: 'verified',
      questStatus: 'published',
      locked,
    });
    const accepted = answer(await respond(db, student, toAccept, 'accept'));
    expect(respondInvitationRefusal(await factsFor(toAccept, 'accept')), 'ts').toBe('sharing_locked');
    expect(accepted.code, `sql: ${accepted.message}`).toBe('sharing_locked');
    expect(await invitationOf(toAccept)).toEqual({ status: 'pending', responded_at: null });
    expect(respondInvitationRefusal(await factsFor(toDecline, 'decline')), 'ts').toBeNull();
    expect(await respond(db, student, toDecline, 'decline')).toBeNull();
    expect((await invitationOf(toDecline)).status).toBe('declined');
  });

  it('upheldReportCounts + suspensionDue ↔ whether an upheld report suspends the publisher (distinct reporters or incidents; dismissed ones do not count)', async () => {
    const x = await newPublisher(db, reviewer);
    const q1 = await insertQuest(db, x, { ...QUEST, deadline: later }, 'published');
    const q2 = await insertQuest(db, x, { ...QUEST, deadline: later }, 'published');
    // 学生 A 收到 q1 的邀请：他对「邀请」和「q1」的两条举报是同一件事。
    const a = await db.newAccount('18_plus');
    expect(await saveSettings(db, a, SETTINGS, true)).toBeNull();
    const invA = await invite(db, x, await handleOf(db, a), q1);
    const b = await db.newAccount('18_plus');
    const c = await db.newAccount('18_plus');
    type Step = { reporter: string; kind: ReportTargetKind; target: string; quest: string | null; decision: 'uphold' | 'dismiss' } | 'reinstate';
    const steps: Step[] = [
      { reporter: a, kind: 'invitation', target: invA, quest: q1, decision: 'uphold' },
      { reporter: a, kind: 'quest', target: q1, quest: q1, decision: 'uphold' },
      { reporter: a, kind: 'publisher', target: x, quest: null, decision: 'dismiss' },
      { reporter: b, kind: 'quest', target: q1, quest: q1, decision: 'uphold' },
      'reinstate',
      { reporter: c, kind: 'quest', target: q2, quest: q2, decision: 'uphold' },
    ];
    // 全部举报先在发布者已核实、任务在列表里的时候提交（停用之后，没被邀请过的人就看不到它了），再按顺序处理。
    const reports = new Map<Step, string>();
    for (const step of steps) {
      if (step === 'reinstate') continue;
      reports.set(step, await fileReport(step.reporter, step.kind, step.target));
    }
    const upheld: Pick<CloudReport, 'reporter_id' | 'target_id' | 'quest_id' | 'status'>[] = [];
    const outcomes: boolean[] = [];
    for (const step of steps) {
      if (step === 'reinstate') {
        await db.as(reviewer, `select public.connect_review_publisher($1, 'reinstate', null, 'Appeal accepted.', null)`, [x]);
        await db.as(reviewer, `select public.connect_review_publisher($1, 'verify', null, null, $2::timestamptz)`, [x, await seenUpdatedAt(db, x)]);
        expect(await publisherStatusOf(db, x)).toBe('verified');
        continue;
      }
      const before = await publisherStatusOf(db, x);
      await db.as(reviewer, 'select public.connect_handle_report($1, $2, $3)', [reports.get(step), step.decision, 'Reviewed.']);
      const after = await publisherStatusOf(db, x);
      if (step.decision === 'uphold') upheld.push({ reporter_id: step.reporter, target_id: step.target, quest_id: step.quest, status: 'upheld' });
      const counts = upheldReportCounts(upheld);
      const suspendedNow = before !== 'suspended' && after === 'suspended';
      const label = `${step.decision} ${step.kind} report, counts ${JSON.stringify(counts)}, publisher was ${before}`;
      expect(suspendedNow, label).toBe(step.decision === 'uphold' && before !== 'suspended' && suspensionDue(counts));
      outcomes.push(suspendedNow);
    }
    // A 对同一件事的两条举报不停用；B 举报同一件事（第二个举报人）才停用；恢复后 C 举报另一件事又停用。
    expect(outcomes).toEqual([false, false, false, true, true]);
    const logs = await db.admin<{ n: number }>(
      `select count(*)::int as n from public.connect_review_log where action = 'auto_suspend_publisher' and target_id = $1`,
      [x],
    );
    expect(logs[0].n).toBe(2);
  }, TIMEOUT);
});

// ───────────────────────────── 行类型与表的列 ─────────────────────────────

/** 行类型每一列能不能为 null，写成 information_schema 的 is_nullable：多一列、少一列、可空写错都编译失败。 */
type Nullability<T> = { [K in keyof T]-?: null extends T[K] ? 'YES' : 'NO' };

const QUEST_CONTENT_NULLABILITY = {
  title: 'YES',
  goal: 'YES',
  category: 'YES',
  eligibility: 'YES',
  format: 'YES',
  location: 'YES',
  schedule: 'YES',
  start_date: 'YES',
  end_date: 'YES',
  hours_per_week: 'YES',
  compensation: 'YES',
  pay_usd: 'YES',
  no_fee: 'NO',
  no_upfront_payment: 'NO',
  deadline: 'YES',
  source_url: 'YES',
} satisfies Nullability<CloudQuestContent>;

const TALENT_SETTINGS_NULLABILITY = {
  sharing_on: 'NO',
  share_skills: 'NO',
  skills: 'NO',
  share_interests: 'NO',
  interests: 'NO',
  share_evidence: 'NO',
  evidence: 'NO',
  share_note: 'NO',
  collaboration_note: 'YES',
} satisfies Nullability<CloudTalentSettings>;

const ROW_TYPES: Record<string, Record<string, 'YES' | 'NO'>> = {
  connect_publishers: {
    account_id: 'NO',
    display_name: 'NO',
    kind: 'NO',
    organization_url: 'YES',
    description: 'YES',
    status: 'NO',
    status_reason: 'YES',
    verified_at: 'YES',
    suspended_at: 'YES',
    created_at: 'NO',
    updated_at: 'NO',
  } satisfies Nullability<CloudPublisher>,
  connect_quests: {
    ...QUEST_CONTENT_NULLABILITY,
    id: 'NO',
    publisher_id: 'NO',
    status: 'NO',
    created_at: 'NO',
    updated_at: 'NO',
    submitted_at: 'YES',
    first_submitted_at: 'YES',
    reviewed_at: 'YES',
    published_at: 'YES',
    review_reason: 'YES',
  } satisfies Nullability<CloudQuest>,
  connect_talent_settings: {
    ...TALENT_SETTINGS_NULLABILITY,
    account_id: 'NO',
    share_handle: 'NO',
    locked_by_review: 'NO',
    updated_at: 'NO',
  } satisfies Nullability<CloudTalentSettingsRow>,
  connect_talent_cards: {
    share_handle: 'NO',
    skills: 'YES',
    interests: 'YES',
    evidence: 'YES',
    collaboration_note: 'YES',
    updated_on: 'NO',
  } satisfies Nullability<CloudTalentCard>,
  connect_invitations: {
    id: 'NO',
    publisher_id: 'NO',
    share_handle: 'NO',
    quest_id: 'NO',
    status: 'NO',
    sent_at: 'NO',
    responded_at: 'YES',
  } satisfies Nullability<CloudInvitation>,
  connect_reports: {
    id: 'NO',
    reporter_id: 'YES',
    target_kind: 'NO',
    target_id: 'NO',
    publisher_id: 'YES',
    quest_id: 'YES',
    share_handle: 'YES',
    reason: 'NO',
    details: 'YES',
    snapshot: 'YES',
    status: 'NO',
    created_at: 'NO',
    handled_at: 'YES',
  } satisfies Nullability<CloudReport>,
};

describe('row types (CloudPublisher, CloudQuest, …) ↔ table columns and their nullability', () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
  }, TIMEOUT);
  afterAll(() => db.close());

  it.each(Object.entries(ROW_TYPES))('%s', async (table, expected) => {
    const rows = await db.admin<{ column_name: string; is_nullable: 'YES' | 'NO' }>(
      `select column_name, is_nullable from information_schema.columns where table_schema = 'public' and table_name = $1`,
      [table],
    );
    expect(Object.fromEntries(rows.map((r) => [r.column_name, r.is_nullable]))).toEqual(expected);
  });
});

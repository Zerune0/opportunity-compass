/**
 * 真实 Connect（C5）的读写：只是 Supabase 上的薄包装，规则在 ./rules（纯函数）和 supabase/migrations/connect_*.sql
 * （数据库再检查一遍）。这是 lib/connect/cloud/ 里唯一碰 Supabase 的文件（同 lib/organizer-cloud/client.ts 的做法）。
 *
 * - 每个函数的第一个参数是 Supabase 客户端（页面传进来；这里从不新建）。类型只要求用到的三样（auth、rpc、from），
 *   测试可以传假的。
 * - 返回 { ok: true, value } 或 { ok: false, code }：code 是数据库的代码（`connect:<code>`，见 CONNECT_ERROR_CODES）、
 *   'error'（网络、权限、约束等其他错误）或 'bad_response'（返回的数据形状不对，不交给页面）。从不抛异常。
 * - 写入只有两种：数据库函数（rpc，每个参数都传，没用到的传 null：这些函数没有默认值，少一个参数就找不到函数）；
 *   自己的任务草稿（connect_quests 的 insert / update，只写 16 个内容列）。其余都是读，列一律写明（connect_reports
 *   不能 select *）。
 * - 本机能判断的问题不发请求：id 不是 uuid（not_found；邀请的任务 / 句柄按数据库的代码 quest_required / nothing_shared）、
 *   发布者资料不合法（publisherProfileProblems → invalid_input）、草稿里存不进去的值（太长、超出范围、不是 https、
 *   日期不对 → invalid_input）、分享设置的形状或像联系方式的说明（validateTalentSettings）、举报的理由 / 说明 / 种类、
 *   审核的决定不认识（bad_transition）、审核的原因没选或不该带（reason_required / invalid_input，connect_0004）、
 *   要写的说明没写或太长、要带的「看到的那一版」不是时间戳（stale）。
 *   标签是否在词表里交给数据库判断（数据库的词表是准的，打包的那份可能落后）。
 * - 读回来的每一行先检查（uuid、枚举、数据库自己写的时间戳、类型……），交给页面的对象是按字段重新组装的，不带多余的列。
 *   用户写得进去的列（文字、网址、日期）只查类型：数据库存得下的，客户端都收（否则一行就能让整个列表读不了）；
 *   原因（status_reason / review_reason，connect_0004）是字符串但不在列表里时交给页面 UNKNOWN_REASON（以后数据库
 *   加了一项，这一版照样读得出这一行），不是字符串也不是 null 时这一行读不了。
 *   网址要不要做成链接由页面决定（app/connect/cloud/safe-link.ts）。时间戳原样保留收到的字符串（审核时要原样传回，
 *   JS 的 Date 只到毫秒）。发布者和学生读的列表：任何一行不对整个调用就是 bad_response；审核人的列表：不对的行只数
 *   （ReviewRows.unreadable），队列照样能用。
 * - 列表都分页读（.range，一页 CONNECT_PAGING.pageSize 行，直到一页不满；最多 cap 行，多了 capped 为 true）：PostgREST
 *   每次最多给 max_rows 行，多的不报错、直接不给。.in() 的 id 分组发（CONNECT_IN_CHUNK）。
 * - 不把别人的账号 id 交给页面的地方：发布者能读到的东西里本来就没有学生的账号 id（只有 share_handle）。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { ACCOUNT_ROLES, type PublisherKind, type StudentSkill } from '../../types';
import { EVIDENCE_KINDS, OPPORTUNITY_CATEGORIES, SKILL_LEVELS, isStrictISODate } from '../../validation';
import {
  CLOUD_EVIDENCE_STATUSES,
  CLOUD_INVITATION_STATUSES,
  CLOUD_PUBLISHER_KINDS,
  CLOUD_QUEST_CONTENT_FIELDS,
  CLOUD_QUEST_FORMATS,
  CONNECT_MAX,
  CONNECT_PUBLISHER_REASONS,
  INVITATION_RESPONSES,
  PUBLISHER_DECISIONS,
  PUBLISHER_DECISIONS_WITH_REASON,
  PUBLISHER_REASONS,
  PUBLISHER_STATUSES,
  QUEST_DECISIONS_WITH_REASON,
  QUEST_REASONS,
  QUEST_STATUSES,
  UNKNOWN_REASON,
  reviewerQuestReasonsFor,
  REPORT_QUEST_SNAPSHOT_FIELDS,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_KINDS,
  REVIEW_LOG_ACTIONS,
  REVIEW_LOG_TARGET_KINDS,
  connectErrorCode,
  fileReportRefusal,
  publisherProfileProblems,
  questProblems,
  validateTalentSettings,
  type CloudInvitation,
  type CloudMyInvitation,
  type CloudPublishedQuest,
  type CloudPublisher,
  type CloudQuest,
  type CloudQuestContent,
  type CloudQuestProblemCode,
  type CloudReport,
  type CloudReportCardSnapshot,
  type CloudReportPublisherSnapshot,
  type CloudReportQuestSnapshot,
  type CloudTalentCard,
  type CloudTalentEvidence,
  type CloudTalentSettings,
  type CloudTalentSettingsRow,
  type ConnectErrorCode,
  type InvitationResponse,
  type PublisherDecision,
  type PublisherStatus,
  type QuestReviewDecision,
  type ReportReason,
  type ReportTargetKind,
  type ReviewLogAction,
  type ReviewLogTargetKind,
  type ReviewerPublisherReason,
  type ReviewerQuestReason,
  type UnknownReason,
} from './rules';

// ───────────────────────────── 类型（页面按这些名字写） ─────────────────────────────

/** 这里用到的 Supabase 客户端的部分（真的客户端满足它；测试传一个假的）。 */
export type ConnectSupabase = Pick<SupabaseClient, 'auth' | 'rpc' | 'from'>;

export type ConnectClientError = ConnectErrorCode | 'error' | 'bad_response';
export type ConnectResult<T> = { ok: true; value: T } | { ok: false; code: ConnectClientError };

export type PublisherRow = CloudPublisher;
export type QuestRow = CloudQuest;
export type TalentCardRow = CloudTalentCard;
export type TalentSettingsRow = CloudTalentSettingsRow;
export type PublishedQuestRow = CloudPublishedQuest;
export type MyInvitationRow = CloudMyInvitation;
/** 发布者自己发出的一条邀请（publisher_id 就是调用者自己，不再重复）。 */
export type SentInvitationRow = Omit<CloudInvitation, 'publisher_id'>;

export interface ConnectAccount {
  ageBand: '13_17' | '18_plus';
  /** 账号的角色（都在 ACCOUNT_ROLES 里）。审核人身份不要看这里，看 ConnectIdentity.reviewer。 */
  roles: string[];
}

export type ConnectIdentity =
  | { signedIn: false }
  /** 登录了，但还没有账号（没有同意条款、没有年龄段）：Connect 里什么都读不到。 */
  | { signedIn: true; accountId: string; account: null }
  | {
      signedIn: true;
      accountId: string;
      account: ConnectAccount;
      /** 自己的发布者资料（任何状态）；不是发布者时为 null。 */
      publisher: PublisherRow | null;
      /** connect_is_reviewer()：有 reviewer 角色、成年、没有发布者身份。 */
      reviewer: boolean;
      /** connect_is_active_publisher()：已核实而且成年的发布者（才能看学生卡片）。 */
      activePublisher: boolean;
    };

/** 每天的上限或今天（UTC）已经用掉的次数。 */
export interface ConnectDailyNumbers {
  questSubmissions: number;
  invitations: number;
  reports: number;
}

/** 注册 / 修改发布者资料。网址和简介可以不填（null 或空白，数据库存 null）。 */
export interface PublisherProfileInput {
  displayName: string;
  kind: PublisherKind;
  organizationUrl: string | null;
  description: string | null;
}

/** 学生屏蔽的一个发布者。名称只在发布者现在是已核实时读得到，否则为 null（页面说「你屏蔽的一个发布者」）。 */
export interface BlockRow {
  publisher_id: string;
  publisher_name: string | null;
  created_at: string;
}

export interface FileReportInput {
  targetKind: ReportTargetKind;
  /** publisher → 发布者的账号 id；quest → 任务 id；invitation → 邀请 id；talent_card → share_handle。 */
  targetId: string;
  reason: ReportReason;
  details: string | null;
}

/** 举报人看到的自己的一条举报：状态只有「未处理」/「已处理」（不说维持还是驳回）。 */
export interface OwnReportRow {
  id: string;
  target_kind: ReportTargetKind;
  reason: ReportReason;
  status: 'open' | 'closed';
  created_at: string;
}

export interface ReviewPublisherInput {
  accountId: string;
  decision: PublisherDecision;
  /** unverify / suspend：必选（CONNECT_PUBLISHER_REASONS.reviewer 里的一项）；verify / reinstate：null。 */
  reason: ReviewerPublisherReason | null;
  /** 说明（只有审核人读得到）：reinstate 必须写（第二轮），其余可选。 */
  note: string | null;
  /** 审核人看到的那一版的 updated_at，原样（只有 verify 用；其他决定传 null 也行，客户端一律发 null）。 */
  seenUpdatedAt: string | null;
}

/** 审核人看到的任务和它的发布者（发布者那一行读不到时为 null）。 */
export interface ReviewQuestRow extends QuestRow {
  publisher: { display_name: string; kind: PublisherKind; status: PublisherStatus } | null;
}

export interface ReviewQuestInput {
  questId: string;
  decision: QuestReviewDecision;
  /** reject / remove：必选（reviewerQuestReasonsFor(decision) 里的一项；deadline_passed 只有 reject 能选）；approve：null。 */
  reason: ReviewerQuestReason | null;
  /** 可选的说明（只有审核人读得到）。 */
  note: string | null;
  /** 审核人看到的那一版的 submitted_at，原样（approve / reject 用；remove 时客户端一律发 null）。 */
  seenSubmittedAt: string | null;
}

/** 审核人读到的一条举报（不含 snapshot：要用 fetchReportSnapshot）。 */
export type ReviewReportRow = Omit<CloudReport, 'snapshot'>;

/** 举报时存下的内容，按形状分开（quest 也用于 invitation 举报）。 */
export type ReportSnapshotValue =
  | { shape: 'publisher'; snapshot: CloudReportPublisherSnapshot }
  | { shape: 'quest'; snapshot: CloudReportQuestSnapshot }
  | { shape: 'talent_card'; snapshot: CloudReportCardSnapshot };

export interface HandleReportInput {
  reportId: string;
  decision: 'uphold' | 'dismiss';
  note: string;
}

export interface ReviewLogQuery {
  targetKind?: ReviewLogTargetKind | null;
  /** 对象的 id（发布者账号 id、任务 id、举报 id、share_handle）。 */
  targetId?: string | null;
  /** 最多几条（1–1000），新的在前。 */
  limit: number;
}

export interface ReviewLogRow {
  id: number;
  /** 做决定的审核人；数据库自动做的（账号改成 13–17 岁时的停用）为 null。 */
  reviewer_id: string | null;
  action: ReviewLogAction;
  target_kind: ReviewLogTargetKind;
  target_id: string;
  note: string | null;
  created_at: string;
}

export interface LockedHandle {
  shareHandle: string;
  lockedAt: string;
}

/**
 * 分页：列表一页一页地读（.range），直到一页不满。pageSize 必须不大于服务器的 max_rows（Supabase 默认 1000），
 * 否则服务器截短的一页会被当成最后一页。cap：一个列表最多读这么多行，再多的不读（结果里 capped 为 true，页面说一句）。
 * 测试可以传小的值（只有发布者、审核人的列表函数收这个参数；学生用的函数用默认值，结果的形状不变）。
 */
export interface ConnectPaging {
  pageSize: number;
  cap: number;
}

export const CONNECT_PAGING: Readonly<ConnectPaging> = { pageSize: 500, cap: 5000 };

/** .in() 一次最多带这么多个 id（id 写在网址里，太多会超过网关的长度限制）。 */
export const CONNECT_IN_CHUNK = 100;

/** 发布者页面的列表：读到的行，和「到了上限、后面可能还有」。 */
export interface ConnectRows<T> {
  rows: T[];
  capped: boolean;
}

/**
 * 审核人的列表：另有读不懂的行数（这些行不交给页面）。一行读不懂不让整个队列读不了（数据库存得下、客户端却不认的值，
 * 任何账号都能写进去）；页面说「有 N 条读不了」。
 */
export interface ReviewRows<T> extends ConnectRows<T> {
  unreadable: number;
}

// ───────────────────────────── 小工具 ─────────────────────────────

type Failure = { ok: false; code: ConnectClientError };
type Raw = { ok: true; data: unknown } | Failure;

const fail = (code: ConnectClientError): Failure => ({ ok: false, code });
const done = <T>(value: T): ConnectResult<T> => ({ ok: true, value });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * timestamptz 经 PostgREST 的写法（2026-12-07T10:34:22.123456+00:00），也认 Z 结尾和空格分隔。这些时间戳都由数据库自己写
 * （now()，列不能由用户写），所以可以查得严：审核时要原样传回。
 */
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
/** 词表里的写法（connect_tag_vocabulary 的 CHECK）：存下来的标签都是这样。 */
const TAG_RE = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
/**
 * 读回来的 date 列：只查是文字。数据库没有年份的上下限（10000-01-01、公元前的「0044-03-15 BC」都存得下），PostgREST 照样
 * 写成文字；客户端查得比数据库严，一行就会让整个列表读不了。页面只显示这段文字（比较截止日期时按文字比较）。
 */
const isDateText = (v: unknown): v is string => typeof v === 'string';
/**
 * 读回来的网址列：只查是文字。数据库的 `~ '^https://\S+$'` 和 JS 的 \S 不一样（U+00A0、U+FEFF 对 Postgres 不是空白），
 * 查得比数据库严会让一行（任何账号都能写）挡住整个列表。要不要做成链接由页面决定（app/connect/cloud/safe-link.ts）。
 */
const isUrlText = (v: unknown): v is string => typeof v === 'string';
const isTimestamp = (v: unknown): v is string => typeof v === 'string' && TIMESTAMP_RE.test(v) && isStrictISODate(v.slice(0, 10));
const isTag = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && TAG_RE.test(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNullish = (v: unknown): v is null | undefined => v === null || v === undefined;
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === 'string' && (values as readonly string[]).includes(v);
const orNull =
  <T>(test: (v: unknown) => v is T) =>
  (v: unknown): v is T | null =>
    v === null || test(v);

const isPublisherKind = oneOf(CLOUD_PUBLISHER_KINDS);
const isPublisherStatus = oneOf(PUBLISHER_STATUSES);
const isQuestStatus = oneOf(QUEST_STATUSES);
const isCategory = oneOf(OPPORTUNITY_CATEGORIES);
const isFormat = oneOf(CLOUD_QUEST_FORMATS);
const isReportKind = oneOf(REPORT_TARGET_KINDS);
const isReason = oneOf(REPORT_REASONS);

/** Postgres btrim：只去首尾空格。 */
const btrim = (s: string): string => s.replace(/^ +| +$/g, '');
const charLength = (s: string): number => Array.from(s).length;

/** 数据库的错误 → 代码（不是 connect:<code> 的一律 'error'）。 */
function codeOf(error: { message?: unknown } | null | undefined): ConnectClientError {
  const code = connectErrorCode(error?.message);
  return code === 'unknown' ? 'error' : code;
}

type Answer = { data: unknown; error: { message?: unknown } | null };

/** 执行一次请求：报错 → 代码；抛异常（网络）→ 'error'。 */
async function run(query: () => PromiseLike<Answer>): Promise<Raw> {
  try {
    const { data, error } = await query();
    if (error) return fail(codeOf(error));
    return { ok: true, data };
  } catch {
    return fail('error');
  }
}

const rpc = (sb: ConnectSupabase, fn: string, args: Record<string, unknown>): Promise<Raw> => run(() => sb.rpc(fn, args));

async function rpcVoid(sb: ConnectSupabase, fn: string, args: Record<string, unknown>): Promise<ConnectResult<null>> {
  const r = await rpc(sb, fn, args);
  return r.ok ? done(null) : r;
}

async function rpcId(sb: ConnectSupabase, fn: string, args: Record<string, unknown>): Promise<ConnectResult<string>> {
  const r = await rpc(sb, fn, args);
  if (!r.ok) return r;
  return isUuid(r.data) ? done(r.data) : fail('bad_response');
}

/** 一组行逐个检查；任何一行不对 → null。没有数据（null）按空列表。 */
function parseAll<T>(data: unknown, parse: (row: unknown) => T | null): T[] | null {
  const rows = data ?? [];
  if (!Array.isArray(rows)) return null;
  const out: T[] = [];
  for (const row of rows) {
    const v = parse(row);
    if (v === null) return null;
    out.push(v);
  }
  return out;
}

/** 一组行逐个检查；不对的行不要，只数有几行。 */
function parseEach<T>(rows: readonly unknown[], parse: (row: unknown) => T | null): { rows: T[]; unreadable: number } {
  const out: T[] = [];
  let unreadable = 0;
  for (const row of rows) {
    const v = parse(row);
    if (v === null) unreadable += 1;
    else out.push(v);
  }
  return { rows: out, unreadable };
}

/** 读一页（from、to 都包括在内，同 PostgREST 的 .range）。 */
type PageQuery = (from: number, to: number) => PromiseLike<Answer>;

function pagingOf(p: Partial<ConnectPaging> | undefined): ConnectPaging {
  const whole = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : fallback);
  return { pageSize: whole(p?.pageSize, CONNECT_PAGING.pageSize), cap: whole(p?.cap, CONNECT_PAGING.cap) };
}

/**
 * 一行的「键」由哪几列组成：查询排序的最后那个不重复的列（或几列合起来不重复）。翻页时用它认出同一行（审核 R2-2）。
 */
type RowKey = readonly [string, ...string[]];

/** 收到的一行的键；不是对象、或者键的列不是字符串 / 数字 → null（这一行不去重，照常交给检查）。 */
function keyOf(row: unknown, key: RowKey): string | null {
  if (!isRecord(row)) return null;
  const parts: string[] = [];
  for (const column of key) {
    const v = row[column];
    if (typeof v !== 'string' && typeof v !== 'number') return null;
    parts.push(`${typeof v}:${v}`);
  }
  return parts.join('|');
}

type PagesRead = { ok: true; rows: unknown[]; capped: boolean; duplicate: boolean };

/** 去重时被后读到的那一份替掉的位置。 */
const DROPPED = Symbol('dropped');

/**
 * 从头一页一页地读一遍，直到一页不满（或者读到 cap + 1 行：多出来的那一行只用来知道后面还有，不交出去）。
 * 翻页靠位置（.range），两页之间别人改了、加了行，行会挪位置：同一行在两页里各出现一次。同一个键只留一行，
 * 留后读到的那一份、放在后读到的位置（它更新）；duplicate 说这一遍里见过这种事。下一页从读到的行数（不是去重后的）接着读。
 */
async function readPagesOnce(query: PageQuery, paging: ConnectPaging, key: RowKey): Promise<PagesRead | Failure> {
  const want = paging.cap + 1;
  const kept: unknown[] = [];
  const at = new Map<string, number>();
  let read = 0;
  let duplicate = false;
  while (read < want) {
    const from = read;
    const size = Math.min(paging.pageSize, want - from);
    const r = await run(() => query(from, from + size - 1));
    if (!r.ok) return r;
    const page = r.data ?? [];
    if (!Array.isArray(page) || page.length > size) return fail('bad_response');
    read += page.length;
    for (const row of page) {
      const k = keyOf(row, key);
      if (k !== null) {
        const earlier = at.get(k);
        if (earlier !== undefined) {
          kept[earlier] = DROPPED;
          duplicate = true;
        }
        at.set(k, kept.length);
      }
      kept.push(row);
    }
    if (page.length < size) break;
  }
  const rows = kept.filter((row) => row !== DROPPED);
  return { ok: true, rows: rows.slice(0, paging.cap), capped: read > paging.cap, duplicate };
}

/**
 * 分页读一个列表。一页比要的多、或者不是数组 → bad_response。查询必须有确定的顺序，最后按 key 那（几）列排序，
 * 否则翻页会漏行或重复。
 * 读的时候见过同一行两次（审核 R2-2）：说明两页之间有行挪了位置，挪的地方可能还漏了别的行。从头再读一遍（最多再读这一次，
 * 读到的照样去重），交出第二遍的结果；页面不另说什么。
 * 已知没法这样发现的：两页之间有一行离开了列表（比如别的审核人处理了一条举报），后面的一行挪到前一页、这一遍没读到；
 * 没有重复可见。下次读列表时它就在。
 */
async function readPages(query: PageQuery, paging: ConnectPaging, key: RowKey): Promise<{ ok: true; rows: unknown[]; capped: boolean } | Failure> {
  const first = await readPagesOnce(query, paging, key);
  if (!first.ok) return first;
  const result = first.duplicate ? await readPagesOnce(query, paging, key) : first;
  if (!result.ok) return result;
  return { ok: true, rows: result.rows, capped: result.capped };
}

/** 分页读、逐行检查，任何一行不对 → bad_response（发布者自己的数据、学生读的数据）。 */
async function strictRows<T>(
  query: PageQuery,
  key: RowKey,
  parse: (row: unknown) => T | null,
  paging: ConnectPaging,
): Promise<ConnectResult<ConnectRows<T>>> {
  const r = await readPages(query, paging, key);
  if (!r.ok) return r;
  const rows = parseAll(r.rows, parse);
  return rows === null ? fail('bad_response') : done({ rows, capped: r.capped });
}

/** 分页读、逐行检查，不对的行不要、只数（审核人的队列）。 */
async function tolerantRows<T>(
  query: PageQuery,
  key: RowKey,
  parse: (row: unknown) => T | null,
  paging: ConnectPaging,
): Promise<ConnectResult<ReviewRows<T>>> {
  const r = await readPages(query, paging, key);
  if (!r.ok) return r;
  return done({ ...parseEach(r.rows, parse), capped: r.capped });
}

/** 学生用的函数：分页读（默认的大小和上限），结果的形状不变（只有行）。 */
async function allRows<T>(query: PageQuery, key: RowKey, parse: (row: unknown) => T | null): Promise<ConnectResult<T[]>> {
  const r = await strictRows(query, key, parse, CONNECT_PAGING);
  return r.ok ? done(r.value.rows) : r;
}

/** ids 分成一组一组（.in() 的网址不会太长）。 */
function chunks<T>(items: readonly T[], size = CONNECT_IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 登录的用户 id（getSession 只读本机保存的会话，没登录时不发请求）；没登录为 null。 */
async function sessionUser(sb: ConnectSupabase): Promise<{ ok: true; uid: string | null } | Failure> {
  try {
    const { data, error } = await sb.auth.getSession();
    if (error) return fail('error');
    const session: unknown = data?.session ?? null;
    if (session === null) return { ok: true, uid: null };
    const uid = isRecord(session) && isRecord(session.user) ? session.user.id : undefined;
    return isUuid(uid) ? { ok: true, uid } : fail('bad_response');
  } catch {
    return fail('error');
  }
}

/** 审核说明：要写却没写（null 或只有空格）→ note_required；不是字符串、或去掉首尾空格后超过 1000 个字符 → invalid_input。 */
function noteRefusal(note: unknown, required: boolean): ConnectErrorCode | null {
  if (required && !(typeof note === 'string' && btrim(note) !== '')) return 'note_required';
  if (!isNullish(note) && !(typeof note === 'string' && charLength(btrim(note)) <= CONNECT_MAX.review_note)) return 'invalid_input';
  return null;
}

// ───────────────────────────── 行的检查 ─────────────────────────────

/**
 * 读回来的原因列（connect_0004）：null 照旧；认识的取值原样；别的文字（以后数据库加的一项）→ UNKNOWN_REASON，
 * 这一行照样读得出来；不是文字（也不是 null）→ undefined（这一行读不懂）。
 */
function reasonOf<T extends string>(values: readonly T[], v: unknown): T | UnknownReason | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  return (values as readonly string[]).includes(v) ? (v as T) : UNKNOWN_REASON;
}

const PUBLISHER_COLUMNS =
  'account_id, display_name, kind, organization_url, description, status, status_reason, verified_at, suspended_at, created_at, updated_at';

function parsePublisher(r: unknown): PublisherRow | null {
  if (!isRecord(r)) return null;
  const statusReason = reasonOf(PUBLISHER_REASONS, r.status_reason);
  if (
    !isUuid(r.account_id) ||
    !isText(r.display_name) ||
    !isPublisherKind(r.kind) ||
    !orNull(isUrlText)(r.organization_url) ||
    !orNull(isText)(r.description) ||
    !isPublisherStatus(r.status) ||
    statusReason === undefined ||
    !orNull(isTimestamp)(r.verified_at) ||
    !orNull(isTimestamp)(r.suspended_at) ||
    !isTimestamp(r.created_at) ||
    !isTimestamp(r.updated_at)
  ) {
    return null;
  }
  return {
    account_id: r.account_id,
    display_name: r.display_name,
    kind: r.kind,
    organization_url: r.organization_url,
    description: r.description,
    status: r.status,
    status_reason: statusReason,
    verified_at: r.verified_at,
    suspended_at: r.suspended_at,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

const QUEST_COLUMNS =
  'id, publisher_id, status, title, goal, category, eligibility, format, location, schedule, start_date, end_date, ' +
  'hours_per_week, compensation, pay_usd, no_fee, no_upfront_payment, deadline, source_url, ' +
  'created_at, updated_at, submitted_at, first_submitted_at, reviewed_at, published_at, review_reason';

const QUEST_TEXT_FIELDS = ['title', 'goal', 'eligibility', 'location', 'schedule', 'compensation'] as const;

function parseQuest(r: unknown): QuestRow | null {
  if (!isRecord(r)) return null;
  const reviewReason = reasonOf(QUEST_REASONS, r.review_reason);
  if (
    reviewReason === undefined ||
    !isUuid(r.id) ||
    !isUuid(r.publisher_id) ||
    !isQuestStatus(r.status) ||
    !QUEST_TEXT_FIELDS.every((f) => orNull(isText)(r[f])) ||
    !orNull(isCategory)(r.category) ||
    !orNull(isFormat)(r.format) ||
    !orNull(isDateText)(r.start_date) ||
    !orNull(isDateText)(r.end_date) ||
    !orNull(isNumber)(r.hours_per_week) ||
    !orNull(isNumber)(r.pay_usd) ||
    !isBool(r.no_fee) ||
    !isBool(r.no_upfront_payment) ||
    !orNull(isDateText)(r.deadline) ||
    !orNull(isUrlText)(r.source_url) ||
    !isTimestamp(r.created_at) ||
    !isTimestamp(r.updated_at) ||
    !orNull(isTimestamp)(r.submitted_at) ||
    !orNull(isTimestamp)(r.first_submitted_at) ||
    !orNull(isTimestamp)(r.reviewed_at) ||
    !orNull(isTimestamp)(r.published_at)
  ) {
    return null;
  }
  return {
    id: r.id,
    publisher_id: r.publisher_id,
    status: r.status,
    title: r.title as string | null,
    goal: r.goal as string | null,
    category: r.category,
    eligibility: r.eligibility as string | null,
    format: r.format,
    location: r.location as string | null,
    schedule: r.schedule as string | null,
    start_date: r.start_date,
    end_date: r.end_date,
    hours_per_week: r.hours_per_week,
    compensation: r.compensation as string | null,
    pay_usd: r.pay_usd,
    no_fee: r.no_fee,
    no_upfront_payment: r.no_upfront_payment,
    deadline: r.deadline,
    source_url: r.source_url,
    created_at: r.created_at,
    updated_at: r.updated_at,
    submitted_at: r.submitted_at,
    first_submitted_at: r.first_submitted_at,
    reviewed_at: r.reviewed_at,
    published_at: r.published_at,
    review_reason: reviewReason,
  };
}

function parseSkills(v: unknown): StudentSkill[] | null {
  if (!Array.isArray(v)) return null;
  const out: StudentSkill[] = [];
  for (const s of v) {
    if (!isRecord(s) || !isTag(s.name) || !oneOf(SKILL_LEVELS)(s.level)) return null;
    out.push({ name: s.name, level: s.level });
  }
  return out;
}

function parseTags(v: unknown): string[] | null {
  return Array.isArray(v) && v.every(isTag) ? [...(v as string[])] : null;
}

function parseEvidence(v: unknown): CloudTalentEvidence[] | null {
  if (!Array.isArray(v)) return null;
  const out: CloudTalentEvidence[] = [];
  for (const e of v) {
    if (!isRecord(e) || !oneOf(EVIDENCE_KINDS)(e.kind) || !oneOf(CLOUD_EVIDENCE_STATUSES)(e.status)) return null;
    const skills = parseTags(e.skills);
    if (skills === null) return null;
    out.push({ kind: e.kind, status: e.status, skills });
  }
  return out;
}

const CARD_COLUMNS = 'share_handle, skills, interests, evidence, collaboration_note, updated_on';

function parseCard(r: unknown): TalentCardRow | null {
  if (!isRecord(r) || !isUuid(r.share_handle) || !orNull(isText)(r.collaboration_note) || !isDateText(r.updated_on)) return null;
  const skills = r.skills === null ? null : parseSkills(r.skills);
  const interests = r.interests === null ? null : parseTags(r.interests);
  const evidence = r.evidence === null ? null : parseEvidence(r.evidence);
  if ((r.skills !== null && skills === null) || (r.interests !== null && interests === null) || (r.evidence !== null && evidence === null)) {
    return null;
  }
  return { share_handle: r.share_handle, skills, interests, evidence, collaboration_note: r.collaboration_note, updated_on: r.updated_on };
}

const SETTINGS_COLUMNS =
  'account_id, share_handle, sharing_on, share_skills, skills, share_interests, interests, share_evidence, evidence, ' +
  'share_note, collaboration_note, locked_by_review, updated_at';

function parseSettings(r: unknown): TalentSettingsRow | null {
  if (
    !isRecord(r) ||
    !isUuid(r.account_id) ||
    !isUuid(r.share_handle) ||
    !isBool(r.sharing_on) ||
    !isBool(r.share_skills) ||
    !isBool(r.share_interests) ||
    !isBool(r.share_evidence) ||
    !isBool(r.share_note) ||
    !orNull(isText)(r.collaboration_note) ||
    !isBool(r.locked_by_review) ||
    !isTimestamp(r.updated_at)
  ) {
    return null;
  }
  const skills = parseSkills(r.skills);
  const interests = parseTags(r.interests);
  const evidence = parseEvidence(r.evidence);
  if (skills === null || interests === null || evidence === null) return null;
  return {
    account_id: r.account_id,
    share_handle: r.share_handle,
    sharing_on: r.sharing_on,
    share_skills: r.share_skills,
    skills,
    share_interests: r.share_interests,
    interests,
    share_evidence: r.share_evidence,
    evidence,
    share_note: r.share_note,
    collaboration_note: r.collaboration_note,
    locked_by_review: r.locked_by_review,
    updated_at: r.updated_at,
  };
}

function parsePublishedQuest(r: unknown): PublishedQuestRow | null {
  if (
    !isRecord(r) ||
    !isUuid(r.id) ||
    !isText(r.title) ||
    !isText(r.goal) ||
    !isCategory(r.category) ||
    !isText(r.eligibility) ||
    !isFormat(r.format) ||
    !orNull(isText)(r.location) ||
    !isText(r.schedule) ||
    !orNull(isDateText)(r.start_date) ||
    !orNull(isDateText)(r.end_date) ||
    !orNull(isNumber)(r.hours_per_week) ||
    !isText(r.compensation) ||
    !orNull(isNumber)(r.pay_usd) ||
    !isDateText(r.deadline) ||
    !isUrlText(r.source_url) ||
    !isTimestamp(r.published_at) ||
    !isUuid(r.publisher_id) ||
    !isText(r.publisher_name) ||
    !isPublisherKind(r.publisher_kind)
  ) {
    return null;
  }
  return {
    id: r.id,
    title: r.title,
    goal: r.goal,
    category: r.category,
    eligibility: r.eligibility,
    format: r.format,
    location: r.location,
    schedule: r.schedule,
    start_date: r.start_date,
    end_date: r.end_date,
    hours_per_week: r.hours_per_week,
    compensation: r.compensation,
    pay_usd: r.pay_usd,
    deadline: r.deadline,
    source_url: r.source_url,
    published_at: r.published_at,
    publisher_id: r.publisher_id,
    publisher_name: r.publisher_name,
    publisher_kind: r.publisher_kind,
  };
}

const isInboxStatus = oneOf(CLOUD_INVITATION_STATUSES.filter((s): s is Exclude<typeof s, 'withdrawn'> => s !== 'withdrawn'));

function parseMyInvitation(r: unknown): MyInvitationRow | null {
  if (
    !isRecord(r) ||
    !isUuid(r.id) ||
    !isInboxStatus(r.status) ||
    !isTimestamp(r.sent_at) ||
    !orNull(isTimestamp)(r.responded_at) ||
    !isUuid(r.quest_id) ||
    !orNull(isText)(r.quest_title) ||
    !orNull(isDateText)(r.quest_deadline) ||
    !orNull(isUrlText)(r.quest_source_url) ||
    !isQuestStatus(r.quest_status) ||
    !isUuid(r.publisher_id) ||
    !orNull(isText)(r.publisher_name) ||
    !orNull(isPublisherKind)(r.publisher_kind) ||
    !isPublisherStatus(r.publisher_status)
  ) {
    return null;
  }
  return {
    id: r.id,
    status: r.status,
    sent_at: r.sent_at,
    responded_at: r.responded_at,
    quest_id: r.quest_id,
    quest_title: r.quest_title,
    quest_deadline: r.quest_deadline,
    quest_source_url: r.quest_source_url,
    quest_status: r.quest_status,
    publisher_id: r.publisher_id,
    publisher_name: r.publisher_name,
    publisher_kind: r.publisher_kind,
    publisher_status: r.publisher_status,
  };
}

const REPORT_COLUMNS =
  'id, reporter_id, target_kind, target_id, publisher_id, quest_id, share_handle, reason, details, status, created_at, handled_at';

function parseReviewReport(r: unknown): ReviewReportRow | null {
  if (
    !isRecord(r) ||
    !isUuid(r.id) ||
    !orNull(isUuid)(r.reporter_id) ||
    !isReportKind(r.target_kind) ||
    !isUuid(r.target_id) ||
    !orNull(isUuid)(r.publisher_id) ||
    !orNull(isUuid)(r.quest_id) ||
    !orNull(isUuid)(r.share_handle) ||
    !isReason(r.reason) ||
    !orNull(isText)(r.details) ||
    !oneOf(REPORT_STATUSES)(r.status) ||
    !isTimestamp(r.created_at) ||
    !orNull(isTimestamp)(r.handled_at)
  ) {
    return null;
  }
  return {
    id: r.id,
    reporter_id: r.reporter_id,
    target_kind: r.target_kind,
    target_id: r.target_id,
    publisher_id: r.publisher_id,
    quest_id: r.quest_id,
    share_handle: r.share_handle,
    reason: r.reason,
    details: r.details,
    status: r.status,
    created_at: r.created_at,
    handled_at: r.handled_at,
  };
}

const LOG_COLUMNS = 'id, reviewer_id, action, target_kind, target_id, note, created_at';

function parseLogRow(r: unknown): ReviewLogRow | null {
  if (
    !isRecord(r) ||
    !(typeof r.id === 'number' && Number.isSafeInteger(r.id) && r.id > 0) ||
    !orNull(isUuid)(r.reviewer_id) ||
    !oneOf(REVIEW_LOG_ACTIONS)(r.action) ||
    !oneOf(REVIEW_LOG_TARGET_KINDS)(r.target_kind) ||
    !isUuid(r.target_id) ||
    !orNull(isText)(r.note) ||
    !isTimestamp(r.created_at)
  ) {
    return null;
  }
  return {
    id: r.id,
    reviewer_id: r.reviewer_id,
    action: r.action,
    target_kind: r.target_kind,
    target_id: r.target_id,
    note: r.note,
    created_at: r.created_at,
  };
}

/** 对象自己的键正好是 keys。 */
function exactKeys(o: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
}

const PUBLISHER_SNAPSHOT_KEYS = ['display_name', 'kind', 'organization_url', 'description'] as const;
const QUEST_SNAPSHOT_KEYS = [...REPORT_QUEST_SNAPSHOT_FIELDS, 'publisher_display_name'] as const;
const CARD_SNAPSHOT_KEYS = ['skills', 'interests', 'evidence', 'collaboration_note'] as const;

/** connect_report_snapshot() 的 jsonb：按键的集合认出形状；JSON null → null；认不出 → undefined（bad_response）。 */
function parseSnapshot(v: unknown): ReportSnapshotValue | null | undefined {
  if (v === null) return null;
  if (!isRecord(v)) return undefined;
  if (exactKeys(v, PUBLISHER_SNAPSHOT_KEYS)) {
    if (
      !orNull(isText)(v.display_name) ||
      !orNull(isPublisherKind)(v.kind) ||
      !orNull(isUrlText)(v.organization_url) ||
      !orNull(isText)(v.description)
    ) {
      return undefined;
    }
    return {
      shape: 'publisher',
      snapshot: { display_name: v.display_name, kind: v.kind, organization_url: v.organization_url, description: v.description },
    };
  }
  if (exactKeys(v, QUEST_SNAPSHOT_KEYS)) {
    if (
      !['title', 'goal', 'eligibility', 'location', 'schedule', 'compensation', 'publisher_display_name'].every((f) => orNull(isText)(v[f])) ||
      !orNull(isCategory)(v.category) ||
      !orNull(isFormat)(v.format) ||
      !orNull(isDateText)(v.start_date) ||
      !orNull(isDateText)(v.end_date) ||
      !orNull(isDateText)(v.deadline) ||
      !orNull(isNumber)(v.hours_per_week) ||
      !orNull(isNumber)(v.pay_usd) ||
      !orNull(isUrlText)(v.source_url)
    ) {
      return undefined;
    }
    const snapshot = Object.fromEntries(QUEST_SNAPSHOT_KEYS.map((k) => [k, v[k]])) as CloudReportQuestSnapshot;
    return { shape: 'quest', snapshot };
  }
  if (exactKeys(v, CARD_SNAPSHOT_KEYS)) {
    const skills = v.skills === null ? null : parseSkills(v.skills);
    const interests = v.interests === null ? null : parseTags(v.interests);
    const evidence = v.evidence === null ? null : parseEvidence(v.evidence);
    if (
      (v.skills !== null && skills === null) ||
      (v.interests !== null && interests === null) ||
      (v.evidence !== null && evidence === null) ||
      !orNull(isText)(v.collaboration_note)
    ) {
      return undefined;
    }
    return { shape: 'talent_card', snapshot: { skills, interests, evidence, collaboration_note: v.collaboration_note } };
  }
  return undefined;
}

// ───────────────────────────── 我是谁 ─────────────────────────────

const AGE_BANDS_IN_DB = ['13_17', '18_plus'] as const;

/**
 * 登录的人在 Connect 里是谁。没登录时只读本机的会话、不发请求（{ signedIn: false }）；登录了但没有账号时
 * account 为 null；有账号时再读自己的发布者资料、connect_is_reviewer()、connect_is_active_publisher()。
 */
export async function fetchIdentity(sb: ConnectSupabase): Promise<ConnectResult<ConnectIdentity>> {
  const s = await sessionUser(sb);
  if (!s.ok) return s;
  if (s.uid === null) return done({ signedIn: false });
  const uid = s.uid;
  const acc = await run(() => sb.from('accounts').select('id, age_band, roles').eq('id', uid).maybeSingle());
  if (!acc.ok) return acc;
  if (acc.data === null) return done({ signedIn: true, accountId: uid, account: null });
  const a = acc.data;
  if (
    !isRecord(a) ||
    a.id !== uid ||
    !oneOf(AGE_BANDS_IN_DB)(a.age_band) ||
    !Array.isArray(a.roles) ||
    !a.roles.every((role) => (ACCOUNT_ROLES as readonly unknown[]).includes(role))
  ) {
    return fail('bad_response');
  }
  const account: ConnectAccount = { ageBand: a.age_band, roles: [...(a.roles as string[])] };
  const [pub, reviewer, active] = await Promise.all([
    run(() => sb.from('connect_publishers').select(PUBLISHER_COLUMNS).eq('account_id', uid).maybeSingle()),
    rpc(sb, 'connect_is_reviewer', {}),
    rpc(sb, 'connect_is_active_publisher', {}),
  ]);
  if (!pub.ok) return pub;
  if (!reviewer.ok) return reviewer;
  if (!active.ok) return active;
  const publisher = pub.data === null ? null : parsePublisher(pub.data);
  if ((pub.data !== null && (publisher === null || publisher.account_id !== uid)) || !isBool(reviewer.data) || !isBool(active.data)) {
    return fail('bad_response');
  }
  return done({ signedIn: true, accountId: uid, account, publisher, reviewer: reviewer.data, activePublisher: active.data });
}

// ───────────────────────────── 上限、今天的计数、词表 ─────────────────────────────

/** 每天的上限（connect_limit；与 CONNECT_LIMITS 相同，读数据库的那份）。 */
export async function fetchLimits(sb: ConnectSupabase): Promise<ConnectResult<ConnectDailyNumbers>> {
  const answers = await Promise.all(
    (['quest_submissions_per_day', 'invitations_per_day', 'reports_per_day'] as const).map((name) =>
      rpc(sb, 'connect_limit', { p_name: name }),
    ),
  );
  const values: number[] = [];
  for (const x of answers) {
    if (!x.ok) return x;
    if (!(isCount(x.data) && x.data > 0)) return fail('bad_response');
    values.push(x.data);
  }
  return done({ questSubmissions: values[0], invitations: values[1], reports: values[2] });
}

const DAILY_KINDS = { quest_submission: 'questSubmissions', invitation: 'invitations', report: 'reports' } as const;

/**
 * 今天（todayUtc，UTC 的 YYYY-MM-DD，由页面传入）已经成功提交的任务、发出的邀请、提交的举报次数（只读得到自己的）。
 * 数据库按它自己的 UTC 日期计数，跨午夜时两边可能不一致：以数据库的拒绝为准。todayUtc 写法不对时不发请求（invalid_input）。
 */
export async function fetchDailyCounts(sb: ConnectSupabase, todayUtc: string): Promise<ConnectResult<ConnectDailyNumbers>> {
  // 一天最多三行（每种只读这三类，一种一行），不用分页。
  if (!isStrictISODate(todayUtc)) return fail('invalid_input');
  // 只读这里认识的三类：同一张表里还有别的功能的计数（evidence_review_0001 的 evidence_review），读到不认识的 kind 会整体判为 bad_response。
  const r = await run(() =>
    sb.from('connect_daily_counts').select('day, kind, n').eq('day', todayUtc).in('kind', Object.keys(DAILY_KINDS)),
  );
  if (!r.ok) return r;
  const out: ConnectDailyNumbers = { questSubmissions: 0, invitations: 0, reports: 0 };
  const seen = new Set<string>();
  const rows = parseAll(r.data, (row) =>
    isRecord(row) && row.day === todayUtc && oneOf(Object.keys(DAILY_KINDS) as (keyof typeof DAILY_KINDS)[])(row.kind) && isCount(row.n)
      ? { kind: row.kind, n: row.n }
      : null,
  );
  if (rows === null) return fail('bad_response');
  for (const { kind, n } of rows) {
    if (seen.has(kind)) return fail('bad_response');
    seen.add(kind);
    out[DAILY_KINDS[kind]] = n;
  }
  return done(out);
}

/** 标签词表（connect_tag_vocabulary，按字母顺序）。没有账号的会话读到空列表。 */
export function fetchVocabulary(sb: ConnectSupabase): Promise<ConnectResult<string[]>> {
  return allRows(
    (from, to) => sb.from('connect_tag_vocabulary').select('tag').order('tag', { ascending: true }).range(from, to),
    ['tag'],
    (row) => (isRecord(row) && isTag(row.tag) ? row.tag : null),
  );
}

// ───────────────────────────── 发布者 ─────────────────────────────

function profileArgs(input: PublisherProfileInput): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  const fields = {
    display_name: input.displayName,
    kind: input.kind,
    organization_url: input.organizationUrl ?? null,
    description: input.description ?? null,
  };
  if (publisherProfileProblems(fields).length > 0) return null;
  return {
    p_display_name: fields.display_name,
    p_kind: fields.kind,
    p_organization_url: fields.organization_url,
    p_description: fields.description,
  };
}

/** 注册成发布者（状态为未核实）。资料不合法时不发请求（invalid_input；逐项提示用 publisherProfileProblems）。 */
export function registerPublisher(sb: ConnectSupabase, input: PublisherProfileInput): Promise<ConnectResult<null>> {
  const args = profileArgs(input);
  return args === null ? Promise.resolve(fail('invalid_input')) : rpcVoid(sb, 'connect_register_publisher', args);
}

/**
 * 修改自己的发布者资料。已核实的发布者改了任何一项会回到未核实（待回应的邀请撤回、已发布的任务从列表里消失，
 * 直到重新核实；页面先用 publisherUpdateResets 判断并请对方确认）。资料不合法时不发请求（invalid_input）。
 */
export function updatePublisher(sb: ConnectSupabase, input: PublisherProfileInput): Promise<ConnectResult<null>> {
  const args = profileArgs(input);
  return args === null ? Promise.resolve(fail('invalid_input')) : rpcVoid(sb, 'connect_update_publisher', args);
}

/** 自己的全部任务（任何状态），新建的在前（分页读；capped = 到了上限）。accountId = 调用者自己。 */
export async function fetchMyQuests(
  sb: ConnectSupabase,
  accountId: string,
  paging?: Partial<ConnectPaging>,
): Promise<ConnectResult<ConnectRows<QuestRow>>> {
  if (!isUuid(accountId)) return fail('not_found');
  const r = await strictRows(
    (from, to) =>
      sb
        .from('connect_quests')
        .select(QUEST_COLUMNS)
        .eq('publisher_id', accountId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    parseQuest,
    pagingOf(paging),
  );
  if (r.ok && r.value.rows.some((q) => q.publisher_id !== accountId)) return fail('bad_response');
  return r;
}

/** 草稿存不进去的问题（列约束）：太长、超出范围、不是 https、日期不对、结束早于开始。required / must_confirm / deadline_passed 只在提交时要紧。 */
const DRAFT_BLOCKING: ReadonlySet<CloudQuestProblemCode> = new Set<CloudQuestProblemCode>([
  'too_long',
  'out_of_range',
  'not_https',
  'bad_date',
  'end_before_start',
]);

/**
 * 草稿的 16 个内容列：文字、类别、形式、日期只有空白时发 null（空字符串过不了列约束）；数字不是数字、布尔值不是布尔值、
 * 或有存不进去的值时为 null（不发请求）。
 */
function draftColumns(content: CloudQuestContent): Record<string, unknown> | null {
  if (!isRecord(content)) return null;
  const c: Record<string, unknown> = content;
  const row: Record<string, unknown> = {};
  for (const field of CLOUD_QUEST_CONTENT_FIELDS) {
    const v = c[field];
    if (field === 'no_fee' || field === 'no_upfront_payment') {
      if (!isBool(v)) return null;
      row[field] = v;
    } else if (field === 'hours_per_week' || field === 'pay_usd') {
      if (isNullish(v)) row[field] = null;
      else if (typeof v === 'number') row[field] = v;
      else return null;
    } else if (isNullish(v)) {
      row[field] = null;
    } else if (typeof v !== 'string') {
      return null;
    } else {
      row[field] = v.trim() === '' ? null : v;
    }
  }
  // today 只影响 deadline_passed（不在 DRAFT_BLOCKING 里），随便给一个合法日期。
  if (questProblems(row as Partial<CloudQuestContent>, '2000-01-01').some((p) => DRAFT_BLOCKING.has(p.code))) return null;
  return row;
}

/**
 * 存一份新草稿（直接写 connect_quests：publisher_id + 16 个内容列；状态、时间由数据库填），返回存下的那一行。
 * 不是发布者时数据库报外键错误（'error'）：页面先确认 identity 里有发布者资料。
 * 数据库的触发器（connect_0004）：发布者已暂停 → suspended；已有 CONNECT_LIMITS.drafts_per_publisher 条草稿 → draft_limit
 * （页面可以先用 saveQuestDraftRefusal 判断）。
 */
export async function insertQuestDraft(sb: ConnectSupabase, accountId: string, content: CloudQuestContent): Promise<ConnectResult<QuestRow>> {
  if (!isUuid(accountId)) return fail('not_found');
  const row = draftColumns(content);
  if (row === null) return fail('invalid_input');
  const r = await run(() => sb.from('connect_quests').insert({ publisher_id: accountId, ...row }).select(QUEST_COLUMNS).single());
  if (!r.ok) return r;
  const quest = parseQuest(r.data);
  if (quest === null || quest.publisher_id !== accountId || quest.status !== 'draft') return fail('bad_response');
  return done(quest);
}

/**
 * 改一份草稿的内容，返回改后的那一行。只有自己的草稿改得动：任务已经不是草稿（或不是自己的）时数据库不报错、
 * 一行都不改，这里返回 bad_transition（先撤回成草稿才能改）。发布者已暂停时数据库的触发器拒绝：suspended
 * （connect_0004；改草稿不受草稿数量的上限限制）。
 */
export async function updateQuestDraft(sb: ConnectSupabase, questId: string, content: CloudQuestContent): Promise<ConnectResult<QuestRow>> {
  if (!isUuid(questId)) return fail('not_found');
  const row = draftColumns(content);
  if (row === null) return fail('invalid_input');
  const r = await run(() => sb.from('connect_quests').update(row).eq('id', questId).select(QUEST_COLUMNS));
  if (!r.ok) return r;
  const rows = parseAll(r.data, parseQuest);
  if (rows === null || rows.length > 1) return fail('bad_response');
  if (rows.length === 0) return fail('bad_transition');
  if (rows[0].id !== questId || rows[0].status !== 'draft') return fail('bad_response');
  return done(rows[0]);
}

/** 提交审核（每天最多 5 次，撤回后再提交也算一次）。 */
export function submitQuest(sb: ConnectSupabase, questId: string): Promise<ConnectResult<null>> {
  return isUuid(questId) ? rpcVoid(sb, 'connect_submit_quest', { p_quest: questId }) : Promise.resolve(fail('not_found'));
}

/** 撤回成草稿（审核中、已发布、被退回的都可以；已发布的撤回时，它的待回应邀请随之撤回）。 */
export function withdrawQuest(sb: ConnectSupabase, questId: string): Promise<ConnectResult<null>> {
  return isUuid(questId) ? rpcVoid(sb, 'connect_withdraw_quest', { p_quest: questId }) : Promise.resolve(fail('not_found'));
}

/** 删除从没提交过的草稿（提交过的一律 bad_transition）。 */
export function deleteQuest(sb: ConnectSupabase, questId: string): Promise<ConnectResult<null>> {
  return isUuid(questId) ? rpcVoid(sb, 'connect_delete_quest', { p_quest: questId }) : Promise.resolve(fail('not_found'));
}

/** 自己的 share_handle（没有分享设置时为 null）。 */
async function ownHandle(sb: ConnectSupabase): Promise<{ ok: true; handle: string | null } | Failure> {
  const r = await run(() => sb.from('connect_talent_settings').select('share_handle').maybeSingle());
  if (!r.ok) return r;
  if (r.data === null) return { ok: true, handle: null };
  return isRecord(r.data) && isUuid(r.data.share_handle) ? { ok: true, handle: r.data.share_handle } : fail('bad_response');
}

/**
 * 有效发布者能看到的学生卡片（屏蔽了它的学生的卡片数据库不给），最近更新的在前；调用者自己作为学生分享的卡片不在里面
 * （不能邀请自己）。不是有效发布者时数据库给空列表。卡片上没有账号 id，只有 share_handle。
 */
export async function fetchTalentCards(sb: ConnectSupabase, paging?: Partial<ConnectPaging>): Promise<ConnectResult<ConnectRows<TalentCardRow>>> {
  const own = await ownHandle(sb);
  if (!own.ok) return own;
  const r = await strictRows(
    (from, to) =>
      sb
        .from('connect_talent_cards')
        .select(CARD_COLUMNS)
        .order('updated_on', { ascending: false })
        .order('share_handle', { ascending: true })
        .range(from, to),
    ['share_handle'],
    parseCard,
    pagingOf(paging),
  );
  return r.ok ? done({ rows: r.value.rows.filter((c) => c.share_handle !== own.handle), capped: r.value.capped }) : r;
}

/** 自己发出的全部邀请（任何状态，包括撤回的），新的在前（分页读）。没登录时 not_signed_in。 */
export async function fetchSentInvitations(sb: ConnectSupabase, paging?: Partial<ConnectPaging>): Promise<ConnectResult<ConnectRows<SentInvitationRow>>> {
  const s = await sessionUser(sb);
  if (!s.ok) return s;
  const uid = s.uid;
  if (uid === null) return fail('not_signed_in');
  return strictRows(
    (from, to) =>
      sb
        .from('connect_invitations')
        .select('id, publisher_id, share_handle, quest_id, status, sent_at, responded_at')
        .eq('publisher_id', uid)
        .order('sent_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    (r) =>
      isRecord(r) &&
      isUuid(r.id) &&
      r.publisher_id === uid &&
      isUuid(r.share_handle) &&
      isUuid(r.quest_id) &&
      oneOf(CLOUD_INVITATION_STATUSES)(r.status) &&
      isTimestamp(r.sent_at) &&
      orNull(isTimestamp)(r.responded_at)
        ? { id: r.id, share_handle: r.share_handle, quest_id: r.quest_id, status: r.status, sent_at: r.sent_at, responded_at: r.responded_at }
        : null,
    pagingOf(paging),
  );
}

/**
 * 用自己一个列表里的任务邀请一张卡片，返回新邀请的 id。任务 id 不是 uuid 时不发请求（quest_required），
 * 句柄不是 uuid 时也不发（nothing_shared）：都是数据库对「没有这样的东西」给的代码。
 */
export function sendInvitation(sb: ConnectSupabase, shareHandle: string, questId: string): Promise<ConnectResult<string>> {
  if (!isUuid(questId)) return Promise.resolve(fail('quest_required'));
  if (!isUuid(shareHandle)) return Promise.resolve(fail('nothing_shared'));
  return rpcId(sb, 'connect_send_invitation', { p_share_handle: shareHandle, p_quest: questId });
}

/** 撤回自己发出的、还在待回应的邀请。 */
export function withdrawInvitation(sb: ConnectSupabase, invitationId: string): Promise<ConnectResult<null>> {
  return isUuid(invitationId)
    ? rpcVoid(sb, 'connect_withdraw_invitation', { p_invitation: invitationId })
    : Promise.resolve(fail('not_found'));
}

// ───────────────────────────── 学生 / 任何账号 ─────────────────────────────

/**
 * 列表里的任务（已发布、发布者已核实、没过截止日期），新发布的在前。没有账号时 no_account。
 * 分页读（数据库函数的结果同样受 max_rows 限制）；排序与函数里的相同，最后按 id，翻页不漏不重。
 */
export function fetchPublishedQuests(sb: ConnectSupabase): Promise<ConnectResult<PublishedQuestRow[]>> {
  return allRows(
    (from, to) =>
      sb
        .rpc('connect_published_quests', {})
        .order('published_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    parsePublishedQuest,
  );
}

/** 自己的分享设置（只有本人读得到）；还没保存过时为 null。 */
export async function fetchMyTalentSettings(sb: ConnectSupabase): Promise<ConnectResult<TalentSettingsRow | null>> {
  const r = await run(() => sb.from('connect_talent_settings').select(SETTINGS_COLUMNS).maybeSingle());
  if (!r.ok) return r;
  if (r.data === null) return done(null);
  const row = parseSettings(r.data);
  return row === null ? fail('bad_response') : done(row);
}

/** 发布者现在看到的自己的卡片（分享关着、被锁定或什么都没分享时没有卡片，为 null）。 */
export async function fetchMyTalentCard(sb: ConnectSupabase): Promise<ConnectResult<TalentCardRow | null>> {
  const own = await ownHandle(sb);
  if (!own.ok) return own;
  const handle = own.handle;
  if (handle === null) return done(null);
  const r = await run(() => sb.from('connect_talent_cards').select(CARD_COLUMNS).eq('share_handle', handle).maybeSingle());
  if (!r.ok) return r;
  if (r.data === null) return done(null);
  const card = parseCard(r.data);
  return card === null || card.share_handle !== handle ? fail('bad_response') : done(card);
}

/**
 * 保存分享设置（整份替换）。settings 先由页面经过 settingsForAgeBand（13–17 岁的说明清掉）；confirmedWithAdult 只在学生
 * 这一次勾选了「已经和家长 / 监护人 / 老师谈过」时为 true（发出去的是 confirmedWithAdult === true）。
 * 形状不对（invalid_input）、说明像联系方式（contact_details）时不发请求；标签是否在词表里由数据库判断。
 * 保存后卡片没有了（分享关着，或一项内容都没分享）时，数据库把待回应的邀请改成已拒绝，和学生自己拒绝时一样
 * （connect_0004 的触发器；已接受的不动）。
 */
export function saveTalentSettings(sb: ConnectSupabase, settings: CloudTalentSettings, confirmedWithAdult: boolean): Promise<ConnectResult<null>> {
  const problem = validateTalentSettings(settings);
  if (problem === 'invalid_input' || problem === 'contact_details') return Promise.resolve(fail(problem));
  const s = settings;
  const payload: CloudTalentSettings = {
    sharing_on: s.sharing_on,
    share_skills: s.share_skills,
    skills: s.skills.map((k) => ({ name: k.name, level: k.level })),
    share_interests: s.share_interests,
    interests: [...s.interests],
    share_evidence: s.share_evidence,
    evidence: s.evidence.map((e) => ({ kind: e.kind, status: e.status, skills: [...e.skills] })),
    share_note: s.share_note,
    collaboration_note: s.collaboration_note,
  };
  return rpcVoid(sb, 'connect_save_talent_settings', { p_settings: payload, p_confirmed_with_adult: confirmedWithAdult === true });
}

/** 停止分享：卡片消失，待回应的邀请改为已拒绝；分享的内容和开关保留。没有设置时什么都不做。 */
export function stopSharing(sb: ConnectSupabase): Promise<ConnectResult<null>> {
  return rpcVoid(sb, 'connect_stop_sharing', {});
}

/** 清空分享设置：内容和开关全部清掉，待回应和已接受的邀请改为已拒绝；句柄、锁定、屏蔽、举报保留。 */
export function deleteTalentSettings(sb: ConnectSupabase): Promise<ConnectResult<null>> {
  return rpcVoid(sb, 'connect_delete_talent_settings', {});
}

/** 收到的邀请（发布者撤回的不在里面），新的在前。任务和发布者的状态是原始的，页面决定怎么说。 */
export function fetchMyInvitations(sb: ConnectSupabase): Promise<ConnectResult<MyInvitationRow[]>> {
  return allRows(
    (from, to) =>
      sb
        .rpc('connect_my_invitations', {})
        .order('sent_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    parseMyInvitation,
  );
}

/** 回应一条邀请：accept（只有成年账号）、decline、block。不带任何联系方式。动作不认识时不发请求（bad_action）。 */
export function respondInvitation(sb: ConnectSupabase, invitationId: string, action: InvitationResponse): Promise<ConnectResult<null>> {
  if (!isUuid(invitationId)) return Promise.resolve(fail('not_found'));
  if (!oneOf(INVITATION_RESPONSES)(action)) return Promise.resolve(fail('bad_action'));
  return rpcVoid(sb, 'connect_respond_invitation', { p_invitation: invitationId, p_action: action });
}

/** 自己屏蔽的发布者，新的在前；名称只在那个发布者现在已核实时有（另读一次 connect_publishers）。 */
export async function fetchMyBlocks(sb: ConnectSupabase): Promise<ConnectResult<BlockRow[]>> {
  const r = await allRows(
    (from, to) =>
      sb
        .from('connect_blocks')
        .select('share_handle, publisher_id, created_at')
        .order('created_at', { ascending: false })
        .order('publisher_id', { ascending: true })
        .range(from, to),
    ['share_handle', 'publisher_id'],
    (row) =>
      isRecord(row) && isUuid(row.share_handle) && isUuid(row.publisher_id) && isTimestamp(row.created_at)
        ? { publisher_id: row.publisher_id, created_at: row.created_at }
        : null,
  );
  if (!r.ok) return r;
  if (r.value.length === 0) return done([]);
  const byId = await publisherNames(sb, [...new Set(r.value.map((b) => b.publisher_id))]);
  if (!byId.ok) return byId;
  return done(r.value.map((b) => ({ publisher_id: b.publisher_id, publisher_name: byId.names.get(b.publisher_id) ?? null, created_at: b.created_at })));
}

/** 这些发布者现在读得到的名称（只有已核实的才给名称）；id 分组读（每组 CONNECT_IN_CHUNK 个，网址不会太长）。 */
async function publisherNames(sb: ConnectSupabase, ids: readonly string[]): Promise<{ ok: true; names: Map<string, string | null> } | Failure> {
  const names = new Map<string, string | null>();
  for (const group of chunks(ids)) {
    const r = await run(() => sb.from('connect_publishers').select('account_id, display_name, status').in('account_id', group));
    if (!r.ok) return r;
    const rows = parseAll(r.data, (row) =>
      isRecord(row) && isUuid(row.account_id) && isText(row.display_name) && isPublisherStatus(row.status)
        ? { id: row.account_id, name: row.status === 'verified' ? row.display_name : null }
        : null,
    );
    if (rows === null || rows.length > group.length) return fail('bad_response');
    for (const n of rows) names.set(n.id, n.name);
  }
  return { ok: true, names };
}

/** 解除屏蔽（这个发布者被屏蔽的邀请改为已拒绝，不会重新打开）。 */
export function unblockPublisher(sb: ConnectSupabase, publisherId: string): Promise<ConnectResult<null>> {
  return isUuid(publisherId) ? rpcVoid(sb, 'connect_unblock_publisher', { p_publisher: publisherId }) : Promise.resolve(fail('not_found'));
}

/**
 * 提交举报，返回举报 id。理由不认识、说明（去掉首尾空格后）超过 1000 个字符时不发请求（invalid_input），
 * 种类不认识时 bad_target，目标 id 不是 uuid 时 not_found。看不看得到、是不是自己的、有没有重复、每天上限由数据库判断。
 */
export function fileReport(sb: ConnectSupabase, input: FileReportInput): Promise<ConnectResult<string>> {
  if (!isRecord(input)) return Promise.resolve(fail('invalid_input'));
  const pre = fileReportRefusal({
    targetKind: input.targetKind,
    reason: input.reason,
    details: input.details,
    targetVisible: true,
    ownTarget: false,
    alreadyReported: false,
    reportedToday: 0,
  });
  if (pre !== null) return Promise.resolve(fail(pre));
  if (!isUuid(input.targetId)) return Promise.resolve(fail('not_found'));
  return rpcId(sb, 'connect_file_report', {
    p_target_kind: input.targetKind,
    p_target_id: input.targetId,
    p_reason: input.reason,
    p_details: input.details ?? null,
  });
}

/** 自己提交的举报，新的在前：只有种类、理由、「未处理 / 已处理」和时间（维持还是驳回、审核人的说明都不给）。 */
export async function fetchMyReports(sb: ConnectSupabase, accountId: string): Promise<ConnectResult<OwnReportRow[]>> {
  if (!isUuid(accountId)) return fail('not_found');
  return allRows(
    (from, to) =>
      sb
        .from('connect_reports')
        .select('id, reporter_id, target_kind, reason, status, created_at')
        .eq('reporter_id', accountId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    (r) =>
      isRecord(r) &&
      isUuid(r.id) &&
      r.reporter_id === accountId &&
      isReportKind(r.target_kind) &&
      isReason(r.reason) &&
      oneOf(REPORT_STATUSES)(r.status) &&
      isTimestamp(r.created_at)
        ? { id: r.id, target_kind: r.target_kind, reason: r.reason, status: r.status === 'open' ? 'open' : 'closed', created_at: r.created_at }
        : null,
  );
}

// ───────────────────────────── 审核人 ─────────────────────────────

/**
 * 某个状态的全部发布者（审核人读得到全部；别人只读得到自己的和已核实的），最早改过的在前（分页读）。
 * 读不懂的行不交出去，只数（unreadable）：一行坏数据不让整个队列读不了。
 */
export function fetchPublishersForReview(
  sb: ConnectSupabase,
  status: PublisherStatus,
  paging?: Partial<ConnectPaging>,
): Promise<ConnectResult<ReviewRows<PublisherRow>>> {
  if (!isPublisherStatus(status)) return Promise.resolve(fail('invalid_input'));
  return tolerantRows(
    (from, to) =>
      sb
        .from('connect_publishers')
        .select(PUBLISHER_COLUMNS)
        .eq('status', status)
        .order('updated_at', { ascending: true })
        .order('account_id', { ascending: true })
        .range(from, to),
    ['account_id'],
    (r) => {
      const p = parsePublisher(r);
      return p !== null && p.status === status ? p : null;
    },
    pagingOf(paging),
  );
}

/** 一个发布者现在的资料（审核人读得到任何状态的）；没有这一行时为 null。举报的「Now」那一栏用。 */
export async function fetchReviewPublisher(sb: ConnectSupabase, accountId: string): Promise<ConnectResult<PublisherRow | null>> {
  if (!isUuid(accountId)) return fail('not_found');
  const r = await run(() => sb.from('connect_publishers').select(PUBLISHER_COLUMNS).eq('account_id', accountId).maybeSingle());
  if (!r.ok) return r;
  if (r.data === null) return done(null);
  const p = parsePublisher(r.data);
  return p === null || p.account_id !== accountId ? fail('bad_response') : done(p);
}

/**
 * 原因（connect_0004）：要原因的决定没给审核人可选的一项 → reason_required；不要原因的决定给了 → invalid_input
 * （与数据库相同）。没有问题时为 null。
 */
function reasonRefusal(reason: unknown, needsReason: boolean, allowed: readonly string[]): ConnectErrorCode | null {
  if (needsReason) return oneOf(allowed)(reason) ? null : 'reason_required';
  return isNullish(reason) ? null : 'invalid_input';
}

/**
 * 审核发布者（5 个参数的 connect_review_publisher，connect_0004）：unverify / suspend 必须选原因
 * （CONNECT_PUBLISHER_REASONS.reviewer），verify / reinstate 不带原因（reinstate 的 reinstated 由数据库填）；reinstate 必须写
 * 说明（note_required，第二轮），其余说明可选。
 * verify 带上看到的那一版的 updated_at，原样传回（不是时间戳时不发请求：stale）；其他决定发 null。
 * 本机先查（不发请求）：决定不认识 → bad_transition；stale；原因 → reason_required / invalid_input；reinstate 没写说明 →
 * note_required；说明太长 → invalid_input。
 */
export function reviewPublisher(sb: ConnectSupabase, input: ReviewPublisherInput): Promise<ConnectResult<null>> {
  if (!isRecord(input)) return Promise.resolve(fail('invalid_input'));
  if (!isUuid(input.accountId)) return Promise.resolve(fail('not_found'));
  if (!oneOf(PUBLISHER_DECISIONS)(input.decision)) return Promise.resolve(fail('bad_transition'));
  const verify = input.decision === 'verify';
  if (verify && !isTimestamp(input.seenUpdatedAt)) return Promise.resolve(fail('stale'));
  const reason = reasonRefusal(input.reason, PUBLISHER_DECISIONS_WITH_REASON.includes(input.decision), CONNECT_PUBLISHER_REASONS.reviewer);
  if (reason !== null) return Promise.resolve(fail(reason));
  const note = noteRefusal(input.note, input.decision === 'reinstate');
  if (note !== null) return Promise.resolve(fail(note));
  return rpcVoid(sb, 'connect_review_publisher', {
    p_account: input.accountId,
    p_decision: input.decision,
    p_reason: input.reason ?? null,
    p_note: input.note ?? null,
    p_seen_updated_at: verify ? input.seenUpdatedAt : null,
  });
}

/**
 * 审核中（最早提交的在前）或已发布（最新发布的在前）的任务，带上发布者的名称、种类、状态（另读一次 connect_publishers）。
 */
export async function fetchQuestsForReview(
  sb: ConnectSupabase,
  status: 'in_review' | 'published',
  paging?: Partial<ConnectPaging>,
): Promise<ConnectResult<ReviewRows<ReviewQuestRow>>> {
  if (status !== 'in_review' && status !== 'published') return fail('invalid_input');
  const quests = await tolerantRows(
    (from, to) =>
      sb
        .from('connect_quests')
        .select(QUEST_COLUMNS)
        .eq('status', status)
        .order(status === 'in_review' ? 'submitted_at' : 'published_at', { ascending: status === 'in_review' })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    (r) => {
      const q = parseQuest(r);
      return q !== null && q.status === status ? q : null;
    },
    pagingOf(paging),
  );
  if (!quests.ok) return quests;
  const withPublishers = await questPublishers(sb, quests.value.rows);
  return withPublishers.ok ? done({ ...quests.value, rows: withPublishers.rows }) : withPublishers;
}

type QuestPublisher = NonNullable<ReviewQuestRow['publisher']>;

/** 任务的发布者的名称、种类、状态（另读 connect_publishers，id 分组读）。读不懂的发布者行当作读不到（null）。 */
async function questPublishers(sb: ConnectSupabase, quests: readonly QuestRow[]): Promise<{ ok: true; rows: ReviewQuestRow[] } | Failure> {
  const byId = new Map<string, QuestPublisher>();
  for (const group of chunks([...new Set(quests.map((q) => q.publisher_id))])) {
    const r = await run(() => sb.from('connect_publishers').select('account_id, display_name, kind, status').in('account_id', group));
    if (!r.ok) return r;
    const page = r.data ?? [];
    if (!Array.isArray(page)) return fail('bad_response');
    const parsed = parseEach(page, (row) =>
      isRecord(row) && isUuid(row.account_id) && isText(row.display_name) && isPublisherKind(row.kind) && isPublisherStatus(row.status)
        ? { id: row.account_id, publisher: { display_name: row.display_name, kind: row.kind, status: row.status } }
        : null,
    );
    for (const p of parsed.rows) byId.set(p.id, p.publisher);
  }
  return { ok: true, rows: quests.map((q) => ({ ...q, publisher: byId.get(q.publisher_id) ?? null })) };
}

/**
 * 一个审核中或已发布的任务现在的样子和它的发布者（审核人读不到草稿；被退回、已下架的这里也当作没有）；没有时为 null。
 * 举报的「Now」那一栏用。
 */
export async function fetchReviewQuest(sb: ConnectSupabase, questId: string): Promise<ConnectResult<ReviewQuestRow | null>> {
  if (!isUuid(questId)) return fail('not_found');
  const r = await run(() =>
    sb.from('connect_quests').select(QUEST_COLUMNS).eq('id', questId).in('status', ['in_review', 'published']).maybeSingle(),
  );
  if (!r.ok) return r;
  if (r.data === null) return done(null);
  const q = parseQuest(r.data);
  if (q === null || q.id !== questId || (q.status !== 'in_review' && q.status !== 'published')) return fail('bad_response');
  const withPublisher = await questPublishers(sb, [q]);
  return withPublisher.ok ? done(withPublisher.rows[0]) : withPublisher;
}

/** 一张卡片现在的样子（审核人读得到任何分享着的卡片）；没有分享、被锁定时为 null。举报的「Now」那一栏用。 */
export async function fetchReviewCard(sb: ConnectSupabase, shareHandle: string): Promise<ConnectResult<TalentCardRow | null>> {
  if (!isUuid(shareHandle)) return fail('not_found');
  const r = await run(() => sb.from('connect_talent_cards').select(CARD_COLUMNS).eq('share_handle', shareHandle).maybeSingle());
  if (!r.ok) return r;
  if (r.data === null) return done(null);
  const card = parseCard(r.data);
  return card === null || card.share_handle !== shareHandle ? fail('bad_response') : done(card);
}

/**
 * 审核任务（5 个参数的 connect_review_quest，connect_0004）：reject / remove 必须选原因（reviewerQuestReasonsFor：
 * deadline_passed 只有 reject 能选），approve 不带原因；说明都可选。approve / reject 带上看到的那一版的 submitted_at，原样传回（不是时间戳时不发请求：stale）；
 * remove（只对已发布的）发 null。决定不认识时 bad_transition。原因 → reason_required / invalid_input，说明太长 → invalid_input，
 * 都不发请求。通过时数据库检查截止日期（早于数据库的 UTC 当天 → deadline_passed；页面先用 reviewQuestRefusal 禁用按钮）。
 */
export function reviewQuest(sb: ConnectSupabase, input: ReviewQuestInput): Promise<ConnectResult<null>> {
  if (!isRecord(input)) return Promise.resolve(fail('invalid_input'));
  if (!isUuid(input.questId)) return Promise.resolve(fail('not_found'));
  const decision = input.decision;
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'remove') return Promise.resolve(fail('bad_transition'));
  const usesSeen = decision !== 'remove';
  if (usesSeen && !isTimestamp(input.seenSubmittedAt)) return Promise.resolve(fail('stale'));
  const reason = reasonRefusal(input.reason, QUEST_DECISIONS_WITH_REASON.includes(decision), reviewerQuestReasonsFor(decision));
  if (reason !== null) return Promise.resolve(fail(reason));
  const note = noteRefusal(input.note, false);
  if (note !== null) return Promise.resolve(fail(note));
  return rpcVoid(sb, 'connect_review_quest', {
    p_quest: input.questId,
    p_decision: decision,
    p_reason: input.reason ?? null,
    p_note: input.note ?? null,
    p_seen_submitted_at: usesSeen ? input.seenSubmittedAt : null,
  });
}

/** 未处理的举报（审核人读得到的：关于自己的除外），最早的在前（分页读）。不含 snapshot。读不懂的行只数。 */
export function fetchOpenReports(sb: ConnectSupabase, paging?: Partial<ConnectPaging>): Promise<ConnectResult<ReviewRows<ReviewReportRow>>> {
  return tolerantRows(
    (from, to) =>
      sb
        .from('connect_reports')
        .select(REPORT_COLUMNS)
        .eq('status', 'open')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    ['id'],
    (r) => {
      const report = parseReviewReport(r);
      return report !== null && report.status === 'open' ? report : null;
    },
    pagingOf(paging),
  );
}

/** 举报时存下的内容（只有审核人读得到）。没有存（JSON null）时为 null。 */
export async function fetchReportSnapshot(sb: ConnectSupabase, reportId: string): Promise<ConnectResult<ReportSnapshotValue | null>> {
  if (!isUuid(reportId)) return fail('not_found');
  const r = await rpc(sb, 'connect_report_snapshot', { p_report: reportId });
  if (!r.ok) return r;
  const snapshot = parseSnapshot(r.data);
  return snapshot === undefined ? fail('bad_response') : done(snapshot);
}

/** 处理举报：uphold / dismiss，两种都必须写说明。决定不认识时 bad_transition。 */
export function handleReport(sb: ConnectSupabase, input: HandleReportInput): Promise<ConnectResult<null>> {
  if (!isRecord(input)) return Promise.resolve(fail('invalid_input'));
  if (!isUuid(input.reportId)) return Promise.resolve(fail('not_found'));
  if (input.decision !== 'uphold' && input.decision !== 'dismiss') return Promise.resolve(fail('bad_transition'));
  const note = noteRefusal(input.note, true);
  if (note !== null) return Promise.resolve(fail(note));
  return rpcVoid(sb, 'connect_handle_report', { p_report: input.reportId, p_decision: input.decision, p_note: input.note });
}

/**
 * 审核记录（只有审核人读得到），新的在前，最多 limit 条（1–1000，分页读；capped = 还有更早的）；可以只看一种对象或一个对象。
 * 读不懂的行只数。
 */
export function fetchReviewLog(
  sb: ConnectSupabase,
  query: ReviewLogQuery,
  paging?: Partial<Pick<ConnectPaging, 'pageSize'>>,
): Promise<ConnectResult<ReviewRows<ReviewLogRow>>> {
  if (!isRecord(query)) return Promise.resolve(fail('invalid_input'));
  const { targetKind, targetId, limit } = query;
  if (!(Number.isSafeInteger(limit) && limit >= 1 && limit <= 1000)) return Promise.resolve(fail('invalid_input'));
  if (!isNullish(targetKind) && !oneOf(REVIEW_LOG_TARGET_KINDS)(targetKind)) return Promise.resolve(fail('invalid_input'));
  if (!isNullish(targetId) && !isUuid(targetId)) return Promise.resolve(fail('invalid_input'));
  return tolerantRows(
    (from, to) => {
      let q = sb.from('connect_review_log').select(LOG_COLUMNS);
      if (!isNullish(targetKind)) q = q.eq('target_kind', targetKind);
      if (!isNullish(targetId)) q = q.eq('target_id', targetId);
      return q.order('id', { ascending: false }).range(from, to);
    },
    ['id'],
    (r) => {
      const row = parseLogRow(r);
      return row !== null && (isNullish(targetKind) || row.target_kind === targetKind) && (isNullish(targetId) || row.target_id === targetId)
        ? row
        : null;
    },
    { pageSize: pagingOf(paging).pageSize, cap: limit },
  );
}

/**
 * 现在被锁定的卡片（审核人读不到学生的设置，只能从审核记录推出来）：每张卡片看它最新的一条 lock_talent / unlock_talent，
 * 最新的是 lock_talent 的就是锁着（id 越大越新）。记录从新到旧分页读完（到了上限时最旧的读不到：capped，页面说一句；
 * 新的那些决定一张卡片现在的样子，所以从新的读起）。按锁定的先后排列。
 * 卡片的账号删除了，记录还在：这样的卡片照样列出来，解锁时数据库说 not_found（页面说「这张卡片已经不在了」）。
 */
export async function fetchLockedHandles(sb: ConnectSupabase, paging?: Partial<ConnectPaging>): Promise<ConnectResult<ReviewRows<LockedHandle>>> {
  const r = await tolerantRows(
    (from, to) =>
      sb
        .from('connect_review_log')
        .select('id, action, target_kind, target_id, created_at')
        .eq('target_kind', 'talent')
        .in('action', ['lock_talent', 'unlock_talent'])
        .order('id', { ascending: false })
        .range(from, to),
    ['id'],
    (row) =>
      isRecord(row) &&
      typeof row.id === 'number' &&
      Number.isSafeInteger(row.id) &&
      (row.action === 'lock_talent' || row.action === 'unlock_talent') &&
      row.target_kind === 'talent' &&
      isUuid(row.target_id) &&
      isTimestamp(row.created_at)
        ? { id: row.id, action: row.action, handle: row.target_id, at: row.created_at }
        : null,
    pagingOf(paging),
  );
  if (!r.ok) return r;
  // 每张卡片最新的一条（不依赖读到的顺序）。
  const newest = new Map<string, { id: number; action: string; at: string }>();
  for (const e of r.value.rows) {
    const seen = newest.get(e.handle);
    if (seen === undefined || e.id > seen.id) newest.set(e.handle, e);
  }
  const locked = [...newest]
    .filter(([, e]) => e.action === 'lock_talent')
    .sort(([, a], [, b]) => a.id - b.id)
    .map(([shareHandle, e]) => ({ shareHandle, lockedAt: e.at }));
  return done({ rows: locked, unreadable: r.value.unreadable, capped: r.value.capped });
}

/** 解锁一张卡片（必须写说明）；解锁后分享仍然关着，要学生自己重新打开。 */
export function unlockTalent(sb: ConnectSupabase, shareHandle: string, note: string): Promise<ConnectResult<null>> {
  if (!isUuid(shareHandle)) return Promise.resolve(fail('not_found'));
  const refusal = noteRefusal(note, true);
  if (refusal !== null) return Promise.resolve(fail(refusal));
  return rpcVoid(sb, 'connect_unlock_talent', { p_share_handle: shareHandle, p_note: note });
}

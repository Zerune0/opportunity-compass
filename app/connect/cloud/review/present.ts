/**
 * /connect/cloud/review 的纯呈现函数（不读浏览器、不读时钟、不碰 Supabase）。容器 ./review-page 和界面 ./review-view 都用它。
 *
 * - 读取的状态（Loadable）、一次 20 条（决定 11）、焦点请求、通知：同学生页面的做法，这里自己写一份（不依赖别的包）。
 * - 审核的决定（DecisionState）：打开时先重读这一行（决定 10、接口说明第 7 节第 25 条：除了 verify，数据库不看
 *   「看到的那一版」），面板里显示的就是重读到的这一行；recheckOutcome 判断它还在不在、变没变。「看到的那一版」
 *   （updated_at / submitted_at）原样取自重读到的字符串，从不经过 Date（第 1 条）。
 * - 发送之前的检查：rules 的 reviewPublisherRefusal / reviewQuestRefusal（connect_0004：原因、批准时的截止日期），
 *   举报与解锁只查说明（必须写、最多 1000 个字符，去掉首尾空格的方式同 SQL 的 btrim：只去空格）。
 * - 原因（connect_0004）：取消核验、暂停、拒绝、移除必须从审核人可选的原因里选一项（下拉），说明变成可选；核验、批准、
 *   恢复没有原因。发布者现在的原因（包括自动写的、本页不认识的）显示在那一行上；审核记录里的原因由 logNoteParts
 *   从说明前面的 `[代码]` 拆出来，用同样的说法。截止日期已过的审核中任务不能批准：按钮是灰的，卡片上说为什么
 *   （approveBlockedLine，代替了以前的警告；开着别的决定时也说）。today 由容器在读任务、打开决定、发送之前各取一次。
 * - own_record 与 not_found 用同一句（第 24 条）；解锁时 bad_transition 说「已经解锁了」。
 * - 举报：举报人只按列表里第一次出现的顺序编号（Reporter A、B……），不显示账号 id；「维持」会做什么按种类说
 *   （下架任务 / 锁定卡片 / 可能暂停发布者——upheldReportCounts 与 suspensionDue 只用来说「可能」，从不许诺）。
 * - 审核记录：不显示审核人的 id，只说「你」「另一位审核人」「自动」（reviewer_id 为 null）。
 * - DOM 的 id 只用任务 id、举报 id、审核记录的 id，或发布者 / 锁定的卡片第一次出现时给的号（RowKeys：之后不变，
 *   重读列表、行的位置变了也不变），从不用账号 id 或 share_handle，也不用列表里的位置（审核 B 的 B10）。
 * - 列表（审核 B 的 B1、B5）：读不懂的行不让整个列表读不了，只说「有几条读不了」；读到上限时说只显示了一部分（ListNote）。
 * - 举报的「Now」（B5、B9）：按 id 读那一个发布者 / 任务 / 卡片（不在列表里找）；维持会做什么按它说，任务那句是
 *   「如果决定时还发布着」；打开决定之后它变了 → 面板说「变了」（举报的版本包括「Now」）。
 * - 解锁时数据库说 not_found（学生删了账号，卡片没有了，B8）：那张卡片从「锁定的卡片」里拿掉，说「这张卡片已经不存在」。
 * - 时间戳原样取字符串里的日期和时间（数据库给的是 UTC），不经过 Date。
 */
import type {
  ConnectClientError,
  ConnectResult,
  LockedHandle,
  PublisherRow,
  ReportSnapshotValue,
  ReviewLogRow,
  ReviewQuestRow,
  ReviewReportRow,
  ReviewRows,
  TalentCardRow,
} from '@/lib/connect/cloud/client';
import {
  CONNECT_LIMITS,
  CONNECT_MAX,
  CONNECT_PUBLISHER_REASONS,
  paymentFlags,
  PUBLISHER_DECISIONS_WITH_REASON,
  publisherTransition,
  QUEST_DECISIONS_WITH_REASON,
  questTransition,
  reviewPublisherRefusal,
  reviewQuestRefusal,
  reviewerQuestReasonsFor,
  suspensionDue,
  upheldReportCounts,
  type CloudQuestContentField,
  type ConnectErrorCode,
  type PublisherDecision,
  type PublisherReason,
  type PublisherStatus,
  type QuestReviewDecision,
  type ReportReason,
  type ReportTargetKind,
  type ReviewerPublisherReason,
  type ReviewerQuestReason,
  type ReviewLogAction,
  type ReviewLogTargetKind,
  type UnknownReason,
} from '@/lib/connect/cloud/rules';
import { isStrictISODate } from '@/lib/validation';
import type { ReadyIdentity } from '../access';
import { cloudErrorKey } from '../errors';
import type { CloudMessageKey } from '../messages';
import { cloudLine, isolate, type CloudLine } from '../text';

// ───────────────────────────── 读取、分页、焦点、通知 ─────────────────────────────

/**
 * 一个列表读到时的两件事（B1、B5）：有几行读不懂（没有显示），是不是读到了上限（只显示了一部分）。
 * 读不懂的行不会让整个列表读不了，页面只说一句。
 */
export interface ListNote {
  unreadable: number;
  capped: boolean;
}

/** 一次读取的状态：还在读、失败（代码）、读到了（列表还带着 ListNote）。 */
export type Loadable<T> = { kind: 'loading' } | { kind: 'error'; code: ConnectClientError } | { kind: 'ready'; value: T; note?: ListNote };

export const LOADING: { kind: 'loading' } = { kind: 'loading' };

export function loaded<T>(r: ConnectResult<T>): Loadable<T> {
  return r.ok ? { kind: 'ready', value: r.value } : { kind: 'error', code: r.code };
}

/** 读到的列表 → 行和 ListNote。 */
export function listLoaded<T>(r: ConnectResult<ReviewRows<T>>): Loadable<readonly T[]> {
  return r.ok ? { kind: 'ready', value: r.value.rows, note: { unreadable: r.value.unreadable, capped: r.value.capped } } : { kind: 'error', code: r.code };
}

/** 几次读取合在一起的 ListNote：读不懂的加起来，任何一次读到上限就算读到上限。 */
const joinNotes = (...rs: ReviewRows<unknown>[]): ListNote => ({
  unreadable: rs.reduce((n, r) => n + r.unreadable, 0),
  capped: rs.some((r) => r.capped),
});

/** 一节开头要说的：几行读不了、只显示了一部分（都没有时为空）。 */
export function listNoteLines(note: ListNote | undefined): CloudLine[] {
  if (note === undefined) return [];
  const out: CloudLine[] = [];
  if (note.unreadable > 0) out.push(cloudLine('connect.cloud.review.unreadable', { count: note.unreadable }));
  if (note.capped) out.push(cloudLine('connect.cloud.review.capped'));
  return out;
}

/** 读到了时的 ListNote。 */
export const noteOf = <T>(l: Loadable<T>): ListNote | undefined => (l.kind === 'ready' ? l.note : undefined);

/** 读到了时的值，否则 null。 */
export const valueOf = <T>(l: Loadable<T>): T | null => (l.kind === 'ready' ? l.value : null);

/** 列表一次多显示这么多条（决定 11）。 */
export const PAGE_SIZE = 20;

export interface Paged<T> {
  items: T[];
  total: number;
  more: boolean;
}

/** 前 shown 条（shown 不是正整数时按 PAGE_SIZE）。 */
export function paged<T>(all: readonly T[], shown: number): Paged<T> {
  const n = Number.isInteger(shown) && shown > 0 ? shown : PAGE_SIZE;
  return { items: all.slice(0, n), total: all.length, more: all.length > n };
}

/** 「Show more」之后的条数。 */
export const showMore = (shown: number): number => (Number.isInteger(shown) && shown > 0 ? shown : PAGE_SIZE) + PAGE_SIZE;

/** 「Showing 20 of 45.」 */
export const countLine = (shown: number, total: number): CloudLine => cloudLine('connect.cloud.review.count', { shown, total });

/** 操作之后把焦点移到哪个元素（DOM id）；n 每次加一，同一个 id 也会重新聚焦。 */
export interface FocusRequest {
  id: string;
  n: number;
}

export const focusOn = (id: string, previous: FocusRequest | null): FocusRequest => ({ id, n: (previous?.n ?? 0) + 1 });

/** 一个操作的结果：做成了（status）或问题（alert，前面有「Problem:」）。显示在 section 那一节的开头。 */
export interface Notice {
  section: ReviewSection;
  tone: 'done' | 'problem';
  line: CloudLine;
}

/** 页面的七节（每节一个 h2）。 */
export type ReviewSection = 'waiting' | 'lookup' | 'in_review' | 'published' | 'reports' | 'locked' | 'log';

export const SECTION_IDS: Readonly<Record<ReviewSection, string>> = {
  waiting: 'review-waiting',
  lookup: 'review-lookup',
  in_review: 'review-in-review',
  published: 'review-posted',
  reports: 'review-reports',
  locked: 'review-locked',
  log: 'review-log',
};

/** 一节的通知那一行的 DOM id。 */
export const noticeId = (section: ReviewSection): string => `${SECTION_IDS[section]}-notice`;

/** 发布者、锁定的卡片、审核记录：一节里一条的 DOM id，key 是那一行的号（RowKeys）或审核记录的 id（不用账号 id 或 share_handle）。 */
export const itemAnchor = (section: 'waiting' | 'lookup' | 'locked' | 'log', key: number): string => `${SECTION_IDS[section]}-${key}`;
export const questAnchor = (questId: string): string => `quest-${questId}`;
export const reportAnchor = (reportId: string): string => `report-${reportId}`;

/**
 * 发布者和锁定的卡片的号（B10）：容器每读到一个列表，就给第一次见到的行一个新的号（1、2、3……），之后不变；
 * 重读之后行的位置变了，号也不变，所以焦点不会落到别的行上。号不是账号 id 或 share_handle。
 */
export type RowKeys = ReadonlyMap<string, number>;
export const NO_ROW_KEYS: RowKeys = new Map();

type RowKind = 'publisher' | 'card';
const rowName = (kind: RowKind, id: string): string => `${kind}:${id}`;

/** 给还没有号的行号（已经有的不变）；没有新的行时原样返回。 */
export function withRowKeys(keys: RowKeys, kind: RowKind, ids: readonly string[]): RowKeys {
  const fresh = ids.map((id) => rowName(kind, id)).filter((name, i, all) => !keys.has(name) && all.indexOf(name) === i);
  if (fresh.length === 0) return keys;
  const next = new Map(keys);
  for (const name of fresh) next.set(name, next.size + 1);
  return next;
}

/** 这些发布者 / 这些锁定的卡片的号都给上。 */
export const publisherKeys = (keys: RowKeys, lists: PublisherLists): RowKeys =>
  withRowKeys(keys, 'publisher', [...lists.unverified, ...lists.verified, ...lists.suspended].map((p) => p.account_id));
export const cardKeys = (keys: RowKeys, rows: readonly LockedHandle[]): RowKeys =>
  withRowKeys(keys, 'card', rows.map((r) => r.shareHandle));

/** 一行的号（还没有时 0：不会和任何一行的 DOM id 一样）。 */
const rowKey = (keys: RowKeys, kind: RowKind, id: string): number => keys.get(rowName(kind, id)) ?? 0;

export const publisherAnchor = (section: 'waiting' | 'lookup', keys: RowKeys, accountId: string): string =>
  itemAnchor(section, rowKey(keys, 'publisher', accountId));
export const lockedAnchor = (keys: RowKeys, shareHandle: string): string => itemAnchor('locked', rowKey(keys, 'card', shareHandle));
export const logAnchor = (row: Pick<ReviewLogRow, 'id'>): string => itemAnchor('log', row.id);

// ───────────────────────────── 日期与时间 ─────────────────────────────

/** 与 lib/connect/cloud/client 检查时间戳的写法相同：日期、时、分、可选的秒和小数、时区。 */
const TIMESTAMP_PARTS = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}(?::?\d{2})?)$/;

/** 数据库给的时间戳 → 「2026-12-07 at 10:34 UTC」（不是 UTC 时写出它的时区）。不经过 Date。 */
export function timeLine(timestamp: string): CloudLine {
  const m = TIMESTAMP_PARTS.exec(timestamp);
  if (m === null) return cloudLine('connect.cloud.review.time_offset', { date: timestamp, time: '?', offset: '?' });
  const [, date, time, zone] = m;
  if (/^(Z|\+00(:?00)?)$/.test(zone)) return cloudLine('connect.cloud.review.time_utc', { date, time });
  return cloudLine('connect.cloud.review.time_offset', { date, time, offset: zone });
}

/** 截止日期早于今天（UTC）。两个都要是合法的日期；today 还不知道时不说过期（批准时数据库自己再查，connect_0004）。 */
export function deadlinePassed(deadline: string | null | undefined, today: string | null | undefined): boolean {
  return isStrictISODate(deadline) && isStrictISODate(today) && deadline < today;
}

// ───────────────────────────── 发布者 ─────────────────────────────

export interface PublisherLists {
  unverified: readonly PublisherRow[];
  verified: readonly PublisherRow[];
  suspended: readonly PublisherRow[];
}

/**
 * 三种状态各读一次，合在一起：任何一次失败 → 那个代码（按 unverified、verified、suspended 的顺序第一个）。
 * 读不懂的行加起来（B1），任何一次读到上限就说只显示了一部分。
 */
export function publisherListsOf(
  unverified: ConnectResult<ReviewRows<PublisherRow>>,
  verified: ConnectResult<ReviewRows<PublisherRow>>,
  suspended: ConnectResult<ReviewRows<PublisherRow>>,
): Loadable<PublisherLists> {
  if (!unverified.ok) return { kind: 'error', code: unverified.code };
  if (!verified.ok) return { kind: 'error', code: verified.code };
  if (!suspended.ok) return { kind: 'error', code: suspended.code };
  return {
    kind: 'ready',
    value: { unverified: unverified.value.rows, verified: verified.value.rows, suspended: suspended.value.rows },
    note: joinNotes(unverified.value, verified.value, suspended.value),
  };
}

/** 任何状态里找这个账号的发布者资料。 */
export function findPublisher(lists: PublisherLists | null, accountId: string | null): PublisherRow | null {
  if (lists === null || accountId === null) return null;
  return [...lists.unverified, ...lists.verified, ...lists.suspended].find((p) => p.account_id === accountId) ?? null;
}

/** 审核人能对每种状态做的决定（与 rules 的 publisherTransition 一致，测试核对）。 */
export const PUBLISHER_DECISIONS_BY_STATUS: Readonly<Record<PublisherStatus, readonly PublisherDecision[]>> = {
  unverified: ['verify', 'suspend'],
  verified: ['unverify', 'suspend'],
  suspended: ['reinstate'],
};

export const PUBLISHER_STATUS_KEYS: Readonly<Record<PublisherStatus, CloudMessageKey>> = {
  unverified: 'connect.cloud.review.publisher_status.unverified',
  verified: 'connect.cloud.review.publisher_status.verified',
  suspended: 'connect.cloud.review.publisher_status.suspended',
};

/** 「Look up other publishers」：看哪种状态、名称里有什么字。 */
export type LookupStatus = 'verified' | 'suspended';
export interface Lookup {
  status: LookupStatus;
  query: string;
}
export const LOOKUP_START: Lookup = { status: 'verified', query: '' };

/** 名称里含有 query（去掉首尾空白、不分大小写）的那种状态的发布者，顺序同数据库（最早改过的在前）。 */
export function lookupMatches(lists: PublisherLists, lookup: Lookup): readonly PublisherRow[] {
  const rows = lookup.status === 'suspended' ? lists.suspended : lists.verified;
  const q = lookup.query.trim().toLowerCase();
  return q === '' ? rows : rows.filter((p) => p.display_name.toLowerCase().includes(q));
}

/** 「Matching publishers: 3」 */
export const matchesLine = (count: number): CloudLine => cloudLine('connect.cloud.review.lookup.matches', { count });

/** 机构网址（以文字显示，打开之前看得到要去哪里）；是发布者写的，经 isolate。 */
export const addressLine = (url: string): CloudLine => cloudLine('connect.cloud.review.address', { url: isolate(url) });

// ───────────────────────────── 任务 ─────────────────────────────

export interface QuestLists {
  inReview: readonly ReviewQuestRow[];
  published: readonly ReviewQuestRow[];
}

export function questListsOf(
  inReview: ConnectResult<ReviewRows<ReviewQuestRow>>,
  published: ConnectResult<ReviewRows<ReviewQuestRow>>,
): Loadable<QuestLists> {
  if (!inReview.ok) return { kind: 'error', code: inReview.code };
  if (!published.ok) return { kind: 'error', code: published.code };
  return {
    kind: 'ready',
    value: { inReview: inReview.value.rows, published: published.value.rows },
    note: joinNotes(inReview.value, published.value),
  };
}

/** 两个列表里找这个任务（草稿、被拒、已下架的审核人在这里读不到）。 */
export function findQuest(lists: QuestLists | null, questId: string | null): ReviewQuestRow | null {
  if (lists === null || questId === null) return null;
  return [...lists.inReview, ...lists.published].find((q) => q.id === questId) ?? null;
}

export const payLine = (amount: number): CloudLine => cloudLine('connect.cloud.review.quest.pay', { amount });
export const hoursLine = (hours: number): CloudLine => cloudLine('connect.cloud.review.quest.hours', { hours });

/** 审核人在这里读得到的两种任务状态（「Now」那一栏）。 */
export const QUEST_STATUS_KEYS: Readonly<Record<'in_review' | 'published', CloudMessageKey>> = {
  in_review: 'connect.cloud.review.quest_status.in_review',
  published: 'connect.cloud.review.quest_status.published',
};

/** paymentFlags 查的五列，各一句「“fee” in the title」。 */
const PAYMENT_FIELD_KEYS: Partial<Record<CloudQuestContentField, CloudMessageKey>> = {
  title: 'connect.cloud.review.payment.in_title',
  goal: 'connect.cloud.review.payment.in_goal',
  eligibility: 'connect.cloud.review.payment.in_eligibility',
  schedule: 'connect.cloud.review.payment.in_schedule',
  compensation: 'connect.cloud.review.payment.in_compensation',
};

/** 任务文字里可能表示「学生要付钱」的词，一个一句（文字，不只靠颜色）。只是提醒：rules 的 paymentFlags 不懂否定。 */
export function paymentLines(quest: ReviewQuestRow): CloudLine[] {
  return paymentFlags(quest).flatMap((flag) => {
    const key = PAYMENT_FIELD_KEYS[flag.field];
    return key === undefined ? [] : [cloudLine(key, { term: flag.term })];
  });
}

/** 截止日期已过、所以不能批准（connect_0004：数据库同样拒绝，deadline_passed）。 */
export const deadlineWarningLine = (deadline: string): CloudLine => cloudLine('connect.cloud.review.quest.deadline_passed', { deadline });
/** 已发布、截止日期已过：学生的列表里已经没有它了。 */
export const deadlinePostedLine = (deadline: string): CloudLine => cloudLine('connect.cloud.review.quest.deadline_passed_posted', { deadline });

/**
 * 截止日期已过的审核中任务不能批准（connect_0004，数据库同样拒绝）：批准按钮是灰的，按钮上方是这一句（代替了以前的警告）。
 * 没有截止日期、today 还不知道（容器在读任务之前就取了今天）、或不是审核中时为 null。拒绝和移除不看截止日期。
 */
export function approveBlockedLine(quest: Pick<ReviewQuestRow, 'status' | 'deadline'>, today: string | null): CloudLine | null {
  return quest.status === 'in_review' && quest.deadline !== null && deadlinePassed(quest.deadline, today) ? deadlineWarningLine(quest.deadline) : null;
}

// ───────────────────────────── 原因（connect_0004） ─────────────────────────────

/** 发布者现在的原因（status_reason）在审核人页面上的说法：审核人可选的、自动写的，和本页不认识的。 */
export const PUBLISHER_REASON_KEYS: Readonly<Record<PublisherReason | UnknownReason, CloudMessageKey>> = {
  identity_not_confirmed: 'connect.cloud.review.reason.publisher.identity_not_confirmed',
  website_mismatch: 'connect.cloud.review.reason.publisher.website_mismatch',
  email_domain_mismatch: 'connect.cloud.review.reason.publisher.email_domain_mismatch',
  contact_person_unclear: 'connect.cloud.review.reason.publisher.contact_person_unclear',
  rules_broken: 'connect.cloud.review.reason.publisher.rules_broken',
  profile_changed: 'connect.cloud.review.reason.publisher.profile_changed',
  upheld_reports: 'connect.cloud.review.reason.publisher.upheld_reports',
  account_not_eligible: 'connect.cloud.review.reason.publisher.account_not_eligible',
  reinstated: 'connect.cloud.review.reason.publisher.reinstated',
  unknown: 'connect.cloud.review.reason.unknown',
};

/**
 * 任务的原因在审核人页面上的说法：下拉里审核人可选的，和审核记录里本页不认识的。任务现在的原因（review_reason）
 * 本页不显示：审核人只看得到审核中和已发布的任务，送审和批准都会清空它（自动写的 upheld_report 只在被移除的任务上）。
 */
export const QUEST_REASON_KEYS: Readonly<Record<ReviewerQuestReason | UnknownReason, CloudMessageKey>> = {
  missing_information: 'connect.cloud.review.reason.quest.missing_information',
  fee_or_upfront_payment: 'connect.cloud.review.reason.quest.fee_or_upfront_payment',
  source_not_official: 'connect.cloud.review.reason.quest.source_not_official',
  eligibility_unclear: 'connect.cloud.review.reason.quest.eligibility_unclear',
  not_an_opportunity: 'connect.cloud.review.reason.quest.not_an_opportunity',
  unsafe_or_inappropriate: 'connect.cloud.review.reason.quest.unsafe_or_inappropriate',
  duplicate: 'connect.cloud.review.reason.quest.duplicate',
  deadline_passed: 'connect.cloud.review.reason.quest.deadline_passed',
  unknown: 'connect.cloud.review.reason.unknown',
};

/** 审核记录里带原因的四种决定，和它们的原因各用哪一组说法。 */
const LOG_REASON_KEYS: Partial<Record<ReviewLogAction, Readonly<Record<string, CloudMessageKey>>>> = {
  unverify_publisher: PUBLISHER_REASON_KEYS,
  suspend_publisher: PUBLISHER_REASON_KEYS,
  reject_quest: QUEST_REASON_KEYS,
  remove_quest: QUEST_REASON_KEYS,
};

/**
 * 审核记录的一条说明拆成原因和说明（connect_0004：数据库把原因写在说明前面，`[原因代码]` 或 `[原因代码] 说明`）。
 * - 只看取消核验、暂停、拒绝、移除这四种（别的决定的说明原样显示，就算以 `[` 开头）；
 * - 认识的代码 → 那一句；不认识的代码 → 「本页不认识的原因」；只有原因、没有说明 → note 为 null（显示「No note」）；
 * - 不是这个样子（例如举报维持之后自动移除任务时写的说明）→ 没有原因，说明原样。
 */
export function logNoteParts(row: Pick<ReviewLogRow, 'action' | 'note'>): { reason: CloudMessageKey | null; note: string | null } {
  const keys = LOG_REASON_KEYS[row.action];
  const m = keys === undefined || row.note === null ? null : /^\[([a-z_]+)\](?: ([\s\S]*))?$/.exec(row.note);
  if (keys === undefined || m === null) return { reason: null, note: row.note };
  const reason = Object.prototype.hasOwnProperty.call(keys, m[1]) && m[1] !== 'unknown' ? keys[m[1]] : 'connect.cloud.review.reason.unknown';
  return { reason, note: m[2] ?? null };
}

// ───────────────────────────── 举报 ─────────────────────────────

export const REPORT_KIND_KEYS: Readonly<Record<ReportTargetKind, CloudMessageKey>> = {
  publisher: 'connect.cloud.review.report.kind.publisher',
  quest: 'connect.cloud.review.report.kind.quest',
  invitation: 'connect.cloud.review.report.kind.invitation',
  talent_card: 'connect.cloud.review.report.kind.talent_card',
};

export const REPORT_REASON_KEYS: Readonly<Record<ReportReason, CloudMessageKey>> = {
  asks_for_payment: 'connect.cloud.review.report.reason.asks_for_payment',
  asks_for_contact: 'connect.cloud.review.report.reason.asks_for_contact',
  misleading: 'connect.cloud.review.report.reason.misleading',
  inappropriate: 'connect.cloud.review.report.reason.inappropriate',
  impersonation: 'connect.cloud.review.report.reason.impersonation',
  spam: 'connect.cloud.review.report.reason.spam',
  other: 'connect.cloud.review.report.reason.other',
};

/** 0 → A，25 → Z，26 → AA……（举报人、锁定的卡片的编号）。 */
export function letterOf(index: number): string {
  let n = Number.isInteger(index) && index >= 0 ? index : 0;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/**
 * 每条举报的「谁举报的」：按举报人在整个列表里第一次出现的顺序编 A、B、C……（同一个人的几条举报同一个字母），
 * 自己发的说「You」，账号已删除的（reporter_id 为 null）单独一句。不显示任何账号 id。
 */
export function reporterLines(reports: readonly ReviewReportRow[], me: string): CloudLine[] {
  const letters = new Map<string, string>();
  return reports.map((r) => {
    if (r.reporter_id === null) return cloudLine('connect.cloud.review.report.reporter_deleted');
    if (r.reporter_id === me) return cloudLine('connect.cloud.review.report.reporter_you');
    let letter = letters.get(r.reporter_id);
    if (letter === undefined) {
      letter = letterOf(letters.size);
      letters.set(r.reporter_id, letter);
    }
    return cloudLine('connect.cloud.review.report.reporter', { letter });
  });
}

/**
 * 「Now」那一栏：被举报的东西现在的样子，按 id 各读一行（B5：不在列表里找，列表可能只读了一部分）。
 * 发布者：举报的发布者（publisher_id，举报发布者时也可能是 target_id）；任务：举报任务或邀请时的 quest_id（只读得到
 * 审核中和已发布的）；卡片：举报名片时的 share_handle（只读得到分享着、没锁定的）。不用读或读不到为 null。
 */
export interface NowRows {
  publisher: PublisherRow | null;
  quest: ReviewQuestRow | null;
  card: TalentCardRow | null;
}

/** 「Now」要读哪几行（id；不用读为 null）。 */
export function nowIds(report: ReviewReportRow): { publisherId: string | null; questId: string | null; shareHandle: string | null } {
  const card = report.target_kind === 'talent_card';
  return {
    publisherId: card ? null : (report.publisher_id ?? (report.target_kind === 'publisher' ? report.target_id : null)),
    questId: report.target_kind === 'quest' || report.target_kind === 'invitation' ? report.quest_id : null,
    shareHandle: card ? report.share_handle : null,
  };
}

/** 三次按 id 读的结果合在一起：任何一次失败 → 那个代码（发布者、任务、卡片的顺序）。 */
export function nowOf(
  publisher: ConnectResult<PublisherRow | null>,
  quest: ConnectResult<ReviewQuestRow | null>,
  card: ConnectResult<TalentCardRow | null>,
): Loadable<NowRows> {
  if (!publisher.ok) return { kind: 'error', code: publisher.code };
  if (!quest.ok) return { kind: 'error', code: quest.code };
  if (!card.ok) return { kind: 'error', code: card.code };
  return { kind: 'ready', value: { publisher: publisher.value, quest: quest.value, card: card.value } };
}

/**
 * 打开的一条举报的证据（一次只开一条）：举报时存下的内容（fetchReportSnapshot），和「Now」（按 id 读到的现在的样子）。
 */
export interface Evidence {
  reportId: string;
  snapshot: Loadable<ReportSnapshotValue | null>;
  now: Loadable<NowRows>;
}

/** 维持会做什么时要看的东西：这条举报的「Now」（还没读到或读不了为 null）和全部未处理的举报。 */
export interface UpholdContext {
  now: NowRows | null;
  /** 全部未处理的举报（审核人看得到的）。 */
  reports: readonly ReviewReportRow[];
}

/**
 * 「What upholding does」：按种类说维持会做什么（B9：说的是「如果决定时还是这样」，从不说一定）。
 * - talent_card：锁定卡片（还没回答的邀请被拒绝，已经接受的照旧）；不影响任何发布者。
 * - quest：任务现在已发布 → 「如果决定时还发布着就下架」（之后不能再发布）；现在没发布 → 「现在没发布，不会下架」；
 *   不知道 → 「如果发布着就下架」。
 * - invitation：邀请本身不变。
 * - 不是卡片、有发布者时：可能自动暂停发布者（数据库数被维持的举报：不同的举报人或不同的事达到
 *   CONNECT_LIMITS.upheld_reports_to_suspend）。审核人看不到全部以前的决定，所以只说「可能」；同一个发布者还有别的
 *   未处理举报、把它们都算成维持时 suspensionDue 为真，再加一句。现在已经暂停的说现在已经暂停。发布者没有账号了说没有人会被暂停。
 * - 最后：举报人只看到「已处理」，看不到决定和说明（决定 1、5）。
 */
export function upholdLines(report: ReviewReportRow, ctx: UpholdContext): CloudLine[] {
  const out: CloudLine[] = [];
  if (report.target_kind === 'talent_card') {
    out.push(cloudLine('connect.cloud.review.uphold.lock_card'));
  } else {
    if (report.target_kind === 'quest') {
      if (ctx.now === null) out.push(cloudLine('connect.cloud.review.uphold.remove_if_posted'));
      else if (ctx.now.quest?.id === report.quest_id && ctx.now.quest?.status === 'published') out.push(cloudLine('connect.cloud.review.uphold.remove_quest'));
      else out.push(cloudLine('connect.cloud.review.uphold.quest_not_posted'));
    }
    if (report.target_kind === 'invitation') out.push(cloudLine('connect.cloud.review.uphold.invitation'));
    out.push(...suspensionLines(report, ctx));
  }
  out.push(cloudLine('connect.cloud.review.uphold.reporter'));
  return out;
}

function suspensionLines(report: ReviewReportRow, ctx: UpholdContext): CloudLine[] {
  const publisherId = report.publisher_id;
  if (publisherId === null) return [cloudLine('connect.cloud.review.uphold.no_publisher')];
  const now = ctx.now?.publisher;
  if (now?.account_id === publisherId && now.status === 'suspended') return [cloudLine('connect.cloud.review.uphold.already_suspended')];
  const lines = [cloudLine('connect.cloud.review.uphold.may_suspend', { count: CONNECT_LIMITS.upheld_reports_to_suspend })];
  const sameRows = ctx.reports.filter((r) => r.publisher_id === publisherId && r.target_kind !== 'talent_card');
  const others = sameRows.filter((r) => r.id !== report.id);
  // 只是「如果这些也都维持」的估计：以前维持过的举报审核人读不到，所以这里不会说「一定」。
  const ifAllUpheld = upheldReportCounts([report, ...others].map((r) => ({ ...r, status: 'upheld' as const })));
  if (others.length > 0 && suspensionDue(ifAllUpheld)) lines.push(cloudLine('connect.cloud.review.uphold.may_suspend_others'));
  return lines;
}

// ───────────────────────────── 锁定的卡片 ─────────────────────────────

export const lockedCardLine = (index: number): CloudLine => cloudLine('connect.cloud.review.locked.card', { letter: letterOf(index) });

/**
 * 解锁时数据库说这张卡片不存在了（B8：学生删了账号或卡片，锁定的记录还在）：这一页开着时不再显示它。
 * gone 是容器记下的 share_handle（只在容器里，不进 DOM）。
 */
export function withoutGone(locked: Loadable<readonly LockedHandle[]>, gone: ReadonlySet<string>): Loadable<readonly LockedHandle[]> {
  if (locked.kind !== 'ready' || gone.size === 0) return locked;
  return { ...locked, value: locked.value.filter((row) => !gone.has(row.shareHandle)) };
}

/** 锁定时写的说明：读到的审核记录里这张卡片最新的 lock_talent（记录只读了最近的一部分，找不到时为 null）。 */
export function lockNote(handle: string, log: readonly ReviewLogRow[] | null): string | null {
  if (log === null) return null;
  const entry = log.find((row) => row.action === 'lock_talent' && row.target_kind === 'talent' && row.target_id === handle);
  return entry?.note ?? null;
}

// ───────────────────────────── 审核记录 ─────────────────────────────

/** 一次读最近的这么多条（新的在前；页面一次显示 20 条）。 */
export const LOG_LIMIT = 200;

export const logIntroLine = (): CloudLine => cloudLine('connect.cloud.review.log.intro', { max: LOG_LIMIT });

/** 读到的审核记录：读到上限不另说（开头已经说只显示最近的 LOG_LIMIT 条），读不懂的行照样说。 */
export function logLoaded(r: ConnectResult<ReviewRows<ReviewLogRow>>): Loadable<readonly ReviewLogRow[]> {
  const l = listLoaded(r);
  return l.kind === 'ready' && l.note !== undefined ? { ...l, note: { ...l.note, capped: false } } : l;
}

export const LOG_ACTION_KEYS: Readonly<Record<ReviewLogAction, CloudMessageKey>> = {
  verify_publisher: 'connect.cloud.review.log.action.verify_publisher',
  unverify_publisher: 'connect.cloud.review.log.action.unverify_publisher',
  suspend_publisher: 'connect.cloud.review.log.action.suspend_publisher',
  reinstate_publisher: 'connect.cloud.review.log.action.reinstate_publisher',
  approve_quest: 'connect.cloud.review.log.action.approve_quest',
  reject_quest: 'connect.cloud.review.log.action.reject_quest',
  remove_quest: 'connect.cloud.review.log.action.remove_quest',
  uphold_report: 'connect.cloud.review.log.action.uphold_report',
  dismiss_report: 'connect.cloud.review.log.action.dismiss_report',
  auto_suspend_publisher: 'connect.cloud.review.log.action.auto_suspend_publisher',
  lock_talent: 'connect.cloud.review.log.action.lock_talent',
  unlock_talent: 'connect.cloud.review.log.action.unlock_talent',
};

export const LOG_TARGET_KEYS: Readonly<Record<ReviewLogTargetKind, CloudMessageKey>> = {
  publisher: 'connect.cloud.review.log.target.publisher',
  quest: 'connect.cloud.review.log.target.quest',
  report: 'connect.cloud.review.log.target.report',
  talent: 'connect.cloud.review.log.target.talent',
};

/**
 * 「By」：reviewer_id 为 null → 自动（年龄段改了时数据库做的暂停）；是自己 → 你；否则 → 另一位审核人。从不显示 id。
 * 自动暂停（auto_suspend_publisher）记的是处理那条举报的审核人（第 10 条），所以说「自动，在你 / 另一位审核人维持
 * 一条举报之后」。
 */
export function logByKey(row: Pick<ReviewLogRow, 'reviewer_id' | 'action'>, me: string): CloudMessageKey {
  if (row.reviewer_id === null) return 'connect.cloud.review.log.by.automatic';
  const mine = row.reviewer_id === me;
  if (row.action === 'auto_suspend_publisher') {
    return mine ? 'connect.cloud.review.log.by.auto_after_you' : 'connect.cloud.review.log.by.auto_after_other';
  }
  return mine ? 'connect.cloud.review.log.by.you' : 'connect.cloud.review.log.by.other';
}

/** 记录的对象是页面读到的发布者或任务时，它的名称 / 标题（举报和卡片没有名字）。 */
export function logTargetName(row: Pick<ReviewLogRow, 'target_kind' | 'target_id'>, publishers: PublisherLists | null, quests: QuestLists | null): string | null {
  if (row.target_kind === 'publisher') return findPublisher(publishers, row.target_id)?.display_name ?? null;
  if (row.target_kind === 'quest') return findQuest(quests, row.target_id)?.title ?? null;
  return null;
}

// ───────────────────────────── 审核的决定 ─────────────────────────────

export type ReportDecision = 'uphold' | 'dismiss';

/** 要做的决定和它的对象（id 只在容器里用来找这一行、发给数据库，不放进 DOM）。 */
export type DecisionTarget =
  | { kind: 'publisher'; section: 'waiting' | 'lookup'; id: string; decision: PublisherDecision }
  | { kind: 'quest'; section: 'in_review' | 'published'; id: string; decision: QuestReviewDecision }
  | { kind: 'report'; id: string; decision: ReportDecision }
  | { kind: 'unlock'; id: string };

export type DecisionName = PublisherDecision | QuestReviewDecision | ReportDecision | 'unlock';

export const decisionName = (target: DecisionTarget): DecisionName => (target.kind === 'unlock' ? 'unlock' : target.decision);

/** 同一个对象（同一行），不管是哪个决定。 */
export const sameItem = (a: DecisionTarget, b: DecisionTarget): boolean => a.kind === b.kind && a.id === b.id;

/** 决定的结果显示在哪一节。 */
export function sectionOf(target: DecisionTarget): ReviewSection {
  switch (target.kind) {
    case 'publisher':
    case 'quest':
      return target.section;
    case 'report':
      return 'reports';
    case 'unlock':
      return 'locked';
  }
}

/** 打开的决定（一次只开一个）。 */
export interface DecisionState {
  target: DecisionTarget;
  /** 这一行所在卡片的 DOM id（打开它的按钮、问题、说明框都从这里拼）。 */
  anchor: string;
  /** 打开时（以及最近一次重读后）看到的这一行的版本（比较「变没变」用）。 */
  version: string;
  /** checking：正在重读这一行，还不能确认；ready：面板上方显示的就是刚读到的这一行。 */
  phase: 'checking' | 'ready';
  /** 发给数据库的「看到的那一版」（verify 的 updated_at、approve / reject 的 submitted_at，原样）；其余为 null。 */
  seen: string | null;
  /** 重读后发现和打开时不一样，或者数据库说 stale：面板里说一句，请审核人再看一遍。 */
  changed: boolean;
  /** 下拉里选的原因（connect_0004）；还没选、或这个决定不要原因时为 ''。 */
  reason: string;
  note: string;
  problem: CloudLine | null;
}

/** 页面读到的数据（没读到为 null），找「这一行现在怎样」用。 */
export interface ReviewLists {
  publishers: PublisherLists | null;
  quests: QuestLists | null;
  reports: readonly ReviewReportRow[] | null;
  locked: readonly LockedHandle[] | null;
  lookup: Lookup;
  /** 发布者和锁定的卡片的号（DOM id 用）。 */
  keys: RowKeys;
  /** 打开的证据（举报的决定只在它的证据打开时才能做；版本包括它的「Now」）。 */
  evidence: Evidence | null;
}

/**
 * 举报的「Now」的版本（审核 R2-7）：只有会改变维持结果的东西——发布者的状态、任务的状态（审核中 / 已发布 / 不在了）、
 * 卡片在不在。被举报的人改了别的（简介、标题、updated_at……）不算变了，不会让审核人一直确认不了。
 * 还在读、读不了 → 一个记号（之后读到了就算变了；还在读时不能打开决定，见 reportNowLoading）。
 */
function nowVersion(evidence: Evidence | null, reportId: string): string {
  if (evidence === null || evidence.reportId !== reportId) return '-';
  const now = evidence.now;
  if (now.kind !== 'ready') return now.kind;
  const { publisher, quest, card } = now.value;
  return [publisher?.status ?? 'no publisher', quest?.status ?? 'no quest', card === null ? 'no card' : 'card'].join('|');
}

/** R2-6：这条举报的证据开着，而它的「Now」还在读：维持 / 驳回还不能打开（页面说为什么）。 */
export const reportNowLoading = (evidence: Evidence | null, reportId: string): boolean =>
  evidence !== null && evidence.reportId === reportId && evidence.now.kind === 'loading';

/** 这一行现在在页面上的哪里（卡片的 DOM id）、版本、给数据库的「看到的那一版」。 */
export interface CurrentRow {
  anchor: string;
  version: string;
  seen: string | null;
  /** 显示在问题里的名字（发布者名称、任务标题）；举报和卡片没有。 */
  name: string | null;
}

/**
 * 决定的对象现在在不在它那一节（发布者还在那个状态、任务还在那个列表、举报还没处理、卡片还锁着），在的话是哪一张卡片。
 * 发布者的「看到的那一版」只有 verify 用（updated_at），任务只有 approve / reject 用（submitted_at）：原样的字符串。
 */
export function currentRow(target: DecisionTarget, lists: ReviewLists): CurrentRow | null {
  switch (target.kind) {
    case 'publisher': {
      if (lists.publishers === null) return null;
      const rows = target.section === 'waiting' ? lists.publishers.unverified : lookupMatches(lists.publishers, lists.lookup);
      const p = rows.find((row) => row.account_id === target.id);
      if (p === undefined || publisherTransition(p.status, target.decision) === null) return null;
      return {
        anchor: publisherAnchor(target.section, lists.keys, p.account_id),
        version: `${p.status}|${p.updated_at}`,
        seen: target.decision === 'verify' ? p.updated_at : null,
        name: p.display_name,
      };
    }
    case 'quest': {
      if (lists.quests === null) return null;
      const rows = target.section === 'in_review' ? lists.quests.inReview : lists.quests.published;
      const q = rows.find((row) => row.id === target.id);
      if (q === undefined || questTransition(q.status, target.decision) === null) return null;
      return {
        anchor: questAnchor(q.id),
        version: `${q.status}|${q.submitted_at ?? ''}|${q.updated_at}|${q.publisher?.status ?? ''}`,
        seen: target.decision === 'remove' ? null : q.submitted_at,
        name: q.title,
      };
    }
    case 'report': {
      // B9：版本包括「Now」（任务、发布者、卡片现在的样子），它们变了，面板就说「变了」。
      const r = lists.reports?.find((row) => row.id === target.id);
      return r === undefined ? null : { anchor: reportAnchor(r.id), version: `${r.status}|${nowVersion(lists.evidence, r.id)}`, seen: null, name: null };
    }
    case 'unlock': {
      const row = lists.locked?.find((l) => l.shareHandle === target.id);
      return row === undefined ? null : { anchor: lockedAnchor(lists.keys, row.shareHandle), version: row.lockedAt, seen: null, name: null };
    }
  }
}

export type RecheckOutcome = { kind: 'ready'; state: DecisionState } | { kind: 'gone'; line: CloudLine };

/**
 * 重读之后：这一行不在了（或这个决定在它现在的状态下不能做）→ 关掉面板，说为什么；还在 → 面板显示它，版本和上一次
 * 看到的不一样（或数据库说 stale）时说「变了，请再看一遍」。说明框里写的字留着。
 */
export function recheckOutcome(decision: DecisionState, lists: ReviewLists, stale: boolean): RecheckOutcome {
  const now = currentRow(decision.target, lists);
  if (now === null) return { kind: 'gone', line: goneLine(decision.target, lists) };
  return {
    kind: 'ready',
    state: {
      ...decision,
      anchor: now.anchor,
      version: now.version,
      phase: 'ready',
      seen: now.seen,
      changed: stale || now.version !== decision.version,
    },
  };
}

function goneLine(target: DecisionTarget, lists: ReviewLists): CloudLine {
  switch (target.kind) {
    case 'publisher':
      return findPublisher(lists.publishers, target.id) === null
        ? cloudLine('connect.cloud.review.problem.not_available')
        : cloudLine('connect.cloud.review.problem.publisher_changed');
    case 'quest':
      return cloudLine('connect.cloud.review.problem.quest_moved');
    case 'report':
      return cloudLine('connect.cloud.review.problem.report_handled');
    case 'unlock':
      return cloudLine('connect.cloud.review.problem.already_unlocked');
  }
}

/** 打开一个决定：先是 checking（容器接着重读这一行）。 */
export function openDecision(target: DecisionTarget, now: CurrentRow): DecisionState {
  return { target, anchor: now.anchor, version: now.version, phase: 'checking', seen: null, changed: false, reason: '', note: '', problem: null };
}

/**
 * 这个决定要不要写说明（同数据库，connect_0004 起）：恢复发布者（reinstate，第二轮：没有原因代码，说明是唯一的理由记录）、
 * 举报的维持 / 驳回和解锁必须写；发布者和任务的其余决定都可以不写（要原因的那几个选原因）。
 */
export const noteRequired = (target: DecisionTarget): boolean =>
  target.kind === 'report' || target.kind === 'unlock' || (target.kind === 'publisher' && target.decision === 'reinstate');

/** 原因下拉里的一项：发给数据库的值和它的说法。 */
export interface ReasonOption {
  value: string;
  label: CloudMessageKey;
}

/**
 * 这个决定的原因下拉（connect_0004）：取消核验、暂停（发布者）和拒绝、移除（任务）是审核人可选的那几项，按 rules 的顺序
 * （任务按 reviewerQuestReasonsFor：deadline_passed 只在拒绝的下拉里）；自动写的原因不在里面。别的决定不要原因：空的。
 */
export function reasonOptions(target: DecisionTarget): readonly ReasonOption[] {
  if (target.kind === 'publisher' && PUBLISHER_DECISIONS_WITH_REASON.includes(target.decision)) {
    return CONNECT_PUBLISHER_REASONS.reviewer.map((value) => ({ value, label: PUBLISHER_REASON_KEYS[value] }));
  }
  if (target.kind === 'quest' && QUEST_DECISIONS_WITH_REASON.includes(target.decision)) {
    return reviewerQuestReasonsFor(target.decision).map((value) => ({ value, label: QUEST_REASON_KEYS[value] }));
  }
  return [];
}

/** 这个决定必须选原因（下拉出现、标明必须选）。 */
export const reasonRequired = (target: DecisionTarget): boolean => reasonOptions(target).length > 0;

/**
 * 面板里的问题说的是哪个控件：原因没选 → reason；说明没写、太长 → note；别的问题（例如不知道做没做成）→ null。
 * 那个控件标 aria-invalid；改了那个控件之后，这一句问题不再显示（容器）。
 */
export function problemField(problem: CloudLine | null): 'reason' | 'note' | null {
  switch (problem?.key) {
    case 'connect.cloud.error.reason_required':
      return 'reason';
    case 'connect.cloud.review.note.required':
    case 'connect.cloud.review.note.too_long':
      return 'note';
    default:
      return null;
  }
}

const pick = <T extends string>(list: readonly T[], value: string): T | null => ((list as readonly string[]).includes(value) ? (value as T) : null);

/** 发给数据库的发布者原因：要原因的决定发选中的那一项（还没选 → null，发送之前的检查说 reason_required）；别的决定发 null。 */
export const publisherReasonToSend = (decision: PublisherDecision, reason: string): ReviewerPublisherReason | null =>
  PUBLISHER_DECISIONS_WITH_REASON.includes(decision) ? pick(CONNECT_PUBLISHER_REASONS.reviewer, reason) : null;

/** 发给数据库的任务原因（同上：拒绝、移除发选中的那一项，批准发 null；移除不能选的 deadline_passed 也发 null）。 */
export const questReasonToSend = (decision: QuestReviewDecision, reason: string): ReviewerQuestReason | null =>
  QUEST_DECISIONS_WITH_REASON.includes(decision) ? pick(reviewerQuestReasonsFor(decision), reason) : null;

/** Postgres btrim：只去首尾空格。 */
const btrim = (s: string): string => s.replace(/^ +| +$/g, '');

/** 发出去的说明：只有空格时为 null（数据库同样当作没写），否则原样。 */
export const noteToSend = (note: string): string | null => (btrim(note) === '' ? null : note);

/** 举报与解锁的说明（rules 没有它们的检查）：同数据库，必须写、去掉首尾空格后最多 1000 个字符。 */
function noteRefusal(note: string, required: boolean): ConnectErrorCode | null {
  if (required && btrim(note) === '') return 'note_required';
  if (Array.from(btrim(note)).length > CONNECT_MAX.review_note) return 'invalid_input';
  return null;
}

/**
 * 发送之前的检查（与数据库同一套规则，数据库再查一次）。不会被拒绝时为 null。
 * - 发布者：rules 的 reviewPublisherRefusal（重读到的这一行、看到的 updated_at、选的原因）。审核人读不到别人账号的
 *   年龄段，所以这里按成年传入：这一步永远不会说 adults_only，由数据库判断。
 * - 任务：rules 的 reviewQuestRefusal（重读到的这一行、看到的 submitted_at、选的原因、发布者现在的状态、截止日期和
 *   today）。today 为 null 时（还没读任务，也就不会有打开的任务决定）按数据库的规则拒绝批准。
 * - 要原因的决定没选原因 → reason_required：什么都不发。
 * - 举报：自己发的不能处理（own_record）；说明必须写。解锁：说明必须写。
 */
export function decisionRefusal(decision: DecisionState, me: ReadyIdentity, lists: ReviewLists, today: string | null): ConnectErrorCode | null {
  const target = decision.target;
  switch (target.kind) {
    case 'publisher': {
      const row = findPublisher(lists.publishers, target.id);
      return reviewPublisherRefusal({
        isReviewer: me.reviewer === true,
        ownRecord: target.id === me.accountId,
        publisher: row === null ? null : { status: row.status, updated_at: row.updated_at },
        ageBand: '18_plus',
        decision: target.decision,
        reason: publisherReasonToSend(target.decision, decision.reason),
        note: noteToSend(decision.note),
        seenUpdatedAt: decision.seen,
      });
    }
    case 'quest': {
      const row = findQuest(lists.quests, target.id);
      return reviewQuestRefusal({
        isReviewer: me.reviewer === true,
        quest: row === null ? null : { status: row.status, submitted_at: row.submitted_at },
        ownRecord: row !== null && row.publisher_id === me.accountId,
        decision: target.decision,
        reason: questReasonToSend(target.decision, decision.reason),
        note: noteToSend(decision.note),
        seenSubmittedAt: decision.seen,
        publisherStatus: row?.publisher?.status ?? null,
        deadline: row?.deadline ?? null,
        today: today ?? '',
      });
    }
    case 'report': {
      if (me.reviewer !== true) return 'not_reviewer';
      const row = lists.reports?.find((r) => r.id === target.id) ?? null;
      if (row === null) return 'not_found';
      if (row.reporter_id === me.accountId) return 'own_record';
      return noteRefusal(decision.note, true);
    }
    case 'unlock':
      return me.reviewer !== true ? 'not_reviewer' : noteRefusal(decision.note, true);
  }
}

/**
 * 被拒绝（发送之前的检查或数据库）时的一句。own_record 与 not_found 同一句（第 24 条）；解锁的 not_found 是
 * 「这张卡片已经不存在」（B8：学生删了账号或卡片），bad_transition 是「已经解锁了」；说明的问题、发布者没核实
 * （不能通过任务）各有一句；其余用共用的「写」的说法。
 */
export function refusalLine(code: ConnectClientError, target: DecisionTarget): CloudLine {
  switch (code) {
    case 'not_found':
      return target.kind === 'unlock' ? cloudLine('connect.cloud.review.problem.card_gone') : cloudLine('connect.cloud.review.problem.not_available');
    case 'own_record':
      return cloudLine('connect.cloud.review.problem.not_available');
    case 'bad_transition':
      return target.kind === 'unlock'
        ? cloudLine('connect.cloud.review.problem.already_unlocked')
        : cloudLine('connect.cloud.review.problem.changed_state');
    case 'note_required':
      return cloudLine('connect.cloud.review.note.required');
    case 'invalid_input':
      return cloudLine('connect.cloud.review.note.too_long', { max: CONNECT_MAX.review_note });
    case 'not_verified':
      return cloudLine('connect.cloud.review.problem.not_verified');
    default:
      return cloudLine(cloudErrorKey(code, 'write'));
  }
}

/**
 * 打开这个决定之前就知道不能做：截止日期已过的审核中任务不能批准（按钮是灰的，approveBlockedLine；容器同样不打开）。
 */
export function decisionBlocked(target: DecisionTarget, lists: ReviewLists, today: string | null): boolean {
  if (target.kind !== 'quest' || target.decision !== 'approve') return false;
  const row = findQuest(lists.quests, target.id);
  return row !== null && approveBlockedLine(row, today) !== null;
}

/**
 * 这些代码说明这一行已经不是面板上那样了：关掉面板，在那一节说一句，重读。deadline_passed（connect_0004：批准时
 * 截止日期已经过了，页面自己的检查或数据库）也一样：重读之后卡片上批准是灰的，旁边说为什么。
 */
export const closesDecision = (code: ConnectClientError): boolean =>
  code === 'own_record' || code === 'not_found' || code === 'bad_transition' || code === 'deadline_passed';

/** 解锁时数据库说 not_found：这张卡片不存在了，容器把它记进 gone（withoutGone）。 */
export const cardGone = (code: ConnectClientError, target: DecisionTarget): boolean => code === 'not_found' && target.kind === 'unlock';

/** 卡片上打开这个决定的按钮文字。 */
export const DECISION_BUTTON_KEYS: Readonly<Record<DecisionName, CloudMessageKey>> = {
  verify: 'connect.cloud.review.decision.verify',
  unverify: 'connect.cloud.review.decision.unverify',
  suspend: 'connect.cloud.review.decision.suspend',
  reinstate: 'connect.cloud.review.decision.reinstate',
  approve: 'connect.cloud.review.decision.approve',
  reject: 'connect.cloud.review.decision.reject',
  remove: 'connect.cloud.review.decision.remove',
  uphold: 'connect.cloud.review.decision.uphold',
  dismiss: 'connect.cloud.review.decision.dismiss',
  unlock: 'connect.cloud.review.decision.unlock',
};

/** 面板里说这个决定会怎样（白话，不许诺结果）。 */
export const DECISION_EFFECT_KEYS: Readonly<Record<DecisionName, CloudMessageKey>> = {
  verify: 'connect.cloud.review.effect.verify',
  unverify: 'connect.cloud.review.effect.unverify',
  suspend: 'connect.cloud.review.effect.suspend',
  reinstate: 'connect.cloud.review.effect.reinstate',
  approve: 'connect.cloud.review.effect.approve',
  reject: 'connect.cloud.review.effect.reject',
  remove: 'connect.cloud.review.effect.remove',
  uphold: 'connect.cloud.review.effect.uphold',
  dismiss: 'connect.cloud.review.effect.dismiss',
  unlock: 'connect.cloud.review.effect.unlock',
};

/** 确认按钮。 */
export const DECISION_YES_KEYS: Readonly<Record<DecisionName, CloudMessageKey>> = {
  verify: 'connect.cloud.review.yes.verify',
  unverify: 'connect.cloud.review.yes.unverify',
  suspend: 'connect.cloud.review.yes.suspend',
  reinstate: 'connect.cloud.review.yes.reinstate',
  approve: 'connect.cloud.review.yes.approve',
  reject: 'connect.cloud.review.yes.reject',
  remove: 'connect.cloud.review.yes.remove',
  uphold: 'connect.cloud.review.yes.uphold',
  dismiss: 'connect.cloud.review.yes.dismiss',
  unlock: 'connect.cloud.review.yes.unlock',
};

const QUESTION_KEYS: Readonly<Record<DecisionName, CloudMessageKey>> = {
  verify: 'connect.cloud.review.question.verify',
  unverify: 'connect.cloud.review.question.unverify',
  suspend: 'connect.cloud.review.question.suspend',
  reinstate: 'connect.cloud.review.question.reinstate',
  approve: 'connect.cloud.review.question.approve',
  reject: 'connect.cloud.review.question.reject',
  remove: 'connect.cloud.review.question.remove',
  uphold: 'connect.cloud.review.question.uphold',
  dismiss: 'connect.cloud.review.question.dismiss',
  unlock: 'connect.cloud.review.question.unlock',
};

const DONE_KEYS: Readonly<Record<DecisionName, CloudMessageKey>> = {
  verify: 'connect.cloud.review.done.verify',
  unverify: 'connect.cloud.review.done.unverify',
  suspend: 'connect.cloud.review.done.suspend',
  reinstate: 'connect.cloud.review.done.reinstate',
  approve: 'connect.cloud.review.done.approve',
  reject: 'connect.cloud.review.done.reject',
  remove: 'connect.cloud.review.done.remove',
  uphold: 'connect.cloud.review.done.uphold',
  dismiss: 'connect.cloud.review.done.dismiss',
  unlock: 'connect.cloud.review.done.unlock',
};

/** 带名字的句子：发布者和任务的问题与结果有 {name}（用户打的字，经 isolate）；举报和卡片没有。 */
const named = (key: CloudMessageKey, target: DecisionTarget, name: string | null): CloudLine =>
  target.kind === 'publisher' || target.kind === 'quest' ? cloudLine(key, { name: isolate(name ?? '') }) : cloudLine(key);

/** 面板的问题（「Verify ⁨Riverside Robotics Club⁩?」）。 */
export const questionLine = (target: DecisionTarget, name: string | null): CloudLine => named(QUESTION_KEYS[decisionName(target)], target, name);

/** 做成了之后那一节的通知。 */
export const doneLine = (target: DecisionTarget, name: string | null): CloudLine => named(DONE_KEYS[decisionName(target)], target, name);

/** 说明框下面的提示（上限、谁看得到）。 */
export const noteHintLine = (): CloudLine => cloudLine('connect.cloud.review.note.hint', { max: CONNECT_MAX.review_note });

// ───────────────────────────── 决定面板与按钮的 DOM id ─────────────────────────────

export const decisionButtonId = (anchor: string, name: DecisionName): string => `${anchor}-${name}`;
export const decisionFormId = (anchor: string): string => `${anchor}-decision`;
export const decisionQuestionId = (anchor: string): string => `${decisionFormId(anchor)}-question`;
export const decisionProblemId = (anchor: string): string => `${decisionFormId(anchor)}-problem`;
export const decisionChangedId = (anchor: string): string => `${decisionFormId(anchor)}-changed`;
/** 决定按钮还不能按的原因（R2-6）。 */
export const decisionWaitId = (anchor: string): string => `${anchor}-decision-wait`;
/** 不能做的那个决定的原因（connect_0004：截止日期已过的批准）。 */
export const decisionBlockedId = (anchor: string): string => `${anchor}-decision-blocked`;

/** 举报「Look at the evidence」的按钮和展开的那一块。 */
export const evidenceButtonId = (anchor: string): string => `${anchor}-evidence-open`;
export const evidenceId = (anchor: string): string => `${anchor}-evidence`;

// ───────────────────────────── 视图的数据与操作 ─────────────────────────────

/** 视图画页面要的全部数据（容器给的普通值）。 */
export interface ReviewData {
  /** 今天（UTC，容器在 effect 里用 ../today 取）；还不知道时为 null。 */
  today: string | null;
  publishers: Loadable<PublisherLists>;
  quests: Loadable<QuestLists>;
  reports: Loadable<readonly ReviewReportRow[]>;
  /** 锁定的卡片（已经不存在的拿掉了，B8）。 */
  locked: Loadable<readonly LockedHandle[]>;
  log: Loadable<readonly ReviewLogRow[]>;
  /** 发布者和锁定的卡片的号（B10，DOM id 用）。 */
  keys: RowKeys;
  evidence: Evidence | null;
  lookup: Lookup;
  /** 每一节现在显示多少条。 */
  shown: Readonly<Record<ReviewSection, number>>;
  decision: DecisionState | null;
  notice: Notice | null;
  /** 有写的请求在进行：按钮暂不可用。 */
  busy: boolean;
  focus: FocusRequest | null;
}

export const SHOWN_START: Readonly<Record<ReviewSection, number>> = {
  waiting: PAGE_SIZE,
  lookup: PAGE_SIZE,
  in_review: PAGE_SIZE,
  published: PAGE_SIZE,
  reports: PAGE_SIZE,
  locked: PAGE_SIZE,
  log: PAGE_SIZE,
};

/**
 * 「Show more」之后焦点去的那一条（这一节现在显示 shown 条，第 shown 条就是第一条新的）的 DOM id；没有这一条时为 null。
 */
export function firstNewItemId(section: ReviewSection, lists: ReviewLists, log: readonly ReviewLogRow[] | null, shown: number): string | null {
  const at = <T>(rows: readonly T[] | null | undefined): T | null => (rows !== null && rows !== undefined && shown < rows.length ? rows[shown] : null);
  switch (section) {
    case 'waiting': {
      const p = at(lists.publishers?.unverified);
      return p === null ? null : publisherAnchor('waiting', lists.keys, p.account_id);
    }
    case 'lookup': {
      const p = lists.publishers === null ? null : at(lookupMatches(lists.publishers, lists.lookup));
      return p === null ? null : publisherAnchor('lookup', lists.keys, p.account_id);
    }
    case 'in_review': {
      const q = at(lists.quests?.inReview);
      return q === null ? null : questAnchor(q.id);
    }
    case 'published': {
      const q = at(lists.quests?.published);
      return q === null ? null : questAnchor(q.id);
    }
    case 'reports': {
      const r = at(lists.reports);
      return r === null ? null : reportAnchor(r.id);
    }
    case 'locked': {
      const row = at(lists.locked);
      return row === null ? null : lockedAnchor(lists.keys, row.shareHandle);
    }
    case 'log': {
      const row = at(log);
      return row === null ? null : logAnchor(row);
    }
  }
}

/** 可以单独重读的五样（读失败时的「Try again」）。 */
export type ReloadArea = 'publishers' | 'quests' | 'reports' | 'locked' | 'log';

/** 决定面板的操作。 */
export interface DecisionActions {
  ask: (target: DecisionTarget) => void;
  /** 原因下拉选了一项（connect_0004）。 */
  reason: (value: string) => void;
  note: (text: string) => void;
  cancel: () => void;
  /** 确认（面板的提交按钮）。不叫 confirm：../source.test.ts 不许源码里出现 confirm(（window.confirm）。 */
  decide: () => void;
}

/** 视图调用的全部操作（容器给）。 */
export interface ReviewActions extends DecisionActions {
  reload: (area: ReloadArea) => void;
  showMore: (section: ReviewSection) => void;
  lookupStatus: (status: LookupStatus) => void;
  lookupQuery: (query: string) => void;
  openEvidence: (reportId: string) => void;
  closeEvidence: () => void;
}

/**
 * /connect/cloud/quests 的纯呈现函数（不读浏览器、不读时钟、不碰 Supabase），也给 ../sharing 用的几样：
 * 「一次 20 条」、举报表单（任务 / 发布者 / 邀请）、「你的举报」、一个读取的状态（Loadable）、焦点请求、通知。
 *
 * - 举报：先看理由选了没有、说明长不长，再用 rules 的 fileReportRefusal（种类、可见、是不是自己的、每天上限）。
 *   看得到的东西才有举报按钮（targetVisible = true）；同一目标已有未处理的举报只有数据库知道（自己的举报读不到 target_id），
 *   所以 alreadyReported = false，由数据库回答 already_reported。今天的计数读不到时按 0 交给数据库判断。
 * - 「你的举报」只有 Open / Closed（决定 5），不说维持还是驳回，也没有审核人的理由（决定 1）。
 * - DOM 的 id 只用任务 id、邀请 id 或序号拼，从不用任何账号 id（发布者的账号 id 只作为举报目标发给数据库）。
 * - 日期原样显示 YYYY-MM-DD（时间戳取前 10 个字符，数据库给的是 UTC）；不经过 Date。
 */
import type { ConnectClientError, OwnReportRow, PublishedQuestRow } from '@/lib/connect/cloud/client';
import {
  CONNECT_LIMITS,
  CONNECT_MAX,
  REPORT_REASONS,
  fileReportRefusal,
  type ReportReason,
  type ReportTargetKind,
} from '@/lib/connect/cloud/rules';
import { cloudErrorKey } from '../errors';
import type { CloudMessageKey } from '../messages';
import { cloudLine, isolate, type CloudLine } from '../text';

// ───────────────────────────── 读取、分页、焦点、通知 ─────────────────────────────

/** 一次读取的状态：还在读、失败（代码）、读到了。 */
export type Loadable<T> = { kind: 'loading' } | { kind: 'error'; code: ConnectClientError } | { kind: 'ready'; value: T };

export const LOADING: { kind: 'loading' } = { kind: 'loading' };

export function loaded<T>(r: { ok: true; value: T } | { ok: false; code: ConnectClientError }): Loadable<T> {
  return r.ok ? { kind: 'ready', value: r.value } : { kind: 'error', code: r.code };
}

/** 列表一次多显示这么多条（决定 11：没有分页函数，页面自己「Show more」）。 */
export const PAGE_SIZE = 20;

export interface Paged<T> {
  items: T[];
  total: number;
  /** 还有没显示的。 */
  more: boolean;
}

/** 前 shown 条（shown 不是正整数时按 PAGE_SIZE）。 */
export function paged<T>(all: readonly T[], shown: number): Paged<T> {
  const n = Number.isInteger(shown) && shown > 0 ? shown : PAGE_SIZE;
  return { items: all.slice(0, n), total: all.length, more: all.length > n };
}

/** 「Show more」之后的条数。 */
export const showMore = (shown: number): number => (Number.isInteger(shown) && shown > 0 ? shown : PAGE_SIZE) + PAGE_SIZE;

/** 「Showing 20 of 45 quests.」这一类的句子（shown = 现在显示的条数）。 */
export const countLine = (key: CloudMessageKey, shown: number, total: number): CloudLine => cloudLine(key, { shown, total });

/** 操作之后把焦点移到哪个元素（DOM id）；n 每次加一，同一个 id 也会重新聚焦。 */
export interface FocusRequest {
  id: string;
  n: number;
}

export const focusOn = (id: string, previous: FocusRequest | null): FocusRequest => ({ id, n: (previous?.n ?? 0) + 1 });

/** 一个操作的结果：做成了（status）或问题（alert，前面有「Problem:」）。anchor = 显示在哪里（DOM id 的前缀）。 */
export interface Notice {
  anchor: string;
  tone: 'done' | 'problem';
  line: CloudLine;
}

export const doneNotice = (anchor: string, key: CloudMessageKey): Notice => ({ anchor, tone: 'done', line: cloudLine(key) });

/** 失败的写操作：每个代码一句（error / bad_response 说「不知道做没做成」）。 */
export const problemNotice = (anchor: string, code: ConnectClientError): Notice => ({
  anchor,
  tone: 'problem',
  line: cloudLine(cloudErrorKey(code, 'write')),
});

/** 通知那一行的 DOM id。 */
export const noticeId = (anchor: string): string => `${anchor}-notice`;

/**
 * 一节（section）的标题（h2，tabIndex=-1）的 DOM id。读失败后按「Try again」时焦点移到这里（审核 A 的 L7：
 * 按钮随即消失，焦点不能掉到 body 上）。
 */
export const headingId = (sectionId: string): string => `${sectionId}-heading`;

/** 时间戳（数据库给的 ISO 字符串，UTC）→ 日期 YYYY-MM-DD；形状不对时原样。 */
export const dateOf = (timestamp: string): string => (/^\d{4}-\d{2}-\d{2}/.test(timestamp) ? timestamp.slice(0, 10) : timestamp);

// ───────────────────────────── 任务卡片 ─────────────────────────────

/** 一个任务卡片的 DOM id（「Show more」之后焦点去第一条新的）。 */
export const questAnchor = (questId: string): string => `quest-${questId}`;

export function datesLine(q: Pick<PublishedQuestRow, 'start_date' | 'end_date'>): CloudLine {
  if (q.start_date !== null && q.end_date !== null) return cloudLine('connect.cloud.quests.dates.range', { start: q.start_date, end: q.end_date });
  if (q.start_date !== null) return cloudLine('connect.cloud.quests.dates.from', { start: q.start_date });
  if (q.end_date !== null) return cloudLine('connect.cloud.quests.dates.until', { end: q.end_date });
  return cloudLine('connect.cloud.quests.dates.none');
}

export const hoursLine = (q: Pick<PublishedQuestRow, 'hours_per_week'>): CloudLine | null =>
  q.hours_per_week === null ? null : cloudLine('connect.cloud.quests.hours', { hours: q.hours_per_week });

export const payLine = (q: Pick<PublishedQuestRow, 'pay_usd'>): CloudLine | null =>
  q.pay_usd === null ? null : cloudLine('connect.cloud.quests.pay', { amount: q.pay_usd });

/** 官方链接的地址（学生在打开之前能看到要去哪里）；地址是发布者写的，经 isolate。 */
export const linkAddressLine = (url: string): CloudLine => cloudLine('connect.cloud.quests.link_address', { url: isolate(url) });

/** 「Before you apply」的最后一句：13–17 岁说和家长、监护人或老师谈，成年说和信任的人谈。 */
export const talkKey = (adult: boolean): CloudMessageKey =>
  adult ? 'connect.cloud.quests.before.talk_18_plus' : 'connect.cloud.quests.before.talk_13_17';

// ───────────────────────────── 举报 ─────────────────────────────

/** 学生页面上能举报的三种（talent_card 只有发布者的页面有）。 */
export type StudentReportKind = Extract<ReportTargetKind, 'quest' | 'publisher' | 'invitation'>;

/** 举报的对象。id 只发给数据库，不显示，也不放进 DOM。 */
export interface ReportTarget {
  kind: StudentReportKind;
  /** quest → 任务 id；publisher → 发布者的账号 id；invitation → 邀请 id。 */
  id: string;
  /** 表单所在的卡片（任务卡片或邀请）的 DOM id。 */
  anchor: string;
  /** 举报人自己的任务或发布者记录（rules 的 own_record；邀请不看这一项）。 */
  own: boolean;
}

/** 打开的举报表单（一次只开一个）。problem 是发送前检查或数据库给的问题句子。 */
export interface ReportForm {
  target: ReportTarget;
  reason: ReportReason | null;
  details: string;
  problem: CloudLine | null;
}

export const openReportForm = (target: ReportTarget): ReportForm => ({ target, reason: null, details: '', problem: null });

/** 举报表单的操作（容器给，视图调用）。 */
export interface ReportActions {
  /** 打开这个目标的表单（关掉别的）。 */
  open: (target: ReportTarget) => void;
  reason: (reason: ReportReason) => void;
  details: (text: string) => void;
  cancel: () => void;
  submit: () => void;
}

/** 视图画举报表单需要的状态。 */
export interface ReportState {
  form: ReportForm | null;
  /** 今天（UTC）已经提交的举报数；读不到时为 null。 */
  reportedToday: number | null;
  /** 有请求在进行：按钮暂不可用。 */
  busy: boolean;
}

/** 表单的 DOM id（同一张卡片上的「举报任务」和「举报发布者」是两个）。 */
export const reportFormId = (target: Pick<ReportTarget, 'anchor' | 'kind'>): string => `${target.anchor}-report-${target.kind}`;

/** 打开表单的那个按钮的 DOM id（取消之后焦点回到它）。 */
export const reportButtonId = (target: Pick<ReportTarget, 'anchor' | 'kind'>): string => `${reportFormId(target)}-open`;

export const sameTarget = (a: Pick<ReportTarget, 'anchor' | 'kind'> | null | undefined, b: Pick<ReportTarget, 'anchor' | 'kind'>): boolean =>
  a !== null && a !== undefined && a.anchor === b.anchor && a.kind === b.kind;

export const REPORT_REASON_KEYS: Readonly<Record<ReportReason, CloudMessageKey>> = {
  asks_for_payment: 'connect.cloud.quests.report.reason.asks_for_payment',
  asks_for_contact: 'connect.cloud.quests.report.reason.asks_for_contact',
  misleading: 'connect.cloud.quests.report.reason.misleading',
  inappropriate: 'connect.cloud.quests.report.reason.inappropriate',
  impersonation: 'connect.cloud.quests.report.reason.impersonation',
  spam: 'connect.cloud.quests.report.reason.spam',
  other: 'connect.cloud.quests.report.reason.other',
};

/** 理由按 rules 的顺序（单选按钮）。 */
export const REPORT_REASON_LIST: readonly ReportReason[] = REPORT_REASONS;

/** 打开表单的按钮文字，也是表单的标题。 */
export const REPORT_HEADING_KEYS: Readonly<Record<StudentReportKind, CloudMessageKey>> = {
  quest: 'connect.cloud.quests.report_quest',
  publisher: 'connect.cloud.quests.report_publisher',
  invitation: 'connect.cloud.sharing.inbox.report_invitation',
};

/** 发出去的补充说明：空白（去掉首尾空白后为空）时为 null，否则原样（数据库自己 btrim）。 */
export const detailsToSend = (details: string): string | null => (details.trim() === '' ? null : details);

/**
 * 发送之前的检查（与数据库同一套规则，数据库再查一次）：没选理由 → 先选；说明太长 → 说上限；
 * 其余按 fileReportRefusal 的代码给一句（own_record、daily_limit……）。可以发送时为 null。
 */
export function reportProblem(form: ReportForm, reportedToday: number | null): CloudLine | null {
  if (form.reason === null) return cloudLine('connect.cloud.quests.report.choose_reason');
  const refusal = fileReportRefusal({
    targetKind: form.target.kind,
    reason: form.reason,
    details: detailsToSend(form.details),
    targetVisible: true,
    ownTarget: form.target.own,
    alreadyReported: false,
    // 读不到今天的计数：交给数据库判断（它会回答 daily_limit）。
    reportedToday: reportedToday ?? 0,
  });
  if (refusal === null) return null;
  if (refusal === 'invalid_input') return cloudLine('connect.cloud.quests.report.details_too_long', { max: CONNECT_MAX.report_details });
  return cloudLine(cloudErrorKey(refusal, 'write'));
}

/** 表单里的每日上限一句：知道今天已经发了几条时说出来。 */
export const reportLimitLine = (reportedToday: number | null): CloudLine =>
  reportedToday === null
    ? cloudLine('connect.cloud.quests.report.limit_unknown', { max: CONNECT_LIMITS.reports_per_day })
    : cloudLine('connect.cloud.quests.report.limit', { max: CONNECT_LIMITS.reports_per_day, count: reportedToday });

export const reportDetailsHintLine = (): CloudLine => cloudLine('connect.cloud.quests.report.details_hint', { max: CONNECT_MAX.report_details });

// ───────────────────────────── 你的举报 ─────────────────────────────

export const REPORT_KIND_KEYS: Readonly<Record<ReportTargetKind, CloudMessageKey>> = {
  publisher: 'connect.cloud.quests.reports.kind.publisher',
  quest: 'connect.cloud.quests.reports.kind.quest',
  invitation: 'connect.cloud.quests.reports.kind.invitation',
  talent_card: 'connect.cloud.quests.reports.kind.talent_card',
};

export const REPORT_STATUS_KEYS: Readonly<Record<OwnReportRow['status'], CloudMessageKey>> = {
  open: 'connect.cloud.quests.reports.status.open',
  closed: 'connect.cloud.quests.reports.status.closed',
};

/** 「你的举报」的一行：种类、理由、日期、Open / Closed。没有对象的 id、没有审核人的决定和理由。 */
export interface OwnReportView {
  id: string;
  kind: CloudMessageKey;
  reason: CloudMessageKey;
  sentOn: string;
  status: CloudMessageKey;
}

export function ownReportViews(rows: readonly OwnReportRow[]): OwnReportView[] {
  return rows.map((r) => ({
    id: r.id,
    kind: REPORT_KIND_KEYS[r.target_kind],
    reason: REPORT_REASON_KEYS[r.reason],
    sentOn: dateOf(r.created_at),
    // 只有 open 才说 Open；其余一律 Closed（client 已经把 upheld / dismissed 合成 closed）。
    status: r.status === 'open' ? REPORT_STATUS_KEYS.open : REPORT_STATUS_KEYS.closed,
  }));
}

/** 读得到今天的计数时用它，否则 null（页面不说今天发了几条）。 */
export const reportedTodayOf = (r: { ok: true; value: { reports: number } } | { ok: false }): number | null =>
  r.ok && Number.isInteger(r.value.reports) && r.value.reports >= 0 ? r.value.reports : null;

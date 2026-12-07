/**
 * /connect/cloud/talent 的纯函数（不读浏览器、不读时钟、不碰 Supabase）：卡片的标签和筛选、可以邀请到哪些任务、
 * 发出的邀请的状态怎么说（接口说明 4(d)）、举报表单的检查、页面状态的形状。
 * 今天（today，UTC 的 YYYY-MM-DD）由容器在 effect / 事件处理里用 ../today 的 cloudToday() 取到后传进来。
 *
 * - 卡片只显示学生分享了的项（为 null 或空的不显示）；不评论学生的年龄（决定 6）——卡片里本来也没有年龄。
 * - 卡片的名字是「Anonymous card」+ 句柄的前 8 个字符（只用来区分卡片，不是名字）。
 * - 发出的邀请：pending「等回应」、accepted「已接受，通过机会的官方链接继续」（决定 6）、declined「已拒绝或不再可用」
 *   （学生拒绝、停止分享、删除分享分不开，不猜）、blocked「被屏蔽」、withdrawn「撤回了：你撤回的，或者任务 / 资料
 *   不再列出」。
 * - 邀请之前用 rules 的 sendInvitationRefusal 预先检查（已经邀请过、已有待回应的、今天的上限）；举报之前用
 *   fileReportRefusal。检查要用的发出的邀请和今天的计数由容器在检查之前重读（B7）；读不到的当作不知道
 *   （freshInviteFacts：不在页面里拒绝，交给数据库判断）。数据库的回答为准。
 * - 自己的举报只说「Open / Closed」（决定 5）。
 */
import type {
  ConnectClientError,
  ConnectDailyNumbers,
  ConnectResult,
  ConnectRows,
  OwnReportRow,
  QuestRow,
  SentInvitationRow,
  TalentCardRow,
} from '@/lib/connect/cloud/client';
import {
  CONNECT_LIMITS,
  CONNECT_MAX,
  fileReportRefusal,
  REPORT_REASONS,
  sendInvitationRefusal,
  type CloudInvitationStatus,
  type ConnectErrorCode,
  type PublisherStatus,
  type ReportReason,
} from '@/lib/connect/cloud/rules';
import { cloudErrorKey } from '../errors';
import type { CloudMessageKey } from '../messages';
import { cloudLine, isolate, type CloudLine } from '../text';
import type { FocusRequest, Loadable, Notice } from '../publisher/present';

export { done, focusOn, listOf, PAGE_SIZE, problem, readProblemLine, writeProblemLine } from '../publisher/present';
export type { FocusRequest, Loadable, Notice } from '../publisher/present';

// ───────────────────────────── 卡片 ─────────────────────────────

/** 卡片的短代码：句柄（uuid）的前 8 个字符。 */
export const cardCode = (handle: string): string => handle.slice(0, 8);

/** 卡片的标签：技能、兴趣、证据里的技能（不重复，按出现顺序）。 */
export function cardTags(card: TalentCardRow): string[] {
  const tags = [...(card.skills ?? []).map((s) => s.name), ...(card.interests ?? []), ...(card.evidence ?? []).flatMap((e) => e.skills)];
  return [...new Set(tags)];
}

/** 全部卡片的标签，按字母排序。 */
export function allTags(cards: readonly TalentCardRow[]): string[] {
  return [...new Set(cards.flatMap(cardTags))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** 有这个标签的卡片（tag 为空 = 全部）。 */
export const filterCards = (cards: readonly TalentCardRow[], tag: string): TalentCardRow[] =>
  tag === '' ? [...cards] : cards.filter((c) => cardTags(c).includes(tag));

/** 标签显示时把下划线换成空格（标签是 slug，如 data_science）。 */
export const tagLabel = (tag: string): string => tag.replace(/_/g, ' ');

/** 卡片上有哪几项（学生分享了、而且不是空的）。 */
export function cardParts(card: TalentCardRow): { skills: boolean; interests: boolean; evidence: boolean; note: boolean } {
  return {
    skills: (card.skills ?? []).length > 0,
    interests: (card.interests ?? []).length > 0,
    evidence: (card.evidence ?? []).length > 0,
    note: card.collaboration_note !== null && card.collaboration_note.trim() !== '',
  };
}

// ───────────────────────────── 邀请 ─────────────────────────────

/** 现在可以邀请到的任务：自己的、已发布、截止日期不早于今天（UTC）。 */
export function listedQuests(quests: readonly QuestRow[], today: string | null): QuestRow[] {
  if (today === null) return [];
  return quests.filter((q) => q.status === 'published' && q.deadline !== null && q.deadline >= today);
}

/** 已经就哪些任务邀请过这张卡片（不论状态）。 */
export const invitedQuestIds = (sent: readonly SentInvitationRow[], handle: string): Set<string> =>
  new Set(sent.filter((i) => i.share_handle === handle).map((i) => i.quest_id));

/** 对这张卡片有一条还在等回应的邀请。 */
export const hasPending = (sent: readonly SentInvitationRow[], handle: string): boolean =>
  sent.some((i) => i.share_handle === handle && i.status === 'pending');

export interface InviteFacts {
  publisherStatus: PublisherStatus | null;
  quest: QuestRow | null;
  today: string;
  handle: string;
  sent: readonly SentInvitationRow[];
  counts: ConnectDailyNumbers | null;
}

/** 发送邀请之前的预先检查（rules 的 sendInvitationRefusal；名片看得到，不是自己的——列表里本来就不会有自己的）。 */
export function inviteRefusal(f: InviteFacts): ConnectErrorCode | null {
  return sendInvitationRefusal({
    publisherStatus: f.publisherStatus,
    quest: f.quest === null ? null : { status: f.quest.status, deadline: f.quest.deadline },
    today: f.today,
    cardVisible: true,
    ownCard: false,
    alreadyInvited: f.quest !== null && invitedQuestIds(f.sent, f.handle).has(f.quest.id),
    pendingExists: hasPending(f.sent, f.handle),
    sentToday: f.counts?.invitations ?? 0,
  });
}

/**
 * 邀请之前刚重读到的发出的邀请和今天的计数（B7）。读不到的当作不知道：没有发出的邀请、计数为 null（按 0 算），
 * 页面就不会因为过时或读不到的数据拒绝数据库会接受的邀请。
 */
export function freshInviteFacts(
  sent: ConnectResult<ConnectRows<SentInvitationRow>>,
  counts: ConnectResult<ConnectDailyNumbers>,
): { sent: SentInvitationRow[]; counts: ConnectDailyNumbers | null } {
  return { sent: sent.ok ? sent.value.rows : [], counts: counts.ok ? counts.value : null };
}

/** 今天还能发几条邀请；今天的计数读不到时为 null（不显示）。 */
export function inviteLeftLine(limits: ConnectDailyNumbers | null, counts: ConnectDailyNumbers | null): CloudLine | null {
  if (counts === null) return null;
  const limit = limits?.invitations ?? CONNECT_LIMITS.invitations_per_day;
  return cloudLine('connect.cloud.talent.invite.left', { left: Math.max(0, limit - counts.invitations), limit });
}

/** 一个代码的那句话（预先检查不通过时；没有发请求，所以是读的说法）。 */
export const refusalLine = (code: ConnectErrorCode | ConnectClientError): CloudLine => cloudLine(cloudErrorKey(code));

/** 任务的标题（列表里找不到或没有标题时为 null）。 */
export function questTitleOf(quests: readonly QuestRow[], questId: string): string | null {
  const q = quests.find((x) => x.id === questId);
  return q !== undefined && q.title !== null && q.title.trim() !== '' ? q.title : null;
}

/** 邀请表单里一个任务的文字：已经邀请过的加上「(already invited)」（选不了）。标题经 isolate 包起来。 */
export function inviteOptionLine(quest: QuestRow, invited: boolean): CloudLine | null {
  if (!invited) return null;
  return cloudLine('connect.cloud.talent.invite.already', { title: isolate(quest.title ?? '') });
}

// ───────────────────────────── 发出的邀请 ─────────────────────────────

export const SENT_STATUS_KEYS: Readonly<Record<CloudInvitationStatus, CloudMessageKey>> = {
  pending: 'connect.cloud.talent.sent.status.pending',
  accepted: 'connect.cloud.talent.sent.status.accepted',
  declined: 'connect.cloud.talent.sent.status.declined',
  blocked: 'connect.cloud.talent.sent.status.blocked',
  withdrawn: 'connect.cloud.talent.sent.status.withdrawn',
};

/** 时间戳的日期部分（YYYY-MM-DD，UTC，数据库给的就是 UTC）。 */
export const dateOf = (timestamp: string): string => timestamp.slice(0, 10);

/** 发出的一条邀请的几行：给哪张卡片、哪个任务、什么时候发的、什么时候变的、现在的状态。 */
export function sentLines(row: SentInvitationRow, quests: readonly QuestRow[]): CloudLine[] {
  const title = questTitleOf(quests, row.quest_id);
  return [
    title === null ? cloudLine('connect.cloud.talent.sent.quest_unknown') : cloudLine('connect.cloud.talent.sent.quest', { title: isolate(title) }),
    cloudLine('connect.cloud.talent.sent.sent_on', { date: dateOf(row.sent_at) }),
    ...(row.responded_at === null ? [] : [cloudLine('connect.cloud.talent.sent.changed_on', { date: dateOf(row.responded_at) })]),
    cloudLine(SENT_STATUS_KEYS[row.status]),
  ];
}

// ───────────────────────────── 举报 ─────────────────────────────

export const REPORT_REASON_LIST: readonly ReportReason[] = REPORT_REASONS;

export const REPORT_REASON_KEYS: Readonly<Record<ReportReason, CloudMessageKey>> = {
  asks_for_payment: 'connect.cloud.talent.reason.asks_for_payment',
  asks_for_contact: 'connect.cloud.talent.reason.asks_for_contact',
  misleading: 'connect.cloud.talent.reason.misleading',
  inappropriate: 'connect.cloud.talent.reason.inappropriate',
  impersonation: 'connect.cloud.talent.reason.impersonation',
  spam: 'connect.cloud.talent.reason.spam',
  other: 'connect.cloud.talent.reason.other',
};

export const REPORT_STATUS_KEYS: Readonly<Record<OwnReportRow['status'], CloudMessageKey>> = {
  open: 'connect.cloud.talent.reports.open',
  closed: 'connect.cloud.talent.reports.closed',
};

export interface ReportForm {
  reason: ReportReason | '';
  details: string;
}

export type ReportField = 'reason' | 'details';
export interface ReportProblem {
  field: ReportField;
  line: CloudLine;
}

const btrimLength = (s: string) => [...s.replace(/^ +| +$/g, '')].length;

/** 举报表单的逐项问题：没选理由、说明太长（按去掉首尾空格后的字符数，同数据库）。 */
export function reportProblems(form: ReportForm): ReportProblem[] {
  const out: ReportProblem[] = [];
  if (form.reason === '') out.push({ field: 'reason', line: cloudLine('connect.cloud.talent.report.reason_required') });
  if (btrimLength(form.details) > CONNECT_MAX.report_details) {
    out.push({ field: 'details', line: cloudLine('connect.cloud.talent.report.details_too_long', { max: CONNECT_MAX.report_details }) });
  }
  return out;
}

/** 发出去的说明：只有空白时为 null。 */
export const reportDetailsOf = (details: string): string | null => (details.trim() === '' ? null : details);

/**
 * 提交举报之前的预先检查（rules 的 fileReportRefusal）。自己的举报里没有目标 id，所以「已经举报过、还没处理」
 * 只能由数据库判断（already_reported）。
 */
export function reportRefusal(form: ReportForm, counts: ConnectDailyNumbers | null): ConnectErrorCode | null {
  return fileReportRefusal({
    targetKind: 'talent_card',
    reason: form.reason === '' ? null : form.reason,
    details: reportDetailsOf(form.details),
    targetVisible: true,
    ownTarget: false,
    alreadyReported: false,
    reportedToday: counts?.reports ?? 0,
  });
}

/** 今天还能举报几次；今天的计数读不到时为 null（不显示）。 */
export function reportLeftLine(limits: ConnectDailyNumbers | null, counts: ConnectDailyNumbers | null): CloudLine | null {
  if (counts === null) return null;
  const limit = limits?.reports ?? CONNECT_LIMITS.reports_per_day;
  return cloudLine('connect.cloud.talent.report.left', { left: Math.max(0, limit - counts.reports), limit });
}

/** 这个页面列出的自己的举报：只有关于名片的。 */
export const cardReports = (reports: readonly OwnReportRow[]): OwnReportRow[] => reports.filter((r) => r.target_kind === 'talent_card');

// ───────────────────────────── 页面状态（容器 → 界面） ─────────────────────────────

/** 一张卡片下面打开的表单（一次只开一个）。 */
export interface TalentPanel {
  handle: string;
  kind: 'invite' | 'report';
}

export interface TalentPageState {
  /** 浏览器的 UTC 日期（挂载后才有）。 */
  today: string | null;
  busy: boolean;
  cards: Loadable<TalentCardRow[]>;
  sent: Loadable<SentInvitationRow[]>;
  /** 自己的任务（发出的邀请的标题、可以邀请到的任务）。 */
  quests: Loadable<QuestRow[]>;
  reports: Loadable<OwnReportRow[]>;
  /** 哪些列表太长、只读了前面一部分（页面说一句）。 */
  capped: { cards: boolean; sent: boolean; quests: boolean };
  limits: ConnectDailyNumbers | null;
  counts: ConnectDailyNumbers | null;
  /** 选的标签（'' = 全部）。 */
  tag: string;
  shownCards: number;
  shownSent: number;
  shownReports: number;
  panel: TalentPanel | null;
  /** 邀请表单：选的任务。 */
  inviteQuest: string;
  /** 举报表单和逐项问题（按过发送之后才有）。 */
  report: ReportForm;
  reportProblems: ReportProblem[];
  /** 打开的表单里的问题（role="alert"）。 */
  panelNotice: Notice;
  /** 一张卡片上的结果（邀请发出、举报发出）。 */
  cardNotice: { handle: string; notice: Notice } | null;
  sentNotice: Notice;
  /** 正在问「撤回这条邀请吗」的邀请 id。 */
  confirmWithdraw: string | null;
  focus: FocusRequest | null;
}

export interface TalentActions {
  retryData: () => void;
  setTag: (tag: string) => void;
  showMoreCards: () => void;
  showMoreSent: () => void;
  showMoreReports: () => void;
  openInvite: (handle: string) => void;
  openReport: (handle: string) => void;
  closePanel: () => void;
  chooseQuest: (questId: string) => void;
  sendInvite: () => void;
  reportReason: (reason: ReportReason | '') => void;
  reportDetails: (details: string) => void;
  sendReport: () => void;
  askWithdraw: (invitationId: string) => void;
  confirmWithdraw: () => void;
  cancelWithdraw: () => void;
}

export const IDLE_TALENT_ACTIONS: TalentActions = {
  retryData: () => {},
  setTag: () => {},
  showMoreCards: () => {},
  showMoreSent: () => {},
  showMoreReports: () => {},
  openInvite: () => {},
  openReport: () => {},
  closePanel: () => {},
  chooseQuest: () => {},
  sendInvite: () => {},
  reportReason: () => {},
  reportDetails: () => {},
  sendReport: () => {},
  askWithdraw: () => {},
  confirmWithdraw: () => {},
  cancelWithdraw: () => {},
};

/** 读之前的状态。 */
export function initialTalentState(pageSize: number): TalentPageState {
  return {
    today: null,
    busy: false,
    cards: { status: 'loading' },
    sent: { status: 'loading' },
    quests: { status: 'loading' },
    reports: { status: 'loading' },
    capped: { cards: false, sent: false, quests: false },
    limits: null,
    counts: null,
    tag: '',
    shownCards: pageSize,
    shownSent: pageSize,
    shownReports: pageSize,
    panel: null,
    inviteQuest: '',
    report: { reason: '', details: '' },
    reportProblems: [],
    panelNotice: null,
    cardNotice: null,
    sentNotice: null,
    confirmWithdraw: null,
    focus: null,
  };
}

/** 一次读取的结果 → Loadable。 */
export const loadableOf = <T>(r: { ok: true; value: T } | { ok: false; code: ConnectClientError }): Loadable<T> =>
  r.ok ? { status: 'ready', value: r.value } : { status: 'failed', code: r.code };

// ───────────────────────────── 元素的 id ─────────────────────────────

export const TALENT_IDS = {
  filter: 'cloud-talent-filter',
  sentStatus: 'cloud-talent-sent-status',
  sentHeading: 'cloud-talent-sent-heading',
} as const;

/** 一张卡片的标题、操作按钮、结果行、表单。句柄是 uuid，可以直接放进 id。 */
export const cardId = (handle: string) => `cloud-card-${handle}`;
export const cardButtonId = (handle: string, kind: TalentPanel['kind']) => `${cardId(handle)}-${kind}`;
export const cardStatusId = (handle: string) => `${cardId(handle)}-status`;
export const panelId = (handle: string) => `${cardId(handle)}-panel`;
export const panelStatusId = (handle: string) => `${panelId(handle)}-status`;
export const panelFieldId = (handle: string, field: 'quest' | ReportField) => `${panelId(handle)}-${field}`;
export const sentItemId = (invitationId: string) => `cloud-sent-${invitationId}`;
export const sentWithdrawId = (invitationId: string) => `${sentItemId(invitationId)}-withdraw`;
export const sentConfirmId = (invitationId: string) => `${sentItemId(invitationId)}-confirm`;
export const reportItemId = (reportId: string) => `cloud-report-${reportId}`;

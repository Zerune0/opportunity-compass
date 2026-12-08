/**
 * 真实 Connect（C5）的规则：与 `supabase/migrations/connect_*.sql` 一一对应的纯函数。
 * 数据库是最终的裁决者；页面用这里的函数提前检查、决定显示什么，得到的结果与数据库相同。
 *
 * 对应关系（判断函数返回与 SQL 相同的错误代码，检查顺序也相同）：
 * - `CONNECT_LIMITS` ↔ `connect_limit()`；`CONNECT_ERROR_CODES` ↔ 全部 `raise exception 'connect:<code>'`；
 *   `connectErrorCode` 从数据库的错误信息里取出代码。
 * - `noteLooksLikeContact` ↔ `connect_looks_like_contact`（同一个定义，逐条比对，没有允许的差别）。
 * - `normalizeCloudTag` / `isAllowedTag` ↔ `connect_normalize_tag` + 词表 `connect_tag_vocabulary`（= ./vocabulary）。
 * - `canRegisterPublisher` ↔ `connect_register_publisher` 的 adults_only / reviewers_cannot_publish；
 *   `publisherUpdateResets` ↔ `connect_update_publisher` 把已核实的发布者退回未核实；
 *   `publisherTransition` / `reviewPublisherRefusal` ↔ `connect_review_publisher`。
 * - `CONNECT_PUBLISHER_REASONS` / `CONNECT_QUEST_REASONS`（= `PUBLISHER_REASONS` / `QUEST_REASONS`）↔ 表约束
 *   `connect_publishers_status_reason_check` / `connect_quests_review_reason_check`（connect_0004）；审核人可选的那组 ↔
 *   两个审核函数里的 reason_required 清单。
 * - `questTransition` ↔ 提交、撤回、审核任务时的状态变化；`reviewQuestRefusal` ↔ `connect_review_quest`；
 *   `deleteQuestRefusal` ↔ `connect_delete_quest`（任务不能直接删除）；`saveQuestDraftRefusal` ↔ 任务表的两个触发器
 *   `connect_quests_block_suspended` / `connect_quests_draft_limit`（connect_0004）。
 * - `questIsComplete` ↔ 表约束 `connect_quests_complete`（约束 = `status = 'draft'` 或 questIsComplete(这一行)）；
 *   `questProblems` = 同一条完整性规则 + 各列的长度 / 范围约束 + 截止日期，给表单逐项提示。
 * - `submitQuestRefusal` ↔ `connect_submit_quest`。
 * - `validateTalentSettings` / `saveTalentSettingsRefusal` / `settingsForAgeBand` ↔ `connect_save_talent_settings`；
 *   `cardFromSettings` ↔ 触发器 `connect_talent_sync_card`（发布者能查到的名片只来自它）。
 * - `sendInvitationRefusal` ↔ `connect_send_invitation`；`respondInvitationRefusal` ↔ `connect_respond_invitation`。
 * - `fileReportRefusal` ↔ `connect_file_report`（举报时存下的 snapshot 形状见 CloudReportSnapshotByKind）；
 *   `upheldReportCounts` + `suspensionDue` ↔ `connect_handle_report` 里的自动暂停（不同的举报人 / 不同的事）。
 *
 * 13–17 岁（账号 age_band 不是 18_plus）：合作说明不存储、不上名片；打开分享前要确认和家长 / 监护人 / 老师谈过；
 * 邀请不能接受（只能拒绝或屏蔽，申请走任务的官方链接）。
 * 第一版没有任何联系方式交换：接受邀请不带联系方式，数据库里没有存学生联系方式的地方（任何年龄都一样）。
 * 分享出去的证据状态只能是 CLOUD_EVIDENCE_STATUSES（self_reported / unverified）：附了材料、有人审阅过云端无法核对。
 * 发布者必须是成年账号；审核人不能注册成发布者。发布者只通过 share_handle 认识学生，看不到学生的账号 id。
 * 学生分享的标签只能是词表里的词（归一化后的写法），学生能写自由文字的地方只有合作说明。
 *
 * 失败时从严：年龄段缺失、损坏或不认识一律按 13–17 岁处理（`isMinorBand`）；不认识的状态一律拒绝；
 * 表示「有阻碍」的事实（ownCard、alreadyInvited、locked……）只有显式 `false` 才算没有，
 * 表示「允许」的事实（cardVisible、targetVisible）只有显式 `true` 才算有；今天的计数不是非负整数时按已到上限处理。
 *
 * 与 Postgres 一致的两个细节：长度按字符（码点）算，与 `char_length` 相同（一个 emoji 算 1 个字符，不是 2 个）；
 * 「去掉首尾空白」按 `btrim(x)` 的默认行为，只去空格（U+0020），制表符、换行不去。
 *
 * 只返回代码和参数，不返回给人看的句子（文字以后随页面一起写，并经过翻译）。
 * 纯函数：日期（today，`YYYY-MM-DD`，按 UTC）由调用方传入；不读时钟、不读写存储、不连数据库、永不抛异常、不修改输入。
 */
import { isMinorBand } from '@/lib/auth/minors';
import { normalizeTag } from '../../tags';
import type {
  AccountRole,
  AgeBand,
  EvidenceKind,
  EvidenceStatus,
  ISODate,
  OpportunityCategory,
  OpportunityFormat,
  PublisherKind,
  StudentProfile,
  StudentSkill,
} from '../../types';
import {
  EVIDENCE_KINDS,
  EVIDENCE_STATUSES,
  OPPORTUNITY_CATEGORIES,
  OPPORTUNITY_FORMATS,
  SKILL_LEVELS,
  isStrictISODate,
} from '../../validation';
import { TALENT_NOTE_MAX } from '../talent';
import { CONNECT_TAG_VOCABULARY } from './vocabulary';

// ───────────────────────────── 上限与错误代码 ─────────────────────────────

/** 每日上限与自动暂停的门槛：与 SQL 的 `connect_limit(name)` 相同。「每天」按 UTC 日期算。 */
export const CONNECT_LIMITS = {
  quest_submissions_per_day: 5,
  invitations_per_day: 10,
  reports_per_day: 10,
  upheld_reports_to_suspend: 2,
  /** 一个发布者同时最多有几条草稿（connect_0004）：只在新建时检查，撤回成草稿不受限。 */
  drafts_per_publisher: 20,
} as const;

export type ConnectLimitName = keyof typeof CONNECT_LIMITS;

/** 数据库拒绝时抛出的 `connect:<code>` 的全部代码（SQL 与这里用完全相同的一组）。 */
export const CONNECT_ERROR_CODES = [
  'not_signed_in',
  'no_account',
  'adults_only',
  'reviewers_cannot_publish',
  'already_registered',
  'invalid_input',
  'not_publisher',
  'suspended',
  'not_verified',
  'not_reviewer',
  'own_record',
  'not_found',
  'bad_transition',
  'stale',
  'note_required',
  'incomplete',
  'deadline_passed',
  'daily_limit',
  'tag_not_allowed',
  'contact_details',
  'adult_confirmation_required',
  'sharing_locked',
  'quest_required',
  'own_card',
  'nothing_shared',
  'already_invited',
  'pending_exists',
  'bad_action',
  'adults_only_accept',
  'no_longer_available',
  'bad_target',
  'already_reported',
  'reason_required',
  'draft_limit',
] as const;

export type ConnectErrorCode = (typeof CONNECT_ERROR_CODES)[number];

const ERROR_CODE_RE = /connect:([a-z0-9_]+)/g;

/**
 * 从数据库的错误信息里取出代码：信息里任何位置的 `connect:<code>` 都认（有几个时取第一个认识的）；
 * 不是字符串、没有这个前缀、或代码不在 CONNECT_ERROR_CODES 里（包括大小写不同、后面多了字符）时为 'unknown'。
 */
export function connectErrorCode(message: unknown): ConnectErrorCode | 'unknown' {
  if (typeof message !== 'string') return 'unknown';
  for (const m of message.matchAll(ERROR_CODE_RE)) {
    if (isOneOf(CONNECT_ERROR_CODES, m[1])) return m[1];
  }
  return 'unknown';
}

// ───────────────────────────── 取值清单（与 SQL 的 CHECK 相同） ─────────────────────────────

export const PUBLISHER_STATUSES = ['unverified', 'verified', 'suspended'] as const;
export type PublisherStatus = (typeof PUBLISHER_STATUSES)[number];

/** 审核人对发布者的决定（`connect_review_publisher` 的 p_decision）。 */
export const PUBLISHER_DECISIONS = ['verify', 'unverify', 'suspend', 'reinstate'] as const;
export type PublisherDecision = (typeof PUBLISHER_DECISIONS)[number];

export const QUEST_STATUSES = ['draft', 'in_review', 'published', 'rejected', 'removed'] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number];

/** 任务的状态变化：submit / withdraw 由发布者做，approve / reject / remove 由审核人做。 */
export const QUEST_ACTIONS = ['submit', 'withdraw', 'approve', 'reject', 'remove'] as const;
export type QuestAction = (typeof QUEST_ACTIONS)[number];

/** 任务的参与形式：发布者必须选定一种，没有 'unknown'（取自 OPPORTUNITY_FORMATS，types.ts 新增取值时跟着变）。 */
export type CloudQuestFormat = Exclude<OpportunityFormat, 'unknown'>;
export const CLOUD_QUEST_FORMATS: readonly CloudQuestFormat[] = OPPORTUNITY_FORMATS.filter(
  (f): f is CloudQuestFormat => f !== 'unknown',
);

export const CLOUD_INVITATION_STATUSES = ['pending', 'accepted', 'declined', 'blocked', 'withdrawn'] as const;
export type CloudInvitationStatus = (typeof CLOUD_INVITATION_STATUSES)[number];

/** 学生对邀请的回应（`connect_respond_invitation` 的 p_action）。 */
export const INVITATION_RESPONSES = ['accept', 'decline', 'block'] as const;
export type InvitationResponse = (typeof INVITATION_RESPONSES)[number];

/**
 * 分享到云端的证据能用的状态（`connect_save_talent_settings` 只接受这两种）：学生自己能如实声明的。
 * evidence_attached（附了材料）、reviewed（有人审阅过）云端无法核对，不能由客户端声明。
 */
export const CLOUD_EVIDENCE_STATUSES = ['self_reported', 'unverified'] as const satisfies readonly EvidenceStatus[];
export type CloudEvidenceStatus = (typeof CLOUD_EVIDENCE_STATUSES)[number];

/** 档案里的证据状态 → 分享出去的状态：unverified 照旧，其余（自述、附了材料、审阅过）一律按 self_reported。 */
export function cloudEvidenceStatus(status: EvidenceStatus): CloudEvidenceStatus {
  return status === 'unverified' ? 'unverified' : 'self_reported';
}

export const REPORT_TARGET_KINDS = ['publisher', 'quest', 'invitation', 'talent_card'] as const;
export type ReportTargetKind = (typeof REPORT_TARGET_KINDS)[number];

export const REPORT_REASONS = [
  'asks_for_payment',
  'asks_for_contact',
  'misleading',
  'inappropriate',
  'impersonation',
  'spam',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['open', 'upheld', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * 发布者当前不是「已核验」的固定原因（`connect_publishers.status_reason`，connect_0004；与表约束
 * `connect_publishers_status_reason_check` 的清单相同）。只有发布者本人和审核人读得到；已核验时一定为空。
 * - reviewer：审核人 unverify / suspend 时必须从这几项里选一项（`connect_review_publisher` 的 p_reason）；
 * - automatic：数据库自己写的（profile_changed = 已核验的发布者改了资料；upheld_reports = 举报成立后的自动暂停，
 *   不透露次数；account_not_eligible = 年龄段触发器，泛泛的说法；reinstated = 审核人 reinstate 时自动填）。
 * 没有「其他」：自由文字的备注只有审核人能读；列表不够用时由主导加一项（另写迁移）。
 */
export const CONNECT_PUBLISHER_REASONS = {
  reviewer: ['identity_not_confirmed', 'website_mismatch', 'email_domain_mismatch', 'contact_person_unclear', 'rules_broken'],
  automatic: ['profile_changed', 'upheld_reports', 'account_not_eligible', 'reinstated'],
} as const;
export type ReviewerPublisherReason = (typeof CONNECT_PUBLISHER_REASONS.reviewer)[number];
export type PublisherReason = ReviewerPublisherReason | (typeof CONNECT_PUBLISHER_REASONS.automatic)[number];
/** 发布者原因的全部取值（审核人可选的在前），与表约束的清单逐项相同。 */
export const PUBLISHER_REASONS: readonly PublisherReason[] = [
  ...CONNECT_PUBLISHER_REASONS.reviewer,
  ...CONNECT_PUBLISHER_REASONS.automatic,
];

/**
 * 任务被拒绝或移除的固定原因（`connect_quests.review_reason`，connect_0004；与表约束 `connect_quests_review_reason_check`
 * 的清单相同）。任务表只有发布者本人和审核人读得到；`connect_published_quests()` 不返回这一列。
 * - reviewer：审核人 reject / remove 时必须从这几项里选一项（`connect_review_quest` 的 p_reason）；其中
 *   QUEST_REASONS_REJECT_ONLY（deadline_passed，第二轮）只能用于 reject，remove 的可选项见 reviewerQuestReasonsFor；
 * - automatic：upheld_report = 举报成立后被移除（`connect_handle_report`）。
 * 撤回成草稿后保留（发布者改的时候还看得到），重新提交时清空。
 */
export const CONNECT_QUEST_REASONS = {
  reviewer: [
    'missing_information',
    'fee_or_upfront_payment',
    'source_not_official',
    'eligibility_unclear',
    'not_an_opportunity',
    'unsafe_or_inappropriate',
    'duplicate',
    'deadline_passed',
  ],
  automatic: ['upheld_report'],
} as const;
export type ReviewerQuestReason = (typeof CONNECT_QUEST_REASONS.reviewer)[number];
/**
 * 审核人只能在 reject 时选的任务原因（第二轮）：deadline_passed（审核中的任务过了截止日期，也包括暂停后退回审核的）。
 * 已发布的任务过期后学生本来就看不到，remove 不用它：remove 选它时 reason_required（同 `connect_review_quest`）。
 */
export const QUEST_REASONS_REJECT_ONLY = ['deadline_passed'] as const satisfies readonly ReviewerQuestReason[];
export type QuestReason = ReviewerQuestReason | (typeof CONNECT_QUEST_REASONS.automatic)[number];
/** 任务原因的全部取值（审核人可选的在前），与表约束的清单逐项相同。 */
export const QUEST_REASONS: readonly QuestReason[] = [...CONNECT_QUEST_REASONS.reviewer, ...CONNECT_QUEST_REASONS.automatic];

/**
 * 读回来的原因不在上面的列表里（以后数据库加了一项、这一版客户端还不认识）时交给页面的值：这一行照样读得出来，
 * 页面说「一个本页不认识的原因」。不是任何列表里的取值，也不会发给数据库。
 */
export const UNKNOWN_REASON = 'unknown' as const;
export type UnknownReason = typeof UNKNOWN_REASON;

/** 审核记录（`connect_review_log.action`）里用到的全部动作。 */
export const REVIEW_LOG_ACTIONS = [
  'verify_publisher',
  'unverify_publisher',
  'suspend_publisher',
  'reinstate_publisher',
  'approve_quest',
  'reject_quest',
  'remove_quest',
  'uphold_report',
  'dismiss_report',
  'auto_suspend_publisher',
  'lock_talent',
  'unlock_talent',
] as const;
export type ReviewLogAction = (typeof REVIEW_LOG_ACTIONS)[number];

/** 审核记录的对象种类（`connect_review_log.target_kind`）。 */
export const REVIEW_LOG_TARGET_KINDS = ['publisher', 'quest', 'report', 'talent'] as const;
export type ReviewLogTargetKind = (typeof REVIEW_LOG_TARGET_KINDS)[number];

/**
 * 全部长度与数量上限（与 SQL 的 CHECK 和函数里的检查相同）。长度按字符（码点）数；
 * `publisher_name_min` / `publisher_name` 按去掉首尾空格后的长度。合作说明的上限沿用本地示例的 TALENT_NOTE_MAX（1000），
 * noteLooksLikeContact 的「超过 1000 个字符」也是这个数。
 */
export const CONNECT_MAX = {
  publisher_name_min: 2,
  publisher_name: 80,
  publisher_url: 300,
  publisher_description: 1000,
  review_note: 1000,
  quest_title: 120,
  quest_goal: 1000,
  quest_eligibility: 1000,
  quest_location: 200,
  quest_schedule: 500,
  quest_compensation: 500,
  quest_source_url: 300,
  quest_hours_per_week: 168,
  /** 报酬（美元）的上限；下限是 0。 */
  quest_pay_usd: 1_000_000,
  talent_skills: 30,
  talent_interests: 30,
  talent_evidence: 30,
  talent_evidence_skills: 20,
  /** 技能名、兴趣、证据技能：每个 1–60 个字符。 */
  talent_text: 60,
  collaboration_note: TALENT_NOTE_MAX,
  report_details: 1000,
} as const;

// ───────────────────────────── 数据形状（表的一行） ─────────────────────────────
// 时间戳（timestamptz）是数据库给的 ISO 字符串；日期（date）是 `YYYY-MM-DD`。

/** `connect_publishers` 的一行。 */
export interface CloudPublisher {
  account_id: string;
  display_name: string;
  kind: PublisherKind;
  organization_url: string | null;
  description: string | null;
  status: PublisherStatus;
  /**
   * 当前不是「已核验」的原因（connect_0004）：只有本人和审核人读得到；status = 'verified' 时一定为 null（表约束）。
   * 客户端不认识的值读成 UNKNOWN_REASON。connect_0004 之前就是未核验 / 已暂停的行可能为 null（没有记下原因）。
   */
  status_reason: PublisherReason | UnknownReason | null;
  verified_at: string | null;
  suspended_at: string | null;
  created_at: string;
  /** 只由注册和 connect_update_publisher 更新（审核不改它）；核实时原样传回（见 reviewPublisherRefusal）。 */
  updated_at: string;
}

/** 任务的内容列：草稿可以只填一部分，所以都可为 null（两个声明是 not null 的布尔值，默认 false）。 */
export interface CloudQuestContent {
  title: string | null;
  /** 学生要做什么。 */
  goal: string | null;
  category: OpportunityCategory | null;
  eligibility: string | null;
  format: CloudQuestFormat | null;
  /** format 不是 online 时必填。 */
  location: string | null;
  schedule: string | null;
  start_date: ISODate | null;
  end_date: ISODate | null;
  hours_per_week: number | null;
  /** 学生得到什么（"unpaid" 也是合法的回答）。 */
  compensation: string | null;
  pay_usd: number | null;
  /** 发布者声明：不收任何费用。离开草稿前必须为 true（「收费任务不允许」就是靠它执行的）。 */
  no_fee: boolean;
  /** 发布者声明：不要求预先付款。离开草稿前必须为 true。 */
  no_upfront_payment: boolean;
  deadline: ISODate | null;
  /** 官方链接：`https://` 开头、不含空白。 */
  source_url: string | null;
}

export type CloudQuestContentField = keyof CloudQuestContent;

/** 内容列（客户端能写的列），按表单顺序。用对象字面量 + satisfies 写：漏掉或多出一列都编译失败。 */
export const CLOUD_QUEST_CONTENT_FIELDS: readonly CloudQuestContentField[] = Object.keys({
  title: true,
  goal: true,
  category: true,
  eligibility: true,
  format: true,
  location: true,
  schedule: true,
  start_date: true,
  end_date: true,
  hours_per_week: true,
  compensation: true,
  pay_usd: true,
  no_fee: true,
  no_upfront_payment: true,
  deadline: true,
  source_url: true,
} satisfies Record<CloudQuestContentField, true>) as CloudQuestContentField[];

/** `connect_quests` 的一行（发布者读自己的；审核人读非草稿的；学生只经 connect_published_quests() 读已发布的）。 */
export interface CloudQuest extends CloudQuestContent {
  id: string;
  publisher_id: string;
  status: QuestStatus;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  /**
   * 第一次提交审核的时间：第一次提交时填上，之后不再改变、撤回成草稿也不清空（客户端不能写）。
   * 不为空的任务不能删除（deleteQuestRefusal 的 everSubmitted）。
   */
  first_submitted_at: string | null;
  reviewed_at: string | null;
  published_at: string | null;
  /**
   * 被拒绝或移除的原因（connect_0004）：拒绝 / 移除时写入，撤回成草稿后保留，重新提交时清空（客户端不能写）。
   * 客户端不认识的值读成 UNKNOWN_REASON。connect_0004 之前就被拒绝 / 移除的任务可能为 null。
   */
  review_reason: QuestReason | UnknownReason | null;
}

/** 分享出去的一条证据：只有种类、状态和技能——没有标题，也没有 id。状态只能是 CLOUD_EVIDENCE_STATUSES。 */
export interface CloudTalentEvidence {
  kind: EvidenceKind;
  status: CloudEvidenceStatus;
  skills: string[];
}

/** 学生的分享设置（`connect_save_talent_settings` 的 p_settings，键正好是这九个）。 */
export interface CloudTalentSettings {
  sharing_on: boolean;
  share_skills: boolean;
  skills: StudentSkill[];
  share_interests: boolean;
  interests: string[];
  share_evidence: boolean;
  evidence: CloudTalentEvidence[];
  share_note: boolean;
  collaboration_note: string | null;
}

/** p_settings 的九个键（与 SQL 里检查的键集合相同）。 */
export const CLOUD_TALENT_SETTINGS_KEYS: readonly (keyof CloudTalentSettings)[] = Object.keys({
  sharing_on: true,
  share_skills: true,
  skills: true,
  share_interests: true,
  interests: true,
  share_evidence: true,
  evidence: true,
  share_note: true,
  collaboration_note: true,
} satisfies Record<keyof CloudTalentSettings, true>) as (keyof CloudTalentSettings)[];

/** `connect_talent_settings` 的一行（只有学生本人读得到）：设置 + 数据库维护的字段。 */
export interface CloudTalentSettingsRow extends CloudTalentSettings {
  account_id: string;
  share_handle: string;
  locked_by_review: boolean;
  updated_at: string;
}

/** `connect_talent_cards` 的一行：发布者能查到的只有它，没有账号 id；每一项为 null = 没有分享。 */
export interface CloudTalentCard {
  share_handle: string;
  skills: StudentSkill[] | null;
  interests: string[] | null;
  evidence: CloudTalentEvidence[] | null;
  collaboration_note: string | null;
  updated_on: ISODate;
}

/** 名片的内容部分（`cardFromSettings` 的结果）。 */
export type CloudTalentCardContent = Omit<CloudTalentCard, 'share_handle' | 'updated_on'>;

/** `connect_invitations` 的一行。邀请只指向一个审核过的任务，没有发布者写的留言，也没有学生的联系方式。 */
export interface CloudInvitation {
  id: string;
  publisher_id: string;
  share_handle: string;
  quest_id: string;
  status: CloudInvitationStatus;
  sent_at: string;
  responded_at: string | null;
}

/** 举报任务或邀请时存下的任务内容列（两个「不收费」声明不在里面）。 */
export const REPORT_QUEST_SNAPSHOT_FIELDS = [
  'title',
  'goal',
  'category',
  'eligibility',
  'format',
  'location',
  'schedule',
  'start_date',
  'end_date',
  'hours_per_week',
  'compensation',
  'pay_usd',
  'deadline',
  'source_url',
] as const satisfies readonly CloudQuestContentField[];
export type ReportQuestSnapshotField = (typeof REPORT_QUEST_SNAPSHOT_FIELDS)[number];

/**
 * 举报任务或邀请时的 snapshot：任务的 14 个内容列加发布者的名字。举报人当时看不到的部分为 null
 * （任务内容只在任务已发布、发布者已核实时看得到；发布者名字只在已核实时）。
 */
export type CloudReportQuestSnapshot = { [K in ReportQuestSnapshotField]: CloudQuestContent[K] | null } & {
  publisher_display_name: string | null;
};

/** 举报发布者时的 snapshot：发布者资料；发布者没核实时四项都是 null。 */
export const REPORT_PUBLISHER_SNAPSHOT_FIELDS = ['display_name', 'kind', 'organization_url', 'description'] as const;
export type CloudReportPublisherSnapshot = {
  display_name: string | null;
  kind: PublisherKind | null;
  organization_url: string | null;
  description: string | null;
};

/** 举报名片时的 snapshot：名片上的四项（与 connect_talent_cards 相同，没分享的项为 null）。 */
export const REPORT_CARD_SNAPSHOT_FIELDS = ['skills', 'interests', 'evidence', 'collaboration_note'] as const;
export type CloudReportCardSnapshot = CloudTalentCardContent;

/** 按举报对象的种类，`connect_reports.snapshot` 的形状。 */
export interface CloudReportSnapshotByKind {
  publisher: CloudReportPublisherSnapshot;
  quest: CloudReportQuestSnapshot;
  invitation: CloudReportQuestSnapshot;
  talent_card: CloudReportCardSnapshot;
}
export type CloudReportSnapshot = CloudReportSnapshotByKind[ReportTargetKind];

/**
 * `connect_reports` 的一行。审核人的说明不在这里（在审核记录里），所以举报人看不到。
 * 客户端直接读表时没有 snapshot 这一列（列级授权）：只有审核人能通过 `connect_report_snapshot()` 读它。
 */
export interface CloudReport {
  id: string;
  reporter_id: string | null;
  target_kind: ReportTargetKind;
  target_id: string;
  /** 涉及的发布者；举报名片时为 null，发布者删除账号后也为 null（举报留着，照常处理）。 */
  publisher_id: string | null;
  quest_id: string | null;
  /** 只有举报名片时才有。 */
  share_handle: string | null;
  reason: ReportReason;
  details: string | null;
  /**
   * 提交时举报人看得到的内容（由 connect_file_report 填，形状按 target_kind，见 CloudReportSnapshotByKind）。
   * 之后对方改内容、撤回、删账号都不影响它。
   */
  snapshot: CloudReportSnapshot | null;
  status: ReportStatus;
  created_at: string;
  handled_at: string | null;
}

// ───────────────────────────── 小工具 ─────────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isOneOf<T extends string>(values: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (values as readonly string[]).includes(v);
}

/** 字符数（按码点），与 Postgres 的 `char_length` 相同。 */
function charLength(s: string): number {
  return Array.from(s).length;
}

/** Postgres `btrim(s)` 的默认行为：只去掉首尾的空格（U+0020）。 */
function btrim(s: string): string {
  return s.replace(/^ +| +$/g, '');
}

/** 字符串，且去掉首尾空格后非空。 */
const nonBlank = (v: unknown): v is string => typeof v === 'string' && btrim(v) !== '';

const isNullish = (v: unknown): v is null | undefined => v === null || v === undefined;

/** 数组的每一项都满足 test。稀疏数组的空位也检查（JSON 里它会变成 null）。 */
function allItems(values: readonly unknown[], test: (v: unknown) => boolean): boolean {
  for (let i = 0; i < values.length; i += 1) if (!test(values[i])) return false;
  return true;
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === 'string');
const unique = (xs: readonly string[]): string[] => Array.from(new Set(xs));

/** 只有明确是 18_plus 才按成年处理（isMinorBand：缺失、损坏、不认识的值都按 13–17 岁）。 */
const isAdult = (band: AgeBand | null | undefined): boolean => !isMinorBand(band);

/** 截止日期还没过（deadline ≥ today）。任一日期不是合法的 YYYY-MM-DD 时为 false（证明不了没过）。 */
function deadlineOpen(deadline: unknown, today: unknown): boolean {
  return isStrictISODate(deadline) && isStrictISODate(today) && deadline >= today;
}

/** 今天已经用了 used 次，再来一次是否超过 limit（与 connect_bump_daily 相同：加 1 之后大于上限就拒绝）。 */
function overDailyLimit(used: unknown, limit: number): boolean {
  return !(typeof used === 'number' && Number.isInteger(used) && used >= 0 && used + 1 <= limit);
}

/**
 * timestamptz 的文本 → 自 1970-01-01 UTC 起的微秒数（数据库按微秒比较时间戳）。认数据库输出的写法：
 * `2026-12-05 10:00:00.123456+00`（::text）、`2026-12-05T10:00:00.123456+00:00`（JSON / PostgREST）、结尾是 Z 的 ISO；
 * 小数秒 0–6 位。别的写法（没有时区、7 位以上小数、不存在的日期……）为 null。
 */
const TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)$/i;

function timestampMicros(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = TIMESTAMP_RE.exec(v);
  if (m === null) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const offsetMinutes = m[8] !== undefined ? 0 : (m[9] === '-' ? -1 : 1) * (Number(m[10]) * 60 + Number(m[11] ?? 0));
  if (h > 23 || mi > 59 || s > 59 || Number(m[10] ?? 0) > 15 || Number(m[11] ?? 0) > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi, s);
  const date = new Date(ms);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return (ms - offsetMinutes * 60_000) * 1000 + Number((m[7] ?? '').padEnd(6, '0'));
}

/** 两个时间戳是同一个时刻（精确到微秒）；任何一个读不懂时为 false（从严：按「对不上」处理）。 */
function sameInstant(a: unknown, b: unknown): boolean {
  const x = timestampMicros(a);
  return x !== null && x === timestampMicros(b);
}

/**
 * 审核发布者 / 任务时的说明（`v_note := nullif(btrim(p_note), '')`）：required 时（只有 reinstate，第二轮）没写或只有
 * 空格 → note_required；别的决定可以不写。写了但去掉首尾空格后超过 1000 个字符、或不是字符串 → invalid_input。
 */
function reviewNoteRefusal(note: unknown, required: boolean): ConnectErrorCode | null {
  if (required && (isNullish(note) || (typeof note === 'string' && btrim(note) === ''))) return 'note_required';
  if (!isNullish(note) && !(typeof note === 'string' && charLength(btrim(note)) <= CONNECT_MAX.review_note)) return 'invalid_input';
  return null;
}

// ───────────────────────────── 像联系方式吗 ─────────────────────────────

/** 先删掉的字符：零宽空格 / 非连接符 / 连接符、词连接符、U+FEFF、软连字符。 */
const CONTACT_DROPPED_RE = /[\u{200B}\u{200C}\u{200D}\u{2060}\u{FEFF}\u{AD}]/gu;
/** 换成普通空格的字符：制表符、换行、VT、FF、CR、U+0085、U+1680、U+2028、U+2029（NFKC 不会把它们变成空格）。 */
const CONTACT_SPACE_RE = /[\t\n\v\f\r\u{85}\u{1680}\u{2028}\u{2029}]/gu;
/** 都不带 u 标志：/i 只在 ASCII 字母之间不分大小写，与 SQL「先把 A–Z 换成 a–z 再匹配」相同。 */
const CONTACT_PATTERNS: readonly RegExp[] = [
  /(https?:\/\/|www\.)\S/i,
  /(?<![A-Za-z0-9_])[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|edu|gov|io|me|co|us|uk|ca|au|info|app|dev|ly|ai|xyz|gg|tv|cc|ee|link|site|online)(?![A-Za-z0-9_])/i,
  /[a-z0-9]\.[a-z]{2,}\//i,
  /[(\[]\s*(at|dot)\s*[)\]]/i,
];
/**
 * 单词 at、空格、一个 1–40 个字符的词、空格、单词 dot（jane at gmail dot com）。中间的词按码点数（与 Postgres 的
 * {1,40} 相同，一个 emoji 算 1 个），所以要 u 标志；带 u 的 /i 会按 Unicode 折叠大小写，于是不用 /i，
 * 而是先只把 ASCII 大写字母换成小写（与 SQL 的 translate 相同）。
 */
const CONTACT_AT_DOT_RE = /(?<![A-Za-z0-9_])at +[^ ]{1,40} +dot(?![A-Za-z0-9_])/u;
const asciiLower = (s: string): string => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());
const CONTACT_DATE_RE = /(?<![A-Za-z0-9_])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![A-Za-z0-9_])/g;
/** 去掉 YYYY-MM-DD 日期之后，这么多个 ASCII 数字就算电话号码。 */
const CONTACT_MIN_DIGITS = 7;

/**
 * 合作说明像联系方式（与 `connect_looks_like_contact` 是同一个定义，测试逐条比对两边）：
 * n = NFKC(s)，删掉零宽字符和软连字符，制表符 / 换行等换成空格。n 里只有空格（或为空）→ false。否则以下任何一条 → true：
 * s 超过 1000 个字符（码点）；n 里有 @；有 http:// / https:// / www. 后面紧跟非空白；有域名（常见后缀，两边是 ASCII 单词边界）；
 * 有「字母或数字.两个以上字母/」；有 (at) / [dot] 这样的写法；有「单词 at、空格、一个 1–40 个非空格字符的词、空格、
 * 单词 dot」（jane at gmail dot com 算；at a lab ... polka dot 中间隔了好几个词，不算）；
 * 去掉 YYYY-MM-DD 日期后一共有 7 个或更多 ASCII 数字（不管中间隔着什么）。
 * 不是字符串时为 false（与 SQL 的 null 相同）。只用在合作说明上：标签由词表管（isAllowedTag）。
 */
export function noteLooksLikeContact(s: string): boolean {
  if (typeof s !== 'string') return false;
  const n = s.normalize('NFKC').replace(CONTACT_DROPPED_RE, '').replace(CONTACT_SPACE_RE, ' ');
  if (!/[^ ]/.test(n)) return false;
  if (charLength(s) > CONNECT_MAX.collaboration_note) return true;
  if (n.includes('@')) return true;
  if (CONTACT_PATTERNS.some((re) => re.test(n))) return true;
  if (CONTACT_AT_DOT_RE.test(asciiLower(n))) return true;
  return (n.replace(CONTACT_DATE_RE, ' ').match(/[0-9]/g) ?? []).length >= CONTACT_MIN_DIGITS;
}

// ───────────────────────────── 标签词表 ─────────────────────────────

const TAG_SET: ReadonlySet<string> = new Set(CONNECT_TAG_VOCABULARY);

/**
 * 标签的归一化写法（就是 lib/tags.ts 的 normalizeTag：去首尾空白、转小写、连续的空白 / 下划线 / 连字符合并成一个下划线）。
 * SQL 的 `connect_normalize_tag` 只把 ASCII 字母和开尔文符号转小写；其余非 ASCII 字符两边写法可能不同，
 * 但那样的结果都不在词表里，所以「在不在词表里」和存下来的写法两边完全相同。
 */
export function normalizeCloudTag(s: string): string {
  return typeof s === 'string' ? normalizeTag(s) : '';
}

/**
 * 归一化之后在词表（./vocabulary 的 CONNECT_TAG_VOCABULARY = 表 connect_tag_vocabulary）里。
 * 不看长度：保存时 1–60 个字符的检查（invalid_input）在这之前，见 validateTalentSettings。
 */
export function isAllowedTag(s: unknown): s is string {
  return typeof s === 'string' && TAG_SET.has(normalizeTag(s));
}

/** 存下来的标签列表：归一化、只留词表里的、去重（留第一次出现的）。 */
function storedTags(values: unknown): string[] {
  return unique(list(values).filter(isAllowedTag).map(normalizeTag));
}

// ───────────────────────────── 发布者 ─────────────────────────────

/**
 * 能否注册成发布者（`connect_register_publisher`）：不是明确 18_plus → adults_only；
 * 账号有 reviewer 角色 → reviewers_cannot_publish（审核人和发布者必须是不同的人）。
 * roles 不是数组（读不到角色）时也按 reviewers_cannot_publish 拒绝（从严）。
 */
export function canRegisterPublisher(
  ageBand: AgeBand | null | undefined,
  roles: readonly AccountRole[] | null | undefined,
): ConnectErrorCode | null {
  if (!isAdult(ageBand)) return 'adults_only';
  if (!Array.isArray(roles) || roles.includes('reviewer')) return 'reviewers_cannot_publish';
  return null;
}

/** 发布者资料里学生读得到、审核人核对过的四项。 */
export type PublisherProfileFields = Pick<CloudPublisher, 'display_name' | 'kind' | 'organization_url' | 'description'>;

/** 可选的资料（网址、简介）：去掉首尾空格，空白视为没填（null）。 */
const optionalText = (v: unknown): string | null => (typeof v === 'string' && btrim(v) !== '' ? btrim(v) : null);

/**
 * `connect_update_publisher` 会不会把发布者退回未核实：只有已核实的发布者、而且名称、种类、网址、简介有任何一项变了
 * （按数据库存的写法比：名称去首尾空格；网址、简介去首尾空格，空白 = null）。before 是现在的资料，after 是要保存的。
 * 只回答「保存成功的话会不会退回」：保存本身会不会被拒绝（suspended、invalid_input）另算。after 不是对象时按「变了」处理。
 */
export function publisherUpdateResets(
  before: (PublisherProfileFields & { status: PublisherStatus }) | null | undefined,
  after: Partial<PublisherProfileFields> | null | undefined,
): boolean {
  if (!isObj(before) || before.status !== 'verified') return false;
  if (!isObj(after)) return true;
  const name = typeof after.display_name === 'string' ? btrim(after.display_name) : null;
  return (
    name !== before.display_name ||
    after.kind !== before.kind ||
    optionalText(after.organization_url) !== (before.organization_url ?? null) ||
    optionalText(after.description) !== (before.description ?? null)
  );
}

const PUBLISHER_NEXT: Record<PublisherDecision, Partial<Record<PublisherStatus, PublisherStatus>>> = {
  verify: { unverified: 'verified' },
  unverify: { verified: 'unverified' },
  suspend: { unverified: 'suspended', verified: 'suspended' },
  reinstate: { suspended: 'unverified' },
};

/** 审核决定之后发布者的状态；这个决定在当前状态下不允许（SQL 抛 bad_transition）、或状态 / 决定不认识时为 null。 */
export function publisherTransition(
  status: PublisherStatus | null | undefined,
  decision: PublisherDecision | null | undefined,
): PublisherStatus | null {
  if (!isOneOf(PUBLISHER_STATUSES, status) || !isOneOf(PUBLISHER_DECISIONS, decision)) return null;
  return PUBLISHER_NEXT[decision][status] ?? null;
}

export interface ReviewPublisherFacts {
  /** 调用者是审核人（`connect_is_reviewer`：有 reviewer 角色、是成年账号、没有发布者身份）。 */
  isReviewer: boolean;
  /** 要审核的账号就是调用者自己。 */
  ownRecord: boolean;
  /** 要审核的发布者现在的状态和 updated_at；不存在时为 null。 */
  publisher: { status: PublisherStatus | null | undefined; updated_at: string | null | undefined } | null | undefined;
  /** 发布者账号的年龄段（核实时再查一次）。 */
  ageBand: AgeBand | null | undefined;
  decision: PublisherDecision | null | undefined;
  /**
   * 原因（connect_0004）：unverify / suspend 必须是 CONNECT_PUBLISHER_REASONS.reviewer 里的一项（否则 reason_required）；
   * verify / reinstate 必须为 null（否则 invalid_input；reinstate 的 reinstated 由数据库自己填）。
   */
  reason: string | null | undefined;
  /**
   * 审核说明：reinstate 必须写（note_required，第二轮：恢复没有原因代码，说明是唯一的理由记录）；verify / unverify /
   * suspend 可以不写。写了最多 1000 个字符（去掉首尾空格后）。
   */
  note: string | null | undefined;
  /**
   * 审核人看到的那一版资料的 updated_at（只有 verify 看它）。数据库按微秒比较：页面必须原样传回从数据库读到的字符串，
   * 不能经过 JS 的 Date（只到毫秒，会对不上，按 stale 拒绝）。
   */
  seenUpdatedAt: string | null | undefined;
}

/** 审核人必须选原因的发布者决定（connect_0004）：unverify、suspend。 */
export const PUBLISHER_DECISIONS_WITH_REASON: readonly PublisherDecision[] = ['unverify', 'suspend'];

/**
 * 审核原因（`connect_review_publisher` / `connect_review_quest` 的 p_reason，connect_0004）：
 * 这个决定要原因时，不是 allowed 里的一项（null、空白、不认识的值、自动原因）→ reason_required；
 * 不要原因时，不是 null → invalid_input（undefined 按 null）。
 */
function reviewReasonRefusal(reason: unknown, needsReason: boolean, allowed: readonly string[]): ConnectErrorCode | null {
  if (needsReason) return isOneOf(allowed, reason) ? null : 'reason_required';
  return isNullish(reason) ? null : 'invalid_input';
}

/**
 * 审核发布者会不会被拒绝（`connect_review_publisher`），按 SQL 的顺序：not_reviewer → own_record（审核自己）→
 * not_found → bad_transition（publisherTransition 为 null）→ stale（verify 时 seenUpdatedAt 不是资料现在的 updated_at，
 * 或没给）→ reason_required（unverify / suspend 没选审核人可选的原因）/ invalid_input（verify / reinstate 带了原因）→
 * note_required（reinstate 没写说明）→ invalid_input（说明太长）→ adults_only（verify 时账号不是明确 18_plus）。
 * 除 reinstate 外说明可以不写。
 */
export function reviewPublisherRefusal(facts: ReviewPublisherFacts): ConnectErrorCode | null {
  const f: Partial<ReviewPublisherFacts> = isObj(facts) ? facts : {};
  if (f.isReviewer !== true) return 'not_reviewer';
  if (f.ownRecord !== false) return 'own_record';
  const publisher = isObj(f.publisher) ? f.publisher : null;
  if (publisher === null) return 'not_found';
  if (publisherTransition(publisher.status, f.decision) === null) return 'bad_transition';
  const verify = f.decision === 'verify';
  if (verify && !sameInstant(f.seenUpdatedAt, publisher.updated_at)) return 'stale';
  const needsReason = PUBLISHER_DECISIONS_WITH_REASON.includes(f.decision as PublisherDecision);
  const reason = reviewReasonRefusal(f.reason, needsReason, CONNECT_PUBLISHER_REASONS.reviewer);
  if (reason !== null) return reason;
  const note = reviewNoteRefusal(f.note, f.decision === 'reinstate');
  if (note !== null) return note;
  if (verify && !isAdult(f.ageBand)) return 'adults_only';
  return null;
}

// ───────────────────────────── 任务 ─────────────────────────────

const QUEST_NEXT: Record<QuestAction, Partial<Record<QuestStatus, QuestStatus>>> = {
  submit: { draft: 'in_review' },
  withdraw: { in_review: 'draft', published: 'draft', rejected: 'draft' },
  approve: { in_review: 'published' },
  reject: { in_review: 'rejected' },
  remove: { published: 'removed' },
};

/** 任务做了这个动作之后的状态；不允许（SQL 抛 bad_transition）、或状态 / 动作不认识时为 null。 */
export function questTransition(
  status: QuestStatus | null | undefined,
  action: QuestAction | null | undefined,
): QuestStatus | null {
  if (!isOneOf(QUEST_STATUSES, status) || !isOneOf(QUEST_ACTIONS, action)) return null;
  return QUEST_NEXT[action][status] ?? null;
}

/** 完整性约束要求填写的文字列（去掉首尾空格后非空）。deadline 另算（它是日期列）。 */
const REQUIRED_TEXT_FIELDS = [
  'title',
  'goal',
  'eligibility',
  'schedule',
  'compensation',
  'source_url',
] as const satisfies readonly CloudQuestContentField[];

/** 完整性约束只要求「不是 null」的选择列（取值是否在清单里由列约束管）。 */
const REQUIRED_CHOICE_FIELDS = ['category', 'format'] as const satisfies readonly CloudQuestContentField[];

/**
 * 表约束 `connect_quests_complete` 里「离开草稿」的那一半：title、goal、eligibility、schedule、compensation、source_url
 * 去掉首尾空格后非空；category、format、deadline 不是 null；no_fee 与 no_upfront_payment 都是 true；
 * format 是 online，或 location 非空。不看 status（约束本身还放过 status = 'draft' 的行）。
 * 取值是否合法（类别、链接、日期格式……，包括空白的类别）由各列自己的约束管，见 questProblems。
 */
export function questIsComplete(quest: Partial<CloudQuestContent> | null | undefined): boolean {
  if (!isObj(quest)) return false;
  const q: Record<string, unknown> = quest;
  return (
    REQUIRED_TEXT_FIELDS.every((f) => nonBlank(q[f])) &&
    REQUIRED_CHOICE_FIELDS.every((f) => !isNullish(q[f])) &&
    nonBlank(q.deadline) &&
    q.no_fee === true &&
    q.no_upfront_payment === true &&
    (q.format === 'online' || nonBlank(q.location))
  );
}

export type CloudQuestProblemCode =
  | 'required'
  | 'too_long'
  | 'not_https'
  | 'bad_date'
  | 'deadline_passed'
  | 'out_of_range'
  | 'must_confirm'
  | 'end_before_start';

export interface CloudQuestProblem {
  field: CloudQuestContentField;
  code: CloudQuestProblemCode;
}

const HTTPS_RE = /^https:\/\/\S+$/;

/**
 * 表单逐项提示，按 CLOUD_QUEST_CONTENT_FIELDS 的顺序；没有问题时为 []。
 * - required / must_confirm：完整性约束（与 questIsComplete 同一条规则；location 在 format 不是 online 时必填）；
 * - too_long：超过 CONNECT_MAX 的长度（按字符数，空白也算，与列约束相同）；
 * - out_of_range：类别 / 形式不是 null 又不在清单里（空字符串、只有空格也算：列约束不让它存进去，草稿也不行），
 *   每周小时不在 (0, 168]，报酬不在 [0, 1000000]；不是有限数字（NaN、±Infinity）也算；
 * - bad_date：不是合法的 YYYY-MM-DD；end_before_start：结束早于开始（同一天可以）；
 * - not_https：source_url 不是 null 又不是 `https://` 加非空白字符（空白的链接既是 required 也是 not_https）；
 * - deadline_passed：截止日期早于 today（提交时的检查）；today 本身不合法时也报（证明不了没过）。
 */
export function questProblems(quest: Partial<CloudQuestContent> | null | undefined, today: ISODate): CloudQuestProblem[] {
  const q: Record<string, unknown> = isObj(quest) ? quest : {};
  const out: CloudQuestProblem[] = [];
  const add = (field: CloudQuestContentField, code: CloudQuestProblemCode) => out.push({ field, code });

  const text = (field: CloudQuestContentField, max: number, required: boolean) => {
    const v = q[field];
    if (required && !nonBlank(v)) add(field, 'required');
    if (typeof v === 'string' && charLength(v) > max) add(field, 'too_long');
  };
  const choice = (field: CloudQuestContentField, values: readonly string[]) => {
    const v = q[field];
    if (isNullish(v)) add(field, 'required');
    else if (!isOneOf(values, v)) add(field, 'out_of_range');
  };
  const date = (field: CloudQuestContentField) => {
    const v = q[field];
    if (!isNullish(v) && !isStrictISODate(v)) add(field, 'bad_date');
  };
  const number = (field: CloudQuestContentField, ok: (n: number) => boolean) => {
    const v = q[field];
    if (!isNullish(v) && !(typeof v === 'number' && Number.isFinite(v) && ok(v))) add(field, 'out_of_range');
  };
  const confirmed = (field: CloudQuestContentField) => {
    if (q[field] !== true) add(field, 'must_confirm');
  };

  text('title', CONNECT_MAX.quest_title, true);
  text('goal', CONNECT_MAX.quest_goal, true);
  choice('category', OPPORTUNITY_CATEGORIES);
  text('eligibility', CONNECT_MAX.quest_eligibility, true);
  choice('format', CLOUD_QUEST_FORMATS);
  text('location', CONNECT_MAX.quest_location, q.format !== 'online');
  text('schedule', CONNECT_MAX.quest_schedule, true);
  date('start_date');
  date('end_date');
  if (isStrictISODate(q.start_date) && isStrictISODate(q.end_date) && q.end_date < q.start_date) {
    add('end_date', 'end_before_start');
  }
  number('hours_per_week', (n) => n > 0 && n <= CONNECT_MAX.quest_hours_per_week);
  text('compensation', CONNECT_MAX.quest_compensation, true);
  number('pay_usd', (n) => n >= 0 && n <= CONNECT_MAX.quest_pay_usd);
  confirmed('no_fee');
  confirmed('no_upfront_payment');

  if (!nonBlank(q.deadline)) add('deadline', 'required');
  else if (!isStrictISODate(q.deadline)) add('deadline', 'bad_date');
  else if (!deadlineOpen(q.deadline, today)) add('deadline', 'deadline_passed');

  if (!nonBlank(q.source_url)) add('source_url', 'required');
  if (!isNullish(q.source_url) && !(typeof q.source_url === 'string' && HTTPS_RE.test(q.source_url))) add('source_url', 'not_https');
  if (typeof q.source_url === 'string' && charLength(q.source_url) > CONNECT_MAX.quest_source_url) {
    add('source_url', 'too_long');
  }
  return out;
}

export interface PaymentFlag {
  field: CloudQuestContentField;
  /** PAYMENT_TERMS 里的词（固定写法，页面可以拿它高亮或翻译）。 */
  term: string;
}

/** paymentFlags 检查的文字列。 */
export const PAYMENT_FLAG_FIELDS = [
  'title',
  'goal',
  'eligibility',
  'schedule',
  'compensation',
] as const satisfies readonly CloudQuestContentField[];

/**
 * 可能表示「学生要付钱」的英文词（整词匹配，不分大小写，含复数 / 常见词形）。
 * 词组排在单词前面：「application fee」已经列出时，同一处的「fee」不再重复列出。
 */
const PAYMENT_TERMS: readonly { term: string; re: RegExp }[] = [
  { term: 'application fee', re: /\bapplication\s+fees?\b/gi },
  { term: 'registration fee', re: /\bregistration\s+fees?\b/gi },
  { term: 'registration cost', re: /\bregistration\s+costs?\b/gi },
  { term: 'payment required', re: /\bpayments?\s+(?:is\s+|are\s+)?required\b/gi },
  { term: 'pay to', re: /\bpay\s+to\b/gi },
  { term: 'fee', re: /\bfees?\b/gi },
  { term: 'deposit', re: /\bdeposits?\b/gi },
  { term: 'tuition', re: /\btuition\b/gi },
  { term: 'buy', re: /\b(?:buy|buys|buying|bought)\b/gi },
  { term: 'purchase', re: /\bpurchas(?:e|es|ed|ing)\b/gi },
];

/**
 * 标题、目标、资格、时间安排、报酬里可能表示「学生要付钱」的词，按字段顺序、再按 PAYMENT_TERMS 的顺序。
 * 只是给发布者和审核人的提醒，不是判断：不理解否定（"no fee" 也会列出 fee），也不阻止提交。
 */
export function paymentFlags(quest: Partial<CloudQuestContent> | null | undefined): PaymentFlag[] {
  const q: Record<string, unknown> = isObj(quest) ? quest : {};
  const out: PaymentFlag[] = [];
  for (const field of PAYMENT_FLAG_FIELDS) {
    const text = q[field];
    if (typeof text !== 'string') continue;
    const covered: [number, number][] = [];
    for (const { term, re } of PAYMENT_TERMS) {
      const spans = Array.from(text.matchAll(re), (m): [number, number] => [m.index ?? 0, (m.index ?? 0) + m[0].length]);
      if (spans.some(([s, e]) => !covered.some(([cs, ce]) => cs <= s && e <= ce))) out.push({ field, term });
      covered.push(...spans);
    }
  }
  return out;
}

export interface SubmitQuestFacts {
  /** 提交者自己的发布者状态。 */
  publisherStatus: PublisherStatus | null | undefined;
  /** 要提交的任务（含 status）；不是自己的或不存在时为 null。 */
  quest: (Partial<CloudQuestContent> & { status?: QuestStatus | null }) | null | undefined;
  /** 今天（UTC）。 */
  today: ISODate;
  /** 今天（UTC）已经提交过的次数。 */
  submittedToday: number;
}

/**
 * 提交审核会不会被拒绝（`connect_submit_quest`），按 SQL 的顺序：not_found → bad_transition（不是草稿）→
 * suspended → not_verified → incomplete → deadline_passed → daily_limit（今天已提交 CONNECT_LIMITS.quest_submissions_per_day 次）。
 * 不会被拒绝时为 null。
 */
export function submitQuestRefusal(facts: SubmitQuestFacts): ConnectErrorCode | null {
  const f: Partial<SubmitQuestFacts> = isObj(facts) ? facts : {};
  const quest = isObj(f.quest) ? f.quest : null;
  if (quest === null) return 'not_found';
  if (questTransition(quest.status, 'submit') === null) return 'bad_transition';
  if (f.publisherStatus === 'suspended') return 'suspended';
  if (f.publisherStatus !== 'verified') return 'not_verified';
  if (!questIsComplete(quest)) return 'incomplete';
  if (!deadlineOpen(quest.deadline, f.today)) return 'deadline_passed';
  if (overDailyLimit(f.submittedToday, CONNECT_LIMITS.quest_submissions_per_day)) return 'daily_limit';
  return null;
}

export interface DeleteQuestFacts {
  /** 要删除的任务；不是调用者自己的或不存在时为 null。 */
  quest: { status: QuestStatus | null | undefined } | null | undefined;
  /**
   * 任务提交过审核（`first_submitted_at` 不为空；撤回成草稿的也算）。只有显式 false 才算没提交过。
   * 只看任务自己：提交过的任务可能已经有邀请或举报指向它，但发布者不该从删除成不成功里看出有没有人举报。
   */
  everSubmitted: boolean;
}

/**
 * 删除任务会不会被拒绝（`connect_delete_quest`；表上没有删除权限，只能走这个函数）：not_found →
 * bad_transition（不是草稿，或者提交过审核：删除可能销毁邀请和举报的证据，所以一律不能删）。
 * 从没提交过的草稿不会被任何东西引用。删除没有「之后的状态」，所以不放进 questTransition。
 */
export function deleteQuestRefusal(facts: DeleteQuestFacts): ConnectErrorCode | null {
  const f: Partial<DeleteQuestFacts> = isObj(facts) ? facts : {};
  const quest = isObj(f.quest) ? f.quest : null;
  if (quest === null) return 'not_found';
  if (quest.status !== 'draft' || f.everSubmitted !== false) return 'bad_transition';
  return null;
}

/** 审核人对任务的决定（`connect_review_quest` 的 p_decision）。 */
export type QuestReviewDecision = Extract<QuestAction, 'approve' | 'reject' | 'remove'>;
const QUEST_REVIEW_DECISIONS: readonly QuestReviewDecision[] = ['approve', 'reject', 'remove'];

export interface ReviewQuestFacts {
  /** 调用者是审核人（`connect_is_reviewer`）。 */
  isReviewer: boolean;
  /** 要审核的任务现在的状态和 submitted_at；不存在时为 null（草稿对审核人等于不存在）。 */
  quest: { status: QuestStatus | null | undefined; submitted_at: string | null | undefined } | null | undefined;
  /** 任务是调用者自己的（审核人没有发布者身份，实际不会发生；SQL 仍然多查一次）。 */
  ownRecord: boolean;
  decision: QuestReviewDecision | null | undefined;
  /**
   * 原因（connect_0004）：reject / remove 必须是 reviewerQuestReasonsFor(decision) 里的一项（否则 reason_required；
   * deadline_passed 只有 reject 能选）；approve 必须为 null（否则 invalid_input）。
   */
  reason: string | null | undefined;
  /** 审核说明：可选（connect_0004 起任何决定都可以不写），写了最多 1000 个字符（去掉首尾空格后）。 */
  note: string | null | undefined;
  /**
   * 审核人看到的那一版的 submitted_at（只有 approve / reject 看它）。数据库按微秒比较：页面必须原样传回从数据库读到的
   * 字符串，不能经过 JS 的 Date（只到毫秒，会对不上，按 stale 拒绝）。
   */
  seenSubmittedAt: string | null | undefined;
  /** 任务的发布者现在的状态（approve 时必须是 verified）。 */
  publisherStatus: PublisherStatus | null | undefined;
  /** 任务现在的截止日期（approve 时不能早于 today，connect_0004）。 */
  deadline: ISODate | null | undefined;
  /** 今天（UTC，`YYYY-MM-DD`；数据库用它自己的 UTC 当天）。 */
  today: ISODate;
}

/** 审核人必须选原因的任务决定（connect_0004）：reject、remove。 */
export const QUEST_DECISIONS_WITH_REASON: readonly QuestReviewDecision[] = ['reject', 'remove'];

/**
 * 这个任务决定审核人能选的原因（同 `connect_review_quest`，按 CONNECT_QUEST_REASONS.reviewer 的顺序）：reject 是全部；
 * remove 去掉 QUEST_REASONS_REJECT_ONLY（deadline_passed）；approve 和不认识的决定没有（不要原因）。
 */
export function reviewerQuestReasonsFor(decision: unknown): readonly ReviewerQuestReason[] {
  if (decision === 'reject') return CONNECT_QUEST_REASONS.reviewer;
  if (decision === 'remove') {
    return CONNECT_QUEST_REASONS.reviewer.filter((r) => !(QUEST_REASONS_REJECT_ONLY as readonly string[]).includes(r));
  }
  return [];
}

/**
 * 审核任务会不会被拒绝（`connect_review_quest`），按 SQL 的顺序：not_reviewer → not_found（不存在或是草稿）→
 * own_record → bad_transition（决定不认识或 questTransition 为 null）→ stale（approve / reject 时 seenSubmittedAt
 * 不是任务现在的 submitted_at：期间被撤回、修改、重新提交过；任一方为空也算）→ reason_required（reject / remove 没选
 * 审核人可选的原因；remove 选 deadline_passed 也算没选）/ invalid_input（approve 带了原因）→ invalid_input（说明太长）→ not_verified（approve 时发布者不是
 * verified）→ deadline_passed（approve 时截止日期早于 today；任一日期不合法也算，证明不了没过）。说明可以不写。
 * 拒绝和移除不看截止日期。
 */
export function reviewQuestRefusal(facts: ReviewQuestFacts): ConnectErrorCode | null {
  const f: Partial<ReviewQuestFacts> = isObj(facts) ? facts : {};
  if (f.isReviewer !== true) return 'not_reviewer';
  const quest = isObj(f.quest) ? f.quest : null;
  if (quest === null || quest.status === 'draft') return 'not_found';
  if (f.ownRecord !== false) return 'own_record';
  const decision = f.decision;
  if (!isOneOf(QUEST_REVIEW_DECISIONS, decision) || questTransition(quest.status, decision) === null) return 'bad_transition';
  if (decision !== 'remove' && !sameInstant(f.seenSubmittedAt, quest.submitted_at)) return 'stale';
  const reason = reviewReasonRefusal(f.reason, QUEST_DECISIONS_WITH_REASON.includes(decision), reviewerQuestReasonsFor(decision));
  if (reason !== null) return reason;
  const note = reviewNoteRefusal(f.note, false);
  if (note !== null) return note;
  if (decision === 'approve' && f.publisherStatus !== 'verified') return 'not_verified';
  if (decision === 'approve' && !deadlineOpen(f.deadline, f.today)) return 'deadline_passed';
  return null;
}

export interface SaveQuestDraftFacts {
  /** 调用者自己的发布者状态。 */
  publisherStatus: PublisherStatus | null | undefined;
  /** 新建一份草稿（insert）；改已有的草稿（update）时为 false。 */
  isNew: boolean;
  /** 调用者现在有几条从未提交过审核的草稿（status = 'draft' 且 first_submitted_at 为空；撤回成草稿的不算，第二轮）。 */
  draftCount: number;
}

/**
 * 存草稿（直接写 connect_quests）会不会被数据库的触发器拒绝（connect_0004），按触发器的顺序：
 * suspended（发布者已暂停：新建、修改都不行；撤回、删除走数据库函数，不受影响）→
 * draft_limit（新建时已有 CONNECT_LIMITS.drafts_per_publisher 条从未提交过的草稿；修改不看数量；数量不是非负整数时按已到上限）。
 * 只回答这两项：内容存不存得下见 questProblems，不是发布者时数据库报外键错误。
 */
export function saveQuestDraftRefusal(facts: SaveQuestDraftFacts): 'suspended' | 'draft_limit' | null {
  const f: Partial<SaveQuestDraftFacts> = isObj(facts) ? facts : {};
  if (f.publisherStatus === 'suspended') return 'suspended';
  if (f.isNew !== false && overDailyLimit(f.draftCount, CONNECT_LIMITS.drafts_per_publisher)) return 'draft_limit';
  return null;
}

// ───────────────────────────── 学生的分享设置与名片 ─────────────────────────────

const FLAG_KEYS = ['sharing_on', 'share_skills', 'share_interests', 'share_evidence', 'share_note'] as const;

/** 对象自己的键正好是 keys（不多不少）。 */
function hasExactKeys(o: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
}

/** 技能名、兴趣、证据技能：1–60 个字符。 */
const isTalentText = (v: unknown): v is string =>
  typeof v === 'string' && charLength(v) >= 1 && charLength(v) <= CONNECT_MAX.talent_text;

const isTextList = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length <= max && allItems(v, isTalentText);

const isSkill = (v: unknown): v is StudentSkill =>
  isObj(v) && hasExactKeys(v, ['name', 'level']) && isTalentText(v.name) && isOneOf(SKILL_LEVELS, v.level);

const isEvidence = (v: unknown): v is CloudTalentEvidence =>
  isObj(v) &&
  hasExactKeys(v, ['kind', 'status', 'skills']) &&
  isOneOf(EVIDENCE_KINDS, v.kind) &&
  isOneOf(CLOUD_EVIDENCE_STATUSES, v.status) &&
  isTextList(v.skills, CONNECT_MAX.talent_evidence_skills);

/**
 * 检查要保存的分享设置（`connect_save_talent_settings` 的前三步，先查完全部形状，再查标签，最后查说明）：
 * - invalid_input：不是对象，或键不正好是 CLOUD_TALENT_SETTINGS_KEYS；五个开关不是布尔值；
 *   skills 不是至多 30 个 `{name, level}`（键正好这两个，name 1–60 个字符，level 是 SkillLevel）；
 *   interests 不是至多 30 个 1–60 个字符的字符串；evidence 不是至多 30 个 `{kind, status, skills}`
 *   （键正好这三个——没有标题、没有 id；skills 至多 20 个 1–60 个字符的字符串）；collaboration_note 不是 null 或至多 1000 个字符。
 *   长度按学生写的原样算（归一化之前）。
 * - tag_not_allowed：任何技能名、兴趣、证据技能归一化后不在词表里（isAllowedTag；不论对应的开关是否打开）。
 * - contact_details：合作说明像联系方式（noteLooksLikeContact；不论 share_note，也不论年龄段）。
 * 没有问题时为 null。
 */
export function validateTalentSettings(input: unknown): ConnectErrorCode | null {
  if (!isObj(input) || !hasExactKeys(input, CLOUD_TALENT_SETTINGS_KEYS)) return 'invalid_input';
  if (!FLAG_KEYS.every((k) => typeof input[k] === 'boolean')) return 'invalid_input';
  const { skills, interests, evidence, collaboration_note: note } = input;
  if (!Array.isArray(skills) || skills.length > CONNECT_MAX.talent_skills || !allItems(skills, isSkill)) return 'invalid_input';
  if (!isTextList(interests, CONNECT_MAX.talent_interests)) return 'invalid_input';
  if (!Array.isArray(evidence) || evidence.length > CONNECT_MAX.talent_evidence || !allItems(evidence, isEvidence)) {
    return 'invalid_input';
  }
  if (note !== null && !(typeof note === 'string' && charLength(note) <= CONNECT_MAX.collaboration_note)) return 'invalid_input';

  const tags = [
    ...(skills as StudentSkill[]).map((s) => s.name),
    ...interests,
    ...(evidence as CloudTalentEvidence[]).flatMap((e) => e.skills),
  ];
  if (!tags.every(isAllowedTag)) return 'tag_not_allowed';
  return note !== null && noteLooksLikeContact(note) ? 'contact_details' : null;
}

function copyEvidence(e: CloudTalentEvidence): CloudTalentEvidence {
  return isObj(e) ? { ...e, skills: Array.isArray(e.skills) ? [...e.skills] : e.skills } : e;
}

/** 什么都不分享的设置（默认值）。 */
function nothingShared(): CloudTalentSettings {
  return {
    sharing_on: false,
    share_skills: false,
    skills: [],
    share_interests: false,
    interests: [],
    share_evidence: false,
    evidence: [],
    share_note: false,
    collaboration_note: null,
  };
}

/**
 * 存进数据库的设置（与 `connect_save_talent_settings` 写入的一致；settings 应当先通过 validateTalentSettings）：
 * - 标签：技能名、兴趣、证据技能都换成归一化写法（normalizeCloudTag）；同一个列表里归一化后重复的只留第一次出现的
 *   （技能保留第一次出现时的水平；证据技能在每条证据自己的列表里去重，证据本身不去重）；不在词表里的项去掉
 *   （通过了检查的设置里没有这样的项）；技能只留 `{name, level}`，证据只留 `{kind, status, skills}`。
 * - 13–17 岁（或年龄段不认识）：share_note 改为 false、collaboration_note 改为 null；
 * - 成年：空白的说明（去掉首尾空格后为空，或不是字符串）存为 null，share_note 保持原样；其余原样（说明不去首尾空格）。
 * 返回新对象，不修改输入；settings 不是对象时返回什么都不分享的设置。
 */
export function settingsForAgeBand(settings: CloudTalentSettings, ageBand: AgeBand | null | undefined): CloudTalentSettings {
  if (!isObj(settings)) return nothingShared();
  const skills: StudentSkill[] = [];
  const seen = new Set<string>();
  for (const s of list(settings.skills)) {
    if (!isObj(s) || !isAllowedTag(s.name)) continue;
    const name = normalizeTag(s.name);
    if (seen.has(name)) continue;
    seen.add(name);
    skills.push({ name, level: s.level as StudentSkill['level'] });
  }
  const evidence: CloudTalentEvidence[] = list(settings.evidence)
    .filter(isObj)
    .map((e) => ({ kind: e.kind as EvidenceKind, status: e.status as CloudEvidenceStatus, skills: storedTags(e.skills) }));
  const stored: CloudTalentSettings = { ...settings, skills, interests: storedTags(settings.interests), evidence };
  if (!isAdult(ageBand)) return { ...stored, share_note: false, collaboration_note: null };
  return { ...stored, collaboration_note: nonBlank(stored.collaboration_note) ? stored.collaboration_note : null };
}

export interface SaveTalentSettingsFacts {
  ageBand: AgeBand | null | undefined;
  /** 要保存的设置（任意值，先经 validateTalentSettings）。 */
  settings: unknown;
  /** 13–17 岁打开分享前勾选的「已经和家长 / 监护人 / 老师谈过」（只在页面状态里，不存储）。 */
  confirmedWithAdult: boolean;
  /** 已有的设置行被审核锁定（`locked_by_review`）；还没有设置行时为 false。 */
  locked: boolean;
}

/**
 * 保存会不会被拒绝（`connect_save_talent_settings`），按 SQL 的顺序：invalid_input → tag_not_allowed → contact_details →
 * adult_confirmation_required（13–17 岁或年龄段不认识、要打开分享、没有确认）→ sharing_locked（被锁定、要打开分享）。
 * 13–17 岁的合作说明不会让保存失败：它在存进去之前被清掉（settingsForAgeBand）。关掉分享永远不需要确认。
 */
export function saveTalentSettingsRefusal(facts: SaveTalentSettingsFacts): ConnectErrorCode | null {
  const f: Partial<SaveTalentSettingsFacts> = isObj(facts) ? facts : {};
  const invalid = validateTalentSettings(f.settings);
  if (invalid !== null) return invalid;
  const settings = settingsForAgeBand(f.settings as CloudTalentSettings, f.ageBand);
  if (!isAdult(f.ageBand) && settings.sharing_on && f.confirmedWithAdult !== true) return 'adult_confirmation_required';
  if (f.locked !== false && settings.sharing_on) return 'sharing_locked';
  return null;
}

/**
 * 发布者能看到的名片内容（与触发器 `connect_talent_sync_card` 相同）：只有分享打开、没有被审核锁定时才有；
 * 每一项只在对应开关打开且非空（数组至少一项；说明去掉首尾空格后非空）时出现，否则为 null；
 * 合作说明还要求账号明确是 18_plus、而且不像联系方式（noteLooksLikeContact，触发器再查一次）。四项都是 null 时整张名片
 * 为 null（数据库删除名片）。locked 只有显式 false 才算没锁定。settings 是存下来的那一行（标签已是归一化写法，
 * 见 settingsForAgeBand），各项原样复制。返回的数组是新的，不与输入共用。
 */
export function cardFromSettings(
  settings: CloudTalentSettings,
  ageBand: AgeBand | null | undefined,
  locked: boolean,
): CloudTalentCardContent | null {
  if (!isObj(settings) || settings.sharing_on !== true || locked !== false) return null;
  const shared = <T>(on: unknown, values: T[]): T[] | null => (on === true && Array.isArray(values) && values.length > 0 ? values : null);
  const skills = shared(settings.share_skills, settings.skills)?.map((s) => (isObj(s) ? { ...s } : s)) ?? null;
  const interests = shared(settings.share_interests, settings.interests)?.slice() ?? null;
  const evidence = shared(settings.share_evidence, settings.evidence)?.map(copyEvidence) ?? null;
  const text = settings.collaboration_note;
  const note = settings.share_note === true && nonBlank(text) && !noteLooksLikeContact(text) && isAdult(ageBand) ? text : null;
  if (skills === null && interests === null && evidence === null && note === null) return null;
  return { skills, interests, evidence, collaboration_note: note };
}

/** 学生在页面上的选择（与本地示例的 ShareSettings 对应）。 */
export interface TalentShareChoices {
  sharing_on: boolean;
  /** 选中的技能名（档案 skills[].name）。 */
  skills: readonly string[];
  share_interests: boolean;
  /** 选中的证据 id：只用来在档案里找证据，不会上传。 */
  evidence_ids: readonly string[];
  collaboration_note: string | null;
}

/**
 * 学生选了、但归一化后不在词表里、所以没有放进设置的标签（学生写的原样，按档案顺序，按原样去重；空白的不算），
 * 页面拿它告诉学生。
 * 选了的才算：skills = 选中的技能名；interests = share_interests 为 true 时档案里的兴趣；
 * evidence_skills = 选中的证据里的技能（各条证据合在一起）。
 */
export interface TalentTagsLeftOut {
  skills: string[];
  interests: string[];
  evidence_skills: string[];
}

/** talentShareFromProfile 的结果：要保存的设置，和没能放进去的标签。 */
export interface TalentShareFromProfile {
  settings: CloudTalentSettings;
  left_out: TalentTagsLeftOut;
}

/**
 * 从浏览器里的档案和学生的选择组装要保存的设置（结果总能通过 validateTalentSettings），同时列出没能放进去的标签：
 * - 标签（技能名、兴趣、证据技能）一律换成归一化写法；归一化后不在词表里的不放进设置，列进 left_out；
 *   归一化后重复的只留第一次出现的（技能保留第一次出现时的水平）；
 * - skills：选中的、档案里确实有的技能，只取 `{name, level}`；按档案顺序，最多 30 项；水平不认识的不要；
 * - interests：share_interests 为 true 时档案里的兴趣（最多 30 项），否则 []（没选的不离开浏览器）；
 * - evidence：选中的证据只留 `{kind, status, skills}`（证据技能最多 20 个）；按档案顺序，按 id 去重，最多 30 条；
 *   种类或状态不认识的证据不要；状态经过 cloudEvidenceStatus（附了材料、审阅过 → self_reported）；
 * - collaboration_note：去掉首尾空白，空白、超过 1000 个字符或像联系方式（noteLooksLikeContact）时为 null；
 * - share_skills / share_evidence / share_note = 对应的内容非空；share_interests = 选了且非空。
 * 永远不会带上证据标题、证据 id、档案 id、显示名、学校、地区、身份标签、出生日期或年龄。
 * 不看年龄段：保存前再经过 settingsForAgeBand（13–17 岁的说明在离开浏览器之前就清掉）。
 */
export function talentShareFromProfile(profile: StudentProfile, choices: TalentShareChoices): TalentShareFromProfile {
  const p: Record<string, unknown> = isObj(profile) ? profile : {};
  const c: Record<string, unknown> = isObj(choices) ? choices : {};
  const chosenSkills = new Set(strings(c.skills));
  const chosenEvidence = new Set(strings(c.evidence_ids));
  const left_out: TalentTagsLeftOut = { skills: [], interests: [], evidence_skills: [] };
  const leaveOut = (into: string[], raw: string) => {
    if (!into.includes(raw)) into.push(raw);
  };

  /** 一组学生写的标签 → 词表写法（去重、最多 max 个）；不在词表里的记进 leftOut。 */
  const tagsOf = (raw: unknown[], max: number, leftOut: string[]): string[] => {
    const out: string[] = [];
    for (const t of raw) {
      if (typeof t !== 'string') continue;
      const tag = normalizeTag(t);
      if (tag === '') continue;
      if (!TAG_SET.has(tag)) leaveOut(leftOut, t);
      else if (out.length < max && !out.includes(tag)) out.push(tag);
    }
    return out;
  };

  const skills: StudentSkill[] = [];
  for (const s of list(p.skills)) {
    if (!isObj(s) || typeof s.name !== 'string' || !chosenSkills.has(s.name) || !isOneOf(SKILL_LEVELS, s.level)) continue;
    const tag = normalizeTag(s.name);
    if (tag === '') continue;
    if (!TAG_SET.has(tag)) leaveOut(left_out.skills, s.name);
    else if (skills.length < CONNECT_MAX.talent_skills && !skills.some((x) => x.name === tag)) skills.push({ name: tag, level: s.level });
  }

  const interests = c.share_interests === true ? tagsOf(list(p.interests), CONNECT_MAX.talent_interests, left_out.interests) : [];

  const evidence: CloudTalentEvidence[] = [];
  const seenEvidence = new Set<string>();
  for (const e of list(p.evidence)) {
    if (evidence.length >= CONNECT_MAX.talent_evidence) break;
    if (!isObj(e) || typeof e.id !== 'string' || !chosenEvidence.has(e.id) || seenEvidence.has(e.id)) continue;
    if (!isOneOf(EVIDENCE_KINDS, e.kind) || !isOneOf(EVIDENCE_STATUSES, e.status)) continue;
    seenEvidence.add(e.id);
    evidence.push({
      kind: e.kind,
      status: cloudEvidenceStatus(e.status),
      skills: tagsOf(list(e.skills), CONNECT_MAX.talent_evidence_skills, left_out.evidence_skills),
    });
  }

  const trimmed = typeof c.collaboration_note === 'string' ? c.collaboration_note.trim() : '';
  const note =
    trimmed !== '' && charLength(trimmed) <= CONNECT_MAX.collaboration_note && !noteLooksLikeContact(trimmed) ? trimmed : null;

  const settings: CloudTalentSettings = {
    sharing_on: c.sharing_on === true,
    share_skills: skills.length > 0,
    skills,
    share_interests: interests.length > 0,
    interests,
    share_evidence: evidence.length > 0,
    evidence,
    share_note: note !== null,
    collaboration_note: note,
  };
  return { settings, left_out };
}

/** 只要设置（talentShareFromProfile(profile, choices).settings）；原来的调用方不用改。 */
export function talentSettingsFromProfile(profile: StudentProfile, choices: TalentShareChoices): CloudTalentSettings {
  return talentShareFromProfile(profile, choices).settings;
}

// ───────────────────────────── 邀请 ─────────────────────────────

export interface SendInvitationFacts {
  /** 发送者的发布者状态；不是发布者时为 null。 */
  publisherStatus: PublisherStatus | null | undefined;
  /** 邀请指向的任务；不是发送者自己的或不存在时为 null。 */
  quest: { status: QuestStatus | null | undefined; deadline: ISODate | null | undefined } | null | undefined;
  /** 今天（UTC）。 */
  today: ISODate;
  /** 发送者看得到这个句柄的名片：名片存在，而且学生没有屏蔽这个发布者（两种情况同一个代码，不透露屏蔽）。 */
  cardVisible: boolean;
  /** 句柄是发送者自己的。 */
  ownCard: boolean;
  /** 已经就这个任务邀请过这个句柄（不论状态）。 */
  alreadyInvited: boolean;
  /** 发送者对这个句柄已有一条待回应的邀请（不论任务）。 */
  pendingExists: boolean;
  /** 今天（UTC）已经发出的邀请数。 */
  sentToday: number;
}

/**
 * 发送邀请会不会被拒绝（`connect_send_invitation`），按 SQL 的顺序：not_publisher → suspended → not_verified →
 * quest_required（不是自己的、没发布、或截止日期已过）→ own_card → nothing_shared（没有名片，或被学生屏蔽）→
 * already_invited → pending_exists → daily_limit（今天已发 CONNECT_LIMITS.invitations_per_day 条）。
 * 对 13–17 岁的学生完全一样：发布者一侧不能据此推断学生的年龄。
 */
export function sendInvitationRefusal(facts: SendInvitationFacts): ConnectErrorCode | null {
  const f: Partial<SendInvitationFacts> = isObj(facts) ? facts : {};
  if (isNullish(f.publisherStatus)) return 'not_publisher';
  if (f.publisherStatus === 'suspended') return 'suspended';
  if (f.publisherStatus !== 'verified') return 'not_verified';
  const quest = isObj(f.quest) ? f.quest : null;
  if (quest === null || quest.status !== 'published' || !deadlineOpen(quest.deadline, f.today)) return 'quest_required';
  if (f.ownCard !== false) return 'own_card';
  if (f.cardVisible !== true) return 'nothing_shared';
  if (f.alreadyInvited !== false) return 'already_invited';
  if (f.pendingExists !== false) return 'pending_exists';
  if (overDailyLimit(f.sentToday, CONNECT_LIMITS.invitations_per_day)) return 'daily_limit';
  return null;
}

/** 13–17 岁（或年龄段不认识）的账号不能接受邀请：只能拒绝或屏蔽，申请走任务的官方链接。 */
export function canAcceptInvitations(ageBand: AgeBand | null | undefined): boolean {
  return isAdult(ageBand);
}

export interface RespondInvitationFacts {
  ageBand: AgeBand | null | undefined;
  action: InvitationResponse | null | undefined;
  /** 邀请的当前状态；不是发给自己的句柄、不存在、或发布者账号已经删除时为 null。 */
  status: CloudInvitationStatus | null | undefined;
  publisherStatus: PublisherStatus | null | undefined;
  questStatus: QuestStatus | null | undefined;
  /**
   * 学生自己的分享设置被审核锁定（`locked_by_review`）：锁定时不能接受邀请（拒绝、屏蔽仍然可以）。
   * connect_0004 起锁定时卡片消失，发给学生的待回应邀请随即改为已拒绝（和学生自己拒绝时一样，发布者看不出学生
   * 被处理过），所以锁定的学生通常没有待回应的邀请了；这一项仍然照 SQL 的顺序检查。
   */
  locked: boolean;
}

/**
 * 回应邀请会不会被拒绝（`connect_respond_invitation`），按 SQL 的顺序：
 * not_found（不是发给自己的、不存在、已撤回或状态不认识）→ bad_action（动作不是 accept / decline / block）→ 按动作：
 * - accept：bad_transition（不是待回应）→ adults_only_accept（不是明确 18_plus）→ sharing_locked（分享被审核锁定；
 *   locked 只有显式 false 才算没锁定）→ no_longer_available（发布者不再是 verified、或任务不再是 published）；
 *   第一版没有联系方式交换，接受不带任何联系方式；
 * - decline：只有 pending / accepted 可以，否则 bad_transition；
 * - block：任何（未撤回的）状态都可以。
 */
export function respondInvitationRefusal(facts: RespondInvitationFacts): ConnectErrorCode | null {
  const f: Partial<RespondInvitationFacts> = isObj(facts) ? facts : {};
  const status = f.status;
  if (!isOneOf(CLOUD_INVITATION_STATUSES, status) || status === 'withdrawn') return 'not_found';
  const action = f.action;
  if (!isOneOf(INVITATION_RESPONSES, action)) return 'bad_action';
  switch (action) {
    case 'accept': {
      if (status !== 'pending') return 'bad_transition';
      if (!isAdult(f.ageBand)) return 'adults_only_accept';
      if (f.locked !== false) return 'sharing_locked';
      if (f.publisherStatus !== 'verified' || f.questStatus !== 'published') return 'no_longer_available';
      return null;
    }
    case 'decline':
      return status === 'pending' || status === 'accepted' ? null : 'bad_transition';
    case 'block':
      return null;
  }
}

// ───────────────────────────── 举报 ─────────────────────────────

export interface FileReportFacts {
  targetKind: ReportTargetKind | null | undefined;
  reason: ReportReason | null | undefined;
  details: string | null | undefined;
  /**
   * 举报人看得到这个目标（看不到的一律 not_found，不透露它存不存在）：
   * - publisher：发布者已核实，或给举报人发过一条没被撤回的邀请（任何其他状态）；
   * - quest：在列表里（已发布、发布者已核实、截止日期不早于 UTC 今天），或举报人收到过指向它的、没被撤回的邀请；
   * - invitation：发给举报人的句柄、而且没被撤回；
   * - talent_card：举报人是有效发布者（已核实、成年账号）、名片存在、学生没有屏蔽举报人。
   */
  targetVisible: boolean;
  /** 目标是举报人自己的（自己的发布者记录、自己的任务、自己的名片）。invitation 不看这一项。 */
  ownTarget: boolean;
  /** 举报人对同一目标已有一条未处理的举报。 */
  alreadyReported: boolean;
  /** 今天（UTC）已经提交的举报数。 */
  reportedToday: number;
}

/**
 * 提交举报会不会被拒绝（`connect_file_report`），按 SQL 的顺序：invalid_input（理由不在 REPORT_REASONS 里，
 * 或补充说明去掉首尾空格后超过 1000 个字符；数据库存的也是去掉首尾空格后的说明，空白存为 null）→
 * bad_target（种类不认识）→ not_found（看不到，见 targetVisible）→ own_record（在可见性之后；invitation 没有这一步）→
 * already_reported → daily_limit（今天已提交 CONNECT_LIMITS.reports_per_day 条）。
 */
export function fileReportRefusal(facts: FileReportFacts): ConnectErrorCode | null {
  const f: Partial<FileReportFacts> = isObj(facts) ? facts : {};
  if (!isOneOf(REPORT_REASONS, f.reason)) return 'invalid_input';
  if (!isNullish(f.details) && !(typeof f.details === 'string' && charLength(btrim(f.details)) <= CONNECT_MAX.report_details)) {
    return 'invalid_input';
  }
  if (!isOneOf(REPORT_TARGET_KINDS, f.targetKind)) return 'bad_target';
  if (f.targetVisible !== true) return 'not_found';
  if (f.targetKind !== 'invitation' && f.ownTarget !== false) return 'own_record';
  if (f.alreadyReported !== false) return 'already_reported';
  if (overDailyLimit(f.reportedToday, CONNECT_LIMITS.reports_per_day)) return 'daily_limit';
  return null;
}

/** 一个发布者被维持（upheld）的举报里，有多少个不同的举报人、多少件不同的事。 */
export interface UpheldReportCounts {
  reporters: number;
  incidents: number;
}

/**
 * 数一个发布者被维持的举报（与 `connect_handle_report` 相同）：只看 status = 'upheld' 的；
 * reporters = 不同的 reporter_id（举报人删除账号后为 null，不计入）；
 * incidents = 不同的「事」，一件事 = quest_id ?? target_id（同一任务的任务举报和邀请举报算一件，举报发布者本人算一件）。
 * 调用方只传这个发布者的举报；形状不对的行跳过。
 */
export function upheldReportCounts(
  reports: readonly Pick<CloudReport, 'reporter_id' | 'target_id' | 'quest_id' | 'status'>[],
): UpheldReportCounts {
  const reporters = new Set<string>();
  const incidents = new Set<string>();
  for (const r of Array.isArray(reports) ? reports : []) {
    if (!isObj(r) || r.status !== 'upheld') continue;
    if (typeof r.reporter_id === 'string') reporters.add(r.reporter_id);
    const incident = typeof r.quest_id === 'string' ? r.quest_id : r.target_id;
    if (typeof incident === 'string') incidents.add(incident);
  }
  return { reporters: reporters.size, incidents: incidents.size };
}

/**
 * 发布者应被自动暂停（已暂停的不再重复）：被维持的举报来自 CONNECT_LIMITS.upheld_reports_to_suspend 个不同的举报人，
 * 或者涉及这么多件不同的事（见 upheldReportCounts）。同一个举报人对同一件事的多条举报只算一次。
 * 计数不是有限数字时那一项不算：自动暂停是针对发布者的处理，不在坏数据上触发。
 */
export function suspensionDue(counts: UpheldReportCounts): boolean {
  const c: Partial<Record<keyof UpheldReportCounts, unknown>> = isObj(counts) ? counts : {};
  const reached = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= CONNECT_LIMITS.upheld_reports_to_suspend;
  return reached(c.reporters) || reached(c.incidents);
}

// ───────────────────────────── 发布者资料的逐项检查（C5 第 2 部分新增）─────────────────────────────

/**
 * 发布者种类：与 `connect_publishers.kind` 的 CHECK、`connect_register_publisher` / `connect_update_publisher` 里的清单相同
 * （也等于 lib/connect/publishers.ts 的 PUBLISHER_KINDS；这里单独列出，免得规则文件引入示例发布者的数据）。
 */
export const CLOUD_PUBLISHER_KINDS = [
  'research_group',
  'student_club',
  'nonprofit',
  'project_team',
  'individual',
] as const satisfies readonly PublisherKind[];

export type PublisherProfileProblemCode = 'required' | 'too_short' | 'too_long' | 'out_of_range' | 'not_https';

export interface PublisherProfileProblem {
  field: keyof PublisherProfileFields;
  code: PublisherProfileProblemCode;
}

/**
 * 发布者资料的表单逐项提示（`connect_register_publisher` / `connect_update_publisher` 的 invalid_input），按
 * display_name、kind、organization_url、description 的顺序；没有问题时为 []，此时数据库不会因为输入拒绝。
 * 与 SQL 相同：先 `btrim`（只去首尾空格，制表符、换行不去），长度按字符（码点）数。
 * - display_name：不是字符串或去掉首尾空格后为空 → required；少于 2 个字符 → too_short；多于 80 个 → too_long；
 * - kind：没有 → required；不在 CLOUD_PUBLISHER_KINDS 里 → out_of_range；
 * - organization_url：null / 空白 = 没填（数据库存 null）；不是字符串、或去掉首尾空格后不是 `https://` 加非空白字符 → not_https；
 *   多于 300 个字符 → too_long（两条可以同时出现）；
 * - description：null / 空白 = 没填；不是字符串 → out_of_range；去掉首尾空格后多于 1000 个字符 → too_long。
 * 不看发布者现在的状态（suspended、not_publisher 等由数据库判断）。不修改输入。
 */
export function publisherProfileProblems(profile: Partial<PublisherProfileFields> | null | undefined): PublisherProfileProblem[] {
  const p: Record<string, unknown> = isObj(profile) ? profile : {};
  const out: PublisherProfileProblem[] = [];
  const add = (field: keyof PublisherProfileFields, code: PublisherProfileProblemCode) => out.push({ field, code });

  const name = typeof p.display_name === 'string' ? btrim(p.display_name) : '';
  if (name === '') add('display_name', 'required');
  else if (charLength(name) < CONNECT_MAX.publisher_name_min) add('display_name', 'too_short');
  else if (charLength(name) > CONNECT_MAX.publisher_name) add('display_name', 'too_long');

  if (isNullish(p.kind)) add('kind', 'required');
  else if (!isOneOf(CLOUD_PUBLISHER_KINDS, p.kind)) add('kind', 'out_of_range');

  const url = p.organization_url;
  if (!isNullish(url)) {
    if (typeof url !== 'string') add('organization_url', 'not_https');
    else if (btrim(url) !== '') {
      const v = btrim(url);
      if (!HTTPS_RE.test(v)) add('organization_url', 'not_https');
      if (charLength(v) > CONNECT_MAX.publisher_url) add('organization_url', 'too_long');
    }
  }

  const description = p.description;
  if (!isNullish(description)) {
    if (typeof description !== 'string') add('description', 'out_of_range');
    else if (charLength(btrim(description)) > CONNECT_MAX.publisher_description) add('description', 'too_long');
  }
  return out;
}

// ───────────────────────────── 两个数据库函数返回的行（C5 第 2 部分新增）─────────────────────────────

/**
 * `connect_published_quests()` 的一行（有账号的人看到的列表：已发布、发布者已核实、截止日期不早于 UTC 今天）。
 * 内容列都填完整了（离开草稿时的完整性约束），所以除 location（online 时可为空）、日期、两个数字外都不为 null。
 * 不含 status、两个「不收费」声明（这里一定为 true）和除 published_at 以外的时间列。publisher_id 是发布者的账号 id
 * （也是举报发布者时的目标 id）。
 */
export interface CloudPublishedQuest {
  id: string;
  title: string;
  goal: string;
  category: OpportunityCategory;
  eligibility: string;
  format: CloudQuestFormat;
  location: string | null;
  schedule: string;
  start_date: ISODate | null;
  end_date: ISODate | null;
  hours_per_week: number | null;
  compensation: string;
  pay_usd: number | null;
  deadline: ISODate;
  source_url: string;
  published_at: string;
  publisher_id: string;
  publisher_name: string;
  publisher_kind: PublisherKind;
}

/**
 * `connect_my_invitations()` 的一行（学生收到的邀请，发布者撤回的不在里面）。quest_status / publisher_status 是原始状态；
 * 任务标题、截止日期、官方链接只在任务已发布且发布者已核实时给，发布者名称和种类只在发布者已核实时给，否则为 null。
 * 没有任何联系方式。
 */
export interface CloudMyInvitation {
  id: string;
  status: Exclude<CloudInvitationStatus, 'withdrawn'>;
  sent_at: string;
  responded_at: string | null;
  quest_id: string;
  quest_title: string | null;
  quest_deadline: ISODate | null;
  quest_source_url: string | null;
  quest_status: QuestStatus;
  publisher_id: string;
  publisher_name: string | null;
  publisher_kind: PublisherKind | null;
  publisher_status: PublisherStatus;
}

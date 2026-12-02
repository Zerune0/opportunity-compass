/**
 * Connect 页面的显示层翻译（纯函数，不读存储）：
 * - lib/connect/labels.ts 的英文标签表保持不变（存储与 lib 逻辑仍用机器值 / 英文）；这里把机器值映射到 `connect.label.*` 键。
 * - lib/connect/*.ts 返回的英文句子（表单问题、拒绝原因、邀请状态、合作说明检查……）按原句或正则映射到键；
 *   对不上的句子原样显示（不猜）。用户写的文字、技能名、兴趣、发布者名称、任务标题只作为插值，不翻译。
 * - 已保存的邀请理由是英文句子（存储里的数据，不改写）：显示时按固定句式解析，技能 / 兴趣原样放进译文。
 */
import type { MessageKey, MessageValues } from "@/messages/catalog";
import { EVIDENCE_KIND_LABELS, EVIDENCE_STATUS_LABELS, SKILL_LEVEL_LABELS } from "@/lib/connect/labels";
import {
  ACCEPTED_QUEST_GONE_LABEL,
  ANSWERED_REFUSAL,
  BLOCKED_REFUSAL,
  DUPLICATE_QUEST_REFUSAL,
  INVITATION_STATUS_LABELS,
  NOT_ACCEPTABLE_NOTICE,
  NOTHING_SHARED_REFUSAL,
  PUBLISHER_PANE_TEXT,
  PUBLISHER_PENDING_REFUSAL,
  QUEST_REQUIRED_REFUSAL,
  STRICT_NO_ACCEPT_NOTICE,
  TRY_AGAIN_REFUSAL,
  UNKNOWN_PUBLISHER,
  type InvitationAction,
} from "@/lib/connect/invitations";
import type { Protection } from "@/lib/connect/protection";
import { INCOMPLETE_DATE_MESSAGE, type QuestFormField } from "@/lib/connect/quest-form";
import { NOT_SHARING_TEXT, WITHHELD_DETAIL } from "@/lib/connect/talent";
import type {
  DeviceType,
  EvidenceKind,
  EvidenceStatus,
  InvitationStatus,
  OpportunityCategory,
  OpportunityFormat,
  PublisherKind,
  SkillLevel,
} from "@/lib/types";

export type TFn = (key: MessageKey, values?: MessageValues) => string;

/** 状态消息：存键（切换语言时跟着变）；`raw` 只用于对不上任何键的 lib 原文。 */
export type Msg = { key: MessageKey; values?: MessageValues } | { raw: string };
export const msg = (key: MessageKey, values?: MessageValues): Msg => ({ key, values });
export function say(t: TFn, m: Msg | null): string {
  if (m === null) return "";
  return "raw" in m ? m.raw : t(m.key, m.values);
}

// ───────────────────────────── 标签表 ─────────────────────────────

export const PUBLISHER_KIND_KEYS: Record<PublisherKind, MessageKey> = {
  research_group: "connect.label.publisher_kind.research_group",
  student_club: "connect.label.publisher_kind.student_club",
  nonprofit: "connect.label.publisher_kind.nonprofit",
  project_team: "connect.label.publisher_kind.project_team",
  individual: "connect.label.publisher_kind.individual",
};
export const CATEGORY_KEYS: Record<OpportunityCategory, MessageKey> = {
  research: "connect.label.category.research",
  scholarship: "connect.label.category.scholarship",
  hackathon: "connect.label.category.hackathon",
  competition: "connect.label.category.competition",
  internship: "connect.label.category.internship",
  fellowship: "connect.label.category.fellowship",
  summer_program: "connect.label.category.summer_program",
  public_service: "connect.label.category.public_service",
  project: "connect.label.category.project",
  other: "connect.label.category.other",
};
export const FORMAT_KEYS: Record<Exclude<OpportunityFormat, "unknown">, MessageKey> = {
  online: "connect.label.format.online",
  in_person: "connect.label.format.in_person",
  hybrid: "connect.label.format.hybrid",
};
export const DEVICE_KEYS: Record<DeviceType, MessageKey> = {
  laptop: "connect.label.device.laptop",
  desktop: "connect.label.device.desktop",
  smartphone: "connect.label.device.smartphone",
  tablet: "connect.label.device.tablet",
  webcam: "connect.label.device.webcam",
  home_internet: "connect.label.device.home_internet",
};
export const SKILL_LEVEL_KEYS: Record<SkillLevel, MessageKey> = {
  beginner: "connect.label.skill_level.beginner",
  intermediate: "connect.label.skill_level.intermediate",
  advanced: "connect.label.skill_level.advanced",
};
export const EVIDENCE_KIND_KEYS: Record<EvidenceKind, MessageKey> = {
  project: "connect.label.evidence_kind.project",
  portfolio: "connect.label.evidence_kind.portfolio",
  certificate: "connect.label.evidence_kind.certificate",
  competition_result: "connect.label.evidence_kind.competition_result",
  work_experience: "connect.label.evidence_kind.work_experience",
  volunteer_experience: "connect.label.evidence_kind.volunteer_experience",
  course: "connect.label.evidence_kind.course",
  recommendation_letter: "connect.label.evidence_kind.recommendation_letter",
  other: "connect.label.evidence_kind.other",
};
export const EVIDENCE_STATUS_KEYS: Record<EvidenceStatus, MessageKey> = {
  self_reported: "connect.label.evidence_status.self_reported",
  evidence_attached: "connect.label.evidence_status.evidence_attached",
  reviewed: "connect.label.evidence_status.reviewed",
  unverified: "connect.label.evidence_status.unverified",
};
export const INVITATION_STATUS_KEYS: Record<InvitationStatus, MessageKey> = {
  pending: "connect.invite.status.pending",
  accepted: "connect.invite.status.accepted",
  declined: "connect.invite.status.declined",
  blocked: "connect.invite.status.blocked",
};
export const ACTION_KEYS: Record<InvitationAction, MessageKey> = {
  accept: "connect.invite.action.accept",
  decline: "connect.invite.action.decline",
  block: "connect.invite.action.block",
  unblock: "connect.invite.action.unblock",
};
export const ACTION_DONE_KEYS: Record<InvitationAction, MessageKey> = {
  accept: "connect.invite.done.accept",
  decline: "connect.invite.done.decline",
  block: "connect.invite.done.block",
  unblock: "connect.invite.done.unblock",
};
export const FIELD_KEYS: Record<QuestFormField, MessageKey> = {
  publisher_id: "connect.field.publisher_id",
  title: "connect.field.title",
  activity: "connect.field.activity",
  category: "connect.field.category",
  topics: "connect.field.topics",
  grade_min: "connect.field.grade_min",
  grade_max: "connect.field.grade_max",
  region_country: "connect.field.region_country",
  region_states: "connect.field.region_states",
  required_devices: "connect.field.required_devices",
  skill: "connect.field.skill",
  skill_level: "connect.field.skill_level",
  format: "connect.field.format",
  city: "connect.field.city",
  state: "connect.field.state",
  country: "connect.field.country",
  hours_per_week: "connect.field.hours_per_week",
  total_weeks: "connect.field.total_weeks",
  start_date: "connect.field.start_date",
  end_date: "connect.field.end_date",
  fee_usd: "connect.field.fee_usd",
  pay_usd: "connect.field.pay_usd",
  travel_expense: "connect.field.travel_expense",
  outcome: "connect.field.outcome",
  deadline: "connect.field.deadline",
};

/** 与 labelOf 同样的兜底：不是字符串 → 「未知」；不认识的值把下划线换成空格原样显示。 */
export function labelText(t: TFn, keys: Readonly<Record<string, MessageKey>>, value: unknown): string {
  if (typeof value !== "string") return t("connect.label.unknown");
  return Object.prototype.hasOwnProperty.call(keys, value) ? t(keys[value]) : value.replace(/_/g, " ");
}

/** 与 gradeLabel 一致的年级标签。 */
export function gradeText(t: TFn, grade: number): string {
  if (!Number.isInteger(grade)) return t("connect.label.grade.unknown");
  if (grade >= 1 && grade <= 12) return t("connect.label.grade.k12", { grade });
  if (grade >= 13 && grade <= 16) return t("connect.label.grade.undergraduate", { year: grade - 12 });
  if (grade === 17) return t("connect.label.grade.graduate");
  return t("connect.label.grade.unknown");
}

/** 示例发布者的说明：固定示例数据按 id 翻译；不认识的 id 返回 null（页面原样显示英文原文）。 */
export function publisherDescriptionKey(id: string): MessageKey | null {
  const key = `connect.publisher.${id}.description`;
  return Object.prototype.hasOwnProperty.call(PUBLISHER_DESCRIPTION_KEYS, key) ? (key as MessageKey) : null;
}
const PUBLISHER_DESCRIPTION_KEYS: Record<string, true> = {
  "connect.publisher.sample-riverbend-robotics-club.description": true,
  "connect.publisher.sample-tidepool-data-lab.description": true,
  "connect.publisher.sample-green-corner-garden.description": true,
  "connect.publisher.sample-open-trails-map-team.description": true,
};

/** 名称列表：「A」「A和B」「A、B和C」（各语言的连接词与分隔符来自词典）。 */
export function joinList(t: TFn, items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return t("connect.list.pair", { first: items.slice(0, -1).join(t("connect.list.separator")), last: items[items.length - 1] });
}

const fromTable = (table: Readonly<Record<string, string>>, keys: Readonly<Record<string, MessageKey>>) =>
  Object.entries(table).map(([value, english]) => [english, keys[value]] as const);

/**
 * lib 生成的英文标签（PreviewItem、ShareChoice.detail 里的种类 / 状态 / 等级）→ 键。
 * 只收证据种类、证据状态、技能等级与 WITHHELD_DETAIL（这几处显示的就是它们）。
 */
const ENGLISH_LABEL_KEYS: ReadonlyMap<string, MessageKey> = new Map<string, MessageKey>([
  ...fromTable(EVIDENCE_KIND_LABELS, EVIDENCE_KIND_KEYS),
  ...fromTable(EVIDENCE_STATUS_LABELS, EVIDENCE_STATUS_KEYS),
  ...fromTable(SKILL_LEVEL_LABELS, SKILL_LEVEL_KEYS),
  [WITHHELD_DETAIL, "connect.talent.withheld_detail"],
]);

/** 一个 lib 英文标签 → 当前语言；不认识的原样返回。 */
export function englishLabelText(t: TFn, label: string): string {
  const key = ENGLISH_LABEL_KEYS.get(label);
  return key ? t(key) : label;
}

/** 用 " · " 连接的标签串（ShareChoice.detail）逐段翻译；不认识的段原样保留。 */
export function detailText(t: TFn, detail: string): string {
  return detail
    .split(" · ")
    .map((part) => englishLabelText(t, part))
    .join(" · ");
}

// ───────────────────────────── lib 的英文句子 ─────────────────────────────

/** lib 生成的固定英文句子 → 键。测试逐条核对 en.json 里的英文与 lib 原句一致。 */
export const SENTENCE_KEYS: ReadonlyMap<string, MessageKey> = new Map<string, MessageKey>([
  // lib/connect/quest-form.ts
  [INCOMPLETE_DATE_MESSAGE, "connect.problem.incomplete_date"],
  ["Choose a sample publisher.", "connect.problem.choose_publisher"],
  ["Describe what the participant will do.", "connect.problem.describe_activity"],
  ["Use a two-letter country code such as US, not a full name.", "connect.problem.country_code"],
  ["Use codes such as CA, not full names.", "connect.problem.state_codes"],
  ["Enter one skill.", "connect.problem.one_skill"],
  ["Hours per week must be more than 0. Leave it blank if it varies.", "connect.problem.hours_positive"],
  ["Total weeks must be a whole number of weeks.", "connect.problem.weeks_whole"],
  ["Total weeks must be more than 0. Leave it blank if it is not decided.", "connect.problem.weeks_positive"],
  ["Enter the pay in US dollars (0 for unpaid), or leave it blank.", "connect.problem.pay"],
  ["Choose whether participants pay for their own travel.", "connect.problem.travel"],
  ["The end date cannot be before the start date.", "connect.problem.end_before_start"],
  ["The end date cannot be in the past.", "connect.problem.end_past"],
  ["The deadline cannot be in the past.", "connect.problem.deadline_past"],
  ["The deadline cannot be after the end date.", "connect.problem.deadline_after_end"],
  [
    "Describe what the participant concretely gets, such as a finished project, a reference letter or a certificate.",
    "connect.problem.outcome",
  ],
  ["Give the quest a title.", "connect.problem.title"],
  ["Choose a category.", "connect.problem.category"],
  ["Write topic tags as words separated by commas.", "connect.problem.topics"],
  ["Enter the deadline as a real date, or leave it blank for rolling applications.", "connect.problem.deadline"],
  ["Choose online, in person or hybrid.", "connect.problem.format"],
  ["Use a two-letter country code such as US, or leave it blank.", "connect.problem.venue_country"],
  ["Enter the state or province as a code, or leave it blank.", "connect.problem.venue_state"],
  ["Enter the city as text, or leave it blank.", "connect.problem.city"],
  ["Enter the fee in US dollars (0 if free), or leave it blank if it is not decided.", "connect.problem.fee"],
  ["Enter hours per week as a number above 0, or leave it blank if it varies.", "connect.problem.hours"],
  ["Enter the number of weeks as a whole number above 0, or leave it blank.", "connect.problem.weeks"],
  ["Enter a real start date, or leave it blank.", "connect.problem.start_date"],
  ["Enter a real end date, or leave it blank.", "connect.problem.end_date"],
  ["Choose required devices from the list.", "connect.problem.devices"],
  ["The lowest grade must not be above the highest grade.", "connect.problem.grade_order"],
  ["Choose the highest grade from the list.", "connect.problem.grade_max"],
  ["Choose the lowest grade from the list.", "connect.problem.grade_min"],
  ["Enter a two-letter country code such as US (it is needed when you list states).", "connect.problem.region_country"],
  ["Choose a skill level from the list.", "connect.problem.skill_level"],
  ["Enter the skill as a short name, such as python.", "connect.problem.skill"],
  // lib/connect/talent.ts
  [NOT_SHARING_TEXT, "connect.preview.not_sharing"],
  ["Remove the email address before sharing. The note is shown exactly as written.", "connect.note_check.email"],
  ["Remove the web address before sharing. The note is shown exactly as written.", "connect.note_check.url"],
  ["Remove the phone number before sharing. The note is shown exactly as written.", "connect.note_check.phone"],
  // lib/connect/invitations.ts（发布者端拒绝原因与学生端状态 / 说明）
  [NOTHING_SHARED_REFUSAL, "connect.refusal.nothing_shared"],
  [BLOCKED_REFUSAL, "connect.refusal.blocked"],
  [QUEST_REQUIRED_REFUSAL, "connect.refusal.quest_required"],
  [DUPLICATE_QUEST_REFUSAL, "connect.refusal.duplicate_quest"],
  [ANSWERED_REFUSAL, "connect.refusal.answered"],
  [PUBLISHER_PENDING_REFUSAL, "connect.refusal.publisher_pending"],
  [TRY_AGAIN_REFUSAL, "connect.refusal.try_again"],
  [PUBLISHER_PANE_TEXT.saveFailed, "connect.pane.save_failed"],
  [ACCEPTED_QUEST_GONE_LABEL, "connect.invite.accepted_gone"],
  [NOT_ACCEPTABLE_NOTICE, "connect.invite.not_acceptable"],
  [STRICT_NO_ACCEPT_NOTICE, "connect.invite.strict_no_accept"],
  [UNKNOWN_PUBLISHER, "connect.common.unknown_publisher"],
  ...Object.entries(INVITATION_STATUS_LABELS).map(
    ([status, english]) => [english, INVITATION_STATUS_KEYS[status as InvitationStatus]] as const,
  ),
]);
// invitations.ts 的 CHOOSE_PUBLISHER_REFUSAL 与表单的 "Choose a sample publisher." 同一句，由上面同一个键覆盖（测试核对）。

/** 带数字或原文的句子：正则 → 键（捕获组按顺序填进 names 里的占位符）。 */
const SENTENCE_PATTERNS: readonly { re: RegExp; key: MessageKey; names: readonly string[] }[] = [
  { re: /^Keep this under (\d+) characters\.$/, key: "connect.problem.max_length", names: ["max"] },
  { re: /^Hours per week cannot be more than (\d+) \(the hours in a week\)\.$/, key: "connect.problem.hours_max", names: ["max"] },
  { re: /^Total weeks cannot be more than (\d+) \(about ten years\)\.$/, key: "connect.problem.weeks_max", names: ["max"] },
  { re: /^Keep the note under (\d+) characters\.$/, key: "connect.note_check.too_long", names: ["max"] },
  { re: /^This posting could not be checked: ([\s\S]*)$/, key: "connect.problem.unchecked", names: ["detail"] },
  {
    re: /^This posting has a problem the form cannot fix \((.+?)\): ([\s\S]*)$/,
    key: "connect.problem.unfixable",
    names: ["path", "detail"],
  },
];

/** lib 的一句英文 → 消息；对不上任何句式时原样保留（不猜）。 */
export function sentenceMsg(text: string): Msg {
  const key = SENTENCE_KEYS.get(text);
  if (key) return { key };
  for (const p of SENTENCE_PATTERNS) {
    const m = p.re.exec(text);
    if (m) return { key: p.key, values: Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])) };
  }
  return { raw: text };
}

export const sentenceText = (t: TFn, text: string): string => say(t, sentenceMsg(text));

/** 「Stricter defaults apply because this profile …」：直接按 Protection 的理由组句（不解析英文）。 */
const REASON_KEYS: Record<string, MessageKey> = {
  under_18: "connect.protect.reason.under_18",
  grade_12_or_below: "connect.protect.reason.grade_12_or_below",
  age_unknown: "connect.protect.reason.age_unknown",
};
export function protectionNoticeText(t: TFn, protection: Protection): string {
  const reasons = (Array.isArray(protection?.reasons) ? protection.reasons : [])
    .filter((r) => Object.prototype.hasOwnProperty.call(REASON_KEYS, r))
    .map((r) => t(REASON_KEYS[r]));
  return t("connect.protect.notice", {
    reasons: reasons.length > 0 ? joinList(t, reasons) : t("connect.protect.reason.fallback"),
  });
}

/** 加引号的列表 `"a", "b" and "c"`（invitations.ts 的 joinAnd(quoted)）→ 各项原文；解析不出来时为 null。 */
function parseQuotedList(text: string): string[] | null {
  const items = [...text.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  if (items.length === 0) return null;
  const quoted = items.map((s) => `"${s}"`);
  const rebuilt = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
  return rebuilt === text ? items : null;
}

const quotedList = (t: TFn, items: readonly string[]) => joinList(t, items.map((text) => t("connect.list.quoted", { text })));

/**
 * 一条已保存的邀请理由（invitationReasons 生成的英文句子）→ 当前语言。技能、兴趣原样放进译文；
 * 对不上固定句式的理由原样显示。
 */
export function reasonText(t: TFn, reason: string): string {
  if (reason === "You shared a collaboration note.") return t("connect.reason.note");
  const evidence = /^You shared (\d+) (piece|pieces) of evidence\.$/.exec(reason);
  if (evidence) {
    return t(evidence[2] === "piece" ? "connect.reason.evidence_one" : "connect.reason.evidence_other", { count: evidence[1] });
  }
  const listed = /^You shared the (skill|skills|interest|interests) ([\s\S]+)\.$/.exec(reason);
  if (listed) {
    const items = parseQuotedList(listed[2]);
    const plural = listed[1].endsWith("s");
    if (items && plural === items.length > 1) {
      const joined = quotedList(t, items);
      if (listed[1].startsWith("skill")) return t(plural ? "connect.reason.skills" : "connect.reason.skill", { skills: joined });
      return t(plural ? "connect.reason.interests" : "connect.reason.interest", { interests: joined });
    }
  }
  return reason;
}

/** 收起的邀请条数提示 / 已屏蔽的发布者那一行：单复数各一个键。 */
export const heldNoticeMsg = (count: number): Msg =>
  msg(count === 1 ? "connect.invite.held_one" : "connect.invite.held_other", { count });

export function blockedLineText(t: TFn, names: readonly string[]): string | null {
  const shown = names.filter((n) => typeof n === "string" && n.trim() !== "");
  if (shown.length === 0) return null;
  return t(shown.length === 1 ? "connect.invite.blocked_one" : "connect.invite.blocked_other", {
    names: joinList(t, shown.map((n) => sentenceText(t, n))),
  });
}

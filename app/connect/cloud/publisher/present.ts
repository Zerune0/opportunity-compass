/**
 * /connect/cloud/publisher 的纯函数（不读浏览器、不读时钟、不碰 Supabase）：表单的值 ↔ 数据库的内容、
 * 每个问题一句话（CloudLine：键 + 参数）、任务的状态怎么说、每个任务能做哪些操作、页面状态的形状。
 * 今天（today，UTC 的 YYYY-MM-DD）由容器在 effect / 事件处理里用 ../today 的 cloudToday() 取到后传进来。
 *
 * - 发布者资料：publisherProfileProblems（rules，只去首尾空格，同数据库的 btrim）逐项提示；网址、简介空白时发 null。
 * - 任务：表单里都是字符串（数字也是），questContentOf 变成 16 个内容列：只有空白的文字、没选的类别 / 形式、空的日期 → null；
 *   数字写不对时变成 NaN，questProblems 报 out_of_range（不发请求）。
 *   存草稿时只有存不进去的问题（DRAFT_BLOCKING，与 lib/connect/cloud/client 的同名集合相同：太长、超出范围、不是 https、
 *   日期不对、结束早于开始）挡住保存；提交审核时 questProblems 的全部问题都要先解决，再按 submitQuestRefusal 的顺序预先检查。
 * - 审核 T-1：正式链接和组织网址还要页面能把它做成链接（../safe-link 的 safeHttpsUrl）；不能的（link_not_exact）存草稿、
 *   送审、保存资料都挡住，请发布者照地址栏复制出来的样子粘贴。数据库的规则不变。
 * - 「verified」只说审核人核对过机构身份；被退回、被移除时说是审核人决定的；审核人的说明不在这里显示（决定 1）。
 *   connect_0004 起显示记下的固定原因（PUBLISHER_REASON_KEYS / QUEST_REASON_KEYS：资料的「Reason」、任务下面的「Reason」，
 *   撤回成草稿的被退回任务也留着；本页不认识的原因说一句中性的话；暂停却没有记下原因时说这个决定没有记下原因）。
 * - connect_0004 的两道防护（同数据库的触发器，saveQuestDraftRefusal）：暂停时不能新建、修改草稿；已有
 *   CONNECT_LIMITS.drafts_per_publisher 条草稿时不能新建。「Write a new quest」是灰的，上方说为什么；数据库说
 *   draft_limit 时用同一句，说 suspended 时说看本页的资料（原因在那里）。写着的时候被暂停了，表单只读地留着。
 *   删除被拒绝只说「提交过审核的不能删除」（接口说明第 7 节第 29 条）。
 * - 用户打的字（任务标题）嵌进句子时经 ../text 的 isolate 包起来；单独显示时界面用 <bdi>。
 */
import type {
  ConnectClientError,
  ConnectDailyNumbers,
  ConnectIdentity,
  ConnectResult,
  ConnectRows,
  PublisherProfileInput,
  PublisherRow,
  QuestRow,
} from '@/lib/connect/cloud/client';
import {
  CLOUD_PUBLISHER_KINDS,
  CLOUD_QUEST_CONTENT_FIELDS,
  CLOUD_QUEST_FORMATS,
  CONNECT_LIMITS,
  CONNECT_MAX,
  deleteQuestRefusal,
  paymentFlags,
  publisherProfileProblems,
  publisherUpdateResets,
  questProblems,
  questTransition,
  saveQuestDraftRefusal,
  type CloudQuestContent,
  type CloudQuestContentField,
  type CloudQuestFormat,
  type CloudQuestProblem,
  type CloudQuestProblemCode,
  type PublisherProfileFields,
  type PublisherProfileProblem,
  type PublisherReason,
  type PublisherStatus,
  type QuestReason,
  type QuestStatus,
  type UnknownReason,
} from '@/lib/connect/cloud/rules';
import type { OpportunityCategory, PublisherKind } from '@/lib/types';
import { OPPORTUNITY_CATEGORIES } from '@/lib/validation';
import type { MessageKey } from '@/messages/catalog';
import { cloudErrorKey } from '../errors';
import type { CloudMessageKey } from '../messages';
import { safeHttpsUrl } from '../safe-link';
import { cloudLine, type CloudLine } from '../text';

/** 一次读取的结果。 */
export type Loadable<T> = { status: 'loading' } | { status: 'failed'; code: ConnectClientError } | { status: 'ready'; value: T };

/**
 * 一个分页读的列表（lib/connect/cloud/client 的 ConnectRows）→ Loadable（只有行）和 capped（列表太长，只读了前面一部分：
 * 页面说一句）。
 */
export function listOf<T>(r: ConnectResult<ConnectRows<T>>): { data: Loadable<T[]>; capped: boolean } {
  return r.ok ? { data: { status: 'ready', value: r.value.rows }, capped: r.value.capped } : { data: { status: 'failed', code: r.code }, capped: false };
}

/**
 * 刚重读的身份里自己现在的发布者资料（B2 / B7：决定之前不用页面加载时的那一份）。读不到、读到的是另一个账号时为
 * undefined（不知道）；没有发布者资料时为 null。
 */
export function freshPublisherOf(r: ConnectResult<ConnectIdentity>, accountId: string | null): PublisherRow | null | undefined {
  if (!r.ok || !r.value.signedIn || r.value.accountId !== accountId || !('publisher' in r.value)) return undefined;
  return r.value.publisher;
}

/**
 * 送审之前预先检查用的发布者状态（B7）：刚重读到的；不知道时当作已核实——页面只拒绝确定会被拒绝的，其余交给数据库判断。
 */
export const statusForCheck = (fresh: PublisherRow | null | undefined): PublisherStatus | null =>
  fresh === undefined ? 'verified' : (fresh?.status ?? null);

/** 一个小节的状态行：做成了（done）或有问题（problem，前面加「Problem:」）。 */
export type Notice = { tone: 'done' | 'problem'; lines: CloudLine[] } | null;

export const done = (...lines: CloudLine[]): Notice => ({ tone: 'done', lines });
export const problem = (...lines: CloudLine[]): Notice => ({ tone: 'problem', lines });

/** 列表一次显示多少条（决定 11：没有分页函数，页面一次显示 20 条，「Show more」再显示 20 条）。 */
export const PAGE_SIZE = 20;

// ───────────────────────────── 发布者资料 ─────────────────────────────

export type ProfileField = keyof PublisherProfileFields;
export const PROFILE_FIELDS: readonly ProfileField[] = ['display_name', 'kind', 'organization_url', 'description'];

/** 资料表单里正在打的字。 */
export interface ProfileForm {
  display_name: string;
  kind: PublisherKind | '';
  organization_url: string;
  description: string;
}

export const emptyProfileForm = (): ProfileForm => ({ display_name: '', kind: '', organization_url: '', description: '' });

/** 现在的资料 → 表单（没填的网址、简介是空字符串）。 */
export function profileFormOf(row: Pick<PublisherRow, ProfileField>): ProfileForm {
  return {
    display_name: row.display_name,
    kind: row.kind,
    organization_url: row.organization_url ?? '',
    description: row.description ?? '',
  };
}

/** 表单 → 数据库那四项（没选种类时为 undefined，publisherProfileProblems 报 required）。 */
export function profileFieldsOf(form: ProfileForm): Partial<PublisherProfileFields> {
  return {
    display_name: form.display_name,
    kind: form.kind === '' ? undefined : form.kind,
    organization_url: form.organization_url,
    description: form.description,
  };
}

/**
 * 审核 T-1：只有页面才查的一个问题。数据库收下的网址（`https://` 加非空白字符），学生和审核人的页面只在 ../safe-link 的
 * safeHttpsUrl 认可时才做成链接（可打印的 ASCII、没有 `\`、浏览器解析之后一个字都不变）。认不了的不让保存，请发布者
 * 照浏览器地址栏复制出来的样子（编码过的写法）粘贴。数据库不变（它照样收这些网址）。
 */
export type LinkNotExact<F extends string> = { field: F; code: 'link_not_exact' };

/** 写了、规则也没挑出毛病、但页面不会把它做成链接的网址 → 一个 link_not_exact；否则没有问题。 */
function linkProblems<F extends string>(field: F, value: string | null, others: readonly { field: string }[]): LinkNotExact<F>[] {
  if (value === null || others.some((p) => p.field === field)) return [];
  return safeHttpsUrl(value) === null ? [{ field, code: 'link_not_exact' }] : [];
}

/** 资料表单的问题：数据库的规则，再加上组织网址的 link_not_exact。 */
export type ProfileFormProblem = PublisherProfileProblem | LinkNotExact<'organization_url'>;

/** 数据库存的网址是去掉首尾空格的（btrim），页面查的也是它。 */
const btrimmed = (s: string): string | null => {
  const v = s.replace(/^ +| +$/g, '');
  return v === '' ? null : v;
};

/** 表单的逐项问题（与数据库的 invalid_input 相同的规则，再加上 T-1 的网址检查）。 */
export function profileProblemsOf(form: ProfileForm): ProfileFormProblem[] {
  const rules: ProfileFormProblem[] = publisherProfileProblems(profileFieldsOf(form));
  const link = linkProblems('organization_url', btrimmed(form.organization_url), rules);
  if (link.length === 0) return rules;
  // 按表单的顺序：放在组织网址的位置（简介的问题之前）。
  const at = rules.findIndex((p) => p.field === 'description');
  return at < 0 ? [...rules, ...link] : [...rules.slice(0, at), ...link, ...rules.slice(at)];
}

/** 表单 → registerPublisher / updatePublisher 的输入。只在 profileProblemsOf 为空（种类选了）时调用。 */
export function profileInputOf(form: ProfileForm): PublisherProfileInput {
  const blank = (s: string) => s.replace(/^ +| +$/g, '') === '';
  return {
    displayName: form.display_name,
    kind: form.kind as PublisherKind,
    organizationUrl: blank(form.organization_url) ? null : form.organization_url,
    description: blank(form.description) ? null : form.description,
  };
}

/** 保存这些改动会不会让已核实的资料退回未核实（先请对方确认，决定 9）。 */
export const profileSaveResets = (row: PublisherRow, form: ProfileForm): boolean => publisherUpdateResets(row, profileFieldsOf(form));

export const PUBLISHER_KIND_LIST: readonly PublisherKind[] = CLOUD_PUBLISHER_KINDS;

const PROFILE_MAX: Readonly<Record<ProfileField, number>> = {
  display_name: CONNECT_MAX.publisher_name,
  kind: 0,
  organization_url: CONNECT_MAX.publisher_url,
  description: CONNECT_MAX.publisher_description,
};

export const PROFILE_FIELD_NAMES: Readonly<Record<ProfileField, CloudMessageKey>> = {
  display_name: 'connect.cloud.publisher.name.display_name',
  kind: 'connect.cloud.publisher.name.kind',
  organization_url: 'connect.cloud.publisher.name.organization_url',
  description: 'connect.cloud.publisher.name.description',
};

/** 资料表单的一个问题 → 一句话。 */
export function profileProblemLine(p: ProfileFormProblem): CloudLine {
  switch (p.code) {
    case 'link_not_exact':
      return cloudLine('connect.cloud.publisher.problem.link_not_exact');
    case 'required':
      return cloudLine(p.field === 'kind' ? 'connect.cloud.publisher.problem.choose' : 'connect.cloud.publisher.problem.name_required');
    case 'too_short':
      return cloudLine('connect.cloud.publisher.problem.name_too_short', { min: CONNECT_MAX.publisher_name_min });
    case 'too_long':
      return cloudLine('connect.cloud.publisher.problem.too_long', { max: PROFILE_MAX[p.field] });
    case 'not_https':
      return cloudLine('connect.cloud.publisher.problem.not_https');
    case 'out_of_range':
      return cloudLine(p.field === 'kind' ? 'connect.cloud.publisher.problem.choose_from_list' : 'connect.cloud.publisher.problem.not_accepted');
  }
}

// ───────────────────────────── 任务的表单 ─────────────────────────────

/** 任务表单里正在打的字（数字也是字符串；两个声明是勾选框）。 */
export interface QuestForm {
  title: string;
  goal: string;
  category: OpportunityCategory | '';
  eligibility: string;
  format: CloudQuestFormat | '';
  location: string;
  schedule: string;
  start_date: string;
  end_date: string;
  hours_per_week: string;
  compensation: string;
  pay_usd: string;
  no_fee: boolean;
  no_upfront_payment: boolean;
  deadline: string;
  source_url: string;
}

export const QUEST_FIELDS: readonly CloudQuestContentField[] = CLOUD_QUEST_CONTENT_FIELDS;
export const CATEGORY_LIST: readonly OpportunityCategory[] = OPPORTUNITY_CATEGORIES;
export const FORMAT_LIST: readonly CloudQuestFormat[] = CLOUD_QUEST_FORMATS;

export function emptyQuestForm(): QuestForm {
  return {
    title: '',
    goal: '',
    category: '',
    eligibility: '',
    format: '',
    location: '',
    schedule: '',
    start_date: '',
    end_date: '',
    hours_per_week: '',
    compensation: '',
    pay_usd: '',
    no_fee: false,
    no_upfront_payment: false,
    deadline: '',
    source_url: '',
  };
}

/** 存下的任务 → 表单。 */
export function questFormOf(q: CloudQuestContent): QuestForm {
  const s = (v: string | null) => v ?? '';
  const n = (v: number | null) => (v === null ? '' : String(v));
  return {
    title: s(q.title),
    goal: s(q.goal),
    category: q.category ?? '',
    eligibility: s(q.eligibility),
    format: q.format ?? '',
    location: s(q.location),
    schedule: s(q.schedule),
    start_date: s(q.start_date),
    end_date: s(q.end_date),
    hours_per_week: n(q.hours_per_week),
    compensation: s(q.compensation),
    pay_usd: n(q.pay_usd),
    no_fee: q.no_fee === true,
    no_upfront_payment: q.no_upfront_payment === true,
    deadline: s(q.deadline),
    source_url: s(q.source_url),
  };
}

/** 只有空白（与 client 一样按 JS 的 trim）→ null，否则原样。 */
const textOrNull = (v: string): string | null => (v.trim() === '' ? null : v);

/** 空 → null；写得不是数字 → NaN（questProblems 报 out_of_range，不发请求）。 */
function numberOrNull(v: string): number | null {
  const t = v.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** 表单 → 16 个内容列（与 insertQuestDraft / updateQuestDraft 的 content 相同）。 */
export function questContentOf(form: QuestForm): CloudQuestContent {
  return {
    title: textOrNull(form.title),
    goal: textOrNull(form.goal),
    category: form.category === '' ? null : form.category,
    eligibility: textOrNull(form.eligibility),
    format: form.format === '' ? null : form.format,
    location: textOrNull(form.location),
    schedule: textOrNull(form.schedule),
    start_date: textOrNull(form.start_date),
    end_date: textOrNull(form.end_date),
    hours_per_week: numberOrNull(form.hours_per_week),
    compensation: textOrNull(form.compensation),
    pay_usd: numberOrNull(form.pay_usd),
    no_fee: form.no_fee,
    no_upfront_payment: form.no_upfront_payment,
    deadline: textOrNull(form.deadline),
    source_url: textOrNull(form.source_url),
  };
}

/** 草稿也存不进去的问题（列约束；与 lib/connect/cloud/client 的 DRAFT_BLOCKING 相同）。 */
export const DRAFT_BLOCKING: ReadonlySet<CloudQuestProblemCode> = new Set<CloudQuestProblemCode>([
  'too_long',
  'out_of_range',
  'not_https',
  'bad_date',
  'end_before_start',
]);

/** 任务表单的问题：数据库的规则（questProblems），再加上正式链接的 link_not_exact（审核 T-1，草稿也存不了）。 */
export type QuestFormProblem = CloudQuestProblem | LinkNotExact<'source_url'>;

/** 规则的问题，后面（source_url 是最后一个字段）跟着正式链接的 link_not_exact。 */
function withLinkProblem(rules: CloudQuestProblem[], content: CloudQuestContent): QuestFormProblem[] {
  return [...rules, ...linkProblems('source_url', content.source_url, rules)];
}

/** 存草稿前要解决的问题。 */
export const draftProblems = (content: CloudQuestContent, today: string): QuestFormProblem[] =>
  withLinkProblem(
    questProblems(content, today).filter((p) => DRAFT_BLOCKING.has(p.code)),
    content,
  );

/** 送审前要解决的全部问题（必填、两个声明、截止日期没过……）。 */
export const submitProblems = (content: CloudQuestContent, today: string): QuestFormProblem[] => withLinkProblem(questProblems(content, today), content);

const QUEST_MAX: Partial<Record<CloudQuestContentField, number>> = {
  title: CONNECT_MAX.quest_title,
  goal: CONNECT_MAX.quest_goal,
  eligibility: CONNECT_MAX.quest_eligibility,
  location: CONNECT_MAX.quest_location,
  schedule: CONNECT_MAX.quest_schedule,
  compensation: CONNECT_MAX.quest_compensation,
  source_url: CONNECT_MAX.quest_source_url,
};

/** 任务表单的一个问题 → 一句话。 */
export function questProblemLine(p: QuestFormProblem): CloudLine {
  switch (p.code) {
    case 'link_not_exact':
      return cloudLine('connect.cloud.publisher.problem.link_not_exact');
    case 'required':
      if (p.field === 'category' || p.field === 'format') return cloudLine('connect.cloud.publisher.problem.choose');
      if (p.field === 'location') return cloudLine('connect.cloud.publisher.problem.location_required');
      return cloudLine('connect.cloud.publisher.problem.required');
    case 'too_long':
      return cloudLine('connect.cloud.publisher.problem.too_long', { max: QUEST_MAX[p.field] ?? 0 });
    case 'not_https':
      return cloudLine('connect.cloud.publisher.problem.not_https');
    case 'bad_date':
      return cloudLine('connect.cloud.publisher.problem.bad_date');
    case 'deadline_passed':
      return cloudLine('connect.cloud.publisher.problem.deadline_passed');
    case 'out_of_range':
      if (p.field === 'hours_per_week') return cloudLine('connect.cloud.publisher.problem.hours_range', { max: CONNECT_MAX.quest_hours_per_week });
      if (p.field === 'pay_usd') return cloudLine('connect.cloud.publisher.problem.pay_range', { max: CONNECT_MAX.quest_pay_usd });
      return cloudLine('connect.cloud.publisher.problem.choose_from_list');
    case 'must_confirm':
      return cloudLine(
        p.field === 'no_fee' ? 'connect.cloud.publisher.problem.confirm_no_fee' : 'connect.cloud.publisher.problem.confirm_no_upfront',
      );
    case 'end_before_start':
      return cloudLine('connect.cloud.publisher.problem.end_before_start');
  }
}

/** 一个字段的全部问题（按出现顺序）。 */
export const problemsFor = <P extends { field: string }>(problems: readonly P[], field: P['field']): P[] => problems.filter((p) => p.field === field);

/** 问题涉及的字段（按表单顺序、不重复），给「请检查这些字段」的清单用。 */
export function fieldsWithProblems<P extends { field: string }>(problems: readonly P[], order: readonly P['field'][]): P['field'][] {
  return order.filter((f) => problems.some((p) => p.field === f));
}

/** 页面上的一段文字：词典里已有、意思相同的键（dict，跟随站点语言），或本页目录的键（cloud）。 */
export type TextKey = { dict: MessageKey } | { cloud: CloudMessageKey };

/** 「请检查这些字段」清单里的字段名。 */
export const QUEST_FIELD_NAMES: Readonly<Record<CloudQuestContentField, TextKey>> = {
  title: { dict: 'connect.field.title' },
  goal: { cloud: 'connect.cloud.publisher.name.goal' },
  category: { dict: 'connect.field.category' },
  eligibility: { cloud: 'connect.cloud.publisher.name.eligibility' },
  format: { dict: 'connect.field.format' },
  location: { cloud: 'connect.cloud.publisher.name.location' },
  schedule: { cloud: 'connect.cloud.publisher.name.schedule' },
  start_date: { dict: 'connect.field.start_date' },
  end_date: { dict: 'connect.field.end_date' },
  hours_per_week: { dict: 'connect.field.hours_per_week' },
  compensation: { cloud: 'connect.cloud.publisher.name.compensation' },
  pay_usd: { dict: 'connect.field.pay_usd' },
  no_fee: { cloud: 'connect.cloud.publisher.name.no_fee' },
  no_upfront_payment: { cloud: 'connect.cloud.publisher.name.no_upfront_payment' },
  deadline: { dict: 'connect.field.deadline' },
  source_url: { cloud: 'connect.cloud.publisher.name.source_url' },
};

/** 表单上每个字段的标签和说明（有些复用本地示例 Quest Creator 里意思相同的词典键）。 */
export const QUEST_FIELD_LABELS: Readonly<Record<CloudQuestContentField, { label: TextKey; hint?: TextKey }>> = {
  title: { label: { dict: 'connect.create.label.title' } },
  goal: { label: { cloud: 'connect.cloud.publisher.label.goal' }, hint: { cloud: 'connect.cloud.publisher.hint.goal' } },
  category: { label: { dict: 'connect.create.label.category' } },
  eligibility: {
    label: { cloud: 'connect.cloud.publisher.label.eligibility' },
    hint: { cloud: 'connect.cloud.publisher.hint.eligibility' },
  },
  format: { label: { dict: 'connect.create.label.format' } },
  location: { label: { cloud: 'connect.cloud.publisher.label.location' } },
  schedule: { label: { cloud: 'connect.cloud.publisher.label.schedule' }, hint: { cloud: 'connect.cloud.publisher.hint.schedule' } },
  start_date: { label: { dict: 'connect.create.label.start_date' } },
  end_date: { label: { dict: 'connect.create.label.end_date' } },
  hours_per_week: { label: { dict: 'connect.create.label.hours_per_week' }, hint: { dict: 'connect.create.hint.hours_per_week' } },
  compensation: {
    label: { cloud: 'connect.cloud.publisher.label.compensation' },
    hint: { cloud: 'connect.cloud.publisher.hint.compensation' },
  },
  pay_usd: { label: { dict: 'connect.create.label.pay_usd' }, hint: { dict: 'connect.create.hint.pay_usd' } },
  no_fee: { label: { cloud: 'connect.cloud.publisher.label.no_fee' } },
  no_upfront_payment: { label: { cloud: 'connect.cloud.publisher.label.no_upfront' } },
  deadline: { label: { cloud: 'connect.cloud.publisher.label.deadline' } },
  source_url: { label: { cloud: 'connect.cloud.publisher.label.source_url' }, hint: { cloud: 'connect.cloud.publisher.hint.source_url' } },
};

/** 任务表单的五个部分（legend 和其中的字段，按表单顺序）。 */
export const QUEST_FORM_GROUPS: readonly { legend: TextKey; fields: readonly CloudQuestContentField[] }[] = [
  { legend: { dict: 'connect.create.group.goal' }, fields: ['title', 'goal', 'category'] },
  { legend: { cloud: 'connect.cloud.publisher.group.who' }, fields: ['eligibility'] },
  {
    legend: { dict: 'connect.create.group.time_place' },
    fields: ['format', 'location', 'schedule', 'start_date', 'end_date', 'hours_per_week'],
  },
  { legend: { dict: 'connect.create.group.pay_cost' }, fields: ['compensation', 'pay_usd', 'no_fee', 'no_upfront_payment'] },
  { legend: { cloud: 'connect.cloud.publisher.group.deadline_link' }, fields: ['deadline', 'source_url'] },
];

/**
 * 发布者状态的白话（与「你在 Connect 里是谁」那一行相同的句子，../messages/common.en.ts）。暂停那一句是本页自己的
 * （connect_0004：原因就在下面一行，所以不说「原因不在这里显示」）。
 */
export const PUBLISHER_STATUS_KEYS: Readonly<Record<PublisherStatus, CloudMessageKey>> = {
  unverified: 'connect.cloud.common.publisher_status.unverified',
  verified: 'connect.cloud.common.publisher_status.verified',
  suspended: 'connect.cloud.publisher.profile.status_suspended',
};

// ───────────────────────────── 原因（connect_0004） ─────────────────────────────

/** 发布者现在不是「已核验」的原因（status_reason），给发布者本人看的那一句；本页不认识的原因说一句中性的话。 */
export const PUBLISHER_REASON_KEYS: Readonly<Record<PublisherReason | UnknownReason, CloudMessageKey>> = {
  identity_not_confirmed: 'connect.cloud.publisher.reason.identity_not_confirmed',
  website_mismatch: 'connect.cloud.publisher.reason.website_mismatch',
  email_domain_mismatch: 'connect.cloud.publisher.reason.email_domain_mismatch',
  contact_person_unclear: 'connect.cloud.publisher.reason.contact_person_unclear',
  rules_broken: 'connect.cloud.publisher.reason.rules_broken',
  profile_changed: 'connect.cloud.publisher.reason.profile_changed',
  upheld_reports: 'connect.cloud.publisher.reason.upheld_reports',
  account_not_eligible: 'connect.cloud.publisher.reason.account_not_eligible',
  reinstated: 'connect.cloud.publisher.reason.reinstated',
  unknown: 'connect.cloud.publisher.reason.unknown',
};

/** 任务被退回或移除的原因（review_reason），给发布者本人看的那一句。 */
export const QUEST_REASON_KEYS: Readonly<Record<QuestReason | UnknownReason, CloudMessageKey>> = {
  missing_information: 'connect.cloud.publisher.quest_reason.missing_information',
  fee_or_upfront_payment: 'connect.cloud.publisher.quest_reason.fee_or_upfront_payment',
  source_not_official: 'connect.cloud.publisher.quest_reason.source_not_official',
  eligibility_unclear: 'connect.cloud.publisher.quest_reason.eligibility_unclear',
  not_an_opportunity: 'connect.cloud.publisher.quest_reason.not_an_opportunity',
  unsafe_or_inappropriate: 'connect.cloud.publisher.quest_reason.unsafe_or_inappropriate',
  duplicate: 'connect.cloud.publisher.quest_reason.duplicate',
  deadline_passed: 'connect.cloud.publisher.quest_reason.deadline_passed',
  upheld_report: 'connect.cloud.publisher.quest_reason.upheld_report',
  unknown: 'connect.cloud.publisher.reason.unknown',
};

/**
 * 资料的「Reason」那一行：未核验、暂停时是记下的原因；暂停却没有记下原因（connect_0004 之前）时说没有记下；
 * 已核验（原因一定为空）、或未核验又没有原因（刚注册）时没有这一行（null）。
 */
export function publisherReasonLine(p: Pick<PublisherRow, 'status' | 'status_reason'>): CloudLine | null {
  if (p.status === 'verified') return null;
  if (p.status_reason !== null) return cloudLine(PUBLISHER_REASON_KEYS[p.status_reason]);
  return p.status === 'suspended' ? cloudLine('connect.cloud.publisher.reason.none') : null;
}

/**
 * 任务下面的原因：被退回、被移除的是记下的原因（没有记下时说没有）；撤回成草稿的被退回任务留着原因（重新送审时清空），
 * 草稿上也显示；其余没有（null）。
 */
export function questReasonLine(q: Pick<QuestRow, 'status' | 'review_reason'>): CloudLine | null {
  if (q.status === 'rejected' || q.status === 'removed') {
    return cloudLine(q.review_reason === null ? 'connect.cloud.publisher.reason.none' : QUEST_REASON_KEYS[q.review_reason]);
  }
  return q.status === 'draft' && q.review_reason !== null ? cloudLine(QUEST_REASON_KEYS[q.review_reason]) : null;
}

/**
 * 自己现在从未提交过审核的草稿数（同数据库的草稿上限：status = 'draft' 且 first_submitted_at 为空；撤回成草稿的不算，
 * 第二轮）；列表还没读到时为 null。列表只读了一部分时是「至少这么多」，数据库按全部算。
 */
export const draftCountOf = (quests: Loadable<QuestRow[]>): number | null =>
  quests.status === 'ready' ? quests.value.filter((q) => q.status === 'draft' && q.first_submitted_at === null).length : null;

/**
 * 存草稿之前（connect_0004，同数据库的触发器，rules 的 saveQuestDraftRefusal）：暂停 → suspended（新建、修改都不行）；
 * 新建、已有 CONNECT_LIMITS.drafts_per_publisher 条从未提交过审核的草稿（撤回的不算） → draft_limit（修改不看数量）。questId 为 null = 新建。
 * 列表还没读到时不知道有几条：不按数量拦（数据库再查）。
 */
export function draftSaveRefusal(status: PublisherStatus, quests: Loadable<QuestRow[]>, questId: string | null): 'suspended' | 'draft_limit' | null {
  return saveQuestDraftRefusal({ publisherStatus: status, isNew: questId === null, draftCount: draftCountOf(quests) ?? 0 });
}

/** 「Write a new quest」不能用时，按钮上方的那一句。 */
export const newDraftLine = (refusal: 'suspended' | 'draft_limit'): CloudLine =>
  refusal === 'suspended'
    ? cloudLine('connect.cloud.publisher.quests.suspended')
    : cloudLine('connect.cloud.publisher.quests.draft_limit', { limit: CONNECT_LIMITS.drafts_per_publisher });

/** 可能表示「学生要付钱」的词：每个字段一句提醒（不挡保存或提交，只提醒）。 */
export function paymentWarnings(form: QuestForm): { field: CloudQuestContentField; line: CloudLine }[] {
  return paymentFlags(questContentOf(form)).map((flag) => ({
    field: flag.field,
    line: cloudLine('connect.cloud.publisher.warning.payment', { term: flag.term }),
  }));
}

/** 表单上方「请检查这些字段」的那一句。 */
export type ProblemsHeading = 'not_saved' | 'saved_not_sent' | 'not_sent';
export const PROBLEMS_HEADING_KEYS: Readonly<Record<ProblemsHeading, CloudMessageKey>> = {
  not_saved: 'connect.cloud.publisher.form.not_saved',
  saved_not_sent: 'connect.cloud.publisher.form.saved_not_sent',
  not_sent: 'connect.cloud.publisher.form.not_sent',
};

// ───────────────────────────── 自己的任务 ─────────────────────────────

/** 列表里各组的顺序。 */
export const QUEST_GROUP_ORDER: readonly QuestStatus[] = ['draft', 'in_review', 'published', 'rejected', 'removed'];

export const QUEST_GROUP_KEYS: Readonly<Record<QuestStatus, CloudMessageKey>> = {
  draft: 'connect.cloud.publisher.group.draft',
  in_review: 'connect.cloud.publisher.group.in_review',
  published: 'connect.cloud.publisher.group.published',
  rejected: 'connect.cloud.publisher.group.rejected',
  removed: 'connect.cloud.publisher.group.removed',
};

/** 按状态分组（只有不空的组；组内保持读到的顺序）。 */
export function questGroups(quests: readonly QuestRow[]): { status: QuestStatus; quests: QuestRow[] }[] {
  return QUEST_GROUP_ORDER.map((status) => ({ status, quests: quests.filter((q) => q.status === status) })).filter((g) => g.quests.length > 0);
}

/**
 * 一个任务的状态，用白话：草稿（提交过的说明不能删除）、等审核、已发布（资料没核实时说对学生隐藏；截止日期过了说学生看不到了）、
 * 被退回 / 被移除（审核人决定的；移除是最终的）。原因另起一行（questReasonLine）。
 */
export function questStatusLine(q: QuestRow, publisherStatus: PublisherStatus, today: string | null): CloudLine {
  switch (q.status) {
    case 'draft':
      return cloudLine(q.first_submitted_at === null ? 'connect.cloud.publisher.status.draft' : 'connect.cloud.publisher.status.draft_sent_before');
    case 'in_review':
      return cloudLine('connect.cloud.publisher.status.in_review');
    case 'published':
      if (publisherStatus !== 'verified') return cloudLine('connect.cloud.publisher.status.published_hidden');
      if (today !== null && q.deadline !== null && q.deadline < today) return cloudLine('connect.cloud.publisher.status.published_past');
      return cloudLine('connect.cloud.publisher.status.published');
    case 'rejected':
      return cloudLine('connect.cloud.publisher.status.rejected');
    case 'removed':
      return cloudLine('connect.cloud.publisher.status.removed');
  }
}

/** 截止日期那一行。 */
export const deadlineLine = (q: Pick<QuestRow, 'deadline'>): CloudLine =>
  q.deadline === null ? cloudLine('connect.cloud.publisher.deadline_none') : cloudLine('connect.cloud.publisher.deadline', { date: q.deadline });

/** 任务的标题（没有标题时为 null，界面显示「Untitled draft」）。 */
export const questTitle = (q: Pick<QuestRow, 'title'>): string | null => (q.title !== null && q.title.trim() !== '' ? q.title : null);

export interface QuestAbilities {
  /** 编辑草稿（暂停时不行：页面上的内容只读）。 */
  edit: boolean;
  /** 送审（只有已核实的发布者；其余拒绝由 submitQuestRefusal 预先检查）。 */
  submit: boolean;
  /** 撤回成草稿（审核中、已发布、被退回）。 */
  withdraw: boolean;
  /** 删除（只有从没提交过的草稿）。 */
  remove: boolean;
}

export function questAbilities(q: QuestRow, publisherStatus: PublisherStatus): QuestAbilities {
  return {
    edit: q.status === 'draft' && publisherStatus !== 'suspended',
    submit: q.status === 'draft' && publisherStatus === 'verified',
    withdraw: questTransition(q.status, 'withdraw') !== null,
    remove: deleteQuestRefusal({ quest: q, everSubmitted: q.first_submitted_at !== null }) === null,
  };
}

/** 撤回之前问的那一句：已发布的说清楚学生看不到了、待回应的邀请撤回、重新送审算今天的次数（第 26 条）。 */
export const withdrawQuestion = (q: Pick<QuestRow, 'status'>): CloudLine =>
  cloudLine(q.status === 'published' ? 'connect.cloud.publisher.confirm.withdraw_published' : 'connect.cloud.publisher.confirm.withdraw');

/** 今天还能送审几次（上限读不到时用 CONNECT_LIMITS）；今天的计数读不到时为 null（不显示）。 */
export function dailyLine(limits: ConnectDailyNumbers | null, counts: ConnectDailyNumbers | null): CloudLine | null {
  if (counts === null) return null;
  const limit = limits?.questSubmissions ?? CONNECT_LIMITS.quest_submissions_per_day;
  return cloudLine('connect.cloud.publisher.quests.daily', { left: Math.max(0, limit - counts.questSubmissions), limit });
}

/** 写失败时的一句话：网络 / 读不懂时说「不知道做没做成」（../errors 的 write）。 */
export const writeProblemLine = (code: ConnectClientError): CloudLine => cloudLine(cloudErrorKey(code, 'write'));

/**
 * 本页写被拒绝时的一句：暂停（connect_0004）说看本页的资料（原因在那里）；草稿已到上限用「Write a new quest」上方的
 * 同一句（newDraftLine，页面自己挡住和数据库拒绝说的一样）；其余同 writeProblemLine。
 */
export const publisherProblemLine = (code: ConnectClientError): CloudLine =>
  code === 'suspended'
    ? cloudLine('connect.cloud.publisher.suspended_refused')
    : code === 'draft_limit'
      ? newDraftLine('draft_limit')
      : writeProblemLine(code);

/** 改草稿时数据库没改任何一行：任务已经不是草稿了。 */
export const updateProblemLine = (code: ConnectClientError): CloudLine =>
  code === 'bad_transition' ? cloudLine('connect.cloud.publisher.no_longer_draft') : publisherProblemLine(code);

/** 删除被拒绝：只说提交过的不能删除（不暗示举报）。 */
export const deleteProblemLine = (code: ConnectClientError): CloudLine =>
  code === 'bad_transition' ? cloudLine('connect.cloud.publisher.delete_refused') : writeProblemLine(code);

/** 读失败时的一句话。 */
export const readProblemLine = (code: ConnectClientError): CloudLine => cloudLine(cloudErrorKey(code, 'read'));

// ───────────────────────────── 页面状态（容器 → 界面） ─────────────────────────────

/** 正在写的任务。questId 为 null = 新任务。problems 只在按过保存 / 送审之后才有。 */
export interface QuestEditor {
  questId: string | null;
  form: QuestForm;
  problems: QuestFormProblem[];
  heading: ProblemsHeading | null;
}

export type QuestConfirm = { kind: 'withdraw' | 'delete'; questId: string };

/** 动作之后把焦点移到哪里（n 变了就再移一次）。 */
export interface FocusRequest {
  target: string;
  n: number;
}

export interface PublisherPageState {
  /** 浏览器的 UTC 日期（挂载后才有）。 */
  today: string | null;
  /** 有请求在进行：按钮暂不可用。 */
  busy: boolean;
  /** 注册表单。done = 注册成功、正在重读身份。 */
  signup: { form: ProfileForm; problems: ProfileFormProblem[]; done: boolean };
  /** 资料：是否在编辑、表单、问题、是否在问「退回未核实也要保存吗」。 */
  profile: { editing: boolean; form: ProfileForm; problems: ProfileFormProblem[]; confirmReset: boolean };
  profileNotice: Notice;
  quests: Loadable<QuestRow[]>;
  /** 自己的任务太多，只读了前面一部分（页面说一句）。 */
  questsCapped: boolean;
  limits: ConnectDailyNumbers | null;
  counts: ConnectDailyNumbers | null;
  editor: QuestEditor | null;
  confirm: QuestConfirm | null;
  questNotice: Notice;
  /** 每组显示几条。 */
  shown: Partial<Record<QuestStatus, number>>;
  focus: FocusRequest | null;
}

export interface PublisherActions {
  retryData: () => void;
  signupChange: (field: ProfileField, value: string) => void;
  signupSubmit: () => void;
  profileEdit: () => void;
  profileChange: (field: ProfileField, value: string) => void;
  profileSave: () => void;
  profileConfirmReset: () => void;
  profileConfirmCancel: () => void;
  profileCancel: () => void;
  questNew: () => void;
  questEdit: (questId: string) => void;
  questChange: (field: CloudQuestContentField, value: string | boolean) => void;
  questSaveDraft: () => void;
  questSaveAndSubmit: () => void;
  questClose: () => void;
  questSubmit: (questId: string) => void;
  askWithdraw: (questId: string) => void;
  askDelete: (questId: string) => void;
  confirmYes: () => void;
  confirmCancel: () => void;
  showMore: (status: QuestStatus) => void;
}

export const IDLE_PUBLISHER_ACTIONS: PublisherActions = {
  retryData: () => {},
  signupChange: () => {},
  signupSubmit: () => {},
  profileEdit: () => {},
  profileChange: () => {},
  profileSave: () => {},
  profileConfirmReset: () => {},
  profileConfirmCancel: () => {},
  profileCancel: () => {},
  questNew: () => {},
  questEdit: () => {},
  questChange: () => {},
  questSaveDraft: () => {},
  questSaveAndSubmit: () => {},
  questClose: () => {},
  questSubmit: () => {},
  askWithdraw: () => {},
  askDelete: () => {},
  confirmYes: () => {},
  confirmCancel: () => {},
  showMore: () => {},
};

export function initialPublisherState(): PublisherPageState {
  return {
    today: null,
    busy: false,
    signup: { form: emptyProfileForm(), problems: [], done: false },
    profile: { editing: false, form: emptyProfileForm(), problems: [], confirmReset: false },
    profileNotice: null,
    quests: { status: 'loading' },
    questsCapped: false,
    limits: null,
    counts: null,
    editor: null,
    confirm: null,
    questNotice: null,
    shown: {},
    focus: null,
  };
}

/** 一组显示几条。 */
export const shownOf = (shown: Partial<Record<QuestStatus, number>>, status: QuestStatus): number => shown[status] ?? PAGE_SIZE;

/** 焦点要移到的元素的 id（整页只有一个这样的表单 / 状态行 / 按钮）。 */
export const FOCUS_IDS = {
  signupProblems: 'cloud-signup-problems',
  signupStatus: 'cloud-signup-status',
  profileProblems: 'cloud-profile-problems',
  profileStatus: 'cloud-profile-status',
  profileConfirm: 'cloud-profile-confirm',
  profileEdit: 'cloud-profile-edit',
  profileSave: 'cloud-profile-save',
  questProblems: 'cloud-quest-problems',
  questStatus: 'cloud-quest-status',
  questEditor: 'cloud-quest-editor',
  questConfirm: 'cloud-quest-confirm',
  questNew: 'cloud-quest-new',
  /** 「Write a new quest」不能用的原因（按钮是灰的时，关掉表单后焦点到这里）。 */
  questNewUnavailable: 'cloud-quest-new-unavailable',
} as const;

/** 新的焦点请求（n 加一：同一个目标也会再移一次）。 */
export const focusOn = (previous: FocusRequest | null, target: string): FocusRequest => ({ target, n: (previous?.n ?? 0) + 1 });

/** 表单字段的 id（错误清单用 #id 链接过去）。 */
export const profileFieldId = (field: ProfileField) => `cloud-profile-${field}`;
export const questFieldId = (field: CloudQuestContentField) => `cloud-quest-${field}`;

/** 列表里一个任务的标题（「Show more」之后焦点移到第一条新的）和它的操作按钮（取消确认后焦点回到按钮）。 */
export const questItemId = (questId: string) => `cloud-quest-item-${questId}`;
export const questActionId = (questId: string, action: 'withdraw' | 'delete') => `cloud-quest-${action}-${questId}`;

/** 「Show more」之后第一条新显示的任务（没有更多时为 null）。 */
export function firstNewQuest(quests: readonly QuestRow[], status: QuestStatus, shown: number): QuestRow | null {
  return quests.filter((q) => q.status === status)[shown] ?? null;
}

/** 列表里换上一行（保存之后）；没有这一行时加在最前面。 */
export function withQuest(quests: readonly QuestRow[], row: QuestRow): QuestRow[] {
  return quests.some((q) => q.id === row.id) ? quests.map((q) => (q.id === row.id ? row : q)) : [row, ...quests];
}

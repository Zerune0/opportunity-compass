/**
 * /connect/cloud/sharing 的纯函数（不读浏览器、不读时钟、不碰 Supabase）：分享设置从本机档案来（决定 12）、
 * 保存前检查与保存的步骤（决定 2、7）、预览、「现在发布者看到什么」、收到的邀请（决定 4、6）、屏蔽。
 *
 * 词表（决定 3）：数据库的词表读到了就用它（准的那份），读不到（或读到空表）时用打包的 CONNECT_TAG_VOCABULARY，
 * 再加上已经存着的标签（审核 R2-4，withStoredTags）。
 * rules 的 talentShareFromProfile / settingsForAgeBand / saveTalentSettingsRefusal 只认打包的词表，所以这里：
 * - shareFromProfile = talentShareFromProfile 的同一套步骤，只是词表由参数给（词表是打包的那份时结果完全相同，测试逐项比对）；
 * - forAgeBand = settingsForAgeBand 对已经归一化、已经在词表里的设置做的那一步（13–17 岁的说明清掉）；
 * - saveRefusal = saveTalentSettingsRefusal，只是「标签不在词表里」按页面用的词表判断，其余检查照旧。
 *
 * 发出去的设置只有九个键（rules 的 CLOUD_TALENT_SETTINGS_KEYS）：技能（词表里的写法 + 水平）、兴趣、证据的种类 /
 * 状态 / 技能、合作说明（只有成年账号、不像联系方式时）。档案 id、显示名、学校、地区、出生日期、证据的标题 / id /
 * 链接 / 说明从不放进去。
 */
import type {
  BlockRow,
  ConnectClientError,
  ConnectResult,
  MyInvitationRow,
  TalentCardRow,
  TalentSettingsRow,
} from '@/lib/connect/cloud/client';
import {
  CONNECT_MAX,
  INVITATION_RESPONSES,
  cardFromSettings,
  cloudEvidenceStatus,
  normalizeCloudTag,
  noteLooksLikeContact,
  respondInvitationRefusal,
  saveTalentSettingsRefusal,
  type CloudEvidenceStatus,
  type CloudTalentCardContent,
  type CloudTalentEvidence,
  type CloudTalentSettings,
  type ConnectErrorCode,
  type InvitationResponse,
  type SaveTalentSettingsFacts,
  type TalentShareChoices,
  type TalentShareFromProfile,
  type TalentTagsLeftOut,
} from '@/lib/connect/cloud/rules';
import { CONNECT_TAG_VOCABULARY } from '@/lib/connect/cloud/vocabulary';
import type { AgeBand, EvidenceKind, PublisherKind, SkillLevel, StudentProfile, StudentSkill } from '@/lib/types';
import { EVIDENCE_KINDS, EVIDENCE_STATUSES, SKILL_LEVELS } from '@/lib/validation';
import { cloudErrorKey } from '../errors';
import type { CloudMessageKey } from '../messages';
import { dateOf } from '../quests/present';
import { cloudLine, isolate, type CloudLine } from '../text';

// ───────────────────────────── 小工具 ─────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const stringsOf = (v: unknown): string[] => listOf(v).filter((x): x is string => typeof x === 'string');
const oneOf = <T extends string>(values: readonly T[], v: unknown): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);
/** 字符（码点）数，与 Postgres 的 char_length 相同。 */
const codePoints = (s: string): number => Array.from(s).length;
const isAdult = (ageBand: AgeBand | null | undefined): boolean => ageBand === '18_plus';

// ───────────────────────────── DOM id（固定的名字、邀请 id 或序号；没有任何账号 id）─────────────────────────────

/** 「What publishers see now」一节（也是停止 / 删除的结果显示的位置）。 */
export const NOW_ID = 'sharing-now';
export const STOP_ID = 'stop-sharing';
export const DELETE_ID = 'delete-shared';
export const DELETE_QUESTION_ID = 'delete-shared-question';
/** 「Choose what to share」一节（也是保存的结果显示的位置）。 */
export const FORM_ID = 'share-form';
export const SAVE_PROBLEM_ID = 'share-form-problem';
export const INBOX_ID = 'invitations';
/** 「Publishers you blocked」一节（也是解除屏蔽的结果显示的位置）。 */
export const BLOCKS_ID = 'blocked-publishers';

export const respondButtonId = (anchor: string, action: InvitationResponse): string => `${anchor}-${action}`;
export const unblockButtonId = (anchor: string): string => `${anchor}-unblock`;
export const unblockQuestionId = (anchor: string): string => `${anchor}-question`;

// ───────────────────────────── 词表 ─────────────────────────────

export interface Vocabulary {
  /** 归一化写法的词。 */
  tags: ReadonlySet<string>;
  /** 来自数据库（true）还是打包在页面里的那份（false）。 */
  fromDatabase: boolean;
}

export const BUNDLED_VOCABULARY: Vocabulary = { tags: new Set(CONNECT_TAG_VOCABULARY), fromDatabase: false };

/** 决定 3：读到了（而且不是空的）就用数据库的词表，否则用打包的。 */
export function vocabularyOf(r: ConnectResult<readonly string[]>): Vocabulary {
  return r.ok && r.value.length > 0 ? { tags: new Set(r.value), fromDatabase: true } : BUNDLED_VOCABULARY;
}

/**
 * 审核 R2-4：数据库的词表没读到（用的是打包的那份）时，已经存着的标签也算能分享（存着的 ∪ 打包的）：再次打开页面时
 * 它们照样打勾，直接按「Save」不会把只有数据库词表才有的技能丢掉（数据库保存时照样检查）。词表没读到的那句提示照样显示
 * （fromDatabase 还是 false）。读到了数据库的词表：它是准的，原样用。
 */
export function withStoredTags(vocabulary: Vocabulary, row: TalentSettingsRow | null): Vocabulary {
  if (vocabulary.fromDatabase || row === null) return vocabulary;
  const stored = [...row.skills.map((s) => s.name), ...row.interests, ...row.evidence.flatMap((e) => e.skills)]
    .map(normalizeCloudTag)
    .filter((tag) => tag !== '');
  if (stored.every((tag) => vocabulary.tags.has(tag))) return vocabulary;
  return { tags: new Set([...vocabulary.tags, ...stored]), fromDatabase: false };
}

// ───────────────────────────── 表单是按哪一份设置做的（审核 R2-5）─────────────────────────────

/** 表单的总开关是按存着的哪种状态做的：分享开着没有、是否被审核锁定。 */
export interface FormBasis {
  sharingOn: boolean;
  locked: boolean;
}

export const formBasis = (row: TalentSettingsRow | null): FormBasis => ({
  sharingOn: row !== null && row.sharing_on,
  locked: row !== null && row.locked_by_review,
});

/**
 * 保存前再读到的设置和表单做的时候不一样了（在别的标签页、别的设备上开了 / 停了分享，或者被锁定 / 解锁了）：
 * 这一次不保存，表单按再读到的重新做，说一句（否则一个过时的「开」会把别处刚停掉的分享又打开）。
 */
export const changedElsewhere = (basis: FormBasis, fresh: TalentSettingsRow | null): boolean => {
  const now = formBasis(fresh);
  return now.sharingOn !== basis.sharingOn || now.locked !== basis.locked;
};

// ───────────────────────────── 学生在页面上的选择 ─────────────────────────────

/** 页面状态：每一项默认都不分享（决定 12）；勾选「和家长谈过」只在页面状态里，每次保存后清掉（决定 7）。 */
export interface ShareDraft {
  /** 总开关：分享我的卡片。 */
  sharingOn: boolean;
  /** 选中的技能（档案 skills[].name 原样）。 */
  skills: readonly string[];
  shareInterests: boolean;
  /** 选中的证据 id：只用来在档案里找证据，不会上传。 */
  evidenceIds: readonly string[];
  /** 合作说明（只有成年账号有输入框）。 */
  note: string;
  /** 13–17 岁：这一次保存前勾了「I have talked with a parent, guardian or teacher…」。 */
  confirmed: boolean;
}

export const EMPTY_DRAFT: ShareDraft = { sharingOn: false, skills: [], shareInterests: false, evidenceIds: [], note: '', confirmed: false };

/**
 * 页面第一次读到设置时的选择。
 * - 还没保存过（row = null）：每一项都没选（决定 12）。
 * - 保存过（审核 A 的 M2，再次打开页面）：从存着的内容开始——总开关跟着现在的状态（被审核锁定时是关的，而且不能打开）；
 *   技能：存着的同一个词、同一个水平还在这台设备的档案里（而且能分享）的打勾；兴趣：存着的兴趣里还有一个在档案里时
 *   「Share my interests」打勾；说明（成年账号）：存着的那句。证据对不上这台设备上的哪一条，所以都不勾，页面另说一句
 *   （保存时分享的证据换成勾了的）。
 * 勾选「和大人谈过」永远从没勾开始（决定 7）。
 */
export function initialDraft(
  row: TalentSettingsRow | null,
  profile: StudentProfile | null = null,
  vocabulary: Vocabulary = BUNDLED_VOCABULARY,
): ShareDraft {
  if (row === null) return EMPTY_DRAFT;
  const options = profile === null ? null : shareOptions(profile, vocabulary.tags);
  const skills =
    options === null || !row.share_skills
      ? []
      : options.skills.filter((o) => row.skills.some((s) => s.name === normalizeCloudTag(o.name) && s.level === o.level)).map((o) => o.name);
  const shareInterests = options !== null && row.share_interests && row.interests.some((tag) => options.interests.includes(tag));
  const note = row.share_note && row.collaboration_note !== null ? row.collaboration_note : '';
  return { ...EMPTY_DRAFT, sharingOn: row.sharing_on && !row.locked_by_review, skills, shareInterests, note };
}

/** 存着证据（再次打开页面时证据都不勾，页面说一句保存时会换掉）。 */
export const hasStoredEvidence = (row: TalentSettingsRow | null): boolean => row !== null && row.evidence.length > 0;

/** 列表里加上或去掉一项（不重复）。 */
export const toggled = (list: readonly string[], value: string, on: boolean): string[] =>
  on ? (list.includes(value) ? [...list] : [...list, value]) : list.filter((v) => v !== value);

/** 页面的选择 → rules 的 TalentShareChoices。13–17 岁的说明在这里就不带上（决定：发 null / false）。 */
export const choicesOf = (draft: ShareDraft, ageBand: AgeBand | null | undefined): TalentShareChoices => ({
  sharing_on: draft.sharingOn,
  skills: [...draft.skills],
  share_interests: draft.shareInterests,
  evidence_ids: [...draft.evidenceIds],
  collaboration_note: isAdult(ageBand) ? draft.note : null,
});

/**
 * talentShareFromProfile 的同一套步骤，词表由参数给（见文件开头）：标签换成归一化写法，不在词表里的不放进去、列进 left_out；
 * 技能按档案顺序、只要选中的、水平认识的，最多 30 项；兴趣在 share_interests 时取档案的，最多 30 项；
 * 证据按档案顺序、只要选中的、种类和状态认识的，按 id 去重，最多 30 条，每条技能最多 20 个，状态经 cloudEvidenceStatus；
 * 合作说明去掉首尾空白，空白、太长或像联系方式时为 null；四个开关 = 对应内容非空。
 */
export function shareFromProfile(profile: StudentProfile, choices: TalentShareChoices, tags: ReadonlySet<string>): TalentShareFromProfile {
  const p: Record<string, unknown> = isRecord(profile) ? profile : {};
  const c: Record<string, unknown> = isRecord(choices) ? choices : {};
  const chosenSkills = new Set(stringsOf(c.skills));
  const chosenEvidence = new Set(stringsOf(c.evidence_ids));
  const left_out: TalentTagsLeftOut = { skills: [], interests: [], evidence_skills: [] };
  const leaveOut = (into: string[], raw: string) => {
    if (!into.includes(raw)) into.push(raw);
  };
  const tagsOf = (raw: unknown[], max: number, leftOut: string[]): string[] => {
    const out: string[] = [];
    for (const t of raw) {
      if (typeof t !== 'string') continue;
      const tag = normalizeCloudTag(t);
      if (tag === '') continue;
      if (!tags.has(tag)) leaveOut(leftOut, t);
      else if (out.length < max && !out.includes(tag)) out.push(tag);
    }
    return out;
  };

  const skills: StudentSkill[] = [];
  for (const s of listOf(p.skills)) {
    if (!isRecord(s) || typeof s.name !== 'string' || !chosenSkills.has(s.name) || !oneOf(SKILL_LEVELS, s.level)) continue;
    const tag = normalizeCloudTag(s.name);
    if (tag === '') continue;
    if (!tags.has(tag)) leaveOut(left_out.skills, s.name);
    else if (skills.length < CONNECT_MAX.talent_skills && !skills.some((x) => x.name === tag)) skills.push({ name: tag, level: s.level });
  }

  const interests = c.share_interests === true ? tagsOf(listOf(p.interests), CONNECT_MAX.talent_interests, left_out.interests) : [];

  const evidence: CloudTalentEvidence[] = [];
  const seenEvidence = new Set<string>();
  for (const e of listOf(p.evidence)) {
    if (evidence.length >= CONNECT_MAX.talent_evidence) break;
    if (!isRecord(e) || typeof e.id !== 'string' || !chosenEvidence.has(e.id) || seenEvidence.has(e.id)) continue;
    if (!oneOf(EVIDENCE_KINDS, e.kind) || !oneOf(EVIDENCE_STATUSES, e.status)) continue;
    seenEvidence.add(e.id);
    evidence.push({
      kind: e.kind,
      status: cloudEvidenceStatus(e.status),
      skills: tagsOf(listOf(e.skills), CONNECT_MAX.talent_evidence_skills, left_out.evidence_skills),
    });
  }

  const trimmed = typeof c.collaboration_note === 'string' ? c.collaboration_note.trim() : '';
  const note = trimmed !== '' && codePoints(trimmed) <= CONNECT_MAX.collaboration_note && !noteLooksLikeContact(trimmed) ? trimmed : null;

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

/** settingsForAgeBand 对 shareFromProfile 的结果做的那一步：13–17 岁（或年龄段不认识）没有合作说明。 */
export function forAgeBand(settings: CloudTalentSettings, ageBand: AgeBand | null | undefined): CloudTalentSettings {
  return isAdult(ageBand) ? { ...settings } : { ...settings, share_note: false, collaboration_note: null };
}

/** 保存时发出去的设置（九个键）：本机档案 + 页面的选择 + 词表 + 年龄段。 */
export function settingsToSave(
  profile: StudentProfile,
  draft: ShareDraft,
  vocabulary: Vocabulary,
  ageBand: AgeBand | null | undefined,
): CloudTalentSettings {
  return forAgeBand(shareFromProfile(profile, choicesOf(draft, ageBand), vocabulary.tags).settings, ageBand);
}

/**
 * 保存前检查（saveTalentSettingsRefusal 的顺序）：打包的词表说「标签不在词表里」时，按页面用的词表再判断（数据库的词表；
 * 没读到时是打包的加上存着的，审核 R2-4）；都在里面就去掉标签再查剩下的几项（说明、和大人谈过、锁定）。
 */
export function saveRefusal(facts: SaveTalentSettingsFacts, vocabulary: Vocabulary): ConnectErrorCode | null {
  const first = saveTalentSettingsRefusal(facts);
  if (first !== 'tag_not_allowed') return first;
  // 走到这里说明形状都对（形状检查在标签检查之前）。
  const s = facts.settings as CloudTalentSettings;
  const all = [...s.skills.map((k) => k.name), ...s.interests, ...s.evidence.flatMap((e) => e.skills)];
  if (!all.every((t) => vocabulary.tags.has(normalizeCloudTag(t)))) return 'tag_not_allowed';
  return saveTalentSettingsRefusal({
    ...facts,
    settings: { ...s, skills: [], interests: [], evidence: s.evidence.map((e) => ({ ...e, skills: [] })) },
  });
}

/** 两份设置一样（同一个函数造的，键的顺序相同）。 */
export const sameSettings = (a: CloudTalentSettings, b: CloudTalentSettings): boolean => JSON.stringify(a) === JSON.stringify(b);

export type SavePlan =
  | { kind: 'refused'; problem: CloudLine }
  | {
      kind: 'save';
      settings: CloudTalentSettings;
      /** 决定 2：分享正开着、这次要关掉时，先 stopSharing（它会拒绝待回应的邀请），再存 sharing_on: false。 */
      stopFirst: boolean;
      /** 决定 7：只有 13–17 岁、这一次勾选了时才是 true。 */
      confirmedWithAdult: boolean;
    };

/**
 * 按「Save」时做什么：先检查（不通过就不发请求），再决定要不要先停止分享。
 * 成年账号写的说明太长或像联系方式时不保存，说清楚为什么（不悄悄把说明丢掉）。
 * 开着分享、却什么都没选（发布者什么都看不到）时不保存（审核 A 的 M2）：说「至少选一样，或者停止分享」。
 */
export function planSave(input: {
  profile: StudentProfile;
  draft: ShareDraft;
  vocabulary: Vocabulary;
  ageBand: AgeBand | null | undefined;
  row: TalentSettingsRow | null;
}): SavePlan {
  const note = isAdult(input.ageBand) ? noteProblem(input.draft.note) : null;
  if (note !== null) return { kind: 'refused', problem: note };
  const settings = settingsToSave(input.profile, input.draft, input.vocabulary, input.ageBand);
  const confirmedWithAdult = !isAdult(input.ageBand) && input.draft.confirmed === true;
  const locked = input.row !== null && input.row.locked_by_review === true;
  if (settings.sharing_on && !locked && cardFromSettings(settings, input.ageBand, false) === null) {
    return { kind: 'refused', problem: cloudLine('connect.cloud.sharing.form.nothing_chosen') };
  }
  const refusal = saveRefusal({ ageBand: input.ageBand, settings, confirmedWithAdult, locked }, input.vocabulary);
  if (refusal !== null) return { kind: 'refused', problem: cloudLine(cloudErrorKey(refusal, 'write')) };
  return { kind: 'save', settings, stopFirst: input.row !== null && input.row.sharing_on === true && !settings.sharing_on, confirmedWithAdult };
}

/** 保存成功之后的一句（开着分享时一定选了东西：什么都没选的保存在 planSave 里就不发）。 */
export function savedKey(settings: CloudTalentSettings, stopped: boolean): CloudMessageKey {
  if (!settings.sharing_on) return stopped ? 'connect.cloud.sharing.form.saved_stopped' : 'connect.cloud.sharing.form.saved_off';
  return 'connect.cloud.sharing.form.saved_on';
}

/**
 * 先停止了分享、之后保存其余的没成（审核 A 的 L4）：停止已经做了（待回应的邀请已拒绝），其余的改动——
 * 数据库拒绝了时说没有保存；不知道做没做成（error / bad_response）时说不清楚，先看现在存着什么。
 */
export const stoppedButNotSavedLine = (code: ConnectClientError): CloudLine =>
  cloudLine(
    code === 'error' || code === 'bad_response'
      ? 'connect.cloud.sharing.form.stopped_save_unclear'
      : 'connect.cloud.sharing.form.stopped_not_saved',
  );

// ───────────────────────────── 可以选的项（从本机档案）─────────────────────────────

export interface SkillOption {
  /** 档案里写的原样（也是选中时记下的值）。 */
  name: string;
  level: SkillLevel;
}

export interface EvidenceOption {
  id: string;
  /** 只给学生自己认出是哪一条；不会上传。 */
  title: string;
  kind: EvidenceKind;
  status: CloudEvidenceStatus;
  /** 会分享的技能（词表里的写法）。 */
  tags: string[];
  /** 不在词表里、所以不会分享的技能（原样）。 */
  notShareable: string[];
}

export interface ShareOptions {
  skills: SkillOption[];
  skillsNotShareable: string[];
  /** 打开「Share my interests」时会分享的兴趣（词表里的写法）。 */
  interests: string[];
  interestsNotShareable: string[];
  evidence: EvidenceOption[];
}

/** 本机档案里能选的项，与 shareFromProfile 同样判断（不在词表里的单独列出：「cannot be shared yet」）。 */
export function shareOptions(profile: StudentProfile, tags: ReadonlySet<string>): ShareOptions {
  const p: Record<string, unknown> = isRecord(profile) ? profile : {};
  const add = (into: string[], v: string) => {
    if (!into.includes(v)) into.push(v);
  };

  const skills: SkillOption[] = [];
  const skillsNotShareable: string[] = [];
  for (const s of listOf(p.skills)) {
    if (!isRecord(s) || typeof s.name !== 'string' || !oneOf(SKILL_LEVELS, s.level)) continue;
    const tag = normalizeCloudTag(s.name);
    if (tag === '') continue;
    if (!tags.has(tag)) add(skillsNotShareable, s.name);
    else if (!skills.some((x) => x.name === s.name)) skills.push({ name: s.name, level: s.level });
  }

  const split = (raw: unknown[], max: number) => {
    const ok: string[] = [];
    const not: string[] = [];
    for (const t of raw) {
      if (typeof t !== 'string') continue;
      const tag = normalizeCloudTag(t);
      if (tag === '') continue;
      if (!tags.has(tag)) add(not, t);
      else if (ok.length < max) add(ok, tag);
    }
    return { ok, not };
  };

  const interests = split(listOf(p.interests), CONNECT_MAX.talent_interests);

  const evidence: EvidenceOption[] = [];
  for (const e of listOf(p.evidence)) {
    if (!isRecord(e) || typeof e.id !== 'string' || evidence.some((x) => x.id === e.id)) continue;
    if (!oneOf(EVIDENCE_KINDS, e.kind) || !oneOf(EVIDENCE_STATUSES, e.status)) continue;
    const s = split(listOf(e.skills), CONNECT_MAX.talent_evidence_skills);
    evidence.push({
      id: e.id,
      title: typeof e.title === 'string' ? e.title : '',
      kind: e.kind,
      status: cloudEvidenceStatus(e.status),
      tags: s.ok,
      notShareable: s.not,
    });
  }
  return { skills, skillsNotShareable, interests: interests.ok, interestsNotShareable: interests.not, evidence };
}

/** 「Cannot be shared yet …: a, b」；没有时为 null。学生写的词原样，整串经 isolate。 */
/**
 * 步骤条上「Invitations」这一块的名字（../step-flow）：有等回应的邀请时写着几条（Invitations (2 waiting)）。
 * rows = null：还没读到或读失败（只写 Invitations）。
 */
export function invitationsStepLine(rows: readonly MyInvitationRow[] | null): CloudLine {
  const waiting = rows === null ? 0 : rows.filter((r) => r.status === 'pending').length;
  return waiting > 0 ? cloudLine('connect.cloud.sharing.steps.invitations_waiting', { count: waiting }) : cloudLine('connect.cloud.sharing.steps.invitations');
}

export const notShareableLine = (words: readonly string[]): CloudLine | null =>
  words.length === 0 ? null : cloudLine('connect.cloud.sharing.form.not_shareable', { tags: isolate(words.join(', ')) });

/** 合作说明（成年账号）的问题：太长，或像联系方式（与数据库同一个判断）。空白或没问题时为 null。 */
export function noteProblem(note: string): CloudLine | null {
  const trimmed = note.trim();
  if (trimmed === '') return null;
  if (codePoints(trimmed) > CONNECT_MAX.collaboration_note) {
    return cloudLine('connect.cloud.sharing.form.note_too_long', { max: CONNECT_MAX.collaboration_note });
  }
  return noteLooksLikeContact(trimmed) ? cloudLine('connect.cloud.sharing.form.note_contact') : null;
}

// ───────────────────────────── 预览与「现在」─────────────────────────────

export type CardPreview = { kind: 'card'; card: CloudTalentCardContent } | { kind: 'nothing'; reason: CloudMessageKey };

/** 发布者会看到的卡片（cardFromSettings），或者为什么什么都看不到。 */
export function previewCard(settings: CloudTalentSettings, ageBand: AgeBand | null | undefined, locked: boolean): CardPreview {
  const card = cardFromSettings(settings, ageBand, locked);
  if (card !== null) return { kind: 'card', card };
  if (locked) return { kind: 'nothing', reason: 'connect.cloud.sharing.form.card_locked' };
  if (!settings.sharing_on) return { kind: 'nothing', reason: 'connect.cloud.sharing.form.card_off' };
  return { kind: 'nothing', reason: 'connect.cloud.sharing.form.card_empty' };
}

/** 存着的内容（不看开关），「What will be stored」用。 */
export const storedContent = (s: CloudTalentSettings): CloudTalentCardContent => ({
  skills: s.skills,
  interests: s.interests,
  evidence: s.evidence,
  collaboration_note: s.collaboration_note,
});

/** 设置行里存着内容（技能、兴趣、证据、说明任何一样）。 */
export const hasStoredContent = (row: Pick<TalentSettingsRow, 'skills' | 'interests' | 'evidence' | 'collaboration_note'>): boolean =>
  row.skills.length > 0 || row.interests.length > 0 || row.evidence.length > 0 || row.collaboration_note !== null;

export type NowView =
  | { kind: 'none' }
  | { kind: 'locked'; stored: boolean }
  | { kind: 'off'; stored: boolean }
  | { kind: 'on'; card: TalentCardRow | null };

/** 「What publishers see now」：还没存过 / 被审核人关掉 / 关着 / 开着（和现在的卡片）。 */
export function nowView(row: TalentSettingsRow | null, card: TalentCardRow | null): NowView {
  if (row === null) return { kind: 'none' };
  if (row.locked_by_review) return { kind: 'locked', stored: hasStoredContent(row) };
  if (!row.sharing_on) return { kind: 'off', stored: hasStoredContent(row) };
  return { kind: 'on', card };
}

/** 能「Stop sharing」：分享正开着。 */
export const canStop = (row: TalentSettingsRow | null): boolean => row !== null && row.sharing_on;
/** 能「Delete what I shared」：有设置行，而且开着或存着内容（被锁定时也可以）。 */
export const canDelete = (row: TalentSettingsRow | null): boolean => row !== null && (row.sharing_on || hasStoredContent(row));

// ───────────────────────────── 收到的邀请 ─────────────────────────────

export interface InboxRow {
  id: string;
  /** 这条邀请的 DOM id。 */
  anchor: string;
  status: MyInvitationRow['status'];
  sentOn: string;
  /**
   * 决定 4：任务已发布、发布者已核实、截止日期没过（按 today；审核 A 的 L5：过了截止日期的任务也不在列表里），
   * 才显示标题、发布者和官方链接。
   */
  listed: boolean;
  quest: { title: string; deadline: string | null; sourceUrl: string } | null;
  publisher: { name: string; kind: PublisherKind } | null;
  /** 可以按的回应（rules 的 respondInvitationRefusal 为 null 的；不在列表里时不接受）。 */
  actions: InvitationResponse[];
  /** 决定 6：13–17 岁、待回应、还在列表里：一句「这里不能接受，走官方链接，和家长……一起看」代替 Accept。 */
  minorNote: boolean;
  /** 已接受而且还在列表里：「Accepted. Continue through the opportunity's official link.」 */
  acceptedNote: boolean;
  /** 举报发布者时的目标（发布者的账号 id）；不显示，不放进 DOM。 */
  publisherId: string;
}

export const invitationAnchor = (id: string): string => `invitation-${id}`;

export interface InboxFacts {
  ageBand: AgeBand | null | undefined;
  /** 自己的设置被审核锁定（锁定时不能接受；拒绝、屏蔽可以）。 */
  locked: boolean;
  /** 今天（UTC）；还不知道时为 null（不判断截止日期）。 */
  today: string | null;
}

/** 收到的邀请 → 显示用的行（顺序不变：新的在前）。 */
export function inboxRows(rows: readonly MyInvitationRow[], facts: InboxFacts): InboxRow[] {
  return rows.map((r) => {
    // 与 connect_published_quests() 同样：截止日期在今天（UTC）之前的任务不再列出。
    const deadlinePassed = facts.today !== null && r.quest_deadline !== null && r.quest_deadline < facts.today;
    const listed =
      r.quest_status === 'published' &&
      r.publisher_status === 'verified' &&
      !deadlinePassed &&
      r.quest_title !== null &&
      r.quest_source_url !== null &&
      r.publisher_name !== null &&
      r.publisher_kind !== null;
    const actions = INVITATION_RESPONSES.filter(
      (action) =>
        respondInvitationRefusal({
          ageBand: facts.ageBand,
          action,
          status: r.status,
          publisherStatus: r.publisher_status,
          questStatus: r.quest_status,
          locked: facts.locked,
        }) === null && !(action === 'accept' && !listed),
    );
    return {
      id: r.id,
      anchor: invitationAnchor(r.id),
      status: r.status,
      sentOn: dateOf(r.sent_at),
      listed,
      quest:
        listed && r.quest_title !== null && r.quest_source_url !== null
          ? { title: r.quest_title, deadline: r.quest_deadline, sourceUrl: r.quest_source_url }
          : null,
      publisher: listed && r.publisher_name !== null && r.publisher_kind !== null ? { name: r.publisher_name, kind: r.publisher_kind } : null,
      actions,
      minorNote: !isAdult(facts.ageBand) && r.status === 'pending' && listed,
      acceptedNote: r.status === 'accepted' && listed,
      publisherId: r.publisher_id,
    };
  });
}

/** 回应成功之后的一句。 */
export const RESPONSE_DONE_KEYS: Readonly<Record<InvitationResponse, CloudMessageKey>> = {
  accept: 'connect.cloud.sharing.inbox.accepted',
  decline: 'connect.cloud.sharing.inbox.declined',
  block: 'connect.cloud.sharing.inbox.blocked',
};

/** 没在列表里的邀请的标题：「Invitation sent on 2026-12-07」。 */
export const unlistedHeadingLine = (row: Pick<InboxRow, 'sentOn'>): CloudLine =>
  cloudLine('connect.cloud.sharing.inbox.unlisted_heading', { date: row.sentOn });

// ───────────────────────────── 屏蔽 ─────────────────────────────

export interface BlockView {
  /** 这一行的 DOM id（按序号，不用账号 id）。 */
  anchor: string;
  /** 解除屏蔽时的目标；不显示，不放进 DOM。 */
  publisherId: string;
  /** 决定 4：读得到（发布者现在已核实）才有名字，否则 null（「A publisher you blocked」）。 */
  name: string | null;
  blockedOn: CloudLine;
}

export const blockAnchor = (index: number): string => `block-${index}`;

export const blockViews = (rows: readonly BlockRow[]): BlockView[] =>
  rows.map((b, i) => ({
    anchor: blockAnchor(i),
    publisherId: b.publisher_id,
    name: b.publisher_name,
    blockedOn: cloudLine('connect.cloud.sharing.blocks.blocked_on', { date: dateOf(b.created_at) }),
  }));

/**
 * 开着的「Unblock this publisher?」（审核 A 的 M1）：问的是哪个发布者（账号 id，只在页面状态里，不显示、不放进 DOM），
 * 和问的时候的列表（发布者 id 按顺序）。列表变了（重读之后多了、少了或换了顺序），这个问题就算关了：
 * 「Yes, unblock」什么都不发，问题也不再显示——不会因为序号变了而解除另一个发布者。
 */
export interface UnblockQuestion {
  publisherId: string;
  list: string;
}

const blockListKey = (rows: readonly BlockRow[]): string => rows.map((b) => b.publisher_id).join(' ');

export const unblockQuestion = (rows: readonly BlockRow[], publisherId: string): UnblockQuestion => ({ publisherId, list: blockListKey(rows) });

/** 问题开在哪一行；没有问题、列表变了或那个发布者不在列表里时为 null。 */
export function openUnblock(question: UnblockQuestion | null, rows: readonly BlockRow[]): BlockView | null {
  if (question === null || blockListKey(rows) !== question.list) return null;
  return blockViews(rows).find((b) => b.publisherId === question.publisherId) ?? null;
}

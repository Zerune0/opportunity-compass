/**
 * 证据审核（B6）的规则：与 `supabase/migrations/evidence_review_0001_requests_and_reviews.sql` 一一对应的纯函数。
 * 数据库是最终的裁决者（指纹只认服务端算的）；页面用这里的函数提前检查、决定显示什么，得到的结果与数据库相同。
 * 契约见 CONTRACT.md「证据审核（B6 后端…）」。
 *
 * 对应关系（判断函数返回与 SQL 相同的错误代码，检查顺序也相同）：
 * - `EVIDENCE_REVIEW_LIMITS` ↔ `evidence_review_limit()`；`EVIDENCE_REVIEW_ERROR_CODES` ↔ 全部
 *   `raise exception 'evidence_review:<code>'`；`evidenceReviewErrorCode` 从数据库的错误信息里取出代码。
 * - `EVIDENCE_REVIEW_STATUSES` / `EVIDENCE_REVIEW_REASONS` / `EVIDENCE_REVIEW_KINDS` ↔ 表约束的清单。
 * - `isBlankText` ↔ `evidence_review_is_blank`；`urlProblem` ↔ `evidence_review_url_ok`；
 *   `snapshotProblems` / `submitRefusal` ↔ `evidence_review_submit` 的检查；`withdrawRefusal` ↔ `evidence_review_withdraw`；
 *   `decideRefusal` ↔ `evidence_review_decide`；像联系方式 = `noteLooksLikeContact` ↔ `connect_looks_like_contact`。
 * - 指纹见 ./fingerprint（`evidenceFingerprint` ↔ `evidence_review_fingerprint`）。
 *
 * `reviewed` 只表示「一位审核人打开看过，内容和链接对得上」，不是技能认证。学生端 Reviewed 的唯一条件：本机这条证据
 * 现在算出的指纹，等于服务端一条 reviewed 申请的指纹（`reviewStateOf`）。本机的 `EvidenceItem.status` 不写成 reviewed。
 * 学生端只显示固定标签 `EVIDENCE_REVIEWER_LABEL`，永远不显示审核人身份或备注。
 *
 * 与 Postgres 一致的细节：长度按字符（码点）算，同 `char_length`；`btrim` 只去空格（审核备注用）；
 * 「空白串」= 只由 `BLANK_CODE_POINTS` 里的字符组成（空串也算）。字符串里有 U+0000 或落单的代理项
 * （数据库收不下、UTF-8 写不出来）一律 invalid_input。
 * 失败时从严：表示「允许」的事实只有显式 true 才算，表示「有阻碍」的事实只有显式 false 才算没有。
 * 纯函数：不读时钟、不读写存储、不连数据库、永不抛异常、不修改输入。
 */
import { noteLooksLikeContact } from '@/lib/connect/cloud/rules';
import type { AgeBand, EvidenceItem, EvidenceKind } from '@/lib/types';
import { EVIDENCE_KINDS } from '@/lib/validation';

// ───────────────────────────── 取值清单与上限 ─────────────────────────────

export const EVIDENCE_REVIEW_STATUSES = ['pending', 'reviewed', 'not_confirmed', 'withdrawn'] as const;
export type EvidenceReviewStatus = (typeof EVIDENCE_REVIEW_STATUSES)[number];

/** not_confirmed 的固定原因：链接打不开 / 看不到内容 / 内容和描述对不上。没有「其他」。 */
export const EVIDENCE_REVIEW_REASONS = ['link_unavailable', 'content_unavailable', 'content_mismatch'] as const;
export type EvidenceReviewReason = (typeof EVIDENCE_REVIEW_REASONS)[number];

/** 审核人的决定（`evidence_review_decide` 的 p_decision）。 */
export const EVIDENCE_REVIEW_DECISIONS = ['reviewed', 'not_confirmed'] as const;
export type EvidenceReviewDecision = (typeof EVIDENCE_REVIEW_DECISIONS)[number];

/** 快照的 kind 能用的取值 = lib/types.ts 的 EvidenceKind 全部取值（数据库表约束同一组，测试比对）。 */
export const EVIDENCE_REVIEW_KINDS: readonly EvidenceKind[] = EVIDENCE_KINDS;

/** 与 SQL 的 `evidence_review_limit(key)` 相同。「每天」按 UTC 日期算。 */
export const EVIDENCE_REVIEW_LIMITS = {
  requests_per_day: 5,
} as const;
export type EvidenceReviewLimitName = keyof typeof EVIDENCE_REVIEW_LIMITS;

/** 长度与数量上限（字符按码点算）。 */
export const EVIDENCE_REVIEW_MAX = {
  evidence_id: 64,
  title: 120,
  skills: 20,
  skill: 60,
  url: 300,
  description: 1000,
  note: 1000,
} as const;

/** 学生端显示的固定审核人标签（三种语言的界面文字里都用这个名字；不显示审核人身份）。 */
export const EVIDENCE_REVIEWER_LABEL = 'Opportunity Compass reviewer';

/** 数据库拒绝时抛出的 `evidence_review:<code>` 的全部代码（SQL 与这里用完全相同的一组）。 */
export const EVIDENCE_REVIEW_ERROR_CODES = [
  'not_signed_in',
  'no_account',
  'adults_only',
  'invalid_input',
  'contact_in_title',
  'contact_in_description',
  'already_pending',
  'limit_reached',
  'not_found',
  'bad_transition',
  'not_reviewer',
  'own_record',
  'stale',
  'reason_required',
] as const;
export type EvidenceReviewErrorCode = (typeof EVIDENCE_REVIEW_ERROR_CODES)[number];

const ERROR_CODE_RE = /evidence_review:([a-z0-9_]+)/g;

/**
 * 从数据库的错误信息里取出代码：任何位置的 `evidence_review:<code>` 都认（有几个时取第一个认识的）；
 * 不是字符串、没有这个前缀、或代码不在清单里时为 'unknown'。
 */
export function evidenceReviewErrorCode(message: unknown): EvidenceReviewErrorCode | 'unknown' {
  if (typeof message !== 'string') return 'unknown';
  for (const m of message.matchAll(ERROR_CODE_RE)) {
    if (isOneOf(EVIDENCE_REVIEW_ERROR_CODES, m[1])) return m[1];
  }
  return 'unknown';
}

// ───────────────────────────── 小工具 ─────────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isOneOf<T extends string>(values: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (values as readonly string[]).includes(v);
}

const isNullish = (v: unknown): v is null | undefined => v === null || v === undefined;

/** 字符数（按码点），与 Postgres 的 `char_length` 相同。 */
function charLength(s: string): number {
  return Array.from(s).length;
}

/** Postgres `btrim(s)` 的默认行为：只去掉首尾的空格（U+0020）。 */
function btrim(s: string): string {
  return s.replace(/^ +| +$/g, '');
}

/**
 * 数据库收得下、UTF-8 写得出来的字符串：没有 U+0000，也没有落单的代理项。
 * （JSON 里的 \u0000 和落单的 \uD800 Postgres 的 jsonb 都不收；TextEncoder 会把落单的代理项换成 U+FFFD，指纹就对不上。）
 */
export function isStorableText(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c === 0) return false;
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i += 1;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return false;
    }
  }
  return true;
}

/**
 * 「空白」的码点（= SQL `evidence_review_is_blank` 里的那一组）：制表符、LF、VT、FF、CR、空格、U+0085、U+00A0、U+1680、
 * U+2000–U+200A、U+2028、U+2029、U+202F、U+205F、U+3000、U+FEFF。
 */
export const BLANK_CODE_POINTS: readonly number[] = [
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
];
const BLANK = new Set(BLANK_CODE_POINTS);

/** null / undefined、空串、只由空白字符组成的串为 true（= SQL `evidence_review_is_blank`）。不是字符串的其他值为 false。 */
export function isBlankText(s: unknown): boolean {
  if (isNullish(s)) return true;
  if (typeof s !== 'string') return false;
  for (const ch of s) if (!BLANK.has(ch.codePointAt(0) as number)) return false;
  return true;
}

/** 链接里不能有的码点：空白（上面那一组）和控制字符 U+0001–U+001F、U+007F。 */
const URL_FORBIDDEN = new Set<number>([...BLANK_CODE_POINTS, ...Array.from({ length: 31 }, (_, i) => i + 1), 0x7f]);

/**
 * 链接合格吗（= SQL `evidence_review_url_ok`）：以 `https://` 开头（区分大小写）、9–300 个字符、没有空白和控制字符。
 * 合格时为 null，否则为 'invalid_input'。null 不在这里判断（快照里 url 为 null 是允许的）。
 */
export function urlProblem(url: unknown): 'invalid_input' | null {
  if (!isStorableText(url) || !url.startsWith('https://')) return 'invalid_input';
  const n = charLength(url);
  if (n < 9 || n > EVIDENCE_REVIEW_MAX.url) return 'invalid_input';
  for (const ch of url) if (URL_FORBIDDEN.has(ch.codePointAt(0) as number)) return 'invalid_input';
  return null;
}

// ───────────────────────────── 排序与快照 ─────────────────────────────

/**
 * 按 Unicode 码位比较（skills 排序用；与 SQL 的 `collate "C"` 在 UTF-8 下的顺序相同）。
 * 不用默认的 sort()：它按 UTF-16 编码单元比较，遇到辅助平面字符（emoji 等）和 U+E000–U+FFFF 之间的字符时顺序不同。
 */
export function compareCodePoints(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const x = a.codePointAt(i) as number;
    const y = b.codePointAt(j) as number;
    if (x !== y) return x < y ? -1 : 1;
    i += x > 0xffff ? 2 : 1;
    j += y > 0xffff ? 2 : 1;
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

/** 去重（完全相同才算重复）后按码位排序；不是数组时为 []，非字符串项原样留着（交给 snapshotProblems 判断）。 */
export function canonicalSkills(skills: unknown): string[] {
  if (!Array.isArray(skills)) return [];
  const strings = skills.filter((s): s is string => typeof s === 'string');
  return Array.from(new Set(strings)).sort(compareCodePoints);
}

/** 提交审核的快照：正好这 5 个字段，全部来自 EvidenceItem；不含证据 id、档案 id、姓名、学校。 */
export interface EvidenceSnapshot {
  title: string;
  kind: EvidenceKind;
  /** 去重后按码位排序。 */
  skills: string[];
  /** null，或 https 链接。 */
  url: string | null;
  /** null，或 1–1000 个字符（空白按 null）。 */
  description: string | null;
}

/**
 * 只取 5 个字段：skills 去重后按码位排序；url / description 缺失或空白时为 null。文字不做大小写或 Unicode 归一，
 * 不去首尾空白（改一个字符指纹就变）。不检查合不合格（用 snapshotProblems）。返回新对象，不与输入共用数组。
 */
export function snapshotOf(item: EvidenceItem): EvidenceSnapshot {
  const e: Partial<EvidenceItem> = isObj(item) ? item : {};
  return {
    title: typeof e.title === 'string' ? e.title : '',
    kind: e.kind as EvidenceKind,
    skills: canonicalSkills(e.skills),
    url: typeof e.url === 'string' && !isBlankText(e.url) ? e.url : null,
    description: typeof e.description === 'string' && !isBlankText(e.description) ? e.description : null,
  };
}

export type SnapshotField = 'snapshot' | 'title' | 'kind' | 'skills' | 'url' | 'description';
export type SnapshotProblemCode = 'invalid_input' | 'contact_in_title' | 'contact_in_description';
export interface SnapshotProblem {
  field: SnapshotField;
  code: SnapshotProblemCode;
}

const SNAPSHOT_KEYS = ['description', 'kind', 'skills', 'title', 'url'] as const;

/**
 * 快照的问题（和数据库同一套限制），按字段顺序 title、kind、skills、url、description；没有问题时为 []。
 * - 不是正好 5 个键的对象（值为 undefined 的键也算有问题：JSON 里会丢掉）→ 只有一条 { field: 'snapshot' }。
 * - title：不是 1–120 个字符或是空白 → invalid_input；否则像联系方式 → contact_in_title。
 * - kind：不在 EVIDENCE_REVIEW_KINDS 里 → invalid_input。
 * - skills：不是字符串数组、去重后超过 20 项、某项不是 1–60 个字符或是空白、某项像联系方式 → invalid_input
 *   （契约说「像联系方式的内容直接拒绝」，技能没有单独的代码，用 invalid_input）。
 * - url：不是 null 也不是合格的链接（urlProblem）→ invalid_input。
 * - description：不是 null 也不是字符串、或去掉空白不算超过 1000 个字符 → invalid_input；空白按 null（没有问题）；
 *   否则像联系方式 → contact_in_description。
 * 数据库只报一个代码：有任何 invalid_input 时是 invalid_input，否则 contact_in_title 先于 contact_in_description
 * （见 submitRefusal / firstSnapshotCode）。
 */
export function snapshotProblems(snapshot: unknown): SnapshotProblem[] {
  return problemsOf(snapshot, true);
}

/**
 * 只看结构（类型、长度、数量、kind、链接写法、空白），不看像不像联系方式：读回数据库已经收下的快照（审核人队列）时用。
 * 联系方式的规则以后可能收紧，旧的快照不能因此整批读不出来。返回的都是 invalid_input。
 */
export function snapshotShapeProblems(snapshot: unknown): SnapshotProblem[] {
  return problemsOf(snapshot, false);
}

function problemsOf(snapshot: unknown, contact: boolean): SnapshotProblem[] {
  if (!isObj(snapshot)) return [{ field: 'snapshot', code: 'invalid_input' }];
  const keys = Object.keys(snapshot).sort();
  if (keys.length !== SNAPSHOT_KEYS.length || keys.some((k, i) => k !== SNAPSHOT_KEYS[i]) || keys.some((k) => snapshot[k] === undefined)) {
    return [{ field: 'snapshot', code: 'invalid_input' }];
  }
  const out: SnapshotProblem[] = [];
  const { title, kind, skills, url, description } = snapshot;

  if (!isStorableText(title) || !between(charLength(title), 1, EVIDENCE_REVIEW_MAX.title) || isBlankText(title)) {
    out.push({ field: 'title', code: 'invalid_input' });
  } else if (contact && noteLooksLikeContact(title)) {
    out.push({ field: 'title', code: 'contact_in_title' });
  }

  if (!isOneOf(EVIDENCE_REVIEW_KINDS, kind)) out.push({ field: 'kind', code: 'invalid_input' });

  if (!Array.isArray(skills) || !allItems(skills, isStorableText)) {
    out.push({ field: 'skills', code: 'invalid_input' });
  } else {
    const list = canonicalSkills(skills);
    if (
      list.length > EVIDENCE_REVIEW_MAX.skills ||
      list.some((s) => !between(charLength(s), 1, EVIDENCE_REVIEW_MAX.skill) || isBlankText(s) || (contact && noteLooksLikeContact(s)))
    ) {
      out.push({ field: 'skills', code: 'invalid_input' });
    }
  }

  if (url !== null && urlProblem(url) !== null) out.push({ field: 'url', code: 'invalid_input' });

  if (description !== null) {
    if (!isStorableText(description)) {
      out.push({ field: 'description', code: 'invalid_input' });
    } else if (!isBlankText(description)) {
      if (charLength(description) > EVIDENCE_REVIEW_MAX.description) out.push({ field: 'description', code: 'invalid_input' });
      else if (contact && noteLooksLikeContact(description)) out.push({ field: 'description', code: 'contact_in_description' });
    }
  }
  return out;
}

/** 数据库对这份快照报的那一个代码（没有问题为 null）：invalid_input → contact_in_title → contact_in_description。 */
export function firstSnapshotCode(problems: readonly SnapshotProblem[]): SnapshotProblemCode | null {
  for (const code of ['invalid_input', 'contact_in_title', 'contact_in_description'] as const) {
    if (problems.some((p) => p.code === code)) return code;
  }
  return null;
}

/** 学生本机的证据 id 合格吗：1–64 个字符、不是空白、数据库收得下。 */
export function evidenceIdProblem(evidenceId: unknown): 'invalid_input' | null {
  return isStorableText(evidenceId) && between(charLength(evidenceId), 1, EVIDENCE_REVIEW_MAX.evidence_id) && !isBlankText(evidenceId)
    ? null
    : 'invalid_input';
}

function between(n: number, lo: number, hi: number): boolean {
  return n >= lo && n <= hi;
}

/** 数组的每一项都满足 test（稀疏数组的空位也检查：JSON 里它会变成 null）。 */
function allItems(values: readonly unknown[], test: (v: unknown) => boolean): boolean {
  for (let i = 0; i < values.length; i += 1) if (!test(values[i])) return false;
  return true;
}

// ───────────────────────────── 谁能提交、会不会被拒绝 ─────────────────────────────

/** 第一版只对 18_plus 账号开放（缺失、损坏、不认识的年龄段一律不行）。13–17 岁的按钮不可用，旁边说明以后开放。 */
export function canRequestReview(ageBand: AgeBand | null | undefined): boolean {
  return ageBand === '18_plus';
}

export interface SubmitFacts {
  /** 有登录会话（auth.uid() 不为空）。 */
  signedIn: boolean;
  /** 有 accounts 行。 */
  hasAccount: boolean;
  ageBand: AgeBand | null | undefined;
  evidenceId: unknown;
  snapshot: unknown;
  /** 这个账号已有一条指纹相同、状态为 reviewed 的申请（不论 evidence_id）。 */
  reviewedSameFingerprint: boolean;
  /** 这个账号这条 evidence_id 已有一条 pending（不论指纹）。 */
  pendingForEvidence: boolean;
  /**
   * 今天（UTC 日，和数据库的 (now() at time zone 'utc')::date 同一天）已经成功新建了几条申请：connect_daily_counts 里
   * kind = 'evidence_review' 的 n，页面用 client.ts 的 fetchUsedToday 读。只有真正新建了 pending 的提交才计数；
   * 被拒绝的提交、直接返回已有 reviewed 的提交不计；撤回不退还（先撤回旧的 pending 再重新提交，也要再用一次）。
   * 不是非负整数时按已到上限处理。
   */
  usedToday: number;
}

/**
 * 提交会不会被拒绝（`evidence_review_submit`），按 SQL 的顺序：not_signed_in → no_account → adults_only →
 * invalid_input（evidence_id 或快照）→ contact_in_title → contact_in_description →（已有指纹相同的 reviewed：不拒绝，
 * 数据库直接返回那一条，不计次数）→ already_pending → limit_reached（usedToday + 1 > EVIDENCE_REVIEW_LIMITS.requests_per_day）。
 * 不会被拒绝时为 null。内容改过、要「先撤回旧的 pending 再提交」时：pendingForEvidence 按撤回之后（false）判断，
 * usedToday 用撤回之前读到的数（撤回不退还），这样在撤回之前就知道今天还能不能再提交。
 */
export function submitRefusal(facts: SubmitFacts): EvidenceReviewErrorCode | null {
  const f: Partial<SubmitFacts> = isObj(facts) ? facts : {};
  if (f.signedIn !== true) return 'not_signed_in';
  if (f.hasAccount !== true) return 'no_account';
  if (!canRequestReview(f.ageBand)) return 'adults_only';
  if (evidenceIdProblem(f.evidenceId) !== null) return 'invalid_input';
  const snap = firstSnapshotCode(snapshotProblems(f.snapshot));
  if (snap !== null) return snap;
  if (f.reviewedSameFingerprint === true) return null;
  if (f.pendingForEvidence !== false) return 'already_pending';
  if (overDailyLimit(f.usedToday, EVIDENCE_REVIEW_LIMITS.requests_per_day)) return 'limit_reached';
  return null;
}

/** 今天已经用了 used 次，再来一次是否超过 limit（加 1 之后大于上限就拒绝）；used 不是非负整数时按已到上限。 */
function overDailyLimit(used: unknown, limit: number): boolean {
  return !(typeof used === 'number' && Number.isInteger(used) && used >= 0 && used + 1 <= limit);
}

export interface WithdrawFacts {
  signedIn: boolean;
  /** 这条申请；没有这条为 null。mine = 是调用者自己提交的。 */
  request: { mine: boolean; status: EvidenceReviewStatus } | null;
}

/** 撤回一条（`evidence_review_withdraw`）：not_signed_in → not_found（没有或不是自己的）→ bad_transition（不是 pending）。 */
export function withdrawRefusal(facts: WithdrawFacts): EvidenceReviewErrorCode | null {
  const f: Partial<WithdrawFacts> = isObj(facts) ? facts : {};
  if (f.signedIn !== true) return 'not_signed_in';
  const r = isObj(f.request) ? f.request : null;
  if (r === null || r.mine !== true) return 'not_found';
  if (r.status !== 'pending') return 'bad_transition';
  return null;
}

export interface DecideFacts {
  /** connect_is_reviewer()：成年、有 reviewer 角色、没有发布者资料。 */
  isReviewer: boolean;
  /**
   * 这条申请；没有为 null。mine = 是审核人自己提交的；ownerEligible = 提交人的账号还在、而且是 18_plus。
   * submitted_at 是数据库里的值（文本，保留微秒）。
   */
  request: { status: EvidenceReviewStatus; submitted_at: string; mine: boolean; ownerEligible: boolean } | null;
  decision: unknown;
  reason: unknown;
  note: unknown;
  /** 审核人读到的 submitted_at（必须原样传回；经过 JS Date 会丢微秒）。 */
  seenSubmittedAt: unknown;
}

/**
 * 决定会不会被拒绝（`evidence_review_decide`），按 SQL 的顺序：not_reviewer → not_found → own_record →
 * not_found（提交人的账号已删除或不再是成年账号）→ bad_transition（不是 pending）→ stale（seenSubmittedAt 和
 * submitted_at 不是同一时刻，或任一方读不出）→ invalid_input（决定不认识）→ invalid_input（reviewed 带了原因）/
 * reason_required（not_confirmed 没有原因或不在清单里）→ invalid_input（备注去首尾空格后超过 1000 个字符或不是字符串）。
 */
export function decideRefusal(facts: DecideFacts): EvidenceReviewErrorCode | null {
  const f: Partial<DecideFacts> = isObj(facts) ? facts : {};
  if (f.isReviewer !== true) return 'not_reviewer';
  const r = isObj(f.request) ? f.request : null;
  if (r === null) return 'not_found';
  if (r.mine !== false) return 'own_record';
  if (r.ownerEligible !== true) return 'not_found';
  if (r.status !== 'pending') return 'bad_transition';
  if (!sameInstant(f.seenSubmittedAt, r.submitted_at)) return 'stale';
  return decisionInputRefusal(f.decision, f.reason, f.note);
}

/** 决定、原因、备注本身合不合格（decideRefusal 的最后三步；客户端发请求前也用它）。 */
export function decisionInputRefusal(decision: unknown, reason: unknown, note: unknown): EvidenceReviewErrorCode | null {
  if (!isOneOf(EVIDENCE_REVIEW_DECISIONS, decision)) return 'invalid_input';
  if (decision === 'reviewed') {
    if (!isNullish(reason)) return 'invalid_input';
  } else if (!isOneOf(EVIDENCE_REVIEW_REASONS, reason)) {
    return 'reason_required';
  }
  if (!isNullish(note) && !(isStorableText(note) && charLength(btrim(note)) <= EVIDENCE_REVIEW_MAX.note)) return 'invalid_input';
  return null;
}

// ───────────────────────────── 时间戳 ─────────────────────────────

/**
 * timestamptz 的文本 → 自 1970-01-01 UTC 起的微秒数（数据库按微秒比较）。认 `2026-12-05 10:00:00.123456+00`、
 * `2026-12-05T10:00:00.123456+00:00`、结尾是 Z 的写法；小数秒 0–6 位。别的写法为 null。
 */
const TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)$/i;

export function timestampMicros(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = TIMESTAMP_RE.exec(v);
  if (m === null) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const oh = Number(m[10] ?? 0);
  const om = Number(m[11] ?? 0);
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59 || oh > 15 || om > 59) return null;
  const day = Date.UTC(y, mo - 1, d);
  if (new Date(day).getUTCDate() !== d) return null;
  const offsetMinutes = m[8] !== undefined ? 0 : (m[9] === '-' ? -1 : 1) * (oh * 60 + om);
  const micros = Number((m[7] ?? '').padEnd(6, '0'));
  return ((day / 1000 + h * 3600 + mi * 60 + s - offsetMinutes * 60) * 1_000_000) + micros;
}

function sameInstant(a: unknown, b: unknown): boolean {
  const x = timestampMicros(a);
  return x !== null && x === timestampMicros(b);
}

// ───────────────────────────── 学生端显示什么 ─────────────────────────────

/** 学生自己的一条申请（`evidence_review_my_requests` 的一行）。没有备注、没有审核人。 */
export interface MyRequest {
  id: string;
  evidence_id: string;
  fingerprint: string;
  status: EvidenceReviewStatus;
  not_confirmed_reason: EvidenceReviewReason | null;
  submitted_at: string;
  decided_at: string | null;
}

export type ReviewState =
  | { state: 'reviewed'; decidedAt: string }
  | { state: 'pending'; requestId: string }
  | { state: 'not_confirmed'; reason: EvidenceReviewReason; decidedAt: string }
  | { state: 'none' };

const FINGERPRINT_RE = /^[0-9a-f]{64}$/;

/** 新的在前：按时间（微秒）降序；读不出的时间排在最后；同一时刻保持原来的顺序。 */
function newestFirst<T>(rows: readonly T[], at: (r: T) => unknown): T[] {
  const key = (r: T) => timestampMicros(at(r)) ?? Number.NEGATIVE_INFINITY;
  return rows
    .map((r, i) => ({ r, i, k: key(r) }))
    .sort((a, b) => (a.k === b.k ? a.i - b.i : a.k > b.k ? -1 : 1))
    .map((x) => x.r);
}

/**
 * 本机这条证据现在该显示什么（B 的界面读它）：
 * - reviewed：存在指纹相同、status = 'reviewed' 的申请（不看 evidence_id；有几条时取决定最晚的），decidedAt = 它的 decided_at；
 * - 否则按 evidence_id 找最新（submitted_at 最晚）的一条：指纹相同且 pending → pending；指纹相同且 not_confirmed →
 *   not_confirmed（固定原因 + decidedAt）；
 * - 其余（没有申请、最新的是 withdrawn、指纹变了）→ none（可以重新提交；指纹变了但旧的还在 pending 时，
 *   先用 pendingRequestIdFor 找到它撤回，否则数据库返回 already_pending）。
 * localFingerprint 不是 64 位小写十六进制时为 none。形状不对的行不看。
 */
export function reviewStateOf(localFingerprint: string, evidenceId: string, requests: readonly MyRequest[]): ReviewState {
  if (typeof localFingerprint !== 'string' || !FINGERPRINT_RE.test(localFingerprint) || !Array.isArray(requests)) return { state: 'none' };
  const rows = requests.filter((r): r is MyRequest => isObj(r));
  const reviewed = newestFirst(
    rows.filter((r) => r.status === 'reviewed' && r.fingerprint === localFingerprint && timestampMicros(r.decided_at) !== null),
    (r) => r.decided_at,
  )[0];
  if (reviewed !== undefined) return { state: 'reviewed', decidedAt: reviewed.decided_at as string };

  const latest = newestFirst(
    rows.filter((r) => r.evidence_id === evidenceId),
    (r) => r.submitted_at,
  )[0];
  if (latest === undefined || latest.fingerprint !== localFingerprint) return { state: 'none' };
  if (latest.status === 'pending' && typeof latest.id === 'string') return { state: 'pending', requestId: latest.id };
  if (latest.status === 'not_confirmed' && isOneOf(EVIDENCE_REVIEW_REASONS, latest.not_confirmed_reason) && timestampMicros(latest.decided_at) !== null) {
    return { state: 'not_confirmed', reason: latest.not_confirmed_reason, decidedAt: latest.decided_at as string };
  }
  return { state: 'none' };
}

/**
 * 这条证据现在 pending 的申请 id（不论指纹；没有为 null）。证据改过以后 reviewStateOf 是 none，但数据库里旧内容的申请
 * 还在 pending：再提交前要先撤回它（withdrawRequest），否则数据库返回 already_pending。
 */
export function pendingRequestIdFor(evidenceId: string, requests: readonly MyRequest[]): string | null {
  if (!Array.isArray(requests)) return null;
  const hit = requests.find((r) => isObj(r) && r.evidence_id === evidenceId && r.status === 'pending' && typeof r.id === 'string');
  return hit === undefined ? null : hit.id;
}

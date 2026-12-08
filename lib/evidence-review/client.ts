/**
 * 证据审核（B6）的读写：Supabase 上的薄包装，规则在 ./rules、./fingerprint（纯函数）和
 * supabase/migrations/evidence_review_0001_requests_and_reviews.sql（数据库再检查一遍，指纹只认数据库算的）。
 * 这是 lib/evidence-review/ 里唯一碰 Supabase 的文件。约定同 lib/connect/cloud/client.ts：
 * - 第一个参数是 Supabase 客户端；全部走数据库函数（rpc），这张表客户端没有任何直接权限。
 * - 返回 { ok: true, value } 或 { ok: false, code }：code 是数据库的代码（evidence_review:<code>，
 *   见 EVIDENCE_REVIEW_ERROR_CODES），'error'（网络、其他数据库错误）或 'bad_response'（返回的数据形状不对，不交给页面）。
 * - 本机能判断的问题不发请求：证据 id 或快照不合格（同 snapshotProblems / submitRefusal 的代码）、申请 id 不是 uuid
 *   （not_found）、决定 / 原因 / 备注不合格、看到的 submitted_at 不是数据库的时间写法（stale）。
 * - 读回来的东西逐项检查，任何一行不对 → bad_response。时间戳原样保留（审核人决定时要把读到的 submitted_at 原样传回，
 *   经过 JS Date 会丢微秒，数据库判为 stale）。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  EVIDENCE_REVIEW_DECISIONS,
  EVIDENCE_REVIEW_LIMITS,
  EVIDENCE_REVIEW_REASONS,
  EVIDENCE_REVIEW_STATUSES,
  decisionInputRefusal,
  evidenceIdProblem,
  evidenceReviewErrorCode,
  firstSnapshotCode,
  snapshotProblems,
  snapshotShapeProblems,
  timestampMicros,
  type EvidenceReviewDecision,
  type EvidenceReviewErrorCode,
  type EvidenceReviewReason,
  type EvidenceReviewStatus,
  type EvidenceSnapshot,
  type MyRequest,
} from './rules';

/** 这里只用到 rpc（lib/connect/cloud 的 ConnectSupabase 和真正的 SupabaseClient 都可以传进来）。 */
export type EvidenceReviewSupabase = Pick<SupabaseClient, 'rpc'>;
export type EvidenceReviewClientError = EvidenceReviewErrorCode | 'error' | 'bad_response';
export type EvidenceReviewResult<T> = { ok: true; value: T } | { ok: false; code: EvidenceReviewClientError };

/** 提交的结果（`evidence_review_submit` 返回的 jsonb）。已有指纹相同的 reviewed 申请时，返回的就是那一条（status 'reviewed'）。 */
export interface SubmitReceipt {
  id: string;
  fingerprint: string;
  status: 'pending' | 'reviewed';
  submitted_at: string;
}

/** 审核人队列的一条：没有账号 id，没有 evidence_id。 */
export interface QueueItem {
  id: string;
  snapshot: EvidenceSnapshot;
  /** 决定时原样传回（decideRequest 的 seenSubmittedAt）。 */
  submitted_at: string;
}

export interface DecideInput {
  requestId: string;
  decision: EvidenceReviewDecision;
  /** not_confirmed 时必填（固定清单之一）；reviewed 时必须为 null。 */
  reason: EvidenceReviewReason | null;
  /** 可选，最多 1000 个字符；只写进审核记录，学生看不到。 */
  note: string | null;
  /** 队列里读到的 submitted_at，原样传回。 */
  seenSubmittedAt: string;
}

/** 审核记录的一行（`evidence_review_log`），新的在前；不含读取者自己提交的申请。 */
export interface EvidenceLogRow {
  id: number;
  request_id: string;
  decision: EvidenceReviewDecision;
  reason: EvidenceReviewReason | null;
  note: string | null;
  reviewer_id: string | null;
  created_at: string;
}

export interface EvidenceReviewLimits {
  requests_per_day: number;
}

// ───────────────────────────── 小工具 ─────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const isFingerprint = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const isTimestamp = (v: unknown): v is string => timestampMicros(v) !== null;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === 'string' && (values as readonly string[]).includes(v);
const isStatus = oneOf(EVIDENCE_REVIEW_STATUSES);
const isReason = oneOf(EVIDENCE_REVIEW_REASONS);
const isDecision = oneOf(EVIDENCE_REVIEW_DECISIONS);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

const done = <T>(value: T): EvidenceReviewResult<T> => ({ ok: true, value });
const fail = <T>(code: EvidenceReviewClientError): EvidenceReviewResult<T> => ({ ok: false, code });

type Raw = { ok: true; data: unknown } | { ok: false; code: EvidenceReviewClientError };

/** 调用一个数据库函数：报错 → 代码（不认识的为 'error'）；抛异常（网络）→ 'error'。 */
async function call(sb: EvidenceReviewSupabase, fn: string, args: Record<string, unknown>): Promise<Raw> {
  try {
    const { data, error } = await sb.rpc(fn, args);
    if (error) {
      const code = evidenceReviewErrorCode((error as { message?: unknown }).message);
      return { ok: false, code: code === 'unknown' ? 'error' : code };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, code: 'error' };
  }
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

/** 原因与状态一致：not_confirmed 一定有固定原因，别的状态一定没有。 */
const reasonFits = (status: unknown, reason: unknown) => (status === 'not_confirmed' ? isReason(reason) : reason === null);

// ───────────────────────────── 学生 ─────────────────────────────

/**
 * 提交一条证据审核。快照用 snapshotOf(item) 得到；证据 id 或快照不合格时不发请求，返回数据库会给的那个代码
 * （invalid_input / contact_in_title / contact_in_description）。已有指纹相同的 reviewed 申请时数据库直接返回那一条。
 */
export async function submitRequest(
  sb: EvidenceReviewSupabase,
  evidenceId: string,
  snapshot: EvidenceSnapshot,
): Promise<EvidenceReviewResult<SubmitReceipt>> {
  if (evidenceIdProblem(evidenceId) !== null) return fail('invalid_input');
  const local = firstSnapshotCode(snapshotProblems(snapshot));
  if (local !== null) return fail(local);
  const r = await call(sb, 'evidence_review_submit', { p_evidence_id: evidenceId, p_snapshot: snapshot });
  if (!r.ok) return r;
  const d = r.data;
  if (!isRecord(d) || !isUuid(d.id) || !isFingerprint(d.fingerprint) || !(d.status === 'pending' || d.status === 'reviewed') || !isTimestamp(d.submitted_at)) {
    return fail('bad_response');
  }
  return done({ id: d.id, fingerprint: d.fingerprint, status: d.status, submitted_at: d.submitted_at });
}

/** 撤回自己的一条 pending（快照随即清空）。申请 id 不是 uuid 时不发请求（not_found）。 */
export async function withdrawRequest(sb: EvidenceReviewSupabase, requestId: string): Promise<EvidenceReviewResult<null>> {
  if (!isUuid(requestId)) return fail('not_found');
  const r = await call(sb, 'evidence_review_withdraw', { p_request: requestId });
  return r.ok ? done(null) : r;
}

/** 撤回自己全部 pending 的申请（和 Talent Board 分享无关，单独可用），返回撤回了几条。 */
export async function withdrawAllRequests(sb: EvidenceReviewSupabase): Promise<EvidenceReviewResult<number>> {
  const r = await call(sb, 'evidence_review_withdraw_all', {});
  if (!r.ok) return r;
  return isCount(r.data) ? done(r.data) : fail('bad_response');
}

function parseMyRequest(row: unknown): MyRequest | null {
  if (
    !isRecord(row) ||
    !isUuid(row.id) ||
    !(typeof row.evidence_id === 'string' && row.evidence_id !== '') ||
    !isFingerprint(row.fingerprint) ||
    !isStatus(row.status) ||
    !reasonFits(row.status, row.not_confirmed_reason) ||
    !isTimestamp(row.submitted_at) ||
    !(row.status === 'reviewed' || row.status === 'not_confirmed' ? isTimestamp(row.decided_at) : row.decided_at === null)
  ) {
    return null;
  }
  return {
    id: row.id,
    evidence_id: row.evidence_id,
    fingerprint: row.fingerprint,
    status: row.status as EvidenceReviewStatus,
    not_confirmed_reason: (row.not_confirmed_reason as EvidenceReviewReason | null) ?? null,
    submitted_at: row.submitted_at,
    decided_at: (row.decided_at as string | null) ?? null,
  };
}

/** 自己的全部申请（含已撤回的），新的在前。交给 reviewStateOf / pendingRequestIdFor。 */
export async function fetchMyRequests(sb: EvidenceReviewSupabase): Promise<EvidenceReviewResult<MyRequest[]>> {
  const r = await call(sb, 'evidence_review_my_requests', {});
  if (!r.ok) return r;
  const rows = parseAll(r.data, parseMyRequest);
  return rows === null ? fail('bad_response') : done(rows);
}

/** 上限（从数据库读，和 EVIDENCE_REVIEW_LIMITS 应当相同）。 */
export async function fetchLimits(sb: EvidenceReviewSupabase): Promise<EvidenceReviewResult<EvidenceReviewLimits>> {
  const out: Partial<EvidenceReviewLimits> = {};
  for (const key of Object.keys(EVIDENCE_REVIEW_LIMITS) as (keyof EvidenceReviewLimits)[]) {
    const r = await call(sb, 'evidence_review_limit', { p_key: key });
    if (!r.ok) return r;
    if (!(isCount(r.data) && r.data > 0)) return fail('bad_response');
    out[key] = r.data;
  }
  return done(out as EvidenceReviewLimits);
}

/** fetchUsedToday 用到的：只读 connect_daily_counts（connect_0001 的「read own」策略，只读得到自己的行）。 */
export type EvidenceReviewCountsSupabase = Pick<SupabaseClient, 'from'>;

/** 现在的 UTC 日期（YYYY-MM-DD），和数据库的 (now() at time zone 'utc')::date 同一种算法。 */
export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDay = (v: unknown): v is string =>
  typeof v === 'string' && ISO_DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/**
 * 今天（UTC）自己已经成功提交了几条证据审核（connect_daily_counts 里 kind = 'evidence_review' 的 n；没有这一行为 0）。
 * 交给 submitRefusal 的 usedToday：和 EVIDENCE_REVIEW_LIMITS.requests_per_day（或 fetchLimits）比较，在「先撤回旧的 pending
 * 再重新提交」之前就知道今天还能不能提交（撤回不退还次数）。todayUtc 缺省为本机时钟的 UTC 日期；跨午夜时以数据库为准
 * （数据库按它自己的 UTC 日期计数和拒绝）。todayUtc 写法不对时不发请求（invalid_input）。
 */
export async function fetchUsedToday(sb: EvidenceReviewCountsSupabase, todayUtc: string = utcToday()): Promise<EvidenceReviewResult<number>> {
  if (!isIsoDay(todayUtc)) return fail('invalid_input');
  let data: unknown;
  try {
    const r = await sb.from('connect_daily_counts').select('day, kind, n').eq('day', todayUtc).eq('kind', 'evidence_review');
    if (r.error) {
      const code = evidenceReviewErrorCode((r.error as { message?: unknown }).message);
      return fail(code === 'unknown' ? 'error' : code);
    }
    data = r.data;
  } catch {
    return fail('error');
  }
  const rows = parseAll(data, (row) => (isRecord(row) && row.day === todayUtc && row.kind === 'evidence_review' && isCount(row.n) ? row.n : null));
  if (rows === null || rows.length > 1) return fail('bad_response');
  return done(rows[0] ?? 0);
}

// ───────────────────────────── 审核人 ─────────────────────────────

/** 快照的结构合格（snapshotShapeProblems：不看像不像联系方式，数据库提交时已经挡过；规则以后收紧也不让旧快照整批读不出）。 */
function parseSnapshot(v: unknown): EvidenceSnapshot | null {
  if (snapshotShapeProblems(v).length > 0) return null;
  const s = v as EvidenceSnapshot;
  return { title: s.title, kind: s.kind, skills: [...s.skills], url: s.url, description: s.description };
}

/** 待审核的队列（只含 pending、不含自己提交的），按提交时间升序。 */
export async function fetchQueue(sb: EvidenceReviewSupabase): Promise<EvidenceReviewResult<QueueItem[]>> {
  const r = await call(sb, 'evidence_review_queue', {});
  if (!r.ok) return r;
  const rows = parseAll(r.data, (row): QueueItem | null => {
    if (!isRecord(row) || !isUuid(row.id) || !isTimestamp(row.submitted_at)) return null;
    const snapshot = parseSnapshot(row.snapshot);
    return snapshot === null ? null : { id: row.id, snapshot, submitted_at: row.submitted_at };
  });
  return rows === null ? fail('bad_response') : done(rows);
}

/**
 * 作出决定（快照随即清空）。本机能判断的不发请求：申请 id 不是 uuid → not_found；seenSubmittedAt 不是数据库的时间写法 →
 * stale；决定 / 原因 / 备注不合格 → invalid_input / reason_required（同 decisionInputRefusal）。
 */
export async function decideRequest(sb: EvidenceReviewSupabase, input: DecideInput): Promise<EvidenceReviewResult<null>> {
  if (!isRecord(input)) return fail('invalid_input');
  const { requestId, decision, reason, note, seenSubmittedAt } = input;
  if (!isUuid(requestId)) return fail('not_found');
  if (!isTimestamp(seenSubmittedAt)) return fail('stale');
  const refused = decisionInputRefusal(decision, reason, note);
  if (refused !== null) return fail(refused);
  const r = await call(sb, 'evidence_review_decide', {
    p_request: requestId,
    p_decision: decision,
    p_reason: reason ?? null,
    p_note: note ?? null,
    p_seen_submitted_at: seenSubmittedAt,
  });
  return r.ok ? done(null) : r;
}

/** 证据审核的审核记录，新的在前；不含读取者自己提交的申请的那些行。 */
export async function fetchEvidenceLog(sb: EvidenceReviewSupabase): Promise<EvidenceReviewResult<EvidenceLogRow[]>> {
  const r = await call(sb, 'evidence_review_log', {});
  if (!r.ok) return r;
  const rows = parseAll(r.data, (row): EvidenceLogRow | null => {
    if (
      !isRecord(row) ||
      !(typeof row.id === 'number' && Number.isSafeInteger(row.id) && row.id > 0) ||
      !isUuid(row.request_id) ||
      !isDecision(row.decision) ||
      !reasonFits(row.decision, row.reason) ||
      !(row.note === null || typeof row.note === 'string') ||
      !(row.reviewer_id === null || isUuid(row.reviewer_id)) ||
      !isTimestamp(row.created_at)
    ) {
      return null;
    }
    return {
      id: row.id,
      request_id: row.request_id,
      decision: row.decision,
      reason: (row.reason as EvidenceReviewReason | null) ?? null,
      note: row.note as string | null,
      reviewer_id: row.reviewer_id as string | null,
      created_at: row.created_at,
    };
  });
  return rows === null ? fail('bad_response') : done(rows);
}

/**
 * 主办方云端（C6）的读写：只是 Supabase 上的薄包装，规则在 ./rules、./summary（纯函数）和
 * supabase/migrations/organizer_0001_teams_and_summaries.sql、organizer_0002_outcome_stats.sql（数据库再检查一遍）。
 * 这是 lib/organizer-cloud/ 里唯一碰 Supabase 的文件（同 lib/outcomes/cloud.ts 的做法）。
 *
 * - 写入一律走数据库函数（rpc），表只能读（RLS：团队成员读团队、成员名单和分享给团队的汇总；本人读自己的汇总）。
 * - 每个函数返回 { ok: true, … } 或 { ok: false, code }：code 是数据库的代码（organizer:<code>，见 ORGANIZER_ERROR_CODES），
 *   'error'（网络、其他数据库错误）或 'bad_response'（返回的数据形状不对，不交给页面）。
 * - 本机能判断的问题不发请求：汇总不合法（saveSummary 先用 summaryProblem 检查，只上传合法的汇总对象本身，不加字段）、
 *   标题或团队名不合法、月份写法不对、邀请码不是 uuid。
 * - 汇总的清单只取元数据（fetchSummaries，不含汇总本身，也不把别人的账号 id 交给页面）；打开时才读一份（fetchSummary）。
 *   标题只有主人读得到（数据库对 title 列没有给客户端读权限，主人用 organizer_my_summary_titles 取）：别人的汇总
 *   title 为 null，页面用评估日期和名单学生数（label）生成一个标签。
 * - 读回来的东西先检查：汇总不合法时 summary 为 null（页面不显示数字，但主人仍可删除）；
 *   结果统计不是 aggregateOutcomeSummaries 的形状时返回 bad_response；时间戳不以 YYYY-MM-DD 开头的行算形状不对。
 * - 不再是主办方的账号（数据库只给自己的、没有分享的汇总）也可以读汇总清单、删除自己的汇总（fetchSummaries、deleteSummary）。
 * 结果统计只按已经结束的自然月提供（数据库决定哪个月可以给；页面可以用 ./rules 的 closedOutcomePeriod 预先判断）。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { OutcomeAggregate } from '../outcomes';
import {
  TEAM_ROLES,
  isOutcomeMonthAggregate,
  isOutcomePeriod,
  organizerErrorCode,
  teamNameProblem,
  titleProblem,
  type OrganizerErrorCode,
  type TeamRole,
} from './rules';
import { isCalendarDate, isOrganizerCloudSummary, summaryProblem, type OrganizerCloudSummary } from './summary';

export type OrganizerClientCode = OrganizerErrorCode | 'error' | 'bad_response';
export type OrganizerFailure = { ok: false; code: OrganizerClientCode };
export type OrganizerResult<T extends object = Record<never, never>> = ({ ok: true } & T) | OrganizerFailure;

export interface OrganizerTeamMember {
  account_id: string;
  role: TeamRole;
  joined_at: string;
}

export interface OrganizerTeam {
  id: string;
  name: string;
  created_at: string;
  /** 调用者自己在这个团队里的角色。 */
  my_role: TeamRole;
  /** 全部成员（所有者在前，其余按加入时间）。 */
  members: OrganizerTeamMember[];
}

/**
 * 汇总清单的一行：只有元数据，不含汇总本身（一个团队里可能分享了几十份、每份几十 KB；打开时才用 fetchSummary 读一份）。
 * 不含任何账号 id：是不是自己的由 mine 表示（读的时候拿 owner_id 和调用者比较，比较完就丢掉）。
 */
export interface OrganizerSummaryListItem {
  id: string;
  /** 分享给的团队；没有分享时为 null。 */
  team_id: string | null;
  /** 主人自己打的标题：只有自己的汇总有（数据库不把别人的标题给出来），别人的为 null。 */
  title: string | null;
  /**
   * 页面生成标签用的固定字段（汇总里的评估日期、名单学生数）。存下来的汇总都通过了数据库的检查，所以平常都有；
   * 万一读不出（只可能是服务端密钥直接写入的不合法汇总）为 null。
   */
  label: { evaluation_date: string | null; students: number | null };
  created_at: string;
  /** 调用者自己的汇总（只有自己的能分享、删除）。 */
  mine: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const isText = (v: unknown): v is string => typeof v === 'string';
/** 数据库的 timestamptz 经 PostgREST 是 ISO 写法，以 YYYY-MM-DD 开头（页面只显示这一段，不需要别的写法的备用文字）。 */
const isTimestamp = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const fail = (code: OrganizerClientCode): OrganizerFailure => ({ ok: false, code });

/** 数据库的错误 → 代码（不认识的为 'error'）。 */
function codeOf(error: { message?: unknown } | null | undefined): OrganizerClientCode {
  const code = organizerErrorCode(error?.message);
  return code === 'unknown' ? 'error' : code;
}

type RpcAnswer = { ok: true; data: unknown } | OrganizerFailure;

async function call(sb: SupabaseClient, fn: string, args?: Record<string, unknown>): Promise<RpcAnswer> {
  try {
    const { data, error } = args === undefined ? await sb.rpc(fn) : await sb.rpc(fn, args);
    if (error) return fail(codeOf(error));
    return { ok: true, data };
  } catch {
    return fail('error');
  }
}

/** 返回 uuid 的函数。 */
async function callForId<K extends string>(sb: SupabaseClient, fn: string, args: Record<string, unknown>, key: K): Promise<OrganizerResult<Record<K, string>>> {
  const r = await call(sb, fn, args);
  if (!r.ok) return r;
  if (!isUuid(r.data)) return fail('bad_response');
  return { ok: true, [key]: r.data } as { ok: true } & Record<K, string>;
}

/** 不返回值的函数。 */
async function callVoid(sb: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<OrganizerResult> {
  const r = await call(sb, fn, args);
  return r.ok ? { ok: true } : r;
}

// ───────────────────────────── 团队 ─────────────────────────────

/**
 * 调用者所在的团队和每个团队的成员（RLS 只给看得到的行）。accountId = 调用者自己（用来标出 my_role）。
 * 任何一行形状不对 → bad_response。
 */
export async function fetchMyTeams(sb: SupabaseClient, accountId: string): Promise<OrganizerResult<{ teams: OrganizerTeam[] }>> {
  let teams: unknown;
  let members: unknown;
  try {
    const t = await sb.from('organizer_teams').select('id, name, created_at').order('created_at', { ascending: true });
    if (t.error) return fail(codeOf(t.error));
    const m = await sb.from('organizer_team_members').select('team_id, account_id, role, joined_at').order('joined_at', { ascending: true });
    if (m.error) return fail(codeOf(m.error));
    teams = t.data ?? [];
    members = m.data ?? [];
  } catch {
    return fail('error');
  }
  if (!Array.isArray(teams) || !Array.isArray(members)) return fail('bad_response');
  const byTeam = new Map<string, OrganizerTeamMember[]>();
  for (const r of members) {
    if (!isRecord(r) || !isUuid(r.team_id) || !isUuid(r.account_id) || !(TEAM_ROLES as readonly unknown[]).includes(r.role) || !isTimestamp(r.joined_at)) {
      return fail('bad_response');
    }
    const list = byTeam.get(r.team_id) ?? [];
    list.push({ account_id: r.account_id, role: r.role as TeamRole, joined_at: r.joined_at });
    byTeam.set(r.team_id, list);
  }
  const out: OrganizerTeam[] = [];
  for (const r of teams) {
    if (!isRecord(r) || !isUuid(r.id) || !isText(r.name) || !isTimestamp(r.created_at)) return fail('bad_response');
    const list = byTeam.get(r.id) ?? [];
    const me = list.find((x) => x.account_id === accountId);
    if (me === undefined) continue; // 不是调用者自己的团队（RLS 下不会出现）
    const ordered = [...list.filter((x) => x.role === 'owner'), ...list.filter((x) => x.role !== 'owner')];
    out.push({ id: r.id, name: r.name, created_at: r.created_at, my_role: me.role, members: ordered });
  }
  return { ok: true, teams: out };
}

/** 建团队（调用者成为所有者）。团队名不合法时不发请求，返回 invalid_input。 */
export async function createTeam(sb: SupabaseClient, name: string): Promise<OrganizerResult<{ teamId: string }>> {
  if (teamNameProblem(name) !== null) return fail('invalid_input');
  return callForId(sb, 'organizer_create_team', { p_name: name }, 'teamId');
}

/** 团队的邀请码（只有所有者能看）。 */
export function teamCode(sb: SupabaseClient, teamId: string): Promise<OrganizerResult<{ code: string }>> {
  return callForId(sb, 'organizer_team_code', { p_team: teamId }, 'code');
}

/** 换一个新的邀请码（旧的立即失效；只有所有者能做）。 */
export function resetTeamCode(sb: SupabaseClient, teamId: string): Promise<OrganizerResult<{ code: string }>> {
  return callForId(sb, 'organizer_reset_team_code', { p_team: teamId }, 'code');
}

/** 用邀请码加入团队。邀请码去首尾空白、转小写；不是 uuid 时不发请求，返回 not_found（与没有这个码相同）。 */
export async function joinTeam(sb: SupabaseClient, code: string): Promise<OrganizerResult<{ teamId: string }>> {
  const normalized = typeof code === 'string' ? code.trim().toLowerCase() : '';
  if (!isUuid(normalized)) return fail('not_found');
  return callForId(sb, 'organizer_join_team', { p_code: normalized }, 'teamId');
}

/** 离开团队（所有者不能离开，要删除团队）。分享给这个团队的自己的汇总随之不再分享。 */
export function leaveTeam(sb: SupabaseClient, teamId: string): Promise<OrganizerResult> {
  return callVoid(sb, 'organizer_leave_team', { p_team: teamId });
}

/** 所有者移除一名成员（这名成员分享给团队的汇总随之不再分享）。 */
export function removeMember(sb: SupabaseClient, teamId: string, accountId: string): Promise<OrganizerResult> {
  return callVoid(sb, 'organizer_remove_member', { p_team: teamId, p_account: accountId });
}

/** 所有者删除团队（成员关系、邀请码一起删除；分享给它的汇总留给各自的主人，不再分享）。 */
export function deleteTeam(sb: SupabaseClient, teamId: string): Promise<OrganizerResult> {
  return callVoid(sb, 'organizer_delete_team', { p_team: teamId });
}

// ───────────────────────────── 汇总 ─────────────────────────────

export interface SaveSummaryInput {
  title: string;
  /** buildCloudSummary 的结果（页面交的是它查过的 JSON 副本，见 app/organizer/cloud/save），原样上传，不加字段。 */
  summary: OrganizerCloudSummary;
  /** 同时分享给的团队；不分享为 null。 */
  teamId: string | null;
}

/**
 * 保存一份汇总。本机先检查标题（invalid_input）和汇总（not_summary / list_too_small），不合法的不发请求；
 * 上传的 p_summary 就是传入的对象本身。
 */
export async function saveSummary(sb: SupabaseClient, input: SaveSummaryInput): Promise<OrganizerResult<{ id: string }>> {
  if (!isRecord(input) || titleProblem(input.title) !== null) return fail('invalid_input');
  const problem = summaryProblem(input.summary);
  if (problem !== null) return fail(problem);
  const teamId = input.teamId ?? null;
  if (teamId !== null && !isUuid(teamId)) return fail('not_member');
  return callForId(sb, 'organizer_save_summary', { p_title: input.title, p_summary: input.summary, p_team: teamId }, 'id');
}

/**
 * 调用者看得到的汇总的清单（自己的，和分享给自己所在团队的），新的在前。只取元数据，不取汇总本身
 * （标签用的评估日期和学生数用 JSON 路径只取这两个值）。自己的标题另外用 organizer_my_summary_titles 取。
 * accountId = 调用者自己（用来标出 mine；别人的账号 id 不交给页面）。任何一行形状不对 → bad_response。
 */
export async function fetchSummaries(sb: SupabaseClient, accountId: string): Promise<OrganizerResult<{ summaries: OrganizerSummaryListItem[] }>> {
  let data: unknown;
  try {
    const r = await sb
      .from('organizer_summaries')
      .select('id, owner_id, team_id, created_at, evaluation_date:summary->>evaluation_date, students:summary->list->students')
      .order('created_at', { ascending: false });
    if (r.error) return fail(codeOf(r.error));
    data = r.data ?? [];
  } catch {
    return fail('error');
  }
  if (!Array.isArray(data)) return fail('bad_response');
  const rows: Record<string, unknown>[] = [];
  for (const r of data) {
    if (!isRecord(r) || !isUuid(r.id) || !isUuid(r.owner_id) || !(r.team_id === null || isUuid(r.team_id)) || !isTimestamp(r.created_at)) {
      return fail('bad_response');
    }
    rows.push(r);
  }
  const titles = new Map<string, string>();
  if (rows.some((r) => r.owner_id === accountId)) {
    const t = await call(sb, 'organizer_my_summary_titles');
    if (!t.ok) return t;
    const list = t.data ?? [];
    if (!Array.isArray(list)) return fail('bad_response');
    for (const row of list) {
      if (!isRecord(row) || !isUuid(row.id) || !isText(row.title)) return fail('bad_response');
      titles.set(row.id, row.title);
    }
  }
  const out: OrganizerSummaryListItem[] = rows.map((r) => {
    const mine = r.owner_id === accountId;
    const students = r.students;
    return {
      id: r.id as string,
      team_id: r.team_id as string | null,
      title: mine ? (titles.get(r.id as string) ?? null) : null,
      label: {
        evaluation_date: isCalendarDate(r.evaluation_date) ? r.evaluation_date : null,
        students: typeof students === 'number' && Number.isSafeInteger(students) && students >= 0 ? students : null,
      },
      created_at: r.created_at as string,
      mine,
    };
  });
  return { ok: true, summaries: out };
}

/**
 * 读一份汇总本身（页面一次只打开一份）。id 不是 uuid 时不发请求；没有这一行（或看不到）→ not_found。
 * 存下来的汇总不合法（isOrganizerCloudSummary）时 summary 为 null：页面说「无法显示」，主人仍可删除。
 */
export async function fetchSummary(sb: SupabaseClient, summaryId: string): Promise<OrganizerResult<{ summary: OrganizerCloudSummary | null }>> {
  if (!isUuid(summaryId)) return fail('not_found');
  let data: unknown;
  try {
    const r = await sb.from('organizer_summaries').select('id, summary').eq('id', summaryId).maybeSingle();
    if (r.error) return fail(codeOf(r.error));
    data = r.data;
  } catch {
    return fail('error');
  }
  if (data === null || data === undefined) return fail('not_found');
  if (!isRecord(data) || data.id !== summaryId) return fail('bad_response');
  return { ok: true, summary: isOrganizerCloudSummary(data.summary) ? data.summary : null };
}

/** 把自己的汇总分享给一个团队（teamId 为 null = 停止分享）。 */
export function shareSummary(sb: SupabaseClient, summaryId: string, teamId: string | null): Promise<OrganizerResult> {
  return callVoid(sb, 'organizer_share_summary', { p_summary: summaryId, p_team: teamId ?? null });
}

/** 删除自己的汇总。 */
export function deleteSummary(sb: SupabaseClient, summaryId: string): Promise<OrganizerResult> {
  return callVoid(sb, 'organizer_delete_summary', { p_summary: summaryId });
}

// ───────────────────────────── 结果统计 ─────────────────────────────

/** 可以查看的月份（已经结束、最近 24 个月里提交不少于 10 份的），新的在前。 */
export async function fetchOutcomeMonths(sb: SupabaseClient): Promise<OrganizerResult<{ periods: string[] }>> {
  const r = await call(sb, 'organizer_outcome_months');
  if (!r.ok) return r;
  const rows = r.data ?? [];
  if (!Array.isArray(rows)) return fail('bad_response');
  const periods: string[] = [];
  for (const row of rows) {
    if (!isRecord(row) || !isOutcomePeriod(row.period)) return fail('bad_response');
    periods.push(row.period);
  }
  return { ok: true, periods };
}

/**
 * 一个已经结束的月份的结果统计（aggregateOutcomeSummaries 的形状；少于 10 份全部压制）。
 * 月份写法不对时不发请求（bad_period）；返回的数据先用 isOutcomeMonthAggregate 检查，不对返回 bad_response。
 */
export async function fetchOutcomeMonth(sb: SupabaseClient, period: string): Promise<OrganizerResult<{ aggregate: OutcomeAggregate }>> {
  if (!isOutcomePeriod(period)) return fail('bad_period');
  const r = await call(sb, 'organizer_outcome_month', { p_period: period });
  if (!r.ok) return r;
  if (!isOutcomeMonthAggregate(r.data, period)) return fail('bad_response');
  return { ok: true, aggregate: r.data };
}

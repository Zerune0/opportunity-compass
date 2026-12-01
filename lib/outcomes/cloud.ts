/**
 * 自愿结果汇总的云端提交（L6 云端部分）。只做读写；规则在 ./index.ts（纯函数）和
 * supabase/migrations/0003_outcome_submissions.sql（数据库再检查：必须有未撤回的同意、匿名汇总的键和计数格式、
 * 只收当前月份、每个账号每月一份；撤回同意时删除提交）。数据库只检查形状，不检查计数是否真实。
 * index.ts 保持纯函数、不引入 Supabase，所以这些函数只从这里导出。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SHARE_OUTCOMES_VERSION } from '../auth/legal';
import type { ConsentRecord } from '../types';
import { hasShareOutcomesConsent, isAnonymizedOutcomeSummary, type AnonymizedOutcomeSummary } from './index';

export type SubmitOutcomeResult = { ok: true } | { ok: false; reason: 'invalid' | 'no_consent' | 'error' };

export interface OutcomeSubmissionInfo {
  /** 提交的月份 `YYYY-MM`。 */
  period: string;
  /** 数据库记录的提交时间（ISO 时间戳）。 */
  submitted_at: string;
}

async function readConsents(sb: SupabaseClient, accountId: string): Promise<ConsentRecord[] | null> {
  try {
    const { data, error } = await sb
      .from('consents')
      .select('document, version, accepted_on, withdrawn_on')
      .eq('account_id', accountId)
      .eq('document', 'share_outcomes');
    if (error) return null;
    return (data ?? []) as ConsentRecord[];
  } catch {
    return null;
  }
}

/**
 * 学生现在是否同意匿名分享结果：有未撤回、且版本是当前 SHARE_OUTCOMES_VERSION 的 share_outcomes 记录。
 * 只有旧版本的同意 = 没同意（界面重新询问）；旧版本下已提交的内容保留，直到学生撤回。
 * 读取失败返回 null（界面显示「暂时无法读取」，不当作没同意）。
 */
export async function fetchShareOutcomesConsent(sb: SupabaseClient, accountId: string): Promise<boolean | null> {
  const consents = await readConsents(sb, accountId);
  return consents === null ? null : hasShareOutcomesConsent(consents, SHARE_OUTCOMES_VERSION);
}

/**
 * 记下「愿意匿名分享结果」的同意（版本 SHARE_OUTCOMES_VERSION）。已经有未撤回的当前版本同意时不再新增（重复调用没有副作用）；
 * 只有旧版本的同意时新增一条当前版本的（旧的不动）。
 * 同意日期由数据库填。成功（或本来就同意）返回 true。
 */
export async function giveShareOutcomesConsent(sb: SupabaseClient, accountId: string): Promise<boolean> {
  const consents = await readConsents(sb, accountId);
  if (consents === null) return false;
  if (hasShareOutcomesConsent(consents, SHARE_OUTCOMES_VERSION)) return true;
  try {
    const { error } = await sb
      .from('consents')
      .insert({ account_id: accountId, document: 'share_outcomes', version: SHARE_OUTCOMES_VERSION });
    return !error;
  } catch {
    return false;
  }
}

/**
 * 撤回匿名分享同意：给所有未撤回的 share_outcomes 记录填撤回日期（数据库改成当天）。
 * 数据库触发器会删除该账号的全部结果提交；这里再删一次作保险。任何一步出错返回 false（界面应提示重试）。
 */
export async function withdrawShareOutcomesConsent(sb: SupabaseClient, accountId: string): Promise<boolean> {
  let ok = true;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await sb
      .from('consents')
      .update({ withdrawn_on: today })
      .eq('account_id', accountId)
      .eq('document', 'share_outcomes')
      .is('withdrawn_on', null);
    if (error) ok = false;
  } catch {
    ok = false;
  }
  try {
    const { error } = await sb.from('outcome_submissions').delete().eq('account_id', accountId);
    if (error) ok = false;
  } catch {
    ok = false;
  }
  return ok;
}

/** 数据库因为没有同意而拒绝时的错误文字（见 0003 的 outcome_submissions_guard）。 */
const NO_CONSENT_MESSAGE = 'no active share_outcomes consent';

/**
 * 提交本月的匿名汇总。summary 必须就是界面预览里显示的那个对象（anonymizeOutcomeSummary 的返回值），
 * 原样上传，不增加任何字段。格式不对（包括 period 为 null）在本机就拒绝，不会发出请求。
 * 同一账号同一月份再次提交 = 覆盖成这一份。数据库发现没有同意时返回 no_consent。
 */
export async function submitOutcomeSummary(
  sb: SupabaseClient,
  accountId: string,
  summary: AnonymizedOutcomeSummary,
): Promise<SubmitOutcomeResult> {
  if (!isAnonymizedOutcomeSummary(summary) || summary.period === null) return { ok: false, reason: 'invalid' };
  try {
    const { error } = await sb
      .from('outcome_submissions')
      .upsert({ account_id: accountId, period: summary.period, summary }, { onConflict: 'account_id,period' });
    if (!error) return { ok: true };
    return { ok: false, reason: String(error.message ?? '').includes(NO_CONSENT_MESSAGE) ? 'no_consent' : 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** 本人已提交的月份和时间（新的在前），给界面显示「已分享 2026-11」。读取失败返回 null。 */
export async function fetchMySubmissions(sb: SupabaseClient, accountId: string): Promise<OutcomeSubmissionInfo[] | null> {
  try {
    const { data, error } = await sb
      .from('outcome_submissions')
      .select('period, submitted_at')
      .eq('account_id', accountId)
      .order('period', { ascending: false });
    if (error) return null;
    return (data ?? []).map((r: { period: string; submitted_at: string }) => ({ period: r.period, submitted_at: r.submitted_at }));
  } catch {
    return null;
  }
}

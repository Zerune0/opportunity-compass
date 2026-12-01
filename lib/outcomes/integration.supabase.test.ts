/**
 * L6 cloud acceptance against a REAL Supabase test project (not run by `npm test` unless switched on):
 * the outcome_submissions table from supabase/migrations/0003 must refuse submissions without consent, keep one row per
 * account and month, reject the malformed summaries tried below even when the client check is bypassed (extra, renamed,
 * missing or nested keys; months other than the current one), hide rows from other accounts, and delete an account's
 * submissions when consent is withdrawn. The database checks the shape only, not whether the counts are true.
 *
 * Uses Supabase anonymous sign-in (switch "Allow anonymous sign-ins" on for the run, off afterwards). Every account the
 * test creates is deleted at the end with delete_my_account(); the run prints their ids.
 *
 * Run:  SUPABASE_INTEGRATION=1 NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... npx vitest run lib/outcomes/integration.supabase.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PRIVACY_VERSION, TERMS_VERSION } from '../auth/legal';
import type { StudentProfile } from '../types';
import {
  fetchMySubmissions,
  fetchShareOutcomesConsent,
  giveShareOutcomesConsent,
  submitOutcomeSummary,
  withdrawShareOutcomesConsent,
} from './cloud';
import { anonymizeOutcomeSummary, summarizeOutcomes, type AnonymizedOutcomeSummary } from './index';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const ON = process.env.SUPABASE_INTEGRATION === '1' && !!URL_ && !!KEY;

function newClient(): SupabaseClient {
  return createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}

const created: { id: string; sb: SupabaseClient }[] = [];

async function anonymousAccount(): Promise<{ id: string; sb: SupabaseClient }> {
  const sb = newClient();
  const { data, error } = await sb.auth.signInAnonymously();
  if (error || !data.session || !data.user) throw new Error(`anonymous sign-in failed: ${error?.message ?? 'no session'} (is "Allow anonymous sign-ins" on?)`);
  const { error: e2 } = await sb.rpc('create_my_account', { p_age_band: '18_plus', p_terms_version: TERMS_VERSION, p_privacy_version: PRIVACY_VERSION });
  if (e2) throw new Error(`create_my_account failed: ${e2.message}`);
  created.push({ id: data.user.id, sb });
  return { id: data.user.id, sb };
}

/** 本月的匿名汇总（用真实时钟，数据库只收当前月份）；applied 的自述计数设为 n，用来区分两次提交。 */
function summaryWith(n: number): AnonymizedOutcomeSummary {
  const today = new Date().toISOString().slice(0, 10);
  const personal = summarizeOutcomes({ profile: { id: 'p1', is_sample: false } as StudentProfile, entries: [], opportunities: [] });
  const s = anonymizeOutcomeSummary(personal, { consent: true, today })!;
  s.stages.applied.self_reported = n;
  return s;
}

async function rows(sb: SupabaseClient, accountId: string) {
  const { data, error } = await sb.from('outcome_submissions').select('period, summary').eq('account_id', accountId);
  if (error) throw new Error(error.message);
  return data ?? [];
}

describe.skipIf(!ON)('L6 outcome submissions against the real Supabase test project', () => {
  let A: { id: string; sb: SupabaseClient };
  let B: { id: string; sb: SupabaseClient };

  beforeAll(async () => {
    A = await anonymousAccount();
    B = await anonymousAccount();
  }, 30_000);

  afterAll(async () => {
    for (const c of created) {
      const { error } = await c.sb.rpc('delete_my_account');
      console.log(`deleted test account ${c.id}${error ? ` — FAILED: ${error.message}` : ''}`);
    }
  }, 30_000);

  it('a. without consent a submission is rejected and nothing is stored', async () => {
    expect(await fetchShareOutcomesConsent(A.sb, A.id)).toBe(false);
    expect(await submitOutcomeSummary(A.sb, A.id, summaryWith(1))).toEqual({ ok: false, reason: 'no_consent' });
    expect(await rows(A.sb, A.id)).toEqual([]);
  }, 30_000);

  it('b. after consent, a submission is stored and visible to its owner', async () => {
    expect(await giveShareOutcomesConsent(A.sb, A.id)).toBe(true);
    expect(await giveShareOutcomesConsent(A.sb, A.id)).toBe(true); // idempotent
    const { data: consents } = await A.sb.from('consents').select('id').eq('account_id', A.id).eq('document', 'share_outcomes');
    expect(consents).toHaveLength(1);
    expect(await fetchShareOutcomesConsent(A.sb, A.id)).toBe(true);
    const s = summaryWith(1);
    expect(await submitOutcomeSummary(A.sb, A.id, s)).toEqual({ ok: true });
    const stored = await rows(A.sb, A.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].period).toBe(s.period);
    expect(stored[0].summary).toEqual(s);
    const mine = await fetchMySubmissions(A.sb, A.id);
    expect(mine?.map((m) => m.period)).toEqual([s.period]);
  }, 30_000);

  it('c. resubmitting in the same month keeps one row with the new content', async () => {
    expect(await submitOutcomeSummary(A.sb, A.id, summaryWith(2))).toEqual({ ok: true });
    const stored = await rows(A.sb, A.id);
    expect(stored).toHaveLength(1);
    expect((stored[0].summary as AnonymizedOutcomeSummary).stages.applied.self_reported).toBe(2);
  }, 30_000);

  it('d. the database rejects malformed summaries and other months even when the client check is bypassed', async () => {
    const s = summaryWith(3);
    const { stages, ...noStages } = s;
    const { research, ...noResearch } = s.categories.self_reported;
    const bad: unknown[] = [
      { ...s, name: 'Alex' }, // extra top-level key
      { ...noStages, stage: stages }, // renamed top-level key
      noStages, // missing top-level key
      { ...s, stages: { ...s.stages, applied: { ...s.stages.applied, note: 'my school' } } }, // extra nested key
      { ...s, stages: { ...s.stages, my_school: { self_reported: 0, simulated: 0 } } }, // extra stage
      { ...s, categories: { ...s.categories, self_reported: { ...noResearch, reserch: research } } }, // renamed category
      { ...s, categories: { ...s.categories, self_reported: noResearch } }, // missing category
      { ...s, stages: { ...s.stages, applied: { self_reported: 10000, simulated: 0 } } }, // count above 9999
      { ...s, stages: 'not an object' }, // not an object (must be a clean rejection, not an internal error)
      'not an object at all',
    ];
    for (const summary of bad) {
      const raw = await A.sb.from('outcome_submissions').upsert({ account_id: A.id, period: s.period, summary }, { onConflict: 'account_id,period' });
      expect(raw.error, JSON.stringify(summary)).not.toBeNull();
      expect(raw.error?.message ?? '').toContain('outcome_submissions:');
    }
    for (const period of ['2999-01', '2000-01']) {
      const raw = await A.sb.from('outcome_submissions').insert({ account_id: A.id, period, summary: { ...s, period } });
      expect(raw.error, period).not.toBeNull();
    }
    const stored = await rows(A.sb, A.id);
    expect(stored).toHaveLength(1);
    expect((stored[0].summary as AnonymizedOutcomeSummary).stages.applied.self_reported).toBe(2);
  }, 30_000);

  it('e. another account cannot read, change or delete the submission', async () => {
    expect(await rows(B.sb, A.id)).toEqual([]);
    const del = await B.sb.from('outcome_submissions').delete().eq('account_id', A.id).select('period');
    expect(del.data ?? []).toEqual([]);
    const upd = await B.sb.from('outcome_submissions').update({ summary: summaryWith(9) }).eq('account_id', A.id).select('period');
    expect(upd.data ?? []).toEqual([]);
    await giveShareOutcomesConsent(B.sb, B.id);
    const forA = await B.sb.from('outcome_submissions').insert({ account_id: A.id, period: summaryWith(9).period, summary: summaryWith(9) });
    expect(forA.error).not.toBeNull();
    const stored = await rows(A.sb, A.id);
    expect(stored).toHaveLength(1);
    expect((stored[0].summary as AnonymizedOutcomeSummary).stages.applied.self_reported).toBe(2);
  }, 30_000);

  it('f. withdrawing consent deletes the submissions; submitting is refused until consent is given again', async () => {
    // Withdraw through the table only (not the client's extra delete) to check the database trigger does the deletion.
    const { error } = await A.sb
      .from('consents')
      .update({ withdrawn_on: new Date().toISOString().slice(0, 10) })
      .eq('account_id', A.id)
      .eq('document', 'share_outcomes')
      .is('withdrawn_on', null);
    expect(error).toBeNull();
    expect(await rows(A.sb, A.id)).toEqual([]);
    expect(await fetchShareOutcomesConsent(A.sb, A.id)).toBe(false);
    expect(await submitOutcomeSummary(A.sb, A.id, summaryWith(4))).toEqual({ ok: false, reason: 'no_consent' });
    expect(await rows(A.sb, A.id)).toEqual([]);

    expect(await giveShareOutcomesConsent(A.sb, A.id)).toBe(true);
    expect(await submitOutcomeSummary(A.sb, A.id, summaryWith(5))).toEqual({ ok: true });
    expect(await rows(A.sb, A.id)).toHaveLength(1);
    expect(await withdrawShareOutcomesConsent(A.sb, A.id)).toBe(true);
    expect(await rows(A.sb, A.id)).toEqual([]);
    expect(await fetchMySubmissions(A.sb, A.id)).toEqual([]);
  }, 30_000);
});

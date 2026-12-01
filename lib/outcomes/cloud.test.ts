import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SHARE_OUTCOMES_VERSION } from '../auth/legal';
import {
  fetchMySubmissions,
  fetchShareOutcomesConsent,
  giveShareOutcomesConsent,
  submitOutcomeSummary,
  withdrawShareOutcomesConsent,
} from './cloud';
import { anonymizeOutcomeSummary, summarizeOutcomes, type AnonymizedOutcomeSummary } from './index';
import type { StudentProfile } from '../types';

function validSummary(today = '2026-11-30'): AnonymizedOutcomeSummary {
  const personal = summarizeOutcomes({ profile: { id: 'p1', is_sample: false } as StudentProfile, entries: [], opportunities: [] });
  return anonymizeOutcomeSummary(personal, { consent: true, today })!;
}

type Call = { table: string; op: string; payload?: unknown; options?: unknown; filters: [string, string, unknown][]; order?: unknown };
type Result = { data?: unknown; error: { message: string; code?: string } | null };

/**
 * 记录每次调用的假 Supabase。respond(call) 决定返回什么（默认成功、没有数据）。
 * throwOn 为 true 时 from() 直接抛错（模拟网络异常）。
 */
function fakeClient(respond: (call: Call) => Result = () => ({ data: [], error: null }), throwOn = false) {
  const calls: Call[] = [];
  function builder(call: Call) {
    const b = {
      eq(col: string, val: unknown) { call.filters.push(['eq', col, val]); return b; },
      is(col: string, val: unknown) { call.filters.push(['is', col, val]); return b; },
      order(col: string, opts: unknown) { call.order = [col, opts]; return b; },
      select() { return b; },
      then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
        try { resolve(respond(call)); } catch (e) { reject?.(e); }
      },
    };
    return b;
  }
  const sb = {
    from(table: string) {
      if (throwOn) throw new Error('network down');
      const start = (op: string, payload?: unknown, options?: unknown) => {
        const call: Call = { table, op, payload, options, filters: [] };
        calls.push(call);
        return builder(call);
      };
      return {
        select: () => start('select'),
        insert: (p: unknown) => start('insert', p),
        update: (p: unknown) => start('update', p),
        upsert: (p: unknown, o: unknown) => start('upsert', p, o),
        delete: () => start('delete'),
      };
    },
  } as unknown as SupabaseClient;
  return { sb, calls };
}

const active = { document: 'share_outcomes', version: SHARE_OUTCOMES_VERSION, accepted_on: '2026-11-30', withdrawn_on: null };
const withdrawn = { ...active, withdrawn_on: '2026-11-30' };

describe('submitOutcomeSummary', () => {
  it('uploads exactly the previewed object (same reference, no extra fields), one row per account and month', async () => {
    const { sb, calls } = fakeClient();
    const summary = validSummary();
    expect(await submitOutcomeSummary(sb, 'acc', summary)).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    const [c] = calls;
    expect(c.table).toBe('outcome_submissions');
    expect(c.op).toBe('upsert');
    expect(c.options).toEqual({ onConflict: 'account_id,period' });
    const payload = c.payload as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['account_id', 'period', 'summary']);
    expect(payload.account_id).toBe('acc');
    expect(payload.period).toBe('2026-11');
    expect(payload.summary).toBe(summary);
    expect(Object.keys(payload.summary as object).sort()).toEqual(['categories', 'period', 'schema_version', 'stages']);
  });

  it('never reaches the client with an invalid summary', async () => {
    const { sb, calls } = fakeClient();
    const withName = { ...validSummary(), name: 'Alex' } as unknown as AnonymizedOutcomeSummary;
    const noPeriod = anonymizeOutcomeSummary(
      summarizeOutcomes({ profile: { id: 'p1' } as StudentProfile, entries: [], opportunities: [] }),
      { consent: true, today: 'not a date' },
    )!;
    expect(noPeriod.period).toBeNull();
    const badCount = validSummary();
    (badCount.stages as Record<string, { self_reported: number; simulated: number }>).applied.self_reported = -1;
    for (const bad of [withName, noPeriod, badCount, null, undefined, {}, 'summary'] as unknown[]) {
      expect(await submitOutcomeSummary(sb, 'acc', bad as AnonymizedOutcomeSummary)).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(calls).toHaveLength(0);
  });

  it('maps the database consent rejection to no_consent and other failures to error', async () => {
    const noConsent = fakeClient(() => ({ error: { message: 'outcome_submissions: no active share_outcomes consent', code: 'P0001' } }));
    expect(await submitOutcomeSummary(noConsent.sb, 'acc', validSummary())).toEqual({ ok: false, reason: 'no_consent' });
    const other = fakeClient(() => ({ error: { message: 'outcome_submissions: summary is not an anonymized outcome summary' } }));
    expect(await submitOutcomeSummary(other.sb, 'acc', validSummary())).toEqual({ ok: false, reason: 'error' });
    const thrown = fakeClient(undefined, true);
    expect(await submitOutcomeSummary(thrown.sb, 'acc', validSummary())).toEqual({ ok: false, reason: 'error' });
  });
});

describe('share-outcomes consent', () => {
  it('fetchShareOutcomesConsent reads only this account and reports an active consent', async () => {
    const yes = fakeClient(() => ({ data: [withdrawn, active], error: null }));
    expect(await fetchShareOutcomesConsent(yes.sb, 'acc')).toBe(true);
    expect(yes.calls[0].table).toBe('consents');
    expect(yes.calls[0].filters).toContainEqual(['eq', 'account_id', 'acc']);
    const no = fakeClient(() => ({ data: [withdrawn], error: null }));
    expect(await fetchShareOutcomesConsent(no.sb, 'acc')).toBe(false);
    const none = fakeClient(() => ({ data: null, error: null }));
    expect(await fetchShareOutcomesConsent(none.sb, 'acc')).toBe(false);
  });

  it('fetchShareOutcomesConsent returns null on error (not "no consent")', async () => {
    expect(await fetchShareOutcomesConsent(fakeClient(() => ({ error: { message: 'boom' } })).sb, 'acc')).toBeNull();
    expect(await fetchShareOutcomesConsent(fakeClient(undefined, true).sb, 'acc')).toBeNull();
  });

  it('giveShareOutcomesConsent inserts the current version once and is idempotent', async () => {
    const fresh = fakeClient(() => ({ data: [withdrawn], error: null }));
    expect(await giveShareOutcomesConsent(fresh.sb, 'acc')).toBe(true);
    const inserts = fresh.calls.filter((c) => c.op === 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe('consents');
    expect(inserts[0].payload).toEqual({ account_id: 'acc', document: 'share_outcomes', version: SHARE_OUTCOMES_VERSION });

    const already = fakeClient(() => ({ data: [active], error: null }));
    expect(await giveShareOutcomesConsent(already.sb, 'acc')).toBe(true);
    expect(already.calls.filter((c) => c.op === 'insert')).toHaveLength(0);
  });

  it('an older-version consent counts as not consented; giving consent adds a current-version row', async () => {
    const old = { ...active, version: '2000-01-01-old' };
    const reader = fakeClient(() => ({ data: [old], error: null }));
    expect(await fetchShareOutcomesConsent(reader.sb, 'acc')).toBe(false);
    const giver = fakeClient(() => ({ data: [old], error: null }));
    expect(await giveShareOutcomesConsent(giver.sb, 'acc')).toBe(true);
    const inserts = giver.calls.filter((c) => c.op === 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0].payload).toEqual({ account_id: 'acc', document: 'share_outcomes', version: SHARE_OUTCOMES_VERSION });
    expect(giver.calls.some((c) => c.op === 'update')).toBe(false);
    const both = fakeClient(() => ({ data: [old, active], error: null }));
    expect(await fetchShareOutcomesConsent(both.sb, 'acc')).toBe(true);
  });

  it('giveShareOutcomesConsent returns false when reading or inserting fails', async () => {
    const readFails = fakeClient(() => ({ error: { message: 'boom' } }));
    expect(await giveShareOutcomesConsent(readFails.sb, 'acc')).toBe(false);
    expect(readFails.calls.filter((c) => c.op === 'insert')).toHaveLength(0);
    const insertFails = fakeClient((c) => (c.op === 'insert' ? { error: { message: 'denied' } } : { data: [], error: null }));
    expect(await giveShareOutcomesConsent(insertFails.sb, 'acc')).toBe(false);
    expect(await giveShareOutcomesConsent(fakeClient(undefined, true).sb, 'acc')).toBe(false);
  });

  it('withdrawShareOutcomesConsent marks active share_outcomes rows withdrawn and deletes the submissions', async () => {
    const { sb, calls } = fakeClient();
    expect(await withdrawShareOutcomesConsent(sb, 'acc')).toBe(true);
    const update = calls.find((c) => c.op === 'update')!;
    expect(update.table).toBe('consents');
    expect(Object.keys(update.payload as object)).toEqual(['withdrawn_on']);
    expect(update.filters).toEqual([
      ['eq', 'account_id', 'acc'],
      ['eq', 'document', 'share_outcomes'],
      ['is', 'withdrawn_on', null],
    ]);
    const del = calls.find((c) => c.op === 'delete')!;
    expect(del.table).toBe('outcome_submissions');
    expect(del.filters).toEqual([['eq', 'account_id', 'acc']]);
  });

  it('withdrawShareOutcomesConsent still deletes when the update fails, and reports false on any error', async () => {
    const updateFails = fakeClient((c) => (c.op === 'update' ? { error: { message: 'boom' } } : { data: [], error: null }));
    expect(await withdrawShareOutcomesConsent(updateFails.sb, 'acc')).toBe(false);
    expect(updateFails.calls.some((c) => c.op === 'delete')).toBe(true);
    const deleteFails = fakeClient((c) => (c.op === 'delete' ? { error: { message: 'boom' } } : { data: [], error: null }));
    expect(await withdrawShareOutcomesConsent(deleteFails.sb, 'acc')).toBe(false);
    expect(await withdrawShareOutcomesConsent(fakeClient(undefined, true).sb, 'acc')).toBe(false);
  });
});

describe('fetchMySubmissions', () => {
  it('returns period and time only, newest first as ordered by the query', async () => {
    const rows = [{ period: '2026-11', submitted_at: '2026-11-30T10:00:00Z', summary: { leaked: true } }];
    const { sb, calls } = fakeClient(() => ({ data: rows, error: null }));
    expect(await fetchMySubmissions(sb, 'acc')).toEqual([{ period: '2026-11', submitted_at: '2026-11-30T10:00:00Z' }]);
    expect(calls[0].filters).toEqual([['eq', 'account_id', 'acc']]);
    expect(calls[0].order).toEqual(['period', { ascending: false }]);
  });
  it('returns null on error', async () => {
    expect(await fetchMySubmissions(fakeClient(() => ({ error: { message: 'boom' } })).sb, 'acc')).toBeNull();
    expect(await fetchMySubmissions(fakeClient(undefined, true).sb, 'acc')).toBeNull();
  });
});

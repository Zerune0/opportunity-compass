/**
 * L2 acceptance against a REAL Supabase test project (not run by `npm test` unless switched on):
 * two "browsers" (separate storage + separate clients) signed in to the same account sync through the real database,
 * including edits made while one browser was offline, a conflict, a deletion, a stale concurrent write, and a second
 * account that must not be able to read or change the first one's rows (row-level security).
 *
 * Uses Supabase anonymous sign-in, so no email or password is involved. The project must have
 * "Allow anonymous sign-ins" switched on for the run (switch it off again afterwards). Every account the test creates
 * is deleted at the end with delete_my_account(); the run prints their ids so the deletion can be checked in SQL.
 *
 * Run:  SUPABASE_INTEGRATION=1 NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... npx vitest run lib/sync/integration.supabase.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PRIVACY_VERSION, TERMS_VERSION } from '../auth/legal';
import { readJSON, removeKey, writeJSON } from '../store';
import { bindAccount, fetchRemote, resolveConflict, syncAll, upload } from './client';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const ON = process.env.SUPABASE_INTEGRATION === '1' && !!URL_ && !!KEY;

/** A minimal in-memory localStorage: one per "browser". */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
}

type Device = { name: string; storage: MemoryStorage; sb: SupabaseClient };
const g = globalThis as unknown as { window?: { localStorage: Storage } };
const tick = () => new Promise((r) => setTimeout(r, 15)); // keeps local change times strictly after the last sync time

/** Runs `fn` with this device's storage as window.localStorage (lib/store.ts reads it through window). */
async function on<T>(d: Device, fn: () => T | Promise<T>): Promise<T> {
  g.window = { localStorage: d.storage };
  await tick();
  try {
    return await fn();
  } finally {
    await tick();
  }
}

function newClient(): SupabaseClient {
  return createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}

const created: { id: string; sb: SupabaseClient }[] = [];

async function anonymousAccount(): Promise<{ id: string; sb: SupabaseClient; access: string; refresh: string }> {
  const sb = newClient();
  const { data, error } = await sb.auth.signInAnonymously();
  if (error || !data.session || !data.user) throw new Error(`anonymous sign-in failed: ${error?.message ?? 'no session'} (is "Allow anonymous sign-ins" on?)`);
  const { error: e2 } = await sb.rpc('create_my_account', { p_age_band: '18_plus', p_terms_version: TERMS_VERSION, p_privacy_version: PRIVACY_VERSION });
  if (e2) throw new Error(`create_my_account failed: ${e2.message}`);
  created.push({ id: data.user.id, sb });
  return { id: data.user.id, sb, access: data.session.access_token, refresh: data.session.refresh_token };
}

describe.skipIf(!ON)('L2 sync against the real Supabase test project', () => {
  let account = '';
  let A: Device;
  let B: Device;

  beforeAll(async () => {
    const acc = await anonymousAccount();
    account = acc.id;
    A = { name: 'A', storage: new MemoryStorage(), sb: acc.sb };
    // Browser B: the same account signed in on a second device (same session tokens, its own client and storage).
    const sbB = newClient();
    const { error } = await sbB.auth.setSession({ access_token: acc.access, refresh_token: acc.refresh });
    if (error) throw new Error(`second device sign-in failed: ${error.message}`);
    B = { name: 'B', storage: new MemoryStorage(), sb: sbB };
  }, 30_000);

  afterAll(async () => {
    for (const c of created) {
      const { error } = await c.sb.rpc('delete_my_account');
      console.log(`deleted test account ${c.id}${error ? ` — FAILED: ${error.message}` : ''}`);
    }
    delete g.window;
  }, 30_000);

  it('1. data entered in browser A appears in browser B after both sync', async () => {
    await on(A, () => {
      writeJSON('journal', [{ id: 'j1', note: 'started the essay' }]);
      writeJSON('saved_opportunity_ids', ['mlh-open-source-week-2026']);
      bindAccount(account, 'merge');
    });
    const a = await on(A, () => syncAll(A.sb, account, false));
    expect(a.conflicts).toEqual([]);
    await on(B, () => bindAccount(account, 'replace'));
    await on(B, () => syncAll(B.sb, account, false));
    expect(await on(B, () => readJSON('journal', null))).toEqual([{ id: 'j1', note: 'started the essay' }]);
    expect(await on(B, () => readJSON('saved_opportunity_ids', null))).toEqual(['mlh-open-source-week-2026']);
  }, 30_000);

  it('2. edits made while a browser was offline are kept and reach the other browser', async () => {
    // B is "offline": edits locally, does not sync yet. Meanwhile A edits a different key and syncs.
    await on(B, () => writeJSON('journal', [{ id: 'j1', note: 'started the essay' }, { id: 'j2', note: 'asked a teacher' }]));
    await on(A, () => writeJSON('materials', [{ id: 'm1', title: 'Resume draft' }]));
    await on(A, () => syncAll(A.sb, account, false));
    // B comes back online.
    const b = await on(B, () => syncAll(B.sb, account, false));
    expect(b.conflicts).toEqual([]);
    expect(await on(B, () => readJSON('materials', null))).toEqual([{ id: 'm1', title: 'Resume draft' }]);
    await on(A, () => syncAll(A.sb, account, false));
    expect(await on(A, () => readJSON('journal', null))).toEqual([{ id: 'j1', note: 'started the essay' }, { id: 'j2', note: 'asked a teacher' }]);
  }, 30_000);

  it('3. both browsers change the same item: a conflict is reported, nothing is overwritten silently', async () => {
    await on(A, () => writeJSON('journal', [{ id: 'j1', note: 'A version' }]));
    await on(B, () => writeJSON('journal', [{ id: 'j1', note: 'B version' }]));
    await on(A, () => syncAll(A.sb, account, false));
    const b = await on(B, () => syncAll(B.sb, account, false));
    expect(b.conflicts.map((c) => c.key)).toEqual(['journal']);
    expect(await on(B, () => readJSON('journal', null))).toEqual([{ id: 'j1', note: 'B version' }]); // B's copy untouched
    // The student keeps B's copy; A then receives it.
    const shown = b.conflicts[0].revision;
    expect(await on(B, () => resolveConflict(B.sb, account, 'journal', 'device', false, shown))).toBe(true);
    await on(A, () => syncAll(A.sb, account, false));
    expect(await on(A, () => readJSON('journal', null))).toEqual([{ id: 'j1', note: 'B version' }]);
  }, 30_000);

  it('4. a deletion in one browser is synced to the other', async () => {
    await on(A, () => removeKey('saved_opportunity_ids'));
    await on(A, () => syncAll(A.sb, account, false));
    expect((await fetchRemote(A.sb, account)).saved_opportunity_ids).toBeUndefined();
    await on(B, () => syncAll(B.sb, account, false));
    expect(await on(B, () => readJSON('saved_opportunity_ids', null))).toBeNull();
  }, 30_000);

  it('5. a write based on an old revision is refused by the database (two devices at once)', async () => {
    const before = (await fetchRemote(A.sb, account)).materials!.revision;
    expect((await upload(A.sb, account, 'materials', [{ id: 'm1', title: 'Resume v2' }], before)).ok).toBe(true);
    // B still holds the old revision.
    expect((await upload(B.sb, account, 'materials', [{ id: 'm1', title: 'Resume B' }], before)).ok).toBe(false);
    expect((await fetchRemote(A.sb, account)).materials!.data).toEqual([{ id: 'm1', title: 'Resume v2' }]);
  }, 30_000);

  it('6. sensitive profile fields and route plans stay in the browser without the sensitive-details consent', async () => {
    await on(A, () => {
      writeJSON('profile', { id: 'p1', is_sample: false, display_name: 'Test', evidence: [], birth_date: '2010-05-01', statuses: ['low_income'], transport: { level: 'limited', note: 'bus only' } });
      writeJSON('plan_snapshots', [{ id: 's1' }]);
    });
    const r = await on(A, () => syncAll(A.sb, account, false));
    expect(r.decisions.find((d) => d.key === 'plan_snapshots')?.action).toBe('skip');
    const remote = await fetchRemote(A.sb, account);
    const cloudProfile = remote.profile!.data as Record<string, unknown>;
    expect(cloudProfile).not.toHaveProperty('birth_date');
    expect(cloudProfile).not.toHaveProperty('statuses');
    expect((cloudProfile.transport as Record<string, unknown>).note).toBeUndefined();
    expect(remote.plan_snapshots).toBeUndefined();
  }, 30_000);

  it('7. another account cannot read or change these rows (row-level security)', async () => {
    const other = await anonymousAccount();
    const read = await other.sb.from('student_store').select('key').eq('account_id', account);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);
    const accounts = await other.sb.from('accounts').select('id');
    expect(accounts.data?.map((r) => r.id)).toEqual([other.id]);
    const upd = await other.sb.from('student_store').update({ data: ['hacked'] }).eq('account_id', account).select('key');
    expect(upd.data ?? []).toEqual([]);
    const ins = await other.sb.from('student_store').insert({ account_id: account, key: 'journal', data: ['x'] });
    expect(ins.error).not.toBeNull();
    // The real owner still sees the untouched data.
    expect((await fetchRemote(A.sb, account)).journal!.data).toEqual([{ id: 'j1', note: 'B version' }]);
  }, 30_000);
});

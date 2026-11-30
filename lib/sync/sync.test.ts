import { describe, expect, it } from 'vitest';
import {
  SENSITIVE_SYNC_KEYS,
  SYNC_KEYS,
  decideKey,
  isEmptyData,
  planSync,
  sameData,
  uploadSummary,
  type KeyState,
  type LocalSide,
  type SyncKey,
} from './plan';
import { mergeDownloadedProfile, profileForUpload } from './sensitive';
import { ageBandFrom, minimumAge } from '../auth/age';
import type { StudentProfile } from '../types';

const T0 = '2026-11-30T10:00:00.000Z';
const T1 = '2026-11-30T11:00:00.000Z';
const T2 = '2026-11-30T12:00:00.000Z';
const local = (data: unknown, updated_at: string | null = null): LocalSide => ({ data, updated_at });
const remote = (data: unknown, revision: number) => ({ data, revision });
const NEVER: KeyState = { synced_at: null, seen_revision: null };
const synced = (at: string, rev: number | null): KeyState => ({ synced_at: at, seen_revision: rev });

describe('decideKey: first sync of this device with this account', () => {
  it('nothing anywhere → none', () => {
    expect(decideKey(local(null), undefined, NEVER)).toBe('none');
    expect(decideKey(local([]), remote({}, 3), NEVER)).toBe('none');
  });
  it('only one side has data → take that side', () => {
    expect(decideKey(local([1], T1), undefined, NEVER)).toBe('upload');
    expect(decideKey(local(null), remote([1], 3), NEVER)).toBe('download');
  });
  it('both have different data → conflict (never overwrite either side)', () => {
    expect(decideKey(local([1], T0), remote([2], 3), NEVER)).toBe('conflict');
  });
  it('same content → none', () => {
    expect(decideKey(local({ a: 1, b: 2 }, T1), remote({ b: 2, a: 1 }, 3), NEVER)).toBe('none');
  });
});

describe('decideKey: after a sync (review findings 1 and 2)', () => {
  it('only this device changed → upload; only the account changed (new revision) → download', () => {
    expect(decideKey(local([1, 2], T2), remote([1], 5), synced(T1, 5))).toBe('upload');
    expect(decideKey(local([1], T0), remote([1, 2], 6), synced(T1, 5))).toBe('download');
  });
  it('both changed and differ → conflict', () => {
    expect(decideKey(local([1, 2], T2), remote([1, 3], 6), synced(T1, 5))).toBe('conflict');
  });
  it('a deletion on this device is uploaded, not undone by the next sync', () => {
    expect(decideKey(local(null, T2), remote([1], 5), synced(T1, 5))).toBe('upload');
    expect(decideKey(local([], T2), remote([1], 5), synced(T1, 5))).toBe('upload');
  });
  it('a deletion on another device removes this copy when this device did not change it', () => {
    expect(decideKey(local([1], T0), undefined, synced(T1, 5))).toBe('download');
  });
  it('deleted here and changed elsewhere → conflict', () => {
    expect(decideKey(local(null, T2), remote([1, 2], 6), synced(T1, 5))).toBe('conflict');
  });
  it('device clocks do not matter: an edit on another device is detected by revision even with an older timestamp', () => {
    // Device A edited offline at 10:00 and uploaded at 10:10 (revision 7). This device synced at 10:05 (saw revision 6)
    // and edited at 10:07: both changed, so it is a conflict, not a silent overwrite of A's edit.
    expect(decideKey(local(['B'], '2026-11-30T10:07:00.000Z'), remote(['A'], 7), synced('2026-11-30T10:05:00.000Z', 6))).toBe('conflict');
  });
  it('an unknown local change time counts as changed (no guessing)', () => {
    expect(decideKey(local([1, 2], null), remote([1], 5), synced(T1, 5))).toBe('upload');
  });
  it('neither side looks changed but content differs → conflict', () => {
    expect(decideKey(local([1], T0), remote([2], 5), synced(T1, 5))).toBe('conflict');
  });
});

describe('planSync and uploadSummary', () => {
  const all = Object.fromEntries(SYNC_KEYS.map((k) => [k, local(null)])) as Record<SyncKey, LocalSide>;
  all.journal = local([{ id: 'a' }, { id: 'b' }], T1);
  all.profile = local({ id: 'p' }, T1);
  all.plan_snapshots = local([{ id: 's' }], T1);
  it('decides every key; plan snapshots are skipped without the sensitive-data consent (review finding 8)', () => {
    const plan = planSync(all, {}, {}, false);
    expect(plan.map((d) => d.key)).toEqual([...SYNC_KEYS]);
    expect(plan.find((d) => d.key === 'journal')!.action).toBe('upload');
    expect(plan.find((d) => d.key === 'plan_snapshots')!.action).toBe('skip');
    expect(planSync(all, {}, {}, true).find((d) => d.key === 'plan_snapshots')!.action).toBe('upload');
    expect(SENSITIVE_SYNC_KEYS).toContain('plan_snapshots');
  });
  it('lists only keys that would be copied, with counts', () => {
    expect(uploadSummary(all, false)).toEqual([{ key: 'profile', count: 1 }, { key: 'journal', count: 2 }]);
    expect(uploadSummary(all, true)).toContainEqual({ key: 'plan_snapshots', count: 1 });
  });
  it('does not sync simulated grants or Connect demo data', () => {
    expect(SYNC_KEYS as readonly string[]).not.toContain('grants');
    expect(SYNC_KEYS as readonly string[]).not.toContain('user_posted_opportunities');
    expect(SYNC_KEYS as readonly string[]).not.toContain('invitations');
  });
  it('helpers', () => {
    expect(isEmptyData(0)).toBe(false);
    expect(sameData([1, { a: undefined }], [1, {}])).toBe(true);
  });
});

describe('sensitive profile fields', () => {
  const profile = {
    id: 'p1', is_sample: false, display_name: 'Me', evidence: [],
    birth_date: '2010-05-01', statuses: ['low_income'],
    transport: { level: 'limited', max_one_way_minutes: 30, note: 'bus only on weekdays' },
  } as unknown as StudentProfile;

  it('strips birth date, statuses and the transport note without consent, and keeps everything with consent', () => {
    const up = profileForUpload(profile, false) as unknown as Record<string, unknown>;
    expect(up).not.toHaveProperty('birth_date');
    expect(up).not.toHaveProperty('statuses');
    expect((up.transport as Record<string, unknown>).note).toBeUndefined();
    expect((up.transport as Record<string, unknown>).level).toBe('limited');
    expect(profileForUpload(profile, true)).toBe(profile);
    expect(profile.birth_date).toBe('2010-05-01');
  });

  it('a download keeps the local sensitive fields of the same profile', () => {
    const fromCloud = { ...(profileForUpload(profile, false) as object), display_name: 'Me (edited)' } as StudentProfile;
    const merged = mergeDownloadedProfile(fromCloud, profile) as unknown as Record<string, unknown>;
    expect(merged.display_name).toBe('Me (edited)');
    expect(merged.birth_date).toBe('2010-05-01');
    expect(merged.statuses).toEqual(['low_income']);
    expect((merged.transport as Record<string, unknown>).note).toBe('bus only on weekdays');
  });

  it('does not copy sensitive fields into a different profile', () => {
    const other = { ...(profileForUpload(profile, false) as object), id: 'p2' } as StudentProfile;
    expect(mergeDownloadedProfile(other, profile)).not.toHaveProperty('birth_date');
  });
});

describe('age band at sign-up', () => {
  it('counts the birth month as not yet passed (never rounds a 12-year-old up)', () => {
    expect(minimumAge(2013, 11, '2026-11-30')).toBe(12);
    expect(minimumAge(2013, 10, '2026-11-30')).toBe(13);
    expect(ageBandFrom(2013, 11, '2026-11-30')).toBe('under_13');
    expect(ageBandFrom(2013, 10, '2026-11-30')).toBe('13_17');
    expect(ageBandFrom(2008, 10, '2026-11-30')).toBe('18_plus');
    expect(ageBandFrom(2008, 11, '2026-11-30')).toBe('13_17');
  });
  it('rejects impossible input', () => {
    expect(ageBandFrom(2030, 1, '2026-11-30')).toBeNull();
    expect(ageBandFrom(2010, 13, '2026-11-30')).toBeNull();
    expect(ageBandFrom(1800, 1, '2026-11-30')).toBeNull();
    expect(minimumAge(2010, 1, 'not a date')).toBeNull();
  });
});

describe('store and sync agree on the synced keys', () => {
  it('TRACKED_SYNC_KEYS in lib/store.ts equals SYNC_KEYS', async () => {
    const { TRACKED_SYNC_KEYS } = await import('../store');
    expect([...TRACKED_SYNC_KEYS].sort()).toEqual([...SYNC_KEYS].sort());
  });
});

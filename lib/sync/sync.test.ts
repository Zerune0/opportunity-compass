import { describe, expect, it } from 'vitest';
import { SYNC_KEYS, decideKey, isEmptyData, planSync, sameData, uploadSummary, type SyncKey, type SyncSide } from './plan';
import { mergeDownloadedProfile, profileForUpload } from './sensitive';
import { ageBandFrom, minimumAge } from '../auth/age';
import type { StudentProfile } from '../types';

const T0 = '2026-11-30T10:00:00.000Z';
const T1 = '2026-11-30T11:00:00.000Z';
const T2 = '2026-11-30T12:00:00.000Z';
const side = (data: unknown, updated_at: string | null): SyncSide => ({ data, updated_at });

describe('decideKey', () => {
  it('nothing anywhere → none', () => {
    expect(decideKey(side(null, null), undefined, null)).toBe('none');
    expect(decideKey(side([], T1), side({}, T1), T0)).toBe('none');
  });
  it('only one side has data → take that side', () => {
    expect(decideKey(side([1], T1), undefined, null)).toBe('upload');
    expect(decideKey(side(null, null), side([1], T1), null)).toBe('download');
  });
  it('same content → none, even on first sync', () => {
    expect(decideKey(side({ a: 1, b: 2 }, T1), side({ b: 2, a: 1 }, T2), null)).toBe('none');
  });
  it('only this device changed since the last sync → upload; only the cloud → download', () => {
    expect(decideKey(side([1, 2], T2), side([1], T0), T1)).toBe('upload');
    expect(decideKey(side([1], T0), side([1, 2], T2), T1)).toBe('download');
  });
  it('both changed and differ → conflict, never an automatic overwrite', () => {
    expect(decideKey(side([1, 2], T2), side([1, 3], T2), T1)).toBe('conflict');
  });
  it('first login with different data on both sides → conflict', () => {
    expect(decideKey(side([1], T0), side([2], T0), null)).toBe('conflict');
  });
  it('an unknown change time counts as changed (no guessing)', () => {
    expect(decideKey(side([1, 2], null), side([1], T0), T1)).toBe('upload');
    expect(decideKey(side([1, 2], null), side([1, 3], T2), T1)).toBe('conflict');
  });
});

describe('planSync and uploadSummary', () => {
  const local = Object.fromEntries(SYNC_KEYS.map((k) => [k, side(null, null)])) as Record<SyncKey, SyncSide>;
  local.journal = side([{ id: 'a' }, { id: 'b' }], T1);
  local.profile = side({ id: 'p' }, T1);
  it('decides every sync key', () => {
    const plan = planSync(local, {}, {});
    expect(plan.map((d) => d.key)).toEqual([...SYNC_KEYS]);
    expect(plan.find((d) => d.key === 'journal')!.action).toBe('upload');
    expect(plan.find((d) => d.key === 'materials')!.action).toBe('none');
  });
  it('lists only keys with data, with counts', () => {
    expect(uploadSummary(local)).toEqual([{ key: 'profile', count: 1 }, { key: 'journal', count: 2 }]);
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
    const remote = { ...(profileForUpload(profile, false) as object), display_name: 'Me (edited)' } as StudentProfile;
    const merged = mergeDownloadedProfile(remote, profile) as unknown as Record<string, unknown>;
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

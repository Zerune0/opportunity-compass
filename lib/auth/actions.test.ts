import { describe, expect, it } from 'vitest';
import { accountActions } from './actions';

describe('accountActions', () => {
  it('allows everything once the current terms are agreed to', () => {
    expect(accountActions(true)).toEqual({
      sync: true, turnOnSensitiveSync: true, turnOffSensitiveSync: true, signOut: true, exportData: true, deleteAccount: true,
    });
  });
  it('without agreement to the current terms: no syncing, but the student can still leave and delete everything', () => {
    const a = accountActions(false);
    expect(a.sync).toBe(false);
    expect(a.turnOnSensitiveSync).toBe(false);
    expect(a.turnOffSensitiveSync).toBe(true);
    expect(a.signOut).toBe(true);
    expect(a.exportData).toBe(true);
    expect(a.deleteAccount).toBe(true);
  });
  it('only a real true counts as agreement', () => {
    expect(accountActions('yes' as unknown as boolean).sync).toBe(false);
  });
});

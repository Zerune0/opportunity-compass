import { describe, expect, it } from 'vitest';
import { canTurnOnSensitiveSync, isMinorBand } from './minors';
import type { AgeBand } from '../types';

describe('isMinorBand', () => {
  it('treats only 18_plus as an adult', () => {
    expect(isMinorBand('18_plus')).toBe(false);
    expect(isMinorBand('13_17')).toBe(true);
    expect(isMinorBand('under_13')).toBe(true);
  });
  it('fails strict on missing or unknown values', () => {
    expect(isMinorBand(null)).toBe(true);
    expect(isMinorBand(undefined)).toBe(true);
    expect(isMinorBand('adult' as unknown as AgeBand)).toBe(true);
  });
});

describe('canTurnOnSensitiveSync', () => {
  it('lets adults turn it on without a confirmation', () => {
    expect(canTurnOnSensitiveSync('18_plus', false)).toBe(true);
  });
  it('asks 13–17 accounts to confirm they talked with a trusted adult first', () => {
    expect(canTurnOnSensitiveSync('13_17', false)).toBe(false);
    expect(canTurnOnSensitiveSync('13_17', true)).toBe(true);
  });
  it('fails strict when the age band is unknown', () => {
    expect(canTurnOnSensitiveSync(null, false)).toBe(false);
    expect(canTurnOnSensitiveSync(undefined, true)).toBe(true);
  });
  it('only accepts a real true as the confirmation', () => {
    expect(canTurnOnSensitiveSync('13_17', 'yes' as unknown as boolean)).toBe(false);
  });
});

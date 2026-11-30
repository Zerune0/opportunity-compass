/** 上线版契约 L1：演示模式开关（lib/data.ts）。 */
import { describe, expect, it } from 'vitest';
import { catalogOpportunities, filterCatalogForMode, findCatalogOpportunity, isDemoMode, loadCatalog } from './data';

const SAMPLE_ID = 'sample-climate-code-club-2027';

describe('isDemoMode', () => {
  it('is on unless the variable says 0 or false, so the current site and tests are unchanged', () => {
    expect(isDemoMode(undefined)).toBe(true);
    expect(isDemoMode('')).toBe(true);
    expect(isDemoMode('1')).toBe(true);
    expect(isDemoMode('true')).toBe(true);
    expect(isDemoMode('0')).toBe(false);
    expect(isDemoMode('false')).toBe(false);
    expect(isDemoMode(' FALSE ')).toBe(false);
  });
});

describe('catalog in demo and production mode', () => {
  const all = loadCatalog().opportunities;

  it('the catalog holds at least one sample record and the real listings', () => {
    expect(all.some((o) => o.id === SAMPLE_ID && o.is_sample === true)).toBe(true);
    expect(all.some((o) => o.is_sample !== true)).toBe(true);
  });

  it('production mode shows no sample opportunity anywhere', () => {
    const prod = catalogOpportunities({ demo: false });
    expect(prod.some((o) => o.is_sample === true)).toBe(false);
    expect(prod.length).toBe(all.filter((o) => o.is_sample !== true).length);
    expect(findCatalogOpportunity(SAMPLE_ID, { demo: false })).toBeNull();
  });

  it('demo mode keeps the sample opportunity and every real listing', () => {
    const demo = catalogOpportunities({ demo: true });
    expect(demo.length).toBe(all.length);
    expect(findCatalogOpportunity(SAMPLE_ID, { demo: true })?.id).toBe(SAMPLE_ID);
  });

  it('real listings are found in both modes', () => {
    const real = all.find((o) => o.is_sample !== true)!;
    expect(findCatalogOpportunity(real.id, { demo: false })?.id).toBe(real.id);
    expect(findCatalogOpportunity(real.id, { demo: true })?.id).toBe(real.id);
  });

  it('filterCatalogForMode does not change its input', () => {
    const copy = [...all];
    filterCatalogForMode(all, false);
    expect(all).toEqual(copy);
  });
});

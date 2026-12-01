import { describe, expect, it } from 'vitest';
import { catalogOpportunities } from './data';
import { checkEligibility } from './eligibility';
import { findAlternatives } from './match';
import { analyzeReachability } from './reachability';
import type { StudentProfile } from './types';

const student: StudentProfile = {
  id: 'sample-online-catalog-review', is_sample: true, display_name: 'Sample undergraduate',
  grade: 13, age: 18, citizenships: ['US'], statuses: ['undergraduate'],
  region: { country: 'US', state: 'CA' }, hours_per_week_available: 10, budget_usd: 0,
  devices: ['laptop', 'home_internet'], transport: { level: 'none' }, evidence: [],
};
const catalog = catalogOpportunities();
const opportunity = (id: string) => {
  const found = catalog.find(item => item.id === id);
  if (!found) throw new Error('Missing catalog opportunity: ' + id);
  return found;
};

describe('human-reviewed online catalog batch', () => {
  it('offers Stall Catchers as a real remote option for a transport-blocked HackRare student', () => {
    const suggestions = findAlternatives(student, opportunity('hackrare-2027'), catalog, { today: '2026-12-01' });
    expect(suggestions).toContainEqual(expect.objectContaining({
      kind: 'remote_option', opportunity_id: 'stall-catchers', eligibility_overall: 'unknown',
      shared_fields: expect.arrayContaining(['biomedical_research', 'life_sciences']),
    }));
  });

  it('offers both online ecology workflows for a transport-blocked Hollings student', () => {
    const target = catalog.find(item => item.id.includes('hollings'))!;
    expect(target).toBeDefined();
    const suggestions = findAlternatives(student, target, catalog, { today: '2026-12-01' });
    for (const id of ['inaturalist-identify', 'snapshot-wisconsin-online']) {
      expect(suggestions).toContainEqual(expect.objectContaining({ kind: 'remote_option', opportunity_id: id }));
    }
  });

  it('keeps participation reachability unknown despite visible task controls', () => {
    for (const id of ['stall-catchers', 'inaturalist-identify', 'snapshot-wisconsin-online', 'smithsonian-transcription-center', 'library-of-congress-by-the-people', 'galaxy-zoo']) {
      const result = analyzeReachability(student, opportunity(id), [], { today: '2026-12-01' });
      expect(result.reachable).toBeNull();
      expect(result.missing_info).toContain('opportunity.time_commitment.hours_per_week');
    }
  });

  it('does not exclude an under-13 iNaturalist user when guardian permission could apply', () => {
    const result = checkEligibility({ ...student, age: 12, grade: 7 }, opportunity('inaturalist-identify'), { today: '2026-12-01' });
    expect(result.overall).toBe('unknown');
    expect(result.items.some(item => item.status === 'not_satisfied')).toBe(false);
  });

  it('does not turn optional account ages into anonymous participation exclusions', () => {
    for (const id of ['smithsonian-transcription-center', 'library-of-congress-by-the-people', 'galaxy-zoo']) {
      const result = checkEligibility({ ...student, age: 12, grade: 7 }, opportunity(id), { today: '2026-12-01' });
      expect(result.overall).not.toBe('not_eligible');
      expect(result.items.some(item => item.requirement_type === 'age')).toBe(false);
    }
  });
});

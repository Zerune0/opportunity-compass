import { describe, expect, it } from 'vitest';
import { catalogOpportunities, sampleProfiles } from '@/lib/data';
import { translateEngineText } from '@/messages/engine';
import { alreadyCoveredReason, classifyEvidenceLink, planRoutes } from '@/lib/path';
import type { Opportunity, StudentProfile } from '@/lib/types';

const today = '2026-11-20';
const catalog = catalogOpportunities();
const club = catalog.find((o) => o.id === 'sample-climate-code-club-2027')!;
const maya = sampleProfiles().find((p) => p.id === 'sample-maya')!;
const linked = (opp: Opportunity, prepId: string): StudentProfile => ({
  ...maya,
  evidence: maya.evidence.map((item) => ({ ...item, prep_item_ids: [`${opp.id}:${prepId}`] })),
});
const classify = (opp: Opportunity, prepId: string, withBefore = true) =>
  classifyEvidenceLink(withBefore ? planRoutes(maya, opp, { today, catalog }) : null, planRoutes(linked(opp, prepId), opp, { today, catalog }), prepId);

describe('classifyEvidenceLink (Maya × Climate Code Club)', () => {
  it('already_covered: her course already covered the Python step before the link', () => {
    expect(classify(club, 'prep-python-basics')).toBe('already_covered');
  });
  it('now_covered: the link is what covers the statement step (and without a before plan)', () => {
    expect(classify(club, 'prep-statement')).toBe('now_covered');
    expect(classify(club, 'prep-python-basics', false)).toBe('now_covered');
  });
  it('not_in_routes: a preparation id that clashes with the fixed submit step is in no route', () => {
    const clash = { ...club, preparation: club.preparation.map((p) => (p.id === 'prep-statement' ? { ...p, id: 'submit-application' } : p)) } as Opportunity;
    expect(classify(clash, 'submit-application')).toBe('not_in_routes');
  });
  it('blocked: no routes when a hard requirement is not met', () => {
    const blocked = { ...club, requirements: [...club.requirements, { id: 'req-g12', label: 'Grade 12 only', hard: true, type: 'grade', min: 12, max: 12, source_text: 'Sample record: grade 12 only.' }] } as Opportunity;
    expect(classify(blocked, 'prep-statement')).toBe('blocked');
  });
  it('still_listed: linked evidence that the planner does not count (a step listed but not skipped)', () => {
    const after = planRoutes(maya, club, { today, catalog });
    expect(classifyEvidenceLink(after, after, 'prep-statement')).toBe('still_listed');
  });
});

describe('alreadyCoveredReason', () => {
  it('is the skip_reason planRoutes writes, and the engine template still translates it', () => {
    const plan = planRoutes(maya, club, { today, catalog });
    if (plan.status !== 'routes') throw new Error('expected routes');
    const step = plan.routes[0].steps.find((s) => s.prep_item_id === 'prep-python-basics')!;
    expect(step.skip_reason).toBe(alreadyCoveredReason(maya.evidence));
    expect(alreadyCoveredReason([{ title: 'A' }, { title: 'B' }])).toBe('Already covered by "A", "B"');
    expect(translateEngineText('zh', alreadyCoveredReason([{ title: 'A' }]))).toBe('已有证据覆盖："A"');
  });
});

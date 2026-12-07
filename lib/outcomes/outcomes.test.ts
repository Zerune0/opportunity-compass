import { describe, expect, it } from 'vitest';
import {
  OUTCOME_AGGREGATE_DISCLAIMER,
  OUTCOME_CELL_CAP,
  OUTCOME_MIN_GROUP_SIZE,
  OUTCOME_PERSONAL_DISCLAIMER,
  OUTCOME_STAGE_BASIS,
  OUTCOME_BASIS_TEXT,
  SUPPRESSED,
  aggregateOutcomeSummaries,
  anonymizeOutcomeSummary,
  entryReachedStage,
  hasShareOutcomesConsent,
  isAnonymizedOutcomeSummary,
  isSuppressed,
  summarizeOutcomes,
  type AnonymizedOutcomeSummary,
  type PersonalOutcomeSummary,
} from './index';
import { OUTCOME_STAGES, type JournalEntry, type Opportunity, type OutcomeStage, type StudentProfile } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';

const TODAY = '2026-11-30';

function opp(id: string, extra: Partial<Opportunity> = {}): Opportunity {
  return { id, category: 'research', official_url: `https://example.org/${id}`, ...extra } as Opportunity;
}

function entry(opportunityId: string, extra: Partial<JournalEntry> = {}, profileId = 'p1'): JournalEntry {
  return {
    id: `j-${opportunityId}`,
    profile_id: profileId,
    opportunity_id: opportunityId,
    added_on: '2026-11-01',
    application: 'preparing',
    submitted_on: null,
    eligibility_confirmation: 'unconfirmed',
    decision: 'pending',
    participated: null,
    history: [{ event: 'added', on: '2026-11-01' }],
    tasks: [],
    material_ids: [],
    official_url: `https://example.org/${opportunityId}`,
    ...extra,
  };
}

const REAL = { id: 'p1', is_sample: false };
const CATALOG = [opp('o1'), opp('o2', { category: 'scholarship' }), opp('o3', { category: 'hackathon' })];

function stageOf(s: PersonalOutcomeSummary, stage: OutcomeStage) {
  return s.stages.find((x) => x.stage === stage)!;
}

describe('summarizeOutcomes: per-stage counts', () => {
  it('empty Journal → every stage 0, all five stages present in order, verified null', () => {
    const s = summarizeOutcomes({ profile: REAL, entries: [], opportunities: CATALOG });
    expect(s.stages.map((x) => x.stage)).toEqual([...OUTCOME_STAGES]);
    for (const st of s.stages) {
      expect(st.self_reported).toBe(0);
      expect(st.simulated).toBe(0);
      expect(st.verified).toBeNull();
      expect(st.basis).toBe(OUTCOME_STAGE_BASIS[st.stage]);
      expect(OUTCOME_BASIS_TEXT[st.basis]).toBeTruthy();
    }
    expect(s.opportunities_considered).toBe(0);
    expect(s.excluded).toEqual({ opportunity_not_found: 0, invalid_entry: 0 });
  });

  it('an entry that was only added counts at no stage', () => {
    const s = summarizeOutcomes({ profile: REAL, entries: [entry('o1')], opportunities: CATALOG });
    expect(s.opportunities_considered).toBe(1);
    for (const st of s.stages) expect(st.self_reported).toBe(0);
    expect(Object.values(s.categories.self_reported).every((n) => n === 0)).toBe(true);
  });

  it('discovered_new / understood_eligibility / prepared_materials come only from the student feedback flags', () => {
    const s = summarizeOutcomes({
      profile: REAL,
      entries: [
        entry('o1', { outcome: { discovered_new_opportunity: true, understood_eligibility: true, completed_materials: false } }),
        entry('o2', { outcome: { discovered_new_opportunity: false, understood_eligibility: null, completed_materials: true } }),
        // 官方确认资格 ≠ 学生自述「看懂了」：不算 understood_eligibility
        entry('o3', { eligibility_confirmation: 'confirmed' }),
      ],
      opportunities: CATALOG,
    });
    expect(stageOf(s, 'discovered_new').opportunity_ids.self_reported).toEqual(['o1']);
    expect(stageOf(s, 'understood_eligibility').opportunity_ids.self_reported).toEqual(['o1']);
    expect(stageOf(s, 'prepared_materials').opportunity_ids.self_reported).toEqual(['o2']);
  });

  it('applied: submitted, or withdrawn after a submission; reopened (submitted_on null) does not count', () => {
    const s = summarizeOutcomes({
      profile: REAL,
      entries: [
        entry('o1', { application: 'submitted', submitted_on: '2026-11-10' }),
        entry('o2', { application: 'withdrawn', submitted_on: '2026-11-12' }),
        entry('o3', { application: 'withdrawn', submitted_on: null }),
      ],
      opportunities: CATALOG,
    });
    expect(stageOf(s, 'applied').opportunity_ids.self_reported).toEqual(['o1', 'o2']);
    expect(stageOf(s, 'applied').self_reported).toBe(2);
  });

  it('participated: only participated === true; admission never counts as any stage', () => {
    const s = summarizeOutcomes({
      profile: REAL,
      entries: [
        entry('o1', { participated: true }),
        entry('o2', { participated: false, decision: 'admitted' }),
        entry('o3', { participated: null, decision: 'admitted' }),
      ],
      opportunities: CATALOG,
    });
    expect(stageOf(s, 'participated').opportunity_ids.self_reported).toEqual(['o1']);
    expect(stageOf(s, 'applied').self_reported).toBe(0);
  });

  it('unknown / invalid status values are not counted as progress', () => {
    const weird = [
      { ...entry('o1'), application: 'maybe', participated: 'yes', outcome: { discovered_new_opportunity: 'true', completed_materials: 1 } },
      { ...entry('o2'), application: 'withdrawn', submitted_on: 42 },
      { ...entry('o3'), outcome: 'yes' },
    ];
    const s = summarizeOutcomes({ profile: REAL, entries: weird, opportunities: CATALOG });
    for (const st of s.stages) expect(st.self_reported + st.simulated).toBe(0);
    for (const stage of OUTCOME_STAGES) expect(entryReachedStage(null, stage)).toBe(false);
  });

  it('repeated events and duplicate entries for one opportunity count once per stage', () => {
    const e = entry('o1', {
      application: 'submitted',
      submitted_on: '2026-11-10',
      history: [
        { event: 'added', on: '2026-11-01' },
        { event: 'submitted', on: '2026-11-05' },
        { event: 'reopened', on: '2026-11-06' },
        { event: 'submitted', on: '2026-11-10' },
      ],
    });
    const s = summarizeOutcomes({ profile: REAL, entries: [e, { ...e, id: 'dup' }, entry('o1')], opportunities: CATALOG });
    expect(stageOf(s, 'applied').self_reported).toBe(1);
    expect(s.opportunities_considered).toBe(1);
    expect(s.categories.self_reported.research).toBe(1);
  });

  it('entries for opportunities not in the given list are excluded (cannot tell if they are samples), not guessed', () => {
    const s = summarizeOutcomes({
      profile: REAL,
      entries: [entry('gone', { application: 'submitted', submitted_on: '2026-11-10' }), entry('o1', { participated: true })],
      opportunities: CATALOG,
    });
    expect(s.excluded.opportunity_not_found).toBe(1);
    expect(stageOf(s, 'applied').self_reported).toBe(0);
    expect(stageOf(s, 'participated').self_reported).toBe(1);
  });

  it('ignores other profiles and counts malformed entries as invalid', () => {
    const s = summarizeOutcomes({
      profile: REAL,
      entries: [entry('o1', { participated: true }, 'someone-else'), null, 'x', { opportunity_id: '' }],
      opportunities: CATALOG,
    });
    expect(s.opportunities_considered).toBe(0);
    expect(s.excluded.invalid_entry).toBe(3);
  });

  it('counts categories once per opportunity that reached any stage', () => {
    const s = summarizeOutcomes({
      profile: REAL,
      entries: [
        entry('o1', { participated: true, application: 'submitted', submitted_on: '2026-11-02' }),
        entry('o2', { outcome: { discovered_new_opportunity: true } }),
        entry('o3'),
      ],
      opportunities: CATALOG,
    });
    expect(s.categories.self_reported).toMatchObject({ research: 1, scholarship: 1, hackathon: 0 });
    expect(Object.keys(s.categories.self_reported).sort()).toEqual([...OPPORTUNITY_CATEGORIES].sort());
  });
});

describe('summarizeOutcomes: source separation', () => {
  const submitted = { application: 'submitted' as const, submitted_on: '2026-11-10' };

  it('sample student → everything simulated', () => {
    const s = summarizeOutcomes({ profile: { id: 'p1', is_sample: true }, entries: [entry('o1', submitted)], opportunities: CATALOG });
    expect(stageOf(s, 'applied')).toMatchObject({ self_reported: 0, simulated: 1, verified: null });
    expect(s.profile_is_sample).toBe(true);
    expect(s.categories.simulated.research).toBe(1);
  });

  it('profile with missing is_sample is treated as sample', () => {
    const s = summarizeOutcomes({ profile: { id: 'p1' } as StudentProfile, entries: [entry('o1', submitted)], opportunities: CATALOG });
    expect(stageOf(s, 'applied').simulated).toBe(1);
  });

  it('sample opportunity, organizer demo copy and Connect post → simulated; real catalog → self_reported', () => {
    const opps = [
      opp('real'),
      opp('sample', { is_sample: true }),
      opp('demo', { source_tier: 'user_posted', posted_by: null } as Partial<Opportunity>),
      opp('post', { source_tier: 'user_posted', posted_by: 'pub-1' } as Partial<Opportunity>),
    ];
    const s = summarizeOutcomes({
      profile: REAL,
      entries: opps.map((o) => entry(o.id, submitted)),
      opportunities: opps,
    });
    expect(stageOf(s, 'applied').opportunity_ids).toEqual({ self_reported: ['real'], simulated: ['demo', 'post', 'sample'] });
  });
});

// ───────────────────────────── anonymization ─────────────────────────────

const SECRET = {
  name: 'Zyxwq Distinctname',
  school: 'Quuxville Hidden Academy',
  city: 'Snorkelburg',
  state: 'ZZ-STATE',
  country: 'QQ',
  birth: '2009-07-14',
  profileId: 'profile-ID-8f3a2b',
  entryId: 'entry-ID-77c1d9',
  note: 'my private journal note blorptastic',
  helpful: 'helpful note frobnicated',
  evidence: 'evidence text glimmerwick',
  evidenceUrl: 'https://portfolio.example/glimmerwick',
  oppId: 'opp-secret-id-a1b2',
  materialId: 'mat-ID-55e',
  taskTitle: 'task title wobblewick',
};

function distinctiveProfile(): StudentProfile {
  return {
    id: SECRET.profileId,
    is_sample: false,
    display_name: SECRET.name,
    birth_date: SECRET.birth,
    school_name: SECRET.school,
    region: { country: SECRET.country, state: SECRET.state, city: SECRET.city, locality: 'rural' },
    evidence: [
      { id: 'ev-1', title: SECRET.evidence, kind: 'project', skills: [], status: 'evidence_attached', url: SECRET.evidenceUrl, description: SECRET.evidence, added_on: TODAY },
    ],
  } as StudentProfile;
}

function distinctiveSummary(): PersonalOutcomeSummary {
  const profile = distinctiveProfile();
  return summarizeOutcomes({
    profile,
    entries: [
      entry(
        SECRET.oppId,
        {
          id: SECRET.entryId,
          notes: SECRET.note,
          application: 'submitted',
          submitted_on: '2026-11-10',
          participated: true,
          material_ids: [SECRET.materialId],
          tasks: [{ id: 't1', title: SECRET.taskTitle, done: true, done_on: '2026-11-03' }],
          outcome: { discovered_new_opportunity: true, understood_eligibility: true, completed_materials: true, helpful_note: SECRET.helpful, recorded_on: '2026-11-20' },
        },
        profile.id,
      ),
    ],
    opportunities: [opp(SECRET.oppId, { title: 'Secret Program', category: 'internship' } as Partial<Opportunity>)],
  });
}

describe('anonymizeOutcomeSummary', () => {
  it('no consent → null (missing, false, truthy non-boolean)', () => {
    const s = distinctiveSummary();
    expect(anonymizeOutcomeSummary(s, { consent: false, today: TODAY })).toBeNull();
    expect(anonymizeOutcomeSummary(s, { consent: 'yes' as unknown as boolean, today: TODAY })).toBeNull();
    expect(anonymizeOutcomeSummary(s, undefined as unknown as { consent: boolean; today: string })).toBeNull();
  });

  it('contains no identifying string and exactly the allowed keys', () => {
    const a = anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: TODAY })!;
    const json = JSON.stringify(a);
    for (const v of Object.values(SECRET)) expect(json).not.toContain(v);
    expect(json).not.toContain('Secret Program');
    expect(json).not.toContain('2026-11-10');
    expect(json).not.toContain('2026-11-30');
    expect(json).not.toContain('rural');
    expect(Object.keys(a).sort()).toEqual(['categories', 'period', 'schema_version', 'stages']);
    expect(Object.keys(a.stages).sort()).toEqual([...OUTCOME_STAGES].sort());
    for (const st of OUTCOME_STAGES) expect(Object.keys(a.stages[st]).sort()).toEqual(['self_reported', 'simulated']);
    expect(Object.keys(a.categories).sort()).toEqual(['self_reported', 'simulated']);
    expect(Object.keys(a.categories.self_reported).sort()).toEqual([...OPPORTUNITY_CATEGORIES].sort());
  });

  it('keeps the counts, coarse month and schema version', () => {
    const a = anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: TODAY })!;
    expect(a.schema_version).toBe(1);
    expect(a.period).toBe('2026-11');
    for (const st of OUTCOME_STAGES) expect(a.stages[st]).toEqual({ self_reported: 1, simulated: 0 });
    expect(a.categories.self_reported.internship).toBe(1);
    expect(isAnonymizedOutcomeSummary(a)).toBe(true);
  });

  it('invalid today → period null, not guessed', () => {
    expect(anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: 'soon' })!.period).toBeNull();
    expect(anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: '2026-13-01' })!.period).toBeNull();
    expect(anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: '2027-02-31' })!.period).toBeNull();
    expect(anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: '2027-02-29' })!.period).toBeNull();
    expect(anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: '2028-02-29' })!.period).toBe('2028-02');
  });

  it('isAnonymizedOutcomeSummary rejects extra keys (e.g. smuggled region)', () => {
    const a = anonymizeOutcomeSummary(distinctiveSummary(), { consent: true, today: TODAY })!;
    expect(isAnonymizedOutcomeSummary({ ...a, region: 'CA' })).toBe(false);
    expect(isAnonymizedOutcomeSummary({ ...a, stages: { ...a.stages, applied: { self_reported: -1, simulated: 0 } } })).toBe(false);
    expect(isAnonymizedOutcomeSummary(null)).toBe(false);
  });
});

describe('hasShareOutcomesConsent', () => {
  it('needs an unwithdrawn share_outcomes record', () => {
    expect(hasShareOutcomesConsent([])).toBe(false);
    expect(hasShareOutcomesConsent(null)).toBe(false);
    expect(hasShareOutcomesConsent([{ document: 'terms', version: 'v1', accepted_on: TODAY, withdrawn_on: null }])).toBe(false);
    expect(hasShareOutcomesConsent([{ document: 'share_outcomes', version: 'v1', accepted_on: TODAY, withdrawn_on: '2026-12-01' }])).toBe(false);
    const ok = [{ document: 'share_outcomes' as const, version: 'v1', accepted_on: TODAY, withdrawn_on: null }];
    expect(hasShareOutcomesConsent(ok)).toBe(true);
    expect(hasShareOutcomesConsent(ok, 'v1')).toBe(true);
    expect(hasShareOutcomesConsent(ok, 'v2')).toBe(false);
  });
});

// ───────────────────────────── aggregation ─────────────────────────────

function anon(applied: number, simulated = 0, period = '2026-11'): AnonymizedOutcomeSummary {
  const base = anonymizeOutcomeSummary(
    summarizeOutcomes({ profile: REAL, entries: [], opportunities: [] }),
    { consent: true, today: `${period}-15` },
  )!;
  base.stages.applied = { self_reported: applied, simulated };
  base.categories.self_reported.research = applied;
  return base;
}

describe('aggregateOutcomeSummaries', () => {
  it(`default minimum group size is 10`, () => {
    expect(OUTCOME_MIN_GROUP_SIZE).toBe(10);
  });

  it('9 records → everything suppressed, no numbers leak', () => {
    const agg = aggregateOutcomeSummaries(Array.from({ length: 9 }, () => anon(1)));
    expect(agg.suppressed).toBe(true);
    expect(agg.record_count).toEqual(SUPPRESSED);
    expect(agg.rejected).toEqual(SUPPRESSED);
    expect(agg.period_from).toBeNull();
    for (const st of OUTCOME_STAGES) {
      expect(isSuppressed(agg.stages[st].self_reported)).toBe(true);
      expect(isSuppressed(agg.stages[st].simulated)).toBe(true);
      expect(agg.stages[st].verified).toBeNull();
    }
    for (const c of OPPORTUNITY_CATEGORIES) expect(isSuppressed(agg.categories.self_reported[c])).toBe(true);
    expect(JSON.stringify(agg)).not.toMatch(/:9\b/);
  });

  it('10 records → numbers shown', () => {
    const agg = aggregateOutcomeSummaries(Array.from({ length: 10 }, (_, i) => anon(i === 0 ? 3 : 1, 0, i < 5 ? '2026-10' : '2026-11')));
    expect(agg.suppressed).toBe(false);
    expect(agg.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(agg.stages.applied.self_reported).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(agg.stages.participated.self_reported).toEqual({ kind: 'zero' });
    expect(agg.categories.self_reported.research).toEqual({ kind: 'range', low: 10, high: 19 });
    // 两个月各只有 5 条：月份范围不给
    expect(agg.period_from).toBeNull();
    expect(agg.period_to).toBeNull();
    expect(agg.rejected).toEqual({ kind: 'zero' });
  });

  it('period range only when every month present has at least 10 records', () => {
    const sameMonth = aggregateOutcomeSummaries(Array.from({ length: 10 }, () => anon(1, 0, '2026-11')));
    expect([sameMonth.period_from, sameMonth.period_to]).toEqual(['2026-11', '2026-11']);
    const twoFull = aggregateOutcomeSummaries([
      ...Array.from({ length: 10 }, () => anon(1, 0, '2026-10')),
      ...Array.from({ length: 10 }, () => anon(1, 0, '2026-12')),
    ]);
    expect([twoFull.period_from, twoFull.period_to]).toEqual(['2026-10', '2026-12']);
    // 一条离群月份的记录：不暴露它的月份，整个范围都不给
    const outlier = aggregateOutcomeSummaries([...Array.from({ length: 10 }, () => anon(1, 0, '2026-11')), anon(1, 0, '2025-01')]);
    expect(outlier.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(outlier.period_from).toBeNull();
    expect(outlier.period_to).toBeNull();
    expect(JSON.stringify(outlier)).not.toContain('2025-01');
  });

  it('minGroupSize can only be raised, never lowered below 10', () => {
    const nine = Array.from({ length: 9 }, () => anon(1));
    for (const m of [1, 0, -5, Number.NaN, 9]) {
      const agg = aggregateOutcomeSummaries(nine, { minGroupSize: m });
      expect(agg.suppressed).toBe(true);
      expect(agg.min_group_size).toBe(10);
      expect(agg.record_count).toEqual(SUPPRESSED);
    }
    const raised = aggregateOutcomeSummaries(Array.from({ length: 15 }, () => anon(1)), { minGroupSize: 20 });
    expect(raised.suppressed).toBe(true);
    expect(raised.min_group_size).toBe(20);
  });

  it('one heavy record cannot dominate a cell: each record contributes at most OUTCOME_CELL_CAP', () => {
    expect(OUTCOME_CELL_CAP).toBe(5);
    // 19 条记录：一条报 100，其余报 1 → 截断后 5 + 18 = 23（20–29）；不截断会是 118。
    const recs = [anon(100), ...Array.from({ length: 18 }, () => anon(1))];
    const agg = aggregateOutcomeSummaries(recs);
    expect(agg.stages.applied.self_reported).toEqual({ kind: 'range', low: 20, high: 29 });
    expect(agg.categories.self_reported.research).toEqual({ kind: 'range', low: 20, high: 29 });
  });

  it('aggregate disclaimer does not address the reader as the student; personal one separates simulated', () => {
    expect(OUTCOME_AGGREGATE_DISCLAIMER).not.toMatch(/\byou\b/i);
    expect(OUTCOME_AGGREGATE_DISCLAIMER).toMatch(/Simulated/);
    expect(OUTCOME_PERSONAL_DISCLAIMER).toMatch(/Simulated counts come from sample/);
  });

  it('a cell contributed by fewer than 10 records is suppressed even when the total is large enough; sources stay separate', () => {
    const recs = Array.from({ length: 12 }, (_, i) => anon(1, i < 3 ? 2 : 0));
    const agg = aggregateOutcomeSummaries(recs);
    expect(agg.stages.applied.self_reported).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(agg.stages.applied.simulated).toEqual(SUPPRESSED);
  });

  it('invalid inputs are rejected and do not count toward the group size', () => {
    const recs: unknown[] = [...Array.from({ length: 9 }, () => anon(1)), { schema_version: 1 }, null, { ...anon(1), name: 'x' }];
    const agg = aggregateOutcomeSummaries(recs);
    expect(agg.suppressed).toBe(true);
    const ok = aggregateOutcomeSummaries([...recs, anon(1)]);
    expect(ok.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(ok.rejected).toEqual({ kind: 'fewer_than', limit: 10 });
  });

  it('no exact number leaves: record count, every shown cell and rejected are bands of 10', () => {
    for (const n of [10, 11, 19, 20, 37]) {
      const agg = aggregateOutcomeSummaries(Array.from({ length: n }, () => anon(3, 1)));
      const low = Math.floor(n / 10) * 10;
      expect(agg.record_count).toEqual({ kind: 'range', low, high: low + 9 });
      const total = 3 * n;
      const tl = Math.floor(total / 10) * 10;
      expect(agg.stages.applied.self_reported).toEqual({ kind: 'range', low: tl, high: tl + 9 });
      expect(agg.stages.applied.simulated).toEqual({ kind: 'range', low, high: low + 9 });
      const rest: Partial<typeof agg> = { ...agg };
      delete rest.min_group_size;
      // 除了档位的 low / high / limit，没有任何键直接是数字。
      expect(JSON.stringify(rest)).not.toMatch(/"(?!low"|high"|limit")\w+":\d/);
    }
  });

  it('complement rule: a cell is hidden when 1 to 9 records did not contribute to it', () => {
    // 11 条记录：10 条每格报 1、1 条报 0 → 不能推出「正好一个人报了 0」。
    const eleven = aggregateOutcomeSummaries(Array.from({ length: 11 }, (_, i) => anon(i === 10 ? 0 : 1)));
    expect(eleven.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(eleven.stages.applied.self_reported).toEqual(SUPPRESSED);
    expect(eleven.stages.participated.self_reported).toEqual({ kind: 'zero' });
    // 19 条记录、10 条贡献：9 条没贡献 → 隐藏；20 条记录、10 条贡献：10 条没贡献 → 给出档位。
    const nineOut = aggregateOutcomeSummaries(Array.from({ length: 19 }, (_, i) => anon(i < 10 ? 1 : 0)));
    expect(nineOut.stages.applied.self_reported).toEqual(SUPPRESSED);
    const tenOut = aggregateOutcomeSummaries(Array.from({ length: 20 }, (_, i) => anon(i < 10 ? 1 : 0)));
    expect(tenOut.stages.applied.self_reported).toEqual({ kind: 'range', low: 10, high: 19 });
    // 所有记录都贡献：给出档位。
    const all = aggregateOutcomeSummaries(Array.from({ length: 12 }, () => anon(1)));
    expect(all.stages.applied.self_reported).toEqual({ kind: 'range', low: 10, high: 19 });
  });
});

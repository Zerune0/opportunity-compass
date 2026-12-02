/**
 * buildImportedScenario：导入的名单 + 机会 + 主办方填的措施 + 预算 → origin: 'imported' 的场景，
 * 通过 solveJoint 的输入校验；主办方描述的项目 + 导入的名单上：有齐信息、没有障碍的学生不靠措施就可达，
 * 借设备 / 交通补助 / 免报名费各自化解对应的障碍，缺一项需要的信息的学生是「未知」（不可达，也不算「措施能去掉障碍」）。
 */
import { describe, expect, it } from 'vitest';
import { tallyBarriers, BARRIER_CELL } from '../joint/barrier-report';
import { buildOrganizerProgram } from '../joint/organizer-program';
import { solveJoint, validateJointInput } from '../joint/solve';
import { verifyPlan } from '../joint/verify';
import { PROGRAM_INPUT, READY, THREE_MEASURES, importRows, variedRow, type RosterRow } from '../joint/testing/imported-fixtures';
import { scenarioOrigin, type Opportunity, type OrganizerImportRow } from '../types';
import { SCENARIO_PROBLEM_CODES, buildImportedScenario, invalidSavedRowCount, type ImportedScenarioInput } from './scenario';

const EVAL = '2026-12-01';

function program(): Opportunity {
  const r = buildOrganizerProgram(PROGRAM_INPUT);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r.problems));
  return r.opportunity;
}

function input(rows: RosterRow[], overrides: Partial<ImportedScenarioInput> = {}): ImportedScenarioInput {
  return { rows: importRows(rows), evaluation_date: EVAL, opportunities: [program()], measures: THREE_MEASURES, budget_usd: 5000, ...overrides };
}

function scenarioOf(rows: RosterRow[], overrides: Partial<ImportedScenarioInput> = {}) {
  const r = buildImportedScenario(input(rows, overrides));
  if (r.status !== 'ok') throw new Error(JSON.stringify(r));
  return r.scenario;
}

describe('buildImportedScenario：合格', () => {
  it('origin: imported、is_sample: false；学生 imp-001…；措施 org-1…；没有已有 grant 与时段表；通过 solveJoint 的输入校验', () => {
    const s = scenarioOf(Array.from({ length: 12 }, (_, k) => variedRow(k)));
    expect([s.id, s.title, s.is_sample, scenarioOrigin(s)]).toEqual(['imported-list', 'imported-list', false, 'imported']);
    expect(s.students.map((x) => x.id).slice(0, 2)).toEqual(['imp-001', 'imp-002']);
    expect(s.interventions.map((iv) => iv.id)).toEqual(['org-1', 'org-2', 'org-3']);
    expect(s.existing_grants).toBeUndefined();
    expect(s.opportunity_time_slots).toBeUndefined();
    expect(validateJointInput(s)).toEqual([]);
    const r = solveJoint(s);
    expect(r.status).toBe('OPTIMAL');
    expect(verifyPlan(s, r).passed).toBe(true);
  });

  it('不同的预算、名额、适用机会组合都通过 validateJointInput（solveJoint 不会因此返回 UNSUPPORTED_INPUT）', () => {
    const rows = Array.from({ length: 15 }, (_, k) => variedRow(k));
    const online = buildOrganizerProgram({ ...PROGRAM_INPUT, format: 'online', requires_paid_travel: null }, 2);
    if (online.status !== 'ok') throw new Error('program');
    for (const budget of [0, 37.5, 5000]) {
      for (const quantity of [0, 1, 'unlimited'] as const) {
        const s = scenarioOf(rows, {
          budget_usd: budget,
          opportunities: [program(), online.opportunity],
          measures: [
            { type: 'device', device: 'laptop', quantity, unit_cost_usd: 20 },
            { type: 'time_support', hours_per_week: 3, quantity, unit_cost_usd: 5, opportunity_ids: ['org-program-2'] },
            { type: 'alternative_access', quantity, unit_cost_usd: 0, fixed_cost_usd: 30, opportunity_ids: ['org-program-1'] },
          ],
        });
        expect(validateJointInput(s), `${budget}/${quantity}`).toEqual([]);
        expect(solveJoint(s).status, `${budget}/${quantity}`).not.toBe('UNSUPPORTED_INPUT');
      }
    }
  });

  it('不修改输入', () => {
    const i = input([READY]);
    const before = JSON.stringify(i);
    const r = buildImportedScenario(i);
    if (r.status === 'ok') {
      r.scenario.opportunities.pop();
      r.scenario.interventions.pop();
    }
    expect(JSON.stringify(i)).toBe(before);
  });
});

describe('buildImportedScenario：问题（代码 + 参数）', () => {
  it('名单为空、日期不对、没有机会、预算没填 / 不合法、机会重复', () => {
    const bad = buildImportedScenario({ rows: [], evaluation_date: '2026-02-30', opportunities: [], measures: [], budget_usd: null });
    expect(bad).toEqual({
      status: 'invalid',
      problems: [
        { code: 'no_students', params: {} },
        { code: 'evaluation_date_invalid', params: {} },
        { code: 'no_opportunities', params: {} },
        { code: 'budget_missing', params: {} },
      ],
      measure_problems: [],
    });
    const p = program();
    const dup = buildImportedScenario({ ...input([READY]), opportunities: [p, p], budget_usd: -1 });
    expect(dup.status === 'invalid' && dup.problems).toEqual([
      { code: 'opportunity_duplicate', params: { opportunity_id: 'org-program-1' } },
      { code: 'budget_invalid', params: { max: 10000000 } },
    ]);
  });

  it('措施的问题放在 measure_problems；措施超过 30 项', () => {
    const r = buildImportedScenario({ ...input([READY]), measures: [{ type: 'device', quantity: 1, unit_cost_usd: 1 }] });
    expect(r).toEqual({ status: 'invalid', problems: [], measure_problems: [{ index: 0, field: 'device', code: 'device_missing', params: {} }] });
    const many = buildImportedScenario({ ...input([READY]), measures: Array.from({ length: 31 }, () => THREE_MEASURES[1]) });
    expect(many.status === 'invalid' && many.problems).toEqual([{ code: 'too_many_measures', params: { count: 31, max: 30 } }]);
    expect(new Set(SCENARIO_PROBLEM_CODES).size).toBe(SCENARIO_PROBLEM_CODES.length);
  });
});

describe('buildImportedScenario：保存的名单按导入时的规则复查（S5）', () => {
  const good = () => importRows(Array.from({ length: 12 }, (_, k) => variedRow(k)));
  const withRow = (k: number, patch: Partial<OrganizerImportRow>): OrganizerImportRow[] => {
    const rows = good();
    rows[k] = { ...rows[k], ...patch } as OrganizerImportRow;
    return rows;
  };
  const problemsOf = (rows: OrganizerImportRow[]) => {
    const r = buildImportedScenario({ ...input([READY]), rows });
    return r.status === 'ok' ? [] : r.problems;
  };

  it('importRoster 读出来的名单原样合格（含留空、none、多值、非美国的州名）', () => {
    expect(invalidSavedRowCount(good())).toBe(0);
    expect(invalidSavedRowCount(importRows([READY, { ...READY, country: 'CA', state: 'Ontario', devices: 'none', self_reported_status: '' }]))).toBe(0);
    expect(buildImportedScenario({ ...input([READY]), rows: good() }).status).toBe('ok');
  });

  it('改坏的行：国家是空字符串、年级 18 或 9.5、设备不在清单里、自报身份存成 []、整行留空 → saved_list_invalid（带不合格行数）', () => {
    for (const patch of [
      { country: '' },
      { grade: 18 },
      { grade: 9.5 },
      { devices: ['jetpack'] as never },
      { statuses: [] },
      { transport_level: 'car' as never },
      { budget_usd: -5 },
      { hours_per_week_available: Number.NaN },
      { country: 'US', state: 'California' },
      { grade: '10' as never },
    ] as Partial<OrganizerImportRow>[]) {
      expect(problemsOf(withRow(3, patch)), JSON.stringify(patch)).toEqual([{ code: 'saved_list_invalid', params: { rows: 1 } }]);
    }
    const blank: OrganizerImportRow = {
      row: 99,
      grade: null,
      age_band: null,
      country: null,
      state: null,
      hours_per_week_available: null,
      budget_usd: null,
      transport_level: null,
      devices: null,
      statuses: null,
    };
    expect(problemsOf([...good(), blank, null as never])).toEqual([{ code: 'saved_list_invalid', params: { rows: 2 } }]);
    const twoBad = withRow(0, { grade: 18 });
    twoBad[5] = { ...twoBad[5], country: '' };
    expect(problemsOf(twoBad)).toEqual([{ code: 'saved_list_invalid', params: { rows: 2 } }]);
  });

  it('不看行号（保存的行号是原表格的行号）', () => {
    const rows = good().map((r, k) => ({ ...r, row: 1000 + k }));
    expect(invalidSavedRowCount(rows)).toBe(0);
  });
});

describe('主办方描述的项目 + 导入的名单：可达性', () => {
  // 0 没有障碍；1 没有笔记本；2 没有交通；3 预算 0（付不起报名费）；4 设备没填；5 预算没填；6 年级没填。
  const rows: RosterRow[] = [
    READY,
    { ...READY, devices: 'smartphone;home_internet' },
    { ...READY, transport: 'none' },
    { ...READY, budget_usd: '0' },
    { ...READY, devices: '' },
    { ...READY, budget_usd: '' },
    { ...READY, grade: '' },
  ];
  const s = scenarioOf(rows);
  const pair = (k: number) => ({ student_id: s.students[k].id, opportunity_id: 'org-program-1' });

  it('不靠任何措施：只有信息齐全、没有障碍的学生可达', () => {
    const r = solveJoint(s);
    expect(r.R0).toEqual([pair(0)]);
  });

  it('借笔记本 / 交通补助 / 免报名费各自让对应的学生变为可达；缺信息的学生不会', () => {
    const r = solveJoint(s);
    expect(r.status).toBe('OPTIMAL');
    expect(r.R1).toEqual([pair(0), pair(1), pair(2), pair(3)]);
    expect(r.allocations.map((a) => [a.intervention_id, a.student_id])).toEqual([
      ['org-1', 'imp-002'],
      ['org-2', 'imp-003'],
      ['org-3', 'imp-004'],
    ]);
    expect(verifyPlan(s, r).passed).toBe(true);
  });

  it('障碍汇总的口径：缺信息的学生算「无法判断」，不算「措施能去掉障碍」', () => {
    const { cells } = tallyBarriers(s);
    const idx = (k: number) => k; // 只有一个机会：对的编号 = 学生下标
    const has = (id: string, k: number) => cells.get(id)?.has(idx(k)) ?? false;
    for (const k of [4, 5, 6]) {
      expect(has(BARRIER_CELL.summary('reachability_unknown'), k), String(k)).toBe(true);
      expect(has(BARRIER_CELL.summary('could_become_reachable'), k), String(k)).toBe(false);
      expect(has(BARRIER_CELL.summary('reachable_now'), k), String(k)).toBe(false);
    }
    for (const k of [1, 2, 3]) expect(has(BARRIER_CELL.summary('could_become_reachable'), k), String(k)).toBe(true);
    expect(has(BARRIER_CELL.summary('reachable_now'), 0)).toBe(true);
  });
});

/**
 * rosterToStudents / rosterToScenario：转出的学生通过 validateProfile；拼进场景后能进 solveJoint（不返回
 * UNSUPPORTED_INPUT），verifyPlan 接受求解器的方案。机会与措施借用设备借用示例场景（全部是示例 / 模拟）。
 */
import { describe, expect, it } from 'vitest';
import { validateProfile } from '../validation';
import { solveJoint, validateJointInput } from '../joint/solve';
import { verifyPlan } from '../joint/verify';
import { assertScenarioShape, deviceLoanScenario } from '../joint/scenarios';
import { scenarioOrigin, type OrganizerImportRow } from '../types';
import { columnDef } from './columns';
import { rosterToScenario, rosterToStudents } from './convert';
import { importRoster } from './import';
import { exampleCsv } from './template';

function exampleRows(): OrganizerImportRow[] {
  const r = importRoster(exampleCsv());
  if (r.status !== 'ok') throw new Error(`example did not import: ${JSON.stringify(r)}`);
  return r.rows;
}

const blankRow = (row: number): OrganizerImportRow => ({
  row,
  grade: null,
  age_band: null,
  country: null,
  state: null,
  hours_per_week_available: null,
  budget_usd: null,
  transport_level: null,
  devices: null,
  statuses: null,
});

describe('rosterToStudents', () => {
  it('按提案第 1 节：id 按顺序编号、非示例、显示名、证据为空、不写 age / school_name / birth_date', () => {
    const rows = exampleRows();
    const students = rosterToStudents(rows);
    expect(students.map((s) => s.id)).toEqual(Array.from({ length: 12 }, (_, k) => `imp-${String(k + 1).padStart(3, '0')}`));
    students.forEach((s, k) => {
      expect(s.is_sample).toBe(false);
      expect(s.display_name).toBe(`Imported student ${k + 1}`);
      expect(s.evidence).toEqual([]);
      expect(s.citizenships).toBeNull();
      expect(s.skills).toBeNull();
      expect(s.interests).toBeNull();
      for (const key of ['age', 'school_name', 'birth_date']) expect(Object.prototype.hasOwnProperty.call(s, key), key).toBe(false);
    });
  });

  it('字段原样搬：null 还是 null，[] 还是 []，0 还是 0', () => {
    const [s] = rosterToStudents([
      { ...blankRow(2), grade: 10, country: 'US', state: 'CA', hours_per_week_available: 0, budget_usd: 0, transport_level: 'none', devices: [], statuses: ['low_income'] },
    ]);
    expect(s).toMatchObject({
      grade: 10,
      region: { country: 'US', state: 'CA' },
      hours_per_week_available: 0,
      budget_usd: 0,
      transport: { level: 'none' },
      devices: [],
      statuses: ['low_income'],
    });
    const [blank] = rosterToStudents([blankRow(2)]);
    expect(blank).toEqual({
      id: 'imp-001',
      is_sample: false,
      display_name: 'Imported student 1',
      grade: null,
      region: null,
      citizenships: null,
      statuses: null,
      hours_per_week_available: null,
      budget_usd: null,
      transport: null,
      devices: null,
      skills: null,
      evidence: [],
      interests: null,
    });
  });

  it('country 为空 → region 为 null；有 country 没 state → state 为 null', () => {
    const [a, b] = rosterToStudents([blankRow(2), { ...blankRow(3), country: 'MX' }]);
    expect(a.region).toBeNull();
    expect(b.region).toEqual({ country: 'MX', state: null });
  });

  it('id 的位数够放下总人数（最少 3 位）', () => {
    const ids = (n: number) => rosterToStudents(Array.from({ length: n }, (_, k) => blankRow(k + 2))).map((s) => s.id);
    expect(ids(999).slice(-1)).toEqual(['imp-999']);
    const thousand = ids(1000);
    expect([thousand[0], thousand[999]]).toEqual(['imp-0001', 'imp-1000']);
    expect(new Set(ids(2000)).size).toBe(2000);
  });

  it('不修改输入，也不和输入共用数组', () => {
    const rows = exampleRows();
    const before = JSON.stringify(rows);
    const students = rosterToStudents(rows);
    students[1].devices!.push('webcam');
    students[1].statuses!.push('graduate_student');
    expect(JSON.stringify(rows)).toBe(before);
  });

  it('转出的每名学生都通过 validateProfile', () => {
    for (const s of rosterToStudents(exampleRows())) expect(validateProfile(s), s.id).toEqual([]);
  });

  it('年级范围与 validateProfile 一致（lib/validation.ts 的 GRADE_MIN / GRADE_MAX 没有导出，这里核对两端）', () => {
    const { min, max } = columnDef('grade').range!;
    const problems = (grade: number) => validateProfile({ ...rosterToStudents([blankRow(2)])[0], grade });
    expect(problems(min)).toEqual([]);
    expect(problems(max)).toEqual([]);
    expect(problems(min - 1)).not.toEqual([]);
    expect(problems(max + 1)).not.toEqual([]);
  });
});

describe('rosterToScenario', () => {
  const scenarioFrom = (rows: OrganizerImportRow[]) =>
    rosterToScenario(rows, {
      id: 'imported-test',
      title: 'Imported list (test)',
      evaluation_date: deviceLoanScenario.evaluation_date,
      opportunities: deviceLoanScenario.opportunities,
      interventions: deviceLoanScenario.interventions,
      budget_usd: deviceLoanScenario.budget_usd,
      opportunity_time_slots: deviceLoanScenario.opportunity_time_slots,
    });

  it('拼出的场景标 origin: imported、is_sample: false，通过 solveJoint 的输入校验', () => {
    const s = scenarioFrom(exampleRows());
    expect(s.origin).toBe('imported');
    expect(scenarioOrigin(s)).toBe('imported');
    expect(s.is_sample).toBe(false);
    expect(s.students).toHaveLength(12);
    expect(s.existing_grants).toBeUndefined();
    expect(validateJointInput(s)).toEqual([]);
  });

  it('只给示例数据用的 assertScenarioShape 拒绝导入的场景（导入的场景不经过它）', () => {
    expect(() => assertScenarioShape(scenarioFrom(exampleRows()), 'imported')).toThrow(/is_sample must be true/);
  });

  it('solveJoint 不返回 UNSUPPORTED_INPUT，verifyPlan 接受求解器的方案；示例名单里有人靠借笔记本变为可达', () => {
    const s = scenarioFrom(exampleRows());
    const r = solveJoint(s);
    expect(r.status).not.toBe('UNSUPPORTED_INPUT');
    expect(r.status).toBe('OPTIMAL');
    expect(verifyPlan(s, r).passed).toBe(true);
    // 第 1 行：9 年级、加州、交通可靠、只有手机 → 借笔记本后可达。
    expect(r.G).toBeGreaterThan(0);
    expect(r.allocations.every((a) => a.student_id.startsWith('imp-'))).toBe(true);
  });

  it('不修改传入的机会、措施和时段表', () => {
    const before = JSON.stringify(deviceLoanScenario);
    const s = scenarioFrom(exampleRows());
    s.opportunities.pop();
    s.interventions.pop();
    s.opportunity_time_slots!.x = 'y';
    expect(JSON.stringify(deviceLoanScenario)).toBe(before);
  });

  it('不传时段表时场景里没有 opportunity_time_slots', () => {
    const s = rosterToScenario([blankRow(2)], {
      id: 'x',
      title: 'x',
      evaluation_date: '2026-12-01',
      opportunities: [],
      interventions: [],
      budget_usd: 0,
    });
    expect('opportunity_time_slots' in s).toBe(false);
    expect([s.is_sample, s.origin]).toEqual([false, 'imported']);
    expect(validateJointInput(s)).toEqual([]);
  });
});

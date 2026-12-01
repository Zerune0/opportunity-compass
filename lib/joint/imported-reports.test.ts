/**
 * C2 验收：导入名单上的障碍汇总与 What-if（受保护的视图）。
 * 1. 8 名学生的名单：任何分组格子都不显示数字（序列化后分组表里没有任何计数）。
 * 2. 50 名学生的名单：与同样输入的示例式场景结果相同（求解器、验证器不变），只差 origin / is_sample 与说明文字。
 * 3. 最小组规模规则在纯函数里（./small-cells 有单元测试；这里测它在两张报告里的用法）：互补抑制、按学生不按对、
 *    比例、小群体的公平底线（求解器照样执行，视图只显示是否达到）。
 * 4. 示例场景的输出不变（另见 ./sample-output-fingerprint.test.ts 的逐字节指纹）。
 */
import { describe, expect, it } from 'vitest';
import { rosterToScenario } from '../organizer-import/convert';
import { buildImportedScenario } from '../organizer-import/scenario';
import type { FairnessFloor, JointResult, OrganizerImportRow, Scenario, SolveOptions } from '../types';
import {
  BARRIER_CELL,
  BARRIER_REPORT_CAVEATS,
  BARRIER_ROW_TEXT,
  ELIGIBILITY_DETAIL_LABELS,
  ELIGIBILITY_DETAIL_NOTE,
  ELIGIBILITY_NOTE,
  ELIGIBILITY_NOT_REMOVABLE_REASON,
  MATERIALS_BURDEN_LABELS,
  MATERIALS_BURDEN_NOTE,
  MISSING_INFO_LABELS,
  MISSING_INFO_NOTE,
  NOT_REMOVABLE_REASON_TEXT,
  OTHER_DEMANDS_NOTE,
  OVERALL_ELIGIBILITY_LABELS,
  PARTICIPATION_FORMAT_LABELS,
  PARTICIPATION_INTERNET_NOTE,
  PARTICIPATION_NOTE,
  PARTICIPATION_TRANSPORT_NOTE,
  SHORT_CAVEATS,
  TEAM_REQUIREMENT_LABELS,
  TEAM_REQUIREMENT_NOTE,
  UPPER_BOUND_NOTE,
  summarizeBarriers,
  tallyBarriers,
  type BarrierSummary,
} from './barrier-report';
import { protectBarrierCells, summarizeImportedBarriers, type ProtectedBarrierSummary } from './barrier-report-imported';
import { BASELINE_NOTES, compareBaselines } from './baselines';
import { buildClientBridgeInfo, decideBridge } from './bridge';
import { buildOrganizerProgram, type OrganizerProgramInput } from './organizer-program';
import { anonymizeScenarioForClient } from './scenario-utils';
import { SCENARIOS, deviceLoanScenario } from './scenarios';
import { SIM_NOTE_IMPORTED, solveJoint } from './solve';
import { PROGRAM_INPUT, READY, THREE_MEASURES, importRows, variedRow, type RosterRow } from './testing/imported-fixtures';
import { verifyPlan } from './verify';
import { computeWhatIf, defaultWhatIfInput, runWhatIf, runWhatIfWithPlan, type WhatIfInput } from './whatif';
import {
  IMPORTED_BASELINE_PAIR_LIMIT,
  IMPORTED_NOTE_CODES,
  runImportedBaselines,
  runImportedBaselinesWithLimit,
  runImportedWhatIf,
  type ImportedWhatIfView,
} from './whatif-imported';

const EVAL = '2026-12-01';
const DL = deviceLoanScenario;
const LOW_INCOME: FairnessFloor = {
  id: 'floor-low-income',
  label: 'Low-income students',
  basis: 'Organizer charter (test).',
  statuses_any_of: ['low_income'],
  min_ratio: 0.5,
};

function program(input: OrganizerProgramInput = PROGRAM_INPUT, n = 1) {
  const r = buildOrganizerProgram(input, n);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r.problems));
  return r.opportunity;
}

/** 导入的名单 + device-loan 示例场景的机会、措施（含一项待审批）、预算与时段表（rosterToScenario）。 */
function withSampleInputs(rows: OrganizerImportRow[], extraOpps = [] as ReturnType<typeof program>[]): Scenario {
  return rosterToScenario(rows, {
    id: 'imported-list',
    title: 'imported-list',
    evaluation_date: DL.evaluation_date,
    opportunities: [...DL.opportunities, ...extraOpps],
    interventions: DL.interventions,
    budget_usd: DL.budget_usd,
    opportunity_time_slots: DL.opportunity_time_slots,
  });
}

/** 主办方描述的项目 + 三项主办方填的措施（buildImportedScenario）。 */
function withOrganizerInputs(rows: RosterRow[], overrides: Partial<Parameters<typeof buildImportedScenario>[0]> = {}): Scenario {
  const r = buildImportedScenario({
    rows: importRows(rows),
    evaluation_date: EVAL,
    opportunities: [program()],
    measures: THREE_MEASURES,
    budget_usd: 5000,
    ...overrides,
  });
  if (r.status !== 'ok') throw new Error(JSON.stringify(r));
  return r.scenario;
}

/** 同样的学生与输入，按示例场景的写法手拼（is_sample: true、没有 origin）。 */
function sampleStyle(imported: Scenario): Scenario {
  const s: Scenario = {
    id: imported.id,
    title: imported.title,
    is_sample: true,
    evaluation_date: imported.evaluation_date,
    // 同样的学生（深拷贝，不共用对象）。
    students: JSON.parse(JSON.stringify(imported.students)),
    opportunities: imported.opportunities.map((o) => ({ ...o })),
    interventions: imported.interventions.map((iv) => ({ ...iv })),
    budget_usd: imported.budget_usd,
  };
  if (imported.opportunity_time_slots) s.opportunity_time_slots = { ...imported.opportunity_time_slots };
  return s;
}

// ───────────────────────────── 遍历工具 ─────────────────────────────

type Cell = { kind: 'exact'; count: number; students?: number } | { kind: 'suppressed' } | { kind: 'not_applicable' } | { kind: 'exact'; percent: number };
const isCell = (v: unknown): v is Cell =>
  typeof v === 'object' && v !== null && ['exact', 'suppressed', 'not_applicable'].includes((v as { kind?: unknown }).kind as string);

function cellsIn(value: unknown, out: Cell[] = []): Cell[] {
  if (isCell(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => cellsIn(v, out));
  else if (typeof value === 'object' && value !== null) Object.values(value).forEach((v) => cellsIn(v, out));
  return out;
}

/** 分组表里出现的全部数字（跳过主办方的设置 min_ratio_percent）与全部字符串。 */
function numbersAndStrings(value: unknown, numbers: string[] = [], strings: string[] = [], path = ''): { numbers: string[]; strings: string[] } {
  if (typeof value === 'number') numbers.push(`${path}=${value}`);
  else if (typeof value === 'string') strings.push(value);
  else if (Array.isArray(value)) value.forEach((v, k) => numbersAndStrings(v, numbers, strings, `${path}[${k}]`));
  else if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) if (k !== 'min_ratio_percent') numbersAndStrings(v, numbers, strings, `${path}.${k}`);
  }
  return { numbers, strings };
}

/** 障碍汇总里固定的文字（含数字的标签，如「1–2 items」，只能来自这里）。 */
const FIXED_TEXTS = new Set<string>([
  ...Object.values(BARRIER_ROW_TEXT).flatMap((t) => [t.label, t.description]),
  ...Object.values(NOT_REMOVABLE_REASON_TEXT),
  ...Object.values(OVERALL_ELIGIBILITY_LABELS),
  ...Object.values(ELIGIBILITY_NOT_REMOVABLE_REASON),
  ...Object.values(ELIGIBILITY_DETAIL_LABELS),
  ...Object.values(PARTICIPATION_FORMAT_LABELS),
  ...Object.values(TEAM_REQUIREMENT_LABELS),
  ...Object.values(MATERIALS_BURDEN_LABELS),
  ...Object.values(MISSING_INFO_LABELS),
  ...SHORT_CAVEATS,
  ...BARRIER_REPORT_CAVEATS,
  ELIGIBILITY_NOTE,
  ELIGIBILITY_DETAIL_NOTE,
  UPPER_BOUND_NOTE,
  PARTICIPATION_NOTE,
  PARTICIPATION_TRANSPORT_NOTE,
  PARTICIPATION_INTERNET_NOTE,
  OTHER_DEMANDS_NOTE,
  TEAM_REQUIREMENT_NOTE,
  MATERIALS_BURDEN_NOTE,
  MISSING_INFO_NOTE,
]);

function groupedBarrierTables(b: ProtectedBarrierSummary) {
  return {
    eligibility: b.eligibility,
    eligibility_detail: b.eligibility_detail,
    barrier_rows: b.barrier_rows,
    participation: b.participation.rows,
    team: b.other_demands.team_requirement,
    materials: b.other_demands.materials,
    summary: b.summary,
  };
}

function groupedWhatIfTables(v: ImportedWhatIfView) {
  return {
    fairness: v.fairness,
    alternative_fairness: v.alternative?.fairness ?? [],
    conditional_fairness: v.conditional?.fairness ?? [],
    uncovered_reasons: v.uncovered?.reasons ?? [],
  };
}

/** 未保护的视图里的小组人数（1–9），用来确认测试真的覆盖到了小组。 */
function smallCountsIn(summary: BarrierSummary): number[] {
  return numbersAndStrings(summary).numbers.map((s) => Number(s.split('=')[1])).filter((n) => n >= 1 && n <= 9);
}

const SAMPLE_WORDING = /sample (data|student|scenario)|fictional|Sample students/i;

// ───────────────────────────── 两条路分开 ─────────────────────────────

describe('示例场景与导入名单走不同的函数，不会混用', () => {
  const imported = withOrganizerInputs(Array.from({ length: 12 }, (_, k) => variedRow(k)));

  it('summarizeBarriers / runWhatIf / runWhatIfWithPlan 对导入的名单抛错；受保护的两个函数对示例场景抛错', () => {
    expect(() => summarizeBarriers(imported)).toThrow(/summarizeImportedBarriers/);
    expect(() => runWhatIf(imported, defaultWhatIfInput(imported))).toThrow(/runImportedWhatIf/);
    expect(() => runWhatIfWithPlan(imported, defaultWhatIfInput(imported))).toThrow(/runImportedWhatIf/);
    expect(() => summarizeImportedBarriers(DL)).toThrow(/summarizeBarriers/);
    expect(() => runImportedWhatIf(DL, defaultWhatIfInput(DL))).toThrow(/runWhatIf/);
  });

  it('回到学生端的桥对导入的名单不可用，什么都不写', () => {
    const d = decideBridge({ scenarioId: imported.id, plan: null, profile: { id: 'p', is_sample: true }, scenarioStudentId: 'imp-001', provider: 'x', origin: 'imported' });
    expect(d).toMatchObject({ state: 'not_available', can_apply: false, grants: [], membership_sentence: null });
    expect(buildClientBridgeInfo({ original: imported, anonymized: anonymizeScenarioForClient(imported), loadableProfileIds: ['imp-001'], catalogOpportunityIds: ['org-program-1'], provider: 'x' })).toEqual({
      provider: 'x',
      roster: {},
      quest_opportunity_ids: [],
    });
  });

  it('导入的名单不被叫作「示例」：求解器、基线、What-if、障碍汇总、匿名化都按 origin 说', () => {
    expect(solveJoint(imported).notes.join(' ')).toContain('imported anonymous list');
    expect(solveJoint(imported).notes.join(' ')).not.toMatch(SAMPLE_WORDING);
    expect(compareBaselines(imported).notes.join(' ')).not.toMatch(SAMPLE_WORDING);
    const view = runImportedWhatIf(imported, { ...defaultWhatIfInput(imported), fairnessFloorIds: [LOW_INCOME.id] }, [LOW_INCOME]);
    expect([view.origin, view.is_sample, 'sample' in view.labels]).toEqual(['imported', false, false]);
    expect(JSON.stringify(view)).not.toMatch(SAMPLE_WORDING);
    expect(view.opportunities).toEqual([{ id: 'org-program-1', title: 'Saturday robotics lab', is_placeholder: false, is_organizer_program: true }]);
    const barriers = summarizeImportedBarriers(imported);
    expect([barriers.origin, barriers.is_sample]).toEqual(['imported', false]);
    expect(JSON.stringify(barriers)).not.toMatch(SAMPLE_WORDING);
    expect(anonymizeScenarioForClient(imported).students[0].display_name).toBe('Imported student 1');
  });

  it('导入名单专用的说明是代码，不是英文句子：求解器 / 基线的模拟说明、数据来源、机会来源、自办项目的假设', () => {
    const catalogLike = { ...program({ ...PROGRAM_INPUT, title: 'Listing' }, 2), id: 'real-listing-2027' };
    const s = withOrganizerInputs(Array.from({ length: 12 }, (_, k) => variedRow(k)), { opportunities: [program(), catalogLike] });
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    // 原始的求解器 / 基线输出里仍有导入版的英文说明（引擎输出不变），视图把它们换成代码。
    expect(solveJoint(s).notes).toContain(SIM_NOTE_IMPORTED);
    expect(v.solver_note_codes).toEqual([{ code: 'solver_simulated_imported_list', params: {} }]);
    const b = runImportedBaselines(s, defaultWhatIfInput(s));
    if (b.status !== 'ok') throw new Error(b.status);
    expect(b.baselines.note_codes).toEqual([
      { code: 'baselines_d_tie_this_list', params: {} },
      { code: 'baselines_simulated_imported_list', params: {} },
    ]);
    expect(JSON.stringify(b)).not.toContain(BASELINE_NOTES.d_tie_imported);
    expect(JSON.stringify(b)).not.toContain(BASELINE_NOTES.simulation_imported);
    expect(v.assumption_codes).toEqual([
      { code: 'data_imported_list', params: {} },
      { code: 'opportunities_catalog', params: { count: 1 } },
      { code: 'opportunities_organizer_program', params: { count: 1 } },
      { code: 'program_no_other_eligibility_limits', params: { count: 1 } },
      { code: 'program_no_deadline', params: { count: 1 } },
      { code: 'program_no_prep', params: { count: 1 } },
    ]);
    // 这些英文句子（以及上一轮的假设句子）不经导入视图交给页面。
    const json = JSON.stringify(v);
    for (const sentence of [SIM_NOTE_IMPORTED, BASELINE_NOTES.d_tie_imported, BASELINE_NOTES.simulation_imported]) expect(json).not.toContain(sentence);
    for (const fragment of ['Students come from the anonymous list', 'Catalog opportunities are real listings', 'Your own program is described by you']) {
      expect(json).not.toContain(fragment);
    }
    // 只有目录机会时不说自办项目；代码清单不重复。
    const onlyCatalog = withOrganizerInputs(Array.from({ length: 12 }, (_, k) => variedRow(k)), { opportunities: [catalogLike] });
    expect(runImportedWhatIf(onlyCatalog, defaultWhatIfInput(onlyCatalog)).assumption_codes.map((n) => n.code)).toEqual(['data_imported_list', 'opportunities_catalog']);
    expect(new Set(IMPORTED_NOTE_CODES).size).toBe(IMPORTED_NOTE_CODES.length);
  });
});

// ───────────────────────────── 基线对比单独计算 ─────────────────────────────

describe('runImportedBaselines：基线对比从 runImportedWhatIf 里拆出来', () => {
  const s = withOrganizerInputs(Array.from({ length: 30 }, (_, k) => variedRow(k)));

  it('runImportedWhatIf 不再含基线对比；runImportedBaselines 的 joint 行与 What-if 的结果一致', () => {
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    expect('baselines' in v).toBe(false);
    const b = runImportedBaselines(s, defaultWhatIfInput(s));
    expect(b.status).toBe('ok');
    if (b.status !== 'ok') return;
    expect(b.baselines.rows.map((r) => r.id)).toEqual(['A_eligibility_only', 'B_student_side', 'C_organizer_side', 'D_coordinated', 'joint']);
    const joint = b.baselines.rows.find((r) => r.id === 'joint')!;
    expect(joint.verified).toMatchObject({ R1_count: v.R1_count, G: v.G, L: v.L, N: v.N, total_usd: v.cost.total_usd });
    // 各行只有对数与成本，没有学生数。
    expect(JSON.stringify(b)).not.toMatch(/"students/);
  });

  it('设置不合法 → not_available（与 What-if 的 input_errors 相同的情形）', () => {
    const bad = { ...defaultWhatIfInput(s), mode: 'tradeoff' as const, lossCap: null };
    expect(runImportedWhatIf(s, bad).input_errors.length).toBeGreaterThan(0);
    expect(runImportedBaselines(s, bad)).toEqual({ status: 'not_available' });
  });

  it('学生数 × 机会数超过上限 → too_large（不计算）；上限取值是整数', () => {
    expect(Number.isInteger(IMPORTED_BASELINE_PAIR_LIMIT) && IMPORTED_BASELINE_PAIR_LIMIT > 0).toBe(true);
    expect(runImportedBaselinesWithLimit(s, defaultWhatIfInput(s), [], 29)).toEqual({ status: 'too_large', pairs: 30, limit: 29 });
    expect(runImportedBaselinesWithLimit(s, defaultWhatIfInput(s), [], 30).status).toBe('ok');
    // 在任何重计算之前判断：措施数超过求解器能处理的上限也不会被算到（这里用一个 31 项措施、本来要算很久的场景只看返回）。
    const huge = { ...s, interventions: Array.from({ length: 31 }, (_, k) => ({ ...s.interventions[0], id: `x-${k}` })) };
    expect(runImportedBaselinesWithLimit(huge, { ...defaultWhatIfInput(huge) }, [], 1)).toEqual({ status: 'too_large', pairs: 30, limit: 1 });
  });

  it('只给导入的名单用：示例场景抛错', () => {
    expect(() => runImportedBaselines(DL, defaultWhatIfInput(DL))).toThrow(/imported lists/);
  });

  it('不给各做法自己声称的可达对数（claimed_reachable），也不给带声称计数的说明（D 每一轮、截断时保留 / 跳过）', () => {
    const b = runImportedBaselines(s, defaultWhatIfInput(s));
    if (b.status !== 'ok') throw new Error(b.status);
    const json = JSON.stringify(b);
    expect(json).not.toContain('claimed_reachable');
    for (const r of b.baselines.rows) {
      expect(Object.keys(r).sort()).toEqual(
        [
          'id',
          'label',
          'description',
          'executable',
          'failed_checks',
          'verified',
          'repaired',
          'soft_requirements_met',
          'soft_label',
          'coordination',
          'coordination_label',
          'optimality_not_proven',
        ].sort(),
      );
      if (r.repaired) expect(r.repaired.note).toBe('');
    }
    expect(b.baselines.notes.some((n) => n.startsWith('Baseline D round'))).toBe(false);
    expect(b.baselines.notes.some((n) => /rejected \d+ support combinations/.test(n))).toBe(false);
    expect(json).not.toMatch(/kept \d+ pairs?, skipped/);
    // 原始的基线输出里确实有这些句子（这条测试不是空检查），不给的条数记在 withheld_note_count。
    const raw = compareBaselines(s);
    expect(raw.notes.some((n) => n.startsWith('Baseline D round'))).toBe(true);
    expect(b.baselines.withheld_note_count).toBeGreaterThanOrEqual(raw.notes.filter((n) => n.startsWith('Baseline D round')).length);
    // 带数字、但数字是轮数 / 上限的说明照常给。
    for (const n of b.baselines.notes.filter((x) => /\d/.test(x))) expect(n, n).toMatch(/^Baseline D (converged after|did not converge|: (more than|some pairs had more than))/);
  });

  it('50 名学生、1 个自办项目、3 人年级不够：从基线视图里看不出 47（符合资格的对数）或 3（不合格的人数）', () => {
    const rows: RosterRow[] = [
      ...Array.from({ length: 3 }, () => ({ ...READY, grade: '8' })),
      ...Array.from({ length: 20 }, () => ({ ...READY, devices: 'smartphone;home_internet' })),
      ...Array.from({ length: 27 }, () => ({ ...READY })),
    ];
    const one = withOrganizerInputs(rows, {
      measures: [{ type: 'device', device: 'laptop', quantity: 5, unit_cost_usd: 20 }],
      budget_usd: 1000,
    });
    expect(one.students).toHaveLength(50);
    // 不保护的基线里，A（只看资格）声称的就是符合资格的对数 47——正是要藏起来的数。
    const raw = compareBaselines(one);
    expect(raw.rows.find((r) => r.id === 'A_eligibility_only')!.claimed_reachable).toBe(47);
    const b = runImportedBaselines(one, defaultWhatIfInput(one));
    if (b.status !== 'ok') throw new Error(b.status);
    // 复核后的数也受保护：现在可达 27（其余 23 人）照常；借出 5 台笔记本后新增 5 个对是小组，G 不显示，
    // R1 = 32 也不显示（27 已显示，32 − 27 就是那 5 人），成本 = 5 × $20 也不显示。
    expect(b.baselines.rows.find((r) => r.id === 'A_eligibility_only')!.verified).toMatchObject({
      R1_count: { kind: 'exact', count: 27 },
      G: { kind: 'exact', count: 0 },
    });
    expect(b.baselines.rows.find((r) => r.id === 'joint')!.verified).toEqual({
      R1_count: { kind: 'suppressed' },
      G: { kind: 'suppressed' },
      L: { kind: 'exact', count: 0 },
      N: { kind: 'suppressed' },
      total_usd: { kind: 'suppressed' },
    });
    expect(compareBaselines(one).rows.find((r) => r.id === 'joint')!.verified).toMatchObject({ R1_count: 32, G: 5 });
    // 视图里所有数字（除了协调的轮数与轮数上限）都不是 47 或 3；说明里也没有。
    const numbers: number[] = [];
    const collect = (v: unknown, key = ''): void => {
      if (key === 'coordination') return;
      if (typeof v === 'number') numbers.push(v);
      else if (Array.isArray(v)) v.forEach((x) => collect(x));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collect(x, k);
    };
    collect(b.baselines.rows);
    expect(numbers).not.toContain(47);
    expect(numbers).not.toContain(3);
    const text = [...b.baselines.notes, ...b.baselines.rows.flatMap((r) => [r.description, r.soft_label, r.repaired?.note ?? ''])].join('\n');
    expect(text).not.toMatch(/\b47\b/);
    expect(text).not.toMatch(/\b3 (pairs?|students?|reachable|allocated)/);
  });

  it('提到所选公平底线的说明一律不给（这里不求解，比 What-if 更保守）', () => {
    const b = runImportedBaselines(s, { ...defaultWhatIfInput(s), fairnessFloorIds: [LOW_INCOME.id] }, [LOW_INCOME]);
    if (b.status !== 'ok') throw new Error(b.status);
    const text = JSON.stringify([b.baselines.notes, b.baselines.rows.map((r) => r.repaired?.note ?? '')]);
    expect(text).not.toContain(`\\"${LOW_INCOME.label}\\"`);
    expect(text).not.toContain(`\\"${LOW_INCOME.id}\\"`);
  });
});

// ───────────────────────────── 验收 1：8 名学生 ─────────────────────────────

describe('验收 1：8 名学生的名单，任何分组格子都不显示数字', () => {
  const rows: RosterRow[] = [
    READY,
    { ...READY, self_reported_status: 'high_school_student;low_income' },
    { ...READY, devices: 'smartphone', self_reported_status: 'high_school_student;low_income' },
    { ...READY, transport: 'none', self_reported_status: 'high_school_student;first_generation' },
    { ...READY, grade: '7', self_reported_status: 'middle_school_student;low_income' },
    { ...READY, budget_usd: '0' },
    { ...READY, devices: '' },
    { ...READY, grade: '', state: 'NY', self_reported_status: '' },
  ];
  const scenarios: [string, Scenario][] = [
    ['示例场景的机会与措施（含待审批措施）+ 主办方描述的项目', withSampleInputs(importRows(rows), [program()])],
    ['主办方描述的项目 + 主办方填的三项措施', withOrganizerInputs(rows)],
  ];
  const inputs: [string, (s: Scenario) => WhatIfInput][] = [
    ['默认 + 低收入底线', (s) => ({ ...defaultWhatIfInput(s), fairnessFloorIds: [LOW_INCOME.id] })],
    ['做不到的要求（INFEASIBLE，有替代方案）', (s) => ({ ...defaultWhatIfInput(s), minGain: 99, fairnessFloorIds: [LOW_INCOME.id], minRatioOverrides: { [LOW_INCOME.id]: 1 } })],
  ];

  for (const [name, s] of scenarios) {
    it(`${name}：障碍汇总的每个表格格子（含「现在可达」）都不显示；分组表里没有任何计数；总数行照常`, () => {
      const raw = tallyBarriers(s).summary;
      expect(smallCountsIn(raw).length, '未保护的汇总里确实有小组人数').toBeGreaterThan(0);
      const b = summarizeImportedBarriers(s);
      expect(b.all_suppressed).toBe(true);
      // 总数行：名单的大小（学生数、对数）照常显示；「现在可达的对数」（= What-if 的 R0_count）是名单级总数，也不显示。
      expect(solveJoint(s).R0.length, '未保护时现在可达是一个小组').toBeGreaterThan(0);
      expect([b.student_count, b.pair_count, b.R0_count]).toEqual([8, 8 * s.opportunities.length, { kind: 'suppressed' }]);
      expect(b.summary.reachable_now).toEqual({ kind: 'suppressed' });
      const tables = groupedBarrierTables(b);
      const cells = cellsIn(tables);
      expect(cells.length).toBeGreaterThan(100);
      expect(cells.every((c) => c.kind === 'suppressed')).toBe(true);
      const { numbers, strings } = numbersAndStrings(tables);
      expect(numbers).toEqual([]);
      for (const str of strings) if (/\d/.test(str)) expect(FIXED_TEXTS.has(str), str).toBe(true);
    });

    for (const [inputName, makeInput] of inputs) {
      it(`${name}，${inputName}：What-if 的分组格子（公平底线各行、仍未覆盖的各原因）都不显示，文字里也不提这个群体`, () => {
        const input = makeInput(s);
        const raw = computeWhatIf(s, input, [LOW_INCOME]).view;
        const v = runImportedWhatIf(s, input, [LOW_INCOME]);
        expect(v.all_suppressed).toBe(true);
        expect(v.status).toBe(raw.status);
        const tables = groupedWhatIfTables(v);
        const cells = cellsIn(tables);
        expect(cells.length).toBeGreaterThan(7);
        expect(cells.every((c) => c.kind === 'suppressed')).toBe(true);
        expect(v.uncovered?.reasons.map((r) => r.kind)).toEqual(['revoked', 'eligibility', 'device', 'transport', 'cost', 'time', 'unknown']);
        expect(v.uncovered?.reasons.every((r) => r.cause === null)).toBe(true);
        expect(numbersAndStrings(tables).numbers).toEqual([]);
        // 未保护的视图里底线的人数确实是小组；受保护的视图里任何文字都不提这个群体（标签与 id 都不出现在句子里）。
        expect(raw.fairness[0].eligible_members).toBeLessThan(10);
        const texts = JSON.stringify({ ...v, fairness: [], alternative: v.alternative ? { ...v.alternative, fairness: [] } : null, conditional: v.conditional ? { ...v.conditional, fairness: [] } : null });
        // 句子里的引号在 JSON 里是 \"，所以按转义后的写法查。
        expect(texts).not.toContain(`\\"${LOW_INCOME.label}\\"`);
        expect(texts).not.toContain(`\\"${LOW_INCOME.id}\\"`);
        expect(JSON.stringify(raw)).toContain(`\\"${LOW_INCOME.id}\\"`);
        // INFEASIBLE 时求解器的说明与替代方案的说明提到了这个群体的人数，被拿掉了。
        if (v.status === 'INFEASIBLE') expect(v.withheld_text_count).toBeGreaterThan(0);
        // 名单级的方案总数也不显示（名单不到 10 人）；金额只有不带出人数时才显示。
        const SUP = { kind: 'suppressed' };
        expect([v.R0_count, v.R1_count, v.G, v.L, v.N, v.uncovered?.pairs]).toEqual([SUP, SUP, SUP, SUP, SUP, SUP]);
        expect(v.selected.every((x) => x.students_served.kind === 'suppressed')).toBe(true);
        const perStudentCost = raw.selected.some((x) => x.per_student_usd > 0);
        expect(v.cost.total_usd).toEqual(perStudentCost ? SUP : { kind: 'exact', usd: raw.cost.total_usd });
        expect(v.cost.fixed_usd).toBe(raw.cost.fixed_usd);
        // 底线只显示是否达到，与未保护的结论相同。
        expect(v.fairness.map((r) => r.satisfied)).toEqual(raw.fairness.map((r) => r.satisfied));
      });
    }
  }
});

// ───────────────────────────── 验收 2：50 名学生 ─────────────────────────────

describe('验收 2：50 名学生的名单，结果与同样输入的示例式场景相同（求解器、验证器不变）', () => {
  const rows = importRows(Array.from({ length: 50 }, (_, k) => variedRow(k)));
  const SIM = /^Simulated results based on /;
  const comparable = (r: JointResult) => ({ ...r, notes: r.notes.filter((n) => !SIM.test(n)) });
  const cases: [string, Scenario][] = [
    ['CSV → importRoster → 示例场景 device-loan 的机会、措施（含待审批）、预算与时段表', withSampleInputs(rows)],
    [
      'CSV → importRoster → buildImportedScenario（主办方描述的项目 + 三项措施）',
      withOrganizerInputs(Array.from({ length: 50 }, (_, k) => variedRow(k))),
    ],
  ];

  for (const [name, imported] of cases) {
    const sample = sampleStyle(imported);

    it(`${name}：两个场景除 origin / is_sample 外相同`, () => {
      expect([imported.is_sample, imported.origin, sample.is_sample, sample.origin]).toEqual([false, 'imported', true, undefined]);
      const { is_sample: _a, origin: _b, ...restImported } = imported;
      const { is_sample: _c, origin: _d, ...restSample } = sample;
      void [_a, _b, _c, _d];
      expect(restSample).toEqual(restImported);
    });

    const optionCases: [string, SolveOptions][] = [
      ['protect', {}],
      ['protect + 低收入底线', { fairness_floors: [LOW_INCOME] }],
      ['最低新增目标', { min_gain: 3 }],
    ];
    for (const [optName, options] of optionCases) {
      it(`${name}，${optName}：solveJoint 与 verifyPlan 的结果相同（状态、选中措施、分配、R0 / R1 / G / L / N、成本），只差模拟说明的措辞`, () => {
        const a = solveJoint(imported, options);
        const b = solveJoint(sample, options);
        expect(a.status).not.toBe('UNSUPPORTED_INPUT');
        expect(comparable(a)).toEqual(comparable(b));
        expect(a.notes.find((n) => SIM.test(n))).toContain('imported anonymous list');
        expect(b.notes.find((n) => SIM.test(n))).toContain('sample data');
        expect(verifyPlan(imported, a, options)).toEqual(verifyPlan(sample, b, options));
        // INFEASIBLE 的主结果是空方案，本来就不满足主办方的要求（复核不通过是预期的）。
        if (a.status !== 'INFEASIBLE') expect(verifyPlan(imported, a, options).passed).toBe(true);
      });
    }

    it(`${name}：runImportedWhatIf 与示例式场景的 runWhatIf 的方案总数相同`, () => {
      const input = { ...defaultWhatIfInput(sample), fairnessFloorIds: [LOW_INCOME.id] };
      const v = runImportedWhatIf(imported, input, [LOW_INCOME]);
      const w = runWhatIf(sample, input, [LOW_INCOME]);
      expect(v.all_suppressed).toBe(false);
      // 名单级总数受保护：显示出来的与示例式视图相同；状态、复核、选中的措施与固定成本照常相同。
      const same = (p: { kind: string; count?: number; usd?: number } | null, raw: number | null, what: string) => {
        if (p !== null && p.kind === 'exact') expect(p.count ?? p.usd, what).toBe(raw);
      };
      expect([v.status, v.verification.passed, v.verification.checks.map((c) => [c.name, c.passed])]).toEqual([
        w.status,
        w.verification.passed,
        w.verification.checks.map((c) => [c.name, c.passed]),
      ]);
      same(v.R0_count, w.R0_count, 'R0');
      same(v.R1_count, w.R1_count, 'R1');
      same(v.G, w.G, 'G');
      same(v.L, w.L, 'L');
      same(v.N, w.N, 'N');
      same(v.uncovered!.pairs, w.uncovered!.pairs, 'uncovered');
      same(v.cost.total_usd, w.cost.total_usd, 'total_usd');
      expect(v.cost.fixed_usd).toBe(w.cost.fixed_usd);
      expect(v.selected.map((x) => x.id)).toEqual(w.selected.map((x) => x.id));
      v.selected.forEach((x, k) => same(x.students_served, w.selected[k].students_served, `served ${x.id}`));
      expect(v.capacity_usage.map((c) => c.id)).toEqual(w.capacity_usage.map((c) => c.id));
      // 导入名单的 What-if 不含基线对比；单独算的 runImportedBaselines 与示例式场景的基线各行相同（同一份选项）。
      expect('baselines' in v).toBe(false);
      const b = runImportedBaselines(imported, input, [LOW_INCOME]);
      if (b.status !== 'ok') throw new Error(b.status);
      // 复核后的数相同；导入视图没有各做法自己声称的对数（claimed_reachable）。
      const rowsOf = (rows: { id: string; executable: boolean; soft_requirements_met: boolean | null }[]) =>
        rows.map((r) => [r.id, r.executable, r.soft_requirements_met]);
      expect(rowsOf(b.baselines.rows)).toEqual(rowsOf(w.baselines!.rows));
      b.baselines.rows.forEach((r, k) => {
        const raw = w.baselines!.rows[k].verified;
        if (r.verified === null || raw === null) return expect(r.verified === null).toBe(raw === null);
        same(r.verified.R1_count, raw.R1_count, `${r.id} R1`);
        same(r.verified.G, raw.G, `${r.id} G`);
        same(r.verified.total_usd, raw.total_usd, `${r.id} cost`);
      });
      expect(JSON.stringify(b)).not.toContain('claimed_reachable');
      // 只有一个机会时，「没有任何可达机会的学生数」与「仍未覆盖」同一批学生，结论相同；多个机会时另外受保护。
      const none = v.uncovered!.students_with_none_reachable;
      if (imported.opportunities.length === 1) expect(none.kind).toBe(v.uncovered!.pairs.kind);
      if (none.kind === 'exact') expect(none.count).toBe(w.uncovered!.students_with_none_reachable);
      // 显示出来的分组格子与示例式视图的数字一致。
      v.fairness.forEach((row, k) => {
        if (row.eligible_members.kind === 'exact') expect(row.eligible_members.count).toBe(w.fairness[k].eligible_members);
        if (row.covered_members.kind === 'exact') expect(row.covered_members.count).toBe(w.fairness[k].covered_members);
        expect(row.satisfied).toBe(w.fairness[k].satisfied);
      });
      for (const r of v.uncovered!.reasons) {
        const raw = w.uncovered!.reasons.find((x) => x.kind === r.kind);
        if (r.pairs.kind === 'exact') expect(r.pairs.count).toBe(raw?.pairs ?? 0);
      }
    });

    it(`${name}：两份报告对同一组对的结论一致（一份不显示的数字不能从另一份读出来）`, () => {
      const p = summarizeImportedBarriers(imported);
      for (const input of [defaultWhatIfInput(imported), { ...defaultWhatIfInput(imported), fairnessFloorIds: [LOW_INCOME.id] }]) {
        const v = runImportedWhatIf(imported, input, [LOW_INCOME]);
        const reason = (k: string) => v.uncovered!.reasons.find((r) => r.kind === k)!.pairs;
        // 总数行的「现在可达的对数」、表里的「现在可达」与 What-if 的 R0 是同一格：结论与数字都相同。
        expect(p.R0_count).toEqual(v.R0_count);
        expect(p.summary.reachable_now).toEqual(v.R0_count);
        // 不符合资格的对永远不可达：「因资格仍未覆盖」= 障碍汇总的 not_eligible 行，结论相同。
        expect(reason('eligibility')).toEqual(p.eligibility.find((r) => r.status === 'not_eligible')!.pairs);
        // 空方案（INFEASIBLE）时方案后的障碍 = 方案前的障碍：各类障碍的结论也相同。
        if (v.status === 'INFEASIBLE') {
          for (const k of ['device', 'transport', 'cost', 'time'] as const) {
            expect(reason(k), k).toEqual(p.barrier_rows.find((r) => r.key === k)!.affected_pairs);
          }
          expect(reason('unknown')).toEqual(p.summary.reachability_unknown);
        }
      }
    });

    it(`${name}：受保护的障碍汇总里显示出来的格子与示例式汇总的数字一致`, () => {
      const p = summarizeImportedBarriers(imported);
      const raw = summarizeBarriers(sample);
      expect([p.pair_count, p.student_count, p.opportunity_count]).toEqual([raw.pair_count, raw.student_count, raw.opportunity_count]);
      p.eligibility.forEach((row, k) => {
        if (row.pairs.kind === 'exact') expect(row.pairs.count).toBe(raw.eligibility[k].pairs);
      });
      p.barrier_rows.slice(0, 4).forEach((row, k) => {
        if (row.affected_pairs.kind === 'exact') expect(row.affected_pairs.count).toBe(raw.barrier_rows[k].affected_pairs);
      });
      // 有显示的，也有不显示的。
      const cells = cellsIn(groupedBarrierTables(p));
      expect(cells.some((c) => c.kind === 'exact')).toBe(true);
      expect(cells.some((c) => c.kind === 'suppressed')).toBe(true);
      // 显示的格子只给对数，不给学生数；背后的学生数（只用来判断）一定是 0 或不少于 10。
      expect(cells.every((c) => !('students' in c))).toBe(true);
      const { cells: protection, suppressed } = protectBarrierCells(imported);
      for (const c of protection) if (c.role === 'cell' && !suppressed.has(c.id)) expect(c.students.size === 0 || c.students.size >= 10, c.id).toBe(true);
    });
  }
});

// ───────────────────────────── 规则在报告里的用法 ─────────────────────────────

describe('障碍汇总：互补抑制', () => {
  it('资格三行加起来是全部对：不显示的两行合计 8 人（小组）→ 第三行也不显示；能用它算出来的格子（现在可达、组队 / 材料的 eligible 列）一并不显示', () => {
    const rows: RosterRow[] = [
      ...Array.from({ length: 22 }, () => READY),
      ...Array.from({ length: 5 }, () => ({ ...READY, grade: '7' })),
      ...Array.from({ length: 3 }, () => ({ ...READY, grade: '' })),
    ];
    const s = withOrganizerInputs(rows);
    const raw = tallyBarriers(s).summary;
    expect(raw.eligibility.map((r) => r.pairs)).toEqual([22, 5, 3]);
    const p = summarizeImportedBarriers(s);
    expect(p.all_suppressed).toBe(false);
    expect(p.eligibility.map((r) => r.pairs.kind)).toEqual(['suppressed', 'suppressed', 'suppressed']);
    expect(p.summary.not_eligible.kind).toBe('suppressed');
    // 「现在可达」（= 总数行的 R0_count = What-if 的 R0）：其余 8 人合计是小组，所以两处都不显示；「无法判断」（3 人）不显示。
    expect(p.R0_count).toEqual({ kind: 'suppressed' });
    expect(p.summary.reachable_now.kind).toBe('suppressed');
    expect(p.summary.reachability_unknown.kind).toBe('suppressed');
    expect(p.other_demands.team_requirement.find((r) => r.status === 'not_recorded')!.eligible_pairs.kind).toBe('suppressed');
    expect(p.other_demands.materials.find((r) => r.band === 'none')!.eligible_pairs.kind).toBe('suppressed');
    // 整份名单的总数、与资格无关的整列照常显示。
    expect([p.pair_count, p.student_count]).toEqual([30, 30]);
    expect(p.participation.rows.find((r) => r.format === 'in_person')!.pairs).toEqual({ kind: 'exact', count: 30 });
  });

  it('只有一行小：再抑制人数最少的非 0 行（不是最大的那行）', () => {
    const rows: RosterRow[] = [
      ...Array.from({ length: 30 }, () => READY),
      ...Array.from({ length: 15 }, () => ({ ...READY, grade: '7' })),
      ...Array.from({ length: 5 }, () => ({ ...READY, grade: '' })),
    ];
    const p = summarizeImportedBarriers(withOrganizerInputs(rows));
    expect(p.eligibility.map((r) => r.pairs)).toEqual([{ kind: 'exact', count: 30 }, { kind: 'suppressed' }, { kind: 'suppressed' }]);
  });

  it('不显示的余数也受保护：线下项目 30 对 = 交通受限 10 + 没填 0 + 交通可靠（不显示）20 → 都显示；可靠只有 5 人时受限那格不显示', () => {
    const ok = summarizeImportedBarriers(
      withOrganizerInputs([...Array.from({ length: 20 }, () => READY), ...Array.from({ length: 10 }, () => ({ ...READY, transport: 'limited' }))]),
    );
    const inPerson = (b: ProtectedBarrierSummary) => b.participation.rows.find((r) => r.format === 'in_person')!;
    expect(inPerson(ok).transport_limited_or_none).toEqual({ kind: 'exact', count: 10 });
    const small = summarizeImportedBarriers(
      withOrganizerInputs([...Array.from({ length: 5 }, () => READY), ...Array.from({ length: 25 }, () => ({ ...READY, transport: 'limited' }))]),
    );
    expect(inPerson(small).transport_limited_or_none).toEqual({ kind: 'suppressed' });
  });
});

describe('障碍汇总：按学生人数，不按对数', () => {
  const online = (n: number, title: string) =>
    program({ ...PROGRAM_INPUT, title, format: 'online', requires_paid_travel: null, city: null, state: null, fee_usd: 0 }, n);
  const rows: RosterRow[] = [...Array.from({ length: 24 }, () => READY), ...Array.from({ length: 6 }, () => ({ ...READY, devices: 'smartphone;home_internet' }))];

  it('两个机会：6 名没有笔记本的学生 = 12 个对（≥ 10），仍按 6 人不显示', () => {
    const s = withOrganizerInputs(rows, { opportunities: [online(1, 'A'), online(2, 'B')] });
    const raw = tallyBarriers(s).summary;
    expect(raw.barrier_rows.find((r) => r.key === 'device')!.affected_pairs).toBe(12);
    const p = summarizeImportedBarriers(s);
    expect(p.barrier_rows.find((r) => r.key === 'device')!.affected_pairs).toEqual({ kind: 'suppressed' });
    expect(p.pair_count).toBe(60);
  });

  it('一个机会、12 名没有笔记本的学生：显示 12 个对（只给对数）', () => {
    const s = withOrganizerInputs([...Array.from({ length: 18 }, () => READY), ...Array.from({ length: 12 }, () => ({ ...READY, devices: 'smartphone' }))], {
      opportunities: [online(1, 'A')],
    });
    expect(summarizeImportedBarriers(s).barrier_rows.find((r) => r.key === 'device')!.affected_pairs).toEqual({ kind: 'exact', count: 12 });
  });

  it('M1：同一批对的对数与学生数不同时给出——两个机会、3 人在两个机会上都不合格，从视图里算不出这 3 人', () => {
    // 30 名学生：12 人 10 年级、3 人 8 年级、15 人 11–12 年级；自办项目收 9–12 年级，另一个机会只收 11–12 年级。
    // 不合格的对：自办项目 3 + 另一个机会 15 = 18 个对，来自 15 名学生 → 若同时给出 18 与 15，一减就是「两个都不合格」的 3 人。
    const juniors = program({ ...PROGRAM_INPUT, title: 'Upper grades lab', grade_min: 11, grade_max: 12 }, 2);
    const rows: RosterRow[] = [
      ...Array.from({ length: 12 }, () => ({ ...READY, grade: '10' })),
      ...Array.from({ length: 3 }, () => ({ ...READY, grade: '8' })),
      ...Array.from({ length: 15 }, (_, k) => ({ ...READY, grade: k % 2 === 0 ? '11' : '12' })),
    ];
    const s = withOrganizerInputs(rows, { opportunities: [program(), juniors] });
    // 未保护的数字确实构成这个陷阱。
    const { cells } = tallyBarriers(s);
    const ne = cells.get(BARRIER_CELL.eligibility('not_eligible', 'pairs'))!;
    expect([ne.size, new Set([...ne].map((p) => Math.floor(p / 2))).size]).toEqual([18, 15]);
    const raw = computeWhatIf(s, defaultWhatIfInput(s)).view;
    expect(raw.uncovered!.students_with_none_reachable).toBe(3);

    const b = summarizeImportedBarriers(s);
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    // 障碍汇总只给对数（不合格 18 个对可以显示），两份视图里任何格子都没有学生数。
    expect(b.eligibility.find((r) => r.status === 'not_eligible')!.pairs).toEqual({ kind: 'exact', count: 18 });
    for (const view of [b, v]) {
      expect(cellsIn(view).every((c) => !('students' in c)), 'no per-cell student counts').toBe(true);
      expect(JSON.stringify(view)).not.toMatch(/"students"\s*:/);
    }
    // What-if 不给「至少有一对没覆盖的学生数」与「仍有可达机会的人数」；「没有任何可达机会的学生数」（3）有两个机会时受保护。
    expect(Object.keys(v.uncovered!).sort()).toEqual(['pairs', 'reasons', 'students_with_none_reachable']);
    expect(v.uncovered!.students_with_none_reachable).toEqual({ kind: 'suppressed' });
    // 「因资格仍未覆盖」也只给对数，与障碍汇总同一个数。
    expect(v.uncovered!.reasons.find((r) => r.kind === 'eligibility')!.pairs).toEqual({ kind: 'exact', count: 18 });
    // 两份视图里出现的学生数只有整份名单的总数（30），没有 15，也没有 3。
    const studentNumbers = [b.student_count, v.student_count];
    expect(studentNumbers).toEqual([30, 30]);
    expect(numbersAndStrings({ b, v }).numbers.some((s) => /(students|members)[^=]*=(15|3)$/.test(s))).toBe(false);
  });

  it('tallyBarriers 的每个格子：背后的对数等于 BarrierSummary 里的数字（示例场景与导入的名单都一样）', () => {
    const imported = withOrganizerInputs(Array.from({ length: 40 }, (_, k) => variedRow(k)), {
      opportunities: [program(), online(2, 'B')],
    });
    for (const s of [...SCENARIOS.map((e) => e.scenario), imported]) {
      const { summary, cells } = tallyBarriers(s);
      const size = (id: string) => cells.get(id)?.size ?? 0;
      for (const row of summary.eligibility) {
        for (const col of ['pairs', 'with_unresolved_barrier', 'could_become_reachable', 'not_removable'] as const) {
          expect(size(BARRIER_CELL.eligibility(row.status, col)), `${s.id} ${row.status}.${col}`).toBe(row[col]);
        }
      }
      for (const row of summary.eligibility_detail) {
        expect(size(BARRIER_CELL.detail(row.requirement_type, 'not_eligible_pairs'))).toBe(row.not_eligible_pairs);
        expect(size(BARRIER_CELL.detail(row.requirement_type, 'unknown_pairs'))).toBe(row.unknown_pairs);
      }
      for (const row of summary.barrier_rows) {
        expect(size(BARRIER_CELL.barrier(row.key, 'affected_pairs'))).toBe(row.affected_pairs);
        expect(size(BARRIER_CELL.barrier(row.key, 'removable_by_approved_measure'))).toBe(row.removable_by_approved_measure);
        expect(size(BARRIER_CELL.barrier(row.key, 'not_removable'))).toBe(row.not_removable);
        for (const r of row.not_removable_by_reason) expect(size(BARRIER_CELL.reason(row.key, r.reason))).toBe(r.pairs);
      }
      for (const row of summary.participation.rows) {
        expect(size(BARRIER_CELL.format(row.format, 'pairs'))).toBe(row.pairs);
        for (const col of ['transport_limited_or_none', 'transport_not_recorded', 'home_internet_not_listed', 'devices_not_recorded'] as const) {
          if (row[col] !== undefined) expect(size(BARRIER_CELL.format(row.format, col))).toBe(row[col]);
        }
      }
      for (const row of summary.other_demands.team_requirement) {
        expect(size(BARRIER_CELL.team(row.status, 'pairs'))).toBe(row.pairs);
        expect(size(BARRIER_CELL.team(row.status, 'eligible_pairs'))).toBe(row.eligible_pairs);
      }
      for (const row of summary.other_demands.materials) {
        expect(size(BARRIER_CELL.materials(row.band, 'pairs'))).toBe(row.pairs);
        expect(size(BARRIER_CELL.materials(row.band, 'eligible_pairs'))).toBe(row.eligible_pairs);
      }
      const sm = summary.summary;
      for (const col of ['reachable_now', 'reachability_unknown', 'with_unresolved_barrier', 'with_barrier_resolved_by_existing_support', 'could_become_reachable'] as const) {
        expect(size(BARRIER_CELL.summary(col)), `${s.id} summary.${col}`).toBe(sm[col]);
      }
      for (const c of sm.reachability_unknown_by_category) expect(size(BARRIER_CELL.missing(c.category))).toBe(c.pairs);
    }
  });
});

describe('What-if：公平底线的比例与小群体', () => {
  // 线上、免费、每周 2 小时、需要笔记本、没有年级要求的项目：缺笔记本是唯一可能的障碍。
  const onlineProgram = program({ ...PROGRAM_INPUT, format: 'online', requires_paid_travel: null, city: null, state: null, fee_usd: 0, hours_per_week: 2, grade_min: null, grade_max: null });
  const LI = { ...READY, self_reported_status: 'high_school_student;low_income' };
  const LI_NO_LAPTOP = { ...LI, devices: 'smartphone;home_internet' };
  const loan = (quantity: number | 'unlimited') => [{ type: 'device' as const, device: 'laptop' as const, quantity, unit_cost_usd: 10 }];
  const input = (s: Scenario, extra: Partial<WhatIfInput> = {}) => ({ ...defaultWhatIfInput(s), fairnessFloorIds: [LOW_INCOME.id], ...extra });

  it('分子、分母都显示 → 比例显示（20 名低收入学生全部覆盖：100%）', () => {
    const rows = [...Array.from({ length: 10 }, () => LI), ...Array.from({ length: 10 }, () => LI_NO_LAPTOP), ...Array.from({ length: 20 }, () => READY)];
    const s = withOrganizerInputs(rows, { opportunities: [onlineProgram], measures: loan('unlimited') });
    const row = runImportedWhatIf(s, input(s), [LOW_INCOME]).fairness[0];
    expect(row).toEqual({
      floor_id: LOW_INCOME.id,
      label: LOW_INCOME.label,
      basis: LOW_INCOME.basis,
      min_ratio_percent: 50,
      satisfied: true,
      eligible_members: { kind: 'exact', count: 20 },
      covered_members: { kind: 'exact', count: 20 },
      ratio: { kind: 'exact', percent: 100 },
      max_coverable: { kind: 'exact', count: 20 },
    });
  });

  it('分子与分母之差是小组（只借出 3 台：13 / 20，没覆盖的 7 人）→ 分子与比例不显示，分母与上界照常', () => {
    const rows = [...Array.from({ length: 10 }, () => LI), ...Array.from({ length: 10 }, () => LI_NO_LAPTOP), ...Array.from({ length: 20 }, () => READY)];
    const s = withOrganizerInputs(rows, { opportunities: [onlineProgram], measures: loan(3) });
    const raw = computeWhatIf(s, input(s), [LOW_INCOME]).view.fairness[0];
    expect([raw.eligible_members, raw.covered_members]).toEqual([20, 13]);
    const v = runImportedWhatIf(s, input(s), [LOW_INCOME]);
    expect(v.fairness[0]).toMatchObject({
      satisfied: true,
      eligible_members: { kind: 'exact', count: 20 },
      covered_members: { kind: 'suppressed' },
      ratio: { kind: 'suppressed' },
      max_coverable: { kind: 'exact', count: 20 },
    });
    // 导入视图的复核只有名称、标签与是否通过（不给 detail）。
    expect(Object.keys(v.verification.checks.find((c) => c.name === 'fairness')!).sort()).toEqual(['label', 'name', 'passed']);
  });

  it('小群体（6 名低收入学生）：只显示是否达到底线；求解器照样执行底线', () => {
    const rows = [...Array.from({ length: 6 }, () => LI_NO_LAPTOP), ...Array.from({ length: 24 }, () => READY)];
    const s = withOrganizerInputs(rows, { opportunities: [onlineProgram], measures: loan('unlimited'), budget_usd: 1000 });
    const strict = { minRatioOverrides: { [LOW_INCOME.id]: 1 } };
    const met = runImportedWhatIf(s, input(s, strict), [LOW_INCOME]);
    expect(met.status).toBe('OPTIMAL');
    expect(met.fairness[0]).toEqual({
      floor_id: LOW_INCOME.id,
      label: LOW_INCOME.label,
      basis: LOW_INCOME.basis,
      min_ratio_percent: 100,
      satisfied: true,
      eligible_members: { kind: 'suppressed' },
      covered_members: { kind: 'suppressed' },
      ratio: { kind: 'suppressed' },
      max_coverable: { kind: 'suppressed' },
    });
    // 新增的 6 个对正好是这 6 名学生：名单级的 G 也是小组，不显示（求解器照样帮了他们）。
    expect(met.G).toEqual({ kind: 'suppressed' });
    expect(computeWhatIf(s, input(s, strict), [LOW_INCOME]).view.G).toBe(6);

    // 预算 0：底线做不到 → INFEASIBLE（没有悄悄放松）；替代方案放松了底线；提到这个群体人数的说明都不给。
    const s0 = withOrganizerInputs(rows, { opportunities: [onlineProgram], measures: loan('unlimited'), budget_usd: 0 });
    const raw = computeWhatIf(s0, input(s0, strict), [LOW_INCOME]).view;
    expect(raw.alternative!.note).toContain(`"${LOW_INCOME.label}"`);
    const v = runImportedWhatIf(s0, input(s0, strict), [LOW_INCOME]);
    expect(v.status).toBe('INFEASIBLE');
    expect(v.fairness[0].satisfied).toBe(false);
    expect(v.alternative!.relaxed.length).toBeGreaterThan(0);
    expect(v.alternative!.fairness[0]).toMatchObject({ satisfied: false, eligible_members: { kind: 'suppressed' }, covered_members: { kind: 'suppressed' } });
    expect(v.alternative!.note).toBeNull();
    expect(v.solver_notes.join(' ')).not.toContain(`"${LOW_INCOME.label}"`);
    expect(v.withheld_text_count).toBeGreaterThan(0);
  });
});

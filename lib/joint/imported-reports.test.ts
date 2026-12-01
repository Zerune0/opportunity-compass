/**
 * C2 验收：导入名单上的障碍汇总与 What-if（受保护的视图）。
 * 1. 8 名学生的名单：任何分组格子都不显示数字（序列化后分组表里没有任何计数）。
 * 2. 50 名学生的名单：与同样输入的示例式场景结果相同（求解器、验证器不变），只差 origin / is_sample 与说明文字。
 * 3. 分档（./bands；对抗性名单与性质测试见 ./imported-bands.test.ts）：两张报告里的每个计数都是档位，与未保护的数字的档位一致；
 *    同一批对不同时给学生数；公平底线只给档位与是否达到（求解器照样执行底线）。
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
import { summarizeImportedBarriers, type ProtectedBarrierSummary } from './barrier-report-imported';
import { bandCount } from './bands';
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

type Cell = { kind: 'zero' } | { kind: 'fewer_than'; limit: number } | { kind: 'range'; low: number; high: number };
const isCell = (v: unknown): v is Cell =>
  typeof v === 'object' && v !== null && ['zero', 'fewer_than', 'range'].includes((v as { kind?: unknown }).kind as string);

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
    expect(joint.verified).toMatchObject({ R1_count: v.R1_count, G: v.G, L: v.L, net: v.net, total_usd: v.cost.total_usd });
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
    // 复核后的数只有档位：现在可达 27 → 20–29；借出 5 台笔记本后 32 → 30–39，新增 5 → fewer than 10；成本是范围。
    expect(b.baselines.rows.find((r) => r.id === 'A_eligibility_only')!.verified).toMatchObject({
      R1_count: { kind: 'range', low: 20, high: 29 },
      G: { kind: 'zero' },
    });
    expect(b.baselines.rows.find((r) => r.id === 'joint')!.verified).toEqual({
      R1_count: { kind: 'range', low: 30, high: 39 },
      G: { kind: 'fewer_than', limit: 10 },
      L: { kind: 'zero' },
      net: 'gain_exceeds_loss',
      total_usd: { kind: 'range', low: 20, high: 180 },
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
    for (const n of [47, 3, 27, 32, 5]) expect(numbers).not.toContain(n);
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

describe('验收 1：8 名学生的名单，每个学生数都是 0 或 fewer than 10；对数是档位', () => {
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
  const small = (c: Cell) => c.kind === 'zero' || c.kind === 'fewer_than';
  // 只有一个机会时对数 = 学生数，都不到 10；几个机会时对数可以有 10–19 之类的档位（8 × 3 = 24 个对）。
  const ok = (s: Scenario) => (c: Cell) => (s.opportunities.length === 1 ? small(c) : isCell(c));

  for (const [name, s] of scenarios) {
    it(`${name}：障碍汇总的每个格子（含「现在可达」与总数行的 R0）都是 0 或 fewer than 10；分组表里没有任何确切数字`, () => {
      const raw = tallyBarriers(s).summary;
      expect(smallCountsIn(raw).length, '未保护的汇总里确实有小组人数').toBeGreaterThan(0);
      const b = summarizeImportedBarriers(s);
      expect(b.small_list).toBe(true);
      expect([b.student_count, b.pair_count]).toEqual([8, 8 * s.opportunities.length]);
      expect(ok(s)(b.R0_count)).toBe(true);
      expect(b.R0_count).toEqual(b.summary.reachable_now);
      const tables = groupedBarrierTables(b);
      const cells = cellsIn(tables);
      expect(cells.length).toBeGreaterThan(100);
      expect(cells.every(ok(s))).toBe(true);
      // 档位对象里的 limit（= 10）与 low / high（10 的倍数与 +9）是档位的边界，不是计数；除此之外没有数字。
      const { numbers, strings } = numbersAndStrings(tables);
      expect(numbers.filter((n) => !/\.(limit=10|low=\d*0|high=\d*9)$/.test(n))).toEqual([]);
      for (const str of strings) if (/\d/.test(str)) expect(FIXED_TEXTS.has(str), str).toBe(true);
    });

    for (const [inputName, makeInput] of inputs) {
      it(`${name}，${inputName}：What-if 的每个计数都是 0 或 fewer than 10，文字里也不提这个群体`, () => {
        const input = makeInput(s);
        const raw = computeWhatIf(s, input, [LOW_INCOME]).view;
        const v = runImportedWhatIf(s, input, [LOW_INCOME]);
        expect(v.small_list).toBe(true);
        expect(v.status).toBe(raw.status);
        // 金额（*_usd）是范围，不是计数，另外检查。
        const counts = JSON.parse(JSON.stringify({ ...v, opportunities: [], effective: null, labels: null }, (k, x) => (k.endsWith('_usd') ? undefined : x)));
        const cells = cellsIn(counts);
        expect(cells.length).toBeGreaterThan(7);
        expect(cells.every(ok(s))).toBe(true);
        expect(v.uncovered?.reasons.map((r) => r.kind)).toEqual(['revoked', 'eligibility', 'device', 'transport', 'cost', 'time', 'unknown']);
        // 未保护的视图里底线的人数确实是小组；受保护的视图里任何文字都不提这个群体（标签与 id 都不出现在句子里）。
        expect(raw.fairness[0].eligible_members).toBeLessThan(10);
        const texts = JSON.stringify({ ...v, fairness: [], alternative: v.alternative ? { ...v.alternative, fairness: [] } : null, conditional: v.conditional ? { ...v.conditional, fairness: [] } : null });
        expect(texts).not.toContain(`\\"${LOW_INCOME.label}\\"`);
        expect(texts).not.toContain(`\\"${LOW_INCOME.id}\\"`);
        expect(JSON.stringify(raw)).toContain(`\\"${LOW_INCOME.id}\\"`);
        if (v.status === 'INFEASIBLE') expect(v.withheld_text_count).toBeGreaterThan(0);
        // 名单级的方案总数是档位，与未保护的数字的档位一致。
        expect([v.R0_count, v.R1_count, v.G, v.L]).toEqual([raw.R0_count, raw.R1_count, raw.G, raw.L].map((n) => bandCount(n!)));
        // 底线只显示档位与是否达到，与未保护的结论相同；没有比例。
        expect(v.fairness.map((r) => r.satisfied)).toEqual(raw.fairness.map((r) => r.satisfied));
        expect(JSON.stringify(v.fairness)).not.toMatch(/"(ratio|ratio_percent)"/);
      });
    }
  }
});

// ───────────────────────────── 验收 2：50 名学生 ─────────────────────────────

describe('验收 2：50 名学生的名单，结果与同样输入的示例式场景相同（求解器、验证器不变），只是分档', () => {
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
        if (a.status !== 'INFEASIBLE') expect(verifyPlan(imported, a, options).passed).toBe(true);
      });
    }

    it(`${name}：runImportedWhatIf 的每个总数是示例式 runWhatIf 对应数字的档位；金额范围包住确切值`, () => {
      const input = { ...defaultWhatIfInput(sample), fairnessFloorIds: [LOW_INCOME.id] };
      const v = runImportedWhatIf(imported, input, [LOW_INCOME]);
      const w = runWhatIf(sample, input, [LOW_INCOME]);
      expect(v.small_list).toBe(false);
      expect([v.status, v.verification.passed, v.verification.checks.map((c) => [c.name, c.passed])]).toEqual([
        w.status,
        w.verification.passed,
        w.verification.checks.map((c) => [c.name, c.passed]),
      ]);
      expect([v.R0_count, v.R1_count, v.G, v.L]).toEqual([w.R0_count, w.R1_count, w.G, w.L].map((n) => bandCount(n!)));
      expect(v.uncovered!.pairs).toEqual(bandCount(w.uncovered!.pairs));
      expect(v.uncovered!.students_with_none_reachable).toEqual(bandCount(w.uncovered!.students_with_none_reachable));
      v.uncovered!.reasons.forEach((r) => expect(r.pairs).toEqual(bandCount(w.uncovered!.reasons.find((x) => x.kind === r.kind)?.pairs ?? 0)));
      expect(v.cost.fixed_usd).toBe(w.cost.fixed_usd);
      const within = (r: { kind: string; usd?: number; low?: number; high?: number } | null, x: number | null) => {
        if (r === null || x === null) return expect(r === null).toBe(x === null);
        if (r.kind === 'exact') return expect(r.usd).toBe(x);
        expect(x).toBeGreaterThanOrEqual(r.low!);
        expect(x).toBeLessThanOrEqual(r.high!);
      };
      within(v.cost.total_usd, w.cost.total_usd);
      within(v.cost.remaining_usd, w.cost.remaining_usd);
      expect(v.selected.map((x) => x.id)).toEqual(w.selected.map((x) => x.id));
      v.selected.forEach((x, k) => {
        expect(x.students_served).toEqual(bandCount(w.selected[k].students_served));
        within(x.subtotal_usd, w.selected[k].subtotal_usd);
      });
      v.fairness.forEach((row, k) => {
        expect(row.eligible_members).toEqual(bandCount(w.fairness[k].eligible_members));
        expect(row.covered_members).toEqual(bandCount(w.fairness[k].covered_members));
        expect(row.satisfied).toBe(w.fairness[k].satisfied);
      });
      // 导入名单的 What-if 不含基线对比；单独算的 runImportedBaselines 与示例式场景的基线各行对得上（档位）。
      expect('baselines' in v).toBe(false);
      const b = runImportedBaselines(imported, input, [LOW_INCOME]);
      if (b.status !== 'ok') throw new Error(b.status);
      expect(b.baselines.rows.map((r) => [r.id, r.executable, r.soft_requirements_met])).toEqual(
        w.baselines!.rows.map((r) => [r.id, r.executable, r.soft_requirements_met]),
      );
      b.baselines.rows.forEach((r, k) => {
        const raw = w.baselines!.rows[k].verified;
        if (r.verified === null || raw === null) return expect(r.verified === null).toBe(raw === null);
        expect([r.verified.R1_count, r.verified.G, r.verified.L]).toEqual([raw.R1_count, raw.G, raw.L].map(bandCount));
        within(r.verified.total_usd, raw.total_usd);
      });
      expect(JSON.stringify(b)).not.toContain('claimed_reachable');
    });

    it(`${name}：两份报告对同一组对给同一个档位`, () => {
      const p = summarizeImportedBarriers(imported);
      for (const input of [defaultWhatIfInput(imported), { ...defaultWhatIfInput(imported), fairnessFloorIds: [LOW_INCOME.id] }]) {
        const v = runImportedWhatIf(imported, input, [LOW_INCOME]);
        expect(p.R0_count).toEqual(v.R0_count);
        expect(p.summary.reachable_now).toEqual(v.R0_count);
        const reason = (k: string) => v.uncovered!.reasons.find((r) => r.kind === k)!.pairs;
        expect(reason('eligibility')).toEqual(p.eligibility.find((r) => r.status === 'not_eligible')!.pairs);
      }
    });

    it(`${name}：障碍汇总的每个格子是示例式汇总对应数字的档位`, () => {
      const p = summarizeImportedBarriers(imported);
      const raw = summarizeBarriers(sample);
      expect([p.pair_count, p.student_count, p.opportunity_count]).toEqual([raw.pair_count, raw.student_count, raw.opportunity_count]);
      p.eligibility.forEach((row, k) => expect(row.pairs).toEqual(bandCount(raw.eligibility[k].pairs)));
      p.barrier_rows.slice(0, 4).forEach((row, k) => expect(row.affected_pairs).toEqual(bandCount(raw.barrier_rows[k].affected_pairs)));
      expect(p.summary.reachability_unknown).toEqual(bandCount(raw.summary.reachability_unknown));
      expect(cellsIn(groupedBarrierTables(p)).every((c) => !('students' in c))).toBe(true);
    });
  }
});

// ───────────────────────────── 口径 ─────────────────────────────

describe('障碍汇总：只给对数的档位，不给学生数', () => {
  const online = (n: number, title: string) =>
    program({ ...PROGRAM_INPUT, title, format: 'online', requires_paid_travel: null, city: null, state: null, fee_usd: 0 }, n);

  it('M1：同一批对的对数与学生数不同时给出——两个机会、3 人在两个机会上都不合格，从视图里算不出这 3 人', () => {
    const juniors = program({ ...PROGRAM_INPUT, title: 'Upper grades lab', grade_min: 11, grade_max: 12 }, 2);
    const rows: RosterRow[] = [
      ...Array.from({ length: 12 }, () => ({ ...READY, grade: '10' })),
      ...Array.from({ length: 3 }, () => ({ ...READY, grade: '8' })),
      ...Array.from({ length: 15 }, (_, k) => ({ ...READY, grade: k % 2 === 0 ? '11' : '12' })),
    ];
    const s = withOrganizerInputs(rows, { opportunities: [program(), juniors] });
    const { cells } = tallyBarriers(s);
    const ne = cells.get(BARRIER_CELL.eligibility('not_eligible', 'pairs'))!;
    expect([ne.size, new Set([...ne].map((p) => Math.floor(p / 2))).size]).toEqual([18, 15]);
    const raw = computeWhatIf(s, defaultWhatIfInput(s)).view;
    expect(raw.uncovered!.students_with_none_reachable).toBe(3);

    const b = summarizeImportedBarriers(s);
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    expect(b.eligibility.find((r) => r.status === 'not_eligible')!.pairs).toEqual({ kind: 'range', low: 10, high: 19 });
    for (const view of [b, v]) expect(JSON.stringify(view)).not.toMatch(/"students"\s*:/);
    expect(Object.keys(v.uncovered!).sort()).toEqual(['pairs', 'reasons', 'students_with_none_reachable']);
    expect(v.uncovered!.students_with_none_reachable).toEqual({ kind: 'fewer_than', limit: 10 });
    expect([b.student_count, v.student_count]).toEqual([30, 30]);
    expect(numbersAndStrings({ b, v }).numbers.some((x) => /=(15|18|3)$/.test(x))).toBe(false);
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


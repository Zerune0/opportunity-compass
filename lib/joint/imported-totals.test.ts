/**
 * C2 评审的两个阻塞问题（导入的名单）：
 * 1. 小组从名单级总数里漏出来：R0 / R1 / G / L / N、每项措施服务的人数、名额占用、会带出人数的金额、「仍未覆盖」的总对数
 *    都按小组规则保护；表里隐藏的格子不能从总数读出来；年级范围只留下不到 10 名学生时这次不给结果。
 * 2. 求解器断崖：2,000 名学生 × 20 个机会时，枚举措施子集就用完了搜索节点，返回空方案（G = 0）；
 *    导入名单的 What-if 换成复核通过、更好的贪心方案，并明说「搜索提前停止」。
 * 全部是虚构数据。
 */
import { describe, expect, it } from 'vitest';
import { catalogOpportunities } from '../data';
import type { OrganizerMeasureInput } from '../organizer-import/measures';
import { buildImportedScenario } from '../organizer-import/scenario';
import type { CoveragePair, Scenario } from '../types';
import { BARRIER_CELL } from './barrier-report';
import { protectBarrierCells, summarizeImportedBarriers } from './barrier-report-imported';
import { greedyImportedPlan, solveImported } from './imported-greedy';
import { buildOrganizerProgram, programScopeProblems, type OrganizerProgramInput } from './organizer-program';
import { SCENARIOS } from './scenarios';
import { MIN_GROUP_SIZE } from './small-cells';
import { solveJoint } from './solve';
import { PROGRAM_INPUT, READY, THREE_MEASURES, importRows, variedRow, type RosterRow } from './testing/imported-fixtures';
import { verifyPlan } from './verify';
import { computeWhatIf, defaultWhatIfInput, runWhatIf } from './whatif';
import { runImportedBaselines, runImportedWhatIf, type ImportedWhatIfView } from './whatif-imported';

const EVAL = '2026-12-01';

function program(input: Partial<OrganizerProgramInput>, n = 1) {
  const r = buildOrganizerProgram({ ...PROGRAM_INPUT, ...input }, n);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r.problems));
  return r.opportunity;
}

const ONLINE: Partial<OrganizerProgramInput> = { format: 'online', requires_paid_travel: null, city: null, state: null, fee_usd: 0, hours_per_week: 2 };

function scenarioOf(rows: RosterRow[], opportunities: Scenario['opportunities'], measures: OrganizerMeasureInput[], budget: number): Scenario {
  const r = buildImportedScenario({ rows: importRows(rows), evaluation_date: EVAL, opportunities, measures, budget_usd: budget });
  if (r.status !== 'ok') throw new Error(JSON.stringify(r));
  return r.scenario;
}

/** 视图里显示出来的名单级总数（不含名单大小、固定成本、预算）。 */
function shownTotals(v: ImportedWhatIfView): number[] {
  const out: number[] = [];
  const add = (c: { kind: string; count?: number; usd?: number } | null | undefined) => {
    if (c && c.kind === 'exact') out.push((c.count ?? c.usd) as number);
  };
  [v.R0_count, v.R1_count, v.G, v.L, v.N, v.uncovered?.pairs, v.uncovered?.students_with_none_reachable].forEach(add);
  [v.cost.per_student_usd, v.cost.total_usd, v.cost.remaining_usd].forEach(add);
  for (const s of v.selected) [s.students_served, s.per_student_usd, s.subtotal_usd].forEach(add);
  for (const c of v.capacity_usage) for (const sl of c.slots) add(sl.used);
  return out;
}

// ───────────────────────────── 阻塞 1：小组从总数里漏出来 ─────────────────────────────

describe('评审复现：50 名学生里 3 人在 12 年级，自己的项目只收 12 年级（线上、免费、不需要设备）', () => {
  const rows: RosterRow[] = [
    ...Array.from({ length: 3 }, () => ({ ...READY, grade: '12' })),
    ...Array.from({ length: 47 }, (_, k) => ({ ...READY, grade: String(9 + (k % 3)) })),
  ];
  const s = scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: 12, grade_max: 12 })], [], 0);

  it('以前：障碍汇总的「现在可达」不显示，但 R0_count = 3；现在两处是同一格，都不显示', () => {
    expect(solveJoint(s).R0.length).toBe(3);
    const b = summarizeImportedBarriers(s);
    expect(b.summary.reachable_now).toEqual({ kind: 'suppressed' });
    expect(b.R0_count).toEqual({ kind: 'suppressed' });
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    expect(v.R0_count).toEqual({ kind: 'suppressed' });
    expect(v.R1_count).toEqual({ kind: 'suppressed' });
    expect(shownTotals(v)).not.toContain(3);
    expect(shownTotals(v)).not.toContain(47);
  });

  it('年级范围只留下 3 名学生：programScopeProblems 报 too_few_in_scope（页面这次不计算）；不说留下了几个人', () => {
    expect(programScopeProblems(s)).toEqual([{ field: 'grade_min', code: 'too_few_in_scope', params: { min: MIN_GROUP_SIZE } }]);
    expect(JSON.stringify(programScopeProblems(s))).not.toMatch(/\b3\b/);
  });

  it('年级范围留下 10 名及以上学生、或没有排除任何人时不报', () => {
    const wider = scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: 11, grade_max: 12 })], [], 0);
    expect(programScopeProblems(wider)).toEqual([]);
    const noRange = scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: null, grade_max: null })], [], 0);
    expect(programScopeProblems(noRange)).toEqual([]);
    // 名单本身只有 8 人、项目没有排除任何人：所有数字本来就不显示，不报。
    const eight = scenarioOf(rows.slice(3, 11), [program({ ...ONLINE, required_devices: [], grade_min: null, grade_max: null })], [], 0);
    expect(programScopeProblems(eight)).toEqual([]);
    // 8 人的名单、范围排除了一些人：报。
    const eightNarrow = scenarioOf(rows.slice(0, 8), [program({ ...ONLINE, required_devices: [], grade_min: 12, grade_max: 12 })], [], 0);
    expect(programScopeProblems(eightNarrow).map((p) => p.code)).toEqual(['too_few_in_scope']);
    // 只有目录里的机会：不看（条件不是主办方设的）。
    expect(programScopeProblems({ ...s, opportunities: catalogOpportunities({ demo: false }).slice(0, 2) })).toEqual([]);
  });
});

describe('评审复现：50 名学生里 4 人没有笔记本，项目需要笔记本，借笔记本（不限名额）', () => {
  const rows: RosterRow[] = [...Array.from({ length: 4 }, () => ({ ...READY, devices: 'smartphone;home_internet' })), ...Array.from({ length: 46 }, () => READY)];
  const loan: OrganizerMeasureInput[] = [{ type: 'device', device: 'laptop', quantity: 'unlimited', unit_cost_usd: 20 }];
  const s = scenarioOf(rows, [program({ ...ONLINE, required_devices: ['laptop'], grade_min: null, grade_max: null })], loan, 1000);

  it('以前：R0 = 46、G = 4、服务 4 人、成本 $80，而障碍表的「设备」一行是隐藏的；现在这些都不显示', () => {
    const raw = computeWhatIf(s, defaultWhatIfInput(s)).view;
    expect([raw.R0_count, raw.R1_count, raw.G, raw.selected[0].students_served, raw.cost.total_usd]).toEqual([46, 50, 4, 4, 80]);
    const b = summarizeImportedBarriers(s);
    expect(b.barrier_rows.find((r) => r.key === 'device')!.affected_pairs).toEqual({ kind: 'suppressed' });
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    const SUP = { kind: 'suppressed' };
    expect([v.R0_count, v.G, v.N, v.selected[0].students_served]).toEqual([SUP, SUP, SUP, SUP]);
    expect([v.selected[0].per_student_usd, v.selected[0].subtotal_usd, v.cost.per_student_usd, v.cost.total_usd, v.cost.remaining_usd]).toEqual([SUP, SUP, SUP, SUP, SUP]);
    // 方案后全部 50 人可达（其余 0 人）：R1 = 50 可以显示，它和 R0 都不能单独算出 4。
    expect(v.R1_count).toEqual({ kind: 'exact', count: 50 });
    expect(v.L).toEqual({ kind: 'exact', count: 0 });
    expect(shownTotals(v)).not.toContain(4);
    expect(shownTotals(v)).not.toContain(46);
    expect(shownTotals(v)).not.toContain(80);
    // 固定成本与预算是主办方自己的设置，照常显示。
    expect([v.cost.fixed_usd, v.cost.budget_usd]).toEqual([0, 1000]);
  });

  it('基线对比也一样：任何一行都看不出 4 或 46', () => {
    const b = runImportedBaselines(s, defaultWhatIfInput(s));
    if (b.status !== 'ok') throw new Error(b.status);
    const numbers: number[] = [];
    for (const r of b.baselines.rows) {
      for (const m of [r.verified, r.repaired]) {
        if (m === null) continue;
        for (const c of [m.R1_count, m.G, m.L, m.N]) if (c.kind === 'exact') numbers.push(c.count);
        if (m.total_usd.kind === 'exact') numbers.push(m.total_usd.usd);
      }
    }
    expect(numbers).not.toContain(4);
    expect(numbers).not.toContain(46);
    expect(numbers).not.toContain(80);
  });

  it('名额有限（10 台）：名额占用与服务人数同一个结论，占用不显示时也不说是否已满', () => {
    const limited = scenarioOf(rows, [program({ ...ONLINE, required_devices: ['laptop'], grade_min: null, grade_max: null })], [{ ...loan[0], quantity: 10 }], 1000);
    const v = runImportedWhatIf(limited, defaultWhatIfInput(limited));
    const slot = v.capacity_usage[0].slots[0];
    expect(slot.used).toEqual({ kind: 'suppressed' });
    expect(slot.full).toBeNull();
    expect(slot.capacity).toBe(10);
  });
});

describe('总数够大时照常显示（没有过度隐藏）', () => {
  it('50 名学生、20 人没有笔记本：R0 = 30、G = 20、服务 20 人、成本 $400 都显示', () => {
    const rows: RosterRow[] = [...Array.from({ length: 20 }, () => ({ ...READY, devices: 'smartphone' })), ...Array.from({ length: 30 }, () => READY)];
    const s = scenarioOf(rows, [program({ ...ONLINE, required_devices: ['laptop'], grade_min: null, grade_max: null })], [{ type: 'device', device: 'laptop', quantity: 'unlimited', unit_cost_usd: 20 }], 1000);
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    expect([v.R0_count, v.R1_count, v.G, v.N, v.selected[0].students_served]).toEqual([
      { kind: 'exact', count: 30 },
      { kind: 'exact', count: 50 },
      { kind: 'exact', count: 20 },
      { kind: 'exact', count: 20 },
      { kind: 'exact', count: 20 },
    ]);
    expect(v.cost.total_usd).toEqual({ kind: 'exact', usd: 400 });
    expect(v.cost.remaining_usd).toEqual({ kind: 'exact', usd: 600 });
    expect(summarizeImportedBarriers(s).R0_count).toEqual({ kind: 'exact', count: 30 });
  });
});

// ───────────────────────────── 性质测试：隐藏的格子 vs 总数 ─────────────────────────────

/** 确定性的伪随机数（mulberry32）。 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('性质：随机的小名单上，显示出来的总数都过得了小组规则，也不等于任何隐藏格子背后的同一批对', () => {
  const VARIANTS: RosterRow[] = [
    READY,
    { ...READY, devices: 'smartphone;home_internet' },
    { ...READY, transport: 'none' },
    { ...READY, budget_usd: '0' },
    { ...READY, hours_per_week: '1' },
    { ...READY, grade: '8' },
    { ...READY, grade: '' },
    { ...READY, devices: '' },
  ];
  const MEASURES: OrganizerMeasureInput[] = [
    { type: 'device', device: 'laptop', quantity: 'unlimited', unit_cost_usd: 20 },
    { type: 'transport_subsidy', quantity: 'unlimited', unit_cost_usd: 25, amount_usd: 25 },
    { type: 'fee_waiver', quantity: 'unlimited', unit_cost_usd: 40, amount_usd: 'fee_only' },
    { type: 'time_support', hours_per_week: 3, quantity: 6, unit_cost_usd: 15 },
  ];

  it('60 份随机名单（10–45 人、1–2 个项目、0–4 项措施、不同预算）', { timeout: 60_000 }, () => {
    let checkedHidden = 0;
    let checkedTotals = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = rng(seed);
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
      const n = 10 + Math.floor(r() * 36);
      // 大多数是 READY，少数几类各几个人（制造 1–9 人的小组）。
      const rows = Array.from({ length: n }, () => (r() < 0.6 ? READY : pick(VARIANTS)));
      const opps = [
        program({ format: pick(['online', 'in_person'] as const), ...(r() < 0.5 ? ONLINE : {}), fee_usd: pick([0, 40]), required_devices: pick([[], ['laptop']] as const).slice(), grade_min: pick([null, 9]), grade_max: null }, 1),
      ];
      if (r() < 0.4) opps.push(program({ ...ONLINE, title: 'Second', required_devices: ['laptop'], grade_min: null, grade_max: null }, 2));
      const measures = MEASURES.filter(() => r() < 0.6);
      const s = scenarioOf(rows, opps, measures, pick([0, 60, 200, 1000, 5000]));
      if (programScopeProblems(s).length > 0) continue;

      const input = defaultWhatIfInput(s);
      const v = runImportedWhatIf(s, input);
      const b = summarizeImportedBarriers(s);
      expect(b.R0_count, `seed ${seed}`).toEqual(b.summary.reachable_now);
      expect(b.R0_count, `seed ${seed}`).toEqual(v.R0_count);
      if (v.status === 'UNSUPPORTED_INPUT') continue;

      // 未保护的同一次计算（同样的贪心后备）：每个总数背后的对。
      const { internals } = computeWhatIf(s, input, [], { baselines: false, solve: (e, o) => solveImported(e, o).result });
      const result = internals.result!;
      const nOpp = s.opportunities.length;
      const sIdx = new Map(s.students.map((x, k) => [x.id, k]));
      const oIdx = new Map(s.opportunities.map((x, k) => [x.id, k]));
      const pairsOf = (list: readonly CoveragePair[]) => new Set(list.map((p) => sIdx.get(p.student_id)! * nOpp + oIdx.get(p.opportunity_id)!));
      const all = new Set(Array.from({ length: s.students.length * nOpp }, (_, k) => k));
      const r0 = pairsOf(result.R0);
      const r1 = pairsOf(result.R1);
      const totals: [string, { kind: string } | null, Set<number>][] = [
        ['R0', v.R0_count, r0],
        ['R1', v.R1_count, r1],
        ['G', v.G, new Set([...r1].filter((p) => !r0.has(p)))],
        ['uncovered', v.uncovered?.pairs ?? null, new Set([...all].filter((p) => !r1.has(p)))],
      ];
      const studentsOf = (pairs: Iterable<number>) => new Set([...pairs].map((p) => Math.floor(p / nOpp)));
      const showable = (k: number) => k === 0 || k >= MIN_GROUP_SIZE;
      const barrier = protectBarrierCells(s);
      const same = (a: ReadonlySet<number>, c: ReadonlySet<number>) => a.size === c.size && [...a].every((x) => c.has(x));
      for (const [name, cell, set] of totals) {
        if (cell?.kind !== 'exact') continue;
        checkedTotals += 1;
        // (1) 背后的学生与其余学生都是 0 或不少于 10 人。
        expect(showable(studentsOf(set).size), `seed ${seed} ${name}`).toBe(true);
        expect(showable(studentsOf([...all].filter((p) => !set.has(p))).size), `seed ${seed} ${name} complement`).toBe(true);
        // (2) 不等于任何隐藏格子背后的同一批对（表里藏了 X，总数就不能是同一个 X）。
        for (const id of barrier.suppressed) {
          const hidden = barrier.pairSets.get(id);
          if (hidden === undefined || hidden.size === 0) continue;
          checkedHidden += 1;
          expect(same(hidden, set), `seed ${seed}: ${name} shows the same pairs as hidden cell ${id}`).toBe(false);
        }
      }
      // (3) 服务人数：显示时，服务的学生与其余学生都是 0 或不少于 10 人；有单价的措施服务人数不显示时，总成本也不显示。
      for (const sel of v.selected) {
        const served = new Set(result.allocations.filter((a) => a.intervention_id === sel.id).map((a) => sIdx.get(a.student_id)!));
        if (sel.students_served.kind === 'exact') {
          expect(showable(served.size) && showable(s.students.length - served.size), `seed ${seed} served ${sel.id}`).toBe(true);
        } else if (sel.per_student_usd.kind === 'suppressed') {
          expect(v.cost.total_usd, `seed ${seed} cost`).toEqual({ kind: 'suppressed' });
        }
      }
      // (4) 「现在可达」隐藏时，R0 也隐藏（同一格）。
      if (b.summary.reachable_now.kind === 'suppressed') expect(v.R0_count).toEqual({ kind: 'suppressed' });
      // 不藏的「设备」行与 G 是同一批对时，结论相同。
      const device = barrier.pairSets.get(BARRIER_CELL.barrier('device', 'affected_pairs'));
      if (device !== undefined && device.size > 0 && same(device, totals[2][2]) && barrier.suppressed.has(BARRIER_CELL.barrier('device', 'affected_pairs'))) {
        expect(v.G).toEqual({ kind: 'suppressed' });
      }
    }
    // 真的检查到了东西。
    expect(checkedTotals).toBeGreaterThan(50);
    expect(checkedHidden).toBeGreaterThan(200);
  });
});

// ───────────────────────────── 阻塞 2：求解器断崖 ─────────────────────────────

describe('求解器断崖：2,000 名学生 × 自己的项目 + 目录里 19 个机会、三项不限名额的措施', () => {
  const rows = importRows(Array.from({ length: 2000 }, (_, k) => variedRow(k)));
  const scenarioAt = (budget: number) => {
    const r = buildImportedScenario({
      rows,
      evaluation_date: EVAL,
      opportunities: [program({}), ...catalogOpportunities({ demo: false })],
      measures: THREE_MEASURES,
      budget_usd: budget,
    });
    if (r.status !== 'ok') throw new Error(JSON.stringify(r));
    return r.scenario;
  };

  it('预算 $3,000：求解器自己只给空方案（G = 0）；导入名单的 What-if 给出复核通过的贪心方案（G > 0），并标明搜索提前停止', { timeout: 60_000 }, () => {
    const s = scenarioAt(3000);
    expect(s.opportunities).toHaveLength(20);
    const raw = solveJoint(s);
    expect([raw.status, raw.G]).toEqual(['SEARCH_LIMIT_REACHED', 0]);
    const t = performance.now();
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    const ms = performance.now() - t;
    expect(v.status).toBe('SEARCH_LIMIT_REACHED');
    expect(v.search).toEqual({ limit_reached: true, greedy_used: true });
    expect(v.G?.kind).toBe('exact');
    if (v.G?.kind === 'exact') expect(v.G.count).toBeGreaterThan(0);
    expect(v.verification.passed).toBe(true);
    if (v.cost.total_usd?.kind === 'exact') expect(v.cost.total_usd.usd).toBeLessThanOrEqual(3000);
    expect(v.size_warning).toBeNull();
    // 宽松的上限（全套测试并行时会慢一些）；单独跑约 2 秒。
    expect(ms).toBeLessThan(20_000);
  });

  it('贪心方案本身：确定性；独立复核通过；预算 $300 / $100,000 时也比求解器的空方案好', { timeout: 60_000 }, () => {
    for (const budget of [300, 100_000]) {
      const s = scenarioAt(budget);
      const out = solveImported(s);
      expect(out.fallback).toBe('greedy');
      expect(out.result.status).toBe('SEARCH_LIMIT_REACHED');
      expect(out.result.G).toBeGreaterThan(0);
      expect(verifyPlan(s, out.result).passed).toBe(true);
      expect(out.result.cost.total_usd).toBeLessThanOrEqual(budget);
    }
  });
});

describe('贪心后备只在达到搜索上限、且更好时才用', () => {
  it('求解器证明了最优时（OPTIMAL）不换', () => {
    const s = scenarioOf(Array.from({ length: 50 }, (_, k) => variedRow(k)), [program({})], THREE_MEASURES, 5000);
    const out = solveImported(s);
    expect(out.result.status).toBe('OPTIMAL');
    expect(out.fallback).toBe('none');
    expect(out.result).toEqual(solveJoint(s));
    expect(runImportedWhatIf(s, defaultWhatIfInput(s)).search).toEqual({ limit_reached: false, greedy_used: false });
  });

  it('不是导入名单形状的场景（有已有支持、前置依赖或互斥）时 greedyImportedPlan 返回 null', () => {
    for (const { scenario } of SCENARIOS) {
      const shaped = (scenario.existing_grants ?? []).length === 0 && scenario.interventions.every((iv) => (iv.requires ?? []).length === 0 && (iv.mutually_exclusive_with ?? []).length === 0);
      if (!shaped) expect(greedyImportedPlan(scenario)).toBeNull();
    }
    expect(greedyImportedPlan(scenarioOf([READY], [program({})], THREE_MEASURES, 100), { mode: 'tradeoff' })).toBeNull();
  });

  it('示例场景的 What-if 不受影响（runWhatIf 不走贪心后备；逐字节的指纹见 ./sample-output-fingerprint.test.ts）', () => {
    for (const { scenario } of SCENARIOS) {
      const view = runWhatIf(scenario, defaultWhatIfInput(scenario));
      expect(view.is_sample).toBe(true);
      expect('search' in view).toBe(false);
    }
  });
});

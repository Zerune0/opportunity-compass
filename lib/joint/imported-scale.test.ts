/**
 * 规模探测（C2）。不改求解器的上限与算法，只断言能结束、状态合法、返回的方案通过独立复核；耗时记在交付报告里。
 * 本地想看数字时设环境变量 SCALE_PROBE_OUT=<文件路径>，结果写成 JSON（不设就不写）；SCALE_PROBE_FULL=1 时
 * 基线对比的探测再加 6,000 与 12,000 个对两档（各要几秒到二十多秒，平时不跑）。宽松的超时：每档 10 分钟。
 *
 * 1. 2,000 名学生 ×（自办项目 + 目录里 5 个真实机会）× 4 项措施，宽 / 紧预算：runImportedWhatIf（不含基线对比）、
 *    summarizeImportedBarriers 分别计时；runImportedBaselines 在这个规模直接返回 too_large。
 * 2. 基线对比单独计时（runImportedBaselinesWithLimit，不设上限），用来定 IMPORTED_BASELINE_PAIR_LIMIT：
 *    紧预算、6 个机会，300 / 600 / 1,200 / 2,400 个对（+ 6,000 / 12,000；SCALE_PROBE_PAIRS 可另给）；
 *    以及最慢的情形——全部是自办项目（SCALE_PROBE_PROGRAM_PAIRS，平时只跑 300 × 2）。
 * 3. 50 / 100 / 500 / 2,000 名学生 × 1 个机会（自办的线下项目）× 3 项措施，宽 / 紧预算：求解、复核、障碍汇总、What-if。
 *
 * 设置：ample = 名额不限、预算每名学生 $30（够用）；tight = 笔记本只有学生数的 10%（时间支持 5%）、预算每名学生 $8（不够分）。
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogOpportunities } from '../data';
import type { OrganizerMeasureInput } from '../organizer-import/measures';
import { buildImportedScenario } from '../organizer-import/scenario';
import { JOINT_STATUSES, type Scenario } from '../types';
import { summarizeImportedBarriers } from './barrier-report-imported';
import { buildOrganizerProgram } from './organizer-program';
import { solveJoint } from './solve';
import { PROGRAM_INPUT, THREE_MEASURES, importRows, variedRow } from './testing/imported-fixtures';
import { verifyPlan } from './verify';
import { defaultWhatIfInput } from './whatif';
import { IMPORTED_BASELINE_PAIR_LIMIT, runImportedBaselines, runImportedBaselinesWithLimit, runImportedWhatIf } from './whatif-imported';

type Config = 'ample' | 'tight';
const results: Record<string, unknown> = {};
const ms = (t: number) => Math.round(performance.now() - t);
const record = () => {
  if (process.env.SCALE_PROBE_OUT) writeFileSync(process.env.SCALE_PROBE_OUT, JSON.stringify(results, null, 2));
};

function programOpportunity() {
  const program = buildOrganizerProgram(PROGRAM_INPUT);
  if (program.status !== 'ok') throw new Error('program');
  return program.opportunity;
}

function scenarioOf(n: number, opportunities: Scenario['opportunities'], measures: OrganizerMeasureInput[], budget: number): Scenario {
  const built = buildImportedScenario({
    rows: importRows(Array.from({ length: n }, (_, k) => variedRow(k))),
    evaluation_date: '2026-12-01',
    opportunities,
    measures,
    budget_usd: budget,
  });
  if (built.status !== 'ok') throw new Error(JSON.stringify(built));
  return built.scenario;
}

const FOUR_MEASURES: OrganizerMeasureInput[] = [...THREE_MEASURES, { type: 'time_support', hours_per_week: 3, quantity: 'unlimited', unit_cost_usd: 15 }];

/** n 名学生 ×（自办项目 + 目录里 5 个真实机会）× 4 项措施。 */
function sixOpportunities(n: number, config: Config): Scenario {
  const catalog = catalogOpportunities({ demo: false }).slice(0, 5);
  expect(catalog).toHaveLength(5);
  const measures =
    config === 'ample'
      ? FOUR_MEASURES
      : [{ ...FOUR_MEASURES[0], quantity: Math.round(n / 10) }, FOUR_MEASURES[1], FOUR_MEASURES[2], { ...FOUR_MEASURES[3], quantity: Math.round(n / 20) }];
  return scenarioOf(n, [programOpportunity(), ...catalog], measures, (config === 'ample' ? 30 : 8) * n);
}

describe('规模探测：2,000 名学生 × 6 个机会（What-if 与基线对比分开）', () => {
  for (const config of ['ample', 'tight'] as const) {
    it(`${config}：What-if 与障碍汇总能结束、状态合法；基线对比在这个规模返回 too_large`, { timeout: 600_000 }, () => {
      const s = sixOpportunities(2000, config);
      let t = performance.now();
      const barriers = summarizeImportedBarriers(s);
      const barriersMs = ms(t);
      t = performance.now();
      const view = runImportedWhatIf(s, defaultWhatIfInput(s));
      const whatIfMs = ms(t);
      t = performance.now();
      const baselines = runImportedBaselines(s, defaultWhatIfInput(s));
      const baselinesMs = ms(t);

      expect(JOINT_STATUSES).toContain(view.status);
      expect(view.status).not.toBe('UNSUPPORTED_INPUT');
      expect(barriers.pair_count).toBe(12000);
      expect(baselines).toEqual({ status: 'too_large', pairs: 12000, limit: IMPORTED_BASELINE_PAIR_LIMIT });
      results[`six-opportunities:${config}:2000`] = {
        status: view.status,
        R0: view.R0_count,
        R1: view.R1_count,
        G: view.G,
        total_usd: view.cost.total_usd,
        budget_usd: (config === 'ample' ? 30 : 8) * 2000,
        barrier_summary_ms: barriersMs,
        what_if_view_ms: whatIfMs,
        baselines_too_large_ms: baselinesMs,
      };
      record();
    });
  }
});

describe('规模探测：基线对比单独计时（紧预算，6 个机会）', () => {
  // SCALE_PROBE_PAIRS=3000,4800 之类可以另给几档（必须是 6 的倍数）。
  const extra = (process.env.SCALE_PROBE_PAIRS ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0 && n % 6 === 0);
  const pairSizes = [300, 600, 1200, 2400, ...(process.env.SCALE_PROBE_FULL === '1' ? [6000, 12000] : []), ...extra];
  for (const pairs of pairSizes) {
    it(`${pairs} 个对（${pairs / 6} 名学生）：能结束；上限以内 runImportedBaselines 给出结果，超过时返回 too_large`, { timeout: 600_000 }, () => {
      const s = sixOpportunities(pairs / 6, 'tight');
      const input = defaultWhatIfInput(s);
      let t = performance.now();
      const unlimited = runImportedBaselinesWithLimit(s, input, [], Number.POSITIVE_INFINITY);
      const baselinesMs = ms(t);
      t = performance.now();
      const view = runImportedWhatIf(s, input);
      const whatIfMs = ms(t);

      expect(unlimited.status).toBe('ok');
      if (unlimited.status !== 'ok') return;
      const joint = unlimited.baselines.rows.find((r) => r.id === 'joint');
      expect(joint?.verified?.R1_count).toEqual(view.R1_count);
      const limited = runImportedBaselines(s, input);
      expect(limited.status).toBe(pairs <= IMPORTED_BASELINE_PAIR_LIMIT ? 'ok' : 'too_large');
      results[`baselines:tight:${pairs}`] = { solver_status: view.status, baselines_ms: baselinesMs, what_if_view_ms: whatIfMs };
      record();
    });
  }
});

describe('规模探测：基线对比单独计时（紧预算，全部是自办项目——每个对都可能被措施帮到，最慢的情形）', () => {
  // 格式「学生数x项目数」（学生数最多 2,000，名单的上限），如 SCALE_PROBE_PROGRAM_PAIRS=2000x1,1250x2,2000x3；平时只跑一档小的。
  const cases = (process.env.SCALE_PROBE_PROGRAM_PAIRS ?? '300x2')
    .split(',')
    .map((c) => c.split('x').map(Number))
    .filter(([n, k]) => Number.isInteger(n) && n > 0 && Number.isInteger(k) && k > 0);
  for (const [n, k] of cases) {
    it(`${n} 名学生 × ${k} 个自办项目（${n * k} 个对）：能结束`, { timeout: 600_000 }, () => {
      const programs = Array.from({ length: k }, (_, j) => {
        const p = buildOrganizerProgram({ ...PROGRAM_INPUT, title: `Program ${j + 1}`, hours_per_week: 3 + j }, j + 1);
        if (p.status !== 'ok') throw new Error('program');
        return p.opportunity;
      });
      const measures: OrganizerMeasureInput[] = [{ ...FOUR_MEASURES[0], quantity: Math.round(n / 10) }, FOUR_MEASURES[1], FOUR_MEASURES[2], { ...FOUR_MEASURES[3], quantity: Math.round(n / 20) }];
      const s = scenarioOf(n, programs, measures, 8 * n);
      const input = defaultWhatIfInput(s);
      let t = performance.now();
      const unlimited = runImportedBaselinesWithLimit(s, input, [], Number.POSITIVE_INFINITY);
      const baselinesMs = ms(t);
      t = performance.now();
      const view = runImportedWhatIf(s, input);
      const whatIfMs = ms(t);
      expect(unlimited.status).toBe('ok');
      results[`baselines:programs-only:tight:${n}x${k}`] = { pairs: n * k, solver_status: view.status, baselines_ms: baselinesMs, what_if_view_ms: whatIfMs };
      record();
    });
  }
});

describe('求解器规模探测（导入的名单 × 1 个机会 × 3 项措施）', () => {
  const CONFIGS: Record<Config, (n: number) => { measures: OrganizerMeasureInput[]; budget: number }> = {
    ample: (n) => ({ measures: THREE_MEASURES, budget: 30 * n }),
    tight: (n) => ({ measures: [{ ...THREE_MEASURES[0], quantity: Math.round(n / 10) }, THREE_MEASURES[1], THREE_MEASURES[2]], budget: 8 * n }),
  };
  for (const config of ['ample', 'tight'] as const) {
    for (const n of [50, 100, 500, 2000]) {
      it(`${config}，${n} 名学生：能结束，状态合法，方案通过独立复核`, { timeout: 600_000 }, () => {
        const { measures, budget } = CONFIGS[config](n);
        const s = scenarioOf(n, [programOpportunity()], measures, budget);

        let t = performance.now();
        const r = solveJoint(s);
        const solveMs = ms(t);
        t = performance.now();
        const v = verifyPlan(s, r);
        const verifyMs = ms(t);
        t = performance.now();
        summarizeImportedBarriers(s);
        const barriersMs = ms(t);
        t = performance.now();
        const view = runImportedWhatIf(s, defaultWhatIfInput(s));
        const whatIfMs = ms(t);
        t = performance.now();
        const baselines = runImportedBaselines(s, defaultWhatIfInput(s));
        const baselinesMs = ms(t);

        expect(JOINT_STATUSES).toContain(r.status);
        expect(r.status).not.toBe('UNSUPPORTED_INPUT');
        if (r.status === 'OPTIMAL' || r.status === 'SEARCH_LIMIT_REACHED') expect(v.passed).toBe(true);
        expect(view.status).toBe(r.status);
        expect(baselines.status).toBe(n <= IMPORTED_BASELINE_PAIR_LIMIT ? 'ok' : 'too_large');
        results[`${config}:${n}`] = {
          status: r.status,
          R0: r.R0.length,
          R1: r.R1.length,
          G: r.G,
          total_usd: r.cost.total_usd,
          budget_usd: budget,
          solve_ms: solveMs,
          verify_ms: verifyMs,
          barrier_summary_ms: barriersMs,
          what_if_view_ms: whatIfMs,
          baselines_ms: baselinesMs,
        };
        record();
      });
    }
  }
});

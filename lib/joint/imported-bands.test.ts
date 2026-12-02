/**
 * C2 评审后的决定：导入名单的页面上**任何学生数或对数都只给档位**（./bands：0、fewer than 10、10–19……），
 * 由计数算出来的金额给范围，净值只给比较；名单大小照实。另外两条：年级范围只留下不到 10 名学生时这次不给结果；
 * 求解器达到搜索上限时（2,000 × 20 的断崖）换成复核通过、更好的贪心方案。
 *
 * 对抗性的名单（逐格隐藏挡不住的容斥）：
 * - 40 名学生：12 人只缺笔记本、3 人两样都缺、10 人只缺交通、15 人什么都不缺（设备 15 + 交通 13 − 有障碍 25 = 3）；
 * - 30 名学生：12 人两样都缺、3 人只缺笔记本、15 人什么都不缺；
 * - 12 名学生：2 人缺设备；
 * - 20 名学生：11 人 12 年级（项目只收 12 年级：留下 11 人，可以算；其余 9 人）。
 * 断言：三份视图（障碍汇总、What-if、基线对比）里，除了名单大小和设置里的数字，没有任何确切数字；每个计数对象都是
 * 形状正确的档位，并且是真实数字的那一档；文字里也没有这些小组的人数。性质测试：随机名单上同样成立。
 * 全部是虚构数据。
 */
import { describe, expect, it } from 'vitest';
import { catalogOpportunities } from '../data';
import type { OrganizerMeasureInput } from '../organizer-import/measures';
import { buildImportedScenario } from '../organizer-import/scenario';
import type { Scenario } from '../types';
import { summarizeImportedBarriers } from './barrier-report-imported';
import { tallyBarriers } from './barrier-report';
import { BAND_WIDTH, bandBounds, bandCount, compareBands, usdRange, usdRemaining, type CountBand } from './bands';
import { GREEDY_FALLBACK_NOTE, greedyImportedPlan, solveImported } from './imported-greedy';
import { buildOrganizerProgram, programScopeProblems, type OrganizerProgramInput } from './organizer-program';
import { SCENARIOS } from './scenarios';
import { solveJoint } from './solve';
import { PROGRAM_INPUT, READY, THREE_MEASURES, importRows, variedRow, type RosterRow } from './testing/imported-fixtures';
import { verifyPlan } from './verify';
import { computeWhatIf, defaultWhatIfInput, runWhatIf } from './whatif';
import { IMPORTED_TESTED_PAIR_LIMIT, runImportedBaselines, runImportedWhatIf } from './whatif-imported';

const EVAL = '2026-12-01';

function program(input: Partial<OrganizerProgramInput>, n = 1) {
  const r = buildOrganizerProgram({ ...PROGRAM_INPUT, ...input }, n);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r.problems));
  return r.opportunity;
}

const ONLINE: Partial<OrganizerProgramInput> = { format: 'online', requires_paid_travel: null, city: null, state: null, fee_usd: 0, hours_per_week: 2 };
/** 线下（Sacramento, CA）、免费、需要笔记本、没有年级范围。 */
const IN_PERSON_LAPTOP: Partial<OrganizerProgramInput> = { fee_usd: 0, grade_min: null, grade_max: null, required_devices: ['laptop'] };
const LAPTOP_AND_TRANSPORT: OrganizerMeasureInput[] = [
  { type: 'device', device: 'laptop', quantity: 'unlimited', unit_cost_usd: 20 },
  { type: 'transport_subsidy', quantity: 'unlimited', unit_cost_usd: 50, amount_usd: 50 },
];

function scenarioOf(rows: RosterRow[], opportunities: Scenario['opportunities'], measures: OrganizerMeasureInput[], budget: number): Scenario {
  const r = buildImportedScenario({ rows: importRows(rows), evaluation_date: EVAL, opportunities, measures, budget_usd: budget });
  if (r.status !== 'ok') throw new Error(JSON.stringify(r));
  return r.scenario;
}

const NO_LAPTOP: RosterRow = { ...READY, devices: 'smartphone;home_internet' };
const NO_TRANSPORT: RosterRow = { ...READY, transport: 'none' };
const NEITHER: RosterRow = { ...NO_LAPTOP, transport: 'none' };
const times = (n: number, row: RosterRow) => Array.from({ length: n }, () => row);

// ───────────────────────────── 检查工具 ─────────────────────────────

const isBand = (v: unknown): v is CountBand =>
  typeof v === 'object' && v !== null && ['zero', 'fewer_than', 'range'].includes((v as { kind?: unknown }).kind as string);

/**
 * 视图里可以出现的确切数字（不在档位或金额里的）：名单大小、档宽、主办方的设置（名额、预算、固定成本、最低比例、损失上限、
 * 最低新增）、说明代码里的机会个数、协调的轮数与上限、不给的说明的条数。
 */
const ALLOWED_NUMBER_KEYS = new Set([
  'student_count',
  'pair_count',
  'opportunity_count',
  'band_width',
  'capacity',
  'budget_usd',
  'fixed_usd',
  'min_ratio_percent',
  'loss_cap',
  'min_gain',
  'count',
  'rounds',
  'max_rounds',
  // 不给的说明有几条（句子数，不是人数）。
  'withheld_text_count',
  'withheld_note_count',
]);

/**
 * 走遍一个视图：每个计数对象都是形状正确的档位（返回它们）；金额（键名以 _usd 结尾）是确切或范围；其余数字的键都在白名单里。
 * 不合规的地方放进 problems。
 */
function audit(value: unknown, problems: string[], bands: CountBand[] = [], path = '', key = ''): CountBand[] {
  if (key.endsWith('_usd') && typeof value === 'object' && value !== null) {
    const m = value as { kind?: string; usd?: unknown; low?: unknown; high?: unknown };
    const ok = (m.kind === 'exact' && typeof m.usd === 'number') || (m.kind === 'range' && typeof m.low === 'number' && typeof m.high === 'number' && m.low < m.high);
    if (!ok) problems.push(`${path}: bad money ${JSON.stringify(value)}`);
    return bands;
  }
  if (isBand(value)) {
    const b = value;
    const shapeOk =
      b.kind === 'zero' ||
      (b.kind === 'fewer_than' && b.limit === BAND_WIDTH) ||
      (b.kind === 'range' && b.low % BAND_WIDTH === 0 && b.low >= BAND_WIDTH && b.high === b.low + BAND_WIDTH - 1);
    if (!shapeOk) problems.push(`${path}: bad band ${JSON.stringify(b)}`);
    bands.push(b);
    return bands;
  }
  if (typeof value === 'number') {
    if (!ALLOWED_NUMBER_KEYS.has(key)) problems.push(`${path}: exact number ${value}`);
    return bands;
  }
  if (Array.isArray(value)) value.forEach((v, k) => audit(v, problems, bands, `${path}[${k}]`, key));
  else if (typeof value === 'object' && value !== null) for (const [k, v] of Object.entries(value)) audit(v, problems, bands, `${path}.${k}`, k);
  return bands;
}

/** 三份视图（障碍汇总、What-if、基线对比）都过一遍；返回 What-if 等，方便再查具体的档位。 */
function allViews(s: Scenario) {
  const input = defaultWhatIfInput(s);
  const barriers = summarizeImportedBarriers(s);
  const whatIf = runImportedWhatIf(s, input);
  const baselines = runImportedBaselines(s, input);
  const problems: string[] = [];
  const bands = audit({ barriers, whatIf, baselines }, problems);
  return { barriers, whatIf, baselines, problems, bands };
}

/** JSON 里的字符串（去掉 ISO 日期与材料负担的固定行名）有没有这个数字。 */
function stringsMention(value: unknown, n: number): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      const t = v.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '').replace(/1–2 items|3 or more items/g, '');
      if (new RegExp(`(^|[^\\d.$])${n}([^\\d]|$)`).test(t)) out.push(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object' && v !== null) Object.values(v).forEach(walk);
  };
  walk(value);
  return out;
}

// ───────────────────────────── 分档本身 ─────────────────────────────

describe('bandCount / usdRange / compareBands', () => {
  it('0 → zero；1–9 → fewer than 10；n ≥ 10 → 宽度 10 的一档；不是非负整数时抛错', () => {
    expect(bandCount(0)).toEqual({ kind: 'zero' });
    for (const n of [1, 5, 9]) expect(bandCount(n)).toEqual({ kind: 'fewer_than', limit: 10 });
    expect(bandCount(10)).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(bandCount(19)).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(bandCount(25)).toEqual({ kind: 'range', low: 20, high: 29 });
    expect(bandCount(40_000)).toEqual({ kind: 'range', low: 40_000, high: 40_009 });
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => bandCount(bad)).toThrow();
    for (let n = 0; n < 200; n++) {
      const b = bandBounds(bandCount(n));
      expect(n >= b.low && n <= b.high, String(n)).toBe(true);
    }
  });

  it('金额范围：固定成本 + 档位 × 单价；单价 0 或档位 0 时确切；上界不超过预算；余额 = 预算 − 范围', () => {
    expect(usdRange(100, [{ band: bandCount(15), unit: 20 }])).toEqual({ kind: 'range', low: 300, high: 480 });
    expect(usdRange(100, [{ band: bandCount(15), unit: 0 }])).toEqual({ kind: 'exact', usd: 100 });
    expect(usdRange(0, [{ band: bandCount(0), unit: 20 }])).toEqual({ kind: 'exact', usd: 0 });
    expect(usdRange(0, [{ band: bandCount(3), unit: 25 }, { band: bandCount(12), unit: 10 }])).toEqual({ kind: 'range', low: 125, high: 415 });
    expect(usdRange(0, [{ band: bandCount(15), unit: 20 }], 350)).toEqual({ kind: 'range', low: 200, high: 350 });
    expect(usdRemaining(1000, { kind: 'range', low: 300, high: 480 })).toEqual({ kind: 'range', low: 520, high: 700 });
    expect(usdRemaining(1000, { kind: 'exact', usd: 100 })).toEqual({ kind: 'exact', usd: 900 });
  });

  it('净值只给比较：档位不重叠时说哪边多，重叠时说看不出', () => {
    expect(compareBands(bandCount(0), bandCount(0))).toBe('no_change');
    expect(compareBands(bandCount(4), bandCount(0))).toBe('gain_exceeds_loss');
    expect(compareBands(bandCount(25), bandCount(4))).toBe('gain_exceeds_loss');
    expect(compareBands(bandCount(0), bandCount(12))).toBe('loss_exceeds_gain');
    expect(compareBands(bandCount(14), bandCount(11))).toBe('unclear');
  });
});

// ───────────────────────────── 对抗性名单 ─────────────────────────────

describe('对抗性名单：重叠的分组用加减算不出小组的人数', () => {
  it('40 名学生：12 人只缺笔记本、3 人两样都缺、10 人只缺交通、15 人什么都不缺——以前 15 + 13 − 25 = 3', () => {
    const rows = [...times(12, NO_LAPTOP), ...times(3, NEITHER), ...times(10, NO_TRANSPORT), ...times(15, READY)];
    const s = scenarioOf(rows, [program(IN_PERSON_LAPTOP)], LAPTOP_AND_TRANSPORT, 5000);
    // 未保护的数字确实构成这个陷阱。
    const raw = tallyBarriers(s).summary;
    const row = (k: string) => raw.barrier_rows.find((r) => r.key === k)!.affected_pairs;
    expect([row('device'), row('transport'), raw.summary.with_unresolved_barrier]).toEqual([15, 13, 25]);
    const rawView = computeWhatIf(s, defaultWhatIfInput(s)).view;
    expect([rawView.G, ...rawView.selected.map((x) => x.students_served)]).toEqual([25, 15, 13]);

    const { barriers, whatIf, baselines, problems } = allViews(s);
    expect(problems).toEqual([]);
    const band = (k: string) => barriers.barrier_rows.find((r) => r.key === k)!.affected_pairs;
    expect([band('device'), band('transport'), barriers.summary.with_unresolved_barrier]).toEqual([bandCount(15), bandCount(13), bandCount(25)]);
    expect(whatIf.G).toEqual({ kind: 'range', low: 20, high: 29 });
    expect(whatIf.selected.map((x) => x.students_served)).toEqual([bandCount(15), bandCount(13)]);
    expect(whatIf.R0_count).toEqual(bandCount(15));
    expect(whatIf.net).toBe('gain_exceeds_loss');
    // 文字里也没有这些人数。
    for (const n of [3, 12, 13, 15, 25]) expect(stringsMention({ barriers, whatIf, baselines }, n), String(n)).toEqual([]);
  });

  it('30 名学生：12 人两样都缺、3 人只缺笔记本、15 人什么都不缺', () => {
    const rows = [...times(12, NEITHER), ...times(3, NO_LAPTOP), ...times(15, READY)];
    const s = scenarioOf(rows, [program(IN_PERSON_LAPTOP)], LAPTOP_AND_TRANSPORT, 5000);
    const { barriers, whatIf, baselines, problems } = allViews(s);
    expect(problems).toEqual([]);
    const band = (k: string) => barriers.barrier_rows.find((r) => r.key === k)!.affected_pairs;
    expect([band('device'), band('transport')]).toEqual([bandCount(15), bandCount(12)]);
    expect([whatIf.R0_count, whatIf.G, whatIf.R1_count]).toEqual([bandCount(15), bandCount(15), bandCount(30)]);
    for (const n of [3, 12, 15]) expect(stringsMention({ barriers, whatIf, baselines }, n), String(n)).toEqual([]);
  });

  it('12 名学生、2 人缺笔记本：现在可达 10–19、新增 fewer than 10，成本是范围', () => {
    const rows = [...times(2, NO_LAPTOP), ...times(10, READY)];
    const s = scenarioOf(rows, [program({ ...ONLINE, required_devices: ['laptop'], grade_min: null, grade_max: null })], [LAPTOP_AND_TRANSPORT[0]], 1000);
    const { barriers, whatIf, baselines, problems } = allViews(s);
    expect(problems).toEqual([]);
    expect(barriers.barrier_rows.find((r) => r.key === 'device')!.affected_pairs).toEqual({ kind: 'fewer_than', limit: 10 });
    expect([whatIf.R0_count, whatIf.R1_count, whatIf.G, whatIf.L]).toEqual([bandCount(10), bandCount(12), bandCount(2), bandCount(0)]);
    expect(whatIf.selected[0].students_served).toEqual({ kind: 'fewer_than', limit: 10 });
    expect(whatIf.cost.total_usd).toEqual({ kind: 'range', low: 20, high: 180 });
    expect(whatIf.cost.remaining_usd).toEqual({ kind: 'range', low: 820, high: 980 });
    // 基线对比里「2 rounds」是协调的轮数，不是人数，所以只查两份报告与基线各行的数字（audit 已查过）。
    void baselines;
    expect(stringsMention({ barriers, whatIf }, 2)).toEqual([]);
  });

  it('20 名学生、11 人 12 年级，项目只收 12 年级：留下 11 人（可以算）；其余 9 人不出现', () => {
    const rows = [...times(11, { ...READY, grade: '12' }), ...times(9, { ...READY, grade: '10' })];
    const s = scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: 12, grade_max: 12 })], [], 0);
    expect(programScopeProblems(s)).toEqual([]);
    const { barriers, whatIf, baselines, problems } = allViews(s);
    expect(problems).toEqual([]);
    expect(barriers.eligibility.map((r) => r.pairs)).toEqual([bandCount(11), bandCount(9), bandCount(0)]);
    expect(whatIf.R0_count).toEqual(bandCount(11));
    for (const n of [9, 11]) expect(stringsMention({ barriers, whatIf, baselines }, n), String(n)).toEqual([]);
  });
});

// ───────────────────────────── 性质测试 ─────────────────────────────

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

describe('性质：随机名单上，每个显示出来的计数都是档位（0、fewer than 10 或 10 一档），并且是真实数字的那一档', () => {
  const VARIANTS: RosterRow[] = [READY, NO_LAPTOP, NO_TRANSPORT, NEITHER, { ...READY, budget_usd: '0' }, { ...READY, hours_per_week: '1' }, { ...READY, grade: '8' }, { ...READY, grade: '' }, { ...READY, devices: '' }];
  const MEASURES: OrganizerMeasureInput[] = [
    ...LAPTOP_AND_TRANSPORT,
    { type: 'fee_waiver', quantity: 'unlimited', unit_cost_usd: 40, amount_usd: 'fee_only' },
    { type: 'time_support', hours_per_week: 3, quantity: 6, unit_cost_usd: 15 },
  ];

  it('40 份随机名单（3–45 人、1–2 个项目、0–4 项措施、不同预算）', { timeout: 60_000 }, () => {
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed);
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
      const n = 3 + Math.floor(r() * 43);
      const rows = Array.from({ length: n }, () => (r() < 0.5 ? READY : pick(VARIANTS)));
      const opps = [program({ ...(r() < 0.5 ? ONLINE : {}), fee_usd: pick([0, 40]), required_devices: pick([[], ['laptop']] as const).slice(), grade_min: null, grade_max: null }, 1)];
      if (r() < 0.4) opps.push(program({ ...ONLINE, title: 'Second', required_devices: ['laptop'], grade_min: null, grade_max: null }, 2));
      const s = scenarioOf(rows, opps, MEASURES.filter(() => r() < 0.6), pick([0, 60, 200, 1000, 5000]));
      const { barriers, whatIf, problems, bands } = allViews(s);
      expect(problems, `seed ${seed}`).toEqual([]);
      checked += bands.length;
      // 是真实数字的那一档（与未保护的计算比对几个总数）。
      const raw = computeWhatIf(s, defaultWhatIfInput(s), [], { baselines: false, solve: (e, o) => solveImported(e, o).result }).view;
      if (raw.R0_count !== null) {
        expect([whatIf.R0_count, whatIf.R1_count, whatIf.G, whatIf.L], `seed ${seed}`).toEqual([raw.R0_count, raw.R1_count, raw.G, raw.L].map((x) => bandCount(x!)));
        whatIf.selected.forEach((x, k) => expect(x.students_served).toEqual(bandCount(raw.selected[k].students_served)));
      }
      const tally = tallyBarriers(s).summary;
      expect(barriers.eligibility.map((x) => x.pairs)).toEqual(tally.eligibility.map((x) => bandCount(x.pairs)));
      expect(barriers.R0_count).toEqual(bandCount(tally.summary.reachable_now));
    }
    expect(checked).toBeGreaterThan(2000);
  });
});

// ───────────────────────────── 年级范围 ─────────────────────────────

describe('年级范围必须留下至少 10 名学生（每次改设置都是一次新的查询）', () => {
  const rows: RosterRow[] = [...times(3, { ...READY, grade: '12' }), ...Array.from({ length: 47 }, (_, k) => ({ ...READY, grade: String(9 + (k % 3)) }))];
  const s = scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: 12, grade_max: 12 })], [], 0);

  it('只留下 3 名学生：too_few_in_scope；问题里不说留下了几个人', () => {
    expect(programScopeProblems(s)).toEqual([{ field: 'grade_min', code: 'too_few_in_scope', params: { min: 10 } }]);
  });

  it('留下 10 名及以上、或没有排除任何人时不报；8 人的名单没有排除任何人时也不报', () => {
    expect(programScopeProblems(scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: 11, grade_max: 12 })], [], 0))).toEqual([]);
    expect(programScopeProblems(scenarioOf(rows, [program({ ...ONLINE, required_devices: [], grade_min: null, grade_max: null })], [], 0))).toEqual([]);
    expect(programScopeProblems(scenarioOf(rows.slice(3, 11), [program({ ...ONLINE, required_devices: [], grade_min: null, grade_max: null })], [], 0))).toEqual([]);
    expect(programScopeProblems(scenarioOf(rows.slice(0, 8), [program({ ...ONLINE, required_devices: [], grade_min: 12, grade_max: 12 })], [], 0)).map((p) => p.code)).toEqual(['too_few_in_scope']);
    expect(programScopeProblems({ ...s, opportunities: catalogOpportunities({ demo: false }).slice(0, 2) })).toEqual([]);
  });
});

// ───────────────────────────── 求解器断崖 ─────────────────────────────

describe('求解器断崖：2,000 名学生 × 自己的项目 + 目录里全部真实机会（2026-12-02：40 个）、三项不限名额的措施', () => {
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
    // 测试过的最大规模（IMPORTED_TESTED_PAIR_LIMIT）就是这个场景；目录变大时这里会提醒更新上限。
    expect(s.students.length * s.opportunities.length).toBeLessThanOrEqual(IMPORTED_TESTED_PAIR_LIMIT);
    expect(s.opportunities.length).toBeGreaterThanOrEqual(20);
    const raw = solveJoint(s);
    expect([raw.status, raw.G]).toEqual(['SEARCH_LIMIT_REACHED', 0]);
    const t = performance.now();
    const v = runImportedWhatIf(s, defaultWhatIfInput(s));
    const ms = performance.now() - t;
    expect(v.status).toBe('SEARCH_LIMIT_REACHED');
    expect(v.search).toEqual({ limit_reached: true, greedy_used: true });
    expect(v.G?.kind).toBe('range');
    expect(v.verification.passed).toBe(true);
    if (v.cost.total_usd?.kind === 'range') expect(v.cost.total_usd.high).toBeLessThanOrEqual(3000);
    expect(v.size_warning).toBeNull();
    // 求解器那句「placeholder plan with no measures enabled」说的是它自己的空方案，换成贪心方案的说明（不含数字，所以给页面）。
    expect(v.solver_notes.join(' ')).not.toMatch(/placeholder plan/);
    expect(v.solver_notes).toContain(GREEDY_FALLBACK_NOTE);
    // 宽松的上限（全套测试并行时会慢一些）；单独跑约 2 秒。
    expect(ms).toBeLessThan(20_000);
  });

  it('贪心方案本身：独立复核通过；预算 $300 / $100,000 时也比求解器的空方案好', { timeout: 60_000 }, () => {
    for (const budget of [300, 100_000]) {
      const s = scenarioAt(budget);
      const out = solveImported(s);
      expect(out.fallback).toBe('greedy');
      expect(out.result.status).toBe('SEARCH_LIMIT_REACHED');
      expect(out.result.G).toBeGreaterThan(0);
      expect(verifyPlan(s, out.result).passed).toBe(true);
      expect(out.result.cost.total_usd).toBeLessThanOrEqual(budget);
      expect(out.result.notes.some((n) => n.includes('placeholder plan'))).toBe(false);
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

  it('示例场景的 What-if 不受影响：确切数字照旧（逐字节的指纹见 ./sample-output-fingerprint.test.ts）', () => {
    for (const { scenario } of SCENARIOS) {
      const view = runWhatIf(scenario, defaultWhatIfInput(scenario));
      expect(view.is_sample).toBe(true);
      expect('search' in view).toBe(false);
      expect(typeof view.R0_count).toBe('number');
    }
  });
});

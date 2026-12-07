/**
 * 只给测试用（不是 *.test.ts，vitest 不把它当测试文件；不要从页面引用）：
 * 生成匿名结果汇总（AnonymizedOutcomeSummary，lib/outcomes 的形状）的确定性数据，给结果统计的单元测试和数据库对照测试共用。
 * 全部是虚构数据。
 */
import { lcg } from '../joint/testing/fixtures';
import { OUTCOME_SUMMARY_SCHEMA_VERSION, type AnonymizedOutcomeSummary } from '../outcomes';
import { OUTCOME_STAGES, type OpportunityCategory } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';

/** 一份匿名汇总：每个格子的值由 value(格子编号) 给出（格子按 阶段×来源、再 来源×类别 的顺序编号）。 */
export function outcomeSummary(period: string | null, value: (cell: number) => number): AnonymizedOutcomeSummary {
  let cell = 0;
  const stages = {} as AnonymizedOutcomeSummary['stages'];
  for (const stage of OUTCOME_STAGES) stages[stage] = { self_reported: value(cell++), simulated: value(cell++) };
  const categories = { self_reported: {}, simulated: {} } as Record<'self_reported' | 'simulated', Record<OpportunityCategory, number>>;
  for (const source of ['self_reported', 'simulated'] as const) {
    for (const c of OPPORTUNITY_CATEGORIES) categories[source][c] = value(cell++);
  }
  return { schema_version: OUTCOME_SUMMARY_SCHEMA_VERSION, period, stages, categories };
}

/** 格子总数（5 个阶段 × 2 个来源 + 2 个来源 × 10 个类别）。 */
export const OUTCOME_CELLS = OUTCOME_STAGES.length * 2 + 2 * OPPORTUNITY_CATEGORIES.length;

/**
 * count 份随机的匿名汇总（固定种子）：每个格子以 zeroRate 的概率为 0，否则是 1–maxValue 的整数（maxValue 超过 5 时可以测截断）。
 */
export function randomOutcomeSummaries(
  seed: number,
  count: number,
  period: string | null,
  options: { maxValue?: number; zeroRate?: number } = {},
): AnonymizedOutcomeSummary[] {
  const rnd = lcg(seed);
  const max = options.maxValue ?? 8;
  const zeroRate = options.zeroRate ?? 0.5;
  return Array.from({ length: count }, () => outcomeSummary(period, () => (rnd() < zeroRate ? 0 : 1 + Math.floor(rnd() * max))));
}

/** 主办方账号的样子（isOrganizerAccount 认的）。 */
export const ORGANIZER_ACCOUNT = { age_band: '18_plus', roles: ['student', 'organizer'] } as const;

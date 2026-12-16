/**
 * 示例日期的提前预警：仓库自带的示例 / 占位机会（data/scenarios/*.json 里的 opportunities，data/opportunities.json
 * 里 is_sample: true 的记录）的截止、开始、结束日期，以及以日期开头的时段标签，都必须比**真实的今天**晚至少 60 天。
 *
 * 这些日期是虚构的。它们一旦过去，演示主线（Quest Details 显示「截止日期已过」、示例机会进了归档）和 e2e 就会坏。
 * 这个测试**有意使用真实时钟**（new Date()），不注入 today：它的作用就是在日期快过期前提前两个月失败，提醒把示例日期往后挪。
 * 失败时把对应日期（及同一条记录里的其它日期、时段标签）一起往后挪，保持截止 < 开始 ≤ 结束、星期几不变；不要改 id，
 * 不要动真实机会（is_sample 不是 true 的记录）。README.md 的「Known demo limits」里写了占位活动的截止日期，挪日期时一起改。
 * 场景的 evaluation_date 不在检查范围内：它是固定的评估日，故意留在过去，让组织者端的结果不随时间变化。
 */
import { describe, expect, it } from 'vitest';
import opportunitiesJson from '@/data/opportunities.json';
import deviceLoanJson from '@/data/scenarios/device-loan.json';
import venueTradeoffJson from '@/data/scenarios/venue-tradeoff.json';
import sharedSupportJson from '@/data/scenarios/shared-support.json';

const MIN_DAYS_AHEAD = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

type DatedRecord = {
  id?: unknown;
  is_sample?: unknown;
  deadline?: unknown;
  time_commitment?: { start_date?: unknown; end_date?: unknown } | null;
};

type DateCheck = { file: string; id: string; field: string; date: string };

function recordDates(file: string, rec: DatedRecord): DateCheck[] {
  const id = String(rec.id ?? '(no id)');
  const out: DateCheck[] = [];
  const add = (field: string, v: unknown) => {
    if (typeof v === 'string') out.push({ file, id, field, date: v });
  };
  add('deadline', rec.deadline);
  add('time_commitment.start_date', rec.time_commitment?.start_date);
  add('time_commitment.end_date', rec.time_commitment?.end_date);
  return out;
}

function scenarioDates(file: string, scenario: Record<string, unknown>): DateCheck[] {
  const out: DateCheck[] = [];
  const opps = Array.isArray(scenario.opportunities) ? (scenario.opportunities as DatedRecord[]) : [];
  for (const o of opps) out.push(...recordDates(file, o));
  const slots = (scenario.opportunity_time_slots ?? {}) as Record<string, unknown>;
  for (const [oppId, label] of Object.entries(slots)) {
    const m = typeof label === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(label) : null;
    if (m) out.push({ file, id: oppId, field: `opportunity_time_slots (label "${label}")`, date: m[1] });
  }
  return out;
}

function allSampleDates(): DateCheck[] {
  const out: DateCheck[] = [];
  for (const o of opportunitiesJson as DatedRecord[]) {
    if (o.is_sample === true) out.push(...recordDates('data/opportunities.json', o));
  }
  out.push(...scenarioDates('data/scenarios/device-loan.json', deviceLoanJson as unknown as Record<string, unknown>));
  out.push(...scenarioDates('data/scenarios/venue-tradeoff.json', venueTradeoffJson as unknown as Record<string, unknown>));
  out.push(...scenarioDates('data/scenarios/shared-support.json', sharedSupportJson as unknown as Record<string, unknown>));
  return out;
}

function parseUTC(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(t) ? null : t;
}

describe('示例 / 占位机会的日期离今天还远（真实时钟）', () => {
  const checks = allSampleDates();

  it('找到了要检查的示例日期（防止数据结构变了以后测试静默通过）', () => {
    expect(checks.some((c) => c.file === 'data/opportunities.json')).toBe(true);
    expect(checks.some((c) => c.file === 'data/scenarios/device-loan.json')).toBe(true);
    expect(checks.some((c) => c.file === 'data/scenarios/venue-tradeoff.json')).toBe(true);
  });

  it(`每个示例日期都至少在 ${MIN_DAYS_AHEAD} 天以后`, () => {
    // 有意用真实时钟，见文件头。
    const now = new Date();
    const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const today = new Date(todayUTC).toISOString().slice(0, 10);
    const problems: string[] = [];
    for (const c of checks) {
      const t = parseUTC(c.date);
      if (t === null) {
        problems.push(`${c.file}: ${c.id} ${c.field} = "${c.date}" is not a valid YYYY-MM-DD date`);
        continue;
      }
      const daysAhead = Math.round((t - todayUTC) / DAY_MS);
      if (daysAhead < MIN_DAYS_AHEAD) {
        problems.push(
          `${c.file}: ${c.id} ${c.field} = ${c.date} is ${daysAhead} days from today (${today}), less than ${MIN_DAYS_AHEAD}; ` +
            'move this sample date later; it is fictional',
        );
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});

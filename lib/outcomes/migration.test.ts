import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OUTCOME_STAGES } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';

/**
 * 0003 的数据库守卫把阶段和类别清单写死在 SQL 里；这里保证它们和 TS 的清单一致，不会悄悄走样。
 * 如果这个测试失败：改了 OUTCOME_STAGES / OPPORTUNITY_CATEGORIES，就要写一个新迁移更新 outcome_submissions_guard。
 */
const sql = readFileSync(join(__dirname, '../../supabase/migrations/0003_outcome_submissions.sql'), 'utf8');

function sqlArray(name: string): string[] {
  const m = sql.match(new RegExp(`${name} constant text\\[\\] := array\\[([^\\]]*)\\]`));
  if (!m) throw new Error(`${name} not found in 0003_outcome_submissions.sql`);
  return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
}

/** Postgres 的 collate "C" 按字节序排序；SQL 里的数组按这个顺序写，比较时 array_agg(... order by key collate "C") 才相等。 */
const byteOrder = (xs: readonly string[]) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

describe('0003 guard lists match the TypeScript lists', () => {
  it('stage keys equal OUTCOME_STAGES, written in byte order', () => {
    expect(sqlArray('stage_keys')).toEqual(byteOrder(OUTCOME_STAGES));
  });
  it('category keys equal OPPORTUNITY_CATEGORIES, written in byte order', () => {
    expect(sqlArray('category_keys')).toEqual(byteOrder(OPPORTUNITY_CATEGORIES));
  });
  it('source keys are self_reported and simulated', () => {
    expect(sqlArray('source_keys')).toEqual(['self_reported', 'simulated']);
  });
  it('trigger functions are not executable by public, anon or authenticated', () => {
    for (const fn of ['outcome_submissions_guard', 'delete_outcomes_on_withdrawal']) {
      for (const role of ['public', 'anon', 'authenticated']) {
        expect(sql).toContain(`revoke all on function public.${fn}() from ${role};`);
      }
    }
  });
});

/**
 * 导入名单的地区分布（C3，纯函数）：protectRosterRegions(rows)。
 *
 * - 只读每行的 country / state（./regions 的 rosterRegionOf）：美国按州，其他国家只按国家（自由文字的州 / 省不分组、
 *   不输出），country 为空或美国学生的 state 为空 / 不是州代码 → unknown。
 * - 名单不到 MIN_GROUP_SIZE（10）名学生：status = 'insufficient'，不分地区（groups 为空），只给名单总人数
 *   （整份名单的人数照常显示，与 C2 的报告相同）。
 * - 否则每个出现过的地区一格，人数走 lib/joint/small-cells 的 protectTable：
 *   关系只有一条——名单总人数（'fixed'，照常显示）= 各地区人数之和（含 unknown）。
 *   1–9 人的地区不显示；再做互补抑制：已知总数减去显示的各地区，剩下的（不显示的各地区合计）也不能是 1–9 人，
 *   否则再藏一格（人数最少的那一格，可能是不少于 10 人的地区）。所以「不显示」不等于「少于 10 人」，
 *   页面不能把不显示的地区一律写成「少于 10 人」。
 * - 顺序固定（./regions 的 compareRegions：美国各州 → 其他国家 → unknown），不按人数排序。
 * - 名单是这位主办方自己的学生，不代表当地需求：这里只数人，不做任何「人数 ÷ 机会」之类的计算。
 *
 * 纯函数：不读时钟、无随机、无 IO、不修改输入。
 */
import { MIN_GROUP_SIZE, cellResult, protectTable, rangeSet, type ProtectedCount, type ProtectionCell } from '../joint/small-cells';
import type { DataStatus } from './catalog';
import { compareRegions, regionKey, rosterRegionOf, type RegionRef, type RosterRegionInput } from './regions';

export interface RosterRegionCount {
  region: RegionRef;
  /** 这个地区的学生人数（受保护：不显示时没有任何数字）。 */
  students: ProtectedCount;
}

export interface ProtectedRosterRegions {
  status: DataStatus;
  /** 名单总人数（照常显示）。 */
  student_count: number;
  /** = MIN_GROUP_SIZE。 */
  min_group_size: number;
  /** status = 'insufficient' 时为空数组。 */
  groups: RosterRegionCount[];
}

/** 名单总人数那一格的 id（不会与 regionKey 的结果重名）。 */
const TOTAL_ID = 'roster_total';

/** 名单的地区分布，人数受保护（规则见文件头）。 */
export function protectRosterRegions(rows: readonly RosterRegionInput[]): ProtectedRosterRegions {
  const n = rows.length;
  if (n < MIN_GROUP_SIZE) return { status: 'insufficient', student_count: n, min_group_size: MIN_GROUP_SIZE, groups: [] };

  const byKey = new Map<string, { region: RegionRef; students: Set<number> }>();
  rows.forEach((row, index) => {
    const region = rosterRegionOf(row);
    const key = regionKey(region);
    let group = byKey.get(key);
    if (group === undefined) {
      group = { region, students: new Set<number>() };
      byKey.set(key, group);
    }
    group.students.add(index);
  });
  const groups = [...byKey.values()].sort((a, b) => compareRegions(a.region, b.region));

  const cells: ProtectionCell[] = [
    { id: TOTAL_ID, role: 'fixed', students: rangeSet(n) },
    ...groups.map((g): ProtectionCell => ({ id: regionKey(g.region), role: 'cell', students: g.students })),
  ];
  const suppressed = protectTable(cells, [{ total: TOTAL_ID, parts: groups.map((g) => regionKey(g.region)) }]);

  return {
    status: 'ok',
    student_count: n,
    min_group_size: MIN_GROUP_SIZE,
    groups: groups.map((g) => ({ region: g.region, students: cellResult(suppressed, regionKey(g.region), g.students.size) })),
  };
}

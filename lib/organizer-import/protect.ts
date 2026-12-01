/**
 * 小组人数保护（纯函数）。产品规则：任何少于最小组规模的组都不显示数字
 * （any group smaller than the minimum group size shows no number）。
 *
 * 导入页唯一显示的计数（每列留空的学生数）现在就用它；C2 的报告格子（障碍汇总、What-if 在导入名单上的计数）
 * 也要用同一个函数，不另写一份。
 *
 * 为什么也看补集：总数 total 已经显示了，若 count 可以显示而 total − count 是 1–9，
 * 读者一减就知道那一小组有几个人。所以只有 count 和 total − count 都是 0 或不少于最小组规模时才显示确切数字。
 */

/** 最小组规模：少于这么多名学生的组不显示数字。 */
export const MIN_GROUP_SIZE = 10;

export type ProtectedCount = { kind: 'exact'; count: number } | { kind: 'suppressed' };

/**
 * 一个计数能不能原样显示。count = 这一组的人数，total = 全部人数（count 所在的整体）。
 * 输入不合理（不是非负整数、count > total）时一律不显示（宁可少显示）。
 */
export function protectCount(count: number, total: number, minGroupSize: number = MIN_GROUP_SIZE): ProtectedCount {
  const valid = Number.isInteger(count) && Number.isInteger(total) && count >= 0 && count <= total;
  if (!valid) return { kind: 'suppressed' };
  const showable = (n: number) => n === 0 || n >= minGroupSize;
  return showable(count) && showable(total - count) ? { kind: 'exact', count } : { kind: 'suppressed' };
}

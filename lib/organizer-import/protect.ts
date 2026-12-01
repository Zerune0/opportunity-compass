/**
 * 小组人数保护：规则只有一份，在 lib/joint/small-cells.ts（导入页的留空数与 C2 的报告格子共用）。
 * 这里转导出，导入页（app/organizer/import/）照旧从本模块拿 MIN_GROUP_SIZE / protectCount。
 *
 * 为什么也看补集：总数 total 已经显示了，若 count 可以显示而 total − count 是 1–9，
 * 读者一减就知道那一小组有几个人。所以只有 count 和 total − count 都是 0 或不少于最小组规模时才显示确切数字。
 */
export { MIN_GROUP_SIZE, isShowableGroupSize, protectCount, type ProtectedCount } from '../joint/small-cells';

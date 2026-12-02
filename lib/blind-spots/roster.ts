/**
 * 导入名单的地区（C3，纯函数）：rosterRegionsAtLeast(rows)、importPageBlankCountsShown(rows)。
 *
 * 隐私规则（两轮审查后的定稿）：这份报告对名单**只列出地区，不给任何地区的人数**。列出的地区 = 学生不少于
 * MIN_GROUP_SIZE 名、**并且**列出它不会让人（连同导入页显示的留空数）算出一个 1–9 人的小数字的地区。
 * - 不给人数：地区人数（含「地点不明」）与导入页显示的「country / state 留空数」相减，能算出被隐藏地区的人数；
 *   被隐藏的地区单独列一行，本身也暴露「这里有 1–9 人」。所以少于门槛的地区与地点不明的学生不逐个列出
 *   （报告里总是附一条 roster_other_places，不论是否真有这样的学生）。
 * - 卡在门槛上的推算：读者从「列出了 |L| 个地区」与名单总人数 n 能推出：列出地区以外的学生 ≤ n − 10×|L|。
 *   其中有 c 名学生一定在所有列出地区之外、且人数在导入页确切显示（c 取下面两项里适用的最大值，都不适用时为 0）：
 *     · country 留空数：导入页显示它时（国家没填的学生不属于任何地区）；
 *     · state 留空数：导入页显示它、**且**列出的地区全是美国的州、又都不是属地代码（PR 等）时
 *       （列出的是国家时，没填州的学生可能就在那个国家；列出 PR 等时，country = PR、没填州的学生就在 PR）。
 *   s = n − MIN_GROUP_SIZE×|L| − c 是「其余列出地区以外的学生」的上界。s 是 1–9 时，配合导入页隐藏的格子（隐藏本身
 *   说明它是 1–9）能把一个小组压到确切的 1 人（审查的三个例子见 roster.test.ts）。所以只要 1 ≤ s ≤ 9 且还有列出的
 *   地区，就去掉固定顺序里**最后一个**列出的地区（不看人数），重算 c 与 s，直到 s = 0、s ≥ 10 或一个都不列。
 *   输出里没有任何「去掉了地区」的标记：regions 只是变短。
 * - importPageBlankCountsShown 照写导入页（app/organizer/import/present.ts 的
 *   protectBlankCounts(blankCountsOfRows(rows), rows.length)）对 country / state 两格的规则（lib 不能 import app/），
 *   页面那边有测试把两者对拍。
 * - 名单不到 MIN_GROUP_SIZE 名学生：status = 'insufficient'，regions 为空，只给名单总人数（页面本来就显示）。
 * - 地区：./regions 的 rosterRegionOf——美国按州（属地国家代码按美国地区），其他国家只按国家（自由文字的
 *   州 / 省不分组、不输出）；国家不明、或美国学生的州不明的，不算任何地区。
 * - 顺序固定（./regions 的 compareRegions），不按人数排序。
 * - 名单是这位主办方自己的学生，不代表当地需求：这里只数人决定「列不列这个地区」，不做任何「人数 ÷ 机会」之类的计算。
 *
 * 纯函数：不读时钟、无随机、无 IO、不修改输入。
 */
import { MIN_GROUP_SIZE, protectCount } from '../joint/small-cells';
import type { DataStatus } from './catalog';
import { US_TERRITORY_COUNTRY_CODES, compareRegions, regionKey, rosterRegionOf, type RegionRef, type RosterRegionInput } from './regions';

export interface RosterRegions {
  status: DataStatus;
  /** 名单总人数。 */
  student_count: number;
  /** = MIN_GROUP_SIZE。 */
  min_group_size: number;
  /** 列出的地区（规则见文件头，不带人数），固定顺序；status = 'insufficient' 时为空数组。 */
  regions: RegionRef[];
}

/**
 * 导入页对 country / state 两列显示的留空数（null = 不显示）。与 protectBlankCounts(blankCountsOfRows(rows), rows.length)
 * 的这两格相同：
 * - 留空 = 值是 null（与 blankCountsOfRows 一致）；
 * - 每格各自经 protectCount（这一格与它的补集都是 0 或不少于 MIN_GROUP_SIZE 才显示）；
 * - state 另外要求「state 留空 − country 留空」（有国家、没填州的人数）经 protectCount 也能显示，否则不显示。
 * 导入页在名单不到 MIN_GROUP_SIZE 人时整张表都不显示；这一条不在这里（本模块只在名单够大时用它）。
 */
export function importPageBlankCountsShown(rows: readonly RosterRegionInput[]): { country: number | null; state: number | null } {
  const total = rows.length;
  const country = rows.filter((r) => r.country === null).length;
  const state = rows.filter((r) => r.state === null).length;
  const c = protectCount(country, total);
  const s = protectCount(state, total);
  const diff = protectCount(state - country, total);
  return {
    country: c.kind === 'exact' ? c.count : null,
    state: s.kind === 'exact' && diff.kind === 'exact' ? s.count : null,
  };
}

/** 导入页确切显示、且一定在所有列出地区之外的学生数（规则见文件头）。 */
function knownOutside(listed: readonly RegionRef[], shown: { country: number | null; state: number | null }): number {
  let c = shown.country ?? 0;
  const stateApplies = listed.every((r) => r.kind === 'us_state' && !US_TERRITORY_COUNTRY_CODES.includes(r.state));
  if (stateApplies && shown.state !== null) c = Math.max(c, shown.state);
  return c;
}

/** 名单里列出的地区（规则见文件头）。 */
export function rosterRegionsAtLeast(rows: readonly RosterRegionInput[]): RosterRegions {
  const n = rows.length;
  if (n < MIN_GROUP_SIZE) return { status: 'insufficient', student_count: n, min_group_size: MIN_GROUP_SIZE, regions: [] };

  const counts = new Map<string, { region: RegionRef; students: number }>();
  for (const row of rows) {
    const region = rosterRegionOf(row);
    if (region === null) continue;
    const key = regionKey(region);
    const entry = counts.get(key);
    if (entry === undefined) counts.set(key, { region, students: 1 });
    else entry.students += 1;
  }
  let listed = [...counts.values()]
    .filter((e) => e.students >= MIN_GROUP_SIZE)
    .map((e) => e.region)
    .sort(compareRegions);

  // 卡在门槛上时从后往前去掉地区，直到推不出小数字。
  const shown = importPageBlankCountsShown(rows);
  while (listed.length > 0) {
    const s = n - MIN_GROUP_SIZE * listed.length - knownOutside(listed, shown);
    if (s === 0 || s >= MIN_GROUP_SIZE) break;
    listed = listed.slice(0, -1);
  }
  return { status: 'ok', student_count: n, min_group_size: MIN_GROUP_SIZE, regions: listed };
}

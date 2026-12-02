/**
 * 地区（C3）：美国按州，其他国家只按国家，填不全的归 unknown。目录机会的地点与导入名单的地区用同一套写法，
 * 页面上两张表可以直接对照。
 *
 * - 美国州代码沿用导入模板的 US_STATES（lib/organizer-import/columns：50 州 + DC + 5 个属地，共 56 个），顺序也沿用
 *   （按州名的字母顺序，特区与属地在最后）。名单里美国学生的 state 只可能是这些代码，所以目录也按这一份数。
 * - 只认代码（去掉首尾空白、不分大小写），不把全称转成代码：导入模板也只收代码（columns.ts 的 usStateCodeForName
 *   只用于报错提示，不用于转换）。对不上的按「州不明」处理，不猜。
 * - 其他国家的 state 是自由文字（导入时原样保存）：不分组、不输出。
 * - 国家代码：去掉首尾空白、转大写后必须是两个英文字母，否则按 unknown（不猜）。
 *
 * 纯函数：不读时钟、无随机、无 IO。
 */
import { US_STATES } from '../organizer-import/columns';
import type { OrganizerImportRow } from '../types';

/** 计入「按州」统计的美国州 / 特区 / 属地代码（= 导入模板接受的代码，共 56 个，按模板的顺序）。 */
export const US_REGION_CODES: readonly string[] = Object.keys(US_STATES);

/**
 * 一个地区：美国的某个州（us_state）、美国以外的某个国家（country，不会是 US）、或者看不出来（unknown）。
 * 名单里 country 为空、不是两个字母，或美国学生的 state 为空 / 不是州代码时都是 unknown。
 */
export type RegionRef = { kind: 'us_state'; state: string } | { kind: 'country'; country: string } | { kind: 'unknown' };

export type RegionKind = RegionRef['kind'];

/** 全部地区种类（界面层的测试用它检查每种都有文案）。 */
export const REGION_KINDS: readonly RegionKind[] = ['us_state', 'country', 'unknown'];

/** 名单里决定地区的两列。OrganizerImportRow / OrganizerImportRecord.rows 的每一行都符合。 */
export type RosterRegionInput = Pick<OrganizerImportRow, 'country' | 'state'>;

const COUNTRY_RE = /^[A-Z]{2}$/;

/** 国家代码：去掉首尾空白、转大写后是两个字母才收，否则 null。 */
export function normalizeCountry(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase();
  return COUNTRY_RE.test(v) ? v : null;
}

/** 美国州代码（不分大小写）；不是 US_REGION_CODES 里的代码时 null（全称也是 null，不转换）。 */
export function normalizeUsState(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(US_STATES, v) ? v : null;
}

/** 名单一行属于哪个地区：美国按州，其他国家只按国家，填不全的归 unknown。 */
export function rosterRegionOf(row: RosterRegionInput): RegionRef {
  const country = normalizeCountry(row.country);
  if (country === null) return { kind: 'unknown' };
  if (country === 'US') {
    const state = normalizeUsState(row.state);
    return state === null ? { kind: 'unknown' } : { kind: 'us_state', state };
  }
  return { kind: 'country', country };
}

/** 地区的唯一键（内部分组用）：`us_state:TX`、`country:CA`、`unknown`。 */
export function regionKey(region: RegionRef): string {
  switch (region.kind) {
    case 'us_state':
      return `us_state:${region.state}`;
    case 'country':
      return `country:${region.country}`;
    case 'unknown':
      return 'unknown';
  }
}

/**
 * 地区的固定顺序：美国各州（按 US_REGION_CODES 的顺序）→ 其他国家（按代码）→ unknown。
 * 刻意不按人数排序：按人数排序会让不显示人数的地区之间露出大小关系。
 */
export function compareRegions(a: RegionRef, b: RegionRef): number {
  const rank = (r: RegionRef) => (r.kind === 'us_state' ? 0 : r.kind === 'country' ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (a.kind === 'us_state' && b.kind === 'us_state') return US_REGION_CODES.indexOf(a.state) - US_REGION_CODES.indexOf(b.state);
  if (a.kind === 'country' && b.kind === 'country') return a.country < b.country ? -1 : a.country > b.country ? 1 : 0;
  return 0;
}

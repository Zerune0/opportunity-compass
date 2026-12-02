/**
 * 地区（C3）：美国按州，其他国家只按国家。目录机会的地点与导入名单的地区用同一套写法，页面上可以直接对照。
 *
 * - 美国州代码沿用导入模板的 US_STATES（lib/organizer-import/columns：50 州 + DC + 5 个属地，共 56 个），顺序也沿用
 *   （按州名的字母顺序，特区与属地在最后）。名单里美国学生的 state 只可能是这些代码，所以目录也按这一份数。
 * - 只认代码（去掉首尾空白、不分大小写），不把全称转成代码：导入模板也只收代码（columns.ts 的 usStateCodeForName
 *   只用于报错提示，不用于转换）。对不上的按「州不明」处理，不猜。
 * - 美国属地 PR / GU / VI / AS / MP 也是 ISO 国家代码：country 写成这几个之一时，按对应的美国地区（us_state）归类
 *   （目录与名单同一口径；country = US、state = PR 也落在同一处）。DC 不是国家代码，不受影响。
 * - 其他国家的 state 是自由文字（导入时原样保存）：不分组、不输出。
 * - 国家代码：去掉首尾空白、转大写后必须是两个英文字母，否则按「地点不明」（不猜）。
 *
 * 纯函数：不读时钟、无随机、无 IO。
 */
import { US_NON_STATE_CODES, US_STATES } from '../organizer-import/columns';
import type { OrganizerImportRow } from '../types';

/** 计入「按州」统计的美国州 / 特区 / 属地代码（= 导入模板接受的代码，共 56 个，按模板的顺序）。 */
export const US_REGION_CODES: readonly string[] = Object.keys(US_STATES);

/** 同时也是 ISO 国家代码的美国属地（PR、GU、VI、AS、MP）：country 写成它们时按对应的美国地区归类。 */
export const US_TERRITORY_COUNTRY_CODES: readonly string[] = US_NON_STATE_CODES.filter((c) => c !== 'DC');

/**
 * 报告里的一个地区：美国的某个州 / 特区 / 属地（us_state），或美国以外的某个国家（country，不会是 US，也不会是
 * 上面的属地代码）。地点不明的学生 / 机会不是一个地区，报告里不逐个列出。
 */
export type RegionRef = { kind: 'us_state'; state: string } | { kind: 'country'; country: string };

export type RegionKind = RegionRef['kind'];

/** 报告里会出现的全部地区种类（界面层的测试用它检查每种都有文案）。 */
export const REGION_KINDS: readonly RegionKind[] = ['us_state', 'country'];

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

/**
 * 一对 country / state 落在哪里：美国按州（属地国家代码也按美国地区）；其他国家只按国家；
 * us_state_unknown = 在美国、但州没写或不是州代码；null = 国家不明。目录与名单共用。
 */
export function locateRegion(country: unknown, state: unknown): RegionRef | 'us_state_unknown' | null {
  const c = normalizeCountry(country);
  if (c === null) return null;
  if (US_TERRITORY_COUNTRY_CODES.includes(c)) return { kind: 'us_state', state: c };
  if (c === 'US') {
    const s = normalizeUsState(state);
    return s === null ? 'us_state_unknown' : { kind: 'us_state', state: s };
  }
  return { kind: 'country', country: c };
}

/** 名单一行属于哪个地区；地点不明（国家不明，或在美国但州不明）时 null。 */
export function rosterRegionOf(row: RosterRegionInput): RegionRef | null {
  const r = locateRegion(row.country, row.state);
  return r === null || r === 'us_state_unknown' ? null : r;
}

/** 地区的唯一键：`us_state:TX`、`country:CA`（页面可以拿来做列表的 key）。 */
export function regionKey(region: RegionRef): string {
  return region.kind === 'us_state' ? `us_state:${region.state}` : `country:${region.country}`;
}

/**
 * 地区的固定顺序：美国各州（按 US_REGION_CODES 的顺序）→ 其他国家（按代码）。
 * 刻意不按人数排序（顺序本身不能透露人数）。
 */
export function compareRegions(a: RegionRef, b: RegionRef): number {
  if (a.kind === 'us_state' && b.kind === 'us_state') return US_REGION_CODES.indexOf(a.state) - US_REGION_CODES.indexOf(b.state);
  if (a.kind === 'country' && b.kind === 'country') return a.country < b.country ? -1 : a.country > b.country ? 1 : 0;
  return a.kind === 'us_state' ? -1 : 1;
}

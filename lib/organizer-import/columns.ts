/**
 * 导入模板的 9 列（C1）：列名、模板顺序、写进哪个字段、允许的取值、数字范围——全部只在这里定义。
 * 模板 / 示例文件生成（./template）、表头匹配与逐格校验（./import）、页面上的说明表都从这里取，不另写一份。
 * 这里只有结构化的部分，没有英文说明；说明文字在界面层（app/organizer/import/messages.en.ts）。
 *
 * 取值清单不在这里重复：设备、交通、自报身份用 lib/validation.ts 的 DEVICE_TYPES / TRANSPORT_LEVELS /
 * STUDENT_STATUSES，年龄段用 lib/types.ts 的 AGE_BANDS。只有美国州代码表是本模块自己的（仓库里没有现成的）。
 *
 * 规则（提案第 1 节，已确认）：
 * - 空单元格 = 未知（null），不补默认值、不从别的列推断。`0` 是值，不是空。
 * - `devices` 写 `none` = 明确一台都没有（[]）；留空 = 不知道（null）。
 * - `self_reported_status` 没有 `none`：留空 = 没填（null，不等于没有）。
 * - 多值列用分号分隔，重复项去重，按取值清单的顺序存。
 */
import { AGE_BANDS, type OrganizerImportRow } from '../types';
import { DEVICE_TYPES, STUDENT_STATUSES, TRANSPORT_LEVELS } from '../validation';

/** OrganizerImportRow 里除行号以外的字段。 */
export type ImportRowField = Exclude<keyof OrganizerImportRow, 'row'>;

/** 数字列的取值范围（含两端）。 */
export interface NumberRange {
  min: number;
  max: number;
  /** true = 只收整数。 */
  whole: boolean;
}

interface ColumnSpec {
  /** 模板里的列名（英文小写，下划线）。 */
  name: string;
  /** 写进 OrganizerImportRow 的哪个字段。 */
  field: ImportRowField;
  /** 枚举 / 多值列的合法取值；自由填写的列为 null。`devices` 的 `none` 不在清单里（见 DEVICES_NONE）。 */
  values: readonly string[] | null;
  /** true = 分号分隔的多值列。 */
  multiple: boolean;
  /** 数字列的范围；非数字列为 null。 */
  range: NumberRange | null;
}

/** `devices` 列里表示「一台都没有」的写法（只能单独写）。 */
export const DEVICES_NONE = 'none';

/** 多值列的分隔符。 */
export const LIST_SEPARATOR = ';';

/** 非美国的州 / 省名称最多多少个字符。 */
export const STATE_NAME_MAX_CHARS = 40;

/**
 * 年级范围：与 lib/validation.ts 的 GRADE_MIN / GRADE_MAX 相同（那边没有导出，不能直接引用；
 * convert.test.ts 用 validateProfile 核对两端一致）。
 */
const GRADE_RANGE: NumberRange = { min: 1, max: 17, whole: true };
const HOURS_RANGE: NumberRange = { min: 0, max: 168, whole: false };
const BUDGET_RANGE: NumberRange = { min: 0, max: 100000, whole: false };

const COLUMN_SPECS = [
  { name: 'grade', field: 'grade', values: null, multiple: false, range: GRADE_RANGE },
  { name: 'age_band', field: 'age_band', values: AGE_BANDS, multiple: false, range: null },
  { name: 'country', field: 'country', values: null, multiple: false, range: null },
  { name: 'state', field: 'state', values: null, multiple: false, range: null },
  { name: 'hours_per_week', field: 'hours_per_week_available', values: null, multiple: false, range: HOURS_RANGE },
  { name: 'budget_usd', field: 'budget_usd', values: null, multiple: false, range: BUDGET_RANGE },
  { name: 'transport', field: 'transport_level', values: TRANSPORT_LEVELS, multiple: false, range: null },
  { name: 'devices', field: 'devices', values: DEVICE_TYPES, multiple: true, range: null },
  { name: 'self_reported_status', field: 'statuses', values: STUDENT_STATUSES, multiple: true, range: null },
] as const satisfies readonly ColumnSpec[];

/** 模板列名。 */
export type ColumnName = (typeof COLUMN_SPECS)[number]['name'];

/** 一列的定义。 */
export interface ColumnDef extends ColumnSpec {
  name: ColumnName;
}

/** 模板的 9 列，按模板顺序（模板表头、报错排序、说明表都用这个顺序）。 */
export const COLUMNS: readonly ColumnDef[] = COLUMN_SPECS;

/** 模板列名，按模板顺序。 */
export const COLUMN_NAMES: readonly ColumnName[] = COLUMNS.map((c) => c.name);

const COLUMN_BY_NAME: ReadonlyMap<string, ColumnDef> = new Map(COLUMNS.map((c) => [c.name, c]));

/** 是不是模板列名（区分大小写；先用 normalizeHeader 规范化）。 */
export function isColumnName(name: string): name is ColumnName {
  return COLUMN_BY_NAME.has(name);
}

/** 按列名取定义。 */
export function columnDef(name: ColumnName): ColumnDef {
  return COLUMN_BY_NAME.get(name)!;
}

/** 列在模板里的位置（0 起），用于报错排序。 */
export function columnOrder(name: ColumnName): number {
  return COLUMN_NAMES.indexOf(name);
}

/** 数字列的范围。 */
export function columnRange(name: 'grade' | 'hours_per_week' | 'budget_usd'): NumberRange {
  return columnDef(name).range!;
}

/**
 * 美国的州代码（50 州 + DC + PR / GU / VI / AS / MP）与全称。
 * 引擎按字符串全等比较州（`CA`），写成全称会被判成「不符合」而不是「未知」，所以只收代码，全称报错并提示代码。
 */
export const US_STATES: Readonly<Record<string, string>> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
  DC: 'District of Columbia',
  PR: 'Puerto Rico',
  GU: 'Guam',
  VI: 'U.S. Virgin Islands',
  AS: 'American Samoa',
  MP: 'Northern Mariana Islands',
};

/** US_STATES 里 50 个州以外的代码（特区与属地），页面说明列允许的取值时用。 */
export const US_NON_STATE_CODES: readonly string[] = ['DC', 'PR', 'GU', 'VI', 'AS', 'MP'];

/**
 * 加拿大的省 / 地区代码。country = CA 时 state 写成美国州代码（如 WA、CA）多半是把美国学生的国家填错了，
 * 报错提示；只查加拿大（WA 也是西澳、GA 也是果阿，别的国家不查）。
 */
export const CA_PROVINCE_CODES: readonly string[] = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** 全称（只留字母、小写）→ 代码；另收几种常见写法。只用于报错提示，不用于转换。 */
const US_STATE_NAME_TO_CODE: ReadonlyMap<string, string> = new Map([
  ...Object.entries(US_STATES).map(([code, name]) => [lettersOnly(name), code] as const),
  ['washingtondc', 'DC'],
  ['virginislands', 'VI'],
]);

function lettersOnly(s: string): string {
  return s.toLowerCase().replace(/[^a-z]/g, '');
}

/** 是不是美国州代码（区分大小写，先转大写）。 */
export function isUsStateCode(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(US_STATES, code);
}

/** 把州全称（如 `California`）对应到代码；对应不上返回 null。 */
export function usStateCodeForName(name: string): string | null {
  return US_STATE_NAME_TO_CODE.get(lettersOnly(name)) ?? null;
}

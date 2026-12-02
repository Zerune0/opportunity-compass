/**
 * 模板下载的两个文件，都在浏览器里按 ./columns 的列定义生成（不经服务器）：
 * - templateCsv()：空模板，只有表头一行；
 * - exampleCsv()：表头 + 12 行虚构数据，演示留空、`none`、多值列表、非美国的州 / 省。
 *   「模板导入成功」用它验收（importRoster(exampleCsv()) 必须是 ok，测试里断言）。
 * 换行用 CRLF（RFC 4180），不带 BOM，内容只有 ASCII 字符（Excel 按什么编码打开都不会乱码）。
 */
import { COLUMN_NAMES, type ColumnName } from './columns';

const EOL = '\r\n';

/** 一个 CSV 字段：含逗号、引号或换行时加引号，引号写成两个。 */
function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** 一行 CSV（字段按需加引号，CRLF 结尾）。./scenario 用它把保存的名单拼回 CSV，交给 importRoster 重新校验。 */
export function csvLine(values: readonly string[]): string {
  return values.map(csvField).join(',') + EOL;
}

/** 空模板：只有表头。 */
export function templateCsv(): string {
  return csvLine(COLUMN_NAMES);
}

type ExampleRow = Record<ColumnName, string>;

/** 12 行虚构数据（不对应任何真实学生）。空字符串 = 留空的格子。 */
const EXAMPLE_ROWS: readonly ExampleRow[] = [
  { grade: '9', age_band: '13_17', country: 'US', state: 'CA', hours_per_week: '6', budget_usd: '20', transport: 'reliable', devices: 'smartphone', self_reported_status: 'high_school_student' },
  { grade: '10', age_band: '13_17', country: 'US', state: 'CA', hours_per_week: '4.5', budget_usd: '0', transport: 'limited', devices: 'laptop;home_internet', self_reported_status: 'high_school_student;low_income' },
  { grade: '11', age_band: '13_17', country: 'US', state: 'NY', hours_per_week: '10', budget_usd: '50', transport: 'reliable', devices: 'laptop;smartphone;home_internet', self_reported_status: 'high_school_student;first_generation' },
  { grade: '12', age_band: '18_plus', country: 'US', state: 'TX', hours_per_week: '0', budget_usd: '', transport: 'none', devices: 'none', self_reported_status: 'high_school_student;low_income;first_generation' },
  { grade: '7', age_band: 'under_13', country: 'US', state: 'IL', hours_per_week: '3', budget_usd: '0', transport: 'limited', devices: 'tablet', self_reported_status: 'middle_school_student' },
  { grade: '', age_band: '13_17', country: 'US', state: '', hours_per_week: '', budget_usd: '', transport: 'reliable', devices: '', self_reported_status: '' },
  { grade: '13', age_band: '18_plus', country: 'US', state: 'PR', hours_per_week: '15', budget_usd: '100', transport: 'reliable', devices: 'laptop;webcam;home_internet', self_reported_status: 'undergraduate;underrepresented_in_stem' },
  { grade: '11', age_band: '13_17', country: 'CA', state: 'Ontario', hours_per_week: '8', budget_usd: '30', transport: 'limited', devices: 'smartphone;home_internet', self_reported_status: 'high_school_student' },
  { grade: '17', age_band: '18_plus', country: 'MX', state: 'Jalisco', hours_per_week: '12.5', budget_usd: '200', transport: 'reliable', devices: 'desktop;home_internet', self_reported_status: 'graduate_student' },
  { grade: '10', age_band: '', country: '', state: '', hours_per_week: '5', budget_usd: '10', transport: '', devices: 'smartphone', self_reported_status: '' },
  { grade: '', age_band: '18_plus', country: 'US', state: 'WA', hours_per_week: '20', budget_usd: '0', transport: 'none', devices: 'laptop', self_reported_status: 'not_enrolled;low_income' },
  { grade: '8', age_band: 'under_13', country: 'US', state: 'GA', hours_per_week: '2', budget_usd: '0', transport: 'limited', devices: 'none', self_reported_status: 'middle_school_student;low_income' },
];

/** 示例文件：表头 + 12 行虚构数据。 */
export function exampleCsv(): string {
  return templateCsv() + EXAMPLE_ROWS.map((r) => csvLine(COLUMN_NAMES.map((name) => r[name]))).join('');
}

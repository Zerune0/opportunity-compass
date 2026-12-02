/**
 * 导入名单（C2）测试用的 fixture：按模板列拼 CSV → importRoster → rows，与示例场景、主办方描述的项目、主办方填的措施。
 * 全部是虚构数据（不对应任何真实学生）；只给测试用。
 */
import { importRoster } from '../../organizer-import/import';
import { COLUMN_NAMES, type ColumnName } from '../../organizer-import/columns';
import type { OrganizerMeasureInput } from '../../organizer-import/measures';
import type { OrganizerImportRow } from '../../types';
import type { OrganizerProgramInput } from '../organizer-program';

export type RosterRow = Partial<Record<ColumnName, string>>;

/** 按模板列拼 CSV（没给的列留空）。 */
export function rosterCsv(rows: readonly RosterRow[]): string {
  const line = (values: readonly string[]) => values.join(',') + '\r\n';
  return line(COLUMN_NAMES) + rows.map((r) => line(COLUMN_NAMES.map((c) => r[c] ?? ''))).join('');
}

/** CSV → importRoster → rows（不是 ok 时抛错）。 */
export function importRows(rows: readonly RosterRow[]): OrganizerImportRow[] {
  const r = importRoster(rosterCsv(rows));
  if (r.status !== 'ok') throw new Error(`roster did not import: ${JSON.stringify(r).slice(0, 500)}`);
  return r.rows;
}

/** 一名「什么都填了、没有任何障碍」的学生（加州 10 年级，交通可靠，有笔记本、手机和网络，预算 $100，每周 10 小时）。 */
export const READY: RosterRow = {
  grade: '10',
  age_band: '13_17',
  country: 'US',
  state: 'CA',
  hours_per_week: '10',
  budget_usd: '100',
  transport: 'reliable',
  devices: 'laptop;smartphone;home_internet',
  self_reported_status: 'high_school_student',
};

/**
 * 第 k 名学生（0 起）：有规律地变化（年级、州、交通、设备、预算、时间、身份），确定性。
 * 大多数是加州 9–12 年级（示例场景 device-loan 的占位机会要求加州、9–12 年级）。
 */
export function variedRow(k: number): RosterRow {
  const grades = ['9', '10', '11', '12', '10', '11', '8', '13', '', '9'];
  const states = ['CA', 'CA', 'CA', 'NY', 'CA', 'CA', 'CA', 'TX', 'CA', 'CA', 'CA'];
  const transports = ['reliable', 'reliable', 'limited', 'none', 'reliable', '', 'reliable'];
  const devices = ['smartphone', 'laptop;home_internet', 'smartphone;home_internet', 'none', 'laptop', '', 'tablet;home_internet', 'laptop;smartphone'];
  const budgets = ['0', '20', '50', '100', '', '10', '200'];
  const hours = ['2', '4', '6', '10', '', '3', '8', '1'];
  const statuses = [
    'high_school_student',
    'high_school_student;low_income',
    'high_school_student;first_generation',
    'high_school_student;low_income;first_generation',
    '',
    'high_school_student;low_income',
  ];
  return {
    grade: grades[k % grades.length],
    age_band: '13_17',
    country: 'US',
    state: states[k % states.length],
    hours_per_week: hours[k % hours.length],
    budget_usd: budgets[k % budgets.length],
    transport: transports[k % transports.length],
    devices: devices[k % devices.length],
    self_reported_status: statuses[k % statuses.length],
  };
}

/** 主办方描述的项目：线下（Sacramento, CA）、报名费 $40、每周 4 小时、不需要自费差旅、需要笔记本、9–12 年级。 */
export const PROGRAM_INPUT: OrganizerProgramInput = {
  title: 'Saturday robotics lab',
  format: 'in_person',
  fee_usd: 40,
  hours_per_week: 4,
  requires_paid_travel: false,
  city: 'Sacramento',
  state: 'CA',
  required_devices: ['laptop'],
  grade_min: 9,
  grade_max: 12,
};

/** 三项措施：借笔记本（不限名额、每人 $20、固定 $100）、交通补助（不限、每人 $25）、免报名费（不限、每人 $40）。 */
export const THREE_MEASURES: OrganizerMeasureInput[] = [
  { type: 'device', device: 'laptop', quantity: 'unlimited', unit_cost_usd: 20, fixed_cost_usd: 100 },
  { type: 'transport_subsidy', quantity: 'unlimited', unit_cost_usd: 25, amount_usd: 25 },
  { type: 'fee_waiver', quantity: 'unlimited', unit_cost_usd: 40, amount_usd: 'fee_only' },
];

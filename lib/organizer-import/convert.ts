/**
 * 把导入的名单转成求解器吃的结构（纯函数，不修改输入）。
 *
 * - rosterToStudents(rows)：每行一名 StudentProfile（提案第 1 节最后一条）：
 *   id = `imp-001`…（按行的顺序编号，不用时钟和随机数；位数够放下总人数，最少 3 位）、is_sample: false、
 *   display_name = `Imported student N`、evidence: []、citizenships / skills / interests = null，
 *   不写 school_name、birth_date、age（名单只有年龄段，换不成具体年龄，不猜）。
 *   region：country 为空时为 null，否则 { country, state }；transport：留空时为 null，否则 { level }；
 *   其余字段原样搬（null 还是 null，devices 的 [] 还是 []）。
 * - rosterToScenario(rows, options)：拼成一个 Scenario（机会、措施、预算、评估日期都由调用方给），
 *   `origin: 'imported'`、`is_sample: false`（CONTRACT「主办方导入的名单」：导入的是匿名的真实名单，不标「示例」；
 *   结果照样只是模拟）。这样的场景不要交给只给示例数据用的 assertScenarioShape / assertScenarioTemplateShape。
 *   页面一般用 ./scenario 的 buildImportedScenario（带措施校验）；本函数是它的底层。
 */
import type { ISODate, Intervention, Opportunity, OrganizerImportRow, Scenario, StudentProfile } from '../types';

/** 导入学生的 id 前缀。 */
export const IMPORTED_ID_PREFIX = 'imp-';

/** 第 n 名学生（1 起）的 id；width = 补零后的位数。 */
function importedId(n: number, width: number): string {
  return `${IMPORTED_ID_PREFIX}${String(n).padStart(width, '0')}`;
}

/** 名单 → 学生档案（顺序与 rows 相同）。 */
export function rosterToStudents(rows: readonly OrganizerImportRow[]): StudentProfile[] {
  const width = Math.max(3, String(rows.length).length);
  return rows.map((r, k) => ({
    id: importedId(k + 1, width),
    is_sample: false,
    display_name: `Imported student ${k + 1}`,
    grade: r.grade,
    region: r.country === null ? null : { country: r.country, state: r.state },
    citizenships: null,
    statuses: r.statuses === null ? null : [...r.statuses],
    hours_per_week_available: r.hours_per_week_available,
    budget_usd: r.budget_usd,
    transport: r.transport_level === null ? null : { level: r.transport_level },
    devices: r.devices === null ? null : [...r.devices],
    skills: null,
    evidence: [],
    interests: null,
  }));
}

/** rosterToScenario 的参数：除学生以外的场景内容都由调用方给。 */
export interface RosterScenarioOptions {
  id: string;
  title: string;
  /** 统一评估日期（`YYYY-MM-DD`），由调用方传入，这里不读时钟。 */
  evaluation_date: ISODate;
  opportunities: readonly Opportunity[];
  interventions: readonly Intervention[];
  /** 总预算（美元）。 */
  budget_usd: number;
  /** 可选：机会 id → 时段标签（capacity_scope = 'per_time_slot' 的措施用）。 */
  opportunity_time_slots?: Record<string, string>;
}

/** 名单 + 机会 + 措施 → 场景。不带 existing_grants（导入的名单没有已有承诺）。 */
export function rosterToScenario(rows: readonly OrganizerImportRow[], options: RosterScenarioOptions): Scenario {
  const scenario: Scenario = {
    id: options.id,
    title: options.title,
    is_sample: false,
    origin: 'imported',
    evaluation_date: options.evaluation_date,
    students: rosterToStudents(rows),
    opportunities: [...options.opportunities],
    interventions: [...options.interventions],
    budget_usd: options.budget_usd,
  };
  if (options.opportunity_time_slots !== undefined) scenario.opportunity_time_slots = { ...options.opportunity_time_slots };
  return scenario;
}

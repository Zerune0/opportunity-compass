/**
 * 导入名单 → What-if 场景（C2，纯函数）：buildImportedScenario({ rows, evaluation_date, opportunities, measures, budget_usd })。
 *
 * - rows：lib/store 的 loadOrganizerImport().rows（= importRoster 的 rows）；学生由 ./convert 的 rosterToStudents 生成
 *   （imp-001…，不含姓名、学校）。每一行先按导入时的规则复查（invalidSavedRowCount，复用 importRoster）：
 *   有一行不合格就整份不用（saved_list_invalid，带不合格的行数），页面请主办方重新导入。
 * - evaluation_date：由页面传入（`YYYY-MM-DD`），这里不读时钟。
 * - opportunities：主办方第 1 步选的机会（页面从目录取，或用 lib/joint/organizer-program 的 buildOrganizerProgram
 *   描述自己的项目），原对象放进场景（数组是新的；不修改它们）。
 * - measures：主办方填的措施（./measures 的 OrganizerMeasureInput），合格后变成 Intervention[]（org-1…）。
 * - budget_usd：总预算（美元），必填，0 也是值。
 * 结果：`{ status: 'ok', scenario }`（origin: 'imported'、is_sample: false、没有 existing_grants 与时段表，
 * 能直接交给 lib/joint 的 runImportedWhatIf / summarizeImportedBarriers，且通过 solveJoint 的输入校验），
 * 或 `{ status: 'invalid', problems, measure_problems }`（代码 + 参数，不含英文句子）。
 * 场景的 id 与 title 都是机器代码 IMPORTED_SCENARIO_ID（页面自己起标题）。
 *
 * 纯函数、确定性：不读时钟、无随机、无 IO；不修改输入。本模块不 import lib/joint/scenarios（只在服务器端用的示例数据）。
 */
import { parseISODate } from '../eligibility/dates';
import type { ISODate, Intervention, Opportunity, OrganizerImportRow, Scenario } from '../types';
import { COLUMN_NAMES, DEVICES_NONE, LIST_SEPARATOR, type ColumnName } from './columns';
import { rosterToScenario } from './convert';
import { MAX_STUDENT_ROWS, importRoster } from './import';
import { MAX_MEASURES, MONEY_MAX_USD, validateOrganizerMeasures, type MeasureProblem, type OrganizerMeasureInput } from './measures';
import { csvLine, templateCsv } from './template';

/** 导入名单场景的 id 与 title（机器代码）。 */
export const IMPORTED_SCENARIO_ID = 'imported-list';

export interface ImportedScenarioInput {
  rows: readonly OrganizerImportRow[];
  /** 评估日期（`YYYY-MM-DD`），由页面传入。 */
  evaluation_date: ISODate;
  opportunities: readonly Opportunity[];
  measures: readonly OrganizerMeasureInput[];
  /** 总预算（美元）；null = 没填（问题，不当作 0）。 */
  budget_usd: number | null;
}

type NoParams = Record<string, never>;

export interface ScenarioProblemParams {
  no_students: NoParams;
  too_many_students: { count: number; max: number };
  /**
   * 保存的名单里有 rows 行按导入时的规则不合格（例如国家是空字符串、年级 18 或 9.5）。整份不用，页面请主办方重新导入。
   * 不回显任何单元格内容。
   */
  saved_list_invalid: { rows: number };
  evaluation_date_invalid: NoParams;
  no_opportunities: NoParams;
  /** 第 index 个机会不是带字符串 id 的对象。 */
  opportunity_invalid: { index: number };
  opportunity_duplicate: { opportunity_id: string };
  budget_missing: NoParams;
  budget_invalid: { max: number };
  too_many_measures: { count: number; max: number };
}

export type ScenarioProblemCode = keyof ScenarioProblemParams;

const SCENARIO_PROBLEM_CODE_SET: Record<ScenarioProblemCode, true> = {
  no_students: true,
  too_many_students: true,
  saved_list_invalid: true,
  evaluation_date_invalid: true,
  no_opportunities: true,
  opportunity_invalid: true,
  opportunity_duplicate: true,
  budget_missing: true,
  budget_invalid: true,
  too_many_measures: true,
};

/** 全部代码（界面层的测试用它检查每个代码都有文字）。 */
export const SCENARIO_PROBLEM_CODES = Object.keys(SCENARIO_PROBLEM_CODE_SET) as ScenarioProblemCode[];

export type ScenarioProblem = { [C in ScenarioProblemCode]: { code: C; params: ScenarioProblemParams[C] } }[ScenarioProblemCode];

export type ImportedScenarioResult =
  | { status: 'ok'; scenario: Scenario }
  | { status: 'invalid'; problems: ScenarioProblem[]; measure_problems: MeasureProblem[] };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 一行保存的名单 → 模板各列的单元格文字（导入时这样写的格子，会被读回同样的值）。 */
function cellsOf(r: Record<string, unknown>): Record<ColumnName, string> {
  const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const list = (v: unknown, emptyAs: string) => (Array.isArray(v) ? (v.length === 0 ? emptyAs : v.map(String).join(LIST_SEPARATOR)) : text(v));
  return {
    grade: text(r.grade),
    age_band: text(r.age_band),
    country: text(r.country),
    state: text(r.state),
    hours_per_week: text(r.hours_per_week_available),
    budget_usd: text(r.budget_usd),
    transport: text(r.transport_level),
    devices: list(r.devices, DEVICES_NONE),
    // 自报身份没有 none：[] 写成空格子，读回来是 null（与 [] 不同），所以按不合格算——导入永远不会存 []。
    self_reported_status: list(r.statuses, ''),
  };
}

const sameList = (a: unknown, b: unknown) =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, k) => x === b[k]));

/** 两行的值相同（不比较行号）。 */
function sameRow(saved: Record<string, unknown>, reread: OrganizerImportRow): boolean {
  return (
    saved.grade === reread.grade &&
    saved.age_band === reread.age_band &&
    saved.country === reread.country &&
    saved.state === reread.state &&
    saved.hours_per_week_available === reread.hours_per_week_available &&
    saved.budget_usd === reread.budget_usd &&
    saved.transport_level === reread.transport_level &&
    sameList(saved.devices, reread.devices) &&
    sameList(saved.statuses, reread.statuses)
  );
}

/**
 * 保存的名单按导入时的规则复查（复用 ./import 的 importRoster，不另写一份校验）：每行按模板的写法拼回 CSV，
 * 整份交给 importRoster，再逐行比较读回来的值与保存的值。返回不合格的行数（0 = 全部合格）：
 * 不是对象的行、全部留空的行（导入会跳过它）、importRoster 报错的行、读回来的值与保存的值不同的行
 * （如国家存成空字符串、年级 18 或 9.5、设备不在清单里）。
 */
export function invalidSavedRowCount(rows: readonly OrganizerImportRow[]): number {
  let bad = 0;
  const kept: Record<string, unknown>[] = [];
  for (const r of rows as readonly unknown[]) {
    if (!isRecord(r)) bad += 1;
    else if (COLUMN_NAMES.every((c) => cellsOf(r)[c] === '')) bad += 1;
    else kept.push(r);
  }
  if (kept.length === 0) return bad;
  const csv = templateCsv() + kept.map((r) => csvLine(COLUMN_NAMES.map((c) => cellsOf(r)[c]))).join('');
  const reread = importRoster(csv);
  if (reread.status === 'rejected') return bad + kept.length;
  if (reread.status === 'row_errors') return bad + reread.rows_affected;
  if (reread.rows.length !== kept.length) return bad + kept.length;
  kept.forEach((r, k) => {
    if (!sameRow(r, reread.rows[k])) bad += 1;
  });
  return bad;
}

/** 校验并拼出导入名单的场景（规则见文件头）。 */
export function buildImportedScenario(input: ImportedScenarioInput): ImportedScenarioResult {
  const problems: ScenarioProblem[] = [];
  const add = <C extends ScenarioProblemCode>(code: C, params: ScenarioProblemParams[C]) => problems.push({ code, params } as ScenarioProblem);

  const rows = Array.isArray(input.rows) ? input.rows : [];
  if (rows.length === 0) add('no_students', {});
  else if (rows.length > MAX_STUDENT_ROWS) add('too_many_students', { count: rows.length, max: MAX_STUDENT_ROWS });
  else {
    // 保存的名单（localStorage）可能被改坏或来自旧版本：按导入时的规则再查一遍，有一行不合格就整份不用。
    const badRows = invalidSavedRowCount(rows);
    if (badRows > 0) add('saved_list_invalid', { rows: badRows });
  }

  const date = input.evaluation_date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || parseISODate(date) === null) add('evaluation_date_invalid', {});

  const opportunities = Array.isArray(input.opportunities) ? input.opportunities : [];
  if (opportunities.length === 0) add('no_opportunities', {});
  const oppIds: string[] = [];
  const seen = new Set<string>();
  opportunities.forEach((o, index) => {
    if (!isRecord(o) || typeof o.id !== 'string' || o.id === '') {
      add('opportunity_invalid', { index });
      return;
    }
    if (seen.has(o.id)) add('opportunity_duplicate', { opportunity_id: o.id });
    seen.add(o.id);
    oppIds.push(o.id);
  });

  const budget = input.budget_usd;
  if (budget == null) add('budget_missing', {});
  else if (!(typeof budget === 'number' && Number.isFinite(budget) && budget >= 0 && budget <= MONEY_MAX_USD)) add('budget_invalid', { max: MONEY_MAX_USD });

  const measures = Array.isArray(input.measures) ? input.measures : [];
  if (measures.length > MAX_MEASURES) add('too_many_measures', { count: measures.length, max: MAX_MEASURES });
  const checked = validateOrganizerMeasures(measures, oppIds);
  const measureProblems = checked.status === 'invalid' ? checked.problems : [];

  if (problems.length > 0 || checked.status === 'invalid') return { status: 'invalid', problems, measure_problems: measureProblems };

  const interventions: Intervention[] = checked.interventions;
  const scenario = rosterToScenario(rows, {
    id: IMPORTED_SCENARIO_ID,
    title: IMPORTED_SCENARIO_ID,
    evaluation_date: date,
    opportunities,
    interventions,
    budget_usd: budget as number,
  });
  return { status: 'ok', scenario };
}

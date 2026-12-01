/**
 * 只给测试用（页面不要 import 本文件）：
 * - 每个 lib 问题代码的样例参数（类型保证一个代码不漏：自己的项目、措施、场景）；
 * - importedReportLines(t)：导入名单两份报告的呈现层（./present 与 ../import/present 的保存名单部分）能产生的
 *   每一种有参数的文字，各用真实的视图算出一个例子。../import/present.test.ts 把它们并进目录检查
 *   （每个有占位符的键都由呈现层产生、参数类型与 messages.meta 的示例一致）。
 * 全部是虚构数据（lib/joint/testing/imported-fixtures）。
 */
import { defaultWhatIfInput } from "@/lib/joint/whatif";
import {
  IMPORTED_BASELINE_PAIR_LIMIT,
  runImportedBaselines,
  runImportedWhatIf,
  type ImportedNote,
  type ImportedNoteCode,
  type ImportedNoteParams,
} from "@/lib/joint/whatif-imported";
import { summarizeImportedBarriers } from "@/lib/joint/barrier-report-imported";
import { importRows, variedRow } from "@/lib/joint/testing/imported-fixtures";
import type { ProgramProblem, ProgramProblemCode, ProgramProblemParams } from "@/lib/joint/organizer-program";
import type {
  MeasureProblem,
  MeasureProblemCode,
  MeasureProblemParams,
  ScenarioProblem,
  ScenarioProblemCode,
  ScenarioProblemParams,
} from "@/lib/organizer-import";
import type { OrganizerImportRecord } from "@/lib/types";
import { savedListView, savedUnchangedLine, type ImportLine } from "../import/present";
import type { ImportText } from "../import/text";
import {
  allSuppressedLine,
  barrierTotalsLine,
  baselineWhyLine,
  baselineWhyTitleLine,
  baselinesTooLargeLine,
  baselinesWithheldLine,
  budgetLine,
  capacityLines,
  checkLine,
  checksSummaryLine,
  coordinationLine,
  costLine,
  eligibilityWhyTitleLine,
  liveLine,
  measureHeadingLine,
  measureMaxLine,
  measureNameLine,
  measureProblemLine,
  measureRemoveLine,
  modeLine,
  noteLine,
  perQueryLine,
  problemCountLine,
  programProblemLine,
  protectedRuleLine,
  reachableNowTotalLine,
  repairedNetLine,
  repairedTitleLine,
  repairedValuesLine,
  savedSummaryLine,
  scenarioProblemLine,
  selectedLine,
  settingsSummaryLine,
  sizeWarningLine,
  statusLine,
  uncoveredCauseLine,
  withheldLine,
} from "./present";
import { EMPTY_PROGRAM, EMPTY_SETTINGS, emptyMeasure, resolveSettings, type ImportedSettings } from "./settings";

// ───────────────────────────── 每个问题代码的样例参数 ─────────────────────────────

export const PROGRAM_PROBLEM_FIXTURES: { [C in ProgramProblemCode]: { field: ProgramProblem["field"]; params: ProgramProblemParams[C] } } = {
  title_missing: { field: "title", params: {} },
  title_too_long: { field: "title", params: { max_chars: 120 } },
  format_missing: { field: "format", params: {} },
  format_invalid: { field: "format", params: {} },
  fee_missing: { field: "fee_usd", params: {} },
  fee_invalid: { field: "fee_usd", params: { max: 100000 } },
  hours_missing: { field: "hours_per_week", params: {} },
  hours_invalid: { field: "hours_per_week", params: { max: 168 } },
  travel_missing: { field: "requires_paid_travel", params: {} },
  travel_with_online: { field: "requires_paid_travel", params: {} },
  place_missing: { field: "city", params: {} },
  place_too_long: { field: "state", params: { field: "state", max_chars: 60 } },
  devices_missing: { field: "required_devices", params: {} },
  device_invalid: { field: "required_devices", params: { value: "phone" } },
  grade_invalid: { field: "grade_max", params: { field: "grade_max", min: 1, max: 17 } },
  grade_range_reversed: { field: "grade_min", params: {} },
  too_few_in_scope: { field: "grade_min", params: { min: 10 } },
};

export const MEASURE_PROBLEM_FIXTURES: { [C in MeasureProblemCode]: { field: MeasureProblem["field"]; params: MeasureProblemParams[C] } } = {
  type_missing: { field: "type", params: {} },
  type_invalid: { field: "type", params: {} },
  quantity_missing: { field: "quantity", params: {} },
  quantity_invalid: { field: "quantity", params: { max: 100000 } },
  unit_cost_missing: { field: "unit_cost_usd", params: {} },
  unit_cost_invalid: { field: "unit_cost_usd", params: { max: 10000000 } },
  fixed_cost_invalid: { field: "fixed_cost_usd", params: { max: 10000000 } },
  amount_missing: { field: "amount_usd", params: {} },
  amount_invalid: { field: "amount_usd", params: { max: 10000000 } },
  hours_missing: { field: "hours_per_week", params: {} },
  hours_invalid: { field: "hours_per_week", params: { max: 168 } },
  device_missing: { field: "device", params: {} },
  device_invalid: { field: "device", params: {} },
  field_not_applicable: { field: "amount_usd", params: { field: "amount_usd" } },
  opportunity_ids_empty: { field: "opportunity_ids", params: {} },
  opportunity_unknown: { field: "opportunity_ids", params: { opportunity_id: "galaxy-zoo" } },
  opportunity_duplicate: { field: "opportunity_ids", params: { opportunity_id: "galaxy-zoo" } },
  label_too_long: { field: "label", params: { max_chars: 60 } },
};

export const SCENARIO_PROBLEM_FIXTURES: { [C in ScenarioProblemCode]: ScenarioProblemParams[C] } = {
  no_students: {},
  too_many_students: { count: 2001, max: 2000 },
  saved_list_invalid: { rows: 3 },
  evaluation_date_invalid: {},
  no_opportunities: {},
  opportunity_invalid: { index: 1 },
  opportunity_duplicate: { opportunity_id: "galaxy-zoo" },
  budget_missing: {},
  budget_invalid: { max: 10000000 },
  too_many_measures: { count: 31, max: 30 },
};

/** lib 的每个说明代码的样例参数（类型保证一个代码不漏）。 */
export const NOTE_FIXTURES: { [C in ImportedNoteCode]: ImportedNoteParams[C] } = {
  data_imported_list: {},
  opportunities_catalog: { count: 2 },
  opportunities_organizer_program: { count: 1 },
  opportunities_placeholder: { count: 1 },
  program_no_other_eligibility_limits: { count: 1 },
  program_no_deadline: { count: 1 },
  program_no_prep: { count: 1 },
  solver_simulated_imported_list: {},
  baselines_d_tie_this_list: {},
  baselines_simulated_imported_list: {},
};

export const noteOf = (code: ImportedNoteCode): ImportedNote => ({ code, params: NOTE_FIXTURES[code] }) as ImportedNote;

export const programProblemOf = (code: ProgramProblemCode): ProgramProblem =>
  ({ code, ...PROGRAM_PROBLEM_FIXTURES[code] }) as ProgramProblem;
export const measureProblemOf = (code: MeasureProblemCode, index = 0): MeasureProblem =>
  ({ index, code, ...MEASURE_PROBLEM_FIXTURES[code] }) as MeasureProblem;
export const scenarioProblemOf = (code: ScenarioProblemCode): ScenarioProblem =>
  ({ code, params: SCENARIO_PROBLEM_FIXTURES[code] }) as ScenarioProblem;

// ───────────────────────────── 一份完整的设置 ─────────────────────────────

export const EVAL_DATE = "2026-12-01";

/** 线下项目（Sacramento, CA，费用 $40，每周 4 小时，需要笔记本，9–12 年级）+ 借笔记本（名额 5、每人 $20、固定 $100）+ 免报名费（不限）。 */
export function fullSettings(): ImportedSettings {
  return {
    ...EMPTY_SETTINGS,
    edited: true,
    useProgram: true,
    program: {
      ...EMPTY_PROGRAM,
      title: "Saturday robotics lab",
      format: "in_person",
      fee: "40",
      hours: "4",
      travel: "no",
      city: "Sacramento",
      state: "CA",
      devicesMode: "some",
      devices: ["laptop"],
      gradeMin: "9",
      gradeMax: "12",
    },
    measures: [
      { ...emptyMeasure(1), type: "device", device: "laptop", quantity: "5", unitCost: "20", fixedCost: "100" },
      { ...emptyMeasure(2), type: "fee_waiver", feeMode: "fee_only", unlimited: true, unitCost: "40", label: "Fee help" },
    ],
    budget: "1000",
    nextKey: 3,
  };
}

/** n 名虚构学生的保存记录（lib/joint/testing/imported-fixtures 的 variedRow）。 */
export function recordOf(n: number): OrganizerImportRecord {
  return { imported_on: EVAL_DATE, rows: importRows(Array.from({ length: n }, (_, k) => variedRow(k))) };
}

/** 呈现层能产生的每一种有参数的文字（各一个例子）。 */
export function importedReportLines(t: ImportText): ImportLine[] {
  const record = recordOf(30);
  const settings = fullSettings();
  const resolved = resolveSettings(settings, record.rows, EVAL_DATE, []);
  if (resolved.scenario === null) throw new Error("test settings did not resolve");
  const view = runImportedWhatIf(resolved.scenario, defaultWhatIfInput(resolved.scenario));
  const summary = summarizeImportedBarriers(resolved.scenario);
  const names = { "org-1": "Support measure 1: Device loan", "org-2": "Fee help" };
  const baselines = runImportedBaselines(resolved.scenario, defaultWhatIfInput(resolved.scenario));
  const row = baselines.status === "ok" ? baselines.baselines.rows[0] : undefined;
  if (!row || !view.uncovered) throw new Error("test view is missing baselines or uncovered");
  const capacity = view.capacity_usage[0];
  const tooFew = t("import.protected.too_few");
  return [
    perQueryLine(),
    sizeWarningLine({ ...view, size_warning: { pairs: 42000, tested_pairs: 40000 } })!,
    protectedRuleLine(10),
    allSuppressedLine(10),
    savedSummaryLine(record),
    ...savedListView(record).notices,
    savedUnchangedLine(record),
    ...(Object.keys(PROGRAM_PROBLEM_FIXTURES) as ProgramProblemCode[]).map((c) => programProblemLine(programProblemOf(c))),
    ...(Object.keys(MEASURE_PROBLEM_FIXTURES) as MeasureProblemCode[]).map((c) => measureProblemLine(measureProblemOf(c))),
    ...(Object.keys(SCENARIO_PROBLEM_FIXTURES) as ScenarioProblemCode[]).map((c) => scenarioProblemLine(scenarioProblemOf(c))),
    problemCountLine(3),
    measureHeadingLine(0),
    measureRemoveLine(0),
    measureMaxLine(30),
    measureNameLine(0, t("import.measure.type.device")),
    settingsSummaryLine(resolved.intended.length, settings.measures.length, 1000),
    liveLine(view, tooFew),
    statusLine(view),
    modeLine(view),
    ...(costLine(view, tooFew) ? [costLine(view, tooFew)!] : []),
    budgetLine(view, tooFew),
    ...view.selected.map((s) => selectedLine(s, names, tooFew)),
    ...view.capacity_usage.flatMap((c) => capacityLines(c, names, tooFew)),
    // 三种名额占用的说法都要有：不限、未满、已满。
    ...capacityLines({ ...capacity, unlimited: true, slots: [] }, names, tooFew),
    ...capacityLines({ ...capacity, unlimited: false, slots: [{ scope_label: "Whole scenario", used: { kind: "exact", count: 12 }, capacity: 15, full: false }] }, names, tooFew),
    ...capacityLines({ ...capacity, unlimited: false, slots: [{ scope_label: "Whole scenario", used: { kind: "exact", count: 15 }, capacity: 15, full: true }] }, names, tooFew),
    ...capacityLines({ ...capacity, unlimited: false, slots: [{ scope_label: "Whole scenario", used: { kind: "suppressed" }, capacity: 5, full: null }] }, names, tooFew),
    checksSummaryLine(view.verification.checks.length),
    checkLine(true, "Within budget"),
    checkLine(false, "Within budget"),
    withheldLine({ ...view, withheld_text_count: 2 }),
    uncoveredCauseLine(t("import.whatif.uncovered_kind.device"), "capacity is full"),
    ...(Object.keys(NOTE_FIXTURES) as ImportedNoteCode[]).map((c) => noteLine(noteOf(c))),
    baselinesTooLargeLine(IMPORTED_BASELINE_PAIR_LIMIT + 1, IMPORTED_BASELINE_PAIR_LIMIT),
    baselinesWithheldLine(3),
    reachableNowTotalLine(summary, tooFew),
    baselineWhyTitleLine(row),
    baselineWhyLine({ ...row, failed_checks: ["Within capacity", "Within budget"] }),
    coordinationLine("2 rounds, converged"),
    repairedNetLine({ kind: "exact", count: 13 }, tooFew),
    repairedTitleLine(row),
    repairedValuesLine(
      { R1_count: { kind: "exact", count: 20 }, G: { kind: "suppressed" }, L: { kind: "exact", count: 0 }, N: { kind: "suppressed" }, total_usd: { kind: "suppressed" } },
      tooFew,
    ),
    barrierTotalsLine(summary, EVAL_DATE),
    eligibilityWhyTitleLine(summary.eligibility[1].label),
  ];
}

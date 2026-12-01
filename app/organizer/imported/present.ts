/**
 * 导入名单上的两份报告（C2）的呈现层（纯函数，不碰浏览器）：lib 的代码 + 参数、受保护的格子、方案总数 → 一行行
 * { key, values }（同 ../import/present 的 ImportLine），页面再用 ../import/text 的文字函数渲染。
 *
 * - 每个 lib 问题代码（自己的项目、措施、场景）都有对应的键 import.problem.<种类>.<代码>（./present.test.ts 逐个代码检查），
 *   并给出它显示在哪个控件旁边（字段键，如 program.fee_usd、measure.0.unit_cost_usd、budget）。
 * - 受保护的格子（kind: 'suppressed'）一律是固定文字 import.protected.too_few：不是数字，也不是空白。
 * - 有占位符的文字只由这里的函数产生（页面上不手拼参数）。机器值（状态代码、机会 id、字段名、设备名）与主办方
 *   自己写的文字（项目名称、措施名称）作为参数原样传入，不翻译。lib/joint 已有的固定英文也原样作为参数。
 * - 金额：`$` + 四舍五入到分；没有评估出来的数字显示「—」（同示例页面的 usd / num / signed）。
 */
import type { MeasureProblem, ScenarioProblem, ScenarioProblemCode } from "@/lib/organizer-import";
import type { OrganizerProgramFormat, ProgramProblem } from "@/lib/joint/organizer-program";
import type { ProtectedBarrierSummary } from "@/lib/joint/barrier-report-imported";
import type { ProtectedCount } from "@/lib/joint/small-cells";
import type {
  ImportedBaselineMetrics,
  ImportedBaselineRow,
  ImportedCapacity,
  ImportedNote,
  ImportedSelected,
  ImportedWhatIfUncovered,
  ImportedWhatIfView,
  ProtectedUsd,
} from "@/lib/joint/whatif-imported";
import type { OrganizerImportRecord, SupportType } from "@/lib/types";
import { importLine, type ImportLine } from "../import/present";
import type { ImportMessageKey } from "../import/messages.en";
import type { ImportText } from "../import/text";
import { measureIdAt, type ImportedSettings, type ResolvedSettings } from "./settings";

// ───────────────────────────── 数字 ─────────────────────────────

/** null / 非有限数 → 「—」（没有评估出来的数字不显示 $0）。 */
export const usd = (x: number | null | undefined): string =>
  typeof x === "number" && Number.isFinite(x) ? `$${Math.round(x * 100) / 100}` : "—";
export const signed = (x: number | null | undefined): string =>
  typeof x === "number" && Number.isFinite(x) ? (x > 0 ? `+${x}` : `${x}`) : "—";
export const num = (x: number | null | undefined): string => (typeof x === "number" && Number.isFinite(x) ? String(x) : "—");

// ───────────────────────────── 受保护的格子 ─────────────────────────────

/** 一个受保护格子显示什么：确切数字，或固定文字「Too few to show」。 */
export type ProtectedShown = { kind: "number"; text: string } | { kind: "too_few"; line: ImportLine };

const TOO_FEW = importLine("import.protected.too_few");

/** 受保护的计数（对数或人数，ProtectedCount）。 */
export function shownCount(cell: ProtectedCount): ProtectedShown {
  return cell.kind === "exact" ? { kind: "number", text: String(cell.count) } : { kind: "too_few", line: TOO_FEW };
}

/**
 * 受保护的数字在一行文字里的写法（参数是字符串）：确切数字、「Too few to show」（tooFew = 页面取的
 * import.protected.too_few 文字），没有评估出来时「—」。
 */
export const pnum = (cell: ProtectedCount | null | undefined, tooFew: string): string =>
  cell == null ? "—" : cell.kind === "exact" ? num(cell.count) : tooFew;
export const psigned = (cell: ProtectedCount | null | undefined, tooFew: string): string =>
  cell == null ? "—" : cell.kind === "exact" ? signed(cell.count) : tooFew;
export const pusd = (cell: ProtectedUsd | null | undefined, tooFew: string): string =>
  cell == null ? "—" : cell.kind === "exact" ? usd(cell.usd) : tooFew;

export function protectedRuleLine(min: number): ImportLine {
  return importLine("import.protected.rule", { min });
}

export function allSuppressedLine(min: number): ImportLine {
  return importLine("import.protected.all_suppressed", { min });
}

/** 每次改第 1 步的设置都是一次新的查询（两份报告都说一次）。 */
export function perQueryLine(): ImportLine {
  return importLine("import.protected.per_query");
}

// ───────────────────────────── 名单 ─────────────────────────────

/** 两份报告上的名单状态（导入页上的见 ../import/present 的 savedListView）。 */
export function savedSummaryLine(record: OrganizerImportRecord): ImportLine {
  return importLine("import.saved.summary", { date: record.imported_on, count: record.rows.length });
}

// ───────────────────────────── 机器值 → 文字的键 ─────────────────────────────

export const MEASURE_TYPE_KEY: Record<SupportType, ImportMessageKey> = {
  device: "import.measure.type.device",
  transport_subsidy: "import.measure.type.transport_subsidy",
  fee_waiver: "import.measure.type.fee_waiver",
  time_support: "import.measure.type.time_support",
  alternative_access: "import.measure.type.alternative_access",
};

export const MEASURE_TYPE_HINT_KEY: Record<SupportType, ImportMessageKey> = {
  device: "import.measure.type_hint.device",
  transport_subsidy: "import.measure.type_hint.transport_subsidy",
  fee_waiver: "import.measure.type_hint.fee_waiver",
  time_support: "import.measure.type_hint.time_support",
  alternative_access: "import.measure.type_hint.alternative_access",
};

export const FORMAT_KEY: Record<OrganizerProgramFormat, ImportMessageKey> = {
  online: "import.program.format.online",
  in_person: "import.program.format.in_person",
  hybrid: "import.program.format.hybrid",
};

export const UNCOVERED_KIND_KEY: Record<ImportedWhatIfUncovered["reasons"][number]["kind"], ImportMessageKey> = {
  revoked: "import.whatif.uncovered_kind.revoked",
  eligibility: "import.whatif.uncovered_kind.eligibility",
  device: "import.whatif.uncovered_kind.device",
  transport: "import.whatif.uncovered_kind.transport",
  cost: "import.whatif.uncovered_kind.cost",
  time: "import.whatif.uncovered_kind.time",
  unknown: "import.whatif.uncovered_kind.unknown",
};

// ───────────────────────────── lib 的问题代码 ─────────────────────────────

/** 自己的项目的问题 → 文字。 */
export function programProblemLine(p: ProgramProblem): ImportLine {
  switch (p.code) {
    case "title_missing":
      return importLine("import.problem.program.title_missing");
    case "title_too_long":
      return importLine("import.problem.program.title_too_long", { max_chars: p.params.max_chars });
    case "format_missing":
      return importLine("import.problem.program.format_missing");
    case "format_invalid":
      return importLine("import.problem.program.format_invalid");
    case "fee_missing":
      return importLine("import.problem.program.fee_missing");
    case "fee_invalid":
      return importLine("import.problem.program.fee_invalid", { max: p.params.max });
    case "hours_missing":
      return importLine("import.problem.program.hours_missing");
    case "hours_invalid":
      return importLine("import.problem.program.hours_invalid", { max: p.params.max });
    case "travel_missing":
      return importLine("import.problem.program.travel_missing");
    case "travel_with_online":
      return importLine("import.problem.program.travel_with_online");
    case "place_missing":
      return importLine("import.problem.program.place_missing");
    case "place_too_long":
      return importLine("import.problem.program.place_too_long", { max_chars: p.params.max_chars });
    case "devices_missing":
      return importLine("import.problem.program.devices_missing");
    case "device_invalid":
      return importLine("import.problem.program.device_invalid", { value: p.params.value });
    case "grade_invalid":
      return importLine("import.problem.program.grade_invalid", { min: p.params.min, max: p.params.max });
    case "grade_range_reversed":
      return importLine("import.problem.program.grade_range_reversed");
    case "too_few_in_scope":
      return importLine("import.problem.program.too_few_in_scope", { min: p.params.min });
    default:
      return unreachable(p);
  }
}

/** 措施的问题 → 文字。 */
export function measureProblemLine(p: MeasureProblem): ImportLine {
  switch (p.code) {
    case "type_missing":
      return importLine("import.problem.measure.type_missing");
    case "type_invalid":
      return importLine("import.problem.measure.type_invalid");
    case "quantity_missing":
      return importLine("import.problem.measure.quantity_missing");
    case "quantity_invalid":
      return importLine("import.problem.measure.quantity_invalid", { max: p.params.max });
    case "unit_cost_missing":
      return importLine("import.problem.measure.unit_cost_missing");
    case "unit_cost_invalid":
      return importLine("import.problem.measure.unit_cost_invalid", { max: p.params.max });
    case "fixed_cost_invalid":
      return importLine("import.problem.measure.fixed_cost_invalid", { max: p.params.max });
    case "amount_missing":
      return importLine("import.problem.measure.amount_missing");
    case "amount_invalid":
      return importLine("import.problem.measure.amount_invalid", { max: p.params.max });
    case "hours_missing":
      return importLine("import.problem.measure.hours_missing");
    case "hours_invalid":
      return importLine("import.problem.measure.hours_invalid", { max: p.params.max });
    case "device_missing":
      return importLine("import.problem.measure.device_missing");
    case "device_invalid":
      return importLine("import.problem.measure.device_invalid");
    case "field_not_applicable":
      return importLine("import.problem.measure.field_not_applicable", { field: p.params.field });
    case "opportunity_ids_empty":
      return importLine("import.problem.measure.opportunity_ids_empty");
    case "opportunity_unknown":
      return importLine("import.problem.measure.opportunity_unknown", { opportunity_id: p.params.opportunity_id });
    case "opportunity_duplicate":
      return importLine("import.problem.measure.opportunity_duplicate", { opportunity_id: p.params.opportunity_id });
    case "label_too_long":
      return importLine("import.problem.measure.label_too_long", { max_chars: p.params.max_chars });
    default:
      return unreachable(p);
  }
}

/** 场景的问题 → 文字。 */
export function scenarioProblemLine(p: ScenarioProblem): ImportLine {
  switch (p.code) {
    case "no_students":
      return importLine("import.problem.scenario.no_students");
    case "too_many_students":
      return importLine("import.problem.scenario.too_many_students", { count: p.params.count, max: p.params.max });
    case "saved_list_invalid":
      // 只给行数，不显示任何行的内容。
      return importLine("import.problem.scenario.saved_list_invalid", { rows: p.params.rows });
    case "evaluation_date_invalid":
      return importLine("import.problem.scenario.evaluation_date_invalid");
    case "no_opportunities":
      return importLine("import.problem.scenario.no_opportunities");
    case "opportunity_invalid":
      // lib 的 index 从 0 起；给人看的序号从 1 起。
      return importLine("import.problem.scenario.opportunity_invalid", { index: p.params.index + 1 });
    case "opportunity_duplicate":
      return importLine("import.problem.scenario.opportunity_duplicate", { opportunity_id: p.params.opportunity_id });
    case "budget_missing":
      return importLine("import.problem.scenario.budget_missing");
    case "budget_invalid":
      return importLine("import.problem.scenario.budget_invalid", { max: p.params.max });
    case "too_many_measures":
      return importLine("import.problem.scenario.too_many_measures", { count: p.params.count, max: p.params.max });
    default:
      return unreachable(p);
  }
}

/** 场景的问题显示在哪里：名单（页头）、学生参加什么、措施小节、预算。 */
export type ScenarioField = "list" | "opportunities" | "measures" | "budget";

export function scenarioProblemField(code: ScenarioProblemCode): ScenarioField {
  switch (code) {
    case "no_students":
    case "too_many_students":
    case "saved_list_invalid":
    case "evaluation_date_invalid":
      return "list";
    case "no_opportunities":
    case "opportunity_invalid":
    case "opportunity_duplicate":
      return "opportunities";
    case "too_many_measures":
      return "measures";
    case "budget_missing":
    case "budget_invalid":
      return "budget";
    default:
      return unreachable(code);
  }
}

/** 字段键：list / opportunities / measures / budget、program.<字段>、measure.<序号>.<字段>。 */
export const programField = (field: string): string => `program.${field}`;
export const measureField = (index: number, field: string): string => `measure.${index}.${field}`;

export interface FieldProblem {
  field: string;
  line: ImportLine;
}

/**
 * 第 1 步的全部问题，按页面上控件的顺序：名单 → 自己的项目 → 学生参加什么 → 措施小节 → 各项措施 → 预算。
 * 每条带字段键，页面把它显示在对应控件旁边（aria-describedby 连上）。
 */
export function settingsProblems(r: ResolvedSettings): FieldProblem[] {
  const scenario = (where: ScenarioField) =>
    r.scenarioProblems.filter((p) => scenarioProblemField(p.code) === where).map((p) => ({ field: where, line: scenarioProblemLine(p) }));
  return [
    ...scenario("list"),
    ...r.programProblems.map((p) => ({ field: programField(p.field), line: programProblemLine(p) })),
    ...scenario("opportunities"),
    ...scenario("measures"),
    ...r.measureProblems.map((p) => ({ field: measureField(p.index, p.field), line: measureProblemLine(p) })),
    ...scenario("budget"),
  ];
}

/** 按字段键分组（同一个控件可以有几条问题）。 */
export function problemsByField(problems: readonly FieldProblem[]): Map<string, ImportLine[]> {
  const out = new Map<string, ImportLine[]>();
  for (const p of problems) out.set(p.field, [...(out.get(p.field) ?? []), p.line]);
  return out;
}

export function problemCountLine(count: number): ImportLine {
  return importLine("import.whatif.problem_count", { count });
}

/** 名单本身的问题（保存的名单不能用、太大、没有学生）：主办方要重新导入（页面给去导入页的链接）。 */
export function needsReimport(r: ResolvedSettings): boolean {
  return r.scenarioProblems.some((p) => p.code === "saved_list_invalid" || p.code === "no_students" || p.code === "too_many_students");
}

/** 名单本身的问题（不是表单填错，所以不等「See results」就显示）。 */
export function listProblemLines(r: ResolvedSettings): ImportLine[] {
  return r.scenarioProblems.filter((p) => scenarioProblemField(p.code) === "list").map(scenarioProblemLine);
}

// ───────────────────────────── lib 的说明代码 ─────────────────────────────

/** 说明代码 → 文字（键 import.note.<代码>）。自己的项目那三条只有一个项目，不写个数。 */
export function noteLine(n: ImportedNote): ImportLine {
  switch (n.code) {
    case "data_imported_list":
      return importLine("import.note.data_imported_list");
    case "opportunities_catalog":
      return importLine("import.note.opportunities_catalog", { count: n.params.count });
    case "opportunities_organizer_program":
      return importLine("import.note.opportunities_organizer_program", { count: n.params.count });
    case "opportunities_placeholder":
      return importLine("import.note.opportunities_placeholder", { count: n.params.count });
    case "program_no_other_eligibility_limits":
      return importLine("import.note.program_no_other_eligibility_limits");
    case "program_no_deadline":
      return importLine("import.note.program_no_deadline");
    case "program_no_prep":
      return importLine("import.note.program_no_prep");
    case "solver_simulated_imported_list":
      return importLine("import.note.solver_simulated_imported_list");
    case "baselines_d_tie_this_list":
      return importLine("import.note.baselines_d_tie_this_list");
    case "baselines_simulated_imported_list":
      return importLine("import.note.baselines_simulated_imported_list");
    default:
      return unreachable(n);
  }
}

export function baselinesTooLargeLine(pairs: number, limit: number): ImportLine {
  return importLine("import.whatif.baselines_too_large", { limit, pairs });
}

// ───────────────────────────── 措施的名称 ─────────────────────────────

export function measureHeadingLine(index: number): ImportLine {
  return importLine("import.measure.item_heading", { number: index + 1 });
}

export function measureRemoveLine(index: number): ImportLine {
  return importLine("import.measure.remove", { number: index + 1 });
}

export function measureMaxLine(max: number): ImportLine {
  return importLine("import.measure.max", { max });
}

/**
 * 每项措施在结果里的名称（按场景里的措施 id，org-1、org-2…）：主办方写了名称就用它（原样，纯文字），
 * 否则「Support measure N: 类型」。
 */
export function measureNames(settings: ImportedSettings, t: ImportText): Record<string, string> {
  const out: Record<string, string> = {};
  settings.measures.forEach((m, k) => {
    const label = m.label.trim() === "" ? null : m.label;
    const line = measureNameLine(k, m.type === "" ? "" : t(MEASURE_TYPE_KEY[m.type]));
    out[measureIdAt(k)] = label ?? t(line.key, line.values);
  });
  return out;
}

export function measureNameLine(index: number, typeText: string): ImportLine {
  return importLine("import.measure.name", { number: index + 1, type: typeText });
}

// ───────────────────────────── What-if 的结果 ─────────────────────────────

export function settingsSummaryLine(opportunities: number, measures: number, budget: number | null): ImportLine {
  return importLine("import.whatif.settings_summary", { opportunities, measures, budget: usd(budget) });
}

export function liveLine(view: ImportedWhatIfView, tooFew: string): ImportLine {
  return importLine("import.whatif.live", { status: view.status_label, g: pnum(view.G, tooFew), l: pnum(view.L, tooFew), n: psigned(view.N, tooFew) });
}

/** 学生数 × 机会数超过测试过的规模时的提醒；没有时为 null。 */
export function sizeWarningLine(view: ImportedWhatIfView): ImportLine | null {
  return view.size_warning === null ? null : importLine("import.whatif.size_warning", { pairs: view.size_warning.pairs, tested: view.size_warning.tested_pairs });
}

export function statusLine(view: ImportedWhatIfView): ImportLine {
  return importLine("import.whatif.status", { status: view.status_label, code: view.status });
}

export function modeLine(view: ImportedWhatIfView): ImportLine {
  return importLine("import.whatif.mode_line", { mode: view.mode_label });
}

/** 总成本；没有评估时为 null（页面显示 import.whatif.not_evaluated）。 */
export function costLine(view: ImportedWhatIfView, tooFew: string): ImportLine | null {
  if (view.cost.total_usd === null) return null;
  return importLine("import.whatif.cost_value", {
    total: pusd(view.cost.total_usd, tooFew),
    fixed: usd(view.cost.fixed_usd),
    per_student: pusd(view.cost.per_student_usd, tooFew),
  });
}

export function budgetLine(view: ImportedWhatIfView, tooFew: string): ImportLine {
  return importLine("import.whatif.budget_value", { budget: usd(view.cost.budget_usd), remaining: pusd(view.cost.remaining_usd, tooFew) });
}

const nameOf = (names: Readonly<Record<string, string>>, id: string, fallback: string): string => names[id] ?? fallback;

export function selectedLine(s: ImportedSelected, names: Readonly<Record<string, string>>, tooFew: string): ImportLine {
  return importLine("import.whatif.selected_item", {
    name: nameOf(names, s.id, s.title),
    students: pnum(s.students_served, tooFew),
    subtotal: pusd(s.subtotal_usd, tooFew),
    fixed: usd(s.fixed_usd),
    per_student: pusd(s.per_student_usd, tooFew),
  });
}

/** 名额占用：不限一行；否则每个范围一行（导入的名单只有整份名单这一个范围）。占用不显示时不说是否已满。 */
export function capacityLines(c: ImportedCapacity, names: Readonly<Record<string, string>>, tooFew: string): ImportLine[] {
  const name = nameOf(names, c.id, c.title);
  if (c.unlimited || c.slots.length === 0) return [importLine("import.whatif.capacity_unlimited", { name })];
  return c.slots.map((sl) =>
    importLine(sl.full === true ? "import.whatif.capacity_full" : "import.whatif.capacity_item", {
      name,
      used: pnum(sl.used, tooFew),
      capacity: sl.capacity ?? 0,
    }),
  );
}

export function checksSummaryLine(count: number): ImportLine {
  return importLine("import.whatif.checks_summary", { count });
}

export function checkLine(passed: boolean, label: string): ImportLine {
  return importLine(passed ? "import.whatif.check_passed" : "import.whatif.check_failed", { label });
}

export function withheldLine(view: ImportedWhatIfView): ImportLine {
  return importLine("import.whatif.withheld", { min: view.min_group_size, count: view.withheld_text_count });
}

/** 基线对比里因含各做法自己的计数（或提到所选公平底线）而不给的说明条数。 */
export function baselinesWithheldLine(count: number): ImportLine {
  return importLine("import.whatif.baselines_withheld", { count });
}

/** 「仍未覆盖」各原因的文字键（原因代码是机器值）。 */
export function uncoveredKindKey(kind: ImportedWhatIfUncovered["reasons"][number]["kind"]): ImportMessageKey {
  return UNCOVERED_KIND_KEY[kind];
}

export function uncoveredCauseLine(reason: string, cause: string): ImportLine {
  return importLine("import.whatif.uncovered_cause", { reason, cause });
}

export function baselineWhyTitleLine(row: ImportedBaselineRow): ImportLine {
  return importLine("import.whatif.baseline_why_title", { approach: row.label });
}

export function baselineWhyLine(row: ImportedBaselineRow): ImportLine {
  return importLine("import.whatif.baseline_why", { checks: row.failed_checks.join(", ") });
}

export function coordinationLine(text: string): ImportLine {
  return importLine("import.whatif.coordination", { text });
}

export function repairedNetLine(n: ProtectedCount, tooFew: string): ImportLine {
  return importLine("import.whatif.repaired_net", { n: psigned(n, tooFew) });
}

export function repairedTitleLine(row: ImportedBaselineRow): ImportLine {
  return importLine("import.whatif.repaired_title", { approach: row.label });
}

export function repairedValuesLine(m: ImportedBaselineMetrics, tooFew: string): ImportLine {
  return importLine("import.whatif.repaired_values", {
    r1: pnum(m.R1_count, tooFew),
    g: pnum(m.G, tooFew),
    l: pnum(m.L, tooFew),
    n: psigned(m.N, tooFew),
    cost: pusd(m.total_usd, tooFew),
  });
}

// ───────────────────────────── 障碍汇总 ─────────────────────────────

export function barrierTotalsLine(summary: ProtectedBarrierSummary, evaluationDate: string): ImportLine {
  return importLine("import.barriers.totals", {
    students: summary.student_count,
    opportunities: summary.opportunity_count,
    pairs: summary.pair_count,
    date: evaluationDate,
  });
}

/** 总数行：全名单现在可达的对数（= What-if 的 Reachable before，同一格，受保护）。 */
export function reachableNowTotalLine(summary: ProtectedBarrierSummary, tooFew: string): ImportLine {
  return importLine("import.barriers.reachable_now_total", { count: pnum(summary.R0_count, tooFew) });
}

export function eligibilityWhyTitleLine(statusLabel: string): ImportLine {
  return importLine("import.barriers.eligibility.why_title", { status: statusLabel });
}

/** 类型检查保证走不到；错误信息里不放参数。 */
function unreachable(x: never): never {
  void x;
  throw new Error("Unhandled code.");
}

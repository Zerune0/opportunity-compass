/**
 * 只给测试用（页面不要 import 本文件）：
 * - 每个 lib/blind-spots 代码（发现、依据、不下结论）的样例参数：类型保证一个代码不漏（代码清单变了，类型检查或
 *   ./present.test.ts 会失败）；
 * - 几份真实的报告（数据够 / 不够、有没有名单、名单里有没有 ≥ 最小组规模的地区、有州代码的线下机会够不够……）；
 * - blindSpotReportLines(t)：盲区报告的呈现层（./present）能产生的每一种有参数的文字，各用真实的报告算出例子，
 *   再加上每个代码的样例。../import/present.test.ts 把它们并进目录检查（每个有占位符的键都由呈现层产生、
 *   参数类型与 messages.meta 的示例一致）。
 * 全部是虚构数据（lib/blind-spots/testing/fixtures）。
 */
import {
  BASIS_CODES,
  FINDING_CODES,
  NOT_CONCLUDED_CODES,
  ROSTER_REGION_STATUSES,
  buildBlindSpotReport,
  type Basis,
  type BasisCode,
  type BasisParams,
  type BlindSpotReport,
  type BlindSpotThresholds,
  type Finding,
  type FindingCode,
  type FindingParams,
  type NotConcluded,
  type NotConcludedCode,
  type NotConcludedParams,
} from "@/lib/blind-spots";
import { EVAL_DATE, ONLINE, excludedExtras, makeOpp, many, normalCatalog, roster, rosterRows, unknownFormat } from "@/lib/blind-spots/testing/fixtures";
import type { ImportLine } from "../import/present";
import type { ImportText } from "../import/text";
import {
  EXCLUDED_ORDER,
  basisLine,
  catalogBasis,
  catalogTotalsLine,
  deadlineIntroLine,
  excludedLabelLine,
  findingDetailLines,
  findingTitleLine,
  insufficientBodyLine,
  notConcludedLine,
  placeLine,
  placeTable,
  rosterListedLine,
  rosterOthersLine,
  rosterStatusLine,
  rosterTooSmallLine,
  zeroStatesLine,
} from "./present";

// ───────────────────────────── 每个代码的样例参数 ─────────────────────────────

export const FINDING_FIXTURES: { [C in FindingCode]: FindingParams[C] } = {
  category_without_online: { category: "internship", total: 7, in_person: 5, hybrid: 1, unknown: 1, min_known_format: 5 },
  us_states_few_local: { considered: 56, counted_local: 60, none: ["AL", "AK", "AZ"], few: ["MA"], format_unknown: ["NM", "WY"], few_max: 1 },
  roster_region_few_local: { region: { kind: "us_state", state: "TX" }, min_group_size: 10, in_person: 0, hybrid: 1, few_max: 1 },
};

export const BASIS_FIXTURES: { [C in BasisCode]: BasisParams[C] } = {
  catalog_counted: { counted: 44, min_total: 40 },
  evaluation_date: { date: EVAL_DATE },
  catalog_excluded: { input_total: 48, expired: 1, sample: 1, unverified_source: 2 },
  category_formats: { category: "internship", total: 7, online: 0, in_person: 5, hybrid: 1, unknown: 1 },
  category_min_known_format: { min: 5 },
  us_state_local_summary: { considered: 56, with_none: 50, with_few: 1, with_more: 3, with_format_unknown: 2 },
  region_local: { region: { kind: "country", country: "CA" }, in_person: 1, hybrid: 0, format_unknown: 0 },
  us_state_unknown_local: { in_person: 1, hybrid: 0, format_unknown: 0 },
  location_unknown_local: { in_person: 0, hybrid: 0, format_unknown: 4 },
  online_region_requirements: { no_region_requirement: 22, region_limited: 2, region_unclear: 0 },
  region_online: { region: { kind: "us_state", state: "TX" }, no_region_requirement: 22, includes_region: 2, excludes_region: 0, partial_or_unclear: 0 },
  few_local_max: { max: 1 },
  roster_region_students: { region: { kind: "us_state", state: "TX" }, min_group_size: 10, roster_total: 40 },
};

export const NOT_CONCLUDED_FIXTURES: { [C in NotConcludedCode]: NotConcludedParams[C] } = {
  catalog_too_small: { counted: 27, min_total: 40 },
  category_too_small: { category: "fellowship", total: 3, known_format: 0, min_known_format: 5 },
  us_local_too_few: { counted_local: 14, min_local: 56 },
  roster_too_small: { student_count: 8, min_group_size: 10 },
  roster_other_places: { min_group_size: 10 },
};

/** 报告里的门槛（与 lib 的常量相同的样例）。 */
export const THRESHOLDS: BlindSpotThresholds = {
  min_catalog_total: 40,
  min_category_known_format: 5,
  few_local_max: 1,
  min_group_size: 10,
  min_us_local_total: 56,
};

export const findingOf = (code: FindingCode): Finding =>
  ({ code, params: FINDING_FIXTURES[code], basis: [basisOf("catalog_counted")] }) as Finding;
export const basisOf = (code: BasisCode): Basis => ({ code, params: BASIS_FIXTURES[code] }) as Basis;
export const notConcludedOf = (code: NotConcludedCode): NotConcluded => ({ code, params: NOT_CONCLUDED_FIXTURES[code] }) as NotConcluded;

// ───────────────────────────── 几份真实的报告 ─────────────────────────────

const report = (opportunities: Parameters<typeof buildBlindSpotReport>[0]["opportunities"], r: ReturnType<typeof roster> | null = null) =>
  buildBlindSpotReport({ opportunities, evaluation_date: EVAL_DATE, roster: r });

/** 数据够、没有名单（虚构目录 44 条 + 不计入的 4 条）；再加一条 WY 的形式未知机会，汇总里有「形式未知」那一行。 */
export function okReport(): BlindSpotReport {
  return report([...normalCatalog(), ...excludedExtras(), makeOpp("unknown-format-wy", "project", unknownFormat("US", "WY"))]);
}

/** 目录不到 40 条（数据不足）。 */
export function smallCatalog() {
  return normalCatalog().slice(0, 30);
}

/**
 * 审查用的例子：40 人 = TX 25、AK 3、美国没填州 12。只有 TX 列出（不带人数）；AK 与没填州的学生不列。
 * full = true 时用数据够的虚构目录（TX 的线下 + 混合多于门槛 → not_flagged），否则用不到 40 条的目录。
 */
export function reviewRosterReport(full: boolean): BlindSpotReport {
  return report(full ? normalCatalog() : smallCatalog(), roster(rosterRows(25, "US", "TX"), rosterRows(3, "US", "AK"), rosterRows(12, "US", null)));
}

/** 数据够、有名单（30 人）：MA 12、加拿大 15、TX 3。MA 与加拿大列出，目录里都只有 1 条线下 → 两条名单地区的发现。 */
export function flaggedRosterReport(): BlindSpotReport {
  return report(normalCatalog(), roster(rosterRows(12, "US", "MA"), rosterRows(15, "CA", null), rosterRows(3, "US", "TX")));
}

/**
 * 数据够（40 条线上机会），但有州代码的线下 + 混合机会不到门槛：不判断任何地方的线下机会（us_local_too_few），
 * 名单地区（MA 20、TX 20）状态是 local_insufficient；所有类别都有线上 → 没有任何发现。
 */
export function localInsufficientReport(withRoster = true): BlindSpotReport {
  return report(many("online", 40, "research", ONLINE), withRoster ? roster(rosterRows(20, "US", "MA"), rosterRows(20, "US", "TX")) : null);
}

/** 名单 12 人全在 MA：MA 有不少于 10 名学生，但 lib 为了不让人结合导入页算出小数字而不列它。 */
export function leftOutReport(): BlindSpotReport {
  return report(normalCatalog(), roster(rosterRows(12, "US", "MA")));
}

/** 数据够、名单 12 人但没有哪个地方达到 10 人（MA 5、TX 5、地点不明 2）。 */
export function noneListedReport(): BlindSpotReport {
  return report(normalCatalog(), roster(rosterRows(5, "US", "MA"), rosterRows(5, "US", "TX"), rosterRows(2, null, null)));
}

/** 目录为空、名单 5 人（不到 10 人）。 */
export function emptySmallReport(): BlindSpotReport {
  return report([], roster(rosterRows(5, "US", "CA")));
}

/** 一份报告上呈现层产生的全部文字。 */
export function reportLines(r: BlindSpotReport, t: ImportText): ImportLine[] {
  const places = placeTable(r.catalog);
  const zero = zeroStatesLine(places.listedStates, places.zeroStates);
  return [
    deadlineIntroLine(r.evaluation_date),
    insufficientBodyLine(r.catalog),
    ...catalogBasis(r).map((b) => basisLine(b, t, r.thresholds)),
    ...r.findings.flatMap((f) => [findingTitleLine(f, t), ...findingDetailLines(f), ...f.basis.map((b) => basisLine(b, t, r.thresholds))]),
    ...r.not_concluded.map(notConcludedLine),
    ...(r.roster === null ? [] : [rosterTooSmallLine(r.roster), rosterListedLine(r.roster), rosterOthersLine(r.roster)]),
    ...(r.roster?.regions.flatMap((row) => [placeLine(row.region), rosterStatusLine(row.status, r.thresholds)]) ?? []),
    catalogTotalsLine(r.catalog),
    ...places.rows.map((row) => row.label),
    ...(zero === null ? [] : [zero]),
    ...EXCLUDED_ORDER.map((k) => excludedLabelLine(k, r.evaluation_date)),
  ];
}

/** 呈现层能产生的每一种有参数的文字（各至少一个例子）。 */
export function blindSpotReportLines(t: ImportText): ImportLine[] {
  const reports = [
    okReport(),
    reviewRosterReport(true),
    reviewRosterReport(false),
    flaggedRosterReport(),
    localInsufficientReport(),
    noneListedReport(),
    leftOutReport(),
    emptySmallReport(),
  ];
  return [
    deadlineIntroLine(null),
    ...reports.flatMap((r) => reportLines(r, t)),
    ...FINDING_CODES.map(findingOf).flatMap((f) => [findingTitleLine(f, t), ...findingDetailLines(f)]),
    ...BASIS_CODES.map((c) => basisLine(basisOf(c), t, THRESHOLDS)),
    ...NOT_CONCLUDED_CODES.map((c) => notConcludedLine(notConcludedOf(c))),
    ...ROSTER_REGION_STATUSES.map((s) => rosterStatusLine(s, THRESHOLDS)),
    placeLine({ kind: "country", country: "MX" }),
  ];
}

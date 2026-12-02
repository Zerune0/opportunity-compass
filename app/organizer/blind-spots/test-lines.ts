/**
 * 只给测试用（页面不要 import 本文件）：
 * - 每个 lib/blind-spots 代码（发现、依据、不下结论）的样例参数：类型保证一个代码不漏（代码清单变了，类型检查或
 *   ./present.test.ts 会失败）；
 * - blindSpotReportLines(t)：盲区报告的呈现层（./present）能产生的每一种有参数的文字，各用真实的报告算出例子，
 *   再加上每个代码的样例。../import/present.test.ts 把它们并进目录检查（每个有占位符的键都由呈现层产生、
 *   参数类型与 messages.meta 的示例一致）。
 * 全部是虚构数据（lib/blind-spots/testing/fixtures）。
 */
import {
  BASIS_CODES,
  FINDING_CODES,
  NOT_CONCLUDED_CODES,
  buildBlindSpotReport,
  type Basis,
  type BasisCode,
  type BasisParams,
  type BlindSpotReport,
  type Finding,
  type FindingCode,
  type FindingParams,
  type NotConcluded,
  type NotConcludedCode,
  type NotConcludedParams,
} from "@/lib/blind-spots";
import { EVAL_DATE, excludedExtras, normalCatalog, roster, rosterRows } from "@/lib/blind-spots/testing/fixtures";
import type { ImportLine } from "../import/present";
import type { ImportText } from "../import/text";
import { protectedRuleLine } from "../imported/present";
import {
  EXCLUDED_ORDER,
  basisLine,
  catalogBasis,
  catalogTotalsLine,
  deadlineIntroLine,
  excludedLabelLine,
  findingDetailLines,
  findingTitleLine,
  notConcludedLine,
  placeLine,
  placeTable,
  rosterTooSmallLine,
  zeroStatesLine,
} from "./present";

// ───────────────────────────── 每个代码的样例参数 ─────────────────────────────

export const FINDING_FIXTURES: { [C in FindingCode]: FindingParams[C] } = {
  category_without_online: { category: "internship", total: 7, in_person: 5, hybrid: 1, unknown: 1, min_known_format: 3 },
  us_states_few_local: { considered: 56, none: ["AL", "AK", "AZ"], few: ["MA"], few_max: 1 },
  roster_region_few_local: { region: { kind: "us_state", state: "TX" }, students: 12, in_person: 0, hybrid: 1, few_max: 1 },
};

export const BASIS_FIXTURES: { [C in BasisCode]: BasisParams[C] } = {
  catalog_counted: { counted: 43, official: 42, trusted_aggregator: 1, min_total: 40 },
  evaluation_date: { date: EVAL_DATE },
  catalog_excluded: { input_total: 46, expired: 1, sample: 1, unverified_source: 1 },
  category_formats: { category: "internship", total: 7, online: 0, in_person: 5, hybrid: 1, unknown: 1 },
  category_min_known_format: { min: 3 },
  us_state_local_summary: { considered: 56, with_none: 52, with_few: 1, with_more: 3 },
  region_local: { region: { kind: "country", country: "CA" }, in_person: 1, hybrid: 0, format_unknown: 0 },
  us_state_unknown_local: { in_person: 1, hybrid: 0, format_unknown: 0 },
  location_unknown_local: { in_person: 0, hybrid: 0, format_unknown: 4 },
  online_region_requirements: { no_region_requirement: 24, region_limited: 2, region_unclear: 0 },
  region_online: { region: { kind: "us_state", state: "TX" }, no_region_requirement: 24, includes_region: 2, excludes_region: 0, partial_or_unclear: 0 },
  few_local_max: { max: 1 },
  roster_region_students: { region: { kind: "us_state", state: "TX" }, students: 12, roster_total: 30, min_group_size: 10 },
};

export const NOT_CONCLUDED_FIXTURES: { [C in NotConcludedCode]: NotConcludedParams[C] } = {
  catalog_too_small: { counted: 19, min_total: 40 },
  category_too_small: { category: "fellowship", total: 3, known_format: 0, min_known_format: 3 },
  roster_too_small: { student_count: 8, min_group_size: 10 },
  roster_region_count_hidden: { region: { kind: "us_state", state: "TX" }, min_group_size: 10 },
  roster_region_unknown: { students: { kind: "exact", count: 12 } },
};

export const findingOf = (code: FindingCode): Finding =>
  ({ code, params: FINDING_FIXTURES[code], basis: [basisOf("catalog_counted")] }) as Finding;
export const basisOf = (code: BasisCode): Basis => ({ code, params: BASIS_FIXTURES[code] }) as Basis;
export const notConcludedOf = (code: NotConcludedCode): NotConcluded => ({ code, params: NOT_CONCLUDED_FIXTURES[code] }) as NotConcluded;

// ───────────────────────────── 几份真实的报告 ─────────────────────────────

/** 数据够、没有名单（虚构目录 43 条 + 不计入的 3 条）。 */
export function okReport(): BlindSpotReport {
  return buildBlindSpotReport({ opportunities: [...normalCatalog(), ...excludedExtras()], evaluation_date: EVAL_DATE });
}

/**
 * 数据够、有名单（30 人）：MA 12 人、加拿大 15 人、TX 3 人。TX 不到 10 人不显示；剩下的（MA + TX 之外）也只有 3 人，
 * 所以 MA 虽然有 12 人也一起不显示（为保护 TX）。加拿大 15 人显示，目录里加拿大只有 1 条线下 → 一条名单地区的发现。
 */
export function rosterReport(): BlindSpotReport {
  return buildBlindSpotReport({
    opportunities: normalCatalog(),
    evaluation_date: EVAL_DATE,
    roster: roster(rosterRows(12, "US", "MA"), rosterRows(15, "CA", null), rosterRows(3, "US", "TX")),
  });
}

/** 有名单（40 人），其中地区不明的 12 人（人数可以显示）。 */
export function unknownRegionReport(): BlindSpotReport {
  return buildBlindSpotReport({
    opportunities: normalCatalog(),
    evaluation_date: EVAL_DATE,
    roster: roster(rosterRows(28, "US", "CA"), rosterRows(12, null, null)),
  });
}

/** 目录为空、名单 5 人（不到 10 人）。 */
export function emptySmallReport(): BlindSpotReport {
  return buildBlindSpotReport({ opportunities: [], evaluation_date: EVAL_DATE, roster: roster(rosterRows(5, "US", "CA")) });
}

/** 一份报告上呈现层产生的全部文字。 */
export function reportLines(report: BlindSpotReport, t: ImportText): ImportLine[] {
  const places = placeTable(report.catalog);
  const zero = zeroStatesLine(places.listedStates, places.zeroStates);
  return [
    deadlineIntroLine(report.evaluation_date),
    ...catalogBasis(report).map((b) => basisLine(b, t)),
    ...report.findings.flatMap((f) => [findingTitleLine(f, t), ...findingDetailLines(f), ...f.basis.map((b) => basisLine(b, t))]),
    ...report.not_concluded.map((n) => notConcludedLine(n, t)),
    ...(report.roster === null ? [] : [rosterTooSmallLine(report.roster), protectedRuleLine(report.roster.min_group_size)]),
    ...(report.roster?.regions.map((r) => placeLine(r.region)) ?? []),
    catalogTotalsLine(report.catalog),
    ...places.rows.map((r) => r.label),
    ...(zero === null ? [] : [zero]),
    ...EXCLUDED_ORDER.map((k) => excludedLabelLine(k, report.evaluation_date)),
  ];
}

/** 呈现层能产生的每一种有参数的文字（各至少一个例子）。 */
export function blindSpotReportLines(t: ImportText): ImportLine[] {
  return [
    deadlineIntroLine(null),
    ...[okReport(), rosterReport(), unknownRegionReport(), emptySmallReport()].flatMap((r) => reportLines(r, t)),
    ...FINDING_CODES.map(findingOf).flatMap((f) => [findingTitleLine(f, t), ...findingDetailLines(f)]),
    ...BASIS_CODES.map((c) => basisLine(basisOf(c), t)),
    ...NOT_CONCLUDED_CODES.map((c) => notConcludedLine(notConcludedOf(c), t)),
    // 地区不明的学生人数不显示时的说法。
    notConcludedLine({ code: "roster_region_unknown", params: { students: { kind: "suppressed" } } }, t),
    placeLine({ kind: "country", country: "MX" }),
    placeLine({ kind: "unknown" }),
  ];
}

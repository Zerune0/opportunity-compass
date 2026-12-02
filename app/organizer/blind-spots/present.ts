/**
 * 机会盲点报告（C3，/organizer/blind-spots）的呈现层（纯函数，不碰浏览器）：lib/blind-spots 的代码 + 参数 →
 * 一行行 { key, values }（同 ../import/present 的 ImportLine），页面再用文字函数（../import/use-import-text）渲染。
 *
 * - 每个 FINDING_CODES / BASIS_CODES / NOT_CONCLUDED_CODES / ROSTER_REGION_STATUSES 都有文案键（按代码 switch；
 *   ./present.test.ts 逐个代码检查）。
 * - 地区写成 import.blindspots.place.*（州代码、国家代码原样，不翻译），再作为参数 {place} 填进别的句子，
 *   所以需要地区的函数由调用方传入文字函数 t（同 ../import/present 的 import.header_ref）。
 * - 类别名称沿用 lib/connect/labels 的 CATEGORY_LABELS（仓库里现成的英文标签），作为参数 {category} 填进句子。
 * - 州代码清单用 ", " 连起来（代码不翻译）。
 * - 门槛一律作为参数（报告的 thresholds），文案里不写死数字；文案表没有复数 / 条件逻辑，所以句子不依赖门槛的值
 *   （如「{few_max} or fewer, but not none」）。
 * - 名单：页面上没有任何名单地区的人数（lib 只给人数不少于最小组规模的地区，而且不带人数；列出会让人结合导入页
 *   算出小数字的地区，人数够也不列）。所以文案只说「列出的都至少有 {min} 名」，从不说「没列出的都不到 {min} 名」。
 *   名单只用来「并列」，这里没有任何把人数当需求的说法。
 * - 只给线索，从不下结论：文案不说「数据够了就下结论」，只说「数据够了才指出可能的空白」。
 */
import { CATEGORY_LABELS } from "@/lib/connect/labels";
import type {
  Basis,
  BlindSpotReport,
  BlindSpotThresholds,
  CatalogDistribution,
  CatalogExcluded,
  Finding,
  NotConcluded,
  OnlineRegionCounts,
  RegionRef,
  RosterComparison,
  RosterRegionStatus,
} from "@/lib/blind-spots";
import type { OpportunityCategory, OpportunityFormat } from "@/lib/types";
import type { ImportMessageKey } from "../import/messages.en";
import { importLine, renderLine, type ImportLine } from "../import/present";
import type { ImportText } from "../import/text";

const LIST_JOIN = ", ";

/** 句子里要用到的门槛（报告的 thresholds；地区门槛没有对应的依据代码，数值从这里取）。 */
export type ThresholdsForText = Pick<BlindSpotThresholds, "few_local_max" | "min_us_local_total">;

function unreachable(x: never): never {
  throw new Error(`unexpected value: ${JSON.stringify(x)}`);
}

// ───────────────────────────── 类别与地区 ─────────────────────────────

/** 类别的英文名（lib/connect/labels 的 CATEGORY_LABELS）；不认识的值原样。 */
export function categoryLabel(category: OpportunityCategory): string {
  return CATEGORY_LABELS[category] ?? category;
}

/** 地区的写法：美国的州 / 特区 / 属地 → `TX (US)`，其他国家 → `CA (country)`。 */
export function placeLine(region: RegionRef): ImportLine {
  switch (region.kind) {
    case "us_state":
      return importLine("import.blindspots.place.us_state", { state: region.state });
    case "country":
      return importLine("import.blindspots.place.country", { country: region.country });
    default:
      return unreachable(region);
  }
}

export const placeText = (t: ImportText, region: RegionRef): string => renderLine(t, placeLine(region));

// ───────────────────────────── 页头与结论框 ─────────────────────────────

/** 页头说明的最后一句：读到今天的日期之前只说规则，读到之后带上评估日。 */
export function deadlineIntroLine(date: string | null): ImportLine {
  return date === null ? importLine("import.blindspots.intro.deadline") : importLine("import.blindspots.intro.deadline_date", { date });
}

/** 目录数据不足的框：计入的机会不到多少条之前不指出任何可能的空白。 */
export function insufficientBodyLine(catalog: CatalogDistribution): ImportLine {
  return importLine("import.blindspots.insufficient.body", { min_total: catalog.min_total });
}

// ───────────────────────────── 发现 ─────────────────────────────

/** 一条发现的标题（「值得进一步了解的地方」）。 */
export function findingTitleLine(f: Finding, t: ImportText): ImportLine {
  switch (f.code) {
    case "category_without_online":
      return importLine("import.blindspots.finding.category_without_online.title", { category: categoryLabel(f.params.category) });
    case "us_states_few_local":
      return importLine("import.blindspots.finding.us_states_few_local.title");
    case "roster_region_few_local":
      return importLine("import.blindspots.finding.roster_region_few_local.title", { place: placeText(t, f.params.region) });
    default:
      return unreachable(f);
  }
}

/** 标题下面的说明（依据另列，见 basisLine）。 */
export function findingDetailLines(f: Finding): ImportLine[] {
  switch (f.code) {
    case "category_without_online": {
      const p = f.params;
      return [
        importLine("import.blindspots.finding.category_without_online.counts", {
          total: p.total,
          in_person: p.in_person,
          hybrid: p.hybrid,
          unknown: p.unknown,
        }),
        // 形式未知的可能就是线上的，要一并说出来。
        ...(p.unknown > 0 ? [importLine("import.blindspots.finding.category_without_online.unknown")] : []),
        ...(p.hybrid > 0 ? [importLine("import.blindspots.finding.category_without_online.hybrid")] : []),
        importLine("import.blindspots.finding.category_without_online.check"),
      ];
    }
    case "us_states_few_local": {
      const p = f.params;
      const codes = (list: readonly string[], key: ImportMessageKey, extra: Record<string, number> = {}): ImportLine[] =>
        list.length > 0 ? [importLine(key, { ...extra, count: list.length, codes: list.join(LIST_JOIN) })] : [];
      return [
        importLine("import.blindspots.finding.us_states_few_local.intro", { considered: p.considered }),
        // 明说大多数地方为 0 可能只是因为目录小（目录里带州代码的线下 / 混合机会一共几条）。
        importLine("import.blindspots.finding.us_states_few_local.small_catalog", { counted_local: p.counted_local, considered: p.considered }),
        ...codes(p.none, "import.blindspots.finding.us_states_few_local.none"),
        ...codes(p.few, "import.blindspots.finding.us_states_few_local.few", { few_max: p.few_max }),
        // 线下 + 混合不超过门槛、但有形式未知机会的地方（lib 不放进 none / few）：单独一行（形式未知的可能是线下的）；
        // 没有时不显示。
        ...codes(p.format_unknown, "import.blindspots.finding.us_states_few_local.format_unknown", { few_max: p.few_max }),
        importLine("import.blindspots.finding.us_states_few_local.check"),
      ];
    }
    case "roster_region_few_local": {
      const p = f.params;
      // 不出确切人数，只说「至少有最小组规模那么多名学生」；只把名单和目录并列，不写成需求、缺口或因果。
      return [
        importLine("import.blindspots.finding.roster_region_few_local.counts", {
          min_group_size: p.min_group_size,
          in_person: p.in_person,
          hybrid: p.hybrid,
        }),
        importLine("import.blindspots.finding.roster_region_few_local.side_by_side"),
      ];
    }
    default:
      return unreachable(f);
  }
}

// ───────────────────────────── 依据 ─────────────────────────────

/** 一条依据 → 一句「依据什么数据」。thresholds 给句子里要用的门槛（如「{few_max} or fewer」）。 */
export function basisLine(b: Basis, t: ImportText, thresholds: ThresholdsForText): ImportLine {
  switch (b.code) {
    case "catalog_counted":
      return importLine("import.blindspots.basis.catalog_counted", { counted: b.params.counted, min_total: b.params.min_total });
    case "evaluation_date":
      return importLine("import.blindspots.basis.evaluation_date", { date: b.params.date });
    case "catalog_excluded":
      return importLine("import.blindspots.basis.catalog_excluded", {
        input_total: b.params.input_total,
        expired: b.params.expired,
        // 参数名不用 sample：正式模式的页面与文案检查这个词（显示的是 made-up examples）。
        made_up: b.params.sample,
        unverified_source: b.params.unverified_source,
      });
    case "category_formats":
      return importLine("import.blindspots.basis.category_formats", {
        category: categoryLabel(b.params.category),
        total: b.params.total,
        online: b.params.online,
        in_person: b.params.in_person,
        hybrid: b.params.hybrid,
        unknown: b.params.unknown,
      });
    case "category_min_known_format":
      return importLine("import.blindspots.basis.category_min_known_format", { min: b.params.min });
    case "us_state_local_summary":
      return importLine("import.blindspots.basis.us_state_local_summary", {
        considered: b.params.considered,
        with_none: b.params.with_none,
        few_max: thresholds.few_local_max,
        with_few: b.params.with_few,
        with_more: b.params.with_more,
        with_format_unknown: b.params.with_format_unknown,
      });
    case "region_local":
      return importLine("import.blindspots.basis.region_local", {
        place: placeText(t, b.params.region),
        in_person: b.params.in_person,
        hybrid: b.params.hybrid,
        format_unknown: b.params.format_unknown,
      });
    case "us_state_unknown_local":
      return importLine("import.blindspots.basis.us_state_unknown_local", {
        in_person: b.params.in_person,
        hybrid: b.params.hybrid,
        format_unknown: b.params.format_unknown,
      });
    case "location_unknown_local":
      return importLine("import.blindspots.basis.location_unknown_local", {
        in_person: b.params.in_person,
        hybrid: b.params.hybrid,
        format_unknown: b.params.format_unknown,
      });
    case "online_region_requirements":
      return importLine("import.blindspots.basis.online_region_requirements", {
        no_region_requirement: b.params.no_region_requirement,
        region_limited: b.params.region_limited,
        region_unclear: b.params.region_unclear,
      });
    case "region_online":
      return importLine("import.blindspots.basis.region_online", {
        place: placeText(t, b.params.region),
        no_region_requirement: b.params.no_region_requirement,
        includes_region: b.params.includes_region,
        excludes_region: b.params.excludes_region,
        partial_or_unclear: b.params.partial_or_unclear,
      });
    case "few_local_max":
      return importLine("import.blindspots.basis.few_local_max", { max: b.params.max });
    case "roster_region_students":
      // 不出这个地区的确切人数，只说「至少有最小组规模那么多名学生」；整份名单的人数照常。
      return importLine("import.blindspots.basis.roster_region_students", {
        place: placeText(t, b.params.region),
        roster_total: b.params.roster_total,
        min_group_size: b.params.min_group_size,
      });
    default:
      return unreachable(b);
  }
}

/**
 * 「不下结论」框里与「没有发现」时的依据：计入条数（含至少需要多少条）、评估日、没计入的条数——与每条发现都带的
 * 目录依据是同三条（lib/blind-spots/report.ts 的 catalogBasis），这里由报告里的计数拼出来。
 */
export function catalogBasis(report: BlindSpotReport): Basis[] {
  const c = report.catalog;
  return [
    { code: "catalog_counted", params: { counted: c.counted, min_total: c.min_total } },
    { code: "evaluation_date", params: { date: report.evaluation_date } },
    { code: "catalog_excluded", params: { input_total: c.input_total, ...c.excluded } },
  ];
}

// ───────────────────────────── 不下结论 ─────────────────────────────

/** 一条「不下结论」→ 一句（为什么不判断）。 */
export function notConcludedLine(n: NotConcluded): ImportLine {
  switch (n.code) {
    case "catalog_too_small":
      return importLine("import.blindspots.not_concluded.catalog_too_small", { counted: n.params.counted, min_total: n.params.min_total });
    case "category_too_small":
      return importLine("import.blindspots.not_concluded.category_too_small", {
        category: categoryLabel(n.params.category),
        known_format: n.params.known_format,
        total: n.params.total,
        min_known_format: n.params.min_known_format,
      });
    case "roster_too_small":
      return importLine("import.blindspots.not_concluded.roster_too_small", {
        student_count: n.params.student_count,
        min_group_size: n.params.min_group_size,
      });
    case "roster_other_places":
      return importLine("import.blindspots.not_concluded.roster_other_places", { min_group_size: n.params.min_group_size });
    case "us_local_too_few":
      return importLine("import.blindspots.not_concluded.us_local_too_few", {
        counted_local: n.params.counted_local,
        min_local: n.params.min_local,
      });
    default:
      return unreachable(n);
  }
}

// ───────────────────────────── 名单的地区对照 ─────────────────────────────

/**
 * 名单地区一行的状态（四种各一句）。not_flagged 同时覆盖「多于 few_max 条」与「这里有形式未知的机会」两种情况；
 * local_insufficient 对名单里所有地区都生效（含美国以外的国家），门槛数值取 thresholds.min_us_local_total。
 */
export function rosterStatusLine(status: RosterRegionStatus, thresholds: ThresholdsForText): ImportLine {
  switch (status) {
    case "flagged":
      return importLine("import.blindspots.roster.status.flagged");
    case "not_flagged":
      return importLine("import.blindspots.roster.status.not_flagged", { max: thresholds.few_local_max });
    case "catalog_insufficient":
      return importLine("import.blindspots.roster.status.catalog_insufficient");
    case "local_insufficient":
      return importLine("import.blindspots.roster.status.local_insufficient", { min: thresholds.min_us_local_total });
    default:
      return unreachable(status);
  }
}

/** 名单不到最小组规模：不出地区对照表，只有这一句。 */
export function rosterTooSmallLine(roster: RosterComparison): ImportLine {
  return importLine("import.blindspots.roster.too_small", { count: roster.student_count, min: roster.min_group_size });
}

/**
 * 地区对照表上方：只列学生数不少于最小组规模的地方，不显示每个地方的人数；一个都没有时换一句。
 * 那一句不断言「没有哪个地方达到最小组规模」：lib 为了不让人结合导入页算出小数字，有的地方即使人数够也不列。
 */
export function rosterListedLine(roster: RosterComparison): ImportLine {
  return roster.regions.length > 0
    ? importLine("import.blindspots.roster.listed_only", { min: roster.min_group_size })
    : importLine("import.blindspots.roster.none_listed");
}

/** 地区对照表下面固定的一句（对应不下结论的 roster_other_places；含「列出会让人算出小数字的地方也不列」）。 */
export function rosterOthersLine(roster: RosterComparison): ImportLine {
  return importLine("import.blindspots.roster.others_note", { min: roster.min_group_size });
}

// ───────────────────────────── 目录分布表 ─────────────────────────────

export const FORMAT_ORDER: readonly OpportunityFormat[] = ["online", "in_person", "hybrid", "unknown"];

export const FORMAT_KEY: Record<OpportunityFormat, ImportMessageKey> = {
  online: "import.blindspots.format.online",
  in_person: "import.blindspots.format.in_person",
  hybrid: "import.blindspots.format.hybrid",
  unknown: "import.blindspots.format.unknown",
};

export const ONLINE_REQUIREMENT_ORDER: readonly (keyof OnlineRegionCounts)[] = ["no_region_requirement", "region_limited", "region_unclear"];

export const ONLINE_REQUIREMENT_KEY: Record<keyof OnlineRegionCounts, ImportMessageKey> = {
  no_region_requirement: "import.blindspots.online.no_region_requirement",
  region_limited: "import.blindspots.online.region_limited",
  region_unclear: "import.blindspots.online.region_unclear",
};

export const EXCLUDED_ORDER: readonly (keyof CatalogExcluded)[] = ["expired", "sample", "unverified_source"];

/** 没计入表的行名（过期那一行带评估日）。 */
export function excludedLabelLine(reason: keyof CatalogExcluded, date: string): ImportLine {
  switch (reason) {
    case "expired":
      return importLine("import.blindspots.excluded.expired", { date });
    case "sample":
      return importLine("import.blindspots.excluded.sample");
    case "unverified_source":
      return importLine("import.blindspots.excluded.unverified_source");
    default:
      return unreachable(reason);
  }
}

export function catalogTotalsLine(catalog: CatalogDistribution): ImportLine {
  return importLine("import.blindspots.catalog.totals", { input_total: catalog.input_total, counted: catalog.counted });
}

/** 按地区表的一行：行头文字与三个计数。 */
export interface PlaceRow {
  key: string;
  label: ImportLine;
  in_person: number;
  hybrid: number;
  format_unknown: number;
}

/**
 * 按地区表：只列有计数的美国州 / 特区 / 属地（US_REGION_CODES 的顺序）→「在美国但没写州」→ 其他国家（按代码）→
 * 「没写国家」。两行「没写」总是列出（0 也列）。zeroStates = 没列出的州 / 特区 / 属地个数（都是 0）。
 * 这张表只有目录的计数，与名单无关。
 */
export function placeTable(catalog: CatalogDistribution): { rows: PlaceRow[]; listedStates: number; zeroStates: number } {
  const r = catalog.regions;
  const hasAny = (c: { in_person: number; hybrid: number; format_unknown: number }) => c.in_person + c.hybrid + c.format_unknown > 0;
  const states = r.us_states.filter(hasAny);
  const rows: PlaceRow[] = [
    ...states.map((s) => ({ key: `us_state:${s.state}`, label: placeLine({ kind: "us_state", state: s.state }), ...pick(s) })),
    { key: "us_state_unknown", label: importLine("import.blindspots.places.us_state_unknown"), ...pick(r.us_state_unknown) },
    ...r.other_countries.map((c) => ({ key: `country:${c.country}`, label: placeLine({ kind: "country", country: c.country }), ...pick(c) })),
    { key: "location_unknown", label: importLine("import.blindspots.places.location_unknown"), ...pick(r.location_unknown) },
  ];
  return { rows, listedStates: states.length, zeroStates: r.us_states.length - states.length };
}

function pick(c: { in_person: number; hybrid: number; format_unknown: number }) {
  return { in_person: c.in_person, hybrid: c.hybrid, format_unknown: c.format_unknown };
}

/** 按地区表下面：没列出的州 / 特区 / 属地都是 0。一个都没有没列出时不说（null）。 */
export function zeroStatesLine(listedStates: number, zeroStates: number): ImportLine | null {
  if (zeroStates === 0) return null;
  return listedStates === 0
    ? importLine("import.blindspots.places.all_zero", { count: zeroStates })
    : importLine("import.blindspots.places.others_zero", { count: zeroStates });
}

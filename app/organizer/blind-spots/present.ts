/**
 * 机会盲点报告（C3，/organizer/blind-spots）的呈现层（纯函数，不碰浏览器）：lib/blind-spots 的代码 + 参数 →
 * 一行行 { key, values }（同 ../import/present 的 ImportLine），页面再用 ../import/text 的文字函数渲染。
 *
 * - 每个 FINDING_CODES / BASIS_CODES / NOT_CONCLUDED_CODES / ROSTER_REGION_STATUSES 都有文案键（按代码 switch 或
 *   Record<代码, 键>；./present.test.ts 逐个代码检查）。
 * - 地区写成 import.blindspots.place.*（州代码、国家代码原样，不翻译），再作为参数 {place} 填进别的句子，
 *   所以需要地区的函数由调用方传入文字函数 t（同 ../import/present 的 import.header_ref）。
 * - 类别名称沿用 lib/connect/labels 的 CATEGORY_LABELS（仓库里现成的英文标签），作为参数 {category} 填进句子。
 * - 州代码清单用 ", " 连起来（代码不翻译）。
 * - 名单人数只「并列」：这里没有任何把人数当需求的说法（不算人均、不排名）；人数不显示的地区不写「少于 10 人」，
 *   写「少于 10 人，或为保护另一个小组而不显示」（import.blindspots.not_concluded.roster_region_count_hidden）。
 */
import { CATEGORY_LABELS } from "@/lib/connect/labels";
import type {
  Basis,
  BlindSpotReport,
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

function unreachable(x: never): never {
  throw new Error(`unexpected value: ${JSON.stringify(x)}`);
}

// ───────────────────────────── 类别与地区 ─────────────────────────────

/** 类别的英文名（lib/connect/labels 的 CATEGORY_LABELS）；不认识的值原样。 */
export function categoryLabel(category: OpportunityCategory): string {
  return CATEGORY_LABELS[category] ?? category;
}

/** 地区的写法：美国的州 → `TX (US)`，其他国家 → `CA (country)`，不明 → `Place not known`。 */
export function placeLine(region: RegionRef): ImportLine {
  switch (region.kind) {
    case "us_state":
      return importLine("import.blindspots.place.us_state", { state: region.state });
    case "country":
      return importLine("import.blindspots.place.country", { country: region.country });
    case "unknown":
      return importLine("import.blindspots.place.unknown");
    default:
      return unreachable(region);
  }
}

export const placeText = (t: ImportText, region: RegionRef): string => renderLine(t, placeLine(region));

// ───────────────────────────── 页头 ─────────────────────────────

/** 页头说明的最后一句：读到今天的日期之前只说规则，读到之后带上评估日。 */
export function deadlineIntroLine(date: string | null): ImportLine {
  return date === null ? importLine("import.blindspots.intro.deadline") : importLine("import.blindspots.intro.deadline_date", { date });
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
      return [
        importLine("import.blindspots.finding.us_states_few_local.intro", { considered: p.considered }),
        ...(p.none.length > 0
          ? [importLine("import.blindspots.finding.us_states_few_local.none", { count: p.none.length, codes: p.none.join(LIST_JOIN) })]
          : []),
        ...(p.few.length > 0
          ? [
              importLine("import.blindspots.finding.us_states_few_local.few", {
                few_max: p.few_max,
                count: p.few.length,
                codes: p.few.join(LIST_JOIN),
              }),
            ]
          : []),
        importLine("import.blindspots.finding.us_states_few_local.check"),
      ];
    }
    case "roster_region_few_local": {
      const p = f.params;
      // 只并列两个数：名单里的学生数、目录里的线下 / 混合条数。不写成需求、缺口或因果。
      return [
        importLine("import.blindspots.finding.roster_region_few_local.counts", { students: p.students, in_person: p.in_person, hybrid: p.hybrid }),
        importLine("import.blindspots.finding.roster_region_few_local.side_by_side"),
      ];
    }
    default:
      return unreachable(f);
  }
}

// ───────────────────────────── 依据 ─────────────────────────────

/** 一条依据 → 一句「依据什么数据」。 */
export function basisLine(b: Basis, t: ImportText): ImportLine {
  switch (b.code) {
    case "catalog_counted":
      return importLine("import.blindspots.basis.catalog_counted", {
        counted: b.params.counted,
        official: b.params.official,
        trusted_aggregator: b.params.trusted_aggregator,
        min_total: b.params.min_total,
      });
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
        with_few: b.params.with_few,
        with_more: b.params.with_more,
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
      return importLine("import.blindspots.basis.roster_region_students", {
        place: placeText(t, b.params.region),
        students: b.params.students,
        roster_total: b.params.roster_total,
        min_group_size: b.params.min_group_size,
      });
    default:
      return unreachable(b);
  }
}

/**
 * 数据不足时「不下结论」框里的依据：计入条数（含至少需要多少条）、评估日、没计入的条数——与每条发现都带的目录依据
 * 是同三条（lib/blind-spots/report.ts 的 catalogBasis），这里由报告里的计数拼出来。
 */
export function catalogBasis(report: BlindSpotReport): Basis[] {
  const c = report.catalog;
  return [
    {
      code: "catalog_counted",
      params: {
        counted: c.counted,
        official: c.counted_by_tier.official,
        trusted_aggregator: c.counted_by_tier.trusted_aggregator,
        min_total: c.min_total,
      },
    },
    { code: "evaluation_date", params: { date: report.evaluation_date } },
    { code: "catalog_excluded", params: { input_total: c.input_total, ...c.excluded } },
  ];
}

// ───────────────────────────── 不下结论 ─────────────────────────────

/** 一条「不下结论」→ 一句（为什么不判断）。 */
export function notConcludedLine(n: NotConcluded, t: ImportText): ImportLine {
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
    case "roster_region_count_hidden":
      // 不一定少于 10 人（可能是为保护另一个小地区而一起不显示），句子里两种都说。
      return importLine("import.blindspots.not_concluded.roster_region_count_hidden", {
        place: placeText(t, n.params.region),
        min_group_size: n.params.min_group_size,
      });
    case "roster_region_unknown":
      return n.params.students.kind === "exact"
        ? importLine("import.blindspots.not_concluded.roster_region_unknown", { students: n.params.students.count })
        : importLine("import.blindspots.not_concluded.roster_region_unknown_hidden");
    default:
      return unreachable(n);
  }
}

// ───────────────────────────── 名单的地区对照 ─────────────────────────────

export const ROSTER_STATUS_KEY: Record<RosterRegionStatus, ImportMessageKey> = {
  flagged: "import.blindspots.roster.status.flagged",
  not_flagged: "import.blindspots.roster.status.not_flagged",
  count_hidden: "import.blindspots.roster.status.count_hidden",
  region_unknown: "import.blindspots.roster.status.region_unknown",
  catalog_insufficient: "import.blindspots.roster.status.catalog_insufficient",
};

/** 名单不到 10 人：不出地区对照表，只有这一句。 */
export function rosterTooSmallLine(roster: RosterComparison): ImportLine {
  return importLine("import.blindspots.roster.too_small", { count: roster.student_count, min: roster.min_group_size });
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

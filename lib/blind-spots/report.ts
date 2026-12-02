/**
 * 机会盲点报告（C3，纯函数）：buildBlindSpotReport({ opportunities, evaluation_date, roster? })。
 * 页面 /organizer/blind-spots 只显示「值得进一步调查的地方」，不下结论；每条发现都附「依据什么数据」（basis）。
 *
 * 输入：
 * - opportunities：调用方给的机会（BlindSpotOpportunityInput，完整的 Opportunity 可以直接传）；算哪些、怎么数见
 *   ./catalog 文件头（只算官网核实的 official）。
 * - evaluation_date：评估日（`YYYY-MM-DD`，页面传入今天）；截止日期早于它的不计入。不合法时抛错。
 * - roster：导入的名单（lib/store 的 loadOrganizerImport()，只读每行的 country / state）；没有名单时 null / 省略。
 *
 * 规则：
 * 1. 目录数据不足（计入的机会少于 MIN_CATALOG_TOTAL 条，含空数组）：不产出任何发现；not_concluded 有
 *    catalog_too_small；各项计数照常给出（catalog），名单的地区照常列出，状态为 catalog_insufficient。
 * 2. 某类别没有线上形式（category_without_online）：类别里没有一条 online（hybrid 要到场，不算线上），且参与形式已知的
 *    机会不少于 MIN_CATEGORY_KNOWN_FORMAT 条。没有线上、但形式已知的不到门槛 → category_too_small（不判断）；
 *    有线上机会的类别、0 条的类别都不提。门槛按「形式已知」的条数算：形式未知的机会可能就是线上的，不能拿来凑数。
 * 3. 某地区几乎没有线下机会（线下 + 混合不超过 FEW_LOCAL_MAX 条，0 也算）：
 *    - 先过一道门槛：有美国州代码的线下 + 混合机会不到 MIN_US_LOCAL_TOTAL（= 地区数 56）条时不判断任何地区
 *      （条数少于地区数时，大多数地方为 0 只是因为目录小）→ us_local_too_few，名单地区状态 local_insufficient。
 *    - 全国汇总：只描述目录，不论有没有名单都出一条 us_states_few_local（0 条的、1..FEW_LOCAL_MAX 条的、以及线下 + 混合
 *      不超过门槛但有形式未知机会的州分开列），不逐州出发现；分布表在 catalog.regions.us_states。
 *    - 有名单时，在汇总之外再对名单里学生不少于 MIN_GROUP_SIZE 名的地区（美国的州或其他国家）逐个判断，命中的出
 *      roster_region_few_local。这个地区有形式未知的机会时不标（not_flagged）：说不准那几条是不是线下。
 * 4. 名单的隐私（两轮审查后的定稿，细节见 ./roster 文件头）：对名单只列出地区，不给任何地区的人数。列出的地区 =
 *    学生不少于 MIN_GROUP_SIZE 名、且列出它不会让人（连同导入页留空数的档位）把一组学生压到 1–9 人的地区。
 *    其余地区和地点不明的学生不逐个列出——名单状态 ok 时总是附一条 roster_other_places（不论是否真有，
 *    所以看不出有没有）。名单不到 MIN_GROUP_SIZE 人不做任何地区对照（roster_too_small）。输出里由名单算出的数字
 *    只有整份名单的人数（student_count / roster_total）。
 * 5. 名单只用来「并列」：这个地区你有不少于 10 名学生，目录里这里的线下机会是 M 条。没有任何把人数当作需求的计算
 *    （不算人均机会数、不按人数排名）。
 *
 * 结果里只有代码、参数、数字、ISO 代码与日期，没有任何英文句子（文案在界面层）。
 * 纯函数、确定性：不读时钟、无随机、无 IO、不读浏览器存储、不修改输入。
 */
import { MIN_GROUP_SIZE } from '../joint/small-cells';
import type { ISODate } from '../types';
import {
  MIN_CATALOG_TOTAL,
  localCountsFor,
  onlineCountsFor,
  summarizeCatalog,
  usLocalTotal,
  type BlindSpotOpportunityInput,
  type CatalogDistribution,
  type DataStatus,
  type LocalCounts,
  type RegionOnlineCounts,
} from './catalog';
import { makeBasis, makeFinding, makeNotConcluded, type Basis, type Finding, type NotConcluded, type RosterRegionStatus } from './codes';
import { US_REGION_CODES, type RegionRef, type RosterRegionInput } from './regions';
import { rosterRegionsAtLeast } from './roster';

/** 判断「某类别没有线上形式」需要的最少条数（按参与形式已知的条数算）。 */
export const MIN_CATEGORY_KNOWN_FORMAT = 5;

/** 「几乎没有线下机会」：线下 + 混合不超过这么多条（0 也算）。 */
export const FEW_LOCAL_MAX = 1;

/**
 * 有美国州代码的线下 + 混合机会至少这么多条（= 地区数 56），才判断「某地区几乎没有线下机会」：
 * 条数少于地区数时，大多数地方为 0 只是因为目录小，不是线索。
 */
export const MIN_US_LOCAL_TOTAL = US_REGION_CODES.length;

export interface BlindSpotInput {
  opportunities: readonly BlindSpotOpportunityInput[];
  /** 评估日（`YYYY-MM-DD`），由页面传入。 */
  evaluation_date: ISODate;
  /** 导入的名单（OrganizerImportRecord 也符合）；没有名单时 null / 省略。 */
  roster?: { rows: readonly RosterRegionInput[] } | null;
}

/** 报告用到的门槛（页面可以直接显示）。 */
export interface BlindSpotThresholds {
  min_catalog_total: number;
  min_category_known_format: number;
  few_local_max: number;
  min_group_size: number;
  min_us_local_total: number;
}

/** 名单里学生不少于 min_group_size 的一个地区（不带人数）。 */
export interface RosterRegionRow {
  region: RegionRef;
  /** 目录里这个地区的线下 / 混合 / 形式未知的机会（目录数据，与学生无关）。 */
  catalog_local: LocalCounts;
  /** 目录里的线上机会对这个地区的开放情况。 */
  catalog_online: RegionOnlineCounts;
  status: RosterRegionStatus;
}

export interface RosterComparison {
  /** insufficient = 名单不到 min_group_size 名学生，不做地区对照（regions 为空）。 */
  status: DataStatus;
  /** 整份名单的人数（页面本来就显示）。 */
  student_count: number;
  min_group_size: number;
  /**
   * 只列学生不少于 min_group_size、且列出它不会让人算出小数字的地区（./roster 文件头；美国按州、其他国家按国家；
   * 地点不明的永远不列）。不带人数。
   * 顺序固定：美国各州（US_REGION_CODES 的顺序）→ 其他国家（按代码）；不按人数排序。
   */
  regions: RosterRegionRow[];
}

export interface BlindSpotReport {
  evaluation_date: ISODate;
  thresholds: BlindSpotThresholds;
  /** 目录分布（计数 + 数据够不够）。 */
  catalog: CatalogDistribution;
  /** 名单对照；没有名单时 null。 */
  roster: RosterComparison | null;
  /** 值得进一步调查的地方（目录数据不足时为空）。顺序：类别（类别清单的顺序）→ 全国汇总 → 名单里的地区（地区顺序）。 */
  findings: Finding[];
  /** 不下结论的地方与原因。顺序：目录 / 类别 → 地区门槛 → 名单。 */
  not_concluded: NotConcluded[];
}

/** 每条发现都带的目录依据：计入条数（含门槛）、评估日、没计入的条数。 */
function catalogBasis(catalog: CatalogDistribution, evaluation_date: ISODate): Basis[] {
  return [
    makeBasis('catalog_counted', { counted: catalog.counted, min_total: catalog.min_total }),
    makeBasis('evaluation_date', { date: evaluation_date }),
    makeBasis('catalog_excluded', { input_total: catalog.input_total, ...catalog.excluded }),
  ];
}

/** 生成盲点报告（规则见文件头）。 */
export function buildBlindSpotReport(input: BlindSpotInput): BlindSpotReport {
  const { evaluation_date } = input;
  const { distribution: catalog, counted } = summarizeCatalog(input.opportunities, evaluation_date);
  const sufficient = catalog.status === 'ok';
  const countedLocal = usLocalTotal(catalog);
  const localEnough = countedLocal >= MIN_US_LOCAL_TOTAL;
  const common = () => catalogBasis(catalog, evaluation_date);
  const findings: Finding[] = [];
  const notConcluded: NotConcluded[] = [];

  // 1. 数据够不够。
  if (!sufficient) {
    notConcluded.push(makeNotConcluded('catalog_too_small', { counted: catalog.counted, min_total: catalog.min_total }));
  }

  // 2. 某类别没有线上形式。
  if (sufficient) {
    for (const row of catalog.by_category) {
      if (row.total === 0 || row.online > 0) continue;
      const known = row.total - row.unknown;
      if (known < MIN_CATEGORY_KNOWN_FORMAT) {
        notConcluded.push(
          makeNotConcluded('category_too_small', {
            category: row.category,
            total: row.total,
            known_format: known,
            min_known_format: MIN_CATEGORY_KNOWN_FORMAT,
          }),
        );
        continue;
      }
      findings.push(
        makeFinding(
          'category_without_online',
          {
            category: row.category,
            total: row.total,
            in_person: row.in_person,
            hybrid: row.hybrid,
            unknown: row.unknown,
            min_known_format: MIN_CATEGORY_KNOWN_FORMAT,
          },
          [
            ...common(),
            makeBasis('category_formats', {
              category: row.category,
              total: row.total,
              online: row.online,
              in_person: row.in_person,
              hybrid: row.hybrid,
              unknown: row.unknown,
            }),
            makeBasis('category_min_known_format', { min: MIN_CATEGORY_KNOWN_FORMAT }),
          ],
        ),
      );
    }
  }

  // 3. 某地区几乎没有线下机会。
  const regionLocationBasis = (): Basis[] => [
    makeBasis('location_unknown_local', { ...catalog.regions.location_unknown }),
    makeBasis('few_local_max', { max: FEW_LOCAL_MAX }),
  ];
  const judgeRegions = sufficient && localEnough;
  if (sufficient && !localEnough) {
    notConcluded.push(makeNotConcluded('us_local_too_few', { counted_local: countedLocal, min_local: MIN_US_LOCAL_TOTAL }));
  }

  // 3a. 全国汇总：只描述目录，不论有没有名单都出（不逐州出发现）。
  if (judgeRegions) {
    const none: string[] = [];
    const few: string[] = [];
    const formatUnknown: string[] = [];
    for (const row of catalog.regions.us_states) {
      const local = row.in_person + row.hybrid;
      if (local > FEW_LOCAL_MAX) continue;
      if (row.format_unknown > 0) formatUnknown.push(row.state);
      else if (local === 0) none.push(row.state);
      else few.push(row.state);
    }
    if (none.length + few.length > 0) {
      const considered = US_REGION_CODES.length;
      findings.push(
        makeFinding('us_states_few_local', { considered, counted_local: countedLocal, none, few, format_unknown: formatUnknown, few_max: FEW_LOCAL_MAX }, [
          ...common(),
          makeBasis('us_state_local_summary', {
            considered,
            with_none: none.length,
            with_few: few.length,
            with_more: considered - none.length - few.length - formatUnknown.length,
            with_format_unknown: formatUnknown.length,
          }),
          // 在美国、但没写州的机会可能在任何一州。
          makeBasis('us_state_unknown_local', { ...catalog.regions.us_state_unknown }),
          makeBasis('online_region_requirements', { ...catalog.regions.online }),
          ...regionLocationBasis(),
        ]),
      );
    }
  }

  // 3b. 有名单时再逐个看名单里列出的地区（学生不少于 10 名、列出也推不出小数字；不给人数）。
  let roster: RosterComparison | null = null;
  if (input.roster != null) {
    const rows = Array.isArray(input.roster.rows) ? input.roster.rows : [];
    const listed = rosterRegionsAtLeast(rows);
    if (listed.status === 'insufficient') {
      notConcluded.push(makeNotConcluded('roster_too_small', { student_count: listed.student_count, min_group_size: listed.min_group_size }));
    } else {
      notConcluded.push(makeNotConcluded('roster_other_places', { min_group_size: listed.min_group_size }));
    }
    const out: RosterRegionRow[] = [];
    for (const region of listed.regions) {
      const local = localCountsFor(counted, region);
      const online = onlineCountsFor(counted, region);
      let status: RosterRegionStatus;
      if (!sufficient) {
        status = 'catalog_insufficient';
      } else if (!localEnough) {
        status = 'local_insufficient';
      } else if (local.in_person + local.hybrid > FEW_LOCAL_MAX || local.format_unknown > 0) {
        status = 'not_flagged';
      } else {
        status = 'flagged';
        findings.push(
          makeFinding(
            'roster_region_few_local',
            { region, min_group_size: listed.min_group_size, in_person: local.in_person, hybrid: local.hybrid, few_max: FEW_LOCAL_MAX },
            [
              ...common(),
              makeBasis('roster_region_students', { region, min_group_size: listed.min_group_size, roster_total: listed.student_count }),
              makeBasis('region_local', { region, ...local }),
              ...(region.kind === 'us_state' ? [makeBasis('us_state_unknown_local', { ...catalog.regions.us_state_unknown })] : []),
              makeBasis('region_online', { region, ...online }),
              ...regionLocationBasis(),
            ],
          ),
        );
      }
      out.push({ region, catalog_local: local, catalog_online: online, status });
    }
    roster = { status: listed.status, student_count: listed.student_count, min_group_size: listed.min_group_size, regions: out };
  }

  return {
    evaluation_date,
    thresholds: {
      min_catalog_total: MIN_CATALOG_TOTAL,
      min_category_known_format: MIN_CATEGORY_KNOWN_FORMAT,
      few_local_max: FEW_LOCAL_MAX,
      min_group_size: MIN_GROUP_SIZE,
      min_us_local_total: MIN_US_LOCAL_TOTAL,
    },
    catalog,
    roster,
    findings,
    not_concluded: notConcluded,
  };
}

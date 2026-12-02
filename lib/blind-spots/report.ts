/**
 * 机会盲点报告（C3，纯函数）：buildBlindSpotReport({ opportunities, evaluation_date, roster? })。
 * 页面 /organizer/blind-spots 只显示「值得进一步调查的地方」，不下结论；每条发现都附「依据什么数据」（basis）。
 *
 * 输入：
 * - opportunities：调用方给的机会（通常是 lib/data 的 catalogOpportunities()）；算哪些、怎么数见 ./catalog 文件头。
 * - evaluation_date：评估日（`YYYY-MM-DD`，页面传入今天）；截止日期早于它的不计入。不合法时抛错。
 * - roster：导入的名单（lib/store 的 loadOrganizerImport()，只读每行的 country / state）；没有名单时 null / 省略。
 *
 * 规则：
 * 1. 目录数据不足（计入的机会少于 MIN_CATALOG_TOTAL 条，含空数组）：不产出任何发现；not_concluded 有
 *    catalog_too_small；各项计数照常给出（catalog），名单的地区分布也照常给出（受保护），地区状态为 catalog_insufficient。
 * 2. 某类别没有线上形式（category_without_online）：类别里参与形式已知的机会不少于 MIN_CATEGORY_KNOWN_FORMAT 条，
 *    且没有一条是 online（hybrid 要到场，不算线上）。不到门槛、但至少有 1 条的类别 → category_too_small（不判断）；
 *    0 条的类别不提（表里照常是 0）。门槛按「形式已知」的条数算：形式未知的机会可能就是线上的，不能拿来凑数。
 * 3. 某地区几乎没有线下机会（线下 + 混合不超过 FEW_LOCAL_MAX 条，0 也算）：
 *    - 全国汇总：不论有没有名单都出一条 us_states_few_local（美国有几个州 / 特区 / 属地 0 条、几个只有
 *      1..FEW_LOCAL_MAX 条），不逐州出发现；分布表在 catalog.regions.us_states。它只描述目录，与名单无关。
 *    - 有名单时，在汇总之外再对名单里人数显示、且不少于 MIN_GROUP_SIZE 名学生的地区（美国的州或其他国家）逐个判断，
 *      命中的出 roster_region_few_local。人数不显示的地区（少于 10 人，或为保护别的小地区而一起不显示）不判断
 *      （roster_region_count_hidden）；地区不明的不判断（roster_region_unknown）；名单不到 10 人不做任何地区对照
 *      （roster_too_small）。
 * 4. 名单只用来「并列」：这个地区你有 N 名学生，目录里这里的线下机会是 M 条。没有任何把人数当作需求的计算
 *    （不算人均机会数、不按人数排名）；人数只用来决定「看不看这个地区」。
 *
 * 结果里只有代码、参数、数字、ISO 代码与日期，没有任何英文句子（文案在界面层）。
 * 纯函数、确定性：不读时钟、无随机、无 IO、不读浏览器存储、不修改输入。
 */
import { MIN_GROUP_SIZE, type ProtectedCount } from '../joint/small-cells';
import type { ISODate, Opportunity } from '../types';
import {
  MIN_CATALOG_TOTAL,
  localCountsFor,
  onlineCountsFor,
  summarizeCatalog,
  type CatalogDistribution,
  type DataStatus,
  type LocalCounts,
  type RegionOnlineCounts,
} from './catalog';
import { makeBasis, makeFinding, makeNotConcluded, type Basis, type Finding, type NotConcluded, type RosterRegionStatus } from './codes';
import { US_REGION_CODES, type RegionRef, type RosterRegionInput } from './regions';
import { protectRosterRegions } from './roster';

/** 判断「某类别没有线上形式」需要的最少条数（按参与形式已知的条数算）。 */
export const MIN_CATEGORY_KNOWN_FORMAT = 3;

/** 「几乎没有线下机会」：线下 + 混合不超过这么多条（0 也算）。 */
export const FEW_LOCAL_MAX = 1;

export interface BlindSpotInput {
  opportunities: readonly Opportunity[];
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
}

/** 名单里的一个地区。 */
export interface RosterRegionRow {
  region: RegionRef;
  /** 学生人数（受保护：不显示时没有任何数字）。 */
  students: ProtectedCount;
  /** 目录里这个地区的线下 / 混合 / 形式未知的机会（目录数据，与学生无关，照常给出）；地区不明时 null。 */
  catalog_local: LocalCounts | null;
  /** 目录里的线上机会对这个地区的开放情况；地区不明时 null。 */
  catalog_online: RegionOnlineCounts | null;
  status: RosterRegionStatus;
}

export interface RosterComparison {
  /** insufficient = 名单不到 min_group_size 名学生，不做地区对照（regions 为空）。 */
  status: DataStatus;
  /** 整份名单的人数（照常显示）。 */
  student_count: number;
  min_group_size: number;
  /** 顺序：美国各州（US_REGION_CODES 的顺序）→ 其他国家（按代码）→ 地区不明；不按人数排序。 */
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
  /** 不下结论的地方与原因。 */
  not_concluded: NotConcluded[];
}

/** 每条发现都带的目录依据：计入条数（含门槛）、评估日、没计入的条数。 */
function catalogBasis(catalog: CatalogDistribution, evaluation_date: ISODate): Basis[] {
  return [
    makeBasis('catalog_counted', {
      counted: catalog.counted,
      official: catalog.counted_by_tier.official,
      trusted_aggregator: catalog.counted_by_tier.trusted_aggregator,
      min_total: catalog.min_total,
    }),
    makeBasis('evaluation_date', { date: evaluation_date }),
    makeBasis('catalog_excluded', { input_total: catalog.input_total, ...catalog.excluded }),
  ];
}

/** 生成盲点报告（规则见文件头）。 */
export function buildBlindSpotReport(input: BlindSpotInput): BlindSpotReport {
  const { evaluation_date } = input;
  const { distribution: catalog, counted } = summarizeCatalog(input.opportunities, evaluation_date);
  const sufficient = catalog.status === 'ok';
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
      if (row.total === 0) continue;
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
      if (row.online > 0) continue;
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

  // 3a. 全国汇总：只描述目录，不论有没有名单都出（不逐州出发现）。
  if (sufficient) {
    const none: string[] = [];
    const few: string[] = [];
    for (const row of catalog.regions.us_states) {
      const local = row.in_person + row.hybrid;
      if (local === 0) none.push(row.state);
      else if (local <= FEW_LOCAL_MAX) few.push(row.state);
    }
    if (none.length + few.length > 0) {
      const considered = US_REGION_CODES.length;
      findings.push(
        makeFinding('us_states_few_local', { considered, none, few, few_max: FEW_LOCAL_MAX }, [
          ...common(),
          makeBasis('us_state_local_summary', {
            considered,
            with_none: none.length,
            with_few: few.length,
            with_more: considered - none.length - few.length,
          }),
          // 在美国、但没写州的机会可能在任何一州。
          makeBasis('us_state_unknown_local', { ...catalog.regions.us_state_unknown }),
          makeBasis('online_region_requirements', { ...catalog.regions.online }),
          ...regionLocationBasis(),
        ]),
      );
    }
  }

  // 3b. 有名单时再逐个看名单里人数显示、且不少于 10 的地区。
  let roster: RosterComparison | null = null;
  if (input.roster != null) {
    const rows = Array.isArray(input.roster.rows) ? input.roster.rows : [];
    const regions = protectRosterRegions(rows);
    if (regions.status === 'insufficient') {
      notConcluded.push(makeNotConcluded('roster_too_small', { student_count: regions.student_count, min_group_size: regions.min_group_size }));
    }
    const out: RosterRegionRow[] = [];
    for (const g of regions.groups) {
      const local = localCountsFor(counted, g.region);
      const online = onlineCountsFor(counted, g.region);
      let status: RosterRegionStatus;
      if (g.region.kind === 'unknown' || local === null || online === null) {
        status = 'region_unknown';
        notConcluded.push(makeNotConcluded('roster_region_unknown', { students: g.students }));
      } else if (g.students.kind !== 'exact' || g.students.count < regions.min_group_size) {
        status = 'count_hidden';
        notConcluded.push(makeNotConcluded('roster_region_count_hidden', { region: g.region, min_group_size: regions.min_group_size }));
      } else if (!sufficient) {
        status = 'catalog_insufficient';
      } else if (local.in_person + local.hybrid > FEW_LOCAL_MAX) {
        status = 'not_flagged';
      } else {
        status = 'flagged';
        const region = g.region;
        findings.push(
          makeFinding(
            'roster_region_few_local',
            { region, students: g.students.count, in_person: local.in_person, hybrid: local.hybrid, few_max: FEW_LOCAL_MAX },
            [
              ...common(),
              makeBasis('roster_region_students', {
                region,
                students: g.students.count,
                roster_total: regions.student_count,
                min_group_size: regions.min_group_size,
              }),
              makeBasis('region_local', { region, ...local }),
              ...(region.kind === 'us_state' ? [makeBasis('us_state_unknown_local', { ...catalog.regions.us_state_unknown })] : []),
              makeBasis('region_online', { region, ...online }),
              ...regionLocationBasis(),
            ],
          ),
        );
      }
      out.push({ region: g.region, students: g.students, catalog_local: local, catalog_online: online, status });
    }
    roster = { status: regions.status, student_count: regions.student_count, min_group_size: regions.min_group_size, regions: out };
  }

  return {
    evaluation_date,
    thresholds: {
      min_catalog_total: MIN_CATALOG_TOTAL,
      min_category_known_format: MIN_CATEGORY_KNOWN_FORMAT,
      few_local_max: FEW_LOCAL_MAX,
      min_group_size: MIN_GROUP_SIZE,
    },
    catalog,
    roster,
    findings,
    not_concluded: notConcluded,
  };
}

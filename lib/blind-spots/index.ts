/**
 * lib/blind-spots — 机会盲点（C3）：按地区、类别、参与形式统计官网核实的真实机会分布，找出「值得进一步调查的地方」
 * （某类别没有线上形式、某地区几乎没有线下机会）；有导入名单时，再看名单里哪些地区有不少于 MIN_GROUP_SIZE 名学生
 * （不给任何地区的人数；列出会让人连同导入页留空数的档位把一组学生压到 1–9 人的地区也不列，规则见 ./roster）。只给线索，不下结论：
 * 目录太小（少于 MIN_CATALOG_TOTAL 条）、有州代码的线下机会太少（少于 MIN_US_LOCAL_TOTAL = 56 条）或名单太小
 * （少于 MIN_GROUP_SIZE 人）时直接「数据不足，不下结论」。
 * importPageBlankBands 是导入页 country / state 两列留空数档位（bandCount）的照写，页面那边与导入页的函数对拍。
 *
 * 用法（页面 /organizer/blind-spots）：
 *   buildBlindSpotReport({ opportunities: catalogOpportunities(), evaluation_date: 今天, roster: loadOrganizerImport() })
 *   → { catalog（计数）, roster（名单里 ≥ 10 人的地区或 null）, findings（每条带 basis）, not_concluded }。
 *   opportunities 的类型是 BlindSpotOpportunityInput（只含本库读的字段；完整的 Opportunity 可以直接传）。
 *
 * 结果里只有「代码 + 参数」（FINDING_CODES / BASIS_CODES / NOT_CONCLUDED_CODES / ROSTER_REGION_STATUSES / REGION_KINDS /
 * DATA_STATUSES），没有英文句子；文案由界面层按代码拼。名单人数不是当地需求，这里没有任何把人数当需求的计算。
 *
 * 纯函数、确定性：不读时钟（评估日由调用方传入）、无随机、无 IO、不读浏览器存储、不修改输入。
 */
export {
  BASIS_CODES,
  FINDING_CODES,
  NOT_CONCLUDED_CODES,
  ROSTER_REGION_STATUSES,
  type Basis,
  type BasisCode,
  type BasisParams,
  type Finding,
  type FindingCode,
  type FindingParams,
  type NotConcluded,
  type NotConcludedCode,
  type NotConcludedParams,
  type RosterRegionStatus,
} from './codes';
export {
  DATA_STATUSES,
  MIN_CATALOG_TOTAL,
  summarizeCatalog,
  type BlindSpotOpportunityInput,
  type BlindSpotRequirementInput,
  type CatalogDistribution,
  type CatalogExcluded,
  type CatalogRegions,
  type CategoryFormatRow,
  type CountryLocalRow,
  type DataStatus,
  type FormatCounts,
  type LocalCounts,
  type OnlineRegionCounts,
  type RegionOnlineCounts,
  type UsStateLocalRow,
} from './catalog';
export { REGION_KINDS, US_REGION_CODES, regionKey, type RegionKind, type RegionRef, type RosterRegionInput } from './regions';
export { importPageBlankBands } from './roster';
export { MIN_GROUP_SIZE } from '../joint/small-cells';
export {
  FEW_LOCAL_MAX,
  MIN_CATEGORY_KNOWN_FORMAT,
  MIN_US_LOCAL_TOTAL,
  buildBlindSpotReport,
  type BlindSpotInput,
  type BlindSpotReport,
  type BlindSpotThresholds,
  type RosterComparison,
  type RosterRegionRow,
} from './report';

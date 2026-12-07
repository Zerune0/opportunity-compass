/**
 * 主办方云端汇总（C6）：导入名单的障碍汇总存到云端时的形状。**只存汇总，不存名单的行**——学生的行只留在主办方的浏览器里。
 *
 * OrganizerCloudSummary（schema_version 1）：
 * - evaluation_date：这份汇总的评估日期（场景的 evaluation_date，`YYYY-MM-DD`）；
 * - band_width：档宽，固定 10；
 * - list：名单的大小（学生数、机会数、对数），确切值（合同规定名单大小照实显示）；学生数至少 10；
 *   上限 ORGANIZER_LIST_MAX（学生 ≤ 10,000、机会 ≤ 1,000），对数正好是学生数 × 机会数；
 * - cells：汇总里的每一个计数格子，平铺成 { key, band }：key 是 ./summary-keys 的 ORGANIZER_SUMMARY_KEYS 之一
 *   （每个键正好一次），band 是 lib/joint/bands 的档位（0、fewer than 10、宽度 10 的一档），没有确切计数。
 * 标签、说明、注意事项一律不存：它们是 lib/joint 的固定文字，barrierSummaryFromCloud 按键重新生成。
 * 整份不超过 ORGANIZER_SUMMARY_MAX_SIZE 字节（summarySize 的量法）。
 * 数据库的 organizer_summary_guard 再检查一遍同样的形状（migration.test.ts 比对键的清单），一行学生数据没有地方放。
 *
 * 三个函数：
 * - buildCloudSummary：ProtectedBarrierSummary → 云端汇总；学生少于 10 名（或形状对不上、日期不合法、名单大小超出上限）返回 null；
 *   返回的汇总一定通过 summaryProblem（也就一定通过数据库的检查）；
 * - isOrganizerCloudSummary：严格检查（每一层的键都必须正好是这些；每个格子键都在清单里、不重复、一个不缺；档位只有三种确切形状）；
 * - barrierSummaryFromCloud：云端汇总 → 完整的 ProtectedBarrierSummary（标签、说明、固定的行都重新生成），给现有的页面组件显示。
 *   往返：对任何学生不少于 10 名的导入名单 s，barrierSummaryFromCloud(buildCloudSummary(s, d)) 与 s 完全相同——
 *   ProtectedBarrierSummary 里没有不能从格子和名单大小重建的字段（small_list 由学生数推出；存下来的名单都不小于 10 名，
 *   所以一定是 false；两处重复的格子 R0_count、summary.not_eligible 由同一个键给出，见 ./summary-keys）。
 *   evaluation_date 不在 ProtectedBarrierSummary 里，页面直接读云端汇总的这个字段。
 *
 * 纯函数：不读时钟、无随机、无 IO、不修改输入；返回的对象不与输入共用任何子对象。不合法的输入不抛错，返回 null / false。
 */
import type { ISODate } from '../types';
import {
  BARRIER_CELL,
  BARRIER_REPORT_CAVEATS,
  BARRIER_ROW_ORDER,
  BARRIER_ROW_TEXT,
  ELIGIBILITY_DETAIL_LABELS,
  ELIGIBILITY_DETAIL_NOTE,
  ELIGIBILITY_DETAIL_ORDER,
  ELIGIBILITY_NOTE,
  ELIGIBILITY_NOT_REMOVABLE_REASON,
  MATERIALS_BURDEN_LABELS,
  MATERIALS_BURDEN_NOTE,
  MATERIALS_BURDEN_ORDER,
  MISSING_INFO_CATEGORIES,
  MISSING_INFO_LABELS,
  MISSING_INFO_NOTE,
  NOT_REMOVABLE_REASONS,
  NOT_REMOVABLE_REASON_TEXT,
  OTHER_DEMANDS_NOTE,
  OVERALL_ELIGIBILITY_LABELS,
  OVERALL_ELIGIBILITY_ORDER,
  PARTICIPATION_FORMAT_LABELS,
  PARTICIPATION_FORMAT_ORDER,
  PARTICIPATION_INTERNET_NOTE,
  PARTICIPATION_NOTE,
  PARTICIPATION_TRANSPORT_NOTE,
  SHORT_CAVEATS,
  TEAM_REQUIREMENT_LABELS,
  TEAM_REQUIREMENT_NOTE,
  TEAM_REQUIREMENT_ORDER,
  UPPER_BOUND_NOTE,
  type BarrierRowKey,
  type EligibilityDetailKey,
} from '../joint/barrier-report';
import type { ProtectedBarrierSummary, ProtectedParticipationFormatRow } from '../joint/barrier-report-imported';
import { BAND_WIDTH, type CountBand } from '../joint/bands';
import { ORGANIZER_SUMMARY_KEYS } from './summary-keys';

// ───────────────────────────── 形状 ─────────────────────────────

export const ORGANIZER_SUMMARY_SCHEMA_VERSION = 1 as const;
export const ORGANIZER_SUMMARY_KIND = 'imported_barrier_summary' as const;
/** 存到云端的名单至少要有这么多名学生（= 档宽 = 最小组规模）。 */
export const ORGANIZER_SUMMARY_MIN_STUDENTS = 10;
/**
 * 名单大小的上限（与 SQL 的 organizer_summary_guard 相同）。对数必须正好是学生数 × 机会数，所以最多 10,000,000；
 * 范围档位的 low 也以它为上限（任何格子都不超过对数）。
 * 为什么是这几个数：导入页最多 MAX_STUDENT_ROWS = 2,000 名学生（lib/organizer-import），机会是从目录里挑的（目录现在一共
 * 41 个，含示例）加上主办方自己的一个项目；上限留出 5 倍和 20 多倍的余地，目录或导入上限变大时不用马上改数据库
 * （summary.test.ts 检查导入页能给出的最大名单在上限之内）。
 */
export const ORGANIZER_LIST_MAX = {
  students: 10_000,
  opportunities: 1_000,
  pairs: 10_000_000,
} as const;
/**
 * 整份汇总的大小上限（字节），与 SQL 的 `octet_length(p_summary::text) > 32768 → not_summary` 相同；量法见 summarySize。
 * 一份真实的汇总约 11 KB，名单和所有格子都取最大值也只有约 14 KB：合法的汇总碰不到这个上限，它只挡超大的输入。
 */
export const ORGANIZER_SUMMARY_MAX_SIZE = 32_768;
/** 数据库对 cells 长度的上限（防止超大的输入）；实际的格子数是 ORGANIZER_SUMMARY_KEYS.length。 */
export const ORGANIZER_SUMMARY_MAX_CELLS = 400;

export interface OrganizerSummaryCell {
  key: string;
  band: CountBand;
}

export interface OrganizerCloudSummary {
  schema_version: typeof ORGANIZER_SUMMARY_SCHEMA_VERSION;
  kind: typeof ORGANIZER_SUMMARY_KIND;
  evaluation_date: ISODate;
  band_width: 10;
  /** 名单的大小，确切值。 */
  list: { students: number; opportunities: number; pairs: number };
  /** 每个格子一项，按 ORGANIZER_SUMMARY_KEYS 的顺序（读取时不要求顺序）。 */
  cells: OrganizerSummaryCell[];
}

const TOP_KEYS = 'band_width,cells,evaluation_date,kind,list,schema_version';
const LIST_KEYS = 'opportunities,pairs,students';
const KEY_SET: ReadonlySet<string> = new Set(ORGANIZER_SUMMARY_KEYS);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const keysOf = (v: Record<string, unknown>) => Object.keys(v).sort().join(',');

/** `YYYY-MM-DD`，而且是存在的日期（不去首尾空格）。 */
export function isCalendarDate(v: unknown): v is ISODate {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = mo === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(mo) ? 30 : 31;
  return d <= days;
}

const isCountUpTo = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max;

/** 名单大小：键正好是这三个，学生数、机会数是上限内的整数，对数正好是二者之积。 */
function isCloudList(v: unknown): v is OrganizerCloudSummary['list'] {
  return (
    isRecord(v) &&
    keysOf(v) === LIST_KEYS &&
    isCountUpTo(v.students, ORGANIZER_LIST_MAX.students) &&
    isCountUpTo(v.opportunities, ORGANIZER_LIST_MAX.opportunities) &&
    v.pairs === v.students * v.opportunities
  );
}

/**
 * 整份汇总按数据库的量法有多少字节：数据库量的是 jsonb 输出的文字（`p_summary::text`），它在每个冒号和逗号后面加一个空格，
 * 所以这里是 JSON.stringify 的 UTF-8 字节数，加上其中冒号和逗号的个数。
 * 对 summaryProblem 其余检查都通过的汇总（字符串都是不含冒号、逗号、转义的 ASCII，数字都是小于 1e21 的整数），
 * 两边的量法完全一样。别的值两边可能差一点（字符串里的冒号、逗号这里多算——只会更严；1e21 以上、小数的数字写法两边不同），
 * 但这样的值本来就不是合法的汇总，两边都拒绝。不能变成 JSON 的值（循环引用、BigInt、undefined）为 Infinity。
 */
export function summarySize(v: unknown): number {
  let text: unknown;
  try {
    text = JSON.stringify(v);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
  if (typeof text !== 'string') return Number.POSITIVE_INFINITY;
  let separators = 0;
  for (const ch of text) if (ch === ':' || ch === ',') separators++;
  return new TextEncoder().encode(text).length + separators;
}

/**
 * 三种档位之一，键正好是这些：{kind:'zero'}、{kind:'fewer_than', limit:10}、{kind:'range', low, high}
 * （low 是 10 的倍数、10 ≤ low ≤ ORGANIZER_LIST_MAX.pairs，high = low + 9）。
 */
export function isCloudBand(v: unknown): v is CountBand {
  if (!isRecord(v)) return false;
  switch (v.kind) {
    case 'zero':
      return keysOf(v) === 'kind';
    case 'fewer_than':
      return keysOf(v) === 'kind,limit' && v.limit === BAND_WIDTH;
    case 'range':
      return (
        keysOf(v) === 'high,kind,low' &&
        isCountUpTo(v.low, ORGANIZER_LIST_MAX.pairs) &&
        v.low >= BAND_WIDTH &&
        v.low % BAND_WIDTH === 0 &&
        v.high === v.low + BAND_WIDTH - 1
      );
    default:
      return false;
  }
}

/**
 * 严格检查一份云端汇总（例如从数据库读回来的，或者要上传的）。规则见文件头：整份不超过 ORGANIZER_SUMMARY_MAX_SIZE 字节；
 * 每一层的键正好是这些，schema_version = 1、kind、band_width = 10、evaluation_date 是存在的日期；
 * 名单大小在 ORGANIZER_LIST_MAX 之内、对数 = 学生数 × 机会数、学生不少于 10；
 * cells 里每个 ORGANIZER_SUMMARY_KEYS 正好出现一次，每项正好是 { key, band }，band 是三种档位之一。
 */
export function isOrganizerCloudSummary(v: unknown): v is OrganizerCloudSummary {
  return shapeProblem(v) === null;
}

/**
 * 不合法的原因：'not_summary'（形状不对）或 'list_too_small'（形状都对，只是学生少于 10 名）；合法时为 null。
 * 与数据库的 organizer_summary_guard 用同样的两个代码。
 */
export function summaryProblem(v: unknown): 'not_summary' | 'list_too_small' | null {
  return shapeProblem(v);
}

function shapeProblem(v: unknown): 'not_summary' | 'list_too_small' | null {
  if (!isRecord(v) || summarySize(v) > ORGANIZER_SUMMARY_MAX_SIZE || keysOf(v) !== TOP_KEYS) return 'not_summary';
  if (v.schema_version !== ORGANIZER_SUMMARY_SCHEMA_VERSION || v.kind !== ORGANIZER_SUMMARY_KIND || v.band_width !== BAND_WIDTH) {
    return 'not_summary';
  }
  if (!isCalendarDate(v.evaluation_date)) return 'not_summary';
  const list = v.list;
  if (!isCloudList(list)) return 'not_summary';
  const cells = v.cells;
  if (!Array.isArray(cells) || cells.length !== ORGANIZER_SUMMARY_KEYS.length) return 'not_summary';
  const seen = new Set<string>();
  for (const c of cells) {
    if (!isRecord(c) || keysOf(c) !== 'band,key') return 'not_summary';
    if (typeof c.key !== 'string' || !KEY_SET.has(c.key) || seen.has(c.key)) return 'not_summary';
    if (!isCloudBand(c.band)) return 'not_summary';
    seen.add(c.key);
  }
  if (list.students < ORGANIZER_SUMMARY_MIN_STUDENTS) return 'list_too_small';
  return null;
}

// ───────────────────────────── 拼装（与 lib/joint/barrier-report-imported 的 assembleSummary 相同） ─────────────────────────────

const BARRIER_KEYS: readonly BarrierRowKey[] = [...BARRIER_ROW_ORDER, 'other'];
const DETAIL_KEYS: readonly EligibilityDetailKey[] = [...ELIGIBILITY_DETAIL_ORDER, 'other'];
const isSampleCaveat = (text: string) => text.startsWith('Sample data');

/**
 * 按格子拼出受保护的汇总：形状、固定文字与 summarizeImportedBarriers 完全相同（往返测试逐字段比对）。
 * band(key) 给出每个格子的档位；两处重复的格子（R0_count、summary.not_eligible）用同一个键。
 */
function assemble(band: (key: string) => CountBand, list: OrganizerCloudSummary['list']): ProtectedBarrierSummary {
  return {
    origin: 'imported',
    is_sample: false,
    band_width: BAND_WIDTH,
    small_list: list.students < BAND_WIDTH,
    pair_count: list.pairs,
    student_count: list.students,
    opportunity_count: list.opportunities,
    R0_count: band(BARRIER_CELL.summary('reachable_now')),
    short_caveats: SHORT_CAVEATS.filter((c) => !isSampleCaveat(c)),
    eligibility: OVERALL_ELIGIBILITY_ORDER.map((status) => ({
      status,
      label: OVERALL_ELIGIBILITY_LABELS[status],
      pairs: band(BARRIER_CELL.eligibility(status, 'pairs')),
      with_unresolved_barrier: band(BARRIER_CELL.eligibility(status, 'with_unresolved_barrier')),
      could_become_reachable: band(BARRIER_CELL.eligibility(status, 'could_become_reachable')),
      not_removable: band(BARRIER_CELL.eligibility(status, 'not_removable')),
      not_removable_reason: ELIGIBILITY_NOT_REMOVABLE_REASON[status],
    })),
    eligibility_note: ELIGIBILITY_NOTE,
    eligibility_detail: DETAIL_KEYS.map((t) => ({
      requirement_type: t,
      label: ELIGIBILITY_DETAIL_LABELS[t],
      not_eligible_pairs: band(BARRIER_CELL.detail(t, 'not_eligible_pairs')),
      unknown_pairs: band(BARRIER_CELL.detail(t, 'unknown_pairs')),
    })),
    eligibility_detail_note: ELIGIBILITY_DETAIL_NOTE,
    barrier_rows: BARRIER_KEYS.map((k) => ({
      key: k,
      label: BARRIER_ROW_TEXT[k].label,
      description: BARRIER_ROW_TEXT[k].description,
      affected_pairs: band(BARRIER_CELL.barrier(k, 'affected_pairs')),
      removable_by_approved_measure: band(BARRIER_CELL.barrier(k, 'removable_by_approved_measure')),
      not_removable: band(BARRIER_CELL.barrier(k, 'not_removable')),
      not_removable_by_reason: NOT_REMOVABLE_REASONS.map((reason) => ({
        reason,
        text: NOT_REMOVABLE_REASON_TEXT[reason],
        pairs: band(BARRIER_CELL.reason(k, reason)),
      })),
    })),
    upper_bound_note: UPPER_BOUND_NOTE,
    participation: {
      rows: PARTICIPATION_FORMAT_ORDER.map((f) => {
        const row: ProtectedParticipationFormatRow = { format: f, label: PARTICIPATION_FORMAT_LABELS[f], pairs: band(BARRIER_CELL.format(f, 'pairs')) };
        if (f === 'in_person' || f === 'hybrid') {
          row.transport_limited_or_none = band(BARRIER_CELL.format(f, 'transport_limited_or_none'));
          row.transport_not_recorded = band(BARRIER_CELL.format(f, 'transport_not_recorded'));
        }
        if (f === 'online' || f === 'hybrid') {
          row.home_internet_not_listed = band(BARRIER_CELL.format(f, 'home_internet_not_listed'));
          row.devices_not_recorded = band(BARRIER_CELL.format(f, 'devices_not_recorded'));
        }
        return row;
      }),
      note: PARTICIPATION_NOTE,
      transport_note: PARTICIPATION_TRANSPORT_NOTE,
      internet_note: PARTICIPATION_INTERNET_NOTE,
    },
    other_demands: {
      note: OTHER_DEMANDS_NOTE,
      team_requirement: TEAM_REQUIREMENT_ORDER.map((status) => ({
        status,
        label: TEAM_REQUIREMENT_LABELS[status],
        pairs: band(BARRIER_CELL.team(status, 'pairs')),
        eligible_pairs: band(BARRIER_CELL.team(status, 'eligible_pairs')),
      })),
      team_requirement_note: TEAM_REQUIREMENT_NOTE,
      materials: MATERIALS_BURDEN_ORDER.map((b) => ({
        band: b,
        label: MATERIALS_BURDEN_LABELS[b],
        pairs: band(BARRIER_CELL.materials(b, 'pairs')),
        eligible_pairs: band(BARRIER_CELL.materials(b, 'eligible_pairs')),
      })),
      materials_note: MATERIALS_BURDEN_NOTE,
    },
    summary: {
      reachable_now: band(BARRIER_CELL.summary('reachable_now')),
      not_eligible: band(BARRIER_CELL.eligibility('not_eligible', 'pairs')),
      reachability_unknown: band(BARRIER_CELL.summary('reachability_unknown')),
      reachability_unknown_by_category: MISSING_INFO_CATEGORIES.map((category) => ({
        category,
        label: MISSING_INFO_LABELS[category],
        pairs: band(BARRIER_CELL.missing(category)),
      })),
      reachability_unknown_note: MISSING_INFO_NOTE,
      with_unresolved_barrier: band(BARRIER_CELL.summary('with_unresolved_barrier')),
      with_barrier_resolved_by_existing_support: band(BARRIER_CELL.summary('with_barrier_resolved_by_existing_support')),
      could_become_reachable: band(BARRIER_CELL.summary('could_become_reachable')),
    },
    caveats: BARRIER_REPORT_CAVEATS.filter((c) => !isSampleCaveat(c)),
  };
}

/** 档位的新副本（键正好是这几个，不与输入共用对象）。 */
function copyBand(b: CountBand): CountBand {
  if (b.kind === 'zero') return { kind: 'zero' };
  if (b.kind === 'fewer_than') return { kind: 'fewer_than', limit: b.limit };
  return { kind: 'range', low: b.low, high: b.high };
}

const sameBand = (a: CountBand, b: CountBand) => JSON.stringify(copyBand(a)) === JSON.stringify(copyBand(b));

/** 模板里格子位置的记号（只在本文件内部用：拼一份「格子 = 键」的模板，与真实的汇总逐位置对照）。 */
interface KeyMarker {
  readonly marker: typeof MARKER;
  readonly key: string;
}
const MARKER = Symbol('organizer-summary-cell');
const isMarker = (v: unknown): v is KeyMarker => isRecord(v) && (v as { marker?: unknown }).marker === MARKER;

/**
 * 与 template 逐位置对照，把 actual 里每个格子的档位按键收进 out。固定的文字、数字必须与模板完全相同，
 * 数组长度、对象的键也必须相同；同一个键出现两次时两处的档位必须相同。任何一处对不上返回 false。
 */
function collect(template: unknown, actual: unknown, out: Map<string, CountBand>): boolean {
  if (isMarker(template)) {
    if (!isCloudBand(actual)) return false;
    const prev = out.get(template.key);
    if (prev !== undefined && !sameBand(prev, actual)) return false;
    out.set(template.key, copyBand(actual));
    return true;
  }
  if (Array.isArray(template)) {
    return Array.isArray(actual) && actual.length === template.length && template.every((t, i) => collect(t, actual[i], out));
  }
  if (isRecord(template)) {
    if (!isRecord(actual) || keysOf(actual) !== keysOf(template)) return false;
    return Object.keys(template).every((k) => collect(template[k], actual[k], out));
  }
  return Object.is(template, actual);
}

/**
 * 导入名单的障碍汇总 → 云端汇总。返回 null：学生少于 10 名（small_list 也算）；evaluationDate 不是存在的 `YYYY-MM-DD`；
 * 名单大小超出 ORGANIZER_LIST_MAX 或对数不等于学生数 × 机会数；汇总的形状或固定文字与 lib/joint 现在生成的不一样
 * （例如不是 summarizeImportedBarriers 的输出）。不为 null 的结果一定通过 summaryProblem（最后再查一遍）。
 * 输出的 cells 按 ORGANIZER_SUMMARY_KEYS 的顺序，每个键一项。
 */
export function buildCloudSummary(summary: ProtectedBarrierSummary, evaluationDate: ISODate): OrganizerCloudSummary | null {
  if (!isRecord(summary)) return null;
  const list = { students: summary.student_count, opportunities: summary.opportunity_count, pairs: summary.pair_count };
  if (!isCloudList(list)) return null;
  if (list.students < ORGANIZER_SUMMARY_MIN_STUDENTS || summary.small_list !== false) return null;
  if (!isCalendarDate(evaluationDate)) return null;

  const template = assemble((key) => ({ marker: MARKER, key }) as unknown as CountBand, list);
  const bands = new Map<string, CountBand>();
  if (!collect(template, summary, bands)) return null;
  if (bands.size !== ORGANIZER_SUMMARY_KEYS.length || !ORGANIZER_SUMMARY_KEYS.every((k) => bands.has(k))) return null;

  const cloud: OrganizerCloudSummary = {
    schema_version: ORGANIZER_SUMMARY_SCHEMA_VERSION,
    kind: ORGANIZER_SUMMARY_KIND,
    evaluation_date: evaluationDate,
    band_width: BAND_WIDTH,
    list,
    cells: ORGANIZER_SUMMARY_KEYS.map((key) => ({ key, band: bands.get(key)! })),
  };
  return isOrganizerCloudSummary(cloud) ? cloud : null;
}

/**
 * 云端汇总 → 完整的导入名单障碍汇总（标签、说明、固定的行由 lib/joint 的常量重新生成），给现有的页面组件显示。
 * 输入不是合法的云端汇总（isOrganizerCloudSummary）时返回 null，不猜缺的格子。
 */
export function barrierSummaryFromCloud(cloud: OrganizerCloudSummary): ProtectedBarrierSummary | null {
  if (!isOrganizerCloudSummary(cloud)) return null;
  const bands = new Map(cloud.cells.map((c) => [c.key, c.band]));
  const list = { students: cloud.list.students, opportunities: cloud.list.opportunities, pairs: cloud.list.pairs };
  return assemble((key) => copyBand(bands.get(key)!), list);
}

/**
 * 自愿结果汇总的数据层（上线版 L6；界面由 B5 做）。
 *
 * 纯函数：不读写存储、不读系统时钟（需要日期时由调用方传 today）、不调用任何外部服务。
 *
 * 三件事：
 * 1. summarizeOutcomes —— 从 Journal 算出学生自己的分阶段汇总（只在本机显示）；
 * 2. anonymizeOutcomeSummary —— 学生明确同意后，生成一份匿名汇总（这就是将来提交到云端的形状，
 *    云端提交等 L2 后再接）；没同意返回 null；
 * 3. aggregateOutcomeSummaries —— 把许多匿名汇总合在一起给主办方看；少于 10 条记录得出的数字一律不返回。
 *
 * 底线：
 * - 只数 Journal 里**记录了**的事；没记、记的值不合法（未知）都不算进展，不猜。
 * - 每个数字分来源：simulated（示例学生 / 示例机会 / 主办方演示）、self_reported（学生自己在 Journal 里记的）、
 *   verified（经核实的真实结果）。现有数据模型没有任何核实证据，所以 verified 一律为 null（= 没有这类数据），
 *   不是 0 个，也不能拿 self_reported 顶替。
 * - 「正式申请」只表示学生记了提交，不代表录取，也不代表产品带来了影响；录取结果（decision）不进任何阶段。
 */
import { parseISODate } from '../eligibility/dates';
import { bandCount, type CountBand } from '../joint/bands';
import { sampleOrigin } from '../sample-origin';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import {
  OUTCOME_STAGES,
  type ConsentRecord,
  type ISODate,
  type Opportunity,
  type OpportunityCategory,
  type OutcomeStage,
  type StudentProfile,
} from '../types';

// ───────────────────────────── 类型 ─────────────────────────────

/** 一个数字的来源。verified 目前没有数据来源（见文件头）。 */
export type OutcomeSource = 'simulated' | 'self_reported' | 'verified';

/**
 * 每个阶段的计数依据（给 B5 做多语言文字用的键；英文默认说明见 OUTCOME_BASIS_TEXT）：
 * - feedback_discovered_new：Journal 条目的 outcome.discovered_new_opportunity === true；
 * - feedback_understood_eligibility：outcome.understood_eligibility === true；
 * - feedback_completed_materials：outcome.completed_materials === true；
 * - application_submitted：application === 'submitted'，或 application === 'withdrawn' 且 submitted_on 不为空
 *   （提交后又退出，提交这件事仍然发生过；用 reopened 撤销提交后 submitted_on 为空，不算）；
 * - participated_true：participated === true。
 */
export type OutcomeBasis =
  | 'feedback_discovered_new'
  | 'feedback_understood_eligibility'
  | 'feedback_completed_materials'
  | 'application_submitted'
  | 'participated_true';

export const OUTCOME_STAGE_BASIS: Readonly<Record<OutcomeStage, OutcomeBasis>> = {
  discovered_new: 'feedback_discovered_new',
  understood_eligibility: 'feedback_understood_eligibility',
  prepared_materials: 'feedback_completed_materials',
  applied: 'application_submitted',
  participated: 'participated_true',
};

/** 计数依据的英文默认说明（B5 可放进 messages/ 翻译）。 */
export const OUTCOME_BASIS_TEXT: Readonly<Record<OutcomeBasis, string>> = {
  feedback_discovered_new:
    'Counted only where you answered "yes" to "Did you find an opportunity you did not know about before?" in your Journal.',
  feedback_understood_eligibility:
    'Counted only where you answered "yes" to "Did you understand the eligibility rules?" in your Journal.',
  feedback_completed_materials:
    'Counted only where you answered "yes" to "Did you finish your application materials?" in your Journal.',
  application_submitted:
    'Counted where your Journal records that you submitted an application (including ones you later withdrew). Submitting is not the same as being admitted.',
  participated_true: 'Counted where your Journal records that you took part.',
};

/** 个人「我的结果」的说明文字：分开说 self-reported 与 simulated 的来源。 */
export const OUTCOME_PERSONAL_DISCLAIMER =
  'Self-reported counts come from what you recorded in your Journal. Simulated counts come from sample students, sample opportunities or organizer demos, not from anything that happened. Neither is a judgment by Opportunity Compass, and an application is not an admission.';

/** 主办方 / 汇总视图的说明文字（不用「你」）。 */
export const OUTCOME_AGGREGATE_DISCLAIMER =
  'Self-reported counts are what students chose to record and share; they are not verified. Simulated counts come from sample students, sample opportunities or organizer demos and are not real outcomes. Applications are not admissions, and none of these numbers shows the impact of Opportunity Compass. Numbers based on fewer than 10 records are hidden.';

/** 每个来源的计数。verified 为 null = 数据模型里没有核实过的真实结果（不是 0 个）。 */
export interface OutcomeSourceCounts {
  self_reported: number;
  simulated: number;
  verified: null;
}

/** 个人汇总里的一个阶段。 */
export interface OutcomeStageSummary extends OutcomeSourceCounts {
  stage: OutcomeStage;
  basis: OutcomeBasis;
  /** 达到该阶段的机会 id（只在本机个人视图用，匿名汇总不含）。按来源分开，升序。 */
  opportunity_ids: { self_reported: string[]; simulated: string[] };
}

/** 个人汇总（只在学生本机显示，含机会 id，不得上传或分享）。 */
export interface PersonalOutcomeSummary {
  /** 档案是否示例档案：是（或无法确定）时，所有数字都算 simulated。 */
  profile_is_sample: boolean;
  /** 参与计数的机会个数（同一机会的多个条目只算一个）。 */
  opportunities_considered: number;
  /** 按 OUTCOME_STAGES 顺序，五个阶段都在。 */
  stages: OutcomeStageSummary[];
  /**
   * 参与计数的机会按类别、按来源计数（一个机会只要达到任一阶段就算一次）。
   * 键是全部 OpportunityCategory，没有的为 0。
   */
  categories: Record<'self_reported' | 'simulated', Record<OpportunityCategory, number>>;
  /** 没参与计数的条目：opportunity_not_found = 传入的机会列表里找不到（无法判断是不是示例，不计入）；invalid_entry = 条目格式不对。 */
  excluded: { opportunity_not_found: number; invalid_entry: number };
}

export interface SummarizeOutcomesInput {
  profile: Pick<StudentProfile, 'id' | 'is_sample'>;
  /** Journal 条目（可以是整份 Journal：只用属于 profile.id 的条目）。 */
  entries: readonly unknown[];
  /**
   * 用来查机会类别和是否示例的机会列表。应当传学生能看到的全部机会（目录 + 往届 + 本机记录），
   * 找不到的机会不计入（excluded.opportunity_not_found）。
   */
  opportunities: readonly Opportunity[];
}

/** 匿名汇总的格式版本（字段有变化时加一）。 */
export const OUTCOME_SUMMARY_SCHEMA_VERSION = 1 as const;

/**
 * 匿名汇总：学生同意后生成，也是将来提交到云端的形状（预览和提交必须用同一个对象）。
 * 只有下面这几个键，刻意不含：姓名、学校、出生日、任何地点（包括州 / 国家）、备注、证据文字、
 * 档案 id、条目 id、机会 id、精确日期。
 * verified 不放进来：学生本机没有核实过的结果。
 */
export interface AnonymizedOutcomeSummary {
  schema_version: typeof OUTCOME_SUMMARY_SCHEMA_VERSION;
  /** 粗粒度时间：生成时的年月 `YYYY-MM`；today 不合法时为 null。 */
  period: string | null;
  stages: Record<OutcomeStage, { self_reported: number; simulated: number }>;
  categories: Record<'self_reported' | 'simulated', Record<OpportunityCategory, number>>;
}

/** 被压制的数字（来自少于最小组规模的记录）。 */
export interface SuppressedCount {
  suppressed: true;
}

export const SUPPRESSED: SuppressedCount = Object.freeze({ suppressed: true as const });

export type MaybeSuppressed = number | SuppressedCount;

/**
 * 主办方汇总里的一个数字：分档（lib/joint/bands 的 CountBand：0、fewer than 10、宽度 10 的一档）或被压制。
 * 不给确切值（2026-12-07 用户决定：确切的合计和记录数放在一起能推出个别学生报了什么）。
 */
export type BandedCount = CountBand | SuppressedCount;
export type { CountBand } from '../joint/bands';

export function isSuppressed(v: unknown): v is SuppressedCount {
  return typeof v === 'object' && v !== null && (v as { suppressed?: unknown }).suppressed === true;
}

/** 少于多少条记录不显示统计。调用方只能调大，不能调小。 */
export const OUTCOME_MIN_GROUP_SIZE = 10;

/**
 * 主办方汇总里，一条匿名记录在每个格子（某阶段 / 某类别 × 某来源）最多贡献多少。
 * 防止一条计数特别大的记录主导一个格子（从总和里认出这个人）。个人汇总和匿名记录本身不截断，
 * 只在合并时截断，所以汇总数字是「截断后的总和」，可能小于原始总和。
 */
export const OUTCOME_CELL_CAP = 5;

/** 主办方看到的汇总。 */
export interface OutcomeAggregate {
  /** 合法的匿名汇总条数，分档（宽度 10 的一档）；少于最小组规模时被压制。 */
  record_count: BandedCount;
  /** true = 记录太少，整份汇总不给数字。 */
  suppressed: boolean;
  min_group_size: number;
  /**
   * 合法记录的年月范围。只有每个出现的月份都有至少 min_group_size 条记录时才给出，
   * 否则（或整份被压制、没有月份）为 null，防止从边界月份认出个别记录。
   */
  period_from: string | null;
  period_to: string | null;
  /**
   * 各阶段按来源分开。每个数字：{ kind: 'zero' } = 没有记录达到；宽度 10 的一档 = 总和所在的档
   * （每条记录在每个格子最多计 OUTCOME_CELL_CAP）；SUPPRESSED = 贡献这个数字的记录（非 0 的记录）少于最小组规模、
   * 没有贡献的记录有 1 至 最小组规模 − 1 条（互补规则），或总记录太少。verified 一律为 null（没有核实数据）。
   */
  stages: Record<OutcomeStage, { self_reported: BandedCount; simulated: BandedCount; verified: null }>;
  categories: Record<'self_reported' | 'simulated', Record<OpportunityCategory, BandedCount>>;
  /** 格式不对、被跳过的输入条数，分档；总记录太少时也被压制。 */
  rejected: BandedCount;
}

// ───────────────────────────── 1. 个人汇总 ─────────────────────────────

const SOURCES = ['self_reported', 'simulated'] as const;
type CountedSource = (typeof SOURCES)[number];

function emptyCategoryCounts(): Record<OpportunityCategory, number> {
  const out = {} as Record<OpportunityCategory, number>;
  for (const c of OPPORTUNITY_CATEGORIES) out[c] = 0;
  return out;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 这个条目在该阶段是否有「达到」的记录。只认确切的值；其他（缺、null、不合法）一律不算。 */
export function entryReachedStage(entry: unknown, stage: OutcomeStage): boolean {
  if (!isRecord(entry)) return false;
  const fb = isRecord(entry.outcome) ? entry.outcome : null;
  switch (stage) {
    case 'discovered_new':
      return fb?.discovered_new_opportunity === true;
    case 'understood_eligibility':
      return fb?.understood_eligibility === true;
    case 'prepared_materials':
      return fb?.completed_materials === true;
    case 'applied':
      if (entry.application === 'submitted') return true;
      return entry.application === 'withdrawn' && typeof entry.submitted_on === 'string' && entry.submitted_on !== '';
    case 'participated':
      return entry.participated === true;
  }
}

/** 一个机会算哪个来源：示例档案（或无法确定）、示例机会、主办方演示 / Connect 本地记录 → simulated。 */
function sourceFor(profileIsSample: boolean, opp: Opportunity): CountedSource {
  if (profileIsSample) return 'simulated';
  if (opp.is_sample === true) return 'simulated';
  if (sampleOrigin(opp) !== 'catalog') return 'simulated';
  return 'self_reported';
}

/**
 * 从 Journal 算出个人分阶段汇总。同一机会在每个阶段最多算一次（重复条目、重复事件都不会多算）。
 * 档案的 is_sample 不是确切的 false 时按示例处理（宁可标模拟，也不把示例当成真实自述）。
 */
export function summarizeOutcomes(input: SummarizeOutcomesInput): PersonalOutcomeSummary {
  const profileIsSample = input.profile?.is_sample !== false;
  const profileId = input.profile?.id;
  const byId = new Map<string, Opportunity>();
  for (const o of input.opportunities ?? []) if (o && typeof o.id === 'string') byId.set(o.id, o);

  const excluded = { opportunity_not_found: 0, invalid_entry: 0 };
  // opportunity_id → 该机会的所有条目
  const grouped = new Map<string, unknown[]>();
  for (const e of input.entries ?? []) {
    if (!isRecord(e) || typeof e.opportunity_id !== 'string' || e.opportunity_id === '' || typeof e.profile_id !== 'string') {
      excluded.invalid_entry += 1;
      continue;
    }
    if (e.profile_id !== profileId) continue; // 别的档案的条目，不属于这份汇总
    if (!byId.has(e.opportunity_id)) {
      excluded.opportunity_not_found += 1;
      continue;
    }
    const list = grouped.get(e.opportunity_id) ?? [];
    list.push(e);
    grouped.set(e.opportunity_id, list);
  }

  const ids = [...grouped.keys()].sort();
  const stages: OutcomeStageSummary[] = OUTCOME_STAGES.map((stage) => {
    const opportunity_ids = { self_reported: [] as string[], simulated: [] as string[] };
    for (const id of ids) {
      if (!grouped.get(id)!.some((e) => entryReachedStage(e, stage))) continue;
      opportunity_ids[sourceFor(profileIsSample, byId.get(id)!)].push(id);
    }
    return {
      stage,
      basis: OUTCOME_STAGE_BASIS[stage],
      self_reported: opportunity_ids.self_reported.length,
      simulated: opportunity_ids.simulated.length,
      verified: null,
      opportunity_ids,
    };
  });

  const categories = { self_reported: emptyCategoryCounts(), simulated: emptyCategoryCounts() };
  for (const id of ids) {
    const reachedAny = stages.some((s) => s.opportunity_ids.self_reported.includes(id) || s.opportunity_ids.simulated.includes(id));
    if (!reachedAny) continue;
    const opp = byId.get(id)!;
    const cat: OpportunityCategory = (OPPORTUNITY_CATEGORIES as readonly string[]).includes(opp.category) ? opp.category : 'other';
    categories[sourceFor(profileIsSample, opp)][cat] += 1;
  }

  return { profile_is_sample: profileIsSample, opportunities_considered: ids.length, stages, categories, excluded };
}

// ───────────────────────────── 2. 匿名汇总 ─────────────────────────────

function monthOf(today: unknown): string | null {
  if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const d = parseISODate(today);
  if (!d) return null;
  return `${String(d.y).padStart(4, '0')}-${String(d.m).padStart(2, '0')}`;
}

/**
 * 学生当前是否同意匿名分享结果：有一条 share_outcomes 记录且没撤回。
 * 传了 version 时只认该版本。给 B5 / 账号页判断开关状态用；anonymizeOutcomeSummary 本身只看 consent 参数。
 */
export function hasShareOutcomesConsent(consents: readonly ConsentRecord[] | null | undefined, version?: string): boolean {
  return (consents ?? []).some(
    (c) =>
      isRecord(c) &&
      c.document === 'share_outcomes' &&
      c.withdrawn_on === null &&
      (version === undefined || c.version === version),
  );
}

/**
 * 生成匿名汇总。只有 options.consent === true（学生在界面上明确打开了「愿意匿名分享」）才生成，否则返回 null。
 * 输出只有 schema_version、period、stages、categories 四个键（见 AnonymizedOutcomeSummary）；
 * 从个人汇总里只取计数，机会 id、档案信息一概不带。
 */
export function anonymizeOutcomeSummary(
  summary: PersonalOutcomeSummary,
  options: { consent: boolean; today: ISODate },
): AnonymizedOutcomeSummary | null {
  if (options?.consent !== true) return null;
  const stages = {} as AnonymizedOutcomeSummary['stages'];
  for (const stage of OUTCOME_STAGES) {
    const s = summary.stages.find((x) => x.stage === stage);
    stages[stage] = { self_reported: s ? s.self_reported : 0, simulated: s ? s.simulated : 0 };
  }
  const categories = { self_reported: emptyCategoryCounts(), simulated: emptyCategoryCounts() };
  for (const src of SOURCES) {
    for (const c of OPPORTUNITY_CATEGORIES) {
      const n = summary.categories?.[src]?.[c];
      categories[src][c] = typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
  }
  return {
    schema_version: OUTCOME_SUMMARY_SCHEMA_VERSION,
    period: monthOf(options.today),
    stages,
    categories,
  };
}

/** 检查一份（例如从云端取回的）匿名汇总格式是否合法：键集合完全一致、计数是非负整数。 */
export function isAnonymizedOutcomeSummary(v: unknown): v is AnonymizedOutcomeSummary {
  if (!isRecord(v)) return false;
  const keys = Object.keys(v).sort().join(',');
  if (keys !== 'categories,period,schema_version,stages') return false;
  if (v.schema_version !== OUTCOME_SUMMARY_SCHEMA_VERSION) return false;
  if (v.period !== null && (typeof v.period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v.period))) return false;
  const count = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  if (!isRecord(v.stages) || Object.keys(v.stages).length !== OUTCOME_STAGES.length) return false;
  for (const stage of OUTCOME_STAGES) {
    const s = v.stages[stage];
    if (!isRecord(s) || Object.keys(s).length !== 2 || !count(s.self_reported) || !count(s.simulated)) return false;
  }
  if (!isRecord(v.categories) || Object.keys(v.categories).length !== 2) return false;
  for (const src of SOURCES) {
    const c = v.categories[src];
    if (!isRecord(c) || Object.keys(c).length !== OPPORTUNITY_CATEGORIES.length) return false;
    for (const cat of OPPORTUNITY_CATEGORIES) if (!count(c[cat])) return false;
  }
  return true;
}

// ───────────────────────────── 3. 主办方汇总 ─────────────────────────────

/**
 * 合并许多匿名汇总。规则：
 * - 合法记录少于 minGroupSize（默认 10）条：suppressed = true，所有数字（包括 record_count、rejected）都是 SUPPRESSED；
 * - minGroupSize 只能比 OUTCOME_MIN_GROUP_SIZE 大，传更小的值（包括 1、0、NaN）按 10 处理；
 * - 否则每个数字单独看：没有记录贡献 → { kind: 'zero' }；贡献（该数字非 0）的记录少于 minGroupSize → SUPPRESSED；
 *   没有贡献的记录（记录数 − 贡献者）有 1 至 minGroupSize − 1 条 → SUPPRESSED（互补规则：否则「有几个人报了 0」
 *   能从记录数和贡献者推出来）；否则给出每条记录截断到 OUTCOME_CELL_CAP 之后的总和所在的档（bandCount，宽度 10）；
 * - record_count、rejected 也只给档位（bandCount），不给确切值；
 * - 年月范围只在每个出现的月份都有至少 minGroupSize 条记录时给出；
 * - simulated 与 self_reported 永远分开；verified 一律 null。
 * 同一学生多次提交无法在这里去重（匿名汇总没有 id），由云端按账号只保留最新一份（L2 之后）。
 */
export function aggregateOutcomeSummaries(
  summaries: readonly unknown[],
  options?: { minGroupSize?: number },
): OutcomeAggregate {
  const asked = Math.floor(Number(options?.minGroupSize));
  const min = Number.isFinite(asked) ? Math.max(OUTCOME_MIN_GROUP_SIZE, asked) : OUTCOME_MIN_GROUP_SIZE;
  const valid: AnonymizedOutcomeSummary[] = [];
  let rejected = 0;
  for (const s of summaries ?? []) {
    if (isAnonymizedOutcomeSummary(s)) valid.push(s);
    else rejected += 1;
  }
  const tooFew = valid.length < min;

  const cell = (values: number[]): BandedCount => {
    if (tooFew) return SUPPRESSED;
    const contributors = values.filter((n) => n > 0).length;
    if (contributors === 0) return bandCount(0);
    if (contributors < min) return SUPPRESSED;
    const nonContributors = values.length - contributors;
    if (nonContributors >= 1 && nonContributors < min) return SUPPRESSED;
    return bandCount(values.reduce((a, b) => a + Math.min(b, OUTCOME_CELL_CAP), 0));
  };

  const stages = {} as OutcomeAggregate['stages'];
  for (const stage of OUTCOME_STAGES) {
    stages[stage] = {
      self_reported: cell(valid.map((v) => v.stages[stage].self_reported)),
      simulated: cell(valid.map((v) => v.stages[stage].simulated)),
      verified: null,
    };
  }
  const categories = { self_reported: {}, simulated: {} } as OutcomeAggregate['categories'];
  for (const src of SOURCES) {
    for (const cat of OPPORTUNITY_CATEGORIES) categories[src][cat] = cell(valid.map((v) => v.categories[src][cat]));
  }

  const perMonth = new Map<string, number>();
  for (const v of valid) if (v.period !== null) perMonth.set(v.period, (perMonth.get(v.period) ?? 0) + 1);
  const months = [...perMonth.keys()].sort();
  const showPeriod = !tooFew && months.length > 0 && months.every((m) => perMonth.get(m)! >= min);
  return {
    record_count: tooFew ? SUPPRESSED : bandCount(valid.length),
    suppressed: tooFew,
    min_group_size: min,
    period_from: showPeriod ? months[0] : null,
    period_to: showPeriod ? months[months.length - 1] : null,
    stages,
    categories,
    rejected: tooFew ? SUPPRESSED : bandCount(rejected),
  };
}

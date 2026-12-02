/**
 * 主办方在导入名单的 What-if 里自己填的支持措施（C2，纯函数）：借设备、交通补助、费用减免、时间支持、
 * 替代参与方式（如线上名额、卫星会场）。每项写名额与成本。
 *
 * validateOrganizerMeasures(measures, opportunityIds) → 合格时给出 Intervention[]，不合格时给出全部问题
 * （代码 + 参数，不含英文句子；句子由界面层拼，做法同 ./messages）。规则：
 * - **不替主办方编数字**：名额（quantity）与每人成本（unit_cost_usd）必填，没填是问题，不当作 0；
 *   名额写 'unlimited' 才是不限（如线上名额）。固定成本（fixed_cost_usd）可选：不填 = 没有固定成本（契约缺省 0）。
 * - 各类型要的数字（可达性分析只通过合成的 grant 读这些字段，见 lib/reachability）：
 *   device → device 必填（借出的设备；只化解「缺这台设备」的障碍）；
 *   fee_waiver → amount_usd 必填：每人可抵的金额（> 0），或 'fee_only'（只免报名费，存成 amount_usd = null，
 *   引擎按机会的报名费抵一次、不抵准备费）；
 *   time_support → hours_per_week 必填（每人每周增加的小时，> 0）；
 *   transport_subsidy → amount_usd 可选（只用于展示：引擎只看有没有已批准的交通补助，不比较金额）；
 *   alternative_access → 不需要额外数字（有就化解交通障碍）。
 *   不属于该类型的字段给了值 → field_not_applicable（防止页面传错、被引擎悄悄忽略）。
 * - opportunity_ids：缺省 / null = 对场景里全部机会有效；给出时不能为空、不能重复、必须是场景里的机会。
 * - label：可选，主办方自己的文字（原样保留，最多 MEASURE_LABEL_MAX_CHARS 个字符）；不填时标题就是 id。
 *   这里不拼任何英文标题；页面按 type 自己起名（或把 label 显示出来）。
 * - 生成的措施：id = `org-1`、`org-2`…（按输入顺序，稳定）；resolves = [SUPPORT_RESOLVES[type]]；status = 'approved'；
 *   capacity = 名额（'unlimited' → null）、capacity_scope = 'total'；不写 requires / mutually_exclusive_with。
 *
 * 纯函数、确定性：不读时钟、无随机、无 IO；不修改输入。
 */
import { SUPPORT_RESOLVES, type DeviceType, type Intervention, type SupportType } from '../types';
import { DEVICE_TYPES } from '../validation';

/** 措施 id 前缀：`org-1`、`org-2`…。 */
export const MEASURE_ID_PREFIX = 'org-';
/** 最多几项措施：求解器对超过 30 项已批准措施直接按达到搜索上限处理（lib/joint/solve.ts 文件头）。 */
export const MAX_MEASURES = 30;
export const MEASURE_LABEL_MAX_CHARS = 60;
/** 名额上限（防手误）。 */
export const MEASURE_QUANTITY_MAX = 100_000;
/** 金额上限（成本、额度、预算共用，美元；防手误）。 */
export const MONEY_MAX_USD = 10_000_000;
export const MEASURE_HOURS_MAX = 168;

export const SUPPORT_TYPES: readonly SupportType[] = ['device', 'transport_subsidy', 'fee_waiver', 'time_support', 'alternative_access'];

/** 页面传进来的一项措施。null / 缺省 = 没填。 */
export interface OrganizerMeasureInput {
  type: SupportType | null;
  /** 名额（不同学生人数，非负整数），或 'unlimited'（不限）；null = 没填（问题，不当作不限）。 */
  quantity: number | 'unlimited' | null;
  /** 每服务一名学生的成本（美元，≥ 0）；null = 没填（问题，不当作 0）。 */
  unit_cost_usd: number | null;
  /** 可选：启用这项措施的固定成本（美元，≥ 0）；不填 = 没有固定成本。 */
  fixed_cost_usd?: number | null;
  /** fee_waiver 必填（> 0 的金额或 'fee_only'）；transport_subsidy 可选（≥ 0，只用于展示）；其他类型不得填。 */
  amount_usd?: number | 'fee_only' | null;
  /** time_support 必填（> 0）；其他类型不得填。 */
  hours_per_week?: number | null;
  /** device 必填；其他类型不得填。 */
  device?: DeviceType | null;
  /** 只对这些机会有效；缺省 / null = 全部机会。 */
  opportunity_ids?: readonly string[] | null;
  /** 可选：名称（主办方自己的文字，原样保留）。 */
  label?: string | null;
}

type NoParams = Record<string, never>;

export interface MeasureProblemParams {
  type_missing: NoParams;
  type_invalid: NoParams;
  quantity_missing: NoParams;
  quantity_invalid: { max: number };
  unit_cost_missing: NoParams;
  unit_cost_invalid: { max: number };
  fixed_cost_invalid: { max: number };
  amount_missing: NoParams;
  amount_invalid: { max: number };
  hours_missing: NoParams;
  hours_invalid: { max: number };
  device_missing: NoParams;
  device_invalid: NoParams;
  field_not_applicable: { field: 'amount_usd' | 'hours_per_week' | 'device' };
  opportunity_ids_empty: NoParams;
  opportunity_unknown: { opportunity_id: string };
  opportunity_duplicate: { opportunity_id: string };
  label_too_long: { max_chars: number };
}

export type MeasureProblemCode = keyof MeasureProblemParams;

const MEASURE_PROBLEM_CODE_SET: Record<MeasureProblemCode, true> = {
  type_missing: true,
  type_invalid: true,
  quantity_missing: true,
  quantity_invalid: true,
  unit_cost_missing: true,
  unit_cost_invalid: true,
  fixed_cost_invalid: true,
  amount_missing: true,
  amount_invalid: true,
  hours_missing: true,
  hours_invalid: true,
  device_missing: true,
  device_invalid: true,
  field_not_applicable: true,
  opportunity_ids_empty: true,
  opportunity_unknown: true,
  opportunity_duplicate: true,
  label_too_long: true,
};

/** 全部代码（界面层的测试用它检查每个代码都有文字）。 */
export const MEASURE_PROBLEM_CODES = Object.keys(MEASURE_PROBLEM_CODE_SET) as MeasureProblemCode[];

/** 一条问题：index = 第几项措施（0 起），field = 哪一项。 */
export type MeasureProblem = {
  [C in MeasureProblemCode]: { index: number; field: keyof OrganizerMeasureInput; code: C; params: MeasureProblemParams[C] };
}[MeasureProblemCode];

export type MeasuresResult = { status: 'ok'; interventions: Intervention[] } | { status: 'invalid'; problems: MeasureProblem[] };

/** 第 k 项（0 起）措施的 id。 */
export function measureId(k: number): string {
  return `${MEASURE_ID_PREFIX}${k + 1}`;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inRange = (v: unknown, min: number, max: number, minExclusive = false): v is number =>
  isFiniteNumber(v) && (minExclusive ? v > min : v >= min) && v <= max;

/**
 * 校验全部措施（不检查条数上限，那是 ./scenario 的事）。opportunityIds = 场景里的机会 id。
 * 不合格时列出全部问题（按措施顺序、再按字段顺序）。
 */
export function validateOrganizerMeasures(measures: readonly OrganizerMeasureInput[], opportunityIds: readonly string[]): MeasuresResult {
  const problems: MeasureProblem[] = [];
  const interventions: Intervention[] = [];
  const knownOpps = new Set(opportunityIds);

  measures.forEach((m, index) => {
    const add = <C extends MeasureProblemCode>(field: keyof OrganizerMeasureInput, code: C, params: MeasureProblemParams[C]) =>
      problems.push({ index, field, code, params } as MeasureProblem);
    const before = problems.length;

    const type = m.type;
    if (type == null) add('type', 'type_missing', {});
    else if (!SUPPORT_TYPES.includes(type)) add('type', 'type_invalid', {});
    const validType = type != null && SUPPORT_TYPES.includes(type) ? type : null;

    // 名额与成本：必填，不当作 0 / 不限。
    if (m.quantity == null) add('quantity', 'quantity_missing', {});
    else if (m.quantity !== 'unlimited' && !(Number.isInteger(m.quantity) && inRange(m.quantity, 0, MEASURE_QUANTITY_MAX))) {
      add('quantity', 'quantity_invalid', { max: MEASURE_QUANTITY_MAX });
    }
    if (m.unit_cost_usd == null) add('unit_cost_usd', 'unit_cost_missing', {});
    else if (!inRange(m.unit_cost_usd, 0, MONEY_MAX_USD)) add('unit_cost_usd', 'unit_cost_invalid', { max: MONEY_MAX_USD });
    if (m.fixed_cost_usd != null && !inRange(m.fixed_cost_usd, 0, MONEY_MAX_USD)) {
      add('fixed_cost_usd', 'fixed_cost_invalid', { max: MONEY_MAX_USD });
    }

    // 各类型要的数字。
    const amount = m.amount_usd;
    const hours = m.hours_per_week;
    const device = m.device;
    if (validType === 'fee_waiver') {
      if (amount == null) add('amount_usd', 'amount_missing', {});
      else if (amount !== 'fee_only' && !inRange(amount, 0, MONEY_MAX_USD, true)) add('amount_usd', 'amount_invalid', { max: MONEY_MAX_USD });
    } else if (validType === 'transport_subsidy') {
      if (amount != null && !inRange(amount, 0, MONEY_MAX_USD)) add('amount_usd', 'amount_invalid', { max: MONEY_MAX_USD });
    } else if (validType !== null && amount != null) {
      add('amount_usd', 'field_not_applicable', { field: 'amount_usd' });
    }
    if (validType === 'time_support') {
      if (hours == null) add('hours_per_week', 'hours_missing', {});
      else if (!inRange(hours, 0, MEASURE_HOURS_MAX, true)) add('hours_per_week', 'hours_invalid', { max: MEASURE_HOURS_MAX });
    } else if (validType !== null && hours != null) {
      add('hours_per_week', 'field_not_applicable', { field: 'hours_per_week' });
    }
    if (validType === 'device') {
      if (device == null) add('device', 'device_missing', {});
      else if (!(DEVICE_TYPES as readonly string[]).includes(device)) add('device', 'device_invalid', {});
    } else if (validType !== null && device != null) {
      add('device', 'field_not_applicable', { field: 'device' });
    }

    // 适用的机会。
    const ids = m.opportunity_ids;
    if (ids != null) {
      if (!Array.isArray(ids) || ids.length === 0) add('opportunity_ids', 'opportunity_ids_empty', {});
      else {
        const seen = new Set<string>();
        for (const id of ids) {
          if (seen.has(id)) add('opportunity_ids', 'opportunity_duplicate', { opportunity_id: String(id) });
          else if (!knownOpps.has(id)) add('opportunity_ids', 'opportunity_unknown', { opportunity_id: String(id) });
          seen.add(id);
        }
      }
    }

    // 名称：原样保留，空白 = 没填。
    const label = typeof m.label === 'string' && m.label.trim() !== '' ? m.label : null;
    if (label !== null && Array.from(label).length > MEASURE_LABEL_MAX_CHARS) add('label', 'label_too_long', { max_chars: MEASURE_LABEL_MAX_CHARS });

    if (problems.length > before || validType === null) return;
    const id = measureId(index);
    const iv: Intervention = {
      id,
      title: label ?? id,
      type: validType,
      resolves: [SUPPORT_RESOLVES[validType]],
      unit_cost_usd: m.unit_cost_usd as number,
      capacity: m.quantity === 'unlimited' ? null : (m.quantity as number),
      capacity_scope: 'total',
      status: 'approved',
    };
    if (m.fixed_cost_usd != null) iv.fixed_cost_usd = m.fixed_cost_usd;
    if (validType === 'device') iv.device = device as DeviceType;
    if (validType === 'time_support') iv.hours_per_week = hours as number;
    if (validType === 'fee_waiver') iv.amount_usd = amount === 'fee_only' ? null : (amount as number);
    if (validType === 'transport_subsidy' && typeof amount === 'number') iv.amount_usd = amount;
    if (ids != null) iv.opportunity_ids = [...ids];
    interventions.push(iv);
  });

  return problems.length > 0 ? { status: 'invalid', problems } : { status: 'ok', interventions };
}

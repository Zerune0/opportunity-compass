/**
 * 主办方填的措施：代码 + 参数的问题（不替主办方编数字），合格时的 Intervention[]（org-1…、resolves、approved）。
 */
import { describe, expect, it } from 'vitest';
import { MEASURE_PROBLEM_CODES, validateOrganizerMeasures, type OrganizerMeasureInput } from './measures';

const OPPS = ['org-program-1', 'nasa-sees-2027'];
const base: OrganizerMeasureInput = { type: 'alternative_access', quantity: 'unlimited', unit_cost_usd: 0 };

const problemsOf = (m: Partial<OrganizerMeasureInput>) => {
  const r = validateOrganizerMeasures([{ ...base, ...m }], OPPS);
  return r.status === 'ok' ? [] : r.problems.map((p) => [p.field, p.code, p.params]);
};

describe('validateOrganizerMeasures：合格', () => {
  it('五种类型各自变成一项已批准的措施（id 按顺序、resolves 来自 SUPPORT_RESOLVES、名额 → capacity）', () => {
    const r = validateOrganizerMeasures(
      [
        { type: 'device', device: 'laptop', quantity: 5, unit_cost_usd: 20, fixed_cost_usd: 100 },
        { type: 'transport_subsidy', quantity: 'unlimited', unit_cost_usd: 25, amount_usd: 25 },
        { type: 'fee_waiver', quantity: 10, unit_cost_usd: 40, amount_usd: 'fee_only', opportunity_ids: ['org-program-1'] },
        { type: 'time_support', quantity: 3, unit_cost_usd: 60, hours_per_week: 2, label: 'Paid prep hours' },
        { type: 'alternative_access', quantity: 0, unit_cost_usd: 0 },
      ],
      OPPS,
    );
    expect(r).toEqual({
      status: 'ok',
      interventions: [
        { id: 'org-1', title: 'org-1', type: 'device', resolves: ['device'], unit_cost_usd: 20, fixed_cost_usd: 100, capacity: 5, capacity_scope: 'total', status: 'approved', device: 'laptop' },
        { id: 'org-2', title: 'org-2', type: 'transport_subsidy', resolves: ['transport'], unit_cost_usd: 25, capacity: null, capacity_scope: 'total', status: 'approved', amount_usd: 25 },
        {
          id: 'org-3',
          title: 'org-3',
          type: 'fee_waiver',
          resolves: ['cost'],
          unit_cost_usd: 40,
          capacity: 10,
          capacity_scope: 'total',
          status: 'approved',
          amount_usd: null,
          opportunity_ids: ['org-program-1'],
        },
        { id: 'org-4', title: 'Paid prep hours', type: 'time_support', resolves: ['time'], unit_cost_usd: 60, capacity: 3, capacity_scope: 'total', status: 'approved', hours_per_week: 2 },
        { id: 'org-5', title: 'org-5', type: 'alternative_access', resolves: ['transport'], unit_cost_usd: 0, capacity: 0, capacity_scope: 'total', status: 'approved' },
      ],
    });
  });

  it('交通补助的金额可以不填（引擎只看有没有补助）；固定成本不填 = 没有固定成本（不写字段）', () => {
    const r = validateOrganizerMeasures([{ type: 'transport_subsidy', quantity: 4, unit_cost_usd: 10 }], OPPS);
    expect(r.status === 'ok' && r.interventions[0]).toEqual({
      id: 'org-1',
      title: 'org-1',
      type: 'transport_subsidy',
      resolves: ['transport'],
      unit_cost_usd: 10,
      capacity: 4,
      capacity_scope: 'total',
      status: 'approved',
    });
  });

  it('不修改输入，也不和输入共用数组', () => {
    const input: OrganizerMeasureInput[] = [{ ...base, opportunity_ids: ['nasa-sees-2027'] }];
    const before = JSON.stringify(input);
    const r = validateOrganizerMeasures(input, OPPS);
    if (r.status === 'ok') r.interventions[0].opportunity_ids!.push('x');
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('validateOrganizerMeasures：问题（缺的数字是问题，不当作 0 或不限）', () => {
  it('类型、名额、每人成本没填', () => {
    expect(problemsOf({ type: null })).toEqual([['type', 'type_missing', {}]]);
    expect(problemsOf({ type: 'grant' as never })).toEqual([['type', 'type_invalid', {}]]);
    expect(problemsOf({ quantity: null })).toEqual([['quantity', 'quantity_missing', {}]]);
    expect(problemsOf({ unit_cost_usd: null })).toEqual([['unit_cost_usd', 'unit_cost_missing', {}]]);
  });

  it('名额必须是 0–100000 的整数或 unlimited；金额非负、有上限', () => {
    for (const q of [-1, 2.5, 100001, Number.NaN]) expect(problemsOf({ quantity: q }), String(q)).toEqual([['quantity', 'quantity_invalid', { max: 100000 }]]);
    expect(problemsOf({ unit_cost_usd: -5 })).toEqual([['unit_cost_usd', 'unit_cost_invalid', { max: 10000000 }]]);
    expect(problemsOf({ fixed_cost_usd: Number.POSITIVE_INFINITY })).toEqual([['fixed_cost_usd', 'fixed_cost_invalid', { max: 10000000 }]]);
  });

  it('各类型要的数字：device 要设备、fee_waiver 要金额或 fee_only、time_support 要小时', () => {
    expect(problemsOf({ type: 'device' })).toEqual([['device', 'device_missing', {}]]);
    expect(problemsOf({ type: 'device', device: 'jetpack' as never })).toEqual([['device', 'device_invalid', {}]]);
    expect(problemsOf({ type: 'fee_waiver' })).toEqual([['amount_usd', 'amount_missing', {}]]);
    expect(problemsOf({ type: 'fee_waiver', amount_usd: 0 })).toEqual([['amount_usd', 'amount_invalid', { max: 10000000 }]]);
    expect(problemsOf({ type: 'time_support' })).toEqual([['hours_per_week', 'hours_missing', {}]]);
    expect(problemsOf({ type: 'time_support', hours_per_week: 0 })).toEqual([['hours_per_week', 'hours_invalid', { max: 168 }]]);
    expect(problemsOf({ type: 'transport_subsidy', amount_usd: 'fee_only' })).toEqual([['amount_usd', 'amount_invalid', { max: 10000000 }]]);
  });

  it('不属于该类型的字段给了值 → field_not_applicable', () => {
    expect(problemsOf({ type: 'device', device: 'laptop', amount_usd: 5, hours_per_week: 1 })).toEqual([
      ['amount_usd', 'field_not_applicable', { field: 'amount_usd' }],
      ['hours_per_week', 'field_not_applicable', { field: 'hours_per_week' }],
    ]);
    expect(problemsOf({ device: 'laptop' })).toEqual([['device', 'field_not_applicable', { field: 'device' }]]);
  });

  it('适用的机会：不能为空、不能重复、必须在场景里', () => {
    expect(problemsOf({ opportunity_ids: [] })).toEqual([['opportunity_ids', 'opportunity_ids_empty', {}]]);
    expect(problemsOf({ opportunity_ids: ['nasa-sees-2027', 'nasa-sees-2027', 'other'] })).toEqual([
      ['opportunity_ids', 'opportunity_duplicate', { opportunity_id: 'nasa-sees-2027' }],
      ['opportunity_ids', 'opportunity_unknown', { opportunity_id: 'other' }],
    ]);
  });

  it('名称最多 60 个字符；空白 = 没填', () => {
    expect(problemsOf({ label: 'x'.repeat(61) })).toEqual([['label', 'label_too_long', { max_chars: 60 }]]);
    const r = validateOrganizerMeasures([{ ...base, label: '   ' }], OPPS);
    expect(r.status === 'ok' && r.interventions[0].title).toBe('org-1');
  });

  it('问题带措施下标；一项不合格时整份不合格；代码清单不重复', () => {
    const r = validateOrganizerMeasures([base, { ...base, quantity: null }], OPPS);
    expect(r).toEqual({ status: 'invalid', problems: [{ index: 1, field: 'quantity', code: 'quantity_missing', params: {} }] });
    expect(new Set(MEASURE_PROBLEM_CODES).size).toBe(MEASURE_PROBLEM_CODES.length);
  });
});

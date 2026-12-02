/**
 * 导入名单上的两份报告（C2）的纯函数：
 * - 第 1 步的草稿 → lib 的输入（programInput / measureInput / numberOrNull）：空 = 没填（null），不替主办方编数字；
 * - resolveSettings：合格时给出 origin 'imported' 的场景，不合格时只有 lib 的问题（自己的项目没填完时不重复报）；
 * - 每个 lib 问题代码（自己的项目、措施、场景）都有文字（键 import.problem.<种类>.<代码>），并显示在对应的控件旁边；
 * - 计数 → 档位的文字（0、fewer than 10、10–19），金额 → 确切或范围，净值 → 比较；
 * - 内存里的设置 store、数据来源（?source=）、保存的名单状态；
 * - 目录里每个新的键都在 meta 里、有参数的都由呈现层产生（另见 ../import/messages.test.ts 与 ../import/present.test.ts）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { bandCount } from '@/lib/joint/bands';
import { PROGRAM_PROBLEM_CODES, organizerProgramId } from '@/lib/joint/organizer-program';
import { MEASURE_PROBLEM_CODES, SCENARIO_PROBLEM_CODES } from '@/lib/organizer-import';
import { scenarioOrigin, type Opportunity } from '@/lib/types';
import { IMPORT_MESSAGES } from '../import/messages.en';
import { formatImportMessage } from '../import/text';
import { blankCountsOfRows } from '../import/present';
import { IMPORTED_NOTE_CODES } from '@/lib/joint/whatif-imported';
import {
  listProblemLines,
  measureNames,
  measureProblemLine,
  needsReimport,
  noteLine,
  problemsByField,
  programProblemLine,
  scenarioProblemField,
  scenarioProblemLine,
  settingsProblems,
  bandText,
  netText,
  protectedRuleLine,
  usdRangeText,
  usd,
  signed,
  num,
} from './present';
import { nextSavedState } from './saved-list';
import {
  EMPTY_SETTINGS,
  PROGRAM_ID,
  emptyMeasure,
  measureInput,
  numberOrNull,
  programInput,
  readSettings,
  resetSettings,
  resolveSettings,
  subscribeSettings,
  updateSettings,
  withMeasure,
  withNewMeasure,
  withPicked,
  withoutMeasure,
} from './settings';
import { importedHref, sourceFromParam } from './source';
import { lacksFeeOrHours, notShownFieldProblems, fieldDomId } from './settings-form';
import {
  EVAL_DATE,
  MEASURE_PROBLEM_FIXTURES,
  NOTE_FIXTURES,
  PROGRAM_PROBLEM_FIXTURES,
  SCENARIO_PROBLEM_FIXTURES,
  fullSettings,
  measureProblemOf,
  noteOf,
  programProblemOf,
  recordOf,
  scenarioProblemOf,
} from './test-lines';

afterEach(() => resetSettings());

const render = (line: { key: keyof typeof IMPORT_MESSAGES; values: Record<string, string | number> }) => formatImportMessage(line.key, line.values);
const IMPORTED_MESSAGES_HAS = (key: string) => Object.prototype.hasOwnProperty.call(IMPORT_MESSAGES, key);

// ───────────────────────────── 草稿 → lib 的输入 ─────────────────────────────

describe('草稿 → lib 的输入', () => {
  it('numberOrNull：空（含只有空白）= null；0 是值；写的不是数字时 NaN（由 lib 报不合格）', () => {
    expect(numberOrNull('')).toBeNull();
    expect(numberOrNull('   ')).toBeNull();
    expect(numberOrNull('0')).toBe(0);
    expect(numberOrNull(' 12.5 ')).toBe(12.5);
    expect(numberOrNull('abc')).toBeNaN();
  });

  it('空的项目表单：每一项都是 null（没填），不补默认值', () => {
    expect(programInput(EMPTY_SETTINGS.program)).toEqual({
      title: null,
      format: null,
      fee_usd: null,
      hours_per_week: null,
      requires_paid_travel: null,
      city: null,
      state: null,
      required_devices: null,
      grade_min: null,
      grade_max: null,
    });
  });

  it('线下项目：差旅、地点、设备按表单；线上项目不问差旅与地点（null），哪怕草稿里还留着', () => {
    const draft = fullSettings().program;
    expect(programInput(draft)).toEqual({
      title: 'Saturday robotics lab',
      format: 'in_person',
      fee_usd: 40,
      hours_per_week: 4,
      requires_paid_travel: false,
      city: 'Sacramento',
      state: 'CA',
      required_devices: ['laptop'],
      grade_min: 9,
      grade_max: 12,
    });
    const online = programInput({ ...draft, format: 'online', travel: 'yes' });
    expect(online.requires_paid_travel).toBeNull();
    expect(online.city).toBeNull();
    expect(online.state).toBeNull();
  });

  it('设备：「不需要」= []；「这些设备」一个都没勾 = null（没回答，不当作不需要）；按 DEVICE_TYPES 的顺序', () => {
    const d = fullSettings().program;
    expect(programInput({ ...d, devicesMode: 'none', devices: ['laptop'] }).required_devices).toEqual([]);
    expect(programInput({ ...d, devicesMode: 'some', devices: [] }).required_devices).toBeNull();
    expect(programInput({ ...d, devicesMode: 'some', devices: ['webcam', 'laptop'] }).required_devices).toEqual(['laptop', 'webcam']);
    expect(programInput({ ...d, devicesMode: '' }).required_devices).toBeNull();
  });

  it('空的措施：类型、名额、每人成本都是 null（没填）；默认对全部有效（opportunity_ids = null）', () => {
    expect(measureInput(emptyMeasure(1), [PROGRAM_ID])).toEqual({
      type: null,
      quantity: null,
      unit_cost_usd: null,
      fixed_cost_usd: null,
      opportunity_ids: null,
      label: null,
    });
  });

  it('措施只带这个类型用得上的字段（换类型后别的草稿留着、但不交给 lib）', () => {
    const base = { ...emptyMeasure(1), quantity: '3', unitCost: '10', device: 'laptop' as const, amount: '25', hours: '2', feeMode: 'fee_only' as const };
    expect(measureInput({ ...base, type: 'device' }, [])).toMatchObject({ type: 'device', device: 'laptop', quantity: 3, unit_cost_usd: 10 });
    expect(measureInput({ ...base, type: 'device' }, [])).not.toHaveProperty('amount_usd');
    expect(measureInput({ ...base, type: 'fee_waiver' }, [])).toMatchObject({ amount_usd: 'fee_only' });
    expect(measureInput({ ...base, type: 'fee_waiver', feeMode: 'amount' }, [])).toMatchObject({ amount_usd: 25 });
    expect(measureInput({ ...base, type: 'fee_waiver', feeMode: '' }, [])).toMatchObject({ amount_usd: null });
    expect(measureInput({ ...base, type: 'transport_subsidy' }, [])).toMatchObject({ amount_usd: 25 });
    expect(measureInput({ ...base, type: 'time_support' }, [])).toMatchObject({ hours_per_week: 2 });
    expect(measureInput({ ...base, type: 'alternative_access' }, [])).not.toHaveProperty('device');
    expect(measureInput({ ...base, type: 'device', unlimited: true }, [])).toMatchObject({ quantity: 'unlimited' });
  });

  it('「只对这些有效」：只留第 1 步还在的项目与机会（按第 1 步的顺序）；都去掉了 = []（由 lib 报 opportunity_ids_empty）', () => {
    const m = { ...emptyMeasure(1), appliesToAll: false, appliesTo: ['galaxy-zoo', PROGRAM_ID, 'gone'] };
    expect(measureInput(m, [PROGRAM_ID, 'galaxy-zoo']).opportunity_ids).toEqual([PROGRAM_ID, 'galaxy-zoo']);
    expect(measureInput(m, ['other']).opportunity_ids).toEqual([]);
  });
});

// ───────────────────────────── 设置 → 场景 ─────────────────────────────

const CATALOG_OPP = { id: 'catalog-1', title: 'A catalog listing' } as Opportunity;

describe('resolveSettings', () => {
  it('合格：场景是导入的名单（origin imported、is_sample false），机会是自己的项目，措施 org-1、org-2', () => {
    const record = recordOf(12);
    const r = resolveSettings(fullSettings(), record.rows, EVAL_DATE, []);
    expect(r.programProblems).toEqual([]);
    expect(r.scenarioProblems).toEqual([]);
    expect(r.measureProblems).toEqual([]);
    expect(r.scenario).not.toBeNull();
    expect(scenarioOrigin(r.scenario!)).toBe('imported');
    expect(r.scenario!.is_sample).toBe(false);
    expect(r.scenario!.students).toHaveLength(12);
    expect(r.scenario!.evaluation_date).toBe(EVAL_DATE);
    expect(r.scenario!.opportunities.map((o) => o.id)).toEqual([organizerProgramId(1)]);
    expect(r.scenario!.interventions.map((iv) => iv.id)).toEqual(['org-1', 'org-2']);
    expect(r.scenario!.budget_usd).toBe(1000);
    expect(r.intended).toEqual([{ id: PROGRAM_ID, title: 'Saturday robotics lab', kind: 'program' }]);
  });

  it('空的设置：不计算；问题来自 lib（项目每一项、预算）；不报「没有机会」（自己的项目已经在报）', () => {
    const r = resolveSettings(EMPTY_SETTINGS, recordOf(3).rows, EVAL_DATE, []);
    expect(r.scenario).toBeNull();
    expect(r.programProblems.map((p) => p.code)).toEqual(['title_missing', 'format_missing', 'fee_missing', 'hours_missing', 'devices_missing']);
    expect(r.scenarioProblems.map((p) => p.code)).toEqual(['budget_missing']);
    expect(r.measureProblems).toEqual([]);
  });

  it('年级范围只留下不到 10 名学生（且排除了一些人）：不计算（scenario 为 null），问题显示在最低年级旁边，说明不给留下的人数', () => {
    const narrow = { ...fullSettings(), program: { ...fullSettings().program, gradeMin: '12', gradeMax: '12' } };
    const record = recordOf(30);
    // 在范围内 = 不是「不符合资格」：12 年级，或年级没填（无法判断）。
    const inScope = record.rows.filter((row) => row.grade === 12 || row.grade === null).length;
    expect(inScope).toBeGreaterThan(0);
    expect(inScope).toBeLessThan(10);
    const r = resolveSettings(narrow, record.rows, EVAL_DATE, []);
    expect(r.scenario).toBeNull();
    expect(r.programProblems).toEqual([{ field: 'grade_min', code: 'too_few_in_scope', params: { min: 10 } }]);
    const problems = settingsProblems(r);
    expect(problems.map((p) => p.field)).toEqual(['program.grade_min']);
    const text = formatImportMessage(problems[0].line.key, problems[0].line.values);
    expect(text).toBe(
      "Fewer than 10 students on your list fall within this program's grade range, so no results are shown for this setting. Widen the grade range, or leave it empty.",
    );
    expect(text).not.toContain(String(inScope));
    // 放宽到 9–12 年级：照常计算。
    expect(resolveSettings(fullSettings(), record.rows, EVAL_DATE, []).scenario).not.toBeNull();
  });

  it('不要自己的项目、也没选目录机会：lib 报 no_opportunities', () => {
    const r = resolveSettings({ ...EMPTY_SETTINGS, useProgram: false, budget: '0' }, recordOf(3).rows, EVAL_DATE, []);
    expect(r.scenarioProblems.map((p) => p.code)).toEqual(['no_opportunities']);
    expect(r.scenario).toBeNull();
  });

  it('只选目录机会：机会是目录里的原对象（按目录顺序）；措施没填的都报出来，不当作 0', () => {
    const s = withNewMeasure(withPicked({ ...EMPTY_SETTINGS, useProgram: false, budget: '50' }, CATALOG_OPP.id, true));
    const r = resolveSettings(s, recordOf(3).rows, EVAL_DATE, [CATALOG_OPP]);
    expect(r.intended).toEqual([{ id: 'catalog-1', title: 'A catalog listing', kind: 'catalog' }]);
    expect(r.measureProblems.map((p) => [p.index, p.field, p.code])).toEqual([
      [0, 'type', 'type_missing'],
      [0, 'quantity', 'quantity_missing'],
      [0, 'unit_cost_usd', 'unit_cost_missing'],
    ]);
    expect(r.scenario).toBeNull();
  });

  it('自己的项目没填完时，措施里指向它的「不在场景里」不重复报', () => {
    const s = withMeasure(withNewMeasure({ ...EMPTY_SETTINGS, budget: '0' }), 1, {
      type: 'alternative_access',
      unlimited: true,
      unitCost: '0',
      appliesToAll: false,
      appliesTo: [PROGRAM_ID],
    });
    const r = resolveSettings(s, recordOf(3).rows, EVAL_DATE, []);
    expect(r.programProblems.length).toBeGreaterThan(0);
    expect(r.measureProblems).toEqual([]);
    expect(r.scenarioProblems).toEqual([]);
    expect(r.scenario).toBeNull();
  });

  it('不合格的数字原样交给 lib，由 lib 报（预算、费用、名额、年级）', () => {
    const base = fullSettings();
    const s = withMeasure({ ...base, budget: '-5', program: { ...base.program, fee: 'x', gradeMin: '9.5' } }, 1, { quantity: '2.5' });
    const r = resolveSettings(s, recordOf(3).rows, EVAL_DATE, []);
    expect(r.scenarioProblems.map((p) => p.code)).toContain('budget_invalid');
    expect(r.programProblems.map((p) => p.code)).toEqual(['fee_invalid', 'grade_invalid']);
    expect(r.measureProblems.map((p) => p.code)).toEqual(['quantity_invalid']);
  });
});

// ───────────────────────────── 问题代码 → 文字与控件 ─────────────────────────────

describe('每个 lib 问题代码都有文字', () => {
  it('样例覆盖全部代码（自己的项目、措施、场景）', () => {
    expect(Object.keys(PROGRAM_PROBLEM_FIXTURES).sort()).toEqual([...PROGRAM_PROBLEM_CODES].sort());
    expect(Object.keys(MEASURE_PROBLEM_FIXTURES).sort()).toEqual([...MEASURE_PROBLEM_CODES].sort());
    expect(Object.keys(SCENARIO_PROBLEM_FIXTURES).sort()).toEqual([...SCENARIO_PROBLEM_CODES].sort());
  });

  it('键是 import.problem.<种类>.<代码>，渲染后没有剩下的 {…}', () => {
    for (const code of PROGRAM_PROBLEM_CODES) {
      const line = programProblemLine(programProblemOf(code));
      expect(line.key).toBe(`import.problem.program.${code}`);
      expect(render(line), code).not.toMatch(/\{\w+\}/);
    }
    for (const code of MEASURE_PROBLEM_CODES) {
      const line = measureProblemLine(measureProblemOf(code));
      expect(line.key).toBe(`import.problem.measure.${code}`);
      expect(render(line), code).not.toMatch(/\{\w+\}/);
    }
    for (const code of SCENARIO_PROBLEM_CODES) {
      const line = scenarioProblemLine(scenarioProblemOf(code));
      expect(line.key).toBe(`import.problem.scenario.${code}`);
      expect(render(line), code).not.toMatch(/\{\w+\}/);
    }
  });

  it('目录里 import.problem.* 的键正好是这三组代码（没有多余的）', () => {
    const keys = Object.keys(IMPORT_MESSAGES).filter((k) => k.startsWith('import.problem.'));
    expect(keys.sort()).toEqual(
      [
        ...PROGRAM_PROBLEM_CODES.map((c) => `import.problem.program.${c}`),
        ...MEASURE_PROBLEM_CODES.map((c) => `import.problem.measure.${c}`),
        ...SCENARIO_PROBLEM_CODES.map((c) => `import.problem.scenario.${c}`),
      ].sort(),
    );
  });

  it('参数原样：机器值（机会 id、字段名、设备名）不翻译；序号从 1 起', () => {
    expect(render(measureProblemLine(measureProblemOf('opportunity_unknown')))).toContain('(galaxy-zoo)');
    expect(render(measureProblemLine(measureProblemOf('field_not_applicable')))).toContain('(amount_usd)');
    expect(render(programProblemLine(programProblemOf('device_invalid')))).toBe('"phone" is not a device on the list.');
    expect(render(scenarioProblemLine(scenarioProblemOf('opportunity_invalid')))).toContain('number 2 ');
    expect(render(scenarioProblemLine(scenarioProblemOf('budget_invalid')))).toBe('Enter the budget as a number of US dollars, from 0 to 10000000.');
  });

  it('场景的问题显示在哪里：名单 / 学生参加什么 / 措施小节 / 预算', () => {
    expect(Object.fromEntries(SCENARIO_PROBLEM_CODES.map((c) => [c, scenarioProblemField(c)]))).toEqual({
      no_students: 'list',
      too_many_students: 'list',
      saved_list_invalid: 'list',
      evaluation_date_invalid: 'list',
      no_opportunities: 'opportunities',
      opportunity_invalid: 'opportunities',
      opportunity_duplicate: 'opportunities',
      budget_missing: 'budget',
      budget_invalid: 'budget',
      too_many_measures: 'measures',
    });
  });

  it('settingsProblems：按页面顺序给出字段键（自己的项目 → 措施 → 预算），同一控件的问题放在一起', () => {
    const s = withNewMeasure({ ...EMPTY_SETTINGS });
    const r = resolveSettings(s, recordOf(3).rows, EVAL_DATE, []);
    const problems = settingsProblems(r);
    expect(problems.map((p) => p.field)).toEqual([
      'program.title',
      'program.format',
      'program.fee_usd',
      'program.hours_per_week',
      'program.required_devices',
      'measure.0.type',
      'measure.0.quantity',
      'measure.0.unit_cost_usd',
      'budget',
    ]);
    const byField = problemsByField(problems);
    expect(byField.get('budget')?.map(render)).toEqual(['Enter a budget in US dollars. Enter 0 for no budget.']);
    expect(fieldDomId('base', 'measure.0.unit_cost_usd')).toBe('base-measure-0-unit_cost_usd');
  });

  it('这一类型的表单上没有的字段若被报了问题（field_not_applicable），集中列出，不会看不见', () => {
    const lines = new Map([['amount_usd', [measureProblemLine(measureProblemOf('field_not_applicable'))]]]);
    const p = (f: string) => lines.get(f) ?? [];
    expect(notShownFieldProblems('device', p)).toHaveLength(1);
    expect(notShownFieldProblems('fee_waiver', p)).toHaveLength(0);
  });
});

// ───────────────────────────── 受保护的格子与数字 ─────────────────────────────

describe('分档的计数', () => {
  const text = (b: Parameters<typeof bandText>[1]) => bandText(formatImportMessage, b);

  it('0 → 「0」；1–9 → 「fewer than 10」；n ≥ 10 → 宽度 10 的一档；没有评估 → 「—」', () => {
    expect(text(bandCount(0))).toBe('0');
    for (const n of [1, 3, 9]) expect(text(bandCount(n)), String(n)).toBe('fewer than 10');
    expect(text(bandCount(10))).toBe('10–19');
    expect(text(bandCount(19))).toBe('10–19');
    expect(text(bandCount(20))).toBe('20–29');
    expect(text(bandCount(1999))).toBe('1990–1999');
    expect(text(null)).toBe('—');
  });

  it('金额：不涉及计数时确切，否则是范围；净值只有比较', () => {
    expect(usdRangeText(formatImportMessage, { kind: 'exact', usd: 100 })).toBe('$100');
    expect(usdRangeText(formatImportMessage, { kind: 'range', low: 250, high: 475.5 })).toBe('$250–$475.5');
    expect(usdRangeText(formatImportMessage, null)).toBe('—');
    expect(netText(formatImportMessage, 'gain_exceeds_loss')).toBe('More gained than lost');
    expect(netText(formatImportMessage, 'unclear')).toBe('Unclear from the ranges');
  });

  it('说明如实：计数按 10 一档、金额给范围、加减算不出小组、只有名单大小确切；每次改设置是新的查询；不做过头的保证', () => {
    const rule = formatImportMessage(protectedRuleLine().key, protectedRuleLine().values);
    expect(rule).toBe(
      'Counts of students and of (student, opportunity) pairs are shown in bands of 10: 0, "fewer than 10", 10–19, and so on. Amounts worked out from those counts are shown as a range. This way a small group cannot be worked out by adding or subtracting numbers. Only the size of the list is exact. Near the edges, for example when a band reaches the size of the list, a small number can sometimes still be narrowed down. The list stays in your own browser.',
    );
    const perQuery = formatImportMessage('import.protected.per_query');
    expect(perQuery).toMatch(/new query/);
    expect(perQuery).toMatch(/comparing two queries can still narrow down a small group/);
    expect(perQuery).toMatch(/stays in your own browser and contains no names/);
    const texts = [
      rule,
      formatImportMessage('import.page.ok.small_list', { min: 10 }),
      formatImportMessage('import.whatif.aggregate'),
      formatImportMessage('import.barriers.aggregate'),
      formatImportMessage('import.protected.all_suppressed', { min: 10 }),
      perQuery,
    ];
    for (const t of texts) {
      expect(t, t).not.toMatch(/never any individual|any number that would let|any group of fewer/i);
      // 不用破折号（数字范围 10–19 里的短横除外）。
      expect(t.replace(/\d–\d/g, ''), t).not.toMatch(/[—–]| - /);
    }
    expect(formatImportMessage('import.whatif.aggregate')).toBe('This page shows only counts. It never shows any row of your list.');
  });

  it('保存说明：在 Your data 页删除全部数据或用备份文件替换数据时，名单也会被删掉（lib/backup 恢复时会 clearAll）', () => {
    expect(formatImportMessage('import.saved.stored')).toMatch(/"Delete everything" or replace your data with a backup file on the Your data page/);
  });

  it('金额与数字：没有评估出来的显示「—」', () => {
    expect(usd(12.345)).toBe('$12.35');
    expect(usd(null)).toBe('—');
    expect(signed(3)).toBe('+3');
    expect(signed(-2)).toBe('-2');
    expect(signed(0)).toBe('0');
    expect(num(null)).toBe('—');
  });
});

// ───────────────────────────── store、来源、保存的名单 ─────────────────────────────

describe('内存里的设置（不写浏览器存储）', () => {
  it('改设置通知订阅者，并记下「动过」；resetSettings 回到空设置', () => {
    let calls = 0;
    const off = subscribeSettings(() => (calls += 1));
    expect(readSettings()).toBe(EMPTY_SETTINGS);
    updateSettings((s) => ({ ...s, budget: '10' }));
    expect(calls).toBe(1);
    expect(readSettings().budget).toBe('10');
    expect(readSettings().edited).toBe(true);
    off();
    updateSettings((s) => ({ ...s, budget: '20' }));
    expect(calls).toBe(1);
    resetSettings();
    expect(readSettings()).toBe(EMPTY_SETTINGS);
  });

  it('添加 / 删除措施用稳定的 key；新措施什么数字都不填', () => {
    let s = withNewMeasure(withNewMeasure(EMPTY_SETTINGS));
    expect(s.measures.map((m) => m.key)).toEqual([1, 2]);
    expect(s.measures[0]).toEqual(emptyMeasure(1));
    s = withoutMeasure(s, 1);
    expect(s.measures.map((m) => m.key)).toEqual([2]);
    expect(withNewMeasure(s).measures.map((m) => m.key)).toEqual([2, 3]);
  });

  it('措施的名称：主办方写了就原样用（纯文字），否则「Support measure N: 类型」', () => {
    const names = measureNames(fullSettings(), formatImportMessage);
    expect(names).toEqual({ 'org-1': 'Support measure 1: Device loan', 'org-2': 'Fee help' });
  });
});

describe('lib 的说明代码', () => {
  it('每个 IMPORTED_NOTE_CODES 都有文字（键 import.note.<代码>），目录里没有多余的 import.note.* 键', () => {
    expect(Object.keys(NOTE_FIXTURES).sort()).toEqual([...IMPORTED_NOTE_CODES].sort());
    for (const code of IMPORTED_NOTE_CODES) {
      const line = noteLine(noteOf(code));
      expect(line.key).toBe(`import.note.${code}`);
      expect(IMPORTED_MESSAGES_HAS(line.key), code).toBe(true);
      expect(render(line), code).not.toMatch(/\{\w+\}/);
    }
    const keys = Object.keys(IMPORT_MESSAGES).filter((k) => k.startsWith('import.note.'));
    expect(keys.sort()).toEqual(IMPORTED_NOTE_CODES.map((c) => `import.note.${c}`).sort());
  });

  it('个数原样放进句子；自己的项目那三条说「表单没问到的按没有算」', () => {
    expect(render(noteLine({ code: 'opportunities_catalog', params: { count: 3 } }))).toContain('Catalog opportunities in this What-if: 3.');
    expect(render(noteLine(noteOf('program_no_other_eligibility_limits')))).toMatch(/counts as no limit/);
    expect(render(noteLine(noteOf('program_no_deadline')))).toMatch(/no deadline/);
    expect(render(noteLine(noteOf('program_no_prep')))).toMatch(/no preparation time and no preparation cost apart from the fee/);
    expect(formatImportMessage('import.program.assumed_none')).toMatch(/results will look better than they really are/);
  });
});

describe('保存的名单本身不能用', () => {
  it('saved_list_invalid：只给行数（不显示任何行的内容），放在名单的问题里，并要重新导入', () => {
    const r = { intended: [], programProblems: [], measureProblems: [], scenario: null, scenarioProblems: [scenarioProblemOf('saved_list_invalid'), scenarioProblemOf('budget_missing')] };
    expect(listProblemLines(r).map(render)).toEqual([
      'Rows in the saved list that no longer pass the import checks: 3. The list cannot be used until you import it again.',
    ]);
    expect(needsReimport(r)).toBe(true);
    expect(needsReimport({ ...r, scenarioProblems: [scenarioProblemOf('budget_missing')] })).toBe(false);
  });

  it('真的改坏保存的名单（年级 18）时，lib 报 saved_list_invalid，页面不计算', () => {
    const rows = recordOf(3).rows.map((row, k) => (k === 1 ? { ...row, grade: 18 as unknown as typeof row.grade } : row));
    const r = resolveSettings(fullSettings(), rows, EVAL_DATE, []);
    expect(r.scenario).toBeNull();
    expect(r.scenarioProblems.map((p) => p.code)).toEqual(['saved_list_invalid']);
    expect(listProblemLines(r).map(render)[0]).toContain(': 1.');
  });
});

describe('数据来源与保存的名单', () => {
  it('searchParams 的 source=imported 才是导入的名单；别的都是示例场景', () => {
    expect(sourceFromParam(undefined)).toBe('sample');
    expect(sourceFromParam('imported')).toBe('imported');
    expect(sourceFromParam(['imported', 'sample'])).toBe('imported');
    expect(sourceFromParam('sample')).toBe('sample');
    expect(importedHref('/organizer', true)).toBe('/organizer?source=imported');
    expect(importedHref('/organizer/barriers', false)).toBe('/organizer/barriers');
  });

  it('保存的名单：内容没变时保留原来的对象（结果不重算）；删掉后是 none', () => {
    const record = recordOf(3);
    const first = nextSavedState({ status: 'checking' }, record, EVAL_DATE);
    expect(first).toEqual({ status: 'saved', record, today: EVAL_DATE });
    expect(nextSavedState(first, JSON.parse(JSON.stringify(record)), EVAL_DATE)).toBe(first);
    expect(nextSavedState(first, record, '2026-12-02')).not.toBe(first);
    expect(nextSavedState(first, null, EVAL_DATE)).toEqual({ status: 'none', today: EVAL_DATE });
  });

  it('保存的名单每列留空的学生数由行算出（null = 未知；devices 的 [] 是「没有」，不算留空）', () => {
    const rows = recordOf(7).rows;
    const blank = blankCountsOfRows(rows);
    expect(blank.grade).toBe(rows.filter((r) => r.grade === null).length);
    expect(blank.devices).toBe(rows.filter((r) => r.devices === null).length);
    expect(rows.some((r) => Array.isArray(r.devices) && r.devices.length === 0)).toBe(true);
  });

  it('目录机会没公布费用或每周小时时提示「对每名学生都是未知」', () => {
    const o = (fee: number | null, hours: number | null) =>
      ({ cost: { fee_usd: fee }, time_commitment: { hours_per_week: hours } }) as unknown as Opportunity;
    expect(lacksFeeOrHours(o(null, 3))).toBe(true);
    expect(lacksFeeOrHours(o(0, null))).toBe(true);
    expect(lacksFeeOrHours(o(0, 3))).toBe(false);
  });
});

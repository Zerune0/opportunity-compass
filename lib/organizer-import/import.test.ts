/**
 * importRoster / checkRosterFile：逐列的合法值、非法值、空值；null、[] 与 0 的区别；整份拒绝（结果里不得出现
 * 任何数据单元格的内容）；行号；错误排序与汇总；单元格个数不对；示例文件能导入。规则见 C1 提案第 1–3 节。
 * 结果里只有「代码 + 参数」：这里断言代码和参数；英文句子（含提案原文）在 app/organizer/import/present.test.ts 里核对。
 */
import { describe, expect, it } from 'vitest';
import { COLUMN_NAMES, COLUMNS, US_NON_STATE_CODES, US_STATES, type ColumnName } from './columns';
import { MAX_FILE_BYTES, MAX_HEADER_CELLS, MAX_STUDENT_ROWS, checkRosterFile, importRoster, type ImportResult } from './import';
import { NOTICE_CODES, REJECTION_CODES, ROW_ERROR_CODES, type RowError } from './messages';
import { exampleCsv, templateCsv } from './template';
import type { OrganizerImportRow } from '../types';

type Cells = Partial<Record<ColumnName, string>>;

/** 测试用的数据单元格内容：任何整份拒绝的结果里都不得出现它。 */
const SECRET = 'Zelda Quokka';

/** 看不见的字符（写成码点，源码里看得见）。 */
const ZWSP = String.fromCharCode(0x200b);
const SHY = String.fromCharCode(0x00ad);
const ALM = String.fromCharCode(0x061c);
const MVS = String.fromCharCode(0x180e);
const ZWNJ = String.fromCharCode(0x200c);

const HEADER = COLUMN_NAMES.join(',');
const field = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** 一行：只写给出的列，其余留空。 */
const line = (cells: Cells) => COLUMN_NAMES.map((n) => field(cells[n] ?? '')).join(',');
/** 完整的模板表头 + 若干行。 */
const file = (...rows: Cells[]) => [HEADER, ...rows.map(line)].join('\n') + '\n';

function expectOk(result: ImportResult) {
  if (result.status !== 'ok') throw new Error(`expected ok, got ${JSON.stringify(result, null, 1)}`);
  return result;
}
function expectRowErrors(result: ImportResult) {
  if (result.status !== 'row_errors') throw new Error(`expected row_errors, got ${JSON.stringify(result, null, 1)}`);
  return result;
}
function expectRejected(result: ImportResult) {
  if (result.status !== 'rejected') throw new Error(`expected rejected, got ${JSON.stringify(result, null, 1)}`);
  return result;
}

/** 一行合格的数据 → 转出的 OrganizerImportRow。 */
const rowOf = (cells: Cells): OrganizerImportRow => expectOk(importRoster(file(cells))).rows[0];
/** 一行有错的数据 → 错误列表。 */
const errorsOf = (cells: Cells): RowError[] => expectRowErrors(importRoster(file(cells))).errors;
const codesOf = (cells: Cells) => errorsOf(cells).map((e) => [e.column, e.code]);

const ALL_BLANK: Omit<OrganizerImportRow, 'row'> = {
  grade: null,
  age_band: null,
  country: null,
  state: null,
  hours_per_week_available: null,
  budget_usd: null,
  transport_level: null,
  devices: null,
  statuses: null,
};

describe('逐列：合法值', () => {
  it('grade：1–17 的整数（允许前导零）', () => {
    expect(rowOf({ grade: '9' }).grade).toBe(9);
    expect(rowOf({ grade: '1' }).grade).toBe(1);
    expect(rowOf({ grade: '17' }).grade).toBe(17);
    expect(rowOf({ grade: '09' }).grade).toBe(9);
    expect(rowOf({ grade: ' 12 ' }).grade).toBe(12);
  });

  it('age_band：三个取值，不分大小写；under_13 照收（D5）', () => {
    expect(rowOf({ age_band: 'under_13' }).age_band).toBe('under_13');
    expect(rowOf({ age_band: '13_17' }).age_band).toBe('13_17');
    expect(rowOf({ age_band: '18_PLUS' }).age_band).toBe('18_plus');
    expect(rowOf({ age_band: 'Under_13' }).age_band).toBe('under_13');
  });

  it('country：两个字母，转大写', () => {
    expect(rowOf({ country: 'us' }).country).toBe('US');
    expect(rowOf({ country: 'MX' }).country).toBe('MX');
  });

  it('state：美国写代码（转大写，含 DC 和属地）；其他国家写名称（原样，可带重音、空格、连字符、撇号、句点）', () => {
    expect(rowOf({ country: 'US', state: 'ca' })).toMatchObject({ country: 'US', state: 'CA' });
    for (const code of ['DC', 'PR', 'GU', 'VI', 'AS', 'MP', 'WY']) expect(rowOf({ country: 'us', state: code }).state).toBe(code);
    expect(rowOf({ country: 'CA', state: 'Ontario' })).toMatchObject({ country: 'CA', state: 'Ontario' });
    expect(rowOf({ country: 'CA', state: 'Québec' }).state).toBe('Québec');
    expect(rowOf({ country: 'CA', state: 'Newfoundland and Labrador' }).state).toBe('Newfoundland and Labrador');
    expect(rowOf({ country: 'FR', state: "Côte-d'Or" }).state).toBe("Côte-d'Or");
    expect(rowOf({ country: 'CN', state: '广东' }).state).toBe('广东');
    expect(rowOf({ country: 'CA', state: 'B'.repeat(40) }).state).toBe('B'.repeat(40));
  });

  it('hours_per_week：0–168，可带小数', () => {
    expect(rowOf({ hours_per_week: '0' }).hours_per_week_available).toBe(0);
    expect(rowOf({ hours_per_week: '2.5' }).hours_per_week_available).toBe(2.5);
    expect(rowOf({ hours_per_week: '.5' }).hours_per_week_available).toBe(0.5);
    expect(rowOf({ hours_per_week: '168' }).hours_per_week_available).toBe(168);
  });

  it('budget_usd：0–100000，可带小数', () => {
    expect(rowOf({ budget_usd: '0' }).budget_usd).toBe(0);
    expect(rowOf({ budget_usd: '12.50' }).budget_usd).toBe(12.5);
    expect(rowOf({ budget_usd: '100000' }).budget_usd).toBe(100000);
  });

  it('transport：reliable / limited / none，不分大小写', () => {
    expect(rowOf({ transport: 'reliable' }).transport_level).toBe('reliable');
    expect(rowOf({ transport: 'LIMITED' }).transport_level).toBe('limited');
    expect(rowOf({ transport: 'None' }).transport_level).toBe('none');
  });

  it('devices：分号分隔，去空格、不分大小写、去重，按取值清单顺序存；单独的 none → []', () => {
    expect(rowOf({ devices: 'laptop' }).devices).toEqual(['laptop']);
    expect(rowOf({ devices: 'Smartphone; laptop;laptop' }).devices).toEqual(['laptop', 'smartphone']);
    expect(rowOf({ devices: 'home_internet;webcam;tablet;smartphone;desktop;laptop' }).devices).toEqual([
      'laptop',
      'desktop',
      'smartphone',
      'tablet',
      'webcam',
      'home_internet',
    ]);
    expect(rowOf({ devices: 'laptop;' }).devices).toEqual(['laptop']);
    expect(rowOf({ devices: 'none' }).devices).toEqual([]);
    expect(rowOf({ devices: 'NONE;none' }).devices).toEqual([]);
  });

  it('self_reported_status：分号分隔，去重，按取值清单顺序存', () => {
    expect(rowOf({ self_reported_status: 'low_income;first_generation;low_income' }).statuses).toEqual(['first_generation', 'low_income']);
    expect(rowOf({ self_reported_status: 'High_School_Student' }).statuses).toEqual(['high_school_student']);
  });

  it('不从别的列推断：grade = 10 不会补出 high_school_student，state = CA 不会补出 country', () => {
    expect(rowOf({ grade: '10' })).toEqual({ row: 2, ...ALL_BLANK, grade: 10 });
  });
});

describe('逐列：留空 = null；null、[] 与 0 不同', () => {
  it('一行只有一个值：其余全是 null', () => {
    expect(rowOf({ transport: 'none' })).toEqual({ row: 2, ...ALL_BLANK, transport_level: 'none' });
  });

  it('只有空格的格子也是留空', () => {
    expect(rowOf({ grade: '   ', devices: ' ', budget_usd: '7' })).toEqual({ row: 2, ...ALL_BLANK, budget_usd: 7 });
  });

  it('budget_usd / hours_per_week：0 是值，留空是 null', () => {
    const zero = rowOf({ budget_usd: '0', hours_per_week: '0' });
    expect(zero.budget_usd).toBe(0);
    expect(zero.hours_per_week_available).toBe(0);
    const blank = rowOf({ grade: '9' });
    expect(blank.budget_usd).toBeNull();
    expect(blank.hours_per_week_available).toBeNull();
  });

  it('devices：none → []（明确一台都没有），留空 → null（不知道）', () => {
    expect(rowOf({ devices: 'none' }).devices).toEqual([]);
    expect(rowOf({ grade: '9' }).devices).toBeNull();
  });

  it('self_reported_status：留空 → null（没填，不等于没有）', () => {
    expect(rowOf({ grade: '9' }).statuses).toBeNull();
  });
});

describe('逐列：非法值', () => {
  it('grade：提案原文的例子「11th」；越界、小数、字母都报错', () => {
    const [e] = errorsOf({ grade: '11th' });
    expect(e).toEqual({ row: 2, column: 'grade', code: 'grade_invalid', params: { value: '11th', suggested: 11 } });
    expect(errorsOf({ grade: 'Grade 3' })[0].params).toEqual({ value: 'Grade 3', suggested: 3 });
    expect(errorsOf({ grade: '1st' })[0].params).toEqual({ value: '1st', suggested: 1 });
    expect(errorsOf({ grade: '11.0' })[0].params).toEqual({ value: '11.0', suggested: 11 });
    // 只提示 1–12 年级：「13th」不给建议。
    expect(errorsOf({ grade: '13th' })[0].params).toEqual({ value: '13th', suggested: null });
    for (const bad of ['0', '18', '9.5', 'K', '-1', 'nine']) {
      const [err] = errorsOf({ grade: bad });
      expect(err).toMatchObject({ column: 'grade', code: 'grade_invalid', params: { value: bad, suggested: null } });
    }
  });

  it('age_band：13-17、18+、年龄数字给出正确写法；其他只列合法值', () => {
    expect(errorsOf({ age_band: '13-17' })[0]).toMatchObject({ code: 'age_band_invalid', params: { value: '13-17', suggested: '13_17' } });
    expect(errorsOf({ age_band: '18+' })[0].params).toEqual({ value: '18+', suggested: '18_plus' });
    expect(errorsOf({ age_band: 'Under 13' })[0].params).toEqual({ value: 'Under 13', suggested: 'under_13' });
    const age = errorsOf({ age_band: '14' })[0];
    expect(age.params).toEqual({ value: '14', suggested: '13_17' });
    expect(errorsOf({ age_band: '12' })[0].params).toEqual({ value: '12', suggested: 'under_13' });
    expect(errorsOf({ age_band: '19' })[0].params).toEqual({ value: '19', suggested: '18_plus' });
    const teen = errorsOf({ age_band: 'teen' })[0];
    expect(teen).toEqual({ row: 2, column: 'age_band', code: 'age_band_invalid', params: { value: 'teen', suggested: null } });
  });

  it('country：不是两个字母就报错；USA / United States 提示用 US', () => {
    const usa = errorsOf({ country: 'USA' })[0];
    expect(usa).toMatchObject({ column: 'country', code: 'country_invalid', params: { value: 'USA', suggested: 'US' } });
    expect(errorsOf({ country: 'United States' })[0].params).toEqual({ value: 'United States', suggested: 'US' });
    expect(errorsOf({ country: 'U.S.A.' })[0].params).toEqual({ value: 'U.S.A.', suggested: 'US' });
    const mexico = errorsOf({ country: 'Mexico' })[0];
    expect(mexico.params).toEqual({ value: 'Mexico', suggested: null });
    for (const bad of ['U', 'U5', '12']) expect(codesOf({ country: bad })).toEqual([['country', 'country_invalid']]);
  });

  it('country：UK 不是 ISO 代码 → 提示 GB；United Kingdom、England → 提示 GB', () => {
    expect(errorsOf({ country: 'UK' })[0]).toEqual({ row: 2, column: 'country', code: 'country_not_iso', params: { value: 'UK', suggested: 'GB' } });
    expect(errorsOf({ country: 'uk' })[0].params).toEqual({ value: 'uk', suggested: 'GB' });
    expect(errorsOf({ country: 'United Kingdom' })[0]).toMatchObject({ code: 'country_invalid', params: { value: 'United Kingdom', suggested: 'GB' } });
    expect(errorsOf({ country: 'England' })[0].params).toEqual({ value: 'England', suggested: 'GB' });
    expect(rowOf({ country: 'gb' }).country).toBe('GB');
  });

  it('country / 美国州代码：先查是两个 ASCII 字母再转大写（ß → SS、ſc → SC 不能混过去）', () => {
    for (const bad of ['ß', 'ſe', 'ﬀ', 'ÜS']) {
      expect(errorsOf({ country: bad })[0], bad).toMatchObject({ code: 'country_invalid', params: { value: bad } });
    }
    expect(errorsOf({ country: 'US', state: 'ſc' })[0]).toMatchObject({ code: 'state_us_invalid', params: { value: 'ſc' } });
    expect(rowOf({ country: 'US', state: 'sc' }).state).toBe('SC');
  });

  it('state：占位词（na、n/a、none、unknown、tbd、other、null、-、?，不分大小写）→ 报错，请留空', () => {
    for (const word of ['na', 'N/A', 'None', 'UNKNOWN', 'tbd', 'Other', 'null', '-', '?']) {
      expect(errorsOf({ country: 'CA', state: word })[0], word).toEqual({
        row: 2,
        column: 'state',
        code: 'state_placeholder',
        params: { value: word },
      });
    }
    // 美国也一样（这些词都不是州代码）。
    expect(codesOf({ country: 'US', state: 'NA' })).toEqual([['state', 'state_placeholder']]);
    // 只是开头一样的真实地名不算。
    expect(rowOf({ country: 'GB', state: 'Northumberland' }).state).toBe('Northumberland');
  });

  it('country = CA 而 state 是美国州代码（不是加拿大省 / 地区代码）→ 报错；别的国家不查', () => {
    for (const code of ['WA', 'ca', 'NY', 'Tx']) {
      expect(errorsOf({ country: 'CA', state: code })[0], code).toEqual({
        row: 2,
        column: 'state',
        code: 'state_us_code_in_canada',
        params: { value: code },
      });
    }
    for (const code of ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT']) {
      expect(rowOf({ country: 'CA', state: code }).state, code).toBe(code);
    }
    expect(rowOf({ country: 'CA', state: 'Ontario' }).state).toBe('Ontario');
    // WA 也是西澳，GA 也是果阿：别的国家不查。
    expect(rowOf({ country: 'AU', state: 'WA' })).toMatchObject({ country: 'AU', state: 'WA' });
    expect(rowOf({ country: 'IN', state: 'GA' })).toMatchObject({ country: 'IN', state: 'GA' });
  });

  it('state 填了但 country 为空 → 报错（提案原文的例子），不从 CA 猜成美国', () => {
    const [e] = errorsOf({ state: 'CA' });
    expect(e).toEqual({ row: 2, column: 'state', code: 'state_without_country', params: {} });
  });

  it('美国的州写成全称 → 报错并提示代码（提案原文的例子）', () => {
    const [e] = errorsOf({ country: 'US', state: 'California' });
    expect(e).toEqual({ row: 2, column: 'state', code: 'state_us_name', params: { value: 'California', code: 'CA' } });
    expect(errorsOf({ country: 'us', state: 'new york' })[0].params).toEqual({ value: 'new york', code: 'NY' });
    expect(errorsOf({ country: 'US', state: 'Washington, D.C.' })[0].params).toEqual({ value: 'Washington, D.C.', code: 'DC' });
    expect(errorsOf({ country: 'US', state: 'Puerto Rico' })[0].params).toEqual({ value: 'Puerto Rico', code: 'PR' });
  });

  it('美国的州：不是代码也不是全称 → state_us_invalid', () => {
    for (const bad of ['ZZ', 'Calif', 'C']) {
      const [e] = errorsOf({ country: 'US', state: bad });
      expect(e).toMatchObject({ code: 'state_us_invalid', params: { value: bad } });
    }
  });

  it('国家写成 USA、州写成全称：两个错一次报齐（按美国查州）', () => {
    expect(codesOf({ country: 'USA', state: 'California' })).toEqual([
      ['country', 'country_invalid'],
      ['state', 'state_us_name'],
    ]);
  });

  it('非美国的州 / 省：数字、超过 40 个字符、没有字母 → 报错', () => {
    for (const bad of ['12345', 'B'.repeat(41), '--', 'Ontario!']) {
      expect(codesOf({ country: 'CA', state: bad }), bad).toEqual([['state', 'state_invalid']]);
    }
  });

  it('hours_per_week：越界、负数、文字报错；「10 hrs」提示写 10', () => {
    for (const bad of ['169', '-1', 'ten', '1e2', '5,5']) {
      const [e] = errorsOf({ hours_per_week: bad });
      expect(e, bad).toMatchObject({ column: 'hours_per_week', code: 'hours_invalid', params: { value: bad, suggested: null } });
    }
    const hrs = errorsOf({ hours_per_week: '10 hrs' })[0];
    expect(hrs.params).toEqual({ value: '10 hrs', suggested: '10' });
  });

  it('budget_usd：带 $ 或千位逗号时提示纯数字；越界、文字报错；「1,5」不当成 15', () => {
    const dollars = errorsOf({ budget_usd: '$1,200' })[0];
    expect(dollars).toMatchObject({ column: 'budget_usd', code: 'budget_invalid', params: { value: '$1,200', suggested: '1200' } });
    expect(errorsOf({ budget_usd: '50 USD' })[0].params).toEqual({ value: '50 USD', suggested: '50' });
    expect(errorsOf({ budget_usd: '$0' })[0].params).toEqual({ value: '$0', suggested: '0' });
    for (const bad of ['100001', '-5', 'lots', '1,5', '$250,000']) {
      const [e] = errorsOf({ budget_usd: bad });
      expect(e.params, bad).toEqual({ value: bad, suggested: null });
    }
  });

  it('transport：提案原文的例子「bus」', () => {
    const [e] = errorsOf({ transport: 'bus' });
    expect(e).toEqual({ row: 2, column: 'transport', code: 'transport_invalid', params: { value: 'bus' } });
  });

  it('devices：一格只报一条——第一个不认识的项，按用户写的原样（大小写不变）回显', () => {
    expect(errorsOf({ devices: 'laptop;phone;ipad' }).map((e) => [e.code, e.params])).toEqual([['device_invalid', { value: 'phone' }]]);
    expect(errorsOf({ devices: 'Laptop; iPad ;PHONE' }).map((e) => [e.code, e.params])).toEqual([['device_invalid', { value: 'iPad' }]]);
    expect(codesOf({ devices: 'none;laptop' })).toEqual([['devices', 'devices_none_mixed']]);
    // none 与不认识的项混写：只报不认识的那一项（一格一条）。
    expect(errorsOf({ devices: 'none;Phone' }).map((e) => [e.code, e.params])).toEqual([['device_invalid', { value: 'Phone' }]]);
    expect(codesOf({ devices: 'laptop, tablet' })).toEqual([['devices', 'list_uses_commas']]);
    expect(errorsOf({ devices: 'laptop, Tablet' })[0].params).toEqual({ value: 'laptop, Tablet' });
    expect(errorsOf({ devices: ' ; ;' })[0]).toMatchObject({ code: 'list_empty', params: { value: '; ;' } });
  });

  it('一格里有很多不认识的项：仍只有一条，回显不超过 30 个字符', () => {
    const cell = Array.from({ length: 12 }, (_, i) => `gadget_number_${i}_${'x'.repeat(20)}`).join(';');
    const errors = errorsOf({ devices: cell, self_reported_status: cell });
    expect(errors.map((e) => e.column)).toEqual(['devices', 'self_reported_status']);
    for (const e of errors) {
      expect(e.params).toEqual({ value: `${'gadget_number_0_'}${'x'.repeat(14)}…` });
    }
  });

  it('self_reported_status：一格一条；不认识的身份、写 none（这一列没有 none）、用逗号分隔；原样回显', () => {
    expect(errorsOf({ self_reported_status: 'low_income;poor' }).map((e) => [e.code, e.params])).toEqual([['status_invalid', { value: 'poor' }]]);
    expect(errorsOf({ self_reported_status: 'Low_Income;Poor;Rich' }).map((e) => [e.code, e.params])).toEqual([
      ['status_invalid', { value: 'Poor' }],
    ]);
    const none = errorsOf({ self_reported_status: 'none' })[0];
    expect(none).toEqual({ row: 2, column: 'self_reported_status', code: 'status_none', params: {} });
    expect(codesOf({ self_reported_status: 'None;poor' })).toEqual([['self_reported_status', 'status_none']]);
    expect(errorsOf({ self_reported_status: 'poor;none' }).map((e) => e.code)).toEqual(['status_invalid']);
    expect(codesOf({ self_reported_status: 'low_income, first_generation' })).toEqual([['self_reported_status', 'list_uses_commas']]);
    expect(codesOf({ self_reported_status: ';' })).toEqual([['self_reported_status', 'list_empty']]);
  });

  it('回显的值最多 30 个字符（参数里也是截断后的）', () => {
    const long = `bus ${'x'.repeat(60)}`;
    const [e] = errorsOf({ transport: long });
    expect(e.params).toEqual({ value: `${long.slice(0, 30)}…` });
    expect(JSON.stringify(e)).not.toContain(long.slice(0, 31));
  });
});

describe('整列缺失', () => {
  it('表头里没有某些模板列 → 这些列全部未知，导入成功，并提示一句', () => {
    const cols = COLUMN_NAMES.filter((n) => n !== 'transport' && n !== 'devices');
    expect(cols[0]).toBe('grade');
    const blankLine = cols.map(() => '').join(',');
    // 第 2 行只有 grade = 9；第 3 行全空（跳过）。
    const text = `${cols.join(',')}\n9${blankLine}\n${blankLine}\n`;
    const r = expectOk(importRoster(text));
    expect(r.rows).toEqual([{ row: 2, ...ALL_BLANK, grade: 9 }]);
    expect(r.summary.missing_columns).toEqual(['transport', 'devices']);
    expect(r.summary.blank_cells.devices).toBe(1);
    expect(r.summary.blank_cells.transport).toBe(1);
    expect(r.summary.blank_cells.grade).toBe(0);
    expect(r.summary.blank_rows_skipped).toBe(1);
    expect(r.notices).toEqual([
      { code: 'student_rows', params: { count: 1 } },
      { code: 'blank_rows_skipped', params: { count: 1 } },
      { code: 'missing_columns', params: { columns: ['transport', 'devices'] } },
    ]);
  });

  it('只有一列模板列也能导入', () => {
    const r = expectOk(importRoster('grade\n9\n10\n'));
    expect(r.rows.map((x) => x.grade)).toEqual([9, 10]);
    expect(r.summary.missing_columns).toHaveLength(8);
    expect(r.notices.find((n) => n.code === 'missing_columns')?.params).toEqual({ columns: COLUMN_NAMES.slice(1) });
  });

  it('列的顺序不限，表头大小写 / 空格 / 驼峰写法都认', () => {
    const r = expectOk(
      importRoster(
        'Self-Reported Status,Devices,Transport,budgetUSD,Hours Per Week,State,Country,AGE BAND,Grade\r\nlow_income,none,limited,0,3,ON,CA,13_17,10\r\n',
      ),
    );
    expect(r.rows[0]).toEqual({
      row: 2,
      grade: 10,
      age_band: '13_17',
      country: 'CA',
      state: 'ON',
      hours_per_week_available: 3,
      budget_usd: 0,
      transport_level: 'limited',
      devices: [],
      statuses: ['low_income'],
    });
    expect(r.summary.missing_columns).toEqual([]);
  });
});

describe('整份拒绝：结果里不出现任何数据单元格的内容', () => {
  /** 断言是整份拒绝、代码对、只有 status / code / params 三个字段，且整个结果对象（参数）里没有 SECRET。 */
  function rejectedWith(text: string, code: string) {
    const r = expectRejected(importRoster(text));
    expect(r.code).toBe(code);
    expect(Object.keys(r).sort()).toEqual(['code', 'params', 'status']);
    expect(JSON.stringify(r)).not.toContain(SECRET);
    expect(JSON.stringify(r)).not.toContain('Zelda');
    return r;
  }

  it('识别列（提案原文的例子）：只回显表头和列字母', () => {
    const r = rejectedWith(`grade,student_name,country\n9,${SECRET},US\n`, 'identifying_column');
    expect(r.params).toEqual({ columns: [{ header: 'student_name', letter: 'B' }] });
  });

  it('提案列出的表头变体都按识别列拒绝', () => {
    for (const h of ['Student Name', 'school_name', 'E-mail', 'student_id', 'date_of_birth', 'studentName', '姓名', 'nombre', 'StudentName', 'fullname']) {
      const r = rejectedWith(`${h},grade\n${SECRET},9\n`, 'identifying_column');
      expect(r.params, h).toEqual({ columns: [{ header: h, letter: 'A' }] });
    }
  });

  it('多个识别列一起列出；识别列先于模板外的列检查', () => {
    const r = rejectedWith(`notes,grade,First Name,email\nx,9,${SECRET},z@example.com\n`, 'identifying_column');
    expect(r.params).toEqual({
      columns: [
        { header: 'First Name', letter: 'C' },
        { header: 'email', letter: 'D' },
      ],
    });
  });

  it('模板外的列（提案原文的例子，notes 在 J 列）；city 同样拒绝', () => {
    const r = rejectedWith(`${HEADER},notes\n9,13_17,US,CA,6,20,reliable,laptop,low_income,${SECRET}\n`, 'unknown_column');
    expect(r.params).toEqual({ columns: [{ header: 'notes', letter: 'J' }] });
    const city = rejectedWith(`grade,city,hobby\n9,${SECRET},x\n`, 'unknown_column');
    expect(city.params).toEqual({
      columns: [
        { header: 'city', letter: 'B' },
        { header: 'hobby', letter: 'C' },
      ],
    });
  });

  it('回显的表头最多 30 个字符', () => {
    const long = 'favourite subject in school this year';
    const r = rejectedWith(`grade,${long}\n9,${SECRET}\n`, 'identifying_column');
    expect(r.params).toEqual({ columns: [{ header: `${long.slice(0, 30)}…`, letter: 'B' }] });
  });

  it('一列模板列都没有（第一行可能就是数据）：连表头也不回显', () => {
    const r = rejectedWith(`${SECRET},9,US,CA\n${SECRET},10,US,NY\n`, 'no_template_columns');
    expect(r.params).toEqual({});
    // 第一行就算全是识别列的表头，也先按「没有模板列」拒绝，不回显。
    const named = rejectedWith(`student_name,email\n${SECRET},x@example.com\n`, 'no_template_columns');
    expect(named.params).toEqual({});
    expect(JSON.stringify(named)).not.toContain('student_name');
  });

  it('没有列名但有数据的列 → 拒绝；整列空的无名列（Excel 常带出）忽略', () => {
    const r = rejectedWith(`grade,,country\n9,${SECRET},US\n`, 'unnamed_column');
    expect(r.params).toEqual({ letters: ['B'] });
    const ok = expectOk(importRoster('grade,country,,\n9,US,,\n10,MX,,\n'));
    expect(ok.rows.map((x) => x.country)).toEqual(['US', 'MX']);
  });

  it('重复的列', () => {
    const r = rejectedWith(`grade,country,Grade\n9,US,${SECRET}\n`, 'duplicate_column');
    expect(r.params).toEqual({ duplicates: [{ column: 'grade', letters: ['A', 'C'] }] });
  });

  it('分号分隔 / 制表符分隔', () => {
    const semi = rejectedWith(`grade;country;state\n9;US;${SECRET}\n`, 'wrong_delimiter');
    expect(semi.params).toEqual({ delimiter: 'semicolon' });
    const tab = rejectedWith(`grade\tcountry\n9\t${SECRET}\n`, 'wrong_delimiter');
    expect(tab.params).toEqual({ delimiter: 'tab' });
  });

  it('不是 UTF-8（解码出 U+FFFD）；UTF-16 读出来带 NUL', () => {
    const r = rejectedWith(`grade,country\n9,${SECRET}�\n`, 'not_utf8');
    expect(r.params).toEqual({});
    rejectedWith(`g\u0000r\u0000a\u0000d\u0000e\u0000\n${SECRET}`, 'not_utf8');
  });

  it('引号没闭合：只给行号', () => {
    const r = rejectedWith(`grade,state\n9,"${SECRET}\n10,ON\n`, 'unclosed_quote');
    expect(r.params).toEqual({ row: 2 });
  });

  it('空文件 / 只有空行 → 没有表头', () => {
    rejectedWith('', 'empty_file');
    rejectedWith('\n\n,,,\n', 'empty_file');
    rejectedWith('﻿', 'empty_file');
  });

  it('有表头但没有学生行（空模板也是这样）', () => {
    rejectedWith(`${HEADER}\n`, 'no_student_rows');
    rejectedWith(`${HEADER}\n,,,,,,,,\n\n`, 'no_student_rows');
    expect(expectRejected(importRoster(templateCsv())).code).toBe('no_student_rows');
  });

  it('超过 2,000 名学生；正好 2,000 名可以', () => {
    const exact = `${HEADER}\n${Array.from({ length: MAX_STUDENT_ROWS }, () => line({ grade: '9', country: 'US' })).join('\n')}\n`;
    expect(expectOk(importRoster(exact)).rows).toHaveLength(2000);
    const over = `grade,state\n${Array.from({ length: MAX_STUDENT_ROWS + 1 }, () => `9,"${SECRET}"`).join('\n')}\n`;
    const r = rejectedWith(over, 'too_many_rows');
    expect(r.params).toEqual({ count: 2001, max_rows: 2000 });
  });

  it('文本超过 1 MB 时 importRoster 也拒绝', () => {
    const big = `grade,state\n${`9,${SECRET}\n`.repeat(Math.ceil(MAX_FILE_BYTES / 15) + 10)}`;
    expect(big.length).toBeGreaterThan(MAX_FILE_BYTES);
    const r = rejectedWith(big, 'file_too_large');
    expect(r.params).toEqual({ max_bytes: MAX_FILE_BYTES, max_rows: MAX_STUDENT_ROWS });
  });
});

describe('checkRosterFile（读文件之前）', () => {
  it('.csv（不分大小写）且不超过 1 MB → 放行', () => {
    expect(checkRosterFile({ name: 'roster.csv', size: 1000 })).toBeNull();
    expect(checkRosterFile({ name: 'ROSTER.CSV ', size: MAX_FILE_BYTES })).toBeNull();
  });

  it('不是 .csv、超过 1 MB → 拒绝；不回显文件名（可能带学生姓名）', () => {
    const xlsx = checkRosterFile({ name: 'Zelda_Quokka_roster.xlsx', size: 1000 });
    expect(xlsx).toMatchObject({ status: 'rejected', code: 'not_csv', params: {} });
    expect(JSON.stringify(xlsx)).not.toContain('Zelda');
    expect(checkRosterFile({ name: 'roster.csv.txt', size: 10 })?.code).toBe('not_csv');
    const big = checkRosterFile({ name: 'Zelda.csv', size: MAX_FILE_BYTES + 1 });
    expect(big).toMatchObject({ status: 'rejected', code: 'file_too_large', params: { max_bytes: MAX_FILE_BYTES, max_rows: MAX_STUDENT_ROWS } });
    expect(JSON.stringify(big)).not.toContain('Zelda');
  });
});

describe('行号 = 表格里看到的行号', () => {
  it('表头第 1 行，第一名学生第 2 行；跳过的空行照样占行号', () => {
    const text = [HEADER, line({ grade: '9' }), '', ',,,,,,,,', line({ grade: '10' })].join('\n') + '\n';
    const r = expectOk(importRoster(text));
    expect(r.rows.map((x) => x.row)).toEqual([2, 5]);
    expect(r.summary).toMatchObject({ student_rows: 2, blank_rows_skipped: 2 });
    expect(r.notices[1]).toEqual({ code: 'blank_rows_skipped', params: { count: 2 } });
    const bad = [HEADER, line({ grade: '9' }), '', '', line({ grade: 'x' })].join('\r\n');
    expect(expectRowErrors(importRoster(bad)).errors.map((e) => e.row)).toEqual([5]);
  });

  it('表头前面有空行时，表头不在第 1 行，学生行号照样跟着表格走', () => {
    const r = expectOk(importRoster(`\n\n${HEADER}\n${line({ grade: '9' })}\n`));
    expect(r.rows[0].row).toBe(4);
  });

  it('引号里的换行不另算一行', () => {
    const text = [HEADER, line({ transport: 'bus\nstop' }), line({ transport: 'car' })].join('\n');
    const errors = expectRowErrors(importRoster(text)).errors;
    expect(errors.map((e) => [e.row, e.params])).toEqual([
      [2, { value: 'bus stop' }],
      [3, { value: 'car' }],
    ]);
  });
});

describe('错误排序与汇总', () => {
  it('一次列出全部问题，按行号、再按模板列顺序（和文件里的列顺序无关）；汇总问题数与行数', () => {
    // 文件里的列顺序故意打乱：transport 在 grade 前面。
    const text = [
      'transport,devices,grade,country,state',
      'reliable,phone,9,US,CA', // 第 2 行：devices
      'bus,laptop,11th,US,California', // 第 3 行：grade、state、transport
      'none,none,10,,', // 第 4 行：没问题
      'car,,ten,,ON', // 第 5 行：grade、state、transport
    ].join('\n');
    const r = expectRowErrors(importRoster(text));
    expect(r.errors.map((e) => [e.row, e.column, e.code])).toEqual([
      [2, 'devices', 'device_invalid'],
      [3, 'grade', 'grade_invalid'],
      [3, 'state', 'state_us_name'],
      [3, 'transport', 'transport_invalid'],
      [5, 'grade', 'grade_invalid'],
      [5, 'state', 'state_without_country'],
      [5, 'transport', 'transport_invalid'],
    ]);
    expect(r.problem_count).toBe(7);
    expect(r.rows_affected).toBe(3);
    expect(r.student_rows).toBe(4);
    expect(Object.keys(r).sort()).toEqual(['errors', 'problem_count', 'rows_affected', 'status', 'student_rows']);
  });

  it('只有一个问题', () => {
    const r = expectRowErrors(importRoster(file({ grade: 'x' })));
    expect([r.problem_count, r.rows_affected, r.student_rows]).toEqual([1, 1, 1]);
  });

  it('提案第 3 节的 4 个例子：行号、列、代码、参数（英文原文在 app/organizer/import/present.test.ts 核对）', () => {
    const rows: Cells[] = Array.from({ length: 30 }, () => ({ grade: '9', country: 'US', state: 'CA' }));
    rows[12] = { grade: '11th', transport: 'bus' }; // 第 14 行
    rows[18] = { state: 'NY' }; // 第 20 行
    rows[29] = { country: 'US', state: 'California' }; // 第 31 行
    const r = expectRowErrors(importRoster(file(...rows)));
    expect(r.errors).toEqual([
      { row: 14, column: 'grade', code: 'grade_invalid', params: { value: '11th', suggested: 11 } },
      { row: 14, column: 'transport', code: 'transport_invalid', params: { value: 'bus' } },
      { row: 20, column: 'state', code: 'state_without_country', params: {} },
      { row: 31, column: 'state', code: 'state_us_name', params: { value: 'California', code: 'CA' } },
    ]);
    expect([r.problem_count, r.rows_affected]).toEqual([4, 3]);
  });
});

describe('单元格个数和表头对不上', () => {
  it('多了或少了 → 这一行报一条（column 为 null，不尝试对齐），其他行照常校验', () => {
    const text = [HEADER, '9,13_17,US,CA,6,20,reliable,laptop', '9,13_17,US,CA,6,20,reliable,laptop,low_income,extra', line({ grade: '0' }), line({ grade: '9' })].join('\n');
    const r = expectRowErrors(importRoster(text));
    expect(r.errors.map((e) => [e.row, e.column, e.code, e.params])).toEqual([
      [2, null, 'cell_count_mismatch', { expected: 9, actual: 8 }],
      [3, null, 'cell_count_mismatch', { expected: 9, actual: 10 }],
      [4, 'grade', 'grade_invalid', { value: '0', suggested: null }],
    ]);
  });

  it('没加引号的「1,200」多出一格 → 报单元格个数，不把 200 挪到下一列', () => {
    const r = expectRowErrors(importRoster(`grade,budget_usd,transport\n9,1,200,reliable\n`));
    expect(r.errors.map((e) => e.code)).toEqual(['cell_count_mismatch']);
  });

  it('比表头多出来的格子全是空的（含空白、零宽字符）→ 忽略；多出来的格子有值才报，actual = 到最后一个有值的格子', () => {
    const ok = expectOk(importRoster(`grade,country\n9,US,,,\n10,MX, ,​\n`));
    expect(ok.rows.map((x) => [x.grade, x.country])).toEqual([
      [9, 'US'],
      [10, 'MX'],
    ]);
    const bad = expectRowErrors(importRoster(`grade,country\n9,US,,x,,\n10\n`));
    expect(bad.errors.map((e) => [e.row, e.code, e.params])).toEqual([
      [2, 'cell_count_mismatch', { expected: 2, actual: 4 }],
      [3, 'cell_count_mismatch', { expected: 2, actual: 1 }],
    ]);
  });
});

describe('表头宽度（到最后一个有值的格子为止）', () => {
  /** grade 在 A 列、country 在第 width 列，中间是没有列名的空列。 */
  const wide = (width: number) => ({
    header: ['grade', ...Array<string>(width - 2).fill(''), 'country'].join(','),
    row: ['9', ...Array<string>(width - 2).fill(''), 'US'].join(','),
  });

  it(`表头超过 ${MAX_HEADER_CELLS} 格 → 整份拒绝（只给格数）；正好 ${MAX_HEADER_CELLS} 格可以`, () => {
    const over = wide(MAX_HEADER_CELLS + 1);
    const r = expectRejected(importRoster(`${over.header}\n${over.row}\n`));
    expect(r).toEqual({ status: 'rejected', code: 'too_many_columns', params: { count: MAX_HEADER_CELLS + 1, max_columns: MAX_HEADER_CELLS } });
    const exact = wide(MAX_HEADER_CELLS);
    expect(expectOk(importRoster(`${exact.header}\n${exact.row}\n`)).rows[0]).toMatchObject({ grade: 9, country: 'US' });
  });

  it('表头后面补的空格子（Excel 常这样）不算宽度，也不让每一行都变成「单元格个数不对」', () => {
    const r = expectOk(importRoster(`grade,country${','.repeat(500)}\n9,US\n10,MX,,\n`));
    expect(r.rows.map((x) => [x.row, x.grade, x.country])).toEqual([
      [2, 9, 'US'],
      [3, 10, 'MX'],
    ]);
    // 很长的空尾巴（50 万格）同样不算，而且很快。
    const text = `grade${','.repeat(500_000)}\n${'9\n'.repeat(1000)}`;
    expect(text.length).toBeLessThan(MAX_FILE_BYTES);
    const started = performance.now();
    expect(expectOk(importRoster(text)).rows).toHaveLength(1000);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('表头尾巴后面的数据：那一行多出有值的格子 → 单元格个数不对（不回显内容）', () => {
    const r = expectRowErrors(importRoster(`grade,,,\n9,,,${SECRET}\n`));
    expect(r.errors).toEqual([{ row: 2, column: null, code: 'cell_count_mismatch', params: { expected: 1, actual: 4 } }]);
    expect(JSON.stringify(r)).not.toContain('Zelda');
  });

  it('构造的超宽表头（25 万个有值的格子）和很多行：很快拒绝，不逐行扫', () => {
    const text = `grade,${'x,'.repeat(250_000)}\n${'9\n'.repeat(1000)}`;
    expect(text.length).toBeLessThan(MAX_FILE_BYTES);
    const started = performance.now();
    const r = expectRejected(importRoster(text));
    expect(r.code).toBe('too_many_columns');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('没有列名的列只扫学生行', () => {
  it('上百万个空行（1 MB 以内）：很快导入，跳过的空行照数', () => {
    const lines = 1_000_000;
    const text = `grade,,country\n9,,US\n${'\n'.repeat(lines)}10,,MX\n`;
    expect(text.length).toBeLessThan(MAX_FILE_BYTES);
    const started = performance.now();
    const r = expectOk(importRoster(text));
    expect(performance.now() - started).toBeLessThan(2000);
    expect(r.rows.map((x) => [x.grade, x.country])).toEqual([
      [9, 'US'],
      [10, 'MX'],
    ]);
    expect(r.summary.blank_rows_skipped).toBe(lines);
  });

  it('学生行里没有列名的列有值 → 整份拒绝；同一份文件超过 2,000 行时先报行数', () => {
    expect(expectRejected(importRoster(`grade,,country\n9,${SECRET},US\n`)).params).toEqual({ letters: ['B'] });
    const many = `grade,,country\n${'9,,US\n'.repeat(MAX_STUDENT_ROWS)}9,${SECRET},US\n`;
    expect(expectRejected(importRoster(many)).code).toBe('too_many_rows');
  });
});

describe('看不见的字符（零宽 / 双向控制）', () => {
  it('表头里的零宽字符、BOM、双向控制字符去掉后再匹配模板列名', () => {
    const r = expectOk(importRoster(`gra​de,⁦country⁩,﻿state‏\n9,US,CA\n`));
    expect(r.rows[0]).toMatchObject({ grade: 9, country: 'US', state: 'CA' });
  });

  it('回显的表头不带这些字符；只有零宽字符的表头格 = 没有列名', () => {
    const r = expectRejected(importRoster(`grade,‮student_name‬\n9,${SECRET}\n`));
    expect(r.params).toEqual({ columns: [{ header: 'student_name', letter: 'B' }] });
    expect(expectOk(importRoster('grade,​\n9,\n')).rows).toHaveLength(1);
    // 只有零宽字符的表头格在表头末尾：不算宽度，那一行多出有值的格子 → 单元格个数不对。
    expect(expectRowErrors(importRoster(`grade,${ZWSP}\n9,${SECRET}\n`)).errors.map((e) => [e.code, e.params])).toEqual([
      ['cell_count_mismatch', { expected: 1, actual: 2 }],
    ]);
    // 在中间：没有列名的列，有值 → 整份拒绝。
    expect(expectRejected(importRoster(`grade,${ZWSP},country\n9,${SECRET},US\n`)).code).toBe('unnamed_column');
  });

  it('单元格首尾的零宽字符去掉（US​ 是 US）；回显的值不带这些字符', () => {
    expect(rowOf({ country: 'US​', state: '﻿CA' })).toMatchObject({ country: 'US', state: 'CA' });
    expect(errorsOf({ transport: 'b‮us' })[0].params).toEqual({ value: 'bus' });
  });
});

describe('单元格中间的看不见的字符（U+00AD、U+061C、U+180E、零宽字符……）', () => {
  it('校验前去掉：lap<ZWSP>top 就是 laptop，不报一个看起来一模一样的错', () => {
    expect(
      rowOf({
        grade: `1${ZWSP}0`,
        age_band: `13${SHY}_17`,
        country: `U${ALM}S`,
        state: `C${MVS}A`,
        hours_per_week: `6${ZWSP}`,
        budget_usd: `2${SHY}0`,
        transport: `reli${SHY}able`,
        devices: `lap${ZWSP}top;home${ZWNJ}_internet`,
        self_reported_status: `low${ZWSP}_income`,
      }),
    ).toEqual({
      row: 2,
      grade: 10,
      age_band: '13_17',
      country: 'US',
      state: 'CA',
      hours_per_week_available: 6,
      budget_usd: 20,
      transport_level: 'reliable',
      devices: ['laptop', 'home_internet'],
      statuses: ['low_income'],
    });
  });

  it('占位词、加拿大省代码也按去掉后的值查', () => {
    expect(codesOf({ country: 'CA', state: `n${ZWSP}/a` })).toEqual([['state', 'state_placeholder']]);
    expect(codesOf({ country: 'CA', state: `W${SHY}A` })).toEqual([['state', 'state_us_code_in_canada']]);
    expect(rowOf({ country: 'CA', state: `O${ZWSP}N` }).state).toBe('ON');
  });

  it('非美国的州 / 省名称只去掉首尾（原样存），中间的不动', () => {
    expect(rowOf({ country: 'CA', state: `${SHY}Ontario${MVS}` }).state).toBe('Ontario');
    expect(errorsOf({ country: 'CA', state: `On${ZWSP}tario` })[0]).toMatchObject({ code: 'state_invalid', params: { value: 'Ontario' } });
  });

  it('回显的值不带这些字符', () => {
    expect(errorsOf({ transport: `b${SHY}${ALM}${MVS}x` })[0].params).toEqual({ value: 'bx' });
  });
});

describe('州的占位词（审阅后补充）与 NA', () => {
  it('n.a.、unk、tbc、not sure、desconocido、no se、no sé → 报错，请留空', () => {
    for (const word of ['n.a.', 'N.A.', 'unk', 'TBC', 'Not sure', 'desconocido', 'No se', 'no sé', 'NO SÉ']) {
      expect(codesOf({ country: 'MX', state: word }), word).toEqual([['state', 'state_placeholder']]);
    }
  });

  it('country = NA 是纳米比亚的 ISO 代码，照收', () => {
    expect(rowOf({ country: 'NA' }).country).toBe('NA');
    expect(rowOf({ country: 'na', state: 'Khomas' })).toMatchObject({ country: 'NA', state: 'Khomas' });
  });
});

describe('文件格式细节', () => {
  it('BOM、CRLF、引号字段都能导入', () => {
    const text = `﻿${HEADER}\r\n"9","13_17","US","CA","6","20","reliable","laptop;tablet","low_income"\r\n`;
    const r = expectOk(importRoster(text));
    expect(r.rows[0]).toMatchObject({ grade: 9, devices: ['laptop', 'tablet'], statuses: ['low_income'] });
  });

  it('同样的输入永远得到同样的结果', () => {
    const text = exampleCsv();
    expect(importRoster(text)).toEqual(importRoster(text));
  });
});

describe('模板与示例文件', () => {
  it('空模板只有表头，按 COLUMNS 的顺序', () => {
    expect(templateCsv()).toBe(`${COLUMNS.map((c) => c.name).join(',')}\r\n`);
  });

  it('示例文件（12 行虚构数据）导入成功，覆盖留空、none、多值列表、非美国的行、under_13', () => {
    const r = expectOk(importRoster(exampleCsv()));
    expect(r.rows).toHaveLength(12);
    expect(r.rows.map((x) => x.row)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(r.summary.missing_columns).toEqual([]);
    expect(r.summary.blank_rows_skipped).toBe(0);
    expect(r.rows.some((x) => Array.isArray(x.devices) && x.devices.length === 0)).toBe(true);
    expect(r.rows.some((x) => x.devices === null)).toBe(true);
    expect(r.rows.some((x) => (x.devices?.length ?? 0) > 1)).toBe(true);
    expect(r.rows.some((x) => (x.statuses?.length ?? 0) > 1)).toBe(true);
    expect(r.rows.some((x) => x.statuses === null)).toBe(true);
    expect(r.rows.some((x) => x.transport_level === 'none')).toBe(true);
    expect(r.rows.some((x) => x.budget_usd === 0)).toBe(true);
    expect(r.rows.some((x) => x.country !== null && x.country !== 'US' && x.state !== null)).toBe(true);
    expect(r.rows.some((x) => x.country === null)).toBe(true);
    expect(r.rows.some((x) => x.age_band === 'under_13')).toBe(true);
    for (const name of COLUMN_NAMES) expect(r.summary.blank_cells[name], name).toBeGreaterThanOrEqual(0);
    expect(r.summary.blank_cells.grade).toBe(2);
    expect(r.notices).toEqual([{ code: 'student_rows', params: { count: 12 } }]);
    expect(Object.keys(r).sort()).toEqual(['notices', 'rows', 'status', 'summary']);
  });

  it('列定义：9 列、列名唯一、字段唯一；枚举列有取值清单，数字列有范围；只有结构化的部分（没有英文说明）', () => {
    expect(COLUMNS).toHaveLength(9);
    expect(new Set(COLUMNS.map((c) => c.name)).size).toBe(9);
    expect(new Set(COLUMNS.map((c) => c.field)).size).toBe(9);
    for (const c of COLUMNS) {
      expect(Object.keys(c).sort(), c.name).toEqual(['field', 'multiple', 'name', 'range', 'values']);
      expect(c.values === null || c.values.length > 0, c.name).toBe(true);
    }
    expect(COLUMNS.filter((c) => c.range !== null).map((c) => c.name)).toEqual(['grade', 'hours_per_week', 'budget_usd']);
    expect(COLUMNS.filter((c) => c.multiple).map((c) => c.name)).toEqual(['devices', 'self_reported_status']);
  });

  it('美国州代码表：50 个州 + 6 个特区 / 属地（US_NON_STATE_CODES）', () => {
    expect(Object.keys(US_STATES)).toHaveLength(56);
    expect(US_NON_STATE_CODES).toHaveLength(6);
    for (const code of US_NON_STATE_CODES) expect(Object.prototype.hasOwnProperty.call(US_STATES, code), code).toBe(true);
  });

  it('代码清单：14 种整份拒绝、20 种行内错误、6 种提示，互不重复', () => {
    expect(REJECTION_CODES).toHaveLength(14);
    expect(ROW_ERROR_CODES).toHaveLength(20);
    expect(NOTICE_CODES).toHaveLength(6);
    const all = [...REJECTION_CODES, ...ROW_ERROR_CODES, ...NOTICE_CODES];
    expect(new Set(all).size).toBe(all.length);
  });
});

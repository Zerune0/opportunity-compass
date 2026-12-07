/**
 * 导入页的呈现层（./present）与页面（./import-page）：
 * - lib 的每个代码（整份拒绝、行内错误、提示）都有对应的文字；
 * - 每一行的参数正好填满模板的占位符，类型与 ./messages.meta 的示例一致，渲染后没有剩下的 {…}；
 * - 目录里每个键都用得上（呈现层产生，或页面源码直接用）；
 * - 提案原文逐字对得上（识别列、模板外的列、第 3 节的 4 个行内错误例子、导入成功的标题）；
 * - 结果区只有汇总，不显示单个学生、不按取值分组；拒绝时不出现任何数据单元格的内容；
 * - 页面渲染出来的每段文字、每个 aria-label 都来自目录（或是列名、数字这类机器值）；
 * - 源码守卫：不碰网络、console、时钟和随机数，浏览器存储只经 lib/store（C2：保存导入的名单）；页面不 import messages.meta。
 * C2 的两份报告（../imported/）的有参数的文字也并进这里的目录检查（../imported/test-lines 的 importedReportLines）；
 * C3 的机会盲点报告（../blind-spots/）同样（../blind-spots/test-lines 的 blindSpotReportLines）。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  COLUMN_NAMES,
  MAX_FILE_BYTES,
  MAX_HEADER_CELLS,
  MAX_STUDENT_ROWS,
  MIN_GROUP_SIZE,
  NOTICE_CODES,
  REJECTION_CODES,
  ROW_ERROR_CODES,
  ROW_ERRORS_SHOWN,
  columnDef,
  exampleCsv,
  importRoster,
  templateCsv,
  type ColumnName,
  type ImportNotice,
  type ImportRejection,
  type ImportResult,
  type NoticeCode,
  type NoticeParams,
  type RejectionCode,
  type RejectionParams,
  type RowError,
  type RowErrorCode,
  type RowErrorParams,
} from '@/lib/organizer-import';
import type { OrganizerImportRecord } from '@/lib/types';
import { dictionaries } from '@/messages/catalog';
import { blindSpotReportLines } from '../blind-spots/test-lines';
import { cloudPageLines } from '../cloud/test-lines';
import { importedReportLines } from '../imported/test-lines';
import ImportPage, { ImportResultArea, type ImportOutcome, type SavedList } from './import-page';
import { IMPORT_MESSAGES, type ImportMessageKey } from './messages.en';
import { IMPORT_MESSAGE_META } from './messages.meta';
import {
  CSV_MIME_TYPE,
  TRANSPORT_NONE,
  columnGuide,
  columnRules,
  downloadStartedLine,
  exampleStudentCount,
  fileHintLine,
  formatImportMessage,
  presentNotice,
  presentRejection,
  bandLine,
  bandsRuleLine,
  presentResult,
  presentRowError,
  readFailedView,
  rosterDownloads,
  savedListView,
  savedUnchangedLine,
  loadedListLine,
  type ImportLine,
  type ResultView,
} from './present';
import type { ImportText } from './text';

const render = (line: ImportLine): string => formatImportMessage(line.key, line.values);
const PLACEHOLDER = /\{(\w+)\}/g;
const placeholdersOf = (template: string): string[] => [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]))];

/** 测试用的数据单元格内容：任何结果区里都不得出现它。 */
const SECRET = 'Zelda Quokka';

// ───────────────────────────── 每个代码的样例参数（类型保证一个代码不漏） ─────────────────────────────

const REJECTION_FIXTURES: { [C in RejectionCode]: RejectionParams[C][] } = {
  not_csv: [{}],
  file_too_large: [{ max_bytes: MAX_FILE_BYTES, max_rows: MAX_STUDENT_ROWS }],
  not_utf8: [{}],
  unclosed_quote: [{ row: 14 }],
  empty_file: [{}],
  wrong_delimiter: [{ delimiter: 'semicolon' }, { delimiter: 'tab' }],
  no_template_columns: [{}],
  identifying_column: [
    { columns: [{ header: 'student_name', letter: 'B' }] },
    { columns: [{ header: 'First Name', letter: 'C' }, { header: 'email', letter: 'D' }] },
  ],
  unknown_column: [
    { columns: [{ header: 'notes', letter: 'J' }] },
    { columns: [{ header: 'city', letter: 'B' }, { header: 'hobby', letter: 'C' }] },
  ],
  unnamed_column: [{ letters: ['B'] }, { letters: ['B', 'E'] }],
  duplicate_column: [{ duplicates: [{ column: 'grade', letters: ['A', 'C'] }, { column: 'state', letters: ['D', 'F', 'G'] }] }],
  no_student_rows: [{}],
  too_many_rows: [{ count: 2001, max_rows: MAX_STUDENT_ROWS }],
  too_many_columns: [{ count: 512, max_columns: MAX_HEADER_CELLS }],
};

type RowFixture<C extends RowErrorCode> = { column: ColumnName | null; params: RowErrorParams[C] };
const GRADES_1_TO_12 = Array.from({ length: 12 }, (_, i) => i + 1);

const ROW_ERROR_FIXTURES: { [C in RowErrorCode]: RowFixture<C>[] } = {
  cell_count_mismatch: [
    { column: null, params: { expected: 9, actual: 8 } },
    { column: null, params: { expected: 9, actual: 1 } },
  ],
  grade_invalid: [
    { column: 'grade', params: { value: 'K', suggested: null } },
    ...GRADES_1_TO_12.map((g) => ({ column: 'grade' as const, params: { value: `${g}th`, suggested: g } })),
  ],
  age_band_invalid: [
    { column: 'age_band', params: { value: 'teen', suggested: null } },
    { column: 'age_band', params: { value: '13-17', suggested: '13_17' } },
  ],
  country_invalid: [
    { column: 'country', params: { value: 'Mexico', suggested: null } },
    { column: 'country', params: { value: 'USA', suggested: 'US' } },
  ],
  country_not_iso: [{ column: 'country', params: { value: 'UK', suggested: 'GB' } }],
  state_without_country: [{ column: 'state', params: {} }],
  state_placeholder: [{ column: 'state', params: { value: 'N/A' } }],
  state_us_code_in_canada: [{ column: 'state', params: { value: 'WA' } }],
  state_us_name: [{ column: 'state', params: { value: 'California', code: 'CA' } }],
  state_us_invalid: [{ column: 'state', params: { value: 'ZZ' } }],
  state_invalid: [{ column: 'state', params: { value: '12345' } }],
  hours_invalid: [
    { column: 'hours_per_week', params: { value: 'ten', suggested: null } },
    { column: 'hours_per_week', params: { value: '10 hrs', suggested: '10' } },
  ],
  budget_invalid: [
    { column: 'budget_usd', params: { value: 'lots', suggested: null } },
    { column: 'budget_usd', params: { value: '$1,200', suggested: '1200' } },
  ],
  transport_invalid: [{ column: 'transport', params: { value: 'bus' } }],
  list_uses_commas: [{ column: 'devices', params: { value: 'laptop, tablet' } }],
  list_empty: [{ column: 'self_reported_status', params: { value: '; ;' } }],
  device_invalid: [{ column: 'devices', params: { value: 'phone' } }],
  devices_none_mixed: [{ column: 'devices', params: {} }],
  status_invalid: [{ column: 'self_reported_status', params: { value: 'poor' } }],
  status_none: [{ column: 'self_reported_status', params: {} }],
};

const NOTICE_FIXTURES: { [C in NoticeCode]: NoticeParams[C][] } = {
  import_ok: [{}],
  student_rows: [{ count: 12 }, { count: 1 }],
  blank_rows_skipped: [{ count: 2 }],
  missing_columns: [{ columns: ['transport'] }, { columns: ['transport', 'devices'] }],
  row_errors_summary: [{ problems: 12, rows: 7 }],
  more_problems: [{ count: 38 }],
};

const rejectionsOf = (code: RejectionCode): ImportRejection[] =>
  (REJECTION_FIXTURES[code] as RejectionParams[RejectionCode][]).map((params) => ({ code, params }) as ImportRejection);
const rowErrorsOf = (code: RowErrorCode): RowError[] =>
  (ROW_ERROR_FIXTURES[code] as RowFixture<RowErrorCode>[]).map(({ column, params }) => ({ row: 14, column, code, params }) as RowError);
const noticesOf = (code: NoticeCode): ImportNotice[] =>
  (NOTICE_FIXTURES[code] as NoticeParams[NoticeCode][]).map((params) => ({ code, params }) as ImportNotice);

// ───────────────────────────── 一些真实的导入结果 ─────────────────────────────

const HEADER = COLUMN_NAMES.join(',');
const rowLine = (cells: Partial<Record<ColumnName, string>>) => COLUMN_NAMES.map((n) => cells[n] ?? '').join(',');

/**
 * 30 名学生、4 列：grade 留空 10 人（显示 10）、age_band 一个都不空（显示 0）、country 留空 25 人
 * （其余只有 5 人 → 不显示）、hours_per_week 留空 3 人（不显示）；文件里没有的 5 列每人都未知（显示 30）。
 */
const THIRTY_COLUMNS = 'grade,age_band,country,hours_per_week';
const THIRTY = `${THIRTY_COLUMNS}\n${Array.from({ length: 30 }, (_, i) =>
  [i < 10 ? '' : '9', '13_17', i < 25 ? '' : 'MX', i < 3 ? '' : '5'].join(','),
).join('\n')}\n`;

const REAL_RESULTS: ImportResult[] = [
  importRoster(exampleCsv()),
  importRoster(THIRTY),
  importRoster('grade\n9\n10\n\n'),
  importRoster(`grade,student_name,country\n9,${SECRET},US\n`),
  importRoster(`${HEADER}\n${rowLine({ grade: '11th', transport: 'bus' })}\n${rowLine({ state: 'NY' })}\n9,13_17,US,CA,6,20\n`),
  importRoster(`grade\n${'x\n'.repeat(ROW_ERRORS_SHOWN + 50)}`),
  importRoster(templateCsv()),
];

function linesOfView(view: ResultView): ImportLine[] {
  switch (view.kind) {
    case 'rejected':
      return [view.title, ...view.lines];
    case 'row_errors':
      return [view.title, view.summary, ...view.rows.map((r) => r.problem), ...(view.more ? [view.more] : [])];
    case 'ok':
      return [
        view.title,
        ...view.notices,
        ...(view.blankCells.kind === 'table' ? [view.blankCells.bands, ...view.blankCells.rows.map((r) => bandLine(r.count))] : [view.blankCells.reason]),
        ...(view.smallList ? [view.smallList] : []),
      ];
  }
}

/**
 * 呈现层能产生的全部行，包括经文字函数 t 嵌进句子的那些（列表项 import.header_ref、年级名称）：
 * 传入一个会记下每次调用的 t。
 */
function corpus(): ImportLine[] {
  const nested: ImportLine[] = [];
  const t: ImportText = (key, values = {}) => {
    nested.push({ key, values });
    return formatImportMessage(key, values);
  };
  const lines = [
    ...REJECTION_CODES.flatMap((code) => rejectionsOf(code).flatMap((r) => presentRejection(r, t))),
    ...ROW_ERROR_CODES.flatMap((code) => rowErrorsOf(code).map((e) => presentRowError(e, t))),
    ...NOTICE_CODES.flatMap((code) => noticesOf(code).map(presentNotice)),
    ...REAL_RESULTS.flatMap((r) => linesOfView(presentResult(r, t))),
    ...linesOfView(readFailedView()),
    ...columnGuide().flatMap((c) => [c.help, c.allowed]),
    ...columnRules(),
    fileHintLine(),
    ...rosterDownloads().map((d) => d.label),
    downloadStartedLine('opportunity-compass-roster-template.csv'),
    ...SAVED_RECORDS.flatMap((r) => [...savedLinesOf(r), savedUnchangedLine(r), loadedListLine(r)]),
    // C2：导入名单上的两份报告。
    ...importedReportLines(t),
    // C3：机会盲点报告。
    ...blindSpotReportLines(t),
    // C6：主办方云端页。
    ...cloudPageLines(t),
  ];
  return [...lines, ...nested];
}

/** 保存在本机的名单（C2）：打开导入页时读到的。 */
const okRows = (text: string) => {
  const r = importRoster(text);
  if (r.status !== 'ok') throw new Error('expected ok');
  return r.rows;
};
const SAVED_RECORDS: OrganizerImportRecord[] = [
  { imported_on: '2026-11-30', rows: okRows(exampleCsv()) },
  { imported_on: '2026-12-01', rows: okRows(THIRTY) },
  { imported_on: '2026-12-01', rows: okRows('grade\n9\n10\n') },
];

function savedLinesOf(record: OrganizerImportRecord): ImportLine[] {
  const v = savedListView(record);
  return [v.title, ...v.notices, ...(v.blankCells.kind === 'table' ? [v.blankCells.bands, ...v.blankCells.rows.map((r) => bandLine(r.count))] : [v.blankCells.reason]), ...(v.smallList ? [v.smallList] : [])];
}

// ───────────────────────────── 每个代码都有文字 ─────────────────────────────

describe('lib 的每个代码都有文字', () => {
  it('整份拒绝：每个代码至少一行，键都在目录里', () => {
    for (const code of REJECTION_CODES) {
      for (const r of rejectionsOf(code)) {
        const lines = presentRejection(r);
        expect(lines.length, code).toBeGreaterThan(0);
        for (const line of lines) expect(IMPORT_MESSAGES[line.key], code).toBeTypeOf('string');
      }
    }
  });

  it('行内错误：每个代码一行「Problem」文字，键在 import.row.* 下', () => {
    for (const code of ROW_ERROR_CODES) {
      for (const e of rowErrorsOf(code)) expect(presentRowError(e).key.startsWith(`import.row.${code}`), code).toBe(true);
    }
  });

  it('提示：每个代码一行，键是 import.notice.<code>', () => {
    for (const code of NOTICE_CODES) for (const n of noticesOf(code)) expect(presentNotice(n).key).toBe(`import.notice.${code}`);
  });
});

describe('参数正好填满占位符，类型与示例一致', () => {
  const lines = corpus();

  it('每一行：参数名 = 模板的占位符；类型与 messages.meta 的示例相同；渲染后没有剩下的 {…}', () => {
    for (const line of lines) {
      const template = IMPORT_MESSAGES[line.key];
      expect(Object.keys(line.values).sort(), line.key).toEqual(placeholdersOf(template).sort());
      const sample = IMPORT_MESSAGE_META[line.key].sample;
      for (const [name, value] of Object.entries(line.values)) {
        expect(typeof value, `${line.key} ${name}`).toBe(typeof sample[name]);
        if (typeof value === 'number') expect(Number.isFinite(value), `${line.key} ${name}`).toBe(true);
      }
      expect(render(line), line.key).not.toMatch(/\{\w+\}/);
    }
  });

  it('有占位符的键都由呈现层产生（页面上不会有人手拼参数）', () => {
    const produced = new Set(lines.map((l) => l.key));
    const withParams = (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter((k) => placeholdersOf(IMPORT_MESSAGES[k]).length > 0);
    expect(withParams.filter((k) => !produced.has(k))).toEqual([]);
  });

  it('嵌进句子的键也由呈现层产生：import.header_ref 与 12 个年级名称', () => {
    const produced = new Set<string>(lines.map((l) => l.key));
    expect(produced.has('import.header_ref')).toBe(true);
    for (const g of GRADES_1_TO_12) expect(produced.has(`import.grade_name.${g}`), String(g)).toBe(true);
  });

  it('目录里每个键都用得上：由呈现层产生，或页面源码直接引用', () => {
    const produced = new Set<string>(lines.map((l) => l.key));
    const sources = [
      './import-page.tsx',
      './page.tsx',
      './present.ts',
      '../page.tsx',
      '../barriers/page.tsx',
      '../what-if.tsx',
      // C2：导入名单上的两份报告与数据来源选择。
      '../imported/present.ts',
      '../imported/source-choice.tsx',
      '../imported/ui.tsx',
      '../imported/settings-form.tsx',
      '../imported/what-if-imported.tsx',
      '../imported/whatif-results.tsx',
      '../imported/barriers-imported.tsx',
      '../imported/barrier-tables.tsx',
      // C3：机会盲点报告与入口链接。
      '../blind-spots/page.tsx',
      '../blind-spots/blind-spots.tsx',
      '../blind-spots/report-view.tsx',
      '../blind-spots/present.ts',
      '../blind-spots/entry-link.tsx',
      // C6：主办方云端页与导入页上的入口链接。
      '../cloud/present.ts',
      '../cloud/cloud-view.tsx',
      '../cloud/cloud-page.tsx',
      '../cloud/entry-link.tsx',
      '../cloud/page.tsx',
    ].map((p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8'));
    const unused = (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter(
      (k) => !produced.has(k) && !sources.some((src) => src.includes(`"${k}"`) || src.includes(`'${k}'`)),
    );
    expect(unused).toEqual([]);
  });
});

// ───────────────────────────── 提案原文 ─────────────────────────────

describe('提案原文逐字对得上（审阅后：不叫用户「upload」，改成「choose」；state_without_country 改成整句）', () => {
  const viewText = (view: ResultView) => linesOfView(view).map(render).join('\n');

  it('识别列（第 2 节 A）', () => {
    const view = presentResult(importRoster(`grade,student_name,country\n9,${SECRET},US\n`));
    expect(viewText(view)).toBe(
      [
        'This file was not imported.',
        'It has a column that could identify a student: "student_name" (column B).',
        'Opportunity Compass does not accept names, schools, email addresses, phone numbers, home addresses, dates of birth or ID numbers in this list. Delete that column from your file and choose it again.',
        'Nothing from this file was saved or sent anywhere.',
      ].join('\n'),
    );
  });

  it('模板外的列（第 2 节 B，notes 在 J 列）', () => {
    const view = presentResult(importRoster(`${HEADER},notes\n9,13_17,US,CA,6,20,reliable,laptop,low_income,${SECRET}\n`));
    expect(viewText(view)).toBe(
      [
        'This file was not imported.',
        'It has a column that is not in the template: "notes" (column J).',
        'Only the nine template columns are accepted, so that nothing identifying is imported by accident. Delete that column, or download the template and copy your data into it.',
      ].join('\n'),
    );
  });

  it('第 3 节的 4 个行内错误例子（第 14、20、31 行；Row 栏 = 表格行号，Column 栏 = 模板列名）', () => {
    const rows = Array.from({ length: 30 }, () => rowLine({ grade: '9', country: 'US', state: 'CA' }));
    rows[12] = rowLine({ grade: '11th', transport: 'bus' }); // 第 14 行
    rows[18] = rowLine({ state: 'NY' }); // 第 20 行
    rows[29] = rowLine({ country: 'US', state: 'California' }); // 第 31 行
    const view = presentResult(importRoster(`${HEADER}\n${rows.join('\n')}\n`));
    if (view.kind !== 'row_errors') throw new Error('expected row_errors');
    expect(view.rows.map((r) => `Row ${r.row}, ${r.column}: ${render(r.problem)}`)).toEqual([
      'Row 14, grade: "11th" is not a whole number from 1 to 17. Use 11 for 11th grade, or leave the cell empty if you don\'t know.',
      'Row 14, transport: "bus" is not one of: reliable, limited, none. Leave the cell empty if you don\'t know.',
      'Row 20, state: State is filled in, but country is empty. Add the two-letter country code, or clear the state.',
      'Row 31, state: "California" is not a two-letter US state code. Use CA.',
    ]);
  });

  it('导入成功的标题', () => {
    const view = presentResult(importRoster(exampleCsv()));
    expect(render(view.title)).toBe('Your imported list — it stays in this browser and is never uploaded.');
  });
});

// ───────────────────────────── 呈现的细节 ─────────────────────────────

describe('整份拒绝', () => {
  it('几列时用列表（", " 连接）和复数的说明；表头与列字母原样', () => {
    const [first, rule] = presentRejection({ code: 'identifying_column', params: REJECTION_FIXTURES.identifying_column[1] });
    expect(render(first)).toBe('It has columns that could identify a student: "First Name" (column C), "email" (column D).');
    expect(render(rule)).toContain('Delete those columns from your file');
    const unnamed = presentRejection({ code: 'unnamed_column', params: { letters: ['B', 'E'] } });
    expect(unnamed.map(render)).toEqual([
      'Columns B, E have values but no column name. Only the nine template columns are accepted. Delete those columns, or download the template and copy your data into it.',
    ]);
    const dup = presentRejection({ code: 'duplicate_column', params: REJECTION_FIXTURES.duplicate_column[0] });
    expect(dup.map(render)).toEqual([
      'The column "grade" appears more than once (columns A, C). Keep one and delete the others.',
      'The column "state" appears more than once (columns D, F, G). Keep one and delete the others.',
    ]);
  });

  it('用户写的表头原样放进句子，里面的 {…} 不会被当成占位符', () => {
    const [first] = presentRejection({ code: 'unknown_column', params: { columns: [{ header: '{letter} & <b>', letter: 'B' }] } });
    expect(render(first)).toBe('It has a column that is not in the template: "{letter} & <b>" (column B).');
  });

  it('上限与分隔符：1 MB、2000 行；分号 / 制表符各有一句', () => {
    expect(presentRejection({ code: 'file_too_large', params: REJECTION_FIXTURES.file_too_large[0] }).map(render)[0]).toContain(
      'larger than 1 MB',
    );
    expect(render(presentRejection({ code: 'wrong_delimiter', params: { delimiter: 'tab' } })[0])).toContain('separated by tabs');
    expect(render(presentRejection({ code: 'wrong_delimiter', params: { delimiter: 'semicolon' } })[0])).toContain('separated by semicolons');
  });

  it('结果区里没有任何数据单元格的内容', () => {
    for (const r of REAL_RESULTS) {
      if (r.status === 'ok') continue;
      const view = presentResult(r);
      expect(JSON.stringify(view)).not.toContain('Zelda');
      expect(linesOfView(view).map(render).join('\n')).not.toContain('Zelda');
    }
  });

  it('读不了文件：标题 + 一句，不带任何细节', () => {
    expect(linesOfView(readFailedView()).map((l) => l.key)).toEqual(['import.rejected.title', 'import.rejected.read_failed']);
  });

  it('表头太宽（到最后一个有值的格子 101 格）：只给格数和上限', () => {
    const header = ['grade', ...Array<string>(MAX_HEADER_CELLS - 1).fill(''), 'country'].join(',');
    const view = presentResult(importRoster(`${header}\n9\n`));
    expect(linesOfView(view).map(render)).toEqual([
      'This file was not imported.',
      'Its header row has 101 cells, more than the 100 this page accepts. Keep only the template columns, delete any empty columns after them, and choose the file again.',
    ]);
  });
});

describe('行内错误', () => {
  it('建议的年级：1–12 各有年级名称（1st、2nd、3rd、11th、12th）', () => {
    const say = (g: number) => render(presentRowError({ row: 2, column: 'grade', code: 'grade_invalid', params: { value: 'x', suggested: g } }));
    expect(say(1)).toContain('Use 1 for 1st grade,');
    expect(say(2)).toContain('Use 2 for 2nd grade,');
    expect(say(3)).toContain('Use 3 for 3rd grade,');
    expect(say(4)).toContain('Use 4 for 4th grade,');
    expect(say(11)).toContain('Use 11 for 11th grade,');
    expect(say(12)).toContain('Use 12 for 12th grade,');
    // 没有年级名称的建议（lib 不会给出，类型上允许）：退回到不带建议的说法。
    expect(say(13)).toContain('Use a number such as 9 for 9th grade');
  });

  it('机器值原样：允许的取值清单来自列定义；用户的值原样（含 {…}）', () => {
    const device = render(presentRowError({ row: 2, column: 'devices', code: 'device_invalid', params: { value: '{min}' } }));
    expect(device).toBe(
      '"{min}" is not one of: laptop, desktop, smartphone, tablet, webcam, home_internet, none. Separate several devices with semicolons, or leave the cell empty if you don\'t know.',
    );
    const cells = render(presentRowError({ row: 2, column: null, code: 'cell_count_mismatch', params: { expected: 9, actual: 1 } }));
    expect(cells).toBe(
      'Number of cells in this row: 1. In the header row: 9. Look for a missing cell or a value with a comma in it (such as 1,200), and fix the row.',
    );
  });

  it('审阅后新增的三种：UK → GB、州的占位词、加拿大的行写了美国州代码', () => {
    const say = (e: RowError) => render(presentRowError(e));
    expect(say({ row: 2, column: 'country', code: 'country_not_iso', params: { value: 'UK', suggested: 'GB' } })).toBe(
      '"UK" is not the ISO two-letter country code. Use GB.',
    );
    expect(say({ row: 2, column: 'state', code: 'state_placeholder', params: { value: 'N/A' } })).toBe(
      '"N/A" is not a state or province name. Leave the cell empty if you don\'t know.',
    );
    expect(say({ row: 2, column: 'state', code: 'state_us_code_in_canada', params: { value: 'WA' } })).toBe(
      '"WA" is a US state code, not a Canadian province or territory code. If the student lives in the United States, country should be US.',
    );
  });

  it('超过 200 条：表里只放前 200 条，下面一句没列出的条数；汇总数字是全部的', () => {
    const view = presentResult(importRoster(`grade\n${'x\n'.repeat(ROW_ERRORS_SHOWN + 50)}`));
    if (view.kind !== 'row_errors') throw new Error('expected row_errors');
    expect(view.rows).toHaveLength(ROW_ERRORS_SHOWN);
    expect(view.rows[0]).toMatchObject({ row: 2, column: 'grade' });
    expect(view.more && render(view.more)).toBe('Problems not shown here: 50. Fix the ones above and choose the file again to see them.');
    expect(render(view.summary)).toBe('Problems found: 250. Rows with a problem: 250. Fix them in your file and choose it again.');
  });

  it('不超过 200 条时没有「没列出的条数」', () => {
    const view = presentResult(importRoster('grade\nx\n'));
    expect(view.kind === 'row_errors' && view.more).toBe(null);
  });
});

const Z = { kind: 'zero' };
const FEW = { kind: 'fewer_than', limit: 10 };
const range = (low: number) => ({ kind: 'range', low, high: low + 9 });

describe('导入成功：只有汇总，计数只给档位', () => {
  it('示例文件（12 人）：标题、学生数；每列留空数按模板顺序，只给档位（0、fewer than 10、10–19），下面一句说明分档', () => {
    const view = presentResult(importRoster(exampleCsv()));
    if (view.kind !== 'ok') throw new Error('expected ok');
    expect(view.notices.map(render)).toEqual(['Students in the list: 12']);
    if (view.blankCells.kind !== 'table') throw new Error('expected a table');
    expect(view.blankCells.rows.map((c) => c.column)).toEqual(COLUMN_NAMES);
    // grade 留空 2 人 → fewer than 10（不是 2）。
    expect(view.blankCells.rows.find((c) => c.column === 'grade')).toEqual({ column: 'grade', count: FEW, missing: false });
    for (const c of view.blankCells.rows) expect(['zero', 'fewer_than', 'range'], c.column).toContain(c.count.kind);
    expect(render(view.blankCells.bands)).toMatch(/^Counts of students and of \(student, opportunity\) pairs are shown in bands of 10: 0, "fewer than 10", 10–19, and so on\./);
    expect(view.smallList).toBeNull();
    expect(Object.keys(view).sort()).toEqual(['blankCells', 'kind', 'notices', 'smallList', 'title']);
    // 不显示单个学生，也不按取值分组：结果区里没有任何单元格的值。
    const json = JSON.stringify(view);
    for (const v of ['Ontario', 'Jalisco', 'high_school_student', 'smartphone', 'reliable', '13_17']) expect(json).not.toContain(v);
  });

  it('30 人：每格是档位；state − country 两个档位相减算不出确切人数', () => {
    const view = presentResult(importRoster(THIRTY));
    if (view.kind !== 'ok' || view.blankCells.kind !== 'table') throw new Error('expected a table');
    const counts = Object.fromEntries(view.blankCells.rows.map((c) => [c.column, c.count]));
    expect(counts).toEqual({
      grade: range(10),
      age_band: Z,
      country: range(20),
      state: range(30),
      hours_per_week: FEW,
      budget_usd: range(30),
      transport: range(30),
      devices: range(30),
      self_reported_status: range(30),
    });
    expect(view.blankCells.rows.filter((c) => c.missing).map((c) => c.column)).toEqual([
      'state',
      'budget_usd',
      'transport',
      'devices',
      'self_reported_status',
    ]);
  });

  it('真实文件：country 空 10、state 空 13 的 30 人 → 两格都是 10–19（以前 state 要隐藏，现在一减也算不出 3）', () => {
    const text = `grade,country,state\n${Array.from({ length: 30 }, (_, i) =>
      i < 10 ? '9,,' : i < 13 ? '9,US,' : '9,US,CA',
    ).join('\n')}\n`;
    const view = presentResult(importRoster(text));
    if (view.kind !== 'ok' || view.blankCells.kind !== 'table') throw new Error('expected a table');
    const counts = Object.fromEntries(view.blankCells.rows.map((c) => [c.column, c.count]));
    expect(counts).toMatchObject({ grade: Z, country: range(10), state: range(10) });
  });

  it(`少于 ${MIN_GROUP_SIZE} 人：整张留空数表不显示（一句话说明）；另一句如实说报告里每个计数都是 0 或 fewer than 10、只有名单的大小是确切的`, () => {
    const view = presentResult(importRoster('grade\n9\n10\n\n'));
    if (view.kind !== 'ok') throw new Error('expected ok');
    expect(view.blankCells.kind).toBe('hidden');
    if (view.blankCells.kind !== 'hidden') return;
    expect(render(view.blankCells.reason)).toBe('Counts of empty cells are not shown, because the list has fewer than 10 students.');
    expect(view.smallList && render(view.smallList)).toBe(
      'This list has fewer than 10 students. In the reports, every count shows 0 or "fewer than 10". Only the size of the list is exact.',
    );
    expect(view.notices.map(render)).toEqual([
      'Students in the list: 2',
      'Blank rows skipped: 1',
      'Columns missing from your file (unknown for every student): age_band, country, state, hours_per_week, budget_usd, transport, devices, self_reported_status',
    ]);
  });
});

describe('列说明与规则', () => {
  it('每列一条，按模板顺序；取值清单与范围来自列定义', () => {
    const guide = columnGuide();
    expect(guide.map((c) => c.name)).toEqual(COLUMN_NAMES);
    const allowed = Object.fromEntries(guide.map((c) => [c.name, render(c.allowed)]));
    expect(allowed.grade).toBe('Whole number from 1 to 17');
    expect(allowed.age_band).toBe('One of: under_13, 13_17, 18_plus');
    expect(allowed.state).toBe(
      'US: two-letter code (50 states and DC, PR, GU, VI, AS, MP). Other countries: up to 40 letters, spaces, hyphens, apostrophes or periods',
    );
    expect(allowed.devices).toBe('Any of: laptop, desktop, smartphone, tablet, webcam, home_internet (separate with ;), or none on its own');
    expect(allowed.country).toBe('ISO two-letter country code, such as US or MX. The United Kingdom is GB, not UK.');
    expect(columnDef('transport').values).toContain(TRANSPORT_NONE);
  });

  it('self_reported_status 的说明与资格引擎一致：列出的才算，没列出的算不适用，没说就留空', () => {
    const help = render(columnGuide().find((c) => c.name === 'self_reported_status')!.help);
    expect(help).toBe(
      'List every status that applies to the student, separated by semicolons. A status that is not listed counts as not applying. Leave the cell empty if the student did not say.',
    );
  });

  it('规则：0 与留空、devices / transport 的 none、自报身份没有 none、分号', () => {
    expect(columnRules().map(render)).toEqual([
      '0 is a value, not unknown: 0 in budget_usd means the student can spend nothing, and 0 in hours_per_week means no time at all.',
      'none in devices means the student has none of these devices. An empty cell means you do not know.',
      'none in transport means the student basically cannot get to in-person events. An empty cell means you do not know.',
      'In self_reported_status, list every status that applies: a status that is not listed counts as not applying. There is no none; leave the cell empty if the student did not say.',
      'In devices and self_reported_status, separate several values with semicolons (;), not commas.',
    ]);
    expect(render(fileHintLine())).toBe('Up to 1 MB and 2000 students. The file is read in this browser and is not uploaded.');
  });
});

describe('模板下载（纯的部分）', () => {
  it('两个文件：文件名、内容就是 lib 生成的模板 / 示例；示例的人数按实际导入的结果', () => {
    const [template, example] = rosterDownloads();
    expect([template.id, template.fileName, template.content()]).toEqual(['template', 'opportunity-compass-roster-template.csv', templateCsv()]);
    expect([example.id, example.fileName, example.content()]).toEqual(['example', 'opportunity-compass-roster-example.csv', exampleCsv()]);
    expect(exampleStudentCount()).toBe(12);
    expect(render(template.label)).toBe('Download the empty template (.csv)');
    expect(render(example.label)).toBe('Download an example file with 12 made-up students (.csv)');
    expect(CSV_MIME_TYPE).toBe('text/csv;charset=utf-8');
    expect(render(downloadStartedLine(example.fileName))).toBe('Download started: opportunity-compass-roster-example.csv');
  });
});

// ───────────────────────────── 页面渲染：每段文字都来自目录 ─────────────────────────────

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const textChunks = (html: string) =>
  html
    .split(/<[^>]*>/)
    .map((s) => decode(s).trim())
    .filter((s) => s !== '');
const ariaLabels = (html: string) => [...html.matchAll(/aria-label="([^"]*)"/g)].map((m) => decode(m[1]));

/** 允许出现的文字：没有参数的键的英文、呈现层产生的每一行、列名（机器值）、数字。 */
function allowedTexts(extra: ImportLine[] = []): Set<string> {
  const keys = Object.keys(IMPORT_MESSAGES) as ImportMessageKey[];
  return new Set([
    ...keys.filter((k) => placeholdersOf(IMPORT_MESSAGES[k]).length === 0).map((k) => formatImportMessage(k)),
    ...[...corpus(), ...extra].map(render),
    ...COLUMN_NAMES,
    // InfoTip / "Column reference" wording from the shared catalog (organizer.import.*), and the InfoTip glyph.
    ...Object.entries(dictionaries.en).filter(([k]) => k.startsWith('organizer.import.')).map(([, v]) => v),
    'i',
  ]);
}

function expectOnlyCatalogText(html: string, extra: ImportLine[] = []) {
  const allowed = allowedTexts(extra);
  for (const chunk of [...textChunks(html), ...ariaLabels(html)]) {
    if (/^\d+$/.test(chunk)) continue;
    expect(allowed.has(chunk), `text not from the catalog: ${chunk}`).toBe(true);
  }
}

describe('页面渲染出来的文字都来自目录', () => {
  const ref = { current: null };
  const area = (outcome: ImportOutcome, saved: SavedList = { status: 'none' }) =>
    renderToStaticMarkup(createElement(ImportResultArea, { outcome, saved, headingRef: ref, onRemove: () => {} }));

  it('整页（还没选文件）：页头、隐私说明、下载、列说明、选文件；结果区先说正在读本机数据（挂载后才读保存的名单）', () => {
    const html = renderToStaticMarkup(createElement(ImportPage));
    expectOnlyCatalogText(html);
    expect(html).toContain('href="/organizer"');
    expect(html).toContain('accept=".csv,text/csv"');
    expect(html).toContain(`aria-label="${formatImportMessage('import.sr.result_region')}"`);
    expect(html).toContain(escapeHtml(formatImportMessage('import.saved.checking')));
    // 页头不再说「什么都不保存」：说只保存在这台设备的浏览器里，从不上传。
    expect(html).toContain(escapeHtml(formatImportMessage('import.page.privacy.local')));
    expect(formatImportMessage('import.page.privacy.local')).toMatch(/never uploaded/);
    expect(formatImportMessage('import.page.privacy.local')).not.toMatch(/nothing from it is saved/);
    // 选文件控件旁边说：新文件只有导入成功才替换保存的名单。
    expect(html).toContain(escapeHtml(formatImportMessage('import.page.file.hint_again')));
    expect(formatImportMessage('import.page.file.hint_again')).toMatch(/replaces your saved list only if it imports without problems/);
    // 选文件控件有看得见的标签。
    const inputId = html.match(/<input[^>]*id="([^"]+)"[^>]*type="file"/)?.[1] ?? html.match(/<input[^>]*type="file"[^>]*id="([^"]+)"/)?.[1];
    expect(inputId).toBeTruthy();
    expect(html).toContain(`for="${inputId}"`);
  });

  it('各种结果：整份拒绝、行内错误（含「and N more」）、成功、读不了、已清除', () => {
    const outcomes: ImportOutcome[] = [
      ...REAL_RESULTS.map((result) => ({ kind: 'result' as const, result })),
      { kind: 'read_failed' },
      { kind: 'removed' },
      { kind: 'none' },
    ];
    for (const outcome of outcomes) {
      const html = area(outcome);
      const extra = outcome.kind === 'result' ? linesOfView(presentResult(outcome.result)) : [];
      expectOnlyCatalogText(html, extra);
      expect(html).not.toContain('Zelda');
    }
  });

  it('行内错误表：caption、scope、Row 栏是表格行号、Column 栏是模板列名；整行的问题写 Whole row', () => {
    const result = importRoster(`${HEADER}\n9,13_17,US\n${rowLine({ grade: 'x' })}\n`);
    const html = area({ kind: 'result', result });
    expect(html).toContain(`<caption class="pb-1 text-left font-semibold">${formatImportMessage('import.page.row_errors.caption')}</caption>`);
    expect(html.match(/scope="col"/g)).toHaveLength(3);
    expect(html).toMatch(/<th scope="row"[^>]*>2<\/th><td[^>]*>Whole row<\/td>/);
    expect(html).toMatch(/<th scope="row"[^>]*>3<\/th><td[^>]*><code>grade<\/code><\/td>/);
  });

  it('成功：有「Remove this list」按钮和每列留空数表（每格是档位：0、fewer than 10、10–19），没有单个学生的值', () => {
    const html = area({ kind: 'result', result: importRoster(exampleCsv()) });
    expect(html).toContain(`>${formatImportMessage('import.page.ok.remove')}</button>`);
    expect(html).toContain(formatImportMessage('import.page.ok.blank_caption'));
    expect(html).toContain(escapeHtml(render(bandsRuleLine())));
    for (const v of ['Ontario', 'Jalisco', 'high_school_student']) expect(html).not.toContain(v);
    const thirty = area({ kind: 'result', result: importRoster(THIRTY) });
    expect(thirty).toMatch(/<code>grade<\/code><\/th><td[^>]*>10–19<\/td>/);
    expect(thirty).toMatch(/<code>hours_per_week<\/code><\/th><td[^>]*>fewer than 10<\/td>/);
    expect(thirty).toMatch(/<code>age_band<\/code><\/th><td[^>]*>0<\/td>/);
    expect(html).toContain(formatImportMessage('import.page.ok.no_breakdown'));
    expect(formatImportMessage('import.page.ok.no_breakdown')).toBe('Counts by answer, such as by grade or state, are not shown on this page.');
  });

  it('C2：导入成功并已保存——说明只存在本机、不上传不同步不进备份；有去两份报告的链接；没有「报告还不可用」', () => {
    const result = importRoster(exampleCsv());
    if (result.status !== 'ok') throw new Error('expected ok');
    const record: OrganizerImportRecord = { imported_on: '2026-12-01', rows: result.rows };
    const html = area({ kind: 'result', result }, { status: 'saved', record });
    expectOnlyCatalogText(html, linesOfView(presentResult(result)));
    expect(html).toContain(escapeHtml(formatImportMessage('import.saved.stored')));
    // 下一步在结果标题之后、提示之前：障碍汇总是主要按钮，What-if 在旁边。
    const barriers = html.search(/class="rpg-button rpg-button--primary" href="\/organizer\/barriers\?source=imported">See barrier summary<\/a>/);
    const whatif = html.search(/class="rpg-button rpg-button--secondary" href="\/organizer\?source=imported">Plan support \(What-if\)<\/a>/);
    expect(barriers).toBeGreaterThan(html.indexOf('</h3>'));
    expect(whatif).toBeGreaterThan(barriers);
    expect(whatif).toBeLessThan(html.indexOf('<ul class="list-disc'));
    // C3：也有去机会盲点报告的链接。
    expect(html).toMatch(/href="\/organizer\/blind-spots"[^>]*>Opportunity blind spots compared with this list<\/a>/);
    expect(html).not.toMatch(/not available yet/i);
    expect(formatImportMessage('import.saved.stored')).toMatch(/never uploaded, not synced to an account and not included in backups/);
  });

  it('C2：导入成功但存不下——明说只留在这一页，没有去报告的链接', () => {
    const result = importRoster(exampleCsv());
    if (result.status !== 'ok') throw new Error('expected ok');
    const html = area({ kind: 'result', result }, { status: 'page_only', record: { imported_on: '2026-12-01', rows: result.rows } });
    expectOnlyCatalogText(html, linesOfView(presentResult(result)));
    expect(html).toContain(escapeHtml(formatImportMessage('import.saved.page_only')));
    expect(html).not.toContain(escapeHtml(formatImportMessage('import.saved.stored')));
    expect(html).not.toContain('href="/organizer?source=imported"');
  });

  it('C2：打开页面时读到保存的名单——导入日期、学生数、每列留空数（同样保护）、删除按钮与报告链接', () => {
    for (const record of SAVED_RECORDS) {
      const html = area({ kind: 'none' }, { status: 'saved', record });
      expectOnlyCatalogText(html, savedLinesOf(record));
      expect(html).toContain(`>${formatImportMessage('import.saved.heading')}</h3>`);
      expect(html).toContain(formatImportMessage('import.saved.imported_on', { date: record.imported_on }));
      expect(html).toContain(formatImportMessage('import.notice.student_rows', { count: record.rows.length }));
      expect(html).toContain(`>${formatImportMessage('import.page.ok.remove')}</button>`);
      expect(html).toContain('href="/organizer?source=imported"');
      if (record.rows.length < MIN_GROUP_SIZE) expect(html).not.toContain('<table');
    }
    // 示例文件（12 人）：每列留空数与刚导入时的保护结果一样（保存的名单不记得文件缺了哪些列，不标「not in your file」）。
    const twelve = savedListView(SAVED_RECORDS[0]);
    const fresh = presentResult(importRoster(exampleCsv()));
    if (twelve.blankCells.kind !== 'table' || fresh.kind !== 'ok' || fresh.blankCells.kind !== 'table') throw new Error('expected tables');
    expect(twelve.blankCells.rows.map((r) => r.count)).toEqual(fresh.blankCells.rows.map((r) => r.count));
  });

  it('C2：还在读本机数据时一句中性的提示；没有保存的名单时「No list imported yet.」', () => {
    expect(area({ kind: 'none' }, { status: 'checking' })).toContain(escapeHtml(formatImportMessage('import.saved.checking')));
    expect(area({ kind: 'none' }, { status: 'none' })).toContain(formatImportMessage('import.page.result.empty'));
  });

  it('C2：新文件没导入成功时，说保存的名单没变（不删、不换）', () => {
    const record = SAVED_RECORDS[1];
    const rejected = importRoster(`grade,student_name,country\n9,${SECRET},US\n`);
    const html = area({ kind: 'result', result: rejected }, { status: 'saved', record });
    expectOnlyCatalogText(html, [...linesOfView(presentResult(rejected)), savedUnchangedLine(record)]);
    expect(html).toContain(formatImportMessage('import.saved.unchanged', { date: record.imported_on }));
    expect(html).not.toContain('Zelda');
    const rowErrors = importRoster('grade\nx\n');
    expect(area({ kind: 'result', result: rowErrors }, { status: 'saved', record })).toContain(
      formatImportMessage('import.saved.unchanged', { date: record.imported_on }),
    );
  });

  it('C2：清除后说名单已从这个浏览器删掉（不再说「什么都没保存」）', () => {
    const html = area({ kind: 'removed' }, { status: 'none' });
    expect(html).toContain(formatImportMessage('import.page.result.removed'));
    expect(formatImportMessage('import.page.result.removed')).toBe('The list was removed from this browser.');
  });

  it('成功但少于 10 人：没有留空数表，只有一句说明', () => {
    const html = area({ kind: 'result', result: importRoster('grade\n9\n10\n') });
    expect(html).not.toContain('<table');
    expect(html).toContain(formatImportMessage('import.page.ok.blank_hidden', { min: MIN_GROUP_SIZE }));
  });

  it('结果标题可以接收焦点（tabindex="-1"）', () => {
    expect(area({ kind: 'read_failed' })).toMatch(/<h3[^>]*tabindex="-1"/i);
    expect(area({ kind: 'result', result: importRoster(exampleCsv()) })).toMatch(/<h3[^>]*tabindex="-1"/i);
  });
});

// ───────────────────────────── 源码守卫 ─────────────────────────────

describe('源码守卫', () => {
  /** 源码去掉注释（注释里会提到这些词，比如「不写 localStorage」）。 */
  const read = (p: string) =>
    readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
  const PAGE_FILES = ['./import-page.tsx', './page.tsx', './present.ts', './text.ts', './messages.en.ts'];

  it('不碰网络、浏览器存储、console、时钟和随机数', () => {
    const forbidden = [
      /\bconsole\./,
      /localStorage/,
      /sessionStorage/,
      /indexedDB/,
      /document\.cookie/,
      /\bfetch\(/,
      /XMLHttpRequest/,
      /sendBeacon/,
      /Date\.now/,
      /new Date\b/,
      /Math\.random/,
      /performance\.now/,
    ];
    for (const file of PAGE_FILES) for (const re of forbidden) expect(read(file), `${file} ${re}`).not.toMatch(re);
  });

  it('C2：名单只经 lib/store 保存与删除；只在导入成功后保存；导入日期由 ../today 取（本文件不读时钟）', () => {
    const src = read('./import-page.tsx');
    expect(src).toMatch(/from "@\/lib\/store"/);
    expect(src).toMatch(/import \{ clearOrganizerImport, loadOrganizerImport, saveOrganizerImport \} from "@\/lib\/store";/);
    expect(src).toMatch(/import \{ localToday \} from "\.\.\/today";/);
    // 只有 status === "ok" 的结果才保存。
    expect(src).toMatch(/if \(next\.kind === "result" && next\.result\.status === "ok"\) keep\(next\.result\.rows\);/);
    expect(src.match(/saveOrganizerImport\(/g)).toHaveLength(1);
    // 删除名单也清掉本机保存的那一份。
    expect(src).toMatch(/function removeList\(\) \{\s*run\.current \+= 1;\s*clearOrganizerImport\(\);/);
    // 挂载后才读（setTimeout），不在渲染时读。
    expect(src).toMatch(/window\.setTimeout\(\(\) => \{\s*const record = loadOrganizerImport\(\);/);
  });

  it('客户端组件不 import 障碍汇总页的表格组件（../barriers/detail-tables）', () => {
    expect(read('./import-page.tsx')).not.toMatch(/barriers\/detail-tables/);
  });

  it('结果标题的焦点在 effect 里移（结果提交到页面之后），不在 setState 之后的 setTimeout 里', () => {
    const src = read('./import-page.tsx');
    expect(src).toMatch(/useEffect\(\(\) => \{\s*if \(shown\.seq === 0\) return;\s*resultHeading\.current\?\.focus\(\);\s*\}, \[shown\.seq\]\);/);
    expect(src).not.toMatch(/setTimeout\([^)]*focus/);
    // 清除名单时让还在读的文件作废。
    expect(src).toMatch(/function removeList\(\) \{\s*run\.current \+= 1;/);
  });

  it('页面不 import messages.meta、lib/data 或示例场景', () => {
    for (const file of [...PAGE_FILES, '../page.tsx', '../barriers/page.tsx', '../what-if.tsx']) {
      expect(read(file), file).not.toContain('messages.meta');
    }
    for (const file of PAGE_FILES) {
      expect(read(file), file).not.toMatch(/from ["']@\/lib\/data["']/);
      // 不 import 示例场景（C2 起文字里有「Sample scenarios」这个选项，所以只查 import 语句）。
      expect(read(file), file).not.toMatch(/from ["'][^"']*scenarios["']/);
      expect(read(file), file).not.toMatch(/data\/scenarios/);
    }
  });

  it('import-page.tsx 里没有写死的界面文字（JSX 里没有直接的英文，属性里没有写死的 aria-label）', () => {
    const src = read('./import-page.tsx');
    const jsx = src.slice(src.indexOf('export default function ImportPage'));
    // 标签之间的文字只能是 {…} 表达式或空白（`=>` 不算标签结尾）。
    expect(jsx).not.toMatch(/(?<!=)>\s*[A-Za-z][^<>{}]*</);
    // 守卫本身有效：一段写死的文字会被抓到。
    expect('<p>\n  Remove this list\n</p>').toMatch(/(?<!=)>\s*[A-Za-z][^<>{}]*</);
    expect(jsx).not.toMatch(/aria-label="/);
  });
});

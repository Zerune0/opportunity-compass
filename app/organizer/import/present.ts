/**
 * 导入页的「呈现」层（纯函数，不碰浏览器）：把 lib/organizer-import 的代码 + 参数变成一行行 { key, values }，
 * 页面再用 ./text 的文字函数（现在是 formatImportMessage，以后是 useTranslation().t）渲染成句子。
 *
 * - 每种整份拒绝、行内错误、提示都在这里有对应（./present.test.ts 逐个代码检查）。
 * - 列表参数在这里用 ", " 连起来；「"表头" (column B)」这种列表项有自己的键（import.header_ref），
 *   所以需要文字函数 t 的地方（列表项、年级名称）由调用方传入 t。
 * - 机器值（列名、取值、州代码）和用户内容（原始表头、单元格的值，lib 已截断到 30 个字符）原样作为参数，不改动。
 * - 结果区只给汇总：不按取值分组、不列单个学生。唯一的计数（每列留空的学生数）只给档位（lib/joint/bands 的 bandCount：
 *   0、fewer than 10、10–19……）；名单少于 10 名学生时整张表不显示。名单的学生数照实（主办方手里有这份文件）。
 * - bandLine / usdRangeLine：导入名单所有页面上计数与由计数算出的金额的唯一写法（../imported 的两份报告也用它们）。
 */
import {
  COLUMNS,
  COLUMN_NAMES,
  DEVICES_NONE,
  LIST_SEPARATOR,
  MAX_FILE_BYTES,
  MAX_STUDENT_ROWS,
  MIN_GROUP_SIZE,
  ROW_ERRORS_SHOWN,
  STATE_NAME_MAX_CHARS,
  US_NON_STATE_CODES,
  columnDef,
  exampleCsv,
  importRoster,
  makeNotice,
  templateCsv,
  type ColumnName,
  type HeaderRef,
  type ImportNotice,
  type ImportRejection,
  type ImportResult,
  type RowError,
} from '@/lib/organizer-import';
import { BAND_WIDTH, bandCount, type CountBand, type UsdRange } from '@/lib/joint/bands';
import type { OrganizerImportRecord, OrganizerImportRow } from '@/lib/types';
import { isImportMessageKey, type ImportMessageKey, type ImportMessageValues } from './messages.en';
import { formatImportMessage, type ImportText } from './text';

export { formatImportMessage };

/** 一行要显示的文字：键 + 参数。 */
export interface ImportLine {
  key: ImportMessageKey;
  values: ImportMessageValues;
}

export function importLine(key: ImportMessageKey, values: ImportMessageValues = {}): ImportLine {
  return { key, values };
}

/** 用文字函数渲染一行。 */
export function renderLine(t: ImportText, line: ImportLine): string {
  return t(line.key, line.values);
}

const LIST_JOIN = ', ';
const joinList = (items: readonly string[]): string => items.join(LIST_JOIN);
const BYTES_PER_MB = 1024 * 1024;

/** 列名（机器值）。经 columnDef 取，列名写错时类型检查不通过。 */
const col = (name: ColumnName): string => columnDef(name).name;
const valuesOf = (name: ColumnName): string => joinList(columnDef(name).values ?? []);
function rangeOf(name: 'grade' | 'hours_per_week' | 'budget_usd'): { min: number; max: number } {
  const range = columnDef(name).range;
  if (range === null) throw new Error('column has no range');
  return { min: range.min, max: range.max };
}

/** `transport` 列里「基本去不了」的取值（TRANSPORT_LEVELS 里的 none）。 */
export const TRANSPORT_NONE = 'none';
/** 用户在 self_reported_status 里写的 none（这一列没有 none，见 lib 的 status_none）。 */
export const STATUS_NONE_WORD = 'none';

// ───────────────────────────── 整份拒绝 ─────────────────────────────

function headerRefs(columns: readonly HeaderRef[], t: ImportText): string {
  return joinList(columns.map((c) => t('import.header_ref', { header: c.header, letter: c.letter })));
}

/** 整份拒绝的说明（不含标题 import.rejected.title），一条或几条。 */
export function presentRejection(r: ImportRejection, t: ImportText = formatImportMessage): ImportLine[] {
  switch (r.code) {
    case 'not_csv':
      return [importLine('import.rejected.not_csv')];
    case 'file_too_large':
      return [importLine('import.rejected.file_too_large', { max_mb: r.params.max_bytes / BYTES_PER_MB, max_rows: r.params.max_rows })];
    case 'not_utf8':
      return [importLine('import.rejected.not_utf8')];
    case 'unclosed_quote':
      return [importLine('import.rejected.unclosed_quote', { row: r.params.row })];
    case 'empty_file':
      return [importLine('import.rejected.empty_file')];
    case 'wrong_delimiter':
      return [importLine(r.params.delimiter === 'tab' ? 'import.rejected.wrong_delimiter.tab' : 'import.rejected.wrong_delimiter.semicolon')];
    case 'no_template_columns':
      return [importLine('import.rejected.no_template_columns', { columns: joinList(COLUMN_NAMES) })];
    case 'identifying_column': {
      const one = r.params.columns.length === 1;
      return [
        one
          ? importLine('import.rejected.identifying_column.one', { column: headerRefs(r.params.columns, t) })
          : importLine('import.rejected.identifying_column.many', { columns: headerRefs(r.params.columns, t) }),
        importLine(one ? 'import.rejected.identifying_column.rule.one' : 'import.rejected.identifying_column.rule.many'),
        importLine('import.rejected.nothing_saved'),
      ];
    }
    case 'unknown_column': {
      const one = r.params.columns.length === 1;
      return [
        one
          ? importLine('import.rejected.unknown_column.one', { column: headerRefs(r.params.columns, t) })
          : importLine('import.rejected.unknown_column.many', { columns: headerRefs(r.params.columns, t) }),
        importLine(one ? 'import.rejected.unknown_column.rule.one' : 'import.rejected.unknown_column.rule.many'),
      ];
    }
    case 'unnamed_column':
      return [
        r.params.letters.length === 1
          ? importLine('import.rejected.unnamed_column.one', { letter: r.params.letters[0] })
          : importLine('import.rejected.unnamed_column.many', { letters: joinList(r.params.letters) }),
      ];
    case 'duplicate_column':
      return r.params.duplicates.map((d) =>
        importLine('import.rejected.duplicate_column', { column: d.column, letters: joinList(d.letters) }),
      );
    case 'no_student_rows':
      return [importLine('import.rejected.no_student_rows')];
    case 'too_many_rows':
      return [importLine('import.rejected.too_many_rows', { count: r.params.count, max_rows: r.params.max_rows })];
    case 'too_many_columns':
      return [importLine('import.rejected.too_many_columns', { count: r.params.count, max_columns: r.params.max_columns })];
    default:
      return unreachable(r);
  }
}

// ───────────────────────────── 行内错误 ─────────────────────────────

/** 建议的年级（1–12）对应的年级名称键；没有对应的键时为 null。 */
function gradeNameKey(grade: number): ImportMessageKey | null {
  const key = `import.grade_name.${grade}`;
  return isImportMessageKey(key) ? key : null;
}

/** 一条行内错误的「Problem」文字。 */
export function presentRowError(e: RowError, t: ImportText = formatImportMessage): ImportLine {
  switch (e.code) {
    case 'cell_count_mismatch':
      return importLine('import.row.cell_count_mismatch', { actual: e.params.actual, expected: e.params.expected });
    case 'grade_invalid': {
      const { min, max } = rangeOf('grade');
      const nameKey = e.params.suggested === null ? null : gradeNameKey(e.params.suggested);
      return e.params.suggested !== null && nameKey !== null
        ? importLine('import.row.grade_invalid.suggested', {
            value: e.params.value,
            min,
            max,
            suggested: e.params.suggested,
            grade_name: t(nameKey),
          })
        : importLine('import.row.grade_invalid', { value: e.params.value, min, max });
    }
    case 'age_band_invalid':
      return e.params.suggested !== null
        ? importLine('import.row.age_band_invalid.suggested', {
            value: e.params.value,
            allowed: valuesOf('age_band'),
            suggested: e.params.suggested,
          })
        : importLine('import.row.age_band_invalid', { value: e.params.value, allowed: valuesOf('age_band') });
    case 'country_invalid':
      return e.params.suggested !== null
        ? importLine('import.row.country_invalid.suggested', { value: e.params.value, suggested: e.params.suggested })
        : importLine('import.row.country_invalid', { value: e.params.value });
    case 'country_not_iso':
      return importLine('import.row.country_not_iso', { value: e.params.value, suggested: e.params.suggested });
    case 'state_without_country':
      return importLine('import.row.state_without_country');
    case 'state_placeholder':
      return importLine('import.row.state_placeholder', { value: e.params.value });
    case 'state_us_code_in_canada':
      return importLine('import.row.state_us_code_in_canada', { value: e.params.value, country: col('country') });
    case 'state_us_name':
      return importLine('import.row.state_us_name', { value: e.params.value, code: e.params.code });
    case 'state_us_invalid':
      return importLine('import.row.state_us_invalid', { value: e.params.value });
    case 'state_invalid':
      return importLine('import.row.state_invalid', { value: e.params.value, max: STATE_NAME_MAX_CHARS });
    case 'hours_invalid':
      return e.params.suggested !== null
        ? importLine('import.row.hours_invalid.suggested', { value: e.params.value, suggested: e.params.suggested })
        : importLine('import.row.hours_invalid', { value: e.params.value, ...rangeOf('hours_per_week') });
    case 'budget_invalid':
      return e.params.suggested !== null
        ? importLine('import.row.budget_invalid.suggested', { value: e.params.value, suggested: e.params.suggested })
        : importLine('import.row.budget_invalid', { value: e.params.value, ...rangeOf('budget_usd') });
    case 'transport_invalid':
      return importLine('import.row.transport_invalid', { value: e.params.value, allowed: valuesOf('transport') });
    case 'list_uses_commas':
      return importLine('import.row.list_uses_commas', { value: e.params.value, separator: LIST_SEPARATOR });
    case 'list_empty':
      return importLine('import.row.list_empty', { value: e.params.value });
    case 'device_invalid':
      return importLine('import.row.device_invalid', {
        value: e.params.value,
        allowed: joinList([...(columnDef('devices').values ?? []), DEVICES_NONE]),
      });
    case 'devices_none_mixed':
      return importLine('import.row.devices_none_mixed', { none: DEVICES_NONE });
    case 'status_invalid':
      return importLine('import.row.status_invalid', { value: e.params.value, allowed: valuesOf('self_reported_status') });
    case 'status_none':
      return importLine('import.row.status_none', { none: STATUS_NONE_WORD });
    default:
      return unreachable(e);
  }
}

// ───────────────────────────── 提示 ─────────────────────────────

export function presentNotice(n: ImportNotice): ImportLine {
  switch (n.code) {
    case 'import_ok':
      return importLine('import.notice.import_ok');
    case 'student_rows':
      return importLine('import.notice.student_rows', { count: n.params.count });
    case 'blank_rows_skipped':
      return importLine('import.notice.blank_rows_skipped', { count: n.params.count });
    case 'missing_columns':
      return importLine('import.notice.missing_columns', { columns: joinList(n.params.columns) });
    case 'row_errors_summary':
      return importLine('import.notice.row_errors_summary', { problems: n.params.problems, rows: n.params.rows });
    case 'more_problems':
      return importLine('import.notice.more_problems', { count: n.params.count });
    default:
      return unreachable(n);
  }
}

// ───────────────────────────── 结果区 ─────────────────────────────

/** 行内错误表的一行。column 为 null = 整行的问题（页面显示 import.page.row_errors.whole_row）。 */
export interface ProblemRow {
  row: number;
  column: ColumnName | null;
  problem: ImportLine;
}

/** 留空数表的一行（这一列有多少名学生是未知，只给档位）。missing = 文件里没有这一列。 */
export interface BlankCellRow {
  column: ColumnName;
  count: CountBand;
  missing: boolean;
}

/** 留空数表：名单够大时是表格（每格是档位，下面一句说明分档）；名单少于 BAND_WIDTH 名学生时整张表不显示。 */
export type BlankCellsView =
  | { kind: 'table'; rows: BlankCellRow[]; bands: ImportLine }
  | { kind: 'hidden'; reason: ImportLine };

export type ResultView =
  | { kind: 'rejected'; title: ImportLine; lines: ImportLine[] }
  | { kind: 'row_errors'; title: ImportLine; summary: ImportLine; rows: ProblemRow[]; more: ImportLine | null }
  | { kind: 'ok'; title: ImportLine; notices: ImportLine[]; blankCells: BlankCellsView; smallList: ImportLine | null };

const REJECTED_TITLE = importLine('import.rejected.title');

/** 把 checkRosterFile / importRoster 的结果变成结果区要显示的内容。 */
export function presentResult(result: ImportResult, t: ImportText = formatImportMessage): ResultView {
  switch (result.status) {
    case 'rejected':
      return { kind: 'rejected', title: REJECTED_TITLE, lines: presentRejection(result, t) };
    case 'row_errors': {
      const hidden = result.errors.length - ROW_ERRORS_SHOWN;
      return {
        kind: 'row_errors',
        title: REJECTED_TITLE,
        summary: presentNotice(makeNotice('row_errors_summary', { problems: result.problem_count, rows: result.rows_affected })),
        rows: result.errors
          .slice(0, ROW_ERRORS_SHOWN)
          .map((e) => ({ row: e.row, column: e.column, problem: presentRowError(e, t) })),
        more: hidden > 0 ? presentNotice(makeNotice('more_problems', { count: hidden })) : null,
      };
    }
    case 'ok': {
      const { summary } = result;
      const total = summary.student_rows;
      return {
        kind: 'ok',
        title: presentNotice(makeNotice('import_ok', {})),
        notices: result.notices.map(presentNotice),
        blankCells: blankCellsView(summary.blank_cells, total, summary.missing_columns),
        smallList: smallListLine(total),
      };
    }
    default:
      return unreachable(result);
  }
}

/** 每列留空数（档位）；名单少于 MIN_GROUP_SIZE 名学生时整张表不显示。missing = 文件里没有的列。 */
function blankCellsView(blank: Readonly<Record<ColumnName, number>>, total: number, missing: readonly ColumnName[]): BlankCellsView {
  if (total < MIN_GROUP_SIZE) return { kind: 'hidden', reason: importLine('import.page.ok.blank_hidden', { min: MIN_GROUP_SIZE }) };
  return {
    kind: 'table',
    rows: COLUMN_NAMES.map((column) => ({ column, count: bandCount(blank[column]), missing: missing.includes(column) })),
    bands: bandsRuleLine(),
  };
}

// ───────────────────────────── 分档的写法（导入名单的所有页面共用） ─────────────────────────────

/** 一个档位的文字：0、fewer than 10、10–19。 */
export function bandLine(b: CountBand): ImportLine {
  if (b.kind === 'zero') return importLine('import.band.zero');
  if (b.kind === 'fewer_than') return importLine('import.band.fewer_than', { min: b.limit });
  return importLine('import.band.range', { low: b.low, high: b.high });
}

const usdText = (x: number): string => `$${Math.round(x * 100) / 100}`;

/** 由计数算出来的金额：确切（不涉及计数时）或范围（$250–$475）。 */
export function usdRangeLine(r: UsdRange): ImportLine {
  return r.kind === 'exact'
    ? importLine('import.band.usd_exact', { usd: usdText(r.usd) })
    : importLine('import.band.usd_range', { low: usdText(r.low), high: usdText(r.high) });
}

/** 「计数按 10 一档显示」的说明（两份报告与导入页）。 */
export function bandsRuleLine(): ImportLine {
  return importLine('import.protected.rule', { width: BAND_WIDTH, next: 2 * BAND_WIDTH - 1 });
}

/** 用文字函数把档位写成字符串（放进别的句子的参数里）；null = 没有评估出来（「—」）。 */
export function bandText(t: ImportText, b: CountBand | null | undefined): string {
  if (b == null) return '—';
  const line = bandLine(b);
  return t(line.key, line.values);
}

/** 用文字函数把金额（确切或范围）写成字符串；null = 没有评估出来（「—」）。 */
export function usdRangeText(t: ImportText, r: UsdRange | null | undefined): string {
  if (r == null) return '—';
  const line = usdRangeLine(r);
  return t(line.key, line.values);
}

function smallListLine(total: number): ImportLine | null {
  return total < MIN_GROUP_SIZE ? importLine('import.page.ok.small_list', { min: MIN_GROUP_SIZE }) : null;
}

// ───────────────────────────── 保存在本机的名单（C2） ─────────────────────────────

/** 每列留空（值为 null = 未知）的学生数，由保存的行算出（保存的名单不记得文件里缺了哪些列）。 */
export function blankCountsOfRows(rows: readonly OrganizerImportRow[]): Record<ColumnName, number> {
  const out = {} as Record<ColumnName, number>;
  for (const c of COLUMNS) out[c.name] = rows.filter((r) => r[c.field] === null).length;
  return out;
}

/** 打开导入页时本机已保存的名单：标题、导入日期与学生数、每列留空数（同样经保护）。 */
export interface SavedListView {
  title: ImportLine;
  notices: ImportLine[];
  blankCells: BlankCellsView;
  smallList: ImportLine | null;
}

export function savedListView(record: OrganizerImportRecord): SavedListView {
  const total = record.rows.length;
  return {
    title: importLine('import.saved.heading'),
    notices: [
      importLine('import.saved.imported_on', { date: record.imported_on }),
      presentNotice(makeNotice('student_rows', { count: total })),
    ],
    blankCells: blankCellsView(blankCountsOfRows(record.rows), total, []),
    smallList: smallListLine(total),
  };
}

/** 名单载入后，选文件区收起成的一行：学生数（名单的大小，本来就确切显示）与导入日期。 */
export function loadedListLine(record: OrganizerImportRecord): ImportLine {
  return importLine('import.page.file.loaded', { count: record.rows.length, date: record.imported_on });
}

/** 新文件没导入成功时：原来保存的名单没变。 */
export function savedUnchangedLine(record: OrganizerImportRecord): ImportLine {
  return importLine('import.saved.unchanged', { date: record.imported_on });
}

/** 浏览器读不了文件（或检查时出了意外）：同样是整份不导入，不显示任何文件内容。 */
export function readFailedView(): ResultView {
  return { kind: 'rejected', title: REJECTED_TITLE, lines: [importLine('import.rejected.read_failed')] };
}

// ───────────────────────────── 列说明 ─────────────────────────────

export interface ColumnGuideEntry {
  name: ColumnName;
  help: ImportLine;
  allowed: ImportLine;
}

function columnText(name: ColumnName): { help: ImportLine; allowed: ImportLine } {
  switch (name) {
    case 'grade':
      return { help: importLine('import.column.grade.help'), allowed: importLine('import.column.grade.allowed', rangeOf('grade')) };
    case 'age_band':
      return {
        help: importLine('import.column.age_band.help'),
        allowed: importLine('import.column.age_band.allowed', { values: valuesOf('age_band') }),
      };
    case 'country':
      return { help: importLine('import.column.country.help'), allowed: importLine('import.column.country.allowed') };
    case 'state':
      return {
        help: importLine('import.column.state.help', { country: col('country') }),
        allowed: importLine('import.column.state.allowed', { codes: joinList(US_NON_STATE_CODES), max: STATE_NAME_MAX_CHARS }),
      };
    case 'hours_per_week':
      return {
        help: importLine('import.column.hours_per_week.help'),
        allowed: importLine('import.column.hours_per_week.allowed', rangeOf('hours_per_week')),
      };
    case 'budget_usd':
      return {
        help: importLine('import.column.budget_usd.help'),
        allowed: importLine('import.column.budget_usd.allowed', rangeOf('budget_usd')),
      };
    case 'transport':
      return {
        help: importLine('import.column.transport.help', { none: TRANSPORT_NONE }),
        allowed: importLine('import.column.transport.allowed', { values: valuesOf('transport') }),
      };
    case 'devices':
      return {
        help: importLine('import.column.devices.help', { none: DEVICES_NONE }),
        allowed: importLine('import.column.devices.allowed', { values: valuesOf('devices'), separator: LIST_SEPARATOR, none: DEVICES_NONE }),
      };
    case 'self_reported_status':
      return {
        help: importLine('import.column.self_reported_status.help'),
        allowed: importLine('import.column.self_reported_status.allowed', {
          values: valuesOf('self_reported_status'),
          separator: LIST_SEPARATOR,
        }),
      };
    default:
      return unreachable(name);
  }
}

/** 每列一条：列名（机器值）、说明、允许的取值。按模板顺序。 */
export function columnGuide(): ColumnGuideEntry[] {
  return COLUMNS.map((c) => ({ name: c.name, ...columnText(c.name) }));
}

/** 「空 = 未知」之外几条容易混的规则：0 与留空、devices / transport 的 none 与留空、自报身份没有 none、多值用分号。 */
export function columnRules(): ImportLine[] {
  return [
    importLine('import.page.columns.rule.zero', { budget: col('budget_usd'), hours: col('hours_per_week') }),
    importLine('import.page.columns.rule.devices_none', { none: DEVICES_NONE, devices: col('devices') }),
    importLine('import.page.columns.rule.transport_none', { none: TRANSPORT_NONE, transport: col('transport') }),
    importLine('import.page.columns.rule.status_empty', { status: col('self_reported_status'), none: STATUS_NONE_WORD }),
    importLine('import.page.columns.rule.lists', { devices: col('devices'), status: col('self_reported_status'), separator: LIST_SEPARATOR }),
  ];
}

/** 选文件控件下的说明（上限）。 */
export function fileHintLine(): ImportLine {
  return importLine('import.page.file.hint', { max_mb: MAX_FILE_BYTES / BYTES_PER_MB, max_rows: MAX_STUDENT_ROWS });
}

// ───────────────────────────── 模板下载 ─────────────────────────────

/** 下载文件的类型（UTF-8 的 CSV）。 */
export const CSV_MIME_TYPE = 'text/csv;charset=utf-8';

export interface RosterDownload {
  id: 'template' | 'example';
  fileName: string;
  label: ImportLine;
  /** 文件内容（在浏览器里生成，不经服务器）。 */
  content: () => string;
}

/** 示例文件里的学生数（按 importRoster 实际导入的结果，不另写一个数）。 */
export function exampleStudentCount(): number {
  const r = importRoster(exampleCsv());
  return r.status === 'ok' ? r.summary.student_rows : 0;
}

export function rosterDownloads(): RosterDownload[] {
  return [
    {
      id: 'template',
      fileName: 'opportunity-compass-roster-template.csv',
      label: importLine('import.page.template.download_empty'),
      content: templateCsv,
    },
    {
      id: 'example',
      fileName: 'opportunity-compass-roster-example.csv',
      label: importLine('import.page.template.download_example', { count: exampleStudentCount() }),
      content: exampleCsv,
    },
  ];
}

export function downloadStartedLine(fileName: string): ImportLine {
  return importLine('import.page.template.download_started', { file: fileName });
}

/** 类型检查保证走不到；错误信息里不放参数（参数里可能有表头或单元格的内容）。 */
function unreachable(x: never): never {
  void x;
  throw new Error('Unhandled import result code.');
}

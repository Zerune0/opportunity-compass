/**
 * 导入结果里的「代码 + 参数」（数据层不生成任何英文句子）。
 * 句子只在界面层拼：英文模板与「代码 → 文字」的对应在 app/organizer/import/（messages.en.ts、present.ts），
 * 以后接翻译时只换那边的文字表。
 *
 * 隐私底线：整份拒绝的参数里只有表头原文（最多 30 个字符）、列字母、行号和数量，绝不放单元格内容；
 * 行内错误回显的值最多 30 个字符（截断在生成参数时就做了，参数本身也不会更长）。
 */
import type { AgeBand } from '../types';
import type { ColumnName } from './columns';

/** 整份拒绝时引用的一列：表头原文（截断到 30 个字符）与列字母。 */
export interface HeaderRef {
  header: string;
  letter: string;
}

type NoParams = Record<string, never>;

/** 整份拒绝的代码与参数。 */
export interface RejectionParams {
  not_csv: NoParams;
  file_too_large: { max_bytes: number; max_rows: number };
  not_utf8: NoParams;
  unclosed_quote: { row: number };
  empty_file: NoParams;
  wrong_delimiter: { delimiter: 'semicolon' | 'tab' };
  no_template_columns: NoParams;
  identifying_column: { columns: HeaderRef[] };
  unknown_column: { columns: HeaderRef[] };
  unnamed_column: { letters: string[] };
  duplicate_column: { duplicates: { column: ColumnName; letters: string[] }[] };
  no_student_rows: NoParams;
  too_many_rows: { count: number; max_rows: number };
  /** 表头一行的单元格太多（防止构造的文件让页面卡住）。 */
  too_many_columns: { count: number; max_columns: number };
}

/** 行内错误的代码与参数。value = 出错的值（已截断到 30 个字符）；suggested = 建议的写法（没有时为 null）。 */
export interface RowErrorParams {
  cell_count_mismatch: { expected: number; actual: number };
  grade_invalid: { value: string; suggested: number | null };
  age_band_invalid: { value: string; suggested: AgeBand | null };
  country_invalid: { value: string; suggested: string | null };
  /** 两个字母，但不是 ISO 代码（UK → GB）。 */
  country_not_iso: { value: string; suggested: string };
  state_without_country: NoParams;
  /** 州填了 na、n/a、none、unknown 之类的占位词。 */
  state_placeholder: { value: string };
  /** country = CA，state 是美国州代码而不是加拿大的省 / 地区代码。 */
  state_us_code_in_canada: { value: string };
  state_us_name: { value: string; code: string };
  state_us_invalid: { value: string };
  state_invalid: { value: string };
  hours_invalid: { value: string; suggested: string | null };
  budget_invalid: { value: string; suggested: string | null };
  transport_invalid: { value: string };
  list_uses_commas: { value: string };
  list_empty: { value: string };
  device_invalid: { value: string };
  devices_none_mixed: NoParams;
  status_invalid: { value: string };
  status_none: NoParams;
}

/**
 * 其他提示：导入成功（import_ok）、学生数、跳过的空行、缺的列；有行内错误时的汇总（row_errors_summary）
 * 与「还有 N 条」（more_problems）。后两个由界面按 RowErrorsResult 的数字生成（makeNotice）。
 */
export interface NoticeParams {
  import_ok: NoParams;
  student_rows: { count: number };
  blank_rows_skipped: { count: number };
  missing_columns: { columns: ColumnName[] };
  row_errors_summary: { problems: number; rows: number };
  more_problems: { count: number };
}

export type RejectionCode = keyof RejectionParams;
export type RowErrorCode = keyof RowErrorParams;
export type NoticeCode = keyof NoticeParams;

/** 全部代码（Record 保证一个不漏、一个不多；界面层的测试用它们检查每个代码都有文字）。 */
const REJECTION_CODE_SET: Record<RejectionCode, true> = {
  not_csv: true,
  file_too_large: true,
  not_utf8: true,
  unclosed_quote: true,
  empty_file: true,
  wrong_delimiter: true,
  no_template_columns: true,
  identifying_column: true,
  unknown_column: true,
  unnamed_column: true,
  duplicate_column: true,
  no_student_rows: true,
  too_many_rows: true,
  too_many_columns: true,
};
const ROW_ERROR_CODE_SET: Record<RowErrorCode, true> = {
  cell_count_mismatch: true,
  grade_invalid: true,
  age_band_invalid: true,
  country_invalid: true,
  country_not_iso: true,
  state_without_country: true,
  state_placeholder: true,
  state_us_code_in_canada: true,
  state_us_name: true,
  state_us_invalid: true,
  state_invalid: true,
  hours_invalid: true,
  budget_invalid: true,
  transport_invalid: true,
  list_uses_commas: true,
  list_empty: true,
  device_invalid: true,
  devices_none_mixed: true,
  status_invalid: true,
  status_none: true,
};
const NOTICE_CODE_SET: Record<NoticeCode, true> = {
  import_ok: true,
  student_rows: true,
  blank_rows_skipped: true,
  missing_columns: true,
  row_errors_summary: true,
  more_problems: true,
};

export const REJECTION_CODES = Object.keys(REJECTION_CODE_SET) as RejectionCode[];
export const ROW_ERROR_CODES = Object.keys(ROW_ERROR_CODE_SET) as RowErrorCode[];
export const NOTICE_CODES = Object.keys(NOTICE_CODE_SET) as NoticeCode[];

/** 整份拒绝：代码与参数。 */
export type ImportRejection = {
  [C in RejectionCode]: { code: C; params: RejectionParams[C] };
}[RejectionCode];

/**
 * 一条行内错误。row = 表格里的行号（表头第 1 行，第一名学生第 2 行，跳过的空行照样占行号）；
 * column = 模板列名，「单元格个数不对」这类整行的问题为 null。
 */
export type RowError = {
  [C in RowErrorCode]: { row: number; column: ColumnName | null; code: C; params: RowErrorParams[C] };
}[RowErrorCode];

export type ImportNotice = {
  [C in NoticeCode]: { code: C; params: NoticeParams[C] };
}[NoticeCode];

/** 生成整份拒绝对象。 */
export function makeRejection<C extends RejectionCode>(code: C, params: RejectionParams[C]): Extract<ImportRejection, { code: C }> {
  return { code, params } as Extract<ImportRejection, { code: C }>;
}

/** 生成一条行内错误。 */
export function makeRowError<C extends RowErrorCode>(
  row: number,
  column: ColumnName | null,
  code: C,
  params: RowErrorParams[C],
): Extract<RowError, { code: C }> {
  return { row, column, code, params } as Extract<RowError, { code: C }>;
}

/** 生成一条提示。 */
export function makeNotice<C extends NoticeCode>(code: C, params: NoticeParams[C]): Extract<ImportNotice, { code: C }> {
  return { code, params } as Extract<ImportNotice, { code: C }>;
}

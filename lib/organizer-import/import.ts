/**
 * 名单导入的校验（纯函数）：checkRosterFile 在读文件之前查文件名和大小；importRoster 解析并校验整份文本。
 *
 * 结果三种（ImportResult.status），都只有「代码 + 参数」，不含英文句子（句子由界面层 app/organizer/import/ 拼）：
 * - rejected：整份拒绝（文件本身的问题、表头有识别列 / 模板外的列……）。参数里只有表头原文（截断）、列字母、
 *   行号和数量，**不含任何数据单元格的内容**；表头一列模板列都没有时连表头也不回显（第一行可能就是带姓名的数据）。
 * - row_errors：有行内错误，一次列出全部（按行号、再按模板列顺序），**整份不导入**（D1）。
 * - ok：全部合格，返回 OrganizerImportRow[] 和数据质量汇总（每列留空数，不按取值分组——那要等 C2 的最小组规模保护）。
 *
 * 检查顺序：大小 → 编码（U+FFFD / NUL）→ 引号没闭合 → 空文件 → 分号 / 制表符分隔 → 表头超过 100 格 →
 * 一列模板列都没有 → 识别列 → 模板外的列 → 重复列 → 没有学生行 → 超过 2,000 行 → 没有列名但有数据的列 → 逐行校验。
 * 表头宽度 = 到最后一个有值的格子为止（后面补的空格子不算），先查；「没有列名的列」最后才逐行扫，而且只扫学生行
 * （已知不超过 2,000 行）：构造的超宽表头或上百万个空行都不能让页面卡住。
 *
 * 单元格：先去掉首尾空白和看不见的字符（./header 的 trimCell），校验时再去掉中间的看不见的字符
 * （非美国的州 / 省名称除外，它原样存）。多值列（devices、self_reported_status）
 * 一格最多报一条：第一个不认识的项，按用户写的原样（大小写不变）回显，最多 30 个字符。
 * 一行比表头多出来的格子：全是空的就忽略（电子表格常这样导出）；有值，或比表头少，才算单元格个数不对。
 *
 * 行号：`row` 用表格里看到的行号——第 n 条 CSV 记录就是第 n 行（表头通常是第 1 行，第一名学生是第 2 行），
 * 跳过的空行照样占行号，引号里的换行不另算一行，和 Excel 左边的行号一致。
 * 注意：lib/types.ts 里 OrganizerImportRow.row 的注释写的是「从 1 起」，这里的解释（表头占第 1 行）
 * 待主导确认（提案第 5 节 Q6）。
 */
import type { AgeBand, DeviceType, OrganizerImportRow, StudentStatus } from '../types';
import { AGE_BANDS } from '../types';
import { DEVICE_TYPES, STUDENT_STATUSES, TRANSPORT_LEVELS } from '../validation';
import {
  CA_PROVINCE_CODES,
  COLUMN_NAMES,
  DEVICES_NONE,
  LIST_SEPARATOR,
  STATE_NAME_MAX_CHARS,
  columnOrder,
  columnRange,
  isColumnName,
  isUsStateCode,
  usStateCodeForName,
  type ColumnName,
} from './columns';
import { detectDelimiter, parseCsv, type CsvRecord } from './csv';
import { cleanHeaderText, columnLetter, echo, isIdentifyingHeader, normalizeHeader, stripInvisible, trimCell } from './header';
import {
  makeNotice,
  makeRejection,
  makeRowError,
  type HeaderRef,
  type ImportNotice,
  type ImportRejection,
  type RejectionCode,
  type RejectionParams,
  type RowError,
  type RowErrorCode,
  type RowErrorParams,
} from './messages';

// ───────────────────────────── 上限（D6） ─────────────────────────────

/** 文件大小上限：1 MB。 */
export const MAX_FILE_BYTES = 1024 * 1024;
/** 学生行数上限（不含表头和空行）。 */
export const MAX_STUDENT_ROWS = 2000;
/** 页面上最多列出多少条行内错误，其余用提示 more_problems（「还有 N 条」）。 */
export const ROW_ERRORS_SHOWN = 200;
/** 表头一行最多多少格（含没有列名的空格）。模板只有 9 列，100 留了很大的余量。 */
export const MAX_HEADER_CELLS = 100;

// ───────────────────────────── 结果类型 ─────────────────────────────

/** 整份拒绝。 */
export type RejectedResult = ImportRejection & { status: 'rejected' };

/** 有行内错误，整份不导入。 */
export interface RowErrorsResult {
  status: 'row_errors';
  /** 全部问题，按行号、再按模板列顺序（整行的问题排在该行最前）。 */
  errors: RowError[];
  /** 问题条数（= errors.length）。 */
  problem_count: number;
  /** 有问题的行数。 */
  rows_affected: number;
  /** 学生行数（不含表头和空行）。 */
  student_rows: number;
}

/** 导入成功后的数据质量汇总。 */
export interface ImportSummary {
  /** 学生行数。 */
  student_rows: number;
  /** 跳过的完全空白的行数（整份文件里，含表头之前的）。 */
  blank_rows_skipped: number;
  /** 表头里没有的模板列（这些列对每名学生都是未知），按模板顺序。 */
  missing_columns: ColumnName[];
  /** 每列值为未知（留空）的学生行数；表头里没有的列 = student_rows。不按取值分组。 */
  blank_cells: Record<ColumnName, number>;
}

/** 导入成功。 */
export interface ImportOk {
  status: 'ok';
  /** 每名学生一行，按文件顺序。 */
  rows: OrganizerImportRow[];
  summary: ImportSummary;
  /** 页面上要显示的提示（代码 + 参数）：学生数，以及（有的话）跳过的空行、缺的列。标题是提示 import_ok，由界面加。 */
  notices: ImportNotice[];
}

export type ImportResult = RejectedResult | RowErrorsResult | ImportOk;

function reject<C extends RejectionCode>(code: C, params: RejectionParams[C]): RejectedResult {
  return { status: 'rejected', ...makeRejection(code, params) } as RejectedResult;
}

// ───────────────────────────── 读文件之前 ─────────────────────────────

/**
 * 读文件之前的检查：文件名不是 `.csv`、或超过 1 MB → 整份拒绝；没问题返回 null。
 * 不回显文件名（文件名里可能有学生姓名）。
 */
export function checkRosterFile(file: { name: string; size: number }): RejectedResult | null {
  if (!/\.csv$/i.test(file.name.trim())) return reject('not_csv', {});
  if (file.size > MAX_FILE_BYTES) return reject('file_too_large', { max_bytes: MAX_FILE_BYTES, max_rows: MAX_STUDENT_ROWS });
  return null;
}

// ───────────────────────────── 单元格 ─────────────────────────────

type Push = <C extends RowErrorCode>(code: C, params: RowErrorParams[C]) => void;

const DIGITS_RE = /^\d+$/;
const NUMBER_RE = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
/**
 * 两个 ASCII 字母（国家代码、美国州代码）。先查这个再 toUpperCase：`ß`.toUpperCase() 是 `SS`，不能让它混过去。
 * 转大写后与 lib/validation.ts 的 COUNTRY_RE（/^[A-Z]{2}$/，没有导出）一致。
 */
const TWO_ASCII_LETTERS_RE = /^[A-Za-z]{2}$/;
/** 非美国的州 / 省：字母（含重音、中日韩文字）、空格、连字符、撇号、句点，1–40 个字符，至少一个字母。 */
const REGION_NAME_RE = new RegExp("^[\\p{L}\\p{M} '’.\\-]+$", 'u');
const HAS_LETTER_RE = new RegExp('\\p{L}', 'u');

/** 「USA」「United States」之类 → 提示用 US。只用于报错提示。 */
const US_COUNTRY_NAMES: ReadonlySet<string> = new Set(['usa', 'us', 'unitedstates', 'unitedstatesofamerica', 'america']);
/** 「United Kingdom」「England」之类 → 提示用 GB。只用于报错提示。 */
const GB_COUNTRY_NAMES: ReadonlySet<string> = new Set([
  'unitedkingdom',
  'greatbritain',
  'britain',
  'england',
  'scotland',
  'wales',
  'northernireland',
]);
/** 两个字母、但不是 ISO 3166 代码的常见写法 → 正确的代码。 */
const NON_ISO_COUNTRY_CODES: ReadonlyMap<string, string> = new Map([['UK', 'GB']]);

/** 州那一格里表示「不知道 / 没有」的占位词（不分大小写）：应当留空，不能当成州名。 */
const STATE_PLACEHOLDERS: ReadonlySet<string> = new Set([
  'na',
  'n/a',
  'n.a.',
  'none',
  'unknown',
  'unk',
  'tbd',
  'tbc',
  'not sure',
  'other',
  'null',
  '-',
  '?',
  'desconocido',
  'no se',
  'no sé',
]);

/** 用户在 self_reported_status 里写的 none（这一列没有 none）。 */
const STATUS_NONE_WORD = 'none';

const inRange = (n: number, r: { min: number; max: number }) => Number.isFinite(n) && n >= r.min && n <= r.max;

function parseGrade(raw: string, push: Push): number | null {
  if (raw === '') return null;
  const range = columnRange('grade');
  if (DIGITS_RE.test(raw)) {
    const n = Number(raw);
    if (inRange(n, range)) return n;
  }
  // 「11th」「Grade 11」「11.0」→ 提示写 11（只提示 1–12 年级，不替用户改）。
  const m = raw.match(/^(?:grade\s*)?(\d{1,2})(?:\s*(?:st|nd|rd|th))?(?:\s*grade)?$/i) ?? raw.match(/^(\d{1,2})\.0+$/);
  const n = m ? Number(m[1]) : NaN;
  push('grade_invalid', { value: echo(raw), suggested: n >= 1 && n <= 12 ? n : null });
  return null;
}

function parseAgeBand(raw: string, push: Push): AgeBand | null {
  if (raw === '') return null;
  const lower = raw.toLowerCase();
  const exact = AGE_BANDS.find((b) => b === lower);
  if (exact) return exact;
  // 「13-17」「18+」「under 13」→ 提示正确写法；写的是年龄数字时提示对应的年龄段。
  const loose = lower.replace(/\+$/, '_plus').replace(/[-\s]+/g, '_').replace(/_+/g, '_');
  let suggested: AgeBand | null = AGE_BANDS.find((b) => b === loose) ?? null;
  if (suggested === null && /^\d{1,3}$/.test(raw)) {
    const age = Number(raw);
    if (age <= 120) suggested = age < 13 ? 'under_13' : age <= 17 ? '13_17' : '18_plus';
  }
  push('age_band_invalid', { value: echo(raw), suggested });
  return null;
}

interface CountryCell {
  value: string | null;
  /** blank = 留空；ok = 合法；invalid = 不合法（已报错）。 */
  state: 'blank' | 'ok' | 'invalid';
  /** 不合法时提示的代码（US、GB 的常见写法）。 */
  suggested: string | null;
}

function parseCountry(raw: string, push: Push): CountryCell {
  if (raw === '') return { value: null, state: 'blank', suggested: null };
  // 国家这一格不查占位词：NA 是纳米比亚的 ISO 代码，照收。
  if (TWO_ASCII_LETTERS_RE.test(raw)) {
    const upper = raw.toUpperCase();
    const iso = NON_ISO_COUNTRY_CODES.get(upper);
    if (iso === undefined) return { value: upper, state: 'ok', suggested: null };
    push('country_not_iso', { value: echo(raw), suggested: iso });
    return { value: null, state: 'invalid', suggested: iso };
  }
  const letters = raw.toLowerCase().replace(/[^a-z]/g, '');
  const suggested = US_COUNTRY_NAMES.has(letters) ? 'US' : GB_COUNTRY_NAMES.has(letters) ? 'GB' : null;
  push('country_invalid', { value: echo(raw), suggested });
  return { value: null, state: 'invalid', suggested };
}

/**
 * raw = 去掉了所有看不见的字符的值（查代码、占位词用；两个字母的代码也存它）；
 * name = 只去掉首尾的值（非美国的州 / 省名称原样存）。
 */
function parseState(raw: string, name: string, country: CountryCell, push: Push): string | null {
  if (raw === '') return null;
  if (country.state === 'blank') {
    // 没有国家就存不下州（StudentProfile.region.country 必填），也不从 CA 猜成美国。
    push('state_without_country', {});
    return null;
  }
  // na、n/a、unknown……：不知道就留空，不能当成州名存下来（对所有国家都查）。
  if (STATE_PLACEHOLDERS.has(raw.toLowerCase())) {
    push('state_placeholder', { value: echo(raw) });
    return null;
  }
  // 国家写错但看得出是美国（如 USA）时也按美国查州，免得改完国家再报一轮。
  const effective = country.state === 'ok' ? country.value : country.suggested;
  const twoLetters = TWO_ASCII_LETTERS_RE.test(raw);
  if (effective === 'US') {
    if (twoLetters && isUsStateCode(raw.toUpperCase())) return raw.toUpperCase();
    const code = usStateCodeForName(raw);
    if (code !== null) push('state_us_name', { value: echo(raw), code });
    else push('state_us_invalid', { value: echo(raw) });
    return null;
  }
  // 只查加拿大：country = CA 而 state 是美国州代码（不是加拿大的省 / 地区代码），多半是美国学生的国家填错了。
  if (effective === 'CA' && twoLetters) {
    const upper = raw.toUpperCase();
    if (isUsStateCode(upper) && !CA_PROVINCE_CODES.includes(upper)) {
      push('state_us_code_in_canada', { value: echo(raw) });
      return null;
    }
  }
  // 去掉看不见的字符后是两个字母的代码（如 ON）：按代码收，不当名称（名称才原样存）。
  if (twoLetters) return raw;
  if (Array.from(name).length <= STATE_NAME_MAX_CHARS && REGION_NAME_RE.test(name) && HAS_LETTER_RE.test(name)) return name;
  push('state_invalid', { value: echo(name) });
  return null;
}

function parseHours(raw: string, push: Push): number | null {
  if (raw === '') return null;
  const range = columnRange('hours_per_week');
  if (NUMBER_RE.test(raw) && inRange(Number(raw), range)) return Number(raw);
  // 「10 hrs」→ 提示写 10。
  const m = raw.match(/^(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)$/i);
  const suggested = m && inRange(Number(m[1]), range) ? String(Number(m[1])) : null;
  push('hours_invalid', { value: echo(raw), suggested });
  return null;
}

function parseBudget(raw: string, push: Push): number | null {
  if (raw === '') return null;
  const range = columnRange('budget_usd');
  if (NUMBER_RE.test(raw) && inRange(Number(raw), range)) return Number(raw);
  // 「$1,200」「1200 USD」→ 提示写 1200。只去掉千位逗号（1,200），不碰「1,5」这种小数逗号。
  let s = raw.replace(/^\$\s*/, '').replace(/^usd\s*/i, '').replace(/\s*usd$/i, '').trim();
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  const suggested = s !== raw && NUMBER_RE.test(s) && inRange(Number(s), range) ? String(Number(s)) : null;
  push('budget_invalid', { value: echo(raw), suggested });
  return null;
}

function parseTransport(raw: string, push: Push): OrganizerImportRow['transport_level'] {
  if (raw === '') return null;
  const lower = raw.toLowerCase();
  const level = TRANSPORT_LEVELS.find((t) => t === lower);
  if (level) return level;
  push('transport_invalid', { value: echo(raw) });
  return null;
}

/** 拆分号分隔的列表：每项去首尾空白（保留原来的大小写，回显用），去掉空项。比较时再转小写。 */
function splitList(raw: string): string[] {
  return raw
    .split(LIST_SEPARATOR)
    .map(trimCell)
    .filter((s) => s !== '');
}

/** 去重并按取值清单的顺序排。 */
function canonical<T extends string>(items: readonly T[], order: readonly T[]): T[] {
  const set = new Set(items);
  return order.filter((v) => set.has(v));
}

/** 多值列里第一个不认识的项：一格只报这一条（回显用户写的原样）。 */
function pushListItemError(item: string, invalidCode: 'device_invalid' | 'status_invalid', push: Push): void {
  push(item.includes(',') ? 'list_uses_commas' : invalidCode, { value: echo(item) });
}

function parseDevices(raw: string, push: Push): DeviceType[] | null {
  if (raw === '') return null;
  const items = splitList(raw);
  if (items.length === 0) {
    push('list_empty', { value: echo(raw) });
    return null;
  }
  const found: DeviceType[] = [];
  let none = false;
  let firstInvalid: string | null = null;
  for (const item of items) {
    const lower = item.toLowerCase();
    if (lower === DEVICES_NONE) {
      none = true;
      continue;
    }
    const device = DEVICE_TYPES.find((d) => d === lower);
    if (device) found.push(device);
    else if (firstInvalid === null) firstInvalid = item;
  }
  if (firstInvalid !== null) {
    pushListItemError(firstInvalid, 'device_invalid', push);
    return null;
  }
  if (none && found.length > 0) {
    push('devices_none_mixed', {});
    return null;
  }
  return none ? [] : canonical(found, DEVICE_TYPES);
}

function parseStatuses(raw: string, push: Push): StudentStatus[] | null {
  if (raw === '') return null;
  const items = splitList(raw);
  if (items.length === 0) {
    push('list_empty', { value: echo(raw) });
    return null;
  }
  const found: StudentStatus[] = [];
  let firstInvalid: string | null = null;
  for (const item of items) {
    const lower = item.toLowerCase();
    const status = STUDENT_STATUSES.find((s) => s === lower);
    if (status) found.push(status);
    else if (firstInvalid === null) firstInvalid = item;
  }
  if (firstInvalid !== null) {
    if (firstInvalid.toLowerCase() === STATUS_NONE_WORD) push('status_none', {});
    else pushListItemError(firstInvalid, 'status_invalid', push);
    return null;
  }
  return canonical(found, STUDENT_STATUSES);
}

/** 校验一行（前 header 宽度个格子；单元格个数已查过）。有错时返回 null，错误写进 errors。 */
function parseRow(row: number, cells: CsvRecord, index: ReadonlyMap<ColumnName, number>, errors: RowError[]): OrganizerImportRow | null {
  const before = errors.length;
  /** 只去掉首尾空白和看不见的字符。 */
  const trimmed = (name: ColumnName): string => {
    const i = index.get(name);
    return i === undefined ? '' : trimCell(cells[i]);
  };
  /** 再去掉中间看不见的字符（除了非美国的州 / 省名称，各列都用这个校验）。 */
  const get = (name: ColumnName): string => stripInvisible(trimmed(name)).trim();
  const pushFor =
    (column: ColumnName): Push =>
    (code, params) => {
      errors.push(makeRowError(row, column, code, params));
    };
  const grade = parseGrade(get('grade'), pushFor('grade'));
  const age_band = parseAgeBand(get('age_band'), pushFor('age_band'));
  const country = parseCountry(get('country'), pushFor('country'));
  const state = parseState(get('state'), trimmed('state'), country, pushFor('state'));
  const hours = parseHours(get('hours_per_week'), pushFor('hours_per_week'));
  const budget = parseBudget(get('budget_usd'), pushFor('budget_usd'));
  const transport = parseTransport(get('transport'), pushFor('transport'));
  const devices = parseDevices(get('devices'), pushFor('devices'));
  const statuses = parseStatuses(get('self_reported_status'), pushFor('self_reported_status'));
  if (errors.length > before) return null;
  return {
    row,
    grade,
    age_band,
    country: country.value,
    state,
    hours_per_week_available: hours,
    budget_usd: budget,
    transport_level: transport,
    devices,
    statuses,
  };
}

// ───────────────────────────── 整份 ─────────────────────────────

const isBlankRecord = (r: CsvRecord): boolean => r.every((c) => trimCell(c) === '');

/** 最后一个有值的格子之后的长度（全空 → 0）。 */
function filledLength(r: CsvRecord): number {
  for (let i = r.length - 1; i >= 0; i--) if (trimCell(r[i]) !== '') return i + 1;
  return 0;
}

interface HeaderCell {
  index: number;
  /** 去掉 BOM、首尾空白后的原文。 */
  text: string;
  /** 规范化后的列名。 */
  norm: string;
  letter: string;
}

const headerRef = (c: HeaderCell): HeaderRef => ({ header: echo(c.text), letter: c.letter });

/**
 * 解析并校验整份名单（文件已按 UTF-8 读成文本）。纯函数：同样的文本永远得到同样的结果。
 * 页面应先调用 checkRosterFile；这里对超大文本也会拒绝（字符数超过 1 MB 时字节数一定也超过）。
 */
export function importRoster(text: string): ImportResult {
  if (text.length > MAX_FILE_BYTES) return reject('file_too_large', { max_bytes: MAX_FILE_BYTES, max_rows: MAX_STUDENT_ROWS });
  // 按 UTF-8 解码失败的字节会变成 U+FFFD；UTF-16 文件按 UTF-8 读会带出 NUL。
  if (text.includes('�') || text.includes('\u0000')) return reject('not_utf8', {});

  const parsed = parseCsv(text);
  if (!parsed.ok) return reject('unclosed_quote', { row: parsed.record });
  const records = parsed.records;

  const headerAt = records.findIndex((r) => !isBlankRecord(r));
  if (headerAt === -1) return reject('empty_file', {});
  const delimiter = detectDelimiter(text);
  if (delimiter !== ',') return reject('wrong_delimiter', { delimiter: delimiter === ';' ? 'semicolon' : 'tab' });
  // 表头宽度 = 到最后一个有值的格子为止（Excel 常在后面补空格子，那些不算）。只扫表头这一行，
  // 先于任何逐格规范化和逐行的扫描：构造的超宽表头不能让页面卡住。
  const headerWidth = filledLength(records[headerAt]);
  if (headerWidth > MAX_HEADER_CELLS) return reject('too_many_columns', { count: headerWidth, max_columns: MAX_HEADER_CELLS });

  const header: HeaderCell[] = records[headerAt].slice(0, headerWidth).map((raw, index) => ({
    index,
    text: cleanHeaderText(raw),
    norm: normalizeHeader(raw),
    letter: columnLetter(index),
  }));
  // 一列模板列都没有：第一行可能就是数据（可能带姓名），所以什么都不回显。
  if (!header.some((c) => isColumnName(c.norm))) return reject('no_template_columns', {});

  const named = header.filter((c) => c.text !== '');
  const others = named.filter((c) => !isColumnName(c.norm));
  const identifying = others.filter((c) => isIdentifyingHeader(c.text));
  if (identifying.length > 0) return reject('identifying_column', { columns: identifying.map(headerRef) });
  if (others.length > 0) return reject('unknown_column', { columns: others.map(headerRef) });

  const index = new Map<ColumnName, number>();
  const duplicates: { column: ColumnName; letters: string[] }[] = [];
  for (const name of COLUMN_NAMES) {
    const cells = header.filter((c) => c.norm === name);
    if (cells.length > 1) duplicates.push({ column: name, letters: cells.map((c) => c.letter) });
    if (cells.length > 0) index.set(name, cells[0].index);
  }
  if (duplicates.length > 0) return reject('duplicate_column', { duplicates });

  const blankRows = records.filter(isBlankRecord).length;
  const students: { row: number; cells: CsvRecord }[] = [];
  for (let k = headerAt + 1; k < records.length; k++) {
    if (!isBlankRecord(records[k])) students.push({ row: k + 1, cells: records[k] });
  }
  if (students.length === 0) return reject('no_student_rows', {});
  if (students.length > MAX_STUDENT_ROWS) return reject('too_many_rows', { count: students.length, max_rows: MAX_STUDENT_ROWS });

  // 没有列名的列：下面全空就忽略（Excel 常带出空列），有任何值就拒绝。只扫学生行（不超过 2,000 行），
  // 不扫空行：一个 1 MB、上百万个空行的文件不能让页面卡住。
  const unnamedWithData = header.filter((c) => c.text === '' && students.some((s) => trimCell(s.cells[c.index] ?? '') !== ''));
  if (unnamedWithData.length > 0) return reject('unnamed_column', { letters: unnamedWithData.map((c) => c.letter) });

  // ── 逐行校验 ──
  const errors: RowError[] = [];
  const rows: OrganizerImportRow[] = [];
  for (const { row, cells } of students) {
    // 单元格个数和表头对不上：这一行报错，不尝试对齐。多出来的格子全是空的不算（电子表格常这样导出）。
    const actual = cells.length < header.length ? cells.length : Math.max(header.length, filledLength(cells));
    if (actual !== header.length) {
      errors.push(makeRowError(row, null, 'cell_count_mismatch', { expected: header.length, actual }));
      continue;
    }
    const parsedRow = parseRow(row, cells, index, errors);
    if (parsedRow) rows.push(parsedRow);
  }

  if (errors.length > 0) {
    const order = (e: RowError) => (e.column === null ? -1 : columnOrder(e.column));
    // Array.prototype.sort 是稳定排序：同一格里的多个问题保持原顺序。
    errors.sort((a, b) => a.row - b.row || order(a) - order(b));
    const rowsAffected = new Set(errors.map((e) => e.row)).size;
    return {
      status: 'row_errors',
      errors,
      problem_count: errors.length,
      rows_affected: rowsAffected,
      student_rows: students.length,
    };
  }

  // ── 导入成功 ──
  const missing = COLUMN_NAMES.filter((name) => !index.has(name));
  const blank = {} as Record<ColumnName, number>;
  for (const name of COLUMN_NAMES) {
    const i = index.get(name);
    blank[name] = i === undefined ? students.length : students.filter((s) => trimCell(s.cells[i]) === '').length;
  }
  const notices: ImportNotice[] = [makeNotice('student_rows', { count: rows.length })];
  if (blankRows > 0) notices.push(makeNotice('blank_rows_skipped', { count: blankRows }));
  if (missing.length > 0) notices.push(makeNotice('missing_columns', { columns: missing }));
  return {
    status: 'ok',
    rows,
    summary: { student_rows: rows.length, blank_rows_skipped: blankRows, missing_columns: missing, blank_cells: blank },
    notices,
  };
}

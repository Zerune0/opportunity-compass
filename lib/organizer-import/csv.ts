/**
 * 手写的 CSV 解析（RFC 4180，纯函数，不加依赖）。
 *
 * - 双引号字段、`""` 转义、CRLF / LF（以及单独的 CR）换行、开头的 BOM、引号字段里的换行。
 * - 文件末尾的一个换行不产生空记录；更多的空行照常是（空）记录，由调用方决定跳过。
 * - 宽松处理两种不规范写法（Excel 不会产生，手写文件偶尔会有）：没加引号的字段中间的 `"` 当普通字符；
 *   闭合引号后面紧跟的字符原样接在字段后面。只有「引号一直没闭合」算解析失败（后面所有行都会被吞进一格）。
 * - 不做任何 trim：单元格的首尾空格由调用方处理。
 *
 * `detectDelimiter` 看第一行非空行（引号外）里逗号、分号、制表符各有几个，让调用方认出
 * 欧洲版 Excel 常见的分号分隔文件和制表符分隔文件。
 */

/** 一条记录 = 一行的全部单元格（原样，不 trim）。 */
export type CsvRecord = string[];

export type CsvParseResult =
  | { ok: true; records: CsvRecord[] }
  /** record = 没闭合的引号字段从第几条记录开始（1 起，等于表格里的行号）。 */
  | { ok: false; error: 'unclosed_quote'; record: number };

const QUOTE = 0x22;
const LF = 0x0a;
const CR = 0x0d;

/** 去掉开头的 BOM（U+FEFF）。 */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** 解析 CSV 文本。delimiter 缺省为逗号。 */
export function parseCsv(text: string, delimiter: ',' | ';' | '\t' = ','): CsvParseResult {
  const src = stripBom(text);
  const n = src.length;
  const records: CsvRecord[] = [];
  if (n === 0) return { ok: true, records };
  const delim = delimiter.charCodeAt(0);
  let row: CsvRecord = [];
  let i = 0;
  for (;;) {
    let field = '';
    if (src.charCodeAt(i) === QUOTE) {
      const opened = records.length + 1;
      i++;
      for (;;) {
        const q = src.indexOf('"', i);
        if (q === -1) return { ok: false, error: 'unclosed_quote', record: opened };
        field += src.slice(i, q);
        if (src.charCodeAt(q + 1) === QUOTE) {
          field += '"';
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
    }
    // 不带引号的字段，或闭合引号之后多出来的字符（宽松：原样接上）。
    let j = i;
    while (j < n) {
      const c = src.charCodeAt(j);
      if (c === delim || c === LF || c === CR) break;
      j++;
    }
    field += src.slice(i, j);
    i = j;
    row.push(field);
    if (i >= n) {
      records.push(row);
      break;
    }
    const c = src.charCodeAt(i);
    if (c === delim) {
      i++;
      continue;
    }
    i += c === CR && src.charCodeAt(i + 1) === LF ? 2 : 1;
    records.push(row);
    row = [];
    if (i >= n) break;
  }
  return { ok: true, records };
}

/**
 * 猜分隔符：数第一行非空行（引号外）里的逗号、分号、制表符。
 * 分号或制表符比逗号多时返回它，否则返回逗号（单列文件没有任何分隔符，也返回逗号）。
 * 只看表头那一行，数据里 `devices` 的分号不影响判断。
 */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const src = stripBom(text);
  let comma = 0;
  let semicolon = 0;
  let tab = 0;
  let inQuotes = false;
  let content = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') i++;
        else inQuotes = false;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      content = true;
    } else if (c === '\n' || c === '\r') {
      if (content) break;
      // 空行（可能只有分隔符）：重新数下一行。
      comma = semicolon = tab = 0;
    } else if (c === ',') comma++;
    else if (c === ';') semicolon++;
    else if (c === '\t') tab++;
    else if (c.trim() !== '') content = true;
  }
  if (semicolon > comma && semicolon >= tab) return ';';
  if (tab > comma) return '\t';
  return ',';
}

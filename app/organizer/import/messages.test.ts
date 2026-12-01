/**
 * 文字目录（./messages.en.ts）与说明（./messages.meta.ts）：键一一对应；模板只有 {name} 占位符（没有复数 / 条件语法）；
 * 每个占位符都有示例参数、示例参数都用得上；formatImportMessage 与 messages/catalog.ts 的 translate() 行为相同；
 * buildTranslationList 的清单。
 * 页面实际传入的参数类型与示例一致、每个代码都有文字、提案原文逐字对得上：见 ./present.test.ts。
 */
import { describe, expect, it } from 'vitest';
import { IMPORT_MESSAGES, isImportMessageKey, type ImportMessageKey, type ImportMessageValues } from './messages.en';
import { IMPORT_MESSAGE_META, buildTranslationList } from './messages.meta';
import { formatImportMessage } from './text';

const KEYS = Object.keys(IMPORT_MESSAGES) as ImportMessageKey[];
const PLACEHOLDER = /\{(\w+)\}/g;
const placeholdersOf = (template: string): string[] => [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]))];

/** messages/catalog.ts 的 translate() 里的替换（照抄，用来对照；不 import messages/）。 */
const reference = (template: string, values: ImportMessageValues): string =>
  template.replace(/\{(\w+)\}/g, (token, name) => (Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token));

describe('目录与说明一一对应', () => {
  it('键相同，顺序也相同', () => {
    expect(Object.keys(IMPORT_MESSAGE_META)).toEqual(KEYS);
  });

  it('键是以 import. 开头的点分代码，互不重复', () => {
    for (const key of KEYS) expect(key, key).toMatch(/^import(\.[a-z0-9_]+)+$/);
    expect(new Set(KEYS).size).toBe(KEYS.length);
    expect(isImportMessageKey('import.page.heading')).toBe(true);
    expect(isImportMessageKey('import.page.nope')).toBe(false);
    expect(isImportMessageKey('toString')).toBe(false);
  });

  it('where 是一句中文短语', () => {
    for (const key of KEYS) {
      const { where } = IMPORT_MESSAGE_META[key];
      expect(where.trim().length, key).toBeGreaterThan(3);
      expect(where, key).toMatch(/[一-鿿]/);
    }
  });
});

describe('模板', () => {
  it('只有 {name} 占位符：去掉占位符后没有别的花括号（没有复数、选择之类的语法）', () => {
    for (const key of KEYS) expect(IMPORT_MESSAGES[key].replace(PLACEHOLDER, ''), key).not.toMatch(/[{}]/);
  });

  it('每个占位符都有示例参数，示例参数都用得上；示例值是字符串或有限数字', () => {
    for (const key of KEYS) {
      const { sample } = IMPORT_MESSAGE_META[key];
      expect(Object.keys(sample).sort(), key).toEqual(placeholdersOf(IMPORT_MESSAGES[key]).sort());
      for (const [name, value] of Object.entries(sample)) {
        expect(typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)), `${key} ${name}`).toBe(true);
      }
    }
  });

  it('用示例参数渲染后没有剩下的 {…}', () => {
    for (const key of KEYS) expect(formatImportMessage(key, IMPORT_MESSAGE_META[key].sample), key).not.toMatch(/\{\w+\}/);
  });

  it('页面承诺文件从不上传：没有一句叫用户「upload」（只有 never / not uploaded）', () => {
    for (const key of KEYS) expect(IMPORT_MESSAGES[key], key).not.toMatch(/\bupload\b/i);
    const uploaded = KEYS.filter((k) => /uploaded/i.test(IMPORT_MESSAGES[k]));
    for (const key of uploaded) expect(IMPORT_MESSAGES[key], key).toMatch(/(never|not) uploaded/);
  });

  it('文字干净：非空，首尾没有空白，没有连续空格', () => {
    for (const key of KEYS) {
      const text = IMPORT_MESSAGES[key];
      expect(text.length, key).toBeGreaterThan(0);
      expect(text, key).toBe(text.trim());
      expect(text, key).not.toMatch(/ {2}/);
    }
  });
});

describe('formatImportMessage 与 translate() 行为相同', () => {
  const tricky: ImportMessageValues[] = [
    {},
    { value: '{min}', min: 1, max: 17, header: '{letter}', letter: 'B' },
    { value: '$& $1 $$ $`', suggested: "$'", allowed: '{allowed}' },
    { count: 0, max_rows: 2000, max_mb: 1.5, file: 'a.csv', extra: 'unused' },
  ];

  it('对每个键、每组参数，结果和照抄的 translate() 一样', () => {
    for (const key of KEYS) {
      for (const values of [IMPORT_MESSAGE_META[key].sample, ...tricky]) {
        expect(formatImportMessage(key, values), key).toBe(reference(IMPORT_MESSAGES[key], values));
      }
    }
  });

  it('只替换一次：值里的 {…} 原样保留；没给的占位符原样保留；数字转成文字', () => {
    expect(formatImportMessage('import.header_ref', { header: '{letter}', letter: 'B' })).toBe('"{letter}" (column B)');
    expect(formatImportMessage('import.header_ref', { header: 'notes' })).toBe('"notes" (column {letter})');
    expect(formatImportMessage('import.notice.student_rows', { count: 12 })).toBe('Students in the list: 12');
    expect(formatImportMessage('import.row.list_empty', { value: '$&' })).toContain('"$&" has no values');
  });
});

describe('buildTranslationList', () => {
  const list = buildTranslationList();

  it('每个键一条，按目录顺序；英文、where、示例与目录和说明一致', () => {
    expect(list.map((e) => e.code)).toEqual(KEYS);
    for (const e of list) {
      expect(e.en).toBe(IMPORT_MESSAGES[e.code]);
      expect(e.where).toBe(IMPORT_MESSAGE_META[e.code].where);
      expect(e.sample).toEqual(IMPORT_MESSAGE_META[e.code].sample);
    }
  });

  it('params 是「名字: 类型」清单，从示例参数推出；没有参数时为空字符串', () => {
    const byCode = new Map(list.map((e) => [e.code, e]));
    expect(byCode.get('import.row.cell_count_mismatch')?.params).toBe('actual: number, expected: number');
    expect(byCode.get('import.header_ref')?.params).toBe('header: string, letter: string');
    expect(byCode.get('import.row.grade_invalid.suggested')?.params).toBe(
      'value: string, min: number, max: number, suggested: number, grade_name: string',
    );
    expect(byCode.get('import.rejected.title')?.params).toBe('');
  });

  it('返回的是副本：改清单不影响说明', () => {
    const e = list.find((x) => x.code === 'import.header_ref')!;
    e.sample.header = 'changed';
    expect(IMPORT_MESSAGE_META['import.header_ref'].sample.header).toBe('student_name');
  });
});

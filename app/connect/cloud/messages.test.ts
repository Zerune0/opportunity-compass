/**
 * Connect 云端的文字目录（./messages：每个包一个文件）——对所有文件都成立的规则，各包填自己的文件时自动检查：
 * - 一个键只在一个文件里（合并时不会悄悄盖掉）；键是 connect.cloud.<area>.<name> 的点分代码；每个文件只用自己的 area；
 * - 每个文件的说明（meta）与目录一一对应、顺序相同；每个占位符都有示例参数，示例参数都用得上；
 * - 模板只有 {name} 占位符；文字干净（非空、首尾没有空白、没有连续空格）；云端页面不是演示，不说 demo；
 * - formatCloudMessage 与 messages/catalog.ts 的 translate() 的替换规则相同（只替换一次，没给的占位符原样保留）。
 */
import { describe, expect, it } from 'vitest';
import { CLOUD_CATALOGS, CONNECT_CLOUD_MESSAGES, CONNECT_CLOUD_META, isCloudMessageKey, type CloudCatalogName, type CloudMessageKey } from './messages';
import { formatCloudMessage } from './text';

const PLACEHOLDER = /\{(\w+)\}/g;
const placeholdersOf = (template: string): string[] => [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]))].sort();
const ALL_KEYS = Object.keys(CONNECT_CLOUD_MESSAGES) as CloudMessageKey[];
const FILES = Object.keys(CLOUD_CATALOGS) as CloudCatalogName[];
const keysOf = (file: CloudCatalogName): string[] => Object.keys(CLOUD_CATALOGS[file].messages);
const textOf = (key: string): string => (CONNECT_CLOUD_MESSAGES as Record<string, string>)[key];

/** 每个文件可以用的 area（connect.cloud.<area>.…）。 */
const AREAS: Record<CloudCatalogName, string[]> = {
  common: ['common', 'hub', 'error'],
  publisher: ['publisher'],
  talent: ['talent'],
  student: ['quests', 'sharing'],
  review: ['review'],
};

/** messages/catalog.ts 的 translate() 里的替换（照抄，用来对照）。 */
const reference = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (token, name: string) => (Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token));

describe('the catalog files', () => {
  it('has the five files, and the merged catalog is exactly their keys (no key in two files)', () => {
    expect(FILES).toEqual(['common', 'publisher', 'talent', 'student', 'review']);
    const all = FILES.flatMap(keysOf);
    expect(new Set(all).size).toBe(all.length);
    expect(ALL_KEYS).toEqual(all);
    expect(Object.keys(CONNECT_CLOUD_META)).toEqual(all);
  });

  for (const file of ['common', 'publisher', 'talent', 'student', 'review'] as CloudCatalogName[]) {
    it(`${file}: keys are connect.cloud.<area>.<name> in its own areas; meta has the same keys in the same order`, () => {
      for (const key of keysOf(file)) {
        expect(key).toMatch(/^connect\.cloud\.[a-z0-9_]+(\.[a-z0-9_]+)+$/);
        expect(AREAS[file], key).toContain(key.split('.')[2]);
      }
      expect(Object.keys(CLOUD_CATALOGS[file].meta)).toEqual(keysOf(file));
    });
  }

  it('isCloudMessageKey', () => {
    expect(isCloudMessageKey('connect.cloud.hub.heading')).toBe(true);
    expect(isCloudMessageKey('connect.cloud.hub.nope')).toBe(false);
    expect(isCloudMessageKey('toString')).toBe(false);
  });
});

describe('templates', () => {
  it('only {name} placeholders: no other braces (no plural or select syntax)', () => {
    for (const key of ALL_KEYS) expect(textOf(key).replace(PLACEHOLDER, ''), key).not.toMatch(/[{}]/);
  });

  it('every placeholder has a sample value and every sample value is used; samples are strings or finite numbers', () => {
    for (const key of ALL_KEYS) {
      const { sample } = CONNECT_CLOUD_META[key];
      expect(Object.keys(sample).sort(), key).toEqual(placeholdersOf(textOf(key)));
      for (const [name, value] of Object.entries(sample)) {
        expect(typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)), `${key} ${name}`).toBe(true);
      }
      expect(formatCloudMessage(key, sample), key).not.toMatch(/\{\w+\}/);
    }
  });

  it('notes for translators, when given, are sentences', () => {
    for (const key of ALL_KEYS) {
      const { note } = CONNECT_CLOUD_META[key];
      if (note !== undefined) expect(note.trim().length, key).toBeGreaterThan(5);
    }
  });

  it('clean text: not empty, no leading or trailing space, no double spaces', () => {
    for (const key of ALL_KEYS) {
      const text = textOf(key);
      expect(text.length, key).toBeGreaterThan(0);
      expect(text, key).toBe(text.trim());
      expect(text, key).not.toMatch(/ {2}/);
    }
  });

  it('the cloud pages are not a demo and never say so', () => {
    for (const key of ALL_KEYS) expect(textOf(key), key).not.toMatch(/\bdemo\b/i);
    for (const key of keysOf('common')) expect(textOf(key), key).not.toMatch(/\bsample\b/i);
  });
});

describe('formatCloudMessage replaces like translate()', () => {
  const tricky: Record<string, string | number>[] = [
    {},
    { name: '{name}' },
    { name: '$& $1 $$ $`', extra: 'unused' },
    { name: 42 },
  ];

  it('for every key and every set of values', () => {
    for (const key of ALL_KEYS) {
      for (const values of [CONNECT_CLOUD_META[key].sample, ...tricky]) {
        expect(formatCloudMessage(key, values), key).toBe(reference(textOf(key), values));
      }
    }
  });

  it('interpolates once, keeps a missing placeholder, turns numbers into text', () => {
    expect(formatCloudMessage('connect.cloud.common.who.publisher', { name: '{name}' })).toBe('You are using Connect as the publisher {name}.');
    expect(formatCloudMessage('connect.cloud.common.who.publisher')).toBe('You are using Connect as the publisher {name}.');
    expect(formatCloudMessage('connect.cloud.common.who.publisher', { name: 7 })).toBe('You are using Connect as the publisher 7.');
    expect(formatCloudMessage('connect.cloud.common.who.publisher', { name: '$&' })).toBe('You are using Connect as the publisher $&.');
  });
});

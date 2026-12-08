/**
 * 取文字的机制（./text）：字典（messages/catalog）换成测试的版本，模拟译者把一些键并入之后：
 * - 字典里有这个键、英文一字不差 → 用字典的翻译，标站点语言；
 * - 字典里的英文和这里的英文源不一样（英文改过，译文过期）→ 三种语言都显示英文源，标 en；
 * - 字典里没有 → 英文源，标 en。真实字典里本包的键现在都已并入，所以测试版本的字典把一个键（NOT_MERGED）删掉，
 *   模拟「新加的键还没并入字典」。
 * 真实字典下的情况见 ./translation.test.ts。
 */
import { describe, expect, it, vi } from 'vitest';

/** 测试版本的字典里删掉的键：模拟一个还没并入字典的新键。 */
const NOT_MERGED = 'connect.cloud.hub.can_use_heading';

vi.mock('@/messages/catalog', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/messages/catalog')>();
  const extra = {
    en: {
      'connect.cloud.hub.heading': 'Connect',
      'connect.cloud.common.who.publisher': 'You are using Connect as the publisher {name}.',
      'connect.cloud.hub.intro': 'An earlier wording of the intro.',
    },
    zh: {
      'connect.cloud.hub.heading': '连接',
      'connect.cloud.common.who.publisher': '你正以发布者 {name} 的身份使用 Connect。',
      'connect.cloud.hub.intro': '旧的介绍译文。',
    },
    es: {
      'connect.cloud.hub.heading': 'Conectar',
      'connect.cloud.common.who.publisher': 'Usas Connect como el publicador {name}.',
      'connect.cloud.hub.intro': 'Una introducción antigua.',
    },
  } as const;
  const without = (d: Record<string, string>) => {
    const copy = { ...d };
    delete copy[NOT_MERGED];
    return copy;
  };
  const dictionaries = {
    en: without({ ...real.dictionaries.en, ...extra.en }),
    zh: without({ ...real.dictionaries.zh, ...extra.zh }),
    es: without({ ...real.dictionaries.es, ...extra.es }),
  } as unknown as typeof real.dictionaries;
  const translate: typeof real.translate = (locale, key, values = {}) =>
    (dictionaries[locale][key] ?? dictionaries.en[key] ?? key).replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token,
    );
  return { ...real, dictionaries, translate };
});

const { cloudKeyLang, formatCloudMessage, formatCloudMessageIn, isCloudKeyTranslated, isolate } = await import('./text');

describe('which language a key is shown in', () => {
  it('a key merged with the same English uses the dictionaries and is marked with the site language', () => {
    expect(isCloudKeyTranslated('connect.cloud.hub.heading')).toBe(true);
    expect(formatCloudMessageIn('zh', 'connect.cloud.hub.heading')).toBe('连接');
    expect(formatCloudMessageIn('es', 'connect.cloud.hub.heading')).toBe('Conectar');
    expect(formatCloudMessageIn('en', 'connect.cloud.hub.heading')).toBe('Connect');
    expect(cloudKeyLang('zh', 'connect.cloud.hub.heading')).toBe('zh');
    expect(cloudKeyLang('en', 'connect.cloud.hub.heading')).toBe('en');
  });

  it('a stale translation (the English changed since) is never shown: English source in every language, marked en', () => {
    expect(isCloudKeyTranslated('connect.cloud.hub.intro')).toBe(false);
    for (const locale of ['en', 'zh', 'es'] as const) {
      expect(formatCloudMessageIn(locale, 'connect.cloud.hub.intro')).toBe(formatCloudMessage('connect.cloud.hub.intro'));
      expect(cloudKeyLang(locale, 'connect.cloud.hub.intro')).toBe('en');
    }
    expect(formatCloudMessage('connect.cloud.hub.intro')).not.toBe('An earlier wording of the intro.');
  });

  it('a key not merged into the dictionaries (removed from the test dictionaries): English source in every language, marked en', () => {
    expect(isCloudKeyTranslated(NOT_MERGED)).toBe(false);
    for (const locale of ['en', 'zh', 'es'] as const) {
      expect(formatCloudMessageIn(locale, NOT_MERGED)).toBe('What you can use');
      expect(cloudKeyLang(locale, NOT_MERGED)).toBe('en');
    }
  });

  it('placeholders in a translated key: the value goes in once, literally', () => {
    const name = isolate('{name} $& 社团');
    expect(formatCloudMessageIn('zh', 'connect.cloud.common.who.publisher', { name })).toBe(`你正以发布者 ${name} 的身份使用 Connect。`);
    expect(formatCloudMessageIn('es', 'connect.cloud.common.who.publisher', { name })).toBe(`Usas Connect como el publicador ${name}.`);
  });
});

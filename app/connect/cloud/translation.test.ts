/**
 * F2 的键（./messages/common.en.ts：connect.cloud.common.* / connect.cloud.hub.* / connect.cloud.error.*）与真实字典：
 * - 还没有并入 messages/ 的键（PENDING_F2，按目录顺序逐字列出）在每种语言里都显示英文源；除此之外的键用字典。
 *   译者并入一批之后，把并入的键从这个清单里删掉，测试会检查它们的占位符与英文都对得上。
 * - 每个定义了的键都在 F2 的源文件里用到（作为带引号的字面量出现）；源文件里出现的每个 F2 键都有定义。
 * - 带参数的键只经纯函数（./access 的 whoLines）产生：参数与占位符一一对应、类型与示例相同；界面文件里不手写参数。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { whoLines } from './access';
import { ALL_READY } from './fixtures';
import { CLOUD_COMMON_MESSAGES } from './messages/common.en';
import { CONNECT_CLOUD_META, type CloudMessageKey } from './messages';
import { formatCloudMessage, formatCloudMessageIn, isCloudKeyTranslated, sayLine } from './text';

const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const F2_KEYS = Object.keys(CLOUD_COMMON_MESSAGES) as CloudMessageKey[];
const TRANSLATED = F2_KEYS.filter(isCloudKeyTranslated);
const PENDING = F2_KEYS.filter((key) => !isCloudKeyTranslated(key));
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

/**
 * F2 keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order.
 * connect_0004: publisher_status.unverified no longer says "not checked yet" (it is also shown after a reviewer withdrew
 * the verification); publisher_status.suspended and error.suspended point to the publisher page, which shows the reason.
 * error.reason_required and error.draft_limit are new.
 */
const PENDING_F2 = [
  // The step bar and (i) buttons of the long Connect pages (./step-flow.tsx): new, not translated yet.
  'connect.cloud.common.steps_label',
  'connect.cloud.common.step_state.completed',
  'connect.cloud.common.step_state.upcoming',
  'connect.cloud.common.step_title',
  'connect.cloud.common.change',
  'connect.cloud.common.more_about',
] as const;

/** The F2 source files that name its keys. */
const F2_FILES = ['./access.ts', './errors.ts', './shell.tsx', './hub-view.tsx', './page.tsx', './step-flow.tsx'];

describe('F2 keys and the dictionaries', () => {
  it('exactly the keys in PENDING_F2 fall back to English; every other F2 key uses the dictionaries', () => {
    expect(F2_KEYS).toHaveLength(85);
    expect(PENDING).toEqual([...PENDING_F2]);
    expect(TRANSLATED).toEqual(F2_KEYS.filter((key) => !(PENDING_F2 as readonly string[]).includes(key)));
  });

  for (const locale of LOCALES) {
    it(`${locale}: a translated key keeps its placeholders and is the dictionary's text`, () => {
      for (const key of TRANSLATED) {
        const k = key as CloudMessageKey & MessageKey;
        expect(placeholders(dictionaries[locale][k]), key).toEqual(placeholders(CLOUD_COMMON_MESSAGES[key as keyof typeof CLOUD_COMMON_MESSAGES]));
        const sample = CONNECT_CLOUD_META[key].sample;
        expect(formatCloudMessageIn(locale, key, sample), key).toBe(translate(locale, k, sample));
      }
    });

    it(`${locale}: a pending key shows the English source, with its values`, () => {
      for (const key of PENDING) {
        const sample = CONNECT_CLOUD_META[key].sample;
        const rendered = formatCloudMessageIn(locale, key, sample);
        expect(rendered, key).toBe(formatCloudMessage(key, sample));
        for (const name of placeholders(CLOUD_COMMON_MESSAGES[key as keyof typeof CLOUD_COMMON_MESSAGES])) {
          expect(rendered, `${key}: ${name}`).toContain(String(sample[name]));
        }
      }
    });
  }

  it('a stale translation is never shown', () => {
    const reworded = PENDING.filter((key) => Object.prototype.hasOwnProperty.call(dictionaries.en, key));
    for (const key of reworded) {
      for (const locale of LOCALES) expect(formatCloudMessageIn(locale, key), key).toBe(formatCloudMessage(key));
    }
  });
});

describe('F2 keys are used, and only defined keys are used', () => {
  const sources = F2_FILES.map(source).join('\n');

  it('every F2 key is named as a quoted literal in the F2 source files', () => {
    const unused = F2_KEYS.filter((key) => !sources.includes(`"${key}"`) && !sources.includes(`'${key}'`));
    expect(unused).toEqual([]);
  });

  it('every connect.cloud.common / hub / error key named in the sources is defined', () => {
    const named = [...sources.matchAll(/["'](connect\.cloud\.(?:common|hub|error)\.[a-z0-9_.]+)["']/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(70);
    for (const key of named) expect(F2_KEYS as string[], key).toContain(key);
  });

  it('keys with placeholders come only from whoLines, with the placeholders and the sample types', () => {
    const lines = Object.values(ALL_READY).flatMap(whoLines);
    const produced = new Set(lines.map((l) => l.key));
    for (const line of lines) {
      const template = CLOUD_COMMON_MESSAGES[line.key as keyof typeof CLOUD_COMMON_MESSAGES];
      expect(Object.keys(line.values).sort(), line.key).toEqual(placeholders(template));
      const sample = CONNECT_CLOUD_META[line.key].sample;
      for (const [name, value] of Object.entries(line.values)) expect(typeof value, `${line.key} ${name}`).toBe(typeof sample[name]);
      expect(sayLine(formatCloudMessage, line)).not.toMatch(/\{\w+\}/);
    }
    // The two step-flow keys take their values in ./step-flow.tsx (the step number and name, the topic of an (i) button).
    const STEP_FLOW: Record<string, string[]> = { 'connect.cloud.common.step_title': ['count', 'label', 'step'], 'connect.cloud.common.more_about': ['topic'] };
    for (const [key, names] of Object.entries(STEP_FLOW)) {
      expect(placeholders(CLOUD_COMMON_MESSAGES[key as keyof typeof CLOUD_COMMON_MESSAGES]), key).toEqual(names);
      for (const name of names) expect(source('./step-flow.tsx'), `${key} ${name}`).toMatch(new RegExp(`"${key.replace(/\./g, '\\.')}", \\{[^}]*\\b${name}\\b`));
    }
    expect(
      F2_KEYS.filter((k) => placeholders(CLOUD_COMMON_MESSAGES[k as keyof typeof CLOUD_COMMON_MESSAGES]).length > 0 && !produced.has(k) && !(k in STEP_FLOW)),
    ).toEqual([]);
    // The view files never pass values by hand.
    for (const file of ['./shell.tsx', './hub-view.tsx']) expect(source(file), file).not.toMatch(/values=\{\{/);
  });
});

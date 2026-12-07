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

/** F2 keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order. */
const PENDING_F2 = [
  'connect.cloud.common.nav_label',
  'connect.cloud.common.nav.hub',
  'connect.cloud.common.nav.quests',
  'connect.cloud.common.nav.sharing',
  'connect.cloud.common.nav.publisher',
  'connect.cloud.common.nav.talent',
  'connect.cloud.common.nav.review',
  'connect.cloud.common.who.student_13_17',
  'connect.cloud.common.who.student_18_plus',
  'connect.cloud.common.who.publisher',
  'connect.cloud.common.who.reviewer',
  'connect.cloud.common.publisher_status.unverified',
  'connect.cloud.common.publisher_status.verified',
  'connect.cloud.common.publisher_status.suspended',
  'connect.cloud.common.loading',
  'connect.cloud.common.signed_out',
  'connect.cloud.common.sign_in_link',
  'connect.cloud.common.no_account',
  'connect.cloud.common.finish_account_link',
  'connect.cloud.common.problem',
  'connect.cloud.common.retry',
  'connect.cloud.common.not_for_you',
  'connect.cloud.common.hub_link',
  'connect.cloud.hub.meta_title',
  'connect.cloud.hub.meta_description',
  'connect.cloud.hub.heading',
  'connect.cloud.hub.intro',
  'connect.cloud.hub.can_use_heading',
  'connect.cloud.hub.about.quests',
  'connect.cloud.hub.about.sharing',
  'connect.cloud.hub.link.publisher',
  'connect.cloud.hub.about.publisher',
  'connect.cloud.hub.link.publisher_signup',
  'connect.cloud.hub.about.publisher_signup',
  'connect.cloud.hub.about.talent',
  'connect.cloud.hub.about.review',
  'connect.cloud.hub.safety.heading',
  'connect.cloud.hub.safety.user_posted',
  'connect.cloud.hub.safety.verified_means',
  'connect.cloud.hub.safety.no_contact',
  'connect.cloud.hub.safety.report',
  'connect.cloud.error.not_signed_in',
  'connect.cloud.error.no_account',
  'connect.cloud.error.adults_only',
  'connect.cloud.error.reviewers_cannot_publish',
  'connect.cloud.error.already_registered',
  'connect.cloud.error.invalid_input',
  'connect.cloud.error.not_publisher',
  'connect.cloud.error.suspended',
  'connect.cloud.error.not_verified',
  'connect.cloud.error.not_reviewer',
  'connect.cloud.error.own_record',
  'connect.cloud.error.not_found',
  'connect.cloud.error.bad_transition',
  'connect.cloud.error.stale',
  'connect.cloud.error.note_required',
  'connect.cloud.error.incomplete',
  'connect.cloud.error.deadline_passed',
  'connect.cloud.error.daily_limit',
  'connect.cloud.error.tag_not_allowed',
  'connect.cloud.error.contact_details',
  'connect.cloud.error.adult_confirmation_required',
  'connect.cloud.error.sharing_locked',
  'connect.cloud.error.quest_required',
  'connect.cloud.error.own_card',
  'connect.cloud.error.nothing_shared',
  'connect.cloud.error.already_invited',
  'connect.cloud.error.pending_exists',
  'connect.cloud.error.bad_action',
  'connect.cloud.error.adults_only_accept',
  'connect.cloud.error.no_longer_available',
  'connect.cloud.error.bad_target',
  'connect.cloud.error.already_reported',
  'connect.cloud.error.error',
  'connect.cloud.error.bad_response',
  'connect.cloud.error.error_write',
  'connect.cloud.error.bad_response_write',
] as const;

/** The F2 source files that name its keys. */
const F2_FILES = ['./access.ts', './errors.ts', './shell.tsx', './hub-view.tsx', './page.tsx'];

describe('F2 keys and the dictionaries', () => {
  it('exactly the keys in PENDING_F2 fall back to English; every other F2 key uses the dictionaries', () => {
    expect(F2_KEYS).toHaveLength(77);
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
    expect(F2_KEYS.filter((k) => placeholders(CLOUD_COMMON_MESSAGES[k as keyof typeof CLOUD_COMMON_MESSAGES]).length > 0 && !produced.has(k))).toEqual([]);
    // The view files never pass values by hand.
    for (const file of ['./shell.tsx', './hub-view.tsx']) expect(source(file), file).not.toMatch(/values=\{\{/);
  });
});

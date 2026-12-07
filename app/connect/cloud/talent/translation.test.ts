/**
 * 本页目录（../messages/talent.en.ts：connect.cloud.talent.*）与真实字典，以及用词：
 * - 还没有并入 messages/ 的键（PENDING_TALENT，按目录顺序逐字列出）在每种语言里都显示英文源；其余的键用字典。
 *   译者并入一批之后，把并入的键从这个清单里删掉，测试会检查它们的占位符与英文都对得上。
 * - 每个定义了的键都在本页的源文件里用到；源文件里出现的每个 Connect 云端键、每个词典键都有定义。
 * - 带参数的键：./present 里的 cloudLine 和 ./talent-view 里的 values={{ … }} 给的参数正好是占位符。
 * - 用词：从不评论学生的年龄（决定 6）；接受的邀请正好是那一句；发出的邀请不猜原因（4(d)）；自己的举报只有
 *   Open / Closed（决定 5）；不许诺。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { CONNECT_CLOUD_MESSAGES, CONNECT_CLOUD_META, type CloudMessageKey } from '../messages';
import { CLOUD_TALENT_MESSAGES } from '../messages/talent.en';
import { formatCloudMessage, formatCloudMessageIn, isCloudKeyTranslated } from '../text';

type Key = keyof typeof CLOUD_TALENT_MESSAGES;
const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const KEYS = Object.keys(CLOUD_TALENT_MESSAGES) as Key[];
const TRANSLATED = KEYS.filter(isCloudKeyTranslated);
const PENDING = KEYS.filter((key) => !isCloudKeyTranslated(key));
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

/** Talent-page keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order. */
const PENDING_TALENT = [
  'connect.cloud.talent.meta_title',
  'connect.cloud.talent.meta_description',
  'connect.cloud.talent.heading',
  'connect.cloud.talent.intro',
  'connect.cloud.talent.cancel',
  'connect.cloud.talent.show_more',
  'connect.cloud.talent.capped',
  'connect.cloud.talent.cards.heading',
  'connect.cloud.talent.cards.loading',
  'connect.cloud.talent.cards.empty',
  'connect.cloud.talent.cards.empty_filter',
  'connect.cloud.talent.filter.label',
  'connect.cloud.talent.filter.all',
  'connect.cloud.talent.filter.count',
  'connect.cloud.talent.card.heading',
  'connect.cloud.talent.card.updated',
  'connect.cloud.talent.card.skills',
  'connect.cloud.talent.card.interests',
  'connect.cloud.talent.card.evidence',
  'connect.cloud.talent.card.note',
  'connect.cloud.talent.card.pending',
  'connect.cloud.talent.invite.open',
  'connect.cloud.talent.invite.quest_label',
  'connect.cloud.talent.invite.choose',
  'connect.cloud.talent.invite.already',
  'connect.cloud.talent.invite.no_quests',
  'connect.cloud.talent.invite.quests_link',
  'connect.cloud.talent.invite.what_student_sees',
  'connect.cloud.talent.invite.send',
  'connect.cloud.talent.invite.left',
  'connect.cloud.talent.invite.sent',
  'connect.cloud.talent.invite.choose_first',
  'connect.cloud.talent.report.open',
  'connect.cloud.talent.report.about',
  'connect.cloud.talent.report.reason_label',
  'connect.cloud.talent.report.choose',
  'connect.cloud.talent.reason.asks_for_payment',
  'connect.cloud.talent.reason.asks_for_contact',
  'connect.cloud.talent.reason.misleading',
  'connect.cloud.talent.reason.inappropriate',
  'connect.cloud.talent.reason.impersonation',
  'connect.cloud.talent.reason.spam',
  'connect.cloud.talent.reason.other',
  'connect.cloud.talent.report.details_label',
  'connect.cloud.talent.report.details_hint',
  'connect.cloud.talent.report.send',
  'connect.cloud.talent.report.sent',
  'connect.cloud.talent.report.reason_required',
  'connect.cloud.talent.report.details_too_long',
  'connect.cloud.talent.report.check_fields',
  'connect.cloud.talent.report.left',
  'connect.cloud.talent.sent.heading',
  'connect.cloud.talent.sent.loading',
  'connect.cloud.talent.sent.empty',
  'connect.cloud.talent.sent.card',
  'connect.cloud.talent.sent.quest',
  'connect.cloud.talent.sent.quest_unknown',
  'connect.cloud.talent.sent.sent_on',
  'connect.cloud.talent.sent.changed_on',
  'connect.cloud.talent.sent.status.pending',
  'connect.cloud.talent.sent.status.accepted',
  'connect.cloud.talent.sent.status.declined',
  'connect.cloud.talent.sent.status.blocked',
  'connect.cloud.talent.sent.status.withdrawn',
  'connect.cloud.talent.sent.withdraw',
  'connect.cloud.talent.sent.withdraw_question',
  'connect.cloud.talent.sent.withdrawn',
  'connect.cloud.talent.reports.heading',
  'connect.cloud.talent.reports.intro',
  'connect.cloud.talent.reports.loading',
  'connect.cloud.talent.reports.empty',
  'connect.cloud.talent.reports.open',
  'connect.cloud.talent.reports.closed',
] as const;

const FILES = ['./page.tsx', './talent-page.tsx', './talent-view.tsx', './present.ts'];
const SOURCES = FILES.map(source).join('\n');

/** The names of an object literal's top-level properties, from the text after its opening brace. */
function propertyNames(text: string): string[] {
  const names: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of text) {
    if (depth === 0 && (ch === ',' || ch === '}')) {
      const name = /^\s*(\w+)/.exec(part)?.[1];
      if (name !== undefined) names.push(name);
      part = '';
      if (ch === '}') break;
      continue;
    }
    if ('([{'.includes(ch)) depth += 1;
    if (')]}'.includes(ch)) depth -= 1;
    part += ch;
  }
  return names.sort();
}

describe('talent keys and the dictionaries', () => {
  it('exactly the keys in PENDING_TALENT fall back to English; every other key uses the dictionaries', () => {
    expect(KEYS).toHaveLength(73);
    expect(PENDING).toEqual([...PENDING_TALENT]);
    expect(TRANSLATED).toEqual(KEYS.filter((key) => !(PENDING_TALENT as readonly string[]).includes(key)));
  });

  for (const locale of LOCALES) {
    it(`${locale}: a translated key keeps its placeholders and is the dictionary's text`, () => {
      for (const key of TRANSLATED) {
        const k = key as CloudMessageKey & MessageKey;
        expect(placeholders(dictionaries[locale][k]), key).toEqual(placeholders(CLOUD_TALENT_MESSAGES[key]));
        const sample = CONNECT_CLOUD_META[key].sample;
        expect(formatCloudMessageIn(locale, key, sample), key).toBe(translate(locale, k, sample));
      }
    });

    it(`${locale}: a pending key shows the English source, with its values`, () => {
      for (const key of PENDING) {
        const sample = CONNECT_CLOUD_META[key].sample;
        const rendered = formatCloudMessageIn(locale, key, sample);
        expect(rendered, key).toBe(formatCloudMessage(key, sample));
        for (const name of placeholders(CLOUD_TALENT_MESSAGES[key])) expect(rendered, `${key}: ${name}`).toContain(String(sample[name]));
        expect(rendered, key).not.toMatch(/\{\w+\}/);
      }
    });
  }
});

describe('keys are used, and only defined keys are used', () => {
  it('every talent key is named as a quoted literal in the sources', () => {
    const unused = KEYS.filter((key) => !SOURCES.includes(`"${key}"`) && !SOURCES.includes(`'${key}'`));
    expect(unused).toEqual([]);
  });

  it('every Connect cloud key named in the sources is defined', () => {
    const named = [...SOURCES.matchAll(/["'](connect\.cloud\.[a-z0-9_.]+)["']/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(70);
    for (const key of named) expect(Object.prototype.hasOwnProperty.call(CONNECT_CLOUD_MESSAGES, key), key).toBe(true);
  });

  it('every dictionary key named in the sources is in all three dictionaries (reused labels)', () => {
    const named = [...SOURCES.matchAll(/["'](connect\.(?!cloud\.)[a-z0-9_.]+)["']/g)].map((m) => m[1]);
    expect(named).toContain('connect.preview.skills_detail');
    for (const key of named) {
      for (const locale of LOCALES) expect(Object.prototype.hasOwnProperty.call(dictionaries[locale], key), `${locale} ${key}`).toBe(true);
    }
  });

  it('wherever a key with placeholders is used, exactly its placeholders are given', () => {
    const withValues = KEYS.filter((k) => placeholders(CLOUD_TALENT_MESSAGES[k]).length > 0);
    expect(withValues.length).toBe(11);
    let uses = 0;
    for (const key of withValues) {
      const escaped = key.replace(/\./g, '\\.');
      const patterns = [new RegExp(`id="${escaped}" values=\\{\\{`, 'g'), new RegExp(`cloudLine\\('${escaped}', \\{`, 'g')];
      for (const re of patterns) {
        for (const m of SOURCES.matchAll(re)) {
          uses += 1;
          expect(propertyNames(SOURCES.slice((m.index ?? 0) + m[0].length)), key).toEqual(placeholders(CLOUD_TALENT_MESSAGES[key]));
        }
      }
      // Never used without values.
      expect(SOURCES, key).not.toMatch(new RegExp(`id="${escaped}" ?/>|cloudLine\\('${escaped}'\\)`));
    }
    expect(uses).toBeGreaterThanOrEqual(withValues.length);
  });
});

describe('wording', () => {
  const entries = Object.entries(CLOUD_TALENT_MESSAGES) as [Key, string][];
  const text = (key: Key) => CLOUD_TALENT_MESSAGES[key];

  it('never a comment on the age of a student (decision 6)', () => {
    for (const [key, value] of entries) expect(value, key).not.toMatch(/\b(age|aged|ages|adults?|minors?|teens?|years old|13|17|18)\b/i);
  });

  it('an accepted invitation says exactly this (decision 6); the others never guess a cause (4(d))', () => {
    expect(text('connect.cloud.talent.sent.status.accepted')).toBe("Accepted. Continue through the opportunity's official link.");
    expect(text('connect.cloud.talent.sent.status.declined')).toBe('Declined or no longer available.');
    expect(text('connect.cloud.talent.sent.status.declined')).not.toMatch(/stopped sharing|deleted|not interested/i);
    expect(text('connect.cloud.talent.sent.status.blocked')).toMatch(/^Blocked\./);
  });

  it('own reports are only Open or Closed (decision 5)', () => {
    expect(text('connect.cloud.talent.reports.open')).toBe('Open');
    expect(text('connect.cloud.talent.reports.closed')).toBe('Closed');
    for (const [key, value] of entries) expect(value, key).not.toMatch(/upheld|dismissed|action was taken/i);
  });

  it('no promises, no contact details exchanged, no "demo", no double spaces', () => {
    for (const [key, value] of entries) {
      expect(value, key).not.toMatch(/verified opportunit|guarantee|approved by Opportunity Compass|endorsed|certified/i);
      expect(value, key).not.toMatch(/demo/i);
      expect(value, key).not.toMatch(/ {2}/);
    }
    expect(text('connect.cloud.talent.invite.what_student_sees')).toMatch(/No contact details are exchanged\./);
    expect(text('connect.cloud.talent.intro')).toMatch(/no name, no school and no contact details/);
  });
});

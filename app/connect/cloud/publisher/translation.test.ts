/**
 * 本页目录（../messages/publisher.en.ts：connect.cloud.publisher.*）与真实字典，以及用词：
 * - 还没有并入 messages/ 的键（PENDING_PUBLISHER，按目录顺序逐字列出）在每种语言里都显示英文源；其余的键用字典。
 *   译者并入一批之后，把并入的键从这个清单里删掉，测试会检查它们的占位符与英文都对得上。
 * - 每个定义了的键都在本包的源文件里用到（作为带引号的字面量出现）；源文件里出现的每个 Connect 云端键、每个词典键都有定义。
 * - 带参数的键只经 ./present 的纯函数产生（./present.test.ts 检查参数与占位符、示例的类型）；界面文件里不手写参数。
 * - 用词：不说「verified opportunity」「guaranteed」「approved by Opportunity Compass」，不许诺；「verified」总是说
 *   审核人核对过机构身份；被退回、被移除、被暂停只说理由不在这里显示，不说是谁、为什么；删除被拒绝不暗示举报；
 *   不评论年龄。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { CONNECT_CLOUD_MESSAGES, CONNECT_CLOUD_META, type CloudMessageKey } from '../messages';
import { CLOUD_PUBLISHER_MESSAGES } from '../messages/publisher.en';
import { formatCloudMessage, formatCloudMessageIn, isCloudKeyTranslated } from '../text';

type Key = keyof typeof CLOUD_PUBLISHER_MESSAGES;
const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const KEYS = Object.keys(CLOUD_PUBLISHER_MESSAGES) as Key[];
const TRANSLATED = KEYS.filter(isCloudKeyTranslated);
const PENDING = KEYS.filter((key) => !isCloudKeyTranslated(key));
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

/** Publisher-page keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order. */
const PENDING_PUBLISHER = [
  'connect.cloud.publisher.meta_title',
  'connect.cloud.publisher.meta_description',
  'connect.cloud.publisher.heading',
  'connect.cloud.publisher.intro',
  'connect.cloud.publisher.cancel',
  'connect.cloud.publisher.show_more',
  'connect.cloud.publisher.signup.heading',
  'connect.cloud.publisher.signup.what',
  'connect.cloud.publisher.signup.unverified',
  'connect.cloud.publisher.signup.checks',
  'connect.cloud.publisher.signup.verified_means',
  'connect.cloud.publisher.signup.submit',
  'connect.cloud.publisher.signup.done',
  'connect.cloud.publisher.signup.loading_profile',
  'connect.cloud.publisher.field.display_name',
  'connect.cloud.publisher.hint.display_name',
  'connect.cloud.publisher.field.kind',
  'connect.cloud.publisher.choose_kind',
  'connect.cloud.publisher.field.organization_url',
  'connect.cloud.publisher.hint.organization_url',
  'connect.cloud.publisher.field.description',
  'connect.cloud.publisher.hint.description',
  'connect.cloud.publisher.name.display_name',
  'connect.cloud.publisher.name.kind',
  'connect.cloud.publisher.name.organization_url',
  'connect.cloud.publisher.name.description',
  'connect.cloud.publisher.problem.name_required',
  'connect.cloud.publisher.problem.name_too_short',
  'connect.cloud.publisher.problem.too_long',
  'connect.cloud.publisher.problem.choose',
  'connect.cloud.publisher.problem.choose_from_list',
  'connect.cloud.publisher.problem.not_https',
  'connect.cloud.publisher.problem.link_not_exact',
  'connect.cloud.publisher.problem.not_accepted',
  'connect.cloud.publisher.problem.required',
  'connect.cloud.publisher.problem.location_required',
  'connect.cloud.publisher.problem.bad_date',
  'connect.cloud.publisher.problem.deadline_passed',
  'connect.cloud.publisher.problem.hours_range',
  'connect.cloud.publisher.problem.pay_range',
  'connect.cloud.publisher.problem.confirm_no_fee',
  'connect.cloud.publisher.problem.confirm_no_upfront',
  'connect.cloud.publisher.problem.end_before_start',
  'connect.cloud.publisher.form.not_saved',
  'connect.cloud.publisher.form.saved_not_sent',
  'connect.cloud.publisher.form.not_sent',
  'connect.cloud.publisher.profile.heading',
  'connect.cloud.publisher.profile.status',
  'connect.cloud.publisher.profile.not_given',
  'connect.cloud.publisher.profile.edit',
  'connect.cloud.publisher.profile.edit_heading',
  'connect.cloud.publisher.profile.verified_edit_note',
  'connect.cloud.publisher.profile.save',
  'connect.cloud.publisher.profile.saved',
  'connect.cloud.publisher.profile.saved_reset',
  'connect.cloud.publisher.profile.reset_question',
  'connect.cloud.publisher.profile.reset_yes',
  'connect.cloud.publisher.profile.suspended',
  'connect.cloud.publisher.quests.heading',
  'connect.cloud.publisher.quests.intro',
  'connect.cloud.publisher.quests.unverified',
  'connect.cloud.publisher.quests.loading',
  'connect.cloud.publisher.quests.empty',
  'connect.cloud.publisher.quests.capped',
  'connect.cloud.publisher.quests.new',
  'connect.cloud.publisher.quests.daily',
  'connect.cloud.publisher.group.draft',
  'connect.cloud.publisher.group.in_review',
  'connect.cloud.publisher.group.published',
  'connect.cloud.publisher.group.rejected',
  'connect.cloud.publisher.group.removed',
  'connect.cloud.publisher.status.draft',
  'connect.cloud.publisher.status.draft_sent_before',
  'connect.cloud.publisher.status.in_review',
  'connect.cloud.publisher.status.published',
  'connect.cloud.publisher.status.published_hidden',
  'connect.cloud.publisher.status.published_past',
  'connect.cloud.publisher.status.rejected',
  'connect.cloud.publisher.status.removed',
  'connect.cloud.publisher.untitled',
  'connect.cloud.publisher.deadline',
  'connect.cloud.publisher.deadline_none',
  'connect.cloud.publisher.action.edit',
  'connect.cloud.publisher.action.submit',
  'connect.cloud.publisher.action.withdraw',
  'connect.cloud.publisher.action.delete',
  'connect.cloud.publisher.confirm.withdraw_published',
  'connect.cloud.publisher.confirm.withdraw',
  'connect.cloud.publisher.confirm.delete',
  'connect.cloud.publisher.done.saved_new',
  'connect.cloud.publisher.done.saved',
  'connect.cloud.publisher.done.submitted',
  'connect.cloud.publisher.done.saved_not_submitted',
  'connect.cloud.publisher.done.withdrawn',
  'connect.cloud.publisher.done.deleted',
  'connect.cloud.publisher.no_longer_draft',
  'connect.cloud.publisher.delete_refused',
  'connect.cloud.publisher.editor.heading_new',
  'connect.cloud.publisher.editor.heading_edit',
  'connect.cloud.publisher.editor.intro',
  'connect.cloud.publisher.editor.save',
  'connect.cloud.publisher.editor.save_submit',
  'connect.cloud.publisher.editor.close',
  'connect.cloud.publisher.group.who',
  'connect.cloud.publisher.group.deadline_link',
  'connect.cloud.publisher.label.goal',
  'connect.cloud.publisher.hint.goal',
  'connect.cloud.publisher.label.eligibility',
  'connect.cloud.publisher.hint.eligibility',
  'connect.cloud.publisher.label.location',
  'connect.cloud.publisher.label.schedule',
  'connect.cloud.publisher.hint.schedule',
  'connect.cloud.publisher.label.compensation',
  'connect.cloud.publisher.hint.compensation',
  'connect.cloud.publisher.confirm_legend',
  'connect.cloud.publisher.label.no_fee',
  'connect.cloud.publisher.label.no_upfront',
  'connect.cloud.publisher.label.deadline',
  'connect.cloud.publisher.label.source_url',
  'connect.cloud.publisher.hint.source_url',
  'connect.cloud.publisher.name.goal',
  'connect.cloud.publisher.name.eligibility',
  'connect.cloud.publisher.name.location',
  'connect.cloud.publisher.name.schedule',
  'connect.cloud.publisher.name.compensation',
  'connect.cloud.publisher.name.no_fee',
  'connect.cloud.publisher.name.no_upfront_payment',
  'connect.cloud.publisher.name.source_url',
  'connect.cloud.publisher.warning.payment',
] as const;

/** The source files of this package (both pages: the talent page reuses one publisher key). */
const FILES = [
  './page.tsx',
  './publisher-page.tsx',
  './publisher-view.tsx',
  './present.ts',
  './ui.tsx',
  '../talent/page.tsx',
  '../talent/talent-page.tsx',
  '../talent/talent-view.tsx',
  '../talent/present.ts',
];
const SOURCES = FILES.map(source).join('\n');

describe('publisher keys and the dictionaries', () => {
  it('exactly the keys in PENDING_PUBLISHER fall back to English; every other key uses the dictionaries', () => {
    expect(KEYS).toHaveLength(129);
    expect(PENDING).toEqual([...PENDING_PUBLISHER]);
    expect(TRANSLATED).toEqual(KEYS.filter((key) => !(PENDING_PUBLISHER as readonly string[]).includes(key)));
  });

  for (const locale of LOCALES) {
    it(`${locale}: a translated key keeps its placeholders and is the dictionary's text`, () => {
      for (const key of TRANSLATED) {
        const k = key as CloudMessageKey & MessageKey;
        expect(placeholders(dictionaries[locale][k]), key).toEqual(placeholders(CLOUD_PUBLISHER_MESSAGES[key]));
        const sample = CONNECT_CLOUD_META[key].sample;
        expect(formatCloudMessageIn(locale, key, sample), key).toBe(translate(locale, k, sample));
      }
    });

    it(`${locale}: a pending key shows the English source, with its values`, () => {
      for (const key of PENDING) {
        const sample = CONNECT_CLOUD_META[key].sample;
        const rendered = formatCloudMessageIn(locale, key, sample);
        expect(rendered, key).toBe(formatCloudMessage(key, sample));
        for (const name of placeholders(CLOUD_PUBLISHER_MESSAGES[key])) expect(rendered, `${key}: ${name}`).toContain(String(sample[name]));
        expect(rendered, key).not.toMatch(/\{\w+\}/);
      }
    });
  }
});

describe('keys are used, and only defined keys are used', () => {
  it('every publisher key is named as a quoted literal in the sources', () => {
    const unused = KEYS.filter((key) => !SOURCES.includes(`"${key}"`) && !SOURCES.includes(`'${key}'`));
    expect(unused).toEqual([]);
  });

  it('every Connect cloud key named in the sources is defined', () => {
    const named = [...SOURCES.matchAll(/["'](connect\.cloud\.[a-z0-9_.]+)["']/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(150);
    for (const key of named) expect(Object.prototype.hasOwnProperty.call(CONNECT_CLOUD_MESSAGES, key), key).toBe(true);
  });

  it('every dictionary key named in the sources is in all three dictionaries (reused labels)', () => {
    const named = [...SOURCES.matchAll(/["'](connect\.(?!cloud\.)[a-z0-9_.]+)["']/g)].map((m) => m[1]);
    expect(named).toEqual(expect.arrayContaining(['connect.create.label.title', 'connect.field.deadline', 'connect.create.choose_category']));
    for (const key of named) {
      for (const locale of LOCALES) expect(Object.prototype.hasOwnProperty.call(dictionaries[locale], key), `${locale} ${key}`).toBe(true);
    }
  });

  it('keys with placeholders are filled only by ./present (the publisher view never passes values by hand)', () => {
    expect(source('./publisher-view.tsx')).not.toMatch(/values=\{\{/);
    const withValues = KEYS.filter((k) => placeholders(CLOUD_PUBLISHER_MESSAGES[k]).length > 0);
    expect(withValues).toEqual([
      'connect.cloud.publisher.problem.name_too_short',
      'connect.cloud.publisher.problem.too_long',
      'connect.cloud.publisher.problem.hours_range',
      'connect.cloud.publisher.problem.pay_range',
      'connect.cloud.publisher.quests.daily',
      'connect.cloud.publisher.deadline',
      'connect.cloud.publisher.warning.payment',
    ]);
    const present = source('./present.ts');
    for (const key of withValues) expect(present, key).toMatch(new RegExp(`cloudLine\\('${key.replace(/\./g, '\\.')}', \\{`));
  });
});

describe('wording', () => {
  const entries = Object.entries(CLOUD_PUBLISHER_MESSAGES) as [Key, string][];
  const text = (key: Key) => CLOUD_PUBLISHER_MESSAGES[key];

  it('no promises: never "verified opportunity", "guaranteed" or "approved by Opportunity Compass"', () => {
    for (const [key, value] of entries) {
      expect(value, key).not.toMatch(/verified opportunit|guarantee|approved by Opportunity Compass|endorsed|certified|will be accepted|will be approved|safe to/i);
    }
  });

  it('"verified" always says that a reviewer checked the organization\'s identity', () => {
    for (const [key, value] of entries) {
      const positive = value.replace(/not (officially )?verified/gi, '');
      if (/\bverified\b/i.test(positive)) expect(value, key).toMatch(/reviewer (has )?checked your organization's identity|reviewer checks your organization's identity/);
    }
    expect(text('connect.cloud.publisher.signup.verified_means')).toMatch(/^Being verified only means that a reviewer checked your organization's identity, nothing more\./);
    expect(text('connect.cloud.publisher.quests.intro')).toContain('not officially verified by Opportunity Compass');
  });

  it('sign-up says what a reviewer checks: the official website, an email address at the organization domain, the person responsible', () => {
    const checks = text('connect.cloud.publisher.signup.checks');
    expect(checks).toMatch(/official website/);
    expect(checks).toMatch(/email address at the organization's own domain/);
    expect(checks).toMatch(/person responsible/);
    expect(text('connect.cloud.publisher.signup.unverified')).toMatch(/starts as not verified/);
    expect(text('connect.cloud.publisher.signup.unverified')).toMatch(/only write and save drafts/);
  });

  it("a reviewer's decision never comes with a reason or a name (decision 1), and suspension never says who", () => {
    for (const key of ['connect.cloud.publisher.status.rejected', 'connect.cloud.publisher.status.removed', 'connect.cloud.publisher.profile.suspended'] as const) {
      expect(text(key), key).toContain('The reason is not shown here.');
      expect(text(key), key).not.toMatch(/because|due to|after a report|reported/i);
    }
    expect(text('connect.cloud.publisher.profile.suspended')).not.toMatch(/reviewer|suspended (you|by)/i);
  });

  it('a refused delete names no other reason, such as reports (interface section 7, trap 29)', () => {
    for (const key of ['connect.cloud.publisher.delete_refused', 'connect.cloud.publisher.status.draft_sent_before', 'connect.cloud.publisher.confirm.delete'] as const) {
      expect(text(key), key).not.toMatch(/report|complain|invitation/i);
    }
  });

  it('the confirmations before a reset and before withdrawing a posted quest say what happens (decision 9)', () => {
    expect(text('connect.cloud.publisher.profile.reset_question')).toMatch(/hidden from students.*invitation still waiting for an answer is withdrawn.*Save the changes\?$/);
    expect(text('connect.cloud.publisher.confirm.withdraw_published')).toMatch(/Students stop seeing it.*withdrawn.*today's limit\.$/);
  });

  it('no comment on age, no "demo", no double spaces', () => {
    for (const [key, value] of entries) {
      expect(value, key).not.toMatch(/\b(age|aged|adults?|minors?|teens?|years old|13|17|18)\b/i);
      expect(value, key).not.toMatch(/demo/i);
      expect(value, key).not.toMatch(/ {2}/);
    }
  });
});

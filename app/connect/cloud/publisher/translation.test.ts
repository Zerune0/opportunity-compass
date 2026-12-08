/**
 * 本页目录（../messages/publisher.en.ts：connect.cloud.publisher.*）与真实字典，以及用词：
 * - 还没有并入 messages/ 的键（PENDING_PUBLISHER，按目录顺序逐字列出）在每种语言里都显示英文源；其余的键用字典。
 *   译者并入一批之后，把并入的键从这个清单里删掉，测试会检查它们的占位符与英文都对得上。
 * - 每个定义了的键都在本包的源文件里用到（作为带引号的字面量出现）；源文件里出现的每个 Connect 云端键、每个词典键都有定义。
 * - 带参数的键只经 ./present 的纯函数产生（./present.test.ts 检查参数与占位符、示例的类型）；界面文件里不手写参数。
 * - 用词：不说「verified opportunity」「guaranteed」「approved by Opportunity Compass」，不许诺；「verified」总是说
 *   审核人核对过机构身份；被退回、被移除、被暂停显示存下的原因那一句（connect_0004），不说是哪位审核人；
 *   「被维持的举报」不说次数（也不用复数暗示次数），「账号不再符合条件」不说是哪个条件；删除被拒绝不暗示举报；
 *   草稿到上限时的建议做得到（只有从没送审的草稿能删，只有已核验的能送审）；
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

/**
 * Publisher-page keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order.
 * connect_0004: profile.status_suspended, the reason keys, the suspended and draft-limit sentences are new;
 * profile.suspended, status.rejected and status.removed were reworded (they no longer say that the reason is not shown).
 */
const PENDING_PUBLISHER = [
  'connect.cloud.publisher.profile.status_suspended',
  'connect.cloud.publisher.profile.suspended',
  'connect.cloud.publisher.reason_label',
  'connect.cloud.publisher.reason_before_label',
  'connect.cloud.publisher.reason.identity_not_confirmed',
  'connect.cloud.publisher.reason.website_mismatch',
  'connect.cloud.publisher.reason.email_domain_mismatch',
  'connect.cloud.publisher.reason.contact_person_unclear',
  'connect.cloud.publisher.reason.rules_broken',
  'connect.cloud.publisher.reason.profile_changed',
  'connect.cloud.publisher.reason.upheld_reports',
  'connect.cloud.publisher.reason.account_not_eligible',
  'connect.cloud.publisher.reason.reinstated',
  'connect.cloud.publisher.reason.unknown',
  'connect.cloud.publisher.reason.none',
  'connect.cloud.publisher.quests.suspended',
  'connect.cloud.publisher.quests.draft_limit',
  'connect.cloud.publisher.status.rejected',
  'connect.cloud.publisher.status.removed',
  'connect.cloud.publisher.quest_reason.missing_information',
  'connect.cloud.publisher.quest_reason.fee_or_upfront_payment',
  'connect.cloud.publisher.quest_reason.source_not_official',
  'connect.cloud.publisher.quest_reason.eligibility_unclear',
  'connect.cloud.publisher.quest_reason.not_an_opportunity',
  'connect.cloud.publisher.quest_reason.unsafe_or_inappropriate',
  'connect.cloud.publisher.quest_reason.duplicate',
  'connect.cloud.publisher.quest_reason.upheld_report',
  'connect.cloud.publisher.suspended_refused',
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
    expect(KEYS).toHaveLength(154);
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
      'connect.cloud.publisher.quests.draft_limit',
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

  it("connect_0004: the stored reason is shown in its own sentence; the status sentences no longer say it is not shown, and never say who", () => {
    for (const key of [
      'connect.cloud.publisher.status.rejected',
      'connect.cloud.publisher.status.removed',
      'connect.cloud.publisher.profile.suspended',
      'connect.cloud.publisher.profile.status_suspended',
      'connect.cloud.publisher.quests.suspended',
      'connect.cloud.publisher.suspended_refused',
    ] as const) {
      expect(text(key), key).not.toContain('The reason is not shown here.');
      expect(text(key), key).not.toMatch(/because|due to|after a report|reported/i);
    }
    expect(text('connect.cloud.publisher.profile.suspended')).not.toMatch(/reviewer|suspended (you|by)/i);
    for (const [key, value] of entries) {
      if (/suspend/i.test(value)) expect(value, key).not.toMatch(/suspended by|by (a|another|the) reviewer|by Opportunity Compass|by an admin/i);
    }
  });

  it('connect_0004: upheld reports name no count; "no longer meets the conditions" names no condition; an unknown reason is neutral', () => {
    // No count and no hint of one (contract: 不透露次数): no plural "reports", no number, no "multiple", "several",
    // "repeated" or "again".
    const upheld = text('connect.cloud.publisher.reason.upheld_reports');
    expect(upheld).toMatch(/suspended/);
    expect(upheld).not.toMatch(/\breports\b|multiple|several|repeated|again|\d/i);
    expect(upheld).not.toMatch(/\b(one|two|three|many|times|count|number)\b/i);
    const notEligible = text('connect.cloud.publisher.reason.account_not_eligible');
    expect(notEligible).toBe('Your account no longer meets the conditions for publishers.');
    expect(notEligible).not.toMatch(/age|adult|18|13|birth|student|role|reviewer|country|school|email|verified/i);
    expect(text('connect.cloud.publisher.reason.unknown')).toBe('A reason this page does not know.');
    // The quest reasons follow the same rule: no count of reports.
    expect(text('connect.cloud.publisher.quest_reason.upheld_report')).not.toMatch(/\breports\b|multiple|several|repeated|again|\d/i);
    // Decisions made before reasons were recorded: say that none was recorded for it, not that there was none.
    expect(text('connect.cloud.publisher.reason.none')).toBe('No reason was recorded for this decision.');
    // Rules broken is not limited to what was posted; the source link reason does not contradict itself.
    expect(text('connect.cloud.publisher.reason.rules_broken')).not.toMatch(/posted/);
    expect(text('connect.cloud.publisher.quest_reason.source_not_official')).toBe('The source link is not an official page, or it does not open.');
  });

  it('connect_0004: the draft-limit advice can be followed: only never-sent drafts can be deleted, only verified profiles can send', () => {
    for (const key of ['connect.cloud.publisher.quests.draft_limit', 'connect.cloud.error.draft_limit'] as const) {
      const value = CONNECT_CLOUD_MESSAGES[key];
      expect(value, key).toMatch(/Delete a draft that was never sent for review/);
      expect(value, key).toMatch(/If your profile is verified \(a reviewer checked your organization's identity\), you can also send one for review\./);
    }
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

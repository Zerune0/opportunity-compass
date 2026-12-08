/**
 * P3 的键（../messages/review.en.ts：connect.cloud.review.*）与真实字典，和用词：
 * - 还没有并入 messages/ 的键（PENDING_REVIEW，按目录顺序逐字列出）在每种语言里都显示英文源；除此之外的键用字典。
 *   译者并入一批之后，把并入的键从这个清单里删掉，测试会检查它们的占位符与英文都对得上。
 * - 每个定义了的键都在 P3 的源文件里用到（作为带引号的字面量出现）；源文件里出现的每个 P3 键都有定义。
 * - 带参数的键只经 ./present 的纯函数产生：参数与占位符一一对应、类型与示例相同；界面文件里不手写参数。
 * - 用词：不说「verified opportunity」「guaranteed」「approved by Opportunity Compass」，不许诺结果；
 *   发布者的「verified」每次都在旁边说明是「审核人核对过机构的身份」；暂停不说是谁暂停的；
 *   「维持会不会暂停发布者」只说「可能」；不显示学生的年龄；说明框旁边提醒不要写学生的名字或联系方式。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { CONNECT_LIMITS, CONNECT_MAX } from '@/lib/connect/cloud/rules';
import { CLOUD_REVIEW_MESSAGES } from '../messages/review.en';
import { CONNECT_CLOUD_META, type CloudMessageKey } from '../messages';
import { formatCloudMessage, formatCloudMessageIn, isCloudKeyTranslated, sayLine, type CloudLine } from '../text';
import { report, reviewQuest } from './fixtures';
import {
  addressLine,
  countLine,
  doneLine,
  hoursLine,
  listNoteLines,
  lockedCardLine,
  logIntroLine,
  matchesLine,
  noteHintLine,
  payLine,
  paymentLines,
  questionLine,
  refusalLine,
  reporterLines,
  timeLine,
  upholdLines,
  deadlinePostedLine,
  deadlineWarningLine,
  approveBlockedLine,
  type DecisionTarget,
} from './present';

const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const KEYS = Object.keys(CLOUD_REVIEW_MESSAGES) as CloudMessageKey[];
const TRANSLATED = KEYS.filter(isCloudKeyTranslated);
const PENDING = KEYS.filter((key) => !isCloudKeyTranslated(key));
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const english = (key: CloudMessageKey) => CLOUD_REVIEW_MESSAGES[key as keyof typeof CLOUD_REVIEW_MESSAGES];

/**
 * P3 keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order.
 * connect_0004: field.reason and the reason keys are new; intro, published.intro, quest.deadline_passed, uphold.lock_card, effect.unverify,
 * effect.suspend, effect.reject and effect.remove were reworded.
 */
const PENDING_REVIEW = [
  'connect.cloud.review.intro',
  'connect.cloud.review.field.reason',
  'connect.cloud.review.published.intro',
  'connect.cloud.review.quest.deadline_passed',
  'connect.cloud.review.uphold.lock_card',
  'connect.cloud.review.effect.unverify',
  'connect.cloud.review.effect.suspend',
  'connect.cloud.review.effect.reject',
  'connect.cloud.review.effect.remove',
  'connect.cloud.review.reason.label',
  'connect.cloud.review.reason.choose',
  'connect.cloud.review.reason.hint',
  'connect.cloud.review.reason.publisher.identity_not_confirmed',
  'connect.cloud.review.reason.publisher.website_mismatch',
  'connect.cloud.review.reason.publisher.email_domain_mismatch',
  'connect.cloud.review.reason.publisher.contact_person_unclear',
  'connect.cloud.review.reason.publisher.rules_broken',
  'connect.cloud.review.reason.publisher.profile_changed',
  'connect.cloud.review.reason.publisher.upheld_reports',
  'connect.cloud.review.reason.publisher.account_not_eligible',
  'connect.cloud.review.reason.publisher.reinstated',
  'connect.cloud.review.reason.quest.missing_information',
  'connect.cloud.review.reason.quest.fee_or_upfront_payment',
  'connect.cloud.review.reason.quest.source_not_official',
  'connect.cloud.review.reason.quest.eligibility_unclear',
  'connect.cloud.review.reason.quest.not_an_opportunity',
  'connect.cloud.review.reason.quest.unsafe_or_inappropriate',
  'connect.cloud.review.reason.quest.duplicate',
  'connect.cloud.review.reason.unknown',
] as const;

/** The P3 source files (not tests, not fixtures) that name its keys. */
const P3_FILES = ['./page.tsx', './review-page.tsx', './present.ts', './ui.tsx', './content.tsx', './review-view.tsx', './reports-view.tsx'];
const VIEW_FILES = ['./ui.tsx', './content.tsx', './review-view.tsx', './reports-view.tsx'];

describe('P3 keys and the dictionaries', () => {
  it('exactly the keys in PENDING_REVIEW fall back to English; every other P3 key uses the dictionaries', () => {
    expect(KEYS).toHaveLength(271);
    expect(PENDING).toEqual([...PENDING_REVIEW]);
    expect(TRANSLATED).toEqual(KEYS.filter((key) => !(PENDING_REVIEW as readonly string[]).includes(key)));
  });

  for (const locale of LOCALES) {
    it(`${locale}: a translated key keeps its placeholders and is the dictionary's text`, () => {
      for (const key of TRANSLATED) {
        const k = key as CloudMessageKey & MessageKey;
        expect(placeholders(dictionaries[locale][k]), key).toEqual(placeholders(english(key)));
        const sample = CONNECT_CLOUD_META[key].sample;
        expect(formatCloudMessageIn(locale, key, sample), key).toBe(translate(locale, k, sample));
      }
    });

    it(`${locale}: a pending key shows the English source, with its values`, () => {
      for (const key of PENDING) {
        const sample = CONNECT_CLOUD_META[key].sample;
        const rendered = formatCloudMessageIn(locale, key, sample);
        expect(rendered, key).toBe(formatCloudMessage(key, sample));
        for (const name of placeholders(english(key))) expect(rendered, `${key}: ${name}`).toContain(String(sample[name]));
      }
    });
  }
});

describe('P3 keys are used, and only defined keys are used', () => {
  const sources = P3_FILES.map(source).join('\n');

  it('every P3 key is named as a quoted literal in the P3 source files', () => {
    const unused = KEYS.filter((key) => !sources.includes(`"${key}"`) && !sources.includes(`'${key}'`));
    expect(unused).toEqual([]);
  });

  it('every connect.cloud.review key named in the sources is defined', () => {
    const named = [...sources.matchAll(/["'`](connect\.cloud\.review\.[a-z0-9_.]+)["'`]/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(240);
    for (const key of named) expect(KEYS as string[], key).toContain(key);
    // No key is built from pieces at run time.
    expect(sources).not.toMatch(/connect\.cloud\.review\.[a-z0-9_.]*\$\{/);
  });

  it('keys with placeholders come only from the pure functions, with the placeholders and the sample types', () => {
    const publisher: DecisionTarget = { kind: 'publisher', section: 'waiting', id: 'p', decision: 'verify' };
    const quest = (decision: 'approve' | 'reject' | 'remove'): DecisionTarget => ({ kind: 'quest', section: 'in_review', id: 'q', decision });
    const pub = (decision: 'verify' | 'unverify' | 'suspend' | 'reinstate'): DecisionTarget => ({ ...publisher, decision });
    const lines: CloudLine[] = [
      countLine(20, 45),
      ...listNoteLines({ unreadable: 2, capped: true }),
      timeLine('2026-12-07T10:34:00Z'),
      timeLine('2026-12-07T10:34:00+05:30'),
      matchesLine(3),
      addressLine('https://example.org'),
      payLine(400),
      hoursLine(6),
      ...paymentLines(reviewQuest({ title: 'fee', goal: 'fee', eligibility: 'tuition', schedule: 'deposit', compensation: 'application fee' })),
      deadlineWarningLine('2026-11-30'),
      approveBlockedLine({ status: 'in_review', deadline: '2026-11-30' }, '2026-12-07')!,
      deadlinePostedLine('2026-11-30'),
      ...reporterLines([report()], 'me'),
      ...upholdLines(report(), { now: null, reports: [report()] }),
      lockedCardLine(0),
      logIntroLine(),
      noteHintLine(),
      refusalLine('invalid_input', publisher),
      ...(['verify', 'unverify', 'suspend', 'reinstate'] as const).flatMap((d) => [questionLine(pub(d), 'Riverside'), doneLine(pub(d), 'Riverside')]),
      ...(['approve', 'reject', 'remove'] as const).flatMap((d) => [questionLine(quest(d), 'Survey'), doneLine(quest(d), 'Survey')]),
    ];
    const produced = new Set(lines.map((l) => l.key));
    for (const line of lines) {
      expect(Object.keys(line.values).sort(), line.key).toEqual(placeholders(english(line.key)));
      const sample = CONNECT_CLOUD_META[line.key].sample;
      for (const [name, value] of Object.entries(line.values)) expect(typeof value, `${line.key} ${name}`).toBe(typeof sample[name]);
      expect(sayLine(formatCloudMessage, line)).not.toMatch(/\{\w+\}/);
    }
    expect(KEYS.filter((k) => placeholders(english(k)).length > 0 && !produced.has(k))).toEqual([]);
    for (const file of VIEW_FILES) {
      // The only values passed by hand are the dictionary's own skills_detail (a list of vocabulary words, isolated).
      expect([...source(file).matchAll(/<CloudT id="[^"]+" values=/g)], file).toEqual([]);
    }
    expect(noteHintLine().values.max).toBe(CONNECT_MAX.review_note);
    expect(upholdLines(report(), { now: null, reports: [report()] }).find((l) => l.key === 'connect.cloud.review.uphold.may_suspend')?.values).toEqual({
      count: CONNECT_LIMITS.upheld_reports_to_suspend,
    });
  });
});

describe('wording', () => {
  const all = KEYS.map((key) => [key, english(key)] as const);

  it('never "verified opportunity", "guaranteed" or "approved by Opportunity Compass"; no promises', () => {
    for (const [key, text] of all) {
      expect(text, key).not.toMatch(/verified (opportunit|quest|posting|listing)/i);
      expect(text, key).not.toMatch(/guarantee/i);
      expect(text, key).not.toMatch(/approved by Opportunity Compass|endorsed|recommended by Opportunity Compass/i);
      expect(text, key).not.toMatch(/\bwill (get|be accepted|be selected|hear back|receive|be contacted)\b/i);
      expect(text, key).not.toMatch(/\b(safe|trusted|legitimate) (opportunit|quest|publisher)/i);
    }
  });

  it('a publisher\'s "verified" is always explained as the organization\'s identity checked by a reviewer', () => {
    for (const [key, text] of all) {
      for (const m of text.matchAll(/\bverified\b/gi)) {
        const around = text.slice(Math.max(0, (m.index ?? 0) - 80), (m.index ?? 0) + 140);
        expect(/organization's identity/.test(around), `${key}: ${text}`).toBe(true);
      }
    }
    expect(english('connect.cloud.review.publisher_status.verified')).toBe("Verified: a reviewer checked the organization's identity, nothing more.");
    expect(english('connect.cloud.review.effect.verify')).toMatch(/only means a reviewer checked the organization's identity/);
  });

  it('suspension never says who suspended', () => {
    for (const [key, text] of all) {
      if (!/suspend/i.test(text)) continue;
      expect(text, key).not.toMatch(/suspended by|by (a|another|the) reviewer|by Opportunity Compass|by an admin/i);
    }
  });

  it('upholding "may" suspend a publisher, never "will"', () => {
    for (const key of ['connect.cloud.review.uphold.may_suspend', 'connect.cloud.review.uphold.may_suspend_others'] as const) {
      expect(english(key)).toMatch(/\bmay be suspended\b/);
      expect(english(key)).not.toMatch(/\bwill\b/);
    }
  });

  it('trap 24 and decision 1: one sentence for "gone" and "involves you"; notes are not shown to publishers or reporters', () => {
    expect(english('connect.cloud.review.problem.not_available')).toBe('This is not available: it no longer exists, or it involves your own account.');
    expect(english('connect.cloud.review.note.hint')).toMatch(/publishers and reporters cannot/);
    expect(english('connect.cloud.review.uphold.reporter')).toMatch(/not your decision or note/);
    expect(english('connect.cloud.review.note.warning')).toBe("Do not write any student's name or contact details in the note.");
  });

  it('unlocking says sharing stays off; no student age anywhere', () => {
    expect(english('connect.cloud.review.effect.unlock')).toMatch(/sharing stays off/);
    expect(english('connect.cloud.review.locked.intro')).toMatch(/sharing stays off/);
    for (const [key, text] of all) expect(text, key).not.toMatch(/13[–-]17|18 or over|\bage\b|\baged\b/i);
  });

  it('connect_0004: the automatic reasons name no count and no condition; the publisher sees the reason, not the note', () => {
    // No count and no hint of one: no plural "reports", no number, no "multiple", "several", "repeated" or "again".
    const upheld = english('connect.cloud.review.reason.publisher.upheld_reports');
    expect(upheld).not.toMatch(/\breports\b|multiple|several|repeated|again|\d/i);
    expect(upheld).not.toMatch(/\b(one|two|three|many|times|count)\b/i);
    expect(english('connect.cloud.review.reason.publisher.account_not_eligible')).not.toMatch(/age|adult|18|13|birth|student|role|reviewer|country/i);
    expect(english('connect.cloud.review.reason.hint')).toMatch(/publisher sees this reason/);
    expect(english('connect.cloud.review.reason.hint')).toMatch(/note is only for reviewers/);
    expect(english('connect.cloud.review.uphold.lock_card')).toMatch(/Invitations to the student that have not been answered are declined/);
    // Every decision that needs a reason says that the publisher sees it, and not the note.
    for (const key of [
      'connect.cloud.review.effect.unverify',
      'connect.cloud.review.effect.suspend',
      'connect.cloud.review.effect.reject',
      'connect.cloud.review.effect.remove',
    ] as const) {
      expect(english(key), key).toMatch(/The publisher sees .*the reason you choose, but not your note\.$/);
    }
    expect(english('connect.cloud.review.intro')).toMatch(/review log with your note, and with the reason/);
    expect(english('connect.cloud.review.published.intro')).not.toMatch(/so a (reason|note) is required/);
  });

  it('external links say they open in a new tab', () => {
    expect(english('connect.cloud.review.website_link')).toMatch(/opens in a new tab/);
    expect(english('connect.cloud.review.quest.link')).toMatch(/opens in a new tab/);
  });
});

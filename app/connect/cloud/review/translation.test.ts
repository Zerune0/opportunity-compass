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
  type DecisionTarget,
} from './present';

const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const KEYS = Object.keys(CLOUD_REVIEW_MESSAGES) as CloudMessageKey[];
const TRANSLATED = KEYS.filter(isCloudKeyTranslated);
const PENDING = KEYS.filter((key) => !isCloudKeyTranslated(key));
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const english = (key: CloudMessageKey) => CLOUD_REVIEW_MESSAGES[key as keyof typeof CLOUD_REVIEW_MESSAGES];

/** P3 keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order. */
const PENDING_REVIEW = [
  'connect.cloud.review.meta_title',
  'connect.cloud.review.meta_description',
  'connect.cloud.review.heading',
  'connect.cloud.review.intro',
  'connect.cloud.review.loading',
  'connect.cloud.review.count',
  'connect.cloud.review.unreadable',
  'connect.cloud.review.capped',
  'connect.cloud.review.cancel',
  'connect.cloud.review.warning',
  'connect.cloud.review.not_given',
  'connect.cloud.review.stated',
  'connect.cloud.review.not_stated',
  'connect.cloud.review.time_utc',
  'connect.cloud.review.time_offset',
  'connect.cloud.review.address',
  'connect.cloud.review.website_link',
  'connect.cloud.review.unsafe_link',
  'connect.cloud.review.website_none',
  'connect.cloud.review.description_none',
  'connect.cloud.review.field.name',
  'connect.cloud.review.field.kind',
  'connect.cloud.review.field.status',
  'connect.cloud.review.field.website',
  'connect.cloud.review.field.description',
  'connect.cloud.review.field.signed_up',
  'connect.cloud.review.field.changed',
  'connect.cloud.review.field.checked_on',
  'connect.cloud.review.field.suspended_on',
  'connect.cloud.review.publisher_status.unverified',
  'connect.cloud.review.publisher_status.verified',
  'connect.cloud.review.publisher_status.suspended',
  'connect.cloud.review.waiting.heading',
  'connect.cloud.review.waiting.intro',
  'connect.cloud.review.waiting.empty',
  'connect.cloud.review.waiting.show_more',
  'connect.cloud.review.checklist.heading',
  'connect.cloud.review.checklist.website',
  'connect.cloud.review.checklist.email',
  'connect.cloud.review.checklist.person',
  'connect.cloud.review.checklist.note',
  'connect.cloud.review.lookup.heading',
  'connect.cloud.review.lookup.intro',
  'connect.cloud.review.lookup.status_legend',
  'connect.cloud.review.lookup.status.verified',
  'connect.cloud.review.lookup.status.suspended',
  'connect.cloud.review.lookup.name_label',
  'connect.cloud.review.lookup.matches',
  'connect.cloud.review.lookup.none',
  'connect.cloud.review.lookup.show_more',
  'connect.cloud.review.in_review.heading',
  'connect.cloud.review.in_review.intro',
  'connect.cloud.review.in_review.empty',
  'connect.cloud.review.in_review.show_more',
  'connect.cloud.review.published.heading',
  'connect.cloud.review.published.intro',
  'connect.cloud.review.published.empty',
  'connect.cloud.review.published.show_more',
  'connect.cloud.review.quest.untitled',
  'connect.cloud.review.quest.deadline_passed',
  'connect.cloud.review.quest.deadline_passed_posted',
  'connect.cloud.review.quest.publisher_not_verified',
  'connect.cloud.review.quest.publisher_missing',
  'connect.cloud.review.quest.field.publisher',
  'connect.cloud.review.quest.field.title',
  'connect.cloud.review.quest.field.goal',
  'connect.cloud.review.quest.field.category',
  'connect.cloud.review.quest.field.eligibility',
  'connect.cloud.review.quest.field.format',
  'connect.cloud.review.quest.field.location',
  'connect.cloud.review.quest.field.schedule',
  'connect.cloud.review.quest.field.start',
  'connect.cloud.review.quest.field.end',
  'connect.cloud.review.quest.field.hours',
  'connect.cloud.review.quest.field.compensation',
  'connect.cloud.review.quest.field.pay',
  'connect.cloud.review.quest.field.deadline',
  'connect.cloud.review.quest.field.link',
  'connect.cloud.review.quest.field.no_fee',
  'connect.cloud.review.quest.field.no_upfront',
  'connect.cloud.review.quest.field.submitted',
  'connect.cloud.review.quest.field.first_submitted',
  'connect.cloud.review.quest.field.published',
  'connect.cloud.review.quest.field.status',
  'connect.cloud.review.quest.hours',
  'connect.cloud.review.quest.pay',
  'connect.cloud.review.quest.link',
  'connect.cloud.review.quest_status.in_review',
  'connect.cloud.review.quest_status.published',
  'connect.cloud.review.payment.heading',
  'connect.cloud.review.payment.in_title',
  'connect.cloud.review.payment.in_goal',
  'connect.cloud.review.payment.in_eligibility',
  'connect.cloud.review.payment.in_schedule',
  'connect.cloud.review.payment.in_compensation',
  'connect.cloud.review.payment.note',
  'connect.cloud.review.reports.heading',
  'connect.cloud.review.reports.intro',
  'connect.cloud.review.reports.empty',
  'connect.cloud.review.reports.show_more',
  'connect.cloud.review.report.kind.publisher',
  'connect.cloud.review.report.kind.quest',
  'connect.cloud.review.report.kind.invitation',
  'connect.cloud.review.report.kind.talent_card',
  'connect.cloud.review.report.field.reporter',
  'connect.cloud.review.report.field.reason',
  'connect.cloud.review.report.field.details',
  'connect.cloud.review.report.field.sent',
  'connect.cloud.review.report.reporter',
  'connect.cloud.review.report.reporter_you',
  'connect.cloud.review.report.reporter_deleted',
  'connect.cloud.review.report.details_none',
  'connect.cloud.review.report.reason.asks_for_payment',
  'connect.cloud.review.report.reason.asks_for_contact',
  'connect.cloud.review.report.reason.misleading',
  'connect.cloud.review.report.reason.inappropriate',
  'connect.cloud.review.report.reason.impersonation',
  'connect.cloud.review.report.reason.spam',
  'connect.cloud.review.report.reason.other',
  'connect.cloud.review.report.own_report',
  'connect.cloud.review.report.open_evidence',
  'connect.cloud.review.report.close_evidence',
  'connect.cloud.review.report.evidence_loading',
  'connect.cloud.review.report.then_heading',
  'connect.cloud.review.report.now_heading',
  'connect.cloud.review.report.then_none',
  'connect.cloud.review.report.then_publisher_hidden',
  'connect.cloud.review.report.then_quest_hidden',
  'connect.cloud.review.report.now_unreadable',
  'connect.cloud.review.report.now_publisher_missing',
  'connect.cloud.review.report.now_quest_missing',
  'connect.cloud.review.report.now_invitation',
  'connect.cloud.review.report.now_card_missing',
  'connect.cloud.review.report.wait_for_now',
  'connect.cloud.review.card.not_shared',
  'connect.cloud.review.uphold.heading',
  'connect.cloud.review.uphold.lock_card',
  'connect.cloud.review.uphold.remove_quest',
  'connect.cloud.review.uphold.remove_if_posted',
  'connect.cloud.review.uphold.quest_not_posted',
  'connect.cloud.review.uphold.invitation',
  'connect.cloud.review.uphold.no_publisher',
  'connect.cloud.review.uphold.already_suspended',
  'connect.cloud.review.uphold.may_suspend',
  'connect.cloud.review.uphold.may_suspend_others',
  'connect.cloud.review.uphold.reporter',
  'connect.cloud.review.locked.heading',
  'connect.cloud.review.locked.intro',
  'connect.cloud.review.locked.empty',
  'connect.cloud.review.locked.show_more',
  'connect.cloud.review.locked.card',
  'connect.cloud.review.locked.field.since',
  'connect.cloud.review.locked.field.note',
  'connect.cloud.review.log.heading',
  'connect.cloud.review.log.intro',
  'connect.cloud.review.log.empty',
  'connect.cloud.review.log.show_more',
  'connect.cloud.review.log.field.about',
  'connect.cloud.review.log.field.when',
  'connect.cloud.review.log.field.by',
  'connect.cloud.review.log.field.note',
  'connect.cloud.review.log.note_none',
  'connect.cloud.review.log.action.verify_publisher',
  'connect.cloud.review.log.action.unverify_publisher',
  'connect.cloud.review.log.action.suspend_publisher',
  'connect.cloud.review.log.action.reinstate_publisher',
  'connect.cloud.review.log.action.approve_quest',
  'connect.cloud.review.log.action.reject_quest',
  'connect.cloud.review.log.action.remove_quest',
  'connect.cloud.review.log.action.uphold_report',
  'connect.cloud.review.log.action.dismiss_report',
  'connect.cloud.review.log.action.auto_suspend_publisher',
  'connect.cloud.review.log.action.lock_talent',
  'connect.cloud.review.log.action.unlock_talent',
  'connect.cloud.review.log.target.publisher',
  'connect.cloud.review.log.target.quest',
  'connect.cloud.review.log.target.report',
  'connect.cloud.review.log.target.talent',
  'connect.cloud.review.log.by.you',
  'connect.cloud.review.log.by.other',
  'connect.cloud.review.log.by.automatic',
  'connect.cloud.review.log.by.auto_after_you',
  'connect.cloud.review.log.by.auto_after_other',
  'connect.cloud.review.decision.verify',
  'connect.cloud.review.decision.unverify',
  'connect.cloud.review.decision.suspend',
  'connect.cloud.review.decision.reinstate',
  'connect.cloud.review.decision.approve',
  'connect.cloud.review.decision.reject',
  'connect.cloud.review.decision.remove',
  'connect.cloud.review.decision.uphold',
  'connect.cloud.review.decision.dismiss',
  'connect.cloud.review.decision.unlock',
  'connect.cloud.review.question.verify',
  'connect.cloud.review.question.unverify',
  'connect.cloud.review.question.suspend',
  'connect.cloud.review.question.reinstate',
  'connect.cloud.review.question.approve',
  'connect.cloud.review.question.reject',
  'connect.cloud.review.question.remove',
  'connect.cloud.review.question.uphold',
  'connect.cloud.review.question.dismiss',
  'connect.cloud.review.question.unlock',
  'connect.cloud.review.effect.verify',
  'connect.cloud.review.effect.unverify',
  'connect.cloud.review.effect.suspend',
  'connect.cloud.review.effect.reinstate',
  'connect.cloud.review.effect.approve',
  'connect.cloud.review.effect.reject',
  'connect.cloud.review.effect.remove',
  'connect.cloud.review.effect.uphold',
  'connect.cloud.review.effect.dismiss',
  'connect.cloud.review.effect.unlock',
  'connect.cloud.review.yes.verify',
  'connect.cloud.review.yes.unverify',
  'connect.cloud.review.yes.suspend',
  'connect.cloud.review.yes.reinstate',
  'connect.cloud.review.yes.approve',
  'connect.cloud.review.yes.reject',
  'connect.cloud.review.yes.remove',
  'connect.cloud.review.yes.uphold',
  'connect.cloud.review.yes.dismiss',
  'connect.cloud.review.yes.unlock',
  'connect.cloud.review.done.verify',
  'connect.cloud.review.done.unverify',
  'connect.cloud.review.done.suspend',
  'connect.cloud.review.done.reinstate',
  'connect.cloud.review.done.approve',
  'connect.cloud.review.done.reject',
  'connect.cloud.review.done.remove',
  'connect.cloud.review.done.uphold',
  'connect.cloud.review.done.dismiss',
  'connect.cloud.review.done.unlock',
  'connect.cloud.review.panel.checking',
  'connect.cloud.review.panel.current',
  'connect.cloud.review.panel.changed',
  'connect.cloud.review.note.label_required',
  'connect.cloud.review.note.label_optional',
  'connect.cloud.review.note.warning',
  'connect.cloud.review.note.hint',
  'connect.cloud.review.note.required',
  'connect.cloud.review.note.too_long',
  'connect.cloud.review.problem.not_available',
  'connect.cloud.review.problem.publisher_changed',
  'connect.cloud.review.problem.quest_moved',
  'connect.cloud.review.problem.report_handled',
  'connect.cloud.review.problem.already_unlocked',
  'connect.cloud.review.problem.card_gone',
  'connect.cloud.review.problem.changed_state',
  'connect.cloud.review.problem.not_verified',
] as const;

/** The P3 source files (not tests, not fixtures) that name its keys. */
const P3_FILES = ['./page.tsx', './review-page.tsx', './present.ts', './ui.tsx', './content.tsx', './review-view.tsx', './reports-view.tsx'];
const VIEW_FILES = ['./ui.tsx', './content.tsx', './review-view.tsx', './reports-view.tsx'];

describe('P3 keys and the dictionaries', () => {
  it('exactly the keys in PENDING_REVIEW fall back to English; every other P3 key uses the dictionaries', () => {
    expect(KEYS).toHaveLength(250);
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

  it('external links say they open in a new tab', () => {
    expect(english('connect.cloud.review.website_link')).toMatch(/opens in a new tab/);
    expect(english('connect.cloud.review.quest.link')).toMatch(/opens in a new tab/);
  });
});

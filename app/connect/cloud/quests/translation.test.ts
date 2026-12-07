/**
 * P2 的键（../messages/student.en.ts：connect.cloud.quests.* / connect.cloud.sharing.*）与真实字典，和用词：
 * - 还没有并入 messages/ 的键（PENDING_STUDENT，按目录顺序逐字列出）在每种语言里都显示英文源；除此之外的键用字典。
 *   译者并入一批之后，把并入的键从这个清单里删掉，测试会检查它们的占位符与英文都对得上。
 * - 每个定义了的键都在 P2 的源文件里用到（作为带引号的字面量出现）；源文件里出现的每个 P2 键都有定义。
 * - 带参数的键只经纯函数（./present、../sharing/present）产生：参数与占位符一一对应、类型与示例相同；界面文件里不手写参数。
 * - 用词：不说「verified opportunity」「guaranteed」「approved by Opportunity Compass」，不许诺结果；
 *   「verified」只用来说「审核人核对过机构的身份」或「没有经过 Opportunity Compass 官方核实」。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { CONNECT_LIMITS } from '@/lib/connect/cloud/rules';
import { CLOUD_STUDENT_MESSAGES } from '../messages/student.en';
import { CONNECT_CLOUD_META, type CloudMessageKey } from '../messages';
import { formatCloudMessage, formatCloudMessageIn, isCloudKeyTranslated, sayLine, type CloudLine } from '../text';
import { blockRow, invitationRow } from '../sharing/fixtures';
import { blockViews, notShareableLine, noteProblem, unlistedHeadingLine, inboxRows } from '../sharing/present';
import { questRow } from './fixtures';
import { countLine, datesLine, hoursLine, linkAddressLine, payLine, reportDetailsHintLine, reportLimitLine, reportProblem, openReportForm } from './present';

const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const KEYS = Object.keys(CLOUD_STUDENT_MESSAGES) as CloudMessageKey[];
const TRANSLATED = KEYS.filter(isCloudKeyTranslated);
const PENDING = KEYS.filter((key) => !isCloudKeyTranslated(key));
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const english = (key: CloudMessageKey) => CLOUD_STUDENT_MESSAGES[key as keyof typeof CLOUD_STUDENT_MESSAGES];

/** P2 keys that are not in messages/ yet (or whose English changed after they were translated), in catalog order. */
const PENDING_STUDENT = [
  'connect.cloud.quests.meta_title',
  'connect.cloud.quests.meta_description',
  'connect.cloud.quests.heading',
  'connect.cloud.quests.intro',
  'connect.cloud.quests.before.heading',
  'connect.cloud.quests.before.user_posted',
  'connect.cloud.quests.before.check_link',
  'connect.cloud.quests.before.never_pay',
  'connect.cloud.quests.before.talk_13_17',
  'connect.cloud.quests.before.talk_18_plus',
  'connect.cloud.quests.list_heading',
  'connect.cloud.quests.loading',
  'connect.cloud.quests.empty',
  'connect.cloud.quests.count',
  'connect.cloud.quests.show_more',
  'connect.cloud.quests.not_verified',
  'connect.cloud.quests.publisher_verified',
  'connect.cloud.quests.field.posted_by',
  'connect.cloud.quests.field.goal',
  'connect.cloud.quests.field.eligibility',
  'connect.cloud.quests.field.category',
  'connect.cloud.quests.field.place',
  'connect.cloud.quests.field.schedule',
  'connect.cloud.quests.field.dates',
  'connect.cloud.quests.field.hours',
  'connect.cloud.quests.field.compensation',
  'connect.cloud.quests.field.pay',
  'connect.cloud.quests.field.cost',
  'connect.cloud.quests.field.deadline',
  'connect.cloud.quests.field.posted_on',
  'connect.cloud.quests.dates.range',
  'connect.cloud.quests.dates.from',
  'connect.cloud.quests.dates.until',
  'connect.cloud.quests.dates.none',
  'connect.cloud.quests.hours',
  'connect.cloud.quests.pay',
  'connect.cloud.quests.cost',
  'connect.cloud.quests.official_link',
  'connect.cloud.quests.link_address',
  'connect.cloud.quests.link_unsafe',
  'connect.cloud.quests.report_quest',
  'connect.cloud.quests.report_publisher',
  'connect.cloud.quests.own_quest',
  'connect.cloud.quests.report.about',
  'connect.cloud.quests.report.reason_legend',
  'connect.cloud.quests.report.reason.asks_for_payment',
  'connect.cloud.quests.report.reason.asks_for_contact',
  'connect.cloud.quests.report.reason.misleading',
  'connect.cloud.quests.report.reason.inappropriate',
  'connect.cloud.quests.report.reason.impersonation',
  'connect.cloud.quests.report.reason.spam',
  'connect.cloud.quests.report.reason.other',
  'connect.cloud.quests.report.details_label',
  'connect.cloud.quests.report.details_hint',
  'connect.cloud.quests.report.limit',
  'connect.cloud.quests.report.limit_unknown',
  'connect.cloud.quests.report.send',
  'connect.cloud.quests.report.cancel',
  'connect.cloud.quests.report.choose_reason',
  'connect.cloud.quests.report.details_too_long',
  'connect.cloud.quests.report.sent',
  'connect.cloud.quests.reports.heading',
  'connect.cloud.quests.reports.intro',
  'connect.cloud.quests.reports.loading',
  'connect.cloud.quests.reports.empty',
  'connect.cloud.quests.reports.kind.publisher',
  'connect.cloud.quests.reports.kind.quest',
  'connect.cloud.quests.reports.kind.invitation',
  'connect.cloud.quests.reports.kind.talent_card',
  'connect.cloud.quests.reports.field.reason',
  'connect.cloud.quests.reports.field.sent',
  'connect.cloud.quests.reports.field.status',
  'connect.cloud.quests.reports.status.open',
  'connect.cloud.quests.reports.status.closed',
  'connect.cloud.quests.reports.count',
  'connect.cloud.quests.reports.show_more',
  'connect.cloud.sharing.meta_title',
  'connect.cloud.sharing.meta_description',
  'connect.cloud.sharing.heading',
  'connect.cloud.sharing.intro',
  'connect.cloud.sharing.cancel',
  'connect.cloud.sharing.now.heading',
  'connect.cloud.sharing.now.loading',
  'connect.cloud.sharing.now.none',
  'connect.cloud.sharing.now.off',
  'connect.cloud.sharing.now.locked',
  'connect.cloud.sharing.now.on',
  'connect.cloud.sharing.now.on_empty',
  'connect.cloud.sharing.now.stored',
  'connect.cloud.sharing.stop.button',
  'connect.cloud.sharing.stop.explain',
  'connect.cloud.sharing.stop.done',
  'connect.cloud.sharing.delete.button',
  'connect.cloud.sharing.delete.explain',
  'connect.cloud.sharing.delete.question',
  'connect.cloud.sharing.delete.yes',
  'connect.cloud.sharing.delete.done',
  'connect.cloud.sharing.form.heading',
  'connect.cloud.sharing.form.how',
  'connect.cloud.sharing.form.how_stored',
  'connect.cloud.sharing.form.loading',
  'connect.cloud.sharing.form.no_profile',
  'connect.cloud.sharing.form.locked',
  'connect.cloud.sharing.form.sharing_on',
  'connect.cloud.sharing.form.sharing_on_hint',
  'connect.cloud.sharing.form.not_shareable',
  'connect.cloud.sharing.form.vocab_bundled',
  'connect.cloud.sharing.form.note_contact',
  'connect.cloud.sharing.form.note_too_long',
  'connect.cloud.sharing.form.evidence_stored',
  'connect.cloud.sharing.form.note_minor',
  'connect.cloud.sharing.form.tick_hint',
  'connect.cloud.sharing.form.stored_heading',
  'connect.cloud.sharing.form.stored_on',
  'connect.cloud.sharing.form.stored_off',
  'connect.cloud.sharing.form.card_heading',
  'connect.cloud.sharing.form.card_off',
  'connect.cloud.sharing.form.card_locked',
  'connect.cloud.sharing.form.card_empty',
  'connect.cloud.sharing.form.none_chosen',
  'connect.cloud.sharing.form.save',
  'connect.cloud.sharing.form.save_hint',
  'connect.cloud.sharing.form.nothing_chosen',
  'connect.cloud.sharing.form.saved_on',
  'connect.cloud.sharing.form.saved_off',
  'connect.cloud.sharing.form.saved_stopped',
  'connect.cloud.sharing.form.stopped_not_saved',
  'connect.cloud.sharing.form.stopped_save_unclear',
  'connect.cloud.sharing.form.profile_changed',
  'connect.cloud.sharing.form.changed_elsewhere',
  'connect.cloud.sharing.inbox.intro',
  'connect.cloud.sharing.inbox.loading',
  'connect.cloud.sharing.inbox.unlisted_heading',
  'connect.cloud.sharing.inbox.field.from',
  'connect.cloud.sharing.inbox.field.sent',
  'connect.cloud.sharing.inbox.gone',
  'connect.cloud.sharing.inbox.minor_accept',
  'connect.cloud.sharing.inbox.accepted',
  'connect.cloud.sharing.inbox.block',
  'connect.cloud.sharing.inbox.block_hint',
  'connect.cloud.sharing.inbox.declined',
  'connect.cloud.sharing.inbox.blocked',
  'connect.cloud.sharing.inbox.report_invitation',
  'connect.cloud.sharing.inbox.count',
  'connect.cloud.sharing.inbox.show_more',
  'connect.cloud.sharing.blocks.heading',
  'connect.cloud.sharing.blocks.intro',
  'connect.cloud.sharing.blocks.loading',
  'connect.cloud.sharing.blocks.empty',
  'connect.cloud.sharing.blocks.unnamed',
  'connect.cloud.sharing.blocks.blocked_on',
  'connect.cloud.sharing.blocks.question',
  'connect.cloud.sharing.blocks.yes',
  'connect.cloud.sharing.blocks.done',
] as const;

/** The P2 source files (not tests, not fixtures) that name its keys. */
const P2_FILES = [
  './page.tsx',
  './present.ts',
  './ui.tsx',
  './quests-view.tsx',
  './quests-page.tsx',
  '../sharing/page.tsx',
  '../sharing/present.ts',
  '../sharing/sharing-view.tsx',
  '../sharing/inbox.tsx',
  '../sharing/sharing-page.tsx',
];
const VIEW_FILES = ['./ui.tsx', './quests-view.tsx', '../sharing/sharing-view.tsx', '../sharing/inbox.tsx'];

describe('P2 keys and the dictionaries', () => {
  it('exactly the keys in PENDING_STUDENT fall back to English; every other P2 key uses the dictionaries', () => {
    expect(KEYS).toHaveLength(154);
    expect(PENDING).toEqual([...PENDING_STUDENT]);
    expect(TRANSLATED).toEqual(KEYS.filter((key) => !(PENDING_STUDENT as readonly string[]).includes(key)));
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

describe('P2 keys are used, and only defined keys are used', () => {
  const sources = P2_FILES.map(source).join('\n');

  it('every P2 key is named as a quoted literal in the P2 source files', () => {
    const unused = KEYS.filter((key) => !sources.includes(`"${key}"`) && !sources.includes(`'${key}'`));
    expect(unused).toEqual([]);
  });

  it('every connect.cloud.quests / sharing key named in the sources is defined', () => {
    const named = [...sources.matchAll(/["'](connect\.cloud\.(?:quests|sharing)\.[a-z0-9_.]+)["']/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(140);
    for (const key of named) expect(KEYS as string[], key).toContain(key);
  });

  it('keys with placeholders come only from the pure functions, with the placeholders and the sample types', () => {
    const form = { ...openReportForm({ kind: 'quest', id: 'q', anchor: 'quest-q', own: false }), reason: 'spam' as const };
    const lines: CloudLine[] = [
      countLine('connect.cloud.quests.count', 20, 45),
      countLine('connect.cloud.quests.reports.count', 20, 21),
      countLine('connect.cloud.sharing.inbox.count', 20, 22),
      datesLine(questRow()),
      datesLine(questRow({ end_date: null })),
      datesLine(questRow({ start_date: null })),
      hoursLine(questRow())!,
      payLine(questRow({ pay_usd: 40 }))!,
      linkAddressLine('https://example.org'),
      reportDetailsHintLine(),
      reportLimitLine(3),
      reportLimitLine(null),
      reportProblem({ ...form, details: 'x'.repeat(1001) }, 0)!,
      notShareableLine(['Knitting'])!,
      noteProblem('x'.repeat(1001))!,
      unlistedHeadingLine(inboxRows([invitationRow()], { ageBand: '18_plus', locked: false, today: null })[0]),
      blockViews([blockRow()])[0].blockedOn,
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
      const handWritten = [...source(file).matchAll(/<CloudT id="[^"]+" values=/g)];
      expect(handWritten, file).toEqual([]);
    }
    expect(reportLimitLine(3).values.max).toBe(CONNECT_LIMITS.reports_per_day);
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

  it('"verified" only means "a reviewer checked the organization\'s identity", or "not officially verified by Opportunity Compass"', () => {
    for (const [key, text] of all) {
      for (const m of text.matchAll(/verified/gi)) {
        const around = text.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 120);
        expect(
          /not officially verified by Opportunity Compass/i.test(around) || /reviewer checked its organization's identity, nothing more/.test(around),
          `${key}: ${text}`,
        ).toBe(true);
      }
    }
    expect(english('connect.cloud.quests.publisher_verified')).toBe(
      "This publisher is marked verified: a reviewer checked its organization's identity, nothing more.",
    );
  });

  it('decision 4 and 6 wording', () => {
    expect(english('connect.cloud.sharing.inbox.gone')).toBe('This opportunity is no longer available.');
    expect(english('connect.cloud.sharing.blocks.unnamed')).toBe('A publisher you blocked');
    expect(english('connect.cloud.sharing.inbox.accepted')).toBe("Accepted. Continue through the opportunity's official link.");
    expect(english('connect.cloud.sharing.inbox.minor_accept')).toMatch(/official link/);
    expect(english('connect.cloud.sharing.inbox.minor_accept')).toMatch(/parent, guardian or teacher/);
  });

  it('reports are Open or Closed only (decision 5); a reviewer reason is never promised', () => {
    const reportTexts = all.filter(([key]) => key.startsWith('connect.cloud.quests.reports.') || key.startsWith('connect.cloud.quests.report.'));
    for (const [key, text] of reportTexts) expect(text, key).not.toMatch(/upheld|dismissed|you will be told/i);
    expect(english('connect.cloud.quests.reports.intro')).toMatch(/The decision and the reason are not shown here\./);
  });

  it('locked sharing never guesses the reason', () => {
    for (const key of ['connect.cloud.sharing.now.locked', 'connect.cloud.sharing.form.locked'] as const) {
      expect(english(key)).toMatch(/The reason is not shown here\./);
    }
  });
});

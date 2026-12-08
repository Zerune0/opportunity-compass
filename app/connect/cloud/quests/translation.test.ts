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
import { blockViews, invitationsStepLine, notShareableLine, noteProblem, unlistedHeadingLine, inboxRows } from '../sharing/present';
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
/** New with the parts of the sharing page (../step-flow.tsx): not translated yet. */
const PENDING_STUDENT = ['connect.cloud.sharing.steps.invitations', 'connect.cloud.sharing.steps.invitations_waiting'] as const;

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
    expect(KEYS).toHaveLength(156);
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
      invitationsStepLine([invitationRow(), invitationRow({ status: 'accepted' })]),
      invitationsStepLine(null),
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

/**
 * Connect 页面（/connect、/connect/create、/connect/talent）的中文 / 西班牙文显示（node 环境，renderToStaticMarkup）。
 *
 * 切换语言的方式：真实的 useTranslation 在服务器渲染时总是用英文（useSyncExternalStore 的 server snapshot），
 * 所以这里用 vi.mock 换掉 @/components/rpg/translation，让 useTranslation / <T> 用测试选定的语言调用真实的
 * messages/catalog 的 translate（同一套词典与插值）。页面组件本身不改，渲染出来的就是它们在该语言下的标记。
 *
 * 检查：
 * - zh / es 渲染出的文字里没有任何 connect.* 英文原句的片段（≥ 12 个字符），zh 里没有多余的英文单词，
 *   es 里没有常见的英文单词；允许的英文只有示例发布者的名称（专有名词）、Opportunity Compass 与 python / US / CA 这类代码。
 * - 「示例 / Muestra」与本地演示提示在每种语言里都看得到。
 * - lib 的英文句子与 en.json 的英文逐条一致（显示层映射不改变英文界面）；lib 可能产生的每一句都能映射到键。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import {
  ACTION_STATUS,
  BLOCK_HINT,
  PUBLISHER_PANE_TEXT,
  PUBLISHER_REFUSALS,
  REVIEW_HELD_LABEL,
  actionMessage,
  actionsFor,
  blockedLine,
  heldNotice,
  invitationReasons,
  sentMessage,
  type InvitationAction,
  type InvitationRow,
} from '@/lib/connect/invitations';
import {
  EVIDENCE_TITLE_NOTICE,
  GUARDIAN_ADVICE,
  NOTE_REMOVED_NOTICE,
  PROTECTION_EFFECTS,
  SHARING_CONFIRM_LABEL,
  SHARING_LOCKED_REASON,
  exactlyAsWrittenWarning,
  protectionNotice,
  unprotected,
  type Protection,
  type ProtectionReason,
} from '@/lib/connect/protection';
import { emptyQuestForm, prepareQuestPost, type QuestForm } from '@/lib/connect/quest-form';
import { samplePublishers } from '@/lib/connect/publishers';
import { NOT_SHARING_TEXT, TALENT_NOTE_MAX, WITHHELD_DETAIL, checkCollaborationNote } from '@/lib/connect/talent';
import {
  CATEGORY_LABELS,
  DEVICE_LABELS,
  EVIDENCE_KIND_LABELS,
  EVIDENCE_STATUS_LABELS,
  FORMAT_LABELS,
  GRADE_CHOICES,
  PUBLISHER_KIND_LABELS,
  SKILL_LEVEL_LABELS,
  gradeLabel,
} from '@/lib/connect/labels';
import type { SharedProfileView } from '@/lib/types';

const state = vi.hoisted(() => ({ locale: 'en' as 'en' | 'zh' | 'es' }));

vi.mock('@/components/rpg/translation', async () => {
  const { translate: tr, translateLabel } = await import('@/messages/catalog');
  const React = await import('react');
  const useTranslation = () => ({
    locale: state.locale,
    t: (key: MessageKey, values?: Record<string, string | number>) => tr(state.locale, key, values),
    label: (text: string) => translateLabel(state.locale, text),
  });
  const T = ({ id, values }: { id: MessageKey; values?: Record<string, string | number> }) =>
    React.createElement('span', { lang: state.locale }, tr(state.locale, id, values));
  return { useTranslation, T, chooseLanguage: () => {}, LanguagePicker: () => null };
});

// 在 mock 之后再导入页面组件。
const { default: ConnectLayout } = await import('./layout');
const { default: ConnectPage } = await import('./page');
const { default: QuestCreatorPage } = await import('./create/page');
const { default: TalentBoardPage } = await import('./talent/page');
const { QuestCreator } = await import('./create/QuestCreator');
const { InvitationCard } = await import('./talent/TalentBoard');
const text = await import('./text');
const { ConnectUnavailable } = await import('./unavailable');

const LOCALES: Locale[] = ['zh', 'es'];
const PUBLISHERS = samplePublishers();
const tFor = (locale: Locale) => (key: MessageKey, values?: Record<string, string | number>) => translate(locale, key, values);
const en = tFor('en');

function render(locale: Locale, node: ReactElement): string {
  state.locale = locale;
  try {
    return renderToStaticMarkup(node);
  } finally {
    state.locale = 'en';
  }
}

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** 可见文字 + 属性里给人读的文字（aria-label、placeholder、title、alt）。 */
function visibleText(html: string): string {
  const attrs = [...html.matchAll(/\s(?:aria-label|placeholder|title|alt)="([^"]*)"/g)].map((m) => m[1]);
  return decode([html.replace(/<[^>]*>/g, ' '), ...attrs].join(' ')).replace(/\s+/g, ' ').trim();
}

/** 允许出现的英文：示例发布者名称（专有名词）、产品名、代码示例。 */
const ALLOWED_ENGLISH = [...PUBLISHERS.map((p) => p.name), 'Opportunity Compass'];
const stripAllowed = (s: string) => ALLOWED_ENGLISH.reduce((acc, name) => acc.split(name).join(' '), s);
const ALLOWED_TOKENS = new Set(['US', 'CA', 'OR', 'python']);

const CONNECT_KEYS = (Object.keys(dictionaries.en) as MessageKey[]).filter((k) => k.startsWith('connect.'));
/** 每条英文原句去掉占位符后、长度 ≥ 12 的片段（与译文相同的片段不算，例如纯格式）。 */
function englishFragments(locale: Locale): string[] {
  const out = new Set<string>();
  for (const key of CONNECT_KEYS) {
    if (dictionaries[locale][key] === dictionaries.en[key]) continue;
    for (const part of dictionaries.en[key].split(/\{\w+\}/)) {
      const p = part.trim();
      if (p.length >= 12 && !ALLOWED_ENGLISH.some((a) => a.includes(p))) out.add(p);
    }
  }
  return [...out];
}

const COMMON_ENGLISH =
  /\b(the|and|this|your|you|with|from|publisher|publishers|quest|quests|sample|shared|share|invitation|invitations|browser|posted|nothing|choose|required|optional|evidence|skills?|interests?|note|deadline|grade|withdraw|status|demo)\b/i;

function expectNoEnglish(locale: Locale, html: string) {
  const body = stripAllowed(visibleText(html));
  for (const fragment of englishFragments(locale)) expect(body, `${locale}: "${fragment}"`).not.toContain(fragment);
  if (locale === 'zh') {
    const words = (body.match(/[A-Za-z][A-Za-z'-]{1,}/g) ?? []).filter((w) => !ALLOWED_TOKENS.has(w));
    expect(words, 'English words left in zh markup').toEqual([]);
  } else {
    expect(body.match(COMMON_ENGLISH)?.[0] ?? null, 'English word left in es markup').toBeNull();
  }
}

const SAMPLE_WORD: Record<Locale, string> = { en: 'Sample', zh: '示例', es: 'Muestra' };

describe('Connect 页面在 zh / es 下没有英文界面文字', () => {
  for (const locale of LOCALES) {
    it(`${locale}: /connect（layout + 首页）`, () => {
      const html = render(locale, createElement(ConnectLayout, null, createElement(ConnectPage)));
      expectNoEnglish(locale, html);
      expect(html).toContain(translate(locale, 'connect.layout.demo_notice'));
      expect(html).toContain(`aria-label="${translate(locale, 'connect.layout.nav_label')}"`);
      expect(html).toContain(`lang="${locale}"`);
      expect(visibleText(html)).toContain(SAMPLE_WORD[locale]);
    });

    it(`${locale}: 正式模式的「Connect 暂未开放」提示也翻译`, () => {
      const html = render(locale, createElement(ConnectUnavailable));
      expectNoEnglish(locale, html);
      expect(html).toContain(translate(locale, 'connect.unavailable.heading'));
      expect(html).toContain(translate(locale, 'connect.unavailable.quest_board'));
      expect(html).toContain('href="/quests"');
    });

    it(`${locale}: /connect/create（表单、选项、已发布列表的初始状态）`, () => {
      const html = render(locale, createElement(ConnectLayout, null, QuestCreatorPage()));
      expectNoEnglish(locale, html);
      expect(html).toContain(translate(locale, 'connect.layout.demo_notice'));
      expect(visibleText(html)).toContain(SAMPLE_WORD[locale]);
      // 下拉框的机器值不变。
      expect(html).toContain('value="summer_program"');
      expect(html).toContain('value="intermediate"');
      expect(html).toContain('value="17"');
      for (const p of PUBLISHERS) expect(html).toContain(`value="${p.id}"`);
    });

    it(`${locale}: /connect/create 选中一位示例发布者时的说明（名称原样，说明翻译）`, () => {
      const [one] = PUBLISHERS;
      const html = render(locale, createElement(QuestCreator, { publishers: [one] }));
      expectNoEnglish(locale, html);
      expect(html).toContain(one.name);
      expect(html).toContain(translate(locale, `connect.publisher.${one.id}.description` as MessageKey));
      expect(visibleText(html)).toContain(`· ${SAMPLE_WORD[locale]}`);
    });

    it(`${locale}: /connect/create 没有示例发布者时`, () => {
      const html = render(locale, createElement(QuestCreator, { publishers: [] }));
      expectNoEnglish(locale, html);
      expect(html).toContain(translate(locale, 'connect.create.no_publishers'));
    });

    it(`${locale}: /connect/talent（初始状态）`, () => {
      const html = render(locale, createElement(ConnectLayout, null, TalentBoardPage()));
      expectNoEnglish(locale, html);
      expect(html).toContain(translate(locale, 'connect.common.local_demo'));
      expect(html).toContain(translate(locale, 'connect.layout.demo_notice'));
    });
  }

  it('英文渲染与原来的英文文字一致（抽查）', () => {
    const html = render('en', createElement(ConnectLayout, null, createElement(ConnectPage)));
    expect(visibleText(html)).toContain('Local demo. There are no real publishers here and no one is contacted.');
    expect(html).toContain('aria-label="Connect pages"');
    const form = render('en', createElement(QuestCreator, { publishers: [PUBLISHERS[0]] }));
    expect(visibleText(form)).toContain(
      `${PUBLISHERS[0].name} · Student club · Sample. ${PUBLISHERS[0].description}`,
    );
    expect(visibleText(form)).toContain('Intermediate or above');
  });
});

/** 一行邀请（与 invitationList 产生的形状一致）。 */
function row(over: Partial<InvitationRow>): InvitationRow {
  const status = over.status ?? 'pending';
  const quest = over.quest ?? { kind: 'stored', id: 'sample-post-x', title: 'Build a rain gauge' };
  return {
    id: 'inv-1',
    publisher_id: PUBLISHERS[1].id,
    publisher_name: PUBLISHERS[1].name,
    quest,
    reasons: [],
    status,
    status_label: 'Waiting for your answer',
    notice: null,
    sent_on: '2026-11-30',
    actions: actionsFor(status, quest),
    ...over,
  };
}

const VIEW: SharedProfileView = {
  alias: 'Student A',
  share_handle: 'h-1',
  is_sample: true,
  evidence: [
    { id: 'e1', kind: 'project', title: '', skills: ['python'], status: 'self_reported' },
    { id: 'e2', kind: 'course', title: '', skills: [], status: 'unverified' },
  ],
  skills: [
    { name: 'python', level: 'beginner' },
    { name: 'soldering', level: 'intermediate' },
    { name: 'mapping', level: 'advanced' },
  ],
  interests: ['rivers'],
  collaboration_note: 'Free on weekends',
} as unknown as SharedProfileView;

describe('学生端的邀请卡片在 zh / es 下', () => {
  const reasons = invitationReasons(VIEW);
  const cases: InvitationRow[] = [
    row({ reasons }),
    row({ status: 'accepted', status_label: 'Accepted earlier. Its quest is no longer posted in this browser.', quest: { kind: 'missing' } }),
    row({
      status: 'pending',
      quest: { kind: 'missing' },
      notice: 'This invitation is not about a quest this sample publisher has posted in this browser, so it cannot be accepted.',
    }),
    row({ quest: { kind: 'none' }, publisher_name: 'Unknown sample publisher', status: 'declined', status_label: 'Declined' }),
  ];
  for (const locale of LOCALES) {
    it(`${locale}: 状态、理由、说明、按钮都翻译；技能 / 兴趣 / 任务标题原样`, () => {
      for (const r of cases) {
        const html = render(locale, createElement(InvitationCard, { row: r, onAction: () => {} }));
        // 学生写的技能 / 兴趣与任务标题是数据，原样显示：从检查里去掉。
        const withoutData = ['Build a rain gauge', 'python', 'soldering', 'mapping', 'rivers'].reduce(
          (acc, raw) => acc.split(raw).join(' '),
          html,
        );
        expectNoEnglish(locale, withoutData);
        for (const a of r.actions) expect(html).toContain(translate(locale, text.ACTION_KEYS[a]));
      }
      const html = render(locale, createElement(InvitationCard, { row: cases[0], onAction: () => {} }));
      for (const raw of ['python', 'soldering', 'mapping', 'rivers', 'Build a rain gauge']) expect(html).toContain(raw);
      expect(html).not.toContain('Free on weekends');
    });
  }
});

describe('显示层映射：en.json 的英文与 lib 的原句一致', () => {
  const t = en;
  it('标签表：每个机器值的英文与 lib/connect/labels.ts 相同', () => {
    const pairs: [Readonly<Record<string, string>>, Readonly<Record<string, MessageKey>>][] = [
      [CATEGORY_LABELS, text.CATEGORY_KEYS],
      [FORMAT_LABELS, text.FORMAT_KEYS],
      [DEVICE_LABELS, text.DEVICE_KEYS],
      [SKILL_LEVEL_LABELS, text.SKILL_LEVEL_KEYS],
      [EVIDENCE_KIND_LABELS, text.EVIDENCE_KIND_KEYS],
      [EVIDENCE_STATUS_LABELS, text.EVIDENCE_STATUS_KEYS],
      [PUBLISHER_KIND_LABELS, text.PUBLISHER_KIND_KEYS],
    ];
    for (const [table, keys] of pairs) {
      expect(Object.keys(keys).sort()).toEqual(Object.keys(table).sort());
      for (const [value, english] of Object.entries(table)) expect(text.labelText(t, keys, value)).toBe(english);
    }
    expect(text.labelText(t, text.CATEGORY_KEYS, 'new_thing')).toBe('new thing');
    expect(text.labelText(t, text.CATEGORY_KEYS, 3)).toBe('Unknown');
    for (const g of [...GRADE_CHOICES, 0, 18, 2.5]) expect(text.gradeText(t, g)).toBe(gradeLabel(g));
    for (const p of PUBLISHERS) {
      const key = text.publisherDescriptionKey(p.id);
      expect(key).not.toBeNull();
      expect(t(key as MessageKey)).toBe(p.description);
    }
    expect(text.publisherDescriptionKey('sample-someone-new')).toBeNull();
  });

  it('固定句子表里每一句的英文与 lib 原句相同', () => {
    for (const [sentence, key] of text.SENTENCE_KEYS) expect(t(key), key).toBe(sentence);
    for (const refusal of PUBLISHER_REFUSALS) expect(text.sentenceText(t, refusal)).toBe(refusal);
    for (const refusal of PUBLISHER_REFUSALS) expect('raw' in text.sentenceMsg(refusal), refusal).toBe(false);
    expect(t('connect.preview.not_sharing')).toBe(NOT_SHARING_TEXT);
    expect(t('connect.talent.withheld_detail')).toBe(WITHHELD_DETAIL);
  });

  it('发布者端固定文字（PUBLISHER_PANE_TEXT）与 connect.pane.* 一致', () => {
    const map: Record<keyof typeof PUBLISHER_PANE_TEXT, MessageKey> = {
      heading: 'connect.pane.heading',
      intro: 'connect.pane.intro',
      publisherLabel: 'connect.pane.publisher_label',
      publisherPlaceholder: 'connect.pane.publisher_placeholder',
      questLabel: 'connect.pane.quest_label',
      questPlaceholder: 'connect.pane.quest_placeholder',
      questsHint: 'connect.pane.quests_hint',
      noQuests: 'connect.pane.no_quests',
      postQuestLink: 'connect.pane.post_quest_link',
      submit: 'connect.pane.submit',
      saveFailed: 'connect.pane.save_failed',
    };
    for (const [field, key] of Object.entries(map)) expect(t(key)).toBe(PUBLISHER_PANE_TEXT[field as keyof typeof PUBLISHER_PANE_TEXT]);
    expect(t('connect.pane.sent', { name: 'X' })).toBe(sentMessage('X'));
  });

  it('保护规则与邀请操作的句子与 lib 相同', () => {
    expect(t('connect.protect.effects')).toBe(PROTECTION_EFFECTS);
    expect(t('connect.protect.guardian_advice')).toBe(GUARDIAN_ADVICE);
    expect(t('connect.protect.confirm_label')).toBe(SHARING_CONFIRM_LABEL);
    expect(t('connect.protect.locked_reason')).toBe(SHARING_LOCKED_REASON);
    expect(t('connect.protect.note_removed')).toBe(NOTE_REMOVED_NOTICE);
    expect(t('connect.talent.evidence_title_notice')).toBe(EVIDENCE_TITLE_NOTICE);
    expect(t('connect.talent.as_written')).toBe(exactlyAsWrittenWarning(null));
    expect(t('connect.talent.as_written')).toBe(exactlyAsWrittenWarning(unprotected()));
    expect(t('connect.talent.as_written_strict')).toBe(
      exactlyAsWrittenWarning({ protected: true, reasons: ['under_18'] }),
    );
    const all: ProtectionReason[] = ['under_18', 'grade_12_or_below', 'age_unknown'];
    const combos: ProtectionReason[][] = [[], ...all.map((r) => [r]), all.slice(0, 2), all.slice(1), all];
    for (const reasons of combos) {
      const p: Protection = { protected: true, reasons };
      expect(text.protectionNoticeText(t, p)).toBe(protectionNotice(p));
    }
    expect(t('connect.invite.review_held')).toBe(REVIEW_HELD_LABEL);
    expect(t('connect.invite.block_hint')).toBe(BLOCK_HINT);
    for (const n of [1, 2, 5]) expect(text.say(t, text.heldNoticeMsg(n))).toBe(heldNotice(n));
    for (const names of [['A'], ['A', 'B'], ['A', 'B', 'C']]) expect(text.blockedLineText(t, names)).toBe(blockedLine(names));
    expect(text.blockedLineText(t, [])).toBeNull();
    for (const a of Object.keys(ACTION_STATUS) as InvitationAction[]) {
      expect(t(text.ACTION_DONE_KEYS[a], { name: 'N' })).toBe(actionMessage(a, 'N'));
    }
  });

  it('邀请理由：英文原样；其他语言里技能 / 兴趣原样放进译文；对不上句式的原样保留', () => {
    const views: SharedProfileView[] = [
      VIEW,
      { ...VIEW, skills: [{ name: 'python', level: 'beginner' }], evidence: [VIEW.evidence[0]], interests: ['a', 'b'] } as SharedProfileView,
      { ...VIEW, skills: [{ name: 'say "hi"', level: 'beginner' }], collaboration_note: null } as SharedProfileView,
    ];
    for (const view of views) {
      for (const reason of invitationReasons(view)) {
        expect(text.reasonText(t, reason)).toBe(reason);
        for (const locale of LOCALES) {
          const out = text.reasonText(tFor(locale), reason);
          if (reason.includes('say "hi"')) expect(out).toBe(reason);
          else expect(out, reason).not.toBe(reason);
        }
      }
    }
    expect(text.reasonText(tFor('zh'), 'You shared the skills "python", "soldering" and "mapping".')).toBe(
      '你分享了技能“python”、“soldering”和“mapping”。',
    );
    expect(text.reasonText(tFor('es'), 'You shared 2 pieces of evidence.')).toBe('Compartiste 2 evidencias.');
    expect(text.reasonText(tFor('es'), 'Something custom.')).toBe('Something custom.');
  });

  it('合作说明检查的每一句都能映射', () => {
    const notes = ['a@b.co', 'see www.example.com', 'call 555 123 4567', 'x'.repeat(TALENT_NOTE_MAX + 1)];
    for (const note of notes) {
      const problem = checkCollaborationNote(note);
      expect(problem).not.toBeNull();
      expect('raw' in text.sentenceMsg(problem as string), problem as string).toBe(false);
      expect(text.sentenceText(en, problem as string)).toBe(problem);
    }
  });

  it('Quest Creator：lib 可能给出的每一句问题都能映射到键（扫描 quest-form.ts 源码）', () => {
    const source = readFileSync(fileURLToPath(new URL('../../lib/connect/quest-form.ts', import.meta.url)), 'utf8');
    const constants = new Map(
      [...source.matchAll(/const ([A-Z_]+) = '([^']+)';/g)].map((m) => [m[1], m[2]] as const),
    );
    const sentences = new Set<string>();
    for (const m of source.matchAll(/(?:add\(\s*'[a-z_]+',\s*|add\(field,\s*|message:\s*)(?:'([^']+)'|`([^`]+)`|([A-Z_]+)\b)/g)) {
      const literal = m[1] ?? m[2]?.replace(/\$\{[^}]+\}/g, '7') ?? constants.get(m[3]);
      if (literal !== undefined) sentences.add(literal);
    }
    expect(sentences.size).toBeGreaterThan(35);
    for (const sentence of sentences) {
      expect('raw' in text.sentenceMsg(sentence), sentence).toBe(false);
      expect(text.sentenceText(en, sentence)).toBe(sentence);
      for (const locale of LOCALES) expect(text.sentenceText(tFor(locale), sentence)).not.toBe(sentence);
    }
    // 真实的提交：空表单与几个不合法的值。
    const today = '2026-12-01';
    const bad: QuestForm = {
      ...emptyQuestForm(),
      title: 'x'.repeat(500),
      hours_per_week: '500',
      total_weeks: '1.5',
      region_country: 'United States',
      deadline: '2020-01-01',
    };
    for (const form of [emptyQuestForm(), bad]) {
      const result = prepareQuestPost(form, PUBLISHERS, { today, id: 'sample-post-x-1', incompleteDates: ['start_date'] });
      expect(result.ok).toBe(false);
      for (const p of result.problems) expect('raw' in text.sentenceMsg(p.message), p.message).toBe(false);
    }
  });

  it('预览与分享项里的 lib 标签逐段翻译，不认识的原样保留', () => {
    const zh = tFor('zh');
    expect(text.detailText(zh, 'Project · Self-reported')).toBe('项目 · 自行报告');
    expect(text.detailText(zh, `Advanced · ${WITHHELD_DETAIL}`)).toBe('高级 · 不向发布者显示（看起来像联系方式）');
    expect(text.detailText(zh, 'mystery kind · Unverified')).toBe('mystery kind · 未经核实');
    expect(text.joinList(zh, ['A', 'B', 'C'])).toBe('A、B和C');
    expect(text.joinList(tFor('es'), ['A', 'B', 'C'])).toBe('A, B y C');
  });
});

describe('「示例 / 模拟」标记在每种语言里都清楚', () => {
  it('zh 用「示例」，es 用「Muestra」；本地演示提示在三种语言都有', () => {
    expect(translate('zh', 'connect.common.sample')).toBe('示例');
    expect(translate('es', 'connect.common.sample')).toBe('Muestra');
    expect(translate('zh', 'connect.common.user_posted')).toBe('用户发布');
    expect(translate('zh', 'connect.layout.demo_notice')).toContain('本地演示');
    expect(translate('es', 'connect.layout.demo_notice')).toContain('Demostración local');
    for (const key of ['connect.home.creator_desc', 'connect.create.intro', 'connect.create.posted'] as MessageKey[]) {
      expect(translate('zh', key)).toContain('示例');
      expect(translate('es', key)).toContain('Muestra');
    }
  });
});

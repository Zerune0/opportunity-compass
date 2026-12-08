/**
 * 示例场景的主办方页面（/organizer 第 1–3 步、/organizer/barriers）的中文 / 西班牙文显示（node 环境，renderToStaticMarkup）。
 *
 * 切换语言：真实的 useTranslation 在服务器渲染时总是英文（server snapshot），所以用 vi.mock 换掉
 * @/components/rpg/translation，让 useTranslation / <T> 用测试选定的语言调用真实的 messages/catalog（与 app/connect/i18n.test.ts
 * 相同的做法）；./steps 的 useOrganizerStep 也换成测试选定的步骤（真实的 hook 在挂载后才读 ?step=）。页面组件本身不改。
 *
 * 检查：
 * - 三个词典的键相同、占位符相同；organizer.* 的中文 / 西班牙文不等于英文（只有纯符号的几条除外）。
 * - zh / es：去掉标了 lang="en" 的元素（机会标题、认不出的 lib 英文）后，文字和 aria-label / placeholder / title 里
 *   没有界面英文；标了 lang="en" 的只有机会标题、复核各项的技术细节与替代方案的长说明（这两类刻意保留英文）。
 * - 「示例 / 模拟」「Muestra / simulado」、「可达不等于录取」「Accesible no significa admitido」在每种语言里都看得到。
 * - lib/joint 的固定英文常量都能被呈现层认出（lib 改了措辞时这里会失败，页面则退回英文、不会显示过期译文）。
 * - 英文：呈现层原样返回（英文页面与以前相同；页面标记由 lib/joint/barrier-report.test.ts 等原有测试检查）。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { dictionaries, type Locale, type MessageKey } from '@/messages/catalog';
import {
  BARRIER_ROW_TEXT,
  ELIGIBILITY_DETAIL_LABELS,
  ELIGIBILITY_NOT_REMOVABLE_REASON,
  MATERIALS_BURDEN_LABELS,
  MISSING_INFO_LABELS,
  NOT_REMOVABLE_REASON_TEXT,
  OVERALL_ELIGIBILITY_LABELS,
  PARTICIPATION_FORMAT_LABELS,
  TEAM_REQUIREMENT_LABELS,
  summarizeBarriers,
} from '@/lib/joint/barrier-report';
import { BRIDGE_MEMBERSHIP, BRIDGE_REASONS } from '@/lib/joint/bridge';
import { findCatalogOpportunity, sampleProfiles } from '@/lib/data';
import { SCENARIOS } from '@/lib/joint/scenarios';
import {
  CHECK_LABELS,
  MODE_EXPLANATIONS,
  MODE_LABELS,
  PROTECT_LOSS_NOTE,
  STATUS_LABELS,
  WHATIF_LABELS,
  defaultWhatIfInput,
  runWhatIf,
  type WhatIfView,
} from '@/lib/joint/whatif';
import { toClientScenarioEntry } from './client-entry';
import { sampleNames, sampleText } from './sample-text';
import { sampleCopyKey, sampleCopyText } from './sample-copy';

const state: { locale: Locale; step: 1 | 2 | 3 } = { locale: 'en', step: 1 };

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

vi.mock('./steps', async () => {
  const actual = await vi.importActual<typeof import('./steps')>('./steps');
  return {
    ...actual,
    useOrganizerStep: () => ({ step: state.step, reached: 3, goTo: () => {}, replaceStep: () => {}, resetReached: () => {} }),
  };
});

const { default: WhatIf, SampleResultsView } = await import('./what-if');
const { default: BarrierSummaryPage } = await import('./barriers/page');

const LOCALES = ['zh', 'es'] as const;
const en = dictionaries.en as Record<string, string>;
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const entries = SCENARIOS.map((e) =>
  toClientScenarioEntry(e, {
    loadableProfileIds: sampleProfiles().map((p) => p.id),
    catalogOpportunityIds: e.scenario.opportunities.filter((o) => findCatalogOpportunity(o.id) !== null).map((o) => o.id),
  }),
);

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** 标了 lang="en" 的元素里的文字。 */
const englishSpans = (html: string) => [...html.matchAll(/<(\w+)[^>]*\slang="en"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => decode(m[2].replace(/<[^>]*>/g, '')));
/** 去掉 lang="en" 的元素后的文字，加上 aria-label / placeholder / title / aria-valuetext。 */
function visibleText(html: string): string {
  const stripped = html.replace(/<(\w+)[^>]*\slang="en"[^>]*>[\s\S]*?<\/\1>/g, ' ');
  const attrs = [...stripped.matchAll(/\s(?:aria-label|placeholder|title|aria-valuetext)="([^"]*)"/g)].map((m) => m[1]);
  const text = stripped.replace(/<[^>]*>/g, ' ');
  return decode(`${text} ${attrs.join(' ')}`).replace(/\s+/g, ' ');
}

/** 中文页面里允许出现的拉丁字母词：代码、状态名、字段名、度量符号；day 来自示例数据的时段标签（如 2027-01-09-day）。 */
const ZH_ALLOWED = new Set(['Opportunity', 'Compass', 'OPTIMAL', 'INFEASIBLE', 'SEARCH_LIMIT_REACHED', 'UNSUPPORTED_INPUT', 'loss_cap', 'min_gain', 'max_search_nodes', 'requires', 'alloc', 'day']);
/** 西班牙文页面里不该出现的常见英文词（西班牙文里也用的词如 plan、no、total 不在内）. */
const ES_ENGLISH = /\b(the|and|with|pairs|students?|reachable|support|measures|budget|settings|results|sample|simulated|verification|required|eligible|capacity|approved|pending|fairness|floors?|which|this|that|from|after|before|only|cannot|would|Read why|Details)\b/;

function expectNoEnglish(locale: (typeof LOCALES)[number], html: string, where: string) {
  const text = visibleText(html);
  if (locale === 'zh') {
    const words = (text.match(/[A-Za-z][A-Za-z_]{2,}/g) ?? []).filter((w) => !ZH_ALLOWED.has(w));
    expect([...new Set(words)], where).toEqual([]);
  } else {
    expect(text.match(ES_ENGLISH)?.[0] ?? null, where).toBeNull();
  }
  // 所有界面英文原句（12 个字符以上）都不应出现。
  for (const [key, value] of Object.entries(en)) {
    if (!/^(organizer\.(ui|barriers|bridge)|import\.(whatif|barriers))\./.test(key) || value.length < 12) continue;
    if ((dictionaries[locale] as Record<string, string>)[key] === value) continue;
    expect(text.includes(value), `${where}: ${key}`).toBe(false);
  }
}

/** 页面上允许保持英文（标 lang="en"）的内容：机会标题、复核各项的技术细节、替代方案的长说明。 */
function allowedEnglish(view: WhatIfView | null, entry: (typeof entries)[number]): Set<string> {
  const out = new Set<string>(entry.scenario.opportunities.map((o) => o.title));
  if (view) {
    for (const c of view.verification.checks) out.add(c.detail);
    if (view.alternative) out.add(view.alternative.note);
    for (const n of view.solver_notes) out.add(n);
  }
  return out;
}

function render(locale: Locale, el: ReactElement, step: 1 | 2 | 3 = 1): string {
  state.locale = locale;
  state.step = step;
  try {
    return renderToStaticMarkup(el);
  } finally {
    state.locale = 'en';
    state.step = 1;
  }
}

describe('messages: organizer.* keys', () => {
  it('en, zh and es have the same keys and the same placeholders', () => {
    const keys = Object.keys(dictionaries.en).sort();
    expect(Object.keys(dictionaries.zh).sort()).toEqual(keys);
    expect(Object.keys(dictionaries.es).sort()).toEqual(keys);
    for (const key of keys.filter((k) => k.startsWith('organizer.'))) {
      for (const locale of LOCALES) {
        const value = (dictionaries[locale] as Record<string, string>)[key];
        expect(value, `${locale} ${key}`).toBeTruthy();
        expect(placeholders(value), `${locale} ${key}`).toEqual(placeholders(en[key]));
      }
    }
  });

  it('zh and es are real translations (only symbol-only templates may equal the English)', () => {
    const neutral = new Set(['organizer.ui.labelled', 'organizer.ui.list_separator', 'organizer.ui.quoted', 'organizer.ui.relation.join', 'organizer.ui.relation.end', 'organizer.ui.sentence_end', 'organizer.ui.colon', 'organizer.ui.floor_error', 'organizer.ui.revoked_item', 'organizer.barriers.heading_colon', 'organizer.lib.soft.gain_met']);
    for (const key of Object.keys(en).filter((k) => k.startsWith('organizer.') && !neutral.has(k))) {
      for (const locale of LOCALES) expect((dictionaries[locale] as Record<string, string>)[key], `${locale} ${key}`).not.toBe(en[key]);
    }
  });

  it('every scenario, measure and floor shown on the sample pages has a translation keyed by id', () => {
    for (const e of SCENARIOS) {
      expect(en[`organizer.scenario.${e.id}.title`]).toBe(e.title);
      expect([en[`organizer.scenario.${e.id}.description`], en[`organizer.scenario.${e.id}.description_real`]]).toContain(e.description);
      for (const iv of e.scenario.interventions) expect(en[`organizer.measure.${e.id}.${iv.id}`], iv.id).toBe(iv.title);
      for (const f of e.suggestedFairnessFloors) expect(en[`organizer.floor.${f.id}.label`]).toBe(f.label);
    }
  });
});

describe('sample-text: lib/joint English → catalog', () => {
  const fixed = [
    ...Object.values(WHATIF_LABELS),
    ...Object.values(STATUS_LABELS),
    ...Object.values(MODE_LABELS),
    ...Object.values(MODE_EXPLANATIONS),
    ...Object.values(CHECK_LABELS),
    PROTECT_LOSS_NOTE,
    ...Object.values(NOT_REMOVABLE_REASON_TEXT),
    ...Object.values(BARRIER_ROW_TEXT).flatMap((r) => [r.label, r.description]),
    ...Object.values(OVERALL_ELIGIBILITY_LABELS),
    ...Object.values(ELIGIBILITY_NOT_REMOVABLE_REASON),
    ...Object.values(MISSING_INFO_LABELS),
    ...Object.values(ELIGIBILITY_DETAIL_LABELS),
    ...Object.values(PARTICIPATION_FORMAT_LABELS),
    ...Object.values(TEAM_REQUIREMENT_LABELS),
    ...Object.values(MATERIALS_BURDEN_LABELS),
    ...SCENARIOS.flatMap((e) => e.suggestedFairnessFloors.map((f) => f.basis)),
  ];

  it('every fixed lib constant shown on the sample pages is recognised (zh and es)', () => {
    for (const locale of LOCALES) for (const text of fixed) expect(sampleText(locale, text).translated, `${locale}: ${text}`).toBe(true);
  });

  it('bridge sentences map to keys with the same English', () => {
    expect(en['organizer.bridge.membership.in_plan']).toBe(BRIDGE_MEMBERSHIP.in_plan);
    expect(en['organizer.bridge.membership.not_in_plan']).toBe(BRIDGE_MEMBERSHIP.not_in_plan);
    expect(en['organizer.bridge.membership.not_in_scenario']).toBe(BRIDGE_MEMBERSHIP.not_in_scenario);
    expect(en['organizer.bridge.reason.not_available']).toBe(BRIDGE_REASONS.not_available);
    expect(en['organizer.bridge.reason.no_profile']).toBe(BRIDGE_REASONS.no_profile);
    expect(en['organizer.bridge.reason.not_sample']).toBe(BRIDGE_REASONS.not_sample);
    expect(en['organizer.bridge.reason.no_plan']).toBe(BRIDGE_REASONS.no_plan);
    expect(en['organizer.bridge.reason.not_verified']).toBe(BRIDGE_REASONS.not_verified);
    expect(en['organizer.bridge.reason.nothing']).toBe(BRIDGE_REASONS.pending_only);
  });

  it('English is returned unchanged; unknown sentences are not guessed', () => {
    const view = runWhatIf(entries[0].scenario, defaultWhatIfInput(entries[0].scenario), entries[0].floors);
    for (const a of view.assumptions) expect(sampleText('en', a)).toEqual({ text: a, translated: true });
    expect(sampleText('zh', 'Something the lib has never said.')).toEqual({ text: 'Something the lib has never said.', translated: false });
  });

  it('captured names are translated, numbers and dates stay literal', () => {
    const e = entries.find((x) => x.id === 'venue-tradeoff')!;
    const names = sampleNames('zh', e.id, e.scenario.interventions, e.floors);
    const text = sampleText('zh', 'Mutually exclusive with the newly enabled "Weekend satellite venue (sample)"; the two cannot run together, so this must stop', names);
    expect(text).toEqual({ text: '与新启用的“周末卫星会场（示例）”互斥，二者不能同时运行，因此必须停止', translated: true });
    expect(sampleText('es', 'Evaluation date is 2027-01-09: eligibility, age and deadlines are all computed for this day.').text).toContain('2027-01-09');
  });

  it('every sentence of the default, floor, trade-off and infeasible views is translated except the verifier details and the alternative note', () => {
    for (const e of entries) {
      const names = sampleNames('zh', e.id, e.scenario.interventions, e.floors);
      const d = defaultWhatIfInput(e.scenario);
      const ids = e.floors.map((f) => f.id);
      for (const input of [d, { ...d, fairnessFloorIds: ids }, { ...d, mode: 'tradeoff' as const, lossCap: 3, minGain: 1 }, { ...d, minGain: 99, fairnessFloorIds: ids, minRatioOverrides: { [ids[0]]: 1 } }]) {
        const view = runWhatIf(e.scenario, input, e.floors);
        const missed: string[] = [];
        const walk = (x: unknown, path: string) => {
          if (typeof x === 'string') {
            if (/^(view\.(scenario_title|evaluation_date|status|mode|opportunities\.\d+\.title|effective\..*|.*\.(id|floor_id|kind|name))|.*verification\.checks\.\d+\.detail|.*alternative\.note|.*uncovered\.reasons\.\d+\.cause)$/.test(path)) return;
            if (/[a-z]{2}/.test(x) && !sampleText('zh', x, names).translated) missed.push(`${path}: ${x}`);
          } else if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${path}.${i}`));
          else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, `${path}.${k}`);
        };
        walk(view, 'view');
        expect(missed, `${e.id} ${JSON.stringify(input)}`).toEqual([]);
      }
    }
  });
});

describe('/organizer (sample scenarios) in zh and es', () => {
  for (const locale of LOCALES) {
    for (const step of [1, 2, 3] as const) {
      it(`${locale}: step ${step} has no English UI text; sample / simulated and reachable ≠ admitted stay visible`, () => {
        const html = render(locale, createElement(WhatIf, { entries }), step);
        expectNoEnglish(locale, html, `step ${step}`);
        const view = runWhatIf(entries[0].scenario, defaultWhatIfInput(entries[0].scenario), entries[0].floors);
        const allowed = allowedEnglish(view, entries[0]);
        for (const s of englishSpans(html)) expect(allowed.has(s), `${locale} step ${step}: ${s}`).toBe(true);
        const text = visibleText(html);
        if (locale === 'zh') {
          expect(text).toContain('示例');
          expect(text).toContain('模拟结果，不代表真实影响');
          expect(text).toContain('可达不等于录取');
        } else {
          expect(text).toContain('Muestra');
          expect(text).toContain('Resultados simulados. No representan un impacto real.');
          expect(text).toContain('Accesible no significa admitido');
        }
        expect(html).toContain(`lang="${locale}"`);
      });
    }

    it(`${locale}: results and comparison for every scenario and variant (floors, trade-off, not achievable) have no English UI text`, () => {
      for (const e of entries) {
        const d = defaultWhatIfInput(e.scenario);
        const ids = e.floors.map((f) => f.id);
        for (const input of [d, { ...d, fairnessFloorIds: ids }, { ...d, mode: 'tradeoff' as const, lossCap: 3, minGain: 1 }, { ...d, minGain: 99, fairnessFloorIds: ids, minRatioOverrides: { [ids[0]]: 1 } }]) {
          const view = runWhatIf(e.scenario, input, e.floors);
          for (const step of [2, 3] as const) {
            const html = render(locale, createElement(SampleResultsView, { entry: e, view, step }));
            expectNoEnglish(locale, html, `${e.id} ${input.mode ?? 'protect'} step ${step}`);
            const allowed = allowedEnglish(view, e);
            for (const s of englishSpans(html)) expect(allowed.has(s), `${e.id} step ${step}: ${s}`).toBe(true);
            if (step === 2) expect(visibleText(html)).toContain(locale === 'zh' ? '模拟结果' : 'Resultados simulados');
          }
        }
      }
    });
  }

  it('English results keep the original sentences (no lang="en" wrappers)', () => {
    const e = entries[0];
    const view = runWhatIf(e.scenario, defaultWhatIfInput(e.scenario), e.floors);
    const html = render('en', createElement(SampleResultsView, { entry: e, view, step: 3 }));
    expect(html).not.toContain('<span lang="en"');
    for (const a of view.assumptions) {
      const sample = sampleCopyKey(a);
      expect(decode(html)).toContain(sample ? dictionaries.en[sample] : a);
    }
  });

  it('shows sample opportunities as samples, not as developer placeholders (every language)', () => {
    for (const e of entries) {
      const view = runWhatIf(e.scenario, defaultWhatIfInput(e.scenario), e.floors);
      for (const locale of ['en', 'zh', 'es'] as const) {
        const text = decode(render(locale, createElement(SampleResultsView, { entry: e, view, step: 3 })));
        expect(text).not.toMatch(/Placeholder|placeholder|to be replaced|占位|marcador/);
      }
    }
    expect(sampleCopyKey('Opportunities are placeholders for now, to be replaced with real opportunities verified by a person (official link + verification date).'))
      .toBe('organizer.ui.assume.sample_opportunities');
    expect(sampleCopyKey('Some other sentence.')).toBeNull();
    // A scenario with both sample and real opportunities (lib/joint/whatif.ts): the mixed sentence, with its counts.
    const t = (locale: Locale) => (key: MessageKey, values: Record<string, string | number> = {}) =>
      dictionaries[locale][key].replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
    const one = 'One opportunity is a placeholder; the other is a real listing, used here with sample students and a simulated support provider. Its real organizer is not involved and offers none of these support measures.';
    const many = '2 opportunities are placeholders; the other 3 are real listings, used here with sample students and a simulated support provider. Their real organizers are not involved and offer none of these support measures.';
    expect(sampleCopyText(one, 'en', t('en'))).toBe('One opportunity is a sample written for this demo, not a real listing; the other is a real listing, used here with sample students and a simulated support provider. Its real organizer is not involved and offers none of these support measures.');
    expect(sampleCopyText(many, 'en', t('en'))).toMatch(/^2 opportunities are samples .*; the other 3 are real listings/);
    expect(sampleCopyText(many, 'zh', t('zh'))).toContain('其中 2 个机会是为本演示编写的示例');
    expect(sampleCopyText(many, 'zh', t('zh'))).not.toMatch(/placeholder|占位/);
    expect(sampleCopyText('Some other sentence.', 'en', t('en'))).toBeNull();
  });
});

describe('/organizer/barriers (sample scenarios) in zh and es', () => {
  for (const locale of LOCALES) {
    it(`${locale}: every scenario's tables, headings, notes and selector are translated`, async () => {
      for (const e of SCENARIOS) {
        const tree = await BarrierSummaryPage({ searchParams: Promise.resolve({ scenario: e.id }) });
        const html = render(locale, tree as ReactElement);
        expectNoEnglish(locale, html, `barriers ${e.id}`);
        expect(englishSpans(html), e.id).toEqual([]);
        const text = visibleText(html);
        expect(text).toContain(locale === 'zh' ? '障碍汇总（示例）' : 'Resumen de barreras (Muestra)');
        expect(text).toContain(locale === 'zh' ? '可达不等于录取' : 'Accesible no significa admitido');
        // 计数原样（数字不经翻译）。
        const s = summarizeBarriers(e.scenario);
        expect(text).toContain(String(s.pair_count));
      }
    });
  }
});

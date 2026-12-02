/**
 * The imported-list barrier summary (./barrier-tables) in zh / es: the lib/joint row labels, reasons and notes are shown
 * with the same organizer.lib.* translations as the sample barrier page; English output is unchanged.
 * The real useTranslation is English during server rendering, so it is replaced with the test's chosen language.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { summarizeImportedBarriers } from '@/lib/joint/barrier-report-imported';
import { NOT_REMOVABLE_REASON_TEXT } from '@/lib/joint/barrier-report';
import { resetSettings, resolveSettings } from './settings';
import { EVAL_DATE, fullSettings, recordOf } from './test-lines';

const state = vi.hoisted(() => ({ locale: 'en' as Locale }));
vi.mock('@/components/rpg/translation', async () => {
  const { translate: tr, translateLabel } = await import('@/messages/catalog');
  return {
    useTranslation: () => ({
      locale: state.locale,
      t: (key: MessageKey, values?: Record<string, string | number>) => tr(state.locale, key, values),
      label: (text: string) => translateLabel(state.locale, text),
    }),
  };
});

const { ImportedBarrierReport } = await import('./barrier-tables');

afterEach(() => {
  resetSettings();
  state.locale = 'en';
});

function render(locale: Locale): string {
  const record = recordOf(30);
  const r = resolveSettings(fullSettings(), record.rows, EVAL_DATE, []);
  if (r.scenario === null) throw new Error('settings did not resolve');
  const summary = summarizeImportedBarriers(r.scenario);
  state.locale = locale;
  return renderToStaticMarkup(createElement(ImportedBarrierReport, { summary, evaluationDate: EVAL_DATE }));
}
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Every organizer.lib.b.* label that is a row or column name (short labels; the notes are checked separately). */
const LABEL_KEYS = (Object.keys(dictionaries.en) as MessageKey[]).filter((k) =>
  /^organizer\.lib\.b\.(row|row_x|reason|elig|detail|format|team|materials|missing)\./.test(k),
);

describe('imported barrier summary labels', () => {
  it('English is unchanged: the lib labels appear as written and none is wrapped in lang="en"', () => {
    const html = decode(render('en'));
    for (const text of Object.values(NOT_REMOVABLE_REASON_TEXT)) expect(html).toContain(text);
    expect(html).not.toContain('<span lang="en">');
  });

  for (const locale of ['zh', 'es'] as const) {
    it(`${locale}: row labels, reasons and notes use the organizer.lib.b translations`, () => {
      const html = decode(render(locale));
      let shown = 0;
      for (const key of LABEL_KEYS) {
        const english = dictionaries.en[key];
        if (!html.includes(translate(locale, key))) continue;
        shown++;
        // The English label is not left next to its translation.
        expect(html.replace(/<[^>]*>/g, '\n').split('\n').map((s) => s.trim()), key).not.toContain(english);
      }
      expect(shown).toBeGreaterThan(30);
      for (const reason of Object.keys(NOT_REMOVABLE_REASON_TEXT)) {
        expect(html).toContain(translate(locale, `organizer.lib.b.reason.${reason}` as MessageKey));
      }
      for (const key of ['eligibility_note', 'upper_bound_note', 'missing_note', 'detail_note', 'team_note', 'materials_note'] as const) {
        expect(html, key).toContain(translate(locale, `organizer.lib.b.${key}` as MessageKey));
      }
    });
  }
});

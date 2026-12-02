import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale } from '@/messages/catalog';
import { IMPORT_MESSAGES } from './messages.en';
import { IMPORT_MESSAGE_META } from './messages.meta';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
/** Templates with no words (only digits, placeholders and punctuation) are the same in every language. */
const LANGUAGE_NEUTRAL = new Set(['import.band.zero', 'import.band.range', 'import.band.usd_exact', 'import.band.usd_range', 'import.whatif.uncovered_cause', 'import.program.travel.no']);

describe('Organizer import translation contract', () => {
  for (const locale of ['en', 'zh', 'es'] as const satisfies readonly Locale[]) {
    it(`${locale}: covers every import template (C1 + C2) without changing parameters`, () => {
      expect(Object.keys(IMPORT_MESSAGES)).toHaveLength(450);
      for (const [key, source] of Object.entries(IMPORT_MESSAGES)) {
        const code = key as keyof typeof IMPORT_MESSAGES;
        expect(placeholders(dictionaries[locale][code]), code).toEqual(placeholders(source));
        if (locale === 'en') expect(dictionaries.en[code]).toBe(source);
        else if (!LANGUAGE_NEUTRAL.has(code)) expect(dictionaries[locale][code], code).not.toBe(source);
        const sample = IMPORT_MESSAGE_META[code].sample;
        const rendered = translate(locale, code, sample);
        for (const name of placeholders(source)) expect(rendered, `${code}: ${name}`).toContain(String(sample[name]));
      }
    });
    it(`${locale}: keeps uploaded values literal and interpolates once`, () => {
      const value = '<script>{allowed}</script> $& 学校';
      const text = translate(locale, 'import.row.age_band_invalid', { value, allowed: '13_15, 16_17' });
      expect(text).toContain(value);
      expect(text).toContain('13_15, 16_17');
      expect(translate(locale, 'import.header_ref', { header: '学校 {letter}', letter: 'B' })).toContain('学校 {letter}');
    });
  }
});

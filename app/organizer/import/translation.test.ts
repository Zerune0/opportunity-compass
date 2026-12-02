import { describe, expect, it } from 'vitest';
import { dictionaries, translate, type Locale, type MessageKey } from '@/messages/catalog';
import { IMPORT_MESSAGES, type ImportMessageKey } from './messages.en';
import { IMPORT_MESSAGE_META } from './messages.meta';
import { formatImportMessage, formatImportMessageIn, isImportKeyTranslated } from './text';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
const LOCALES = ['en', 'zh', 'es'] as const satisfies readonly Locale[];
const ALL_KEYS = Object.keys(IMPORT_MESSAGES) as ImportMessageKey[];
/** Keys whose dictionary English still equals the source here: these use the dictionaries. */
const TRANSLATED = ALL_KEYS.filter(isImportKeyTranslated) as (ImportMessageKey & MessageKey)[];
/** Keys that are new, or whose English changed after it was translated: these show the English source. */
const PENDING = ALL_KEYS.filter(key => !isImportKeyTranslated(key));
/** Templates with no words (only digits, placeholders and punctuation, or a word that is the same in Spanish) are the same in every language. */
const LANGUAGE_NEUTRAL = new Set(['import.band.zero', 'import.band.range', 'import.band.usd_exact', 'import.band.usd_range', 'import.whatif.uncovered_cause', 'import.program.travel.no']);

describe('Organizer import translation contract', () => {
  it('every C1 + C2 + banding key is in the dictionaries with its current English; only the blind-spot report (C3) keys still fall back to English', () => {
    const blindSpots = ALL_KEYS.filter(key => key.startsWith('import.blindspots.'));
    expect(ALL_KEYS.length - blindSpots.length).toBe(450);
    expect(PENDING).toEqual(blindSpots);
    expect(TRANSLATED).toHaveLength(450);
  });

  for (const locale of LOCALES) {
    it(`${locale}: every translated template keeps its parameters`, () => {
      for (const code of TRANSLATED) {
        const source = IMPORT_MESSAGES[code];
        expect(placeholders(dictionaries[locale][code]), code).toEqual(placeholders(source));
        if (locale === 'en') expect(dictionaries.en[code]).toBe(source);
        else if (!LANGUAGE_NEUTRAL.has(code)) expect(dictionaries[locale][code], code).not.toBe(source);
        const sample = IMPORT_MESSAGE_META[code].sample;
        const rendered = formatImportMessageIn(locale, code, sample);
        expect(rendered, code).toBe(translate(locale, code, sample));
        for (const name of placeholders(source)) expect(rendered, `${code}: ${name}`).toContain(String(sample[name]));
      }
    });

    it(`${locale}: a key that is not translated yet, or whose English changed, shows the English source`, () => {
      for (const code of PENDING) {
        const sample = IMPORT_MESSAGE_META[code].sample;
        const rendered = formatImportMessageIn(locale, code, sample);
        expect(rendered, code).toBe(formatImportMessage(code, sample));
        for (const name of placeholders(IMPORT_MESSAGES[code])) expect(rendered, `${code}: ${name}`).toContain(String(sample[name]));
      }
    });

    it(`${locale}: keeps uploaded values literal and interpolates once`, () => {
      const value = '<script>{allowed}</script> $& 学校';
      const text = formatImportMessageIn(locale, 'import.row.age_band_invalid', { value, allowed: '13_15, 16_17' });
      expect(text).toContain(value);
      expect(text).toContain('13_15, 16_17');
      expect(formatImportMessageIn(locale, 'import.header_ref', { header: '学校 {letter}', letter: 'B' })).toContain('学校 {letter}');
    });
  }

  it('a stale translation is never shown: a reworded key falls back to English in every language', () => {
    // For these keys the dictionary still holds an earlier wording; the source here was reworded afterwards.
    const reworded = PENDING.filter(key => Object.prototype.hasOwnProperty.call(dictionaries.en, key));
    for (const code of reworded) {
      expect(dictionaries.en[code as MessageKey], code).not.toBe(IMPORT_MESSAGES[code]);
      const sample = IMPORT_MESSAGE_META[code].sample;
      for (const locale of LOCALES) expect(formatImportMessageIn(locale, code, sample), code).toBe(formatImportMessage(code, sample));
    }
  });

  it('English is always the source text, translated or not', () => {
    for (const code of ALL_KEYS) {
      const sample = IMPORT_MESSAGE_META[code].sample;
      const expected = IMPORT_MESSAGES[code].replace(/\{(\w+)\}/g, (token, name: string) =>
        Object.prototype.hasOwnProperty.call(sample, name) ? String(sample[name]) : token,
      );
      expect(formatImportMessage(code, sample), code).toBe(expected);
    }
  });
});

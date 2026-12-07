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

/**
 * C6 (/organizer/cloud and its entry link on the import page): the keys that are new and not in messages/ yet, in catalog
 * order. Exactly these show the English source in every language; every other key still uses the dictionaries.
 */
const CLOUD_PENDING = [
  'import.cloud.meta_title',
  'import.cloud.meta_description',
  'import.cloud.back_link',
  'import.cloud.heading',
  'import.cloud.checking',
  'import.cloud.not_configured',
  'import.cloud.import_link',
  'import.cloud.signed_out',
  'import.cloud.sign_in_link',
  'import.cloud.not_organizer',
  'import.cloud.leftover.heading',
  'import.cloud.leftover.intro',
  'import.cloud.account_error',
  'import.cloud.retry',
  'import.cloud.intro',
  'import.cloud.cancel',
  'import.cloud.save.heading',
  'import.cloud.save.no_list',
  'import.cloud.save.too_small',
  'import.cloud.save.cannot_build',
  'import.cloud.save.what_heading',
  'import.cloud.save.what.students',
  'import.cloud.save.what.opportunities',
  'import.cloud.save.what.pairs',
  'import.cloud.save.what.date',
  'import.cloud.save.what.counts',
  'import.cloud.save.what.stays',
  'import.cloud.save.title_label',
  'import.cloud.save.title_hint',
  'import.cloud.save.team_label',
  'import.cloud.save.team_none',
  'import.cloud.save.button',
  'import.cloud.save.done',
  'import.cloud.save.error.limit_reached',
  'import.cloud.save.error.not_member',
  'import.cloud.title.empty',
  'import.cloud.title.too_long',
  'import.cloud.title.bad_characters',
  'import.cloud.title.check',
  'import.cloud.team_name.too_short',
  'import.cloud.team_name.too_long',
  'import.cloud.team_name.bad_characters',
  'import.cloud.team_name.check',
  'import.cloud.list.heading',
  'import.cloud.list.loading',
  'import.cloud.list.empty',
  'import.cloud.list.saved_on',
  'import.cloud.list.mine',
  'import.cloud.list.mine_shared',
  'import.cloud.list.team',
  'import.cloud.list.shared_unknown',
  'import.cloud.list.open',
  'import.cloud.list.share_label',
  'import.cloud.list.share',
  'import.cloud.list.unshare',
  'import.cloud.list.no_teams',
  'import.cloud.list.delete',
  'import.cloud.list.delete_confirm',
  'import.cloud.list.delete_yes',
  'import.cloud.list.deleted',
  'import.cloud.list.shared',
  'import.cloud.list.unshared',
  'import.cloud.open.heading',
  'import.cloud.open.note',
  'import.cloud.open.loading',
  'import.cloud.open.cannot_display',
  'import.cloud.open.close',
  'import.cloud.teams.heading',
  'import.cloud.teams.loading',
  'import.cloud.teams.none',
  'import.cloud.teams.create_label',
  'import.cloud.teams.name_warning',
  'import.cloud.teams.create',
  'import.cloud.teams.created',
  'import.cloud.teams.join_label',
  'import.cloud.teams.join_hint',
  'import.cloud.teams.join',
  'import.cloud.teams.joined',
  'import.cloud.teams.role_owner',
  'import.cloud.teams.role_member',
  'import.cloud.teams.member_count',
  'import.cloud.teams.member',
  'import.cloud.teams.member_owner',
  'import.cloud.teams.member_you',
  'import.cloud.teams.member_owner_you',
  'import.cloud.teams.show_code',
  'import.cloud.teams.hide_code',
  'import.cloud.teams.code',
  'import.cloud.teams.code_hint',
  'import.cloud.teams.reset_code',
  'import.cloud.teams.code_reset',
  'import.cloud.teams.remove_note',
  'import.cloud.teams.remove',
  'import.cloud.teams.remove_label',
  'import.cloud.teams.remove_confirm',
  'import.cloud.teams.remove_yes',
  'import.cloud.teams.removed',
  'import.cloud.teams.leave',
  'import.cloud.teams.leave_confirm',
  'import.cloud.teams.leave_yes',
  'import.cloud.teams.left',
  'import.cloud.teams.delete',
  'import.cloud.teams.delete_confirm',
  'import.cloud.teams.delete_yes',
  'import.cloud.teams.deleted',
  'import.cloud.teams.list_changed',
  'import.cloud.teams.error.limit_reached',
  'import.cloud.teams.error.join_not_found',
  'import.cloud.teams.error.member_gone',
  'import.cloud.outcomes.heading',
  'import.cloud.outcomes.label',
  'import.cloud.outcomes.disclaimer',
  'import.cloud.outcomes.loading',
  'import.cloud.outcomes.none',
  'import.cloud.outcomes.month_label',
  'import.cloud.outcomes.show',
  'import.cloud.outcomes.month_loading',
  'import.cloud.outcomes.records',
  'import.cloud.outcomes.all_hidden',
  'import.cloud.outcomes.caption',
  'import.cloud.outcomes.col_stage',
  'import.cloud.outcomes.col_self',
  'import.cloud.outcomes.col_simulated',
  'import.cloud.outcomes.stage.discovered_new',
  'import.cloud.outcomes.stage.understood_eligibility',
  'import.cloud.outcomes.stage.prepared_materials',
  'import.cloud.outcomes.stage.applied',
  'import.cloud.outcomes.stage.participated',
  'import.cloud.outcomes.hidden',
  'import.cloud.outcomes.cap_note',
  'import.cloud.error.not_signed_in',
  'import.cloud.error.no_account',
  'import.cloud.error.not_organizer',
  'import.cloud.error.invalid_input',
  'import.cloud.error.not_summary',
  'import.cloud.error.list_too_small',
  'import.cloud.error.limit_reached',
  'import.cloud.error.not_found',
  'import.cloud.error.not_member',
  'import.cloud.error.not_owner',
  'import.cloud.error.team_full',
  'import.cloud.error.already_member',
  'import.cloud.error.owner_cannot_leave',
  'import.cloud.error.bad_period',
  'import.cloud.error.period_not_closed',
  'import.cloud.error.error',
  'import.cloud.error.bad_response',
  'import.cloud.error.bad_response_write',
  'import.cloud.entry.link',
] as const;

/**
 * C6 privacy fixes (2026-12-07): cloud keys that were added already translated in all three dictionaries
 * (the private title, the automatic label, the note on banded and frozen monthly results, and the join-code reset on leaving).
 */
const CLOUD_TRANSLATED = [
  'import.cloud.save.title_private',
  'import.cloud.list.auto_title',
  'import.cloud.open.heading_auto',
  'import.cloud.outcomes.band_note',
  'import.cloud.teams.leave_note',
] as const;

describe('Organizer import translation contract', () => {
  it('every key (C1 + C2 + banding + C3 blind spots) is in the dictionaries with its current English; only the new C6 cloud keys fall back to English', () => {
    expect(ALL_KEYS).toHaveLength(558 + 149 + 5);
    expect(CLOUD_PENDING).toHaveLength(149);
    expect(PENDING).toEqual([...CLOUD_PENDING]);
    const cloud = new Set<string>([...CLOUD_PENDING, ...CLOUD_TRANSLATED]);
    expect(ALL_KEYS.filter(key => key.startsWith('import.cloud.'))).toEqual(ALL_KEYS.filter(key => cloud.has(key)));
    expect(TRANSLATED).toEqual(ALL_KEYS.filter(key => !key.startsWith('import.cloud.') || (CLOUD_TRANSLATED as readonly string[]).includes(key)));
    expect(TRANSLATED).toHaveLength(558 + 5);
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

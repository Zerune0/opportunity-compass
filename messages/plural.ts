import type { Locale, MessageKey } from "./catalog";

const rules = new Map<Locale, Intl.PluralRules>();

/** One Intl.PluralRules per language (creating one is not free, and plural keys are picked on every render). */
export function pluralRules(locale: Locale): Intl.PluralRules {
  let found = rules.get(locale);
  if (!found) rules.set(locale, (found = new Intl.PluralRules(locale)));
  return found;
}

/**
 * `<base>.one` when n is singular in this language (Intl.PluralRules "one": 1 in English and Spanish, never in
 * Chinese), otherwise `<base>.other`. Both keys must exist in en/zh/es; app/display-fixes.test.ts checks the bases
 * used so far.
 */
export function pluralKey(locale: Locale, base: string, n: number): MessageKey {
  return `${base}.${pluralRules(locale).select(n) === "one" ? "one" : "other"}` as MessageKey;
}

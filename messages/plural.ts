import type { Locale, MessageKey } from "./catalog";

/**
 * `<base>.one` when n is singular in this language (Intl.PluralRules "one": 1 in English and Spanish, never in
 * Chinese), otherwise `<base>.other`. Both keys must exist in en/zh/es (tested in messages/plural.test.ts).
 */
export function pluralKey(locale: Locale, base: string, n: number): MessageKey {
  return `${base}.${new Intl.PluralRules(locale).select(n) === "one" ? "one" : "other"}` as MessageKey;
}

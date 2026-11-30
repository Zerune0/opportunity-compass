import en from "./en.json";
import zh from "./zh.json";
import es from "./es.json";

export type Locale = "en" | "zh" | "es";
export type MessageKey = keyof typeof en;
export type MessageValues = Record<string, string | number>;
export const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, zh, es };
/** Same `oc:v1:` prefix as lib/store.ts, so "Delete everything" clears it (see PREFERENCE_STORAGE_KEYS). Not in backups or sync. */
export const languageKey = "oc:v1:language";

export function asLocale(value: string | null | undefined): Locale | null {
  const language = value?.toLowerCase().split(/[-_]/)[0];
  return language === "en" || language === "zh" || language === "es" ? language : null;
}

export function resolveLocale(saved: string | null, languages: readonly string[]): Locale {
  if (saved === "en" || saved === "zh" || saved === "es") return saved;
  for (const language of languages) {
    const supported = asLocale(language);
    if (supported) return supported;
  }
  return "en";
}

/** Interpolate once: user values are never interpreted as message keys or templates. */
export function translate(locale: Locale, key: MessageKey, values: MessageValues = {}): string {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (token, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token);
}

/** Only for trusted UI labels; never pass official excerpts, user input, or opportunity content. */
export function translateLabel(locale: Locale, label: string): string {
  return Object.prototype.hasOwnProperty.call(en, label) ? translate(locale, label as MessageKey) : label;
}

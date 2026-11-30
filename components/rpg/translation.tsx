"use client";

import { useSyncExternalStore } from "react";
import { asLocale, languageKey, translate, translateLabel, type Locale, type MessageKey, type MessageValues } from "@/messages/catalog";

const listeners = new Set<() => void>();
let chosen: Locale | undefined;

function snapshot(): Locale {
  if (typeof window === "undefined") return "en";
  if (chosen) return chosen;
  let saved: string | null = null;
  try { saved = window.localStorage.getItem(languageKey); } catch { /* Private mode: stay in English. */ }
  // English unless the student picked a language: most pages are not translated yet (B1 is partial), so following the
  // browser language would greet Chinese or Spanish browsers with a half-translated site.
  return asLocale(saved) ?? "en";
}

function notify() { listeners.forEach((listener) => listener()); }
function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== languageKey) return;
  chosen = undefined;
  notify();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}
function serverSnapshot(): Locale { return "en"; }

export function chooseLanguage(locale: Locale) {
  chosen = locale;
  try { window.localStorage.setItem(languageKey, locale); } catch { /* Keep the in-memory choice. */ }
  notify();
}

/** No provider/key changes: switching language preserves mounted editors and unsaved inputs. */
export function useTranslation() {
  const locale = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  return {
    locale,
    t: (key: MessageKey, values?: MessageValues) => translate(locale, key, values),
    label: (text: string) => translateLabel(locale, text),
  };
}

/** Also usable as a small client leaf from server-rendered components. */
export function T({ id, values }: { id: MessageKey; values?: MessageValues }) {
  const { t, locale } = useTranslation();
  return <span lang={locale}>{t(id, values)}</span>;
}

export function LanguagePicker() {
  const { t, locale } = useTranslation();
  return <label className="language-picker" lang={locale}>
    <span>{t("Language")}</span>
    <select value={locale} onChange={(event) => chooseLanguage(event.target.value as Locale)}>
      <option value="en" lang="en">English</option>
      <option value="zh" lang="zh">中文</option>
      <option value="es" lang="es">Español</option>
    </select>
  </label>;
}

"use client";

import { useSyncExternalStore } from "react";
import { languageKey, resolveLocale, translate, translateLabel, type Locale, type MessageKey, type MessageValues } from "@/messages/catalog";

const listeners = new Set<() => void>();
let chosen: Locale | undefined;

function snapshot(): Locale {
  if (typeof window === "undefined") return "en";
  if (chosen) return chosen;
  let saved: string | null = null;
  try { saved = window.localStorage.getItem(languageKey); } catch { /* Private mode: use browser language. */ }
  return resolveLocale(saved, navigator.languages?.length ? navigator.languages : [navigator.language]);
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

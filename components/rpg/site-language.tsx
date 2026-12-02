"use client";

import { useEffect, type ReactNode } from "react";
import type { Locale, MessageKey, MessageValues } from "@/messages/catalog";
import { useTranslation } from "./translation";

/** The value for `<html lang>`: Chinese is Simplified Chinese throughout the site. */
export function documentLanguage(locale: Locale): string {
  return locale === "zh" ? "zh-Hans" : locale;
}

/**
 * Keeps `<html lang>` on the language the student chose. The server render is English (lang="en"); after hydration
 * the chosen language applies to the whole document. Catalog text that stays in English (opportunity titles, official
 * excerpts) carries its own lang="en".
 */
export function DocumentLanguage() {
  const { locale } = useTranslation();
  useEffect(() => {
    document.documentElement.lang = documentLanguage(locale);
  }, [locale]);
  return null;
}

/**
 * The tab title in the chosen language. The page metadata stays English (it is what the server sends and what link
 * previews show); this replaces it after loading, and again whenever the language changes.
 */
export function DocumentTitle({ id, values }: { id: MessageKey; values?: MessageValues }) {
  const { t } = useTranslation();
  const title = t(id, values);
  useEffect(() => {
    document.title = title;
    // Metadata from a client-side navigation can land after this effect; set it once more on the next frame.
    const frame = window.requestAnimationFrame(() => { document.title = title; });
    return () => window.cancelAnimationFrame(frame);
  }, [title]);
  return null;
}

/** The site's main navigation landmark, named in the chosen language. */
export function MainNavigation({ className, children }: { className?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return <nav className={className} aria-label={t("site.nav.main")}>{children}</nav>;
}

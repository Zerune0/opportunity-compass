"use client";

import { useEffect, type ReactNode } from "react";
import type { Locale, MessageKey, MessageValues } from "@/messages/catalog";
import { useTranslation } from "./translation";
import { MAIN_CONTENT_ID } from "./main-content";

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


/**
 * "Skip to main content" (WCAG 2.4.1): the first focusable element on every page, off screen until it has focus. It
 * jumps past the header and navigation to `<main id="main-content" tabIndex={-1}>`. The server render is English;
 * after hydration it follows the chosen language like the rest of the shell.
 */
export function SkipLink() {
  const { t, locale } = useTranslation();
  return <a className="skip-link print:hidden" href={`#${MAIN_CONTENT_ID}`} lang={locale}>{t("site.skipToContent")}</a>;
}

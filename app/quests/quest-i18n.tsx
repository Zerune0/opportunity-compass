"use client";
import { useTranslation } from "@/components/rpg/translation";
import type { ReactNode } from "react";
import { translateEngineText } from "@/messages/engine";

/**
 * Translation for the Quest pages. `dataLang` marks catalog data (titles, organizers, summaries, requirement labels,
 * official excerpts, notes) as English inside translated UI; it is undefined in English, where the page is English anyway.
 */
export function useQuestT() {
    const { t, locale } = useTranslation();
    return { t, locale, dataLang: locale === "en" ? undefined : "en" };
}

/**
 * An engine-written sentence (eligibility, reachability, gap and match explanations). Known fixed sentences go
 * through the shared adapters in messages/engine.ts (quoted catalog text inside them stays English and is marked so);
 * anything else stays exactly as written and is marked English.
 */
export function EngineText({ text }: { text: string }) {
    const { locale } = useTranslation();
    if (locale === "en") return <>{text}</>;
    const shown = translateEngineText(locale, text);
    if (shown === text) return <span lang="en">{text}</span>;
    // Quoted requirement labels, titles and official text are inserted unchanged by the adapters: mark them English.
    return <>{shown.split(/("[^"]*")/).map((part, index) =>
        index % 2 === 1 && text.includes(part) ? <span key={index} lang="en">{part}</span> : part)}</>;
}

/** Catalog data shown inline in translated UI: marked English outside English, unchanged markup in English. */
export function Data({ children }: { children: ReactNode }) {
    const { locale } = useTranslation();
    return locale === "en" ? <>{children}</> : <span lang="en">{children}</span>;
}

/**
 * Block-level catalog data (an official excerpt via SourceText). Its own fixed labels use `T`, which carries the
 * page language, so only the quoted data is marked English.
 */
export function DataBlock({ children }: { children: ReactNode }) {
    const { locale } = useTranslation();
    return locale === "en" ? <>{children}</> : <div lang="en">{children}</div>;
}

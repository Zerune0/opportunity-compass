"use client";
import { useTranslation } from "@/components/rpg/translation";
import type { ReactNode } from "react";
import { readableEngineText, translateEngineText } from "@/messages/engine";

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
    // Machine values (computer_science, high_school_student) are shown as words; quoted text stays as written.
    const english = readableEngineText(text);
    if (locale === "en") return <>{english}</>;
    const shown = translateEngineText(locale, text);
    if (shown === english) return <span lang="en">{english}</span>;
    // Quoted requirement labels, titles and official text are inserted unchanged by the adapters: mark them English.
    // Chinese sentences quote them with “ ”, so the quote marks themselves stay in the page language.
    return <>{shown.split(/("[^"]*"|“[^”]*”)/).map((part, index) => {
        if (index % 2 === 0) return part;
        const inner = part.slice(1, -1);
        return inner && text.includes(inner)
            ? <span key={index}>{part[0]}<span lang="en">{inner}</span>{part[part.length - 1]}</span>
            : part;
    })}</>;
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

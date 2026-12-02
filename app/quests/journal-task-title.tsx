"use client";
import { useQuestT } from "./quest-i18n";

/** Stored after a suggested (not required) preparation item's title. Always English: it is Journal data. */
export const SUGGESTED_TASK_MARKER = " (suggested)";

/** Splits a stored task title into the catalog title and whether it carries the stored suggested marker. */
export function splitTaskTitle(title: string): { title: string; suggested: boolean } {
    return title.endsWith(SUGGESTED_TASK_MARKER)
        ? { title: title.slice(0, -SUGGESTED_TASK_MARKER.length), suggested: true }
        : { title, suggested: false };
}

/**
 * A Quest Journal task title as shown: the catalog title as written (marked English outside English) and the
 * "(suggested)" marker in the current language. English output is exactly the stored title.
 */
export function JournalTaskTitle({ title }: { title: string }) {
    const { t, locale } = useQuestT();
    if (locale === "en") return <>{title}</>;
    const parts = splitTaskTitle(title);
    return <><span lang="en">{parts.title}</span>{parts.suggested && t("quests.journal.suggested")}</>;
}

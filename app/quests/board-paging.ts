/**
 * Quest Board paging: the board shows the first PAGE_SIZE results (after filters, search and sort), then a
 * "Show N more" button reveals the next ones. How many are shown is kept in the URL (?show=20), next to the filters,
 * so the browser's Back button returns to the same place. Pure functions only; the page wires them up.
 */
import { englishT, type Translate } from "./quest-labels";

export const PAGE_SIZE = 10;
export const SHOW_PARAM = "show";

/** How many results the URL asks to show. Missing, malformed or small values mean the first page. */
export function readShowCount(search: string): number {
    const raw = new URLSearchParams(search).get(SHOW_PARAM);
    if (raw === null || !/^\d{1,4}$/.test(raw)) return PAGE_SIZE;
    return Math.max(PAGE_SIZE, Number(raw));
}

/** Writes the shown count into a query string, keeping every other parameter. The first page has no parameter. */
export function writeShowCount(search: string, show: number): string {
    const params = new URLSearchParams(search);
    params.delete(SHOW_PARAM);
    if (Number.isInteger(show) && show > PAGE_SIZE) params.set(SHOW_PARAM, String(show));
    return params.toString();
}

/** Removes the shown count (used whenever filters, search or sort change, so the board starts again at the first page). */
export function resetShowCount(search: string): string {
    return writeShowCount(search, PAGE_SIZE);
}

export type BoardPage = {
    /** How many results are on screen now. */
    shown: number;
    /** Total results after filters. */
    total: number;
    /** Results not on screen yet. */
    left: number;
    /** How many the next "Show more" click adds (0 when everything is shown). */
    next: number;
};

export function boardPage(total: number, requested: number): BoardPage {
    const safeTotal = Math.max(0, Math.floor(total));
    const shown = Math.min(safeTotal, Math.max(PAGE_SIZE, Math.floor(requested) || PAGE_SIZE));
    const left = safeTotal - shown;
    return { shown, total: safeTotal, left, next: Math.min(PAGE_SIZE, left) };
}

/** The count to ask for after one "Show more" click. */
export function nextShowCount(page: BoardPage): number {
    return page.shown + page.next;
}

/** "Showing 10 of 41 opportunities." / "41 opportunities." / "1 opportunity." */
export function countLine(page: BoardPage, t: Translate = englishT): string {
    return page.shown < page.total ? t("quests.paging.showing", { shown: page.shown, total: page.total })
        : t(page.total === 1 ? "quests.paging.total.one" : "quests.paging.total.other", { total: page.total });
}

/** "Show 10 more (31 left)"; null when everything is already shown. */
export function moreLabel(page: BoardPage, t: Translate = englishT): string | null {
    return page.next > 0 ? t("quests.paging.more", { next: page.next, left: page.left }) : null;
}

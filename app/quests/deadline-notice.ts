import { daysBetween, parseISODate } from "../../lib/eligibility/dates";
import { englishT, type Translate } from "./quest-labels";

/** "Closing soon" label window in calendar days (today counts as day 0). The Quest Board's 30-day filter is a separate,
 * wider "Deadline within 30 days" window and is named that way so the two are not confused. */
export const CLOSING_SOON_DAYS = 14;

/** Calendar days only; no clock reads or assumptions about the official closing time. */
export function deadlineNotice(deadline: string | null, today: string, t: Translate = englishT): string | null {
    const end = parseISODate(deadline);
    const start = parseISODate(today);
    if (!end || !start) return null;
    const days = daysBetween(start, end);
    if (days < 0 || days > CLOSING_SOON_DAYS) return null;
    return days === 0 ? t("quests.closing.today") : t(days === 1 ? "quests.closing.one" : "quests.closing.other", { days });
}

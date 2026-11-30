import { daysBetween, parseISODate } from "../../lib/eligibility/dates";

/** Calendar days only; no clock reads or assumptions about the official closing time. */
export function deadlineNotice(deadline: string | null, today: string): string | null {
    const end = parseISODate(deadline);
    const start = parseISODate(today);
    if (!end || !start) return null;
    const days = daysBetween(start, end);
    if (days < 0 || days > 14) return null;
    return days === 0 ? "Closes today — confirm time" : `Closing soon · ${days} ${days === 1 ? "day" : "days"}`;
}

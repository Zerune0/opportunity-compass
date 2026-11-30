import { StatusTag } from "../../components/rpg/StatusTag";
import { deadlineNotice } from "./deadline-notice";

/** Shared by Adventure cards and Classic rows; never a score or an eligibility conclusion. */
export function ClosingSoonTag({ deadline, today }: { deadline: string | null; today: string }) {
    const notice = deadlineNotice(deadline, today);
    return notice ? <StatusTag tone="warning" title="Calendar days to the recorded deadline. Check the official closing time and time zone.">{notice}</StatusTag> : null;
}

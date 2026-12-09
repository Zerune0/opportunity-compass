"use client";
import { StatusTag } from "../../components/rpg/StatusTag";
import { deadlineNotice } from "./deadline-notice";
import { useQuestT } from "./quest-i18n";

/** Shared by Adventure cards and Classic rows; never a score or an eligibility conclusion. */
export function ClosingSoonTag({ deadline, today }: { deadline: string | null; today: string }) {
    const { t } = useQuestT();
    const notice = deadlineNotice(deadline, today, t);
    return notice ? <StatusTag className="quest-deadline-warning" tone="warning" title={t("quests.closing.hint")}>{notice}</StatusTag> : null;
}

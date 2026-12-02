"use client";
import { useState } from "react";
import Link from "next/link";
import { hasOfficialPage } from "../../lib/official-link";
import type { Opportunity } from "../../lib/types";
import type { buildOrganizerQuestions } from "./organizer-questions";
import type { MessageKey } from "../../messages/catalog";
import { useQuestT } from "./quest-i18n";

/** buildOrganizerQuestions() returns English profile labels (also used in tests); these are their translations. */
const profileUpdateKeys: Record<string, MessageKey> = {
    "Grade": "quests.profileField.grade", "Age or date of birth": "quests.profileField.age", "Country or region": "quests.profileField.region",
    "State or province": "quests.profileField.state", "Citizenship or legal residency": "quests.profileField.citizenships",
    "Student status": "quests.profileField.statuses", "Skills": "quests.profileField.skills", "Evidence": "quests.profileField.evidence",
    "Devices": "quests.profileField.devices", "Budget": "quests.profileField.budget", "Transportation": "quests.profileField.transport",
    "Available hours per week": "quests.profileField.hours", "Other missing profile information": "quests.profileField.other",
};

export function OrganizerQuestions({ opportunity, draft }: {
    opportunity: Pick<Opportunity, "official_url" | "is_sample" | "source_tier">;
    draft: ReturnType<typeof buildOrganizerQuestions>;
}) {
    const { t, locale } = useQuestT();
    // Message keys, so the status follows a language switch.
    const [copyStatus, setCopyStatus] = useState<MessageKey | "">("");
    if (!draft.questions.length && !draft.profileUpdates.length) return null;
    // Sample / user-posted records have no real organizer and no official page (their URL is an example.com placeholder).
    const official = hasOfficialPage(opportunity);
    async function copyQuestions() {
        try {
            await navigator.clipboard.writeText(draft.message);
            setCopyStatus("quests.questions.copied");
        } catch {
            setCopyStatus("quests.questions.copyFailed");
        }
    }
    return <section className="rpg-card" style={{ minWidth: 0 }}>
        <h2>{t("quests.ask.title")}</h2>
        {draft.profileUpdates.length > 0 && <div>
            <h3>{t("quests.questions.updatePassportTitle")}</h3>
            <p>{t("quests.questions.updatePassportNote")}</p>
            <ul>{draft.profileUpdates.map(label => <li key={label}>{Object.hasOwn(profileUpdateKeys, label) ? t(profileUpdateKeys[label]) : label}</li>)}</ul>
            <Link href="/passport">{t("quests.questions.updatePassport")}</Link>
        </div>}
        {draft.questions.length > 0 && <div>
            <h3>{t("quests.questions.askTitle")}</h3>
            {official ? <>
                <p>{t("quests.questions.unconfirmed")}</p>
                <p>{t("quests.questions.nothingSent")}</p>
                <p><a href={opportunity.official_url} target="_blank" rel="noreferrer">{t("quests.questions.openOfficial")}</a>{t("quests.questions.openOfficialAfter")}</p>
            </> : <>
                <p>{t("quests.questions.unconfirmed")}</p>
                <p>{t("quests.questions.sampleNote")}</p>
            </>}
            {/* The draft goes to the organizer, so it stays in English; only the words around it are translated. */}
            {locale !== "en" && <p className="rpg-small rpg-muted">{t("quests.questions.draftLanguage")}</p>}
            <label>{t("quests.questions.draft")}
                <textarea readOnly lang="en" value={draft.message} rows={12} style={{ width: "100%", boxSizing: "border-box", maxWidth: "100%" }} />
            </label>
            <button type="button" className="rpg-button rpg-button--secondary" onClick={copyQuestions}>{t("quests.questions.copy")}</button>
            <p role="status" aria-live="polite">{copyStatus && t(copyStatus)}</p>
        </div>}
    </section>;
}

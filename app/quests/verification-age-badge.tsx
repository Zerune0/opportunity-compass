"use client";
import type { Opportunity } from "../../lib/types";
import type { MessageKey } from "../../messages/catalog";
import { verificationAge } from "./verification-age";
import { useQuestT } from "./quest-i18n";

export function VerificationAge({ opportunity, today }: {
    opportunity: Pick<Opportunity, "verified_on" | "source_tier" | "official_url" | "is_sample">;
    today: string;
}) {
    const { t } = useQuestT();
    if (opportunity.source_tier === "user_posted") return null;
    const age = verificationAge(opportunity.verified_on, today);
    if (!age.label) return null;
    // A sample record was written by the team, not verified: never call it "Verified".
    const sample = opportunity.is_sample;
    let key: MessageKey;
    if (age.days === null) key = age.label.includes("future") ? "quests.verification.future" : "quests.verification.unknown";
    else if (age.days === 0) key = sample ? "quests.verification.sampleToday" : "quests.verification.today";
    else if (age.days === 1) key = sample ? "quests.verification.sampleOne" : "quests.verification.one";
    else key = sample ? "quests.verification.sampleOther" : "quests.verification.other";
    const label = t(key, { days: age.days ?? 0 });
    return <span className={age.stale ? "rpg-tag rpg-tag--warning" : "rpg-muted"} style={{ display: "block", whiteSpace: "normal", overflowWrap: "anywhere" }}>
        {label}
        {age.stale && (sample
            ? <>{t("quests.verification.staleSample")}</>
            : <>{t("quests.verification.stale")} <a href={opportunity.official_url}>{t("quests.verification.confirm")}</a></>)}
    </span>;
}

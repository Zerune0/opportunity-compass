"use client";
import { useMemo } from "react";
import Link from "next/link";
import { analyzeReachability } from "../../lib/reachability";
import type { BarrierType, OverallEligibility } from "../../lib/types";
import type { MessageKey } from "../../messages/catalog";
import type { QuestContext } from "./use-quest-context";
import { comparisonFacts, savedComparisonOpportunities } from "./saved-comparison-model";
import { localRecordText } from "./quest-labels";
import { Data, useQuestT } from "./quest-i18n";

const eligibilityKeys: Record<OverallEligibility, MessageKey> = {
    eligible: "quests.compare.eligible", not_eligible: "quests.compare.notEligible", unknown: "quests.compare.unconfirmed",
};
export const barrierKeys: Record<BarrierType, MessageKey> = {
    time: "quests.barrier.time", cost: "quests.barrier.cost", transport: "quests.barrier.transport", device: "quests.barrier.device",
};
export function SavedComparison({ context, enabled }: {
    context: Pick<QuestContext, "catalog" | "saved" | "profile" | "grants" | "today">;
    enabled: boolean;
}) {
    const { t, dataLang } = useQuestT();
    const { catalog, saved, profile, grants, today } = context;
    const selected = useMemo(() => savedComparisonOpportunities(catalog, saved), [catalog, saved]);
    const rows = useMemo(() => {
        if (!enabled || selected.length < 2) return [];
        return selected.map(opportunity => ({
            opportunity,
            reach: profile ? analyzeReachability(profile, opportunity, grants.filter(grant =>
                grant.student_id === profile.id && (grant.opportunity_id === null || grant.opportunity_id === opportunity.id),
            ), { today }) : null,
        }));
    }, [enabled, selected, profile, grants, today]);
    if (!enabled || selected.length < 2) return null;
    const loadProfile = <Link href="/passport">{t("quests.compare.loadProfile")}</Link>;
    return <details className="rpg-card" style={{ minWidth: 0 }}>
        <summary>{t("quests.compare.summary", { count: selected.length })}</summary>
        <p>{t("quests.compare.noRank")}</p>
        <p>{t("quests.compare.includes")}</p>
        {profile?.is_sample && <p className="rpg-tag rpg-tag--warning">{t("quests.sampleStudent")}</p>}
        <p>{t("quests.compare.scroll")}</p>
        <div role="region" aria-label={t("quests.compare.region")} tabIndex={0} style={{ overflowX: "auto", maxWidth: "100%" }}>
            <table style={{ width: "100%", minWidth: "60rem" }}>
                <caption>{t("quests.compare.caption")}</caption>
                <thead><tr>
                    <th scope="col">{t("quests.table.opportunity")}</th><th scope="col">{t("quests.label.deadline")}</th><th scope="col">{t("quests.label.format")}</th>
                    <th scope="col">{t("quests.label.location")}</th><th scope="col">{t("quests.label.fee")}</th><th scope="col">{t("quests.label.weeklyHours")}</th>
                    <th scope="col">{t("quests.compare.eligibilityCheck")}</th><th scope="col">{t("quests.compare.reachability")}</th><th scope="col">{t("quests.compare.barrierTypes")}</th>
                </tr></thead>
                <tbody>{rows.map(({ opportunity, reach }) => {
                    const facts = comparisonFacts(opportunity, t);
                    const localTag = localRecordText(opportunity, t, true);
                    return <tr key={opportunity.id}>
                    <th scope="row">{opportunity.source_tier === "user_posted" ? <Data>{opportunity.title}</Data> : <Link href={`/quests/${encodeURIComponent(opportunity.id)}`} lang={dataLang}>{opportunity.title}</Link>}
                        {localTag ? <p>{localTag}</p> : opportunity.is_sample && <p>{t("quests.tag.sampleOpportunity")}</p>}
                    </th>
                    <td>{facts.deadline}{opportunity.deadline_note && <p lang={dataLang}>{opportunity.deadline_note}</p>}</td>
                    <td>{facts.format}</td><td>{facts.location}</td>
                    <td>{facts.fee}<p>{facts.travel}</p>{opportunity.cost.note && <p lang={dataLang}>{opportunity.cost.note}</p>}</td>
                    <td>{facts.hours}</td>
                    <td>{!reach ? loadProfile : !opportunity.requirements.length ? t("quests.compare.noOfficialRequirements") : t(eligibilityKeys[reach.eligibility.overall])}</td>
                    <td>{!reach ? loadProfile : reach.reachable === true ? t("quests.compare.reachable") : reach.reachable === false ? t("quests.compare.notReachable") : t("quests.compare.unconfirmed")}
                        {reach && reach.missing_info.length > 0 && <p>{t("quests.compare.missingInfo")}</p>}
                        {reach && grants.some(grant => grant.is_sample && reach.applied_grant_ids.includes(grant.id)) && <p>{t("quests.simulatedSupport")}</p>}
                    </td>
                    <td>{!reach ? t("quests.compare.notAssessed") : reach.barriers.length ? <ul>{reach.barriers.map((barrier, index) =>
                        <li key={`${barrier.type}-${index}`}>{t("quests.compare.barrierLine", { barrier: t(barrierKeys[barrier.type]), state: barrier.resolved ? t("quests.compare.supportApplied") : t("quests.compare.open") })}</li>,
                    )}</ul> : t("quests.compare.noBarriers")}</td>
                </tr>; })}</tbody>
            </table>
        </div>
        <p>{t("quests.compare.footer")}</p>
    </details>;
}

"use client";
import Link from "next/link";
import { opportunityStatus } from "../catalog-lifecycle";
import { CorrectionReportPanel } from "../correction-report-panel";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { useQuestContext } from "../use-quest-context";
import { QuestAssessment } from "./quest-assessment";
import { feeText, localRecordText, placeText, showsOfficialLink, sourceText } from "../quest-labels";
import { Data, useQuestT } from "../quest-i18n";
import type { MessageKey } from "../../../messages/catalog";
import type { OpportunityFormat } from "../../../lib/types";
/** 参与形式的可读文字；unknown = 官网没说清，不显示成任何一种具体形式。 */
const formatKeys: Record<OpportunityFormat, MessageKey> = { online: "quests.format.online", in_person: "quests.format.in_person", hybrid: "quests.details.format.hybrid", unknown: "quests.details.format.unknown" };
export function QuestDetails({ id }: {
    id: string;
}) {
    const context = useQuestContext();
    const { t, locale, dataLang } = useQuestT();
    const opportunity = context.catalog.find(o => o.id === id);
    if (!opportunity)
        return <div lang={locale} className="rpg-stack">{context.loaded ? <h1>{t("quests.details.notFound")}</h1> : <PixelLoader label={t("quests.details.loading")} />}<p>{context.loaded ? t("quests.details.notFoundNote") : t("quests.details.checkingLocal")}</p><Link href="/quests">{t("quests.backToBoard")}</Link></div>;
    const posted = opportunity.source_tier === "user_posted";
    const archived = opportunityStatus(opportunity, context.today) === "archived";
    const unknown = t("quests.unknownConfirm");
    const localTag = localRecordText(opportunity, t);
    const place = placeText(opportunity);
    return <div lang={locale} className="rpg-stack rpg-stack--loose" style={{ minWidth: 0, overflowWrap: "anywhere" }}><p><Link href="/quests">{t("quests.backToBoard")}</Link></p><header className="rpg-head crt">
 {localTag ? <p className="rpg-tag rpg-tag--warning">{localTag}</p> : opportunity.is_sample && <p className="rpg-tag rpg-tag--warning">{t("quests.tag.sampleOpportunity")}</p>}
 <h1 lang={dataLang}>{opportunity.title}</h1><p lang={dataLang}>{opportunity.organizer}{place && `, ${place}`}</p><p lang={dataLang}>{opportunity.summary}</p>
 {archived && <div role="status" className="rpg-stack"><p className="rpg-row"><span className="rpg-tag rpg-tag--warning">{t("quests.details.deadlinePassed")}</span></p><p>{t("quests.details.archivedNote")} <Link href="/quests/archive">{t("quests.details.viewArchive")}</Link></p></div>}
 <dl className="rpg-facts"><div><dt>{t("quests.label.format")}</dt><dd>{Object.hasOwn(formatKeys, opportunity.location.format) ? t(formatKeys[opportunity.location.format]) : t("quests.details.format.unknown")}</dd></div><div><dt>{t("quests.label.deadline")}</dt><dd>{opportunity.deadline ?? unknown}</dd></div><div><dt>{t("quests.label.fee")}</dt><dd>{feeText(opportunity, t)}</dd></div><div><dt>{t("quests.label.weeklyHours")}</dt><dd>{opportunity.time_commitment.hours_per_week ?? unknown}</dd></div><div><dt>{t("quests.details.durationWeeks")}</dt><dd>{opportunity.time_commitment.total_weeks ?? unknown}</dd></div><div><dt>{t("quests.details.travel")}</dt><dd>{opportunity.cost.requires_travel_expense == null ? unknown : opportunity.cost.requires_travel_expense ? t("quests.details.required") : t("quests.details.notRequired")}</dd></div></dl>{showsOfficialLink(opportunity)
    ? <details className="rpg-source__meta"><summary>{t("Source & verification")}</summary><ul><li>{sourceText(opportunity, t)}</li><li>{t("quests.details.verified", { date: opportunity.verified_on })}{opportunity.verified_by ? <> · <Data>{opportunity.verified_by}</Data></> : ""}</li></ul></details>
    : <dl className="quest-facts"><dt>{t("quests.label.source")}</dt><dd>{sourceText(opportunity, t)}</dd><dt>{posted ? t("quests.details.sampleRecord") : t("quests.details.recordDate")}</dt><dd>{opportunity.verified_on}</dd></dl>}
 {opportunity.deadline_note && <p lang={dataLang}>{opportunity.deadline_note}</p>}
 {!posted && !opportunity.is_sample && <a className="rpg-button rpg-button--primary" href={opportunity.official_url}>{archived ? t("quests.details.checkFuture") : t("quests.details.apply")}</a>}
 {posted && <p>{t("quests.details.localDemo")}</p>}
 </header><QuestAssessment opportunity={opportunity} context={context}/>{showsOfficialLink(opportunity) && <CorrectionReportPanel key={opportunity.id} opportunity={opportunity} />}</div>;
}

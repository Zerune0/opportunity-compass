"use client";
import Link from "next/link";
import { ArcadeIcon, opportunityIcon } from "@/components/rpg/ArcadeIcon";
import { opportunityStatus } from "../catalog-lifecycle";
import { CorrectionReportPanel } from "../correction-report-panel";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { useQuestContext, type QuestContext } from "../use-quest-context";
import { QuestAssessment } from "./quest-assessment";
import { categoryText, formatAndLocationText, feeText, localRecordText, placeText, showsOfficialLink, sourceText } from "../quest-labels";
import { Data, useQuestT } from "../quest-i18n";
import type { MessageKey } from "../../../messages/catalog";
import type { Opportunity, OpportunityFormat } from "../../../lib/types";
/** 参与形式的可读文字；unknown = 官网没说清，不显示成任何一种具体形式。 */
const formatKeys: Record<OpportunityFormat, MessageKey> = { online: "quests.format.online", in_person: "quests.format.in_person", hybrid: "quests.details.format.hybrid", unknown: "quests.details.format.unknown" };
export function QuestDetails({ id, backHref = "/quests" }: { id: string; backHref?: string }) {
    const context = useQuestContext();
    const { t, locale } = useQuestT();
    const opportunity = context.catalog.find(o => o.id === id);
    if (!opportunity)
        return <div lang={locale} className="rpg-stack">{context.loaded ? <h1>{t("quests.details.notFound")}</h1> : <PixelLoader label={t("quests.details.loading")} />}<p>{context.loaded ? t("quests.details.notFoundNote") : t("quests.details.checkingLocal")}</p><Link href={backHref}>{t("quests.backToBoard")}</Link></div>;
    return <QuestDetailContent opportunity={opportunity} context={context} backHref={backHref} />;
}

export function QuestDetailContent({ opportunity, context, embedded = false, backHref = "/quests", fullHref, titleId }: {
    opportunity: Opportunity;
    context: QuestContext;
    embedded?: boolean;
    fullHref?: string;
    titleId?: string;
    backHref?: string;
}) {
    const { t, locale, dataLang } = useQuestT();
    const Title = embedded ? "h2" : "h1";
    const posted = opportunity.source_tier === "user_posted";
    const archived = opportunityStatus(opportunity, context.today) === "archived";
    // Tiles say only "Unknown"; one line under them says to confirm unknown items with the organizer.
    const unknown = t("quests.unknown");
    const facts: [string, string | number | null][] = [
        [t("quests.label.format"), opportunity.location.format !== "unknown" && Object.hasOwn(formatKeys, opportunity.location.format) ? t(formatKeys[opportunity.location.format]) : null],
        [t("quests.label.deadline"), opportunity.deadline],
        [t("quests.label.fee"), opportunity.cost.fee_usd == null ? null : feeText(opportunity, t)],
        [t("quests.label.weeklyHours"), opportunity.time_commitment.hours_per_week],
        [t("quests.details.durationWeeks"), opportunity.time_commitment.total_weeks],
        [t("quests.details.travel"), opportunity.cost.requires_travel_expense == null ? null : opportunity.cost.requires_travel_expense ? t("quests.details.required") : t("quests.details.notRequired")],
    ];
    const anyUnknown = facts.some(([, value]) => value == null);
    const localTag = localRecordText(opportunity, t);
    const place = placeText(opportunity);
    return <div lang={locale} className="rpg-stack quest-detail-content">{!embedded && <p><Link href={backHref}>{t("quests.backToBoard")}</Link></p>}<header className={embedded ? "rpg-head quest-preview-head" : "rpg-head"}>
 {localTag ? <p className="rpg-tag rpg-tag--warning">{localTag}</p> : opportunity.is_sample && <p className="rpg-tag rpg-tag--warning">{t("quests.tag.sampleOpportunity")}</p>}
 <Title id={titleId} lang={dataLang} tabIndex={embedded ? -1 : undefined}>{embedded && <ArcadeIcon name={opportunityIcon(opportunity.category)} />}{opportunity.title}</Title>
 {embedded && <div className="rpg-row"><span className="rpg-tag">{categoryText(opportunity.category,t)}</span><span className="rpg-tag">{formatAndLocationText(opportunity,t)}</span></div>}
 <p lang={dataLang}>{opportunity.organizer}{place && `, ${place}`}</p><p lang={dataLang}>{opportunity.summary}</p>
 {archived && <div role="status" className="rpg-stack"><p className="rpg-row"><span className="rpg-tag rpg-tag--warning">{t("quests.details.deadlinePassed")}</span></p><p>{t("quests.details.archivedNote")} <Link href="/quests/archive">{t("quests.details.viewArchive")}</Link></p></div>}
 {embedded ? <details className="quest-preview-facts">
   <summary><ArcadeIcon name="file" />{t("arcade.quest.facts")}</summary>
   <dl className="rpg-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? unknown}</dd></div>)}</dl>
   {anyUnknown && <p className="rpg-small rpg-muted">{t("quests.details.unknownItems")}</p>}
 </details> : <><dl className="rpg-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? unknown}</dd></div>)}</dl>
   {anyUnknown && <p className="rpg-small rpg-muted">{t("quests.details.unknownItems")}</p>}</>}
 {showsOfficialLink(opportunity)
    ? <details className="rpg-source__meta"><summary>{embedded && <ArcadeIcon name="external" />}{t("Source & verification")}</summary><ul><li>{sourceText(opportunity, t)}</li><li>{t("quests.details.verified", { date: opportunity.verified_on })}{opportunity.verified_by ? <> · <Data>{opportunity.verified_by}</Data></> : ""}</li></ul></details>
    : <dl className="quest-facts"><dt>{t("quests.label.source")}</dt><dd>{sourceText(opportunity, t)}</dd><dt>{posted ? t("quests.details.sampleRecord") : t("quests.details.recordDate")}</dt><dd>{opportunity.verified_on}</dd></dl>}
 {opportunity.deadline_note && <p lang={dataLang}>{opportunity.deadline_note}</p>}
 <div className="rpg-row">
   {!posted && !opportunity.is_sample && <a className="rpg-button rpg-button--primary" href={opportunity.official_url}>{archived ? t("quests.details.checkFuture") : t("quests.details.apply")}</a>}
   {fullHref && <Link className="rpg-button rpg-button--secondary" href={fullHref}>{t("quests.board.fullDetails")}</Link>}
 </div>
 {posted && <p>{t("quests.details.localDemo")}</p>}
 </header><QuestAssessment opportunity={opportunity} context={context} embedded={embedded}/>{showsOfficialLink(opportunity) && <CorrectionReportPanel key={opportunity.id} opportunity={opportunity} />}</div>;
}

"use client";
import { InfoTip } from "@/components/rpg/InfoTip";
import Link from "next/link";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { archivedCatalog } from "../catalog-lifecycle";
import { categoryText, deadlineText, localRecordText, locationText, showsOfficialLink } from "../quest-labels";
import { useQuestContext } from "../use-quest-context";
import { useQuestT } from "../quest-i18n";

export default function OpportunityArchive() {
    const context = useQuestContext();
    const { t, locale, dataLang } = useQuestT();
    if (!context.loaded) return <PixelLoader label={t("quests.archive.loading")} />;
    const archived = archivedCatalog(context.catalog, context.today);
    return <div lang={locale} className="rpg-stack rpg-stack--loose" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <p><Link href="/quests">{t("quests.backToBoard")}</Link></p>
        <h1>{t("quests.archive.title")}</h1>
        <p>{t("quests.archive.short")}<InfoTip label={t("quests.archive.tip")}>{t("quests.archive.intro")}</InfoTip></p>
        <p role="status">{t(archived.length === 1 ? "quests.archive.count.one" : "quests.archive.count.other", { count: archived.length, date: context.today })}</p>
        {!archived.length && <p>{t("quests.archive.none")}</p>}
        <ul className="rpg-route-grid" style={{ padding: 0, listStyle: "none", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 19rem), 1fr))" }}>
            {archived.map(opportunity => { const localTag = localRecordText(opportunity, t); return <li key={opportunity.id} className="rpg-card rpg-stack" style={{ minWidth: 0 }}>
                <p className="rpg-row"><span className="rpg-tag rpg-tag--warning">{t("quests.details.deadlinePassed")}</span><span className="rpg-tag">{categoryText(opportunity.category, t)}</span></p>
                {localTag ? <p className="rpg-tag rpg-tag--warning">{localTag}</p> : opportunity.is_sample && <p className="rpg-tag rpg-tag--warning">{t("quests.tag.sampleOpportunity")}</p>}
                <h2 lang={dataLang}><Link href={`/quests/${encodeURIComponent(opportunity.id)}`}>{opportunity.title}</Link></h2>
                <p lang={dataLang}>{opportunity.organizer}</p>
                <dl className="quest-facts"><dt>{t("quests.archive.recordedDeadline")}</dt><dd>{deadlineText(opportunity, t)}</dd><dt>{t("quests.label.location")}</dt><dd>{locationText(opportunity, t)}</dd></dl>
                {context.saved.includes(opportunity.id) && <p>{t("quests.archive.savedHere")}</p>}
                {showsOfficialLink(opportunity) && <a href={opportunity.official_url}>{t("quests.details.checkFuture")}</a>}
            </li>; })}
        </ul>
        <p><Link href="/journal">{t("quests.archive.openJournal")}</Link></p>
    </div>;
}

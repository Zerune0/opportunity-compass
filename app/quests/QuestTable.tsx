"use client";
import Link from "next/link";
import type { OverallEligibility, Opportunity } from "../../lib/types";
import type { MessageKey } from "../../messages/catalog";
import type { BoardExplanations } from "./board-model";
import { categoryText, deadlineText, durationText, feeText, formatAndLocationText, hoursText, localRecordText, showsOfficialLink, sourceText, verifiedLabel, type Translate } from "./quest-labels";
import { VerificationAge } from "./verification-age-badge";
import { verificationAge } from "./verification-age";
import { ClosingSoonTag } from "./closing-soon-tag";
import { useQuestT } from "./quest-i18n";

const eligibilityKeys: Record<OverallEligibility, MessageKey> = { eligible: "quests.eligibility.eligible", not_eligible: "quests.eligibility.not_eligible", unknown: "quests.unknown" };
function reachabilityLabel(reachable: boolean | null | undefined, t: Translate): string {
    return reachable === true ? t("quests.reach.reachable") : reachable === false ? t("quests.reach.notReachable") : t("quests.unknown");
}

export type QuestTableProps = {
    /** Already filtered, ordered and paged ("Show 10 more"), exactly as the card list gets them. */
    items: Opportunity[];
    /** The same explainCatalog() result the cards use; never recomputed here. */
    explanations: BoardExplanations;
    hasProfile: boolean;
    /** Whether the cards would show matching reasons (sort by match). The table leaves reasons to the details page. */
    showReasons: boolean;
    saved: string[];
    loaded: boolean;
    today: string;
    onToggleSaved: (id: string) => void;
};

/**
 * Classic View of the Quest Board: one row per opportunity. The first column keeps only the title, organizer and
 * sample marker so rows stay scannable; the summary and matching reasons are on the details page and in the cards.
 * Column names are also the data-label of each cell (shown as the line label when rows stack on narrow screens).
 */
export function QuestTable({ items, explanations, hasProfile, saved, loaded, today, onToggleSaved }: QuestTableProps) {
    const { t: fullT, dataLang } = useQuestT();
    if (!items.length) return null;
    // Cells say only "Unknown"; the caption says once that unknown items are to be confirmed with the organizer.
    const SHORT: Partial<Record<MessageKey, MessageKey>> = {
        "quests.unknownConfirm": "quests.unknown",
        "quests.format.unknownConfirm": "quests.table.formatUnknown",
        "quests.hours.unknown": "quests.unknown",
        "quests.duration.unknown": "quests.unknown",
    };
    const t: Translate = (key, values) => fullT(SHORT[key] ?? key, values);
    const col = {
        place: t("quests.label.formatLocation"), deadline: t("quests.label.deadline"), fee: t("quests.table.fee"),
        hours: t("quests.table.time"), source: t("quests.label.source"), eligibility: t("quests.table.eligibility"),
        reachability: t("quests.table.reachability"), saved: t("quests.table.saved"),
    };
    return <table className="rpg-classic-table">
        <caption>{t("quests.table.caption")}<span className="rpg-small rpg-muted quest-table__unknown-note">{t("quests.table.unknownNote")}</span></caption>
        <thead><tr>
            <th scope="col" className="rpg-classic-table__first">{t("quests.table.opportunity")}</th><th scope="col">{col.place}</th><th scope="col">{col.deadline}</th>
            <th scope="col">{col.fee}</th><th scope="col">{col.hours}</th><th scope="col">{col.source}</th>
            {hasProfile && <><th scope="col">{col.eligibility}</th><th scope="col">{col.reachability}</th></>}
            <th scope="col">{col.saved}</th>
        </tr></thead>
        <tbody>{items.map((o, index) => {
            const explanation = explanations.get(o.id);
            const isSaved = saved.includes(o.id);
            const saveText = isSaved ? t("quests.save.saved") : t("quests.save.save");
            const localTag = localRecordText(o, t);
            return <tr key={o.id} data-board-index={index}>
                <th scope="row">
                    <Link href={`/quests/${encodeURIComponent(o.id)}`} lang={dataLang}>{o.title}</Link>
                    <p className="rpg-small rpg-muted"><span lang={dataLang}>{o.organizer}</span> · {categoryText(o.category, t)}</p>
                    {localTag ? <p className="rpg-tag rpg-tag--sample">{localTag}</p> : o.is_sample && <p className="rpg-tag rpg-tag--sample">{t("quests.tag.sampleOpportunity")}</p>}
                </th>
                <td data-label={col.place}>{formatAndLocationText(o, t)}</td>
                <td data-label={col.deadline} className="quest-table__deadline">{deadlineText(o, t)}<ClosingSoonTag deadline={o.deadline} today={today} /></td>
                <td data-label={col.fee}>{feeText(o, t)}</td>
                <td data-label={col.hours}>{o.time_commitment.hours_per_week == null && o.time_commitment.total_weeks == null ? t("quests.unknown") : <>{hoursText(o, t)}<br />{durationText(o, t)}</>}</td>
                <td data-label={col.source}>
                    {/* Only the official link here; who verified it and when are on the details page and the cards.
                        A stale verification still shows its warning, since it changes whether to trust the row. */}
                    {showsOfficialLink(o)
                        ? <a href={o.official_url} title={`${sourceText(o, t)}. ${verifiedLabel(o, t)}: ${o.verified_on}`}>{t("quests.officialApplication")}</a>
                        : <span className="rpg-muted">{t("quests.noOfficialPage")}</span>}
                    {verificationAge(o.verified_on, today).stale && <VerificationAge opportunity={o} today={today} />}
                </td>
                {hasProfile && <>
                    <td data-label={col.eligibility}>{explanation ? t(eligibilityKeys[explanation.eligibility_overall] ?? "quests.unknown") : t("quests.unknown")}</td>
                    <td data-label={col.reachability}>{reachabilityLabel(explanation?.reachable, t)}</td>
                </>}
                <td data-label={col.saved}>
                    <button type="button" className={`rpg-button rpg-button--${isSaved ? "success" : "neutral"}`} disabled={!loaded} aria-pressed={isSaved} aria-label={`${saveText}: ${o.title}`} onClick={() => onToggleSaved(o.id)}>{saveText}</button>
                </td>
            </tr>;
        })}</tbody>
    </table>;
}

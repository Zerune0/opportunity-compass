"use client";
import Link from "next/link";
import type { OverallEligibility, Opportunity } from "../../lib/types";
import { localRecordTag, sourceLabelFor } from "../../lib/sample-origin";
import type { BoardExplanations } from "./board-model";
import { categories, deadlineText, durationText, feeText, formatAndLocationText, hoursText, showsOfficialLink, verifiedLabel } from "./quest-labels";
import { sourceLabels } from "./use-quest-context";
import { VerificationAge } from "./verification-age-badge";
import { verificationAge } from "./verification-age";
import { ClosingSoonTag } from "./closing-soon-tag";

const eligibilityLabels: Record<OverallEligibility, string> = { eligible: "Eligible", not_eligible: "Not eligible", unknown: "Unknown" };
function reachabilityLabel(reachable: boolean | null | undefined): string {
    return reachable === true ? "Reachable (not a guarantee of admission)" : reachable === false ? "Not reachable right now" : "Unknown";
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
 */
export function QuestTable({ items, explanations, hasProfile, saved, loaded, today, onToggleSaved }: QuestTableProps) {
    if (!items.length) return null;
    return <table className="rpg-classic-table">
        <caption>Opportunities, in the current order</caption>
        <thead><tr>
            <th scope="col" className="rpg-classic-table__first">Opportunity</th><th scope="col">Type</th><th scope="col">Format &amp; location</th><th scope="col">Deadline</th>
            <th scope="col">Fee</th><th scope="col">Weekly hours</th><th scope="col">Source</th>
            {hasProfile && <><th scope="col">Eligibility</th><th scope="col">Reachability</th></>}
            <th scope="col">Saved</th>
        </tr></thead>
        <tbody>{items.map((o, index) => {
            const explanation = explanations.get(o.id);
            const isSaved = saved.includes(o.id);
            return <tr key={o.id} data-board-index={index}>
                <th scope="row">
                    <Link href={`/quests/${encodeURIComponent(o.id)}`}>{o.title}</Link>
                    <p className="rpg-small rpg-muted">{o.organizer}</p>
                    {o.source_tier === "user_posted" ? <p className="rpg-tag rpg-tag--warning">{localRecordTag(o)}</p> : o.is_sample && <p className="rpg-tag rpg-tag--warning">Sample opportunity</p>}
                </th>
                <td data-label="Type">{categories[o.category]}</td>
                <td data-label="Format & location">{formatAndLocationText(o)}</td>
                <td data-label="Deadline">{deadlineText(o)} <ClosingSoonTag deadline={o.deadline} today={today} /></td>
                <td data-label="Fee">{feeText(o)}</td>
                <td data-label="Weekly hours">{hoursText(o)}; {durationText(o)}</td>
                <td data-label="Source">
                    {/* Only the official link here; who verified it and when are on the details page and the cards.
                        A stale verification still shows its warning, since it changes whether to trust the row. */}
                    {showsOfficialLink(o)
                        ? <a href={o.official_url} title={`${sourceLabelFor(o, sourceLabels[o.source_tier ?? "official"])}. ${verifiedLabel(o)}: ${o.verified_on}`}>Official application</a>
                        : <span className="rpg-muted">No official page</span>}
                    {verificationAge(o.verified_on, today).stale && <VerificationAge opportunity={o} today={today} />}
                </td>
                {hasProfile && <>
                    <td data-label="Eligibility">{explanation ? eligibilityLabels[explanation.eligibility_overall] ?? "Unknown" : "Unknown"}</td>
                    <td data-label="Reachability">{reachabilityLabel(explanation?.reachable)}</td>
                </>}
                <td data-label="Saved">
                    <button type="button" className="rpg-button rpg-button--secondary" disabled={!loaded} aria-pressed={isSaved} aria-label={`${isSaved ? "Saved" : "Save"}: ${o.title}`} onClick={() => onToggleSaved(o.id)}>{isSaved ? "Saved" : "Save"}</button>
                </td>
            </tr>;
        })}</tbody>
    </table>;
}

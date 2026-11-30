"use client";
import Link from "next/link";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { archivedCatalog } from "../catalog-lifecycle";
import { categories, deadlineText, locationText, showsOfficialLink } from "../quest-labels";
import { localRecordTag } from "../../../lib/sample-origin";
import { useQuestContext } from "../use-quest-context";

export default function OpportunityArchive() {
    const context = useQuestContext();
    if (!context.loaded) return <PixelLoader label="Loading archived opportunities..." />;
    const archived = archivedCatalog(context.catalog, context.today);
    return <div className="rpg-stack rpg-stack--loose" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <p><Link href="/quests">Back to Quest Board</Link></p>
        <h1>Opportunity archive</h1>
        <p>These recorded application deadlines have passed. This does not mean the project has ended. Saved opportunities and Journal entries are kept; check the official page for future cycles. No next-cycle date is assumed.</p>
        <p role="status">{archived.length} archived {archived.length === 1 ? "cycle" : "cycles"} as of {context.today} (your local date).</p>
        {!archived.length && <p>No past recorded deadlines in this catalog. Unknown deadlines stay on Quest Board and need confirmation.</p>}
        <ul className="rpg-route-grid" style={{ padding: 0, listStyle: "none", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 19rem), 1fr))" }}>
            {archived.map(opportunity => <li key={opportunity.id} className="rpg-card rpg-stack" style={{ minWidth: 0 }}>
                <p className="rpg-row"><span className="rpg-tag rpg-tag--warning">Recorded deadline passed</span><span className="rpg-tag">{categories[opportunity.category]}</span></p>
                {opportunity.source_tier === "user_posted" ? <p className="rpg-tag rpg-tag--warning">{localRecordTag(opportunity)}</p> : opportunity.is_sample && <p className="rpg-tag rpg-tag--warning">Sample opportunity</p>}
                <h2><Link href={`/quests/${encodeURIComponent(opportunity.id)}`}>{opportunity.title}</Link></h2>
                <p>{opportunity.organizer}</p>
                <dl><dt>Recorded deadline</dt><dd>{deadlineText(opportunity)}</dd><dt>Location</dt><dd>{locationText(opportunity)}</dd></dl>
                {context.saved.includes(opportunity.id) && <p>Saved in this browser</p>}
                {showsOfficialLink(opportunity) && <a href={opportunity.official_url}>Check official site for future cycles</a>}
            </li>)}
        </ul>
        <p><Link href="/journal">Open Journal</Link></p>
    </div>;
}

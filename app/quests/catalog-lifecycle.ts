import { daysBetween, parseISODate } from "../../lib/eligibility/dates";
import type { Opportunity, OpportunityStatus } from "../../lib/types";

/** Archive the recorded application cycle only, never the organizer or a future cycle. */
export function opportunityStatus(opportunity: Pick<Opportunity, "deadline">, today: string): OpportunityStatus {
    const deadline = parseISODate(opportunity.deadline);
    const reference = parseISODate(today);
    return deadline && reference && daysBetween(deadline, reference) > 0 ? "archived" : "active";
}

export function archivedCatalog(catalog: Opportunity[], today: string): Opportunity[] {
    return catalog.filter(opportunity => opportunityStatus(opportunity, today) === "archived")
        .sort((a, b) => (b.deadline ?? "").localeCompare(a.deadline ?? "") || a.title.localeCompare(b.title));
}

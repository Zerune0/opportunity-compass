import type { Opportunity } from "../../lib/types";
import { englishT, formatText, placeText, type Translate } from "./quest-labels";

/** Saved order is the user's order; filters and recommendation scores do not reorder it. */
export function savedComparisonOpportunities(catalog: readonly Opportunity[], saved: readonly string[]) {
    const byId = new Map(catalog.map(opportunity => [opportunity.id, opportunity]));
    return [...new Set(saved)].flatMap(id => {
        const opportunity = byId.get(id);
        return opportunity ? [opportunity] : [];
    });
}
/** Display recorded facts only; unknown cost/hours never become zero. */
export function comparisonFacts(opportunity: Opportunity, t: Translate = englishT) {
    const unknown = t("quests.unknown");
    return {
        deadline: opportunity.deadline ?? unknown,
        format: opportunity.location.format === "unknown" ? t("quests.compare.unconfirmed") : formatText(opportunity.location.format, t),
        location: placeText(opportunity) || (opportunity.location.format === "online" ? t("quests.location.online") : unknown),
        fee: opportunity.cost.fee_usd == null ? unknown : `$${opportunity.cost.fee_usd}`,
        hours: opportunity.time_commitment.hours_per_week == null ? unknown : t("quests.hours.perWeek", { hours: opportunity.time_commitment.hours_per_week }),
        travel: opportunity.cost.requires_travel_expense === true ? t("quests.compare.travelPaid") : opportunity.cost.requires_travel_expense === false ? t("quests.compare.travelFree") : t("quests.compare.travelUnknown"),
    };
}

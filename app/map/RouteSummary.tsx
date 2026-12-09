"use client";

import { StatusTag } from "@/components/rpg";
import { useTranslation } from "@/components/rpg/translation";
import { EngineText } from "@/app/quests/quest-i18n";
import type { Route } from "@/lib/types";
import { deadlineStatus } from "./step-details";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/**
 * The Adventure view's route summary above the diagram: hours, cost and weeks; the deadline check in all three states
 * (fits / exceeds / unknown, as in the Classic view); a competition route's "not an official requirement" note, always
 * visible; then the rationale behind "Why this route" and the warnings.
 */
export function RouteSummary({ route }: { route: Route }) {
  const { t } = useTranslation();
  const deadline = deadlineStatus(route.feasible_by_deadline);
  return <>
    <p className="rpg-muted rpg-small">
      {route.total_hours} {t("h")} · {money.format(route.total_cost_usd)} · {t("Estimated weeks:")} {route.estimated_weeks ?? t("Unknown")}
    </p>
    <StatusTag tone={deadline.tone}>{t(deadline.key)}</StatusTag>
    {route.type === "competition" && <p className="rpg-small">{t("Not an official requirement of this opportunity.")}</p>}
    <details className="rpg-small">
      <summary>{t("Why this route")}</summary>
      <p><EngineText text={route.rationale} /></p>
    </details>
    {route.warnings.map((warning, index) => <p key={index} className="rpg-muted rpg-small"><EngineText text={warning} /></p>)}
  </>;
}

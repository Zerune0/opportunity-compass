"use client";

import { pluralKey } from "@/messages/plural";
import { translatePlanNote } from "@/messages/engine";

import { useTranslation } from "@/components/rpg/translation";

import { useState } from "react";
import { fmt } from "@/lib/format";
import { hasOfficialPage } from "@/lib/official-link";
import { planAcrossOpportunities } from "@/lib/planner";
import type { JournalEntry, Material, Opportunity, StudentProfile } from "@/lib/types";
import { missingInfoLabel } from "./missing-info";
import type { CalendarItem } from "@/lib/calendar";
import { PlanItemsTable, WeeklyLoadTable } from "./PlanTables";

type Props = {
  profile: StudentProfile;
  entries: JournalEntry[];
  materials: Material[];
  findOpportunity: (id: string) => Opportunity | undefined;
  today: string;
};

/** Calendar rows for the active (not withdrawn) quests that are in the catalog, in Journal order. */
export function journalCalendarItems(
  entries: readonly JournalEntry[],
  findOpportunity: (id: string) => Opportunity | undefined,
): CalendarItem[] {
  return entries.filter((entry) => entry.application !== "withdrawn").flatMap((entry) => {
    const opp = findOpportunity(entry.opportunity_id);
    return opp
      ? [{
          opportunity_id: opp.id,
          title: opp.title,
          deadline: opp.deadline,
          deadline_note: opp.deadline_note ?? null,
          // The calendar file labels this "Official page": leave it out for sample / user-posted records.
          official_url: hasOfficialPage(opp) ? opp.official_url : null,
          application: entry.application,
          program_start: opp.time_commitment?.start_date ?? null,
          program_end: opp.time_commitment?.end_date ?? null,
        }]
      : [];
  });
}

function TextList({ id, title, items }: { id: string; title: string; items: string[] }) {
  const { label: ui } = useTranslation();
  if (items.length === 0) return null;
  return (
    <section className="rpg-card" aria-labelledby={id}>
      <h3 id={id}>{ui(title)}</h3>
      <ul className="rpg-list">
        {items.map((text, index) => <li key={`${index}-${text}`}>{text}</li>)}
      </ul>
    </section>
  );
}

export function CrossPlanSection({ profile, entries, materials, findOpportunity, today }: Props) {
  const { t, locale } = useTranslation();
  // The student's own priority order. Kept only in component state; null = not given.
  const [priorities, setPriorities] = useState<string[] | null>(null);

  const active = entries.filter((entry) => entry.application !== "withdrawn");
  const opps = active.flatMap((entry) => {
    const opp = findOpportunity(entry.opportunity_id);
    return opp ? [opp] : [];
  });
  const missing = active.filter((entry) => !findOpportunity(entry.opportunity_id));
  const withdrawnCount = entries.length - active.length;
  const ids = opps.map((opp) => opp.id);

  // Keep the priority list in step with the current quests (drop removed ones, append new ones).
  const order = priorities === null
    ? ids
    : [...priorities.filter((id) => ids.includes(id)), ...ids.filter((id) => !priorities.includes(id))];

  const plan = opps.length > 0
    ? planAcrossOpportunities(profile, opps, {
        today,
        materials,
        ...(priorities === null ? {} : { priorities: order }),
      })
    : null;

  function move(index: number, delta: number) {
    const next = [...order];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setPriorities(next);
  }

  const titleOf = (id: string) => findOpportunity(id)?.title ?? id;
  const zeroWithoutPrep = plan?.items.some((item) =>
    item.status === "planned" && item.hours_before_reuse === 0 &&
    (findOpportunity(item.opportunity_id)?.preparation.length ?? 0) === 0) ?? false;

  return (
    <section
      lang={locale}
      className="rpg-stack print:text-black print:[&_*]:text-black print:[&_*]:[text-shadow:none] print:[&_.rpg-card]:bg-[#fff] print:[&_.rpg-card]:border-black"
      aria-labelledby="journal-plan"
    >
      <h2 id="journal-plan">{t("Plan across my quests")}</h2>
      <p className="rpg-small">
        {t("Calculated in this browser for {date}. Withdrawn quests are left out ({count} withdrawn). The order follows deadlines and is only a suggestion.", { date: today, count: withdrawnCount })}
      </p>
      {missing.length > 0 && (
        <p className="rpg-small">
          {t("Not included because they are no longer in the catalog: {titles}.", { titles: missing.map((entry) => entry.opportunity_id).join(", ") })}
        </p>
      )}

      {!plan ? (
        <p className="rpg-muted">{t("No active quests with catalog data to plan.")}</p>
      ) : (
        <>
          <PlanItemsTable items={plan.items} />
          {zeroWithoutPrep && (
            <p className="rpg-small"> {t("0 hours means the catalog lists no preparation steps for this opportunity yet, not that no preparation is needed.")} </p>
          )}

          <WeeklyLoadTable weeks={plan.weekly_load} titleOf={titleOf} />

          <section className="rpg-card" aria-labelledby="journal-reuse">
            <h3 id="journal-reuse">{t("Material reuse")}</h3>
            {plan.reuse.length === 0 ? (
              <p className="rpg-muted">{t("No material type is needed by more than one of these quests.")}</p>
            ) : (
              <ul className="rpg-list">
                {plan.reuse.map((reuse, index) => (
                  <li key={`${reuse.material_kind}-${index}`}>
                    <p>{translatePlanNote(locale, reuse.note)}</p>
                    <p className="rpg-small">
                      {t("Quests: {titles} · Hours saved: {hours}", { titles: reuse.opportunity_ids.map(titleOf).join("; "), hours: fmt(reuse.hours_saved) })}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p>
              <strong>{t(pluralKey(locale, "journal.cross.total", plan.total_hours), { hours: fmt(plan.total_hours), without: fmt(plan.total_hours_without_reuse) })}</strong>
            </p>
          </section>

          <TextList id="journal-conflicts" title={t("Conflicts")} items={plan.conflicts.map((text) => translatePlanNote(locale, text))} />
          <TextList id="journal-warnings" title={t("Warnings")} items={plan.warnings.map((text) => translatePlanNote(locale, text))} />
          <TextList id="journal-missing" title={t("Missing info")} items={plan.missing_info.map((field) => missingInfoLabel(field, opps, locale))} />

          {order.length > 1 && (
            <section className="rpg-card" aria-labelledby="journal-priority">
              <h3 id="journal-priority">{t("My priority order (optional)")}</h3>
              <p className="rpg-small"> {t("Used only to show what the numbers would look like. The app does not tell you to drop anything.")} </p>
              <ol className="rpg-list">
                {order.map((id, index) => (
                  <li key={id} className="rpg-row">
                    <span>{index + 1}. <span lang="en">{titleOf(id)}</span></span>
                    <button type="button" className="rpg-button rpg-button--secondary print:hidden" disabled={index === 0}
                      onClick={() => move(index, -1)} aria-label={t("Move {title} up", { title: titleOf(id) })}> {t("Up")} </button>
                    <button type="button" className="rpg-button rpg-button--secondary print:hidden" disabled={index === order.length - 1}
                      onClick={() => move(index, 1)} aria-label={t("Move {title} down", { title: titleOf(id) })}> {t("Down")} </button>
                  </li>
                ))}
              </ol>
              <p className="rpg-small">
                {priorities === null
                  ? t("No priority order given yet.")
                  : plan.conflicts.length > 0
                    ? t("Your priority order is included in the conflict notes above.")
                    : t("No week is over your available hours, so your priority order changes nothing right now.")}
              </p>
              {priorities !== null && (
                <button type="button" className="rpg-button rpg-button--secondary print:hidden" onClick={() => setPriorities(null)}> {t("Clear my priority order")} </button>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}

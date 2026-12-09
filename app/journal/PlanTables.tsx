"use client";

import { pluralKey } from "@/messages/plural";
import { translatePlanNote } from "@/messages/engine";

import { useTranslation } from "@/components/rpg/translation";
import { StatusTag } from "@/components/rpg";
import { DetailDialog } from "@/components/rpg/DetailDialog";
import { fmt } from "@/lib/format";
import type { CrossPlanItem, WeeklyLoad } from "@/lib/types";
import { planStatusLabels, planStatusTones, routeLabel, yesNoUnknown } from "./labels";

/** Non-planned rows have no hours computed, so show a dash instead of 0. */
function hoursCell(item: CrossPlanItem, hours: number): string {
  return item.status === "planned" ? fmt(hours) : "—";
}

function doableCell(item: CrossPlanItem): string {
  if (item.status === "planned" && item.required_hours === 0 && item.hours_before_reuse === 0) return "No hours listed";
  return yesNoUnknown(item.feasible_alone);
}

export function PlanItemsTable({ items }: { items: CrossPlanItem[] }) {
  const { t, label: ui, locale } = useTranslation();
  return (
    <div lang={locale} className="overflow-x-auto max-w-full print:overflow-visible">
      <table className="rpg-classic-table journal-plan-table">
        <caption>{t("Each quest, in deadline order")}</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{t("Opportunity")}</th>
            <th scope="col">{t("Deadline")}</th>
            <th scope="col">{t("Status")}</th>
            <th scope="col">{t("Route used")}</th>
            <th scope="col">{t("Required hours")}</th>
            <th scope="col">{t("Hours without reuse")}</th>
            <th scope="col">{t("Hours saved by reuse")}</th>
            <th scope="col">{t("Doable alone before deadline?")}</th>
            <th scope="col">{t("Note")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.opportunity_id}>
              <td data-label={t("Order")}>{item.order}</td>
              <th scope="row" data-label={t("Opportunity")}><span lang="en">{item.title}</span></th>
              <td data-label={t("Deadline")}>{item.deadline ?? t("Unknown")}</td>
              <td data-label={t("Status")}><StatusTag tone={planStatusTones[item.status]}>{ui(planStatusLabels[item.status])}</StatusTag></td>
              <td data-label={t("Route used")}>{ui(item.route_type ? routeLabel(item.route_type) : "None")}</td>
              <td data-label={t("Required hours")}>{hoursCell(item, item.required_hours)}</td>
              <td data-label={t("Hours without reuse")}>{hoursCell(item, item.hours_before_reuse)}</td>
              <td data-label={t("Hours saved by reuse")}>{hoursCell(item, item.hours_saved_by_reuse)}</td>
              <td data-label={t("Doable alone")}>{ui(doableCell(item))}</td>
              <td data-label={t("Note")}>
                {/* On screen the long note opens in a card; printed plans show it in full. */}
                <span className="print:hidden">
                  <DetailDialog printCopy={false} label={t("Read note")} subject={item.title} title={t("Note: {title}", { title: item.title })}><p>{translatePlanNote(locale, item.note)}</p></DetailDialog>
                </span>
                <span className="hidden print:inline">{translatePlanNote(locale, item.note)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WeeklyLoadTable({ weeks, titleOf }: { weeks: WeeklyLoad[]; titleOf: (id: string) => string }) {
  const { t, locale } = useTranslation();
  const max = Math.max(0, ...weeks.map((week) => week.hours_needed));
  return (
    <section lang={locale} className="rpg-card" aria-labelledby="journal-weekly">
      <h3 id="journal-weekly">{t("Weekly load")}</h3>
      {weeks.length === 0 ? (
        <p className="rpg-muted">{t("No weekly load to show: no planned quest has hours to spread over the weeks.")}</p>
      ) : (
        <div lang={locale} className="overflow-x-auto max-w-full print:overflow-visible">
          <table className="rpg-classic-table">
            <caption>{t("Hours needed and available per week (spread evenly by day)")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Week of")}</th>
                <th scope="col">{t("Hours needed")}</th>
                <th scope="col">{t("Hours available")}</th>
                <th scope="col">{t("Over?")}</th>
                <th scope="col">{t("Quests")}</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week.week_start}>
                  <th scope="row" data-label={t("Week of")}>
                    {week.week_start}
                    {week.days < 7 && <span className="rpg-muted rpg-small"> ({t(pluralKey(locale, "journal.load.days", week.days), { days: week.days })})</span>}
                  </th>
                  <td data-label={t("Hours needed")}>
                    <span>{fmt(week.hours_needed)}</span>
                    <span
                      aria-hidden="true"
                      className="mt-1 block h-2 bg-[var(--color-accent)]"
                      style={{ width: `${max > 0 ? (week.hours_needed / max) * 100 : 0}%` }}
                    />
                  </td>
                  <td data-label={t("Hours available")}>{week.hours_available === null ? t("Unknown") : fmt(week.hours_available)}</td>
                  <td data-label={t("Over?")}>
                    {week.over === true && <StatusTag tone="danger">{t("Over")}</StatusTag>}
                    {week.over === false && <StatusTag tone="success">{t("Within")}</StatusTag>}
                    {week.over === null && <span>{t("Unknown, add your weekly hours in your Skill Passport")}</span>}
                  </td>
                  <td data-label={t("Quests")}>
                    {week.opportunity_ids.length <= 1 ? <span lang="en">{week.opportunity_ids.map(titleOf).join("; ")}</span> : (
                      <>
                        <span className="print:hidden">
                          {t(pluralKey(locale, "journal.load.quests", week.opportunity_ids.length), { count: week.opportunity_ids.length })}{" "}
                          <DetailDialog printCopy={false} label={t("See which")} subject={t("week of {date}", { date: week.week_start })} title={t("Quests in the week of {date}", { date: week.week_start })}>
                            <ul className="rpg-list">{week.opportunity_ids.map((id) => <li key={id} lang="en">{titleOf(id)}</li>)}</ul>
                          </DetailDialog>
                        </span>
                        <span className="hidden print:inline" lang="en">{week.opportunity_ids.map(titleOf).join("; ")}</span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

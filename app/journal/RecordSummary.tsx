"use client";

import { OUTCOME_STAGES, type OutcomeStage } from "@/lib/types";
import { useTranslation } from "@/components/rpg/translation";
import { StatusTag } from "@/components/rpg";
import type { JournalEntry, Opportunity } from "@/lib/types";
import { summarizeRecords } from "./record-summary";

export function RecordSummary({ entries, profileId, isSample, findOpportunity }: {
  entries: readonly JournalEntry[];
  profileId: string;
  isSample?: boolean;
  findOpportunity: (id: string) => Opportunity | undefined;
}) {
  const { t, label: uiLabel, locale } = useTranslation();
  const summary = summarizeRecords(entries, profileId);
  const counts: Record<OutcomeStage, number> = { discovered_new: 0, understood_eligibility: 0, prepared_materials: 0, applied: 0, participated: 0 };
  for (const entry of entries) {
    if (entry.profile_id !== profileId) continue;
    if (entry.outcome?.discovered_new_opportunity === true) counts.discovered_new++;
    if (entry.outcome?.understood_eligibility === true) counts.understood_eligibility++;
    if (entry.outcome?.completed_materials === true) counts.prepared_materials++;
    if (entry.application === "submitted") counts.applied++;
    if (entry.participated === true) counts.participated++;
  }
  const outcomeLabels: Record<OutcomeStage, import("@/messages/catalog").MessageKey> = { discovered_new: "Discoveries recorded by you", understood_eligibility: "Eligibility understood by you", prepared_materials: "Materials completed by you", applied: "Applications submitted by you", participated: "Participation recorded by you" };
  return (
    <section lang={locale} className="rpg-card" aria-labelledby="journal-record-summary">
      <h2 id="journal-record-summary">{t("Your record so far")}</h2>
      <p>{t("Only what you recorded on this device. Nothing here is sent anywhere.")}</p>
      {isSample && <p><StatusTag tone="warning">{t("Sample")}</StatusTag></p>}
      <p>{t("Each stage is counted separately from your current records. Submitting an application does not mean eligibility was confirmed, admission was granted, or participation happened. Counts update when you correct or remove a record.")}</p>
      <dl className="rpg-facts">
        {summary.stages.map((stage) => <div key={stage.label}>
          <dt>{uiLabel(stage.label)}</dt>
          <dd>{stage.recorded ? stage.count : t("Not recorded")}</dd>
        </div>)}
      </dl>
      <p>{t("A count of 0 means you recorded a response, but none of those records matches this stage. Not recorded means no response is recorded for that stage.")}</p>
      <section aria-labelledby="journal-outcomes" className="rpg-stack">
        <h3 id="journal-outcomes">{t("My outcomes")}</h3>
        <p>{t("These are your own records, not platform assessments.")}</p>
        <dl className="rpg-facts">{OUTCOME_STAGES.map((stage) => <div key={stage}><dt>{t(outcomeLabels[stage])}</dt><dd>{counts[stage]}</dd></div>)}</dl>
        <p>{t("This information stays on this device until you choose to share it.")}</p>
        <p className="rpg-muted">{t("Sharing is off")} · {t("You have not agreed to share outcomes.")}</p>
        <button type="button" disabled title={t("Sharing preview is not available yet.")}>{t("Review exactly what would be shared.")}</button>
      </section>
      <h3>{t("Your notes")}</h3>
      {summary.notes.length ? <ul className="rpg-list">
        {summary.notes.map((note) => <li key={note.opportunityId}>
          <h4>{findOpportunity(note.opportunityId)?.title ?? t("Opportunity no longer in the catalog")}</h4>
          <p style={{ whiteSpace: "pre-wrap" }}>{note.text}</p>
        </li>)}
      </ul> : <p>{t("Not recorded")}</p>}
    </section>
  );
}

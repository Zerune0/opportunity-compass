"use client";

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
  return (
    <section lang={locale} className="rpg-card" aria-labelledby="journal-record-summary">
      <h2 id="journal-record-summary">{t("Your record so far")}</h2>
      <p>{t("These counts come from what you recorded on this device. Sharing an anonymous summary is optional.")}</p>
      {isSample && <p><StatusTag tone="warning">{t("Sample")}</StatusTag></p>}
      <p>{t("Each stage is counted separately from your current records. Submitting an application does not mean eligibility was confirmed, admission was granted, or participation happened. Counts update when you correct or remove a record.")}</p>
      <dl className="rpg-facts">
        {summary.stages.map((stage) => <div key={stage.label}>
          <dt>{uiLabel(stage.label)}</dt>
          <dd>{stage.recorded ? stage.count : t("Not recorded")}</dd>
        </div>)}
      </dl>
      <p>{t("A count of 0 means you recorded a response, but none of those records matches this stage. Not recorded means no response is recorded for that stage.")}</p>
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

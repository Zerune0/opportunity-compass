"use client";

import { useTranslation } from "@/components/rpg/translation";

import { useId, useRef, useState, type ReactNode } from "react";
import { StatusTag } from "@/components/rpg";
import { resolveRecordDate } from "@/lib/journal";
import type { JournalEntry, JournalEvent } from "@/lib/types";
import type { MessageKey } from "@/messages/catalog";
import {
  applicationLabels,
  decisionLabels,
  eligibilityLabels,
  participationLabel,
} from "./labels";

type Action = { event: JournalEvent; label: string; primary?: boolean };

/** Records an event on a given date (already checked: a real date, not after today). */
export type RecordHandler = (event: JournalEvent, on: string) => void;

const CLEAR_CONFIRM = "Clear this record? It stays in the history as a correction.";

function Line({
  label,
  value,
  tone,
  actions,
  clearEvent,
  hint,
  shortHint,
  hasRecord,
  today,
  onRecord,
}: {
  label: string;
  value: string;
  tone: "neutral" | "success" | "warning" | "danger";
  actions: Action[];
  /** Shown only when this line has a record to clear. */
  clearEvent?: JournalEvent;
  hint?: ReactNode;
  /** One-line version of the hint, shown next to the current status (the full hint stays inside the toggle). */
  shortHint?: MessageKey;
  /** Something is recorded on this line (the toggle then reads "Change" instead of "Record"). */
  hasRecord: boolean;
  today: string;
  onRecord: RecordHandler;
}) {
  const { t, label: translateLabel } = useTranslation();
  const dateId = useId();
  const [date, setDate] = useState(today);
  const on = resolveRecordDate(date, today);
  const detailsRef = useRef<HTMLDetailsElement>(null);

  function clear() {
    if (!clearEvent || !window.confirm(t(CLEAR_CONFIRM))) return;
    onRecord(clearEvent, on);
    recorded();
  }

  /** After a record is made, fold the controls away again and leave focus on their toggle (never on a removed button). */
  function recorded() {
    const details = detailsRef.current;
    if (!details) return;
    details.open = false;
    details.querySelector<HTMLElement>("summary")?.focus();
  }

  return (
    <div className="rpg-stack">
      <dt><strong>{translateLabel(label)}</strong></dt>
      <dd className="rpg-stack">
        <span><StatusTag tone={tone}>{translateLabel(value)}</StatusTag>{shortHint && <span className="rpg-muted rpg-small"> · {t(shortHint)}</span>}</span>
        {/* The current record stays visible; the date and record buttons open on demand ("Record" / "Change"). */}
        <details ref={detailsRef} className="journal-status-change">
          <summary>{t(hasRecord ? "Change" : "Record")}<span className="sr-only">: {translateLabel(label)}</span></summary>
          <div className="rpg-stack">
            {hint && <span className="rpg-muted rpg-small">{typeof hint === "string" ? translateLabel(hint) : hint}</span>}
            <span className="rpg-row">
              <label className="rpg-field rpg-small" htmlFor={dateId}> {t("Date to record")} <input
                  id={dateId}
                  type="date"
                  value={date}
                  max={today}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
            </span>
            <span className="rpg-row">
              {actions.map((action) => (
                <button
                  key={action.event}
                  type="button"
                  className={`rpg-button ${action.primary ? "rpg-button--primary" : "rpg-button--secondary"}`}
                  onClick={() => { onRecord(action.event, on); recorded(); }}
                >
                  {translateLabel(action.label)}
                </button>
              ))}
              {clearEvent && (
                <button type="button" className="rpg-button rpg-button--secondary" onClick={clear}> {t("Clear this record")} </button>
              )}
            </span>
            {date && on !== date && (
              <span className="rpg-muted rpg-small">
                {t("That date is in the future or not a valid date, so {today} (today) will be used.", { today })}
              </span>
            )}
          </div>
        </details>
      </dd>
    </div>
  );
}

/** The four independent things a student records. Each is shown and recorded on its own line. */
export function StatusLines({
  entry,
  today,
  onRecord,
}: {
  entry: JournalEntry;
  today: string;
  onRecord: RecordHandler;
}) {
  const { t, locale } = useTranslation();
  const notSubmitted = entry.application !== "submitted";
  const afterSubmissionHint = notSubmitted ? "Usually only happens after you submit." : undefined;

  const applicationActions: Action[] =
    entry.application === "preparing"
      ? [
          { event: "submitted", label: "Record: I submitted", primary: true },
          { event: "withdrawn", label: "Record: I withdrew" },
        ]
      : entry.application === "submitted"
        ? [
            { event: "submitted", label: "Change the submission date" },
            { event: "withdrawn", label: "Record: I withdrew" },
            { event: "reopened", label: "I haven't submitted (back to preparing)" },
          ]
        : [{ event: "reopened", label: "Reopen: back to preparing", primary: true }];

  const applicationValue =
    entry.application === "submitted" && entry.submitted_on
      ? t("Submitted on {date}", { date: entry.submitted_on })
      : applicationLabels[entry.application];

  const eligibilityActions: Action[] = ([
    { event: "eligibility_confirmed", label: "Record: organizer confirmed" },
    { event: "eligibility_rejected", label: "Record: organizer said not eligible" },
  ] as Action[]).filter((a) =>
    !(a.event === "eligibility_confirmed" && entry.eligibility_confirmation === "confirmed") &&
    !(a.event === "eligibility_rejected" && entry.eligibility_confirmation === "rejected"));

  const decisionActions: Action[] = ([
    { event: "admitted", label: "Record: admitted" },
    { event: "not_admitted", label: "Record: not admitted" },
  ] as Action[]).filter((a) => a.event !== entry.decision);

  const participationActions: Action[] = ([
    { event: "participated", label: "Record: I took part" },
    { event: "did_not_participate", label: "Record: I did not take part" },
  ] as Action[]).filter((a) =>
    !(a.event === "participated" && entry.participated === true) &&
    !(a.event === "did_not_participate" && entry.participated === false));

  return (
    <section lang={locale} className="rpg-stack" aria-label={t("What you have recorded")}>
      <p className="rpg-small"> {t("Submitting is not the same as being confirmed eligible, being admitted, or taking part. Each line is recorded separately, by you. You can pick an earlier date if something happened before today, and clear a record you made by mistake.")} </p>
      <dl className="rpg-facts rpg-facts--wide">
        <Line
          label={t("Your application")}
          hasRecord={entry.application !== "preparing"}
          value={applicationValue}
          tone={entry.application === "submitted" ? "success" : entry.application === "withdrawn" ? "danger" : "neutral"}
          actions={applicationActions}
          hint={entry.application === "withdrawn" ? "You recorded that you withdrew. You can reopen it at any time." : undefined}
          shortHint={entry.application === "withdrawn" ? "journal.hint.withdrawn_short" : undefined}
          today={today}
          onRecord={onRecord}
        />
        <Line
          label={t("Eligibility confirmed by the organizer")}
          hasRecord={entry.eligibility_confirmation !== "unconfirmed"}
          value={eligibilityLabels[entry.eligibility_confirmation]}
          tone={entry.eligibility_confirmation === "confirmed" ? "success" : entry.eligibility_confirmation === "rejected" ? "danger" : "neutral"}
          actions={eligibilityActions}
          clearEvent={entry.eligibility_confirmation !== "unconfirmed" ? "eligibility_cleared" : undefined}
          hint={afterSubmissionHint}
          shortHint={notSubmitted ? "journal.hint.after_submit_short" : undefined}
          today={today}
          onRecord={onRecord}
        />
        <Line
          label={t("Admission decision")}
          hasRecord={entry.decision !== "pending"}
          value={decisionLabels[entry.decision]}
          tone={entry.decision === "admitted" ? "success" : entry.decision === "not_admitted" ? "danger" : "neutral"}
          actions={decisionActions}
          clearEvent={entry.decision !== "pending" ? "decision_cleared" : undefined}
          hint={afterSubmissionHint}
          shortHint={notSubmitted ? "journal.hint.after_submit_short" : undefined}
          today={today}
          onRecord={onRecord}
        />
        <Line
          label={t("Participation")}
          hasRecord={entry.participated !== null}
          value={participationLabel(entry.participated)}
          tone={entry.participated === true ? "success" : entry.participated === false ? "warning" : "neutral"}
          actions={participationActions}
          clearEvent={entry.participated !== null ? "participation_cleared" : undefined}
          today={today}
          onRecord={onRecord}
        />
      </dl>
    </section>
  );
}

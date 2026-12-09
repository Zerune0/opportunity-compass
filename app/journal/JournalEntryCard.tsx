"use client";

import { useTranslation } from "@/components/rpg/translation";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { QuestCard, StatusTag } from "@/components/rpg";
import { evidenceCoveringTask, resolveRecordDate } from "@/lib/journal";
import { alreadyCoveredReason } from "@/lib/path";
import { getJournalEntry, recordJournalEvent, removeJournalEntry, toggleJournalTask, upsertJournalEntry } from "@/lib/store";
import { journalOfficialUrl } from "@/lib/official-link";
import { CONNECT_POST_TAG, ORGANIZER_DEMO_JOURNAL_NOTE, ORGANIZER_DEMO_TAG, sampleOrigin } from "@/lib/sample-origin";
import type { JournalEntry, JournalEvent, Opportunity, StudentProfile, ViewPreference } from "@/lib/types";
import { translateEngineText } from "@/messages/engine";
import { FeedbackForm } from "./FeedbackForm";
import { StatusLines } from "./StatusLines";
import { eventLabels } from "./labels";
import { JournalTaskTitle, splitTaskTitle, SUGGESTED_TASK_MARKER } from "../quests/journal-task-title";

/** Events that usually only happen after an application is submitted. */
const AFTER_SUBMISSION: readonly JournalEvent[] = [
  "eligibility_confirmed",
  "eligibility_rejected",
  "admitted",
  "not_admitted",
];

type Props = {
  entry: JournalEntry;
  opportunity: Opportunity | undefined;
  profileId: string;
  /**
   * The student's profile. A task whose preparation step their evidence already covers (the step the Adventure Map
   * shows as skipped) is shown as covered instead of "Not done", with the same reason the map gives.
   */
  profile?: StudentProfile | null;
  today: string;
  onChange: () => void;
  /** Classic (default) is the plain card; Adventure is a quest card with the same content and controls. */
  view?: ViewPreference;
};

export function JournalEntryCard({ entry, opportunity, profileId, profile, today, onChange, view = "classic" }: Props) {
  const { t, label: ui, locale } = useTranslation();
  const title = opportunity?.title ?? entry.opportunity_id;
  // Sample / user-posted records and placeholder addresses (example.com) are never shown as an official page.
  const officialUrl = journalOfficialUrl(opportunity, entry.official_url);
  const headingId = `journal-entry-${entry.id}`;
  const [editingTask, setEditingTask] = useState<string>();
  const [taskMessage, setTaskMessage] = useState<"saved" | "failed">();

  function saveTask(event: FormEvent<HTMLFormElement>, taskId: string) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("taskTitle") ?? "").trim();
    const current = getJournalEntry(profileId, entry.opportunity_id);
    const task = current?.tasks.find(item => item.id === taskId);
    if (!current || !task || !value) {
      setTaskMessage("failed");
      return;
    }
    const nextTitle = splitTaskTitle(task.title).suggested ? value + SUGGESTED_TASK_MARKER : value;
    upsertJournalEntry({
      ...current,
      tasks: current.tasks.map(item => item.id === taskId ? { ...item, title: nextTitle } : item),
    });
    const saved = getJournalEntry(profileId, entry.opportunity_id)?.tasks.some(item => item.id === taskId && item.title === nextTitle);
    setTaskMessage(saved ? "saved" : "failed");
    if (saved) {
      setEditingTask(undefined);
      onChange();
      document.getElementById(`${headingId}-toggle-${taskId}`)?.focus();
    }
  }

  function record(event: JournalEvent, chosenDate: string) {
    // Never record a future date: the date input has max = today, and anything else falls back to today.
    const on = resolveRecordDate(chosenDate, today);
    // Guide, never block: offer to also record the submission, but record the event either way.
    if (AFTER_SUBMISSION.includes(event) && entry.application === "preparing") {
      const dateText = on === today ? t("today ({date})", { date: today }) : on;
      const alsoSubmitted = window.confirm(
        t("You have not recorded a submission for this quest yet. Also record a submission dated {date}? Choose Cancel to record only this event; you can record the submission separately with its own button.", { date: dateText }),
      );
      if (alsoSubmitted) recordJournalEvent(profileId, entry.opportunity_id, "submitted", on);
    }
    recordJournalEvent(profileId, entry.opportunity_id, event, on);
    onChange();
  }

  function toggleTask(taskId: string, done: boolean) {
    toggleJournalTask(profileId, entry.opportunity_id, taskId, done, today);
    onChange();
  }

  function remove() {
    if (!window.confirm(t('Remove "{title}" from your Quest Journal? Its history and tasks will be deleted. Your materials are kept.', { title }))) return;
    removeJournalEntry(profileId, entry.opportunity_id);
    onChange();
  }

  const titleText = opportunity ? <Link href={`/quests/${encodeURIComponent(entry.opportunity_id)}`} lang="en">{title}</Link> : <span lang="en">{title}</span>;

  const sampleNote = opportunity?.source_tier === "user_posted" ? (
    <p className="rpg-row"><StatusTag tone="warning">{ui(sampleOrigin(opportunity) === "organizer_demo" ? ORGANIZER_DEMO_TAG : CONNECT_POST_TAG)}</StatusTag></p>
  ) : opportunity?.is_sample && (
    <p className="rpg-row"><StatusTag tone="warning">{t("Sample")}</StatusTag><span>{t("This is a sample opportunity, not a verified one.")}</span></p>
  );

  const deadline = opportunity ? (
    <p> {t("Deadline:")} {opportunity.deadline ?? t("Unknown, check the official page")}
      {opportunity.deadline_note ? <> (<span lang="en">{opportunity.deadline_note}</span>)</> : ""}
    </p>
  ) : (
    <p><StatusTag tone="warning">{t("Not in catalog")}</StatusTag> {t("This opportunity is no longer in the catalog.")}</p>
  );

  const noOfficialPage = (
    <p className="rpg-muted">
      {opportunity?.source_tier === "user_posted"
        ? sampleOrigin(opportunity) === "organizer_demo"
          ? ui(ORGANIZER_DEMO_JOURNAL_NOTE)
          : t("This is a sample record posted in this browser. It has no official page.")
        : opportunity
          ? t("This is a sample record. It has no official page.")
          : t("No official page is on record for this entry.")}
    </p>
  );

  const statusLines = <StatusLines entry={entry} today={today} onRecord={record} />;

  const rest = <>
      <section aria-labelledby={`${headingId}-tasks`} className="rpg-stack">
        <h4 id={`${headingId}-tasks`}>{t("Tasks")}</h4>
        <p className="rpg-muted rpg-small">{t("Ticking a task is your own note. It does not add evidence to your Skill Passport.")}</p>
        {entry.tasks.length === 0 ? (
          <p className="rpg-muted">{t("The catalog lists no preparation steps for this opportunity yet. Check the official page for what to prepare.")}</p>
        ) : (
          <ul className="rpg-list">
            {entry.tasks.map((task) => {
              const covering = opportunity ? evidenceCoveringTask(profile, opportunity, task) : [];
              // The map's own skip reason (lib/path alreadyCoveredReason), translated the same way.
              const coveredText = covering.length > 0 ? translateEngineText(locale, alreadyCoveredReason(covering)) : null;
              return (
                <li key={task.id} data-covered={coveredText ? "true" : undefined}>
                  <div className="rpg-row journal-task-actions">
                  <label className="rpg-check">
                    <input type="checkbox" checked={task.done} onChange={(event) => toggleTask(task.id, event.target.checked)} />
                    <span><JournalTaskTitle title={task.title} /></span>
                    <span className="rpg-muted rpg-small">{task.done ? (task.done_on ? t("Done on {date}", { date: task.done_on }) : t("Done"))
                      : coveredText ? <><StatusTag tone="success">{t("journal.task.coveredByEvidence")}</StatusTag> {coveredText}</> : t("Not done")}</span>
                  </label>
                  <button type="button" id={`${headingId}-toggle-${task.id}`} className="v2-outline-button" aria-label={t("arcade.journal.editTask", { title: splitTaskTitle(task.title).title })}
                    aria-expanded={editingTask === task.id} aria-controls={`${headingId}-edit-${task.id}`}
                    onClick={() => {
                      setTaskMessage(undefined);
                      setEditingTask(current => current === task.id ? undefined : task.id);
                    }}>{t("Edit")}</button>
                  </div>
                  <div id={`${headingId}-edit-${task.id}`} hidden={editingTask !== task.id}>
                    {editingTask === task.id && <form className="rpg-row journal-task-edit" onSubmit={event => saveTask(event, task.id)}>
                      <label className="rpg-field">{t("arcade.journal.taskTitle")}
                        <input name="taskTitle" defaultValue={splitTaskTitle(task.title).title} maxLength={180} required />
                      </label>
                      <button type="submit" className="v2-primary-button">{t("Save changes")}</button>
                    </form>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {taskMessage && <p role="status">{t(taskMessage === "saved" ? "arcade.journal.taskSaved" : "arcade.journal.taskFailed")}</p>}
      </section>

      <details>
        <summary>{t("History ({count})", { count: entry.history.length })}</summary>
        <p className="rpg-small">{t("Shown in the order you recorded them. The date on each line is the date you gave.")}</p>
        <ol className="rpg-list">
          {entry.history.map((item, index) => (
            <li key={`${item.event}-${item.on}-${index}`}>
              <time dateTime={item.on}>{item.on}</time> · {ui(eventLabels[item.event])}
            </li>
          ))}
        </ol>
      </details>

      <FeedbackForm entry={entry} today={today} onChange={onChange} />

      <div className="rpg-row">
        <button type="button" className="rpg-button rpg-button--secondary" onClick={remove}> {t("Remove from Journal")} </button>
      </div>
  </>;

  // The header, status controls and feedback keep their positions when only the view changes.
  return (
    <QuestCard lang={locale} aria-labelledby={headingId} className={view === "adventure" ? "rpg-quest-card" : ""}>
      <header className={view === "adventure" ? "rpg-quest-card__head" : "rpg-stack"}>
        <h3 id={headingId}>{titleText}</h3>
        {sampleNote}
        {deadline}
        {officialUrl ? (
          <p className={view === "adventure" ? "rpg-row" : undefined}>
            <a className={view === "adventure" ? "rpg-button rpg-button--primary" : undefined}
              href={officialUrl} target="_blank" rel="noopener noreferrer">{t("Official page (opens in a new tab)")}</a>
            {" "}<span>{t("You can apply there directly at any time.")}</span>
          </p>
        ) : noOfficialPage}
      </header>
      <div className={view === "adventure" ? "rpg-quest-card__status" : undefined}>{statusLines}</div>
      {rest}
    </QuestCard>
  );
}

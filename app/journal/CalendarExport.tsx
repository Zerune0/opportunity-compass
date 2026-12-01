"use client";

import { useTranslation } from "@/components/rpg/translation";

import { useId, useState } from "react";
import { buildDeadlineCalendar, type CalendarItem, type CalendarSkipped } from "@/lib/calendar";
import { localToday } from "./labels";

const FILE_NAME = "opportunity-compass-deadlines.ics";

/** "No deadline event for: …", noting quests whose program dates are still in the file. */
function noDeadlineNote(skipped: CalendarSkipped[], programIncluded: string[], t: ReturnType<typeof useTranslation>["t"]): string {
  const names = skipped.map((s) =>
    programIncluded.includes(s.opportunity_id) ? t("{title} (program dates are included)", { title: s.title }) : s.title,
  );
  return t("No deadline event for: {titles}. The catalog lists no usable deadline for these.", { titles: names.join("; ") });
}

type Props = {
  /** Active (not withdrawn) quests that are in the catalog, in Journal order. */
  items: CalendarItem[];
  /** Today's date, already read after mount by the Journal page. */
  today: string;
};

/** Download the Journal's deadlines as an .ics file, and print the plan. Everything stays on this device. */
export function CalendarExport({ items, today }: Props) {
  const { t, locale } = useTranslation();
  const [includeProgram, setIncludeProgram] = useState(false);
  const [downloaded, setDownloaded] = useState<{ result: ReturnType<typeof buildDeadlineCalendar>; includeProgram: boolean } | null>(null);
  const checkboxId = useId();
  const helpId = useId();

  const preview = buildDeadlineCalendar(items, { generatedOn: today, includeProgramDates: includeProgram });
  const canExport = preview.included.length > 0 || preview.program_included.length > 0;
  const noDeadline = preview.skipped.filter((s) => s.reason !== "withdrawn");

  function download() {
    const result = buildDeadlineCalendar(items, { generatedOn: localToday(), includeProgramDates: includeProgram });
    if (result.included.length === 0 && result.program_included.length === 0) return;
    const blob = new Blob([result.ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = FILE_NAME;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Give the browser a moment to start the download before releasing the URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setDownloaded({ result, includeProgram });
  }

  return (
    <section lang={locale} className="rpg-card print:hidden" aria-labelledby="journal-export">
      <h3 id="journal-export">{t("Calendar and print")}</h3>
      <p className="rpg-small" id={helpId}> {t("This creates a file on your device. Nothing is sent anywhere. Open it with your calendar app; add your own reminders there. Deadlines can change — confirm on the official page.")} </p>
      <p className="rpg-small"> {t("Each deadline is an all-day event. Any listed deadline time (for example a time zone) is written in the event notes, not as the event time. The file has no reminders.")} </p>
      <label htmlFor={checkboxId} className="rpg-row">
        <input
          id={checkboxId}
          type="checkbox"
          checked={includeProgram}
          onChange={(event) => setIncludeProgram(event.target.checked)}
        />
        <span>{t("Also include program dates when the catalog lists them")}</span>
      </label>
      <div className="rpg-row">
        <button
          type="button"
          className="rpg-button rpg-button--primary"
          onClick={download}
          disabled={!canExport}
          aria-describedby={helpId}
        > {t("Add deadlines to my calendar (.ics)")} </button>
        <button type="button" className="rpg-button rpg-button--secondary" onClick={() => window.print()}> {t("Print this plan")} </button>
      </div>
      {!canExport && (
        <p className="rpg-small">
          {items.length === 0
            ? t("No active quests from the catalog to export.")
            : t("None of your active quests has a deadline listed in the catalog, so there is nothing to put in a calendar file.")}
        </p>
      )}
      {canExport && noDeadline.length > 0 && (
        <p className="rpg-small">
          {noDeadlineNote(noDeadline, preview.program_included, t)}
        </p>
      )}
      <p role="status" className="rpg-small">{downloaded && <>
        {t("Created {file} with {count} deadlines.", { file: FILE_NAME, count: downloaded.result.included.length })}
        {downloaded.includeProgram && <> {t("Included {count} program periods.", { count: downloaded.result.program_included.length })}</>}
        {downloaded.result.skipped.some((item) => item.reason !== "withdrawn") && <> {noDeadlineNote(downloaded.result.skipped.filter((item) => item.reason !== "withdrawn"), downloaded.result.program_included, t)}</>}
      </>}</p>
    </section>
  );
}

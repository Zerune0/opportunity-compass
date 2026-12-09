"use client";

import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { ArcadeIcon } from "@/components/rpg/ArcadeIcon";
import { InfoTip } from "@/components/rpg/InfoTip";
import { profileDisplayName } from "@/components/rpg/profile-labels";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { QuestCard, RpgButton, StatusTag } from "@/components/rpg";
import { useTranslation } from "@/components/rpg/translation";
import type { MessageKey } from "@/messages/catalog";
import { backupText } from "@/messages/backup";
import {
  MAX_BACKUP_BYTES,
  applyBackup,
  collectBackupData,
  downloadBackup,
  parseBackup,
  summarizeBackup,
  type BackupFile,
  type BackupSummary,
} from "@/lib/backup";
import { clearAll } from "@/lib/store";
import { clearOfflineCaches, offlineQuestIds, syncSavedQuestCache } from "@/lib/pwa-cache";
import { cloudConfigured } from "@/lib/auth/cloud-config";
import Link from "next/link";

/** Local calendar date as YYYY-MM-DD. */
function localToday(): string {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

type Row = { key: keyof BackupSummary; labelKey: MessageKey; sample?: boolean };

/** One row per kind of stored data. Rows marked sample hold local demo data only. */
const ROWS: Row[] = [
  { key: "evidence", labelKey: "data.row.evidence" },
  { key: "saved_opportunities", labelKey: "data.row.saved_opportunities" },
  { key: "journal_entries", labelKey: "data.row.journal_entries" },
  { key: "materials", labelKey: "data.row.materials" },
  { key: "plan_snapshots", labelKey: "data.row.plan_snapshots" },
  { key: "user_posted_opportunities", labelKey: "data.row.user_posted_opportunities", sample: true },
  { key: "share_settings", labelKey: "data.row.share_settings" },
  { key: "invitations", labelKey: "data.row.invitations", sample: true },
  { key: "grants", labelKey: "data.row.grants", sample: true },
];

function profileLabel(summary: BackupSummary, t: (key: MessageKey, values?: Record<string, string | number>) => string): string {
  if (!summary.has_profile) return t("data.none");
  return summary.profile_name ? t("data.yes_name", { name: profileDisplayName(summary.profile_name, t) }) : t("data.yes");
}

function SampleTag() {
  const { t } = useTranslation();
  return <StatusTag tone="warning">{t("data.sample")}</StatusTag>;
}

type Pending = { fileName: string; backup: BackupFile; warnings: string[] };
type Notice = { key: MessageKey; values?: Record<string, string | number> } | { raw: string; suffix?: MessageKey };

export function YourData() {
  const { t, locale } = useTranslation();
  const [current, setCurrent] = useState<BackupSummary>();
  const [lastRecordDate, setLastRecordDate] = useState<string>();
  const [exportMessage, setExportMessage] = useState<Notice | null>(null);
  const [importMessage, setImportMessage] = useState<Notice | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<Notice | null>(null);
  const [exportTooLarge, setExportTooLarge] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [fileName, setFileName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  /** Clear the file picker so choosing the same file again fires a change event. */
  function resetFileInput() {
    if (fileInput.current) fileInput.current.value = "";
  }

  // Browser-only: re-read localStorage after every write so the page shows what is stored.
  const refresh = useCallback(() => {
    const data = collectBackupData();
    setCurrent(summarizeBackup({ data }));
    const dates = [
      ...(data.profile?.evidence ?? []).map(item => item?.added_on),
      ...data.journal.flatMap(entry => [entry.added_on, entry.submitted_on, ...entry.history.map(item => item.on), ...entry.tasks.map(task => task.done_on)]),
      ...data.share_settings.map(settings => settings.updated_on),
      ...data.plan_snapshots.map(snapshot => snapshot.taken_on),
    ];
    setLastRecordDate(dates.filter((date): date is string => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)).sort().at(-1));
  }, []);

  useEffect(() => {
    const initialRead = window.setTimeout(refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(initialRead);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [refresh]);

  function exportData() {
    const result = downloadBackup(localToday());
    if (result.ok) {
      setExportTooLarge(result.too_large);
      setExportMessage({ key: "data.export.started", values: { name: result.file_name } });
    } else {
      setExportTooLarge(false);
      setExportMessage({ key: "data.export.error" });
    }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setFileName(file?.name ?? "");
    setPending(null);
    if (!file) {
      setImportMessage(null);
      return;
    }
    if (file.size > MAX_BACKUP_BYTES) {
      input.value = "";
      setImportMessage({ key: "data.import.too_large" });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setImportMessage({ key: "data.import.read_error" });
      return;
    } finally {
      // The file has been read (or failed); clear the picker so the same file can be chosen again.
      input.value = "";
    }
    const result = parseBackup(text);
    if (!result.ok) {
      setImportMessage({ raw: result.error, suffix: "data.import.nothing_changed" });
      return;
    }
    setPending({ fileName: file.name, backup: result.backup, warnings: result.warnings });
    setImportMessage({ key: "data.import.checked" });
  }

  function replaceData() {
    if (!pending) return;
    if (!window.confirm(t("data.import.confirm"))) return;
    const result = applyBackup(pending.backup);
    // The previous data's saved-quest pages leave the offline cache; the imported saved list is cached afresh.
    void clearOfflineCaches().then(() => syncSavedQuestCache(offlineQuestIds()));
    refresh();
    resetFileInput();
    if (!result.ok) {
      setImportMessage({ raw: result.error });
      return;
    }
    setPending(null);
    setFileName("");
    setImportMessage({ key: "data.import.done", values: { name: pending.fileName } });
  }

  function deleteAll() {
    if (!window.confirm(t("data.delete.confirm"))) return;
    clearAll();
    void clearOfflineCaches();
    setPending(null);
    refresh();
    setDeleteMessage({ key: "data.delete.done" });
  }

  const incoming = pending ? summarizeBackup(pending.backup) : null;
  const noticeText = (notice: Notice | null) => !notice ? "" : "raw" in notice ? `${backupText(locale, notice.raw)}${notice.suffix ? ` ${t(notice.suffix)}` : ""}` : t(notice.key, notice.values);

  return (
    <div className="arcade-screen arcade-ground rpg-stack" lang={locale}>
      <ArcadeHeading icon="data" title={t("data.title")}
        description={<>{cloudConfigured() ? t("data.intro.cloud_short") : t("data.intro.local_short")}<InfoTip label={t("data.intro.tip")}>{cloudConfigured() ? t("data.intro.cloud") : t("data.intro.local")}</InfoTip></>} />
      <div className="rpg-stack data-workspace">
      <QuestCard aria-labelledby="stored-title">
        <h2 id="stored-title"><ArcadeIcon name="searchBars" />{t("data.stored.title")}</h2>
        {current === undefined ? (
          <p className="rpg-muted">{t("data.stored.loading")}</p>
        ) : (
          <dl className="rpg-facts data-overview-facts">
            <div>
              <dt>{t("data.profile")}</dt>
              <dd>{profileLabel(current, t)} {current.profile_is_sample && <SampleTag />}</dd>
            </div>
            {ROWS.filter(row => row.key === "evidence" || row.key === "journal_entries").map((row) => (
              <div key={row.key}>
                <dt>{t(row.labelKey)}</dt>
                <dd>{current[row.key] as number} {row.sample && <SampleTag />}</dd>
              </div>
            ))}
            <div><dt>{t("arcade.data.lastRecorded")}</dt><dd>{lastRecordDate ? <time dateTime={lastRecordDate}>{lastRecordDate}</time> : t("Not recorded")}</dd></div>
          </dl>
        )}
        {current && <details className="data-more">
          <summary>{t("arcade.data.more")}</summary>
          <dl className="rpg-facts data-overview-facts">
            {ROWS.filter(row => row.key !== "evidence" && row.key !== "journal_entries").map(row => (
              <div key={row.key}><dt>{t(row.labelKey)}</dt><dd>{current[row.key] as number} {row.sample && <SampleTag />}</dd></div>
            ))}
          </dl>
        </details>}
        <p className="rpg-small rpg-muted">{t("data.sample_note")}</p>
      </QuestCard>

      <div className="data-actions">
      <QuestCard aria-labelledby="export-title">
        <h2 id="export-title">{t("data.export.title")}</h2>
        <p>{t("data.export.intro")}</p>
        <RpgButton onClick={exportData}><ArcadeIcon name="download" />{t("data.export.button")}</RpgButton>
        <p role="status" className="rpg-small">{noticeText(exportMessage)}</p>
        <p role="status" className="rpg-small">
          {exportTooLarge ? t("data.export.too_large") : ""}
        </p>
      </QuestCard>

      <QuestCard aria-labelledby="import-title">
        <h2 id="import-title"><ArcadeIcon name="upload" />{t("data.import.title")}</h2>
        <p>{t("data.import.intro")}</p>
        <div className="rpg-row data-file-control">
          <label className="v2-outline-button data-file-picker">
            <ArcadeIcon name="upload" /><span aria-hidden="true">{t("v22.data.choose")}</span>
            <input ref={fileInput} type="file" accept="application/json,.json" aria-label={`${t("v22.data.choose")} · ${t("data.import.file")}`}
              aria-describedby="data-file-name" onChange={chooseFile} />
          </label>
          <span id="data-file-name" className="rpg-small rpg-muted">{fileName ? <bdi>{fileName}</bdi> : t("v22.data.none")}</span>
        </div>
        <p role="status" className="rpg-small">{noticeText(importMessage)}</p>
        {pending && incoming && (
          <div className="rpg-stack">
            <p>
              <strong>{t("data.import.replaces")}</strong>
            </p>
            <table className="rpg-classic-table">
              <caption>
                {pending.fileName}
                {pending.backup.exported_on ? t("data.import.exported_on", { date: pending.backup.exported_on }) : ""}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t("data.import.column.data")}</th>
                  <th scope="col">{t("data.import.column.browser")}</th>
                  <th scope="col">{t("data.import.column.file")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{t("data.profile")}</th>
                  <td data-label={t("data.import.column.browser")}>
                    {current ? profileLabel(current, t) : t("data.unknown")} {current?.profile_is_sample && <SampleTag />}
                  </td>
                  <td data-label={t("data.import.column.file")}>
                    {profileLabel(incoming, t)} {incoming.profile_is_sample && <SampleTag />}
                  </td>
                </tr>
                {ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {t(row.labelKey)} {row.sample && <SampleTag />}
                    </th>
                    <td data-label={t("data.import.column.browser")}>{current ? (current[row.key] as number) : t("data.unknown")}</td>
                    <td data-label={t("data.import.column.file")}>{incoming[row.key] as number}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pending.warnings.length > 0 && (
              <div className="rpg-stack">
                <h3>{t("data.import.problems")}</h3>
                <p className="rpg-small">{t("data.import.problems_note")}</p>
                <ul className="rpg-list">
                  {pending.warnings.map((warning) => (
                    <li key={warning}>{backupText(locale, warning)}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="rpg-row">
              <RpgButton variant="secondary" onClick={replaceData}>{t("data.import.replace")}</RpgButton>
              <RpgButton
                variant="secondary"
                onClick={() => {
                  setPending(null);
                  resetFileInput();
                  setImportMessage({ key: "data.import.cancelled" });
                }}
              >
                {t("data.import.cancel")}
              </RpgButton>
            </div>
          </div>
        )}
      </QuestCard>
      </div>

      <QuestCard className="data-danger" aria-labelledby="delete-title">
        <h2 id="delete-title"><ArcadeIcon name="trash" />{t("data.delete.title")}</h2>
        <p>{t("data.delete.intro")} <StatusTag tone="danger">{t("data.delete.irreversible")}</StatusTag></p>
        <RpgButton variant="danger" onClick={deleteAll}>{t("data.delete.button")}</RpgButton>
        <p role="status" className="rpg-small">{noticeText(deleteMessage)}</p>
      </QuestCard>

      {cloudConfigured() ? (
        <QuestCard>
          <h2>{t("data.cloud.title")}</h2>
          <p><Link href="/account">{t("data.cloud.link")}</Link>{t("data.cloud.after")}</p>
        </QuestCard>
      ) : (
        <QuestCard><h2>{t("data.cloudAccount")}</h2><p>{t("data.cloudUnavailable")}</p></QuestCard>
      )}

      <p className="rpg-small rpg-muted">{t("data.backup_note")}</p>
      </div>
    </div>
  );
}

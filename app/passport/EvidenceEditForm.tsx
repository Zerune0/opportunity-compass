"use client";

import { useTranslation } from "@/components/rpg/translation";

import { useState, type FormEvent } from "react";
import { RpgButton } from "@/components/rpg";
import { updateEvidence } from "@/lib/store";
import type { EvidenceItem } from "@/lib/types";
import { isHttpUrl, kindLabel, kinds, parseSkills, statusLabels, studentStatuses, toStudentStatus } from "./evidence-shared";
import { StatusHelp } from "./StatusHelp";

type Props = {
  id: string;
  item: EvidenceItem;
  /** Called after a successful write; `message` is announced by the card. */
  onSaved: (message: string) => void;
  onCancel: () => void;
};

export function EvidenceEditForm({ id, item, onSaved, onCancel }: Props) {
  const { t, label: uiLabel, locale } = useTranslation();
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    const url = String(data.get("url") ?? "").trim();
    const kind = kinds.find((value) => value === data.get("kind"));
    if (!title || !kind || (url && !isHttpUrl(url))) {
      setError("Enter a title, select a type, and use an HTTP or HTTPS link.");
      return;
    }
    const statusValue = data.get("status");
    const skills = parseSkills(String(data.get("skills") ?? ""));
    const description = String(data.get("description") ?? "").trim() || null;
    const changedContent = title !== item.title || kind !== item.kind ||
      JSON.stringify(skills) !== JSON.stringify(item.skills) ||
      (url || null) !== (item.url ?? null) || description !== (item.description ?? null);
    const updated = updateEvidence(item.id, {
      title,
      kind,
      skills,
      // An earlier review cannot attest to content the student has since changed.
      status: statusValue === "reviewed" && item.status === "reviewed" && !changedContent ? "reviewed" :
        statusValue === "reviewed" ? "unverified" : toStudentStatus(statusValue),
      url: url || null,
      description,
    });
    if (!updated) {
      setError("Could not save the changes in this browser.");
      return;
    }
    onSaved("Changes saved.");
  }

  return (
    <form lang={locale} id={id} className="rpg-stack rpg-evidence-form" onSubmit={submit} aria-label={t("Edit evidence: {title}", { title: item.title })}>
      <label>{t("Title")} <input name="title" required defaultValue={item.title} /></label>
      <label>{t("Type")} <select name="kind" defaultValue={item.kind}>
        {kinds.map((kind) => <option key={kind} value={kind}>{uiLabel(kindLabel(kind))}</option>)}
      </select></label>
      <label>{t("Skills, separated by commas")} <input name="skills" defaultValue={item.skills.join(", ")} /></label>
      <label>{t("Status")} <select name="status" defaultValue={item.status}>
        {studentStatuses.map((status) => <option key={status} value={status}>{uiLabel(statusLabels[status])}</option>)}
        {item.status === "reviewed" && <option value="reviewed">{t("{status} (keep as is)", { status: uiLabel(statusLabels.reviewed) })}</option>}
      </select></label>
      <StatusHelp />
      <label>{t("Link")} <input name="url" type="url" defaultValue={item.url ?? ""} /></label>
      <label>{t("Description")} <textarea name="description" defaultValue={item.description ?? ""} /></label>
      <div className="rpg-row">
        <RpgButton type="submit">{t("Save changes")}</RpgButton>
        <RpgButton type="button" variant="secondary" onClick={onCancel}>{t("Cancel")}</RpgButton>
      </div>
      {error && <p role="alert">{uiLabel(error)}</p>}
    </form>
  );
}

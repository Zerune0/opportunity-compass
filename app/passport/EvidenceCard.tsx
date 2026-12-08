"use client";

import { ArcadeIcon } from "@/components/rpg/ArcadeIcon";
import { useTranslation } from "@/components/rpg/translation";
import { evidenceDescription, evidenceTitle, skillLabel } from "@/components/rpg/profile-labels";

import { useId, useRef, useState } from "react";
import { QuestCard, RpgButton, StatusTag } from "@/components/rpg";
import type { EvidenceItem, ViewPreference } from "@/lib/types";
import { EvidenceEditForm } from "./EvidenceEditForm";
import { EvidenceLinks } from "./EvidenceLinks";
import { isHttpUrl, kindLabel, statusLabels, type LinkContext } from "./evidence-shared";

type Props = {
  item: EvidenceItem;
  ctx: LinkContext | undefined;
  /** Re-read storage after a write. */
  onChange: () => void;
  onDelete: (item: EvidenceItem) => void;
  /** Classic (default) is a plain card; Adventure is an inventory slot with the same controls. */
  view?: ViewPreference;
};

export function EvidenceCard({ item, ctx, onChange, onDelete, view = "classic" }: Props) {
  const { t, label: uiLabel, locale } = useTranslation();
  const editId = useId();
  const detailId = useId();
  const [expanded, setExpanded] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");

  function closeEditor(text: string) {
    setEditing(false);
    setMessage(text);
    editButton.current?.focus();
  }

  // The details and controls are the same in both views; only the card's head and frame differ.
  const body = <>
      {item.skills.length > 0 && <p className="rpg-row">{item.skills.map((skill) => <span key={skill} className="rpg-tag rpg-tag--success">{skillLabel(skill, t)}</span>)}</p>}
      {item.description && <p>{evidenceDescription(item, t)}</p>}
      {item.url && isHttpUrl(item.url) && <p><a href={item.url}>{t("View attached evidence")}</a></p>}
      {/* Plain button with RpgButton's classes: RpgButton does not forward refs, and focus returns here after editing. */}
      <button ref={editButton} type="button" className="rpg-button rpg-button--secondary" aria-expanded={editing} aria-controls={editId}
        aria-label={t("Edit evidence: {title}", { title: evidenceTitle(item, t) })} onClick={() => { setEditing((value) => !value); setMessage(""); }}>{t("Edit")}</button>
      {editing && <EvidenceEditForm id={editId} item={item}
        onSaved={(text) => { onChange(); closeEditor(text); }}
        onCancel={() => closeEditor("")} />}
      <p role="status" className="rpg-small">{uiLabel(message)}</p>
      {ctx && <EvidenceLinks item={item} ctx={ctx} onChange={onChange} />}
      <RpgButton type="button" variant="secondary" onClick={() => onDelete(item)}>{t("Delete evidence: {title}", { title: evidenceTitle(item, t) })}</RpgButton>
  </>;

  if (view === "adventure") return (
    <QuestCard lang={locale} className="rpg-slot">
      <div className="evidence-row">
        <span className="evidence-row__icon"><ArcadeIcon name={item.kind === "course" ? "code" : item.kind === "project" ? "searchBars" : "file"} /></span>
        <div className="evidence-row__copy">
          <h3>{evidenceTitle(item, t)}</h3>
          <p className="rpg-slot__meta">
            <span className="rpg-slot__kind">{uiLabel(kindLabel(item.kind))}</span>
            <StatusTag tone={item.status === "unverified" ? "warning" : item.status === "evidence_attached" ? "success" : "neutral"}>{uiLabel(statusLabels[item.status])}</StatusTag>
          </p>
        </div>
        <time className="rpg-small evidence-row__date" dateTime={item.added_on}>{item.added_on}</time>
        <button type="button" className="arcade-icon-button" aria-controls={detailId} aria-expanded={expanded}
          aria-label={t("arcade.evidence.details", { title: evidenceTitle(item, t) })} onClick={() => setExpanded(value => !value)}><ArcadeIcon name="arrow" /></button>
      </div>
      <div id={detailId} hidden={!expanded} className="rpg-stack evidence-row__details">
        {item.status === "reviewed" && <p className="rpg-small">{t("Reviewed means someone looked at this evidence. It is not a professional certification.")}</p>}
        {body}
      </div>
    </QuestCard>
  );

  return (
    <QuestCard lang={locale}>
      <h3>{evidenceTitle(item, t)}</h3>
      <p className="rpg-row"><StatusTag>{uiLabel(statusLabels[item.status])}</StatusTag>
        <span>{uiLabel(kindLabel(item.kind))}</span></p>
      {item.status === "reviewed" && <p className="rpg-small">{t("Reviewed means someone looked at this evidence. It is not a professional certification.")}</p>}
      {body}
    </QuestCard>
  );
}

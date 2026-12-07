"use client";

import { useTranslation } from "@/components/rpg/translation";
import { evidenceDescription, evidenceTitle, skillLabel } from "@/components/rpg/profile-labels";

import { useId, useRef, useState } from "react";
import { QuestCard, RpgButton, StatusTag } from "@/components/rpg";
import type { EvidenceItem, ViewPreference } from "@/lib/types";
import { EvidenceEditForm } from "./EvidenceEditForm";
import { EvidenceReviewPanel, matchingReview, type EvidenceReviewPreview, type ReviewEligibility } from "./EvidenceReviewPanel";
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
  reviewEligibility?: ReviewEligibility;
  review?: EvidenceReviewPreview | null;
};

export function EvidenceCard({ item, ctx, onChange, onDelete, view = "classic", reviewEligibility = "unavailable", review }: Props) {
  const { t, label: uiLabel, locale } = useTranslation();
  const editId = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const currentReview = matchingReview(item, review);
  const visibleStatus = currentReview?.state === "reviewed" ? "reviewed" : item.status === "reviewed" ? "unverified" : item.status;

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
      <EvidenceReviewPanel item={item} eligibility={reviewEligibility} review={currentReview} />
      <RpgButton type="button" variant="secondary" onClick={() => onDelete(item)}>{t("Delete evidence: {title}", { title: evidenceTitle(item, t) })}</RpgButton>
  </>;

  if (view === "adventure") return (
    <QuestCard lang={locale} className="rpg-slot">
      <h3>{evidenceTitle(item, t)}</h3>
      <p className="rpg-slot__meta">
        <span className="rpg-slot__kind">{uiLabel(kindLabel(item.kind))}</span>
        <StatusTag>{uiLabel(statusLabels[visibleStatus])}</StatusTag>
      </p>
      {body}
    </QuestCard>
  );

  return (
    <QuestCard lang={locale}>
      <h3>{evidenceTitle(item, t)}</h3>
      <p className="rpg-row"><StatusTag>{uiLabel(statusLabels[visibleStatus])}</StatusTag>
        <span>{uiLabel(kindLabel(item.kind))}</span></p>
      {body}
    </QuestCard>
  );
}

"use client";

import { useState } from "react";
import { useTranslation } from "@/components/rpg/translation";

import type { EvidenceItem, StudentProfile, ViewPreference } from "@/lib/types";
import { EvidenceCard } from "./EvidenceCard";
import type { EvidenceReviewPreview, ReviewEligibility } from "./EvidenceReviewPanel";
import type { LinkContext } from "./evidence-shared";

type Props = {
  /** undefined while the profile is still being read from this browser. */
  profile: StudentProfile | null | undefined;
  ctx: LinkContext | undefined;
  view: ViewPreference;
  /** Re-read storage after a write. */
  onChange: () => void;
  onDelete: (item: EvidenceItem) => void;
  reviewEligibility?: ReviewEligibility;
  reviews?: Record<string, EvidenceReviewPreview>;
};

/**
 * The saved evidence list. Classic is a plain card grid; Adventure shows the same cards as an inventory of
 * slots. Both use the same EvidenceCard (same controls and handlers).
 */
export function SavedEvidence({ profile, ctx, view, reviewEligibility = "unavailable", reviews, onChange, onDelete }: Props) {
  const { t, label, locale } = useTranslation();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [order, setOrder] = useState("newest");
  const availableKinds = [...new Set(profile?.evidence.map(item => item.kind))];
  const query = search.trim().toLocaleLowerCase(locale);
  const visible = (profile?.evidence ?? []).filter(item =>
    (!availableKinds.some(value => value === kind) || item.kind === kind) && [item.title, ...item.skills].some(value => value.toLocaleLowerCase(locale).includes(query)),
  ).sort((left, right) => order === "title" ? left.title.localeCompare(right.title, locale) : right.added_on.localeCompare(left.added_on));
  const empty = profile !== undefined && !profile?.evidence.length;
  return (
    <section lang={locale} id="saved-evidence" className="rpg-stack" aria-label={t("Saved evidence")}>
      <h2>{t("Saved evidence")}</h2>
      {empty && (
        <p>
          {t("No evidence saved yet. The Adventure / Classic view changes how this list looks once you save an item.")}
        </p>
      )}
      {!!profile?.evidence.length && <div className="workbench-actions">
        <label className="rpg-field">{t("passport.searchEvidence")}<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="rpg-field">{t("Type")}<select value={availableKinds.some(value => value === kind) ? kind : ""} onChange={event => setKind(event.target.value)}>
          <option value="">{t("quests.board.allTypes")}</option>
          {availableKinds.map(value => <option key={value} value={value}>{label(value.replaceAll("_", " "))}</option>)}
        </select></label>
        <label className="rpg-field">{t("quests.board.sort")}<select value={order} onChange={event => setOrder(event.target.value)}>
          <option value="newest">{t("passport.newestEvidence")}</option><option value="title">{t("Title")}</option>
        </select></label>
      </div>}
      {!!profile?.evidence.length && !visible.length && <p role="status">{t("passport.noMatchingEvidence")}</p>}
      {visible.length > 0 && (
        <ul className={view === "adventure" ? "rpg-inventory" : "rpg-route-grid rpg-plain-list"}>
          {visible.map((item) => <li key={item.id}>
            <EvidenceCard item={item} ctx={ctx} onChange={onChange} onDelete={onDelete} view={view}
              reviewEligibility={profile?.is_sample ? "unavailable" : reviewEligibility} review={reviews?.[item.id]} />
          </li>)}
        </ul>
      )}
    </section>
  );
}

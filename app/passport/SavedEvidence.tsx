"use client";

import { useState, type ReactNode } from "react";
import { useTranslation } from "@/components/rpg/translation";
import { skillLabel } from "@/components/rpg/profile-labels";
import type { EvidenceItem, StudentProfile, ViewPreference } from "@/lib/types";
import { EvidenceCard } from "./EvidenceCard";
import { kindLabel, statusLabels, type LinkContext } from "./evidence-shared";

import type { ReviewEligibility } from "./EvidenceReviewPanel";

type Props = {
  reviewEligibility?: ReviewEligibility;
  /** undefined while the profile is still being read from this browser. */
  profile: StudentProfile | null | undefined;
  ctx: LinkContext | undefined;
  view: ViewPreference;
  onChange: () => void;
  onDelete: (item: EvidenceItem) => void;
  action: ReactNode;
};

export function SavedEvidence({ profile, ctx, view, onChange, onDelete, action, reviewEligibility = "unavailable" }: Props) {
  const { t, label, locale } = useTranslation();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [order, setOrder] = useState("newest");
  const evidence = profile?.evidence ?? [];
  const availableKinds = [...new Set(evidence.map(item => item.kind))];
  const activeKind = availableKinds.find(value => value === kind);
  const query = search.trim().toLocaleLowerCase(locale);
  const visible = evidence.filter(item =>
    (!activeKind || item.kind === activeKind) &&
    (!status || item.status === status) &&
    [item.title, label(kindLabel(item.kind)), ...item.skills, ...item.skills.map(skill => skillLabel(skill, t))]
      .some(value => value.toLocaleLowerCase(locale).includes(query)),
  ).sort((left, right) => order === "title" ? left.title.localeCompare(right.title, locale) : right.added_on.localeCompare(left.added_on));
  return (
    <section lang={locale} id="saved-evidence" className="rpg-card evidence-library" aria-label={t("Saved evidence")}>
      <header className="evidence-library-head">
        <div>
          <h2>{t("passport.evidenceLibrary")}</h2>
          <p className="rpg-small rpg-muted">{t("passport.evidenceCount", { count: evidence.length })}</p>
        </div>
        {action}
      </header>
      <div className="evidence-search">
        <label className="rpg-field"><span className="sr-only">{t("passport.searchEvidence")}</span>
          <input type="search" value={search} placeholder={t("passport.evidencePlaceholder")} onChange={event => setSearch(event.target.value)} />
        </label>
        <label className="rpg-field"><span className="sr-only">{t("quests.board.sort")}</span>
          <select value={order} onChange={event => setOrder(event.target.value)}>
            <option value="newest">{t("passport.newestEvidence")}</option><option value="title">{t("Title")}</option>
          </select>
        </label>
      </div>
      <div className="evidence-filters">
        <label className="rpg-field">{t("passport.evidenceStatus")}
          <select value={status} onChange={event => setStatus(event.target.value)}>
            <option value="">{t("passport.anyEvidenceStatus")}</option>
            {Object.entries(statusLabels).map(([value, title]) => <option key={value} value={value}>{label(title)}</option>)}
          </select>
        </label>
        {availableKinds.length > 0 && <label className="rpg-field">{t("Type")}
          <select value={activeKind ?? ""} onChange={event => setKind(event.target.value)}>
            <option value="">{t("quests.board.allTypes")}</option>
            {availableKinds.map(value => <option key={value} value={value}>{label(kindLabel(value))}</option>)}
          </select>
        </label>}
      </div>
      {profile !== undefined && !evidence.length && (
        <div className="evidence-empty">
          <span aria-hidden="true">▤</span>
          <div><h3>{t("passport.evidenceEmpty")}</h3><p className="rpg-muted">{t("passport.evidenceEmptyHint")}</p></div>
        </div>
      )}
      {evidence.length > 0 && !visible.length && <p role="status">{t("passport.noMatchingEvidence")}</p>}
      {visible.length > 0 && (
        <ul className={view === "adventure" ? "rpg-inventory" : "rpg-route-grid rpg-plain-list"}>
          {visible.map((item) => <li key={item.id}>
            <EvidenceCard item={item} ctx={ctx} onChange={onChange} onDelete={onDelete} view={view}
              reviewEligibility={profile?.is_sample ? "unavailable" : reviewEligibility} />
          </li>)}
        </ul>
      )}
      <p className="rpg-small rpg-muted">{t("passport.evidenceBoundary")}</p>
    </section>
  );
}

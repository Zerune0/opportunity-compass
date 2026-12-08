"use client";

import type { MessageKey } from "@/messages/catalog";
import { useTranslation } from "@/components/rpg/translation";
import { evidenceTitle } from "@/components/rpg/profile-labels";

import { useState, type FormEvent } from "react";
import { RpgButton } from "@/components/rpg";
import { catalogOpportunities } from "@/lib/data";
import { planRoutes } from "@/lib/path";
import { latestPlanSnapshot, linkEvidenceToPrep, loadProfile, prepLinkKey, pushPlanSnapshot } from "@/lib/store";
import type { EvidenceItem, Opportunity, StudentProfile } from "@/lib/types";
import { evidenceLinkSnapshots } from "@/app/map/evidence-link-snapshots";
import { findOpportunity, isCatalogOpportunity, kindLabel, linkableGroups, mismatchNotes, type LinkContext } from "./evidence-shared";

export type LinkNotice = { key: MessageKey; detail?: string };

type Props = {
  id: string;
  item: EvidenceItem;
  ctx: LinkContext;
  /** Called after a successful write, with what the planner now says and the opportunity that was linked. */
  onLinked: (message: LinkNotice, opportunityId: string) => void;
};

/** Ask the planner (lib/path) whether the linked step is now skipped. The page does not apply its own rule. */
// Same catalog the map page passes to planRoutes, so the replay does not show a competition route coming and going.
const catalog = catalogOpportunities();

export function plannerVerdict(before: StudentProfile | null, profile: StudentProfile, opp: Opportunity, prepId: string, today: string): LinkNotice {
  const plan = planRoutes(profile, opp, { today, catalog });
  if (plan.status === "blocked") {
    const reason = plan.reasons[0] ?? "A required eligibility condition is not met.";
    return { key: "Linked, but the planner shows no routes for this opportunity.", detail: reason };
  }
  const steps = plan.routes.flatMap((route) => route.steps).filter((step) => step.prep_item_id === prepId);
  if (steps.length === 0) return { key: "Linked. The planner does not show this step in any route, so there is nothing to skip." };
  if (steps.some((step) => step.skipped)) {
    // Do not say "now" when other evidence already covered this step: the routes did not change.
    const earlier = before ? planRoutes(before, opp, { today, catalog }) : null;
    const wasSkipped = earlier?.status === "routes"
      && earlier.routes.flatMap((route) => route.steps).some((step) => step.prep_item_id === prepId && step.skipped);
    return wasSkipped ? { key: "passport.link.alreadyCovered" } : { key: "The planner now treats this step as covered." };
  }
  return { key: "Linked, but the planner still lists this step." };
}

export function LinkStepForm({ id, item, ctx, onLinked }: Props) {
  const { t, label, locale } = useTranslation();
  const [oppId, setOppId] = useState("");
  const [prepId, setPrepId] = useState("");
  const [error, setError] = useState("");
  const groups = linkableGroups(ctx);
  const opp = oppId ? findOpportunity(oppId, ctx) : undefined;
  const prep = opp?.preparation.find((entry) => entry.id === prepId);
  const alreadyLinked = Boolean(opp && prep && (item.prep_item_ids ?? []).includes(prepLinkKey(opp.id, prep.id)));
  const notes = prep ? mismatchNotes(item, prep) : [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!opp || !prep) {
      setError("Choose an opportunity and one of its preparation steps.");
      return;
    }
    const before = loadProfile();
    if (!linkEvidenceToPrep(item.id, opp.id, prep.id)) {
      setError("Could not save the link in this browser.");
      return;
    }
    const profile = loadProfile();
    if (before && profile && isCatalogOpportunity(opp.id)) {
      const snapshots = evidenceLinkSnapshots(latestPlanSnapshot(opp.id, profile.id), before, profile, opp, item.id, prep.id, ctx.today, catalog);
      snapshots.forEach((snapshot) => pushPlanSnapshot(snapshot));
    }
    setError("");
    setPrepId("");
    onLinked(profile ? plannerVerdict(before, profile, opp, prep.id, ctx.today) : { key: "Linked." }, opp.id);
  }

  if (groups.length === 0) return <p id={id}>{t("No opportunity with preparation steps is available yet.")}</p>;

  return (
    <form lang={locale} id={id} className="rpg-stack rpg-evidence-form" onSubmit={submit} aria-label={t("Link {title} to a preparation step", { title: evidenceTitle(item, t) })}>
      <label>{t("Opportunity")} <select value={oppId} onChange={(event) => { setOppId(event.target.value); setPrepId(""); setError(""); }}>
          <option value="">{t("Select an opportunity")}</option>
          {groups.map((group) => <optgroup key={group.label} label={label(group.label)}>
            {group.items.map((entry) => <option key={entry.id} value={entry.id}>
              {entry.title}{entry.is_sample ? ` (${t("Sample")})` : ""}
            </option>)}
          </optgroup>)}
        </select>
      </label>
      <label>{t("Preparation step")} <select value={prepId} disabled={!opp} onChange={(event) => { setPrepId(event.target.value); setError(""); }}>
          <option value="">{t("Select a step")}</option>
          {opp?.preparation.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        </select>
      </label>
      {prep && <div className="rpg-small">
        <p>{t("Expected evidence type:")} {prep.evidence_kind ? label(kindLabel(prep.evidence_kind)) : t("not specified")} · {t("Expected skill:")} {prep.skill || t("not specified")}</p>
        {notes.length > 0 && <p>{notes.map((note) => {
          const kind = /^This step expects evidence of type "(.*)"\.$/.exec(note);
          const skill = /^This step expects the skill "(.*)"\.$/.exec(note);
          return kind ? t('This step expects evidence of type "{kind}".', { kind: label(kind[1]) })
            : skill ? t('This step expects the skill "{skill}".', { skill: skill[1] }) : note;
        }).join(" ")} {t("If you link it, the planner will count this step as covered even though the type or skill differs. Link it only if this evidence really shows this step.")}</p>}
        {alreadyLinked && <p>{t("This evidence is already linked to this step.")}</p>}
      </div>}
      <div className="rpg-row">
        <RpgButton type="submit" disabled={!prep || alreadyLinked}>{t("Link evidence to this step")}</RpgButton>
      </div>
      {error && <p role="alert">{label(error)}</p>}
    </form>
  );
}

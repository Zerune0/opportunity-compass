"use client";

import { translateEngineText } from "@/messages/engine";

import { useTranslation } from "@/components/rpg/translation";
import { evidenceTitle } from "@/components/rpg/profile-labels";

import { useId, useState } from "react";
import { RpgButton } from "@/components/rpg";
import { unlinkEvidenceFromPrep, updateEvidence } from "@/lib/store";
import type { EvidenceItem } from "@/lib/types";
import { isCatalogOpportunity, resolveLink, type LinkContext, type ResolvedLink } from "./evidence-shared";
import { LinkStepForm, type LinkNotice } from "./LinkStepForm";

type Props = {
  item: EvidenceItem;
  ctx: LinkContext;
  /** Re-read storage after a write. */
  onChange: () => void;
};

function unlink(item: EvidenceItem, link: ResolvedLink) {
  if (link.opp) return unlinkEvidenceFromPrep(item.id, link.opp.id, link.key.slice(link.opp.id.length + 1));
  // A key whose opportunity is gone (or a bare step id) is removed as stored.
  return updateEvidence(item.id, { prep_item_ids: (item.prep_item_ids ?? []).filter((key) => key !== link.key) });
}

export function EvidenceLinks({ item, ctx, onChange }: Props) {
  const { t, locale } = useTranslation();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<LinkNotice | null>(null);
  const [mapId, setMapId] = useState("");
  const links = (item.prep_item_ids ?? []).map((key) => resolveLink(key, ctx));

  function remove(link: ResolvedLink) {
    const ok = unlink(item, link);
    setMapId("");
    setMessage({ key: ok ? "Link removed." : "Could not remove the link." });
    if (ok) onChange();
  }

  return (
    <div className="rpg-stack" lang={locale}>
      {links.length > 0 && <div>
        <h4>{t("Linked preparation steps")}</h4>
        <ul className="rpg-list">
          {links.map((link, index) => <li key={`${link.key}-${index}`} className="rpg-row">
            <span>{link.opp && link.prep ? `${link.opp.title} → ${link.prep.title}` : t("This step is no longer in the catalog.")}</span>
            <RpgButton type="button" variant="secondary" onClick={() => remove(link)}
              aria-label={t("Unlink {title} from {step}", { title: evidenceTitle(item, t), step: link.prep?.title ?? t("a step that is no longer in the catalog") })}>{t("Unlink")}</RpgButton>
          </li>)}
        </ul>
      </div>}
      <RpgButton type="button" variant="secondary" aria-expanded={open} aria-controls={formId}
        onClick={() => setOpen((value) => !value)}>{t("Link to a preparation step")}</RpgButton>
      {open && <LinkStepForm id={formId} item={item} ctx={ctx} onLinked={(text, opportunityId) => {
        setMessage(text);
        setMapId(opportunityId);
        onChange();
      }} />}
      <div role="status" className="rpg-small">
        {message && <p>{t(message.key)}{message.detail && <> {translateEngineText(locale, message.detail)}</>}</p>}
        {mapId && (isCatalogOpportunity(mapId)
          ? <p><a href={`/map?opp=${encodeURIComponent(mapId)}`}>{t("See the updated routes and the replay")}</a></p>
          : <p>{t("Routes for opportunities posted in this browser are not shown on the Adventure Map yet.")}</p>)}
      </div>
    </div>
  );
}

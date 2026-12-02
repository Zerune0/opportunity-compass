"use client";

import { InfoTip } from "@/components/rpg/InfoTip";
import { useTranslation } from "@/components/rpg/translation";

/** The evidence status legend: one visible bottom line, the definitions behind an info button. */
export function StatusHelp() {
  const { t, locale } = useTranslation();
  return <p className="rpg-small rpg-muted" lang={locale}>
    {t("passport.statusHelp.short")}
    <InfoTip label={t("passport.statusHelp.label")}>
      {t("Self-reported: you say so. Evidence attached: you added a link or file reference. Unverified: not checked by anyone. A link is not a certification. No one here verifies evidence.")}
    </InfoTip>
  </p>;
}

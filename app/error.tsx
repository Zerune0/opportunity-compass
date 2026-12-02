"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportError } from "@/lib/monitoring/client";
import { QuestCard, RpgButton } from "@/components/rpg";
import { useTranslation } from "@/components/rpg/translation";

/**
 * Shown when a page fails (launch task L4). Nothing typed by the student is shown or sent anywhere here;
 * the digest is a short code that matches the server log, so a problem can be reported without personal details.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useTranslation();
  useEffect(() => reportError(error), [error]);
  return (
    <div className="rpg-stack rpg-stack--loose">
      <header className="rpg-head crt">
        <h1>{t("site.error.title")}</h1>
        <p>{t("site.error.body")}</p>
      </header>
      <QuestCard>
        <h2>{t("site.error.whatToDo")}</h2>
        <span className="rpg-row">
          <RpgButton onClick={() => reset()}>{t("site.error.retry")}</RpgButton>
          <Link className="rpg-button rpg-button--secondary" href="/">{t("site.error.home")}</Link>
        </span>
        <p className="rpg-small rpg-muted">
          {t("site.error.backupBefore")}<Link href="/data">{t("site.error.backupLink")}</Link>{t("site.error.backupAfter")}
          {error.digest ? ` ${t("site.error.digest", { code: error.digest })}` : ""}
        </p>
      </QuestCard>
    </div>
  );
}

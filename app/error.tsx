"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportError } from "@/lib/monitoring/client";
import { QuestCard, RpgButton } from "@/components/rpg";

/**
 * Shown when a page fails (launch task L4). Nothing typed by the student is shown or sent anywhere here;
 * the digest is a short code that matches the server log, so a problem can be reported without personal details.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportError(error), [error]);
  return (
    <div className="rpg-stack rpg-stack--loose">
      <header className="rpg-head crt">
        <h1>Something went wrong</h1>
        <p>This page could not be shown. Your profile, Quest Journal and other data in this browser are safe.</p>
      </header>
      <QuestCard>
        <h2>What you can do</h2>
        <span className="rpg-row">
          <RpgButton onClick={() => reset()}>Try again</RpgButton>
          <Link className="rpg-button rpg-button--secondary" href="/">Go to the home page</Link>
        </span>
        <p className="rpg-small rpg-muted">
          To keep a copy of your data, <Link href="/data">export a backup file in Your data</Link>.
          {error.digest ? ` If you report this problem, mention code ${error.digest}.` : ""}
        </p>
      </QuestCard>
    </div>
  );
}

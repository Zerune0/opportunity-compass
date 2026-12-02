"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/monitoring/client";
import { useTranslation } from "@/components/rpg/translation";
import { documentLanguage } from "@/components/rpg/site-language";

/**
 * Last-resort error page for when the root layout itself fails (launch task L4).
 * It replaces the whole page, so it carries its own <html>/<body> and minimal inline styles.
 * Nothing typed by the student is shown; only the short digest that matches the server log.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t, locale } = useTranslation();
  useEffect(() => reportError(error), [error]);
  return (
    <html lang={documentLanguage(locale)}>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#0b0817", color: "#f4f1ff" }}>
        <main style={{ maxWidth: 560, margin: "0 auto", padding: "48px 16px", lineHeight: 1.5 }}>
          <h1 style={{ fontSize: 28, margin: "0 0 12px" }}>{t("site.error.title")}</h1>
          <p>{t("site.globalError.body")}</p>
          <p style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button type="button" onClick={() => reset()} style={{ padding: "10px 16px", font: "inherit", cursor: "pointer" }}>
              {t("site.error.retry")}
            </button>
            {/* A full reload on purpose: client navigation is not available when the layout failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ color: "#f2b24c", alignSelf: "center" }}>{t("site.error.home")}</a>
          </p>
          {error.digest && <p style={{ fontSize: 14, opacity: 0.8 }}>{t("site.error.digest", { code: error.digest })}</p>}
        </main>
      </body>
    </html>
  );
}

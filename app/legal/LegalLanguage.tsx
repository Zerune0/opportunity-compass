"use client";

import type { ReactNode } from "react";
import { useTranslation } from "@/components/rpg/translation";
import { DraftNotice } from "./DraftNotice";

/** Languages the legal drafts are written in. Spanish is not written yet: it shows English with a note. */
export type LegalLanguage = "en" | "zh";

type Version = { title: string; body: ReactNode };

/**
 * One legal page in the language the student chose (English until they pick one; components/rpg/translation.tsx).
 * Each language keeps the draft notice. The server render is English; it switches after loading if another
 * language was chosen.
 */
export function LegalDocument({ doc, en, zh }: { doc: "terms" | "privacy"; en: Version; zh: Version }) {
  const { locale } = useTranslation();
  const language: LegalLanguage = locale === "zh" ? "zh" : "en";
  const version = language === "zh" ? zh : en;
  return (
    <article className="rpg-stack rpg-stack--loose" lang={language === "zh" ? "zh-Hans" : "en"}>
      <header className="rpg-head crt">
        <h1>{version.title}</h1>
        <DraftNotice doc={doc} language={language} />
        {locale === "es" && (
          <p role="note" lang="es" className="rpg-small">
            Este texto legal solo está disponible en inglés y en chino. Se muestra la versión en inglés, que también es
            un borrador en revisión y todavía no está en vigor.
          </p>
        )}
      </header>
      {version.body}
    </article>
  );
}

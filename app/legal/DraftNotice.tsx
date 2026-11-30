import { LEGAL_IS_DRAFT, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/auth/legal";
import type { LegalLanguage } from "./LegalLanguage";

/** Shown on both legal pages until a lawyer or school counsel has reviewed them (launch task L3). */
export function DraftNotice({ doc, language = "en" }: { doc: "terms" | "privacy"; language?: LegalLanguage }) {
  if (!LEGAL_IS_DRAFT) return null;
  const version = doc === "terms" ? TERMS_VERSION : PRIVACY_VERSION;
  return (
    <p role="note" className="rpg-tag rpg-tag--warning" style={{ display: "block", whiteSpace: "normal" }}>
      {language === "zh"
        ? `草稿，正在审阅，尚未生效（版本 ${version}）。开放账号之前，这份文本必须先由律师或学校法务审阅；在此之前账号保持关闭。`
        : `Draft under review, not yet in effect (version ${version}). This text must be reviewed by a lawyer or school counsel before accounts are switched on; until then, accounts stay off.`}
    </p>
  );
}

import { LEGAL_IS_DRAFT, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/auth/legal";

/** Shown on both legal pages until a lawyer or school counsel has reviewed them (launch task L3). */
export function DraftNotice({ doc }: { doc: "terms" | "privacy" }) {
  if (!LEGAL_IS_DRAFT) return null;
  return (
    <p role="note" className="rpg-tag rpg-tag--warning" style={{ display: "block", whiteSpace: "normal" }}>
      Draft under review, not yet in effect (version {doc === "terms" ? TERMS_VERSION : PRIVACY_VERSION}). Accounts stay switched off until this text has been reviewed.
    </p>
  );
}

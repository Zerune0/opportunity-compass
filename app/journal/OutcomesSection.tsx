"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "@/components/rpg/translation";
import Link from "next/link";
import { getSupabase } from "@/lib/auth/supabase";
import { anonymizeOutcomeSummary, summarizeOutcomes, type AnonymizedOutcomeSummary } from "@/lib/outcomes";
import { fetchShareOutcomesConsent, giveShareOutcomesConsent, submitOutcomeSummary, withdrawShareOutcomesConsent } from "@/lib/outcomes/cloud";
import type { JournalEntry, Opportunity, StudentProfile } from "@/lib/types";

const STAGE_LABELS = [
  "Discoveries recorded by you",
  "Eligibility understood by you",
  "Materials completed by you",
  "Applications submitted by you",
  "Participation recorded by you",
] as const;

export function OutcomesSection({ profile, entries, opportunities, today }: {
  profile: StudentProfile;
  entries: JournalEntry[];
  opportunities: Opportunity[];
  today: string;
}) {
  const { t, locale } = useTranslation();
  const summary = summarizeOutcomes({ profile, entries, opportunities });
  const [accountId, setAccountId] = useState<string | null>(null);
  const [consent, setConsent] = useState<boolean | null>(false);
  const [preview, setPreview] = useState<AnonymizedOutcomeSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(true);
  const sb = getSupabase();

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  useEffect(() => {
    if (!sb) return;
    let alive = true;
    let request = 0;
    async function refresh(id: string | null) {
      if (!alive) return;
      const current = ++request;
      setAccountId(id);
      setConsent(null);
      setPreview(null);
      const next = id ? await fetchShareOutcomesConsent(sb!, id) : false;
      if (alive && current === request) setConsent(next);
    }
    void sb.auth.getSession().then(({ data }) => void refresh(data.session?.user.id ?? null));
    const { data: subscription } = sb.auth.onAuthStateChange((_event, session) => void refresh(session?.user.id ?? null));
    return () => { alive = false; subscription.subscription.unsubscribe(); };
  }, [sb]);

  function openPreview() {
    const next = anonymizeOutcomeSummary(summary, { consent: true, today });
    setPreview(next);
    setNotice("");
  }

  async function share() {
    if (!sb || !accountId || !preview || busy || !online) return;
    setBusy(true);
    const agreed = await giveShareOutcomesConsent(sb, accountId);
    const result = agreed ? await submitOutcomeSummary(sb, accountId, preview) : { ok: false as const };
    if (result.ok) {
      setConsent(true);
      setPreview(null);
      setNotice(t("Your anonymous summary was shared."));
    } else {
      setNotice(t("Sharing failed. Please try again."));
      setConsent(await fetchShareOutcomesConsent(sb, accountId));
    }
    setBusy(false);
  }

  async function withdraw() {
    if (!sb || !accountId || busy || !online) return;
    setBusy(true);
    if (await withdrawShareOutcomesConsent(sb, accountId)) {
      setConsent(false);
      setPreview(null);
      setNotice(t("Sharing consent was withdrawn and your shared summaries were deleted."));
    } else setNotice(t("Withdrawal failed. Please try again."));
    setBusy(false);
  }

  return <section id="journal-outcomes" className="rpg-card rpg-stack print:hidden" aria-labelledby="journal-outcomes-heading" lang={locale}>
    <h2 id="journal-outcomes-heading">{t("My outcomes")}</h2>
    <p>{t("These are your own records, not platform assessments.")}</p>
    <p className="rpg-small rpg-muted">{t("An application is not an admission. Sample records are shown separately.")}</p>
    <dl className="rpg-stack">
      {summary.stages.map((stage, index) => <div key={stage.stage} className="rpg-row">
        <dt>{t(STAGE_LABELS[index])}</dt>
        <dd>{stage.self_reported} {t("self-reported")} · {stage.simulated} {t("sample or simulated")}</dd>
      </div>)}
    </dl>
    <p className="rpg-small rpg-muted">{t("This information stays on this device until you choose to share it.")}</p>
    {!sb || !accountId ? <p>{t("Sign in to share an anonymous summary. Your personal results remain available without an account.")} <Link href="/account">{t("Account")}</Link></p> : <>
      <p>{consent === null ? t("Sharing status is unavailable. Try again later.") : consent ? t("Anonymous sharing is on.") : t("Sharing is off")}</p>
      {consent !== null && <label className="rpg-row">
        <input type="checkbox" checked={consent} disabled={busy || !online} onChange={(event) => event.target.checked ? openPreview() : void withdraw()} />
        {t("Willing to anonymously share my outcomes")}
      </label>}
      {consent !== null && <div className="rpg-row">
        <button type="button" className="rpg-button" onClick={openPreview} disabled={busy || !online}>{t(consent ? "Review and update shared summary" : "Share an anonymous summary")}</button>
        {consent && <button type="button" className="rpg-button" onClick={() => void withdraw()} disabled={busy || !online}>{t("Withdraw sharing consent")}</button>}
      </div>}
      {preview && <div className="rpg-stack" aria-label={t("Review exactly what would be shared.")}>
        <h3>{t("Review exactly what would be shared.")}</h3>
        <p>{t("Only month, stage counts, and opportunity category counts are shared. No name, school, location, notes, or opportunity IDs.")}</p>
        <pre className="rpg-code" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(preview, null, 2)}</pre>
        <div className="rpg-row">
          <button type="button" className="rpg-button" onClick={() => void share()} disabled={busy || !online}>{t("I agree, share this exact summary")}</button>
          <button type="button" className="rpg-button" onClick={() => setPreview(null)}>{t("Cancel sharing")}</button>
        </div>
      </div>}
      {!online && <p>{t("Sharing needs an internet connection.")}</p>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

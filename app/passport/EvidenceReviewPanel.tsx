"use client";

import { useEffect, useState } from "react";
import { RpgButton } from "@/components/rpg";
import { InfoTip } from "@/components/rpg/InfoTip";
import { useTranslation } from "@/components/rpg/translation";
import type { EvidenceItem } from "@/lib/types";

import { getSupabase } from "@/lib/auth/supabase";
import { evidenceFingerprint, snapshotOf, reviewStateOf, fetchMyRequests, submitRequest, withdrawRequest, pendingRequestIdFor, snapshotProblems, firstSnapshotCode, fetchUsedToday, EVIDENCE_REVIEW_LIMITS, type MyRequest } from "@/lib/evidence-review";

export type ReviewEligibility = "checking" | "signed_out" | "minor" | "adult" | "unavailable";
export type ReviewReason = "link_unavailable" | "content_unavailable" | "content_mismatch";
export type ReviewSubmitError = "contact_in_title" | "contact_in_description";
type ReviewContent = Pick<EvidenceItem, "title" | "kind" | "skills" | "url" | "description">;
export type EvidenceReviewPreview = {
  state: "pending";
  /** This is a mock snapshot. The real adapter must obtain a matching result from the server. */
  content: ReviewContent;
} | { state: "reviewed"; content: ReviewContent; decidedOn: string } |
  { state: "not_confirmed"; content: ReviewContent; decidedOn: string; reason: ReviewReason };

const REASON_KEYS = {
  link_unavailable: "passport.review.reason.link_unavailable",
  content_unavailable: "passport.review.reason.content_unavailable",
  content_mismatch: "passport.review.reason.content_mismatch",
} as const;

/** A review belongs to the exact content submitted. Local status alone never proves a review. */
export function matchingReview(item: EvidenceItem, review: EvidenceReviewPreview | null | undefined): EvidenceReviewPreview | null {
  if (!review) return null;
  const same = review.content.title === item.title && review.content.kind === item.kind &&
    JSON.stringify(review.content.skills) === JSON.stringify(item.skills) &&
    (review.content.url ?? null) === (item.url ?? null) &&
    (review.content.description ?? null) === (item.description ?? null);
  return same ? review : null;
}

export function EvidenceReviewPanel({ item, eligibility, submitError }: {
  item: EvidenceItem;
  eligibility: ReviewEligibility;
  review?: EvidenceReviewPreview | null;
  submitError?: ReviewSubmitError | null;
}) {
  const { t, locale } = useTranslation();
  const [loaded, setLoaded] = useState<{ key: string; rows: MyRequest[]; fingerprint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([item.id, snapshotOf(item), eligibility, revision]);
  useEffect(() => {
    let active = true;
    const sb = getSupabase();
    if (!sb || eligibility !== "adult") return;
    void Promise.all([fetchMyRequests(sb), evidenceFingerprint(snapshotOf(item))]).then(([result, fingerprint]) => {
      if (!active) return;
      if (result.ok) setLoaded({ key, rows: result.value, fingerprint });
      else setError(result.code);
    }).catch(() => { if (active) setError("error"); });
    const { data: auth } = sb.auth.onAuthStateChange((event) => {
      // INITIAL_SESSION is sent on every subscription; refreshing for it would loop.
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      active = false; setLoaded(null); setError(null); setRevision(value => value + 1);
    });
    return () => { active = false; auth.subscription.unsubscribe(); };
  }, [key, eligibility, item]);
  const valid = loaded?.key === key ? loaded : null;
  const state = valid ? reviewStateOf(valid.fingerprint, item.id, valid.rows) : { state: "none" as const };
  const current = state.state === "reviewed" ? { state: "reviewed" as const, decidedOn: state.decidedAt } :
    state.state === "not_confirmed" ? { state: "not_confirmed" as const, decidedOn: state.decidedAt, reason: state.reason } : null;
  const pending = state.state === "pending";
  const enabled = eligibility === "adult" && !!valid && !busy && !pending;
  const reason = eligibility === "minor" ? t("passport.review.minor") :
    eligibility === "signed_out" ? t("passport.review.sign_in") :
    eligibility === "checking" ? t("passport.review.checking") :
    eligibility !== "adult" ? t("passport.review.unavailable") : !valid ? t("passport.review.checking") : "";
  async function submit() {
    const sb = getSupabase();
    if (!sb || !valid || !enabled) return;
    setBusy(true); setError(null);
    try {
      const problem = firstSnapshotCode(snapshotProblems(snapshotOf(item)));
      if (problem) { setError(problem); return; }
      const used = await fetchUsedToday(sb);
      if (!used.ok) { setError(used.code); return; }
      if (used.value >= EVIDENCE_REVIEW_LIMITS.requests_per_day) { setError("limit_reached"); return; }
      const old = pendingRequestIdFor(item.id, valid.rows);
      if (old) { const result = await withdrawRequest(sb, old); if (!result.ok) { setError(result.code); return; } }
      const result = await submitRequest(sb, item.id, snapshotOf(item));
      if (!result.ok) setError(result.code);
      setRevision(value => value + 1);
    } catch { setError("error"); } finally { setBusy(false); }
  }

  return <section className="rpg-stack" lang={locale} aria-label={t("passport.review.heading")}>
    {current?.state === "reviewed" ? <p className="rpg-small">
      <strong>{t("passport.review.reviewed", { date: current.decidedOn })}</strong>{" "}
      {t("passport.review.short")}{" "}
      <InfoTip label={t("passport.review.more")}>
        {t("passport.review.detail")}
      </InfoTip>
    </p> : null}
    {current?.state === "not_confirmed" ? <p className="rpg-small">
      {t("passport.review.not_confirmed")}: {t(REASON_KEYS[current.reason])} · {current.decidedOn}
    </p> : null}
    <RpgButton type="button" variant="secondary" disabled={busy || eligibility !== "adult"} onClick={() => setRevision(value => value + 1)}>{t("passport.review.refresh")}</RpgButton>
    {pending && <p className="rpg-small" role="status">{t("passport.review.pending")}</p>}
    {submitError && <p className="rpg-small" role="alert">{t(`passport.review.error.${submitError}`)}</p>}
    {state.state !== "reviewed" && !pending && <>
      <p className="rpg-small">{t("passport.review.before_submit")}</p>
      <RpgButton type="button" variant="secondary" disabled={!enabled} onClick={() => void submit()}>
        {t("passport.review.submit")}
      </RpgButton>
      <p className="rpg-small rpg-muted">{reason}</p>
    </>}
    {error && <p role="alert">{t(error === "contact_in_title" || error === "contact_in_description" ? `passport.review.error.${error}` : "passport.review.error.generic")}</p>}
  </section>;
}

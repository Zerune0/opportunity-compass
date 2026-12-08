"use client";

import { useState } from "react";
import { RpgButton } from "@/components/rpg";
import { InfoTip } from "@/components/rpg/InfoTip";
import { useTranslation } from "@/components/rpg/translation";
import type { EvidenceItem } from "@/lib/types";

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

export function EvidenceReviewPanel({ item, eligibility, review, submitError }: {
  item: EvidenceItem;
  eligibility: ReviewEligibility;
  review?: EvidenceReviewPreview | null;
  submitError?: ReviewSubmitError | null;
}) {
  const { t, locale } = useTranslation();
  const [mockReview, setMockReview] = useState<EvidenceReviewPreview | null>(null);
  const current = matchingReview(item, review);
  const preview = process.env.NODE_ENV === "development";
  const mockCurrent = matchingReview(item, mockReview);
  const pending = current?.state === "pending" || (preview && mockCurrent?.state === "pending" && !current);
  const enabled = eligibility === "adult" && preview && !pending && !current;
  const reason = eligibility === "minor" ? t("passport.review.minor") :
    eligibility === "signed_out" ? t("passport.review.sign_in") :
    eligibility === "checking" ? t("passport.review.checking") :
    eligibility === "adult" && preview ? t("passport.review.mock_only") :
    t("passport.review.unavailable");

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
    {pending && <p className="rpg-small" role="status">{t("passport.review.pending")}</p>}
    {submitError && <p className="rpg-small" role="alert">{t(`passport.review.error.${submitError}`)}</p>}
    {!current && !pending && <>
      <p className="rpg-small">{t("passport.review.before_submit")}</p>
      <RpgButton type="button" variant="secondary" disabled={!enabled} onClick={() => setMockReview({
        state: "pending", content: { title: item.title, kind: item.kind, skills: [...item.skills], url: item.url, description: item.description },
      })}>
        {t("passport.review.submit")}
      </RpgButton>
      <p className="rpg-small rpg-muted">{reason}</p>
    </>}
    {mockCurrent && <p className="rpg-small rpg-muted">{t("passport.review.mock_only")}</p>}
  </section>;
}

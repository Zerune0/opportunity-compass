"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslation } from "@/components/rpg/translation";
import { cloudConfigured, getSupabase } from "@/lib/auth/supabase";
import { anonymizeOutcomeSummary, summarizeOutcomes, type PersonalOutcomeSummary } from "@/lib/outcomes";
import type { JournalEntry, Opportunity, OutcomeStage, StudentProfile } from "@/lib/types";
import type { MessageKey } from "@/messages/catalog";
import {
  NOTICE_KEYS,
  initialSharingState,
  readSharing,
  sharingActions,
  userChangeTracker,
  type SharingActions,
  type SharingState,
} from "./outcomes-sharing";

/** Stage labels, looked up by stage key (never by position). */
export const STAGE_LABEL_KEYS: Record<OutcomeStage, MessageKey> = {
  discovered_new: "journal.outcomes.stage.discovered_new",
  understood_eligibility: "journal.outcomes.stage.understood_eligibility",
  prepared_materials: "journal.outcomes.stage.prepared_materials",
  applied: "journal.outcomes.stage.applied",
  participated: "journal.outcomes.stage.participated",
};

/**
 * "My results" in the Journal (tab "Calendar & my results"): the student's own per-stage counts, and optional anonymous
 * sharing (see ./outcomes-sharing for the rules). Signed-in state is only read when this site has accounts
 * (cloudConfigured()); otherwise the section says sharing is not available here and offers no sign-in link.
 */
export function OutcomesSection({ profile, entries, opportunities, today }: {
  profile: StudentProfile;
  entries: JournalEntry[];
  opportunities: Opportunity[];
  today: string;
}) {
  const summary = useMemo(() => summarizeOutcomes({ profile, entries, opportunities }), [profile, entries, opportunities]);
  const candidate = useMemo(() => anonymizeOutcomeSummary(summary, { consent: true, today }), [summary, today]);
  // The preview is reset whenever what it would show (or today) changes, so an outdated preview is never submitted.
  const previewFor = `${today}|${JSON.stringify(candidate)}`;

  const [state, setState] = useState<SharingState>(() => initialSharingState(cloudConfigured()));
  const [shownFor, setShownFor] = useState(previewFor);
  if (shownFor !== previewFor) {
    setShownFor(previewFor);
    if (state.step.kind === "preview" && !state.busy) setState({ ...state, step: { kind: "idle" } });
  }

  const [online, setOnline] = useState(true);
  const stateRef = useRef(state);
  const accountRef = useRef<string | null>(null);
  const candidateRef = useRef(candidate);
  const onlineRef = useRef(online);
  useEffect(() => {
    stateRef.current = state;
    candidateRef.current = candidate;
    onlineRef.current = online;
  });

  // The actions read the latest state through refs, so they are built when a control is used, never during render.
  const actions = useMemo<OutcomesPanelActions>(() => {
    const make = () => sharingActions({
      sb: getSupabase,
      accountId: () => accountRef.current,
      candidate: () => candidateRef.current,
      online: () => onlineRef.current,
      get: () => stateRef.current,
      set: (patch) => {
        stateRef.current = { ...stateRef.current, ...patch };
        setState(stateRef.current);
      },
    });
    return {
      toggle: (checked) => make().toggle(checked),
      openPreview: () => make().openPreview(),
      askWithdraw: () => make().askWithdraw(),
      cancel: () => make().cancel(),
      confirmShare: () => make().confirmShare(),
      confirmWithdraw: () => make().confirmWithdraw(),
      retry: () => make().retry(),
    };
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let alive = true;
    let request = 0;
    const put = (patch: Partial<SharingState>) => {
      stateRef.current = { ...stateRef.current, ...patch };
      setState(stateRef.current);
    };
    // Only a different user resets the step, notice and status (not TOKEN_REFRESHED or a repeated INITIAL_SESSION).
    const onUser = userChangeTracker((id) => {
      if (!alive) return;
      const current = ++request;
      accountRef.current = id;
      put({ sharing: id ? { kind: "loading" } : { kind: "signed_out" }, step: { kind: "idle" }, notice: null, busy: false });
      if (!id) return;
      void readSharing(sb, id).then((sharing) => { if (alive && current === request) put({ sharing }); });
    });
    void sb.auth.getSession().then(({ data }) => onUser(data.session?.user.id ?? null), () => onUser(null));
    const { data: subscription } = sb.auth.onAuthStateChange((_event, session) => onUser(session?.user.id ?? null));
    return () => { alive = false; subscription.subscription.unsubscribe(); };
  }, []);

  return <OutcomesPanel summary={summary} state={state} online={online} actions={actions} />;
}

type OutcomesPanelActions = Pick<SharingActions, "toggle" | "openPreview" | "askWithdraw" | "cancel" | "confirmShare" | "confirmWithdraw" | "retry">;

/** The section's markup for one state (rendered directly by tests). */
export function OutcomesPanel({ summary, state, online, actions }: {
  summary: PersonalOutcomeSummary;
  state: SharingState;
  online: boolean;
  actions: OutcomesPanelActions;
}) {
  const { t, locale } = useTranslation();
  const ids = useId();
  const headingId = `${ids}-heading`;
  const previewHeadingId = `${ids}-preview`;
  const withdrawHeadingId = `${ids}-withdraw`;
  const stepRef = useRef<HTMLDivElement>(null);
  const { sharing, step, busy, notice } = state;

  // Focus moves to the preview (or the withdrawal confirmation) when it opens.
  useEffect(() => {
    if (step.kind !== "idle") stepRef.current?.focus();
  }, [step.kind]);

  const ready = sharing.kind === "ready" ? sharing : null;
  const blocked = busy || !online;
  const checked = step.kind === "preview" ? true : step.kind === "confirm_withdraw" ? false : !!ready?.consent;

  return <section id="journal-outcomes" className="rpg-card rpg-stack print:hidden" aria-labelledby={headingId} lang={locale}>
    <h2 id={headingId}>{t("journal.outcomes.heading")}</h2>
    <p>{t("journal.outcomes.disclaimer")}</p>
    <dl className="rpg-stack">
      {summary.stages.map((stage) => <div key={stage.stage} className="rpg-row">
        <dt>{t(STAGE_LABEL_KEYS[stage.stage])}</dt>
        <dd>{t("journal.outcomes.counts", { self: stage.self_reported, simulated: stage.simulated })}</dd>
      </div>)}
    </dl>
    <p className="rpg-small rpg-muted">{t("journal.outcomes.local")}</p>

    {sharing.kind === "unconfigured" && <p>{t("journal.outcomes.unconfigured")}</p>}

    {sharing.kind === "signed_out" && <>
      <label className="rpg-row">
        <input type="checkbox" checked={false} disabled readOnly />
        {t("journal.outcomes.toggle")}
      </label>
      <p><Link href="/account">{t("journal.outcomes.sign_in")}</Link> {t("journal.outcomes.sign_in_note")}</p>
    </>}

    {sharing.kind === "loading" && <p>{t("journal.outcomes.loading")}</p>}

    {sharing.kind === "read_error" && <div className="rpg-stack">
      <p>{t("journal.outcomes.read_error")}</p>
      <div className="rpg-row"><button type="button" className="rpg-button" onClick={() => void actions.retry()} disabled={busy}>{t("journal.outcomes.retry")}</button></div>
    </div>}

    {ready && <>
      <label className="rpg-row">
        <input type="checkbox" checked={checked} disabled={blocked} onChange={(event) => actions.toggle(event.target.checked)} />
        {t("journal.outcomes.toggle")}
      </label>
      <p>{ready.consent ? t("journal.outcomes.status_on") : t("journal.outcomes.status_off")}</p>
      <p>{ready.periods.length ? t("journal.outcomes.shared", { periods: ready.periods.join(t("site.list.separator")) }) : t("journal.outcomes.shared_none")}</p>
      {step.kind === "idle" && (ready.consent || ready.periods.length > 0) && <div className="rpg-row">
        {ready.consent && <button type="button" className="rpg-button" onClick={actions.openPreview} disabled={blocked}>{t("journal.outcomes.update")}</button>}
        <button type="button" className="rpg-button" onClick={actions.askWithdraw} disabled={blocked}>{t("journal.outcomes.withdraw")}</button>
      </div>}

      {step.kind === "preview" && <div ref={stepRef} tabIndex={-1} role="region" aria-labelledby={previewHeadingId} className="rpg-stack">
        <h3 id={previewHeadingId}>{t("journal.outcomes.preview.heading")}</h3>
        <p>{t("journal.outcomes.preview.fields")}</p>
        <pre className="rpg-code" lang="en" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(step.summary, null, 2)}</pre>
        <div className="rpg-row">
          <button type="button" className="rpg-button" onClick={() => void actions.confirmShare()} disabled={blocked}>{t("journal.outcomes.preview.confirm")}</button>
          <button type="button" className="rpg-button" onClick={actions.cancel} disabled={busy}>{t("journal.outcomes.preview.cancel")}</button>
        </div>
      </div>}

      {step.kind === "confirm_withdraw" && <div ref={stepRef} tabIndex={-1} role="region" aria-labelledby={withdrawHeadingId} className="rpg-stack">
        <h3 id={withdrawHeadingId}>{t("journal.outcomes.withdraw.heading")}</h3>
        <p>{t("journal.outcomes.withdraw.body")}</p>
        <div className="rpg-row">
          <button type="button" className="rpg-button" onClick={() => void actions.confirmWithdraw()} disabled={blocked}>{t("journal.outcomes.withdraw.confirm")}</button>
          <button type="button" className="rpg-button" onClick={actions.cancel} disabled={busy}>{t("journal.outcomes.withdraw.cancel")}</button>
        </div>
      </div>}

      {busy && <p>{t("journal.outcomes.busy")}</p>}
      {!online && <p>{t("journal.outcomes.offline")}</p>}
    </>}

    {/* Always mounted, so screen readers announce results that appear later. */}
    <p role="status" aria-live="polite">{notice ? t(NOTICE_KEYS[notice]) : ""}</p>
  </section>;
}

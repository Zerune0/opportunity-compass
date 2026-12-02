/**
 * B5 "My results": the sharing flow behind app/journal/OutcomesSection.tsx, kept apart from React so it can be tested
 * with a mocked lib/outcomes/cloud.
 *
 * Rules:
 * - Nothing is sent until the student opens the preview and presses "I agree, share this exact summary"; the object
 *   sent is exactly the previewed one (never recomputed between preview and submit).
 * - Withdrawing deletes every shared summary, so both ways of withdrawing (turning the toggle off and the Withdraw
 *   button) only open a confirmation step; the request is sent from that step.
 * - Every result has its own message (shared / consent not recorded / no consent / invalid / error / withdrawn /
 *   withdrawal failed); the busy flag is always cleared (try/finally).
 * - After sharing or withdrawing, the sharing status and the shared months ("Shared: 2026-11") are read again.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnonymizedOutcomeSummary } from "@/lib/outcomes";
import {
  fetchMySubmissions,
  fetchShareOutcomesConsent,
  giveShareOutcomesConsent,
  submitOutcomeSummary,
  withdrawShareOutcomesConsent,
} from "@/lib/outcomes/cloud";
import type { MessageKey } from "@/messages/catalog";

/** Where sharing stands for this browser and account. */
export type Sharing =
  | { kind: "unconfigured" } // cloudConfigured() is false: this site has no accounts
  | { kind: "signed_out" }
  | { kind: "loading" }
  | { kind: "read_error" }
  | { kind: "ready"; consent: boolean; periods: string[] };

/** The step open below the toggle. */
export type SharingStep =
  | { kind: "idle" }
  | { kind: "preview"; summary: AnonymizedOutcomeSummary }
  | { kind: "confirm_withdraw" };

export type SharingNotice =
  | "shared"
  | "consent_error"
  | "no_consent"
  | "invalid"
  | "error"
  | "withdrawn"
  | "withdraw_error";

export interface SharingState {
  sharing: Sharing;
  step: SharingStep;
  busy: boolean;
  notice: SharingNotice | null;
}

export const NOTICE_KEYS: Record<SharingNotice, MessageKey> = {
  shared: "journal.outcomes.notice.shared",
  consent_error: "journal.outcomes.notice.consent_error",
  no_consent: "journal.outcomes.notice.no_consent",
  invalid: "journal.outcomes.notice.invalid",
  error: "journal.outcomes.notice.error",
  withdrawn: "journal.outcomes.notice.withdrawn",
  withdraw_error: "journal.outcomes.notice.withdraw_error",
};

export function initialSharingState(configured: boolean): SharingState {
  return { sharing: configured ? { kind: "loading" } : { kind: "unconfigured" }, step: { kind: "idle" }, busy: false, notice: null };
}

/** Consent and shared months for one account; a failure of either read is a read error (never "not sharing"). */
export async function readSharing(sb: SupabaseClient, accountId: string): Promise<Sharing> {
  try {
    const [consent, submissions] = await Promise.all([fetchShareOutcomesConsent(sb, accountId), fetchMySubmissions(sb, accountId)]);
    if (consent === null || submissions === null) return { kind: "read_error" };
    return { kind: "ready", consent, periods: [...new Set(submissions.map((s) => s.period))] };
  } catch {
    return { kind: "read_error" };
  }
}

/**
 * Records consent, then submits `summary` exactly as given (the previewed object).
 * consent_error: the consent could not be recorded, so nothing was submitted.
 */
export async function shareSummary(
  sb: SupabaseClient,
  accountId: string,
  summary: AnonymizedOutcomeSummary,
): Promise<"shared" | "consent_error" | "no_consent" | "invalid" | "error"> {
  if (!(await giveShareOutcomesConsent(sb, accountId))) return "consent_error";
  const result = await submitOutcomeSummary(sb, accountId, summary);
  return result.ok ? "shared" : result.reason;
}

/**
 * Calls `onUser` only when the signed-in user id actually changes (including the first value). Token refreshes and the
 * repeated initial session for the same user do not reset what the student is doing.
 */
export function userChangeTracker(onUser: (id: string | null) => void): (id: string | null) => void {
  let known = false;
  let current: string | null = null;
  return (id) => {
    if (known && id === current) return;
    known = true;
    current = id;
    onUser(id);
  };
}

export interface SharingDeps {
  sb: () => SupabaseClient | null;
  accountId: () => string | null;
  /** The anonymized summary the preview would show now (consent given, today's month). */
  candidate: () => AnonymizedOutcomeSummary | null;
  online: () => boolean;
  get: () => SharingState;
  set: (patch: Partial<SharingState>) => void;
}

/** The student's actions. Each one checks the current state, so a stale click does nothing. */
export function sharingActions(deps: SharingDeps) {
  const { get, set } = deps;
  const ready = () => {
    const s = get().sharing;
    return s.kind === "ready" ? s : null;
  };

  async function refresh(): Promise<void> {
    const sb = deps.sb();
    const id = deps.accountId();
    if (!sb || !id) return;
    set({ sharing: await readSharing(sb, id) });
  }

  function openPreview(): void {
    if (!ready() || get().busy) return;
    const summary = deps.candidate();
    if (!summary) return;
    set({ step: { kind: "preview", summary }, notice: null });
  }

  function askWithdraw(): void {
    if (!ready() || get().busy) return;
    set({ step: { kind: "confirm_withdraw" }, notice: null });
  }

  function cancel(): void {
    if (get().busy) return;
    set({ step: { kind: "idle" } });
  }

  /** The toggle: on opens the preview; off opens the withdrawal confirmation. Nothing is sent from here. */
  function toggle(checked: boolean): void {
    const sharing = ready();
    if (!sharing) return;
    const { step } = get();
    if (checked) {
      if (step.kind === "confirm_withdraw" || sharing.consent) cancel();
      else openPreview();
    } else if (step.kind === "preview") cancel();
    else if (sharing.consent) askWithdraw();
  }

  async function confirmShare(): Promise<void> {
    const sb = deps.sb();
    const id = deps.accountId();
    const { step, busy } = get();
    if (!sb || !id || busy || step.kind !== "preview" || !ready() || !deps.online()) return;
    set({ busy: true, notice: null });
    try {
      const result = await shareSummary(sb, id, step.summary);
      set({ notice: result, step: result === "error" || result === "consent_error" ? step : { kind: "idle" } });
      await refresh();
    } catch {
      set({ notice: "error" });
    } finally {
      set({ busy: false });
    }
  }

  async function confirmWithdraw(): Promise<void> {
    const sb = deps.sb();
    const id = deps.accountId();
    const { step, busy } = get();
    if (!sb || !id || busy || step.kind !== "confirm_withdraw" || !ready() || !deps.online()) return;
    set({ busy: true, notice: null });
    try {
      const ok = await withdrawShareOutcomesConsent(sb, id);
      set({ notice: ok ? "withdrawn" : "withdraw_error", step: ok ? { kind: "idle" } : step });
      await refresh();
    } catch {
      set({ notice: "withdraw_error" });
    } finally {
      set({ busy: false });
    }
  }

  async function retry(): Promise<void> {
    if (get().busy) return;
    set({ sharing: { kind: "loading" } });
    await refresh();
  }

  return { toggle, openPreview, askWithdraw, cancel, confirmShare, confirmWithdraw, retry, refresh };
}

export type SharingActions = ReturnType<typeof sharingActions>;

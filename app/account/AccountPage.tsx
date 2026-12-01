"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { QuestCard, RpgButton, StatusTag } from "@/components/rpg";
import { useOnline } from "@/components/rpg/use-online";
import { useTranslation } from "@/components/rpg/translation";
import { ageBandFrom } from "@/lib/auth/age";
import { accountActions } from "@/lib/auth/actions";
import { MINOR_SENSITIVE_CONFIRM_LABEL, canTurnOnSensitiveSync, isMinorBand } from "@/lib/auth/minors";
import { downloadBackup } from "@/lib/backup";
import { LEGAL_IS_DRAFT, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/auth/legal";
import { cloudConfigured, getSupabase } from "@/lib/auth/supabase";
import { bindAccount, clearSyncedDataFromBrowser, isBoundTo, readLocalSides, resolveConflict, syncAll, unsyncedKeys } from "@/lib/sync/client";
import { uploadSummary, type SyncKey } from "@/lib/sync/plan";
import type { AgeBand } from "@/lib/types";

const KEY_LABELS: Record<SyncKey, string> = {
  profile: "Profile",
  saved_opportunity_ids: "Saved opportunities",
  journal: "Quest Journal entries",
  materials: "Application materials",
  plan_snapshots: "Saved route plans",
  view_preference: "View preference",
};

const BAND_LABELS: Record<AgeBand, string> = { under_13: "Under 13", "13_17": "13–17", "18_plus": "18 or older" };

function localToday(): string {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

type AccountRow = { id: string; age_band: AgeBand; roles: string[] };

/**
 * Remembered in this browser for 24 hours after an under-13 attempt, so the form is not simply retried with another year.
 * It expires so that the next person on a shared school computer is not blocked for good.
 */
const AGE_BLOCK_KEY = "oc:age_gate_under_13";
const AGE_BLOCK_MS = 24 * 60 * 60 * 1000;
function ageBlocked(): boolean {
  try {
    const at = Number(window.localStorage.getItem(AGE_BLOCK_KEY));
    if (Number.isFinite(at) && at > 0 && Date.now() - at < AGE_BLOCK_MS) return true;
    window.localStorage.removeItem(AGE_BLOCK_KEY);
    return false;
  } catch { return false; }
}
function rememberAgeBlock(): void {
  try { window.localStorage.setItem(AGE_BLOCK_KEY, String(Date.now())); } catch { /* storage unavailable: the message still shows this time */ }
}

/** Account page (launch task L2/L3): sign in with an email link, create an account (13+), sync this browser with the cloud. */
export function AccountPage() {
  const { t, locale } = useTranslation();
  if (!cloudConfigured()) {
    return (
      <div className="rpg-stack rpg-stack--loose" lang={locale}>
        <header className="rpg-head crt"><h1>{t("account.title")}</h1></header>
        <QuestCard>
          <h2>{t("account.unavailable.title")}</h2>
          <p>{t("account.unavailable.local")}</p>
          <p>{t("account.unavailable.backup.before")} <Link href="/data">{t("account.unavailable.backup.link")}</Link>{t("account.unavailable.backup.after")}</p>
        </QuestCard>
        <ExportData />
      </div>
    );
  }
  return <CloudAccount />;
}

function CloudAccount() {
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountRow | null | undefined>(undefined);
  const [allowSensitive, setAllowSensitive] = useState(false);
  const [hasCurrentConsent, setHasCurrentConsent] = useState(true);
  const [tooYoung, setTooYoung] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    // Read the under-13 note from this browser after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTooYoung(ageBlocked());
    // A sign-in link that failed comes back with ?error=…; say so instead of showing the form silently.
    const params = new URLSearchParams(window.location.search);
    const code = params.get("error_code");
    if (params.get("error")) {
      setMessage(
        code === "otp_expired"
          ? "That sign-in link has expired or was already used (some school email systems open links to scan them). Send a new email below."
          : `Sign-in did not work: ${params.get("error_description") ?? params.get("error")}`,
      );
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (!sb) return;
    const cameFromLink = new URLSearchParams(window.location.search).has("code");
    sb.auth.getSession().then(({ data, error }) => {
      setSession(data.session);
      // A link opened in a different browser (or app) than the one that asked for it cannot finish signing in.
      if (cameFromLink && !data.session) {
        setMessage(
          `This sign-in link was opened in a different browser from the one where you asked for it${error ? ` (${error.message})` : ""}. ` +
            "Ask for a new email here, then open the link in this same browser, or copy the link and paste it into this browser's address bar.",
        );
      }
      if (cameFromLink) window.history.replaceState(null, "", window.location.pathname);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  const loadAccount = useCallback(async () => {
    if (!sb || !session) return;
    const { data, error } = await sb.from("accounts").select("id, age_band, roles").eq("id", session.user.id).maybeSingle();
    if (error) { setMessage(`Could not load your account: ${error.message}`); return; }
    setAccount((data as AccountRow | null) ?? null);
    const consents = await sb.from("consents").select("document, version, withdrawn_on").eq("account_id", session.user.id);
    if (consents.error) { setMessage(`Could not load your agreements: ${consents.error.message}. Reload the page to try again.`); setAccount(undefined); return; }
    const active = (consents.data ?? []).filter((c) => c.withdrawn_on === null);
    setAllowSensitive(active.some((c) => c.document === "sync_sensitive"));
    setHasCurrentConsent(
      active.some((c) => c.document === "terms" && c.version === TERMS_VERSION) &&
        active.some((c) => c.document === "privacy" && c.version === PRIVACY_VERSION),
    );
  }, [sb, session]);

  useEffect(() => {
    // Reading the account after sign-in; setState happens after the request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (session) void loadAccount(); else setAccount(undefined);
  }, [session, loadAccount]);

  if (!sb || session === undefined) return <p>Loading…</p>;

  return (
    <div className="rpg-stack rpg-stack--loose">
      <header className="rpg-head crt">
        <h1>Account</h1>
        <p>An account is optional. Without one, everything still works and stays in this browser.</p>
      </header>
      {message && <p role="status">{message}</p>}
      {tooYoung && (
        <QuestCard>
          <h2>Accounts are for ages 13 and up</h2>
          <p>You can still use everything without an account. Your data stays in this browser; you can <Link href="/data">export a backup file</Link>.</p>
          <p className="rpg-small rpg-muted">On a shared computer, this message clears after 24 hours.</p>
        </QuestCard>
      )}
      {!tooYoung && !session && <SignIn onMessage={setMessage} />}
      {!tooYoung && session && account === null && (
        <CreateAccount onDone={loadAccount} onTooYoung={() => setTooYoung(true)} onMessage={setMessage} />
      )}
      {session && account && !hasCurrentConsent && <ConsentUpdate accountId={account.id} onDone={loadAccount} onMessage={setMessage} />}
      {session && account && (() => {
        const can = accountActions(hasCurrentConsent);
        return (
          <>
            <QuestCard>
              <h2>Signed in</h2>
              <p>{session.user.email} · Age group: {BAND_LABELS[account.age_band]}</p>
              <span className="rpg-row">
                <RpgButton variant="secondary" onClick={() => void sb.auth.signOut()}>Sign out</RpgButton>
                <RpgButton
                  variant="secondary"
                  onClick={() => void signOutAndClear(sb, account.id, allowSensitive, can.sync, setMessage)}
                >
                  Sign out and remove my data from this browser
                </RpgButton>
              </span>
              <p className="rpg-small rpg-muted">On a shared or school computer, use the second button.</p>
            </QuestCard>
            {can.sync && <SyncPanel accountId={account.id} allowSensitive={allowSensitive} onMessage={setMessage} />}
            {isMinorBand(account.age_band) && <MinorDefaults />}
            {(allowSensitive || can.turnOnSensitiveSync) && (
              <SensitiveConsent accountId={account.id} ageBand={account.age_band} allowed={allowSensitive} onChange={loadAccount} onMessage={setMessage} />
            )}
            <ExportData signedIn={can.sync} />
            <DeleteAccount onMessage={setMessage} />
          </>
        );
      })()}
      {!(session && account) && <ExportData />}
    </div>
  );
}

/**
 * Shared computers: sync first so recent edits reach the account, then clear everything this site stores in this browser.
 * If some edits are still not in the account (offline, sync failed, unresolved differences), name them and ask before deleting.
 */
async function signOutAndClear(sb: SupabaseClient, accountId: string, allowSensitive: boolean, canSync: boolean, onMessage: (m: string) => void) {
  // Without agreement to the current terms nothing is synced, so the list below names what would be lost.
  if (canSync && isBoundTo(accountId)) {
    try { await syncAll(sb, accountId, allowSensitive); } catch { /* the check below lists what did not reach the account */ }
  }
  // Route plans without the sensitive-details consent never leave this browser, so they are listed here too.
  const pending = unsyncedKeys();
  const lines = pending.map((k) => `- ${KEY_LABELS[k]}`).join("\n");
  const question = pending.length
    ? `These changes are NOT in your account yet and will be lost:\n${lines}\n\nSign out and remove all Opportunity Compass data from this browser anyway?`
    : "Sign out and remove all Opportunity Compass data from this browser (profile, Quest Journal, materials, saved items, simulated support and Connect demo data)? What was synced stays in your account.";
  if (!window.confirm(question)) { onMessage("Nothing was removed."); return; }
  clearSyncedDataFromBrowser();
  await sb.auth.signOut();
}

/**
 * Sign in by email: a one-time link, plus a code box for emails that include a code.
 * School email systems often open links to scan them, which uses up a one-time link before the student clicks it;
 * a code cannot be used up that way. The code appears in the email only once the project sends mail through its own
 * SMTP service with a template containing {{ .Token }} (docs/backend-setup.md).
 */
function SignIn({ onMessage }: { onMessage: (m: string) => void }) {
  const online = useOnline();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb || !online) return;
    setBusy(true);
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/account` } });
    setBusy(false);
    if (error) onMessage(`Could not send the sign-in email: ${error.message}`);
    else { setSent(true); onMessage(""); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb || !online) return;
    setBusy(true);
    const { error } = await sb.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) onMessage(`That code did not work: ${error.message}. Check the newest email, or send a new code.`);
  }

  return (
    <QuestCard>
      <h2>Sign in or create an account</h2>
      {!online && <p role="status">Sign-in needs an internet connection. Your data stays in this browser while offline.</p>}
      {!sent ? (
        <>
          <p>We email you a sign-in link. There is no password.</p>
          <form className="rpg-stack" onSubmit={send}>
            <label htmlFor="account-email">Email</label>
            <input id="account-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <RpgButton type="submit" disabled={busy || !online}>Email me a sign-in link</RpgButton>
          </form>
        </>
      ) : (
        <>
          <p role="status">We sent an email to <strong>{email}</strong>. Open the link in this same browser. It can take a minute to arrive; check your spam folder too.</p>
          <p className="rpg-small rpg-muted">If the email shows a sign-in code instead, or the link says it has expired, type the code here:</p>
          <form className="rpg-stack" onSubmit={verify}>
            <label htmlFor="account-code">Sign-in code</label>
            <input
              id="account-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))}
            />
            <RpgButton type="submit" disabled={busy || !online}>Sign in</RpgButton>
          </form>
          <span className="rpg-row">
            <RpgButton variant="secondary" disabled={busy} onClick={() => { setSent(false); setCode(""); }}>Send again or use a different email</RpgButton>
          </span>
        </>
      )}
    </QuestCard>
  );
}

function CreateAccount({ onDone, onTooYoung, onMessage }: { onDone: () => void; onTooYoung: () => void; onMessage: (m: string) => void }) {
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [agree, setAgree] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    const band = ageBandFrom(Number(year), Number(month), localToday());
    if (band === null) { onMessage("Please check the year and month of birth."); return; }
    if (band === "under_13") {
      // Keep the message, and remove the sign-in record so no email address is kept.
      rememberAgeBlock();
      onTooYoung();
      const { error } = await sb.rpc("delete_my_account");
      await sb.auth.signOut();
      if (error) onMessage(`We could not remove the sign-in record for this email (${error.message}). Please contact us to have it deleted.`);
      return;
    }
    const { error } = await sb.rpc("create_my_account", { p_age_band: band, p_terms_version: TERMS_VERSION, p_privacy_version: PRIVACY_VERSION });
    if (error) { onMessage(`Could not create the account: ${error.message}`); return; }
    onDone();
  }
  return (
    <QuestCard>
      <h2>Create your account</h2>
      <p>We only ask for the year and month you were born, to check that you are 13 or older. We keep only your age group, not your birth date.</p>
      <form className="rpg-stack" onSubmit={submit}>
        <label htmlFor="birth-year">Year of birth</label>
        <input id="birth-year" inputMode="numeric" pattern="[0-9]{4}" required value={year} onChange={(e) => setYear(e.target.value)} />
        <label htmlFor="birth-month">Month of birth</label>
        <select id="birth-month" required value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Choose a month</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString("en-US", { month: "long" })}</option>)}
        </select>
        <label className="rpg-row">
          <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>I agree to the <Link href="/legal/terms">Terms</Link> and the <Link href="/legal/privacy">Privacy Policy</Link>{LEGAL_IS_DRAFT ? " (drafts under review)" : ""}.</span>
        </label>
        <RpgButton type="submit">Create account</RpgButton>
      </form>
    </QuestCard>
  );
}

/** Shown when the account has no agreement to the current versions (a failed sign-up step, or updated documents). */
function ConsentUpdate({ accountId, onDone, onMessage }: { accountId: string; onDone: () => void; onMessage: (m: string) => void }) {
  const [agree, setAgree] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    const { error } = await sb.from("consents").insert([
      { account_id: accountId, document: "terms", version: TERMS_VERSION },
      { account_id: accountId, document: "privacy", version: PRIVACY_VERSION },
    ]);
    if (error) { onMessage(`Could not save your agreement: ${error.message}`); return; }
    onDone();
  }
  return (
    <QuestCard>
      <h2>Please review the updated terms</h2>
      <form className="rpg-stack" onSubmit={submit}>
        <label className="rpg-row">
          <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>I agree to the current <Link href="/legal/terms">Terms</Link> and <Link href="/legal/privacy">Privacy Policy</Link>{LEGAL_IS_DRAFT ? " (drafts under review)" : ""}.</span>
        </label>
        <RpgButton type="submit">Continue</RpgButton>
      </form>
      <p className="rpg-small rpg-muted">Until then, nothing is synced. Your data in this browser is unchanged. If you do not agree, you can still sign out, stop syncing sensitive details, export your data or delete your account below.</p>
    </QuestCard>
  );
}

function SyncPanel({ accountId, allowSensitive, onMessage }: { accountId: string; allowSensitive: boolean; onMessage: (m: string) => void }) {
  const online = useOnline();
  const [bound, setBound] = useState(true);
  const [conflicts, setConflicts] = useState<{ key: SyncKey; revision: number | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ key: SyncKey; count: number }[]>([]);

  useEffect(() => {
    // Read this browser's stored data after mount (localStorage is not available during server rendering).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBound(isBoundTo(accountId));
    setSummary(uploadSummary(readLocalSides(allowSensitive), allowSensitive));
  }, [accountId, allowSensitive]);

  async function run() {
    const sb = getSupabase();
    if (!sb || !online) return;
    setBusy(true);
    try {
      const result = await syncAll(sb, accountId, allowSensitive);
      setConflicts(result.conflicts);
      onMessage(result.conflicts.length ? "Synced. Some items differ between this browser and your account; choose which copy to keep below." : "Synced.");
    } catch (e) {
      onMessage(`Sync failed: ${e instanceof Error ? e.message : String(e)}. Nothing in this browser was lost.`);
    } finally {
      setBusy(false);
    }
  }

  function link(mode: "merge" | "replace") {
    if (!online) return;
    if (mode === "replace" && !window.confirm("Replace this browser's profile, Quest Journal, materials and saved items with the ones in your account? Export a backup first if you want to keep them.")) return;
    bindAccount(accountId, mode);
    setBound(true);
    void run();
  }

  async function keep(key: SyncKey, revision: number | null, side: "device" | "cloud") {
    const sb = getSupabase();
    if (!sb || !online) return;
    try {
      const done = await resolveConflict(sb, accountId, key, side, allowSensitive, revision);
      if (!done) { onMessage(`${KEY_LABELS[key]} changed again on another device. Nothing was overwritten; sync again and choose.`); return; }
      setConflicts((c) => c.filter((x) => x.key !== key));
    } catch (e) {
      onMessage(`Could not save your choice: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <QuestCard>
      <h2>Sync this browser</h2>
      {!online && <p role="status">Sync needs an internet connection. You can keep using your data in this browser.</p>}
      {!bound ? (
        <>
          <p>This browser is not linked to this account yet. It holds:</p>
          {summary.length ? <ul className="rpg-list">{summary.map((s) => <li key={s.key}>{KEY_LABELS[s.key]}: {s.count}</li>)}</ul> : <p>Nothing that would be synced.</p>}
          <p>Is this data yours? If someone else used this browser, do not copy it into your account.</p>
          {!allowSensitive && <p className="rpg-small rpg-muted">Your date of birth, status labels, transport note and route plans stay in this browser unless you turn on syncing for sensitive details below.</p>}
          <span className="rpg-row">
            <RpgButton disabled={busy || !online} onClick={() => link("merge")}>It&apos;s mine: copy it into my account</RpgButton>
            <RpgButton variant="secondary" disabled={busy || !online} onClick={() => link("replace")}>Use only my account&apos;s data here</RpgButton>
          </span>
        </>
      ) : (
        <RpgButton disabled={busy || !online} onClick={() => void run()}>Sync now</RpgButton>
      )}
      {conflicts.length > 0 && (
        <ul className="rpg-list">
          {conflicts.map(({ key, revision }) => (
            <li key={key} className="rpg-stack">
              <span><StatusTag tone="warning">Different in both places</StatusTag> {KEY_LABELS[key]}</span>
              <span className="rpg-row">
                <RpgButton variant="secondary" disabled={!online} onClick={() => void keep(key, revision, "device")}>Keep this browser&apos;s copy</RpgButton>
                <RpgButton variant="secondary" disabled={!online} onClick={() => void keep(key, revision, "cloud")}>Keep the account&apos;s copy</RpgButton>
              </span>
            </li>
          ))}
        </ul>
      )}
    </QuestCard>
  );
}

/** 13–17 accounts: what is stricter (lib/auth/minors.ts; same rule as the Talent Board in lib/connect/protection.ts). */
function MinorDefaults() {
  return (
    <QuestCard>
      <h2>Stricter defaults for ages 13–17</h2>
      <ul className="rpg-list">
        <li>Before you turn on syncing for sensitive details, you confirm that you talked with a parent, guardian or teacher. Turning it off never needs a confirmation.</li>
        <li>Your age group cannot be changed from this page.</li>
        <li>On the Talent Board, profiles under 18 or in grade 12 or below get stricter defaults: your collaboration note is not shared, and invitations are held until you review them with a trusted adult.</li>
      </ul>
    </QuestCard>
  );
}

function SensitiveConsent({ accountId, ageBand, allowed, onChange, onMessage }: { accountId: string; ageBand: AgeBand; allowed: boolean; onChange: () => void; onMessage: (m: string) => void }) {
  const [talkedWithAdult, setTalkedWithAdult] = useState(false);
  const minor = isMinorBand(ageBand);
  const canTurnOn = canTurnOnSensitiveSync(ageBand, talkedWithAdult);
  async function toggle() {
    const sb = getSupabase();
    if (!sb) return;
    if (!allowed && !canTurnOn) return;
    const result = allowed
      ? await sb.from("consents").update({ withdrawn_on: localToday() /* the database sets today's date */ }).eq("account_id", accountId).eq("document", "sync_sensitive").is("withdrawn_on", null)
      : await sb.from("consents").insert({ account_id: accountId, document: "sync_sensitive", version: PRIVACY_VERSION });
    if (result.error) onMessage(`Could not change this setting: ${result.error.message}`);
    onChange();
  }
  return (
    <QuestCard>
      <h2>Sensitive details</h2>
      <p>Your date of birth, status labels (for example first-generation or low-income), transport note and saved route plans {allowed ? "are synced to your account." : "stay only in this browser."}</p>
      {!allowed && minor && (
        <label className="rpg-row">
          <input type="checkbox" checked={talkedWithAdult} onChange={(e) => setTalkedWithAdult(e.target.checked)} />
          <span>{MINOR_SENSITIVE_CONFIRM_LABEL}</span>
        </label>
      )}
      <RpgButton variant="secondary" disabled={!allowed && !canTurnOn} onClick={() => void toggle()}>{allowed ? "Stop syncing sensitive details" : "Also sync sensitive details"}</RpgButton>
      {allowed && <p className="rpg-small rpg-muted">Stopping does not delete copies already in your account; sync again after editing your profile, or delete your account to remove everything.</p>}
    </QuestCard>
  );
}

function DeleteAccount({ onMessage }: { onMessage: (m: string) => void }) {
  async function remove() {
    const sb = getSupabase();
    if (!sb) return;
    if (!window.confirm("Delete your account and everything stored in it? This cannot be undone. The data in this browser stays.")) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) { onMessage(`Could not delete the account: ${error.message}`); return; }
    await sb.auth.signOut();
    onMessage("Your account and its data were deleted. The data in this browser was kept.");
  }
  return (
    <QuestCard>
      <h2>Delete account</h2>
      <p>Export your data above first if you want to keep a copy.</p>
      <RpgButton variant="secondary" onClick={() => void remove()}>Delete my account</RpgButton>
    </QuestCard>
  );
}

/**
 * "Export all my data": the same backup file as Your data (lib/backup.ts), so it imports on /data in any browser.
 * It holds what is stored in this browser; when signed in, syncing first brings in the account's newest data.
 */
function ExportData({ signedIn = false }: { signedIn?: boolean }) {
  const { t, locale } = useTranslation();
  const [notice, setNotice] = useState<{ kind: "error" } | { kind: "started"; name: string; tooLarge: boolean } | null>(null);
  function run() {
    const result = downloadBackup(localToday());
    if (!result.ok) { setNotice({ kind: "error" }); return; }
    setNotice({ kind: "started", name: result.file_name, tooLarge: result.too_large });
  }
  return (
    <QuestCard aria-labelledby="account-export-title" lang={locale}>
      <h2 id="account-export-title">{t("account.export.title")}</h2>
      <p>
        {t("account.export.description.before")}{" "}
        <Link href="/data">{t("account.export.description.link")}</Link>{t("account.export.description.after")}
      </p>
      {signedIn && <p className="rpg-small rpg-muted">{t("account.export.signed_in")}</p>}
      <RpgButton onClick={run}>{t("account.export.button")}</RpgButton>
      <p role="status" className="rpg-small">{notice?.kind === "error" ? t("account.export.error") : notice?.kind === "started" ? `${t("account.export.started", { name: notice.name })}${notice.tooLarge ? ` ${t("account.export.too_large")}` : ""}` : ""}</p>
    </QuestCard>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { QuestCard, RpgButton, StatusTag } from "@/components/rpg";
import { useOnline } from "@/components/rpg/use-online";
import { useTranslation } from "@/components/rpg/translation";
import { ageBandFrom } from "@/lib/auth/age";
import { accountActions } from "@/lib/auth/actions";
import { canTurnOnSensitiveSync, isMinorBand } from "@/lib/auth/minors";
import { downloadBackup } from "@/lib/backup";
import { LEGAL_IS_DRAFT, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/auth/legal";
import { cloudConfigured, getSupabase } from "@/lib/auth/supabase";
import { clearOfflineCaches } from "@/lib/pwa-cache";
import { bindAccount, clearSyncedDataFromBrowser, isBoundTo, readLocalSides, resolveConflict, syncAll, unsyncedKeys } from "@/lib/sync/client";
import { uploadSummary, type SyncKey } from "@/lib/sync/plan";
import type { AgeBand } from "@/lib/types";
import type { MessageKey } from "@/messages/catalog";

const KEY_LABEL_KEYS: Record<SyncKey, MessageKey> = {
  profile: "account.sync.key.profile",
  saved_opportunity_ids: "account.sync.key.saved_opportunity_ids",
  journal: "account.sync.key.journal",
  materials: "account.sync.key.materials",
  plan_snapshots: "account.sync.key.plan_snapshots",
  view_preference: "account.sync.key.view_preference",
};
const BAND_KEYS: Record<AgeBand, MessageKey> = {
  under_13: "account.age_band.under_13",
  "13_17": "account.age_band.13_17",
  "18_plus": "account.age_band.18_plus",
};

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
  const { t, locale } = useTranslation();
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountRow | null | undefined>(undefined);
  const [allowSensitive, setAllowSensitive] = useState(false);
  const [hasCurrentConsent, setHasCurrentConsent] = useState(true);
  const [tooYoung, setTooYoung] = useState(false);
  const [message, setMessage] = useState<string | { key: MessageKey; values?: Record<string, string | number> }>("");

  useEffect(() => {
    // Read the under-13 note from this browser after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTooYoung(ageBlocked());
    // A sign-in link that failed comes back with ?error=…; say so instead of showing the form silently.
    const params = new URLSearchParams(window.location.search);
    const code = params.get("error_code");
    if (params.get("error")) {
      setMessage(code === "otp_expired"
        ? { key: "account.error.expired" }
        : { key: "account.error.sign_in", values: { error: params.get("error_description") ?? params.get("error") ?? "" } });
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
        setMessage({ key: "account.error.other_browser", values: { detail: error ? ` (${error.message})` : "" } });
      }
      if (cameFromLink) window.history.replaceState(null, "", window.location.pathname);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  const loadAccount = useCallback(async () => {
    if (!sb || !session) return;
    const { data, error } = await sb.from("accounts").select("id, age_band, roles").eq("id", session.user.id).maybeSingle();
    if (error) { setMessage({ key: "account.error.load", values: { error: error.message } }); return; }
    setAccount((data as AccountRow | null) ?? null);
    const consents = await sb.from("consents").select("document, version, withdrawn_on").eq("account_id", session.user.id);
    if (consents.error) { setMessage({ key: "account.error.agreements", values: { error: consents.error.message } }); setAccount(undefined); return; }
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

  if (!sb || session === undefined) return <p lang={locale}>{t("account.loading")}</p>;

  return (
    <div className="rpg-stack rpg-stack--loose" lang={locale}>
      <header className="rpg-head crt">
        <h1>{t("account.title")}</h1>
        <p>{t("account.optional")}</p>
      </header>
      {message && <p role="status">{typeof message === "string" ? message : t(message.key, message.values)}</p>}
      {tooYoung && (
        <QuestCard>
          <h2>{t("account.age_gate.title")}</h2>
          <p>{t("account.age_gate.before")} <Link href="/data">{t("account.age_gate.link")}</Link>{t("account.age_gate.after")}</p>
          <p className="rpg-small rpg-muted">{t("account.age_gate.shared")}</p>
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
              <h2>{t("account.signed_in.title")}</h2>
              <p>{session.user.email} · {t("account.signed_in.age_group")}: {t(BAND_KEYS[account.age_band])}</p>
              <span className="rpg-row">
                <RpgButton variant="secondary" onClick={() => void sb.auth.signOut()}>{t("account.sign_out")}</RpgButton>
                <RpgButton
                  variant="secondary"
                  onClick={() => void signOutAndClear(sb, account.id, allowSensitive, can.sync, setMessage, t)}
                >
                  {t("account.sign_out_and_clear")}
                </RpgButton>
              </span>
              <p className="rpg-small rpg-muted">{t("account.shared_computer")}</p>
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
async function signOutAndClear(sb: SupabaseClient, accountId: string, allowSensitive: boolean, canSync: boolean, onMessage: (m: string) => void, t: (key: MessageKey, values?: Record<string, string | number>) => string) {
  // Without agreement to the current terms nothing is synced, so the list below names what would be lost.
  if (canSync && isBoundTo(accountId)) {
    try { await syncAll(sb, accountId, allowSensitive); } catch { /* the check below lists what did not reach the account */ }
  }
  // Route plans without the sensitive-details consent never leave this browser, so they are listed here too.
  const pending = unsyncedKeys();
  const lines = pending.map((k) => `- ${t(KEY_LABEL_KEYS[k])}`).join("\n");
  const question = pending.length
    ? t("account.sign_out_pending", { lines })
    : t("account.sign_out_confirm");
  if (!window.confirm(question)) { onMessage(t("account.sign_out_cancelled")); return; }
  clearSyncedDataFromBrowser();
  // Saved-quest pages kept for offline use go too (lib/pwa-cache.ts).
  await clearOfflineCaches();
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
  const { t, locale } = useTranslation();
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
    if (error) onMessage(t("account.sign_in.send_error", { error: error.message }));
    else { setSent(true); onMessage(""); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb || !online) return;
    setBusy(true);
    const { error } = await sb.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) onMessage(t("account.sign_in.code_error", { error: error.message }));
  }

  return (
    <QuestCard lang={locale}>
      <h2>{t("account.sign_in.title")}</h2>
      {!online && <p role="status">{t("account.sign_in.offline")}</p>}
      {!sent ? (
        <>
          <p>{t("account.sign_in.intro")}</p>
          <form className="rpg-stack" onSubmit={send}>
            <label htmlFor="account-email">{t("account.sign_in.email")}</label>
            <input id="account-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <RpgButton type="submit" disabled={busy || !online}>{t("account.sign_in.send")}</RpgButton>
          </form>
        </>
      ) : (
        <>
          <p role="status">{t("account.sign_in.sent.before")} <strong>{email}</strong>{t("account.sign_in.sent.after")}</p>
          <p className="rpg-small rpg-muted">{t("account.sign_in.code_hint")}</p>
          <form className="rpg-stack" onSubmit={verify}>
            <label htmlFor="account-code">{t("account.sign_in.code")}</label>
            <input
              id="account-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))}
            />
            <RpgButton type="submit" disabled={busy || !online}>{t("account.sign_in.verify")}</RpgButton>
          </form>
          <span className="rpg-row">
            <RpgButton variant="secondary" disabled={busy} onClick={() => { setSent(false); setCode(""); }}>{t("account.sign_in.again")}</RpgButton>
          </span>
        </>
      )}
    </QuestCard>
  );
}

function CreateAccount({ onDone, onTooYoung, onMessage }: { onDone: () => void; onTooYoung: () => void; onMessage: (m: string) => void }) {
  const { t, locale } = useTranslation();
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [agree, setAgree] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    const band = ageBandFrom(Number(year), Number(month), localToday());
    if (band === null) { onMessage(t("account.create.invalid_birth")); return; }
    if (band === "under_13") {
      // Keep the message, and remove the sign-in record so no email address is kept.
      rememberAgeBlock();
      onTooYoung();
      const { error } = await sb.rpc("delete_my_account");
      await sb.auth.signOut();
      if (error) onMessage(t("account.create.remove_error", { error: error.message }));
      return;
    }
    const { error } = await sb.rpc("create_my_account", { p_age_band: band, p_terms_version: TERMS_VERSION, p_privacy_version: PRIVACY_VERSION });
    if (error) { onMessage(t("account.create.error", { error: error.message })); return; }
    onDone();
  }
  return (
    <QuestCard lang={locale}>
      <h2>{t("account.create.title")}</h2>
      <p>{t("account.create.intro")}</p>
      <form className="rpg-stack" onSubmit={submit}>
        <label htmlFor="birth-year">{t("account.create.year")}</label>
        <input id="birth-year" inputMode="numeric" pattern="[0-9]{4}" required value={year} onChange={(e) => setYear(e.target.value)} />
        <label htmlFor="birth-month">{t("account.create.month")}</label>
        <select id="birth-month" required value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">{t("account.create.choose_month")}</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString(locale === "zh" ? "zh-CN" : locale === "es" ? "es-ES" : "en-US", { month: "long" })}</option>)}
        </select>
        <label className="rpg-row">
          <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>{t("account.create.agree.before")} <Link href="/legal/terms">{t("account.create.agree.terms")}</Link> {t("account.create.agree.between")} <Link href="/legal/privacy">{t("account.create.agree.privacy")}</Link>{LEGAL_IS_DRAFT ? t("account.create.agree.draft") : ""}{t("account.create.agree.after")}</span>
        </label>
        <RpgButton type="submit">{t("account.create.button")}</RpgButton>
      </form>
    </QuestCard>
  );
}

/** Shown when the account has no agreement to the current versions (a failed sign-up step, or updated documents). */
function ConsentUpdate({ accountId, onDone, onMessage }: { accountId: string; onDone: () => void; onMessage: (m: string) => void }) {
  const { t, locale } = useTranslation();
  const [agree, setAgree] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    const { error } = await sb.from("consents").insert([
      { account_id: accountId, document: "terms", version: TERMS_VERSION },
      { account_id: accountId, document: "privacy", version: PRIVACY_VERSION },
    ]);
    if (error) { onMessage(t("account.consent.error", { error: error.message })); return; }
    onDone();
  }
  return (
    <QuestCard lang={locale}>
      <h2>{t("account.consent.title")}</h2>
      <form className="rpg-stack" onSubmit={submit}>
        <label className="rpg-row">
          <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>{t("account.consent.agree.before")} <Link href="/legal/terms">{t("account.create.agree.terms")}</Link> {t("account.consent.agree.between")} <Link href="/legal/privacy">{t("account.create.agree.privacy")}</Link>{LEGAL_IS_DRAFT ? t("account.create.agree.draft") : ""}{t("account.create.agree.after")}</span>
        </label>
        <RpgButton type="submit">{t("account.consent.continue")}</RpgButton>
      </form>
      <p className="rpg-small rpg-muted">{t("account.consent.explanation")}</p>
    </QuestCard>
  );
}

function SyncPanel({ accountId, allowSensitive, onMessage }: { accountId: string; allowSensitive: boolean; onMessage: (m: string) => void }) {
  const online = useOnline();
  const { t, locale } = useTranslation();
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
      onMessage(result.conflicts.length ? t("account.sync.conflicts") : t("account.sync.done"));
    } catch (e) {
      onMessage(t("account.sync.error", { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  }

  function link(mode: "merge" | "replace") {
    if (!online) return;
    if (mode === "replace" && !window.confirm(t("account.sync.replace_confirm"))) return;
    bindAccount(accountId, mode);
    setBound(true);
    void run();
  }

  async function keep(key: SyncKey, revision: number | null, side: "device" | "cloud") {
    const sb = getSupabase();
    if (!sb || !online) return;
    try {
      const done = await resolveConflict(sb, accountId, key, side, allowSensitive, revision);
      if (!done) { onMessage(t("account.sync.changed_again", { item: t(KEY_LABEL_KEYS[key]) })); return; }
      setConflicts((c) => c.filter((x) => x.key !== key));
    } catch (e) {
      onMessage(t("account.sync.choice_error", { error: e instanceof Error ? e.message : String(e) }));
    }
  }

  return (
    <QuestCard lang={locale}>
      <h2>{t("account.sync.title")}</h2>
      {!online && <p role="status">{t("account.sync.offline")}</p>}
      {!bound ? (
        <>
          <p>{t("account.sync.unlinked")}</p>
          {summary.length ? <ul className="rpg-list">{summary.map((s) => <li key={s.key}>{t(KEY_LABEL_KEYS[s.key])}: {s.count}</li>)}</ul> : <p>{t("account.sync.empty")}</p>}
          <p>{t("account.sync.owner_check")}</p>
          {!allowSensitive && <p className="rpg-small rpg-muted">{t("account.sync.sensitive_local")}</p>}
          <span className="rpg-row">
            <RpgButton disabled={busy || !online} onClick={() => link("merge")}>{t("account.sync.merge")}</RpgButton>
            <RpgButton variant="secondary" disabled={busy || !online} onClick={() => link("replace")}>{t("account.sync.replace")}</RpgButton>
          </span>
        </>
      ) : (
        <RpgButton disabled={busy || !online} onClick={() => void run()}>{t("account.sync.now")}</RpgButton>
      )}
      {conflicts.length > 0 && (
        <ul className="rpg-list">
          {conflicts.map(({ key, revision }) => (
            <li key={key} className="rpg-stack">
              <span><StatusTag tone="warning">{t("account.sync.different")}</StatusTag> {t(KEY_LABEL_KEYS[key])}</span>
              <span className="rpg-row">
                <RpgButton variant="secondary" disabled={!online} onClick={() => void keep(key, revision, "device")}>{t("account.sync.keep_device")}</RpgButton>
                <RpgButton variant="secondary" disabled={!online} onClick={() => void keep(key, revision, "cloud")}>{t("account.sync.keep_cloud")}</RpgButton>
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
  const { t, locale } = useTranslation();
  return (
    <QuestCard lang={locale}>
      <h2>{t("account.minor.title")}</h2>
      <ul className="rpg-list">
        <li>{t("account.minor.adult")}</li>
        <li>{t("account.minor.age_group")}</li>
        <li>{t("account.minor.talent")}</li>
      </ul>
    </QuestCard>
  );
}

function SensitiveConsent({ accountId, ageBand, allowed, onChange, onMessage }: { accountId: string; ageBand: AgeBand; allowed: boolean; onChange: () => void; onMessage: (m: string) => void }) {
  const { t, locale } = useTranslation();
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
    if (result.error) onMessage(t("account.sensitive.error", { error: result.error.message }));
    onChange();
  }
  return (
    <QuestCard lang={locale}>
      <h2>{t("account.sensitive.title")}</h2>
      <p>{t("account.sensitive.description")} {allowed ? t("account.sensitive.synced") : t("account.sensitive.local")}</p>
      {!allowed && minor && (
        <label className="rpg-row">
          <input type="checkbox" checked={talkedWithAdult} onChange={(e) => setTalkedWithAdult(e.target.checked)} />
          <span>{t("account.sensitive.adult_confirm")}</span>
        </label>
      )}
      <RpgButton variant="secondary" disabled={!allowed && !canTurnOn} onClick={() => void toggle()}>{allowed ? t("account.sensitive.stop") : t("account.sensitive.start")}</RpgButton>
      {allowed && <p className="rpg-small rpg-muted">{t("account.sensitive.stop_note")}</p>}
    </QuestCard>
  );
}

function DeleteAccount({ onMessage }: { onMessage: (m: string) => void }) {
  const { t, locale } = useTranslation();
  async function remove() {
    const sb = getSupabase();
    if (!sb) return;
    if (!window.confirm(t("account.delete.confirm"))) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) { onMessage(t("account.delete.error", { error: error.message })); return; }
    await sb.auth.signOut();
    onMessage(t("account.delete.done"));
  }
  return (
    <QuestCard lang={locale}>
      <h2>{t("account.delete.title")}</h2>
      <p>{t("account.delete.intro")}</p>
      <RpgButton variant="secondary" onClick={() => void remove()}>{t("account.delete.button")}</RpgButton>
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

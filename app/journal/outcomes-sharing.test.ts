/**
 * B5 "My results": the sharing flow (./outcomes-sharing) with lib/outcomes/cloud mocked, and the section's markup in
 * each state (./OutcomesSection, server-rendered; node environment, no DOM).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OUTCOME_PERSONAL_DISCLAIMER, anonymizeOutcomeSummary, summarizeOutcomes, type AnonymizedOutcomeSummary } from "@/lib/outcomes";
import { dictionaries } from "@/messages/catalog";
import { OUTCOME_STAGES } from "@/lib/types";

const cloud = vi.hoisted(() => ({
  fetchShareOutcomesConsent: vi.fn(),
  fetchMySubmissions: vi.fn(),
  giveShareOutcomesConsent: vi.fn(),
  submitOutcomeSummary: vi.fn(),
  withdrawShareOutcomesConsent: vi.fn(),
}));
vi.mock("@/lib/outcomes/cloud", () => cloud);

const auth = vi.hoisted(() => ({ configured: false }));
vi.mock("@/lib/auth/supabase", () => ({ cloudConfigured: () => auth.configured, getSupabase: () => null }));

const { initialSharingState, readSharing, sharingActions, userChangeTracker } = await import("./outcomes-sharing");
type SharingState = import("./outcomes-sharing").SharingState;
const { OutcomesPanel, OutcomesSection, STAGE_LABEL_KEYS } = await import("./OutcomesSection");

const sb = {} as SupabaseClient;
const profile = { id: "p1", display_name: "Me", is_sample: false, evidence: [] };
const summary = summarizeOutcomes({ profile, entries: [], opportunities: [] });
const previewed = anonymizeOutcomeSummary(summary, { consent: true, today: "2026-12-01" }) as AnonymizedOutcomeSummary;

function harness(initial: SharingState, options: { candidate?: AnonymizedOutcomeSummary | null; online?: boolean } = {}) {
  let state = initial;
  const actions = sharingActions({
    sb: () => sb,
    accountId: () => "user-1",
    candidate: () => (options.candidate === undefined ? previewed : options.candidate),
    online: () => options.online ?? true,
    get: () => state,
    set: (patch) => { state = { ...state, ...patch }; },
  });
  return { actions, state: () => state };
}
const ready = (consent: boolean, periods: string[] = []): SharingState => ({ sharing: { kind: "ready", consent, periods }, step: { kind: "idle" }, busy: false, notice: null });

beforeEach(() => {
  for (const fn of Object.values(cloud)) fn.mockReset();
  cloud.fetchShareOutcomesConsent.mockResolvedValue(false);
  cloud.fetchMySubmissions.mockResolvedValue([]);
  cloud.giveShareOutcomesConsent.mockResolvedValue(true);
  cloud.submitOutcomeSummary.mockResolvedValue({ ok: true });
  cloud.withdrawShareOutcomesConsent.mockResolvedValue(true);
});

describe("sharing flow", () => {
  it("turning the toggle on only opens the preview: nothing is sent before the student agrees", async () => {
    const h = harness(ready(false));
    h.actions.toggle(true);
    expect(h.state().step).toEqual({ kind: "preview", summary: previewed });
    expect(cloud.giveShareOutcomesConsent).not.toHaveBeenCalled();
    expect(cloud.submitOutcomeSummary).not.toHaveBeenCalled();
    // Turning it off again closes the preview; still nothing sent.
    h.actions.toggle(false);
    expect(h.state().step).toEqual({ kind: "idle" });
    expect(cloud.submitOutcomeSummary).not.toHaveBeenCalled();
  });

  it("agreeing records consent first, then submits the exact previewed object, then reads the shared months", async () => {
    const h = harness(ready(false));
    h.actions.toggle(true);
    const shown = (h.state().step as { summary: AnonymizedOutcomeSummary }).summary;
    cloud.fetchShareOutcomesConsent.mockResolvedValue(true);
    cloud.fetchMySubmissions.mockResolvedValue([{ period: "2026-12", submitted_at: "2026-12-01T10:00:00Z" }]);
    await h.actions.confirmShare();
    expect(cloud.giveShareOutcomesConsent).toHaveBeenCalledWith(sb, "user-1");
    expect(cloud.submitOutcomeSummary).toHaveBeenCalledTimes(1);
    expect(cloud.submitOutcomeSummary.mock.calls[0][2]).toBe(shown);
    expect(cloud.giveShareOutcomesConsent.mock.invocationCallOrder[0]).toBeLessThan(cloud.submitOutcomeSummary.mock.invocationCallOrder[0]);
    expect(h.state()).toMatchObject({ busy: false, notice: "shared", step: { kind: "idle" }, sharing: { kind: "ready", consent: true, periods: ["2026-12"] } });
  });

  it("does not submit when consent could not be recorded, and keeps the preview open", async () => {
    cloud.giveShareOutcomesConsent.mockResolvedValue(false);
    const h = harness(ready(false));
    h.actions.toggle(true);
    await h.actions.confirmShare();
    expect(cloud.submitOutcomeSummary).not.toHaveBeenCalled();
    expect(h.state()).toMatchObject({ busy: false, notice: "consent_error", step: { kind: "preview" } });
  });

  it("gives a distinct message for no_consent, invalid and error, and always clears busy", async () => {
    for (const reason of ["no_consent", "invalid", "error"] as const) {
      cloud.submitOutcomeSummary.mockResolvedValueOnce({ ok: false, reason });
      const h = harness(ready(false));
      h.actions.toggle(true);
      await h.actions.confirmShare();
      expect(h.state().notice).toBe(reason);
      expect(h.state().busy).toBe(false);
    }
    cloud.submitOutcomeSummary.mockRejectedValueOnce(new Error("network"));
    const h = harness(ready(false));
    h.actions.toggle(true);
    await h.actions.confirmShare();
    expect(h.state()).toMatchObject({ busy: false, notice: "error" });
    const keys = new Set(["no_consent", "invalid", "error", "consent_error"].map((n) => dictionaries.en[`journal.outcomes.notice.${n}` as keyof typeof dictionaries.en]));
    expect(keys.size).toBe(4);
  });

  it("withdrawing (toggle off or the Withdraw button) needs the confirmation step", async () => {
    const off = harness(ready(true, ["2026-11"]));
    off.actions.toggle(false);
    expect(off.state().step).toEqual({ kind: "confirm_withdraw" });
    expect(cloud.withdrawShareOutcomesConsent).not.toHaveBeenCalled();
    off.actions.cancel();
    expect(off.state().step).toEqual({ kind: "idle" });
    expect(cloud.withdrawShareOutcomesConsent).not.toHaveBeenCalled();

    const button = harness(ready(true, ["2026-11"]));
    button.actions.askWithdraw();
    expect(cloud.withdrawShareOutcomesConsent).not.toHaveBeenCalled();
    cloud.fetchShareOutcomesConsent.mockResolvedValue(false);
    cloud.fetchMySubmissions.mockResolvedValue([]);
    await button.actions.confirmWithdraw();
    expect(cloud.withdrawShareOutcomesConsent).toHaveBeenCalledTimes(1);
    expect(button.state()).toMatchObject({ busy: false, notice: "withdrawn", step: { kind: "idle" }, sharing: { kind: "ready", consent: false, periods: [] } });
  });

  it("a failed withdrawal says so and re-reads the status", async () => {
    cloud.withdrawShareOutcomesConsent.mockResolvedValue(false);
    cloud.fetchShareOutcomesConsent.mockResolvedValue(true);
    cloud.fetchMySubmissions.mockResolvedValue([{ period: "2026-11", submitted_at: "x" }]);
    const h = harness(ready(true, ["2026-11"]));
    h.actions.askWithdraw();
    await h.actions.confirmWithdraw();
    expect(h.state()).toMatchObject({ busy: false, notice: "withdraw_error", step: { kind: "confirm_withdraw" } });
    expect(cloud.fetchMySubmissions).toHaveBeenCalled();
  });

  it("offline: confirming sends nothing", async () => {
    const h = harness(ready(false), { online: false });
    h.actions.toggle(true);
    await h.actions.confirmShare();
    expect(cloud.giveShareOutcomesConsent).not.toHaveBeenCalled();
  });

  it("a read failure is an error state (not 'not sharing'), and retry reads again", async () => {
    cloud.fetchMySubmissions.mockResolvedValueOnce(null);
    expect(await readSharing(sb, "user-1")).toEqual({ kind: "read_error" });
    cloud.fetchShareOutcomesConsent.mockResolvedValueOnce(null);
    expect(await readSharing(sb, "user-1")).toEqual({ kind: "read_error" });
    const h = harness({ ...ready(false), sharing: { kind: "read_error" } });
    cloud.fetchMySubmissions.mockResolvedValue([{ period: "2026-11", submitted_at: "x" }, { period: "2026-10", submitted_at: "y" }]);
    await h.actions.retry();
    expect(h.state().sharing).toEqual({ kind: "ready", consent: false, periods: ["2026-11", "2026-10"] });
  });

  it("auth changes reset state only when the user id changes", () => {
    const seen: (string | null)[] = [];
    const onUser = userChangeTracker((id) => seen.push(id));
    onUser("a"); // getSession
    onUser("a"); // INITIAL_SESSION
    onUser("a"); // TOKEN_REFRESHED
    onUser(null); // SIGNED_OUT
    onUser("b");
    onUser("b");
    expect(seen).toEqual(["a", null, "b"]);
  });
});

function render(state: SharingState, online = true): string {
  const noop = () => {};
  const actions = { toggle: noop, openPreview: noop, askWithdraw: noop, cancel: noop, confirmShare: async () => {}, confirmWithdraw: async () => {}, retry: async () => {} };
  return renderToStaticMarkup(createElement(OutcomesPanel, { summary, state, online, actions }));
}
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const en = dictionaries.en;

describe("My results section markup", () => {
  it("names the section 'My results' and the toggle 'Share my results anonymously'", () => {
    expect(en["journal.outcomes.heading"]).toBe("My results");
    expect(dictionaries.zh["journal.outcomes.heading"]).toBe("我的结果");
    expect(en["journal.outcomes.toggle"]).toBe("Share my results anonymously");
    expect(dictionaries.zh["journal.outcomes.toggle"]).toBe("愿意匿名分享结果");
    expect(dictionaries.es["journal.outcomes.toggle"]).not.toBe(en["journal.outcomes.toggle"]);
  });

  it("shows lib/outcomes' personal disclaimer word for word in English", () => {
    expect(en["journal.outcomes.disclaimer"]).toBe(OUTCOME_PERSONAL_DISCLAIMER);
    expect(text(render(ready(false)))).toContain(OUTCOME_PERSONAL_DISCLAIMER);
  });

  it("labels each stage by its stage key", () => {
    expect(Object.keys(STAGE_LABEL_KEYS).sort()).toEqual([...OUTCOME_STAGES].sort());
    const html = render(ready(false));
    for (const stage of OUTCOME_STAGES) expect(html).toContain(en[STAGE_LABEL_KEYS[stage]]);
  });

  it("cloud not configured: says sharing is not available here, with no sign-in link or toggle", () => {
    auth.configured = false;
    const html = renderToStaticMarkup(createElement(OutcomesSection, { profile, entries: [], opportunities: [], today: "2026-12-01" }));
    expect(html).toContain("Sharing is not available on this site yet.");
    expect(html).not.toContain('href="/account"');
    expect(html).not.toContain('type="checkbox"');
  });

  it("cloud configured: starts in the loading state, which has its own text", () => {
    auth.configured = true;
    try {
      const html = renderToStaticMarkup(createElement(OutcomesSection, { profile, entries: [], opportunities: [], today: "2026-12-01" }));
      expect(html).toContain(en["journal.outcomes.loading"]);
      expect(initialSharingState(true).sharing).toEqual({ kind: "loading" });
    } finally {
      auth.configured = false;
    }
  });

  it("signed out: a visible, disabled toggle and 'Sign in to share'", () => {
    const html = render({ ...ready(false), sharing: { kind: "signed_out" } });
    expect(html).toMatch(/<input type="checkbox" disabled=""[^>]*\/>Share my results anonymously/);
    expect(html).toMatch(/<a href="\/account">Sign in to share<\/a>/);
  });

  it("read failure: an error with a retry button", () => {
    const html = render({ ...ready(false), sharing: { kind: "read_error" } });
    expect(html).toContain(en["journal.outcomes.read_error"]);
    expect(html).toContain(">Try again</button>");
    expect(html).not.toContain(en["journal.outcomes.loading"]);
  });

  it("shows the shared months from fetchMySubmissions", () => {
    expect(text(render(ready(true, ["2026-12", "2026-11"])))).toContain("Shared: 2026-12, 2026-11");
    expect(text(render(ready(false)))).toContain("Nothing shared yet.");
  });

  it("the preview is a labelled, focusable region showing the exact summary; the live region is always mounted", () => {
    const idle = render(ready(false));
    expect(idle).toMatch(/<p role="status" aria-live="polite"><\/p>/);
    const html = render({ ...ready(false), step: { kind: "preview", summary: previewed } });
    const region = /<div tabindex="-1" role="region" aria-labelledby="([^"]+)"/.exec(html);
    expect(region).not.toBeNull();
    expect(html).toContain(`<h3 id="${region![1]}">Review exactly what would be shared</h3>`);
    expect(html).toContain(JSON.stringify(previewed, null, 2).replace(/"/g, "&quot;"));
    expect(html).toMatch(/<input type="checkbox" checked=""/);
    const withdraw = render({ ...ready(true, ["2026-11"]), step: { kind: "confirm_withdraw" } });
    expect(withdraw).toContain(en["journal.outcomes.withdraw.heading"]);
    expect(withdraw).toMatch(/role="region" aria-labelledby=/);
    const notice = render({ ...ready(true), notice: "no_consent" });
    expect(notice).toContain(`<p role="status" aria-live="polite">${en["journal.outcomes.notice.no_consent"]}</p>`);
  });

  it("every journal.outcomes key has a real translation in zh and es", () => {
    const keys = Object.keys(en).filter((k) => k.startsWith("journal.outcomes."));
    expect(keys.length).toBeGreaterThan(30);
    for (const k of keys) {
      const key = k as keyof typeof en;
      expect(dictionaries.zh[key], k).toBeTruthy();
      expect(dictionaries.es[key], k).toBeTruthy();
      expect(dictionaries.zh[key], k).not.toBe(en[key]);
      expect(dictionaries.es[key], k).not.toBe(en[key]);
    }
  });
});

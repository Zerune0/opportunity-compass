/**
 * The "Account" link in the site nav: shown only when Supabase is set up (cloudConfigured), on desktop beside the
 * language picker and on small screens in the "More" menu; without the setup the nav renders exactly as before.
 * The nav must not import supabase-js (only lib/auth/cloud-config), so pages gain no Supabase chunk.
 * (Lives under app/ because vitest only collects app/** and lib/** tests.)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ path: "/", configured: false }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
vi.mock("@/lib/auth/cloud-config", () => ({ cloudConfigured: () => state.configured }));

import { SiteNav } from "@/components/rpg/SiteNav";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import zh from "@/messages/zh.json";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const items = [
  { href: "/quests", label: "Quest Board" },
  { href: "/map", label: "Growth Map" },
  { href: "/passport", label: "Passport" },
  { href: "/journal", label: "Journal" },
  { href: "/organizer", label: "Organizer" },
  { href: "/data", label: "Your data" },
];
function render(path: string, configured: boolean): string {
  state.path = path;
  state.configured = configured;
  return renderToStaticMarkup(React.createElement(SiteNav, { items }));
}
const accountLinks = (html: string) => [...html.matchAll(/<a [^>]*href="\/account"[^>]*>([^<]*)<\/a>/g)];

describe("SiteNav account link", () => {
  beforeEach(() => {
    state.path = "/";
    state.configured = false;
  });

  it("is absent when Supabase is not set up, and the nav is otherwise unchanged", () => {
    const off = render("/quests", false);
    expect(off).not.toContain("/account");
    expect(off).not.toContain("Account");
    expect(off).not.toContain("shell-account");
    // Turning it on only adds the account link (desktop list + More menu item); everything else is the same markup.
    const on = render("/quests", true);
    const stripped = on
      .replace(/<ul class="shell-links desktop-links shell-account"[^>]*>[\s\S]*?<\/ul>/, "")
      .replace(/<li><a [^>]*href="\/account"[^>]*>[^<]*<\/a><\/li>/, "");
    expect(stripped).toBe(off);
  });

  it("is on desktop beside the language picker and in the More menu when Supabase is set up", () => {
    const html = render("/", true);
    const links = accountLinks(html);
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link[1]).toBe("Account");
      expect(link[0]).not.toContain("aria-current");
    }
    // Desktop: after the language picker, in a list hidden with the other desktop links on small screens.
    expect(html).toMatch(/language-picker[\s\S]*<ul class="shell-links desktop-links shell-account"[^>]*><li><a [^>]*href="\/account"/);
    // Small screens: inside the More menu, not among the four bottom-bar entries.
    const menu = html.slice(html.indexOf('class="shell-more__menu"'));
    expect(accountLinks(menu)).toHaveLength(1);
    const bar = html.slice(html.indexOf('class="shell-links mobile-links"'), html.indexOf('class="shell-more"'));
    expect(bar).not.toContain("/account");
  });

  it("marks the link aria-current=page on /account", () => {
    const links = accountLinks(render("/account", true));
    expect(links).toHaveLength(2);
    for (const link of links) expect(link[0]).toContain('aria-current="page"');
  });

  it("has the label in all three languages", () => {
    expect(en["shell.account"]).toBe("Account");
    expect(zh["shell.account"]).toBe("账号");
    expect(es["shell.account"]).toBe("Cuenta");
  });

  it("does not import supabase-js (only the configuration check)", () => {
    const source = readFileSync(resolve(__dirname, "../components/rpg/SiteNav.tsx"), "utf8");
    expect(source).toContain('from "@/lib/auth/cloud-config"');
    expect(source).not.toMatch(/@supabase\/|lib\/auth\/supabase/);
  });
});

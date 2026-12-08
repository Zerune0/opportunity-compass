"use client";

import { ArcadeIcon } from "./ArcadeIcon";
import { LanguagePicker, useTranslation } from "./translation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { ViewPreference } from "@/lib/types";
// cloud-config only checks whether Supabase is set up; it does not import supabase-js, so the nav adds no Supabase chunk.
import { cloudConfigured } from "@/lib/auth/cloud-config";
import { useViewPreference, viewToggleApplies, viewToggleHint } from "./view-preference";

type SiteNavProps = {
  items: { href: string; label: string }[];
};

const ACCOUNT_PATH = "/account";

const viewLabels: Record<ViewPreference, string> = { adventure: "Adventure View", classic: "Classic View" };

export function SiteNav({ items }: SiteNavProps) {
  const { t, label, locale } = useTranslation();
  const pathname = usePathname() ?? "";
  const more = useRef<HTMLDetailsElement>(null);
  const display = useRef<HTMLDetailsElement>(null);
  const showViewToggle = viewToggleApplies(pathname);
  const quickPaths = ["/quests", "/map", "/passport", "/journal"];
  const desktopList = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // The sticky header's real height (it wraps with the view choice and longer languages), for elements that stick
    // below it (the Quest Board list): --shell-bar-height on <html>.
    const bar = desktopList.current?.closest<HTMLElement>(".shell-bar");
    if (!bar) return;
    const root = document.documentElement;
    const write = () => root.style.setProperty("--shell-bar-height", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    write();
    const observer = new ResizeObserver(write);
    observer.observe(bar);
    return () => { observer.disconnect(); root.style.removeProperty("--shell-bar-height"); };
  }, []);
  useEffect(() => {
    // The "More" menu closes when a click lands outside it.
    function onPointerDown(event: PointerEvent) {
      for (const menu of [more.current, display.current]) {
        if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);
  // The account page only works with Supabase set up; without it the nav is unchanged. The link does not read the sign-in
  // state (that would load supabase-js), it is always just "Account".
  const showAccount = cloudConfigured();
  const accountCurrent = pathname === ACCOUNT_PATH || pathname.startsWith(`${ACCOUNT_PATH}/`);
  const renderAccount = () => (
    <li key={ACCOUNT_PATH}>
      <Link href={ACCOUNT_PATH} className="shell-link" aria-current={accountCurrent ? "page" : undefined}
        data-nav="account" onClick={() => { if (more.current) more.current.open = false; }}>
        {t("shell.account")}
      </Link>
    </li>
  );
  const renderItem = (item: SiteNavProps["items"][number]) => {
    const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <li key={item.href}>
        <Link href={item.href} className="shell-link" aria-current={current ? "page" : undefined}
          onClick={() => { if (more.current) more.current.open = false; }}>
          {label(item.label)}
        </Link>
      </li>
    );
  };
  return (
    <>
      <ul ref={desktopList} className="shell-links desktop-links" lang={locale}>{items.map(renderItem)}</ul>
      <span className="shell-landscape" aria-hidden="true" />
      {showViewToggle && <details className="desktop-view-choice arcade-desktop-settings" ref={display}
        onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
        onKeyDown={event => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }}>
        <summary className="arcade-icon-button"><ArcadeIcon name="settings" /><span className="sr-only">{t("View preference")}</span></summary>
        <div className="arcade-display-panel" onClick={event => {
          if ((event.target as HTMLElement).closest("a")) event.currentTarget.closest("details")?.removeAttribute("open");
        }}>
          <ViewToggle pathname={pathname} />
        </div>
      </details>}
      <LanguagePicker />
      {/* Desktop: beside the language picker (hidden with the other desktop links on small screens). */}
      {showAccount && <ul className="shell-links desktop-links shell-account" lang={locale}>{renderAccount()}</ul>}
      <ul className="shell-links mobile-links" lang={locale}>
        {items.filter(item => quickPaths.includes(item.href)).map(renderItem)}
        <li>
          <details ref={more} className="shell-more" onBlur={(event) => {
            // Keyboard users: the menu closes once focus leaves it (Tab past the last item, or Shift+Tab out).
            const next = event.relatedTarget as Node | null;
            if (next && !event.currentTarget.contains(next)) event.currentTarget.open = false;
          }} onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }}>
            <summary>{t("shell.more")}</summary>
            <div className="shell-more__menu">
              <ul className="shell-links shell-more__links">
                {items.filter(item => !quickPaths.includes(item.href)).map(renderItem)}
                {showAccount && renderAccount()}
              </ul>
              {showViewToggle && <ViewToggle pathname={pathname} />}
            </div>
          </details>
        </li>
      </ul>
    </>
  );
}

function ViewToggle({ pathname }: { pathname: string }) {
  const { t, label, locale } = useTranslation();
  const [view, chooseView] = useViewPreference();
  // The confirmation belongs to the page it was given on; another page starts without one.
  const [confirmed, setConfirmed] = useState<{ path: string; view: ViewPreference } | null>(null);
  const hint = viewToggleHint(pathname);
  const choose = (next: ViewPreference) => {
    chooseView(next);
    setConfirmed({ path: pathname, view: next });
  };
  return (
    <div className="shell-view view-choice" lang={locale}>
      <div className="rpg-row" role="group" aria-label={t("View preference")}>
        {(["adventure", "classic"] as const).map((option) => (
          <button key={option} type="button" className="rpg-button rpg-button--secondary" aria-pressed={view === option} onClick={() => choose(option)}>
            {view === option && <span aria-hidden="true">✓ </span>}
            {label(viewLabels[option])}
          </button>
        ))}
        <span className="rpg-small" role="status" aria-live="polite">
          {confirmed?.path === pathname ? t("{view} is on.", { view: label(viewLabels[confirmed.view]) }) : ""}
        </span>
      </div>
      {hint && (
        <p className="rpg-small rpg-muted">
          {label(hint.text)}
          {hint.href && <>{" "}<a href={hint.href}>{label(hint.linkLabel ?? "")}</a></>}
        </p>
      )}
    </div>
  );
}

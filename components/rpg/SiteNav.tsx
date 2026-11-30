"use client";

import { LanguagePicker, useTranslation } from "./translation";
import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import type { ViewPreference } from "@/lib/types";
import { useViewPreference, viewToggleApplies, viewToggleHint } from "./view-preference";

type SiteNavProps = {
  items: { href: string; label: string }[];
};

const viewLabels: Record<ViewPreference, string> = { adventure: "Adventure View", classic: "Classic View" };

export function SiteNav({ items }: SiteNavProps) {
  const { label, locale } = useTranslation();
  const pathname = usePathname() ?? "";
  return (
    <>
    <ul className="shell-links" lang={locale}>
      {items.map((item) => {
        const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <li key={item.href}>
            <Link href={item.href} className="shell-link" aria-current={current ? "page" : undefined}>
              {label(item.label)}
            </Link>
          </li>
        );
      })}
    </ul>
    <LanguagePicker />
    {/* Not rendered at all on pages the preference does not change. */}
    {viewToggleApplies(pathname) && <ViewToggle pathname={pathname} />}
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

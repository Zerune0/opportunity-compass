"use client";

import { useTranslation } from "./translation";

const destinations = [
  { href: "/quests", label: "Quest Board" },
  { href: "/map", label: "Adventure Map" },
  { href: "/passport", label: "Skill Passport" },
  { href: "/journal", label: "Quest Journal" },
  { href: "/organizer", label: "Organizer" },
];

type NavBarProps = {
  activePath?: string;
  opportunityId?: string;
};

export function NavBar({ activePath = "", opportunityId }: NavBarProps) {
  const { label: translate, locale } = useTranslation();
  return (
    <nav className="rpg-nav" lang={locale} aria-label={translate("Main navigation")}>
      {destinations.map(({ href, label }) => {
        const current = activePath === href || activePath.startsWith(`${href}/`);
        const destination = href === "/map" && opportunityId
          ? `${href}?opp=${encodeURIComponent(opportunityId)}`
          : href;
        return (
          <a key={href} href={destination} aria-current={current ? "page" : undefined}>
            {translate(label)}
          </a>
        );
      })}
    </nav>
  );
}

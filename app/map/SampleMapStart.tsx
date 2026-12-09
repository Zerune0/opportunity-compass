"use client";

import { ArcadeIcon, opportunityIcon } from "@/components/rpg/ArcadeIcon";
import { useQuestContext } from "@/app/quests/use-quest-context";
import { categories, categoryText } from "@/app/quests/quest-labels";
import { matchesDiscovery } from "@/app/quests/board-discovery";
import { boardPage, moreLabel, nextShowCount, PAGE_SIZE } from "@/app/quests/board-paging";
import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { useTranslation } from "@/components/rpg/translation";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { catalogOpportunities, sampleProfiles } from "@/lib/data";
import { saveProfile } from "@/lib/store";
import type { StudentProfile } from "@/lib/types";
import { sampleStudentName } from "@/components/rpg/sample-name";
import { profileDisplayName } from "@/components/rpg/profile-labels";

/**
 * The demo pairing: Maya and the fully specified sample opportunity, so every check has a clear answer in the demo
 * (real listings leave some details, such as weekly hours, unstated, and those stay unknown).
 */
export const demoMapProfileId = "sample-maya";
export const demoMapOpportunityId = "sample-climate-code-club-2027";

/** Set just before the one-click sample opens the map, so the map moves focus to its heading once (a full load). */
export const MAP_FOCUS_REQUEST_KEY = "oc:map_focus_heading";

/** True once after the one-click sample opened the map; clears the request. Storage errors count as no request. */
export function takeMapFocusRequest(): boolean {
  try {
    const requested = window.sessionStorage.getItem(MAP_FOCUS_REQUEST_KEY) === "1";
    window.sessionStorage.removeItem(MAP_FOCUS_REQUEST_KEY);
    return requested;
  } catch {
    return false;
  }
}

export function mapHref(opportunityId: string): string {
  return `/map?opp=${encodeURIComponent(opportunityId)}`;
}

/** The sample profile used for the one-click demo map, or null if the data no longer has it. */
export function demoMapProfile(): StudentProfile | null {
  return sampleProfiles().find((p) => p.id === demoMapProfileId) ?? null;
}

/**
 * One click from an empty map to a working one: loads the sample student into this browser and opens the map.
 * Only offered when no profile is loaded, so it never replaces a profile the student made.
 */
export function LoadSampleAndOpenMap({ opportunityId = demoMapOpportunityId }: { opportunityId?: string }) {
  const { t, label, locale } = useTranslation();
  const [error, setError] = useState<string>();
  const sample = demoMapProfile();
  if (!sample) return null;
  function start() {
    if (!sample || !saveProfile(structuredClone(sample))) {
      setError("Could not save the sample profile in this browser.");
      return;
    }
    try { window.sessionStorage.setItem(MAP_FOCUS_REQUEST_KEY, "1"); } catch { /* Focus simply stays at the top. */ }
    // A full load, so the map reads the profile just saved (it reads storage once on mount).
    window.location.assign(mapHref(opportunityId));
  }
  return (
    <div className="rpg-stack" lang={locale}>
      <button type="button" className="rpg-button rpg-button--primary" onClick={start}>
        {t("Load {name} and show the map", { name: sampleStudentName(sample.display_name, t) })}
      </button>
      <p className="rpg-small rpg-muted">
        {t("Sample: a fictional student, labelled Sample. You can switch or clear it in the Skill Passport.")}
      </p>
      {error && <p role="alert">{label(error)}</p>}
    </div>
  );
}

/** The map page without a chosen opportunity: a demo entry point and a list of opportunities to map. */
export function MapStart({ hasProfile, profileName }: { hasProfile: boolean; profileName?: string }) {
  const { t, locale } = useTranslation();
  const catalog = catalogOpportunities();
  const demo = catalog.find(o => o.id === demoMapOpportunityId);
  const real = catalog.filter(o => !o.is_sample);
  const { saved, loaded } = useQuestContext();
  const savedCount = real.filter(o => saved.includes(o.id)).length;
  const [chosen, setChosen] = useState<"saved" | "all" | "sample">();
  const view = chosen ?? (loaded && savedCount ? "saved" : "all");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const results = real.filter(o =>
    (view !== "saved" || saved.includes(o.id)) &&
    (!category || o.category === category) &&
    matchesDiscovery(o, { q: query, maxFee: "", closingSoon: false }, ""),
  );
  const page = boardPage(results.length, shown);
  const more = moreLabel(page, t);
  const panelId = useId();
  const resultList = useRef<HTMLUListElement>(null);
  const focusIndex = useRef<number | null>(null);
  useLayoutEffect(() => {
    const index = focusIndex.current;
    if (index === null) return;
    focusIndex.current = null;
    resultList.current?.querySelectorAll("a")[index]?.focus();
  }, [page.shown]);
  return (
    <div className="arcade-screen arcade-ground rpg-stack rpg-stack--loose adventure-workspace" lang={locale}>
      <ArcadeHeading className="rpg-head-map" icon="flag" title={t("Adventure Map")}
        description={t("Pick a real opportunity as your main quest. The map shows two or three preparation routes toward it, step by step.")} />
      <div className="rpg-row map-picker-views" role="group" aria-label={t("v22.map.scope")}>
        <button type="button" className="rpg-button rpg-button--neutral" aria-pressed={view === "saved"} aria-controls={panelId}
          onClick={() => { setChosen("saved"); setShown(PAGE_SIZE); }}>{t("v22.map.saved")} <span className="rpg-tag">{savedCount}</span></button>
        <button type="button" className="rpg-button rpg-button--neutral" aria-pressed={view === "all"} aria-controls={panelId}
          onClick={() => { setChosen("all"); setShown(PAGE_SIZE); }}>{t("v22.map.all")}</button>
        {demo && <button type="button" className="rpg-button rpg-button--neutral" aria-pressed={view === "sample"} aria-controls={panelId}
          onClick={() => setChosen("sample")}>{t("v22.map.sample")}</button>}
      </div>
      <section id={panelId} className="rpg-stack" aria-labelledby="map-pick-title">
        <h2 id="map-pick-title">{t(view === "sample" ? "v22.map.sample" : "Choose an opportunity")}</h2>
      {view === "sample" && demo && <section className="rpg-card rpg-stack" aria-labelledby="map-demo-title">
        <h2 id="map-demo-title">{t("See a sample map")}</h2>
        {hasProfile ? (
          <>
            <p>{t("Using your current profile{name}.", { name: profileName ? ` (${profileDisplayName(profileName, t)})` : "" })}</p>
            <Link className="rpg-button rpg-button--primary" href={mapHref(demo.id)}>
              {t("Open the map for {title}", { title: demo.title })}
            </Link>
          </>
        ) : (
          <>
            <p>{t("No profile is loaded in this browser yet. This opens the map for {title}.", { title: demo.title })}</p>
            <LoadSampleAndOpenMap />
          </>
        )}
      </section>}
        {!hasProfile && demo && view !== "sample" && <div className="map-picker-onboarding"><LoadSampleAndOpenMap /></div>}
        {view !== "sample" && <>
          <div className="map-picker-controls">
            <label className="rpg-field">{t("quests.board.search")}
              <input type="search" value={query} placeholder={t("quests.board.searchPlaceholder")}
                onChange={event => { setQuery(event.target.value); setShown(PAGE_SIZE); }} />
            </label>
            <label className="rpg-field">{t("quests.board.type")}
              <select value={category} onChange={event => { setCategory(event.target.value); setShown(PAGE_SIZE); }}>
                <option value="">{t("quests.board.allTypes")}</option>
                {Object.keys(categories).map(kind => <option value={kind} key={kind}>{categoryText(kind, t)}</option>)}
              </select>
            </label>
          </div>
          <p className="rpg-small rpg-muted" role="status">{t("v22.map.count", { shown: page.shown, total: page.total })}</p>
          {view === "saved" && savedCount === 0
            ? <div className="rpg-card"><p>{t("v22.map.emptySaved")}</p><Link href="/quests">{t("Quest Board")}</Link></div>
            : page.total === 0 && <p>{t("quests.board.noResults")}</p>}
          <ul className="rpg-plain-list map-picker-list" ref={resultList}>
            {results.slice(0, page.shown).map(o => (
              <li key={o.id}>
                <Link href={mapHref(o.id)} className="map-picker-card">
                  <ArcadeIcon name={opportunityIcon(o.category)} />
                  <span className="map-picker-card__copy"><strong lang="en">{o.title}</strong>
                    <small lang="en" className="rpg-muted">{o.organizer}</small>
                    <span className="rpg-tag">{categoryText(o.category, t)}</span>
                  </span>
                  <span className="map-picker-card__action"><span className="map-picker-card__label">{t("v22.map.open")}</span><ArcadeIcon name="arrow" /></span>
                </Link>
              </li>
            ))}
          </ul>
          {more && <button type="button" className="rpg-button rpg-button--secondary" onClick={() => {
            focusIndex.current = page.shown;
            setShown(nextShowCount(page));
          }}>{more}</button>}
        </>}
      </section>
    </div>
  );
}

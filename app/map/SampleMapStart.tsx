"use client";

import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { useTranslation } from "@/components/rpg/translation";
import Link from "next/link";
import { useState } from "react";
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
  const demo = catalog.find((o) => o.id === demoMapOpportunityId);
  return (
    <div className="arcade-screen arcade-ground rpg-stack rpg-stack--loose adventure-workspace" lang={locale}>
      <ArcadeHeading className="rpg-head-map" icon="flag" title={t("Adventure Map")}
        description={t("Pick a real opportunity as your main quest. The map shows two or three preparation routes toward it, step by step.")} />
      {/* Demo mode only: in production mode the sample opportunity is not in the catalog (lib/data isDemoMode). */}
      {demo && <section className="rpg-card rpg-stack" aria-labelledby="map-demo-title">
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
      <section className="rpg-stack" aria-labelledby="map-pick-title">
        <h2 id="map-pick-title">{demo ? t("Or choose any opportunity") : t("Choose an opportunity")}</h2>
        <ul className="rpg-list">
          {catalog.map((o) => (
            <li key={o.id}>
              <Link href={mapHref(o.id)} lang="en">{o.title}</Link>
              <span className="rpg-small rpg-muted"> &middot; <span lang="en">{o.organizer}</span></span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

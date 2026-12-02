"use client";

import { useTranslation } from "@/components/rpg/translation";
import { profileDisplayName } from "@/components/rpg/profile-labels";

import Link from "next/link";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { useCallback, useEffect, useState } from "react";
import { StatusTag } from "@/components/rpg";
import { renderedView, useViewPreference } from "@/components/rpg/view-preference";
import {
  loadJournal,
  loadMaterials,
  loadProfile,
  loadUserPostedOpportunities,
} from "@/lib/store";
import { catalogOpportunities } from "@/lib/data";
import type { JournalEntry, Material, Opportunity, StudentProfile } from "@/lib/types";
import { Tabs } from "@/components/rpg/Tabs";
import { CalendarExport } from "./CalendarExport";
import { CrossPlanSection, journalCalendarItems } from "./CrossPlanSection";
import { MaterialsSection } from "./MaterialsSection";
import { QuestList } from "./QuestList";
import { RecordSummary } from "./RecordSummary";
import { OutcomesSection } from "./OutcomesSection";
import { localToday } from "./labels";

const catalog = catalogOpportunities();

type JournalContext = {
  profile: StudentProfile | null;
  entries: JournalEntry[];
  materials: Material[];
  userPosted: Opportunity[];
  today: string;
};

function readContext(): JournalContext {
  const profile = loadProfile();
  return {
    profile,
    entries: profile ? loadJournal(profile.id) : [],
    materials: profile ? loadMaterials(profile.id) : [],
    userPosted: loadUserPostedOpportunities(),
    today: localToday(),
  };
}

export function JournalPage() {
  const { t, locale } = useTranslation();
  // Read before the Journal effect below, so the view is known by the time the entries appear.
  const [view, , viewReady] = useViewPreference();
  const [context, setContext] = useState<JournalContext>();

  // Re-read localStorage after every write so the page always shows what is stored.
  const refresh = useCallback(() => setContext(readContext()), []);

  useEffect(() => {
    // Browser-only data (localStorage, local date) is read after mount.
    const initialRead = window.setTimeout(refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(initialRead);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [refresh]);

  const findOpportunity = (id: string): Opportunity | undefined =>
    catalog.find((opp) => opp.id === id) ?? context?.userPosted.find((opp) => opp.id === id);

  const profile = context?.profile;

  return (
    <div lang={locale} className="journal-page rpg-stack rpg-stack--loose print:bg-[#fff] print:shadow-[0_0_0_100vmax_white]">
      <header className="rpg-head crt print:bg-[#fff] print:text-black print:[&_*]:text-black print:[&_*]:[text-shadow:none] print:after:hidden">
        <h1>{t("Quest Journal")}</h1>
        <p>{t("Your Journal entries stay in this browser. You can choose to share only an anonymous summary of your outcomes.")}</p>
        {profile?.is_sample && (
          <p className="rpg-row">
            <StatusTag tone="warning">{t("Sample")}</StatusTag>
            <span>{t("{name} is a sample student profile.", { name: profileDisplayName(profile.display_name, t) })}</span>
          </p>
        )}
      </header>

      {context === undefined && <PixelLoader label={t("Loading your Journal…")} />}

      {context && !profile && (
        <section className="rpg-card" aria-labelledby="journal-no-profile">
          <h2 id="journal-no-profile">{t("No profile yet")}</h2>
          <p>{t("Create or load a student profile in Skill Passport before using the Journal.")} <Link href="/passport">{t("Skill Passport")}</Link></p>
        </section>
      )}

      {context && profile && (
        <Tabs
          label={t("Journal sections")}
          tabs={[
            {
              id: "quests",
              label: t("My quests"),
              badge: String(context.entries.length),
              content: (
                <section className="rpg-stack print:hidden" aria-labelledby="journal-quests">
                  <h2 id="journal-quests">{t("My quests")}</h2>
                  {context.entries.length === 0 ? (
                    <div className="rpg-card">
                      <p>{t("Your Journal is empty. Choose an opportunity on the Quest Board, then select “Add to my Quest Journal” on its details page.")} <Link href="/quests">{t("Quest Board")}</Link></p>
                      <p className="rpg-small rpg-muted"> {t("The Adventure / Classic view changes how this list looks once it has a quest.")} </p>
                    </div>
                  ) : (
                    <QuestList
                      entries={context.entries}
                      findOpportunity={findOpportunity}
                      profileId={profile.id}
                      today={context.today}
                      onChange={refresh}
                      view={renderedView(view, viewReady)}
                    />
                  )}
                </section>
              ),
            },
            {
              id: "plan",
              label: t("Plan across quests"),
              content: (
                <>
                  {context.entries.length > 0 ? (
                    <CrossPlanSection
                      profile={profile}
                      entries={context.entries}
                      materials={context.materials}
                      findOpportunity={findOpportunity}
                      today={context.today}
                    />
                  ) : (
                    <p className="rpg-muted">{t("No active quests with catalog data to plan.")}</p>
                  )}
                  {/* Printing is for the cross-quest plan only; the editable sections stay on screen. */}
                  <div className="print:hidden">
                    <MaterialsSection
                      profileId={profile.id}
                      materials={context.materials}
                      entries={context.entries}
                      findOpportunity={findOpportunity}
                      onChange={refresh}
                    />
                  </div>
                </>
              ),
            },
            {
              id: "results",
              label: t("Calendar & my results"),
              content: (
                <>
                  <CalendarExport items={journalCalendarItems(context.entries, findOpportunity)} today={context.today} />
                  <RecordSummary entries={context.entries} profileId={profile.id} isSample={profile.is_sample} findOpportunity={findOpportunity} />
                  <OutcomesSection key={profile.id} profile={profile} entries={context.entries} opportunities={[...catalog, ...context.userPosted]} today={context.today} />
                </>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

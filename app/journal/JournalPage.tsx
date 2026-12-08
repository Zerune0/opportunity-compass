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
import { JournalTaskTitle } from "../quests/journal-task-title";
import { Data } from "../quests/quest-i18n";
import { QuestList } from "./QuestList";
import { RecordSummary } from "./RecordSummary";
import { OutcomesSection } from "./OutcomesSection";
import { applicationLabels, localToday } from "./labels";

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
  const { t, label, locale } = useTranslation();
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
  const active = (context?.entries ?? []).flatMap(entry => {
    const opportunity = findOpportunity(entry.opportunity_id);
    return opportunity && entry.application !== "withdrawn" && (!opportunity.deadline || opportunity.deadline >= (context?.today ?? ""))
      ? [{ entry, opportunity }]
      : [];
  }).sort((left, right) => (left.opportunity.deadline ?? "9999").localeCompare(right.opportunity.deadline ?? "9999"));
  // Open tasks, earliest deadline first. An application the organizer confirmed ineligible is not a next step.
  const tasks = active.filter(({ entry }) => entry.eligibility_confirmation !== "rejected")
    .flatMap(({ entry, opportunity }) => entry.tasks.filter(task => !task.done).map(task => ({ entry, task, opportunity })));
  const next = tasks[0];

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
              id: "overview", label: t("journal.overview"),
              content: <div className="workbench-grid print:hidden">
                <div className="rpg-stack">
                  <section className="rpg-card">
                    <h2>{t("journal.nextAction")}</h2>
                    {next ? <><p><strong><JournalTaskTitle title={next.task.title} /></strong></p><p><Data>{next.opportunity.title}</Data> {next.opportunity.is_sample && <StatusTag tone="warning">{t("Sample")}</StatusTag>}</p>
                      <a className="rpg-button rpg-button--primary" href="#journal-quests">{t("journal.applications")}</a></>
                      : <p>{t("journal.noNextAction")} <Link href="/quests">{t("Quest Board")}</Link></p>}
                  </section>
                  <section className="rpg-card"><h2>{t("journal.currentTasks")}</h2>
                    {tasks.length > 0 ? <ul className="rpg-list">{tasks.slice(0, 4).map(({ entry, task, opportunity }) => <li key={`${entry.id}:${task.id}`}><JournalTaskTitle title={task.title} /> <span className="rpg-muted rpg-small">· <Data>{opportunity.title}</Data></span></li>)}</ul> : <p>{t("journal.noNextAction")}</p>}
                    {tasks.length > 4 && <a href="#journal-quests">{t("journal.applications")}</a>}
                  </section>
                </div>
                <div className="rpg-stack">
                  <section className="rpg-card"><h2>{t("journal.upcomingDeadlines")}</h2>
                    {!active.some(({ opportunity }) => opportunity.deadline) && <p>{t("journal.noUpcomingDeadlines")}</p>}
                    <ul className="rpg-list">{active.filter(({ opportunity }) => opportunity.deadline).slice(0, 4).map(({ opportunity }) =>
                      <li key={opportunity.id}><Data>{opportunity.title}</Data> {opportunity.is_sample && <StatusTag tone="warning">{t("Sample")}</StatusTag>} · <time dateTime={opportunity.deadline ?? undefined}>{opportunity.deadline}</time></li>,
                    )}</ul>
                    <a href="#journal-export">{t("Calendar and print")}</a>
                  </section>
                  <section className="rpg-card"><h2>{t("journal.activeApplications")}</h2>
                    {!active.length && <p>{t("journal.noActiveApplications")}</p>}
                    <ul className="rpg-list">{active.slice(0, 4).map(({ entry, opportunity }) =>
                      <li key={entry.id}><Data>{opportunity.title}</Data> {opportunity.is_sample && <StatusTag tone="warning">{t("Sample")}</StatusTag>} · {label(applicationLabels[entry.application])}</li>,
                    )}</ul>
                  </section>
                </div>
              </div>,
            },
            {
              id: "quests",
              label: t("journal.applications"),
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
                </>
              ),
            },
            {
              id: "materials",
              label: t("quests.gap.materials"),
              content: <div className="print:hidden">
                <MaterialsSection profileId={profile.id} materials={context.materials} entries={context.entries}
                  findOpportunity={findOpportunity} onChange={refresh} />
              </div>,
            },
            {
              id: "calendar",
              label: t("journal.calendar"),
              content: <CalendarExport items={journalCalendarItems(context.entries, findOpportunity)} today={context.today} />,
            },
            {
              id: "results",
              label: t("journal.history"),
              content: (
                <>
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

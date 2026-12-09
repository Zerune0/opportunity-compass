"use client";

import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { ArcadeIcon } from "@/components/rpg/ArcadeIcon";
import { useTranslation } from "@/components/rpg/translation";

import Link from "next/link";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { useCallback, useEffect, useRef, useState } from "react";
import { StatusTag } from "@/components/rpg";
import { renderedView, useViewPreference } from "@/components/rpg/view-preference";
import {
  loadJournal,
  loadMaterials,
  loadProfile,
  loadUserPostedOpportunities,
  toggleJournalTask,
} from "@/lib/store";
import { catalogOpportunities } from "@/lib/data";
import type { JournalEntry, Material, Opportunity, StudentProfile } from "@/lib/types";
import { Tabs } from "@/components/rpg/Tabs";
import { CalendarExport } from "./CalendarExport";
import { CrossPlanSection, journalCalendarItems } from "./CrossPlanSection";
import { MaterialsSection } from "./MaterialsSection";
import { JournalTaskTitle, splitTaskTitle } from "../quests/journal-task-title";
import { Data } from "../quests/quest-i18n";
import { journalOverview } from "./overview";
import { QuestList } from "./QuestList";
import { RecordSummary } from "./RecordSummary";
import { OutcomesSection } from "./OutcomesSection";
import { applicationLabels, decisionLabels, eligibilityLabels, localToday, participationLabel } from "./labels";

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
  const [selectedId, setSelectedId] = useState<string>();
  // Overview "Next action": ticking a task removes it from the list, so focus moves to the task now in its place (or
  // the heading when none is left) and a status line says what was done.
  // The ticked task's title (stored English catalog text) for the status line; cleared first so the same title is
  // announced again when it is ticked again.
  const [doneTitle, setDoneTitle] = useState<string>();
  const focusTaskAt = useRef<number>(undefined);
  const nextActionList = useRef<HTMLUListElement>(null);
  const nextActionHeading = useRef<HTMLHeadingElement>(null);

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

  useEffect(() => {
    const at = focusTaskAt.current;
    if (at === undefined) return;
    focusTaskAt.current = undefined;
    const boxes = nextActionList.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [];
    const target = boxes[Math.min(at, boxes.length - 1)];
    if (target) target.focus();
    else nextActionHeading.current?.focus();
  }, [context]);

  const profile = context?.profile;
  // Overview lists (next action, current tasks, upcoming deadlines, active applications) skip withdrawn, past-deadline
  // and organizer-rejected applications; the Applications tab still shows every entry. Tasks the student's evidence
  // already covers (the steps the Adventure Map shows as skipped) are not listed as to-dos.
  const { active, tasks, next } = journalOverview(context?.entries ?? [], findOpportunity, context?.today ?? "", profile);
  const selected = active.find(({ entry }) => entry.id === selectedId) ?? active[0];

  return (
    <div lang={locale} className="arcade-screen arcade-ground journal-page rpg-stack print:bg-[#fff] print:shadow-[0_0_0_100vmax_white]">
      <ArcadeHeading icon="book" title={t("Quest Journal")} description={t("arcade.journal.intro")}
        badge={profile?.is_sample ? <StatusTag tone="warning">{t("Sample")}</StatusTag> : undefined} />
      <p className="rpg-small rpg-muted">{t("Your Journal entries stay in this browser. You can choose to share only an anonymous summary of your outcomes.")}</p>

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
              icon: "calendar",
              content: <div className="journal-overview print:hidden">
                <div className="rpg-stack">
                  <section className="rpg-card">
                    <h2 ref={nextActionHeading} tabIndex={-1}>{t("journal.nextAction")}</h2>
                    <p role="status" className="sr-only">{doneTitle && (() => {
                      const [before, after = ""] = t("journal.overview.taskDone", { title: "\u0000" }).split("\u0000");
                      return <>{before}<span lang="en">{doneTitle}</span>{after}</>;
                    })()}</p>
                    {next ? <ul ref={nextActionList} className="rpg-list journal-overview-tasks">{tasks.slice(0, 4).map(({ entry, task, opportunity }, index) =>
                      <li key={`${entry.id}:${task.id}`}>
                        <label className="rpg-check">
                          <input type="checkbox" checked={task.done} onChange={event => {
                            toggleJournalTask(profile.id, entry.opportunity_id, task.id, event.target.checked, context.today);
                            if (event.target.checked) {
                              const title = splitTaskTitle(task.title).title;
                              setDoneTitle(undefined);
                              window.setTimeout(() => setDoneTitle(title), 50);
                              focusTaskAt.current = index;
                            }
                            refresh();
                          }} />
                          <span><JournalTaskTitle title={task.title} /><small><Data>{opportunity.title}</Data></small></span>
                        </label>
                      </li>,
                    )}</ul> : <div className="rpg-stack journal-empty">
                      <p>{t("journal.noNextAction")}</p>
                      {!active.length && <p className="rpg-small rpg-muted">{t("v22.journal.emptyHint")}</p>}
                      <Link href="/quests">{t("Quest Board")}</Link>
                    </div>}
                    {tasks.length > 4 && <a href="#journal-quests">{t("journal.applications")}</a>}
                  </section>
                  <section className="rpg-card"><h2>{t("journal.upcomingDeadlines")}</h2>
                    {!active.some(({ opportunity }) => opportunity.deadline) && <p>{t("journal.noUpcomingDeadlines")}</p>}
                    <ul className="rpg-list journal-deadlines">{active.filter(({ opportunity }) => opportunity.deadline).slice(0, 4).map(({ opportunity }) =>
                      <li key={opportunity.id}><ArcadeIcon name="calendar" /><span><Data>{opportunity.title}</Data> {opportunity.is_sample && <StatusTag tone="warning">{t("Sample")}</StatusTag>}</span><time dateTime={opportunity.deadline ?? undefined}>{opportunity.deadline}</time></li>,
                    )}</ul>
                    <a href="#journal-export">{t("Calendar and print")}</a>
                  </section>
                </div>
                <section className="rpg-card journal-application-status"><h2>{t("arcade.journal.status")}</h2>
                  {!active.length && <p>{t("journal.noActiveApplications")}</p>}
                  <ul className="journal-status-options">{active.slice(0, 4).map(({ entry, opportunity }) =>
                    <li key={entry.id}><button type="button" aria-pressed={entry.id === selected?.entry.id} onClick={() => setSelectedId(entry.id)}>
                      <Data>{opportunity.title}</Data>
                      <span className="journal-status-label" data-status={entry.application}><span aria-hidden="true" />{label(applicationLabels[entry.application])}</span>
                    </button></li>,
                  )}</ul>
                  {active.length > 4 && <p className="rpg-small rpg-muted">{t("v22.journal.showing", { count: 4, total: active.length })}</p>}
                </section>
                {selected && <section className="rpg-card journal-current-application">
                  <div className="rpg-row journal-current-header">
                    <div>
                      <h2>{t("arcade.journal.current")}</h2>
                      <p className="rpg-row"><ArcadeIcon name="laptop" /><strong><Data>{selected.opportunity.title}</Data></strong>
                        {selected.opportunity.is_sample && <StatusTag tone="warning">{t("Sample")}</StatusTag>}</p>
                    </div>
                    <a className="v2-outline-button" href={`#journal-entry-${selected.entry.id}`}>{t("arcade.journal.edit")}</a>
                  </div>
                  <dl className="rpg-facts journal-state-grid">
                    <div><dt>{t("arcade.journal.application")}</dt><dd>{label(applicationLabels[selected.entry.application])}</dd></div>
                    <div><dt>{t("quests.table.eligibility")}</dt><dd>{label(eligibilityLabels[selected.entry.eligibility_confirmation])}</dd></div>
                    <div><dt>{t("arcade.journal.admission")}</dt><dd>{label(decisionLabels[selected.entry.decision])}</dd></div>
                    <div><dt>{t("Participation")}</dt><dd>{label(participationLabel(selected.entry.participated))}</dd></div>
                  </dl>
                </section>}
              </div>,
            },
            {
              id: "calendar",
              label: t("journal.calendar"),
              icon: "calendar",
              content: <CalendarExport items={journalCalendarItems(context.entries, findOpportunity)} today={context.today} />,
            },
            {
              id: "quests",
              label: t("journal.applications"),
              icon: "file",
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
                      profile={profile}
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

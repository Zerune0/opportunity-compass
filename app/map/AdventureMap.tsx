"use client";

import { pluralKey } from "@/messages/plural";
import { EngineText } from "@/app/quests/quest-i18n";
import { profileDisplayName } from "@/components/rpg/profile-labels";

import { T, useTranslation } from "@/components/rpg/translation";

import Link from "next/link";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { DetailDialog } from "@/components/rpg/DetailDialog";
import { InfoTip } from "@/components/rpg/InfoTip";
import { SourceText } from "@/components/rpg/SourceText";
import { useViewPreference } from "@/components/rpg/view-preference";
import { alternativeQuestHref } from "./alternative-links";
import { MATERIAL_NOTE_KEY, MATERIAL_NOTE_LABEL_KEY, recordTarget, splitOfficial, stepFields } from "./step-details";
import { relationKind, relationKindLabels, type RelationKind } from "@/lib/path/relation-kind";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fitText, fontsReady, textMeasurers } from "./fit-text";
import { QuestCard, StatusTag } from "@/components/rpg";
import { Tabs } from "@/components/rpg/Tabs";
import { catalogOpportunities } from "@/lib/data";
import { findAlternatives } from "@/lib/match";
import { planRoutes } from "@/lib/path";
import { clearPlanSnapshots, latestPlanSnapshot, loadGrants, loadPlanSnapshots, loadProfile, pushPlanSnapshot } from "@/lib/store";
import { nextSnapshot } from "./plan-snapshots";
import { weeklyTimeline } from "./weekly-timeline";
import { RecommendationReplay } from "./RecommendationReplay";
import { LoadSampleAndOpenMap, MapStart, takeMapFocusRequest } from "./SampleMapStart";
import type { Opportunity, PlanSnapshot, ResourceGrant, RouteStep, StudentProfile } from "@/lib/types";

/** Labels for alternative kinds beyond same_field / next_cycle; unknown kinds get a generic label. */
function alternativeKindLabel(kind: string): string {
  if (kind === "stepping_stone") return "Evidence-building step — not a prerequisite";
  if (kind === "remote_option") return "Online option";
  return "Other option";
}

const catalog = catalogOpportunities();

/** A competition step links to that competition's own page, when it is in the verified catalog. */
function competitionLink(step: RouteStep) {
  const id = step.related_opportunity_id;
  if (!id || !catalog.some((item) => item.id === id)) return null;
  return <p><Link href={`/quests/${encodeURIComponent(id)}`}><T id="View this competition" /></Link>{step.description ? <> — {step.description}</> : null}</p>;
}

/** Tag colour per reason kind: green when the organizer asks for it, amber when unclear, plain otherwise. */
const relationKindTone: Record<RelationKind, string> = {
  meets_requirement: "rpg-tag--success", needed_to_apply: "rpg-tag--success", application: "rpg-tag--success",
  unclear: "rpg-tag--warning", adds_plus: "", builds_evidence: "", team_suggestion: "", other: "",
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

// Two map columns only where the diagram is wide enough for readable labels (about 12px or more); narrower screens,
// phones included, get one column, so the node text stays large without zooming.
const twoColumnMedia = "(min-width: 64rem)";
function subscribeTwoColumns(onChange: () => void) {
  const media = window.matchMedia(twoColumnMedia);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const MAP_TITLE_SIZE = 17;
const MAP_KIND_SIZE = 16;
/** Text room inside a 320-wide node after the step number (x = 49) and a right margin. */
const MAP_TEXT_WIDTH = 320 - 49 - 12;

export function AdventureMap({ opportunity: initialOpportunity }: { opportunity?: Opportunity }) {
  const [offlineOpportunity, setOfflineOpportunity] = useState<Opportunity>();
  const opportunity = initialOpportunity ?? offlineOpportunity;
  useEffect(() => {
    if (initialOpportunity) return;
    const id = new URLSearchParams(window.location.search).get("opp");
    const timer = window.setTimeout(() => setOfflineOpportunity(catalog.find((item) => item.id === id)));
    return () => window.clearTimeout(timer);
  }, [initialOpportunity]);
  const { t, label: ui, locale } = useTranslation();
  const stepTitle = (step: RouteStep) => step.prep_item_id == null && !step.related_opportunity_id ? ui(step.title) : step.title;
  /** Visible step title: catalog-authored titles stay in their original English and are marked as such. */
  const stepName = (step: RouteStep) => step.prep_item_id == null && !step.related_opportunity_id ? ui(step.title) : <span lang="en">{step.title}</span>;
  /** A catalog step title (English data, marked lang="en"); team suggestions are translated labels. */
  const catalogStep = (step: RouteStep) => !(step.prep_item_id == null && !step.related_opportunity_id);
  const [context, setContext] = useState<{ profile: StudentProfile | null; today: string; grants: ResourceGrant[] }>();
  const [selected, setSelected] = useState<string>();
  const [focusedNode, setFocusedNode] = useState(0);
  const [pickedStep, setPickedStep] = useState<{ routeId: string; stepId: string }>();
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const [mapZoom, setMapZoom] = useState(1);
  // Map labels are cut to measured widths; once the web fonts have loaded, render again so they are measured with the
  // real font (widths measured with a fallback font are not cached).
  const [, setFontsLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void fontsReady().then(() => { if (live) setFontsLoaded(true); });
    return () => { live = false; };
  }, []);
  const twoColumns = useSyncExternalStore(subscribeTwoColumns, () => window.matchMedia(twoColumnMedia).matches, () => true);
  const mapNodeRefs = useRef<(SVGGElement | null)[]>([]);
  const [view] = useViewPreference();
  const classic = view === "classic";
  const [snapshots, setSnapshots] = useState<PlanSnapshot[]>([]);

  useEffect(() => {
    function refresh() {
      const date = new Date();
      const today = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
        .toISOString().slice(0, 10);
      const loaded = loadProfile();
      // The student's own grants, so alternatives here match Quest Details (support already approved counts).
      const grants = loaded ? loadGrants().filter((grant) => grant.student_id === loaded.id) : [];
      setContext({ profile: loaded, today, grants });
    }
    const initialRead = window.setTimeout(refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(initialRead);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  // Store a plan snapshot when the planning inputs changed since the latest one. Synchronous
  // read-compare-write, so the second effect run in React strict mode finds the snapshot just
  // stored and does not add a duplicate.
  const syncSnapshots = useCallback(() => {
    const current = context?.profile;
    if (!opportunity || !context || !current) return [];
    const plan = planRoutes(current, opportunity, { today: context.today, catalog });
    const snapshot = nextSnapshot(latestPlanSnapshot(opportunity.id, current.id), plan, current, opportunity, context.today);
    return snapshot ? pushPlanSnapshot(snapshot) : loadPlanSnapshots(opportunity.id, current.id);
  }, [context, opportunity]);

  useEffect(() => {
    // localStorage is only available after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSnapshots(syncSnapshots());
  }, [syncSnapshots]);

  function openMapStep(stepId: string) {
    if (!classic && route) {
      setPickedStep({ routeId: route.id, stepId });
      window.requestAnimationFrame(() => stepHeadingRef.current?.focus());
      return;
    }
    const card = document.getElementById(`route-step-${stepId}`);
    const details = card?.querySelector<HTMLDetailsElement>("details.rpg-step-details");
    if (details) {
      details.open = true;
      details.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    }
    // Classic view: the table row has no details to open, so the row itself takes focus.
    else card?.focus({ preventScroll: true });
    card?.scrollIntoView({ behavior: "instant", block: "center" });
  }

  function clearReplay() {
    if (!opportunity) return;
    if (!window.confirm(t("Clear the replay history for this opportunity? This removes it for every profile in this browser and cannot be undone."))) return;
    clearPlanSnapshots(opportunity.id);
    setSnapshots(syncSnapshots());
  }

  const profile = context?.profile;
  const plan = context && profile && opportunity ? planRoutes(profile, opportunity, { today: context.today, catalog }) : null;
  const route = plan?.routes.find((item) => item.id === selected) ?? plan?.routes[0];
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFocusedNode(0);
    setMapZoom(1);
  }, [route?.id]);
  const nextStep = route?.steps.find(step => !step.skipped);
  const selectedStep = (pickedStep?.routeId === route?.id && route?.steps.find(step => step.id === pickedStep?.stepId)) || nextStep;
  const selectedPrep = opportunity?.preparation.find(item => item.id === selectedStep?.prep_item_id);
  const mapHeadingRef = useRef<HTMLHeadingElement>(null);
  const documentTitle = opportunity ? t("Map: {title} – Opportunity Compass", { title: opportunity.title }) : null;
  const contextLoaded = context !== undefined;
  useEffect(() => {
    // Again once the browser data is read: the page metadata may have set the English title in between.
    if (documentTitle) document.title = documentTitle;
  }, [documentTitle, contextLoaded]);
  const mapReady = Boolean(opportunity && context?.profile);
  useEffect(() => {
    // After the one-click sample (a full page load), land on the map's heading instead of the top of the page.
    if (mapReady && takeMapFocusRequest()) mapHeadingRef.current?.focus();
  }, [mapReady]);
  if (!opportunity) return context
    ? <MapStart hasProfile={Boolean(context.profile)} profileName={context.profile?.display_name} />
    : <PixelLoader label={t("Loading profile…")} />;
  const passport = `/passport?opp=${encodeURIComponent(opportunity.id)}`;
  // The map's "Open Skill Passport" buttons are about adding evidence for a step, so they open the Evidence tab.
  const passportEvidence = `${passport}&tab=evidence`;
  // A material step (e.g. a personal statement) is prepared in Journal → Materials; a ready material does not skip it.
  const materialNote = (step: RouteStep) => recordTarget(step.evidence_needed) === "journal_materials"
    ? <> <InfoTip label={t(MATERIAL_NOTE_LABEL_KEY)}>{t(MATERIAL_NOTE_KEY)}</InfoTip></> : null;

  const alternatives = profile && context
    ? findAlternatives(profile, opportunity, catalog, { today: context.today, grants: context.grants })
    : [];

  return (
    <div lang={locale} className="rpg-stack adventure-workspace">
      <header className="rpg-head crt">
        <h1 ref={mapHeadingRef} tabIndex={-1}>{t("Adventure Map")}</h1>
        <h2>{t("Main Quest:")} <span lang="en">{opportunity.title}</span></h2>
        <div className="rpg-row map-meta">
          {(opportunity.is_sample || profile?.is_sample) && <StatusTag tone="warning">{t("Sample data")}</StatusTag>}
          <span className="rpg-muted" lang="en">{opportunity.organizer}</span>
          {opportunity.deadline && <span>{t("Apply by")} <time dateTime={opportunity.deadline}>{opportunity.deadline}</time></span>}
        </div>
        <p>{plan?.status === "blocked"
          ? t("Your profile does not meet the listed eligibility requirements. Check the official source for the requirements and future rounds.")
          : t("Quests help you prepare. You can apply directly at any time.")}</p>
        <div className="rpg-row map-head-actions">
          <Link href="/map" className="rpg-button rpg-button--secondary">{t("map.changeOpportunity")}</Link>
          {!opportunity.is_sample && <a className="rpg-button rpg-button--primary" href={opportunity.official_url}>{plan?.status === "blocked" ? t("View official requirements and application") : t("Go directly to the official application")}</a>}
          <a className="rpg-button rpg-button--secondary" href={passportEvidence}>{t("Open Skill Passport")}</a>
          <Link className="rpg-button rpg-button--secondary" href={`/quests/${encodeURIComponent(opportunity.id)}`}>{t("Details and Quest Journal")}</Link>
        </div>
      </header>
      {!context && <PixelLoader label={t("Loading profile…")} />}
      {context && !profile && (
        <QuestCard>
          <h2>{t("No profile loaded")}</h2>
          <p>{t("Routes depend on a student profile.")} <Link href={passport}>{t("Create your own in the Skill Passport")}</Link>{t(", or try the sample.")}</p>
          <LoadSampleAndOpenMap opportunityId={opportunity.id} />
        </QuestCard>
      )}
      {plan?.status === "blocked" && (
        <QuestCard><h2>{t("Routes unavailable")}</h2>
          <ul className="rpg-list">{plan.reasons.map((reason, index) => <li key={index}><EngineText text={reason} /></li>)}</ul>
          <ul className="rpg-list">{plan.blocking_requirements.map((requirement, index) => <li key={index}><SourceText text={requirement.source_text} /></li>)}</ul>
          {/* The concrete list below replaces these general hints when it has anything to show. */}
          {alternatives.length === 0 && <ul className="rpg-list">{plan.alternatives.map((hint, index) => <li key={index}><EngineText text={hint.text} /></li>)}</ul>}
        </QuestCard>
      )}
      {plan?.status === "routes" && (
        <section className="rpg-stack rpg-stack--loose" aria-label={t("Preparation routes")}>
          {plan.warnings.map((warning, index) => <p key={index} className="rpg-muted"><PlanWarning warning={warning} /></p>)}
          {/* Adventure / Classic is switched only by the site navigation toggle (one toggle per page). */}
          {classic ? (
            <table className="rpg-classic-table">
              <caption>{t("Route comparison")}</caption>
              <thead><tr><th scope="col">{t("Route")}</th><th scope="col">{t("Time")}</th><th scope="col">{t("Cost")}</th><th scope="col">{t("Weeks")}</th><th scope="col">{t("Deadline")}</th><th scope="col">{t("Why this route")}</th></tr></thead>
              <tbody>{plan.routes.map((item) => <tr key={item.id}>
                <th scope="row">{route?.id === item.id ? t("{title} (selected)", { title: ui(item.title) }) : ui(item.title)}</th>
                <td data-label={t("Time")}>{item.total_hours} {t("h")}</td>
                <td data-label={t("Cost")}>{money.format(item.total_cost_usd)}</td>
                <td data-label={t("Weeks")}>{item.estimated_weeks ?? t("Unknown")}</td>
                <td data-label={t("Deadline")}>{t(item.feasible_by_deadline === null ? "Unknown" : item.feasible_by_deadline ? "Fits deadline" : "Exceeds deadline")}</td>
                <td data-label={t("Why this route")}>
                  <DetailDialog label={t("Read why")} subject={ui(item.title)} title={t("{title}: why this route", { title: ui(item.title) })}>
                    {item.type === "competition" && <p>{t("Not an official requirement of this opportunity.")}</p>}
                    <p><EngineText text={item.rationale} /></p>
                    {item.warnings.map((warning) => <p key={warning}><EngineText text={warning} /></p>)}
                  </DetailDialog>
                </td>
              </tr>)}</tbody>
            </table>
          ) : null}
          {/* One route at a time: the tabs pick the route; the map and the steps below follow it. */}
          {route && <Tabs
            label={t("Choose a route")}
            param="route"
            keepAll={false}
            onChange={setSelected}
            tabs={plan.routes.map((item) => ({
              id: item.id,
              label: ui(item.title),
              badge: `${item.total_hours} ${t("h")}`,
              content: item.id !== route.id ? null : <>
            {classic ? (
              <div className="rpg-stack">
                <h2>{ui(route.title)}</h2>
                <p>{route.total_hours} {t("h")} · {money.format(route.total_cost_usd)} · {t(route.feasible_by_deadline === null ? "Deadline feasibility unknown" : route.feasible_by_deadline ? "Fits deadline" : "Exceeds deadline")} · {t("Estimated weeks:")} {route.estimated_weeks ?? t("Unknown")}</p>
                {route.type === "competition" && <p>{t("Not an official requirement of this opportunity.")}</p>}
              </div>
            ) : (
              <QuestCard aria-current="true" className="map-route-summary">
                <div className="rpg-row map-route-meta">
                  <h2>{ui(route.title)}</h2>
                  <p className="rpg-score">
                    <span className="rpg-figure">{route.total_hours}</span>
                    <span className="rpg-unit">{t("h")}</span>
                    <span className="rpg-muted">{money.format(route.total_cost_usd)}</span>
                  </p>
                  <StatusTag tone={route.feasible_by_deadline === false ? "warning" : "neutral"}>
                    {t(route.feasible_by_deadline === null ? "Deadline feasibility unknown" : route.feasible_by_deadline ? "Fits deadline" : "Exceeds deadline")}
                  </StatusTag>
                  <p>{t("Estimated weeks:")} {route.estimated_weeks ?? t("Unknown")}</p>
                </div>
                <details><summary>{t("Why this route")}</summary><p><EngineText text={route.rationale} /></p></details>
                {route.type === "competition" && <p>{t("Not an official requirement of this opportunity.")}</p>}
                {route.warnings.map((warning, index) => <p key={index} className="rpg-muted rpg-small"><EngineText text={warning} /></p>)}
              </QuestCard>
            )}
            <div className={classic ? "rpg-stack" : "workbench-grid map-workbench"}>
            {(() => {
              const diagram = (
              <section className="rpg-map-diagram rpg-stack" aria-labelledby="route-map-title">
                <h2 id="route-map-title">{t("The map of preparation routes")}: {ui(route.title)}</h2>
                <p>{t("Use arrow keys to move between map steps. Press Enter or Space to open step details.")}</p>
                <div className="rpg-map-zoom" role="group" aria-label={t("Map zoom controls")}>
                  <button type="button" className="rpg-button rpg-button--secondary" disabled={mapZoom <= 0.75} onClick={() => setMapZoom((zoom) => Math.max(0.75, zoom - 0.25))}>{t("Zoom out")}</button>
                  <output aria-live="polite">{t("Map zoom: {percent}%", { percent: Math.round(mapZoom * 100) })}</output>
                  <button type="button" className="rpg-button rpg-button--secondary" disabled={mapZoom >= 2} onClick={() => setMapZoom((zoom) => Math.min(2, zoom + 0.25))}>{t("Zoom in")}</button>
                </div>
                <svg className="rpg-route-svg" style={{ width: `${mapZoom * 100}%`, minWidth: `${(twoColumns ? 28 : 18) * mapZoom}rem` }} viewBox={twoColumns ? `0 0 800 ${Math.max(106, Math.ceil((route.steps.length + 2) / 2) * 106)}` : `0 0 400 ${(route.steps.length + 2) * 92 + 12}`} role="list" aria-labelledby="route-map-title" aria-describedby="route-map-help">
                  <desc id="route-map-help">{t("Map start: your current profile.")} {t("Arrow keys move between nodes. Enter opens details.")} {t("Opportunity destination:")} {opportunity.title}</desc>
                  {(() => {
                    const mapSteps = [{ id: "map-start", title: t("Start here"), kind: "start" as const, detail: profile ? profileDisplayName(profile.display_name, t) : t("Current profile"), english: false },
                      ...route.steps.map((step) => ({ id: step.id, title: stepTitle(step), english: !(step.prep_item_id == null && !step.related_opportunity_id), kind: step.skipped ? "done" as const : step.official === "official_requirement" ? "official" as const : "suggestion" as const, detail: step })),
                      { id: "map-end", title: opportunity.title, kind: "end" as const, detail: opportunity.title, english: true }];
                    const stepIds = new Set(route.steps.map((step) => step.id));
                    const mapLinks = route.steps.flatMap((step) => {
                      const dependencies = step.depends_on.filter((id) => stepIds.has(id));
                      return (dependencies.length ? dependencies : ["map-start"]).map((from) => ({ from, to: step.id }));
                    });
                    const dependentIds = new Set(route.steps.flatMap((step) => step.depends_on));
                    const leaves = route.steps.filter((step) => !dependentIds.has(step.id));
                    if (route.steps.length === 0) mapLinks.push({ from: "map-start", to: "map-end" });
                    else mapLinks.push(...leaves.map((step) => ({ from: step.id, to: "map-end" })));
                    function moveNode(event: React.KeyboardEvent<SVGGElement>, index: number) {
                      const node = mapSteps[index];
                      const interactive = node.kind !== "start" && node.kind !== "end";
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setFocusedNode(index);
                        if (interactive) {
                          const step = node.detail as RouteStep;
                          openMapStep(step.id);
                        }
                        return;
                      }
                      if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(event.key)) return;
                      event.preventDefault();
                      const next = event.key === "Home" ? 0 : event.key === "End" ? mapSteps.length - 1 : (index + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + mapSteps.length) % mapSteps.length;
                      setFocusedNode(next);
                      mapNodeRefs.current[next]?.focus();
                    }
                    // Two columns: each row holds two nodes and edges use the central gap. One column: edges use the
                    // lane on the left. Either way the labels stay clear of the lines.
                    const yOf = (index: number) => twoColumns ? Math.floor(index / 2) * 106 + 12 : index * 92 + 12;
                    const xOf = (index: number) => !twoColumns ? 72 : index % 2 === 0 ? 30 : 450;
                    const portOf = (index: number) => !twoColumns ? 72 : index % 2 === 0 ? 350 : 450;
                    const [fitTitle, fitKind] = textMeasurers([MAP_TITLE_SIZE, MAP_KIND_SIZE]);
                    return <>
                      <defs><marker id="route-map-arrow" viewBox="0 0 10 10" markerWidth={twoColumns ? 10 : 6} markerHeight={twoColumns ? 10 : 6} refX="8" refY="5" orient="auto" markerUnits="strokeWidth"><path d="M 0 0 L 10 5 L 0 10 z" className="rpg-map-arrowhead" /></marker></defs>
                      {mapLinks.map((link, edgeIndex) => {
                        const fromIndex = mapSteps.findIndex((node) => node.id === link.from);
                        const toIndex = mapSteps.findIndex((node) => node.id === link.to);
                        const fromY = yOf(fromIndex) + 29;
                        const toY = yOf(toIndex) + 44;
                        const laneX = twoColumns ? 378 + (edgeIndex % 9) * 5 : 10 + (edgeIndex % 7) * 7;
                        const toX = portOf(toIndex) + (twoColumns && toIndex % 2 === 0 ? 4 : -4);
                        return <path key={`edge-${link.from}-${link.to}`} d={`M ${portOf(fromIndex)} ${fromY} H ${laneX} V ${toY} H ${toX}`} className="rpg-map-edge" markerEnd="url(#route-map-arrow)" aria-hidden="true" />;
                      })}
                      {mapSteps.map((node, index) => {
                        const y = yOf(index);
                        const interactive = node.kind !== "start" && node.kind !== "end";
                        const kindLabel = node.kind === "official" ? t("Official requirement") : node.kind === "done" ? t("Completed evidence") : node.kind === "suggestion" ? t("Team suggestion") : node.kind === "start" ? t("Start here") : t("Opportunity destination");
                        const dependencyDescription = interactive
                          ? (() => {
                              const step = node.detail as RouteStep;
                              const dependencies = step.depends_on.map((id) => route.steps.find((item) => item.id === id)).filter((item): item is RouteStep => Boolean(item)).map(stepTitle);
                              return dependencies.length ? t("Depends on: {dependencies}", { dependencies: dependencies.join(", ") }) : t("No dependencies");
                            })()
                          : node.kind === "start" ? t("Current profile: {name}", { name: String(node.detail) }) : "";
                        const accessibleLabel = [node.title, kindLabel, dependencyDescription, t("Step {index} of {total}", { index: index + 1, total: mapSteps.length })].filter(Boolean).join(". ");
                        return <g key={node.id} ref={(element) => { mapNodeRefs.current[index] = element; }} className={`rpg-map-node rpg-map-node--${node.kind}`} transform={`translate(${xOf(index)} ${y})`} role="listitem" tabIndex={index === focusedNode ? 0 : -1} aria-label={accessibleLabel} aria-current={node.id === selectedStep?.id ? "step" : undefined} onKeyDown={(event) => moveNode(event, index)} onClick={() => { setFocusedNode(index); if (interactive) { const step = node.detail as RouteStep; openMapStep(step.id); } }}>
                          <rect width="320" height="70" rx="4" />
                          <circle cx="25" cy="35" r="15" /><text x="25" y="40" textAnchor="middle">{index + 1}</text>
                          <text x="49" y="29" className="rpg-map-node-title" lang={node.english ? "en" : undefined}>{fitText(node.title, MAP_TEXT_WIDTH, fitTitle)}</text>
                          <text x="49" y="54" className="rpg-map-node-kind">{fitText(node.kind === "start" ? t("Start here") : node.kind === "end" ? t("Opportunity destination") : kindLabel, MAP_TEXT_WIDTH, fitKind)}</text>
                        </g>;
                      })}
                    </>;
                  })()}
                </svg>
                <div className="rpg-map-legend"><span className="rpg-map-legend__official">{t("Official requirement")}</span><span className="rpg-map-legend__suggestion">{t("Team suggestion")}</span><span className="rpg-map-legend__done">{t("Completed evidence")}</span></div>
              </section>
              );
              // Classic keeps the plain checklist first; the same diagram (and node → step) is one click away.
              return classic ? <details className="rpg-stack"><summary>{t("Show the route as a diagram")}</summary>{diagram}</details> : diagram;
            })()}
            {!classic && selectedStep && <QuestCard className="map-next-step">
              <h2 ref={stepHeadingRef} tabIndex={-1}>{selectedStep.id === nextStep?.id ? t("map.nextStep") : t("Step details")}</h2>
              <h3>{stepName(selectedStep)}</h3>
              <label className="rpg-field">{t("Step")}<select value={selectedStep.id} onChange={event => {
                const index = route.steps.findIndex(step => step.id === event.target.value);
                if (index < 0) return;
                setPickedStep({ routeId: route.id, stepId: event.target.value });
                setFocusedNode(index + 1);
              }}>{route.steps.map(step => <option key={step.id} value={step.id} lang={catalogStep(step) ? "en" : undefined}>{stepTitle(step)}</option>)}</select></label>
              <dl className="rpg-facts map-step-facts">{stepFields(selectedStep, selectedPrep).map(([key, value]) =>
                <div key={key}><dt>{ui(key)}</dt><dd>{key === "Why this step" ? <EngineText text={value} /> : key === "Official requirement?" ? ui(splitOfficial(value).label) : ui(value)}{key === "Evidence you can record" && materialNote(selectedStep)}</dd></div>,
              )}
              <div><dt>{t("Depends on")}</dt><dd>{selectedStep.depends_on.length ? selectedStep.depends_on.map((id, index) => {
                const dependency = route.steps.find(step => step.id === id);
                return <span key={id}>{index > 0 && ", "}{dependency ? stepName(dependency) : id}</span>;
              }) : t("None")}</dd></div></dl>
              {selectedStep.official === "official_requirement" && selectedPrep?.source_text && <SourceText text={selectedPrep.source_text} />}
              {competitionLink(selectedStep)}
              {/* A material such as a personal statement is recorded in the Journal's Materials tab, not as Passport evidence. */}
              {recordTarget(selectedStep.evidence_needed) === "journal_materials"
                ? <a className="rpg-button rpg-button--primary" href="/journal?tab=materials">{t("map.step.openJournalMaterials")}</a>
                : <a className="rpg-button rpg-button--primary" href={passportEvidence}>{t("Open Skill Passport")}</a>}
            </QuestCard>}
            </div>
            <section className="rpg-stack">
              <h2>{t("Side Quests:")} {ui(route.title)}</h2>
              {route.steps.length === 0 && <p>{t("No preparation steps listed.")}</p>}
              {(() => {
                const steps = route.steps.map((step) => {
                  const prep = opportunity.preparation.find((item) => item.id === step.prep_item_id);
                  return {
                    step,
                    prep,
                    fields: stepFields(step, prep),
                    dependencyTitles: step.depends_on.map((id) => (() => { const dependency = route.steps.find((item) => item.id === id); return dependency ? stepTitle(dependency) : id; })()),
                    // The same titles for display: catalog titles are marked lang="en".
                    dependencyNames: step.depends_on.map((id) => (() => { const dependency = route.steps.find((item) => item.id === id); return dependency ? stepName(dependency) : id; })()),
                    dependencies: step.depends_on.map((id) => (() => { const dependency = route.steps.find((item) => item.id === id); return dependency ? stepTitle(dependency) : id; })()).join(", ") || "None",
                  };
                });
                // Week numbers and the heading's count come from one pure function (./weekly-timeline), so they agree.
                const weekly = profile?.hours_per_week_available ? weeklyTimeline(route.steps, profile.hours_per_week_available) : { weeks: 0, entries: [] };
                const timeline = { weeks: weekly.weeks, entries: weekly.entries.map(({ id, start, end }) => ({
                  id, step: route.steps.find((step) => step.id === id)!, label: start === end ? t("Week {start}", { start }) : t("Weeks {start}–{end}", { start, end }),
                })) };
                const fields = (item: typeof steps[number]) => [
                  ...item.fields,
                  ["Dependency", item.dependencies],
                ];
                return <>
                  {classic ? <table className="rpg-classic-table map-step-table">
                    <caption>{t("Preparation checklist")}</caption>
                    <thead><tr><th scope="col">{t("Step")}</th>{["Why this step", "Time and cost", "Evidence you can record", "Official requirement?", "Dependency"].map((label) => <th key={label} scope="col">{ui(label)}</th>)}</tr></thead>
                    <tbody>{steps.map((item) => <tr key={item.step.id} id={`route-step-${item.step.id}`} tabIndex={-1}>
                      <th scope="row">{stepName(item.step)}{competitionLink(item.step)}{item.step.skipped && <div className="rpg-small" style={{ fontWeight: "normal" }}>{t("Skipped, excluded from totals.")}{item.step.skip_reason && <> <DetailDialog label={t("Read why")} subject={t("Skipped: {title}", { title: stepTitle(item.step) })} title={t("Skipped: {title}", { title: stepTitle(item.step) })}><p><EngineText text={item.step.skip_reason ?? ""} /></p></DetailDialog></>}</div>}</th>
                      {fields(item).map(([label, value]) => {
                        // Short labels in the cells; the longer text opens in a centered card.
                        if (label === "Why this step") return <td data-label={ui(label)} key={label}>
                          {value === "Not recorded" ? t("Not recorded") : (() => {
                            // A tag for the kind of reason (from the engine's fixed sentences); the tag opens the full text.
                            const kind = relationKind(item.step.relation);
                            return <DetailDialog label={ui(relationKindLabels[kind])} subject={stepTitle(item.step)} title={t("Why this step: {title}", { title: stepTitle(item.step) })} triggerClassName={`rpg-tag rpg-tag--button ${relationKindTone[kind]}`}><p><EngineText text={value} /></p></DetailDialog>;
                          })()}
                        </td>;
                        if (label === "Dependency" && item.dependencyTitles.length > 1) return <td data-label={ui(label)} key={label}>
                          <span style={{ display: "block" }}>{t(pluralKey(locale, "map.steps.after", item.dependencyTitles.length), { count: item.dependencyTitles.length })}</span>
                          <DetailDialog label={t("See which")} subject={stepTitle(item.step)} title={t("Before: {title}", { title: stepTitle(item.step) })}>
                            <p>{t("Do these steps first:")}</p>
                            <ul className="rpg-list">{item.dependencyTitles.map((title, index) => <li key={title}>{item.dependencyNames[index]}</li>)}</ul>
                          </DetailDialog>
                        </td>;
                        if (label !== "Official requirement?") return <td data-label={ui(label)} key={label}>{label === "Evidence you can record" || value === "None" ? ui(value) : value}{label === "Evidence you can record" && materialNote(item.step)}</td>;
                        const official = splitOfficial(value);
                        return <td data-label={ui(label)} key={label}>
                          <span style={{ display: "block" }}>{ui(official.label)}</span>
                          {official.detail && <DetailDialog label={t("View source")} subject={stepTitle(item.step)} title={t("Organizer source: {title}", { title: stepTitle(item.step) })}><SourceText text={item.prep?.source_text} /></DetailDialog>}
                        </td>;
                      })}
                    </tr>)}</tbody>
                  </table> : <ol className="rpg-stack rpg-steps rpg-trail">{steps.map((item) => <li key={item.step.id}>
                    <QuestCard id={`route-step-${item.step.id}`} className={item.step.skipped ? "rpg-card--skipped" : ""}>
                      <h3>{stepName(item.step)}</h3>
                      {competitionLink(item.step)}
                      {item.step.skipped && <p><StatusTag tone="success">{t("Skipped, excluded from totals")}</StatusTag> <EngineText text={item.step.skip_reason ?? ""} /></p>}
                      <details className="rpg-step-details"><summary>{t("Step details")}<span className="sr-only">: {stepName(item.step)}</span></summary>
                        {(() => {
                          // Tags first (what kind of step), then one sentence, then three boxed facts side by side;
                          // the organizer's words sit in their own box on the right when there are any.
                          const value = (label: string) => item.fields.find(([name]) => name === label)?.[1] ?? "Not recorded";
                          const kind = relationKind(item.step.relation);
                          const why = value("Why this step");
                          const hasSource = item.step.official === "official_requirement" && Boolean(item.prep?.source_text);
                          return <div className={hasSource ? "rpg-step-panel rpg-step-panel--with-source" : "rpg-step-panel"}>
                            <div className="rpg-stack">
                              <p className="rpg-row rpg-step-panel__tags">
                                {why !== "Not recorded" && <span className={`rpg-tag ${relationKindTone[kind]}`}>{ui(relationKindLabels[kind])}</span>}
                                <span className="rpg-tag">{ui(splitOfficial(value("Official requirement?")).label)}</span>
                              </p>
                              {why !== "Not recorded" && <p className="rpg-step-panel__why"><EngineText text={why} /></p>}
                              <dl className="rpg-step-panel__facts">
                                <div><dt>{t("Time and cost")}</dt><dd>{value("Time and cost")}</dd></div>
                                <div><dt>{t("Evidence you can record")}</dt><dd>{ui(value("Evidence you can record"))}{materialNote(item.step)}</dd></div>
                                <div><dt>{t("Depends on")}</dt><dd>{item.dependencyTitles.length === 0 ? t("None")
                                  : item.dependencyTitles.length === 1 ? item.dependencyNames[0]
                                  : <>{t("{count} earlier steps", { count: item.dependencyTitles.length })}<ul className="rpg-step-panel__deps">{item.dependencyTitles.map((title, index) => <li key={title}>{item.dependencyNames[index]}</li>)}</ul></>}</dd></div>
                              </dl>
                            </div>
                            {hasSource && <div className="rpg-step-panel__source"><SourceText text={item.prep?.source_text} /></div>}
                          </div>;
                        })()}
                      </details>
                    </QuestCard>
                  </li>)}</ol>}
                  {/* Folded: the steps above are the plan; the weeks are a second view of the same steps. */}
                  {!profile?.hours_per_week_available ? <><h3>{t("Weekly timeline")}</h3><p>{t("Add available weekly hours in the Skill Passport to see a timeline.")}</p></> : timeline.entries.length ? (
                    <details>
                      <summary>{t(pluralKey(locale, "map.timeline.title", timeline.weeks), { count: timeline.weeks })}</summary>
                      <ol className="rpg-list">{timeline.entries.map((entry) => <li key={entry.id}><strong>{entry.label}</strong> · {stepName(entry.step)}</li>)}</ol>
                    </details>
                  ) : <><h3>{t("Weekly timeline")}</h3><p>{t("No steps remaining to schedule.")}</p></>}
                </>;
              })()}
            </section>
              </>,
            }))}
          />}
          {plan.routes.length > 1 && <details className="rpg-card print:hidden">
            <summary>{t("map.compareRoutes")}</summary>
            <ul className="rpg-list">{plan.routes.map(item => <li key={item.id}>
              <strong>{ui(item.title)}</strong> · {item.total_hours} {t("h")} · {money.format(item.total_cost_usd)} · {t(item.feasible_by_deadline === null ? "Deadline feasibility unknown" : item.feasible_by_deadline ? "Fits deadline" : "Exceeds deadline")}
            </li>)}</ul>
          </details>}
          {/* Print only: the tabs show one route, so the other routes' details are printed here (no ids, nothing interactive). */}
          {route && plan.routes.length > 1 && <div className="hidden print:block rpg-stack" data-print-routes="">
            {plan.routes.filter((item) => item.id !== route.id).map((item) => <section key={item.id} className="rpg-stack">
              <h2>{ui(item.title)}</h2>
              <p>{item.total_hours} {t("h")} · {money.format(item.total_cost_usd)} · {t(item.feasible_by_deadline === null ? "Deadline feasibility unknown" : item.feasible_by_deadline ? "Fits deadline" : "Exceeds deadline")} · {t("Estimated weeks:")} {item.estimated_weeks ?? t("Unknown")}</p>
              <p><EngineText text={item.rationale} /></p>
              {item.type === "competition" && <p>{t("Not an official requirement of this opportunity.")}</p>}
              <h3>{t("Side Quests:")} {ui(item.title)}</h3>
              {item.steps.length === 0 ? <p>{t("No preparation steps listed.")}</p> : <ol className="rpg-list">{item.steps.map((step) => {
                const prep = opportunity.preparation.find((entry) => entry.id === step.prep_item_id);
                const fields = stepFields(step, prep);
                const value = (label: string) => fields.find(([name]) => name === label)?.[1];
                return <li key={step.id}>
                  <strong>{stepName(step)}</strong> · {value("Time and cost")} · {ui(splitOfficial(value("Official requirement?") ?? "Not recorded").label)}
                  {step.skipped && <> · {t("Skipped, excluded from totals")}</>}
                </li>;
              })}</ol>}
            </section>)}
          </div>}
        </section>
      )}
      {alternatives.length > 0 && <QuestCard>
        {/* Collapsed while routes are shown; open when this opportunity is out of reach, since then it is the next step. */}
        <details className="rpg-map-alternatives" open={plan?.status === "blocked" ? true : undefined}>
        <summary>{t("Other opportunities and future rounds ({count})", { count: alternatives.length })}</summary>
        <p className="rpg-muted">{plan?.status === "blocked"
          ? t("These are alternatives; they do not change this opportunity's requirements.")
          : t("These are alternatives, not prerequisites.")}</p>
        <ul className="rpg-list">{alternatives.map((alternative, index) => {
          const href = alternativeQuestHref(alternative.kind, alternative.opportunity_id, opportunity.id, catalog);
          return <li key={index}>
          {href ? <Link href={href} lang="en">{alternative.title}</Link> : <strong lang="en">{alternative.title}</strong>}
          {alternative.kind === "next_cycle" ? ` · ${t("Future round")}` : alternative.kind !== "same_field" && ` · ${ui(alternativeKindLabel(alternative.kind))}`}
          <p><EngineText text={alternative.reason} /></p>
        </li>; })}</ul>
        </details>
      </QuestCard>}
      {plan && profile && snapshots.length > 0 && (
        <RecommendationReplay snapshots={snapshots} isSample={profile.is_sample} onClear={clearReplay} />
      )}
    </div>
  );
}

/**
 * A route-level warning. The long "Eligibility not confirmed yet: "A", "B", … Confirm …" sentence is shortened to its
 * first requirement and a count; the full sentence is behind an info button. Other warnings are shown as they are.
 */
function PlanWarning({ warning }: { warning: string }) {
  const { t } = useTranslation();
  // Unrecognised sentences stay English and are marked lang="en" (EngineText).
  const full = <EngineText text={warning} />;
  if (!warning.startsWith("Eligibility not confirmed yet: ")) return full;
  const labels = [...warning.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  if (labels.length === 0) return full;
  return <>
    {t("map.warning.eligUnknown")} <span lang="en">{labels[0]}</span>
    {labels.length > 1 && <> {t("quests.reachSection.andMore", { count: labels.length - 1 })}</>}
    <InfoTip label={t("map.warning.eligUnknownTip")}>{full}</InfoTip>
  </>;
}

"use client";
import { SourceText } from "@/components/rpg/SourceText";
import Link from "next/link";
import { checkEligibility } from "../../../lib/eligibility";
import { analyzeReachability } from "../../../lib/reachability";
import { planRoutes } from "../../../lib/path";
import { analyzeGaps } from "../../../lib/gap";
import { sampleOrigin } from "../../../lib/sample-origin";
import { explainMatch, findAlternatives } from "../../../lib/match";
import { GAP_CATEGORIES, type BarrierType, type GapCategory, type GapItem, type Opportunity, type ResourceGrant, type StudentProfile } from "../../../lib/types";
import type { MessageKey } from "../../../messages/catalog";
import { localRecordText, type Translate } from "../quest-labels";
import { barrierKeys } from "../saved-comparison";
import { Data, DataBlock, EngineText, useQuestT } from "../quest-i18n";
import { useTranslation } from "@/components/rpg/translation";
import type { QuestContext } from "../use-quest-context";
import { JournalButton } from "./journal-button";
import { MatchExplanationSection } from "./match-and-gaps";
import { buildOrganizerQuestions } from "../organizer-questions";
import { OrganizerQuestions } from "../organizer-questions-panel";
import { VerificationAge } from "../verification-age-badge";
import { QuestTabs } from "./quest-tabs";
import { InfoTip } from "@/components/rpg/InfoTip";
import type { ReachabilityResult } from "../../../lib/types";
const categoryKeys: Record<GapCategory, MessageKey> = { knowledge_or_experience: "quests.gap.knowledge_or_experience", materials: "quests.gap.materials", time_and_cost: "quests.gap.time_and_cost", unchangeable_eligibility: "quests.gap.unchangeable_eligibility", unknown_info: "quests.gap.unknown_info" };
const eligibilityKeys = { eligible: "quests.elig.eligible", not_eligible: "quests.elig.not_eligible", unknown: "quests.elig.unknown" } as const satisfies Record<string, MessageKey>;
const itemKeys = { satisfied: "quests.item.satisfied", not_satisfied: "quests.item.not_satisfied", unknown: "quests.unknown" } as const satisfies Record<string, MessageKey>;
const tones = { satisfied: "rpg-tag rpg-tag--success", not_satisfied: "rpg-tag rpg-tag--danger", unknown: "rpg-tag rpg-tag--warning" };
const eligibilityTones = { eligible: "rpg-tag rpg-tag--success", not_eligible: "rpg-tag rpg-tag--danger", unknown: "rpg-tag rpg-tag--warning" };
const barrierText = (type: string, t: Translate) => Object.hasOwn(barrierKeys, type) ? t(barrierKeys[type as BarrierType]) : type;
const grantKeys: Record<string, MessageKey> = { device: "quests.grant.device", transport_subsidy: "quests.grant.transport_subsidy", fee_waiver: "quests.grant.fee_waiver", time_support: "quests.grant.time_support", alternative_access: "quests.grant.alternative_access" };
/** Labels for alternative kinds beyond same_field / next_cycle (existing shared translations); unknown kinds get a generic label. */
const alternativeKindLabel = (kind: string) => kind === "stepping_stone" ? "Evidence-building step — not a prerequisite" : kind === "remote_option" ? "Online option" : "Other option";

/** Grants that apply to this student on one opportunity (same rule as grantsFor in lib/store). */
function grantsForOpportunity(grants: ResourceGrant[], studentId: string, oppId: string) {
    return grants.filter(g => g.student_id === studentId && (g.opportunity_id === null || g.opportunity_id === oppId));
}

/** Practical reachability of an alternative, using only the grants that apply to that candidate. */
function candidateReach(profile: StudentProfile, opp: Opportunity | undefined, studentGrants: ResourceGrant[], today: string, t: Translate) {
    if (!opp) return { tone: "rpg-tag rpg-tag--warning", label: t("quests.other.reachUnknown"), reachable: null as boolean | null };
    let reachable: boolean | null = null;
    try { reachable = analyzeReachability(profile, opp, grantsForOpportunity(studentGrants, profile.id, opp.id), { today }).reachable; } catch { reachable = null; }
    if (reachable === true) return { tone: "rpg-tag rpg-tag--success", label: t("quests.other.reachable"), reachable };
    if (reachable === false) return { tone: "rpg-tag rpg-tag--danger", label: t("quests.other.openBarriers"), reachable };
    return { tone: "rpg-tag rpg-tag--warning", label: t("quests.other.reachUnknown"), reachable };
}

/** Estimate and basis notes for one gap item (ported from the main-branch gap section). */
/**
 * The reachability headline, kept short: unresolved barriers are listed right below, so the headline only counts them;
 * when reachability is unknown, the first requirement to confirm is shown and the full sentence is behind an info button.
 */
function ReachSummary({ reach }: { reach: ReachabilityResult }) {
    const { t } = useQuestT();
    const unresolved = reach.barriers.filter(b => !b.resolved);
    const blocking = reach.eligibility.items.some(i => i.hard && i.status === "not_satisfied");
    if (reach.reachable === false && !blocking && unresolved.length > 0)
        return <>{t(unresolved.length === 1 ? "quests.reachSection.barriersShort.one" : "quests.reachSection.barriersShort.other", { count: unresolved.length })}</>;
    const unknownHard = reach.eligibility.items.filter(i => i.hard && i.status === "unknown");
    if (reach.reachable === null && unknownHard.length > 0) return <>
        {t("quests.reachSection.unknownHead")} {t("quests.reachSection.firstToConfirm")} <Data>{unknownHard[0].label}</Data>
        {unknownHard.length > 1 && <> {t("quests.reachSection.andMore", { count: unknownHard.length - 1 })}</>}
        <InfoTip label={t("quests.reachSection.tip")}><EngineText text={reach.summary} /></InfoTip>
    </>;
    return <EngineText text={reach.summary} />;
}

function GapNotes({ item }: { item: GapItem }) {
    const { t } = useQuestT();
    const estimates = [typeof item.estimated_hours === "number" ? `${item.estimated_hours} h` : null, typeof item.estimated_cost_usd === "number" ? `$${item.estimated_cost_usd}` : null].filter(Boolean);
    const basis = item.basis;
    return <>
 {basis.kind === "prep_item" && basis.source_text && <details><summary>{t("quests.prep.basis")}</summary><DataBlock><SourceText text={basis.source_text} /></DataBlock></details>}
 {basis.kind === "barrier" && <p className="rpg-muted">{t("quests.gaps.basedOnBarrier", { barrier: barrierText(basis.barrier_type, t) })}</p>}
 {estimates.length > 0 && <p className="rpg-muted">{t("quests.gaps.estimated", { values: estimates.join(t("quests.gaps.and")) })}</p>}
 </>;
}

export function QuestAssessment({ opportunity, context, embedded = false }: {
    opportunity: Opportunity;
    context: QuestContext;
    embedded?: boolean;
}) {
    const { t, locale, dataLang } = useQuestT();
    const { label } = useTranslation();
    const profile = context.profile;
    const options = { today: context.today };
    // Grants for this student on this opportunity: every engine on this page uses this same list.
    const grants = profile ? grantsForOpportunity(context.grants, profile.id, opportunity.id) : [];
    // Every grant recorded for this student; alternatives use each candidate's own subset.
    const studentGrants = profile ? context.grants.filter(g => g.student_id === profile.id) : [];
    const eligibility = profile ? checkEligibility(profile, opportunity, options) : null;
    const reach = profile ? analyzeReachability(profile, opportunity, grants, options) : null;
    const analysis = profile ? analyzeGaps(profile, opportunity, grants, options) : null;
    const match = profile ? explainMatch(profile, opportunity, { today: context.today, grants }) : null;
    const blocked = eligibility?.overall === "not_eligible" || reach?.reachable === false || !!(context.today && opportunity.deadline && opportunity.deadline < context.today);
    // findAlternatives only applies grants through analyzeReachability, which keeps the ones matching each
    // opportunity, so passing all of the student's grants lets every candidate use its own grants while this
    // opportunity still sees exactly `grants`.
    const alternatives = profile ? findAlternatives(profile, opportunity, context.catalog, { ...options, grants: studentGrants }) : [];
    // When the catalog has no alternative, fall back to the route planner's "next cycle / same field" hints.
    const plan = profile && eligibility?.overall === "not_eligible" && !alternatives.length ? planRoutes(profile, opportunity, options) : null;
    const planHints = plan?.status === "blocked" ? plan.alternatives : [];
    // User-posted opportunities (local Quest Creator samples or /organizer bridge copies) are not official
    // information, and the Adventure Map only opens verified catalog opportunities.
    const posted = opportunity.source_tier === "user_posted";
    const organizerDemo = sampleOrigin(opportunity) === "organizer_demo";
    const questionDraft = buildOrganizerQuestions(opportunity, eligibility, reach?.missing_info ?? [], profile ?? null);
    return <>
 <VerificationAge opportunity={opportunity} today={context.today} />
 {(profile?.is_sample || grants.some(g => g.is_sample)) && <p className="rpg-row">{profile?.is_sample && <span className="rpg-tag rpg-tag--warning">{t("quests.sampleStudent")}</span>}{grants.some(g => g.is_sample) && <span className="rpg-tag rpg-tag--warning">{t("quests.simulatedSupport")}</span>}</p>}
 {context.loaded && !profile && <p><Link href="/passport">{t("quests.assess.loadProfile")}</Link>{t("quests.assess.loadProfileAfter")}</p>}
 <section className="rpg-card quest-planning" aria-labelledby="quest-planning-heading">
 <div className="quest-planning__copy"><h2 id="quest-planning-heading">{t("quests.actions.title")}</h2><p className="rpg-small rpg-muted">{t("quests.actions.hint")}</p></div>
 <div className="rpg-row quest-actions">
 {eligibility?.overall !== "not_eligible" && (posted
     ? <p className="rpg-muted">{t("quests.assess.routesVerifiedOnly")}</p>
     : <Link className="rpg-button rpg-button--secondary" href={`/map?opp=${encodeURIComponent(opportunity.id)}`}>{t("quests.assess.viewRoutes")}</Link>)}
 {context.loaded && <JournalButton opportunity={opportunity} profile={profile} today={context.today || null} />}
 </div>
 </section>
 <h2 className="quest-assessment-title">{t("quests.assessment.title")}</h2>
 <QuestTabs syncUrl={!embedded} tabs={[
  { id: "eligibility", label: t("quests.tabs.eligibility"), badge: eligibility ? t(eligibilityKeys[eligibility.overall]) : undefined, content: <>
 <div className="quest-overview">
 <section className="rpg-card" style={{ minWidth: 0 }}><h2>{organizerDemo ? t("quests.elig.organizerDemoTitle") : posted ? t("quests.elig.posterTitle") : opportunity.is_sample ? t("quests.elig.catalogSampleTitle") : t("quests.elig.officialTitle")}</h2>{!posted && opportunity.is_sample && <p className="rpg-muted">{t("quests.elig.catalogSampleNote")}</p>}{posted && <p className="rpg-muted">{organizerDemo ? t("quests.elig.organizerDemoNote") : t("quests.elig.posterNote")}</p>}<p>{!opportunity.requirements.length ? (posted ? t("quests.elig.noneRecorded") : t("quests.compare.noOfficialRequirements")) : eligibility ? t(eligibilityKeys[eligibility.overall]) : t("quests.elig.noProfile")}</p>
 {!opportunity.requirements.length && <p>{posted ? t("quests.elig.noneEntered") : t("quests.elig.noneOfficialEntered")} {t("quests.elig.confirm")}</p>}
 <ul className="rpg-list">{opportunity.requirements.map(rule => { const item = eligibility?.items.find(i => i.requirement_id === rule.id); return <li key={rule.id}><details><summary><strong lang={dataLang}>{rule.label}</strong> <span className="rpg-tag">{rule.hard ? t("quests.elig.required") : posted ? t("quests.elig.preference") : t("quests.elig.officialPreference")}</span> <span className={tones[item?.status ?? "unknown"]}>{t(itemKeys[item?.status ?? "unknown"])}</span></summary><DataBlock><SourceText text={rule.source_text} quotePlain /></DataBlock>{item && <p><EngineText text={item.explanation} /></p>}{(!item || item.status === "unknown") && <p>{item?.confirm_with_official ? <EngineText text={item.confirm_with_official} /> : t("quests.elig.confirm")}</p>}</details></li>; })}</ul></section>
 <details className="rpg-card quest-overview__wide"><summary><h2 className="quest-summary-heading">{t("quests.prep.title")}</h2></summary><p>{t("quests.prep.note")}</p>
 <ul className="quest-prep-grid">{opportunity.preparation.map(item => <li key={item.id}><strong lang={dataLang}>{item.title}</strong><p>{item.required_for_application ? t("quests.prep.required") : t("quests.prep.suggested")}{reach && !reach.readiness_gaps.some(g => g.prep_item_id === item.id) ? t("quests.prep.covered") : ""}</p><p>{t("quests.prep.estimate", { hours: item.estimated_hours, cost: item.estimated_cost_usd })}</p>{item.source_text && <details><summary>{t("quests.prep.basis")}</summary><DataBlock><SourceText text={item.source_text} /></DataBlock></details>}</li>)}</ul>{!opportunity.preparation.length && <p>{t("quests.prep.none")}</p>}</details>
 <section className="rpg-card" style={{ minWidth: 0 }}><h2>{t("quests.reachSection.title")}</h2><p>{reach ? <ReachSummary reach={reach} /> : t("quests.reachSection.noProfile")}</p>
 {reach?.barriers.map((barrier, index) => <div key={`${barrier.type}-${index}`}><h3>{barrierText(barrier.type, t)}</h3><p>{barrier.resolved ? t("quests.reachSection.supportApplied") : t("quests.reachSection.openBarrier")}</p><p><EngineText text={barrier.description} /></p>{!!barrier.pending_grant_ids?.length && !barrier.resolved && <p>{t("quests.reachSection.pending")}</p>}</div>)}
 <p className="rpg-muted">{t("quests.reachSection.noGuarantee")}</p></section></div>
 </> },
  { id: "fit", label: t("quests.tabs.fit"), badge: analysis ? t(analysis.items.length === 1 ? "quests.tabs.gaps.one" : "quests.tabs.gaps.other", { count: analysis.items.length }) : undefined, content: <>
 {match && <MatchExplanationSection match={match} />}
 <section className="rpg-stack"><h2>{t("quests.gaps.title")}</h2>{!analysis && <p>{t("quests.gaps.noProfile")}</p>}{analysis && <p><EngineText text={analysis.summary} /></p>}
 <div className="quest-gap-grid">{GAP_CATEGORIES.map(category => <section key={category} className="rpg-card"><h3>{t(categoryKeys[category])}{analysis && <> <span className="rpg-tag">{t(analysis.counts[category] === 1 ? "quests.gaps.items.one" : "quests.gaps.items.other", { count: analysis.counts[category] })}</span></>}</h3>{analysis && !analysis.counts[category] && <p>{t("quests.gaps.none")}</p>}<ul className="rpg-list">{analysis?.items.filter(item => item.category === category).map(item => <li key={item.id}><strong><EngineText text={item.title} /></strong><p><EngineText text={item.detail} /></p>{item.basis.kind === "requirement" && <DataBlock><SourceText text={item.basis.source_text} quotePlain /></DataBlock>}<GapNotes item={item} />{category === "unchangeable_eligibility" ? <p>{t("quests.gaps.noWorkaround")}</p> : item.improvable && item.action && <p>{locale === "en" ? t("quests.gaps.whatYouCanDo", { action: item.action }) : <>{t("quests.gaps.whatYouCanDo", { action: "" })}<EngineText text={item.action} /></>}</p>}{item.basis.kind === "missing_field" && item.basis.field.startsWith("profile.") && <Link href="/passport">{t("quests.gaps.updatePassport")}</Link>}</li>)}</ul></section>)}</div></section>
 <section className="rpg-card"><h2>{t("quests.support.title")}</h2><p>{t("quests.support.note")}</p>{!grants.some(g => g.status === "approved") && <p>{t("quests.support.none")}</p>}
 <ul className="rpg-list">{grants.filter(g => g.status === "approved").map(grant => { const resolved = reach?.barriers.filter(b => b.resolved && b.resolved_by_grant_ids?.includes(grant.id)) ?? []; return <li key={grant.id}><strong><Data>{grant.provider}</Data>: {Object.hasOwn(grantKeys, grant.type) ? t(grantKeys[grant.type]) : grant.type.replaceAll("_", " ")}</strong>{grant.is_sample && <span className="rpg-tag rpg-tag--warning">{t("quests.support.simulated")}</span>}<p>{resolved.length ? t("quests.support.resolves", { barriers: resolved.map(b => barrierText(b.type, t)).join(", ") }) : t("quests.support.noneResolved")}</p>{grant.note && <p lang={dataLang}>{grant.note}</p>}</li>; })}</ul></section>
 </> },
  { id: "ask", label: t("quests.tabs.ask"), badge: questionDraft.questions.length ? `${questionDraft.questions.length}` : undefined, content: <>
 {questionDraft.questions.length || questionDraft.profileUpdates.length
   ? <OrganizerQuestions key={`${opportunity.id}-${questionDraft.message}`} opportunity={opportunity} draft={questionDraft} />
   : <section className="rpg-card"><h2>{t("quests.ask.title")}</h2>{profile ? <p>{t("quests.ask.nothing")}</p> : <p><Link href="/passport">{t("quests.assess.loadProfile")}</Link>{t("quests.ask.loadProfileAfter")}</p>}</section>}
 </> },
  ...((blocked || alternatives.length > 0) ? [{ id: "other", label: t("quests.tabs.other"), badge: alternatives.length ? `${alternatives.length}` : undefined, content: <>
 <section className="rpg-card"><h2>{t("quests.other.title")}</h2><p>{t("quests.other.note")}</p>{!alternatives.length && !planHints.length && <p>{t("quests.other.none")}</p>}{!alternatives.length && planHints.length > 0 && <ul className="rpg-list">{planHints.map((hint, index) => <li key={index}><EngineText text={hint.text} /></li>)}</ul>}<ul className="rpg-list">{alternatives.map((a, index) => {
     const candidate = context.catalog.find(o => o.id === a.opportunity_id);
     const userPosted = candidate?.source_tier === "user_posted";
     const candidateEligibility = !candidate?.requirements.length ? "unknown" : a.eligibility_overall ?? "unknown";
     const candidateReachTag = a.kind === "same_field" && profile ? candidateReach(profile, candidate, studentGrants, context.today, t) : null;
     return <li key={`${a.kind}-${a.opportunity_id}-${index}`}>{candidate && candidate.id !== opportunity.id && !userPosted ? <Link href={`/quests/${encodeURIComponent(candidate.id)}`}>{a.kind === "next_cycle" ? <>{t("quests.other.futureCycle", { title: "" })}<Data>{a.title}</Data></> : <Data>{a.title}</Data>}</Link> : <strong lang={dataLang}>{a.title}</strong>}
 {a.kind !== "same_field" && a.kind !== "next_cycle" && <p className="rpg-row"><span className="rpg-tag">{label(alternativeKindLabel(a.kind))}</span></p>}
 {a.kind === "same_field" && <p className="rpg-row"><span className={eligibilityTones[candidateEligibility]}>{candidate && !candidate.requirements.length ? (userPosted ? t("quests.elig.noneRecorded") : t("quests.compare.noOfficialRequirements")) : t(eligibilityKeys[candidateEligibility])}</span>{candidateReachTag && <span className={candidateReachTag.tone}>{candidateReachTag.label}</span>}{userPosted && candidate && <span className="rpg-tag rpg-tag--warning">{localRecordText(candidate, t)}</span>}</p>}
 <p><EngineText text={a.reason} /></p>{a.kind === "next_cycle" && <p>{t("quests.other.nextUnconfirmed")}</p>}
 {a.kind === "same_field" && a.eligibility_overall !== "eligible" && <p className="rpg-muted">{t("quests.other.someUnconfirmed")}</p>}
 {candidateReachTag?.reachable === true && <p className="rpg-muted">{t("quests.other.reachableNote")}</p>}</li>;
 })}</ul></section>
 </> }] : []),
 ]} />
 </>;
}

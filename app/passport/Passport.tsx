"use client";

import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { Tabs } from "@/components/rpg/Tabs";
import { DetailDialog } from "@/components/rpg/DetailDialog";
import { useTranslation } from "@/components/rpg/translation";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { QuestCard, RpgButton, StatusTag } from "@/components/rpg";
import { renderedView, useViewPreference } from "@/components/rpg/view-preference";
import {
  addEvidence, loadJournal, loadProfile, loadSavedOpportunityIds, loadUserPostedOpportunities, removeEvidence, saveProfile,
} from "@/lib/store";
import type { EvidenceItem, StudentProfile } from "@/lib/types";
import { catalog as opportunities, isHttpUrl, kinds, localToday, parseSkills, toStudentStatus, type LinkContext } from "./evidence-shared";
import { ProfileEditor } from "./ProfileEditor";
import { SavedEvidence } from "./SavedEvidence";
import { SampleProfiles } from "./SampleProfiles";
import { StatusHelp } from "./StatusHelp";
import { evidenceTitle, fieldLabel, joinLabels, profileDisplayName, regionLabel, skillLabel, skillWithLevel } from "@/components/rpg/profile-labels";

/** Browser-only: call from effects and event handlers. */
function readLinkContext(profile: StudentProfile | null): LinkContext {
  return {
    userPosted: loadUserPostedOpportunities(),
    journalIds: profile ? loadJournal(profile.id).map((entry) => entry.opportunity_id) : [],
    savedIds: loadSavedOpportunityIds(),
    today: localToday(),
  };
}

const formInvalidMessage = "Enter a title, select a type, and use an HTTP or HTTPS link.";
const saveFailedMessage = "Could not save evidence in this browser.";
const avatarPixels = ["00222200", "02222220", "02211320", "02111120", "02141420", "00211100", "00555500", "05555550"].join("");
const avatarColors = ["transparent", "#d7a582", "#403645", "#81543f", "#191323", "#59baf5"];

export function Passport({ opportunityId }: { opportunityId?: string }) {
  const { t, label: uiLabel, locale } = useTranslation();
  // Read before the profile effect below, so the view is known by the time the evidence appears.
  const [view, , viewReady] = useViewPreference();
  const [profile, setProfile] = useState<StudentProfile | null>();
  const [activeTab, setActiveTab] = useState("profile");
  const [message, setMessage] = useState("");
  // One status line per message: form problems are shown in the open Add evidence dialog, everything else (saved,
  // deleted) on the page, after the dialog has closed.
  const formProblem = message === formInvalidMessage || message === saveFailedMessage;
  const [skillsInput, setSkillsInput] = useState("");
  const [selectedSkill, setSelectedSkill] = useState("");
  const [linkContext, setLinkContext] = useState<LinkContext>();
  const opportunity = opportunities.find((item) => item.id === opportunityId);
  const skillOptions = [...new Set([
    ...(profile?.skills?.map((skill) => skill.name) ?? []),
    ...opportunities.flatMap((item) => item.preparation.flatMap((prep) => prep.skill ? [prep.skill] : [])),
  ])].sort();

  // Re-read localStorage after every write so the page shows what is stored.
  const refresh = useCallback(() => {
    const current = loadProfile();
    setProfile(current);
    setLinkContext(readLinkContext(current));
  }, []);

  // After a sample is loaded, focus moves to the profile it loaded (counter: each load moves focus once).
  const profileHeadingRef = useRef<HTMLHeadingElement>(null);
  const [profileLoads, setProfileLoads] = useState(0);
  useEffect(() => {
    if (profileLoads > 0) profileHeadingRef.current?.focus();
  }, [profileLoads]);

  function changeProfile(next: StudentProfile | null) {
    setProfile(next);
    setLinkContext(readLinkContext(next));
    if (next) setProfileLoads((count) => count + 1);
  }

  function deleteEvidence(item: EvidenceItem) {
    const linkCount = item.prep_item_ids?.length ?? 0;
    const linkNote = linkCount ? t(" Its links to preparation steps will be removed too.") : "";
    if (!window.confirm(t('Delete evidence "{title}"?{note}', { title: evidenceTitle(item, t), note: linkNote }))) return;
    const updated = removeEvidence(item.id);
    if (updated) refresh();
    setMessage(updated ? "Evidence deleted." : "Could not delete the evidence.");
  }

  useEffect(() => {
    const initialRead = window.setTimeout(refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(initialRead);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [refresh]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get("title") ?? "").trim();
    const url = String(data.get("url") ?? "").trim();
    const kind = kinds.find((value) => value === data.get("kind"));
    if (!title || !kind || (url && !isHttpUrl(url))) {
      setMessage(formInvalidMessage);
      return;
    }
    const item: EvidenceItem = {
      id: crypto.randomUUID(), title, kind, skills: parseSkills(String(data.get("skills") ?? "")),
      status: toStudentStatus(data.get("status")),
      prep_item_ids: opportunity?.preparation.filter((prep) => data.getAll("prep").includes(prep.id)).map((prep) => `${opportunity.id}:${prep.id}`),
      url: url || null, description: String(data.get("description") ?? "").trim() || null,
      added_on: new Date().toISOString().slice(0, 10),
    };
    const current = loadProfile();
    const fresh: StudentProfile = {
      id: crypto.randomUUID(), display_name: "My profile", is_sample: false, evidence: [item],
    };
    const next = current ? addEvidence(item) : saveProfile(fresh) ? fresh : null;
    if (!next) {
      setMessage(saveFailedMessage);
      return;
    }
    refresh();
    setMessage("Evidence saved.");
    form.reset();
    form.closest("dialog")?.close();
    setSkillsInput("");
    setSelectedSkill("");
  }

  return (
    <div className="arcade-screen arcade-ground rpg-stack passport-workspace" lang={locale}>
      <ArcadeHeading icon="medal" title={t("Skill Passport")} description={t("passport.intro")}
        action={opportunityId && <a className="v2-outline-button" href={`/map?opp=${encodeURIComponent(opportunityId)}`}>{t("Return to Adventure Map")}</a>} />
      {profile && <QuestCard className="passport-summary">
        <div className="passport-identity">
          <span className="passport-avatar" aria-hidden="true">
            {profile.is_sample
              ? <span className="passport-avatar-pixels">{Array.from(avatarPixels, (pixel, index) => <span key={index} style={{ backgroundColor: avatarColors[Number(pixel)] }} />)}</span>
              : Array.from(profileDisplayName(profile.display_name, t).trim())[0] ?? "?"}
          </span>
          <div>
            <div className="rpg-row passport-name">
              <h2>{profileDisplayName(profile.display_name, t)}</h2>
              {profile.is_sample && <StatusTag className="rpg-tag--sample">{t("Sample profile")}</StatusTag>}
            </div>
            <p className="rpg-row rpg-muted passport-meta">
              {profile.grade && <span>{t("Grade")} {profile.grade}</span>}
              {profile.region && <span>{regionLabel(profile.region, t)}</span>}
            </p>
            {activeTab !== "profile" && <a href="#passport-profile-editor" className="passport-profile-link" onClick={() => {
              const editor = document.querySelector<HTMLDetailsElement>("#passport-profile-editor");
              if (editor) editor.open = true;
              window.requestAnimationFrame(() => editor?.querySelector("summary")?.focus());
            }}>{t("Edit your profile")}</a>}
          </div>
        </div>
        <dl className="passport-stats">
          <div><dt>{t("Skills")}</dt><dd>{profile.skills?.length ?? t("Unknown")}</dd></div>
          <div><dt>{t("quests.profileField.evidence")}</dt><dd>{profile.evidence.length}</dd></div>
          <div><dt>{t("journal.applications")}</dt><dd>{linkContext?.journalIds.length ?? 0}</dd></div>
        </dl>
      </QuestCard>}
      <Tabs label={t("passport.sections")} onChange={setActiveTab} tabs={[
        { id: "profile", label: t("data.profile"), content: <>
      {profile && <QuestCard className="passport-current-profile">
        <h2 ref={profileHeadingRef} tabIndex={-1}>{t("Current profile")}</h2>
        <p>{profileDisplayName(profile.display_name, t)}</p>
        <dl className="rpg-facts max-sm:grid-cols-2">
          <div><dt>{t("Grade")}</dt><dd>{profile.grade ?? t("Unknown")}</dd></div>
          <div><dt>{t("Age")}</dt><dd>{profile.age ?? t("Unknown")}</dd></div>
          <div><dt>{t("Region")}</dt><dd>{regionLabel(profile.region, t) ?? t("Unknown")}</dd></div>
          <div><dt>{t("Hours per week")}</dt><dd>{profile.hours_per_week_available ?? t("Unknown")}</dd></div>
          <div><dt>{t("Budget (USD)")}</dt><dd>{profile.budget_usd ?? t("Unknown")}</dd></div>
          <div><dt>{t("Transport")}</dt><dd>{profile.transport?.level ? uiLabel(profile.transport.level) : t("Unknown")}</dd></div>
          <div className="passport-detail-wide"><dt>{t("Devices")}</dt><dd>{profile.devices ? (profile.devices.length ? joinLabels(profile.devices.map((device) => uiLabel(device.replaceAll("_", " "))), t) : uiLabel("none reported")) : t("Unknown")}</dd></div>
          <div className="passport-detail-wide"><dt>{t("Interests")}</dt><dd>{profile.interests ? joinLabels(profile.interests.map((interest) => fieldLabel(interest, t)), t) : t("Unknown")}</dd></div>
        </dl>
      </QuestCard>}
      {profile !== undefined && <details id="passport-profile-editor" className="profile-editor-disclosure" key={profile?.id ?? "new-profile"} open={profile ? undefined : true}>
        <summary>{profile ? t("Edit your profile") : t("Create your profile")}<span className="rpg-muted rpg-small"> · {t("optional details for more useful assessments")}</span></summary>
        <ProfileEditor profile={profile} onSave={setProfile} />
      </details>}
      <SampleProfiles profile={profile} onChange={changeProfile} />
        </> },
        { id: "skills", label: t("Skills"), content: <QuestCard>
          <h2>{t("Skills")}</h2>
          {profile?.skills?.length ? <ul className="rpg-list">{profile.skills.map((skill) => {
            const count = profile.evidence.filter(item => item.skills.includes(skill.name)).length;
            return <li key={skill.name} className="passport-skill-row">
              <strong>{skillWithLevel(skill, t, uiLabel)}</strong>
              <a href="#saved-evidence">{t("passport.linkedEvidence", { count })}</a>
            </li>;
          })}</ul> : profile && profile.skills == null ? <p>{t("Unknown")}</p> : <p>{t("passport.noSkills")}</p>}
        </QuestCard> },
        { id: "evidence", label: t("quests.profileField.evidence"), badge: profile ? String(profile.evidence.length) : undefined, content: <>
      <SavedEvidence profile={profile} ctx={linkContext} view={renderedView(view, viewReady)} onChange={refresh} onDelete={deleteEvidence} action={
      <DetailDialog label={t("Add evidence")} title={t("Add evidence")} triggerClassName="v2-primary-button" printCopy={false}
        // A form problem belongs to that attempt: closing the dialog clears it, so reopening starts clean. (Functional
        // update: a successful save sets "Evidence saved." and closes the dialog in the same handler.)
        onClose={() => setMessage((current) => current === formInvalidMessage || current === saveFailedMessage ? "" : current)}>
        <form className="rpg-stack rpg-evidence-form" onSubmit={submit}>
          <label>{t("Title")} <input name="title" required /></label>
          <label>{t("Type")} <select name="kind">{kinds.map((kind) => <option key={kind} value={kind}>{uiLabel(kind.replaceAll("_", " "))}</option>)}</select></label>
          <label>{t("Skills, separated by commas")} <input name="skills" value={skillsInput} onChange={(event) => setSkillsInput(event.target.value)} /></label>
          {skillOptions.length > 0 && <div className="rpg-row">
            <label>{t("Choose an existing skill")}
              <select value={selectedSkill} onChange={(event) => setSelectedSkill(event.target.value)}>
                <option value="">{t("Select a skill")}</option>
                {skillOptions.map((skill) => <option key={skill} value={skill}>{skillLabel(skill, t)}</option>)}
              </select>
            </label>
            <RpgButton type="button" variant="secondary" disabled={!selectedSkill} onClick={() => {
              const entries = skillsInput.split(",").map((entry) => entry.trim()).filter(Boolean);
              setSkillsInput([...new Set([...entries, selectedSkill])].join(", "));
              setSelectedSkill("");
            }}>{t("Add selected skill")}</RpgButton>
          </div>}
          <label>{t("Status")} <select name="status">
            <option value="self_reported">{t("Self-reported")}</option>
            <option value="evidence_attached">{t("Evidence attached")}</option>
            <option value="unverified">{t("Unverified")}</option>
          </select></label>
          <StatusHelp />
          {Boolean(opportunity?.preparation.length) && <fieldset>
            <legend>{t("Related preparation steps for {title}", { title: opportunity?.title ?? "" })}</legend>
            {opportunity?.preparation.map((prep) => <label key={prep.id}>
              <input type="checkbox" name="prep" value={prep.id} /> {prep.title}
            </label>)}
          </fieldset>}
          <label>{t("Link")} <input name="url" type="url" /></label>
          <label>{t("Description")} <textarea name="description" /></label>
          <RpgButton type="submit" disabled={profile === undefined}>{t("Save evidence")}</RpgButton>
          <p role="status">{formProblem ? uiLabel(message) : ""}</p>
        </form>
      </DetailDialog>} />
          <p role="status" className="rpg-small">{formProblem ? "" : uiLabel(message)}</p>
        </> },
      ]} />
    </div>
  );
}

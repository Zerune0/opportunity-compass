import { dictionaries, type MessageKey, type MessageValues } from "@/messages/catalog";
import type { EvidenceItem, StudentProfile } from "@/lib/types";
import { sampleStudentName } from "./sample-name";

type Translate = (key: MessageKey, values?: MessageValues) => string;
type Label = (text: string) => string;

/**
 * Display labels for machine values in profiles and the catalog (interests, fields, skills, area types).
 * Presentation only: stored values and form option values are never changed. A value without a label is shown with
 * its underscores replaced, so an unknown value is still readable and never guessed.
 */
function keyed(prefix: string, value: string, t: Translate): string | null {
  const key = `${prefix}${value}`;
  return Object.hasOwn(dictionaries.en, key) ? t(key as MessageKey) : null;
}

/** An interest or opportunity field, e.g. computer_science → "computer science" / "计算机科学". */
export function fieldLabel(value: string, t: Translate): string {
  return keyed("site.field.", value, t) ?? value.replaceAll("_", " ");
}

/** A skill name. Names like "python" are kept as written by the student or catalog. */
export function skillLabel(value: string, t: Translate): string {
  return keyed("site.skill.", value, t) ?? value.replaceAll("_", " ");
}

/** urban / suburban / rural. */
export function localityLabel(value: string, t: Translate): string {
  return keyed("site.locality.", value, t) ?? value;
}

/** Region as country, state and area type; codes stay as written. */
export function regionLabel(region: StudentProfile["region"], t: Translate, parts: "full" | "short" = "full"): string | null {
  if (!region) return null;
  const place = parts === "full" ? [region.country, region.state] : [region.state ?? region.country];
  const items = [...place, region.locality ? localityLabel(region.locality, t) : null].filter(Boolean);
  return items.length ? items.join(t("site.list.separator")) : null;
}

/** A skill with its self-reported level: "python (beginner)" → "python（初学）". */
export function skillWithLevel(skill: { name: string; level: string }, t: Translate, label: Label): string {
  return t("site.skill.withLevel", { skill: skillLabel(skill.name, t), level: label(skill.level) });
}

/** A list of labels joined in the current language. */
export function joinLabels(values: string[], t: Translate): string {
  return values.join(t("site.list.separator"));
}

/**
 * A profile name for display: the sample students' prefix and the default "My profile" are translated; a name the
 * student typed is shown as written.
 */
export function profileDisplayName(displayName: string, t: Translate): string {
  if (displayName === "My profile") return t("site.profile.defaultName");
  return sampleStudentName(displayName, t);
}

/** The sample students' evidence, as written in data/profiles.json. Edited text is shown as the student saved it. */
const sampleEvidence: Record<string, { title: string; titleKey: MessageKey; description: string; descriptionKey: MessageKey }> = {
  "ev-maya-1": {
    title: "Intro Python exercises done on a phone (sample)",
    titleKey: "passport.sampleEvidence.maya.title",
    description: "Sample evidence: works many hours after school, so studies in short bursts on a phone.",
    descriptionKey: "passport.sampleEvidence.maya.description",
  },
  "ev-noor-1": {
    title: "Python lab data cleanup script from an intro biology course (sample)",
    titleKey: "passport.sampleEvidence.noor.title",
    description: "Sample evidence: a short script that cleans lab measurements, written for a first-year course.",
    descriptionKey: "passport.sampleEvidence.noor.description",
  },
};

export function evidenceTitle(item: Pick<EvidenceItem, "id" | "title">, t: Translate): string {
  const sample = sampleEvidence[item.id];
  return sample && item.title === sample.title ? t(sample.titleKey) : item.title;
}

export function evidenceDescription(item: Pick<EvidenceItem, "id" | "description">, t: Translate): string | null | undefined {
  const sample = sampleEvidence[item.id];
  return sample && item.description === sample.description ? t(sample.descriptionKey) : item.description;
}

import type { EvidenceKind, MaterialKind, PrepItem, RouteStep } from "@/lib/types";
import type { MessageKey } from "@/messages/catalog";
import { parseSourceText } from "@/lib/source-text";
import { relationKind } from "@/lib/path/relation-kind";
import { kinds as passportEvidenceKinds } from "@/app/passport/evidence-shared";

const evidenceLabels: Record<EvidenceKind | MaterialKind, string> = {
  project: "Project", portfolio: "Portfolio", certificate: "Certificate",
  competition_result: "Competition result", work_experience: "Work experience",
  volunteer_experience: "Volunteer experience", course: "Course",
  recommendation_letter: "Recommendation letter", other: "Other",
  resume: "Resume", transcript: "Transcript", personal_statement: "Personal statement", essay: "Essay",
};

/**
 * Where a step's `evidence_needed` code can be recorded. The engine fills it with the prep item's material_kind
 * (MaterialKind) before its evidence_kind (EvidenceKind), so it can be a material such as "personal_statement" that the
 * Skill Passport's evidence type list does not offer. Those are recorded in Quest Journal → Materials (Material.kind);
 * a code the Passport list offers (including portfolio / recommendation_letter / other, which are both) stays Passport
 * evidence. null = the step records nothing. A ready material does not make planRoutes skip the step (only Passport
 * evidence does; the Journal's own cross-quest plan counts ready materials), so the map adds MATERIAL_NOTE_KEY behind
 * an info button next to a material value.
 */
export type RecordTarget = "passport_evidence" | "journal_materials";

export function recordTarget(kind: RouteStep["evidence_needed"]): RecordTarget | null {
  if (kind == null) return null;
  return (passportEvidenceKinds as readonly string[]).includes(kind) ? "passport_evidence" : "journal_materials";
}

/** The longer note for a material step: where to prepare it, and that a ready material does not skip the step. */
export const MATERIAL_NOTE_KEY: MessageKey = "map.step.materialNote";
export const MATERIAL_NOTE_LABEL_KEY: MessageKey = "map.step.materialNoteLabel";

/** Material-only kinds, with text that says where to record them (message keys; the page translates them). */
const journalMaterialLabels: Partial<Record<MaterialKind, MessageKey>> = {
  resume: "map.step.material.resume",
  transcript: "map.step.material.transcript",
  personal_statement: "map.step.material.personal_statement",
  essay: "map.step.material.essay",
};

/** The "Evidence you can record" value: a Passport evidence type, or a material and where to add it. */
function evidenceToRecord(kind: RouteStep["evidence_needed"]): string {
  if (kind == null) return "Not recorded";
  if (recordTarget(kind) === "journal_materials") return journalMaterialLabels[kind as MaterialKind] ?? "Not recorded";
  return evidenceLabels[kind] ?? "Not recorded";
}

/**
 * 「主办方说」只放官网原文：`Official excerpt: "…"` 标了原文时取引号内的内容，我们自己的核实说明另起一句 `Our note:`。
 * 没有这个前缀的旧写法（引擎按整段原文判为官方要求）整段当原文引用。
 */
function organizerSource(prep?: PrepItem): string {
  const parsed = parseSourceText(prep?.source_text);
  const excerpt = parsed.marked_official ? parsed.excerpt : parsed.notes;
  if (excerpt == null) return "Stated by the organizer — source: Not recorded";
  const note = parsed.marked_official && parsed.notes != null ? ` Our note: ${parsed.notes}` : "";
  return `Stated by the organizer — “${excerpt}”${note}`;
}

export function stepFields(step: RouteStep, prep?: PrepItem): [string, string][] {
  let official = "Not recorded";
  if (step.official === "official_requirement") official = organizerSource(prep);
  if (step.official === "team_suggestion") {
    // The engine marks steps it cannot classify as team_suggestion with an "unclear" sentence: never say "not required".
    official = relationKind(step.relation) === "unclear"
      ? UNCLEAR_OFFICIAL_LABEL
      : "Suggested by our team — not required by the organizer";
  }
  if (step.official === "application_step") official = "Application step";
  return [
    ["Why this step", step.relation?.trim() ? step.relation : "Not recorded"],
    ["Time and cost", `${step.hours} h · ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(step.cost_usd)}`],
    ["Evidence you can record", evidenceToRecord(step.evidence_needed)],
    ["Official requirement?", official],
  ];
}

/**
 * Splits an "Official requirement?" value into a short label for a table cell and the longer source text
 * (organizer excerpt, our note), so the Classic table can tuck the long part behind a disclosure.
 */
/** The label for a step the engine could not classify (relationKind "unclear"): never "not required". */
export const UNCLEAR_OFFICIAL_LABEL = "Unclear — confirm with the organizer";

/** What kind of step a map node or the Next Step card shows. */
export type StepKind = "done" | "official" | "application" | "unclear" | "suggestion";

/**
 * The step's kind for the map node, legend and Next Step tag. Covered (skipped) steps are "done"; a team_suggestion the
 * engine could not classify (an "unclear" relation sentence) is "unclear", not a plain team suggestion — the same rule
 * as stepFields' "Official requirement?" value.
 */
export function stepKind(step: Pick<RouteStep, "skipped" | "official" | "relation">): StepKind {
  if (step.skipped) return "done";
  if (step.official === "official_requirement") return "official";
  if (step.official === "application_step") return "application";
  return relationKind(step.relation) === "unclear" ? "unclear" : "suggestion";
}

/** Visible text for each step kind (keys of messages/*.json). */
export const stepKindLabels: Record<StepKind, MessageKey> = {
  done: "Completed evidence",
  official: "Official requirement",
  application: "Application step",
  unclear: UNCLEAR_OFFICIAL_LABEL as MessageKey,
  suggestion: "Team suggestion",
};

/** StatusTag tone for each step kind in the Next Step card. */
export const stepKindTones: Record<StepKind, "neutral" | "success" | "warning"> = {
  done: "success", official: "neutral", application: "warning", unclear: "warning", suggestion: "warning",
};

/** Text and tone for a route's deadline check: fits (true), exceeds (false) or unknown (null). Same in both views. */
export function deadlineStatus(feasible: boolean | null): { key: MessageKey; tone: "neutral" | "success" | "warning" } {
  if (feasible === null) return { key: "Deadline feasibility unknown", tone: "neutral" };
  return feasible ? { key: "Fits deadline", tone: "success" } : { key: "Exceeds deadline", tone: "warning" };
}

export function splitOfficial(value: string): { label: string; detail: string | null } {
  const organizer = "Stated by the organizer — ";
  if (value.startsWith(organizer)) return { label: "Stated by the organizer", detail: value.slice(organizer.length) };
  const team = "Suggested by our team — ";
  if (value.startsWith(team)) return { label: "Our suggestion, not required", detail: null };
  return { label: value, detail: null };
}

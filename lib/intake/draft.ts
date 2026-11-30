import type { IntakeDraft, Opportunity } from "../types";
import { validateOpportunity, opportunityWarnings } from "../validation";

export const INTAKE_FIELDS = [
  ["id", "Opportunity ID", "Basics", "text", ""],
  ["title", "Name", "Basics", "text", ""],
  ["organizer", "Organizer", "Basics", "text", ""],
  ["category", "Category", "Basics", "text", ""],
  ["fields", "Fields (JSON list)", "Basics", "json", []],
  ["summary", "Summary", "Basics", "text", ""],
  ["deadline", "Deadline (YYYY-MM-DD or null)", "Time and place", "json", null],
  ["deadline_note", "Deadline wording / timezone", "Time and place", "nullable", null],
  ["recurring_annually", "Runs annually (true / false / null)", "Time and place", "json", null],
  ["location.format", "Format (online / in_person / hybrid / unknown)", "Time and place", "text", "unknown"],
  ["location.country", "Country code", "Time and place", "nullable", null],
  ["location.state", "State", "Time and place", "nullable", null],
  ["location.city", "City", "Time and place", "nullable", null],
  ["location.note", "Location wording", "Time and place", "nullable", null],
  ["time_commitment.hours_per_week", "Weekly hours", "Time and place", "json", null],
  ["time_commitment.total_weeks", "Duration in weeks", "Time and place", "json", null],
  ["time_commitment.start_date", "Start date (JSON date string or null)", "Time and place", "json", null],
  ["time_commitment.end_date", "End date (JSON date string or null)", "Time and place", "json", null],
  ["time_commitment.note", "Time wording", "Time and place", "nullable", null],
  ["cost.fee_usd", "Program / application fee (USD)", "Costs and equipment", "json", null],
  ["cost.requires_travel_expense", "Self-funded travel (true / false / null)", "Costs and equipment", "json", null],
  ["cost.financial_aid_available", "Aid available (true / false / null)", "Costs and equipment", "json", null],
  ["cost.note", "Fee scope and travel wording", "Costs and equipment", "nullable", null],
  ["required_devices", "Required devices (JSON list)", "Costs and equipment", "json", []],
  ["requirements", "Eligibility requirements (JSON list)", "Requirements", "json", []],
  ["preparation", "Application materials and suggestions (JSON list)", "Preparation", "json", []],
  ["team_requirement", "Team rules (JSON object or null)", "Requirements", "json", null],
] as const;
export type IntakePath = typeof INTAKE_FIELDS[number][0];
const editable = new Set<string>(INTAKE_FIELDS.map(([path]) => path));
export function createDraft(url = ""): IntakeDraft {
  return { official_url: url, drafted_by: "manual",
    fields: Object.fromEntries(INTAKE_FIELDS.map(([path, , , , value]) =>
      [path, { value: structuredClone(value), state: "draft", source_text: null }])),
    verified_by: null, verified_on: null };
}
/** Editing evidence or values always revokes confirmation. */
export function editField(draft: IntakeDraft, path: IntakePath, value: unknown, source: string | null): IntakeDraft {
  return { ...draft, fields: { ...draft.fields, [path]: { value, source_text: source, state: "draft" } } };
}
export function changeOfficialUrl(draft: IntakeDraft, url: string): IntakeDraft {
  return { ...draft, official_url: url, fields: Object.fromEntries(
    Object.entries(draft.fields).map(([key, field]) => [key, { ...field, state: "draft" }])) };
}
const noOfficialValue = (value: unknown) => value === null || value === "unknown" ||
  (Array.isArray(value) && value.length === 0);
/**
 * Lists where "empty" is a claim, not a gap: an empty requirements list makes the eligibility engine treat every
 * student as eligible, and an empty device or preparation list says nothing is needed. They always need the
 * official wording (or a verification note) before they can be confirmed or exported — "unclear" must stay unknown.
 */
const EMPTY_NEEDS_SOURCE = new Set<string>(["required_devices", "requirements", "preparation"]);
const needsSource = (path: string, value: unknown) => !noOfficialValue(value) || EMPTY_NEEDS_SOURCE.has(path);
export function confirmField(draft: IntakeDraft, path: IntakePath, confirmed: boolean): IntakeDraft {
  const field = draft.fields[path];
  if (!field) return draft;
  if (confirmed && needsSource(path, field.value) && !field.source_text?.trim()) return draft;
  return { ...draft, fields: { ...draft.fields, [path]: { ...field, state: confirmed ? "confirmed" : "draft" } } };
}
export function reviewDraft(draft: IntakeDraft, existingIds: readonly string[] = [], today?: string) {
  const errors: string[] = [];
  const output: Record<string, unknown> = { official_url: draft.official_url,
    verified_by: draft.verified_by, verified_on: draft.verified_on, is_sample: false, source_tier: "official" };
  for (const [path] of INTAKE_FIELDS) {
    const field = draft.fields[path];
    if (!field || field.state !== "confirmed") errors.push(path + ": confirm against the official page");
    if (field && needsSource(path, field.value) && !field.source_text?.trim()) errors.push(path + ": official wording required");
    const keys = path.split(".");
    if (keys.length === 1) output[path] = field?.value;
    else {
      const parent = (output[keys[0]] ??= {}) as Record<string, unknown>;
      parent[keys[1]] = field?.value;
    }
  }
  for (const key of Object.keys(draft.fields)) if (!editable.has(key)) errors.push(key + ": unsupported draft field");
  if (existingIds.includes(String(output.id))) errors.push("id: already exists in the catalog");
  if (today && draft.verified_on && draft.verified_on > today) errors.push("verified_on: cannot be in the future");
  errors.push(...validateOpportunity(output));
  const prep = Array.isArray(output.preparation) ? output.preparation : [];
  for (const item of prep) {
    if (!item || typeof item !== "object") continue;
    if (item.required_for_application && !/^Official excerpt:\s*"[^"]+"/.test(item.source_text ?? ""))
      errors.push("preparation: required materials need Official excerpt: \"official wording\"");
  }
  return { errors, warnings: opportunityWarnings(output), opportunity: errors.length ? null : output as unknown as Opportunity };
}
export function exportDraft(draft: IntakeDraft, ids: readonly string[], today: string) {
  const result = reviewDraft(draft, ids, today);
  if (!result.opportunity) return { ...result, json: null, record: null, pr: null };
  const opp = result.opportunity;
  // Full draft retained separately: origin, field evidence, and confirmation state are auditable.
  return { ...result, json: JSON.stringify(opp, null, 2),
    record: JSON.stringify({ schema_version: 1, draft }, null, 2),
    pr: ["Add verified opportunity: " + opp.title, "",
      "- ID: " + opp.id, "- Official page: " + opp.official_url,
      "- Verified by: " + opp.verified_by, "- Verified on: " + opp.verified_on,
      "- Draft origin: " + draft.drafted_by,
      "- All tracked fields confirmed; unknown values retained.",
      "- Run build, tests, TypeScript and lint before committing. Never merge automatically."].join("\n") };
}


import type { IntakeDraft } from "../types";
import { createDraft, INTAKE_FIELDS } from "./draft";

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Local, offline AI-assistance handoff; importing never verifies a field. */
export function importAiDraft(text: string): IntakeDraft {
  if (text.length > 100_000) throw new Error("Draft must be at most 100,000 characters.");
  let input: unknown;
  try { input = JSON.parse(text); }
  catch { throw new Error("Paste valid JSON from an intake-draft.json file."); }
  if (!object(input) || input.schema_version !== 1 || !object(input.draft))
    throw new Error("Expected schema_version: 1 and a draft object.");
  const candidate = input.draft;
  if (candidate.drafted_by !== "ai" || typeof candidate.official_url !== "string" || !object(candidate.fields))
    throw new Error("An AI draft needs drafted_by: ai, official_url, and fields.");
  try {
    const url = new URL(candidate.official_url);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
  } catch { throw new Error("The official URL must use http or https."); }
  const allowed = new Set<string>(INTAKE_FIELDS.map(([path]) => path));
  for (const path of Object.keys(candidate.fields))
    if (!allowed.has(path)) throw new Error("Unsupported draft field: " + path);
  const draft = createDraft(candidate.official_url);
  draft.drafted_by = "ai";
  for (const [path] of INTAKE_FIELDS) {
    const field = candidate.fields[path];
    if (field === undefined) continue;
    if (!object(field) || !Object.hasOwn(field, "value") ||
      (field.source_text != null && typeof field.source_text !== "string"))
      throw new Error("Invalid value or evidence for " + path);
    draft.fields[path] = { value: field.value, source_text: field.source_text ?? null, state: "draft" };
  }
  // Never trust imported confirmations, names, dates, or claimed review history.
  return draft;
}

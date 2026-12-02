"use client";
import { useMemo, useState } from "react";
import { QuestCard } from "@/components/rpg/QuestCard";
import { RpgButton } from "@/components/rpg/RpgButton";
import { INTAKE_FIELDS, createDraft, editField, confirmField, changeOfficialUrl, exportDraft, type IntakePath } from "@/lib/intake/draft";
import "./intake.css";
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_FORMATS } from "@/lib/validation";
import { importAiDraft } from "@/lib/intake/import-draft";

const groups = [...new Set(INTAKE_FIELDS.map(field => field[2]))];
const dateToday = () => { const date = new Date(); return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-"); };
export default function IntakeForm({ existingIds }: { existingIds: string[] }) {
  const [draft, setDraft] = useState(createDraft);
  const [raw, setRaw] = useState<Record<string,string>>({});
  const [parseErrors, setParseErrors] = useState<Record<string,string>>({});
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  const result = useMemo(() => exportDraft(draft, existingIds, dateToday()), [draft, existingIds]);
  const confirmed = Object.values(draft.fields).filter(field => field.state === "confirmed").length;
  const blocked = !result.json || Object.values(parseErrors).some(Boolean);
  function update(path: IntakePath, text: string, kind: string) {
    setRaw(previous => ({ ...previous, [path]: text }));
    let value: unknown = text;
    try {
      if (kind === "json") value = JSON.parse(text);
      else if (kind === "nullable") value = text.trim() ? text : null;
      setParseErrors(previous => ({ ...previous, [path]: "" }));
      setDraft(previous => editField(previous, path, value, previous.fields[path].source_text));
    } catch {
      setParseErrors(previous => ({ ...previous, [path]: "Enter valid JSON, e.g. null, 0, true, or an array." }));
      setDraft(previous => ({ ...previous, fields: { ...previous.fields, [path]: { ...previous.fields[path], state: "draft" } } }));
    }
  }
  function download(name: string, text: string, type = "application/json") {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url);
  }
  // Browser translation can rewrite source evidence and React-managed text nodes.
  return <div className="oc-intake-page" translate="no">
    <header><p>Local development · {draft.drafted_by === "ai" ? "AI-assisted draft" : "Manual intake"}</p><h1>Opportunity intake</h1>
      <p>Read the official page, record evidence, then confirm each field. Nothing is published or sent.</p></header>
    <QuestCard><details><summary>Load an AI-assisted draft</summary>
      <p>Paste an intake-draft.json object with schema_version: 1 and draft.drafted_by: ai. Loading replaces the current form and resets every confirmation and reviewer field. This runs locally; no AI service is called.</p>
      <label htmlFor="ai-draft-json">AI-assisted draft JSON</label>
      <textarea id="ai-draft-json" rows={6} maxLength={100_000} value={importText}
        onChange={event => { setImportText(event.target.value); setImportError(""); }} />
      {importError && <p role="alert">{importError}</p>}
      <RpgButton variant="secondary" disabled={!importText.trim()} onClick={() => {
        try {
          const imported = importAiDraft(importText);
          setDraft(imported); setRaw({}); setParseErrors({}); setImportError(""); setImportText("");
        } catch (error) { setImportError(error instanceof Error ? error.message : "Unable to load draft."); }
      }}>Replace form with unverified draft</RpgButton>
    </details></QuestCard>
    <QuestCard><h2>1. Official source</h2>
      <label htmlFor="official-url">Official page URL</label>
      <input id="official-url" type="url" value={draft.official_url} onChange={event => setDraft(previous => changeOfficialUrl(previous, event.target.value))} />
      {/^https?:\/\//.test(draft.official_url) && <a href={draft.official_url} target="_blank" rel="noopener noreferrer">Open official page ↗</a>}
      <p>Changing this URL resets all confirmations. A link alone never verifies an opportunity.</p>
    </QuestCard>
    <div className="oc-intake-workspace"><div className="oc-intake-fields">
      {groups.map((group, index) => <QuestCard key={group}><h2>{index+2}. {group}</h2>
        {INTAKE_FIELDS.filter(field => field[2] === group).map(([path,label,,kind]) => {
          const field = draft.fields[path];
          const value = raw[path] ?? (kind === "json" ? JSON.stringify(field.value, null, 2) : String(field.value ?? ""));
          return <fieldset key={path} className="oc-intake-field"><legend>{label}</legend>
            <label htmlFor={path}>Value</label>
            {path === "category" || path === "location.format" ?
              <select id={path} value={String(field.value)} onChange={event => update(path,event.target.value,"text")}>
                <option value="">Select…</option>
                {(path === "category" ? OPPORTUNITY_CATEGORIES : OPPORTUNITY_FORMATS).map(option => <option key={option} value={option}>{option}</option>)}
              </select> :
              ["recurring_annually","cost.requires_travel_expense","cost.financial_aid_available"].includes(path) ?
              <select id={path} value={JSON.stringify(field.value)} onChange={event => update(path,event.target.value,"json")}>
                <option value="null">Unknown — not stated</option><option value="true">Yes</option><option value="false">No</option>
              </select> :
              ["deadline","time_commitment.start_date","time_commitment.end_date"].includes(path) ?
              <input id={path} type="date" value={typeof field.value === "string" ? field.value : ""} onInput={event => update(path,JSON.stringify(event.currentTarget.value || null),"json")} onChange={event => update(path,JSON.stringify(event.target.value || null),"json")} /> :
              ["cost.fee_usd","time_commitment.hours_per_week","time_commitment.total_weeks"].includes(path) ?
              <input id={path} type="number" min="0" step="any" placeholder="Unknown — leave blank" value={typeof field.value === "number" ? field.value : ""} onChange={event => update(path,event.target.value || "null","json")} /> :
              kind !== "json" && !["summary","deadline_note"].includes(path) && !path.endsWith(".note") ?
              <input id={path} value={value} onChange={event => update(path,event.target.value,kind)} /> :
              <textarea id={path} rows={["requirements","preparation"].includes(path) ? 8 : 2}
                value={value} onChange={event => update(path, event.target.value, kind)} aria-invalid={Boolean(parseErrors[path])}
                aria-describedby={parseErrors[path] ? path+"-error" : undefined} />}
            {parseErrors[path] && <p id={path+"-error"} role="alert">{parseErrors[path]}</p>}
            <label htmlFor={path+"-source"}>Official wording / verification note</label>
            <textarea id={path+"-source"} rows={2} value={field.source_text ?? ""}
              onChange={event => setDraft(previous => editField(previous, path, previous.fields[path].value, event.target.value || null))} />
            <label className="oc-intake-confirm"><input type="checkbox" checked={field.state === "confirmed"} disabled={Boolean(parseErrors[path])}
              onChange={event => setDraft(previous => confirmField(previous,path,event.target.checked))} />
              I checked this field on the official page, including any unknown value.</label>
            {path === "required_devices" && <p>[] means no special equipment required. If not established, keep this field unconfirmed.</p>}
            {path === "requirements" && <p>Each rule needs id, type, hard, label, source_text and its rule parameters. No recorded rules does not establish eligibility.</p>}
            {path === "preparation" && <p>Required materials: source_text starts with Official excerpt: &quot;official wording&quot;. Suggestions must be labelled team suggestions. Estimated hours and costs are team estimates, never default unknown estimates to 0.</p>}
          </fieldset>;
        })}
      </QuestCard>)}
      <QuestCard><h2>7. Human verification</h2>
        <label htmlFor="verified-by">Verified by</label><input id="verified-by" value={draft.verified_by ?? ""} onChange={event => setDraft(previous => ({ ...previous, verified_by: event.target.value || null }))} />
        <label htmlFor="verified-on">Verified on</label><input id="verified-on" type="date" max={dateToday()} value={draft.verified_on ?? ""} onInput={event => { const value = event.currentTarget.value; setDraft(previous => ({ ...previous, verified_on: value || null })); }} onChange={event => setDraft(previous => ({ ...previous, verified_on: event.target.value || null }))} />
        <p>Your date records an actual official-page review, not the day this draft was created.</p>
      </QuestCard>
    </div><aside className="oc-intake-review" aria-label="Review and export"><QuestCard>
      <h2>Review and export</h2><p role="status">{confirmed} / {INTAKE_FIELDS.length} fields confirmed</p>
      <p>Unknown: null. Unstated format: unknown. Do not guess.</p>
      <details open={result.errors.length > 0}><summary>Blocking checks ({result.errors.length})</summary>
        <ul>{result.errors.map((error,index) => <li key={index}>{error}</li>)}</ul></details>
      <details><summary>Data warnings ({result.warnings.length})</summary><ul>{result.warnings.map((warning,index) => <li key={index}>{warning}</li>)}</ul></details>
      <RpgButton disabled={blocked} onClick={() => download("opportunity.json", result.json!)}>Export catalog JSON</RpgButton>
      <RpgButton variant="secondary" disabled={blocked} onClick={() => download("verification-record.json", result.record!)}>Export verification record</RpgButton>
      <RpgButton variant="secondary" disabled={blocked} onClick={() => download("pull-request.md", result.pr!, "text/markdown")}>Export PR description</RpgButton>
      <RpgButton variant="secondary" onClick={() => download("intake-draft.json", JSON.stringify({schema_version:1, draft}, null, 2))}>Save unverified draft</RpgButton>
      <p>Saving a draft is not verification or catalog export. This page does not write to the catalog.</p>
    </QuestCard></aside></div>
  </div>;
}

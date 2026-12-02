"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Opportunity } from "../../lib/types";
import { buildCorrectionReport, correctionFields, correctionSummary, type CorrectionField, type CorrectionReport } from "./correction-report";
import { useOnline } from "../../components/rpg/use-online";

/**
 * Two steps: describe the problem, then review the prepared draft. Once the draft is prepared the form folds into a
 * one-line summary with a "Change" button (which reopens the form with everything kept), and focus moves to the
 * preview; "Change" moves focus back to the first field.
 */
export function CorrectionReportPanel({ opportunity }: { opportunity: Pick<Opportunity, "id" | "title" | "official_url"> }) {
    const online = useOnline();
    const id = useId();
    const [field, setField] = useState<CorrectionField>("deadline");
    const [explanation, setExplanation] = useState("");
    const [draft, setDraft] = useState<CorrectionReport | null>(null);
    const [error, setError] = useState("");
    const [editing, setEditing] = useState(true);
    const focusTarget = useRef<"preview" | "field" | null>(null);
    const previewHeading = useRef<HTMLHeadingElement>(null);
    const fieldSelect = useRef<HTMLSelectElement>(null);
    useEffect(() => {
        if (focusTarget.current === "preview") previewHeading.current?.focus();
        if (focusTarget.current === "field") fieldSelect.current?.focus();
        focusTarget.current = null;
    }, [editing, draft]);
    function invalidate() { setDraft(null); setError(""); }
    const formOpen = editing || !draft;
    return <details className="rpg-card" style={{ minWidth: 0 }}>
        <summary>Report an issue with this opportunity</summary>
        <div className="rpg-stack">
            {formOpen ? <>
                <p>Choose the information that needs correcting and describe the problem. Add a public official source if you have one.</p>
                <p id={`${id}-privacy`} className="rpg-muted">This prepares a public GitHub issue for your review. Nothing is submitted here. Do not include names, contact details, student records or private documents. GitHub may require sign-in to submit.</p>
                <form className="rpg-stack" aria-describedby={`${id}-privacy`} onSubmit={event => {
                    event.preventDefault();
                    const result = buildCorrectionReport(opportunity, field, explanation);
                    setDraft(result);
                    const length = explanation.trim().length;
                    setError(result ? "" : length >= 10 && length <= 1000
                        ? "This note is too long to fit in a GitHub link. Please shorten it (non-English text and line breaks take more space)."
                        : "Describe the issue in 10–1,000 characters.");
                    if (result) { setEditing(false); focusTarget.current = "preview"; }
                }}>
                    <label className="rpg-field" htmlFor={`${id}-field`}>Information to correct
                        <select ref={fieldSelect} id={`${id}-field`} value={field} onChange={event => { setField(event.target.value as CorrectionField); invalidate(); }}>
                            {Object.entries(correctionFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                    </label>
                    <label className="rpg-field" htmlFor={`${id}-explanation`}>What needs correcting?
                        <textarea id={`${id}-explanation`} rows={5} required minLength={10} maxLength={1000} value={explanation} onChange={event => { setExplanation(event.target.value); invalidate(); }} aria-describedby={error ? `${id}-length ${id}-error` : `${id}-length`} aria-invalid={error ? true : undefined} style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }} />
                    </label>
                    <p id={`${id}-length`} className="rpg-small rpg-muted">{explanation.length}/1,000 characters. Your draft is cleared when you edit either field.</p>
                    <button type="submit" className="rpg-button rpg-button--secondary">Prepare report for review</button>
                    {error && <p id={`${id}-error`} role="alert">{error}</p>}
                </form>
            </> : <p className="rpg-row" style={{ alignItems: "baseline", justifyContent: "space-between" }}>
                <span style={{ minWidth: 0 }}>{correctionSummary(field, explanation)}</span>
                <button type="button" className="rpg-button rpg-button--secondary" onClick={() => { setEditing(true); focusTarget.current = "field"; }}>Change<span className="visually-hidden"> the information and description</span></button>
            </p>}
            {draft && <section className="rpg-stack" aria-labelledby={`${id}-preview-heading`}>
                <h3 id={`${id}-preview-heading`} ref={previewHeading} tabIndex={-1}>Correction report preview</h3>
                <p role="status">Draft prepared. Review it below; it has not been submitted.</p>
                <label className="rpg-field" htmlFor={`${id}-preview`}>Report preview
                    <textarea id={`${id}-preview`} value={`${draft.title}\n\n${draft.body}`} readOnly rows={12} style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }} />
                </label>
                <p>{online ? <a href={draft.url} target="_blank" rel="noopener noreferrer">Review public issue on GitHub (opens in a new tab)</a> : <span role="status">Go online to open the GitHub report. Your draft stays on this page.</span>}</p>
                <p className="rpg-muted">You can edit or cancel on GitHub. This site has no private report inbox or submission receipt.</p>
            </section>}
        </div>
    </details>;
}

"use client";
import { useId, useState } from "react";
import type { Opportunity } from "../../lib/types";
import { buildCorrectionReport, correctionFields, type CorrectionField, type CorrectionReport } from "./correction-report";
import { useOnline } from "../../components/rpg/use-online";

export function CorrectionReportPanel({ opportunity }: { opportunity: Pick<Opportunity, "id" | "title" | "official_url"> }) {
    const online = useOnline();
    const id = useId();
    const [field, setField] = useState<CorrectionField>("deadline");
    const [explanation, setExplanation] = useState("");
    const [draft, setDraft] = useState<CorrectionReport | null>(null);
    const [error, setError] = useState("");
    function invalidate() { setDraft(null); setError(""); }
    return <details className="rpg-card" style={{ minWidth: 0 }}>
        <summary>Report an issue with this opportunity</summary>
        <div className="rpg-stack">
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
            }}>
                <label className="rpg-field" htmlFor={`${id}-field`}>Information to correct
                    <select id={`${id}-field`} value={field} onChange={event => { setField(event.target.value as CorrectionField); invalidate(); }}>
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
            {draft && <section className="rpg-stack" aria-label="Correction report preview">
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

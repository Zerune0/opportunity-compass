"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Opportunity } from "../../lib/types";
import { buildCorrectionReport, correctionExcerpt, correctionFields, correctionSummary, type CorrectionField, type CorrectionReport } from "./correction-report";
import { useOnline } from "../../components/rpg/use-online";
import type { MessageKey } from "../../messages/catalog";
import { useQuestT } from "./quest-i18n";

const fieldKeys: Record<CorrectionField, MessageKey> = {
    deadline: "quests.correctionField.deadline", eligibility: "quests.correctionField.eligibility", format: "quests.correctionField.format",
    location: "quests.correctionField.location", cost: "quests.correctionField.cost", time: "quests.correctionField.time",
    materials: "quests.correctionField.materials", official_link: "quests.correctionField.official_link", other: "quests.correctionField.other",
};

/**
 * Two steps: describe the problem, then review the prepared draft. Once the draft is prepared the form folds into a
 * one-line summary with a "Change" button (which reopens the form with everything kept), and focus moves to the
 * preview; "Change" moves focus back to the first field. The interface is translated; the GitHub issue itself stays
 * in English (correction-report.ts) because the catalog maintainers read it.
 */
export function CorrectionReportPanel({ opportunity }: { opportunity: Pick<Opportunity, "id" | "title" | "official_url"> }) {
    const { t, locale } = useQuestT();
    const online = useOnline();
    const id = useId();
    const [field, setField] = useState<CorrectionField>("deadline");
    const [explanation, setExplanation] = useState("");
    const [draft, setDraft] = useState<CorrectionReport | null>(null);
    // A message key, so the error follows a language switch.
    const [error, setError] = useState<MessageKey | "">("");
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
        <summary>{t("quests.correction.summary")}</summary>
        <div className="rpg-stack">
            {formOpen ? <>
                <p>{t("quests.correction.intro")}</p>
                <p id={`${id}-privacy`} className="rpg-muted">{t("quests.correction.privacy")}</p>
                <form className="rpg-stack" aria-describedby={`${id}-privacy`} onSubmit={event => {
                    event.preventDefault();
                    const result = buildCorrectionReport(opportunity, field, explanation);
                    setDraft(result);
                    const length = explanation.trim().length;
                    setError(result ? "" : length >= 10 && length <= 1000
                        ? "quests.correction.tooLong"
                        : "quests.correction.length");
                    if (result) { setEditing(false); focusTarget.current = "preview"; }
                }}>
                    <label className="rpg-field" htmlFor={`${id}-field`}>{t("quests.correction.field")}
                        <select ref={fieldSelect} id={`${id}-field`} value={field} onChange={event => { setField(event.target.value as CorrectionField); invalidate(); }}>
                            {(Object.keys(correctionFields) as CorrectionField[]).map(value => <option key={value} value={value}>{t(fieldKeys[value])}</option>)}
                        </select>
                    </label>
                    <label className="rpg-field" htmlFor={`${id}-explanation`}>{t("quests.correction.explanation")}
                        <textarea id={`${id}-explanation`} rows={5} required minLength={10} maxLength={1000} value={explanation} onChange={event => { setExplanation(event.target.value); invalidate(); }} aria-describedby={error ? `${id}-length ${id}-error` : `${id}-length`} aria-invalid={error ? true : undefined} style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }} />
                    </label>
                    <p id={`${id}-length`} className="rpg-small rpg-muted">{t("quests.correction.counter", { count: explanation.length })}</p>
                    <button type="submit" className="rpg-button rpg-button--secondary">{t("quests.correction.prepare")}</button>
                    {error && <p id={`${id}-error`} role="alert">{t(error)}</p>}
                </form>
            </> : <p className="rpg-row" style={{ alignItems: "baseline", justifyContent: "space-between" }}>
                <span style={{ minWidth: 0 }}>{locale === "en" ? correctionSummary(field, explanation) : t("quests.correction.summaryLine", { field: t(fieldKeys[field]), excerpt: correctionExcerpt(explanation) })}</span>
                <button type="button" className="rpg-button rpg-button--secondary" onClick={() => { setEditing(true); focusTarget.current = "field"; }}>{t("quests.correction.change")}<span className="visually-hidden">{t("quests.correction.changeHidden")}</span></button>
            </p>}
            {draft && <section className="rpg-stack" aria-labelledby={`${id}-preview-heading`}>
                <h3 id={`${id}-preview-heading`} ref={previewHeading} tabIndex={-1}>{t("quests.correction.previewTitle")}</h3>
                <p role="status">{t("quests.correction.prepared")}</p>
                {locale !== "en" && <p className="rpg-small rpg-muted">{t("quests.correction.previewLanguage")}</p>}
                <label className="rpg-field" htmlFor={`${id}-preview`}>{t("quests.correction.preview")}
                    <textarea lang="en" id={`${id}-preview`} value={`${draft.title}\n\n${draft.body}`} readOnly rows={12} style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }} />
                </label>
                <p>{online ? <a href={draft.url} target="_blank" rel="noopener noreferrer">{t("quests.correction.openGithub")}</a> : <span role="status">{t("quests.correction.offline")}</span>}</p>
                <p className="rpg-muted">{t("quests.correction.footer")}</p>
            </section>}
        </div>
    </details>;
}

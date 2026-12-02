import type { Opportunity } from "../../lib/types";

export const correctionFields = {
    deadline: "Deadline",
    eligibility: "Eligibility requirements",
    format: "Participation format",
    location: "Location",
    cost: "Fees or travel costs",
    time: "Weekly hours or duration",
    materials: "Application materials",
    official_link: "Official link",
    other: "Other opportunity information",
} as const;
export type CorrectionField = keyof typeof correctionFields;
export type CorrectionReport = { title: string; body: string; url: string };
/** GitHub's prefilled issue links fail at roughly 8 KB; Chinese text and many line breaks grow a lot when URL-encoded. */
export const CORRECTION_URL_MAX = 7000;
/** Bidirectional control characters can visually disguise text, so they are removed like other control characters. */
const isBidiControl = (code: number) => (code >= 0x200e && code <= 0x200f) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);

// Only public catalog identifiers are selected, even if a caller passes extra properties.
export function buildCorrectionReport(
    opportunity: Pick<Opportunity, "id" | "title" | "official_url">,
    field: string,
    explanation: string,
): CorrectionReport | null {
    if (!Object.hasOwn(correctionFields, field)) return null;
    const note = explanation.trim();
    if (note.length < 10 || note.length > 1000) return null;
    const clean = (value: string) => Array.from(value).filter(character => {
        const code = character.charCodeAt(0);
        if (isBidiControl(code)) return false;
        return (code >= 32 && code !== 127) || character === "\n" || character === "\r" || character === "\t";
    }).join("");
    const quote = (value: string) => clean(value).split(/\r?\n/).map(line => `> ${line}`).join("\n");
    const label = correctionFields[field as CorrectionField];
    const title = `[Opportunity data] ${clean(opportunity.id).replace(/[\r\n]/g, " ").slice(0, 100)}: ${label}`;
    const body = [
        "Opportunity information correction (not yet verified)",
        "", "Opportunity ID:", quote(opportunity.id),
        "", "Opportunity title:", quote(opportunity.title),
        "", "Recorded official page:", quote(opportunity.official_url),
        "", `Field: ${label}`,
        "", "Reporter explanation / suggested official source:", quote(note),
        "", "Please verify against the official source before changing the catalog. This report is not an application or an eligibility decision.",
    ].join("\n");
    const url = new URL("https://github.com/Zerune0/opportunity-compass/issues/new");
    url.searchParams.set("title", title);
    url.searchParams.set("body", body);
    if (url.href.length > CORRECTION_URL_MAX) return null;
    return { title, body, url: url.href };
}

/** One-line summary shown once the draft is prepared: `Field: Deadline · "first 60 characters…"`. */
export function correctionSummary(field: string, explanation: string, max = 60): string {
    const label = Object.hasOwn(correctionFields, field) ? correctionFields[field as CorrectionField] : "Other opportunity information";
    return `Field: ${label} · “${correctionExcerpt(explanation, max)}”`;
}

/** The note's first `max` characters on one line (the quoted part of correctionSummary). */
export function correctionExcerpt(explanation: string, max = 60): string {
    const note = explanation.replace(/\s+/g, " ").trim();
    const chars = Array.from(note);
    return chars.length > max ? chars.slice(0, max).join("").trimEnd() + "…" : note;
}

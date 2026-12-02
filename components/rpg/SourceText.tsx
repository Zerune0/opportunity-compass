import { T } from "./translation";
import { parseSourceText, splitSourceNote } from "@/lib/source-text";

/**
 * Catalog-authored text keeps its original English and is marked lang="en"; only our labels are translated.
 *
 * Shows a source_text the same way everywhere: the organizer's words (quoted) and our note as the main text, and
 * the bookkeeping (official link, who verified it and when, the note that hours and cost are estimates) behind a
 * small "Source & verification" disclosure. Nothing is reworded; text the parser cannot place stays in the main text.
 */
export function SourceText({ text, quotePlain = false }: { text: string | null | undefined; quotePlain?: boolean }) {
  const parsed = parseSourceText(text);
  const parts = splitSourceNote(parsed.notes);
  const excerpt = parsed.marked_official ? parsed.excerpt : null;
  const hasMeta = Boolean(parts.url || parts.verified || parts.estimate_note || parts.human_verified);
  if (!excerpt && !parts.body && !hasMeta) return null;
  return (
    <div className="rpg-source">
      {excerpt && (
        <blockquote className="rpg-source__quote">
          <span className="rpg-source__who"><T id="The organizer says" /></span><span lang="en">“{excerpt}”</span>
        </blockquote>
      )}
      {parts.body && (quotePlain && !excerpt
        ? <blockquote className="rpg-source__quote" lang="en">{parts.body}</blockquote>
        : <p className="rpg-source__note">{excerpt ? <><span className="rpg-source__who"><T id="Our note" /></span><span lang="en">{parts.body}</span></> : <span lang="en">{parts.body}</span>}</p>)}
      {hasMeta && (
        <details className="rpg-source__meta">
          <summary><T id="Source & verification" /></summary>
          <ul>
            {parts.url && (
              <li>
                <T id="Official page:" />{" "}
                <a href={parts.url} target="_blank" rel="noopener noreferrer">{parts.url.replace(/^https?:\/\/(www\.)?/, "")}</a>
              </li>
            )}
            {(parts.verified || parts.human_verified) && (
              <li>{parts.verified ? <span lang="en">{parts.verified}</span> : <T id="Checked by a person against the application instructions." />}</li>
            )}
            {parts.estimate_note && <li lang="en">{parts.estimate_note}</li>}
          </ul>
        </details>
      )}
    </div>
  );
}

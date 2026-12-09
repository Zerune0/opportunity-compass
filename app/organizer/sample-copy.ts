/**
 * Plain sample wording for the sample scenarios' opportunities on the What-if page.
 *
 * lib/joint still says "placeholder … to be replaced" (developer wording from before the catalog had real listings; its
 * output is fingerprinted byte for byte in lib/joint/sample-output-fingerprint.test.ts). The page shows these two
 * sentences instead, in every language: the opportunities are samples written for the demo, not real listings.
 * Anything else goes through the usual lib() translation unchanged.
 */
import type { Locale, MessageKey, MessageValues } from "@/messages/catalog";
import { pluralKey } from "@/messages/plural";
import { WHATIF_LABELS } from "@/lib/joint/whatif";

/** The assumption lib/joint adds when every opportunity in the scenario is a sample (lib/joint/whatif.ts). */
export const PLACEHOLDER_ASSUMPTION =
  "Opportunities are placeholders for now, to be replaced with real opportunities verified by a person (official link + verification date).";

const SAMPLE_COPY: Readonly<Record<string, MessageKey>> = {
  [WHATIF_LABELS.placeholder_opportunity]: "organizer.ui.sample_opportunity_tag",
  [PLACEHOLDER_ASSUMPTION]: "organizer.ui.assume.sample_opportunities",
};

/** The catalog key that replaces this lib sentence on the page, or null to show it as usual. */
export function sampleCopyKey(text: string): MessageKey | null {
  return Object.hasOwn(SAMPLE_COPY, text) ? SAMPLE_COPY[text] : null;
}

/**
 * lib/joint's sentence for a scenario with both sample and real opportunities (lib/joint/whatif.ts):
 * "One opportunity is a placeholder; the other is a real listing, …" / "2 opportunities are placeholders; the other 3
 * are real listings, …".
 */
const MIXED = /^(?:One opportunity is a placeholder|(\d+) opportunities are placeholders); the other(?: (\d+))? (?:is a real listing|are real listings), used here with sample students and a simulated support provider\. (?:Its real organizer is|Their real organizers are) not involved and offer(?:s)? none of these support measures\.$/;

/**
 * The page's sentence for this lib sentence, in this language, or null to show it as usual (lib()). Covers the two
 * exact sentences above and the mixed sample / real sentence, with its counts.
 */
export function sampleCopyText(text: string, locale: Locale, t: (key: MessageKey, values?: MessageValues) => string): string | null {
  const key = sampleCopyKey(text);
  if (key) return t(key);
  const mixed = MIXED.exec(text);
  if (!mixed) return null;
  const samples = mixed[1] ? Number(mixed[1]) : 1;
  const reals = mixed[2] ? Number(mixed[2]) : 1;
  return [
    t(pluralKey(locale, "organizer.ui.assume.mixed_samples", samples), { count: samples }),
    t(pluralKey(locale, "organizer.ui.assume.mixed_real", reals), { count: reals }),
  ].join(locale === "zh" ? "；" : "; ");
}

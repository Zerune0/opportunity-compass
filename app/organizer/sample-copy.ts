/**
 * Plain sample wording for the sample scenarios' opportunities on the What-if page.
 *
 * lib/joint still says "placeholder … to be replaced" (developer wording from before the catalog had real listings; its
 * output is fingerprinted byte for byte in lib/joint/sample-output-fingerprint.test.ts). The page shows these two
 * sentences instead, in every language: the opportunities are samples written for the demo, not real listings.
 * Anything else goes through the usual lib() translation unchanged.
 */
import type { MessageKey } from "@/messages/catalog";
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

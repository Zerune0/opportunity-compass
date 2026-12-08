# Modern Arcade V2 visual QA

[Desktop browser captures](desktop.webp) · [Mobile browser captures](mobile.webp)

The captures show the running app at 1440 × 1020 and 390 × 900. The seven reference panels were reviewed independently against the corresponding routes. The same visual system also covers the home page. Captures use the existing, labeled Maya sample and a Journal entry created through the app. Quest Board reads the real catalog and uses its current default selection.

| Page | Verified visual treatment |
| --- | --- |
| Home | Dark pixel heading, amber primary action, visible four-step sample guide, and original terrain |
| Quest Board | Aligned desktop list and preview, wrapping category chips, selected amber outline, and compact expandable opportunity facts |
| Adventure Map | Route cards, cyan dashed prerequisite paths, full titles, selected and completed states, and the contextual Next Step card |
| Skill Passport | Pixel avatar, account counts, evidence rows with dates and separate page controls, and an expandable row for editing and linking |
| Quest Journal | Next actions and deadlines beside application status, with four independent application indicators below |
| Organizer | Simulation label, three-stage navigation, compact settings, and a prominent action backed by the solver |
| Connect | Stacked local-demo tools, real sharing status and access to granular consent, and a pixel city footer |
| Your Data | Local data overview, grouped export and import, and a distinct destructive-action section |

The reference uses near-black surfaces around `#0D0E19`, warm amber controls, and cyan accents. The implementation uses `#0D0E19` for the base, `#11121E` for surfaces, an amber button face, and `#2AD3DF` for accents. Title icons and scenery are original local SVGs.

Reference-only dates, counts, descriptions, and allocation amounts differ from the runtime. Map nodes and connectors follow the actual dependency graph, including branching and skipped steps. Connect enables sharing through per-field consent and supports immediate revocation on the landing page. Your Data reports the latest date available on its saved records. The site preserves the existing view preference, any extra filters and tabs, and the production-mode gate on Connect. Mobile layouts use a single reading column where the desktop reference has two.

Responsive passes used 1920, 1440, 1280, 1024, 768, 390, and 375 CSS pixels. The screenshot comparison examined titles, proportions, controls, selection states, and rhythm at page level. The original reference is a composite at an unspecified scale, so the review does not assign a pixel-match percentage.

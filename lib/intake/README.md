# A1 manual intake

Base: main 5f2729f878c1c607939fdb116ae5732c5fe27ac2 (2026-11-30).
User approved manual intake and retaining the existing theme.

## Local use
Run npm run dev and open /admin/intake. Production always calls notFound().
No admin login support is exposed yet: enabling that needs a server-verified admin role.
No API keys, external AI calls, catalog writes, or student data are used.

1. Paste an official URL and open it.
2. Fill grouped fields and official wording. Confirm every field individually.
3. Enter the actual human reviewer and review date.
4. Resolve blocking checks; export catalog JSON, verification record, and PR text separately.
5. Review the exported files. A draft download is not a verified opportunity.
6. Before committing, run build, test, TypeScript and lint in the complete repository.

Changing a value or source resets that field; changing the URL resets all fields.
The verification record retains manual/AI origin and field evidence. The form supports manual entry and offline AI-assisted import; import resets all confirmations and reviewer/date. Human source verification and AI-assisted data entry are recorded separately.
Unknown nullable facts stay null; unknown participation format stays unknown.
Required official materials must use Official excerpt: "official wording".
All model validation delegates to lib/validation.ts, with added confirmation, evidence and duplicate-ID gates.
Existing catalog IDs are passed in only by the development page.

## Contract limitations to resolve with lead
- required_devices currently requires an array: [] means no special requirement, not unknown.
  Intake requires evidence even for []; do not export it merely because a site is silent.
- Preparation estimated_hours / estimated_cost_usd cannot be null. Do not invent 0.
  Omit an unverified preparation item from a final record, or retain the whole draft pending review;
  official mandatory materials must not be silently omitted to force an export.
- Structured eligibility/material arrays currently use JSON editors; scalar facts use normal controls.
- Offline AI-assisted import is implemented and revokes imported confirmations.
- Jiale Li reported personally timing the completed Dark Energy Explorers review/export at approximately five minutes. This meets the 15-minute goal on operator-reported evidence; exact start/end timestamps remain unknown.
- Production access is denied rather than exposing an unfinished admin authorization flow.
- No catalog expansion is included. A2 requires separate human official-page verification.

## Verification in this workspace
Full snapshot of main + A1: npm test passed 3137, skipped 3 (93 test files), including 10 new intake tests.
Full TypeScript and lint checks passed. Production build passed with CIRCLE_NODE_TOTAL=2 (one static generation worker).
The local Windows filesystem produced intermittent EPERM errors during parallel generation; no repository config was changed.
Local dependencies were installed from the versions already declared on main; no dependency changes are included.
Production smoke check: /admin/intake returned HTTP 404 and did not expose the form.
Browser: local page loaded; confirmation increased to 1/27, edit reset to 0/27, export remained disabled.
Desktop grid and narrow-screen single column were inspected; measured narrow viewport had no horizontal overflow.
A CSS Module import produced empty class names with the existing CSS loader configuration;
A1 therefore uses scoped oc-intake-* regular CSS, without touching shared styles or configuration.
Synthetic UI flow reached 27/27 confirmed fields and zero blockers. A downloaded catalog JSON was parsed and checked for the review date and retained null fee.
Date inputs handle input and change events; the smoke test caught and corrected a date-entry propagation issue.
The synthetic test does not satisfy the human official-page verification or 15-minute human timing acceptance.
No new dependencies or shared types. Merging and production deployment remain the lead's responsibility.

## Merged local-browser recheck, December 1, 2026

The installed workspace was switched to a fresh verification branch from main
`f667264`, and the actual local intake page reloaded. The form root has
`translate="no"`; category/format options have explicit canonical values.
Importing the previous confirmed record displayed AI-assisted origin, reset
confirmations to 0/27, cleared reviewer/date, selected research/online correctly
and kept export disabled. Switching project/unknown and back preserved correct
values and 0/27 state. The duplicate Dark Energy Explorers ID was blocked in the
40-record catalog. No human confirmation was checked or export produced; the
page was reloaded clean. This tests the merged protection and form state; the
external browser translator was not enabled, so universal translator
compatibility is not claimed.

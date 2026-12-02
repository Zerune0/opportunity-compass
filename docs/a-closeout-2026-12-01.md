# A1-A6 closeout and remaining ownership — December 1, 2026

Timezone: America/New_York. Base inspected: main `c4fafd5`. The authoritative
launch manual assigns A4 to correction reports and A5 to closing-soon/category
browsing. Devpost is outside this launch-manual closeout. Nothing below claims
that every launch requirement is complete or that pending PRs are deployed.

## Delivery status

| Item | Evidence completed | Remaining owner/dependency |
| --- | --- | --- |
| A1 intake | #126 merged; genuine operator 26/27 fee gate, 27/27 export, and uploaded JSON checked against shared validation; AI origin and nulls retained | Jiale Li: one genuine reproducibly timed run to establish <=15 minutes. #128 compatibility fix is green, awaiting lead merge. Its live translation replay remains unverified. |
| A2 catalog | #125: 40 real + one marked sample, explicit personal official-page review confirmation, unique IDs, scoped unknowns; latest CI green | Lead review/merge; not 40 live tasks or 40 complete fee/hour pairs. README counts change on merge. |
| A3 lifecycle/audit | Board/archive lifecycle implementation and tests previously merged; archive route loaded on live site; link audit of all 40 proposed real records executed here | B: expired Journal badge. Lead: weekly reviewer and ongoing review process. |
| A4 correction reports | Live local draft generation and public GitHub review link; no student profile copied; no report sent | Lead backend API/RLS and reviewer role contract before a private authenticated queue can be implemented safely. |
| A5 closing soon/categories | Live card and Classic table checks agree for the two live deadlines inside 30 days; category filter works | New-head post-merge regression remains A's dependent follow-up. |
| A6 About/Guide | #127 merged; English/Chinese text, guide navigation, language refresh persistence and phone layout checked live | Only future post-merge regressions if related code changes. |

#125 current head at inspection: `736166872a32c2bfda7a0fe41473b8ed158af9cc`.
#128 current head: `b951105d16b1a98be1eee5df0559fbbf8cf3eecd`.
Their respective CI runs 46779211052 and 46776214944 completed successfully.
No merge was performed by A.

## Live browser regression actually observed

- Current deployed Quest Board: 28 listings including one marked sample, hence
  27 real listings. The 40-record catalog in #125 is not yet deployed.
- Searching Rutgers reduced the list to one. A temporary Rutgers save survived
  reload; that temporary saved state was then restored to its original unsaved
  value. Existing saved items were not cleared. No Journal entry was created.
- Thirty-day filtering returned NASA Texas Senior and Cooke; both had matching
  closing-soon labels in cards and Classic table. Category filtering returned
  the scholarship subset. Maximum fee 0 produced `?maxFee=0` and eight results.
  All test filters, English language and Adventure view were restored.
- Rutgers Details showed official eligibility, five gap categories, conservative
  unknown fee/time/travel explanations, other opportunities and Journal entry
  controls. An out-of-state location was not treated as reachable just because
  local transport existed. Journal addition itself was not performed.
- A correction draft contained only the public listing ID/title/official URL,
  selected field and typed acceptance note. No student profile was included.
  The draft was not submitted to GitHub or sent to an organizer.
- `/quests/archive` was loaded directly and showed zero archived cycles on the
  local reference date. Client-side archive-link navigation was not established
  by this run; direct routing is the verified result. No real deadline was changed
  to manufacture an archived record.
- About and Guide loaded in English and Chinese; Chinese remained after reload.
  English was restored. At measured CSS `innerWidth: 375`, document clientWidth
  and scrollWidth were both 358 on the checked pages, without horizontal overflow.
  A phone Quest Board screenshot was captured; viewport override was reset.
- This checks current production behavior, not the unmerged #125/#128 changes.

## A3: actual online link audit and follow-up

Command run against #125's proposed 40-real-record catalog:

```sh
node scripts/opportunities/audit.mjs --today 2026-12-01 --check-links
node --test scripts/opportunities/audit.test.mjs
```

The six audit-script tests passed. Machine report:
`docs/a-catalog-link-audit-2026-12-01.json`. Deadline review has three entries
(NASA Texas Senior, SMART, Cooke); stale verification review has zero entries.
Thirty-five official links returned HTTP success. Five were flagged:

| Listing | Script result | Separate browser observation |
| --- | --- | --- |
| NOAA Hollings | HTTP 403 | Official 2027 Hollings page opened successfully. |
| Planet Hunters TESS | HTTP 404 | Exact recorded project URL opened; project homepage and Classify link visible. No actual classification task tested. |
| Smithsonian Transcription Center | HTTP 403 | Official How to Begin page opened successfully. |
| NIH SIP | HTTP 403 | Official Summer Internship Program page opened successfully. |
| Foldit | Network failure/timeout | Browser navigation also timed out; unresolved access result, not evidence of closure. |

The raw machine report is retained unchanged. Browser follow-up is AI-assisted
HTTP/page-access evidence, not a new personal verification by Jiale Li. No
verification metadata, costs, hours, task availability or application state was
changed from these checks. No scientific answer or application was submitted.

## One remaining mandatory user-operated acceptance

Jiale Li: complete one real A1 run with start/end times recorded and a final
validated JSON inside 15 minutes. Use a genuinely reviewed ID absent from the
local catalog; never rename a duplicate. Dark Energy Explorers is now already
in main. A repeat review is required after importing a confirmed record because
import deliberately clears confirmations. Record opportunity ID, branch/catalog
snapshot, timezone, start, end, elapsed minutes, 26/27 blocker and final output.
Existing official-page reviews and 14 real-task observations do not need repeating.

Optional deeper checks of currently untested research clients are not silently
added to the mandatory user checklist. Princeton/ExploraVision stay HOLD.

## Concrete handoff instructions

Lead, three work packages:

1. Review/merge #125 and #128; update actual catalog/completeness counts, deploy,
   then A can perform the final new-head live regression. No direct main push.
2. Establish A4 private correction queue contract: authenticated server-side
   submission; public opportunity identifier and selected field; bounded user
   explanation; server timestamps and status; reviewer/admin-only queue access;
   explicit submitter receipt; role/RLS enforcement and retention/deletion rules.
   Never trust a client-supplied role or automatically attach Passport data.
   This is a proposed integration boundary, not an implemented API/schema.
3. Name the weekly catalog reviewer and owner of the consolidated review thread.
   Run the audit with an explicit local-date reference every week; triage HTTP
   flags in a real browser; only a person updates verified_by/verified_on.
   The script does not schedule itself or send group messages. Foldit access
   remains for that normal review process; do not infer that the project ended.

B / lead: one cross-owned implementation item:

- `app/journal/JournalEntryCard.tsx` currently renders the recorded deadline but
  no expired badge was found in the inspected code. When deadline < today's
  local YYYY-MM-DD, show "Deadline passed / 已截止"; preserve the Journal entry,
  materials and application status. Null/today/future deadlines must not be
  labelled passed. Do not infer new-cycle dates. A does not edit B-owned files.

A: one remaining dependent follow-up, after #125/#128 merge/deploy:

- Verify the deployed 40-real-record catalog, updated fee wording and intake
  compatibility in their applicable environments, then repeat the scoped
  Quest/details/mobile regression. The current live pass cannot certify a future
  deployment. No additional independent implementation item is left from this run.

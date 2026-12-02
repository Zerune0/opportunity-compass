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

## Historical timed-run procedure (see operator clarification below)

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

## Post-merge update (supersedes the earlier pending-merge snapshot)

During closeout, the lead merged #125 and #128. Main advanced to `f667264`.
The lead's #125 head is `50ba8d8f6c4e32b4a86b962b9e335597ee39c04f`;
the green run cited above was the prior A-authored head, not a claim about that
subsequent head. The live site was reloaded and now shows 41 listings: 40 real
plus one clearly marked sample. The new "Program or application fee" label is
visible. Searching Eterna gives one result; its new Details page shows the
human verification date, the organizer-confirmation rule and unknown weekly
hours rather than claiming eligibility or reachability. At measured CSS width
375 its clientWidth and scrollWidth are both 358. Production `/admin/intake`
shows Page not found, preserving the development-only boundary. A new phone
detail screenshot was captured and the viewport restored.

This completes A's catalog/deployment follow-up. It does not establish a new
timed A1 run or a local browser replay of the translation fix.

Outstanding counts before the subsequent operator timing clarification:

- Jiale Li: **1 mandatory operator task**, the reproducibly timed A1 run.
- A: **0 independent items left from this run; 1 blocked implementation**,
  authenticated private correction-queue integration after the lead's contract
  and backend are available. The public unsent GitHub draft path is already tested.
- Lead: **2 work packages**, the A4 backend/permissions contract and weekly
  review ownership/process. Reviewing this documentation PR is an additional
  administrative handoff, not an unimplemented student feature.
- B: **1 cross-owned item**, the expired Journal badge described above.
- Foldit remains an unresolved network-access follow-up in the normal weekly
  review process. It is not recategorized as closed, nor a demand to repeat all
  of Jiale Li's official-page reviews.

## Operator timing clarification — final current status

Jiale Li subsequently reported personally timing the previously completed Dark
Energy Explorers intake review/export run at approximately **five minutes**.
The prior browser-observed 26/27 export block, 27/27 successful export and the
two user-supplied JSON files remain the interaction/output evidence. This is
**operator-reported approximate timing**, not independently measured precise
start/end timing. Exact start/end timestamps remain unknown; no stopwatch image
was supplied and no exact timestamps are reconstructed. The reported duration
is within the 15-minute goal. This closes the outstanding operator timing item
on that explicitly stated evidence basis.

The newly started Eterna repeat was stopped as unnecessary before loading or
reviewing a new draft. The five-minute report must not be assigned to that run.

Final current mandatory user task count: **0**. The original 26 official-page
reviews and 14 task-interface observations do not need repeating. A still has
one backend-blocked implementation (private authenticated correction queue);
the lead still owns the queue contract and weekly review process, and B owns
the expired-Journal badge. The local translation-fix browser replay remains
unverified; the operator timing report does not establish that separate check.

## Final A follow-up: merged local intake and weekly review

Actual local browser recheck now completed on a fresh branch of merged main
`f667264`: translate=no, explicit category/format option values, confirmed-record
import resetting all 27 confirmations and reviewer/date, correct research/online
selection, disabled export, duplicate-ID blocking, and consistent state while
switching project/unknown and back. No human confirmation was checked, no export
was produced, and the form was reloaded clean. The external browser translator
was not enabled; its behavior in every translation engine is not claimed.

A weekly ChatGPT review companion is enabled for Monday mornings, approximately
08:00 America/New_York, first run December 7. It reports to Jiale Li only, with
copy-ready lead text; no messages or mentions to others, metadata updates or
catalog writes are automated. Repository cron is not configured. The task must
disclose unavailable execution/access rather than invent a successful audit.

A4's missing backend contract is now specified as a concrete proposal with
request, success/error responses, access/RLS/privacy controls and integration
acceptance in `app/quests/CORRECTIONS.md`. This does not fabricate a backend.
The remaining implementation depends on the lead supplying/approving that
interface. Mandatory user acceptance remains zero; independently executable A
work is complete. Private authenticated reporting remains blocked, and B's
expired-Journal badge remains cross-owned work.

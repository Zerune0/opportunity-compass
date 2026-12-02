# Offline AI-assisted intake

The local-development-only `/admin/intake` page now accepts an AI-assisted draft
as pasted JSON. No AI API, key, external request or paid service is added. The
production boundary remains unchanged: non-development requests return 404.

Expand **Load an AI-assisted draft** and paste this shape:

```json
{
  "schema_version": 1,
  "draft": {
    "official_url": "https://organizer.example/program",
    "drafted_by": "ai",
    "fields": {
      "title": {"value": "Program name", "source_text": "Official wording"},
      "cost.fee_usd": {"value": null, "source_text": null}
    }
  }
}
```

Use actual organizer URLs and evidence, not the example values. Omitted fields
receive unconfirmed defaults. Loading replaces the current form, resets raw
input/parse errors, revokes every imported confirmation, and clears the claimed
human reviewer/date. Even a previously confirmed file must be checked again.
The visible page and exported verification record retain AI origin. The current
form is preserved when import parsing fails. Input is limited to 100,000
characters; only the 27 supported field paths are accepted.

## Operator acceptance procedure

Use a genuine reviewed opportunity whose ID is not already in the catalog.
Do not rename an existing opportunity to evade duplicate detection. Stall
Catchers is now a duplicate and is useful only for the duplicate-blocking check.

1. Record operator, timezone and start time before pasting the official URL.
2. Load the AI draft. Check that the origin says AI-assisted and confirmations
   are 0/27, with reviewer/date empty.
3. Review source evidence, fill reviewer/date and confirm 26 fields. Leave the
   fee unconfirmed, even when its value is null. Both catalog and verification
   export must remain disabled. Record the fee blocking message.
4. Confirm the fee as officially unstated. All values still need to pass the
   shared schema and duplicate-ID check. Export catalog JSON, verification
   record and PR description.
5. Confirm null fee/hours remain null, AI origin remains ai and the verification
   record contains the actual reviewer, date and confirmed fields.
6. Record end time and elapsed minutes. Only an actual timed run establishes the
   15-minute acceptance goal; unit tests and HTTP 200 do not establish it.

## Observed operator run: December 1, 2026 (America/New_York)

Jiale Li reviewed a prepared AI-assisted Dark Energy Explorers draft in the
local development form. The browser showed 26/27 confirmed fields and exactly
one blocker, `cost.fee_usd`; catalog export was disabled. After the operator
confirmed that unknown fee, the browser showed 27/27, zero blockers and enabled
export. The operator supplied both `opportunity.json` and
`verification-record.json`. Their contents agree: fee and numeric weekly hours
remain null, the record retains `drafted_by: ai`, and all 27 fields are confirmed
under Jiale Li with review date 2026-12-01. This establishes the observed review
and two-file export flow, not a from-scratch research benchmark. PR-description
download was not independently observed. Complete reproducible start/end timing
was not retained, so the 15-minute goal remains unconfirmed.

An initial attempt was interrupted by browser automatic translation: translated
option labels changed implicit option values, and the displayed confirmation
state became inconsistent. Turning translation off and reloading allowed the
run above. The intake form now requests `translate="no"` to preserve source
evidence and dynamic review text; category/format options also have explicit
stable values. This does not provide a translated intake UI, and browsers that
ignore the translation hint may still require Show original. No theme or
production access policy changes are included.

## Boundary and test scope

Import tests cover claimed-confirmation reset, human-metadata reset, evidence
and null preservation, omitted defaults, malformed JSON, invalid origin/URL,
unsupported paths, malformed evidence and input size. Existing export tests
cover unconfirmed blocking, duplicates and null-preserving output. This is
software verification, not a claim that Jiale Li completed a new human timed run.

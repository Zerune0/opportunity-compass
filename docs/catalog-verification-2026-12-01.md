# A2: first online citizen-science batch

Reviewer: Jiale Li. Human review date: 2026-12-01, America/New_York.
Base main: `33a36a070fac63cc1ee47dc1a756cc9d19a42dab`.

This final human report supersedes the earlier same-day report that could not
confirm real tasks. Jiale Li reports personally seeing real task content and
its corresponding controls in all three projects. No research answers were
submitted. The implementation records this dated observation, not a promise
that tasks will always be available. No account/session details are stored.

| Catalog id | Scope | Fields shared with existing in-person opportunities | Fee | Weekly hours / duration / deadline |
| --- | --- | --- | --- | --- |
| `stall-catchers` | Browser-based vessel-movie classification | `biomedical_research`, `life_sciences` | Unknown | Unknown |
| `inaturalist-identify` | Identification of existing observations online | `environmental_science`, `life_sciences` | Ordinary use: 0; child-account verification may cost extra | Unknown |
| `snapshot-wisconsin-online` | Zooniverse image classification only | `environmental_science`, `life_sciences` | Unknown | Unknown |

After this batch: 16 real opportunities and one existing sample. The A2 target
of 40 real opportunities is not yet met. The other candidates remain unverified.

## Source and encoding decisions

- Stall Catchers: https://stallcatchers.com/techfaq ; participation:
  https://stallcatchers.com/ . No scientific qualification or age restriction
  was recorded. Account, browser access, and ability to view and answer movies
  are manual checks; there is no matching profile field for these facts.
- iNaturalist Identify:
  https://help.inaturalist.org/en/support/solutions/articles/151000171681-how-to-use-the-identify-page ;
  participation: https://www.inaturalist.org/observations/identify . An account
  and independently supported identifications are required. Do not encode an
  unconditional minimum age of 13: the parent/guardian child-account process
  is a real exception, so it remains a manual condition.
- Supporting iNaturalist account, fee, and child-account instructions:
  https://help.inaturalist.org/en/support/solutions/articles/151000195690-how-to-sign-up-for-an-inaturalist-account ;
  https://help.inaturalist.org/en/support/solutions/articles/151000189329 ;
  https://help.inaturalist.org/en/support/solutions/articles/151000216150-how-can-i-make-an-account-for-my-child-who-is-under-13-years-of-age- .
  The zero fee is scoped to ordinary use, not all account-creation cases.
- Snapshot Wisconsin:
  https://science.nasa.gov/citizen-science/snapshot-wisconsin/ ; participation:
  https://www.zooniverse.org/projects/zooniverse/snapshot-wisconsin . Only online
  classification is included. Camera hosting, Wisconsin residence, equipment
  allocation, and offline volunteer recruitment are out of scope. Tutorial
  time is not weekly participation time.

The existing schema has no task-availability field: the dated human observation
is included in each summary, without adding a shared type or an unconsumed key.
Device alternatives are described in notes/manual conditions rather than
putting all supported devices into the conjunctive `required_devices` list.
Empty device lists do not mean that an internet-capable device is unnecessary.

There are no invented application materials, weekly commitments, recurrence
claims, deadlines, or free-participation promises. No preparation tasks were
invented to fill an otherwise empty array. Unknown hard requirements remain
unknown rather than being advertised as satisfied.

## Delivery boundary

Fresh feature branch from latest main. Existing catalog entries remain unchanged.
Lead reviews and merges; this branch must not be merged automatically.

The old phase-2 board test capped the entire catalog at 15 and required at least
one preparation item on every listing. Launch A2 supersedes that demo cap with
a 40-real-record target. The test now permits incremental growth and valid empty
preparation arrays while retaining per-record schema validation, official-source
checks, baseline real-record coverage, remote/free coverage, and unknown values.

## Validation

- Targeted catalog/schema/integration checks: 143 passed.
- Full unit suite after updating the obsolete phase-2 cap: 3,229 passed,
  16 skipped (104 files: 102 passed, 2 skipped).
- TypeScript checking and ESLint passed; opportunity audit script tests: 6 passed.
- The local production build compiled and passed its TypeScript phase, then
  failed during static generation of the unrelated `/account` route with Windows
  `EPERM` while creating an output directory. Full build success is not claimed;
  the Linux PR CI build must confirm it before merge.
- Four new integration tests exercise real catalog remote alternatives,
  unknown reachability, and the under-13 guardian exception. No shared engine,
  profile, account, backend, or visual-style implementation was changed.

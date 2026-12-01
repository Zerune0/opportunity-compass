# A2 fee/hour completeness and actual reachability baseline

Reference date: 2026-12-01, America/New_York.
Main inspected: `33a36a070fac63cc1ee47dc1a756cc9d19a42dab`.

Actual execution: `analyzeReachability(profile, opportunity, [], {today:
'2026-12-01'})` for all four repository sample profiles and all 13 real
opportunities from fetched main. The sample opportunity was excluded.

| Result | Pairs |
| --- | ---: |
| Reachable | 0 |
| Unknown | 30 |
| Not reachable | 22 |
| Total | 52 |

Every real record has a null participation fee or null numeric weekly hours.
This is an actual student-engine run, not a real imported-roster experiment or
a joint-solver run. It does not demonstrate outcomes for all possible students
or approved-support configurations. Fee/hour completion alone does not prove
eligibility or practical reachability.

## Official source lead: Stanford SIMR (not added to catalog)

- Current FAQ: https://med.stanford.edu/simr/frequently-asked-questions.html
- Current program page: https://med.stanford.edu/simr.html
- Older cycle application page: https://med.stanford.edu/simr/application.html

The FAQ explicitly describes approximately 40 hours per week, a $50 application
fee, no participation charge after selection, and no provided housing or
transportation. Fee waiver conditions are separate from an approved waiver.
The 2027 program page gives tentative dates and an application opening on
December 18, 2026, with a deadline described only as late February 2027.
Older PDFs quote $40 and must not be used as the 2027 fee source.

Before importing, a human must verify the applicable cycle and the fee scope.
Do not encode zero participation fee as zero application cost, invent an exact
deadline, claim that applications are currently open on December 1, or mark
this AI source review as Jiale Li's human verification. No new official data
or verification dates were written to the live catalog in this check.

Reporting instruction: supply handoff text to the user; do not mention or post
to the lead automatically.

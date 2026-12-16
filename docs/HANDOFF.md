# Opportunity Compass: start here

This is the single entry point for anyone joining the project, human or AI. It says what the project is, what is
live, how the code is organised, how to run and ship it, which rules are non-negotiable and what is still open.
It summarises; the authoritative details live in the files it links to. Status as of **2026-12-16** (main `8ee56fd`).

If something here disagrees with the code, the code and [`CONTRACT.md`](../CONTRACT.md) win; please fix this file.

## 1. What the project is

Opportunity Compass helps students who lack resources, connections and expert guidance to **discover real
opportunities** (programs, scholarships, internships, competitions, research projects), **understand** whether they
are eligible and what practically stands in the way (time, cost, transport, devices), **choose a growth route** they
can actually walk, and **act**: collect skill evidence, plan applications, track them in a journal. Organizer tools
exist to support that student journey (aggregate barrier reports, what-if support planning), never to replace it.

**Origin.** Built by a team of four for Bridge The Gap Hacks (Devpost); the four-day hackathon version was submitted
on 2026-11-20. Since 2026-11-30 the team has continued it as a "live version" (launch work packages L1–L7 for the
lead, C1–C6, A1–A6 and B1–B6 for the others; see the glossary). The lead chose Supabase as the optional backend on
2026-11-30 (CONTRACT ⑧ "后端（L2）").

**Who it is for.** Students (high school and early undergraduate) first; organizers (teachers, program staff) second.

## 2. Product principles and red lines

These are non-negotiable. Every contributor, human or AI, follows them; a change that breaks one is not merged.

1. **Opportunities are real.** Every record in `data/opportunities.json` has an official link and a verification
   date, and a person opened the official page to confirm it. Information suggested by an AI is never used as data
   directly (the dev-only intake tool can import an AI-assisted draft, but every field must be confirmed by a person
   against the official page before export; see `lib/intake/README.md`).
2. **Unknown stays unknown.** Unclear or unstated eligibility comes out as `unknown`, with a prompt to confirm with the
   organizer. The engines never guess.
3. **Samples are labelled.** Sample students, sample organizers/publishers and simulated results carry
   `is_sample: true` in data and are labelled "Sample" / "Simulated" / "Placeholder" in the UI. Simulated results
   are never presented as real impact. **Reachable ≠ admitted.** A local demo is not a real connection.
4. **No manipulative game mechanics.** No leaderboards, gacha/loot boxes or daily check-ins. Game progress never
   creates eligibility requirements and never locks a real opportunity or its official application link.
5. **No AI in decisions.** AI takes no part in eligibility, reachability, routes, gaps, matching, solving or
   verification. The running product calls no AI model. All decisions come from the deterministic, tested pure
   functions in `lib/`.
6. **Fairness.** Results must not change when only the school name or display name changes. Decision functions do not
   read those fields; fairness tests (`lib/fairness*.test.ts`) enforce it.
7. **Secrets stay out of the repo.** API keys only in `.env` / `.env.local` (gitignored) and Vercel environment
   variables. Never commit secrets; never paste keys into chat, issues or PRs. Only the Supabase *publishable/anon*
   key may appear in a `NEXT_PUBLIC_` variable, never a service-role/secret key.
8. **Privacy by default.** Student data stays in the browser unless the student signs in and chooses to sync;
   sensitive fields need a separate consent; organizer numbers are banded and small groups (< 10) are hidden.

## 3. Current status (2026-12-16)

Live site: <https://opportunity-compass-six.vercel.app>, deployed by Vercel from `main`.

### Two switches decide what a build shows

| Switch | Where | Effect |
|---|---|---|
| `NEXT_PUBLIC_DEMO_MODE` | `isDemoMode()` in `lib/data.ts` | Unset (default) = **demo mode**: the labelled sample opportunity and the one-click sample map are available. `0` or `false` = **production mode**: no `is_sample: true` opportunity appears anywhere (not even by id), and `/connect` (local demo) shows "Connect is not available yet". Sample *profiles* stay in both modes. Build-time value: after changing it, rebuild without cache (`rm -rf .next` locally; on Vercel redeploy without "Use existing Build Cache"). |
| `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `cloudConfigured()` in `lib/auth/cloud-config.ts` | Both non-empty = cloud features exist (sign-in on `/account`, sync, organizer cloud, outcome sharing, evidence review client). Either empty = no sign-in anywhere, everything stays in the browser, no Supabase request is made and no cloud UI is shown (the client library is still bundled). |

Further switches: `NEXT_PUBLIC_CONNECT_CLOUD=1` opens `/connect/cloud/*` (also needs Supabase); `NEXT_PUBLIC_SENTRY_DSN`
turns on error monitoring in production builds. Which variables the live Vercel project has set is a Vercel setting
managed by the lead and is not visible from the repo.

### Works without any backend (what the public site is built around)

- Quest Board `/quests` (41 records: 40 real, verified, plus 1 labelled sample), Quest Details `/quests/[id]`,
  past cycles `/quests/archive`, correction reports (prepares a public GitHub issue; nothing sent automatically).
- Adventure Map `/map` (2–3 routes, Classic view, before/after replay), Skill Passport `/passport` (profile, 4 sample
  profiles, evidence), Quest Journal `/journal` (status lines, materials, cross-quest plan, `.ics`, print, personal
  outcome summary), Your data `/data` (export / import / delete), About `/about`, Guide `/guide`.
- Organizer what-if `/organizer` (sample scenarios, joint solver + independent verifier + baselines A–D, simulated
  write-back to a loaded sample profile), barrier summary `/organizer/barriers`, anonymous CSV import
  `/organizer/import` (read in the browser only), imported-list reports and blind-spot hints
  `/organizer/blind-spots`.
- Connect local demo `/connect` (demo mode only): Quest Creator and Talent Board with fictional sample publishers.
- English, Chinese and Spanish UI (`messages/`); installable PWA with an offline shell (`public/sw.js`); legal pages
  `/legal/terms`, `/legal/privacy` (marked **draft**).

### Needs the Supabase variables (code merged; not opened to students)

- Accounts and sign-in (email one-time link/code, age band check, under-13 refused, consents) on `/account`.
- Cloud sync of selected store keys with conflict handling (`lib/sync/`).
- Voluntary anonymous outcome sharing (L6, `lib/outcomes/`).
- Organizer cloud: teams and shared banded summaries `/organizer/cloud` (C6).
- Real Connect `/connect/cloud/*` (publishers, quests, talent sharing, invitations, reports, a Connect reviewer page),
  additionally behind `NEXT_PUBLIC_CONNECT_CLOUD=1` (C5, `connect_0004`).
- Evidence review backend (B6): tables, functions and `lib/evidence-review/` client. The student-side UI is PR #145
  (draft); there is **no reviewer page for evidence** yet, reviewing is done with SQL (`docs/b6-live-acceptance.md`).

Accounts are **not open to real students**: `LEGAL_IS_DRAFT = true` in `lib/auth/legal.ts`, and the pre-launch
checklist in `docs/operations.md` is not complete (see section 9).

### Sample or simulated

- 4 sample profiles (`data/profiles.json`), the sample opportunity `sample-climate-code-club-2027`, 3 organizer
  scenarios (`data/scenarios/`) built on placeholder opportunities, 4 fictional Connect publishers
  (`data/connect/publishers.json`). Every organizer number on sample data and every "Simulated support" grant is
  simulated. Baseline D ties the joint solver on all sample scenarios; the README says so.

### Not built

Real organizer support delivered to real students; a reviewer UI for evidence; a student "my profile" centre and the
student/organizer split (draft plan only, `docs/plans/accounts-and-roles-plan.md`); custom SMTP; AI assistance inside
the product; a graphical drawn map; Opportunity Blind Spots on real regional data. See README "Future work".

## 4. Architecture

**Stack.** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4, Vitest for unit tests, Playwright (+ axe-core)
for end-to-end tests, deployed on Vercel. Node >= 20.9 (CI uses Node 26). Read `AGENTS.md` before writing Next.js code:
this Next.js version differs from older ones.

**Data flow.** `data/opportunities.json` and `data/profiles.json` are bundled and validated on load (`lib/data.ts`,
`lib/validation.ts`; bad records are dropped, not thrown). A page takes the student's profile and evidence from
browser storage (`lib/store.ts`), the opportunity from the catalog and any grants, and calls the pure engines below.
Engine output is plain English data; pages render it, translating fixed sentences at display time. Nothing in the
decision path depends on the network.

```text
profile + evidence (localStorage, optionally synced) ─┐
opportunity (data/opportunities.json, validated)  ────┼─► lib/ engines (pure, deterministic) ─► view models in app/ ─► pages
grants (simulated organizer support)  ─────────────────┘                                        (messages/ translates fixed sentences)
```

### Engines in `lib/` (pure functions, Vitest tests next to them)

| Directory | Main function(s) | One line |
|---|---|---|
| `lib/eligibility/` | `checkEligibility(profile, opp)` | Each official requirement → satisfied / not_satisfied / unknown, with the quoted source text; exact age from an optional birth date. |
| `lib/reachability/` | `analyzeReachability(profile, opp, grants)` | Eligibility + preparation gap + time / cost / transport / device barriers; approved grants can resolve barriers. |
| `lib/path/` | `planRoutes(profile, opp)`, `diffRoutes(before, after)` | 2–3 routes (learning first, practice first, community, optional beginner competition) with dependencies, hours, cost, deadline fit; no workaround route when a hard requirement fails; what changed and why. |
| `lib/gap/` | `analyzeGaps` | Five gap groups (knowledge/experience, materials, time and cost, eligibility limits, unknown info). |
| `lib/match/` | `explainMatch`, `findAlternatives` | Match reasons (never a score or rank); alternatives only when blocked. |
| `lib/planner/` | `planAcrossOpportunities` | Cross-quest plan: weekly load, conflicts, material reuse. |
| `lib/joint/` | `solveJoint`, `verifyPlan`, `compareBaselines`, `runWhatIf`, `summarizeBarriers` | Organizer side: exact search over support measures with honest statuses, an independent verifier that does not import the solver, baselines A–D, banding of counts (`bands.ts`). |
| `lib/organizer-import/` | `importRoster`, `rosterToScenario` | Anonymous CSV roster import, parsed in the browser; identifying columns rejected. |
| `lib/blind-spots/` | `buildBlindSpotReport` | "Worth a closer look" regional hints, never conclusions; small groups withheld. |
| `lib/outcomes/` | outcome summary + `submitOutcomeSummary` | Self-reported per-stage counts; anonymous sharing only with consent; aggregates hidden below 10. |
| `lib/connect/` | talent sharing, invitations, protection rules; `lib/connect/cloud/` client and gate | Connect demo rules and the real Connect client (`connectCloudOpen()`). |
| `lib/evidence-review/` | rules, fingerprint, `submitRequest` / `decideRequest` client | B6 evidence review (backend implemented). |
| `lib/organizer-cloud/` | `buildCloudSummary`, team client | C6 banded summaries for organizer teams. |
| `lib/intake/` | `createDraft`, `importAiDraft`, `confirmField`, `exportDraft` | Dev-only opportunity intake (`/admin/intake`, 404 outside `next dev`). |
| `lib/metrics/` | `run.metrics.ts` (`npm run metrics`) | Reliability metrics for solver and route planner on sample data (prints only). |
| `lib/sync/`, `lib/auth/` | `syncAll`, `bindAccount`, `decideKey`; `cloudConfigured`, `ageBandFrom` | Optional cloud sync and accounts. |
| `lib/security/`, `lib/monitoring/` | `securityHeaders`, `contentSecurityPolicy`; `reportError`, `scrubEvent` | Response headers and CSP; scrubbed Sentry reporting. |

Root files in `lib/`: `types.ts` (shared types, contract), `store.ts`, `data.ts`, `validation.ts`, `backup.ts`,
`calendar.ts`, `journal.ts`, `tags.ts`, `format.ts`, `official-link.ts`, `source-text.ts`, `sample-origin.ts`,
`requirement-timing.ts`, `pwa-cache.ts`, plus cross-cutting tests (`fairness*.test.ts`, `demo-mainline.test.ts`,
`demo-maya-case.test.ts`, `contract-p4.test.ts`, ...).

### Browser storage

`lib/store.ts` wraps localStorage. Every key is `oc:v1:<name>` (`STORE_KEYS`): `profile`, `saved_opportunity_ids`,
`grants`, `journal`, `materials`, `plan_snapshots`, `user_posted_opportunities`, `share_settings`, `invitations`,
`view_preference`, `sync_meta`, `organizer_import`; the UI language is the separate preference `oc:v1:language`.
Only `SYNC_KEYS` in `lib/sync/plan.ts` are ever synced; `grants`, Connect demo data and `organizer_import` never
leave the device. Rules: CONTRACT ② "浏览器存储" and ⑧.

### Optional cloud (Supabase)

Off unless both Supabase variables are set (see section 3). Every table has row-level security. Migrations, run in
this order (details and re-run rules in [`docs/backend-setup.md`](backend-setup.md)):

1. `0001_accounts_and_student_store.sql`, 2. `0002_explicit_grants.sql`, 3. `0003_outcome_submissions.sql`,
4. `connect_0001_publishers_and_quests.sql`, 5. `connect_0002_talent_and_invitations.sql`, 6. `connect_0003_reports.sql`,
7. `connect_0004_reasons_and_guards.sql`, 8. `evidence_review_0001_requests_and_reviews.sql`,
9. `organizer_0001_teams_and_summaries.sql`, 10. `organizer_0002_outcome_stats.sql`.

Migrations are tested in-process with PGlite (`*.db.test.ts`, `migration.test.ts`); the two live tests
(`lib/sync/integration.supabase.test.ts`, `lib/outcomes/integration.supabase.test.ts`) are skipped unless
`SUPABASE_INTEGRATION=1`. The backend only stores data: all decisions stay in `lib/` (CONTRACT ⑧ "判断逻辑不变").

### i18n

`messages/en.json`, `zh.json`, `es.json` (same keys, parity tested). Engine sentences in `lib/` are **English and are
the source**; they are translated at display time only, by exact or anchored-pattern matching, in
`messages/engine.ts`, `messages/site-engine.ts`, `messages/engine-match.ts` (plus `app/organizer/sample-text.ts`,
`app/connect/text.ts`). A sentence that is not recognised is shown unchanged with `lang="en"`. Never change `lib/`
wording to suit a translation. Conventions: [`messages/README.md`](../messages/README.md).

### Security and monitoring

`lib/security/headers.ts` builds every response header (CSP allowing only this site, plus the configured Supabase and
Sentry hosts; no framing; HSTS) and is wired in `next.config.ts`. Do not load external scripts, styles, fonts or
images. Sentry (`lib/monitoring/`, `components/MonitoringStart.tsx`) is fully off without `NEXT_PUBLIC_SENTRY_DSN`;
never attach student data to a report, use `reportError(error)`. Incident steps: [`docs/operations.md`](operations.md).

## 5. Repository map

Owners follow CONTRACT ③ (directory ownership). Roles: **lead** (GitHub `Zerune0`), **Charles** (organizer side and
Connect), **teammate A** (catalog and Quest Board), **teammate B** (student UI, design, i18n, PWA). CONTRACT ③ notes
that the organizer/Connect area (`lib/joint/`, `app/organizer/`, `data/scenarios/`, `lib/connect/`, `app/connect/`,
`data/connect/`) is currently held by the lead on Charles's behalf. To change another owner's files, ask the owner.

| Path | What it is | Owner |
|---|---|---|
| `app/` | Next.js routes; root `layout.tsx`, `page.tsx` (home), error pages, `manifest.ts`, global CSS | lead (layout, home; error pages and `manifest.ts` are not named in CONTRACT ③); B (`globals.css`, `tokens.css`, `base.css`) |
| `app/quests/` | Quest Board, `[id]` details, `archive/`, corrections | A |
| `app/map/` | Adventure Map, Classic view, replay, engine translation tests | B |
| `app/passport/` | Skill Passport | B |
| `app/journal/` | Quest Journal | B |
| `app/data/` | Your data (export / import / delete) | lead |
| `app/account/`, `app/legal/` | Account page; draft terms and privacy | lead |
| `app/organizer/` | What-if, `barriers/`, `import/`, `imported/`, `blind-spots/`, `cloud/` | Charles (held by lead) |
| `app/connect/` | Local demo (`create/`, `talent/`) and `cloud/` (publisher, quests, talent, sharing, review, messages) | Charles (held by lead) |
| `app/about/`, `app/guide/`, `app/admin/intake/` | About, Guide, dev-only intake | A |
| `components/rpg/` | Shared UI (nav, cards, InfoTip, dialogs, view preference, language) | B |
| `components/MonitoringStart.tsx` | Starts Sentry when configured | not listed in CONTRACT ③ (Sentry work is L4, lead) |
| `lib/` | Engines and shared code (table above) | lead: types, store, data, validation, eligibility, reachability, path, gap, match, planner, sync, auth, outcomes, root files and tests (some root files are not named in CONTRACT ③); Charles: organizer-import, blind-spots, organizer-cloud, evidence-review; organizer/Connect area held by the lead: joint, connect; A: intake; `lib/metrics/` split (solver metrics Charles, student metrics lead); security, monitoring: lead (CONTRACT ⑧) |
| `data/opportunities.json` | 40 verified real opportunities + 1 labelled sample | A |
| `data/profiles.json` | 4 sample profiles (`is_sample: true`) | lead |
| `data/scenarios/` | 3 sample organizer scenarios | Charles |
| `data/connect/` | Fictional sample publishers | Charles |
| `data/archive/`, `data/examples/` | Notes on archived cycles; reserved for synthetic fixtures | A; not listed |
| `messages/` | Translations and engine-sentence adapters | B |
| `public/` | Icons, arcade artwork, `sw.js`, `offline.html` | B (icons and service worker per CONTRACT ③) |
| `supabase/migrations/` | SQL migrations | lead (`0001`–`0003`); Charles (`connect_*`, `organizer_*`, `evidence_review_*`) |
| `e2e/` | Playwright specs (main flow, layout, accessibility, i18n, production mode, privacy, offline, ...) | lead |
| `scripts/opportunities/` | Weekly catalog audit (`audit.mjs`, `npm run test:scripts`) | A |
| `tests/` | Only a README (unit tests live next to the code) | not listed |
| `docs/` | Plans, acceptance records, operations; this file | not listed; each record is kept by its author, this file by the lead |
| `.github/` | CI workflow and Dependabot config | lead |
| `CONTRACT.md`, `AGENTS.md`, `README.md` | Contract, agent rules, overview | lead (`CONTRACT.md` per CONTRACT ③; the other two not listed) |

## 6. Run, test, build, deploy

```bash
npm install
npm run dev                   # http://localhost:3000
npm run lint                  # ESLint
npm run typecheck             # tsc --noEmit -p .
npm test                      # Vitest: lib/**/*.test.ts and app/**/*.test.ts
npm run test:scripts          # node --test for scripts/opportunities
npm run build                 # next build
npm start                     # next start (after build)
npm run metrics               # reliability metrics on sample data (prints only)
npx playwright install chromium   # once
npm run e2e                   # builds, serves on port 3958, runs e2e/ (demo mode)
npm run e2e:production-mode   # NEXT_PUBLIC_DEMO_MODE=0 build into .next-production-mode
```

On 2026-12-16 `npx vitest run` reported 7,624 passed and 16 skipped tests in 227 files (225 passed, 2 skipped). The
numbers grow; CI is the reference.

**Environment variables** (names only; copy `.env.example` to `.env.local`, never commit values):
`NEXT_PUBLIC_DEMO_MODE`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_CONNECT_CLOUD`,
`NEXT_PUBLIC_SENTRY_DSN`. Test-only: `SUPABASE_INTEGRATION`, `E2E_PRODUCTION_MODE`, `E2E_REUSE_SERVER`, `NEXT_DIST_DIR`.
No variable is needed to build or run the site.

**Building with placeholder Supabase values.** To check that the cloud code paths compile (for example after touching
`lib/auth` or `lib/sync`) without a real project:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder npm run build
rm -rf .next   # afterwards, so the next normal build is not mixed with this one
```

The build succeeds (checked 2026-12-16); sign-in will not work at runtime. Never use real keys for this, and never
commit them.

**CI** (`.github/workflows/ci.yml`, every pull request and every push to `main`, no secrets):

| Job name | Runs |
|---|---|
| Lint, typecheck, unit tests, build | `npm ci`, lint, typecheck, `npm test`, `npm run test:scripts`, build |
| End-to-end tests (demo mode) · shard 1/3, 2/3, 3/3 | Playwright in three shards |
| End-to-end tests (demo mode) | Summary job: passes only if all shards passed |
| End-to-end tests (production mode, no sample opportunities) | `npm run e2e:production-mode` |

**Deploy.** Vercel builds and deploys `main` automatically. Vercel only auto-deploys commits by project members, so the
lead merges every PR (CONTRACT ④). Rollback: promote the previous deployment in Vercel (`docs/operations.md`).

## 7. Data rules

- Real opportunities (`data/opportunities.json`): `official_url`, `verified_on`, `verified_by`, confirmed by a person
  on the official page; every official requirement has `source_text` quoting the official wording; unclear
  requirements use `type: 'manual'` (result unknown). Facts the official page does not state are `null`, never
  filled in. Participation format not stated = `unknown`, not `hybrid`. Full rules: CONTRACT ⑤.
- Team suggestions are `required_for_application: false` and say "Team suggestion"; official items start their
  `source_text` with `Official excerpt: "..."`.
- AI-suggested opportunity information is never used as data without field-by-field human confirmation.
- Samples carry `is_sample: true` and are labelled in the UI; test fixtures use `example.com` and live in test files.
- Sample and placeholder dates are fictional and set far ahead (scenario events: deadline 2028-12-12). `lib/sample-dates.test.ts`
  uses the real clock and fails when one is less than 60 days away: move the dates later (keep weekdays and order, never
  change ids or real records) and update README "Known demo limits". e2e tests must not hard-code a real opportunity that
  has to be open; use `openRealOpportunity` in `e2e/workspace-redesign.spec.ts`.
- Weekly catalog review: `node scripts/opportunities/audit.mjs` (see `scripts/opportunities/README.md`).

## 8. Team workflow rules

- Everyone works on their own branch (one task, one branch, named after the task, e.g. `feat/l2-auth`). Nothing is
  pushed straight to `main`. Changes land by pull request after CI is green; the lead (`Zerune0`) merges, one PR at a
  time, with "Create a merge commit".
- Commit authors are the team members' own git identities. Contributors must be the four team members only: bot PRs
  (Dependabot) are not merged directly; the change is re-created as a team member's own commit and the bot PR is
  closed (`.github/dependabot.yml`, `docs/operations.md`).
- Commit messages and PRs carry no AI attribution (no `Co-Authored-By` lines for AI tools, no "Generated with ...",
  no session links).
- Before every commit / PR: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` all pass; merge the latest
  `main` into your branch before opening a PR.
- PR titles and descriptions are in English.
- `CONTRACT.md` and `lib/types.ts` are shared by everyone: changing them needs the lead's approval (CONTRACT ⑥).
  Editing another owner's area needs that owner's sign-off. New dependencies go through the lead.
- Calling paid APIs or paid services needs the lead's approval and is recorded.
- Supabase auth and security settings, organization invites and redirect URLs are managed by the lead only.
- Engine English in `lib/` is the source; translations are presentation-only adapters in `messages/`; unknown sentences
  stay English with `lang="en"`.
- One working folder per AI session: two sessions switching branches or running servers in one checkout overwrite
  each other (CONTRACT ④).
- UI conventions set by the lead:
  - Keep pages short with step flows: finish a step, hide it, focus the next.
  - Put explanatory paragraphs behind an ⓘ info button (`components/rpg/InfoTip.tsx`); keep only a one-line red-line
    notice visible.
  - Layout fixes are checked on every page and for all 4 sample students, measured by script (see
    `e2e/layout.spec.ts`), not by spot checks.
  - Adventure and Classic views offer the same tasks.

## 9. Open work and pending decisions (as of 2026-12-16)

| Item | Status | Details |
|---|---|---|
| PR #145 (teammate B): "B6: connect adult Passport evidence review to backend" | Draft. Waits on B6 live acceptance against the Supabase dev project (the lead invites B to the Supabase organization and sends the configuration privately) and on B2/B4 real-device checks (needs someone with an iPhone and an Android phone). | `docs/b6-live-acceptance.md` (Chinese), `docs/b2-manual-checklist.md`, `docs/b4-manual-checklist.md` |
| B5 live acceptance | Outcome consent, submission and withdrawal still need a run against a configured test project. | `docs/b-acceptance-2026-12-05.md` |
| Translation gaps | `lib/gap` explanations (about 276 distinct sentences, measured once on 2026-12-09 over the 4 sample students × the catalog; not covered by a test yet) and 7 `findAlternatives` reasons still show in English on zh/es pages. Eligibility, reachability and match sentences are done (PR #166). | `app/map/engine-sentence-coverage.test.ts`, `messages/engine.ts` |
| Accounts and roles plan | Draft, **not approved**; review planned for the week of 2026-12-14. No code until approved. | `docs/plans/accounts-and-roles-plan.md` (Chinese) |
| Reviewer UI for evidence | Open decision. Today evidence review is done by SQL. | `docs/b6-live-acceptance.md` |
| Custom SMTP | Open decision. Supabase's default mail only sends to organization members, so email sign-in cannot open to students yet. | `docs/backend-setup.md` step 5 |
| Before accounts open to real students | Legal review of the draft terms/privacy; backup and retention plan (Supabase Pro keeps daily backups 7 days; 30 days needs PITR or own dumps); Supabase Pro plan ($25/month as of 2026-11-30, needs approval); GitHub required-checks and Dependabot security-update settings. As of this writing every box in the `docs/operations.md` pre-launch checklist is unchecked and `LEGAL_IS_DRAFT` is `true`. The CI file mentions required checks "in the main ruleset", but whether that ruleset is configured is a GitHub setting not visible here. | `docs/operations.md` (Chinese), `lib/auth/legal.ts` |
| Small nits | No regression test for the eligibility badge; a possible brief flash of the Classic-view preview on Quests; `public/icons/compass-16.png` is not referenced anywhere. | — |
| Backlog | Teammate A's grade-range data; WebKit accessibility check; `reviewPublisherRefusal` ordering. | — |

**Not in the repo.** The lead keeps private working notes (progress log, cost and incident records, task briefs) outside the repo; `docs/operations.md` and `docs/backend-setup.md` mention `PROGRESS.md`, which is one of them. Ask the lead (Zerune0) for anything those notes hold, and for access to the Supabase dev project: access is given by organization invite, and the configuration is sent privately, never in a chat or issue.

## 10. Reading order and doc index

Suggested order: this file → [`README.md`](../README.md) (demo path) → [`CONTRACT.md`](../CONTRACT.md) sections for
the area you touch → the docs for that area below. For AI agents: [`AGENTS.md`](../AGENTS.md).

| Document | Purpose | Language | Status |
|---|---|---|---|
| [`README.md`](../README.md) | Overview, demo path, what is live / sample / not built | English | Current (some sections describe the hackathon snapshot) |
| [`CONTRACT.md`](../CONTRACT.md) | Authoritative types, function rules, ownership, branch and data rules, launch contract ⑧, change log | Chinese | Current, authoritative |
| [`AGENTS.md`](../AGENTS.md) | Rules for AI agents | English | Current |
| [`docs/HANDOFF.md`](HANDOFF.md) | This file | English | Current |
| [`docs/backend-setup.md`](backend-setup.md) | Supabase project setup, migration order, test records | English | Current |
| [`docs/operations.md`](operations.md) | Protections, incident response, Sentry setup, backups, pre-launch checklist | Chinese | Current |
| [`docs/b6-live-acceptance.md`](b6-live-acceptance.md) | B6 live test guide: role SQL, review SQL, checks | Chinese | Current (open) |
| [`docs/b2-manual-checklist.md`](b2-manual-checklist.md) | PWA manual acceptance (phones pending) | English | Current (open) |
| [`docs/b4-manual-checklist.md`](b4-manual-checklist.md) | Accessibility manual acceptance (hands-on pending) | English | Current (open) |
| [`docs/b-acceptance-2026-12-05.md`](b-acceptance-2026-12-05.md) | B-area acceptance follow-up and remaining items | English | Record, 2026-12-05 |
| [`docs/a-closeout-2026-12-01.md`](a-closeout-2026-12-01.md) | A1–A6 closeout and handoff | English | Historical record |
| [`docs/a1-ai-assisted-acceptance.md`](a1-ai-assisted-acceptance.md) | Offline AI-assisted intake acceptance | English | Historical record |
| [`docs/a2-completion-2026-12-01.md`](a2-completion-2026-12-01.md) | A2 catalog source review | English | Historical record |
| [`docs/a2-fee-hours-baseline-2026-12-01.md`](a2-fee-hours-baseline-2026-12-01.md) | Fee / hours completeness and reachability baseline | English | Historical record |
| [`docs/catalog-verification-2026-12-01.md`](catalog-verification-2026-12-01.md) | Human-reviewed catalog batches | English | Historical record |
| `docs/*.json` | Raw audit outputs (link audit, A2 audit, Lighthouse PWA) | JSON | Historical record |
| [`docs/ui-qa/modern-arcade-v2/README.md`](ui-qa/modern-arcade-v2/README.md), [`docs/ui-qa/v2.2/README.md`](ui-qa/v2.2/README.md) | Visual QA captures for the UI redesigns | English | Historical record |
| [`docs/product-scope.md`](product-scope.md) | Full product goal (frozen 2026-11-17) | English | Historical: goal, not status |
| [`docs/architecture.md`](architecture.md) | Original design boundaries | English | Historical; current architecture is section 4 here |
| [`docs/decisions.md`](decisions.md) | Early decisions (2026-11-17) | English | Historical |
| [`docs/roadmap.md`](roadmap.md) | Original sequence | English | Historical |
| [`docs/validation.md`](validation.md) | Validation requirements | English | Historical, still useful as a checklist |
| [`docs/privacy-and-evidence.md`](privacy-and-evidence.md) | Privacy and evidence principles | English | Historical; current rules are CONTRACT ⑧ |
| [`docs/plans/accounts-and-roles-plan.md`](plans/accounts-and-roles-plan.md) | Student profile centre + student/organizer split | Chinese | **Draft, not approved** |
| [`messages/README.md`](../messages/README.md) | i18n coverage, conventions, history | English | Current (top), historical (lower sections) |
| [`messages/INVENTORY.md`](../messages/INVENTORY.md), [`messages/organizer-import/README.md`](../messages/organizer-import/README.md) | Literal-text inventory; import translation provenance | English | Records |
| [`tests/README.md`](../tests/README.md) | Placeholder (folder reserved) | English | Current |
| [`lib/intake/README.md`](../lib/intake/README.md) | Dev-only intake tool | English | Current |
| [`scripts/opportunities/README.md`](../scripts/opportunities/README.md) | Weekly catalog audit | English | Current |
| [`data/archive/README.md`](../data/archive/README.md) | How past cycles are archived | English | Current |
| [`app/quests/CORRECTIONS.md`](../app/quests/CORRECTIONS.md) | Correction-report flow (A4) | English | Current |
| [`app/map/DEMO-STORYBOARD.md`](../app/map/DEMO-STORYBOARD.md), [`app/map/PHASE3-HANDOFF.md`](../app/map/PHASE3-HANDOFF.md), [`app/map/P4-HANDOFF.md`](../app/map/P4-HANDOFF.md) | Hackathon-era demo storyboard and UI handoffs | English | Historical |

## 11. Glossary

| Term | Meaning |
|---|---|
| Quest | One opportunity, shown as a quest. |
| Quest Board | `/quests`: the catalog of opportunities with filters. |
| Quest Details | `/quests/[id]`: eligibility, reachability, fit and gaps, questions for the organizer. |
| Quest Journal | `/journal`: the student's tracked quests, four status lines, materials, cross-quest plan. |
| Skill Passport | `/passport`: profile and evidence. |
| Adventure Map | `/map`: routes to one target opportunity, with replay. |
| Adventure / Classic view | Two presentations of the same tasks (game-styled vs plain); same actions in both (`view_preference`). |
| Connect | Quest Creator + Talent Board: local demo at `/connect`, real version at `/connect/cloud` behind a gate. |
| Quest Creator | Where a publisher posts a quest; posted quests are marked user-posted and never "verified". |
| Talent Board | Field-by-field, off-by-default sharing of a student's skills/evidence with publishers. |
| Publisher | An organization posting quests in Connect (sample publishers are fictional). |
| Grant | `ResourceGrant`: organizer support assigned to a student (device, transport, fee, ...); only approved grants resolve barriers; today always simulated. |
| Reachability | Practically within reach given time, cost, transport, devices. Not admission. |
| Gap | What the student still lacks for an opportunity, in five groups (`analyzeGaps`). |
| Route | A sequence of preparation steps toward a target (`planRoutes`). |
| Evidence | A Passport item (project, certificate, ...) with a status (self-reported, attached, reviewed, unverified); evidence can skip route steps. |
| Organizer what-if | `/organizer`: simulate support measures over a scenario with the joint solver and verifier. |
| Baselines A–D | Comparisons for the joint solver: A eligibility only, B student-side planner, C organizer-side planner, D coordinated separate planners (the strong baseline; ties the solver on sample data). |
| Demo mode / production mode | `NEXT_PUBLIC_DEMO_MODE` unset vs `0`/`false` (section 3). |
| L1–L7 | Lead's live-version work packages (CONTRACT ⑧). From the repo: L1 launch contract and demo mode, L2 Supabase accounts and sync, L3 legal drafts, age and consent, L4 security headers, Sentry, Dependabot, operations, L5 Playwright e2e and CI, L6 voluntary outcome summaries. The task books are private; the repo does not describe L7. |
| A1–A6 | Teammate A: A1 intake tool, A2 catalog verification, A3 archive / lifecycle and link audit, A4 correction reports, A5 closing-soon and categories, A6 About / Guide (`docs/a-closeout-2026-12-01.md`). |
| B1–B6 | Teammate B: B1 i18n (en/zh/es), B2 PWA / offline, B3 SVG Adventure Map, B4 accessibility, B5 Journal outcomes, B6 Passport evidence review (`messages/README.md`, `docs/b*-*.md`). |
| C1–C6 | Charles: C1 organizer CSV import, C2 imported-list reports, C3 blind spots, C4 auto-select the scenario containing the loaded sample profile, C5 real Connect, C6 organizer cloud. |
| CONTRACT ①–⑧ | Sections of `CONTRACT.md`: ① types, ② shared functions, ③ ownership, ④ branches, ⑤ data, ⑥ changing the contract, ⑦ local run, ⑧ live-version contract. |

# Opportunity Compass
**A Bridge Between Potential and Opportunity**

Discover Opportunities. Understand the Gap. Grow Through Quests. Take Action.

帮助缺少资源、人脉和专业指导的学生发现真实机会，理解资格、准备差距与现实参与障碍，选择可执行的成长路线，并以技能证据和申请规划采取行动。

> **New here? Read [docs/HANDOFF.md](docs/HANDOFF.md) first.** It is the start-here guide: what is live, what needs a backend switched on, what is sample or not built, how the code is organised, the team rules and the open work. AI agents: see [AGENTS.md](AGENTS.md).

## Project status
**Live demo:** https://opportunity-compass-six.vercel.app (deployed on Vercel from `main`; it builds and runs with no environment variables, see "Deploying" below).

**Built for Bridge The Gap Hacks** (submitted 2026-11-20) and continued since as a live version; the current state is summarised in [docs/HANDOFF.md](docs/HANDOFF.md) and the contract is `CONTRACT.md`. Several sections below were written for the hackathon snapshot and keep their dated counts (for example "as of 2026-11-19"). This is an independent project; no ExamPilot code is included.

### Demo path (about 5 minutes)
Use a fresh browser window (for example a private window), because everything is stored in the browser.

1. Open **Map** and choose "Load Sample student Maya and show the map". This loads the sample profile Maya and opens the sample opportunity "Climate Code Club (sample)": three routes, each checked against her hours, budget and the deadline.
2. Choose **Details and Quest Journal**. The tabs show that every check has a clear answer for Maya: eligibility, practical reachability, seven match reasons and her gaps. Add the opportunity to the Quest Journal.
3. In **Skill Passport**, add evidence (type `project`, skill `python`). Back on the Map, the replay shows what changed and why: a step is now done and the first route needs fewer hours.
4. Open **Organizer**. In Step 1 switch the scenario to "laptop loans and transport support for an in-person opportunity" (the default scenario does not include Maya), then go to Step 2 (results) and Step 3 (baseline comparison) and choose "Write simulated support for the loaded sample profile".
5. Open the linked Quest Details: Maya's equipment barrier is shown as resolved by approved support, labelled Simulated. Then open a real opportunity such as NOAA Hollings: details its official page does not state, such as weekly hours, stay "unknown" with a prompt to ask the organizer.

### Live now
What you can open and use on the live site. Without the optional Supabase settings, all student data stays in this browser's localStorage and there is no sign-in. Accounts, cloud sync, organizer cloud summaries, real Connect and the evidence-review backend are merged but only switch on when the Supabase variables are set, and accounts are not open to students yet (the terms and privacy pages are drafts); see [docs/HANDOFF.md](docs/HANDOFF.md) section 3.

- **Home (`/`)** with the demo steps; every top-level page is reachable from the site navigation or the home page (quest details open from the Quest Board).
- **Quest Board (`/quests`):** the 40 real opportunities in `data/opportunities.json` plus one clearly labelled sample opportunity used for the demo (see "Simulated or sample"), as cards or a Classic table, with filters (collapsed behind a toggle on phones), keyword search, a "closing within 30 days" filter and a fee limit (records with an unstated fee are never treated as free; the page says how many are hidden), filters kept in the page address, saved quests with a side-by-side comparison of the saved ones (facts only, no ranking), and, for verified listings, only the official application link (the source and verification date are on the details page; an out-of-date verification still shows a warning). Sample and locally posted records always name their source.
- **Quest Details (`/quests/[id]`):** split into tabs (Eligibility & reach, Fit & gaps, Ask the organizer, and Other options when there are alternatives or a hard requirement is not met), with "View growth routes" and the Quest Journal above them; the tab is kept in the page address. Official wording is shown as a quote with our note beside it; the official link, who verified it and when, and the note that hours and cost are estimates sit behind a small "Source & verification" toggle. It contains a "Questions to ask the organizer" draft built only from what the engines report as unconfirmed (requirements the organizer has to confirm and facts the record does not state; gaps in the student's own profile are listed separately and never go into the message; nothing is sent and no contact address is invented), plus official eligibility per requirement (Satisfied / Not Satisfied / Unknown, with the quoted official text), match reasons (reasons only, never a score or ranking), five gap groups (knowledge or experience, materials, time and cost, current eligibility limits, unknown info), alternatives shown only when the student is blocked, a "Support received" section, and "Add to my Quest Journal". "Support received" fills when the organizer demo writes simulated support for the loaded sample profile (see "Known demo limits").
- **Adventure Map (`/map`):** 2–3 routes (learning first, practice first, community) with dependencies, hours, cost and whether they finish before the deadline; a Classic View of the same routes; and a replay of Before → What changed → After → Why, stored as plan snapshots (a snapshot is also recorded when evidence is linked to a preparation step). Opening `/map` without an opportunity offers the one-click sample (Maya and the sample opportunity) and a list of all opportunities. Step details show a tag for the kind of reason (read from the planner's fixed sentences, never guessed) and the time, evidence and dependencies as small boxes; in Classic View long text such as reasons and organizer sources opens in a centered card.
- **Skill Passport (`/passport`):** edit your own profile (including an optional date of birth for exact age checks), or load one of 4 clearly labelled sample profiles; add, edit and remove evidence, and link evidence to an opportunity's preparation steps. In Adventure View the saved evidence is shown as an inventory grid; Classic View keeps the plain cards. Both offer exactly the same actions, and switching views keeps an open edit form and anything typed but not yet saved.
- **Quest Journal (`/journal`):** in Adventure View each quest is a quest card and in Classic View a plain card, with the same controls in both; four separate status lines per quest (your application, official eligibility confirmation, the admission decision, participation), corrections and back-dated entries, tasks from the opportunity's preparation steps, application materials stored once and shared between quests, a cross-quest plan (weekly load, conflicts, material reuse), deadline export to a calendar file (.ics), "Print this plan", and section jump links.
- **Your data (`/data`):** see what is stored in this browser, download it as one JSON file, import such a file (it replaces what is stored; no merging), or delete it all. This is a manual backup file, not sync.
- **Organizer what-if (`/organizer`):** a simulation page (see the next section) in three steps (Settings, Results, Compare and apply; the step is kept in the page address, so Back works) that runs the joint solver and the independent verifier on sample scenarios and shows aggregate counts only, never individual students.

Behind these pages are pure functions in `lib/`, all with Vitest tests: `checkEligibility`, `analyzeReachability`, `planRoutes`, `diffRoutes`, `analyzeGaps`, `findAlternatives`, `explainMatch`, `planAcrossOpportunities`, `solveJoint`, `verifyPlan` and `compareBaselines`. `npm test` runs every `lib/**/*.test.ts` and `app/**/*.test.ts` file (on 2026-12-16: 7,624 passed and 16 skipped in 227 files; CI is the reference), including a test that locks the demo case (`lib/demo-maya-case.test.ts`: every check for Maya on the sample opportunity has a clear answer), fairness control tests (`lib/fairness.test.ts`, `lib/fairness-p2.test.ts`, `lib/fairness-p4.test.ts`) showing results do not change when only the school name or display name changes, and an end-to-end engine test of the demo path (`lib/demo-mainline.test.ts`).

Engine additions in this round (rules in `CONTRACT.md`, tests in `lib/engine-p4.test.ts` and `lib/fairness-p4.test.ts`): `planRoutes` can add a "Beginner competition" route when it is given the verified catalog and finds a related hackathon or competition that ends before the target's deadline, and every route step now says how it relates to the target, whether it is an official requirement, a team suggestion or the application itself, and what evidence it produces. `findAlternatives` can add evidence-building steps (`stepping_stone`, always worded as "not a prerequisite") and online options (`remote_option`; for a hybrid target it only says to confirm with the organizer), and `analyzeGaps` reads an opportunity's team requirement when one is recorded. On the 13 opportunities and 4 sample profiles as of 2026-11-19 these appear rarely, and we report that as is: 1 competition route (the sample profile Noor preparing for the Rutgers Newark summer research program is offered HackRare 2027, a rare-disease hackathon in the same field that ends before the Rutgers deadline; because HackRare does not state the hours it takes, the route says it cannot tell yet whether it fits before the deadline, and it notes that travel is not counted), 0 evidence-building steps, 0 online options (the Dan Herbatschek Fellowship is recorded with an unknown participation format because its official pages do not state one), and 1 team requirement (HackRare: teams of 2–5). All three kinds are produced in tests with clearly fictional fixtures. The Adventure Map passes the verified catalog to `planRoutes`, so a competition route would be shown as soon as the catalog contains a fitting competition.

### Simulated or sample
- **Sample profiles:** `data/profiles.json` holds 4 sample profiles (`is_sample: true`, labelled "Sample"): three high-school students and one first-year undergraduate. Each has a short fictional background in Skill Passport that matches its data and leaves unrecorded details unknown.
- **Sample opportunity for the demo:** `sample-climate-code-club-2027`, "Climate Code Club (sample)", is fictional and labelled as such everywhere: its source reads "Sample record (fictional, for the demo)", it shows no official link, and it says "Sample record written …" instead of "Verified". Real official pages leave details such as weekly hours unstated, and those stay unknown; this record is fully specified so that one demo case (Maya) has a clear answer for every check. It is not counted as a verified listing in `npm run metrics`.
- **Organizer side is simulation only.** `/organizer` runs on three sample scenarios (`data/scenarios/device-loan.json`, `data/scenarios/venue-tradeoff.json`, `data/scenarios/shared-support.json`) whose opportunities are clearly marked placeholder events, not real opportunities. `solveJoint` does an exact search over support measures and shared resources and reports honest statuses (OPTIMAL / INFEASIBLE / SEARCH_LIMIT_REACHED / UNSUPPORTED_INPUT); `verifyPlan` re-checks every plan without importing the solver. The page also offers a tradeoff mode with an explicit loss cap, fairness floors based only on self-declared statuses, and a baseline comparison (A eligibility-only, B student-side planner, C organizer-side planner, D coordinated separate planners) against the joint solver. Baselines are deterministic simplifications, not models of any real system. Baseline D is the strong one: a student-side and an organizer-side planner that stay separate but exchange complete information and re-plan until nothing changes; it does not call the joint solver. **On the three sample scenarios D reaches the same result as the joint solver in every case we run**, so on these inputs the joint solver beats A, B and C but not D. All organizer numbers are simulated and are not real-world impact.
- **Organizer support shown to students is simulated.** Support records ("grants") are always stored with `is_sample: true` and shown as "Simulated support". Only approved support resolves a barrier; pending support is shown as not in effect yet. "Reachable" means practically within reach given time, cost, transport and devices; it is not admission.
- **Applying an organizer plan to the student side is a local demo.** On `/organizer`, a plan that is OPTIMAL and passed the independent verifier can be written to the sample profile loaded in this browser as simulated support, and removed again (see "Known demo limits"). It uses a placeholder opportunity, not a real one.

### Not built
- **Connect is a local demo only** (`/connect`). Quest Creator posts a quest as one of four fictional sample publishers; the quest is saved in this browser, always labelled "User-posted · not verified against an official site · Sample", never shown as having an official page, and never used as a verified candidate for competition routes, evidence-building steps or online options. Talent Board lets the student choose, item by item, which skills, interests and evidence (kind and status only, never the title) a sample publisher could see; everything is off by default, can be turned off at once, and the preview shows an anonymous handle with no name, school, age, grade, location or contact details. Stricter defaults apply when the profile is under 18, in grade 12 or below, or has no usable age: sharing needs an extra confirmation, a collaboration note cannot be shared, and sample invitations are held until the student chooses to review them with a trusted adult and cannot be accepted there. The publisher preview is the same either way, so it does not reveal whether those defaults apply. Sample invitations come only from the fictional publishers, are limited to one pending invitation per publisher, and can be declined or blocked (and unblocked). All of this is a demo in one browser: there are no real publishers, no reporting or moderation, and nobody is contacted, so it is not real protection.
- **Barrier summary (`/organizer/barriers`)** shows aggregate counts of (student, opportunity) pairs per barrier type for each sample scenario, taken from the same engines the student pages use. It also breaks the pairs down by unmet or unconfirmed eligibility rule, participation format, team requirement and required application materials still to prepare. It is sample data, not a measure of real need, and with real data these tables would need a minimum group size before showing a number.
- **Reliability metrics for the organizer solver (`npm run metrics`)** print, for the three sample scenarios (26 cases with different budgets, modes and fairness floors): how many plans the solver returned as feasible were rejected by the independent verifier (0 of 40), how the solver compares with exhaustive search (42 cross-checks: 36 with no gap, 6 where both find no feasible plan, 0 with a gap), how often the suggested fairness floors could be met (9 of 13 cases; the other 4 are reported as infeasible and exhaustive search agrees), and whether solving twice gives the same result (26 of 26). These are synthetic scenarios, so the numbers say the algorithm behaves correctly on these inputs and nothing about real-world impact. For Baseline D it prints how often D ties the joint solver (26 of 26 cases; D never did better, which would mean a solver bug) and D's coordination rounds (1 or 2 in every case, because in this protocol the student side hands over its complete report in the first round, so the count reflects the protocol rather than how hard coordination is). Run times are printed but depend on the machine.
- **Reliability metrics for the student-side route planner** are printed by the same command. An independent route checker that does not import the planner re-checks every route for the 4 sample profiles on the 13 verified opportunities (52 pairs, reference date 2026-11-19): dependency order, required preparation, skipped steps backed by evidence, total hours and cost, and every "finishes before the deadline" claim. Of 86 routes, 0 fail any check, and 0 of the 41 routes that claim to finish before the deadline are rejected. Of the 40 pairs not blocked by a hard requirement, 20 have at least one route that finishes in time and 20 can only be reported as unknown, because 68% of the recorded requirements cannot be decided from the profile and the official text alone. The checker does not check budgets (routes carry no structured budget field) or whether a route reported as not feasible could in fact be done in time. When the deadline is the reference date itself, routes, reachability and the cross-quest plan are all reported as unknown, because the exact closing time and time zone are not known; approved support does not change that.
- Organizer support written back to real students (see "Future work"). Only the local demo above exists: simulated support written to a sample profile in this browser, for a placeholder opportunity.
- Everything under "Future work" below.

### Known demo limits
- Whether a student–opportunity pair can come out "reachable" depends on the opportunity record stating its fee, travel expectations and weekly hours. Of the 40 real records (2026-12-02), 10 state a fee (all $0), 24 state whether travel must be self-paid and 2 state weekly hours, and none states both a fee and weekly hours; everything else is `null` (unknown, not guessed).
- As a result, **none of the 4 sample profiles evaluates to "reachable" on any real opportunity** (the labelled sample opportunity above is where the demo shows a fully answered case) (checked for all 52 pairs with `analyzeReachability` and no organizer support, evaluated on 2026-11-19): 30 pairs show "Reachability: Unknown" (missing information) and 22 show "Open barriers" (a hard requirement is not met, or there is an unresolved time or transport barrier). The "barrier resolved by approved support → reachable" step is therefore demonstrated with clearly fictional fixtures in tests and on the organizer page, not on real opportunities.
- 13 of the 40 real records list preparation steps. The 27 records added on 2026-12-01 list none: the online citizen-science projects have no application to prepare, and for the scholarships, internships and competitions no preparation steps were recorded yet, so none was invented. Five of them (DOE SULI, DOE CCI, the Cooke transfer scholarship, NOAA Hollings and NASA Texas Aerospace Scholars) also list the application materials their official pages require, 15 steps in total, each quoting the official wording; route steps built from these are shown as "Stated by the organizer" with that quote, and everything else is shown as our team's suggestion. Transcripts are marked reusable, so the cross-quest plan shows material reuse when two of these quests are in the Journal together; the other eight records have only suggested preparation.
- The last step of the demo, "approved organizer support makes a student reachable", runs end to end as a **local demo on sample data**: load the sample profile Maya in Skill Passport, open `/organizer`, switch to the third scenario ("laptop loans and transport support") in Step 1, and use "Write simulated support for the loaded sample profile" in Step 3. Only a plan that is OPTIMAL and passed the independent verifier can be written, pending measures are never written, every grant is marked simulated, and "Undo" removes exactly what was written. Quest Details for the sample opportunity then changes from "Not reachable right now" to reachable, and back after undo. The opportunity in that scenario is a placeholder (`placeholder-inperson-event`), not a real one: no real opportunity in the catalog states enough facts for this step. Nothing leaves the browser, and this is not how a real organizer would deliver support.
- Pages are covered by the `lib/` and `app/` unit tests and by the Playwright suites in `e2e/` (see "Tests and CI"); hands-on device and screen-reader checks are still pending (`docs/b2-manual-checklist.md`, `docs/b4-manual-checklist.md`). The calendar file has not been tested by importing it into real calendar apps.

All capabilities described below are product goals unless stated otherwise above.

## How AI is used
AI assistants were used while building this project (writing and reviewing code, tests and documents). **The running product does not call any AI model.** Every eligibility result, barrier, route, gap, match reason and organizer plan is produced by the deterministic, tested functions in `lib/`, so the same input always gives the same output, and missing information comes out as "unknown" instead of a guess. Opportunity records are checked by a person against the official page; AI-suggested opportunity details are not used as data.

## Getting started
Requires Node.js >= 20.9 and npm.

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # Vitest (lib/**/*.test.ts and app/**/*.test.ts)
npm run metrics # prints reliability metrics for the organizer solver on the sample scenarios
npm run build
```

## Tests and CI

```bash
npm run lint
npm run typecheck              # tsc --noEmit -p .
npm test                       # unit tests (Vitest)
npx playwright install chromium   # once, before the first e2e run
npm run e2e                    # end-to-end tests (Playwright, e2e/): builds the app, serves it on port 3958
npm run e2e:production-mode    # NEXT_PUBLIC_DEMO_MODE=0 build: no sample opportunities anywhere
```

- `npm run e2e` runs the production build (`next build` + `next start -p 3958`), never `next dev`. It covers the demo main line (`e2e/main-flow.spec.ts`), export / delete / import on `/data` (`e2e/data.spec.ts`), the account page without Supabase (`e2e/account.spec.ts`), and layout checks (`e2e/layout.spec.ts`: every route at 390px and 1280px, for each sample student, in Adventure and Classic view: no horizontal page overflow, no table row where one cell runs to many lines next to a one-line cell, no console errors or CSP violations). It takes about two minutes, plus the build. Problems already reported to their owners are listed in `KNOWN_ISSUES` in `e2e/layout.spec.ts` and show up as notes instead of failures.
- `npm run e2e:production-mode` needs its own build, because `NEXT_PUBLIC_*` values are fixed at build time. It builds into `.next-production-mode` (via `NEXT_DIST_DIR`), so the normal `.next` build is left alone; if you ever build production mode by hand into `.next`, delete `.next` before building the other mode again.
- Account sign-in and sync are not tested end to end (that would need a real Supabase project and inbox); their logic is covered by unit tests in `lib/sync/`.
- GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and every push to `main`: lint, typecheck, unit tests and build; the e2e suite; and the production-mode suite. On failure the Playwright report is attached to the run. Making these checks required before merging is a repository setting (Settings → Branches or Rules), not part of the code.

## Deploying
The app needs no environment variables, database or backend to build and run. Optional variables (demo/production mode, Supabase, Connect cloud, Sentry) are listed in `.env.example` and explained in [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/backend-setup.md](docs/backend-setup.md).

- **Vercel:** import the repository, keep the detected Next.js settings (build command `next build`, Node.js 20.9 or newer) and deploy.
- **Anywhere else:** `npm ci && npm run build && npm start`.

After deploying, open `/`, `/quests`, one quest detail page, `/passport` (load a sample profile), `/map?opp=<opportunity id>`, `/journal`, `/data` and `/organizer`, and confirm each renders.

## Student-first product
1. **Discover:** verified opportunity cards with official links, deadlines, restrictions, source trust and verification dates.
2. **Understand:** distinguish official eligibility (Satisfied / Not Satisfied / Unknown), preparation readiness, and practical reachability.
3. **Grow:** reverse-plan from a real target; compare routes with dependencies, time, cost and resource constraints; adapt when evidence or availability changes.
4. **Evidence:** Skill Passport with self-reported, attached, reviewed and unverified states; explain recommendation changes through decision replay.
5. **Apply:** coordinate multiple opportunities, reuse appropriate materials, maintain a Quest Journal and distinguish preparation, submission, participation and outcomes.

Engine principles (student-side functions in `lib/`):
- Missing or unclear information yields `unknown`, with a prompt to confirm with the official source; the engine does not guess.
- If a hard eligibility requirement is not met, `planRoutes` returns no workaround route — only the reason, quoted official text and next-cycle / same-field hints.
- "Reachable" means practically within reach given time, cost, transport and devices; it is not admission or acceptance.
- Decision functions do not read the student's school name or display name.

Adventure View and Classic View should support equivalent tasks. RPG progress must never create official eligibility requirements or block direct applications.

## Supporting modules
- **Connect:** verified Quest Creator publishing, optional field-level Talent Board sharing and consent-based two-way matching.
- **Organizer Intelligence:** aggregated barrier reports and what-if support scenarios. Shared resources must be included in student reachability calculations without double allocation. (Design goal: today this runs on sample scenarios and an anonymous imported list, and no organizer support reaches a real student; see "Future work".)
- **Verification:** independent feasibility checks, strong baselines, fairness audits and honest solver statuses.

Organizer tools support the student journey; they do not replace it.

## Documentation
Start with [docs/HANDOFF.md](docs/HANDOFF.md); its doc index lists every document with its language and whether it is current or historical. The six files below are the original product plan, written before any code. They describe the full product goal, not what is built.

- [Frozen product scope](docs/product-scope.md)
- [Architecture boundaries](docs/architecture.md)
- [Implementation roadmap](docs/roadmap.md)
- [Validation requirements](docs/validation.md)
- [Privacy and evidence rules](docs/privacy-and-evidence.md)
- [Source and decisions](docs/decisions.md)

## Structure
Stack: Next.js (App Router) + TypeScript + Tailwind + Vitest, deployed on Vercel. Opportunities and sample profiles live in `data/*.json`; student input stays in browser localStorage unless the optional Supabase backend is switched on and the student signs in. The tree below is the hackathon-era core; the full current map is in [docs/HANDOFF.md](docs/HANDOFF.md) section 5.

```text
app/                    Next.js routes:
  page.tsx                /           home and demo path
  quests/                 /quests     Quest Board; /quests/[id] Quest Details
  map/                    /map        Adventure Map, Classic View, recommendation replay
  passport/               /passport   Skill Passport (profile, sample profiles, evidence)
  journal/                /journal    Quest Journal (status lines, tasks, materials, cross-quest plan, .ics, print)
  data/                   /data       Your data: export / import / clear this browser's data
  organizer/              /organizer  What-if page (simulated, sample scenarios) and /organizer/barriers (aggregate barrier summary)
  connect/                /connect    Local demo: Quest Creator and Talent Board with fictional sample publishers
lib/                    Pure decision functions, shared types and storage (tested with Vitest)
  types.ts                shared types
  eligibility/            checkEligibility (incl. exact age from an optional date of birth)
  reachability/           analyzeReachability
  path/                   planRoutes, diffRoutes
  gap/                    analyzeGaps
  match/                  findAlternatives, explainMatch
  planner/                planAcrossOpportunities
  joint/                  solveJoint, verifyPlan, compareBaselines, what-if view model
  journal.ts              Quest Journal events (pure)
  store.ts                localStorage wrapper (profile, evidence, saved quests, grants, journal, materials, snapshots)
  backup.ts               export / import file checks for /data
  calendar.ts             .ics deadline export
  data.ts, validation.ts  validated loading of data/*.json
  tags.ts, format.ts, requirement-timing.ts  shared helpers
components/rpg/         Shared UI components (navigation, quest cards, buttons, status tags)
data/profiles.json      Sample student profiles (4, is_sample: true)
data/opportunities.json Opportunity records: 40 verified + 1 labelled sample (is_sample: true)
data/scenarios/         Simulated organizer scenarios (is_sample: true)
data/examples/          Reserved for clearly synthetic fixtures (currently empty)
tests/                  Reserved for future behavioral tests
docs/                   Product and engineering plans
```

## 后续计划 / Future work
Not built in the four-day competition scope and **not implemented**:
- ~~Accounts and a database~~: since built as optional Supabase accounts and sync (code merged, switched off without the Supabase variables, not yet open to students; see [docs/HANDOFF.md](docs/HANDOFF.md)).
- Real Quest Creator publishing, a real Talent Board and real consent-based two-way connection (today there is only a local demo with fictional publishers). Also not built: reporting and review of posted quests, real rate limits, protection for minors that works across people rather than in one browser, and editing a posted quest.
- Search-node counts for the organizer solver, and budget checks in the student-side route checker.
- **Organizer support written back to real students is not implemented.** What exists today: an organizer can import an anonymous student list (a CSV file read in the browser only; nothing is uploaded or stored on a server), and the joint solver and What-if run on sample scenarios. An organizer plan cannot be delivered to any real student: the imported rows are anonymous and do not link to any student account, and the only write-back is the local demo that writes simulated support to a sample profile for a placeholder opportunity. On the real catalog the solver would currently cover nobody either, because no real opportunity records both an official fee and official weekly hours, so reachability stays "unknown" (or "not reachable" where a hard requirement is not met) whatever support is offered: with every kind of approved support given at once, 0 of the 160 pairs of the 4 sample profiles and the 40 real records came out reachable (checked 2026-12-02). What it would take: students choosing to join a support list for a specific real opportunity (off by default, stating which fields the organizer's solver may use); organizer support measures for that opportunity with a pending / approved status; solving and independent verification over the students who joined, with only an OPTIMAL plan that passes verification allowed to be issued; and writing the resulting grants to those students, with withdrawal, expiry and "no unit given to two students" enforced by database constraints rather than only in the page. Even then, "reachable" would mean practically within reach, not admitted, and simulated results are not real-world impact.
- Integration with real organizer data beyond the anonymous list imported in the browser (all organizer scenarios are sample / simulated).
- AI assistance inside the product (for example organizing opportunity information or wording explanations). It would need a server to hold an API key, which conflicts with the no-backend design, and explanations are currently rule-generated and reproducible.
- Opportunity Blind Spots. With 40 opportunities and no real regional demand data there is nothing honest to report.
- **Postponed until after launch (decided 2026-12-02, not implemented):** real Connect with publisher verification, a review queue, reports and rate limits (Connect is hidden in production mode until there are fixed reviewers), and organizer accounts with cloud aggregation of anonymous results (these depend on accounts, which open only after the terms and privacy policy have been reviewed).
- Impact Measurement based on real users. The Journal now shows a student's own per-stage summary and offers optional, previewed anonymous sharing after consent (B5). The data layer separates self-reported and simulated counts and hides organizer totals below 10 records. Live account-backed sharing and withdrawal still need acceptance against the deployed Supabase project. Counts are what students recorded, not verified outcomes, and an application is not an admission.
- A coordination protocol for Baseline D in which information is exchanged step by step (today the student side reports everything in the first round), and a real opportunity for the organizer scenarios: no verified record states a numeric fee, weekly hours, a travel answer and required devices together, so the shared-support scenario uses the placeholder `placeholder-inperson-event` (a fictional deadline, 2028-12-12, set far ahead so the demo keeps working; `lib/sample-dates.test.ts` fails once any sample date is less than 60 days away, as a reminder to move it later).
- Barrier summary tables on scenarios that exercise them: the team-requirement and required-materials tables are almost all zero because the scenarios use placeholder opportunities; `hackrare-2027` is the only record with a team requirement and no scenario uses it.
- Talent Board: a collaboration note saved before the stricter defaults applied is deleted when the Talent Board opens for such a profile (the page says so; it cannot be restored), so it is never shared again without the student writing a new one; a student cannot block a publisher that has not sent an invitation; there is no reporting.
- Accessibility checks that need a person: print preview with two quests, the reduced-motion setting, and a screen-reader pass have not been accepted yet. Automated checks pass, including an axe-core WCAG A/AA audit in `e2e/accessibility.spec.ts` (see `docs/b4-manual-checklist.md`); the hands-on checks are still pending.
- A drawn, graphical Adventure Map (today the map is a numbered path of steps with route cards).
- ~~Choosing the organizer scenario that contains the loaded sample profile automatically~~: since built (C4, `app/organizer/scenario-choice.ts`).
- ~~Security response headers such as a Content Security Policy~~ and ~~automated UI tests~~: since built (`lib/security/headers.ts`; Playwright suites in `e2e/`).
- More complete opportunity records (fees, travel and weekly hours) so real opportunities can be evaluated as reachable.

## Boundaries
No admission guarantees, AI-invented opportunities, virtual-level eligibility, public ability rankings, mandatory streaks, virtual currency, generalized social network, recruitment ATS or complete course platform. Simulation outputs are not real-world impact evidence.

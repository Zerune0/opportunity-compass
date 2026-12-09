# Multilingual interface (English, 中文, Español)

Status on `release/video` (2026-12-01): every student, organizer and Connect page is translated into Chinese and
Spanish. `en.json`, `zh.json` and `es.json` have the same 3,009 keys (parity and placeholders are tested), and every
zh/es value is a real translation except proper names and codes. B1 manual acceptance (VoiceOver, 200% zoom, real
phones) is still open; see "Required browser acceptance" below.

## Coverage

| Area | Key prefix | Where |
| --- | --- | --- |
| Shell, navigation, home, not-found/error pages, Your data, account, legal notices | `site.`, `home.`, `data.`, `account.`, `backup.` and the original English-text keys | `app/layout.tsx`, `components/rpg/site-language.tsx`, `app/page.tsx`, `app/data/`, `app/account/` |
| Quest Board, details, archive, saved comparison, organizer questions | `quests.` | `app/quests/` |
| Journal (tabs, cards, statuses, plan, materials, calendar, My results) | `journal.` and English-text keys | `app/journal/` |
| Adventure Map (routes, steps, timeline, replay, blocked-route reasons) | `map.` | `app/map/`, `messages/site-engine.ts` |
| Skill Passport (sample students, profile labels, evidence) | `passport.`, `site.` | `app/passport/`, `components/rpg/profile-labels.ts` |
| Organizer What-if, barrier summary (sample and imported list), student bridge | `organizer.` (lib/joint sentences: `organizer.lib.*`) | `app/organizer/`, `app/organizer/sample-text.ts` |
| Organizer import page, imported-list reports, opportunity blind spots, cloud summaries | `import.` | `app/organizer/import/`, `app/organizer/imported/`, `app/organizer/blind-spots/`, `app/organizer/cloud/` |
| Connect (home, Quest Creator, Talent Board, the production "not available yet" notice) | `connect.` | `app/connect/`, `app/connect/text.ts` |

## Conventions

- New keys use a page prefix: `quests.`, `site.`, `home.`, `journal.`, `map.`, `passport.`, `organizer.`, `connect.`,
  `import.` (plus `account.`, `data.`, `backup.` for those pages). Older B1 keys are the English sentence itself;
  keep them, but do not add more.
- Add every key to all three files in the same change, with a real zh and es translation. English values that mirror a
  `lib/` constant (for example `journal.outcomes.disclaimer` = `OUTCOME_PERSONAL_DISCLAIMER`, the `organizer.lib.*`
  and `connect.*` sentences) must stay identical to the constant; tests compare them.
- `lib/` stays English and its output is never rewritten. Its fixed sentences are translated at display time by
  exact or anchored-pattern matching (`messages/engine.ts`, `messages/site-engine.ts`, `messages/engine-match.ts`,
  `app/organizer/sample-text.ts`, `app/connect/text.ts`). A sentence that is not recognised is shown unchanged with
  `lang="en"`; nothing is guessed.
- Catalog data stays in English and is marked `lang="en"` inside translated UI: opportunity titles, organizers,
  summaries, requirement labels, official excerpts, catalog step titles, quoted requirement labels inside translated
  engine sentences, and the sample-publisher names.
- The server always renders English (`<html lang="en">`). After hydration the saved language applies:
  `<html lang>` becomes `zh-Hans` or `es` (`DocumentLanguage`), the tab title follows (`DocumentTitle`), and the
  main navigation landmark is named in that language. Switching language never reloads or remounts the page.
- Stored data keeps its machine values and English markers (for example the Journal task suffix ` (suggested)`), so
  saved Journals and backups work in every language.

## What stays English

- Catalog data and official excerpts (above), and anything a student or organizer typed.
- Page metadata sent by the server (`<title>` before hydration, link previews), including the production-mode
  "Connect is not available yet" metadata.
- Text sent to other people: the organizer question draft and the GitHub correction issue (marked `lang="en"`).
- Machine-readable content: the anonymous outcome preview (JSON), calendar `.ics` files, backup files, select option
  values, codes such as `US` / `CA`.
- Legal documents (English and Chinese; the Spanish page says so).

## Tests

- Key parity and placeholders: `app/site-translation.test.ts`, `app/quests/quests-translation.test.ts`,
  `app/organizer/sample-i18n.test.ts`, `app/connect/i18n.test.ts`; plus page render tests in zh/es that look for
  leftover English UI text (for example `app/organizer/imported/barrier-tables-i18n.test.ts`,
  `app/journal/outcomes-sharing.test.ts`).
- Browser: `e2e/site-language.spec.ts`, `e2e/quests-i18n.spec.ts`, `e2e/organizer-i18n.spec.ts` (html lang, no
  leftover English UI, axe in zh/es).

## History: B1 checkpoint (2026-11-30)

The sections below record the first B1 integration and its checks. Their ownership notes are superseded by the
coverage above.

### Design

- No new dependencies. At this checkpoint `en.json`, `zh.json`, `es.json` contained the same 797 keys.
- `useTranslation()` uses a shared external store. Server/hydration initially use English; after hydration the explicit saved language wins, then English.
- `oc:v1:language` is a UI-only localStorage preference, separate from the shared student data store. Storage exceptions fall back to an in-memory preference. Other tabs receive storage updates.
- Switching language does not reload, change component keys, or replace form trees. Select options retain their original machine-readable values.
- `t(key, values)` interpolates values once. User data, opportunity names, and official excerpts are never passed through the label dictionary. `label(text)` is only for trusted UI labels, with an English fallback while migration is incomplete.
- `T` is a client leaf usable from server components. Language attributes are scoped to translated regions; the root remains English while the rest of the site is being migrated. Full-page language handling belongs in the final root-layout integration.

### Implemented

Navigation labels and language picker; Adventure/Classic hints; dialog Close button; source disclosure labels (official excerpts unchanged); sample map entry; Passport add/edit evidence, profile editor and saved evidence cards; Journal record summary.

Continuation on 2026-11-30 adds:

- B2 PWA shell: an installable manifest, generated compass icons, service-worker registration, and offline status notice. What the worker (`public/sw.js`) stores, in one cache per deploy:
  - **Route shells only, no personal data**: the server HTML for `/`, `/quests`, `/map`, `/passport`, `/journal` and `/data`, plus the `/_next/static` files they reference. Student records live in localStorage and are filled in by the browser after load, so these shells contain no profile, Journal, route or snapshot data. Shells are refreshed network-first on each successful visit.
  - `public/offline.html` (static, no external resources; English/Chinese/Spanish from the saved language choice). Any page that is not stored opens this page offline instead of the homepage; it links to the pages that do work offline.
  - **Public Quest detail pages for saved opportunities only** (saved on the Quest Board or added to the Quest Journal). The page sends that ID list (`SYNC_SAVED_QUESTS`) on load, on route changes, when the tab is hidden and on reconnecting; the worker caches those pages and deletes every other Quest page, so unsaving (or removing from the Journal) removes it. Visited but unsaved Quest pages are not stored.
  - Never stored: query-string URLs, any other page (`/account`, `/admin/*`, `/organizer`, `/connect`, …), client-navigation/RSC requests and requests with an Authorization header.
  - "Delete everything" and restoring a backup on `/data`, and "Sign out and remove my data" on `/account`, call `clearOfflineCaches()` (`lib/pwa-cache.ts`): it deletes this site's caches and sends `CLEAR` to the worker, which deletes again and rebuilds only the empty shells.
  - Versioning: the worker is registered as `/sw.js?v=<NEXT_PUBLIC_SW_VERSION>` (`next.config.ts`: Vercel deployment id, else commit SHA, else build time). Each deploy installs a new worker, and activation deletes every older cache, so old shells and static files do not linger.
  - Offline links use a full navigation so the stored shell can load and browser-held records can be read from local storage after hydration. Phone airplane-mode and Lighthouse checks are pending in `docs/b2-manual-checklist.md`.
- B3 Adventure Map: an SVG route graph with official, suggested, completed, start and destination nodes; dependency edges based on the route data; screen-reader node labels include type and dependencies; arrow-key/Home/End navigation; Enter/Space activation; keyboard-operable zoom controls with a horizontally scrollable map on narrow screens; visible focus; and reduced-motion handling.
- B4 accessibility: recorded focus and diagram support plus a manual checklist. VoiceOver, 200% zoom, keyboard-only end-to-end, reduced-motion device checks, and two-quest print review remain pending in `docs/b4-manual-checklist.md`.
- B5 Journal outcomes: a local-only, self-reported summary with explicit stage separation and an off-by-default sharing notice. Preview/consent/revoke and transmission are still waiting on the L6 contract and storage functions; the preview action remains disabled.
- B6 Passport review: a reviewed-status explanation is available, but reviewer identity/time and the reviewer action are waiting on reviewer authorization and RLS. Students cannot set Reviewed.

- Map route selection, deadline labels, step facts, dependencies, timeline, replay controls and comparison labels in all three languages. Engine-owned fixed step titles are translated; catalog step titles are preserved.
- Sample profile background text and replacement/clear confirmations; evidence linking forms, mismatch warnings and planner result notices.
- Journal headings, entry actions/history, the four independent status lines, voluntary local feedback, materials, cross-quest tables, priority controls, calendar export notices and print controls.
- Fixed-sentence presentation adapters in `messages/engine.ts` for requirements versus optional benefits, evidence coverage, route rationales, budget/deadline notices, and common cross-quest plan/reuse notes. Captured names remain literal; unmatched wording is retained rather than guessed. No stored plan/snapshot or decision-engine data is rewritten.
- Dynamic notices retain message keys or result data so changing language also updates a message that is already visible. Form fields and enum values keep their existing data contract.

### Remaining work / ownership coordination

- B-owned remaining: less-common eligibility/alternative/solver warnings and complex historical replay/conflict explanations still need exact sentence templates. Cross-plan missing-information labels, some current-profile enum summaries, and calendar-file content generated by the lead-owned exporter are still English. Catalog-authored titles and official excerpts intentionally remain original. Do not call this full main-flow translation acceptance.
- The static inventory fell from 702 candidate sites in 38 files to 487 in 25 files. This excludes dynamic strings and does **not** establish complete translation coverage.
- A-owned: Quest Board, quest details, upcoming About/Guide/intake pages.
- Charles-owned: Organizer and Connect pages.
- Lead-owned: homepage, Your data, root metadata/navigation accessible name, upcoming account/legal pages. Coordinate the minimal root-layout integration with the lead.
- Keep default demo mode per L1. L1 currently exposes a **build-time** demo flag: a browser toggle alone cannot safely change server-side catalog lookup. Agree a runtime-mode contract with the lead before adding such a toggle.
- B5 needs the L6 functions, not just the new OutcomeRecord type; B6 needs reviewer authorization and RLS. Do not expose Reviewed as a student-editable option.

### Checks on this continuation (2026-11-30)

- Full Vitest suite: 90 files; 3,106 passed, 3 skipped (`--maxWorkers=1`). Concurrent runs hit existing baseline-D / false-feasibility 5-second timeouts; the final suite was run serially after the build, without changing solver code or its timeout.
- Production build: passed (14 routes); TypeScript and ESLint passed. Commands used the installed package CLI entry points via the bundled Node runtime because this host does not expose `npm` on PATH. Dependencies were restored from the existing lockfile; no dependency/lockfile changes.
- Added tests render feedback, status controls, material and evidence-link forms in en/zh/es; verify machine values, user notes and official excerpts; exercise real Maya plan rationales/common cross-plan notes and unchanged unknown sentences.
- Updated the Journal card-count test to match the semantic attribute regardless of HTML attribute order after adding `lang`.
- Browser smoke checks: isolated headless Google Chrome, production build, 375 × 812 viewport, synthetic Maya profile and Journal data. All three languages rendered `/passport`, `/map?opp=sample-climate-code-club-2027`, `/journal` with document scroll width equal to viewport width; no page exceptions. Chinese/Spanish full-page captures inspected.
- Browser locale detection (zh-CN), explicit es selection/reload persistence, unsaved evidence-title preservation across zh → es and unsaved feedback preservation across es → zh passed. A final-build pass also covered the Chinese Classic map table, translated plan-note dialog, calendar download notice updating after a language switch, and cross-tab language synchronization. This is a targeted smoke check, not manual accessibility acceptance.

## Required browser acceptance before B1 is complete

1. Extend browser language checks to es-MX / unsupported language and explicit English override (locale resolution is unit-tested; zh-CN detection and es persistence have browser coverage).
2. Extend draft-preservation checks to profile edits and all editor variants (evidence-title and feedback drafts passed the browser smoke test; enum values are render-tested).
3. Test blocked localStorage and clearing site preferences. Cross-tab language synchronization passed the browser smoke test.
4. Check official quotes, user notes and submitted evidence are byte-for-byte unchanged.
5. Review every main-flow page at 200% zoom and include all dialogs, live status messages, Classic views and overflow inside individual containers. The three B-owned main pages passed the 375px smoke check; other owners’ pages still need translation integration.
6. VoiceOver, keyboard, reduced motion and two-task print verification remain B4 manual acceptance work.

## Inventory

Run `node messages/audit.cjs`. The inventory lists **candidate literal JSX sites**, not unique translation keys. It excludes dynamic strings and explanation templates, and can include proper names or source content that must stay unchanged. It is not a completeness percentage.

## Organizer import integration (2026-12-01)

All 150 import templates are translated and integrated. See `organizer-import/README.md` for pinned source, integration scope and browser validation.

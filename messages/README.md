# B1 multilingual interface — integration checkpoint

Base: main `3926536` (L1 launch contract present). Branch: `feat/b1-i18n`.
This is a partial implementation for review, **not a completed B1 acceptance**.

## Design

- No new dependencies. `en.json`, `zh.json`, `es.json` contain the same 165 keys.
- `useTranslation()` uses a shared external store. Server/hydration initially use English; after hydration the explicit saved language wins, then the first supported browser language, then English.
- `compass-language` is a UI-only localStorage preference, separate from the shared student data store. Storage exceptions fall back to an in-memory preference. Other tabs receive storage updates.
- Switching language does not reload, change component keys, or replace form trees. Select options retain their original machine-readable values.
- `t(key, values)` interpolates values once. User data, opportunity names, and official excerpts are never passed through the label dictionary. `label(text)` is only for trusted UI labels, with an English fallback while migration is incomplete.
- `T` is a client leaf usable from server components. Language attributes are scoped to translated regions; the root remains English while the rest of the site is being migrated. Full-page language handling belongs in the final root-layout integration.

## Implemented

Navigation labels and language picker; Adventure/Classic hints; dialog Close button; source disclosure labels (official excerpts unchanged); sample map entry; Passport add/edit evidence, profile editor and saved evidence cards; Journal record summary.

## Remaining work / ownership coordination

- B-owned: AdventureMap, RecommendationReplay, SampleProfiles, EvidenceLinks, LinkStepForm, remaining Journal forms/tables and fixed engine-explanation templates. Preserve official quoted text and historical replay snapshots.
- A-owned: Quest Board, quest details, upcoming About/Guide/intake pages.
- Charles-owned: Organizer and Connect pages.
- Lead-owned: homepage, Your data, root metadata/navigation accessible name, upcoming account/legal pages. Coordinate the minimal root-layout integration rather than changing those files in this branch.
- Keep default demo mode per L1. L1 currently exposes a **build-time** demo flag: a browser toggle alone cannot safely change server-side catalog lookup. Agree a runtime-mode contract with the lead before adding such a toggle.
- B5 needs the L6 functions, not just the new OutcomeRecord type; B6 needs reviewer authorization and RLS. Do not expose Reviewed as a student-editable option.

## Checks on this checkpoint

- `npm test`: 88 files, 3093 passed, 3 skipped.
- `npm run build`: passed (14 routes).
- `npx tsc --noEmit`: passed.
- `npm run lint`: passed.
- Tests cover locale precedence, regional locales, fallback, key/placeholder parity and literal interpolation.
- Browser smoke test attempted but **not run**: available Playwright package has no browser binary; browser download returns HTTP 403. Do not treat unsaved-draft preservation, mobile layout or cross-tab behavior as manually verified.

## Required browser acceptance before B1 is complete

1. Fresh browser in zh-CN / es-MX / unsupported language: inspect initial language, reload persistence, explicit English override.
2. Enter an unsaved evidence title and profile edits, switch languages repeatedly; confirm values and selected enum codes are unchanged.
3. Change language in a second tab; test blocked localStorage and clearing site preferences.
4. Check official quotes, user notes and submitted evidence are byte-for-byte unchanged.
5. Review every main-flow page in all three languages at 375px and 200% zoom, including dialog names and live status messages.
6. VoiceOver, keyboard, reduced motion and two-task print verification remain B4 manual acceptance work.

## Inventory

Run `node messages/audit.cjs`. The inventory lists **candidate literal JSX sites**, not unique translation keys. It excludes dynamic strings and explanation templates, and can include proper names or source content that must stay unchanged. It is not a completeness percentage.

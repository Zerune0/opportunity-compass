# B acceptance follow-up — 2026-12-05

Baseline: main `ef741af`, checked on `codex/acceptance-dec05`.

## Completed checks

- Production build completed as part of the Playwright run with demo mode enabled.
- 23 Chromium checks passed across main-flow, organizer-i18n, organizer-import, site-language, and journal-print.
- The main flow covers evidence recording and replay, simulated support write-back, its effect in Quest Details, and undo. This does not establish a real support delivery workflow.
- Imported-list checks cover local processing, removal, rejection of identifying columns, row errors, small-count protection, and C3 blind spots.
- Chinese and Spanish page checks, language switching, narrow Organizer layouts, automated accessibility checks within these suites, and two-quest print layout passed.
- 75 targeted unit checks passed across outcomes-sharing, import translations, blind-spots rendering, and C4 scenario choice.

Commands: Playwright with the five suites listed above and two workers; Vitest with the four files listed above. Both used the existing local runtime at `/private/tmp/oc-bin`. The initial Vitest invocation with the default runtime failed to load a native binding; rerunning with the established runtime passed without dependency changes.

## Remaining acceptance

- B2: actual iPhone and Android installation and airplane-mode checks.
- B4: hands-on screen-reader, complete Tab traversal, OS reduced motion, 200% zoom, and human print-preview acceptance. Automated checks do not sign off these items.
- B5: consent, submission, and withdrawal against a configured test Supabase account. Unit checks do not prove live backend integration.
- B6: current EvidenceItem still has no reviewer identity or review timestamp; an end-to-end reviewer workflow remains dependent on C5.
- Video: the previous recording uses an older branch. Its preparation opportunity and support-bridge opportunity differ, so it must not be described as the same-opportunity journey. A revised recording needs an explicit transition or a genuinely supported common opportunity.

No application changes were needed for the checks in this follow-up. No live-account or real-device acceptance is claimed.

## Follow-up — 2026-12-06

The production build and 13 Chromium checks passed across keyboard-navigation, info-tip, offline, account, and privacy suites (two workers). This covers map/details/Journal keyboard actions, official-link focus, reduced-motion browser emulation, InfoTip Escape/focus return and phone touch emulation, saved-page offline access, cache deletion, exclusion of private profile/Journal/route data from cached document responses, backup round-trip, and legal draft notices.

The account-page check ran without skipping and confirmed “Accounts are not switched on yet” in this local build. Live B5 acceptance therefore still needs a configured test Supabase project and test-account access. See `docs/backend-setup.md`; no credentials were added or requested from a production account.

Actual browser 200% zoom, full Tab traversal without programmatic focus, real-device installation, and assistive-technology acceptance remain pending. No CSS zoom or viewport-width approximation is claimed as browser-zoom acceptance.

### Additional keyboard and reflow probe

A fresh Chromium session traversed Home, Quest Board, Passport, empty Journal, Organizer Import, Your data, and Account using consecutive Tab presses without programmatic focus. Unique focused DOM elements per page: 21, 69, 60, 13, 15, 13, 12. No zero-size focus target or repeated focus on the same DOM element was detected by this probe. An initial label-based identity check conflated different unnamed inputs; DOM-element identity eliminated that false positive.

The same seven pages had no document horizontal overflow with CSS root zoom set to 2 at a 1280 × 900 viewport. This is a supplementary reflow probe, not actual browser-menu zoom acceptance. It does not establish visible focus contrast, correct semantic order, every dialog state, populated Journal navigation, or screen-reader usability. Full interactive keyboard and actual browser zoom sign-off remain pending.

## Expanded local acceptance — 2026-12-06

- All 166 additional Chromium checks passed across student-pages, short-steps, data, quests-i18n, organizer-steps, accessibility, and layout (two workers, 3.5 minutes). These ran against the existing production build used above; the automatic build launcher could not find npm in the current environment, so Next was started directly and reused explicitly.
- Together with the prior 36 checks, all 202 default-mode browser checks have now passed across the recorded runs on this baseline. Production-mode configuration was not rerun in this follow-up.
- Full Vitest: 151 files passed, 2 skipped; 4,024 tests passed, 16 skipped. Skipped files are the real Supabase sync and outcomes integrations, which require a configured test environment.
- TypeScript passed. ESLint passed with `--ignore-pattern 'tmp/**'`. Unscoped ESLint reported 19 require-import style errors only in ignored, local recording/probe scripts under tmp; no application-source lint error was reported.
- No application fix was required by these checks. Actual browser zoom, visual focus-order review, assistive technology and phone acceptance remain open; these results must not be converted into those manual sign-offs.

## Production-mode and interactive follow-up

The separate `NEXT_PUBLIC_DEMO_MODE=0` production build passed. Of 39 production-mode browser checks, 38 initially passed; the board test incorrectly expected all 40 real catalog entries to remain active after deadlines. The actual board correctly showed 38. Updated the test to partition real opportunities using the browser's local date, verify every active link, exclude archived links from the board, verify archived links in the archive, and exclude samples on both pages. All 12 production-mode behavior tests then passed; the other 27 accessibility checks had already passed unchanged.

An interactive in-app-browser check confirmed loading Maya moves focus to Current profile, the next Tab reaches Edit your profile with a visible amber focus outline, Enter expands the form, and the next Tab enters Grade. This is a scoped visual interaction check, not complete keyboard acceptance.

Native Chrome control was denied by the computer-use permission gate. Actual Chrome-menu zoom and native print/VoiceOver checks were not performed. The in-app browser does not provide the same native controls. The video script has been corrected to explicitly transition from Climate Code Club to the separate sample coding workshop and to use the latest route and Journal tabs; a newly rendered video is not yet delivered.

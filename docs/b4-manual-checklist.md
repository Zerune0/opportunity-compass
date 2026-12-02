# B4 accessibility manual acceptance record

Status: checklist prepared; hands-on checks are pending. Do not report these checks as passed until performed on the named assistive technology or device.

| Check | Device / mode | Result | Evidence / follow-up |
|---|---|---|---|
| Keyboard-only student main flow | Desktop browser, keyboard only | Pending | Start at Quest Board; open details; use Map; add Passport evidence; record Journal status. Verify visible focus, no trap, direct official application remains reachable. |
| VoiceOver student main flow | macOS Safari VoiceOver | Pending | Record headings, landmarks, names/states, dialogs, announcements and any confusing navigation. |
| VoiceOver on phone | iPhone Safari VoiceOver | Pending | Repeat core flow and inspect route SVG names, order and details activation. |
| Reduced motion | OS setting enabled | Pending | Map SVG has no transition; verify all remaining animation and scrolling behavior. |
| Journal print | Two active quests, print preview | Pending | Check cross-plan schedule, both quest titles, legible tables, no clipped text. |
| 200% zoom | Desktop browser | Pending | Check each primary flow, dialogs and narrow panels for clipped content or keyboard-only hidden controls. |

Automated viewport smoke test passed for Passport, Adventure Map and Journal at 375 CSS pixels. It does not replace these manual checks.

## Automated WCAG check — 2026-12-01

Playwright Chromium ran `e2e/accessibility.spec.ts` against the local production build. All 109 scenarios passed the axe-core WCAG 2.0/2.1 A and AA checks for serious and critical violations. The scenarios cover the main routes at desktop and 390 px widths, Adventure and Classic views, Chinese text, Quest Details tabs, the import page, and both imported-list reports with 50 synthetic rows. No serious or critical axe violation was reported. This is automated evidence only; the six hands-on checks above remain pending until performed on the named device or assistive technology.

Follow-up: the Passport Reviewed status explanation was moved outside its parent paragraph in both views so the HTML structure is valid. Passport checks were rerun after this change.

## Keyboard regression check — 2026-12-01

The production-build Chromium test in `e2e/keyboard-navigation.spec.ts` passed. With keyboard keys it loads the sample map, moves from the start node to the first preparation step, opens that step's details and confirms focus reaches its summary, opens Quest Details, and switches to the Fit & gaps tab with ArrowRight. It then adds the sample quest to Journal, opens the application status line's Record disclosure and records a submission, opens Passport and saves evidence using keyboard activation. A separate real-opportunity page check confirms the official application link can receive keyboard focus and has an HTTPS destination. The test moves focus directly to named controls, so the full Tab order, visible focus, traps and screen-reader behavior still need a hands-on pass.

## Reduced-motion browser check — 2026-12-01

With Chromium's `prefers-reduced-motion: reduce` emulation, the same production-build test confirmed that the Map heading's cursor animation is disabled and an SVG map node has no animation and a transition of at most 0.01 ms. This is browser emulation, not an OS-setting or screen-reader acceptance pass; the manual reduced-motion row remains pending.

## Two-quest print layout check — 2026-12-01

The production-build Chromium test in `e2e/journal-print.spec.ts` added two quests for the sample student, opened the Plan across quests tab, switched Journal to print media at a 794 CSS-pixel page width, and confirmed that both opportunity titles, the cross-quest plan and the weekly-load table remain present. The page, both tables and their cells had no horizontal overflow. This is a layout regression check; a human print-preview review for legibility and page breaks remains pending.

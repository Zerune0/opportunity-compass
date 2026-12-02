# B2 PWA manual acceptance record

Status: implementation, production build, desktop offline browser checks, and Lighthouse PWA audit pass. Phone acceptance remains pending.

| Check | Device / mode | Result | Evidence / follow-up |
|---|---|---|---|
| Install prompt is optional and app can be added to the home screen | iPhone Safari and Android Chrome | Pending | Confirm there is no forced install prompt; record install behavior per browser. |
| Main pages open in airplane mode after an online visit | Phone, airplane mode | Pending | Visit Home, Quest Board, a saved opportunity detail, Map, Passport and Journal once; then enable airplane mode and open each again. |
| Previously viewed opportunity detail is available offline | Phone, airplane mode | Pending | Confirm the cached public catalog page opens and stale content is identified as offline. |
| Student data is not in Cache Storage or server responses | Browser storage inspection | Partial | Automated profile, Journal-note and route-snapshot checks passed; inspect authenticated responses before sign-off. |
| PWA installability checks | Lighthouse 11.7.1 (mobile emulation, headless Chrome on desktop) | Passed | Local production build scored 100/100 on the PWA category. See [audit JSON](b2-lighthouse-pwa-2026-12-01.json). Real-phone installation remains a separate pending check. |

## Desktop browser check — 2026-12-01

Isolated headless Google Chrome, 375 × 812 viewport, production server. After one online Home visit and service-worker readiness, browser networking was disabled. Hard navigation to Home, Quest Board, Passport, Journal and Map succeeded; each rendered its heading and offline banner. This does not establish phone installation, saved-detail caching, Lighthouse acceptance or authenticated-cache safety. Map query restoration was subsequently implemented and compiled; its offline behavior still needs a fresh browser check.

Follow-up: with a synthetic Maya profile, offline navigation to `/map?opp=sample-climate-code-club-2027` rendered the selected route. ArrowDown moved to the first preparation node; Enter opened its details and moved focus to SUMMARY. Document width stayed within the 375-pixel viewport. These are desktop Chrome emulation results, not iPhone or VoiceOver acceptance.

Saved-detail follow-up: isolated desktop Chrome preloaded one saved sample opportunity from Home, including the detail page's scripts. With network disabled, first navigation to its detail URL rendered the full opportunity, requirements and offline banner. Initial title assertion timed out because rendered heading text was uppercase; inspected page content confirmed successful hydration. Background Next.js prefetch requests still fail offline; these did not prevent the hard-navigation flow.

Privacy follow-up: a production-build Chromium test put distinct synthetic markers in the local student profile, a saved Journal note and a saved route snapshot, visited Home, Quest Board, a saved opportunity, Map, Passport and Journal, then inspected those document responses and every Cache Storage body. None of the markers appeared in the responses or cache. Account-backed responses remain to be checked.

## Lighthouse PWA audit — 2026-12-01

Lighthouse 11.7.1 audited the local production build at `http://localhost:3010/` in headless Chrome with mobile emulation (412 × 823). The first audit scored 75/100: the manifest and service worker met installability requirements, but the page did not set a theme color and the manifest did not identify a maskable icon. After adding the viewport theme color and marking the existing 512 px icon as maskable, the same audit scored 100/100. The [final JSON report](b2-lighthouse-pwa-2026-12-01.json) records the PWA audits: six automated audits pass; three manual audits are not scored. Lighthouse removed the PWA category in version 12, so this score comes from the retired category in the pinned 11.7.1 release. This emulated audit does not establish iPhone or Android home-screen behavior.

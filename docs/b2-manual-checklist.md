# B2 PWA manual acceptance record

Status: implementation and production build are ready for device checks; phone and Lighthouse acceptance are pending.

| Check | Device / mode | Result | Evidence / follow-up |
|---|---|---|---|
| Install prompt is optional and app can be added to the home screen | iPhone Safari and Android Chrome | Pending | Confirm there is no forced install prompt; record install behavior per browser. |
| Main pages open in airplane mode after an online visit | Phone, airplane mode | Pending | Visit Home, Quest Board, a saved opportunity detail, Map, Passport and Journal once; then enable airplane mode and open each again. |
| Previously viewed opportunity detail is available offline | Phone, airplane mode | Pending | Confirm the cached public catalog page opens and stale content is identified as offline. |
| Student data is not in Cache Storage or server responses | Browser storage inspection | Pending | Inspect Cache Storage entries and request/response content; confirm profile, notes, routes and snapshots remain in local storage only. |
| PWA installability checks | Lighthouse | Pending | Run Lighthouse PWA checks on the production build and attach the report. |

## Desktop browser check — 2026-12-01

Isolated headless Google Chrome, 375 × 812 viewport, production server. After one online Home visit and service-worker readiness, browser networking was disabled. Hard navigation to Home, Quest Board, Passport, Journal and Map succeeded; each rendered its heading and offline banner. This does not establish phone installation, saved-detail caching, Lighthouse acceptance or authenticated-cache safety. Map query restoration was subsequently implemented and compiled; its offline behavior still needs a fresh browser check.

Follow-up: with a synthetic Maya profile, offline navigation to `/map?opp=sample-climate-code-club-2027` rendered the selected route. ArrowDown moved to the first preparation node; Enter opened its details and moved focus to SUMMARY. Document width stayed within the 375-pixel viewport. These are desktop Chrome emulation results, not iPhone or VoiceOver acceptance.

Saved-detail follow-up: isolated desktop Chrome preloaded one saved sample opportunity from Home, including the detail page's scripts. With network disabled, first navigation to its detail URL rendered the full opportunity, requirements and offline banner. Initial title assertion timed out because rendered heading text was uppercase; inspected page content confirmed successful hydration. Background Next.js prefetch requests still fail offline; these did not prevent the hard-navigation flow.

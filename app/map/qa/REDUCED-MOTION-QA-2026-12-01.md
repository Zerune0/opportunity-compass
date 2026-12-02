# Adventure Map reduced-motion check — 2026-12-01

- Time: 17:10 EST.
- Environment: macOS, Playwright Chromium headless, 1280×900 viewport, production Turbopack build. Browser preference emulated as `prefers-reduced-motion: reduce`.
- Path: Open Map, load sample student Maya, and display the Adventure Map.
- Result: Browser reported the reduced-motion preference as active. Across the rendered page, no element had an active CSS animation or transition (`animation-name`/duration and `transition-property`/duration checks both found 0). The map remained visible.
- Evidence: [Map screenshot](reduced-motion-map-2026-12-01.png).
- Limit: This is a browser automation check. A person still needs to repeat it with the operating system's actual reduced-motion setting; this record is not a complete B4 manual sign-off.

# Organizer import translations

Source: PR #118, commit `0e0d42e6803b85ca1b1a2e1d46ae8c6d60eaaf2b`.

All 150 keys are integrated in `messages/en.json`, `zh.json`, and `es.json`. The `en.json` in this directory is the pinned source snapshot for provenance. The English templates are unchanged.

The import page uses `app/organizer/import/use-import-text.ts` for the shared language store. The server-safe `text.ts` keeps metadata and pure helpers independent of client hooks. Organizer production entry notices use translated T leaves. Metadata remains English, consistent with the existing site metadata policy.

Validation: 189 upstream import tests plus 6 translation-contract tests passed. Production build and scoped lint passed. Isolated desktop Chrome at 375 × 812 verified Chinese-to-Spanish row error translation with unchanged uploaded values, successful imported-list retention across language switches, no page overflow, and no page exceptions. This is not a VoiceOver or real-phone acceptance.

Only the import module and required entry-page changes were incorporated from the pinned PR. No PR was merged, committed, pushed or published. Upstream shared-type/storage questions remain outside this integration.

Final regression: 99 test files passed, 3,301 tests passed and 3 skipped. TypeScript and whitespace checks also passed after integration.

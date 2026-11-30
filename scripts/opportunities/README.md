# Weekly catalog review

Run from the repository root with a reference date chosen by the reviewer:

```sh
node scripts/opportunities/audit.mjs --today 2026-11-30
node scripts/opportunities/audit.mjs --today 2026-11-30 --check-links
node --test scripts/opportunities/audit.test.mjs
```

The JSON has three lists: recorded deadlines today through day 30 inclusive, verification older than 30 days (also missing/invalid/future dates), and official links needing review. Sample and local user-posted records are excluded. Exactly 30 days old is not yet stale.

Without `--check-links`, every real URL is explicitly `not_checked`. With it, at most four GET requests run concurrently with an eight-second timeout each. 404/410 are `http_missing`; authorization/bot blocks, other HTTP failures and network/timeouts are `unverified`. HTTP 200 does not verify actual tasks or applications. Nothing automatically marks an opportunity ended, updates verification dates, changes catalog data or sends a team message.

Copy the report into the weekly team thread and have a human open the official sources. Update evidence, dates and `verified_by` only after that review. The script is an on-demand command; no hosted weekly scheduler is configured in this PR.

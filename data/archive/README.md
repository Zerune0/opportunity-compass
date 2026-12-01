# Recorded application cycles

Past deadlines are archived automatically at `/quests/archive` using the visitor's local calendar date. `app/quests/catalog-lifecycle.ts` uses the shared `OpportunityStatus` contract: archived only when a valid recorded deadline is earlier than a valid reference date. Today remains active because exact closing times and time zones are not modeled. Unknown and invalid dates are not evidence that a cycle has closed.

The canonical records stay in `data/opportunities.json`. The Board hides archived cycles; archive and details can still resolve the same IDs. Nothing deletes saved IDs, Journal entries, material links or history. No physical move or automatic yearly date rollover is performed. New-cycle dates require fresh official evidence and human verification.

Weekly review: run `node scripts/opportunities/audit.mjs --today YYYY-MM-DD --check-links` from the repository root. Copy its three lists into the team review thread manually. A failed automated request is only a review signal, never proof that an opportunity ended. See the script README for offline and test commands.

Journal card closed-deadline badges belong to teammate B's `app/journal/` and are a separate integration step: call `opportunityStatus(opportunity, today)` and show `Recorded deadline passed` when archived; retain the entry and actions. This PR does not edit B's files or claim that badge integration is complete.

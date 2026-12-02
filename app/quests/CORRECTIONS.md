# Opportunity information corrections (A4)

Official catalog detail pages expose a collapsed field + explanation form. It prepares a public GitHub issue URL and preview, with no fetch, localStorage write, automatic submission or fake receipt. Editing invalidates the prepared draft; changing opportunity IDs remounts the panel. Samples and local user posts do not get an official-catalog correction link.

Only the opportunity ID/title/official URL and the explicitly entered field/note are selected. No profile, evidence, grants, Journal entry, email or account is automatically included. Users are told the destination is public and not to include personal records. GitHub can require authentication to submit even though this site does not require sign-in to prepare a report. Preparing a draft is not a verified catalog correction.

## Backend integration still required

L2 account/sync functionality does not supply a correction queue API/table/RLS contract on this base. The lead owns Supabase/auth/shared types. No queue is simulated in localStorage and nothing is written to an invented backend. Logged-in visitors currently use the same public draft workflow. Before private reports can be accepted, the lead must provide the authorized submission/read-review endpoint, input limits, anti-abuse controls, reviewer access and a retention/privacy contract. A can then wire the form to it and test actual success/failure responses. This PR completes the anonymous fallback only, not that queue.

## Proposed contract for lead acceptance

These are reviewable proposals, not an implemented endpoint or approved schema.
Current main `f667264` still has no private queue contract.

Propose `POST /api/opportunity-corrections` on the same origin:

```json
{"opportunity_id":"existing-official-catalog-id","field":"deadline","explanation":"The official page appears to give a different deadline."}
```

- Authenticate server-side through the approved session/account flow. Reject
  extra body keys; never accept a client account ID, role, status or review date.
  Resolve title/official URL from the server catalog, excluding unknown, sample
  and user-posted IDs. `field` must be an own property of `correctionFields`.
- Preserve 10-1,000 trimmed explanation characters; propose a 16 KiB total body
  cap. The lead must approve limits and the actual anti-abuse threshold. Enforce
  same-origin/CSRF protection for the chosen session model. No secret or service
  key enters the browser. Do not attach Passport, Journal, evidence, email, school,
  location or profile JSON. Render explanations as text, not markup.
- Only after durable creation return `201` with a receipt ID and `status: pending`.
  Proposed failures: `400` invalid input, `401` no session, `403` denied by policy,
  `429` rate limit with Retry-After, `503` queue unavailable. A retains an in-memory
  draft on failure; no silent fallback publishes a private note on GitHub.
- Propose `GET /api/admin/opportunity-corrections` with bounded cursor pagination
  and status filter. Server-verified review roles and RLS must prevent students,
  organizers and publishers from reading others' reports or changing status.
  The lead must define submitter receipt access/deletion, retention, account
  deletion and privacy-policy behavior. No retention period is invented here.
  Logs must not copy note bodies or student records.

Once implemented, A's acceptance covers successful durable receipt; missing or
expired sessions; unauthorized direct listing/status changes; unknown IDs and
fields; privileged extra keys; excessive text/body size; rate limits; offline and
server failures retaining drafts; markup remaining text; no attached profile;
and no automatic public fallback. The lead supplies a non-production fixture
and accepted request/receipt/error/role contract before real calls are wired.

Lead action: approve or implement the above in the owned backend/auth/RLS/shared
contract and send A the accepted interface. A4 private integration remains
blocked until then. The tested public unsent-draft fallback remains available.

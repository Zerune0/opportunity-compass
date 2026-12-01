# Opportunity information corrections (A4)

Official catalog detail pages expose a collapsed field + explanation form. It prepares a public GitHub issue URL and preview, with no fetch, localStorage write, automatic submission or fake receipt. Editing invalidates the prepared draft; changing opportunity IDs remounts the panel. Samples and local user posts do not get an official-catalog correction link.

Only the opportunity ID/title/official URL and the explicitly entered field/note are selected. No profile, evidence, grants, Journal entry, email or account is automatically included. Users are told the destination is public and not to include personal records. GitHub can require authentication to submit even though this site does not require sign-in to prepare a report. Preparing a draft is not a verified catalog correction.

## Backend integration still required

L2 account/sync functionality does not supply a correction queue API/table/RLS contract on this base. The lead owns Supabase/auth/shared types. No queue is simulated in localStorage and nothing is written to an invented backend. Logged-in visitors currently use the same public draft workflow. Before private reports can be accepted, the lead must provide the authorized submission/read-review endpoint, input limits, anti-abuse controls, reviewer access and a retention/privacy contract. A can then wire the form to it and test actual success/failure responses. This PR completes the anonymous fallback only, not that queue.

# Backend setup (Supabase)

Accounts and cloud sync (launch task L2) are switched off until the two Supabase variables are set. Without them the site works exactly as before: no sign-in, everything stays in the browser.

## 1. Create the project (owner: Zerune0)

1. Create a Supabase project. The Free plan is enough for development and a small test; it has no automatic backups and pauses after a week without activity. Before opening accounts to real students, move to a paid plan with daily backups and record the cost in `PROGRESS.md` (as of 2026-11-30 the Pro plan starts at $25/month; check the current price).
2. In the SQL editor, run every file in `supabase/migrations/` in this order:
   1. `0001_accounts_and_student_store.sql`
   2. `0002_explicit_grants.sql`
   3. `0003_outcome_submissions.sql`
   4. `connect_0001_publishers_and_quests.sql`
   5. `connect_0002_talent_and_invitations.sql`
   6. `connect_0003_reports.sql`
   7. `connect_0004_reasons_and_guards.sql`
   8. `evidence_review_0001_requests_and_reviews.sql`
   9. `organizer_0001_teams_and_summaries.sql`
   10. `organizer_0002_outcome_stats.sql`

   Each file can be run again without error. The `organizer_*` files also work without the `connect_*` files. After restoring a backup or running with triggers off, re-run `organizer_0001` (its end has a clean-up block). **After re-running any of `connect_0001`–`connect_0003`, run `connect_0004` again**: the older files bring back the old review functions and the old `connect_limit`, and then every new draft is refused with `draft_limit`. `evidence_review_0001` (evidence review, B6) needs the `connect_*` files and runs after `connect_0004`; **after re-running any `connect_*` file, run `evidence_review_0001` again** (re-running `connect_0001` brings back the old read policy on the review log; a second policy still hides evidence-review rows, but the file should be the last word). To put `connect_0004` live, merge the code first, then run the file as one script, with the Connect gate still closed. When creating the project, the "Grant API access to new tables automatically" box can stay unticked: the migrations grant exactly what the site needs either way.
3. Authentication → Providers: keep **Email** on (sign-in links, no passwords). Google sign-in is optional.
4. Authentication → URL configuration: set the Site URL to the live address and add `https://<live address>/account` and `http://localhost:3000/account` to the redirect URLs.

5. Sign-in emails: the built-in email service is for testing only (a few emails per hour). Before inviting students, set up custom SMTP (Authentication → Emails → SMTP Settings) and add the code to the "Magic link or OTP" and "Confirm sign up" templates, for example `<p>Or enter this code: <strong>{{ .Token }}</strong></p>`. School email systems often open links to scan them, which uses up the one-time link; the code on /account still works.

## 2. Connect the site

Set these in Vercel (Project → Settings → Environment Variables) and in `.env.local` for local development (see `.env.example`):

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **publishable** key (`sb_publishable_…`, Settings → API Keys) or the legacy anon key; never a secret / service_role key |
| `NEXT_PUBLIC_CONNECT_CLOUD` | optional. `1` opens the Connect cloud pages under `/connect/cloud` (needs the two values above and the `connect_*` migrations). Leave unset until reviewers have the `reviewer` role; without it every `/connect/cloud` route shows "Connect is not available yet" and makes no request. The cloud pages read lists in pages of 500: keep the project's API "Max rows" setting (Settings → API) at 500 or more. |

Redeploy without the build cache after changing variables (see CONTRACT ⑧).

## 3. Check before inviting anyone

- Sign in with two different emails in two browsers: each account sees only its own data.
- Try to create an account with a birth month that makes you 12: it is refused.
- Delete an account: its rows in `accounts`, `consents`, `student_store` and `outcome_submissions` are gone.
- The Terms and Privacy pages still say "draft". **Do not open accounts to students until a lawyer or school counsel has reviewed them** (task L3), then set `LEGAL_IS_DRAFT` to `false` in `lib/auth/legal.ts` and change the versions.

## Test record (2026-11-30, project opportunity-compass-dev, free tier)

Run in the SQL editor as one rolled-back block with two simulated accounts (A 13–17, B 18+) and the anon role; all 17 checks passed:
account creation; age group cannot be changed; a write and a conditional update by revision; a stale-revision update changes nothing; revision cannot be written; consent cannot be backdated; withdrawal date set by the database; a withdrawal cannot be undone; under 13 refused; B sees none of A's data, cannot update it or insert rows for A; anon cannot read or call the account functions; `delete_my_account()` removes the sign-in user and all of A's rows.

Not yet tested end to end in the browser: email sign-in. The built-in email service sends one-time links; a link only works in the browser that asked for it, and some email systems open links to scan them. Test the full browser flow after custom SMTP is set up (step 5).

## Two-device sync test against the real database (2026-11-30)

`lib/sync/integration.supabase.test.ts` (skipped unless `SUPABASE_INTEGRATION=1`) signs in with Supabase anonymous sign-in (no email or password), uses the same account on two simulated browsers with their own storage, and checks: data entered on A reaches B; edits made while one browser was offline are kept and reach the other; a conflict is reported instead of overwriting; a deletion syncs; a write based on an old revision is refused; sensitive fields and route plans stay local without consent; a second account cannot read or change the rows. All 7 passed after one fix (a key that a browser had only downloaded was treated as "changed here", causing false conflicts and blocking deletions; now covered by a unit test in `lib/sync/client.test.ts`). The test deletes its accounts with `delete_my_account()`; afterwards the project had 0 anonymous users, accounts, consents and student_store rows.

To run it again: switch on Authentication → Sign In / Providers → "Allow anonymous sign-ins", run
`SUPABASE_INTEGRATION=1 NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… npx vitest run lib/sync/integration.supabase.test.ts`,
then switch anonymous sign-ins off again. Never leave anonymous sign-ins on in a project used by students.

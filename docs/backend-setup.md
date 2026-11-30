# Backend setup (Supabase)

Accounts and cloud sync (launch task L2) are switched off until the two Supabase variables are set. Without them the site works exactly as before: no sign-in, everything stays in the browser.

## 1. Create the project (owner: Zerune0)

1. Create a Supabase project. The Free plan is enough for development and a small test; it has no automatic backups and pauses after a week without activity. Before opening accounts to real students, move to a paid plan with daily backups and record the cost in `PROGRESS.md` (as of 2026-11-30 the Pro plan starts at $25/month; check the current price).
2. In the SQL editor, run every file in `supabase/migrations/` in order (`0001_accounts_and_student_store.sql`, then `0002_explicit_grants.sql`). When creating the project, the "Grant API access to new tables automatically" box can stay unticked: `0002` grants exactly what the site needs either way.
3. Authentication → Providers: keep **Email** on (sign-in links, no passwords). Google sign-in is optional.
4. Authentication → URL configuration: set the Site URL to the live address and add `https://<live address>/account` and `http://localhost:3000/account` to the redirect URLs.

## 2. Connect the site

Set these in Vercel (Project → Settings → Environment Variables) and in `.env.local` for local development (see `.env.example`):

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | the project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the public anon key (never the service_role key) |

Redeploy without the build cache after changing variables (see CONTRACT ⑧).

## 3. Check before inviting anyone

- Sign in with two different emails in two browsers: each account sees only its own data.
- Try to create an account with a birth month that makes you 12: it is refused.
- Delete an account: its rows in `accounts`, `consents` and `student_store` are gone.
- The Terms and Privacy pages still say "draft". **Do not open accounts to students until a lawyer or school counsel has reviewed them** (task L3), then set `LEGAL_IS_DRAFT` to `false` in `lib/auth/legal.ts` and change the versions.

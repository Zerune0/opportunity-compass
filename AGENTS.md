# If you are an AI agent working in this repo

## Read first, in this order

1. [`docs/HANDOFF.md`](docs/HANDOFF.md): what the project is, what is live, architecture, rules, open work.
2. [`CONTRACT.md`](CONTRACT.md) (Chinese): the sections for the area you touch. It is authoritative for types,
   function rules, directory ownership (③), branches (④) and data (⑤, ⑧).
3. The docs for that area, listed in the doc index of `docs/HANDOFF.md`.
4. The Next.js note below before writing any Next.js code.

## Hard rules

- Opportunities must be real: official link, verification date, confirmed by a person on the official page. Never add
  or change opportunity facts from AI output or memory.
- Unknown stays `unknown`, with a prompt to confirm with the organizer. Never guess or fill in a missing fact.
- Label samples: `is_sample: true` in data, "Sample" / "Simulated" in the UI. Never present simulated results as real
  impact. Reachable is not admitted.
- No leaderboards, loot boxes or daily check-ins. Game progress never locks a real opportunity.
- No AI in decisions. Eligibility, reachability, routes, gaps, matching and solving are pure, deterministic,
  tested functions in `lib/`. The product calls no AI model; never add one to a decision, and add none anywhere without the lead's approval.
- Results must not depend on school name or display name. Keep the fairness tests passing.
- Never commit secrets or put them in chat, issues or PRs. Keys only in `.env` / `.env.local` (gitignored) and Vercel. Never read
  `.env.local` unless the user asks.
- Only edit files your task allows and your area owns (CONTRACT ③). Do not change `CONTRACT.md` or `lib/types.ts`
  without the lead's approval. Stop and report a conflict instead of changing a shared convention.
- Do not call paid APIs or services, and do not change Supabase auth/security settings, invites or redirect URLs.
- Engine English in `lib/` is the source. Translate only in `messages/` adapters; unrecognised sentences stay English
  with `lang="en"`.
- Work on a branch, never on `main`. Do not push or open PRs unless the user asks. Do not change git config.
- Commit messages and PRs: no `Co-Authored-By` for AI tools, no "Generated with ...", no session links. PR titles and
  descriptions in English.
- Before every commit: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` pass.
- One AI session per working folder; check the branch and running dev servers before touching git or `.next`.
- UI: short step flows; explanations behind an ⓘ InfoTip; check layout fixes on every page and all 4 sample students
  by script.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

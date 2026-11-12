# Status

_Last updated: 12 Nov 2026. Keep this file short; it is read at the start of every session._

## Phase
Phase 1 (Admission Portal). **M0 merged; M1 Fee engine in progress.**

## Done
- Wireframe v1.0 final (11 Nov 2026), client-agreed decision log on screen 13.
- Engineering foundation (12 Nov 2026): CLAUDE.md, requirements, data model, decisions (ADR-001 … ADR-014),
  architecture, standards, workflow, roadmap.
- Production Supabase project created (12 Nov 2026): **"Raiz ERP Production"**, ref `ajuktuguejaucjmuqvfw`,
  org "Raiz ERP", region `ap-south-1` (Mumbai), free plan, empty. Nothing has been pushed to it.
- Repository moved out of OneDrive (12 Nov 2026): GitHub `jaferpilakkal/raiz-erp`, working copy
  `C:\Users\jafer\Client Projects\raiz-erp` (ADR-012 resolved).
- **M0 Skeleton** (12 Nov 2026): Next.js 16 app, shadcn/ui (Radix), Drizzle + local Supabase (ports 443xx),
  migrations for `academic_year`, `institution`, `user_profile`, `staff_access`, `change_log` + audit trigger + RLS,
  `withActor`, login / logout / invite, `lib/authz` permission table, `LockSection` + `/lock-demo`, seed (2
  institutions, 3 fictional staff), CI, Prettier + pre-commit hook, Sentry (DSN optional). Verified locally: lint,
  typecheck, 51 unit, 6 integration, 5 e2e, build; anon Data API refused on every table. Details in roadmap notes.

- M0 merged ([jaferpilakkal/raiz-erp#1](https://github.com/jaferpilakkal/raiz-erp/pull/1)); the first `e2e` job on
  `main` passed.
- **Merge flow** (12 Nov 2026, ADR-014): PRs open automatically and merge automatically after the user's approval
  (label `approved` + CI `check` and `e2e` green). `e2e` now runs on every PR. Roadmap: every milestone M0–M9 has
  "Done means" and "Tests" (M1 and M9 gained their Tests lines).

## In progress
- M1 Fee engine on branch `m1-fee-engine` (separate session).

## Next
1. **M1 Fee engine** (`lib/fees`, pure, golden tests). See `docs/roadmap.md`.
2. M2 Masters after M1.

## Decisions pending from the user
1. **Supabase housekeeping (dashboard only).** Delete the paused Sydney project `rnnndjssawuvvqotqgte` ("Raiz ERP
   Project"); optionally rename "Raiz ERP Production" afterwards (then update CLAUDE.md, ADR-010 and this file).
   The free tier allows two active projects per account owner, so the paused one must go before any further project
   (e.g. staging) can be created. Separately: the prototype project `cbtmudxrfhymrbzdzpag` still has RLS disabled on
   19 tables; enable RLS on it or pause it. (ADR-010)
2. **Production plans and cost** (needed by M9, not before): Supabase Pro (about USD 25/month: daily backups, no
   pausing) and Vercel Pro (about USD 20/month; the Hobby plan forbids commercial use). Alternative: a small VPS with
   Coolify (about USD 5–10/month, more ops). (ADR-010)
   Found 12 Nov 2026: a Vercel project `raiz-erp` (team `raiz-learning-centre`) is already connected to the repo and
   builds a preview per PR. Previews have no Supabase env vars yet (M9), and the team/plan choice is part of this decision.
3. **Client questions** in `docs/requirements.md` → section 6, plus the new assumption there that officers (not
   coordinators) change enrolment status. None blocks M1–M3.
4. **Old OneDrive folder** (`Desktop\Projects\RAIZ ERP PROJECT`): keep only the client PDF and wireframe copies, or
   retire it. The GitHub repo is now the source of truth.

## How to update this file
Replace, do not append. Done: a few lines per milestone. In progress: what is literally mid-flight, with the branch
or file. Next: the following 1–3 steps. Anything historical goes into the milestone notes in `docs/roadmap.md`.

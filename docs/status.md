# Status

_Last updated: 17 Nov 2026. Keep this file short; it is read at the start of every session._

## Phase
Phase 1 (Admission Portal). **M0–M4 and the remote-work setup (#7) merged; M5 Fees and approve in progress.**

## Done
- Wireframe v1.0 final (11 Nov 2026), client-agreed decision log on screen 13.
- Engineering foundation (12 Nov 2026): CLAUDE.md, requirements, data model, decisions (ADR-001 … ADR-016),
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
  Merged to `main` as [jaferpilakkal/raiz-erp#1](https://github.com/jaferpilakkal/raiz-erp/pull/1) on 12 Nov 2026;
  the first CI run on `main`, including the `e2e` job, passed.
- **M1 Fee engine** (12 Nov 2026, branch `m1-fee-engine`): `lib/fees` (`computeFeePlan`, `tuitionBreakdown`), golden
  tests (data-model §7 table, Aisha 9,655 / Daniel 10,700 / Hannah 7,250, rounding, edge cases), 100% coverage enforced
  in `pnpm test`, all 12 rounding-constant mutants caught, purity guard test, `pnpm fees:demo`. Merged as
  [jaferpilakkal/raiz-erp#3](https://github.com/jaferpilakkal/raiz-erp/pull/3) on 13 Nov 2026; CI on `main` green.
- **M2 Masters** (13 Nov 2026, branch `m2-masters`): 10 tables with composite FKs, audit triggers and RLS; seed =
  AY 2027–2028 fee structure from the sheet; `loadFeeStructure` / `loadTransport` feed the engine; screens 10 (institutions,
  programs, grades, academic years, staff access + invite) and 11 (fee table, + new fee type, fee rules, zones, copy from
  another centre), super admin only. Verified: 108 unit, 31 integration, 8 e2e, build. Details in roadmap notes.
  Merged as [jaferpilakkal/raiz-erp#4](https://github.com/jaferpilakkal/raiz-erp/pull/4) on 13 Nov 2026; CI on `main`
  (incl. `e2e`) green.
- **Merge flow** (12 Nov 2026, ADR-014): PRs open automatically and merge automatically after the user's approval
  (label `approved` + CI `check` and `e2e` green). `e2e` now runs on every PR. Roadmap: every milestone M0–M9 has
  "Done means" and "Tests" (M1 and M9 gained their Tests lines).
- **M3 Admission form and submissions** (13 Nov 2026, branch `m3-admission-form`): `application` table + audit + RLS, private `photos` bucket, public form at `/apply` (zod, honeypot, in-DB rate limit, sharp re-encode, reference page), dashboard (screen 2), submissions with tabs, filters, search, CSV export and manual entry (screen 4), flags on read, all scoped through `institutionsFor`. An independent review's fixes are in (phone form errors, radio
  questions, Emirates ID entry, photo handling in the workflow, audited and uncapped CSV export `export_log`, typed
  refusals, stronger guard and scope tests). Verified: 138 unit, 49 integration, 15 e2e (7 admission), build.
  Details in roadmap notes ("M3" and "M3 review fixes"). Merged as
  [jaferpilakkal/raiz-erp#5](https://github.com/jaferpilakkal/raiz-erp/pull/5) (merge commit `4db2830`) on 13 Nov 2026;
  CI on `main` (incl. `e2e`) green.

- **M4 Review and verify** (14 Nov 2026, branch `m4-review-verify`): Open/Review buttons on screens 2 and 4; screen 5
  with the form as lock-switch records, officer confirms (grade, type, admission number with next free, date),
  sibling search across institutions (five fields) and verdict, checks panel (warn only), request info / info
  received / reject, activity log. `student` and `enrolment` tables now (ADR-015), four fictional seed pupils. An
  independent review and a security review: findings fixed. Verified: 210 unit, 86 integration, 19 e2e, browser at
  375 px. Details and M5 hand-over in roadmap notes ("M4", "M4 review fixes"). Merged as
  [jaferpilakkal/raiz-erp#6](https://github.com/jaferpilakkal/raiz-erp/pull/6) (merge commit `cb4bebf`) on 14 Nov
  2026; CI on `main` green.

- **Remote work and independent review** (ADR-016, branch `remote-dev-review`): cloud sessions with the repo's
  ponytail and design skills, MCP servers and a cloud-only SessionStart hook; Codex reviews every PR and
  `auto-merge.yml` waits for it (`scripts/codex-gate.ts`); `.githooks/pre-push` and CI's `main-guard` instead of
  branch protection; `docs/journal.md` and `docs/development-guide.md`. Four Codex rounds, the last clean. Merged as
  [jaferpilakkal/raiz-erp#7](https://github.com/jaferpilakkal/raiz-erp/pull/7) (merge commit `ab28de5`) on 17 Nov
  2026; CI on `main` green. A post-merge cloud check and a planted-bug PR (#8, closed) proved the loop (journal).

## In progress
- **M5 Fees, per-student changes, discounts, approve** (screen 6), branch `m5-fees-approve`. Scope: `docs/roadmap.md`
  M5. Built on 16 Nov by an earlier session and verified then (239 unit, 128 integration, 22 e2e, 375 px check, 22 of
  23 hand mutations caught, security review clean); an independent review's fixes are committed but not yet run.
  Next, in order:
  1. Reorder `supabase/migrations/20261116112825_m5_plan_integrity.sql`: its UNIQUE on fee_plan must come before
     `enrolment_fee_plan_fk`. Then `pnpm db:reset`.
  2. `tests/int/fees-actions.test.ts`: `approveAction` now needs `version` and `total`; post them, so the
     coordinator and scope cases still reach `not_found`.
  3. Tests still to add: a re-registration without a photo or Emirates ID keeps the stored ones; Approve refuses
     `stale` when the plan version or year total changed; `aria-invalid` on a refused fee box in the e2e; the new
     CHECKs and the plan FK; select-all on screen 4.
  4. Make "approve waits for the number's lock" deterministic (poll `pg_locks` for a waiting advisory lock instead of
     a timer); the same test for `confirmApplication`, and one for approve's `FOR UPDATE` on the form row.
  5. Run every suite; `/code-review high` and `/security-review`; screen 6 in the browser at desktop and 375 px.
  6. Record: ADR-017 additions (a blank keeps the stored value on re-registration; overrides survive grade, type and
     area changes; Approve checks version and total; bulk cap 100); the roadmap M5 note; for M6, fee changes on the
     Activity log; before `db:push`, production's `enrolment` must be empty (`fee_plan_id` is NOT NULL, no backfill).
  7. Push, open the PR, run the Codex loop (`docs/workflow.md` §10), ask the owner to approve.

## Next
1. After M5: M6 Admission letter ∥ M7 Divisions (roadmap).
2. At go-live (M9): the production fee structure is entered through the masters screens or a one-off data migration;
   `supabase/seed.sql` is local only. Decide at M9.

## Decisions pending from the user
1. **Supabase housekeeping (dashboard only).** Delete the paused Sydney project `rnnndjssawuvvqotqgte` ("Raiz ERP
   Project"); optionally rename "Raiz ERP Production" afterwards (then update CLAUDE.md, ADR-010 and this file).
   The free tier allows two active projects per account owner, so the paused one must go before any further project
   (e.g. staging) can be created. Separately: the prototype project `cbtmudxrfhymrbzdzpag` still has RLS disabled on
   19 tables; enable RLS on it or pause it. (ADR-010)
2. **Production plans and cost** (needed by M9, not before): Supabase Pro (about USD 25/month: daily backups, no
   pausing), Vercel Pro (about USD 20/month; the Hobby plan forbids commercial use) and GitHub Pro (about USD 4/month:
   a ruleset that stops pushes to `main`, which today are only reported, ADR-016). Alternative: a small VPS with
   Coolify (about USD 5–10/month, more ops). (ADR-010)
   Found 12 Nov 2026: a Vercel project `raiz-erp` (team `raiz-learning-centre`) is already connected to the repo and
   builds a preview per PR. Previews have no Supabase env vars yet (M9), and the team/plan choice is part of this decision.
3. **Client questions** in `docs/requirements.md` → section 6, plus the new assumption there that officers (not
   coordinators) change enrolment status. New: Q12, KG re-registration tuition (sheet tabs disagree: 6,000 vs
   5,600; we seed 6,000). New from the M3 review: Q13–Q20 (form rate limit, "expired" Emirates ID, cross-institution
   duplicate flag, required fields, pickup point / country / curriculum lists, local phone numbers, counters and
   rejected forms, audit copies vs retention). None blocks M4; the bracketed defaults are built. New from M4: Q21 (is "Verified" refused, or only warned, when
   the sibling is not older and active?).
4. **Cloud environment** (from the post-merge check on #7): start cloud sessions with the environment `raiz-erp`
   selected (the check ran in Default, where context7 cannot connect), and set `raiz-erp` to Limited plus the three
   domains in `docs/workflow.md` §10 (it is Unrestricted today). Recommended: both, in the claude.ai/code settings.
5. **Old OneDrive folder** (`Desktop\Projects\RAIZ ERP PROJECT`): keep only the client PDF and wireframe copies, or
   retire it. The GitHub repo is now the source of truth.

## How to update this file
Replace, do not append. Done: a few lines per milestone. In progress: what is literally mid-flight, with the branch
or file. Next: the following 1–3 steps. Anything historical goes into the milestone notes in `docs/roadmap.md`.

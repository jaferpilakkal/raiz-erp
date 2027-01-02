# Architecture decision records

One file, newest at the bottom. Status is **Accepted** (engineering lead decision, 12 Nov 2026, standing unless the
user objects) or **Proposed** (needs the user because it affects cost, ownership or something only they can do).
To change an accepted decision: add a new ADR that supersedes it; do not rewrite history.

---

## ADR-001 — Web stack: Next.js + TypeScript on Supabase, Drizzle ORM
**Status:** Accepted · **Date:** 12 Nov 2026

**Context.** Greenfield; no code. One developer working with AI agents. A small internal portal (a handful of staff,
a few hundred students) plus one public form, growing into nine portals. The developer's other project uses Next.js,
`@supabase/ssr`, zod and Tailwind; the client already owns a Supabase organisation with a Postgres 17 project in
`ap-south-1` (Mumbai, the closest Supabase region to the UAE; Supabase offers no Middle East region). Installed
locally: Node 24, pnpm, Docker, gh. Not installed: PHP, Supabase CLI (runs via `npx`).

**Options.**
| Option | Complexity | Cost | Fit | Familiarity (user + agents) |
|---|---|---|---|---|
| A. Next.js + Supabase + Drizzle | Medium | Low | Good: SSR forms, server actions, PDFs in Node | High / very high |
| B. Django + HTMX + Postgres | Medium | Low | Very good for CRUD/admin; PDF via WeasyPrint | Low / high |
| C. Laravel + Filament | Low–medium | Low | Excellent for ERPs | None (no PHP) / high |
| D. Next.js + supabase-js only (no ORM, SQL functions for workflows) | Low at first | Low | Weak: no transactions from PostgREST; workflow logic ends up in plpgsql | High / high |
| E. Self-hosted Postgres on a VPS + any of the above | High ops | Lowest | Backups, patching and auth become our job | Medium |

**Decision.** A. Next.js (App Router, TypeScript strict), Supabase for Postgres, Auth and Storage, **Drizzle ORM
with postgres.js** for all data access from the server, supabase-js only for Auth and Storage. zod for validation,
Tailwind + shadcn/ui for UI, @react-pdf/renderer for documents, Vitest and Playwright for tests.

**Why not D** (the user's habit): the approval step writes a student, guardians, an enrolment, a frozen fee plan, a
document and the application status **atomically**. PostgREST cannot do multi-statement transactions; the logic
would move into Postgres functions, which are harder to test and for agents to get right. Drizzle gives typed schema,
plain SQL when needed and `db.transaction`. **Why not B/C:** stronger ERP frameworks, but they discard the user's
environment, the client's existing Supabase account and the Next.js skills already installed.

**Consequences.** Learn Drizzle (small surface). Two migration producers (drizzle-kit, hand-written SQL) must flow
into one folder (ADR-009). Vercel serverless needs the Supabase connection pooler (transaction mode, `prepare:
false`). Versions pinned at M0 (today: Next 16.4, React 19.3, Drizzle 0.45, zod 4, Tailwind 4, Vitest 5,
Playwright 1.65, Supabase CLI 3.1).

---

## ADR-002 — All data access on the server; RLS on with no policies; Data API hidden
**Status:** Accepted · **Date:** 12 Nov 2026

**Context.** Supabase ships a public Data API (PostgREST) usable with the anon key from any browser. The March 2026
prototype in the client's project has RLS disabled on all 19 tables: anyone with its anon key can read or modify every
row. Our data is children's PII.

**Options.** (1) Browser talks to Supabase with the anon key and RLS policies express authorization. (2) Server-only
access through a pooled connection; RLS enabled with **no** policies so the Data API returns nothing; service role
key never leaves the server. (3) Both (policies plus server).

**Decision.** (2). Authorization lives in one TypeScript module (ADR-003). RLS is enabled on every table as a
backstop with zero policies, and `public` is removed from the Data API's exposed schemas at project creation. Storage
buckets are private; files are uploaded and served through the server (signed URLs, short TTL).

**Why.** One place to reason about who may do what, testable in Vitest; no duplicated rules in SQL; the anon key
becomes harmless. (1)/(3) are right for apps with many client-side readers; this is a staff portal with a server.

**Consequences.** Every page is server-rendered or calls a server action; no client-side Supabase queries. If a
future portal (parents, buses) needs realtime or offline, revisit with a new ADR.

**Added 28 Dec 2026 (the owner's yes): one empty schema for the service that stays on.** With the Data API switched off,
Supabase leaves its service (PostgREST) running and points it at a schema that does not exist, so Postgres logged one
error every 32 seconds, about 2,700 a day, and a real one would have been lost among them. The migration
`pgrst_empty_schema` makes `pgrst_no_exposed_schemas`, with nothing in it, and points the service there
([Supabase's own workaround](https://supabase.com/kb/troubleshooting/schema-pg_pgrst_no_exposed_schemas-does-not-exist)).
The Data API stays off and `public` stays unexposed. Nothing is ever put in that schema; `tests/int/audit.test.ts` holds it
empty and the only one. To use the Data API one day: `alter role authenticator reset pgrst.db_schemas; notify pgrst;` first.

---

## ADR-003 — Authorization: role × action × institution scope, one `authorize()`
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** `lib/authz` exports a permission table `can[role][action]` and `authorize(user, action, scope)`.
Scope is `{ institutionId }` for anything institution-bound; super admins pass every scope; officers and
coordinators pass only institutions in `staff_access`. Actions are named after the wireframe: `application.review`,
`application.approve`, `application.unlock.details`, `feePlan.unlock`, `discount.unlock`, `division.manage`,
`enrolment.allocate`, `enrolment.changeStatus`, `masters.manage`, `staffAccess.manage`, `sibling.search`
(all institutions, minimal fields), `student.unlock.details`. Coordinators get `student.unlock.details` and
`division.manage` but not fee, discount or master unlocks (assumption on record in requirements §5).

**Rule.** Every server action and mutating route handler calls `authorize()` before touching data; queries that list
institution-scoped rows take the user's institution set from the same module. A test asserts every exported action
has a permission check (the "no unguarded action" test).

**Alternatives.** Row Level Security policies (rejected in ADR-002); per-route middleware only (too coarse: the
institution scope is per record).

---

## ADR-004 — Audit log by database trigger, actor from a transaction setting
**Status:** Accepted · **Date:** 12 Nov 2026

**Context.** "Every unlock anywhere writes a ChangeLog entry: who, what, old value, new value, when." An
application-side helper would be forgotten by someone (or some agent) eventually.

**Decision.** One generic trigger function `audit_row_change()` attached to every business table (masters, application,
student, guardian, enrolment, fee_plan, fee_plan_line, discount, division, staff_access, user_profile). It writes
`change_log(table_name, row_id, action, old, new, changed_columns, actor_user_id, reason)` reading
`current_setting('app.actor_id', true)` and `current_setting('app.reason', true)`. The app sets both with `SET LOCAL`
at the start of every transaction through `withActor(userId, reason?, tx => …)`; writes outside `withActor` are
recorded with a null actor and fail CI's integration test for "every write path sets an actor". `change_log` is
append-only for the application role.

**Alternatives.** `pgaudit` (session-level, not row values); app-side logging (bypassable); Supabase "insert_username"
extension (no old/new values).

**Consequences.** The Activity log tab reads `change_log` and diffs `old`/`new` for display. Document regeneration is
*not* trigger-driven; it is called explicitly by `saveUnlocked` (ADR-008) so it runs after the transaction commits.

---

## ADR-005 — Money as integer AED; a pure fee engine with golden tests
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** All amounts are `integer` dirhams in the database and `number` integers in TypeScript. No floats, no
`numeric`, no fils in Phase 1. Rounding is integer arithmetic, half up (`floor((x × p + 50) / 100)`). The fee engine
(`lib/fees`) is pure: it takes structure + enrolment facts + plan diff + discounts and returns lines, tuition terms,
totals, the yearly table and the letter lines. It performs no I/O and is the only place fee arithmetic exists.
Golden tests (data-model §7) are the acceptance test for slices 1 and 4 and run on every CI job.

**Why.** The client checks figures against their sheet to the dirham. Floating point would eventually print 1,576.99.
A pure module can be built and proven before any schema or UI exists (it is milestone M1).

**Consequences.** The fee collection portal (VAT 5% on receipts) may need fils later; that will be a receipts-side
decision with its own column types, not a change to Phase 1 plans. (Decided: ADR-025.)

---

## ADR-006 — Fee plan: diff until frozen, materialised at approval
**Status:** Accepted · **Date:** 12 Nov 2026

**Context.** Rules: each student has their own copy of fee lines; unchanged lines keep following the fee structure
until approval; changed, removed and added lines are that student's alone; after approval the plan is frozen and only
deliberate unlocks change it.

**Options.** (a) Copy every structure line into the plan when the officer first opens fees, then re-sync unchanged
lines whenever a master changes (background job or on-read reconciliation). (b) Store only the officer's deviations
before approval; compute the effective plan as structure ⊕ deviations on every read; at approval write every effective
line and set `frozen_at`.

**Decision.** (b). No sync job, no stale copies, and "follows the structure" is literally true. After freezing, the
plan is plain rows edited behind the switch. Discounts are rows (`sibling`, `officer`) on the plan.

**Consequences.** Reading an unfrozen plan calls the fee engine (cheap: a few rows). The freeze writes
`standard_amount` next to each line so staff see "standard 350" in grey forever.

---

## ADR-007 — Application is a separate record; Student and Enrolment are created at approval
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** The public form writes an `application` only. Approval creates (or links, when the admission number
already belongs to a student with no enrolment this year) the `student`, its `guardian` rows and the `enrolment`, in
one transaction (data-model §6). Pre-approval corrections behind the switch change the application; post-approval
ones change the student/enrolment. The Details tab reads from whichever is current.

**Alternatives.** Creating student + enrolment at submission (one status machine, simpler reads) was rejected: spam and
rejected forms would become students, duplicate submissions would become duplicate students, and the sibling search
would need extra filtering. A JSON "form_data" blob instead of typed columns was rejected because the submissions list
filters on grade, type, transport and sibling claim.

**Consequence.** Form fields exist on both `application` and `student`/`guardian`. One zod schema
(`lib/validators/application.ts`, built at M3) and one mapping function keep them aligned; a test asserts the mapping covers
every form field.

---

## ADR-008 — Documents are versioned JSON snapshots rendered to PDF on demand
**Status:** Accepted · **Date:** 12 Nov 2026

**Context.** Letter, ID card and OT card are generated by completing a step, versioned, old versions kept, regenerated
when a printed detail changes. Hosting is serverless; headless Chromium is heavy there.

**Decision.** `document.snapshot` holds exactly what the template prints (already formatted). `content_hash` decides
whether a change produces a new version (`refreshDocuments` rebuilds snapshots and inserts only on change). Rendering
uses `@react-pdf/renderer` in a route handler (`/api/documents/[id]`), QR codes via the `qrcode` package with the
admission number as payload. PDFs may be cached to private Storage (`pdf_path`) but the snapshot is the record of
truth. Card sheets (A4, 8 per sheet) are a react-pdf layout over the division's current card snapshots.

**Alternatives.** Puppeteer/Playwright HTML→PDF (needs Chromium on Vercel: cold starts, size limits); browser print of
an HTML page (fine for a class list, but no stored versions); storing only PDFs (not diffable, regeneration rules
become fuzzy).

**Consequence.** Templates carry a `template_version`; a template change does not retroactively rewrite old snapshots.
M6 (17 Nov 2026): no PDF cache after all (render per download; `pdf_path` and the `documents` bucket dropped), so
document rows are immutable (a trigger refuses UPDATE and DELETE); images are stored under content-derived names so
each version keeps printing the logo, letterhead and photo it was made with.
20 Nov 2026 (the PDFs in the brand): both `letter-1`/`card-1` (grey Helvetica) and `letter-2`/`card-2` (Poppins,
purple and green) render, so older versions print as issued; an unknown template is refused.

**Note, 25 Dec 2026 (stage 6, DR-61).** Since 8 Dec 2026 (ADR-041) the QR's payload is plain text lines (name, admission number, class, the parents'
names and mobiles), and each card prints on its own card-size page.

---

## ADR-009 — Migrations: drizzle-kit generates, Supabase CLI applies, MCP tools only read
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** Schema is authored in `lib/db/schema/*.ts`. `drizzle-kit generate` (configured with
`migrations.prefix: "supabase"` and `out: "./supabase/migrations"`) produces timestamped SQL files the Supabase CLI
understands. Triggers, RLS enablement, composite FKs and partial indexes are added as custom SQL migrations in the same
folder (`drizzle-kit generate --custom`). Locally `supabase db reset` rebuilds from migrations + `seed.sql`; remotely
`supabase db push` applies pending files (from CI, never by hand). The Supabase MCP server is used for
inspection, advisors and logs only; its `apply_migration` and `execute_sql` must not be used against any remote
project (they bypass the migration history).

**Why.** One folder, one ordering, one runner; the MCP `list_migrations` and `get_advisors` still work. Verify at
M0 that the CLI ignores drizzle's `meta/` journal directory; if not, point drizzle's `out` to `drizzle/` and copy
generated SQL into `supabase/migrations` with a script.

---

## ADR-010 — Environments, hosting, the prototype project, backups
**Status:** Proposed — needs the user (cost, client account ownership) · **Date:** 12 Nov 2026

**Facts.** The Supabase org "Raiz Learning Centre" is on the **free plan** (no backups, pauses after a week idle).
Its only project holds a March 2026 prototype (19 tables, single-institution model, RLS off, no migration history,
one test row each). No local source for that prototype was found on this machine. A second org **"Raiz ERP"** (free plan)
held the project "Raiz ERP Project" (ref `rnnndjssawuvvqotqgte`, created 10 Nov 2026) in **`ap-southeast-2`
(Sydney)**, about 200 ms from Abu Dhabi. A region cannot be changed in place, so on 12 Nov 2026 the user had it paused
(pending deletion) and **"Raiz ERP Production"** (ref `ajuktuguejaucjmuqvfw`) created in `ap-south-1` through the
connector. New Supabase projects ship a platform function `public.rls_auto_enable()` executable by `anon` and
`authenticated` (security advisor warning); M0's first migration revokes that.

**Decision.** (production target decided by the user; plan tier still proposed)
- **Local:** Supabase CLI stack in Docker (`supabase start`) for development and integration tests. No shared dev DB.
- **Production:** **"Raiz ERP Production"** (ref `ajuktuguejaucjmuqvfw`) in org **"Raiz ERP"**, region
  `ap-south-1` (Mumbai, ~40 ms from Abu Dhabi). Upgrade to **Pro** before any real data enters it (daily backups,
  7-day retention, no pausing; add PITR if the client wants finer recovery). The prototype project in the old org is
  never used by this product (rule in CLAUDE.md); enable RLS on its tables or pause it, since its anon key exposes
  test data today.
- **Staging:** none until go-live; UAT happens on the production project before real data enters it. After go-live, a
  Supabase preview branch or a second small project becomes staging when the fee portal starts. (Amended 24 Nov
  2026: admission and fee collection go live together, so no staging before then; ADR-030.)
- **App hosting:** Vercel Pro (Hobby prohibits commercial use). Alternative if cost matters more than ops: a small VPS
  with Coolify running the same Next.js build.
- **Backups beyond Supabase:** a weekly `pg_dump` (GitHub Actions cron) to a separate private bucket owned by the
  client, 12 weekly copies kept; a documented restore drill before go-live and once per term. Storage files
  (photos) are included in the Supabase backup; the weekly job also mirrors the bucket.
- **Secrets:** `.env.local` locally (git-ignored), Vercel env for prod; the service role key and the DB URL exist only
  there; rotation documented in `architecture.md`.

**Amended at M9b (18 Nov 2026, the owner).** Go-live on **free tiers** on the client's accounts, risk accepted:
Supabase free (no Supabase backups, pauses after about a week idle), Vercel Hobby (its terms forbid commercial use),
no GitHub Pro. Backups beyond Supabase become the only backups: **daily** (14 daily + 8 weekly kept) to a client-owned
**Cloudflare R2** bucket, encrypted; the daily run also keeps the project awake. SMTP: Google Workspace on the
client's domain (Zoho Mail since 30 Nov 2026, ADR-029; Supabase's own mailer reaches only the project's team). Pro remains the recommendation once real
data grows.

**Alternatives.** Reuse the prototype project by dropping its schema (rejected by the user: separate org and project
instead). Neon/Vercel Postgres (no auth/storage, loses the client's account). Self-host everything (ops).

---

## ADR-011 — Public form protection without a CAPTCHA by default
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** The parent form is a server-rendered page posting to a server action: zod validation, a honeypot
field, per-IP rate limiting (Vercel WAF rule or an in-DB token bucket, decided at M3), upload hardening (image
types only, ≤ 2 MB, re-encoded and EXIF-stripped with `sharp`, stored under a server-generated name), and a
confirmation screen with a reference number. No CAPTCHA at launch; Cloudflare Turnstile is the pre-chosen add-on if
abuse appears. Submissions never create students (ADR-007) so spam costs only rows and office attention.

**Decided at M3 (13 Nov 2026).** Rate limit = in-database fixed window (`rate_limit` table, one atomic upsert per request, 10 submissions per address per 10 minutes, key = hash of `x-vercel-forwarded-for`, else the first `x-forwarded-for` hop, else `x-real-ip`, else "unknown"); no WAF dependency, testable. Known limit: up to 2× the cap across a window edge. Honeypot hits get the normal confirmation page with a fake reference and store nothing.
**Amended at the M3 review.** Only a form that passes validation counts against the limit (a parent correcting mistakes keeps the allowance; invalid posts never reach storage or the photo decoder). The address headers are trusted because Vercel sets them; on any other host a client can send its own, so moving off Vercel (ADR-010's VPS option) must revisit this. The limit (10 per 10 minutes) is pending the client's confirmation (requirements §6 Q13): one school Wi-Fi or a mobile carrier's shared address can put many families behind one address.

**Amended 19 Nov 2026 (the owner, Q13):** 50 accepted forms per connection per 10 minutes, so an open day on the school Wi-Fi or many families on one mobile network never meet it, while a flood is still stopped. The figure lives in `lib/applications/form-limit.ts`.

---

## ADR-012 — Repository outside OneDrive; GitHub private; CI on GitHub Actions
**Status:** Proposed — needs the user to move the folder · **Date:** 12 Nov 2026

**Decision.** The code lives in a private GitHub repository cloned to a non-synced path (e.g. `C:\dev\raiz-erp`).
OneDrive sync fights `node_modules`, `.next`, Git's object store and Docker bind mounts, and silently produces
conflict copies. CI (lint, typecheck, unit, integration against a Supabase CLI stack, e2e on main) runs in GitHub
Actions; `supabase db push` to production runs from a protected workflow on tags. Until the move, the current folder
holds the docs and the initial commit only.

---

## ADR-013 — Testing strategy
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** Three layers, each with a clear job.
1. **Unit (Vitest, no I/O):** fee engine goldens; `authorize()` matrix per role × action × scope; status transition
   tables; document snapshot builders; zod schemas; the application→student mapping.
2. **Integration (Vitest against the local Supabase Postgres, database reset per file):** workflows
   (`approveApplication`, `allocateDivision`, `changeStatus`, `saveUnlocked`), database constraints (duplicate admission
   number, composite FKs, one enrolment per year), the audit trigger (actor recorded, append-only), document
   versioning (hash unchanged → no new version).
3. **End-to-end (Playwright, local stack, seeded fictional data):** the golden path — submit form → review → verify
   sibling → fees → approve → letter PDF → allocate → cards PDF — plus the lock switch (unlock, save, relock,
   activity log entry) and the "no 'edit' wording" sweep (a test greps rendered pages for the word).
Coverage targets are per module, not global: 100% of `lib/fees`, `lib/authz`, `lib/workflows/transitions`.

---

## ADR-014 — PRs open automatically and merge automatically after the user's approval
**Status:** Accepted · **Date:** 12 Nov 2026

**Decision.** The agent opens a PR as soon as a milestone passes its local Definition of done. The user approves in
chat or with the `approved` label; `.github/workflows/auto-merge.yml` then merges (merge commit) once CI `check` and
`e2e` have passed and no other check failed, and dispatches CI on `main` (a merge made with `GITHUB_TOKEN` triggers no
push workflows). `e2e` therefore runs on every PR, not only on `main`.
**Why not GitHub's own auto-merge.** On GitHub Free, a private repository has neither auto-merge nor branch
protection (API answers 403 "Upgrade to GitHub Pro"). A self-approval on GitHub is impossible for the PR author, so
a label carries the approval. Limit: nothing stops a hand merge of a red PR; the workflow rule forbids it. Upgrade
path: GitHub Pro (about USD 4/month) adds enforced required checks; then switch to native auto-merge.

---

## ADR-015 — M4 creates `student` and `enrolment` ahead of approval; the admission number rule
**Status:** Accepted · **Date:** 14 Nov 2026

**Context.** M4's sibling search and the "number already on a student" rule read students, and the search shows
grade and institution, which belong to the enrolment (Student ≠ Enrolment). ADR-007 creates student rows only at
approval (M5).

**Decision.** M4 creates the `student` and `enrolment` tables with the columns M4 reads (data-model §3); M5 adds the
columns approval writes, M7 the division columns, as M3 did for the officer columns. No M4 workflow creates a
student, so ADR-007 stands. The local seed adds fictional existing pupils (the carry-over of slice 8) with an
enrolment in AY 2026–2027. Admission numbers are stored upper-cased and trimmed (CHECK on both tables).
The hard stop: an open form's number is unique among open forms (partial unique index); for a new admission it must
not be on any student; for a re-registration it may be that student's own number, but the student must not already
have an enrolment in the form's year. The check and the write run under `pg_advisory_xact_lock` on the number, and
`approveApplication` (M5) takes the same lock before it creates a student, so the cross-table rule cannot race.
"Next free" is max(`RZ-<start year>-N`) over students and forms of any status, plus one, three digits; a
suggestion only: a collision returns a typed error with a fresh suggestion. Sibling search returns exactly name,
admission number, grade, institution and active (latest enrolment); the verdict names the sibling by admission number,
so the search never hands out ids.

**Alternatives.** Creating the whole `student` / `guardian` / `enrolment` / `fee_plan` set now (M5's schema in M4, with
nothing to write it); reading grade and institution from the application (wrong for carried-over pupils); a
trigger comparing `application` with `student` (same race without the lock).

---

## ADR-016 — Remote work in Claude cloud sessions; Codex reviews every PR before it merges
**Status:** Accepted · **Date:** 16 Nov 2026

**Context.** The owner wants to keep working while the PC is off, from the phone, with the same context and skills as
locally, and wants every change reviewed by an agent from another provider before it merges. The repository is
private on GitHub Free, so `main` cannot be protected (ADR-014).

**Decision.**
- **Remote work** runs in Claude Code cloud sessions (claude.ai/code, the Code tab of the Claude app) in the cloud
  environment `raiz-erp`: Limited network plus package managers, `mcp.context7.com` and Playwright's download hosts;
  no environment variables or secrets. The Supabase, Vercel and Google connectors are denied in cloud sessions by
  `.claude/settings.json` (their cloud names; locally the same connectors have other names and stay as they are).
  Docker is preinstalled and the hook starts it, so the local Supabase stack and every test suite run there (checked
  16 Nov 2026: 210 unit, 86 integration, 19 e2e, about 3 minutes). Work moves between PC and cloud through GitHub (commit and push
  first), "Continue in cloud" and `claude --teleport`; Remote Control drives a PC session from the phone while the PC
  is on. Procedure: `docs/workflow.md` §10.
- **Same tools in the cloud.** A cloud session loads what the repo carries (CLAUDE.md, `.claude/settings.json`
  hooks, `.claude/skills/`, `.mcp.json`) and the owner's account-level plugins, but not personal skills or local
  hooks. The account-level superpowers plugin loads there with its `superpowers:` prefix (checked 17 Nov 2026; the
  repo's copies were removed then, since superpowers loaded twice). The repo therefore carries copies of the other
  skills the workflow uses (ponytail, frontend-design, vercel-react-best-practices; sources and licences in
  `.claude/skills/README.md`), the context7 and Playwright MCP servers, and a SessionStart hook that, in cloud
  sessions only, installs dependencies, starts Docker and loads the ponytail rules. Locally nothing changes: the hook
  exits at once, personal skills win over same-named copies, and `.claude/settings.local.json` (git-excluded)
  switches the repo's MCP servers off.
- **Independent review** is OpenAI Codex code review on GitHub through the owner's ChatGPT plan: automatic on PR
  open, again on each `@codex review` comment; it reports only P0/P1 findings, following AGENTS.md "Code Review
  Rules". `auto-merge.yml` now also requires that Codex finished reviewing the PR's head commit and posted no review
  on it (it posts one only for findings). `scripts/codex-gate.ts` (unit-tested) reads Codex's `codex-review-state`
  summary comment and its PR reviews; the workflow runs `main`'s copy, so a PR cannot change the gate that judges it
  (only the PR that first adds the gate, while `main` has none, runs its own copy), and any API or parsing failure
  means wait, never green. Codex's comments re-trigger the workflow. The owner's
  `approved` label stays the final gate.
- **Fix loop.** The coding session turns on Auto-fix for its PR, fixes CI failures and Codex findings, pushes, and
  comments `@codex review`. Three review rounds at most per PR, then it stops and asks the owner. It never weakens a
  test, CI or the review rules to pass.
- **`main` without GitHub Pro.** `.githooks/pre-push` refuses pushes to `main` (PC and cloud); CI's `main-guard`
  opens an issue and fails on any push event to `main`, which only a bypass produces (Auto-merge's `GITHUB_TOKEN`
  merges fire none). Detection, not prevention: an accepted risk while nothing is live.

**Why.** A managed cloud session over a self-hosted always-on server with a Telegram or WhatsApp bot: no server to
maintain, GitHub credentials stay outside the VM, an official phone app; Claude Code Channels is a research preview
that needs a running process and lets anyone on the chat approve tool use, and WhatsApp is not supported. Codex over
a second Claude: another provider and model. The ChatGPT-plan review over the `openai/codex-action` CI job: no API
key in the repo and no per-review charge; the price is a gate that reads a versioned but undocumented status comment
and fails closed. CodeRabbit or Greptile: another paid vendor with no gain here.

**Limits and upgrade path.** Before go-live (M9): GitHub Pro (about USD 4/month) and a ruleset on `main` (PR required,
`check` and `e2e` required, no force push). If Codex changes its status comment, merges wait until the gate is
updated. Cloud sessions run Node 22, CI Node 24. The skill copies are refreshed by hand.

---

## ADR-017 — M5: plans appear with the first change, frozen plans keep the diff shape, "Not this child?" needs a tick
**Status:** Accepted · **Date:** 16 Nov 2026

**Context.** ADR-006 says an unfrozen plan is structure ⊕ the student's own rows and approval materialises it; it does
not say when the plan row is created, what a frozen plan's rows look like when they change later, or how approval
treats a re-registration whose number belongs to a student who does not look like this child (M4 hand-over).

**Decision.**
- **Plan row on first change.** `application.fee_plan_id` stays null until the first fee, discount or sibling-verdict
  change (or approval) creates the plan; until then the plan is the structure itself. Reading the Fees tab never writes.
- **One row shape before and after the freeze.** The freeze writes every line, removed ones too, with its
  `standard_amount`; a frozen plan is then its own structure (standard amounts) ⊕ the same `is_overridden` /
  `is_removed` columns, so one pure mapping (`lib/applications/fee-plan.ts`) and one save serve both, and the fees
  stay changeable behind the switch after approval (M6 adds the letter's new version).
- **A save changes only what the officer changed.** The fee form posts the amount each box showed; a box left as shown
  is not a change, so a line keeps following the structure even if the structure moved while the page was open.
  `fee_plan.version` guards concurrent saves of fees and discounts.
- **"Not this child?" is warn-and-confirm.** Approving a re-registration whose number's student differs in name or date
  of birth is refused until the officer ticks "Same child as …"; bulk approve never links such a form. Refusing
  outright would block real corrections (a spelling or a date fixed on the new form), and requirements §4.4 keeps
  every check but the duplicate number a warning. Linking refreshes the student's person columns and guardians from
  the approved form, which is the newest record the office has verified. An alumnus cannot be re-registered
  (`STUDENT_MOVES`); since stage 5 PR 2 they may, with the same number (DR-63).
- **Approval checks before it writes.** Every refusal (status, number rule under `lockAdmissionNo`, sibling still
  active and older, the link tick, no fee structure) returns before the first write, so a refused approval leaves
  nothing behind; anything else that fails rolls the whole transaction back (tested by failure injection).
- **Bulk approve is one transaction per form**, in admission-number order: a refusal stops only its own row, and each
  transaction holds one form lock then one number lock, so concurrent approvals cannot deadlock. An error in one row
  is reported for that row only; one request takes at most 100 forms.
- **Approve checks what the page showed.** Screen 6 posts the plan's version and a fingerprint of the full breakdown
  (`feeFingerprint`: the letter's lines, the tuition terms, the yearly totals) with Approve; a fee save by someone else
  or a fee structure change since then, even one that keeps the year total, is refused as `stale`, so the letter
  never prints figures the officer did not see. The freeze writes the plan that was checked, not a fresh load, so a
  Masters save landing inside the approval transaction cannot slip in either.
- **A blank keeps the stored value on re-registration.** Linking refreshes the student and guardians from the form,
  except fields the new form leaves blank (no photo or Emirates ID this year keeps last year's).
- **Overrides survive Details changes.** A changed line is keyed by `tuition`, `transport` or its fee type, so a new
  grade, admission type or area on Details reprices the rest of the plan and keeps the officer's amount.

**Alternatives.** Creating the plan when the Fees tab is first opened (a write on a page read); materialising only the
effective lines at approval (a second row shape and save path for frozen plans); refusing "Not this child?" (no way
to correct a carried-over typo before M9); one transaction for a whole bulk approval (one bad row would undo all).

---

## ADR-018 — The wireframe decides what is on a screen; the design system decides how it looks
**Status:** Accepted · **Date:** 19 Nov 2026 (the owner's "Yes, record it", after the UI audit)

**Context.** CLAUDE.md makes wireframe v1.0 the UI source of truth: "Build what is drawn". The wireframe is drawn as a
wireframe should be: greys, 10–13 px monospace, no brand. The build followed it literally, and the UI audit
(`docs/ui-audit.md`, 18 Nov 2026) found the result unfit for production: no colour, no brand, small type, no shared
components. The owner wants a production-grade look across the whole ERP before UAT. The rule never said whether the
drawing's visual style binds.

**Decision.**
- **The wireframe decides content and behaviour:** which screens exist; their fields, options, columns and actions;
  their order and grouping on the screen; the flows between screens; and the decision log on screen 13. "Do not add
  features, fields or options the wireframe lacks" stands unchanged.
- **The design system decides the look:** typeface, type scale, colour, spacing, density, borders, radius, icons, how
  each component is drawn (buttons, inputs, tables, badges, cards, empty states, the lock switch's icon) and the app
  shell (logo, navigation frame, page width). Its rules go in `docs/design-system.md`, its tokens in
  `app/globals.css` and its components in `components/ui/`, all written at the direction step. A screen may arrange
  its parts differently on a phone where the design system's responsive rules require it.
- **The product rules hold as written.** The lock switch stays small and unlabelled (the design system draws its lock),
  the word "edit" stays out, documents still come from completing a step, money stays in whole dirhams.
- **The brand comes from Raiz**: logo, colours and fonts. Where Raiz has none, the design system proposes and the owner
  approves.
- **One design system for the whole ERP.** The PDFs (letter, cards) take its typeface, colours and logo within their
  own templates; later portals use its components and add to them rather than styling by hand.

**Consequences.** A screen with the wireframe's fields and actions that looks unlike the drawing is correct. A
review compares a screen with the wireframe for content and with `docs/design-system.md` for looks. CLAUDE.md's rule
says so.

**Alternatives.** Keep the wireframe's look (what was built; the owner judged it unfit). Redraw the wireframe in
high fidelity first and keep "build what is drawn" literal (a second artefact to keep in step with the code, while the
client has already agreed v1.0's content).

---

## ADR-019 — Admission numbers: each institution's own format and first number
**Status:** Accepted · **Date:** 19 Nov 2026 (the owner's answer to requirements §6 Q3: "Not shared. Make the format
editable, and the start editable"; the implementation is the lead's call)

**Context.** One `RZ-<year>-NNN` series served both institutions, with "next free" hard-coded. The owner wants each
institution to number its own admissions, the format and the starting number changeable later, and room for an
institution added later with a completely different system. Numbers stay one per child for life, unique across all
institutions, and free text (ADR-015).

**Decision.**
- `institution.admission_no_format` and `admission_no_start`, set on screen 10 behind the switch. A format is letters,
  digits, `-` and `/`, at most one year token (`{YYYY}` or `{YY}`, the academic year's start year) and exactly one
  counter, `{N}`…`{NNNNNN}`, whose length is the minimum digits. Its numbers up to 999999 must pass the
  admission-number rule (40 characters, starts with a letter or digit). A counter that later outgrows the limit makes
  "next free" suggest nothing ("no numbers left in this format", on screens 5 and 10), never an invalid number.
- "Next free" (`suggestAdmissionNo(year, institution)`) is the highest counter among numbers that fit the
  institution's format for that year, held by any student or form, plus one, and never below the first number. A
  format with a year counts per year; one without counts on.
- Different formats count separately. Two institutions with the identical format share one sequence: they never
  collide, because the count reads every number in that format whoever holds it.
- Both institutions start on `RZ-{YYYY}-{NNN}` from 1 (today's behaviour). The owner sets each institution's real
  prefix on screen 10; separate counters follow from different formats.
- A changed format or first number affects suggestions only. Numbers already given never change; the officer can still
  type any valid number, and duplicates stay the one hard stop.
- **Amended 20 Dec 2026** (ADR-048, DR-81, stage 1 PR 6): two institutions never hold one format. Screen 10 refuses the
  other's and names it, whatever the letter case or the number of digits; the column has no default, and Raiz Global
  moved to `RZG-{YYYY}-{NNN}`, as drawn. Each counts its own series.

**Alternatives.** A counter column per institution (a second source of truth that drifts from the numbers actually
issued, and breaks when an officer types a number by hand); refusing identical formats (would block today's data,
where both share `RZ-`); per-institution uniqueness (two children could hold the same number, against ADR-015).

---

## ADR-020 — The app runs in Mumbai, next to its database; one auth check per request; staff links do not prefetch
**Status:** Accepted for the PR (the owner approves it by approving the PR) · **Date:** 19 Nov 2026 (the owner: buttons
feel slow; find the actual causes, measure, fix)

**Context.** Measured on 19 Nov 2026 (journal, "Click latency"). The live site answered `x-vercel-id: iad1::iad1::…`:
Vercel runs a new project's functions in Washington, D.C. (`iad1`) by default, while the database and Supabase Auth
are in Mumbai (`ap-south-1`), about 190 ms away per round trip. A click makes 10–39 database and 2–4 Auth round trips,
most one after another, so a production build with 190 ms added per round trip took 1.8–4.3 s per page and 6–7.6 s
per save; with 2 ms (same region) the same code took 0.05–0.19 s. Navigation showed nothing until the page arrived.
Each staff page view also fired 10–23 link prefetches, each a call to Supabase Auth in `proxy.ts`, that made no click
faster (every staff page is rendered per request).

**Decision.**
- `vercel.json` sets `"regions": ["bom1"]` (Mumbai, AWS `ap-south-1`): functions run beside Supabase, and nearer the
  UAE than Washington. Hobby allows one region. A guard test keeps it. The proxy (`proxy.ts`) is Vercel Routing
  Middleware, which runs near the visitor whatever this setting says.
- `getUser()` is wrapped in React `cache()`, so the staff layout and its page share one Auth check per request; the
  profile and its institutions load in one round trip. The check itself is unchanged (`auth.getUser()`, verified with
  Supabase every request).
- No `loading.tsx`: a streamed page answers 200, and screens that must answer a plain 404 (scope checks) would change.
  Instead `LinkPending` (Next's `useLinkStatus`) shows a bar while a link's page loads, staff links take
  `prefetch={false}`, and `ActionForm` and the lock switch's Save show a spinner while their action runs. A failed
  request no longer leaves Save disabled for good.

**Alternatives.** `loading.tsx` per route (changes 404s to 200s); verifying the session locally with `getClaims()`
instead of `getUser()` (fewer Auth calls, but a weaker check: needs the owner's decision); parallelising the remaining
sequential queries in page loaders (under 40 ms in total once in the same region, so left as they are); a VPS in the
UAE (ADR-010's alternative; more operations work).

## ADR-021 — The lock switch records who unlocked, before the section opens
**Status:** Proposed (the owner approves it by approving the PR) · **Date:** 20 Nov 2026 (gap found by the lead's
wireframe audit: screen 13 and requirements §4 say switching on "records who unlocked")

**Context.** Only a saved change was audited (`change_log`, reason `unlock`); an unlock ended by Cancel left no trace.
`change_log` is written only by its trigger, so it cannot hold an event that changes no row.

**Decision.** A table `unlock_event` (id, at, actor, record `application | enrolment | division | masters`,
record_id, academic_year_id for the masters fee sections, section), append-only by trigger, RLS on with no policies,
audited like `export_log`. `LockSection.onUnlock` is required: after the confirm it calls
`unlockAction` (zod → `authorize()` with the permission and institution scope of that section's own Save, kept in one
table in `lib/actions/unlock.ts` → `recordUnlock` through `withActor`); the section opens only when the row is
written, otherwise it stays locked and shows why. Screen 5's Activity log lists the form's unlocks beside its saved
changes. Unlock events hold no family data, so retention and the go-live wipe leave them.
The actor is a plain uuid with no FK, as in `change_log`: an audit row that refuses deletes must not stop a staff
account being deleted (go-live B10 deletes every test account, which cascades to `user_profile`). The same migration
(`audit_actor_no_fk`) drops `export_log`'s actor FK, which had the same latent problem.

**Alternatives.** Writing unlocks into `change_log` (breaks its trigger-only rule); recording after opening, fire and
forget (an unrecorded unlock would still open); one unlock action per action file (the same checks, scattered).


---

## ADR-022 — A division is renamed behind its switch; moving a student to another division is the coordinator's
**Status:** Proposed (the owner approves it by approving the PR) · **Date:** 23 Nov 2026 (the owner's decision of 23
Nov 2026, requirements §5; the implementation is the lead's call)

**Context.** The owner decided that a division can be renamed and that an Enrolled student can move to another division
of the same grade and year, each behind a record's switch, and that the cards follow with a new version (screen 0:
"Everything stays changeable"; screen 9: a changed division regenerates the cards). The wireframe draws neither.
Correcting grade, admission type or admission date after approval is not part of it: it waits for the owner.

**Decision.**
- **Rename.** The division record on screen 8 also takes its name, with the rules of "+ New division" (1–40
  characters, trimmed). A name used by another division of the same institution, grade and year, in any letter case,
  is refused at the name field. The unique key `division_inst_year_grade_name` compares names as typed, so naming is
  serialised per institution, grade and year (`lockDivisionNames`, a transaction advisory lock as for admission
  numbers, ADR-015) in "+ New division" and in a rename; no migration. The save locks the division row before it
  reads the name, so a save from a page opened before a rename sees the new name and any change it makes refreshes.
  A changed name refreshes the documents of every enrolment in the division (`refreshDocumentsIn`,
  `inScope.division`, reason `change`) in the same transaction: the ID and OT cards print "grade · division" and get a
  new version; the letter does not print the division, so its hash does not move and it keeps its version. Permission
  and scope stay those of the division save (`division.manage`, the division's institution); its switch stays section
  `division`.
- **Move.** A "Division" section on the student record (screen 12), behind its own switch, lists the divisions of the
  enrolment's institution, grade and year; it shows only for an Enrolled enrolment and a user who may place students.
  Permission: `enrolment.allocate` against the enrolment's institution, the permission that already writes an
  enrolment's division (screen 8's Allocate). Today it is held by the same roles as `division.manage` (academic
  coordinator, super admin); if the two are ever split, a move follows placement, not the division record. An officer
  cannot move a student. The switch is section `division` of record `enrolment` in `unlockAction`.
- `moveStudent` (`lib/workflows/divisions.ts`) locks the target division, then the enrolment (allocation's order, so
  the two cannot deadlock), refuses a division of another institution, grade or year (one answer for all, and for an
  unknown id), a stale page (the enrolment's `version`) and an enrolment that is not Enrolled, then sets the division
  and version + 1 through `withActor` with reason `unlock`, and refreshes the enrolment's documents with reason
  `change` (new card versions, old ones kept). `allocated_by` / `allocated_at` keep the first allocation; the audit
  log holds the move. A full division warns, as allocation does, never refuses; the lock switch shows the warning
  after saving. The roll is computed on read (alphabetical), so both rolls follow with no write.

**Alternatives.** A move under `division.manage` (the same roles today, but it guards the division's own record, not
where a student sits); a move as a button on screen 8 (the owner placed it behind the student record's switch);
refreshing the letter on a rename (it prints no division: a version identical to the last would be noise, and the hash
rule already prevents it).

## ADR-023 — Grade, admission type and date are corrected after approval behind "Officer confirms"; a grade change re-prices and may undo the allocation
**Status:** Proposed (the owner approves it by approving the PR) · **Date:** 23 Nov 2026 (the owner's decision of 23
Nov 2026, "Option A", requirements §5; the implementation is the lead's call)

**Context.** "Officer confirms" on screen 5 (grade, admission type, admission number, admission date) closed once a
form was decided, so a wrong grade, type or date could not be corrected after approval. The plan is frozen at
approval (ADR-017) and a division belongs to one grade (`enrolment_division_fk`, data-model §5.4). The owner chose
Option A: a grade or type correction re-prices the standard fees from the sheet, keeps the officer's discounts and
one-off lines, shows the old and new totals before saving and gives the letter a new version; a student with a
division goes back to "Approved, no division yet" and is allocated again; a date correction only gives the letter a
new version.

**Decision.**
- **Where.** After approval the "Officer confirms" record opens behind its switch while the enrolment is Approved or
  Enrolled. It takes grade, type and date; the admission number is shown, not sent (a number is for life; the strict
  schema refuses one). Grades are the active grades of the programs the form's institution runs (`gradeRun`, shared
  with the first confirmation); the institution and the academic year never change. A rejected form, and a Completed
  or Withdrawn enrolment, stay closed.
- **Who.** A new action `application.correct` (officers and the super admin, institution-scoped; never coordinators).
  Neither existing action fits alone: `application.review` guards the open form's officer fields, `feePlan.unlock`
  only the fee lines, and a correction rewrites both, the enrolment and possibly its division. The switch is section
  `correct` of record `application` in `unlockAction`, mapped to the same action as its Save (`correctAction`).
- **Re-price** (`repriceInput`, pure, `lib/applications/fee-plan.ts`): the tuition and fee types of the corrected
  grade and type from the sheet (`loadFeeStructure` for the form's institution and year; registration is 0 for a
  re-registration and tuition takes the re-registration rate, as at approval). Kept: the officer's choices of *which*
  lines apply (✕ lines stay removed, selected fee types stay taken), the one-off lines, the discounts (the sibling row
  stays as `syncSiblingDiscount` left it: the verdict does not change) and the transport line as frozen (it is priced
  by area, not grade, so a hand-set transport amount stays). An amount set by hand on a tuition or fee-type line is
  replaced by the sheet's figure for the new grade. The plan is written by `freezePlan` (every line again, plan
  `grade_id`, `admission_type`, `version` + 1; `frozen_at` becomes the correction's time).
- **Check before saving.** A grade or type change answers first with error `check_fees` and a preview
  (`repriceChanges`: each line whose yearly figure moves, a hand-set figure marked, and the yearly totals On
  admission · Terms 1–3 · Year, old and new; and the division given up, if any). It saves only with "I have checked
  the new fees" ticked and `fees`, the fingerprint of the plan shown (`feeFingerprint`, as Approve uses, ADR-017): a
  plan or masters change in between answers with a fresh preview. A date-only change needs no tick.
- **One transaction** (`correctApplication`, `lib/workflows/correct.ts`, `withActor` reason `unlock`): the form's row
  lock, the form's `version` (a stale page is refused), the enrolment row locked; the form's grade, program, type and
  date; the plan (when re-priced); the enrolment's grade, program, type and date; `refreshDocuments(enrolment,
  "change")`, so the letter gets one new version and old ones are kept.
- **Division.** A grade change of an Enrolled student clears the division and `allocated_by` / `allocated_at` and
  moves the enrolment back to Approved (`enrolled → approved` added to `ENROLMENT_MOVES` for this correction only;
  `statusChoices` never offers it and the Change status schema accepts only Completed and Withdrawn). The student
  waits in screen 8's "Approved, no division yet" under the new grade. The cards printed so far stay as old versions
  (`cardFacts` is null without a division, so no card is written); the next allocation writes their next versions
  (reason `change`, as `refreshDocuments` does once a card exists). A type-only or date-only change keeps the division.

**Alternatives.** Reusing `application.review` (it would let anyone who reviews forms re-price a frozen plan) or
`feePlan.unlock` (a fee permission deciding a grade and a division); keeping hand-set amounts on grade lines (they were
set against the old grade's figures); re-reading transport from the masters (the grade does not price it, and a
masters change since approval would move it silently); a new status choice "back to Approved" on screen 12 (the owner
tied it to the grade correction only); a separate confirm page for the preview (the second save with a tick is the
smallest flow that shows the figures first).

**Amended 24 Nov 2026 (Phase 2, requirements P2.11).** The re-price keeps each line's month ticks and term, matched
by line key; after a family's first payment this correction is the only change that re-prices the letter's fees.

---

## ADR-024 — Fee collection is built in the ERP; the statutory books stay in accounting software
**Status:** Accepted · **Date:** 24 Nov 2026 (the owner: "let us build the fee plan ourselves") · the part on the books
replaced by ADR-042 (13 Dec 2026)

**Context.** Phase 2, fee collection (collect fees, invoices, refunds, refund letters) and later the accounts portal could be built
here, run beside the ERP as an open-source ERP (ERPNext with its Education app, Odoo with OpenEduCat), or bought.
The fee portal starts from data only this ERP holds: each student's own fee plan frozen at approval (ADR-017), the
30/40/30 terms, the named discounts and the admission letter. Proper books (double entry, bank reconciliation, the
VAT return, financial statements, UAE e-invoicing for B2B from 2027) are a different job.

**Decision.** Fee collection is built in the ERP on the existing fee plan, to the owner's flow
(`docs/wireframes/raiz-fee-wireframe.html`). The ERP does not grow a general ledger: when the accounts portal comes,
the statutory books live in accounting software chosen with Raiz's accountant, fed from the payments log (an export
first). So every payment records its terms, mode, VAT split and amount, who took it and the institution; whether income is
also split by fee type is decided with the Accounts portal.
Libraries with permissive licences may be used as before (architecture §13); code is not copied from GPL or AGPL
projects such as ERPNext.

**Alternatives.** An open-source ERP beside this one (a second stack in Python and MariaDB to host, the fee plan
copied and kept in step, screens that do not follow Raiz's flow); a commercial school product (a monthly licence,
admissions done twice or synced, the vendor's workflow); building the books here too (double entry, VAT returns and
e-invoicing are what accounting software already does, and an error there costs Raiz money).

---

## ADR-025 — VAT on receipts: inside the amount paid, split to the fils
**Status:** Accepted · **Date:** 24 Nov 2026 (the owner's answers of 24 Nov 2026: VAT is included in every fee, 5% on
every fee with no exception for tuition, and the receipt shows the VAT split with fils; fee wireframe F4 and F9)

**Context.** ADR-005 keeps all money in whole dirhams. Raiz's tax invoices today show the VAT inside the amount paid,
to the fils (960.00 = 914.29 + 45.71). VAT rounded to whole dirhams would misstate the tax on almost every receipt.

**Decision.**
- Fees, fee plans, terms, months, payments, refunds and balances stay in whole dirhams (ADR-005). A payment is a
  whole number of dirhams.
- The only figures in fils are the VAT split printed on a receipt, a credit note or a refund letter, stored with that
  document as integers: `vat_fils = floor((amount × 200 + 21) / 42)` for an amount in dirhams, which is
  amount × 5 ÷ 105 rounded to the nearest fils (at 5% an exact half cannot occur); `before_vat_fils = amount × 100 −
  vat_fils`. No floats anywhere.
- A credit note reverses its receipt's stored figures exactly; the accounts portal's VAT register adds up the stored
  fils and never works them out again.
- The rate is 5% on every fee. A different rate, or a fee at another rate, is a new ADR (the receipt would then need
  VAT per line).
- Golden tests, beside the fee engine's: 960 → 914.29 + 45.71 (today's template), 1,292 → 1,230.48 + 61.52, 760 →
  723.81 + 36.19.

**Alternatives.** VAT added on top of the fees (every figure on the client's fee sheet and the letter would change);
VAT in whole dirhams (wrong tax on most receipts); decimals or floats for money (rounding drift, the reason for
ADR-005).

---

## ADR-026 — Money records never change; a per-term ledger; payments fill the oldest term first
**Status:** Proposed (the owner approves it by approving the PR) · **Date:** 24 Nov 2026 (requirements Part 2)

**Context.** Phase 2 takes real money. A receipt, once handed to a parent and counted for VAT, must never change, and
the fees it paid can still change afterwards (unticked months, a withdrawal, a correction), so a term can end up
overpaid. The owner chose: pay the oldest unpaid term first; overpaid money is carried to the next term or refunded.

**Decision.**
- `payment`, `refund` and `term_entry` are insert-only; the only update ever allowed is a payment's cancellation
  columns, set once (database triggers, not only the app). Corrections are new rows: a cancellation, a carry, a refund.
- What a term holds is a ledger: signed `term_entry` rows per enrolment and term (payment, cancellation, carry out and
  in, refund). Paid = their sum. Pending and overpaid are worked out on read against the term's current total, so a fee
  change never rewrites a past payment.
- A payment is split across terms **when it is saved**, oldest unpaid term first, and the split is stored. Re-splitting
  history after a fee change would move money between terms behind the parent's receipt.
- Every action is one `withActor` transaction; a test asserts that money held equals receipts minus refunds for every
  enrolment after every workflow. A cancellation that would leave a term below zero paid is refused.

**Alternatives.** Editable payments (no audit-proof record, VAT corrections impossible); a running balance column
(drifts, cannot say which term a dirham belongs to); allocating on read (a fee change would silently re-assign old
payments); a general double-entry ledger (the accounting software's job, ADR-024).

---

## ADR-027 — Receipt and credit-note numbers: each institution's format, gap-free counters
**Status:** Proposed (the owner approves it by approving the PR) · **Date:** 24 Nov 2026 (requirements P2.7)

**Context.** A tax invoice needs a unique, sequential number. The owner wants the format and first number set per
institution, as admission numbers are (ADR-019). Unlike admission numbers, these are never typed: the system issues
them, and two people may collect at the same moment.

**Decision.** The format rules of ADR-019 plus `{T}` (the term of the payment date), with one difference: a **year
token (`{YYYY}` or `{YY}`) is required**, because the counter restarts each academic year and a yearless format would
repeat last year's numbers.
Each (institution, kind, academic year) has a `number_counter` row; the payment's transaction takes the next number
with `update … set last = last + 1 returning`, which locks the row until commit, so concurrent collections queue and a
rolled-back payment gives its number back: no gaps, no repeats. The counter starts at the configured first number and
restarts each academic year; a format already used by another institution is refused, because numbers are unique
across institutions. A changed format affects the next number only. Tested with two collectors at once.
Added after the plan-ready review (24 Nov 2026, requirements P2.11): a format needs a year token; formats that differ
only in counter width count as the same; an institution's receipt and credit-note formats differ; the counter row is
made on first use and never goes below the first number; carried-over payments keep their sheet numbers, and the
first number continues after the sheet's last.
Added when M10 was built (25 Nov 2026, `docs/plans/M10.md` decisions 3–5): `{T}` is allowed only in the receipt
format, at most once; a credit note comes from a cancellation or a refund and nothing defines its term, so its format
refuses `{T}` until the owner asks for one, as admission formats do. Clashes are checked in the save: all four money
formats (two kinds, both institutions) compared with `{N…}` reduced to `{N}`, every institution row locked first and
read again after, so two saves at once cannot both pass; the UNIQUE on issued numbers (M12) is the backstop for
overlaps the comparison cannot see (a literal `T1` against `{T}`, a format given up earlier in the year). A new
institution gets `<SHORT_CODE>-T{T}-{YYYY}-{NNNN}` and `<SHORT_CODE>-CN-{YYYY}-{NNNN}` and is refused if they clash.
Changed in stage 1 (20 Dec 2026, PR 7; the owner, 18 Dec 2026, Q11 and ADR-048): a number is in the series of the institution's
year the money is received in, whichever year it pays for, and a credit note in that of the day it is issued; each year has a first
number of its own, 1 for a new one. Numbers are unique in their own institution, no longer across both: another institution's
format is not compared, and a sheet's numbers come in as they are. `issued_number` lists every number on a document, so a receipt's
cancellation and a refund cannot share a credit-note number, which the two UNIQUEs on separate tables could not see.
TRN and IBAN (15 digits; `AE` + 21 digits passing the ISO 13616 mod-97 check) are typed with spaces and stored
without; the bank fields are optional; a receipt is refused while the TRN is empty (M12).

**Note, 25 Dec 2026 (stage 6, DR-61).** The number is taken by one statement, `insert … on conflict do update set last = greatest(last + 1, first)
returning`, which makes the row on first use and locks it the same way.

**Alternatives.** A Postgres sequence (gaps on rollback); "highest existing + 1" as ADR-019 does for suggestions (two
collectors could take the same number); one shared series (the owner wants one per institution).

---

## ADR-028 — The Accountant role and the fee permissions
**Status:** Proposed (the owner approves it by approving the PR) · **Date:** 24 Nov 2026 (the owner: a new role, set
up and given institutions like the others; the officer collects and adjusts at admission; the super admin can do
anything)
**Replaced in part by ADR-040 (7 Dec 2026):** the officer's "until a division" limit, "one role per person" and the
officer's lack of carry and the payments log.

**Decision.** `accountant` joins `user_role` (one role per person, institution-scoped through `staff_access`, made on
screen 10 like any staff). New actions in `lib/authz`: `fee.read`, `fee.collect`, `fee.adjust` (month ticks, amounts,
added fees), `fee.carry`, `fee.refund`, `receipt.cancel`, `payment.log` (the log and its CSV); receipt settings use
`masters.manage`. Accountant: read, collect, adjust, carry, log. Admission officer: read, collect, adjust, and the
workflow refuses them once the enrolment has a division. Super admin: everything. Coordinator: none. Refund and
cancel stay with the super admin, so the person who takes cash never makes it disappear. Money documents (receipts,
credit notes, refund letters) are read under `fee.read`, not `document.read` (which the coordinator holds); the letter
and cards keep `document.read`. Discounts after approval are `fee.adjust` (requirements P2.11).
Added when M10 was built (25 Nov 2026, `docs/plans/M10.md` decision 8): the accountant reaches only fee collection.
No Dashboard link; `/dashboard` (and so the sign-in and `/`) sends a role holding neither `application.review` nor
`enrolment.allocate` to `/fee-collection`. `/submissions` and `/submissions/new` now need `application.review`
(until M10 they listed the forms in scope for any signed-in user). `ROLES` in `lib/authz` is the one role list
(`Role`, the invite and Staff access validators, `create-staff`), kept equal to `user_role` by a unit test.

**Alternatives.** Giving officers the whole portal (no separation between taking money and adjusting it later);
several roles per person now (blueprint D3: decided with the Teacher or HR portal).

---

## ADR-029 — Email to parents through the school's Zoho Mail, with nodemailer
**Status:** Accepted (the owner, 30 Nov 2026: "add nodemailer"; the school's mail is Zoho Mail, not Google
Workspace) · **Date:** 24 Nov 2026 (the owner: receipts and the admission letter by email once the school's email
works)

**Context.** Phase 1 sends no mail to parents. Phase 2 sends receipts and the admission letter as PDFs. Raiz uses
Zoho Mail on its own domain, mailbox `office@raizlearning.ae` (go-live B2), which offers authenticated SMTP
(`smtppro.zoho.<region>`, 465 SSL or 587 TLS, an app-specific password; a paid Zoho plan).

**Decision.** `nodemailer` (MIT, no other services) sends through the school's Zoho SMTP with credentials in the
hosting environment only (never in the repository). A send happens after the transaction that made the document has
committed, so a mail failure never undoes a payment; each attempt is an `email_send` row, and a failure shows on the
payment or the Letter tab with Send again. PDFs are attached, never linked, so nothing about a family sits behind a
public address. Mail bodies carry no more than the student's name and the document's title. Built in M15, after B2.

**Alternatives.** A mail service such as Resend or SendGrid (a third party holding parents' addresses and documents,
paid beyond a free tier); Supabase Auth's mailer (for sign-in mail only).

---

## ADR-030 — A staging project: not before Release 1
**Status:** Not now (the owner, 24 Nov 2026: admission and fee collection go live together) · **Date:** 24 Nov 2026
(ADR-010: "a second small project becomes staging when the fee portal starts")

**Decision.** A second free Supabase project, **"Raiz ERP Staging"**, in the org "Raiz ERP", region `ap-south-1`,
holding fictional data only. Vercel preview deployments point at it, so every Phase 2 PR can be tried by the owner
before it reaches production. Migrations reach staging through the same `db-push` workflow (its own project ref and
secret) before production. The free plan pauses a project after a week unused; it is woken before a trial. CLAUDE.md's
"One Supabase project" rule becomes "two: production and staging" when this is accepted.

**Alternatives.** No staging (money features tried first on the live site with real families); a Supabase branch (a
paid feature).

**Outcome (24 Nov 2026).** The owner made admission and fee collection one release with one go-live. Until that day
production holds test data only and is where each milestone is tried, as Phase 1 was (ADR-010), so no staging
project now. Taken up again when a portal is built while production holds real families' data (next year), or if
admission has to go live before fee collection is finished.

**The owner, 27 Nov 2026: staging first after the handover.** Once admission and fee collection are live and the
client works on them, every change goes first to a staging environment on Vercel, where the live check, the manual
tests and everything else happen; production, on the real domain, gets a change only after its build is complete and
tested end to end there. "Right now there is no issue": until go-live nothing changes. Built at go-live (M16): the
staging project above (its own database, so tests never touch the client's data), a Vercel environment pointing at
it, `db-push` to staging first, and the autopilot's merge, live check and owner's tries moved to staging
(`docs/deferred-items.md`).

---

## ADR-031 — A production switch for unfinished portals: not before Release 1
**Status:** Not now (the owner, 24 Nov 2026, with ADR-030) · **Date:** 24 Nov 2026 (blueprint §8)

**Context.** Every merge to `main` deploys to the live site, and Phase 1 holds real families' data from its go-live.
A half-built Phase 2 there could issue real receipt numbers.

**Decision.** One environment setting, `FEE_COLLECTION=on`, turns the portal on: its sidebar group, routes, actions
and the Phase 1 changes it brings (screen 6's lock after payments, Open fees, mid-year joiners, withdrawal unticks).
Absent, everything behaves exactly as Phase 1 and fee routes answer 404. It is on locally, in CI and on staging, off
on production until Phase 2's go-live step turns it on. Additive migrations still reach production with each merge;
they change nothing visible while it is off. A test runs the Phase 1 suites with it off.

**Alternatives.** A long-lived Phase 2 branch (huge merges, conflicts with Phase 1 fixes); merging only at the end
(one unreviewable PR).

**Outcome (24 Nov 2026).** Not needed while production holds test data only: admission and fee collection go live
together, so nothing of Phase 2 needs hiding before that day. Taken up again with ADR-030.

---

## ADR-032 — CI runs on Avrea's runners; production jobs stay on GitHub's
**Status:** Accepted (the owner, 26 Nov 2026: "Yes, use Avrea") · **Date:** 26 Nov 2026

**Context.** The repository is private on GitHub Free: 2,000 Linux minutes a month. Started mid-November, it used them
up by 25 Nov (1,107 workflow runs), and GitHub then refused every job, so M10's PR (#54) could neither be checked
nor merged. About 80% was CI (`check` about 4 and `e2e` about 5 billed minutes per push, 190 runs); the rest small
Auto-merge and smoke-test jobs, each billed as at least a whole minute. At this pace the project needs about 4,000 or
more minutes a month. The owner asked for a way without a monthly bill.

**Decision.** Jobs whose token can only read run on Avrea's runners (`runs-on: avrea-ubuntu-latest`), installed as
Avrea's Repository App on `raiz-erp` only: CI's `check` and `e2e` (`permissions: contents: read`; the repository's
default is read-only too) and the production smoke test. The image is the same as
GitHub's `ubuntu-latest`, Docker included, 2 vCPU and 8 GB. Avrea bills by the second at US$0.004 a minute and gives
US$12 of credit a month (3,000 minutes), expected to cover this project; GitHub counts its runners as self-hosted, so
they use none of GitHub's minutes (GitHub's announced self-hosted charge was postponed and has never applied).
Every job that can write, or holds a production secret, stays on GitHub's own runners: Auto-merge (its token
merges, labels and dispatches CI), CI's `main-guard` (opens an issue; runs only on a direct push to `main`), `db-push`
and the nightly `backup` (`SUPABASE_DB_URL`, the service key, the R2 keys). Together they use well under GitHub's free
2,000 minutes (Auto-merge about 0.6 a run). No job on Avrea holds a production secret: CI's database is the throwaway
local Supabase it starts itself. (Codex, round 1 on #55: Auto-merge's write token should not run on a third party's
machines.)

**Consequences.** Avrea's GitHub App can read the repository and, on a personal account, register runners on it
(Administration permission); the code runs on Avrea's machines, as it did on GitHub's. If Avrea is down or leaves,
the same one-line `runs-on` change moves the jobs back. When the monthly credit runs out Avrea bills the overage at
its rate; the owner watches the console. For the days left before GitHub's minutes reset, the owner set a US$1
GitHub budget (26 Nov 2026), so the jobs on GitHub's runners (Auto-merge, `db-push`) run meanwhile.

**Amended 15 Dec 2026 (the owner: both allowances ran out by mid-month).** From 1 to 15 Dec CI ran 479 times
(about 3,200 minutes, past Avrea's 3,000): 317 PR runs and 162 runs on `main` that Auto-merge started after each
merge; 28 of the last 60 merged PRs changed only docs. Three cuts, none weakening the merge gate: a new push to a PR
cancels that PR's run still going (CI's `concurrency`; runs on `main` never cancel); a PR that changes only `docs/`
and top-level `.md` files runs lint and the unit tests but not the type check, integration tests, build or e2e (its
`e2e` job still passes, with every step off, so Auto-merge's gate is unchanged); and Auto-merge starts CI on the base
after a merge only when the base had moved past what the PR contained, since otherwise the merge commit has the PR
head's own tree, which its CI has just passed. The jobs on GitHub's runners used about 160 minutes in the same
fortnight, so GitHub's 2,000 are being spent elsewhere on the account (other repositories share them). Then the owner made
the repository public (15 Dec 2026), which makes GitHub's standard runners free with no monthly limit: every job,
CI's `check` and `e2e`, the smoke test and Captures included, moves back to `ubuntu-latest`, and Avrea is no longer
used. The always-on AWS runner first planned is dropped: on a public repository a self-hosted runner would run
whatever a fork's PR pushes. The three cuts stay, since they shorten every PR's wait.

**Alternatives.** Paying GitHub for extra minutes (US$0.006 each, about US$12–15 a month at this pace); a
self-hosted runner on a free Oracle server (free, but a server to keep up); this PC as the runner (overloaded, must
stay on); moving the repository to the client's organization (another 2,000 minutes, still too few); making the
repository public (publishes the client's code).

---

## ADR-033 — Autopilot: scheduled runners, one lease, the agent approves within the plan, questions by WhatsApp
**Status:** Accepted (the owner, 25 Nov 2026) · **Date:** 25 Nov 2026 · amends ADR-014

**Context.** The owner wants the project to run end to end without them at the keyboard, one milestone after another,
and to be stopped only for questions they must answer, on their phone. The PC is the main machine but is sometimes
off or overloaded, and Claude's usage limits stop any session until they reset.

**Decision.**
- Two runners start fresh sessions on a schedule: the PC (a scheduled task in the desktop app, hourly) and the cloud
  (a claude.ai routine in the environment `raiz-erp`, every two hours). The next scheduled run carries on from GitHub,
  since every step is pushed (`docs/workflow.md` §10). Amended 28 Nov 2026: each PC run that finds the lease held by
  another PC run supervises it (§11 "Supervisor"): a holder whose app session is gone, stopped or failed is taken over
  at once (`lease takeover`, a compare-and-set on that exact holder, never an owner's), one silent an hour is sent a
  message, one silent two hours is stopped and taken over. The lease line names the holder's session and its last
  write. Why: the app had stopped seven runs on their PR's merge, and crashes and hangs left leases that blocked every
  run behind them for up to 90 minutes, or for ever while a background timer renewed them. Amended 22 Dec 2026: a
  session whose turn merely ended (`isRunning` false, its run `succeeded`) counts as dead only once the lease's last
  write is 45 minutes old, since it may be waiting between turns on a background command; twice (4 and 22 Dec) such a
  live run was taken over.
- A lease keeps the work to one runner, or the owner, at a time: one line on the branch `claude/autopilot-lease`,
  written only by compare-and-set (`scripts/lease.mjs`), so two runs that read it together cannot both take it. Closing
  issue #52 turns the autopilot off. (Until 28 Nov 2026 it was the tag `autopilot-lease`; cloud runs may push only
  `claude/` branches, so the cloud never took an expired lease: five runs failed on 28 Nov while the PC slept. The tag
  stays retired with a lease that never expires, so a run on an old copy can neither take nor renew it.)
- The agent adds `approved` itself when CI and Codex are green and nothing in the PR needs the owner (the owner,
  25 Nov 2026; widened 27 Nov, below). ADR-014's label stays the merge gate; only who adds it changes.
- Questions go to the owner's WhatsApp through the Wuubiz connector, numbered and with options. A reply chooses an
  option or says yes or no; it never authorizes production, secrets, deleting data or weaker security, which wait for
  the owner in a Claude app session.
- A run's main session is the architect; its worker subagents use a cheaper model (`sonnet`) so the plan lasts.
Procedure: `docs/workflow.md` §11.

**Alternatives.** A script that loops `claude -p` and parses the limit message (breaks when the message changes,
needs a terminal left open and bypassed permissions); one long `/loop` session (its context grows without end and it
dies with the PC); a git branch as the lease (every push builds a Vercel preview); the lease in the issue's body (a
read-back after a pause still lets two runs both win, Codex round 2 on #53).

**Risks.** Mistakes made with nobody watching build on each other: CI, the golden tests, Codex, the stops (three
review rounds, a task failed in three runs) and the owner's try of each milestone are the guard. The runners use the
owner's whole Claude plan. WhatsApp delivers only within 24 hours of the owner's last message; the owner writes daily.

**Amended (the owner, 27 Nov 2026).** The owner does not review PRs and wants no approval asked that they would give
anyway. The agent, in an app session or a run, approves its own PRs and plans when nothing in them needs the owner
(`docs/workflow.md` §3): the owner is asked only for a business decision, a change the agent recommends to what is
agreed, a scenario the docs do not settle, or a technical decision of weight (architecture, a dependency, cost,
security, a command against production). Schema that implements the agreed screens is the agent's to decide. A
milestone ends with a WhatsApp note, not an acceptance question. The guards above stay; the owner's try of each
milestone becomes optional, so a problem is found later, when the owner reports it, or at UAT.

**Amended (27 Nov 2026, after two stalls; the owner: "it should never sit there").** Twice on 27 Nov a run ended its
turn with nothing left to wake it and sat on the lease, so the next runs stood still: the 03:14 UTC run took a
`/security-review` report as its last word (idle from 10:53 UAE until its lease ran out at 12:21; the 11:14 and 12:14
runs stopped), and the 09:14 run waited on an `until … jq …` loop that could never end because the PC has no `jq`
(idle from 14:37 UAE until the owner asked at 14:47). Decision: a **watchdog**, an async Stop hook (`asyncRewake`)
in `.claude/settings.json`, wakes a run that has been idle 15 minutes while it holds the lease; waits must end by
themselves on error; a technical problem the run cannot fix goes to the owner on WhatsApp and the run carries on with
other work (`docs/workflow.md` §11). Proven in the desktop app: a test hook woke an idle session after 20 s.
Alternatives: a Stop hook that refuses every stop while the lease is held (a run must be able to rest while its
background agents work); a shorter lease (a long worker task would lose it midway; and a holder that is alive but idle
would still block until it ran out).

**Amended (the owner, 27 Nov 2026, evening): production is the agent's too.** The owner: "I don't need to manually do
anything because I am asking to do it to you anyway … everything except the business questions, client questions,
details from client, confusions, gaps, or technical issues should be asked from me … everything else including
pushing to production, db run, github actions, approval should be taken care by the architect." So, superseding the
first amendment's "command against production" and "technical decision of weight": the agent runs `db-push` itself
after a merge with migrations (a dry run that must list exactly the merged migrations, the apply, a dry run that says
up to date: `docs/workflow.md` §11 step 5), runs GitHub Actions workflows, approves its PRs, and decides the
architecture and new dependencies, recording them. The owner is still asked for secrets and sign-ins, deleting or
rewriting data (a migration that would is a stop), weaker security and spending money (§3). First use: M12's four
migrations, 27 Nov 17:28–17:34 UAE (runs 46007348131 dry, 46007930033 apply, 46008301398 up to date). Until go-live
production holds test data only; after it, changes go to staging first (ADR-030).

**Amended again (the owner, 27 Nov 2026): ADR-034.** The agent tries every merge on the live site itself.

## ADR-034 — Live check: the agent tries every merge on the live site as the signed-in super admin
**Status:** Accepted (the owner, 27 Nov 2026) · **Date:** 27 Nov 2026 · amends ADR-033

**Context.** Since ADR-033's amendment the owner's try of each milestone is optional, so a problem the tests miss (a
difference only production has: its data, its environment, its migrations, the deployed build) would surface only
when the owner happens to look, or at UAT. The owner is signed in to the live site as super admin in the desktop
app's built-in browser and asked (27 Nov 2026) that the agent check the live site after each build, the scheduled
runs included, so nothing waits for the owner's own check.

**Decision.** After every merge that changes the app, once CI on `main`, the smoke test and (with migrations) the
owner's `db-push` are green, the session that merged it, an app session or the PC runner, walks the merged screens and
a short round of the older ones in that browser, at desktop width and 375 px. It writes fictional "Livecheck" test
data only, through the app's own screens, and only kinds the test-data wipe removes. It never signs in, never changes
masters, settings, staff or divisions, never deletes. The cloud runner, which has no such browser, leaves the check to
the next PC run. A problem found is fixed by a follow-up PR before the next milestone's PR is approved. Procedure:
`docs/workflow.md` §2 "Live check" and §11.

**Alternatives.** A Playwright suite against production with a stored staff password (a secret in CI and one more
account to guard, when the owner's session already exists); a staging project (ADR-030: not before Release 1);
waiting for the owner's try (the delay this removes).

**Risks.** The runs act as the owner's super admin on production: the limits above are the guard, and production holds
test data only until go-live, when the wipe clears it (it keeps divisions, so the check creates none). The session can
expire: the check then waits and the owner is asked to sign in again. The browser pane is shared with the owner's own
use of it. Not yet proven: that a scheduled run gets the built-in browser; the first PC run that tries records it.

## ADR-035 — Printed documents: one frame, tabular figures, the older template ids print in it until the wipe
**Status:** Accepted (the owner, 30 Nov 2026: "build as drawn") · **Date:** 30 Nov 2026 · amends ADR-008's practice
for the test data only

**Context.** Before the UAT and go-live the owner asked for a professional design of every printed document
(`docs/plans/doc-redesign.md`). The audit found four different heads on five A4 documents, an institution name that
overprinted its address on the receipt and credit note, an OT card that overflowed, a CANCELLED stamp that came apart,
money columns that did not line up (Poppins ships no tabular figures), and "Sept" beside "Nov".

**Decision.** One frame for every A4 document (`lib/documents/pdf/frame.tsx`): 14 / 18 / 14 mm margins, a grid of
halves and quarters, the head drawn after Raiz's letterhead, a five-size type scale, ruled rows, amounts under "AED" in
**Poppins Tabular** (Poppins with its ten digits made one width, `lib/documents/pdf/fonts/README.md`). A word wider than
its box is set smaller (`fit`), never broken with a false hyphen; text breaks at spaces only. COPY and CANCELLED are a
stamp under the title and a pale diagonal on every page; a receipt past one page carries its number and "Page n of m".
The cards keep the band and ribbon, with the photo, the name across and the QR bottom-aligned (`card-3`). New
documents carry `letter-3`, `card-3`, `receipt-v2`, `refund-letter-v2`, `credit-note-v2`; snapshots are untouched, so
no document gets a new version and no total moves. `formatDate` uses a fixed month table.

**The older ids** (`letter-1`, `letter-2`, `card-1`, `card-2`, `receipt-v1`, `refund-letter-v1`, `credit-note-v1`)
render in the new layout instead of keeping their old renderers. Safe because no document was ever issued to a family:
production holds test data only and the go-live wipe (runbook B11) removes every one of them. Each place says so with a
`shortcut:` comment; after go-live a layout change keeps its old renderer beside the new one (ADR-008, ADR-026).

**Alternatives.** Keeping the old renderers for test documents (about 600 lines kept alive for data the wipe deletes);
refusing the old ids (the live site's test letters and cards would stop printing before the wipe); a second typeface
for figures (the owner chose Poppins only); per-glyph boxes for tabular figures (breaks a PDF reader's copy and search).

**Risks.** The derived font is a Modified Version under the OFL, renamed; Poppins declares no Reserved Font Name. The
fit and line counts use Poppins Regular's advance widths copied into `brand.ts`: a different Poppins file would need
them read again. After the wipe the aliases are dead code until removed (a status item).

## ADR-036 — UI redesign: visual only, annotations are not content, two densities
**Status:** Accepted (the owner, 1 Dec 2026, in an app session after reading the audit: "Approve, plan it"; the four
choices it left open settled the same evening: "Q12 A, Q13 A, Q14 A, Q15 A") · **Date:** 1 Dec 2026 · amends ADR-018

**Context.** On 1 Dec 2026 the owner called the UI amateur and asked for an audit from which a professional
back-office redesign could be planned (`docs/ui-audit/`, #99). The audit found the build technically sound
(Impeccable's audit 14/20, colours from tokens, accessible basics) and nine missing rules behind 156 findings: 70 of
the 112 always-visible helper strings are the wireframes' annotations built as text; sizes chosen for a parent's phone
run the staff's desktop screens (16 px inputs, 61 px table rows); no layer formats a value before it is shown; one
white rounded card is the only layout tool. Its file 06 asked five things before a plan (A1 to A5).

**Decision.**
1. **Scope: UI and visual only** (the owner's brief): typography, spacing, colours, surfaces, component styling,
   table density, icons, copy wording, the formatting of displayed values, and how an existing rule is presented. No
   change to a business rule, a validation, a status or its transitions, a permission, a route, the data model or an
   API.
2. **A wireframe's annotations are not screen content** (A1). A wireframe still decides a screen's fields, options,
   actions, their order and the flows (ADR-018, unchanged). Its notes on what a step does, its rules tables and its
   worked examples are notes to the builder. An explanatory sentence on a screen is one of six things, or it leaves
   the screen: a field hint, a tooltip, a condition the UI shows, an inline error, feedback after an action, an empty
   state (`docs/ui-audit/03-root-causes.md`, RC1). The rule a note described stays enforced in code and tested.
3. **The design system is rewritten** (A2). Direction A "Roots" stays as the brand: Raiz purple, the logo, the ribbon
   on sign-in. The scale, the surfaces, the status colours and the component set change; `docs/design-system.md` is
   replaced by the redesign's first stage.
4. **Two densities** (A5). The parent form keeps phone sizes (16 px controls, 44 px targets). The staff portal gets a
   dense desktop scale; its screens must still not break at 375 px.
5. **Foundation first.** Tokens, a display-format layer and a component set come before any screen; screens then
   change by composition, one page template at a time (RC2, RC6, RC8).
6. **The lock switch and the ban on the word "edit" stay** (CLAUDE.md). The redesign may give the switch a tooltip and
   a clearer unlocked state.
7. **Nothing from `docs/ui-audit/06-out-of-scope.md` B to G** (defaults, confirmations, sorting, pages, a flag
   filter, new routes, data renames) is part of the redesign unless the owner picks the item.
8. **Acceptance is measured.** The audit's scripts (`docs/ui-audit/tools/`) run again after each stage and the
   numbers are compared with the audit's.

**Settled by the owner** (asked on WhatsApp on 1 Dec 2026 as Q12 to Q15; answered in the app session that made the
audit, 1 Dec 2026 19:55 UAE, word for word: "Q12 A, Q13 A, Q14 A, Q15 A").
9. **The redesign ships before go-live**, in stages; go-live and the client's UAT wait for it (Q12 A).
10. **The staff screens are set in Inter** (tables, forms, amounts). Poppins stays on sign-in, the parent form and
    every printed document. This reverses "Poppins only" (the owner, 30 Nov 2026) for the staff screens only: the
    documents keep Poppins and ADR-035 is unchanged (Q13 A; the audit's A3).
11. **Money on screen is "AED 2,700"**: the currency and whole dirhams, no decimals. The VAT lines of a receipt keep
    their fils (Q14 A; A4).
12. **The sidebar is regrouped by task**: Admissions, Academics, Finance, Settings. Each screen has one name; the two
    "Students" become "Students" and "Fee accounts"; same pages, same permissions (Q15 A). So the regrouping of
    `docs/ui-audit/06-out-of-scope.md` section E (E1 to E3) is in scope; the rest of sections B to G stays out
    (point 7).

**Alternatives.** Fixing screens one by one (repeats the nine causes on every screen); a new look only (leaves the
helper text, the raw values and the page structure); changing rules together with the look (the owner ruled it out).

**Risks.** The e2e tests find elements by their text and labels, so every copy change updates the tests in the same
PR, and no assertion about behaviour may be weakened to get a pass. Removing a note removes a reminder of its rule:
the rule's test must exist first. The redesign comes before go-live (Q12 A), so the go-live date moves by its length.

## ADR-037 — UI redesign: how it is built, and how "nothing else changed" is shown
**Status:** Accepted (the lead, 1 Dec 2026; technical, made with the plan `docs/plans/ui-redesign.md`; the owner may
overrule) · **Date:** 1 Dec 2026 · builds on ADR-036

**Context.** ADR-036 says what the redesign may change: how the product looks and reads, never how it works. The plan
needed decisions on how to build that and how each pull request proves it, and they will outlast the plan: later
portals are built on the same parts.

**Decision.**
1. **Exports and printed documents are outside the redesign.** No string that reaches a CSV file or a PDF changes.
   Display formatting lives in `lib/format.ts` and `components/ui/`; the functions that feed exports and documents
   (`formatAed`, the label maps, the joined labels the read functions return) are not changed. Where a word is
   printed on a document or written into an export, the screens use that word. A screen that mirrors paper (the
   letter, the cards, the statement) shows what the paper prints.
2. **Native form controls stay native elements, restyled** (select, checkbox, radio, date, file): server actions
   read the same `FormData`, phones keep their own pickers, and the tests' locators hold. Radix (already installed)
   only for what has no native element: tooltip, popover, toast. Dialogs stay on the native `<dialog>`. The redesign
   adds no dependency.
3. **Density is an attribute.** `data-density="dense"` on the staff layout and `"comfortable"` on the public and
   sign-in layouts; type steps, control heights and the UI typeface are CSS variables set per density.
4. **A lint ratchet for the design scale** (`scripts/design-scale.mjs`, beside the colour guard): off-scale classes
   and raw values are refused in `app/` and `components/`, with a list of files not yet migrated that may only
   shrink and is deleted at the end.
5. **Every redesign PR carries its proof**: no file changed under `lib/workflows`, `lib/db`, `lib/authz`,
   `lib/fees`, `lib/validators`, `lib/documents`, `lib/applications`, `supabase/`, `tests/integration` or
   `app/api`; no route added, removed or renamed; the lockfile unchanged; and, per e2e spec, no fewer tests and no
   fewer expectations than on `main`. An e2e spec may change its locators and the copy they match, never what it
   asserts about behaviour.

**Alternatives.** A styled select and calendar from the component kit (a different DOM, so every form and every test
that picks an option is rewritten, and phones lose their own pickers). Formatting inside the read functions (changes
what the CSV exports contain). A permanent CI job for the proof (it would refuse the next feature that touches a
workflow; the proof belongs to these PRs only).

**Consequences.** A grade reads "Grade 3" on screen and prints as it is stored on the letter and the cards until the
data itself is renamed (`docs/ui-audit/06-out-of-scope.md` G1). Two refusal messages in workflow files keep their
wording until a follow-up of their own (the plan's §13, H3).

## ADR-038 — The owner's changes of 7 Dec 2026: a month's own figure, fee-type months and terms, documents
**Status:** Accepted (the owner decided the behaviour in an app session, 7 Dec 2026; the lead the design) ·
**Date:** 7 Dec 2026 · plan `docs/plans/changes-7dec.md` · amends requirements §4.2, §4.5, §4.8, P2.3, P2.4

**Context.** The owner asked for nine changes (requirements, "owner, 7 Dec 2026"). Five need the database: a fee
line whose months carry different figures for one student, fee types that name their months or term, added fees
whose months or term are chosen, and documents uploaded with the form. Production holds test data only, but the
design must not move any figure of an existing plan.

**Decision.**
1. **A month's own figure is a column of the line:** `fee_plan_line.month_amounts integer[]`, null for every
   existing row; when set, ten slots (bit order of `month_mask`, April first), each null (the usual figure: the
   line's monthly amount, or tuition's `monthSplit` share) or a whole dirham ≥ 0 (CHECK). Set only on a frozen plan
   (F2). The fee engine reads it in one place (a month's figure) for the terms, the year, `monthFigures` and the
   letter's totals; a null array gives today's figures exactly (the goldens). A changed tuition month is a fixed
   figure: a later discount moves the other months only. A correction (ADR-023) drops the figures of tuition and
   fee-type lines and keeps transport's and one-off lines', as it already does for amounts set by hand.
2. **A fee type names its months and term:** `fee_type.month_mask smallint NOT NULL DEFAULT 1023` (1–1023; a
   one-time type keeps 1023) and `fee_type.term smallint` (1–3, set exactly for one-time types; the migration sets
   Term 1 on existing ones). They are the defaults of the type's line in a plan not yet frozen, combined with the
   joining date: months ∩ the join ticks, term = the later of the two. Changing them is a structure change: it
   reaches forms not yet approved only (§4.5). The grades of a new fee type are its `fee_type_amount` rows, written
   at creation for the chosen grades with one amount: no new table.
3. **An added fee's months and term are chosen when it is added** (F2 and screen 6), stored in the row's existing
   `month_mask` and `term`. Before approval they are combined with the joining date as in 2, so an admission date
   moved later still unticks the months before it; rows written before this change hold all months and Term 1, which
   that combination leaves as they were.
4. **Documents are four columns, not a table:** `emirates_id_doc_path`, `sponsor_emirates_id_doc_path`,
   `passport_doc_path`, `other_doc_path` on `application` and on `student`. Four fixed documents, one of each, with
   the photo's whole life: approval copies them to the student (`to-student.ts`), a re-registration's blank keeps the
   student's, the retention job purges a rejected form's, screen 5 replaces the form's (the old file deleted),
   screen 12 the student's (the old file kept, the form still shows what the parent sent). Each is one PDF in the
   private bucket `documents` (PDF, 5 MB), no storage policies, served by 5-minute signed URLs to staff.
5. **Files go up as they are chosen**, not with the form: a photo is shrunk in the browser (canvas, JPEG, the
   platform's own API), then a public server action (zod, a rate limit per connection: `upload`, 200 per 10 minutes,
   four files for each of the 50 forms; none for signed-in staff; a workflow) checks it
   by its bytes, re-encodes a photo (EXIF dropped) or keeps a PDF (2 MB, not encrypted), stores it in the private
   bucket `uploads` and returns a random token. The form and the staff saves send tokens; the workflow joins a
   document's one or two parts into one PDF with **pdf-lib** (new dependency: merges PDFs and embeds JPEGs, pure
   JavaScript, MIT) and deletes the parts after the commit. The retention job deletes parts older than 24 hours.

**Alternatives.** A child table of month figures (one more audited table and every copy path taught to carry it; the
array rides on the row every path already copies). A `document` table keyed by form or student (re-registrations
and the student record would need two owners; the photo's columns already solve the same life). One form post with
every file (Vercel refuses bodies over 4.5 MB: four PDFs do not fit, and a refused submit loses every file). Signed
upload URLs straight to storage (unchecked bytes in storage until submit; a public token per file).

## ADR-039 — UI redesign round 13e: the agreed screens' flows may change, their rules may not
**Status:** Accepted (the owner, 7 Dec 2026, in an app session, answering Q27, word for word: "q27 C") ·
**Date:** 7 Dec 2026 · amends ADR-036 §1 for round 13e only · plan `docs/plans/ui-redesign.md`, "Stage 13 follow-up 5"

**Context.** Six fresh isolated critiques scored the redesign 26 or 27 / 40 against a target of 33. After round 13d
the points left mostly change what the agreed screens do: Collect fee offers no figure, approval is split between
Details and Fees, Allocation takes one student at a time, Cancel receipt sits in the payment row. ADR-036 §1 kept such
changes out of the redesign. Q27 offered A (record 26 and move on), B (one more round inside the agreed screens) and
C (let the redesign change the agreed screens for the top points).

**Decision.** The owner chose C. In round 13e a screen's flow may change: a figure offered as a button, a step moved
to the tab where the next step is, a bulk action added where the same action already exists on another screen, an
action moved into a dialog. The rules under the screens may not: no schema or migration, permission, route, workflow
function, validation, status, money or document rule changes; each change moves, reuses or relabels an existing
action (`confirmAction`, `allocateAction`, the cancel dialog). Nothing is pre-filled where one click would save money
or print cards (Q20 A). Both wireframes' decision logs record the changed flows (screen 13 and F9), so the wireframes
stay the source of truth (ADR-018).

**Alternatives.** A: stop at 26 / 40 and let the client's UAT judge the flows (recommended in Q27, for that reason;
the owner preferred to fix them first). B: inside the agreed screens only (the reviewers would keep finding the same
flow points).

---

## ADR-040 — Roles per institution, fee collection by the officer, the institution admin
**Status:** Accepted (the owner, 7 Dec 2026, in an app session) · **Date:** 7 Dec 2026 · replaces ADR-028's officer
limit and its one role per person · plan `docs/plans/roles.md`

**Context.** ADR-028 gave fee collection to the officer only until a division, and one role per person. The owner
asked for several roles per person given per institution, fee collection by the officer for the whole year, the
accountant kept to reading, and an administrator for one institution.

**Decision.** The owner's rules are in requirements §5 and P2.1 (7 Dec 2026). The technical points:
1. **Schema.** `staff_access` gets `role user_role not null` (backfilled from `user_profile.role`); its key becomes
   `(user_id, institution_id, role)`; the enum gains `institution_admin`; `user_profile.role` becomes nullable and is
   read only as "is Super Admin" (`= 'super_admin'`); new staff store null there. Additive only: no row deleted or
   rewritten beyond the backfill of the new column. Dropping `user_profile.role` for a boolean is a later cleanup
   (`docs/deferred-items.md`).
2. **`AuthUser`** becomes `{ id, isActive, superAdmin, grants: { institutionId, role }[], institutionIds }`.
   `authorize(user, action, scope)`: a Super Admin may everything; a scoped action needs a grant at that institution
   whose role has the action; a global action (`sibling.search`) needs it in any grant. `may(user, action)` (any
   grant, or Super Admin) replaces `can[user.role].has(...)` in pages, routes and the sidebar. `institutionsFor(user,
   action)` takes the action, so officer in X and accountant in Y lists X's submissions only, and X's and Y's fee
   accounts.
3. **Permission table** (`lib/authz`): `institution_admin` = every action but `masters.manage`, plus two new scoped
   actions also held by the Super Admin: `institution.settings` (fee structure, fee types, transport, copy fees,
   receipt settings, class teachers) and `staff.manage` (the Staff screen, within their institutions).
   `masters.manage` stays global and Super Admin only (years, programs, grades, institution details, new
   institution). The officer adds `fee.carry` and `payment.log`; the accountant keeps `fee.read` and `payment.log`
   only. `staffAccess.manage` is replaced by `staff.manage`.
4. **`collectionScope`** loses the officer's condition (approved, no division): every enrolment from approval on, in
   the institutions where the user has `fee.read`. The workflows' own `authorize` with the enrolment's institution
   decides collect, change, carry, refund and cancel.
5. **The Staff screen** (screen 10, behind the lock switch as today): one line per institution the actor may manage,
   with a tick per role (Institution Admin, Admission Officer, Academic Coordinator, Accountant), and above them a
   "Super Admin" tick shown to Super Admins only. Invite uses the same block. An institution admin sees and changes
   only the lines of their own institutions; a person's grants elsewhere are left as they are and not shown.
6. **The rules of a save** (`saveStaffAccess`, `inviteStaff`): only a Super Admin gives or takes Super Admin;
   Institution Admin ticked in every institution is refused ("Admin of every institution is a Super Admin"), so that
   case is made only by a Super Admin, as Super Admin; the last active Super Admin is never demoted; nobody takes away
   their own Super Admin or their own admin of an institution; at least one role somewhere, or Super Admin.
7. **What each sees.** The sidebar shows a section when any grant allows it. The dashboard's "Signed in as" lists the
   roles. Institution details stay read-only for an institution admin, their Receipts box behind the switch as
   today; Years, Programs and Grades are not in their Settings menu. F2 for a user who may only read shows no switch,
   no Collect fee, no carry, refund or cancel; the officer sees Collect fee and carry, not refund or cancel.
8. **Seeds and scripts**: `supabase/seed.sql`, `scripts/ops/create-staff.ts`, the test helpers and fixtures write a
   role per `staff_access` row; the seed gains one institution admin (fictional) for the e2e.

**Alternatives.** A role list on `user_profile` (cannot differ per institution); a separate `institution_admin`
table (a second place to check every permission); dropping `user_profile.role` now (rewrites data, deferred).

---

## ADR-041 — The owner's changes of 8 Dec 2026: exports, refund requests, every email, card pages, the dashboard
**Status:** Accepted (the owner decided the behaviour in an app session, 8 Dec 2026, "use defaults"; the lead the
design; the dashboard's design waits for Q31) · **Date:** 8 Dec 2026 · plan `docs/plans/changes-8dec.md` · amends
ADR-029 (email: now in Release 1, every step, not after go-live), ADR-040 (the accountant refunds), requirements §4.9
(the QR's payload, the A4 sheet) · replaces `docs/plans/M15.md`

**Context.** The owner asked for fourteen changes (requirements P2.12). Four need design: exports in Excel and PDF,
an officer's refund request approved by someone else, email for every step, and a monthly view of what is due while
fees stay due by term.

**Decision.**
1. **Exports.** `write-excel-file` (MIT; `write-excel-file/node`, `toBuffer()`) writes `.xlsx`; every cell is a string
   or a number, never a formula. A list's PDF uses `@react-pdf/renderer` (A4 landscape). Each export route takes
   `format=csv|xlsx|pdf`; `export_log.filters` keeps the format, so no migration. The fee list's PDF is the call list.
   As built (PR 1, 9 Dec 2026): `export_log.what` keeps its names (`submissions_csv`, `students_csv`,
   `fee_pending_csv`, `payments_csv`); the files hold the stored values (ISO dates, grade names) for sorting, a PDF
   prints them as paper reads them; the Excel file's VAT split is numbers (fils ÷ 100, display only) so it adds up.
2. **Refund requests.** A table `refund_request`, one state change (pending → approved | declined), audited, one
   pending request per enrolment and term. Approval calls the refund workflow inside the same transaction, so its
   checks (scope, TRN, still overpaid, amount) decide; the refund and its credit note stay insert-only money records
   (ADR-026). New action `refund.request` for the admission officer; `fee.refund` gains the accountant. Cancel receipt
   is unchanged.
   As built (PR 2, 9 Dec 2026): cancelling had been checked with `fee.refund`; it now checks `receipt.cancel` (the
   admins'), which is what keeps it unchanged once the accountant refunds. A refusal on approval leaves the request
   waiting; the approver declines it. The paying-ahead question is asked in the browser from `allocate`'s split
   (`paidAhead`), the server's checks are as before.
3. **Email.** M15's decisions stand (nodemailer, Zoho SMTP from the hosting environment, sent after commit with
   `after()`, one `email_send` row per address and attempt, attachments never links, off with a notice when unset),
   widened: `email_send` names a kind and one subject (document, application or enrolment) instead of a document only;
   the kinds are form received, more information needed, not accepted, approved (letter), division allocated, payment
   (receipt), refund (refund letter and credit note), receipt cancelled (credit note), fee reminder, and refund
   requested (to staff). Bodies carry the student's name, the step and the figure the kind needs (a reminder's amount),
   nothing else. No staging step: production holds test data until go-live (ADR-030 stays "not now").
   As built (PR 5, 9 Dec 2026): `nodemailer` 10 with `@types/nodemailer` (dev); mail is on when `SMTP_HOST` and
   `MAIL_FROM` are set (a user and password are optional, so the local mail catcher works), TLS from the start on
   port 465 and STARTTLS on any other. `lib/workflows/email.ts` is the one writer of `email_send` (guard test), for
   every portal's mails, and `lib/email/` holds the transport and the wording. `sent_by` has no foreign key, as the
   audit log's actor has none. A money document is mailed through the print record (`via = 'email'`), and a send no
   address took rolls that print back. The table is insert-only except inside the retention purge, which removes a
   rejected form's mails and their audit copies (`email_send_immutable`, `change_log_immutable`). Staff addresses
   are read from `auth.users` (never written). A reminder run is sent in one `after()` call, one mail at a time;
   a queue comes when a run outgrows the host's time limit. The form's own mail ("form received") is the one a
   stranger can set off, to an address they typed: it carries the reference the system made and not the student's
   name, so nothing typed on the public form is passed on by the school's mailbox; the public form's rate limit
   (50 forms in 10 minutes a connection) bounds how many go out.
4. **Monthly figure.** Pure, in `lib/fees`: a term owes its full total after its last month, nothing before its first,
   and within its own months the month figures (`monthFigures`) of its lines up to the month plus its one-time lines
   from its first billed month (its first month; for a pupil who joins mid-term the first month any line is ticked,
   so nothing is owed before the join), capped at the term's total. The golden plans prove the whole-term case equals today's figure.
5. **Cards.** Each card on its own 85.6 × 54 mm page (CR80, landscape), for a card printer. The QR is plain text
   lines (name, admission number, class, the parents' names and mobiles), error correction M, decoded back in a test;
   the mobiles join the card facts, so changing one issues a new card version.
6. **Charts.** Server-rendered SVG components of the design system, each with its numbers as text; no chart library.

**Alternatives.** ExcelJS (larger, streaming not needed for lists of hundreds); CSV opened in Excel (the owner asked
for Excel files); refund requests as a status on the refund (a refund is a money record and never changes); a
notifications table for the in-app notice (the count of pending requests is the notice); a chart library such as
Recharts (client-side, a dependency for six simple charts).

   As built (PR 6, 10 Dec 2026): the six charts are `ChartBar`, `ChartRing` and `ChartColumns` in `components/ui/`
   (spec in `docs/design-system.md`), no library. The one new dependency is dev `axe-core` 4.14.0, which the dashboard's
   e2e spec injects into the page to check accessibility (it was already in the lockfile as a transitive package; this
   pins it as a direct one). `dashboardData` moved to `lib/db/dashboard.ts` (it now reads fee figures, which come
   through `lib/db/collection`, and `applications` is below that in the import order).

---

## ADR-042 — The Accounts portal keeps full books in the ERP
**Status:** Accepted (the owner, 12 Dec 2026 after asking the client, confirmed 13 Dec: "It keeps full books") ·
**Date:** 13 Dec 2026 · replaces the part of ADR-024 that left the books to accounting software

**Context.** ADR-024 kept a general ledger out of the ERP: Accounts would be a list of money in and out, exported to
the outside accountant's software. The owner then asked for supplier bills, card and Nomod settlement, balances owed by
and to people, deposits, what one institution owes the other, and a balance sheet. Each of those is the second side of
an entry, so a cashbook would have had to grow them one by one.

**Decision.** `docs/remaining-portals.md` §2.
1. **Every entry has two equal sides,** in integer fils, insert-only, per institution. A database rule refuses an entry
   whose sides differ or that is dated in a closed month.
2. **The accountant never types debits and credits.** Each form names something that happened; the server writes both
   sides. Only the super admin's adjustment entry picks accounts directly.
3. **Other portals post through one function,** not by writing the books' tables: fee payments, cancels and refunds from
   Fee collection, a paid salary month and advances from HR (blueprint §8, rule 2).
4. **Fees count when paid; everything else on its bill date.**
5. **Still outside:** filing the VAT return, e-invoicing, fixed assets and depreciation, other currencies, and any link
   to Odoo or ERPNext.

**Alternatives.** The cashbook of ADR-024 (PR #207's first wireframe): no balance sheet, and money on its way to the
bank is counted as if it had arrived. ERPNext or Odoo beside the ERP: two systems to keep in step, and a second place to
learn for one accountant.

**Consequences.** An error in the books now costs Raiz money, so the posting rules get golden tests like the fee
engine's, and the trial balance is checked in CI on a fictional month. The outside accountant works from the reports and
their Excel exports.

**Note, 25 Dec 2026 (stage 6, DR-61).** Point 3: a salary month posts twice, its expense when HR finalizes it and the money leaving when it is Paid.

**Added 1 Jan 2027 (ADR-066).** An entry has two dates, a closed day locks everything that moves money and not only cash, the accountant
pays the salaries HR finalized, and only the super admin closes a day with a cash difference.

---

## ADR-043 — Accounts is built before go-live, on its own branch
**Status:** Accepted (the owner, 13 Dec 2026: "I would suggest building to start now"); points 2 and 4 replaced by
ADR-045 the same day · **Date:** 13 Dec 2026 ·
changes ADR-042's and the blueprint's order (building only after Release 1 is live)

**Context.** What is left for Release 1 is mostly the owner's and the client's: the restore drill, the real tax number
and bank details, the client's UAT, the wipe, sign-off. `main` deploys to the live site, which is where the UAT runs,
and its migrations go to the one production database.

**Decision.**
1. Accounts is built on the long-lived branch **`accounts`**. Each task is a branch of its own with a PR **into
   `accounts`**; CI, Codex and the `approved` label work as on `main`.
2. **Nothing of it reaches `main`,** the live site or the production database before Release 1 is signed off. Its
   migrations are applied only to the local stack and CI until then.
3. **Release 1 comes first.** A fix the UAT asks for is made on `main` and merged into `accounts` the same day.
4. `accounts` is merged into `main` once, through a PR the owner approves, after sign-off and once staging exists
   (ADR-030). Migrations not yet applied anywhere are put after `main`'s newest first.

**Alternatives.** Waiting for go-live (the time is lost). Merging to `main` behind a switch: its tables and its changes
to Fee collection would land in the product the client is accepting. Staging now: a second project to keep for work that
the local stack can show.

**Consequences.** The owner sees Accounts from the local stack, not on the live site, until staging exists. The final
merge is large, so `main` is merged in often and the last review covers the whole difference.

---

## ADR-044 — The brand redesign: the brand book's colours, type and shapes on every screen
**Status:** Accepted (the owner, 13 Dec 2026, in an app session after reading `docs/design/brand-audit/`: "I approve
every correction") · **Date:** 13 Dec 2026 · replaces ADR-036 §10 (Inter on staff screens, Q13 A) and the limits of
ADR-036 §3 on where the ribbon and the yellow appear · plan `docs/plans/brand-redesign.md`. Numbers 042 and 043 belong
to the branch `accounts`.

**Context.** The brand and design audit of 13 Dec 2026 compared the app with the designer's folder "Raiz Works". The
build was sound (18 / 20) and the printed documents carried the brand, but the screens did not (14 / 28): the staff
area could belong to any school, the parent form had almost no brand, the two institutions had each other's colours, and
the sign-in photo showed another school's uniforms. Six wording and flow findings came with it.

**Decision.**
1. **The brand book is the source of every colour**: purple `#743c9d`, green `#00ab7b`, yellow `#ffd43f`, deep purple
   `#361f53`; the greys carry a little of the purple. Screens, charts and printed documents use the same four. Green never
   carries text.
2. **Poppins everywhere, in two weights** (400, 600). The reason for Inter was that Poppins figures did not line up; a
   digits-only cut of "Poppins Tabular" (made for the PDFs, ADR-035) now draws amounts and number columns
   (`tabular-nums`); all other numbers keep Poppins' own digits (14 Dec 2026: equal ones left gaps in plain text).
3. **An institution keeps its own colour on every screen**: Raiz Global (Raiz Buds) green, Raiz Learning Centre (Raiz
   Junior Scholar) purple, as their brochures and uniforms have them, never by position in a list, always beside the name.
4. **The brand's shapes are part of the interface**: a label with a line heads a part of a staff page, instead of a box
   round it; the ribbon is at the foot of the sidebar, on sign-in and on the parent form; the yellow label heads a section
   of the parent form.
5. **The deep purple tile means "what is owed now"** and nothing else, one to a page.
6. **Printed documents change colour now**, all at once and without new template ids, because production holds only test
   data that is wiped before go-live. After go-live a colour change is a layout change and needs a new id (ADR-008).
7. **A parent's typed answers stay on the parent's own phone** until the form is sent (or 7 days): text answers only, no
   file, nothing sent before Submit. Staff's Manual entry keeps nothing.
8. **The rules bind every later portal.** They are written in `docs/design-system.md` and, where a program can check them,
   in `pnpm lint` and the token test.

**Alternatives.** Colours corrected only (the staff area would still be any admin tool with a purple sidebar). Inter for
figures with Poppins for words (two faces in one table row). Drafts on the server (a family's data stored before the
parent chose to send it).

**Consequences.** The look agreed on 1 Dec 2026 (`docs/design/redesign/`) stays the base for structure, density, tables and
page templates; its surface is replaced. A third institution is purple until it is given a colour.

---

## ADR-045 — One handover of the complete project, by 3 January 2027: no portal waits
**Status:** Accepted (the owner, 13 Dec 2026: "other portals dont wait until next year, I have to handover the complete
project within 3 weeks, So remove such rules") · **Date:** 13 Dec 2026 · replaces ADR-043 points 2 and 4, and the
blueprint's "everything below goes live after Release 1"

**Context.** The plan had two steps: Admission and Fee collection first, the other portals after their sign-off or next
year. The owner hands over the complete project within three weeks, so waiting for the first step leaves no time for the
second.

**Decision.**
1. **No portal waits** for next year, for go-live or for Release 1's sign-off. It is built as soon as the owner has
   approved its drawing.
2. **A finished portal is merged into `main`,** with its migrations through `db-push`, once its tests pass and the owner
   has approved it; then it is tried on the live site like each milestone before. Accounts stays on `accounts` until it
   is finished; a portal that needs its tables starts from that branch.
3. **Two portals can be built at the same time** when neither changes the other's tables.
4. **Production holds test data only until the handover's go-live,** then is wiped once. If the owner puts real families'
   data in earlier, what is merged after that day goes through staging first (ADR-030).
5. **Unchanged:** the owner confirms each summary and approves each drawing and each finished portal; fixes to Admission
   and Fee collection come first; CI, Codex and the definition of done hold for every PR.

**Alternatives.** Keeping the branches apart until sign-off (no time left to try the portals). Merging unfinished screens
(the client would test half-built pages).

**Consequences.** The client's acceptance test must cover every portal, and what only the client has (the bank and its
salary-file form, a sample staff form, the Nomod key, phones and SIMs for the buses, the leaving certificate) is needed
within these weeks. Store, the ninth portal, is needed too; the client settles its details later, and no other portal
waits for it (the owner, 14 Dec 2026).

---

## ADR-046 — HR: the staff record carries the login, and a salary month is settled by parts
**Status:** Accepted (the lead, 14 Dec 2026, from the approved HR drawing v1.1 and `docs/remaining-portals.md` §1.2, §3) ·
**Date:** 14 Dec 2026 · plan `docs/plans/M18.md`

**Context.** A person was two things: a login (`user_profile`) or a class teacher's name (`staff_member`), and the books know
whoever owes the school only by login. HR pays people who have no login. A salary month is fixed once finalized, while
leave can still be verified, changed or removed after it, any number of times.

**Decision.**
1. **`staff_member` becomes the staff record,** with an optional `user_id`. Divisions keep pointing at it, the books point at
   it (`book_party.staff_id`), and after the owner has checked the joined list once a trigger refuses a role for a login
   without one. Super admins have no role rows and stay outside the rule.
2. **The draft of a month is worked out on every read and never stored.** Finalize runs the same function in its own
   transaction and writes insert-only lines.
3. **Each line records what it settled** (`salary_part`: which month, which leave, how much). An arrear is what that month
   should have come to, as the records stand now, less what is already settled.
4. **Salary slips and appraisals have their own table** (`staff_document`); `document` stays the students'.

**Alternatives.** A new person table above both (every existing key would move for no gain). A stored draft (must be kept in
step with leave, raises and advances). An arrear written by each late change (a change undone, or made twice before the
next month, would count wrongly).

**Consequences.** A past leave or holiday list corrected late moves money in the next month by itself; HR sees where each
arrear comes from. Salary lines of finalized months must stay as they are, which the workflow enforces.

**Note, 25 Dec 2026 (stage 6, DR-61).** Point 4 was built without a table of its own: what a slip or an appraisal prints is the `snapshot` on its
row (`salary_line`, `appraisal`), which never changes. Point 1 was split in two tables by ADR-051.

---

## ADR-047 — One daily run by the clock, on Vercel
**Status:** Accepted (the lead, 14 Dec 2026; blueprint §5.1 asks for one runner for all portals) · **Date:** 14 Dec 2026 ·
plan `docs/plans/M18.md`

**Context.** HR's expiry emails are the first thing the app must do without anybody pressing a button; fee reminders, parent
invitations and the year's change follow in later portals. The nightly `backup` workflow on GitHub runs by the clock too,
but the mailbox's password is only in Vercel.

**Decision.**
1. **Vercel Cron calls `GET /api/cron` once a day,** at 03:00 UTC (between 07:00 and 08:00 in the UAE). The Hobby plan allows
   one run a day, at any minute of the hour; it costs nothing.
2. **The call carries `CRON_SECRET`,** which Vercel sends by itself. Without the secret set, or with another, the answer is 401
   and nothing runs.
3. **`lib/jobs` is a list of functions.** Vercel may skip a run or make it twice, so each job looks at what is still undone
   and records what it did under a unique key; one that fails is reported to Sentry and the others still run.
4. **Nothing depends on it for safety**: a leaver's login is refused from their last day on every request, not by the run.

**Alternatives.** `pg_cron` in Supabase (cannot send the app's mails without a call back into it). A GitHub workflow (a second
place for the mailbox's password). A queue service (a dependency and a cost nothing needs yet).

**Consequences.** Work that needs more than one run a day, such as the invitations sent 40 an hour when the Parents portal
starts, needs another trigger then. The owner sets the secret once in Vercel.

**Added** (23 Dec 2026, stage 4 PR 8). The reminders of the 28th do not fit the daily run, which the host ends after 300
seconds, and in February they have one day. They have a route of their own, `/api/cron/reminders`, and four entries in
`vercel.json`, 05:00 to 08:00 UTC on days 28 to 31: each entry runs once a day at most, which is what the Hobby plan asks,
and a project may have a hundred. The job stops sending after 240 seconds and the next run carries on. A mail is claimed
before it is sent, in a transaction that ends with the sending, so two runs at once send once; a run that dies in the middle
of one sends that one again.

**Added** (24 Dec 2026, stage 5 PR 3). One queue of mail for everything that goes to many families at once: 40 in all a run (the
daily one and the hourly call of `?job=invitations`), so the invitations and re-registration's mails together never pass what the
school's mailbox takes. The invitations go first. The first refusal ends that kind's mails for the run, not the ones after them: an address refused
for good comes up again in every run, and would keep the others from ever going. A mail waits as a mark on its own
record (`family_login.invite_queued_at`, `re_registration.mail_queued_at`), claimed before it is sent, not in a table of its own.

**Added** (26 Dec 2026; the owner, Q48 A). The hourly call moved from GitHub to Vercel: `/api/cron/invitations`, 23 entries in `vercel.json`, one for each
hour but the daily run's, which ends with a batch. GitHub's schedule drops runs when it is busy: of about 65 hourly runs since 23
December it made 10, four to eight hours apart, so the 800 to 1,000 invitations of the launch would have taken about five days, not the one agreed
(Q41). Vercel starts each entry at any minute of its hour, so two batches may fall close together; the first refusal
still ends the run and nothing is lost. The secret on GitHub is not needed any more.

**Note, 25 Dec 2026 (stage 6, DR-61).** Point 4: the login is refused from the day after the last working day.

---

## ADR-048 — The two institutions are separate in everything
**Status:** Accepted (the owner, 18 Dec 2026, with the answers to the data relations audit's questions) · **Date:** 18 Dec
2026 · `docs/audits/data-relations-2026-12.md` §10.1

**Context.** Raiz Global and Raiz Learning Centre share many things today: the same area prices, one Nomod account, the
same April-to-March year, one current year, one receipt number space. The audit found that every place built on "the same
today" breaks once the two differ (DR-08, DR-22, DR-23, DR-45, DR-67).

**Decision.** *Treat both institutions as separate in the app* (the owner's rule of thumb).
1. **Everything an institution keeps is its own:** masters, academic years and their dates, fee and price lists, number
   series, books and accounts, payment providers, documents, holidays, circulars, and every staff employment.
2. **Nothing is made common because it is the same today.** Where both use the same value, each holds its own copy, and
   changing one never changes the other. A change made in one institution re-versions only that institution's documents
   of open years (Q17).
3. **A human stays one person.** People are shared: a student keeps one admission number for life, a family and its
   guardians are people too (so a sibling at either institution counts for the sibling discount, Q22), and a staff
   member is one person; under
   that person each institution has its own record (an enrolment, an employment); a person has one employer at a time
   (ADR-049). A login is the person's, never an institution's; roles are given per institution.
4. **Money never crosses.** A payment, a payout and a salary belong to one institution; work done for the other is charged
   by a planned entry in the books, never worked out from roles (Q20).
5. **The one exception is a bus.** One bus record serves both institutions (Q4, asked twice); each institution keeps its
   own children, places and fees on it.

**Alternatives.** Shared masters with per-institution overrides (less to enter today, but every override is a rule to get
wrong, and the owner expects the two to differ).

**Consequences.** Things common today become per institution when their portal or stage is built: the current year and
the year's dates (DR-08, DR-22), receipt numbers (DR-23), area prices (DR-45), Nomod (DR-67), staff employment (DR-01).
Values entered once today are entered once per institution.

---

**Note, 19 Dec 2026 (stage 1, PR 2, `s1_years`).** Academic years are each institution's own, and no year is marked current by
hand: it is worked out from the dates. Three points the drawing leaves to the builder: Manual entry also offers the current
year, so the office can enter a child who joins after the parent form has closed; lists that hold both institutions pick a
year by its name and open on "Current" while the two differ; a possible duplicate is looked for in every year whose days
overlap the form's. The flag is now also seen by approval from the list: before, that check compared the form with itself
and never found one.

**Note, 19 Dec 2026 (stage 1, PR 4, `s1_programs_areas`).** Programs, grades and transport areas are each institution's own rows.
`institution_program` is gone: a program names its institution, and every table that names a grade or an area names the
institution with it, so the database refuses the other's. Three points the drawing leaves to the builder: an area has no "active"
switch on screen 10, as before; Copy fees matches grades by program and grade name and brings a missing area along with its
price; an institution's colour (ADR-044) is a column, `institution.tone`, purple unless set, with no control on the screen because
none is drawn.

**Note, 25 Dec 2026 (stage 6, DR-61).** An area has its "In use" switch on screen 10 since stage 5, PR 1.

## ADR-049 — Staff: a person with one employer at a time, one login, roles per institution
**Status:** Accepted (the owner, 18 Dec 2026, following the client: one employer per person) · **Date:** 18 Dec 2026 ·
supersedes ADR-046 point 1 where they differ · `docs/audits/data-relations-2026-12.md` §10.3

**Context.** `staff_member` is one person employed by one institution, with the login on it, and a login exists only with a
role (ADR-046). A person cannot move between the institutions or be re-hired with their history. The owner first allowed a
person to be employed by both (Q1); the client wants one employer per person, and the owner followed the client once the
lead showed what two would cost (one absence reaching two payrolls, two slips a month, an employment HR cannot see).

**Decision.**
1. **A person** (one per human; one Emirates ID, one person) and **employments**, at most one current at a time, which
   the database holds. A move to the other institution or a re-hire ends one employment and starts another, so salary,
   allowances, leave, advances, appraisals, warnings and slips stay with the employment they belong to, paid by that
   institution's books. Each HR sees its own institution's employments.
2. **The login is the person's,** optional, and separate from a parent login. Staff with a role sign in to their work and
   My page; staff without a role are invited from the HR portal and see only My page. It ends with the last day of the
   person's employment, and stays through a move.
3. **Roles are per login and institution,** given at that institution by whoever may give them there (its admin in HR,
   or the coordinator adding a person to the teachers list, as drawn), with no need for an employment there: a person
   employed by one institution may work at the other through a role. They end with the employment; on a move, the old
   institution's roles are taken off unless its admin keeps them. A Super Admin stays outside this rule (ADR-046).
   Salary never follows a role; a charge for work done at the other institution is planned in Accounts (Q20).

**Alternatives.** Two current employments per person (the owner's first answer to Q1): one absence would have to reach
two payrolls (DR-77), with two slips a month and a second employment hidden from each HR. Dropping the one-at-a-time rule
later opens it, if it is ever needed. A second staff record for a move (two records of one human: DR-02). A login only
with a role (staff without one could not see their own slips).

**Consequences.** The largest schema change of the audit (DR-01), made before the Teachers portal and before real staff
are entered: every HR table moves from the staff record to the employment.

**Built in PR 11** (20 Dec 2026). The record is the source of the login's name and sign-in email: saving the person changes both, in one
save. Whoever holds a sign-in address can set a new password with it, so **an admin's sign-in email is changed only by somebody who could make
that admin, or by the admin**; HR is refused. An invitation nobody accepted yet is sent again to the new address. When a login is joined to a
record, the record takes the login's email, which is known to work, and the login takes the record's name. "Employed" for a role is the day
in Dubai, at either institution, held by the trigger `staff_access_record` once HR has started.

## ADR-050 — Terms and billed months are the year's own
**Status:** Accepted · **Date:** 19 Dec 2026 · stage 1, PR 3 (DR-22, DR-54; line A2 of the agreed list) · takes the place of the ten
fixed months (ADR-038 point 1's ten slots, M11's ten bits)

**Context.** April to June and September to March, with terms due on 1 April, 1 September and 1 January, stood in the code as ten
places of a month. Each institution now has its own years (ADR-048) with any first and last day, and screen 10 (v1.1) gives each
year its billed months and the month Terms 2 and 3 start in.

**Decision.**
1. **A month is its place in the year**: bit 0 is the calendar month of the first day. `integer` holds 31 of them. A month that people or
   links name is a calendar month, "2027-10".
2. **The year holds its pattern** in `academic_year.term_months`: three masks, the billed months of Terms 1, 2 and 3. Today's year is
   `{7, 480, 3584}`. One column says which months are billed, which term each belongs to and when a term starts, and a CHECK keeps
   the three in order, so the database cannot hold a term without a month or two terms that share one. The plan had named three
   columns (`billed_mask`, `term2_from`, `term3_from`), which could contradict each other.
3. **Dates follow the year, money follows the plan.** At approval a fee plan takes a copy (`fee_plan.months_from`, `term_months`). What a
   child owes per month and term, and the months on their screens, come from that copy; when a term is due, what is due now and a
   receipt's `{T}` come from the year. So a month added to a year later changes nobody's fees (the plan's gap 1, the owner's yes).
4. **"Every month" is a value of its own** (`2147483647`), kept while a fee type or a plan not yet approved has all the year's billed
   months ticked: it follows the year when a month is added. An approved plan holds its months one by one.
5. **A year whose first day moves to another month** takes its masks along in the same save: the same calendar months stay ticked. A year
   change that would take away a month an approved child has ticked, or move it to another term, is refused, naming the first such
   month and how many children have it.
6. **A term's due day** is the first of its first billed month, or the year's first day when that is later.

**Alternatives.** A table of months per year (a row each, with its term): right if a month ever carries more than its term; today it
adds a join to every fee read. Working an approved child out from the year as it is now, with no copy: a month added in the middle
of a year would share their tuition anew and change terms already paid.

**Consequences.** Every golden figure is unchanged. The month columns, ticks and the Month picker follow the year, whatever its length.
A third term's share stays what the first two leave of 30 / 40 / 30, however many months each has.

## ADR-051 — A person and their employments are two tables
**Status:** Accepted · **Date:** 19 Dec 2026 · stage 1, PR 5 (DR-01, DR-02, DR-21, DR-58, DR-76, DR-82; lines B1 and B2 of the agreed
list) · how ADR-049 is built; takes the place of M18's one row per person

**Context.** ADR-049: a person has one employer at a time, and a move or a re-hire keeps the history. `staff_member` held the person,
the job and a fixed institution in one row, and nine tables hung on it.

**Decision.**
1. **`staff_member` is the person**, kept once for both institutions: name, date of birth, contact, photo, bank account, login.
   **`staff_employment` is the job**: institution, title, department, dates, contract, ministry number, last day.
2. **What an institution pays, gives or decides names the employment**: salary, allowances, leave, bonus and deduction, advance, salary
   line, appraisal, warning. The Emirates ID, the passport and the spouse's are the person's. A visa and a work permit are issued for one
   employer, so they name the employment as well.
3. **The person stays what a class and the books name.** A division's class teacher and a book of Accounts are a human's: a debt does
   not end with a job.
4. **The database holds the rules**: no two employments of one person overlap, at either institution (exclusion constraint
   `staff_employment_one`); one Emirates ID is one person; an employment never changes its person or institution; a salary line, an
   advance and a payment stay inside one institution, down to the account the money leaves from. The same IBAN may be two people's.
5. **An address and a form name the employment** (`/hr/staff/<employment>`), since each HR sees its own institution's employments.
6. **The rows of today keep their ids**: the first employment of each person has the person's own id, so no finalized month was
   rewritten. New ones have an id of their own, and the tests give everybody an earlier employment, so a mix-up cannot pass.
7. **A name joined to a record is gone**: its classes and its book go to the record (H13). A book the record already has stays, and the
   name's is switched off beside it with its debts.

**Alternatives.** An institution and dates on every row that hangs on the person: each would repeat the employment and could contradict it.
Keeping the one row and copying it for a move: two records of one human (DR-02).

**Consequences.** Every HR read joins the two tables (`RECORD`, `itsPerson` in `lib/db/hr/staff.ts`). The screens are as they were; finding
the person first, moving and re-hiring are drawn in HR v1.2 and come with PR 10, a login without a role with PR 11.

**Built in PR 10** (20 Dec 2026). The employment a day counts is `employmentOn`. The person's part of a profile (details, documents,
bank) is changed by the HR of the current employment, or of the last one (`personInstitution`), and the super admin; what an employment holds,
by its own institution's HR. A move is taken back by deleting the employment it started, and the foreign keys refuse that once anything hangs on it.

## ADR-052 — A portal menu after sign-in: one tile for each portal, each portal with its own menu
**Status:** Accepted (the owner, 20 Dec 2026, Q36, word for word: "Approve as drawn") · **Date:** 20 Dec 2026 ·
replaces the one-sidebar rule of the "New portal checklist", point 3 (`docs/design-system.md`, ADR-044) ·
`docs/wireframes/raiz-portal-menu-wireframe.html` v1.0 (screens N0 to N8)

**Context.** One sidebar holds every portal's links: about 30 for a super admin after stage 1, and Teachers, Transportation,
Families and Re-registration add more. One Dashboard mixes admissions and fees by role. The owner asked for a menu after
sign-in where each entry is a portal, each login seeing the portals of its roles, so that the clutter ends and the roles are
easy to tell apart.

**Decision.**
1. **The menu page.** After sign-in, a page of tiles: one for each portal of which the login may open at least one page.
   The tiles, in one order for everyone: Admission, Academics (the Teachers pages inside it), Fee collection, Accounts, HR,
   Transportation, Settings, My class, My page. A portal that is not built has no tile.
2. **Inside a portal** the sidebar holds only that portal's links: "All portals" on top, the portal's name, its links, and
   My page under Me. Its first link is its own dashboard (Settings opens on Masters, My class on the class).
3. **Who sees the menu page.** A login with more than one portal. With one it opens in that portal and has no "All
   portals"; with none, on My page.
4. **No shared dashboard.** Today's Dashboard is split by what each part is about into Admission's, Academics' and Fee
   collection's (N5). Accounts, HR and Transportation keep theirs.
5. **A yellow number on a tile** is the sum of the counts in that portal's menu. Nothing new is counted.
6. **Who sees what is read from the permission table** (`lib/authz`) as it is, and every page keeps checking on the server.
   No permission, table or page address changes; only the menu page is new. Two pages are also listed in a second portal,
   under "From HR", for the one role that has no HR tile: a finalized month's salary sheet in Accounts (the accountant) and
   appraisals in Academics (the coordinator). Students is listed in Admission and in Academics, as the approved drawings
   have it.

**Consequences.** Built after stage 1's PR 16 and before stage 2's PR 2, in two PRs: the frame with the menu page, then the
dashboards. Until then the one sidebar stands and none of stage 1's PRs changes. Stage 2's PR 2 puts the Teachers group into
Academics' menu, as T1 draws it, and My class is the class teacher's portal. The officer's menu on P11, P12, Y5 and Y6 and
the institution admin's on Y1 are read as tiles; every other drawn menu stands, inside its portal. The e2e tests and the
captures that walk through the sidebar change with the frame. **Not taken:** Teachers as a tile of its own; an "Overview"
dashboard for the admins; plain tiles; everyone landing on the menu page.

**Built, 21 Dec 2026** (`docs/plans/portal-menu.md`; the lead's technical decisions, recorded there in full):
- **One pure table**, `lib/portals`: each portal's name, tile line, icon, the right that opens it, and its links with the
  `may()` check the one sidebar used. A tile is there for whoever may open one of the portal's own pages; a page another
  portal lends (Students, the two "From HR" lines) never makes a tile, or the admission officer would have had an Academics
  tile through Students. A "From HR" line shows only to a login without the HR tile.
- **The menu page is `/portals`**, in its own route group `app/(menu)`, because it has no sidebar; no staff page moved.
  Sign-in, a new password, the site's root and the old `/dashboard` all go there, and it sends a login with one portal, or
  none, onwards: one rule, in `landing()`. My page is a tile but does not count as a portal.
- **Which portal a page is shown in** is worked out from its address. Of two portals that list it, the one shown last;
  a reload forgets that and shows the first. **A tile never relies on that**: the first link of every portal is an address no
  other portal lists (Codex on PR 301), so the shared Dashboard became `/dashboard/admission`, `/dashboard/academics` and
  `/dashboard/fees` in the frame's own PR, each opened by its portal's right.
- **Small gaps in the drawing**, decided for the owner to overrule: the heading "Classes" in Academics; a number on a tile only
  where a link has one today (Refund requests), so only Fee collection shows one; "Accounts dashboard" and "HR dashboard" stay
  as page titles while their links read "Dashboard".

---

## ADR-053 — A frozen Vercel instance gives its database sockets back (`@vercel/functions`)
**Status:** Accepted (the lead, 21 Dec 2026; the owner asked for the fix and its measurement) · **Date:** 21 Dec 2026

**Context.** On 21 Dec every page answered 500 for minutes at a time. Supabase's logs: the session pooler (port 5432)
refused new clients, `(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15`.
Vercel freezes an instance between requests and its timers with it, so postgres.js's `idle_timeout` and `max_lifetime`
never fire there: of 113 connections seen that evening, 19 outlived the 5-minute `max_lifetime`, one by 12 minutes.
A load test before the fix (staff pages and parents' forms, 3 minutes): 1,103 of 1,117 staff pages answered 500, and
the site stayed down 3.5 minutes after the load stopped.

**Decision.** `lib/db/client.ts` hands its pool to `attachDatabasePool` from `@vercel/functions` (Vercel's own package,
Apache-2.0; its 4.0.5 supports postgres.js 4 and later), which keeps the instance awake until its idle
sockets have closed; `idle_timeout` goes from 20 s to 5 s so that wait is short. Outside a Vercel function it does
nothing. The pool stays at 3 sockets and on the session pooler; transaction mode (6543), the usual serverless choice,
is tried again only after this, under the same load test, since its 16 Dec hang may have had the same cause.

**Alternatives.** Changing the library to `pg` (not needed: the helper supports postgres.js). Raising the pooler's pool
size only (moves the limit; leaked sockets still fill it). A dedicated PgBouncer (paid, and the same leak would fill it).

**Amended (21 Dec 2026, the owner: "Need to fix the issue", transaction mode being the pooler meant for serverless).** With
Pool Size 30 and `DATABASE_URL` on 6543, signed-in pages hung until Vercel's 300 s limit again, Postgres logging
`unexpected EOF on client connection with an open transaction`: the 16 Dec hang. Cause: Supavisor in transaction mode
wedges on pipelined queries (supabase/supavisor#1239, #1061; porsager/postgres#970), and postgres.js pipelines up to 100
queries on a socket; its own README says to use `max_pipeline: 1` with Supavisor before 2.10. The pool now sends one
query at a time per socket (`max_pipeline: 1`) and gives up on a query after 20 s (`query_timeout`), so a silent pooler
fails fast and the pool connects again. The pool stays at 3 sockets; transaction mode stays if the same load test passes.

## ADR-054 — Who has a class on a day is worked out, never stored
**Status:** Accepted (stage 2's plan, decision 2, approved by the owner on 20 Dec 2026; written with its PR 3) · **Date:** 22 Dec 2026

**Context.** A class teacher can be away a day, half a day or on a long leave, with or without an acting class teacher;
a leave can be removed, a teacher can lose the Teacher role or leave, and a class has a school year. Every page and
action of the class (T6 to T10), the coordinator's dashboard and the bell must agree on who has the class that day.
Stored hand-overs would need a daily job to start and end them, and every removal or role change to clean them up.

**Decision.** One pure function, `classOn` in `lib/teachers/classes.ts`, answers for a division and a day from the
records as they are: the class teacher; or, while that teacher's long leave covers the day, the acting teacher named
for that leave (`acting_class_teacher`, which has no dates of its own); or nobody. A class is somebody's only inside its
own school year and only while they hold the Teacher role at its institution and have not left. A second answer says
whether the coordinator has it too: when nobody has it, or whoever has it is away a full day (a half day hands nothing
over). `lib/db/teachers/classes.ts` loads its input. So a class comes back by itself the day after a leave, and a
removed leave takes its acting place with it; no job runs for it.

**Alternatives.** A stored "current teacher" per class kept by the daily run (a missed run leaves it wrong for a day,
and every change must remember to update it). A date range on the acting place (two sources for the same dates).

## ADR-055 — Whether an absence counts is decided when it is read
**Status:** Accepted (stage 2's plan, decision 6, approved by the owner on 20 Dec 2026; written with its PR 6) · **Date:** 22 Dec 2026

**Context.** A weekend or a holiday is never an absence (A10), and each institution keeps its own holiday list, which HR
changes during the year: a holiday is announced after a leave was approved over it, or taken off the list again. A
parent's request covers dates; the figures (days away, with approved leave, without) stand on the class's page, the
student's page and, later, the parent's.

**Decision.** An absence is one row for one child and one day (`student_absence`). Approving a request writes a row for
each of its days but Saturdays and Sundays, holidays included. Whether a row counts is worked out whenever it is read, by
one pure function (`counted` and `absenceFigures`, `lib/teachers/absences.ts`) against the holiday list as it stands then:
a holiday added later takes its days out of every figure, taking it off the list brings them back, and a day that has not
come is not counted yet. No row is cleaned or rewritten when a holiday changes. School days are `isWorkingDay` of
`lib/hr/days.ts`, the rule staff leave has.

**Consequences.** Nothing may count absences in SQL alone: every page and list goes through `lib/db/teachers/absences.ts`.
A holiday inside an approved leave leaves a row that no page shows while the holiday stands.

**Alternatives.** Writing only the school days of the moment (a holiday taken off the list later would leave the day
missing, and one added later would need its rows removed). Storing the totals (every change of a holiday, a request or an
absence would have to rewrite them).

---

## ADR-056 — The months a child rides are the ticks of the plan's transport lines, and Transportation decides them
**Status:** Accepted · **Date:** 22 Dec 2026 · Settles blueprint D4

**Context.** Until stage 3 the accountant changed a child's transport on F2: months, area and amount, as any fee line. The
Transportation portal (screens R3 and R4) now decides who rides, from which month and from where, and "their fees follow by
themselves" (R0, DR-68).

**Options.** (1) A list of ridden months of its own beside the fee plan, kept in step. (2) The plan's transport lines stay the only
record of the months; Transportation decides them, one function of Fee collection writes them.

**Decision.** (2). `setTransport` (`lib/workflows/collection/transport.ts`) is the one writer of a frozen plan's transport lines, called only
from `lib/workflows/transport/` (guard test). What a change does is one pure function, `transportChange` (`lib/transport/change.ts`), used by the
window and by the save, which refuses a figure other than the one shown. F2, the student's page and a correction show transport
read only; a corrected admission date moves its months without anyone being billed a month they did not ride. Before approval screen 6 and
`freezePlan` write the lines, as before.

**Why.** Two lists of the same months would fall out of step the first time one save failed or was forgotten, and the family is billed by one of them.

**Consequences.** A fee officer can no longer give one child a special transport price after approval: it is set on screen 6 before it. The
enrolment keeps the year's area, pick-up point and last day of transport; the place on a bus is `bus_place` and moves no fee. A stop, "None, never
rode" and Add student move `transport_until`; a skip never does. Next year follows a new area, a new point, another route and a stop
(C1) in the same transaction.

## ADR-057 — Maps are Leaflet on OpenStreetMap's own tiles
**Status:** Accepted (stage 3, plan decision 12; the owner, 14 Dec 2026: maps use OpenStreetMap, which is free)

**Context.** The coordinator verifies a parent's pick-up pin on a map (R3), and the next PR draws the buses on one (R10).

**Decision.** `leaflet` in one client component (`components/transport/Map.tsx`), loaded when a map is shown; its tiles from
`tile.openstreetmap.org` with the attribution their policy asks for. Its css and marker images are served by us. Only map
squares are asked of that server: no name, id or pin is in a URL, and the tiles carry `referrerPolicy="origin"`, which names the
site (their policy wants a referer) and not the page.

**Consequences.** The tile server learns which squares a signed-in coordinator's browser asks for, and so roughly where a pin is.
Without the tiles the coordinates still stand beside the map. Their service has no guarantee; a paid tile host would replace one URL.

## ADR-058 — The bus's phone posts to one public address with a code of its own
**Status:** Accepted (stage 3, plan decision 12)

**Context.** An Android phone in each bus runs the free app Traccar Client (R10). It can send a device identifier and nothing
else of our choosing: no sign-in, no signature.

**Decision.** `/api/bus-position` takes what the app sends (`docs/architecture.md` §3). The identifier is a 128-bit random code
made by Raiz, shown once and stored as its sha-256 hash on the bus; a new one ends the old. The one write without an actor:
`bus_position` is a stream, not audited, deleted after 30 days.

**Consequences.** Whoever has a bus's code can say where that bus is, and nothing more; a new code ends it. No Traccar server
is run or paid for.

## ADR-059 — A family signs in under an address of Raiz's own, and its links are Raiz's own
Date: 23 Dec 2026 · Status: accepted · Decided by the run that built stage 4's PR 2, on the owner's Q2 and Q12 (18 Dec 2026)

**Context.** A parent who also works at Raiz has two logins, one as staff and one as parent, even with one email (Q2). The family's login is the
email of the admission form (Q12). Supabase Auth keeps one sign-in for each email, and its own links last a day at most, while an invitation goes
out with an admission letter that a family may open days later.

**Decision.**
1. A family's sign-in in Supabase is made under `family-<family id>@parents.raiz.invalid`, an address nobody has, never shown and never mailed. The parent types their own
   email; the server finds the family by it and signs in under that address. Staff sign in as before.
2. Neither login opens the other's pages: `loadAuthUser` knows only staff profiles, `getFamily` only family logins. One browser holds one of the two at a time.
3. The links of an invitation (7 days) and of a new password (1 hour) are Raiz's own: a random token kept only as its hash, used once, ended by the next one, by a changed login email and
   by a chosen password. Opening the page uses nothing up, so a mail scanner cannot spend it; only saving the password does.
4. The invitation goes to the login email alone. The mother's own address gets the letter without it: whoever holds the link chooses the password.

**Consequences.** Changing the login email needs nothing in Supabase: Raiz lets go of the sign-in, so whoever had the old address is out at once, session and password, and the
new address is invited and chooses its own. No family mail goes through Supabase's templates or limits. A staff password reset for such an address
goes nowhere. The links need the site's address, which Vercel gives the app itself (`VERCEL_PROJECT_PRODUCTION_URL`); it is never read from the request.
Supabase counts sign-ins by the address that calls it, which is the server's for every parent and every member of staff: its limit is raised before the families are
invited (go-live runbook), and Raiz's own limits stand in front of it: 10 tries for an email in 10 minutes, and 50 for a connection, as for the form.

**Alternatives.** One Supabase user with two roles: a leaver's staff login could not end without the parent's (DR-29). A second Supabase project for parents: two of
everything, for one table. Supabase's own invitations: a day at most, and one per email.

## ADR-060 — Paying online: Nomod's hosted checkout, settled once, and nothing guessed
Date: 23 Dec 2026 · Status: accepted · Decided by the run that built stage 4's PR 6, on the owner's Q14 and the approved drawing (P5, P12)

**Context.** A family pays each institution separately (Q14), "This month" or "Everything pending", for several children at once. Each institution has its own Nomod account. Nomod reports a payment by a
webhook that may come late, twice or not at all, and its documentation (read 23 Dec 2026) names no test account, no expiry of a checkout and no order of events. Between asking and paying, the same money may be paid at the counter.

**Decision.**
1. **Nomod's hosted checkout**, made by the server with the institution's own key. Nomod gets the amount, the words "School fees" and a reference that is the id of our own record, and nobody's name, email or phone. Card details never reach Raiz.
2. **Our record first.** `online_payment`, with a part for each child and year, is saved before Nomod is asked, with amounts worked out in the same transaction by Fee accounts' own code. The browser's figure is only compared with it.
3. **One function settles**, whoever brings the news: the webhook (its signature checked by hand, HMAC-SHA256 as Nomod's guide says, five minutes either way), or the page the parent comes back to, which asks Nomod itself for the checkout.
   The record is locked first and leaves `waiting` once, so twice is once and a lost webhook costs nothing. The daily run asks for whatever still waits. Where the checkout is paid but names no single charge, no receipt is made: the webhook names it, and after three days it goes to "Payments to match", since a later report without our reference would look like more money. Each part goes through the counter's own code: its receipt number, the oldest term first, VAT, the receipt, the books.
4. **All or nothing, never a guess.** An amount that is not the one asked, a child who by now owes less than the part, a payment Raiz did not ask for, or an institution that cannot give a receipt number: the whole payment waits in "Payments to match", without a
   receipt and outside the books, until the officer gives it to a student or it is marked as paid back in Nomod.
5. **No member of staff took it.** `payment`, `term_entry` and `book_entry` may have no `created_by` for an online payment alone, by checks; lists name "Payment link". The receipt goes out by email, set off by nobody.
6. **The payment link** the officer copies is Raiz's own (`/pay/<token>`, 30 days, only its hash kept): it shows one child's amount of the day it is opened and makes the checkout only when somebody presses Continue. A checkout of Nomod's sent by WhatsApp could be out of date, or expired, by the time it is paid. Nomod sends the payer back to an address with the payment's id, never the token.
7. **Nomod's fee** is kept with the payment and offered when its payout is settled; the accountant checks it (`docs/remaining-portals.md` §10.1).

**Consequences.** Until an institution has both its key and its webhook's secret in the hosting settings, it shows no Pay button and offers no link. The webhook made in Nomod must be of the type "Nomod Hosted Checkout": another type would also
report payments the officer has typed in at the counter, and each would wait in "Payments to match". Paying back is done by hand in Nomod; Raiz never moves money out. The first real payment is tried by the owner with a small amount, since Nomod documents no test account.

**Alternatives.** Nomod's payment links (`/v1/links`): they take no reference of ours and may be paid more than once. Settling by the webhook alone: a lost one would leave a parent who has paid without a receipt. Placing what fits and leaving the rest: two halves of one card payment, one of
them nowhere on a receipt.

## ADR-061 — The app installs on a phone, and is still only the website (26 Dec 2026)

**Context.** The owner had promised the client an app to install (a PWA), and asked for it on 26 Dec 2026, with
"I may need to add notifications and or no internet later".

**Decision.** Two install cards and no new code path: `app/manifest.ts` for the staff (opens on `/`) and
`public/family.webmanifest` for the parents (opens on `/family`), with the same icons. Nothing of the app is stored on
the device, so a fix to the website is a fix to the installed app.

**Why two.** `/` sends whoever is not signed in to the staff sign-in: a parent's icon must never open there.

**Later.** Phone notifications and use without internet need a service worker that does more than show the "no
internet" page; each is its own decision (a notification needs a permission, a stored subscription and a sender;
offline use would put families' data on the device).

## ADR-062 — On a phone Raiz works like an app: lists, sheets and a bar under the thumb (26 Dec 2026)

**Context.** The owner, on the installed app (ADR-061): "Currently it feels like a web app on desktop", "1 big issue is to eliminate horizontal
scrolling", and "a logo at the initial load". Measured on 26 Dec 2026 at 375 px, on fictional data: 137 of 372 pages scrolled sideways, since a wide
table scrolled in its own box; the menu was one button at the top; filters filled the first screen; and an installed app showed an empty screen while it opened.

**Decision.** One set of pages for every width, and below 768 px (`md`) the shared parts take another shape. The change is in the components, so a new
page gets it without asking. From 768 px on nothing changes but the chips of a filter bar, each with its own way off. What a page holds does not change either (ADR-018): this is the design system's half.

1. **Nothing scrolls sideways**, neither the page nor a box in it. A `Table` of more than three columns becomes a list of entries, still the same
   `<table>`: a column says where it stands (`phone`: the title, the end of the title's line, a plain line, a label with its value, a small tile). An
   entry that opens a page opens wherever it is pressed.
2. **The menu.** A bar at the foot holds the portal's first four links (three since ADR-063) and "Menu", which has the rest; the top bar keeps the logo, the bell and one's
   initials, behind which Sign out is. The breadcrumb becomes one way back, since an installed app has no back button of its own.
3. **Filters** wait in a sheet behind one "Filters" button beside the search box; what is on stands under it, each with its own way off. Two filters
   without a search stay on the page.
4. **A dialog** is a sheet from the foot of the screen.
5. **A list and the record it opens** on the same page are two screens: one of the two shows, with the way back.
6. **Sizes for a finger**: controls 44 px high, text 14 to 16 px, 16 px of air at the edges. Settings' sections are folded until they are opened.
7. **Opening.** The app starts on a page that is only the logo on the brand's purple, kept near the reader by the host and without a database, which goes
   on to the first page at once (`lib/opening.ts`). An iPhone shows the same picture from the press on; it reads it when the app is put on the home screen.

**Held by** `tests/e2e/phone.spec.ts`: it follows the links from where a login lands and fails when any page, or a box in it, is wider than the phone.

**Consequences.** `/` answers with the opening page and not with a redirect. An app already on an iPhone's home screen has to be removed and added again
to show the logo. A new wide table needs its columns' places on a phone, or it takes the defaults (the first column is the title, the rest labels with values).

**Alternatives.** A separate app, or separate phone pages: everything built and tested twice. Leaving wide tables in a scrolling box: what the owner
asked to end. Hiding columns on a phone: a figure would be missing without a word. A service worker that keeps the pages on the device: families'
data would stay on it (ADR-061, Later).

## ADR-063 — The phone's look: a sheet, soft shapes, initials and pills (27 Dec 2026)

**Context.** The owner, with four sample screens and a brief, once ADR-062 was built: "after the current mobile redesign is done, check again".
The samples are "visual inspiration", "not rigid templates"; the branding, the functions and the desktop stay. The built pages worked like an app but
still looked like a form: every control in an outline, purple names and plain amounts of one weight, statuses as a small dot, five links at the foot.

**Decision.** ADR-062 stands but for the number of links at the foot; this is how it looks below 768 px. Again only the shared parts change, and from 768 px on nothing does.

1. **The page is a white sheet** with rounded top corners under the deep purple bar. Corners are 12 px on a phone (`--corner`).
2. **Soft shapes, not outlines**: the search box, the filters, second buttons and the figures are filled in the pale lilac. A form's own fields keep
   their outline, since there it says where to write.
3. **A list reads at a glance**: a person's initials in a circle (`person` on a `Table`), the name in bold ink, small grey facts, the amount in bold
   with "AED", a status in a soft pill of its colour. The pill always holds the word: the colour alone says nothing.
4. **A list's "add" is a purple +** beside its title (`AddLink`) and its Export an icon; both keep their words for a screen reader. Where a page has
   several things to add, the words stay.
5. **Three links and Menu at the foot**, as the samples have, so that a name fits at 12 px. The fourth link is in the menu, its number counted on Menu.

**Consequences.** The samples' "Total outstanding" and the totals over Entries are not built: they are figures the wireframes do not have (ADR-018). The fourth
link of a portal takes two presses on a phone.

**Alternatives.** The same look on the desktop too: the owner asked for that to stay. Tabs that scroll sideways, as many apps have: ADR-062 rules it out.

## ADR-064 — A phone's own composition: surfaces, cards, day groups and a dock (27 Dec 2026)

**Context.** The owner, with a brief and one picture of ten phone screens, once ADR-063 was live: the phone view "still doesn't feel like a
professionally designed mobile application"; many screens "still look like responsive desktop/web interfaces squeezed into mobile dimensions": rows
parted by lines, tables, headings and labels said twice, plain words under a heading. Asked for: "a genuine mobile-first visual identity", each
module with the composition it needs, and what is secondary shown when it is asked for. The branding, the functions, the permissions and the desktop
stay; the pictures are "inspiration", not templates.

**Decision.** ADR-062 (how it works) stands. The look of ADR-063 changes in one thing, the white sheet, and gains a composition. All of it below
768 px only.

1. **Ground and surfaces, not lines.** The page is a pale lilac ground; what belongs together stands on one white surface with 16 px corners, without
   an edge or a shadow. A section's title is ink above its surface, without a line. A surface never stands in another.
2. **A list is composed by what it lists.** People: one surface, their initials before each. Something to decide on (a submission, a request, a bus): a
   card each, what it asks for inside. Money that came and went: under the day it is of, a mark before each saying in, out or between the school's own
   accounts. Two or three plain columns stay a small table on a surface.
3. **Said once.** A label stands left of its value; what is empty is gathered in one line ("Nothing entered: ..."); a status that is the same all down the
   list, or that the tab already names, is left out of the entry.
4. **Shown when asked for.** Secondary sections fold to their title and what they hold; many small figures (the months of a fee, the figures of a
   salary, every fee of a grade) wait behind a switch that names them.
5. **The deep purple tile is for what is owed**, one to a page. Other figures are pale tiles with an icon; yellow tells of what waits for somebody.
6. **Under the thumb.** The actions of a record stand in a bar at the foot, in place of the tabs, with the sum they are about; the way back is in the
   purple bar. Filters and small choices come up as a sheet; the menu is a sheet of icons.

**Consequences.** Nothing is on a phone that is not on the desktop, and nothing is missing there: what an entry leaves out is on the page it opens or
behind its switch. Left out of the picture: its "Total outstanding" and the totals over Entries (figures the wireframes do not have, ADR-018), the
greeting for staff, and "Edit student" (the word appears nowhere; a section has its switch). Money that went out is not red: red says something is wrong.

**Alternatives.** Pages of their own for a phone: two of each to keep the same, 97 pages. A card for everything: the owner asked not to. Tabs or tables
that scroll sideways: ADR-062 rules them out.

## ADR-065 — The app opens at once: a visited server, a logo the device keeps, and how to install it (29 Dec 2026)

**Context.** The owner: on a phone the app takes 10 seconds or more to open, "only after a break". Measured on the live site from the owner's PC, signed
in: the Portals page was answered in 2.7 s after 20 quiet minutes and 2.6 s after 66 (an expired sign-in adds nothing), and in 0.3 to 1.1 s when
the site was in use. With a visit without a login every 4 minutes for a quarter of an hour, the same opening was answered in 0.9 s and loaded in
1.1 s. The 10 seconds themselves were not reproduced; no phone was measured. The owner's yes to the visits and the quicker logo, and three wishes:
a ring that fills in 5 seconds under the logo, shown "as soon as clicked"; a button that tells how to install; the email kept after a wrong password.

**Decision.**
1. **The database visits the site.** `scripts/ops/keep-awake.sql`: Supabase's own scheduler (`pg_cron`, `pg_net`, free) opens `/portals` and `/family`
   every 4 minutes. It has no login, so each page answers "go to sign-in" and reads no data. The `db-push` workflow runs the file after the migrations, on
   production only: a migration would have every local and CI database visit the live site.
2. **The device keeps the opening page.** `public/sw.js` answers `/` and `/family/open` from the device, and the logo is inside the page, so nothing is
   asked of the network before it shows. It holds the logo and an address, nothing of anybody's. The browser goes on once the page is complete, so a
   picture of its own had also delayed the next page. The ring starts again if the wait passes 5 seconds: a full ring that stands still looks stuck.
3. **Install the app** (`InstallApp`): on a phone's browser, on both sign-in pages and in the menu behind the initials, the steps for an iPhone and for
   Android; where the browser offers to install, a button that does. The installed app does not show it.
4. `/brand/` skips the sign-in check in `proxy.ts`: pictures only.

**Consequences.** About 21,600 visits a month, each a short answer. The first opening after installing still comes from the network. An iPhone's own
picture before the page has no ring: it cannot move.

**Alternatives.** Vercel Pro, which keeps servers warm (from USD 20 a month): still the recommendation for a school's daily use, since Hobby's terms
forbid commercial use (ADR-010). Vercel's own cron: once a day per entry on Hobby. GitHub Actions: ran one in six of its hourly runs (Q48).

## ADR-066 — Two dates, a closed day that locks all money, who pays salaries, who closes a day with a difference (1 Jan 2027)

**Context.** The owner looked at the Accounts portal with the client's own daily sheet beside it (nine changes, 31 Dec 2026; approved 1 Jan 2027,
`docs/design/accounts-sheets/README.md`). A day's sheet can be trusted only if the day stays as it was closed, and until now a bank entry or an
expense a person paid could still be dated in a closed day. In the same conversation the owner decided who handles the money: "Accountant press paid ans
make relative changes in wheraver applicable in the system", and "a day close with a cash differnece should be able to done by super admin only".

**Decision.**
1. **Two dates.** `entry_date` is the payment date and everything counts on it; `invoice_date` is the bill's, equal to it unless it is changed. By invoice
   date a bill of a closed month counts on the first day of the first open month; the database works that out under the lock of the books.
2. **A closed day locks everything that moves money.** One database function, `book_line_moves`, says what that is: cash, bank, money on its way and unmatched,
   a cash difference used in place of money, an expense a person paid, money in a person's hand, an adjustment, and the reversal of any of them. The guard
   asks it, and so does the question which days somebody has to close, so the two cannot differ. A bill, income still owed and a month's salaries
   move nothing until they are paid.
3. **What is found late counts on the day it is found**, marked late, with its own date kept: a bank charge of a closed day, a reversal. The bank match of
   the earlier month offers it under "After" that month.
4. **The accountant pays the salaries.** HR prepares and finalizes; "Paid" needs `accounts.use`, as paying out an advance does, so who sets a salary does not
   pay it out. The accountant finds it under "Salaries to pay", in Needs action and the bell, with the last day the law allows (the 1st of the next month; 14
   days after a last working day). HR is told once it is paid and keeps the slips.
5. **Only the super admin closes a day whose cash does not match** (`accounts.manage`). Anybody else's count is kept as typed (`day_count`) and sent to them;
   nothing is booked and the day stays open. A new count that matches closes it without them. What a collector handed over against their receipts
   books nothing and stops nobody, as before.

**Consequences.** A bank entry for yesterday is refused once yesterday is closed: it takes today's date, with the bill's date beside it. A day with bank
movements only now has to be closed by somebody, where it closed by itself. While the super admin is away a day with a difference stays open and
the days after it wait, so the month does too: that is the owner's rule. Entries from before this have one date, which stands for both.

**Alternatives.** Refusing the accountant's close without keeping the count: the super admin would have to count the cash again. Booking the difference at once
and asking for a yes afterwards: a second state for an entry, in books whose rows never change.

## ADR-067 — A coordinator never opens an admission letter (2 Jan 2027)

**Status:** Accepted (the owner, 2 Jan 2027) · changes ADR-028's last point

**Context.** ADR-028 left the letter and the cards under one permission, `document.read`, which the coordinator holds. The
letter prints the fees, which a coordinator is not shown anywhere else, and they could open its PDF by its address. The
owner was asked "Should coordinators be stopped from opening admission letters too?" and answered "Yes".

**Decision.** A new action, `letter.read`, is what the admission letter is read under: the admission officer, the
institution admin and the super admin hold it. `document.read` keeps the ID and OT cards and the leaving certificate. As
every role (ADR-040) it is per institution, so a person who is coordinator and officer reads the letters of the
institutions where they are officer. Families read their own child's letter as before.

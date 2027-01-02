# Architecture

How the Phase 1 Admission Portal is built and run. Decisions and their alternatives are in `docs/decisions.md`;
this file describes the resulting system.

## 1. Overview
```
 Parent (no login)             Staff (super admin · officer · coordinator)
      │ HTTPS                          │ HTTPS, cookie session (Supabase Auth)
      ▼                                ▼
 ┌──────────────────────── Next.js app (Vercel) ────────────────────────┐
 │ app/(public)/apply      app/(staff)/*        app/api/documents/[id]  │
 │        │                     │                       │               │
 │   server action         server actions          route handler       │
 │        │                     │                       │               │
 │   zod validate ──► authorize() ──► lib/workflows ──► lib/documents   │
 │                                        │                 │           │
 │                           lib/fees (pure)        @react-pdf/renderer │
 │                                        │                             │
 │                              lib/db (Drizzle, withActor)             │
 └────────────────────────────────┬─────────────────────────────────────┘
                                  │ pooled Postgres connection (server only)
 ┌─────────────────────── Supabase (ap-south-1) ────────────────────────┐
 │ Postgres 17: tables · constraints · audit trigger · RLS on, 0 policies│
 │ Auth: staff email + password · Storage: private buckets (photos, docs)│
 └──────────────────────────────────────────────────────────────────────┘
```
One deployable. No background workers in Phase 1: everything happens inside the request that completes a step
(document snapshots are small; PDF bytes are rendered when downloaded).

## 2. Layers and the one allowed call direction
`app/` (routes, pages, components) → `lib/actions` (server actions) → `lib/workflows` → `lib/db` / `lib/fees` /
`lib/documents`. Lower layers never import higher ones. Components receive data from server components or action
results; they never query.

- **`lib/actions`** — thin: parse with zod, `authorize()`, call one workflow, map the result to `{ ok, data } |
  { ok: false, error }`. Also `revalidatePath` for the affected screens.
- **`lib/workflows`** — the business operations, one file each: `approveApplication`, `requestInfo`,
  `rejectApplication`, `setSiblingVerdict`, `confirmApplication`, `allocateDivision`, `changeStatus`,
  `masters/*`. Each opens its own `withActor` transaction and returns typed results and warnings.
- **`lib/fees`** — pure; see data-model §7.
- **`lib/documents`** — `buildLetterSnapshot`, `buildIdCard`, `buildOtCard`, `refreshDocuments`,
  PDF templates under `lib/documents/pdf/*`.
- **`lib/export`** — a list as a file (ADR-041): `renderList(format, list)` gives the CSV (`toCsv`), the `.xlsx`
  (`toXlsx`) or the A4 landscape PDF (`listPdf`) of one `ListExport` (title, the filters in words, columns, rows).
  The lists build it (`applicationsExport`, `studentsExport`, `pendingExport`, `exportPayments`); the export
  workflows render it and write `export_log` with the format.
- **`lib/db`** — Drizzle client (postgres.js, pooler URL, `prepare: false`), schema modules, `withActor`,
  typed query helpers for lists (dashboard counters, submissions, students) that take the caller's institution set.
- **`lib/authz`** — permission table + `authorize`; `institutionsFor(user)`.
- **`lib/portals`** — the table of portals (ADR-052): which tiles and which links a login has, where it lands after
  sign-in, and which portal's menu a page is shown in. Pure: it reads `lib/authz` and nothing else, and both frames
  (`app/(staff)/layout.tsx`, `app/(menu)/layout.tsx`) and the menu page read it. It decides what is listed, never what
  may be opened: every page and action still checks on the server.
- **`lib/auth`** — Supabase SSR client factory, `getUser()`, `requireUser()` (redirects to `/login`), profile loading.
- **`lib/validators`** — zod schemas; the admission form schema is shared by the public page and the manual-entry page.

## 3. Request flows
**Public form.** `GET /apply` renders the form with live masters (institutions, programs, grades, areas for the current
academic year). `POST` server action: honeypot + rate limit → zod → store photo via server (sharp re-encode) → insert
`application` (status submitted, source public_form) in `withActor(null, 'public_form')` → confirmation page with a
reference. Nothing else is created (ADR-007).

**Staff action** (e.g. approve). Server component loads the application for the user's institutions → user clicks
Approve → server action → `authorize(user, 'application.approve', { institutionId })` → `approveApplication` runs
the transaction in data-model §6 → returns `{ enrolmentId, warnings }` → `revalidatePath` → UI shows Approved and the
Letter tab.

**Bus positions** (ADR-058). `POST` or `GET /api/bus-position`, called by Traccar Client in a bus: a form (`id` = the
bus's code, `lat`, `lon`, `timestamp`; 10.x), the same in the query string, or JSON (`device_id`, `location.timestamp`,
`location.coords`; 9.x); one position in each request. No session, outside `proxy.ts`. Address limit → parse → hash of the
code → bus → bus limit → one insert. A heartbeat without a fix, a time over 2 minutes ahead or over 30 days old is answered
200 and not kept, since the app sends its queue in order and repeats whatever is refused. Positions are kept 30 days.
On the phone: the app's own defaults (every 75 m, stop detection on) say little while the bus stands; for a position every
10 to 30 seconds set Accuracy highest, Distance 0, Interval 15, Stop detection off. A position sent in the query string
would stand, with its code, in the host's access log; the app posts it in the body.

**Document download.** `GET /api/documents/[id]` → `requireUser` → `authorize(…, 'letter.read' for a letter, 'document.read' for a
card, scope of the enrolment)` → load snapshot → render PDF (a letter, or one ID or OT card on its card-size page) → stream with
`Content-Disposition`.

**Lock-switch save.** `LockSection` toggles local state, confirms once, renders inputs; Save calls the section's own workflow
with the record's `version`; on version mismatch the UI shows "Someone changed this section; reload". After commit,
`refreshDocuments` runs for the affected enrolment (letter and cards regenerate only if their snapshot hash changed).

## 4. Authentication
Supabase Auth, email + password, cookies managed by `@supabase/ssr` (httpOnly, secure, SameSite=Lax). Only staff
have accounts; the super admin invites staff (`auth.admin.inviteUserByEmail` from a server action) and the invite
creates `user_profile` + `staff_access`. Leaked-password protection and a minimum length of 12 are turned on in the
Auth settings. Deactivating a staff member sets `user_profile.is_active = false` and bans the auth user; `requireUser`
rejects inactive profiles. MFA is available in Supabase Auth and can be required for super admins later without
code changes to the data layer. Invite and reset emails link to `/auth/confirm` (token checked
with `verifyOtp`), which leads to `/set-password`; `/forgot-password` sends the reset link (M9b; templates in
`supabase/templates/`, pasted into production's Auth settings). Mail goes through custom SMTP: Zoho Mail on the
client's domain, `office@raizlearning.ae` (M9b, ADR-029; Supabase's own sender reaches only the project's team, about 2 mails an hour).

**A family's login** (stage 4 PR 2, ADR-059) is a sign-in of its own, under an address of ours made from the family's id, so a parent who is also staff has two. The
parent types their own email at `/family/sign-in`; the server finds the family by it. `requireFamily` guards the parent's pages as `requireUser` guards the staff's, and
neither accepts the other's session. An invitation goes with the admission letter's mail, to the login email alone; its link, and a new password's, is our own token, kept as
a hash and used once at `/family/choose-password`. The links point to `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets, never to the request's own address.

## 5. Authorization
ADR-003. Three roles, institution scope from `staff_access`, super admin everywhere. Checks happen in server actions
and route handlers; list queries are filtered by the same institution set. Parent routes are public by design and
carry no authorization beyond validation and rate limiting.

## 6. Data layer
Drizzle schema in `lib/db/schema/{masters,access,admission,fees,audit,documents}.ts`; relations declared for typed
joins. Migrations per ADR-009. `withActor(actorId, reason, fn)` = `db.transaction(async tx => { await tx.execute(sql`
select set_config('app.actor_id', ${actorId}, true), set_config('app.reason', ${reason}, true)`); return fn(tx) })`.
Every write path receives `tx`, never the global `db`. Reads outside transactions use `db` directly.

Local development uses the Supabase CLI stack (Docker): Postgres on 44322, Studio on 44323, Auth and Storage
emulated. `pnpm db:reset` rebuilds from migrations and `supabase/seed.sql` (fictional data: both institutions, the
real fee structure from §4.5 of requirements, zones, three staff users, a few fictional applications).

## 7. Fee engine
`lib/fees/engine.ts` (compute), `lib/fees/types.ts`, `lib/fees/letterLines.ts`, `lib/fees/__tests__/golden.test.ts`.
Called by: the Fees tab (unfrozen plan on read), `approveApplication` (materialise), the letter snapshot builder,
the students list fee column. Never called from the client.

## 8. Documents and files
ADR-008. Snapshots in `document.snapshot`; render in `app/api/documents/[id]`; a division's cards, one to a page, at
`app/api/divisions/[id]/cards/{id,ot}`. Storage buckets: `photos` (private; the form's
`applications/<id>/photo-<hash>.jpg`, kept by the student at approval; a later one `students/<id>/photo-<hash>.jpg`), `institution-assets` (logo, letterhead, stored by content:
`institutions/<id>/<kind>-<hash>.png`). No PDF cache: each download renders the stored snapshot (M6). The PDF route
reads images server-side; pages show them through server-created signed URLs with a 5-minute TTL; nothing public.

The form's documents (ADR-038; Emirates ID, sponsor's Emirates ID, passport, other): `documents` (private, PDF, 5 MB)
holds one PDF per document, `applications/<id>/<key>-<hash>.pdf` (copied to the student at approval) or, saved on
screen 12, `students/<id>/<key>-<hash>.pdf`. Each file goes up as it is chosen, not with the form (Vercel's 4.5 MB body
cap): the browser shrinks a photo with a canvas (`lib/uploads/shrink.ts`), `uploadPartAction` checks the bytes
(`lib/uploads/document.ts`: a photo re-encoded by sharp, a PDF kept if pdf-lib reads it and it is not encrypted; 2 MB)
and keeps it in `uploads` (private, JPEG or PDF, 2 MB) as `parts/<uuid>.<jpg|pdf>`, returning that token. The public
action has its own rate limit per connection (`upload`, 200 per 10 minutes); signed-in staff have none. A save (the
form, screen 5, screen 12) sends the tokens; `lib/workflows/uploads.ts` joins a document's one or two parts with
pdf-lib, stores the PDF, then drops the parts after the commit; the daily retention job sweeps parts older than 24
hours and a purged rejection's documents. Screen 5 deletes the form's replaced file; screen 12 keeps the old one.

## 9. Errors, logging, observability
- Expected failures (validation, authorization, state conflicts, duplicate admission number) are returned as typed
  errors from workflows and shown as messages; never thrown as 500s.
- Unexpected errors are thrown, caught by Next.js error boundaries with a generic message, and reported to **Sentry**
  (free tier; the Sentry connector is already wired into this environment). Sentry's `sendDefaultPii` stays off; PII is
  scrubbed from breadcrumbs, and no request's body or cookies go with an error (`lib/sentry.ts`).
- Server logs are structured JSON (`pino`), one line per action with `requestId`, `userId`, action name, duration and
  outcome. **No PII and no secrets in logs**: never log form payloads or names; log ids.
- Supabase advisors (security, performance) are checked after every schema change (MCP `get_advisors`).

## 10. Configuration and environments
| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | server only | pooler URL in prod (the transaction pooler, 6543, since 21 Dec 2026, with `max_pipeline: 1`; ADR-053); direct local URL in dev |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | server + client | publishable key is harmless (ADR-002) but still not committed |
| `SUPABASE_SECRET_KEY` | server only | admin auth calls, storage |
| `SENTRY_DSN` | server | errors in the browser are not reported yet (`docs/deferred-items.md`, After go-live) |
| `APP_TIMEZONE=Asia/Dubai` | server | display formatting |
| `CRON_SECRET` | server only | the daily run (ADR-047), `/api/cron/invitations` and `/api/cron/reminders`; Vercel sends it, and without it they answer 401 |
`.env.example` lists every variable with a placeholder; `lib/env.ts` validates them with zod at boot so a missing
secret fails fast. A production build on Vercel validates them at build time (`next.config.ts`), so a missing
variable fails the build and the previous deployment keeps serving; `vercel.json` pins the Next.js framework preset
and the functions' region, `bom1` (Mumbai, beside the database; ADR-020);
the `Production smoke test` workflow checks the live pages after each deploy. Environments: `local` (CLI stack), `production` (Supabase project "Raiz ERP Production", ref
`ajuktuguejaucjmuqvfw`, org "Raiz ERP", `ap-south-1` + Vercel). No staging before Release 1 (admission and fee collection go live together, ADR-030); it is revisited when a portal is built while production holds real data.
Where each production secret lives (M9b): Vercel's Production environment only (never previews) for the app's
variables; GitHub Actions secrets `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and the four `R2_*`
for the workflows; the backup's private key offline with the client. Rotation: change the value at its source
(Supabase database password or API keys, R2 token), then in each place above, then redeploy; list in
`docs/runbooks/go-live.md` (B3, B5).

## 11. Deployment
GitHub Actions: on every push — install, lint, typecheck, unit tests, integration tests against `supabase start`, build;
on `main` — Playwright e2e. Every job runs on GitHub's own runners (`ubuntu-latest`), free and without a minute limit
since the repository is public (ADR-032, amended 15 Dec 2026); never a self-hosted runner, which a fork's PR could use. Vercel builds previews per PR and production from `main`. Database migrations are applied
by the manual `db-push` workflow (M9b: run on `main` with the project ref typed, a dry run first, then again with
`apply`; one secret, `SUPABASE_DB_URL`; since M16 a `target` input, `production` by default, `staging` reading `STAGING_DB_URL` and the variable `STAGING_PROJECT_REF`, refused while that is unset, ADR-030) **before** the matching app deploy; the app never auto-migrates at boot. Rollback = revert the app deploy; schema
rollbacks are forward-only migrations.

## 12. Backups and recovery
Supabase free has no backups (owner's decision at M9b, ADR-010), so `.github/workflows/backup.yml` is the only one:
daily at 02:00 Abu Dhabi, the database (`public` and the migration history; staff logins) and every Storage object,
encrypted to the client's public key, to the client's Cloudflare R2 bucket; 14 daily and 8 Sunday copies kept. The
same run then purges rejected applications 12 months after rejection (`purgeRejected`). Recovery:
`docs/runbooks/restore.md` (`scripts/ops/restore.sh` into a fresh project; nothing is re-issued, documents are
versioned rows). Drill before go-live and each term; the first, local, took 1.9 s on the seed data (M9b task 3).

## 13. Allowed dependencies (add to this list before adding to package.json)
Runtime: `next`, `react`, `react-dom`, `@supabase/ssr`, `@supabase/supabase-js`, `drizzle-orm`, `postgres`, `zod`,
`react-hook-form`, `@hookform/resolvers`, `tailwindcss`, shadcn/ui components (copied in, Radix primitives; its
support packages `radix-ui`, `class-variance-authority`, `cn`, `tw-animate-css` and `shadcn` for its base CSS, added
by `shadcn init -b radix` at M0), `lucide-react`, `@tanstack/react-table`, `@react-pdf/renderer`, `qrcode`, `sharp`, `date-fns` + `date-fns-tz`,
`pino`, `@sentry/nextjs`, `@vercel/functions` (ADR-053: `attachDatabasePool`, so a frozen instance closes its database sockets), `pdf-lib` (ADR-038: joins a document's photo and PDF parts into one PDF; pure JavaScript,
MIT), `write-excel-file` (ADR-041: a list's Excel export; MIT, writes an `.xlsx` in Node, strings and numbers only,
never a formula), `leaflet` (ADR-057: the maps of Transportation; BSD-2, its css and marker images are bundled and served by us,
dev `@types/leaflet`). Dev: `typescript`, `eslint`, `eslint-config-next`, `prettier`, `vitest`,
`@playwright/test`, `drizzle-kit`, `supabase` (CLI), `tsx`, `@vitest/coverage-v8` (M1: enforces 100% line coverage
of `lib/fees` in `pnpm test`), `jsqr` (M8, owner-approved: tests decode the cards' QR image back to the admission
number; never shipped). Accepted for Phase 2 (ADR-029, the owner, 30 Nov 2026), added with PR 5 of the owner's changes
of 8 Dec 2026: `nodemailer` (runtime: email to parents and staff through the school's Zoho Mail SMTP; dev
`@types/nodemailer`). Added with PR 6 (the dashboard): dev `axe-core` 4.14.0 (MPL-2.0, already in the lockfile through the lint tooling; the e2e spec for the dashboard runs it on the page for accessibility violations; never shipped). The dashboard's charts are components of our own (`components/ui/chart-*`, plain SVG and CSS), no chart library. Anything else needs a line here and a reason.

**The app's own mail** (ADR-029, ADR-041): an action saves its step, then schedules `sendEmail` with `after()`
(`lib/email/after.ts`), so a mail never holds or undoes a save. `lib/workflows/email.ts` works out who is written to,
renders the attachment, sends one message per address through `lib/email/mailer.ts` (SMTP settings from the hosting
environment: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`; unset means off) and records each
attempt in `email_send`. The wording is `lib/email/messages.ts`: plain text, no links but the family's own to choose a password (ADR-059). Locally the mails go to the
Supabase CLI's mail catcher.

## 14. How later portals fit
Each portal is one entry in `lib/portals` (its tile on the menu page and its menu in the staff frame) and a folder of
routes under `app/(staff)/` with its own `lib/workflows/<portal>` folder, sharing `lib/db`,
`lib/authz` (new actions and roles), the audit trigger and the document pipeline. Fee collection attaches to
`enrolment.fee_plan_id` (frozen plan = the invoice basis). Parent portal introduces guardian logins (Supabase Auth
phone OTP) and the first client-side readers, which is when ADR-002 gets revisited for that surface only.

How all nine portals share data, and the order they come in: `docs/blueprint.md`. Two rules from it shape the code:
a portal's workflows write only the tables that portal owns (blueprint §3), and a change that must reach another
portal calls that portal's workflow function, inside the same `withActor` transaction when both must happen together
(for example a withdrawal unticking fee months). A guard test enforces the first from M10. Phase 2 lives in
`app/(staff)/fee-collection` and `lib/workflows/collection` (`lib/workflows/fees` is Phase 1's fee and discount saves), its maths beside the fee engine in `lib/fees`. Admission and fee collection go live together (Release 1), so
Phase 2 needs no staging project or production switch before then (ADR-030, ADR-031).

**Accounts (M17)** is the third portal: `app/(staff)/accounts`, `lib/workflows/books` (its writes), `lib/db/books` (its
reads), `lib/books` (its maths, no I/O) and the tables of data-model §13. A fee payment, a cancelled receipt and a
refund post in the transaction that records them, so the two portals can never disagree.

**HR (M18)** is the fourth: `app/(staff)/hr` and `app/(staff)/my` (a person's own page, the first page of a login with no
other), `lib/workflows/hr`, `lib/db/hr`, `lib/hr` and `lib/payroll` (its rules, no I/O) and the tables of data-model §14. A
salary posts through Accounts' `people` functions in the transaction that fixes it. **The bell** (`lib/db/bell`) belongs to
every portal: each adds what its people should hear to that one read. **The daily run** (ADR-047): Vercel calls
`GET /api/cron` at 07:00 UAE time with `CRON_SECRET`; `lib/jobs` runs each portal's jobs one after the other, one that
fails is reported to Sentry and stops none of the others, and each is safe to run twice or after a missed day. The
queue of mail ("Invite all", re-registration) also goes by itself, `GET /api/cron/invitations` in every other hour of the day, 40 mails at
most each time, so the school's mailbox is not refused. The reminders of the 28th have a route of their own, `GET /api/cron/reminders`, called four
times a day from the 28th to the month's last day: the host ends every request after 300 seconds. **Kept awake** (ADR-065):
production's database opens two pages every 4 minutes (`scripts/ops/keep-awake.sql`, run by `db-push`), so that nobody waits for a sleeping server.

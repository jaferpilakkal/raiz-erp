# RAIZ ERP

School ERP for the client Raiz (Abu Dhabi, UAE; all money in AED). Two institutions today: **Raiz Global** runs
*Raiz Buds* (PRE-KG, KG-1, KG-2) and **Raiz Learning Centre** runs *Raiz Junior Scholar* (GRADE-1 … GRADE-9).
**Phase 1 = the Admission Portal**: parent submits the admission form → admission officer reviews, verifies the
sibling, prices and approves (admission letter generated) → academic coordinator allocates a division (ID card +
OT card generated) → student is Enrolled. Eight more portals follow, **Phase 2 = Fee collection** next; how all nine
fit together (shared data and its owner, cross-portal flows, build order) is `docs/blueprint.md`.

## Start here, every session
1. `docs/status.md` — what is done, in progress, next, and which decisions are still pending — and the newest entry
   of `docs/journal.md` (how the current change got here). If status names a branch in progress, switch to it first.
   Update both before you stop, then commit and push. Mind the autopilot lease (`docs/workflow.md` §11): while a
   runner holds it, stay off its branch; while you work on the project, hold it as `owner`.
2. The doc for the area you touch (map at the bottom). `docs/requirements.md` is the written form of the wireframe;
   open the wireframe HTML only when a screen's layout matters.
3. `docs/workflow.md` — how work is done here: inspect → plan → tests → implement → verify → record.

## Product rules that never bend
- **UI source of truth** is `docs/wireframes/raiz-admission-wireframe.html` v1.1 (15 screens; its changes of 18 Dec 2026 approved 19 Dec) for what is on each
  screen: its fields, options, actions, their order and the flows. Screen 13 is the client-agreed decision log. Build
  what is drawn. Do not add features, fields or options the wireframe lacks. How it looks (type, colour, spacing,
  components, app shell) comes from the design system, not from the drawing's grey sketch style (ADR-018). For
  Phase 2 the same holds for `docs/wireframes/raiz-fee-wireframe.html` v0.5 (screens F0–F9, decision log on F9),
  agreed by the owner for the client on 24 Nov and 19 Dec 2026; `docs/requirements.md` Part 2 is its written form.
- **Whole dirhams everywhere.** Money is an integer count of AED; never floats, never fils. Halves round up;
  tuition term 3 takes the remainder so the three terms always add up. The one exception (the owner, 24 Nov 2026,
  ADR-025): the VAT split on a receipt, credit note or refund letter is in fils, worked out and stored as integer
  fils, never floats. That is the rule for fees; the books (ADR-042) and payroll keep integer fils
  throughout, since bills and a day's salary carry them (`docs/remaining-portals.md` §1.5).
- **Lock switch, no "edit".** Every saved section is a read-only record behind a small unlabelled 🔒 switch.
  Switching on asks once, records who unlocked, relocks on save, cancel or leaving. The word "edit" (Edit, editable,
  edit mode) never appears in UI text, labels, routes or component names. Workflow actions (approve, request info,
  reject, verify, allocate, update status) are ordinary buttons, not behind the switch.
- **The two institutions are separate in everything** (the owner, 18 Dec 2026, ADR-048). Masters, years, prices, number
  series, books, payment providers, documents and staff employment belong to one institution; never make a thing common
  because it is the same today. A human is one person (a student, a staff member) with a record under each institution.
  The one exception: a bus is one record for both. Staff: a person with one employer at a time (moves and re-hires keep
  the history), one optional login (staff without a role are invited from HR and see only their own page), roles per
  institution (ADR-049).
- **Documents come from completing a step**, never from a "generate" button: admission letter on approval, ID card +
  OT card on allocation; in Phase 2 the receipt on payment, the refund letter and credit notes on refund or
  cancellation. A change to any printed detail of a letter or card creates a new version; old versions are kept
  (after a family's first payment the letter keeps its fees, requirements P2.11); a change made in one institution
  re-versions only that institution's documents of open years (Q17, ADR-048). Money documents never change or
  get versions (ADR-026); the term statement is a print view, not a stored document.
- **Student ≠ Enrolment.** A student is a person with one admission number for life. Grade, division, fee plan and
  status belong to one academic year (the enrolment). Each enrolment has its **own fee plan**; changing one student's
  fees never touches another student.
- **Deferred work stays deferred.** Anything agreed as later goes to `docs/deferred-items.md`, never into the current
  phase's code, schema or UI (at most a one-line pointer).
- **Money records never change** (Phase 2, ADR-026): payments, refunds and term entries are insert-only; corrections
  are new rows (cancel, carry, refund). Receipt and credit-note numbers are gap-free per institution (ADR-027).
- **The complete project is handed over by 3 January 2027** (the owner, 13 Dec 2026, ADR-045). No portal waits for
  next year, for Release 1 (Admission + Fee collection) or for its sign-off: each is built once the owner has approved
  its drawing, and merged into `main` when it is finished. Until real data goes in, production holds test data only, is
  where each finished portal is tried, and is wiped before go-live.
- **Fee figures match the client's FEE QUOTATIONS sheet exactly.** The fee engine's golden tests are the contract.
- **Fictional example data only** in code, tests, seeds, docs and screenshots. Never copy real parent data from the
  admission-form response sheet.

## Engineering rules that never bend
- **All database access is server-side** (server actions, route handlers, workflows). The browser never queries
  Postgres and never holds a service key.
- **Every server action / mutating route handler** does exactly: validate input with zod → `authorize()` (role +
  institution scope) → call one workflow function → return a typed result. No business logic in components or actions.
- **Multi-step writes run in one transaction with the actor set** via `withActor(userId, tx => …)` so the audit
  trigger records who changed what. Never write to audited tables outside it.
- **Schema changes only through migrations** in `supabase/migrations/` (generated by drizzle-kit from `lib/db/schema`,
  plus hand-written SQL for triggers, RLS, composite FKs). Never edit an applied migration. Never change a remote
  database by hand or through the Supabase MCP `execute_sql` / `apply_migration` tools.
- **RLS stays enabled on every table with no policies**; the Data API exposes nothing. Do not add policies, grants
  or exposed schemas to make something "work" — route it through the server instead.
- **New non-trivial logic ships with tests** (fee engine, authorization, status transitions, workflows, snapshot
  builders). Nothing is "done" until verified per `docs/standards.md` → Definition of done.
- **Secrets** live in `.env.local` (git-ignored) and the hosting provider's env settings. Never commit, log, echo or
  paste them into chat.
- **One Supabase project.** Production is **"Raiz ERP Production"** (ref `ajuktuguejaucjmuqvfw`, `ap-south-1`) in
  the Supabase org **"Raiz ERP"**. Two other projects exist and are off-limits: `rnnndjssawuvvqotqgte` ("Raiz ERP
  Project", Sydney, paused, to be deleted) and `cbtmudxrfhymrbzdzpag` ("raizlearningcentre@gmail.com's Project",
  org "Raiz Learning Centre", an abandoned 2026 prototype). Never read from, write to, migrate or seed either.
- **Every stage is audited twice** (the owner, 20 Dec 2026): its plan before it is built (no plan waits for the owner's yes: the owner, 21 Dec 2026), and the
  finished stage before it is called done. The count by script both ways, then the closed check line by line by a reader
  who did not write it: `docs/audits/agreed-2026-12.md` → The audit. A runner does it without being asked.
- **Ask the user only for** (the owner, 27 Nov 2026; `docs/workflow.md` §3): business decisions and changes to a
  business rule or to what is agreed, questions for the client and details only the client has, confusions and gaps
  the docs do not settle, technical problems you cannot fix; and always for secrets, deleting or rewriting data,
  weakening any security control, anything that costs money. Everything else technical is yours, production
  included: `db-push` through its workflow, GitHub Actions, approving your own PRs, the live check, the architecture
  and a new dependency (recorded in `docs/decisions.md` and `docs/architecture.md`).

## Stack (decided — see `docs/decisions.md` for why)
Next.js (App Router, TypeScript strict, server actions) · Supabase (Postgres 17, Auth, Storage; local stack via the
Supabase CLI) · Drizzle ORM + postgres.js · zod · Tailwind CSS + shadcn/ui · @react-pdf/renderer + qrcode · write-excel-file · nodemailer · Vitest ·
Playwright · GitHub Actions (every job on GitHub's own runners, free since the repository is public, ADR-032) · Vercel. Region: Supabase `ap-south-1` (Mumbai), the nearest region to the UAE.

## Repository map (created at milestone M0 — keep current)
- `app/(public)/apply` parent admission form, no login · `app/(staff)/…` authenticated portal (dashboard/{admission,academics,fees}: each portal's own dashboard, ADR-052; submissions,
  applications/[id] with its fees and letter tabs, divisions, allocate (the coordinator's "Submissions": every student waiting for a division; Allocate opens the "Allocated" dialog to print that student's cards), students (screen 12 with the record behind the switch, and the class's absences, remarks and report cards read only), masters/* (screen 10, one institution at a time: its Receipts box, programs and grades, years, areas), fee-collection (Phase 2: F1 Students with the find box, `[enrolmentId]` F2 the student's fees with its payments, carry, refund and cancel, `[enrolmentId]/statement` the term statement (printed from `app/print/statement`), `[enrolmentId]/collect` F3 Collect fee, `payments` F6 the payments log, `refund-requests` what the officers asked to be paid back, for whoever may refund)) · `app/api/documents/[id]` PDF delivery (a letter, one card or a money document: receipt, refund letter, credit note, each money serve recorded) · `app/api/record-documents/[kind]/[id]/[key]` a form's or a student's document (checked as its page, then a fresh signed URL) · `app/api/submissions/export` `app/api/students/export` and `app/api/fee-collection/export` (the fee list; its PDF is the call list) and `app/api/fee-collection/payments/export` (the payments log): each list as CSV, Excel or PDF by `format` (audited in `export_log`)
- `lib/db` drizzle client, `schema/`, `withActor`, `fee-structure` (masters → fee engine), `years` (each institution's years: `openingYears`, `formYears`, `pickYears`), `institutions` (`institutionTones`: each one's colour from Masters), `applications` (scoped lists), `review` (screen 5 reads, admission number rule, sibling search, activity log), `fee-plan` (`loadPlan`, `getFeeView`), `documents` (letter facts, versions), `students` (screen 12 list with fees, `studentRecord`, `enrolmentScope`), `numbers` (`nextNumber`: screen 10's next receipt number), `collection` (`collectionScope`, `collectionList`, `studentFees`, `paidByTerm`, `feeNotes`: F1, the CSV, F2; `feeFigures`: the dashboard's Today's collection and Pending now), `dashboard` (`dashboardData`: the figures of one portal's dashboard, or of all three together; `feeDashboard`, `gradeCounts`), `payments` (`paymentsLog`: F6), `statement` (`termStatement`), `refund-requests` (`refundRequests`, `pendingRefundRequests`, `termRequests`), `email` (who a mail goes to, `lastSends`: what the screens say of a document's mail) · `lib/auth` Supabase SSR
  helpers, `requireUser`, `profile` (`loadAuthUser`, `visibleInstitutions`) · `lib/authz` `authorize()` per grant, `may`, `institutionsFor(user, action)` and the permission table (roles per institution, ADR-040)
- `lib/fees` pure fee engine, no I/O, golden tests (+ `terms`: a year's billed months as `FeeYear`, ADR-050; `termOf`, `termStart`, `monthColumns`, `monthSplit`, `joinTicks`, `isDue`, `termState`, `monthFigures`, `owedThroughMonth`, `paidAhead`) · `lib/workflows` `unlock` (`recordUnlock`), `transitions` (state machines), `review`
  (confirm, lock-switch saves, request info / reject, sibling verdict), `fees` (fee and discount saves, sibling row, freeze), `approve` (`approveApplication`, `approveMany`), `correct` (`correctApplication`: grade, type or date after approval, ADR-023), `form` (`lockForm`), `staff-rules` (who may give which role, ADR-040), `divisions` (`allocateDivision`, `moveStudent`, `removeDivision` (removed, never deleted), `endClassesOf` (frees a person’s classes of this year and later), the division record and its rename, one class per teacher a year), `masters` (`saveStaffAccess`, `endRoles`: the roles’ functions, the only writers of `staff_access` but for the invitation and HR’s start), `students` (`changeStatus`, `saveStudentSection`, `saveStudentPhoto`, `exportStudents`), `email` (`sendEmail`, `feeReminders`: every mail the system writes and the only writer of `email_send`, ADR-029), `collection/` (Phase 2, fee collection's own workflows: `numbers` `takeNumber`, `collect` `collectPayment`, `print` `recordPrint`, `export` `pendingExport` `exportPending` `exportPayments`, `fees` `saveFeeLines` `saveDiscount` `recordPlanChange` (F2 behind the switch), `money` `carryOverpaid` `refundOverpaid` `cancelReceipt` `requestRefund` `approveRefundRequest` `declineRefundRequest`, `import` `importPayments` with `import-csv` `parseImportCsv` (the go-live carry-over, called only by `scripts/ops/import-payments.ts`); the guard test lets it write only its tables) · `lib/documents` `letter` (snapshot builder, hash, layout), `cards` (the ID and OT card snapshots, `qrText`: the QR's lines), `receipt` (`buildReceiptSnapshot`), `refund` (`buildRefundSnapshot`, `buildCreditNoteSnapshot`), `refresh` (`refreshDocuments`, `refreshLetters`), `read` (scope check, PDF, signed URLs), `pdf/letter.tsx`, `pdf/cards.tsx`, `pdf/receipt.tsx` and `pdf/refund.tsx` (react-pdf), `pdf/brand.ts` (Poppins, colours, the mark) with `pdf/fonts/`
- `lib/applications` flags and checks (computed on read), admission number, `export` (`applicationsExport`, `studentsExport`), `csv`, labels, `fee-plan` (plan rows ↔ fee engine), `to-student` (approved form → student, guardians, enrolment), `find` (`matchesStudent`, F1's find box) · `lib/export` a list as a file (`renderList`: CSV, `toXlsx`, `listPdf`; ADR-041) · `lib/email` (`mailer`: the SMTP transport, off without its settings; `messages`: the wording per kind; `after`: `emailAfter`, sent once the action has answered) · `lib/format` dates · `lib/years` which year a day belongs to and a page opens on (pure, ADR-048) · `lib/institutions` (`institutionTone`: the colour Masters holds for an institution, ADR-044) · `app/fonts` Poppins' figures at equal width, for the staff screens · `lib/sentry` (`beforeSend`: no form data in events) · `lib/uploads` photo, logo and letterhead hardening (sharp) · `lib/validators` zod schemas shared by form and server · `lib/actions` thin server actions
- **The portal menu** (ADR-052): `app/(menu)/portals` the page of tiles every sign-in arrives on, with its own top bar and no sidebar · `lib/portals` the one table of portals, pure (`portalsOf`: a login's tiles and each portal's links, read from `may()`; `landing`: where a login lands; `portalOf`: the portal a page is shown in; `DASHBOARDS`: the three addresses the shared Dashboard became, `app/(staff)/dashboard/{admission,academics,fees}`), `refresh` (`refreshDashboards`) · `lib/db/menu` (`menuCounts`: the numbers on links and tiles) · `components/nav-icons` · a new portal adds one entry to the table, a new page one link
- `components/` UI incl. `StaffNav` (the sidebar of the portal one is in, and `AccountMenu`), `StaffBell` (the bell and Sign out, for both frames), `dashboard/Dashboard` (the dashboard the three addresses show; `AcademicsToday`: the coordinator's day on Academics'), `AuthShell` (sign-in frame), `ParentHeader` and `ParentForm` (the parent's pages: their head, and the form that keeps its typed answers on the device), `Ribbon` (the brand's thin yellow and green lines), `ui/` (the design system's component set, with the charts `ChartBar`, `ChartShare`, `ChartColumns`: `Badge`, `Table`, `PageHeader`, `Section` (a purple title on a line), `InstitutionName` (the name behind its colour's bar), `EmptyState` and `EmptyList`, `Field`, `ExportMenu` and the rest, `docs/design-system.md`), `LockSection`, `RecordSections` (the form's sections, screens 5 and 12; `HealthSection`: a student's Health), `CorrectSection` ("Officer confirms" after approval, with the fee check), `ActionForm` (workflow buttons), `Disclosure` (a button that shows a panel: Request info, Reject, New division), `RemoveDivision` (the division record's Remove division, with its confirm), `LinkPending` (the loading bar a link shows), `PhoneInput` (UAE code picker and number), `PickerForm` (pickers that reload on change), `Dialog` (a modal shown from the URL), `LetterView`, `CardView`, `PrintButton`, `FeeLinesForm` (F2's fee lines and discounts behind the switch), `YearsFields` (a year's dates, billed months and terms' start in Masters), `MoneyBack` (carry, refund and its request, cancel), `EmailState` (what became of a document's mail; `Recheck` has the page look again while it is on its way), `TermStatementSheet` · `supabase/` config, migrations, seed · `tests/` integration + e2e · `docs/`
- **Accounts portal** (M17, ADR-042): `app/(staff)/accounts/` its own page (A1, the dashboard), `setup` (A10), `add` (A2), `entries` (A3), `day-close` (A4), `on-its-way` (A5), `owed` (A6), `money` and `money/book` (A7: the money accounts, any account's or person's book), `month-close` (A8), `reports` (A9) · `app/api/books/bill/[id]` a bill's photo, `app/api/books/[list]/export` every Accounts list and report as a file · `lib/books` pure rules (`rules` an event → its lines, `forms` each Add form: what it asks and its lines, `kinds` each entry's name and who may reverse it, `day` a day's box and collectors, `waiting` what is on its way and the entry that settles it, `owed` ages and a book's running balance, `reports` the reports from sums by account and month, `dashboard` what needs action and the dashboard's figures, `money`, `dates`) · `lib/workflows/books/` the only writer of the books' tables (`post` `postEntry`, `fees` what Fee collection posts, `start`, `setup`, `entries` `addEntry`, `reverse` `reverseEntry`, `day` `closeDay` `chooseAccount` `flagReceipt` `settleFlag`, `settle` `settlePayout` `saveItemNote`, `month` `tickLine` `finishMatch` `addBankLine` `closeMonth`, `people` `payOutAdvance` `postSalaryMonth` `paySalaries` (what HR will call), `export` `exportList` `exportReport`, `run` refusals in sentences) · `lib/db/books/` its reads
- **Teachers** (stage 2, M19, in Academics' menu): `app/(staff)/teachers/` the teachers list (T2), `[id]` a teacher's profile (T3, with its remarks behind the switch and the Add remark window) `leave` teachers' leave with its Add leave window (T4) and `circulars` the notices for parents and for teachers, with the New circular window and a posted one's record behind the switch (T5; teachers read theirs on `app/(staff)/my`, T11); `app/(staff)/class/[divisionId]/` My class (T6: a portal of its own whose links are the login's classes) `students/[enrolmentId]` a student for the class teacher (T7) and `absences` today's absences with the Record absence window (T9) and `report-cards` each term's report cards and the timetable (T10); `app/(staff)/leave-requests` the parents' requests of the classes a login has today (T8), linked from My class and Academics · `lib/teachers/` pure rules (`classes`: who has a class on a day, a teacher's status; `absences`: which absences count, ADR-055; `files`: the term report cards open on; `circulars`: whom one is for, in words; `needs`: what waits for the coordinator; `labels`) · `lib/db/teachers/` its reads (`classes` `classAccess`: how a login has a class that day, asked by every page and action of a class, `myClasses`, `heldClasses`; `class`, `student`, `absences`, `requests`, `class-files`, `circulars` with `circularsOfEnrolment` for stage 4, `needs` `officeNeeds` for the dashboard and the bell) · `lib/workflows/teachers/` its writers (`list` `addTeacher` `takeOffList`: the Teacher role through `masters.ts`, an invitation through `hr/login.ts` `inviteTeacher`; `leave` `addTeacherLeave`: HR's `addLeaveIn` and the acting place in one transaction; `acting`; `remarks` `addRemark` `saveRemarks` `moveRemarks`; `student-remarks` `addStudentRemark` `saveStudentRemarks`; `absences` `recordAbsence` `removeAbsences`; `requests` `answerRequest` `closeRequestsOf`, and `askLeave` `takeBackRequest` for stage 4; `class-files` `uploadReportCard` `uploadTimetable`; `circulars` `postCircular` `saveCircular` `withdrawCircular` `readCircular`; `files` what every file here shares, kept in the private bucket `teachers`) · `components/teachers/` its parts (`remarks`: the list, the fields behind the switch, Add remark) · `app/api/teacher-files/[kind]/[id]` a remark's, a leave request's, a report card's, a timetable's or a circular's file (checked as its page, then a fresh signed URL) · `lib/actions/teachers.ts`, `absences.ts`, `leave-requests.ts`, `class-files.ts`, `circulars.ts`
- **Transportation portal** (stage 3, M20, being built: `docs/plans/stage-3.md`): `app/(staff)/transport/` `buses` (R5), `buses/[id]` a bus with its crew, papers and trip times behind their switches (R6), `routes` with a route's record under the list (R7) · `lib/db/transport/` its reads (`scope`: `busInstitutionFor`, whose a bus is, since a shared bus belongs to both institutions) · `lib/workflows/transport/` the only writer of its tables (`buses`, `routes`, `files` in the private bucket `transport`) · `app/api/transport-files/[kind]/[id]` its files, checked as the bus's page · `lib/actions/transport.ts`, `bus-routes.ts` · `components/transport/`
- **HR portal** (M18, ADR-046, ADR-047; a person and their employments are two tables, and an id in HR is the employment's, ADR-051): `app/(staff)/hr/` its dashboard (H1), `staff`, `staff/new` (find the person first, then a new person or a new employment), `staff/[id]` (H2 to H4) with `last-salary` (H5), `leave` (H6), `salaries` (H7, H8), `advances` (H9), `appraisals` (H10), `warnings` (H11), `setup` (H13) · `app/(staff)/my` a person's own page (H12), the first page of a login with no other, and the only one of a login without a role · `app/api/salary-slips/[id]` one slip or a whole month's, `staff-files`, `appraisals`, `staff-warnings` and `hr/salaries/export` their files · `lib/payroll` a month's salaries, pure, in fils, golden tests · `lib/hr` pure rules (`days` working days and months, `expiry` the steps of a document that ends, `needs` what waits for HR, `appraisal`) · `lib/workflows/hr/` the only writer of HR's tables (`staff`, `lists`, `login`, `start` the one join, `leaving` (a leaving, a move to the other institution, taking back, a new employment), `leave`, `salary`, `finalize`, `books` (what a run posts, and what the books take from HR when they start), `appraisals`, `warnings`, `expiry`) · `lib/db/hr/` its reads (`scope` whose employment and whose person it is, `years` the employer's academic years) · **for every portal**: `components/Bell` with `lib/db/bell` (what each login hears) and `lib/jobs` (the daily run, `app/api/cron`): a new portal adds its items and jobs there
- `scripts/ops/` the owner's production scripts (`create-staff`, `wipe-test-data`, `cron-secret` (the daily run's secret, made without showing it), `import-payments` with its template in `ops/`, the `db-push` preflight) · `.github/workflows` CI (+ `main-guard`), Captures (`captures.yml`: a push to `shots/<name>` photographs every screen on fictional data, `docs/design-system.md` → Checking a screen), Auto-merge (label + CI + Codex gate, `scripts/codex-gate.ts`); runners: read-only jobs on Avrea (`avrea-ubuntu-latest`), jobs that write or hold production secrets on GitHub's (`ubuntu-latest`), ADR-032 · `.githooks/` pre-commit, pre-push (no pushes to `main`) · `.claude/` cloud-session hook, the autopilot's watchdog (a Stop hook running `scripts/autopilot-watchdog.mjs`, workflow §11) and skill copies, `.mcp.json` (ADR-016; remote work: `docs/workflow.md` §10)

## Documentation map
| Question | File |
|---|---|
| What are we building; confirmed vs assumed vs open | `docs/requirements.md` |
| How it is structured, deployed, backed up | `docs/architecture.md` |
| Why we chose what we chose (ADRs) | `docs/decisions.md` |
| Tables, keys, constraints, state machines, fee plan model | `docs/data-model.md` |
| Security, coding, testing, review standards; definition of done | `docs/standards.md` |
| How to work here; tools, skills, agents, handover | `docs/workflow.md` |
| Milestones, order, acceptance criteria | `docs/roadmap.md` |
| The plan of the milestone in progress: one checkbox per task with its check, ticked as it lands | `docs/plans/M<n>.md` |
| Done / in progress / next / pending decisions | `docs/status.md` |
| How each change went from request to merge (plan, commits, PR, CI, reviews, merge) | `docs/journal.md` |
| The development process explained for a beginner, with every term | `docs/development-guide.md` |
| How every screen looks: the idea, colours, type, components, app shell, and the **New portal checklist** every new portal and its wireframe follows | `docs/design-system.md` (its summary for design tools: `DESIGN.md`) |
| What the UI looked like before the design system, measured | `docs/ui-audit.md` |
| The UI quality audit of 1 Dec 2026 (start at `04-summary.md`) and the redesign's ground rules (ADR-036) | `docs/ui-audit/` |
| The redesign's direction, approved by the owner (Q17 A, 1 Dec 2026): three screens and the four sidebars drawn, a specimen of the system | `docs/design/redesign/` |
| Who uses the product and how often, its register, what it must not look like (read by Impeccable) | `PRODUCT.md` |
| The UI redesign's plan: fourteen stages, the proposed system, the numbers each stage must meet (ADR-037) | `docs/plans/ui-redesign.md` |
| The brand and design audit of 13 Dec 2026 with six sample pages, and the plan that builds them (ADR-044) | `docs/design/brand-audit/`, `docs/plans/brand-redesign.md` |
| How all nine portals fit together: shared data and owners, which change affects which portal, what the tables must change for it, build order | `docs/blueprint.md` |
| What was agreed on 18 Dec 2026, line by line: where each line is drawn, what the app does today, which item builds it; every plan is counted against it | `docs/audits/agreed-2026-12.md` (the audit behind it: `docs/audits/data-relations-2026-12.md`) |
| Phase 2 — Fee collection: the wireframe v0.5, agreed by the owner for the client on 24 Nov 2026 (v0.4) and 19 Dec 2026 | `docs/wireframes/raiz-fee-wireframe.html` |
| Accounts portal (M17, in `main` since 14 Dec 2026): the wireframe v1.1, full books, approved by the owner on 13 Dec 2026; v1.2 (the Add menu by intent, income categories, VAT) approved 19 Dec 2026, built in stage 1 | `docs/wireframes/raiz-accounts-wireframe.html` |
| HR portal: the wireframe v1.1, approved by the owner on 14 Dec 2026, then corrected (its screen H14 lists what); v1.2 (person and employment, invited logins, moves) approved 19 Dec 2026, built in stage 1 | `docs/wireframes/raiz-hr-wireframe.html` |
| Teachers, Transportation, Parents, and Re-registration and year end: the wireframes v1.1, approved by the owner on 19 Dec 2026 (v1.0 on 14 Dec) | `docs/wireframes/raiz-teachers-wireframe.html`, `raiz-transport-wireframe.html`, `raiz-parents-wireframe.html`, `raiz-year-end-wireframe.html` |
| The portal menu after sign-in (one tile for each portal a login may use, each portal with its own menu): the wireframe v1.0, approved by the owner on 20 Dec 2026 (ADR-052), built 21 Dec 2026; its build plan | `docs/wireframes/raiz-portal-menu-wireframe.html`, `docs/plans/portal-menu.md` |
| What the five portals besides Release 1 must do (Accounts, HR, Teachers, Transportation, Parents), final 11 Dec 2026 | `docs/remaining-portals.md` (how it was settled: `docs/remaining-portals-history.md`) |
| Out of Phase 1 | `docs/deferred-items.md` |
| Design-phase record (historical, do not update) | `docs/handoff.md` |

## Commands
Defined at M0: `pnpm dev`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (unit), `pnpm test:int` (needs local Supabase),
`pnpm e2e`, `pnpm db:generate`, `pnpm db:reset`, `pnpm db:push`, `pnpm fees:demo` (Aisha's letter fee lines), `pnpm -s lease` (the autopilot lease, workflow §11). Local stack: `pnpm exec supabase start` (ports 443xx);
`.env.local` comes from `pnpm exec supabase status -o env` (see `.env.example`). Seed staff password is in `supabase/seed.sql`.

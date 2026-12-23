# Roadmap — Phase 1 Admission, Phase 2 Fee collection

Phase 2 (Fee collection) has its milestones M10–M16 near the end of this file. Later phases and their order:
`docs/blueprint.md` §7; each gets its milestones here when it starts.

Dependency-aware order. Each milestone is small enough to verify on its own and maps to the slices on wireframe
screen 13. "Done means" is the acceptance test; nothing is done without it. Every milestone also meets the
Definition of done in `docs/standards.md` §5 (typecheck, lint, unit, integration, e2e for user-visible steps, browser
check, milestone code review per §4) and ships as one PR that merges automatically after the user's approval
(`docs/workflow.md` §2, Ship).

```
M0 Skeleton ──┐
              ├─► M2 Masters ─► M3 Form & submissions ─► M4 Review ─► M5 Fees & approve ─┬─► M6 Letter ──┐
M1 Fee engine ┘                                                                          └─► M7 Divisions ─► M8 Cards ─► M9a Students ─► M9b Go-live
```
M0 ∥ M1 can run at the same time. M6 ∥ M7 after M5. Everything else is sequential because each step's workflow
consumes the previous step's records.

---

## M0 — Skeleton: repo, app, local stack, auth, authz, audit, CI  (slice 1 groundwork)
**Objective.** A running, deployable, tested empty application with the engineering rails in place, so every later
milestone adds only business code.
**Prerequisites.** User decision on repository location (ADR-012). Docker running.
**Scope.** Private GitHub repo; `create-next-app` (TypeScript, App Router, Tailwind, ESLint); shadcn/ui init;
Supabase CLI init with local stack; Drizzle + postgres.js wired to the local DB; drizzle-kit → `supabase/migrations`
(verify the Supabase CLI tolerates drizzle's `meta/` folder, ADR-009); `lib/env.ts`; migration 1: `user_profile`,
`staff_access`, `academic_year`, `institution`, `change_log` + audit trigger + RLS enablement, plus, if the platform function
`public.rls_auto_enable()` exists, `REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated`
(flagged by the security advisor on the Sydney project; absent on the Mumbai one);
`withActor`;
Supabase Auth login page, `requireUser`, invite flow; `lib/authz` with the permission table and the role × action
tests; `LockSection` component with a storybook-free demo page; Vitest, Playwright, GitHub Actions (lint, typecheck,
unit, integration, build); Prettier + pre-commit hook; Sentry SDK (DSN optional); seed with two institutions and
three fictional staff users.
**Deliverables.** Repo on GitHub with green CI; `pnpm dev` shows login → empty dashboard shell per role; `pnpm
db:reset` works; the audit trigger records an insert with actor.
**Done means.** Signing in as each role reaches the shell; an unauthorised action returns a typed error (test); a
write through `withActor` produces a `change_log` row with the actor id (integration test); a write without an actor
is caught by the "every write path sets an actor" test; CI green; no "edit" wording lint rule active.
**Tests.** authz matrix; audit trigger; env validation; e2e login/logout.
**Risks.** drizzle-kit/Supabase CLI folder interplay (fallback in ADR-009); Windows + Docker + Supabase CLI quirks
(use WSL2 backend); OneDrive if the move is skipped (do not skip).

## M1 — Fee engine (pure)  (the "done means" of slices 1 and 4)
**Objective.** Prove the money rules before any schema or UI depends on them.
**Prerequisites.** None (independent of M0; can start today in `lib/fees` with Vitest alone).
**Scope.** `lib/fees`: types, `computeFeePlan`, tuition split, discounts, monthly × 10, yearly table, letter lines,
diff application (overrides, removals, additions), warnings. Golden tests from `docs/data-model.md` §7, plus the
three whole-plan cases (9,655 / 10,700 / 7,250) and edge cases.
**Deliverables.** Module + tests; a tiny CLI script (`pnpm fees:demo`) printing the Aisha example as the letter
would.
**Done means.** All goldens pass; mutation check: changing any rounding constant breaks a test; 100% line coverage of
`lib/fees`; the engine has zero imports from `lib/db`.
**Tests.** goldens (data-model §7 + the three whole-plan cases); rounding and term-3 remainder edge cases; coverage
gate on `lib/fees`; import-boundary test. No e2e (no screen).
**Risks.** Misreading a sheet rule — mitigate by re-reading FEE QUOTATIONS through the Sheets connector while
writing the goldens (fee figures only, no family data).

## M2 — Masters: institutions, programs, grades, years, fees, fee types, zones, staff access  (slice 1)
**Objective.** Everything the admission flow reads exists and is changeable behind the switch, with the real fee
structure for AY 2027–2028.
**Prerequisites.** M0, M1.
**Scope.** Migrations: `program`, `institution_program`, `grade`, `area`, `transport_rate`, `tuition_rate`,
`fee_type`, `fee_type_amount`, `staff_member`, `division` (table only). Screens 10 and 11 (institutions & programs,
fees & fee types incl. "+ New fee type" as a new column, fee rules panel, transport zones, "Copy from another
centre"), staff access panel on screen 1, academic years. Seed = the figures in requirements §4.5 (examples
excluded). Wire masters into the fee engine (structure loader).
**Done means.** For every grade in both institutions the engine, fed from the database, reproduces the sheet figures
(integration goldens); every master change behind the switch writes a `change_log` row and relocks; a coordinator
cannot open masters (test); the super admin can give an officer a second institution and the list queries honour it.
**Tests.** Integration goldens; authz on masters; e2e: add a fee type column and amount; unlock/relock.
**Risks.** Composite FK wiring in Drizzle (custom SQL migration); "Copy from another centre" scope creep — copy
tuition, fee types with amounts and zones for one year, nothing else.

## M3 — Admission form and submissions dashboard  (slice 2)
**Objective.** A parent can submit; the right staff see it immediately.
**Prerequisites.** M2.
**Scope.** Migration: `application`, Storage bucket `photos`. Screen 3 public form (server-rendered, shared zod
schema, photo upload with sharp, honeypot, rate limit, confirmation page with reference). Screen 2 dashboard
(counters, awaiting-approval list with flags, this-intake totals, per-institution counts; institution column/filter
only for multi-institution staff). Screen 4 submissions (tabs, filters, search, columns, export CSV, "+ Manual entry"
reusing the form with `source = manual`). Flags computed on read: sibling to verify, Emirates ID expired, photo
missing, duplicate name + DOB.
**Done means.** A submission for Raiz Global appears for the super admin and for an officer assigned to Raiz Global,
and not for one assigned only to Raiz Learning Centre (integration + e2e); an officer with both sees both with the
institution column; invalid or oversized uploads are refused; the public form holds under a burst (rate limit test);
export contains only the caller's institutions.
**Tests.** zod schema; upload hardening; scope filtering; e2e submit → appears.
**Risks.** Form length on mobile (parents use phones) — verify with the mobile viewport; photo re-encoding on Vercel
(sharp is supported; confirm bundle size).

## M4 — Review and verify: locked record, sibling lookup, admission number, checks  (slice 3)
**Objective.** The officer can verify everything and correct anything, with the one hard stop enforced.
**Prerequisites.** M3.
**Scope.** The "Open" / "Review" buttons on screens 2 and 4 (left out of M3: their target is this screen).
Screen 5: details tabs as `LockSection`s over the application; officer confirms program · grade and type;
admission number with "next free" suggestion and duplicate block (partial unique index + check against students);
admission date; sibling search across all institutions (minimal fields) and verdict (adds/removes the sibling
discount row on the plan once M5 lands — stub stores the verdict now); checks panel; Request info (note) and Reject
(reason) actions; back to Submitted when info arrives; Activity log tab from `change_log`.
**Done means.** Two open forms cannot hold the same admission number and a number already on a student is refused
(integration); every other check warns but allows Continue; a correction behind the switch is logged with old/new and
the section relocks (e2e); sibling search by a Raiz Global officer finds a Raiz LC student and returns only the five
fields (test on the action's return type).
**Tests.** transitions; admission number rules; sibling search scope; e2e review path.
**Risks.** "Next free" race — rely on the unique index and retry with the next number.

## M5 — Fees, per-student changes, discounts, approve  (slice 4)
**Objective.** Correct money for every combination, approval creates the student world atomically.
**Prerequisites.** M4, M1.
**Scope.** Migrations: `fee_plan`, `fee_plan_line`, `discount`, `student`, `guardian`, `enrolment`. Screen 6: fee
list from the engine (unfrozen = structure ⊕ diff), lock switch turns amounts into inputs, ✕ on non-tuition lines,
"+ Add fee" (fee type `selected` or one-off, one-time/monthly), discounts section (sibling from verdict; officer
discount name + percent + flat), tuition worked out, yearly table, "On Approve" box. `approveApplication` transaction
per data-model §6. Bulk approve on screen 4 for rows with a confirmed admission number and no open flags.
**Done means.** Integration goldens for new/re-reg × sibling/not × officer discount/not in whole dirhams; changing
one student's line leaves every other student's plan byte-identical (test with two applications); a structure change
after one student's uniform override updates the other student's uniform but not the overridden one; after approval
a structure change touches neither; approval creates student + guardians + enrolment + frozen plan or nothing (failure
injection test rolls everything back); re-approval of an approved form is refused.
**Tests.** as above + authz (coordinator cannot unlock fees) + e2e approve.
**Risks.** The most logic-dense milestone; keep the UI thin and let the engine carry the rules. Bulk approve
assumption (requirements §6 Q2) — build the default.

## M6 — Admission letter, generated on approval  (slice 5)
**Objective.** The letter the office prints matches the template and regenerates correctly.
**Prerequisites.** M5.
**Scope.** Migration: `document`, bucket `documents`. Snapshot builder for the letter; react-pdf template following the
current ADMISSION LETTER TEMPLATE layout (letterhead from the institution, photo, all sections, fee particulars, one
line per discount); `/api/documents/[id]`; Letter tab (status, generated at, version, letterhead, Download PDF, Print,
version history); `refreshDocuments` wired into `saveUnlocked`. Logo and letterhead upload on the institution record
(screen 10, bucket `institution-assets`), moved here from M2 because the letter is their first use.
**Done means.** Letter v1 exists the instant approval commits (same transaction); figures equal the fee tab to the
dirham (snapshot test against engine output); the Aisha example renders the two discount lines and nothing for a
student without discounts; changing the uniform amount after approval produces v2 and keeps v1; changing a field the
letter does not print produces no new version (hash test); the PDF downloads only for staff with scope.
**Tests.** snapshot builder; hash regeneration; document authz; e2e download.
**Risks.** react-pdf layout fidelity to the template — review a printed sheet with the user.

## M7 — Divisions, allocation, class teacher  (slice 6)
**Objective.** The coordinator can enrol a cohort in one action.
**Prerequisites.** M5 (approved enrolments exist). Can run in parallel with M6.
**Scope.** Screen 8: institution/grade/year pickers, division list, "+ New division" (name, capacity, class teacher
from `staff_member`), approved-no-division queue, multi-select → Move to → Allocate (`allocateDivision`), division
record behind the switch (teacher, capacity), roll list with card status, print class list (HTML print view is enough
for the list). Staff members master (names) under masters. Dashboard counters "Approved · awaiting division" and
"Enrolled" (and the Enrolled tab) switch to enrolment status: M3 counts `application.status = approved`, which would
keep counting students once they are enrolled.
**Done means.** Allocating two of three selected students sets both Enrolled with the division and leaves the third
Approved (integration); allocating into a division of another grade/institution/year is impossible (composite FK
test); over-capacity returns a warning and still allocates; a coordinator assigned to Raiz Global cannot see Raiz LC
divisions.
**Tests.** allocation workflow; FK; authz; e2e allocate.
**Risks.** None significant.

## M8 — ID card and OT card, generated on allocation  (slice 7)
**Objective.** Printable A4 sheets, 8 per page, QR = admission number.
**Prerequisites.** M6 (document pipeline), M7.
**Scope.** Snapshot builders for ID and OT cards; react-pdf card templates and the 8-per-A4 sheet layout for a
division; `qrcode` SVG; screen 9 (card previews, counts, photo pending, Print ID cards / Print OT cards);
regeneration on photo upload and on changes to name, division, parent, area.
**Done means.** Both cards exist the instant allocation commits; QR decodes to exactly the admission number (test
decodes the generated SVG/PNG); a student without a photo gets a placeholder card that regenerates to v2 when the photo
arrives; the sheet for a division of 18 has 18 cards over 3 pages; OT card shows exactly the five fields.
**Tests.** snapshot; QR decode; regeneration; e2e print.
**Risks.** Print scaling — test on the office printer with the user.

## M9 — Students & status, carry-over, hardening, go-live  (slice 8 + launch)
Split by the owner on 18 Nov 2026 into M9a (the app, local only) and M9b (go-live on the client's accounts), each
with its own branch and PR; plan `docs/plans/M9.md`.

### M9a — Students & status, carry-over
**Objective.** Screen 12, Change status and the student record; the pupils already issued letters carried over.
**Prerequisites.** M6, M8.
**Scope.** Screen 12 students list and Change status action (transitions, reason, effective date, student status
follow-through, withdrawn → letter unaffected); opening a student shows the locked student record, whose photo field
calls M8's `saveStudentPhoto` (owner decision, 18 Nov 2026). Completed leaves the student Active; Alumni comes with
promotion (owner decision, 18 Nov 2026; `docs/deferred-items.md`). Slice 8 carry-over: manual entry with backdated
admission date for the handful already issued letters (default per requirements §6 Q5). Performance sanity on the
lists with 1,000 fictional applications; no "edit" wording anywhere (sweep); `/security-review`.
**Done means.** Withdrawing sets the student Withdrawn and leaves the letter unchanged; refused moves write nothing;
a name, parent or area change behind the switch gives the letter and cards a new version; a photo added on the record
regenerates the ID card; a carried-over pupil's letter v1 prints the backdated admission date; each list reads in
under a second with 1,000 forms.
**Tests.** status transitions (allowed and refused moves, reason and effective date required, student status follows,
withdrawn leaves the letter unchanged); student record saves and the photo action (authorize first); backdated manual
entry for carry-over; e2e screen 12.

### M9b — Go-live
**Objective.** The portal is ready for the AY 2027–2028 intake on the client's own accounts.
**Prerequisites.** M9a. User decisions on plans (ADR-010), decided at M9b (owner, 18 Nov 2026: free tiers on the
client's accounts, risk accepted; `docs/plans/M9.md` § M9b).
**Scope.** Production Supabase project "Raiz ERP Production"
(org "Raiz ERP", `ap-south-1`, already created, free plan), RLS/Data API settings, custom SMTP, Vercel Hobby,
environment variables, migration workflow, Sentry project, daily encrypted backup job to the client's R2 (which also
keeps the free project awake) + restore drill, retention job for rejected applications, security review pass
(`/security-review`), UAT script walked
with the client on production before real data, super admin created, staff invited, go-live checklist signed.
**Done means.** All e2e green against production configuration (fictional data, then wiped); restore drill
documented and timed; advisors clean on production; the client's super admin signs in and completes one fictional
application end to end.
**Tests.** retention job purges only rejected applications past the retention period; e2e full journey on the
production configuration; timed restore drill.
**Risks.** Client account access (billing on the client's Supabase org and Vercel); the first real intake is the
whole school — keep manual entry fast and bulk approve working.

---

## First milestone: M0 + M1 together
Start with **M1 (fee engine)** in the same breath as **M0 (skeleton)**:
- M1 is the riskiest business logic and the only part the client will check to the dirham; it is pure and needs no
  schema, no UI and no decisions from anyone, so it can start now and finish fast.
- M0 removes the environmental risks (OneDrive, Windows + Docker + Supabase CLI, drizzle-kit folder interplay,
  auth and audit rails) before any feature depends on them.
- Both are prerequisites of M2; nothing else can usefully start before them. They touch disjoint files, so they can
  run in parallel sessions.

---

# Phase 2 — Fee collection

Starts now. Admission and fee collection go live together as **Release 1** (the owner, 24 Nov 2026), so until then
production holds test data only and is where the owner tries each milestone (no staging project or production
switch: ADR-030, ADR-031). Source: requirements Part 2, fee wireframe v0.4 (slices on F9), data-model §10, ADR-024 to
ADR-029, `docs/blueprint.md`. Each milestone meets
`docs/standards.md` §5, its money checks included, and ships as one PR.

```
M10 Role & settings ─► M11 Months & terms, find, student page ─► M12 Collect & receipt ─► M13 Changes ─► M14 Carry, refund, cancel ─► M16 Release 1 go-live
                                                                                     └──────────────► M15 Email (after B2) ──────────────────────┘
```

## M10 — Accountant role and receipt settings  (slice 1)
**Objective.** The ground every later milestone stands on.
**Prerequisites.** Phase 1's code (merged); this alignment PR.
**Scope.** Migrations: `user_role` + `accountant` (its own migration: a new enum value is usable only after
commit); institution TRN, bank, receipt and credit-note formats; `number_counter`; academic year 2027–2028 to
1 April 2027 – 31 March 2028 (requirements P2.11). The role in `lib/validators/auth.ts` and `masters.ts`. TRN 15
digits, IBAN `AE` + 21 digits; the format rules of P2.11 and ADR-027. The accountant lands on Fee collection ›
Students, an empty page until M11. The wipe script resets `number_counter`. Screen 10: the Receipts box behind the switch and Accountant in Staff access. `lib/authz` actions of
ADR-028. The empty Fee collection sidebar group. A guard test that each portal's workflows write only their own
tables (blueprint §8). Brought in by the plan (`docs/plans/M10.md`): `termOf`, which `{T}` needs, and the counter's
`takeNumber`, which M12's `collectPayment` calls.
**Done means.** The super admin makes an accountant for one institution, who sees the empty Fee collection group and
nothing else of the other institution; both institutions show their next receipt number; a format another institution
uses is refused; the 2027–2028 year runs 1 April – 31 March and Phase 1's Emirates-ID check follows it; every
Phase 1 test still passes.
**Tests.** authz table for the four roles; format validation with `{T}`; the counter with two writers at once;
guard test; e2e making an accountant.

## M11 — Months and terms, find, the student's fee page  (slice 2)
**Objective.** Every student's fees by term and month, read-only, matching the letter.
**Prerequisites.** M10.
**Scope.** Migration: `fee_plan_line.month_mask`, `term`; transport unique per area. The collection maths of
data-model §10 (`monthSplit`, `termTotals`, `isDue`; `termOf` came with M10). Mid-year joiners at approval: `saveFees` and
`freezePlan` set `term` and the ticks; `letterFacts` prints the ticked months. F1 (find as you type, filters,
term states, pending CSV logged) and F2 read-only (term boxes, lines with months, payments empty, activity).
**Done means.** With nothing unticked the terms equal the letter's yearly table (Term 1 with its "on admission"
column) for Aisha, Daniel and Hannah; a
student approved with an admission date in October starts with April–September unticked and the one-time fees in
Term 2, and the letter prints the same; "muha" then "muham" narrows the list; Pending lists only due terms; 1,000
students list in under a second.
**Tests.** goldens for the split and term totals (100% coverage like `lib/fees`); approval of a mid-year joiner;
search and filters; CSV logged; e2e at desktop and 375 px.

## M12 — Collect fee, the receipt, the payments log  (slice 3)
**Objective.** Taking money and handing over a correct tax invoice.
**Prerequisites.** M11.
**Scope.** Migration: `payment` (with `imported`), `term_entry` (insert-only triggers), document kinds and
`payment_id`, `document_print`. Money documents read under `fee.read`; the wipe learns the new tables. `collectPayment` (oldest first, ≤ year balance, next number, receipt snapshot, one transaction);
F3; the receipt PDF (F4, COPY on later prints); F6 with totals by mode and CSV.
**Done means.** With her full plan (Term 1 paid 3,317, Term 2 paid 2,000), Aisha pays 1,622 by POS: receipt
`…-T2-2027-…`, 1,544.76 + VAT 77.24, Term 2 Paid; 3,000 against the same 1,622 owed puts 1,378 into Term 3; more than the balance is refused; two collectors at once get consecutive numbers, none lost;
money held = receipts − refunds; the officer can collect until a division and not after.
**Tests.** allocation and VAT goldens; insert-only triggers refuse updates and deletes; concurrency of numbering;
authz per role; receipt snapshot and PDF; e2e collect → receipt at desktop and 375 px.

## M13 — Changes behind the switch  (slice 4)
**Objective.** Fees follow what the family really uses, after payments too.
**Prerequisites.** M12.
**Scope.** F2 unlocked: month ticks, amounts, + Add fee (the term of the day; monthly from the current month),
the discounts box, transport area change (transport keyed by area in `frozenBase`, `lineKey`, `computeFeePlan`), the
reason once payments started (`fee_change_note`). Screen 6 without its switch after approval, with Open fees; the
letter re-issued until the first payment and keeping its fees after it (`letterFacts`); withdrawal unticks later
months; a grade correction keeps ticks and terms (`correct.ts`, `freezePlan`) and shows its new totals.
**Done means.** Unticking December transport takes Aisha's Term 2 from 3,622 to 3,292 and her letter keeps its
version; a save after payments without a reason is refused; Daniel's November–December untick shows Term 2 Overpaid
760; withdrawing a student unticks the months after the effective month; screen 6 refuses fee saves once paid.
**Tests.** term totals after each change; reason rule; officer scope; withdrawal in one transaction; letter version
unchanged; e2e.

## M14 — Carry, refund, cancel, term statement  (slice 5)
**Objective.** Every way money moves back or between terms, provably balanced.
**Prerequisites.** M13.
**Scope.** Migration: `refund`. `carryOver`, `refundOverpaid` (super admin, refund letter and credit note),
`cancelReceipt` (super admin, CANCELLED, credit note, entries reversed); credit-note numbering; the term statement.
**Done means.** Daniel's 760 carried shows in Terms 2 and 3 with no receipt; refunded, it makes the refund letter
and credit note 723.81 + 36.19; a cancelled receipt keeps its number, prints CANCELLED and its money leaves the term;
nothing can be carried from Term 3; money held = receipts − refunds after every action.
**Tests.** each workflow's refusals (a cancel that would leave a term below zero); the money invariant across a
random sequence of actions; documents; the wipe reaches refunds; e2e.

## M15 — Email to parents  (slice 6; after go-live, the owner 30 Nov 2026)
> **8 Dec 2026:** replaced by `docs/plans/changes-8dec.md` (the owner's changes of 8 Dec, PR 5: every email, in
> Release 1, before go-live). The text below is kept as it was.

**Objective.** Receipts and the admission letter reach parents without the office attaching them by hand.
**Prerequisites.** M12; go-live, then staging (B13, ADR-030); the school's Zoho Mail SMTP (B2); ADR-029 accepted
(nodemailer, 30 Nov 2026). Plan: `docs/plans/M15.md`.
**Scope.** Migration: `email_send`. Send after commit; Send again on a payment; Send to parents on the Letter tab;
the letter sent at approval.
**Done means.** A saved payment emails its receipt PDF to the father's and mother's addresses on file; a failure
shows and Send again works; no email on file says so; a mail failure never undoes a payment.
**Tests.** with a local mail catcher; failure path; the wipe reaches `email_send`; e2e.

## M16 — Release 1 go-live: admission and fee collection together, with the carry-over
**Objective.** Both portals live, with every 2027–28 application and payment taken outside the system in them.
**Prerequisites.** M14 (and M15 once B2 is done); the go-live steps B1–B8 (`docs/runbooks/go-live.md`).
**Scope.** Phase 2 steps in `docs/runbooks/uat.md`; one UAT of both portals on production with test data; the wipe
(B9, B11); go-live; then the carry-over: applications by Phase 1's manual entry, and the 2027–28 payments recorded
outside the system, recorded as imported payments under their original numbers with no new receipt (P2.11); each
institution's first receipt number set to continue after the sheet's last. From go-live every change goes to staging
first, production only after it is built and tested end to end (the owner, 27 Nov 2026; ADR-030, `docs/deferred-items.md`).
**Done means.** The UAT of both portals passed; every carried-over payment appears with its original receipt number;
term totals match the client's sheet for every student; the smoke test covers fee collection.
**Tests.** carry-over script dry run and its report; smoke test.

## M17 — Accounts portal  (built 13 and 14 Dec 2026 on the branch `accounts`, in `main` since 14 Dec 2026; ADR-045; spec `docs/remaining-portals.md` §2, ADR-042)
**Objective.** Each institution keeps its own full books in the ERP, with the reports its outside accountant needs.
**Prerequisites.** The wireframe `docs/wireframes/raiz-accounts-wireframe.html` approved by the owner
on 13 Dec 2026; then the plan `docs/plans/M17.md`, written from it (the cashbook plan of 11 Dec
2026 was removed).
**Scope.** Fee payments, refunds and salaries posting by themselves; the 20 Add forms, each writing two equal sides;
reversal; day close; money on its way and settling payouts; who owes whom, with salary advances to pay out; money
accounts and the book of each; bank match and month close; the reports with Excel; setup, opening balances and
categories.
**Not in this milestone.** Salary months and advances to pay out post from HR: M17 builds the posting function and the
accounts they need, HR brings the rest.
**Done means.** Every entry's two sides are equal and the trial balance and balance sheet agree on any date; a fee
payment shows once as income; a closed day or month never changes; the accountant and the institution admin see only
their institution.
**Built 13 and 14 Dec 2026** on `accounts`, in 15 tasks (PRs #212 to #240). Learned: the trial of all tasks together on
one branch found what no single task's tests could (Cheque did not open in Collect fee); the fictional month posted
through the real workflows is the test that caught the most; a close and an entry must lock the same row.

## M18 — HR portal  (built on the branch `hr` after Accounts, merged into `main` on the owner's approval; ADR-045; spec `docs/remaining-portals.md` §3)
**Objective.** One record for each staff member, their leave, and one salary run a month for each institution that arrives
in Accounts by itself.
**Prerequisites.** The wireframe `docs/wireframes/raiz-hr-wireframe.html` v1.1, approved by the owner on 14 Dec 2026;
Accounts (M17) in `main` for the parts that touch the books. Plan: `docs/plans/M18.md`.
**Scope.** The staff record with salary lines, files and an optional login; leaving, the last salary and coming back;
holidays and leave with HR's verification; the month's draft, bonus, deduction, advance and arrear; Finalize, Paid, slips
and the salary sheet; appraisals and warnings; My page; the bell; the first job that runs by the clock (ADR-047).
**Not in this milestone.** The bank's salary file until the client gives its form; attendance from the fingerprint device,
staff asking for leave, gratuity (`docs/remaining-portals.md` §3.8); the coordinator's leave screen (Teachers).
**Done means.** The drawing's October 2027 comes out to the fils; a finalized month never changes and a late leave comes
out right in the next; Finalize and Paid post their two entries, and Accounts closes a month only after its salaries;
every login belongs to a staff record; nobody sees a salary they may not see; the clock run twice sends one email.
**Built 14 and 15 Dec 2026** on `hr` (PR #252), tasks 1 to 14. Learned: the arithmetic written first and alone, held by the
drawing's own month, kept every later task simple; pictures of every screen beside the drawing found what no test could (a
jumbled form on one role's screen); a check must use the value that is saved, not the form's own field.

## Stage 1 — The built portals put right before real data  (the audit's work order, stage 1; plan: `docs/plans/stage-1.md`, approved by the owner on 19 Dec 2026)
**Objective.** Each institution keeps its own years, programs, grades, areas, number formats and documents (ADR-048); a
staff member is one person with one employment at a time (ADR-049); money around the books' start and at the edges of
Fee collection and HR lands where it belongs; Accounts' Add menu and VAT as v1.2 draws them; the database refuses what
only the app refuses today.
**Prerequisites.** The eight drawings approved by the owner on 19 Dec 2026 (#284); the audit
`docs/audits/data-relations-2026-12.md` §8, §10, §11; the agreed list `docs/audits/agreed-2026-12.md`.
**Scope.** Sixteen small PRs into `main`, one after the other (83 tasks). The 46 findings of the work order's stage 1 and the agreed lines A1, A2, A3, A5, A6, A7, A8, A11, B1, B2, B4,
B5, C3, D1–D8, E1–E7.
**Not in this stage.** Stages 2 to 6 of the work order; A4, A9, A10's student absences, A13, A14, B6 to B9, C1, C2, C4, C5.
**Done means.** Every line and finding of the stage has its test passing and its screen compared with its drawing; the
fee engine's goldens and October 2027's payroll unchanged; the migrations applied by `db-push` and the live check passed.

## Stage 3 — Transportation (M20)  (plan: `docs/plans/stage-3.md`, audited 22 Dec 2026; spec `docs/remaining-portals.md` §5)
Done means: the plan's 37 tasks ticked, lines A13, B7, C1 and C5 each with a green test, screens R0 to R11 compared with the drawing, the fee goldens unchanged,
and all eight pull requests live.
**Built 22 and 23 Dec 2026**, eight PRs (#338 to #346), all live at 00:42 UAE on 23 Dec; the audit of the finished stage 4 of 4 lines,
7 of 7 items, 12 of 12 screens. Learned: CI can be run on a branch without its PR, so a PC with no Docker still gets the whole suite before the
PR's one Codex round; a menu count that depends on other tests' leftovers breaks an exact menu check, so a link's count is allowed for there.

## Stage 4 — Parents (M21)  (plan: `docs/plans/stage-4.md`, audited 23 Dec 2026; spec `docs/remaining-portals.md` §6)
Done means: the plan's 32 tasks ticked, lines A9, A14, B6 and C4 each with a green test, screens P0 to P13 compared with the drawing, and all eight
pull requests live.
**Built 23 Dec 2026**, eight PRs (#351, #353, #354, #356 to #360), all live at 11:40 UAE; the audit of the finished stage 4 of 4 lines, 5 of 5 items,
331 fields of the screens. Not live yet: paying online (each institution's Nomod key) and the hourly invitations (Q41). Learned: the audit's second reader found a
fault that every review had passed, because it followed one record along every path that moves it, not one pull request; two parts can be built side
by side when each has its own database, and the later one makes its migration again on top of the earlier.

## Stage 5 — Re-registration and year end (M22)  (plan: `docs/plans/stage-5.md`, audited 23 Dec 2026; spec `docs/remaining-portals.md` §10.4, §10.6)
Done means: the plan's 21 tasks ticked, lines A4 and C2 each with a green test, screens Y0 to Y12 and screen 10's Next grade box compared with
the drawings, the fee goldens unchanged, the year end tested across a year's last day at both institutions, and all eight pull requests live.

## UI-R — UI redesign of both portals  (after the audit of 1 Dec 2026; before go-live, Q12 A; plan: `docs/plans/ui-redesign.md`)
**Objective.** The staff portal reads as a professional back-office product: dense, calm, consistent. No rule,
permission, flow, route or data changes (ADR-036). It ships before go-live: the client's UAT and go-live follow its
last stage (the owner, Q12 A).
**Prerequisites.** The audit (`docs/ui-audit/`, #99); the plan, approved by the owner (Q16, 1 Dec 2026); then the
direction (stage 0), approved by the owner (Q17 A, 1 Dec 2026). Q12 to Q15 are answered, all A (ADR-036): before go-live, Inter on the staff screens, "AED
2,700", the sidebar grouped by task.
**Scope.** Fourteen stages, each its own PR and able to ship alone (the plan's §9): (0) the direction: three
mocked screens for the owner; (1) the foundation: tokens for two densities, surfaces and colour roles, the typeface,
`docs/design-system.md` rewritten; (2) the display-format layer, applied on every screen; (3) components for status
and feedback (badge, tooltip, toast, the app's own unlock dialog); (4) components for forms and structure (field and
inputs, date field, table, page header, filter bar); (5) the app shell, its sidebar regrouped by task; (6) lists; (7) and (8) records; (9) forms;
(10) settings; (11) the dashboard; (12) the parent form and sign-in; (13) close-out and the final measurements.
**Done means** (refined by the plan, whose §11 is the full table; measured with `docs/ui-audit/tools/` against the
audit). Always-visible helper strings from 112 to 25 or fewer; no raw grade name, seat fraction, number template or
amount without a currency on a screen; median list row 40 px or less and 18 rows or more in the first 1440 x 900
screen of each big list; amounts right-aligned in tabular digits; two control heights on staff screens; one page
header, one table, one badge and one field component; no browser confirm box; Impeccable's audit 17/20 or better and
its critique 33/40 or better.
**Tests.** The unit, integration and e2e suites green with what they assert unchanged; a unit test for each
formatter and a contract test for each component; the capture script run for each stage; in every PR the proof that
no logic file changed (the plan's §10, ADR-037).

## Milestone notes (append one line when a milestone completes)
- **M0** (12 Nov 2026, branch `m0-skeleton`): done means met locally (each role reaches its shell; typed `out_of_scope` / `forbidden` errors; `withActor` write logs the actor; a write without an actor is still logged with a null actor and the guard test forbids `db()` writes in actions/workflows; RLS on, zero policies, anon Data API 401; no-"edit" lint). ADR-009 verified: the Supabase CLI ignores drizzle's `meta/` folder inside `supabase/migrations`. Deviations: local stack on ports 443xx (54321–54327 used by another local project; 553xx falls in a Windows Hyper-V excluded range); Next 16 scaffold defaults `cacheComponents`/`partialPrefetching` turned off and `agentRules: false` (keeps one agent instruction file); e2e runs against `next build && next start`; shadcn init with `-b radix` (CLI now defaults to Base UI). Officer owns `enrolment.changeStatus` (assumption added to requirements §5).
- **M1** (12 Nov 2026, branch `m1-fee-engine`): done means met: all §7 goldens and the three whole plans (9,655 / 10,700 / 7,250) pass; 100% line, branch and function coverage of `lib/fees`, enforced in `pnpm test`; mutation check by hand: each of 12 changes to a rounding constant (half-up 50 → 49/51/60/0, divisor, floor → round, 30/40 split, 3/4/3 months) fails a test; a guard test allows only `./` imports in `lib/fees`. FEE QUOTATIONS re-read 12 Nov 2026: FEE DETAILS matches requirements §4.5; the KG quote tab's 5,600 re-registration tuition is a client question (requirements §6 Q12). Added `@vitest/coverage-v8` and `.gitattributes` (`eol=lf`: a Windows checkout with `core.autocrlf` otherwise fails the pre-commit prettier check).
- **M2** (13 Nov 2026, branch `m2-masters`): done means met locally: integration goldens load every grade of both institutions from the database and reproduce the sheet for new and re-registration, plus all eight zones and Hannah's 7,250; every masters workflow writes `change_log` rows with the actor and reason `unlock` (tests for fee table, fee types, zones, institutions, programs, grades, years, staff access); e2e: add a fee type column and an amount, each section relocks on save, a non-whole-dirham amount is refused and the section stays unlocked, a coordinator gets 404 on masters; giving an officer a second institution widens `visibleInstitutions` (the dashboard lists both). Drizzle generated the composite FKs itself (the custom-SQL fallback was not needed). Deviations: logo/letterhead upload moved to M6; the fee rules panel is read-only (the rules are the fee engine's constants, so changing them is a code change); grade/year deactivation, fee type renaming and class-teacher lists are not drawn and not built (class teachers come with M7). `pnpm e2e` now runs one worker: specs share the seeded users, and Supabase sign-out is global per user, so parallel specs revoked each other's sessions.
- **M3** (13 Nov 2026, branch `m3-admission-form`): done means met locally: a Raiz Global submission shows for the super admin, a Raiz Global officer and an officer with both institutions (institution column shown), and not for a Raiz Learning Centre-only officer (integration + e2e; two seed officers added for this); counters, per-institution counts, the list and the CSV export all go through one scope function; invalid, non-image, bomb-sized and over-2 MB uploads are refused (unit tests on `processPhoto`, e2e through the form); a concurrent burst of 30 lets exactly 10 through (integration) and the form refuses the 11th submission from one address (e2e); the form was checked at 375 px (no horizontal overflow, single column). Decisions: rate limit is an in-database fixed window (`rate_limit`, one atomic upsert, keys are SHA-256 of the IP, 10 per 10 minutes; ADR-011 said "decided at M3"); photos are re-encoded to JPEG ≤ 800 px with sharp and stored at `applications/<id>/photo.jpg` in the private `photos` bucket; the parent reference is random (`A7K2-9QXM`), not a counter; flags are computed on read (Emirates ID "expired" = valid-to before today in Asia/Dubai; the AY-end check is M4's checks panel; duplicate = same name + date of birth on another form this year, any institution, shown as a flag only); the audit guard test exempts `rate_limit` (request counters). Deviations from the wireframe, all small: no "Open/Review" buttons and no bulk-approve checkboxes yet (their targets are M4 and M5); the "Enrolled" counter and tab are 0 until M6 creates enrolments; the AY pill is a plain label (one current year); "Drop / pickup point" is a text field that defaults to the villa (the wireframe draws a dropdown with one value and says no separate rates exist); country of school and curriculum are text fields (the wireframe's "UAE / Other" and "CBSE / Other" read as examples). The Sheets connector failed twice reading the ADMISSION FORM sheet's header row; the field list was taken from requirements §4.2, which was written from that sheet and the wireframe, so nothing beyond what the wireframe draws was added. Next 16 needed `serverActions.bodySizeLimit: 3mb` for the photo.
- **M3 review fixes** (13 Nov 2026, same branch): an independent review reproduced every done-means bullet and found the parent form hard to use on a phone. Fixed: a refused submit now moves focus (and the view) to the message and marks the fields (`aria-invalid`); the three radio questions are fieldsets, so tapping the question text no longer flips the answer; the Emirates ID is accepted with or without dashes and stored dashed (a phone's number pad has no dash); "Same as mobile" ignores a typed WhatsApp number; a refused form with a photo says to choose it again. Photo decode, upload and clean-up moved from the action into `submitApplication`; stale or crafted ids (grade not run by the institution, inactive program, unknown area) return a typed error instead of a 500; only valid forms count against the rate limit; `rate_limit` drops rows older than a day; CSV exports are recorded in a new audited `export_log` table, are no longer capped at 1,000 rows (the list says when it is), use Dubai dates and readable labels; the `added=` banner shows only real references. Tests added: the guard test now requires `authorize()` inside a helper (removing it from manual entry or masters fails), the sniff refuses real SVG/GIF/TIFF, manual entry for an out-of-scope institution is refused server-side (e2e), a coordinator gets 403 on export (e2e), the current-year filter, export audit, typed refusals; e2e rate-limit keys are fresh per run. Not changed, recorded as client questions (requirements §6 Q13–Q20): the rate-limit number, what "expired" means, the cross-institution duplicate flag, required fields, pickup point / country / curriculum as free text, local phone numbers, counters excluding rejected forms, audit copies vs retention. Accepted deviations: the form needs JavaScript for the institution → program → grade cascade (server-rendered, not usable without JS); like M2's masters forms it validates on the server with the shared schema rather than react-hook-form; the screen 4 Flags column and the CSV's Reference / Submitted / Flags columns are not drawn but feed the M5 bulk-approve rule.
- **M4** (14 Nov 2026, branch `m4-review-verify`): done means met locally. Two open forms cannot hold one admission number, and when two officers confirm the same number at once exactly one succeeds. A number on a student is refused for a new admission whatever its case or spacing, because a CHECK keeps numbers upper-cased and trimmed. A re-registration keeps its own number unless that student already has an enrolment this year (integration). An Emirates ID expiring before the AY ends, a possible duplicate, a missing photo and an unverified sibling claim all warn, and Continue still saves (integration). A correction behind the switch is logged with old and new values, the actor and reason `unlock`, and the section relocks (integration + e2e). A Raiz Global officer finds a Raiz LC pupil and gets only the five fields; this is tested on the real action with a stubbed session, by an `expectTypeOf` on its return type that `tsc` checks, and in e2e. Crafted, unknown and out-of-scope ids get `not_found` from every action and a 404 from both tabs, and coordinators are refused (integration + e2e). Eight controls were deleted one at a time by hand, and each deletion failed a test: authorize, the scope check, the student rule, the version check, the status WHERE, the five-field limit, the inactive-sibling rule and the closed-form rule. The advisory lock cannot fail a test until M5's approve exists. The review screen was checked at 375 px with no horizontal overflow. Totals: 210 unit, 86 integration, 19 e2e.
  Decisions: ADR-015 (student and enrolment created now with the columns M4 reads, the number rule, the advisory lock). Transitions live in `lib/workflows/transitions.ts`, with every pair tested. Continue saves the officer's confirmation and the status stays Submitted. The Fees and Letter tabs are drawn but inactive until M5/M6, and Continue disappears once the form is confirmed. Requirements §5 lists the new assumptions and §6 Q21 the open question: "Verified" is refused unless the sibling is active and older (data-model §6).
  Deviations from the wireframe: Father and Mother show all five form fields, and the residence section also shows country, curriculum, villa and pickup. "Officer confirms" is a set of inputs until the first Continue. "Info received" is a button the wireframe does not draw (roadmap scope). Request info and Reject open a small note form. Screen 5 shows no photo (not drawn), and the office cannot replace a photo behind the switch yet; that is needed before ID cards (M8). Built 20 Nov 2026: screen 5 has a Photo section behind the switch for open forms, as screen 12 has (`saveApplicationPhoto`), so "Photo missing" can be fixed before approval. Phone numbers are shown as stored.
- **M4 review fixes** (14 Nov 2026, same branch): an independent review found no critical issues. Fixed:
  - A re-registration's number now shows whose it is, with a "Not this child?" warning when the name or date of birth differs; this stops a sibling's number from silently linking the wrong pupil in M5.
  - Every review schema is strict, so a crafted save cannot set status, institution or number (tested through the real action).
  - Crafted input can no longer cause a 500: year-0000 dates, an int4-overflowing version, NUL characters (stripped in `formToObject` for every form action), a non-FormData argument and clashing keys such as `version`/`version.x` are all refused.
  - Tests added for the activity tab's scope, a verdict on a decided form, the area FK, an inactive grade, and the new constraints (one enrolment per year, enrolment composite FK, normalised and unique student number).
  - Lock switch: a section unlocked when the form is decided closes, the switch is named "Unlock <section>" and focuses the first field, and a refused save shows the next free number.
  - Workflow button refusals take focus.
  - A grade or area switched off later stays selectable on its form.
  - Saves that change nothing visible leave no empty activity entry.
  - Open statuses are taken from one list.

  The security review found nothing. Accepted:
  - React resets the Request info / Reject note when the server refuses it. The textarea is required, so only a form that has moved on is refused.
  - A typo that sets a high number pushes "next free" up for good, because rejected forms still count.
  - A crafted inactive area id is accepted; only the FK checks it, and only staff with unlock rights can send it.
  - `saveConfirmAction` checks `application.review`.

  For M5:
  - `approveApplication` locks the form row, then calls `lockAdmissionNo`; bulk approve takes the locks in sorted order.
  - Approval re-checks the sibling verdict (still active and older).
  - Approval shows the "Not this child?" warning again before linking.
  - Add a concurrent confirm + approve test on one number.
- **M5** (16–17 Nov 2026, branch `m5-fees-approve`; built on 16 Nov, review fixes run and shipped on 17 Nov): done
  means met locally. Goldens for new / re-registration × sibling / not × officer discount / not in whole dirhams,
  including the wireframe's Aisha (9,655) and the KG-1 Q12 default (integration). Changing one student's lines and
  discount leaves another student's plan byte-identical; a structure change reaches an unapproved plan except the
  line changed for that student, and never an approved one (integration). Approval creates student, guardians,
  enrolment and a frozen plan or nothing (failure injection rolls all back); re-approval is refused; coordinators
  cannot unlock fees or discounts or approve, and other institutions get `not_found` (integration + e2e). The M4
  hand-over is in: approval locks the form row, then the number; re-checks the sibling (active, older) and the number
  rule; asks for "Same child" when the number's student looks like another child, never in bulk; a concurrent
  confirm + approve on one number leaves exactly one holder. Lock tests wait on `pg_locks`: removing approve's number
  lock, confirm's number lock or approve's `FOR UPDATE` each fails a test (22 of 23 earlier hand mutations caught as
  well). Screen 6 checked at desktop and 375 px (no horizontal overflow). Totals: 254 unit, 133 integration, 22 e2e.
  Decisions: ADR-017 (plan row on the first change, one row shape before and after the freeze, saves change only what
  the officer changed, "Not this child?" is warn-and-confirm, checks before the first write, bulk is one transaction
  per form, Approve checks what the page showed, blanks keep stored values on re-registration). Reviews:
  `/code-review high` (4 fixed: plan version on a Details grade change, Emirates ID kept as a pair, "Continue to fees"
  only once confirmed, one revalidation helper; 1 not needed; the select-all header box not tracking row boxes is
  accepted as cosmetic) and `/security-review` (1 fixed: a failed query's params, which hold the child's and parents'
  details, no longer reach Sentry; `lib/sentry.ts`).
  Deviations from the wireframe: the "On Approve" box does not yet say the admission letter is generated, and the
  Letter tab stays inactive (M6). Fee and discount changes are in `change_log` but not yet on the Activity log tab.
  For M6: generate the letter in the approval transaction (and a new version on a later fee change behind the
  switch); show fee and discount changes on the Activity log. For M9: before `db:push`, production's `enrolment`
  must be empty, because `fee_plan_id` is NOT NULL with no backfill.
- **M6** (17 Nov 2026, branch `claude/m6-admission-letter-cb5c14`): done means met locally. Letter v1 is written by
  `approveApplication` in its own transaction (a failure injected at the letter's insert rolls back student,
  enrolment and freeze); its fee lines are the engine's letter lines, equal to the Fees tab before and after approval
  (integration). The wireframe's two discount lines print for sibling + "Staff child" 5% + AED 100, none for a student
  without discounts (unit + integration). Uniform set to 0 after approval → v2, v1 unchanged; a discount given and
  taken back → one version each; an unchanged save, and a field the letter does not print (trade licence), → none
  (hash). Masters renames (grade, program, year, institution address, letterhead) give a new version only to the
  letters that print them. `GET /api/documents/[id]`: 401 without a session, 404 for another institution, a malformed
  or unknown id; officers and coordinators of the institution and the super admin get the PDF (integration + e2e).
  Seven hand mutations each fail a test (no letter at approval, no refresh on a fee save, no enrolment lock, no
  `authorize` on read, no refresh on a grade rename or an institution save, a version on every refresh).
  Decisions (data-model §3, §6, §9; ADR-008 consequence): no PDF cache, so versions are immutable rows; images under
  content-derived names; refresh points are approval, fee and discount saves on an approved form, and masters saves of
  printed names; a letterhead replaces the printed logo, name and address. Logo and letterhead upload on the
  institution record (moved from M2): JPEG/PNG/WebP up to 2 MB, re-encoded to a palette PNG up to 2000 px, SVG refused.
  The Activity log now shows fee and discount changes (old → new) and each letter version (M5 hand-over).
  Deviations from the wireframe: none on screen 7; screen 10's logo and letterhead are image previews of the uploads.
  Not done: printing on the office printer with the client (roadmap risk) and the template compared against the
  client's own ADMISSION LETTER TEMPLATE file (built from wireframe screen 7). For M8: cards reuse `document`,
  `refreshDocuments` and the PDF route; a student photo change must give the letter a new version too (the photo path
  is in the snapshot, its bytes are not).
- **M7** (17–18 Nov 2026, branch `claude/m7-divisions-allocation-b6bd88`; built on the PC, verified and shipped from a
  cloud session): done means met locally. Allocating two of three selected students sets both Enrolled with the
  division and leaves the third Approved; over capacity returns a warning and still allocates; a stale, unknown,
  other-grade or empty selection writes nothing (integration). The composite FK `enrolment_division_fk` refuses a
  division of another grade, institution or year (integration, failed before the migration). A Raiz Global
  coordinator neither lists nor allocates into Raiz LC divisions; an officer gets 404 on `/divisions` and `not_found`
  from the actions (integration + e2e). Both locks are shown by tests: removing the division lock or the enrolment
  lock fails one. Dashboard counters, the Approved / Enrolled tabs, the Status column and the CSV follow the
  enrolment once allocated (`listStatus`). Masters → Staff members keeps the class teachers (super admin; add,
  rename, switch off, never delete). Screen 8 at desktop width and 375 px: an unbreakable division name widened the
  page past 375 px (the grid boxes could not shrink, so the tables never scrolled); fixed with `min-w-0`, and the e2e
  now names its division with one long word so its overflow check catches it. Totals: 277 unit, 168 integration,
  26 e2e. Reviews: `/code-review high` (five fixed, one accepted: the class teacher's centre is checked in the
  workflow, not by a composite FK) and `/security-review` (nothing at confidence 8 or more); details in the journal.
  Deviations from the wireframe: the academic year is the current one, shown as a badge as drawn, not a picker;
  "Move selected to" names no count. Not done here: the ID and OT cards, "Print cards" and the "ID card and OT card
  generated" line of the On Allocate box (M8; the roll's Cards column already shows Photo pending, and Generated
  once an ID card document exists); roll names stay plain text until M9's students screen ("Opening a student shows
  their details"). For M8: generate both cards in the allocation transaction (`allocateDivision` already locks the
  division and the enrolments) and add "Print cards" beside "Print class list".
- **M8** (18 Nov 2026, branch `claude/great-gauss-t1apje`, a cloud session): done means met locally. Both cards exist
  the instant allocation commits: `allocateDivision` writes ID and OT card v1 (reason `allocation`) in its own
  transaction, and a failure injected at the OT card's insert rolls the allocation back (integration). The QR decodes
  to exactly the admission number: a unit test decodes `qrPng` with `jsqr`, and the QR codes on a sheet fetched from
  the print route, rasterised, decoded to the numbers printed beside them. A student without a photo gets a card with
  the placeholder, and `saveStudentPhoto` gives it v2 (reason `photo`), the letter v2 too, the OT card none, v1 kept
  (integration). A sheet of 18 cards is 3 pages (unit, with 8 → 1 and 9 → 2). The OT card holds exactly student,
  class, parent (the father, else the mother), area and the QR (unit). Masters renames give cards new versions too.
  Screen 9 at `/divisions/[id]/cards`: the first student's cards as previews, the counts (generated, photo pending),
  "A4 · 8 per sheet" and Print ID cards / Print OT cards (`GET /api/divisions/[id]/cards/[kind]`, `document.read` in
  the division's institution); screen 8 gains "Print cards". E2e `cards`: previews, counts, both PDFs, 401 without a
  session, 404 for a bad kind and for a Raiz Global officer, 375 px without overflow. Totals: 286 unit, 176
  integration, 27 e2e. Owner decisions (18 Nov): the photo workflow now and its upload control with M9's student
  record; `jsqr` as a dev-only dependency. Reviews: `/code-review high` (two fixed: the preview wraps long values as
  the PDF does, screen 9's reads run together; eight recorded) and `/security-review` (nothing at confidence 8 or
  more); card values no longer hyphenate on the PDF. Deviations from the wireframe: the previews are the first student
  on the roll (the wireframe shows one card of each); "A4 · 8 per sheet" is plain text, as it is the only layout.
  Not done: printing on the office printer with the client (roadmap risk: print at actual size, 100%, and check one
  sheet against a real CR80 card). For M9: the student record's photo field calls `saveStudentPhoto` after
  `authorize` against the student's institution; decide whether a withdrawn student's cards keep refreshing; a name,
  parent or area change behind the switch refreshes the cards through `refreshDocuments`.
- **M9a** (18 Nov 2026, branch `claude/elegant-hamilton-8pu5f6`, a cloud session; M9 split by the owner): done means
  met locally. Withdrawing an Approved or Enrolled student sets the enrolment and the student Withdrawn, keeps the
  reason and date, and writes no document version; Completed keeps the student Active (Alumni comes with promotion);
  disallowed moves, a stale version and an unknown id write nothing (integration; three hand mutations each fail a
  test). The student record behind the switch: a name, parent or area change gives the letter and the cards a new
  version where they print it (integration); the photo action authorizes before anything is read or stored, and a new
  photo regenerates the ID card and drops Photo pending (integration + e2e). Carry-over: a manual entry with the issued
  number and a backdated date is approved into letter v1 that prints the date (integration + e2e). Lists at 1,000
  forms: 12 to 50 ms each locally (integration, fails above 1 s). Screen 12 at `/students` for all three roles,
  scoped, with Export (`students_csv`); screen 5's sections now come from `components/RecordSections.tsx`. Schema:
  `enrolment.status_reason`, `status_effective_date` and two CHECKs. Totals: 292 unit, 195 integration, 30 e2e.
  Reviews: `/code-review high` (seven fixed, three recorded) and `/security-review` (nothing at confidence 8 or
  more); details in the journal. Deviations from the wireframe: Open shows the record under the drawn boxes, with the
  photo as its own section; the reason's hint says "Required for withdrawn". For M9b: production starts with one
  enrolment per student, which `changeStatus`'s student follow-through assumes until promotion.
- **M9b part A** (18 Nov 2026, branch `claude/m9b-go-live`, a cloud session): the repo side of go-live, on the
  owner's decisions (free plans on the client's accounts, Google Workspace SMTP, daily encrypted backup to the
  client's R2, masters by migration, retention built). `db-push` workflow (dispatch on `main`, typed ref, dry run
  then apply; preflight refuses a non-empty first push). Daily backup (one `pg_dump` snapshot with staff logins, every
  Storage object, gpg to the client's key, 14 + 8 copies) and `restore.sh`; the local drill restores in under 2 s with
  every count equal; it found that a restore into a fresh project leaves the API roles 350 table grants (a dump holds no
  revokes), now re-applied and checked. Retention: `purgeRejected` after each backup, the audit log's one delete
  exception (`m9b_retention`). Masters: `m9b_masters` (the seed keeps staff and pupils). "Set your password" and
  "Forgot password?" (found missing while writing the go-live runbook: invited staff could not have signed in).
  Runbooks: go-live (B1–B12), UAT (26 steps), restore. Totals: 311 unit, 199 integration, 33 e2e. Reviews: code review
  eight of nine fixed, security review nothing at confidence 8 or more. For part B: every step on the client's
  accounts is asked first; B2 waits on the client's Google Workspace.
- **UI-R** (1–4 Dec 2026, stages 0 to 13, one PR each, by the Autopilot and app sessions; plan
  `docs/plans/ui-redesign.md`): every staff and public screen rebuilt from one component set (`components/ui/`), five
  page templates, two densities, Inter on staff screens, the display-format layer; no rule, route or data change
  (ADR-036). Measured at the close (`docs/ui-audit/07-progress.md`): 56 of 56 routes fit 1440 x 900 and 375 px,
  axe-core 0, a keyboard walk with nothing unreachable, the lint ratchet's list empty; Impeccable's audit 17 / 20
  (met); its critique 26 / 40, **short of 33**: closed with the score recorded (the owner, Q22 A, 4 Dec 2026, "A for
  both questions. But make sure the score is achieved eventually"), the critique's visual leftovers in a follow-up
  that keeps 33 as its target. Weight 500 is 34.4% of staff text, not the 15% target. Live checks of each stage on the
  PC.
- **M14** (28–29 Nov 2026, branch `claude/m14-money-back`, by the Autopilot; plan `docs/plans/M14.md`): done means
  met in tests. Daniel's 760 carried shows in Terms 2 and 3 with no receipt; refunded, it makes the refund letter and
  credit note 723.81 + 36.19; a cancelled receipt keeps its number, prints CANCELLED and its money leaves the term;
  nothing is carried from Term 3; a seeded 240-step sequence keeps money held = receipts − refunds. Two migrations
  (`m14_refunds`, `m14_refund_entry_once`). Reviews: code review, security review (nothing found) and a
  code-reviewer pass on the money code; fixed on the way: a carry moving more than the figure confirmed, the receipt
  date a cancellation's credit note cites, a refund's credit note dated the day paid back instead of the day issued,
  and a money test that never completed a refund.
- **M13** (27–28 Nov 2026, branch `claude/m13-changes`, by the Autopilot's PC runs; plan `docs/plans/M13.md`):
  done means met in tests. Aisha's December transport untick takes Term 2 from 3,622 to 3,292 (year 9,325) and her
  letter keeps its version; a save after a payment without a reason is refused; Daniel's November–December untick
  leaves Term 2 Overpaid 760; a withdrawal effective 15 Nov unticks December–March in its own transaction; screen 6
  refuses fee and discount saves from approval and offers Open fees. One migration (`m13_fee_change_note`). Reviews:
  three code-reviewer passes, `/code-review high` and `/security-review`, no open important finding (fixed on the
  way: a re-freeze losing a transport row's own area, two non-async server actions, a corrected grade billing a new
  line for the whole year, an emptied amount saved as 0; the e2e found F2 crashing on a month untick and refusing
  every plain save). Older tests that saved on screen 6 after approval now save on F2. 621 unit, 362 integration,
  62 e2e after a clean reset.
- **M12** (27 Nov 2026, branch `claude/m12-collect-receipt`, by the Autopilot's PC runs; plan `docs/plans/M12.md`):
  done means met in tests. Aisha's 1,622 by POS fills Term 2 with a gap-free receipt (1,544.76 + VAT 77.24); 3,000
  against 1,622 owed puts 1,378 into Term 3; more than the balance is refused; two collectors at once get consecutive
  numbers, none lost; the officer collects until a division and not after; e2e collect → receipt (with COPY on a
  reprint) → F2 → F1 → payments log at desktop and 375 px. Four migrations. Reviews: three code-review passes and a
  security review, no open important finding (fixed on the way: a fee save racing a payment, receipt and entry keys
  to their payment's enrolment, F3's fields reset after a refusal, a HEAD request recording a print). 574 unit, 325
  integration, 58 e2e after a clean reset.
- **M11** (26–27 Nov 2026, branch `claude/m11-months-terms`, by the Autopilot's PC runs; plan `docs/plans/M11.md`):
  done means met. With nothing unticked the engine's terms equal the letter's yearly table for Aisha (3,317 · 3,622 ·
  2,716 = 9,655), Daniel and Hannah; an October joiner is stored with April–September unticked (mask 1008) and its
  one-time fees in Term 2, and letter v1 prints Term 1 0 · Term 2 2,040 · Term 3 2,040 (GRADE-7 new); "muha" gives
  three suggestions and "muham" one (e2e at desktop and 375 px); Pending counts only due terms; 1,000 students list
  in under a second in three queries. One migration. Reviews: code review one important finding (a fee added after
  approval kept the placeholder term), fixed; security review nothing. Decided in the build: the term filter judges
  the payment filter by that term; payment defaults to All; F2's switches wait for M13.
- **M10** (24–25 Nov 2026, branch `claude/m10-accountant-settings`, on the PC; plan `docs/plans/M10.md`): done means
  met. An accountant made on Staff access for Raiz Learning Centre lands on Fee collection › Students with nothing else
  in the sidebar and gets 404 on the admission pages of both institutions and on documents, 403 on both exports (e2e
  at 1440 and 375 px). Both institutions show their next receipt number on screen 10; a format another institution
  uses, or the institution's own other format, is refused (also with two saves at once). 2027–2028 runs 1 April –
  31 March and the Emirates-ID check follows it (failing before the migration). Five migrations; `ROLES`, seven fee
  actions; `receiptNoFormat` / `creditNoteFormat` / `sameFormat` / `renderNumber`; `termOf` under the fee engine's
  100% coverage; `number_counter` with `takeNumber` (eight takers at once: consecutive, none lost) and `nextNumber`;
  the write-boundary guard; the wipe resets the counters. Totals: 479 unit, 263 integration, 48 e2e. On this PC the
  full e2e and parts of the integration run timed out under load (CPU at 100%): the three integration files passed
  on a re-run, the new and changed e2e specs passed with longer local waits, the full e2e suite is CI's (the owner's
  choice). Reviews: code review four nits, two fixed; security review nothing. Deviation: `/submissions` and
  `/submissions/new` now need `application.review` (they listed forms to any signed-in user).

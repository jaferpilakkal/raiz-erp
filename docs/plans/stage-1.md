# Stage 1: the built portals put right before real data goes in: plan

Written by cloud run `cloud-20261219T1036Z` on 19 Dec 2026, **for the owner's approval: nothing of it is built before the
owner's yes** (status, Next 00). Built on the long-lived branch `stage-1`, as HR was on `hr`: one branch
`claude/stage-1-<task>` and one PR into `stage-1` per task, each merged before the next one that depends on it. Only this
plan goes straight into `main`. When the stage is finished the owner gets pictures of every changed screen; `stage-1`
goes into `main` by one PR, then its migrations through `db-push` and the live check. Tick a task in the commit that
completes it.

**Sources.** The audit's work order, stage 1 (`docs/audits/data-relations-2026-12.md` §11) with its findings (§8), the
owner's answers (§10.1, §10.5) and the lead's decisions (§10.4); the agreed list `docs/audits/agreed-2026-12.md` (lines
A1 … E7, "By" and "Built by"); ADR-048 (the institutions are separate) and ADR-049 (a person, an employment); the
approved drawings: admission v1.1 (screens 0b, 1, 3, 10, 11, 12, 13), Fee v0.5 (F9's last rows), Accounts v1.2 (A1 to A3,
A9 to A11), HR v1.2 (H1 to H6, H12, H14).

**Goal.** Before the go-live wipe and real data: each institution keeps its own years, programs, grades, areas, number
formats and documents; a staff member is one person with one employment at a time; money around the books' start and
at the edges of Fee collection and HR lands where it belongs; Accounts' Add menu and VAT are as v1.2 draws them; and the
database refuses what the app alone refuses today.

**Why the order.** Years come first: eight tables point at a year, and the terms, months, receipt series and the year a
page opens on follow from it. Programs and areas next (same masters screen). The staff split before anything else in HR
and before the Accounts tasks that pick a person. The database tasks last, when the new keys exist.

## Decided here (technical, within the answers; recorded)
1. **A year belongs to one institution.** `academic_year` gains `institution_id`, `unique (institution_id, label)`,
   `unique (id, institution_id)` for composite keys, its terms' start months and billed months (a small child table
   `academic_year_month`: year, month, term, so a billed month is a row a payment or tick can be checked against), and
   `open_to_form` (the tick of screen 10, §10.4 item 14). `is_current` goes: the current year is the one whose dates
   contain today (§10.4 item 15; on a day none contains, the next, and with none after it the last), worked out by one
   function `currentYear(institution, today)` in `lib/db/years.ts`.
   No overlap inside one institution: an exclusion constraint on `(institution_id, daterange)`.
2. **Backfill.** Today's one shared year row becomes one row per institution with the same dates and today's pattern
   (Apr–Jun, Sep–Mar; terms from April, September, January). Every row of the eight tables that point at a year
   (`tuition_rate`, `transport_rate`, `fee_type`, `division`, `enrolment`, `application`, `fee_plan`, `number_counter`)
   is re-pointed to its own institution's copy, then a composite FK `(year_id, institution_id)` is added. Both
   institutions also get 2026–2027 (dates only, no children, §10.4 item 10). Production holds test data only, so the
   backfill is checked on a copy of the seed and on CI, then run by `db-push`; it rewrites no money row's amounts.
3. **Terms from data.** `lib/fees/terms.ts` keeps its pure functions but takes the year's months as an argument instead
   of the fixed 1 April, 1 July, 1 September, 1 January and the ten months; the repeats at `lib/db/collection.ts` and
   `lib/documents/receipt.ts` call it (DR-54's term-date part). The fee engine's golden tests stay exactly as they are,
   fed today's pattern: the contract does not move.
4. **A year date change** is refused only when it would move a billed month that has a payment or a tick (§10.4 item 1):
   one check in the workflow, with an integration test for each side.
5. **Programs and areas get an institution** (`program.institution_id`, `area.institution_id`; grades follow their
   program); `institution_program` goes; names unique per institution. A program linked to both today is split into one
   per institution, its grades copied and every row re-pointed by institution (DR-78). The parent form lists the chosen
   institution's areas and open years.
6. **Admission number format** is each institution's own (a column on `institution`, as receipt formats are); an
   identical one is refused, as receipt formats are refused today (DR-81). The two institutions get distinct defaults in
   the backfill.
7. **The books' financial year** is a setting per institution in Accounts Setup, 1 April by default (DR-81, A11):
   `lib/books/dates.ts` takes it from the institution instead of the constant.
8. **Receipt numbers** are unique per (institution, receipt number) (DR-23); the import and the payment trigger stop
   refusing the other institution's numbers and the format clash check goes. The series and `{T}` come from the
   institution's year and term containing the day the money is received; a credit note or refund letter, the day it is
   issued; a day between two years takes the next year (DR-46). The first number is set per year (`number_counter`
   already has a year; the start moves onto it, DR-51). Credit-note numbers get one issued-numbers table unique per
   (institution, kind, number) that both cancels and refunds write (DR-24).
9. **The person and the employment** (ADR-049, DR-01, DR-82, §10.4 item 4): `staff_member` stays as the **person** (its
   id is already on divisions and `book_party`, which point at the person, DR-20 and DR-21 decided): name, Emirates ID,
   passport, photo, contact, IBAN, `user_id`. A new table `staff_employment` holds institution, joined, last day,
   reason, job title, department, contract, probation, contract end, ministry number. Salary, allowances, leave,
   adjustments, advances, runs' lines, parts, appraisals, warnings, visa and work permit files and expiry mails move to
   `employment_id`, with composite FKs to the employment's institution; an employment's institution never changes
   (trigger). At most one current employment per person: a partial unique index on `person_id` where `ended_at is null`
   (`ended_at` set by the leaving workflow and the daily run). Emirates ID unique on the person (DR-02); IBAN not unique.
   Storage paths move from `staff/<id>/` to `staff/<person>/` and `employment/<id>/` by the migration's script.
   Backfill: every `staff_member` with `joined_on` gets one employment; a name-only row stays a person with none.
10. **Logins** (DR-28, DR-73, B4, B5): a role needs a person with a current employment at either institution; a login
    with no role passes and opens only My page; the super admin is outside the employment rule; taking off a person's
    last role is allowed. HR invites a login for a person without a role (H3). The super admin can join a login to a
    person after HR's start (H13), replacing the "refused once started" path.
11. **Accounts v1.2's forms** reuse `lib/books/forms.ts` and `rules.ts`: the five groups and verb names are labels and
    order; "A person paid for the school" becomes Record an expense, paid by a person; Get money back from a supplier and
    the VAT group are new forms with their rules and golden tests in `lib/books`. Income categories become a list kept in
    Setup like expense categories (Fees and Others seeded). VAT in the figures: reports add each entry's VAT back from
    the VAT accounts' lines; the ledger, the trial balance and the balance sheet do not change.
12. **No new dependency.** Every new table: RLS on with no policies, audited, in `scripts/ops/wipe-test-data.ts` where it
    holds test data, and in the guard tests.

## Small gaps, decided here (told to the owner, who may overrule)
1. **A same-year return** (DR-30, C3, §10.4 item 9) is a status action on screen 12, "Back in this year", shown only on a
   withdrawn enrolment of an open year; it asks for the return month. Withdrawn → Approved (no division), months from the
   return month ticked again, the letter re-versioned, refunds and credit notes kept, the person active again.
2. **A refund request left open at withdrawal** (DR-69) is declined by the withdrawal with the reason "withdrawn"; the
   withdrawal dialog shows the balance owed or due back before it is confirmed.
3. **A closed year's fees** (DR-60): F2's switch refuses saves on an enrolment whose year has ended, unless the user is
   the super admin.
4. **A correction after approval with a payment** (DR-26) asks for a reason and writes the fee note, as F2 does.
5. **Salary paid before the books started and paid after** (DR-13): Paid posts against the opening "salaries to pay"
   for that month. **Books started with a past go-live** (DR-14): the start is refused while HR has money events between
   the go-live date and today, with a sentence naming the earliest; replaying HR is not built.
6. **Imported payments after go-live** (DR-15): the import refuses rows dated on or after that institution's books'
   go-live; the runbook says go-live follows the last sheet receipt.
7. **A cancel of a pre-go-live receipt after go-live** (DR-66) posts its VAT and money parts on the cancel's date.

## Lines and findings → tasks (the count both ways, agreed-2026-12.md "How the plan stays aligned")
| Line or finding | Task |
|---|---|
| A2, A8, DR-79, DR-22, DR-08 | 1, 2, 3 |
| A1, A3, DR-78 | 4 |
| A5, A11, DR-81 | 5 |
| A7, DR-32 | 6 |
| A6, DR-46, DR-23, DR-24, DR-51 | 7 |
| DR-25, DR-26, DR-60, DR-69 | 8 |
| C3, DR-30 | 9 |
| B1, B2, DR-01, DR-02, DR-82 | 10, 11 |
| DR-19 | 11 |
| B4, B5, DR-28, DR-73 | 12 |
| DR-62, DR-35, DR-76, DR-55 | 13 |
| DR-13, DR-14, DR-15, DR-65, DR-66, DR-75 | 14 |
| DR-33, DR-34, DR-58, DR-64, DR-80 | 15 |
| D1 to D8 | 16 |
| E1 to E7 | 17 |
| DR-50, DR-54 | 18 (DR-54's term dates: 2) |
| DR-20, DR-21, DR-36, DR-37, DR-52, DR-53, DR-59, DR-72 | 19 |
| The drawings' own changes (admission v1.1, HR v1.2, Accounts v1.2) | each screen's task, all compared again in 20 |

Every stage-1 line of `agreed-2026-12.md` (A1, A2, A3, A5, A6, A7, A8, A11, B1, B2, B4, B5, C3, D1–D8, E1–E7) and every
finding of §11 stage 1 (46) has a task; every task names its lines or findings. A12 and B3 ("nothing to change") keep
their tests: the sibling search across institutions and roles at an institution without an employment there stay green.
Not in this stage, though the drawings show them: A4 (next grade, stage 5), A9, A10's student absences, A13, A14, B6 to
B9, C1, C2, C4, C5.

## Tasks
Each task: tests first (`superpowers:test-driven-development` for fees, money, authorization, transitions and
workflows); its PR green (`check`, `e2e`, Codex) and merged into `stage-1`; a `superpowers:code-reviewer` review for
anything touching money, authorization, schema or workflows; the plan ticked, the journal and status written in the same
commit; `pnpm db:generate` reports no change after the task's migration.

- [ ] **0. The plan**: this file, the roadmap entry, journal, status. Check: its PR is in `main` with the owner's yes.
- [ ] **1. Years per institution, the schema** (decisions 1, 2; DR-79, A2): migration with `academic_year.institution_id`,
  `academic_year_month`, `open_to_form`, the exclusion constraint, the backfill, composite FKs on the eight tables, the
  enrolment non-overlap check; `importPayments` finds each row's year by its student's institution and the label, not
  by the label alone (DR-79); drop `is_current` only after task 3 (it stays read until then). Check, integration: a Raiz
  Global row cannot point at Raiz Learning Centre's year; two overlapping years of one institution are refused; one
  child cannot have enrolments over the same months at both institutions; the seed backfills to two years per
  institution; one import file with students of both institutions writes every row to its own institution's
  2027–2028; `pnpm test:int` green.
- [ ] **2. Months and terms from the year** (decision 3; DR-22, DR-54 term dates, A2): `terms.ts` and its callers take the
  year's months. Check, unit: the golden tests unchanged; a year from 1 September gives its own terms and due dates; a
  year with eleven billed months bills eleven. Integration: F2 and the receipt read the stored months.
- [ ] **3. The current year and the year a page opens on** (DR-08, A8; §10.4 items 14, 15): `currentYear()`; the parent
  form offers the chosen institution's open years and asks which when two are open (screen 3); Submissions shows the
  forms waiting of every year; the dashboard, lists, divisions and allocation open on the year containing today, or the
  next while it has no children; on a day no year contains, the next year, and with none after it the last one; where
  both institutions show, the picker takes each one's year of that name; then drop `is_current`. Check: unit for the
  year a page opens on, on 31 March, 1 April, a gap day between two years and a day after the last year; e2e: the form with two open years asks,
  with one it does not; the dashboard on a fixed clock of 15 January 2027 opens on 2027–2028.
- [ ] **4. Programs, grades and areas per institution** (decision 5; DR-78, A1, A3): migration and split; screen 10 shows
  one institution's programs, grades and areas; the parent form lists its areas. Check, integration: renaming a grade at
  one institution re-versions none of the other's letters; the same program name at both is accepted; e2e: the form for
  Raiz Buds lists only Raiz Global's areas.
- [ ] **5. Admission format and the books' financial year per institution** (decisions 6, 7; DR-81, A5, A11): screen 10's
  box and Accounts Setup's field (A10). Check: an identical format is refused; the suggested admission number follows
  its own institution's series; a books year from 1 January closes its year in December (unit on `lib/books/dates.ts`).
- [ ] **6. New versions only where the change is** (DR-32, A7; §10.4 item 3): `refreshDocuments` filtered by the changing
  institution and open years (end date not passed). Check, integration: a letterhead change at Raiz Learning Centre
  re-versions its open-year letters and cards only; a closed year's letter keeps its version; a person-level change
  saved by one office leaves the other's documents alone.
- [ ] **7. Receipt and credit-note numbers** (decision 8; DR-23, DR-46, DR-51, DR-24, A6): unique per institution; series
  by the received or issued day; a first number per year; one issued-numbers table. Check, integration (and the fee
  engine's goldens untouched): money received on 28 March 2027 for 2027–2028 is numbered in 2026's Term 3; the two
  institutions may both have "1001"; the import accepts the other institution's number; a cancel and a refund can never
  share a credit-note number; a first number set for 2027–2028 does not move 2028–2029's.
- [ ] **8. Fee collection's loose ends** (gaps 2, 3, 4; DR-25, DR-26, DR-60, DR-69): the refund-request trigger (pending →
  approved or declined, once; composite FK with a year column); the correction's reason and fee note; F2 on a closed
  year; withdrawal declines open requests and shows the balance. Check, integration: a decided request cannot be decided
  again; a correction with a payment and no reason is refused and with one writes the note; e2e: withdrawal shows what is
  owed.
- [ ] **9. Back in the same year** (gap 1; DR-30, C3; screen 12 v1.1): the transition withdrawn → approved for an open
  year, its workflow and button. Check, unit on `transitions`; integration: the same admission number and plan, months
  from the return month ticked, earlier refunds and credit notes unchanged, a new letter version; e2e on screen 12.
- [ ] **10. The person and the employment, the schema** (decision 9; DR-01, DR-02, DR-82, B1, B2): migration with
  `staff_employment`, the moves of every HR table to `employment_id`, composite FKs, the one-current-employment index,
  Emirates ID unique, the storage move, the backfill; `lib/payroll` unchanged (its goldens fed through the employment).
  Check, integration: a second current employment of one person is refused; an employment's institution cannot change;
  two people with one Emirates ID are refused, with one IBAN accepted; October 2027's goldens still give 56,613.34 and
  55,313.34.
- [ ] **11. HR on the split** (DR-01, DR-02, DR-19, B1, B2; H1 to H5, H12, H14): Add staff finds the person by Emirates ID
  or name across both institutions and shows only whether and where they work or when they left; a move is a reason on
  Remove, the login stays and the old roles go unless its admin keeps them; Make active again starts a new employment;
  the profile in two parts, the person corrected by the current employment's HR (and the login's name and email kept in
  step, DR-19); the staff list shows only the people employed here; "Complete the job and salary of" on the HR dashboard
  after a move; My page shows the year's leave and earlier employments' slips. Check, integration: a person employed by
  Raiz Global is not added by Raiz Learning Centre; a re-hire keeps the first employment's slips; an email corrected in HR
  changes the sign-in email and the mails' address; e2e: the drawn steps of H4 and H5.
- [ ] **12. Logins and roles** (decision 10; DR-28, DR-73, B4, B5; H3, H13): invite without a role; a role only for a
  current employment; the super admin outside; last role removable; join a login to a person after the start. Check,
  unit on `staff-rules` and `authorize`; integration: a leaver cannot be given a role again; a super admin with a last day
  still signs in; a login without a role opens only `/my`.
- [ ] **13. HR's edges** (DR-62, DR-35, DR-76, DR-55): a last salary below zero books a "people owe us" item in the
  employer's books (or an HR debt before the books start); a start date inside a closed books month is refused; the one-
  time join clears or re-points a class-teacher name's divisions; the appraisal year is the employing institution's
  academic year. Check, integration for each.
- [ ] **14. Money around the books' start** (gaps 5, 6, 7; DR-13, DR-14, DR-15, DR-65, DR-66, DR-75): as the gaps say; the
  opening list links an early advance to its item (`salary_advance.item_id`) and HR reads what is left from it; the
  runbook's three lines (DR-75) in `docs/runbooks/go-live.md`. Check, integration for each case of the findings' "goes
  wrong", which must now come out right.
- [ ] **15. Accounts' other findings** (DR-33, DR-34, DR-58, DR-64, DR-80): Reverse allowed for posted advances, salaries
  paid and refunds with the item checks, or HR's "paid wrongly" path, whichever keeps the items whole (decided in the
  task, recorded); a month closes only after its last day; joining a login moves its parties; a person is picked by id,
  for salary items the employment; an entry made for the other institution shows on its dashboard as "Entered by the
  other institution" and is refused when that month is closed there. Check, integration for each; unit on
  `lib/books/dashboard`.
- [ ] **16. Accounts v1.2: the Add menu** (decision 11; D1 to D8; A2, A3, A10): the five groups, the verb names, Record an
  expense paid by an account or a person (what the person owes from Give money to a person comes off first, never an
  advance or an opening debt), Get money back from a supplier, income categories in Setup, lists naming what happened.
  Check, unit: each new form's lines and golden balances in `lib/books`; e2e: the Add menu as A2 draws it, 19 forms.
- [ ] **17. Accounts v1.2: VAT** (E1 to E7; A1, A2, A3, A9, A10): the tick both ways; income, expenses and Left including
  VAT with the Without VAT switch on the dashboard and the profit and loss report; VAT owed and to reclaim unchanged; the
  VAT filter on Entries and the report; Pay VAT to the government and Receive a VAT refund with closed months ticked one
  by one, the typed amount, and the VAT difference in the same entry. Check, unit: the figures with and without VAT for
  A1's example; a payment of 4,200 against months owing 4,213.50 settles them with a 13.50 difference (fils, ADR-025);
  e2e: the switch and the VAT form.
- [ ] **18. Small ones** (DR-50, DR-54): a child cannot be its own sibling; the institution's tone from Masters, not its
  name; `IMPORT_YEAR` stays a label, its year looked up per institution (task 1). Check: unit and integration for each.
- [ ] **19. The database's guards** (DR-20, DR-21, DR-36, DR-37, DR-52, DR-53, DR-59, DR-72): composite FKs and the fee
  type trigger (validated on the seed first); deferred constraint triggers for term entries and carry pairs; leave
  without overlap as an exclusion constraint; append-only and TRUNCATE guards on the listed tables; the retention
  trigger checks the row's subject is gone; leftover role values nulled with checks; NO ACTION for the listed cascades,
  HR "who" columns without FK; the guard tests widened (raw `execute`, `sql.raw`, scripts, enabled triggers); the small
  checks of DR-72. Check: each guard has an integration test that a bad write is refused; production's role is read by
  the `db-push` dry run's output, not by hand.
- [ ] **20. The drawings compared and the documents** (agreed-2026-12.md rule 3; DR-61 for this stage): Captures of every
  changed screen held against its drawing at 1024 px and 375 px; `docs/data-model.md`, `docs/architecture.md`,
  `docs/requirements.md`, CLAUDE.md's map and the go-live runbook follow the schema. Check: every line of this stage has
  its test passing and its screen compared; `/code-review high` and a security review on the whole branch, findings fixed.
- [ ] **21. Into `main`**: the pictures to the owner, on their yes the PR of `stage-1` into `main`, `db-push` (dry run,
  read, apply, up to date), the smoke test, the live check on the PC. Check: the three `db-push` run ids in the journal.

## What waits for the owner
- This plan (Q34). Nothing else: the client's open items (the bank's salary file, the sample staff file) are HR tasks 15
  and 16 of M18 and do not touch this stage.

## Effect on the handover date
Stage 1 carries the two largest schema changes (years per institution, the person and the employment) and 22 tasks,
against a handover on 3 January 2027 (ADR-045). Tasks 1 to 9 and 10 to 13 share no schema and can run side by side
(§4) once task 1 has landed; 16 and 17 share Accounts' forms and run one after the other.

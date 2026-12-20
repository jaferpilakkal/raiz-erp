# Stage 1: the two institutions apart, and the changes to the four built portals

The first of the six stages of `docs/audits/data-relations-2026-12.md` §11. It changes Admission, Fee collection, Accounts
and HR, which are live with test data only, before real data goes in. Sixteen small pull requests, one branch
`claude/s1-<name>` each, into `main`, one after the other. **Approved by the owner on 19 December 2026** (Q34: "Approve with
corrections"), the clearing of the test data included; the three corrections are in.

Sources: the fixed list `docs/audits/agreed-2026-12.md` (43 lines, 28 of them in this stage), the audit's §10.4, §10.5 and §11
(46 DR items in this stage), ADR-048 and ADR-049, `docs/remaining-portals.md` §2.3 and §2.5, and the four drawings approved on
19 Dec 2026: Admission v1.1, Fee v0.5, Accounts v1.2 and HR v1.2. Tick a task in the commit that completes it. A task's brackets
name its lines (A1 … E7) and items (DR-…); their full text is in those two audit files and is not repeated here.

**Goal.** Each institution keeps its own years, programs, areas, number series and settings, and changing one never touches
the other. A staff member is one person with one employment at a time, and the history stays. Accounts has the new Add menu
and shows income and expenses with VAT. Every built screen again matches its approved drawing, but for two places that come
later, as agreed: the Next grade box on screen 10 (A4, stage 5), and leave entered on H6 for a teacher whom the other
institution employs (B8, stage 2).

## What the owner will notice, in order

| PR | What changes |
|---|---|
| 1 | Nothing on the screens: the database protects more of its records |
| 2 | Masters: each institution has its own list of years. Nobody switches the current year by hand any more |
| 3 | Masters: billed months and the terms' start are set per year; every fee stays the same to the dirham |
| 4 | Masters shows one institution at a time, with its own programs, grades and areas |
| 5 | Nothing new on the HR screens: the person and the employment are kept apart underneath |
| 6 | A changed letterhead or name makes new letters only at that institution, only for open years |
| 7 | A receipt's number follows the year the money is received |
| 8 | Fee collection: a correction after a payment asks for a reason; a withdrawal shows what is owed or due back |
| 9 | Students: a withdrawn child can come back in the same year |
| 10 | HR: Add staff first looks the person up; the profile is in two parts; a person can move to the other institution |
| 11 | HR can invite a person without a role to a login that opens only My page; a leaver cannot be given a role |
| 12 | Accounts: the Add menu in groups, with the new names, and income categories |
| 13 | Accounts: income, expenses and what is left shown with VAT, each with a switch to Without VAT |
| 14 | Accounts: Pay VAT to the government and Receive a VAT refund, the months ticked |
| 15 | Accounts: the financial year in Setup; salaries and advances from around the start date come out right |
| 16 | Nothing on the screens: the last checks in the database |

## The order, and why
1. **What changes the shape of the data comes first** (PRs 1 to 5): years, months, programs, areas, staff. Everything else
   reads these, the Teachers, Transportation, Parents and Year end portals included, so nothing after them is built twice.
2. **Years before months before programs** (2, 3, 4): months and terms become columns of an institution's own year; fees of
   a program and area hang on that year.
3. **Documents, numbers and fees next** (6 to 9): an open year, the year a receipt belongs to and the months of a child who
   comes back all need PRs 2 and 3.
4. **HR's screens after its tables** (10, 11), and **Accounts last** (12 to 15): picking a person by record (DR-64) and
   linking an advance (DR-65) need the employment of PR 5. VAT's figures (13) come before the entry that settles them (14).
5. **One at a time.** `docs/workflow.md` §4: the schema has one writer. Fifteen of the sixteen carry a migration, so they
   are built, merged and pushed to production in this order, never side by side.

## The test data in production
Production holds fictional data only, and it is wiped before go-live anyway. PRs 2 to 5 give almost every row a new key,
payments included, and a payment refuses any change (ADR-026). So:

- **Asked of the owner with this plan: clear the test data once, after PR 1 and before PR 2**, with the wipe script that go-live
  uses (`scripts/ops/wipe-test-data.ts`, `docs/runbooks/go-live.md` B9). The owner runs it in their own terminal with an
  agent beside them. It deletes the test children, their forms, fees, receipts and files; in Accounts each institution's start
  date, opening balances, every entry, the closed days and months, and the people, suppliers and directors named there; in HR the
  test staff records with their leave and salaries, and the one-time start. Accounts and HR are then set up again. It keeps the
  logins, the fee tables, the divisions, the accounts list, HR's lists and the settings. There is no
  backup of production yet (go-live step B7), so what is cleared is gone.
- **Until PR 5 is live nobody enters anything on the live site**; the agent says when. Then the agent enters a fresh
  fictional set for trying the portals. This is also the first rehearsal of the go-live wipe.
- The migrations of PRs 2 to 5 carry over what stays. Each starts with a check that stops it, with a count and nothing changed,
  when rows are there that it does not carry. No migration ever switches a money guard off.
- Keeping the test payments is not offered: new keys on them would mean switching the money guards off, which ADR-026 rules out.
  If the owner does not want them cleared, PR 1 can still go ahead and PR 2 waits for another answer.
- Between a merge and its `db-push` (minutes) pages that need the new tables fail on the live site. Only test data is there,
  and each push is done right after its merge.

`db-push` stops for a migration that deletes or rewrites rows (`docs/workflow.md` §11 step 5). The rows this stage rewrites
are named under each PR; **the owner's yes to this plan is the yes to those, and to nothing else**.

## Small gaps in the drawings, decided here (told to the owner, who may overrule)
1. **When a billed month "moves"** (A2). A change to a year is refused only when a month that an approved child has ticked, or
   that has a payment, would leave the billed months or change its term. A month nobody has ticked can be added or taken out at any
   time, and that never changes the fees of a child already approved: their tuition stays shared over the months the year had then.
2. **A term's due day** is the first of its first billed month, or the year's first day when that is later.
3. **When both institutions are shown**, the year picker lists years by name; two years of the same name are picked together.
4. **First number** in the Receipts box belongs to the year that contains today; each later year starts at 1 unless a number
   is typed there.
5. **The institution's colour** is kept in Masters but no field is drawn for it, so there is none; a third one starts purple.
6. **An earlier employment from before Raiz** (H3, "only its dates are entered"): the line is added behind the Job switch:
   institution, first day, last day.
7. **A login that belongs to no staff record**: the list that joined them at HR's start stays in HR Setup for the super admin
   whenever there is one.
8. **A refund request open when a child is withdrawn** is marked "Withdrawn on …" with what is due back now. It is not declined
   by itself.
9. **Money Raiz posted from the wrong account or day** (an advance paid out, salaries paid, a refund): the drawing has no
   Reverse for these, so there is none. The note names what really puts it right: an arrear in HR for a wrong salary, an
   adjustment entry by the super admin for a wrong account or day.
10. **"Entered by the other institution"** leaves the dashboard when the accountant or an admin there opens it with Look. Who and
    when is kept.
11. **Salaries to pay typed at Setup** for a month HR never had are paid with Pay a bill, where they stand under their name.
12. **The financial year** starts on the first of a month; Setup asks for the month.
13. **The Next grade box** (Admission screen 10) is left out until stage 5 builds it (A4).

## Decided here (technical, recorded)
1. **A year** (`academic_year`): `institution_id`, unique (institution, label) and (id, institution); `term_months` (the
   billed months of each term, from PR 3; ADR-050 says why one column instead of the three first named here); `open_on_form`; `receipt_start` and `credit_note_start` (from PR 7). `is_current` goes.
   An exclusion constraint on the dates (`btree_gist`) keeps one institution's years from overlapping. The year of a day, and
   the year a page opens on (audit §10.4 items 10 and 15), are one pure function in `lib/years.ts`.
2. **A month is its place in the year**: bit 0 is the calendar month of the first day. The month fields become `integer`, which
   holds 31 months, so no length of a real year is refused (A2: any first and last day); only a typing slip like 2072 for 2027 is,
   with the year named. Today's ten bits
   become April to June = bits 0 to 2 and September to March = bits 5 to 11, so all ten = 4071. `month_amounts` gets one slot
   per calendar month. A fee type that charges every billed month holds "every month", so it follows its year. The term shares stay
   30 / 40 / 30, and a fee plan keeps the year's months as they were at approval (`fee_plan.months_from`, `term_months`), so a month added
   later changes no approved child's tuition. When the first day moves to another month, the same save shifts the year's masks.
3. **The fee engine stays pure**: it takes the year's pattern (first day, billed months, terms' start) as an argument. No date
   is left in `lib/fees/terms.ts`. Every golden figure must come out unchanged.
4. **Programs and areas** get `institution_id`; `grade` carries it too, tied to its program, so fees, divisions, plans and
   enrolments can be tied to it by key. `institution_program` goes.
5. **Staff**: `staff_member` stays as the person, with its ids, so `division.class_teacher_id` and the books' people keep
   pointing at it. A new `staff_employment` (person, institution, joined, last day, reason, job, department, contract, ministry
   number) takes the rest, and HR's tables hang on it. The first employment takes its person's id, so no HR row is re-pointed;
   the test helper always makes people with two employments, so the two ids can never pass for each other unnoticed.
6. **One employment at a time** is an exclusion constraint on (person, dates), not a rule in the code. An employment's
   institution never changes (trigger).
7. **Staff files**: Emirates ID, passport and spouse's Emirates ID belong to the person, visa and work permit to the employment.
   The Emirates ID number is unique. Files already stored stay where they are.
8. **Issued numbers** (DR-24): `issued_number` (institution, kind, number) with that as its key, insert-only, written by a trigger
   when a payment or a refund takes a number. Two documents can then never share one, whichever table they sit in.
9. **VAT settlement** (remaining-portals §2.5 point 9): kinds `vat_paid` and `vat_refunded`, an account with the key
   `vat_difference`, and `vat_settled_month` (institution, month, entry, reversed by), one live row per month.
10. **Figures with VAT** are worked out on reading (remaining-portals §2.5 point 7). No posted line changes.
11. **A separate database login for the app without the right to change tables** (DR-37 says "consider"): not now. It needs a new
    secret in three places, and the guards are there to stop mistakes, not an attacker. Kept in `docs/deferred-items.md`.
12. **The old kind `person_paid`** stays readable in Entries; the form that wrote it goes (point 4).
13. An ADR is written with the PR that builds it: years and months as data (PR 3), person and employment tables (PR 5).
14. **Closing a day or a month** (DR-36): the database keeps the order and the dates. The notes in To check, the matched bank, the
    ticked payments and HR's finalized salaries stay the app's checks, made while the books are held for the close.

## Every pull request also
Not tasks of their own, but none is merged without them (`docs/standards.md` §5):
- `pnpm typecheck`, `lint`, `test`, `test:int` and the browser tests pass; `pnpm db:reset` is clean; every fee, payroll and
  books golden test is green and unchanged.
- Each new table is in RLS with no policy, in the audit, in `lib/__tests__/guards.test.ts`'s owner lists and in the wipe script with
  its test; `supabase/seed.sql` follows the schema.
- Each changed screen is photographed (`docs/design-system.md` → Checking a screen) and **compared with its drawing, line by
  line for the lines the PR names**. The comparison goes in the PR.
- `docs/data-model.md`; where a rule changed, `docs/requirements.md`, the runbooks that describe it and a dated note on its ADR;
  CLAUDE.md's map, status and journal.
- After the merge: `db-push` (dry run, apply, dry run), then the live check with pictures.

## The pull requests

### PR 1 · The database protects its records (`claude/s1-guards`)
Migration `s1_guards`. **Test data:** leftover roles go: in `user_profile.role` every value but `super_admin` is emptied (that one is what
makes a super admin and stays), and a `staff_access` row that says `super_admin`, which gives nothing, is deleted. No other row changes.

- [x] **1.1 No table of records can be emptied at once** (DR-37). A TRUNCATE guard on `change_log`, `unlock_event`, `email_send`,
  `document`, `salary_advance`, `salary_adjustment`, `staff_salary`, `staff_salary_allowance`, `appraisal`, `book_account`,
  `staff_member` and `hr_list_item`. Files: the migration. Test: `tests/int/audit.test.ts`, each of the twelve refuses.
- [x] **1.2 The yearly purge deletes only what it may** (DR-37). The exception in the triggers looks at the row: its form must be gone.
  Files: `lib/workflows/retention.ts`, the migration. Test: `tests/int/retention.test.ts`, the purge still works; an approved
  student's log rows are refused under the same exception.
- [x] **1.3 Leftover roles** (DR-52). Emptied as above; a CHECK on each column: `user_profile.role` is `super_admin` or empty,
  `staff_access.role` never `super_admin`. Files: `lib/db/schema/access.ts`. Test: `tests/int/staff-roles.test.ts`, both wrong
  values refused; a super admin still signs in after the migration, with every right as before.
- [x] **1.4 Nothing is deleted along with something else** (DR-53). No cascade from a student to guardians or from an institution to
  its accounts, lists, settings and holidays; a DELETE guard on `book_account`; HR's "who" columns without a foreign key. Files:
  `lib/db/schema/admission.ts`, `lib/db/schema/books.ts`, `lib/db/schema/hr.ts`, `scripts/ops/wipe-test-data.ts`. Test:
  `tests/int/hr-schema.test.ts`, `tests/int/books-schema.test.ts`, `tests/int/wipe-test-data.test.ts`.
- [x] **1.5 Housekeeping** (DR-72). `audit_row` falls back to the key columns; one main institution; CHECKs tie
  `document.kind` and `email_send.kind` to their columns; opening the bell is not audited. Files: `lib/db/schema/masters.ts`,
  `lib/db/schema/documents.ts`, `lib/db/schema/email.ts`, `lib/db/schema/hr.ts`. Test: `tests/int/audit.test.ts`,
  `tests/int/masters.test.ts`.
- [x] **1.6 The tests that were missing** (DR-59). Grants; TRUNCATE guards; triggers enabled, not only present; an actor on raw
  `execute`, in `lib/db` and in scripts; `sql.raw`; `COLLECTION_MAY` allows only money documents. Files:
  `lib/__tests__/guards.test.ts`, `tests/int/audit.test.ts`. Test: both, and each new check is seen to fail once on a planted mistake.

### PR 2 · Years per institution (`claude/s1-years`)
Migration `s1_years`. **Test data:** cleared before it (above). The shared 2027–2028 becomes one year for each institution; its fee
types, tuition and transport prices move to their own institution's; 2026–2027 is added for both where missing, dates only.

- [x] **2.1 The table and its keys** (A2; DR-79). Years carry their institution; tuition, transport, fee types, divisions, enrolments,
  applications, fee plans and number counters are tied to (year, institution); one child's enrolments never overlap in dates,
  whichever institution they are at. Files: `lib/db/schema/masters.ts`, `lib/db/schema/admission.ts`, `lib/db/schema/collection.ts`,
  `supabase/seed.sql`. Test: `tests/int/masters.test.ts`, each of the eight tables refuses the other institution's year;
  overlapping years and overlapping enrolments refused.
- [x] **2.2 The current year is worked out** (A8; DR-08). `lib/years.ts` (new) and `lib/db/years.ts` (new): the year that contains the day;
  a page opens on the next one while this one has no children; in a gap the next, after the last the last. Test:
  `lib/__tests__/years.test.ts` (new), each case, and two institutions with different dates.
- [x] **2.3 Every list and the dashboard use it** (A8; DR-08). Files: `lib/db/dashboard.ts`, `lib/db/students.ts`, `lib/db/divisions.ts`,
  `lib/db/collection.ts`, `lib/actions/divisions.ts`, `app/(staff)/students/page.tsx`, `app/(staff)/fee-collection/page.tsx`,
  `app/(staff)/masters/fees/page.tsx`, `app/api/students/export/route.ts`, `app/api/fee-collection/export/route.ts`. Test:
  `tests/int/dashboard.test.ts`, in January 2028 with 2028–2029 open, Pending now still counts 2027–2028; a person with roles at both
  institutions, whose current years differ, sees each institution's own year on the dashboard and in every list;
  `tests/e2e/filters.spec.ts`.
- [x] **2.4 Submissions shows waiting forms of every year** (A8; DR-08), and its tabs count what they list; the dashboard's counts keep
  to the current year. Files: `lib/db/applications.ts`, `app/(staff)/submissions/page.tsx`. Test: `tests/int/review.test.ts`, forms of
  two years in one list and in its tabs' counts, and not in the dashboard's.
- [x] **2.5 The parent form offers the years ticked open** (A8; DR-08). With two open it asks School year; with none it says the form is
  closed. Files: `app/(public)/apply/page.tsx`, `components/AdmissionForm.tsx`, `lib/validators/application.ts`,
  `lib/workflows/applications.ts`. Test: `tests/int/applications.test.ts`, a closed year refused on the server;
  `tests/e2e/admission.spec.ts`.
- [x] **2.6 Masters: an institution's years** (A2, A8; DR-79). First and last day, the parent form tick, Current worked out. Copy fees
  writes into the other institution's own year of the same name, and is refused when it has none. Files:
  `app/(staff)/masters/(setup)/years/page.tsx`, `lib/workflows/masters.ts`, `lib/validators/masters.ts`. Test:
  `tests/int/masters.test.ts`, saving one institution's year leaves the other's as it was; a year of 18 months saves, one over 31
  months is refused; fees copied land in the target's own year; `tests/e2e/masters.spec.ts`.
- [x] **2.7 The go-live import finds its institution's year** (DR-79, DR-54). Each row takes the year of its own student's
  institution, by the name given to the script, not one fixed in the code. Files: `lib/workflows/collection/import.ts`, `scripts/ops/import-payments.ts`. Test:
  `tests/int/import-payments.test.ts`, one file with children of both institutions.

### PR 3 · Terms and billed months are the year's own (`claude/s1-months`)
Migration `s1_months`. **Test data:** the fee types' month ticks are rewritten in the new places (the same months); both
institutions' years get today's pattern: April to June and September to March, terms from April, September and January.

- [x] **3.1 The fee engine takes the year's pattern** (A2; DR-22). Files: `lib/fees/terms.ts`, `lib/fees/index.ts`, `lib/fees/types.ts`.
  Test: `lib/fees/__tests__/fees.test.ts` and `lib/fees/__tests__/terms.test.ts`, every golden figure unchanged, plus a
  September to June year and a year of eleven billed months.
- [x] **3.2 Columns and ticks** (A2; DR-22). Decision 2. Files: `lib/db/schema/masters.ts`, `lib/db/schema/admission.ts`,
  `lib/applications/fee-plan.ts`, `lib/db/fee-structure.ts`, `lib/db/fee-plan.ts`. Test: `tests/int/m11-schema.test.ts`,
  `lib/applications/__tests__/fee-plan.test.ts`, `tests/int/fee-lines.test.ts`, July added to a year leaves an approved
  child's Term 2 as it was.
- [x] **3.3 One source for every date** (A2; DR-22, DR-54). Due dates, what is due now, the statement, the reminders, a joiner's and a
  leaver's months, the receipt and its number: all from the year. Files: `lib/db/collection.ts`, `lib/db/statement.ts`,
  `lib/db/numbers.ts`, `lib/workflows/collection/numbers.ts`, `lib/workflows/collection/export.ts`, `app/(staff)/masters/(setup)/page.tsx`,
  `lib/documents/receipt.ts`, `lib/workflows/email.ts`, `lib/workflows/students.ts`, `lib/workflows/fees.ts`,
  `lib/workflows/collection/fees.ts`. Test: `tests/int/collection.test.ts`, `tests/int/withdrawal.test.ts`,
  `tests/int/statement.test.ts`, `tests/int/join-approval.test.ts` with today's year, and
  `tests/int/september-year.test.ts` (new) for the same in a September to June one.
- [x] **3.4 The months on the screens** (A2; DR-22): the ticks, the month columns of a student's fees, the Month picker of the fee list, the
  words for how a fee is charged. Files: `app/(staff)/fee-collection/[enrolmentId]/page.tsx`, `app/(staff)/fee-collection/page.tsx`,
  `app/(staff)/applications/[id]/fees/page.tsx`, `lib/validators/collection.ts`, `lib/validators/fees.ts`,
  `components/StudentFind.tsx`, `components/FeeLineFields.tsx`,
  `components/FeeLinesForm.tsx`, `components/FeeTiming.tsx`, `app/(staff)/masters/fees/page.tsx` ("× 10 billed months").
  Test: `tests/e2e/fees.spec.ts`, `tests/e2e/fee-changes.spec.ts`.
- [x] **3.5 Masters: billed months and terms' start** (A2; DR-22). Gap 1's refusal names the month and how many children have it.
  Files: `app/(staff)/masters/(setup)/years/page.tsx`, `lib/workflows/masters.ts`, `lib/validators/masters.ts`. Test:
  `tests/int/masters.test.ts`, after an approval a ticked month cannot leave or change its term; an unticked one can be added; the
  last day still changes.

### PR 4 · Programs, grades and areas per institution (`claude/s1-programs`)
Migration `s1_programs_areas`. **Test data:** each program and area gets its institution; one that both use today is copied for the
second, and that institution's prices and fees move to the copy; `institution_program` is dropped.

- [x] **4.1 Programs and grades** (A1; DR-78). Files: `lib/db/schema/masters.ts`, `lib/db/schema/admission.ts`,
  `lib/workflows/masters.ts`, `lib/workflows/review.ts`, `lib/workflows/divisions.ts`, `lib/db/review.ts`, `lib/db/divisions.ts`.
  Test: `tests/int/masters.test.ts`, the same program name at both; renaming one leaves the other.
- [x] **4.2 Transport areas** (A3; DR-78). Files: `lib/db/schema/masters.ts`, `lib/workflows/masters.ts`. Test:
  `tests/int/transport-areas.test.ts`, an area added at one is not at the other; a child cannot hold the other's area.
- [x] **4.3 Screen 10 shows one institution at a time** (A1, A3; DR-78, DR-54). Its programs and grades, years, areas and number formats;
  its colour comes from Masters, not from its name; the apply page names the institutions from the list (the logo keeps the name
  it shows). Files:
  `app/(staff)/masters/(setup)/page.tsx`, `app/(staff)/masters/(setup)/program-catalogue.tsx`,
  `app/(staff)/masters/(setup)/programs/page.tsx`, `app/(staff)/masters/(setup)/grades/page.tsx`, `lib/institutions.ts`,
  `components/ui/institution-name.tsx`, `app/(public)/apply/page.tsx`, `app/layout.tsx`. Test: `tests/e2e/masters.spec.ts`,
  `lib/__tests__/institutions.test.ts`.
- [x] **4.4 The parent form and manual entry offer the chosen institution's own** (A1, A3; DR-78). Files: `lib/db/admission-options.ts`,
  `components/AdmissionForm.tsx`, `lib/workflows/applications.ts`. Test: `tests/int/applications.test.ts`, the other
  institution's area refused on the server; `tests/e2e/admission.spec.ts`.
- [x] **4.5 Copy fees makes separate copies** (A1, A3; DR-78). It matches programs, grades and areas by name and says what it could not
  match. Files: `lib/workflows/masters.ts`, `components/CopyFees.tsx`. Test: `tests/int/masters.test.ts`.
- [x] **4.6 Fee and class links tied in the database** (DR-20). A plan line's fee type to the plan's institution and year; a plan's grade to its
  enrolment's; an application's plan; an enrolment's application; a fee amount's grade; a mail's institution. The teacher of a
  class stays a plain link. Files: `lib/db/schema/admission.ts`, `lib/db/schema/email.ts`, `lib/workflows/correct.ts`. Test:
  `tests/int/m11-schema.test.ts`, each wrong pairing refused; `tests/int/correct.test.ts`.
  As built: a mail's institution already had its key (M18), so `lib/db/schema/email.ts` did not change.

### PR 5 · The person and the employment apart (`claude/s1-staff`)
Migration `s1_staff`. **Test data:** class teachers' bare names and any staff record entered since become a person with one employment at
the same institution, with the same ids. The migration stops with a count if two records hold the same Emirates ID.

- [x] **5.1 The two tables** (B1; DR-01). Decision 5. Files: `lib/db/schema/hr.ts`, `lib/db/schema/masters.ts`, `supabase/seed.sql`. Test:
  `tests/int/hr-schema.test.ts`, salary, leave, advance, appraisal, warning and slip refuse a person in place of an employment.
- [x] **5.2 One employer at a time, one person per Emirates ID** (B2; DR-02). Files: `lib/db/schema/hr.ts`. Test:
  `tests/int/hr-schema.test.ts`, overlapping employments refused at one institution and across both; a second person with the
  number refused; the same IBAN twice allowed.
- [x] **5.3 What belongs to the person and what to the employment** (B1; DR-82). Files: `lib/workflows/hr/staff.ts`,
  `lib/workflows/hr/expiry.ts`, `lib/db/hr/staff.ts`, `app/api/staff-files/[id]/[kind]/route.ts`. Test:
  `tests/int/hr-staff.test.ts`, the employing HR gets the expiry mails; a visa of an earlier employment is not shown.
- [x] **5.4 HR's keys into the books and its own rows** (DR-21). Salary lines, runs, advances, their parts and paid rows tied to the
  employment and its institution; an employment never changes institution. Files: `lib/db/schema/hr.ts`,
  `lib/db/schema/books.ts`. Test: `tests/int/hr-schema.test.ts`, paying from the other institution's account refused.
- [x] **5.5 HR works on the employment, its screens as they were** (B1; DR-01). Files: `lib/db/hr/staff.ts`, `lib/db/hr/leave.ts`,
  `lib/db/hr/salaries.ts`, `lib/db/hr/appraisals.ts`, `lib/db/hr/needs.ts`, `lib/db/hr/scope.ts`, `lib/workflows/hr/leave.ts`,
  `lib/workflows/hr/salary.ts`, `lib/workflows/hr/finalize.ts`, `lib/workflows/hr/appraisals.ts`, `lib/workflows/hr/warnings.ts`,
  `lib/workflows/hr/leaving.ts`, `lib/auth/profile.ts`, `lib/db/bell.ts`, `lib/db/email.ts`. Test: every `tests/int/hr-*.test.ts` and
  `tests/e2e/hr.spec.ts`, with people who have two employments (`tests/int/staff.ts`).
- [x] **5.6 The first join leaves nothing behind** (DR-76, DR-58). A class-teacher name joined to a record takes its classes, its place in the
  books and its opening debt along; "none" clears it from its classes; the two halves of an entry between the institutions are
  tied by key. Files: `lib/workflows/hr/start.ts`, `lib/workflows/books/party.ts`, `lib/db/schema/books.ts`. Test:
  `tests/int/hr-login.test.ts`, `tests/int/books-people.test.ts`.

### PR 6 · Documents and admission numbers of one institution (`claude/s1-documents`)
Migration `s1_admission_format`. **Test data:** where both institutions hold the same format, Raiz Global's becomes `RZG-{YYYY}-{NNN}`, as
drawn. Numbers already given stay.

- [x] **6.1 New versions only here, only of open years** (A7; DR-32). Files: `lib/documents/refresh.ts`, `lib/workflows/students.ts`,
  `lib/workflows/approve.ts`, `lib/workflows/masters.ts`. Test: `tests/int/documents.test.ts`, a new letterhead and a changed
  student name leave the other institution's letter and a closed year's letter at their version.
- [x] **6.2 An identical admission number format is refused** (A5; DR-81). Files: `lib/workflows/masters.ts`, `lib/db/review.ts`,
  `lib/db/schema/masters.ts`. Test: `tests/int/masters.test.ts`, refused with the other's name; each counts its own series.

### PR 7 · Receipt and credit-note numbers (`claude/s1-numbers`)
Migration `s1_numbers`. **Test data:** numbers already issued are listed in the new table and stay; the first number moves from
the institution to its current year.

- [x] **7.1 The series of the year the money is received** (A6; DR-46). Term and year from the institution's year that contains the day;
  credit notes and refund letters by the day they are issued; between two years, the next. Files:
  `lib/workflows/collection/numbers.ts`, `lib/workflows/collection/collect.ts`, `lib/workflows/collection/money.ts`,
  `lib/db/numbers.ts`, `components/NumberSetting.tsx`. Test: `tests/int/numbers.test.ts`, 28 March 2027 gives `RLC-T3-2026-…` for a
  child of 2027–2028; a 2027–2028 debt paid in May 2028 gives `RLC-T1-2028-…`; two collectors at once get two numbers.
- [x] **7.2 A receipt number is unique in its own institution** (A6; DR-23). The import and the trigger stop refusing the other's numbers; the
  check against the other institution's formats goes (one institution's own two still differ), and so does the runbook's step that puts letters before a sheet's numbers: they are
  imported as they are. Files: `lib/db/schema/collection.ts`, `lib/workflows/collection/import.ts`, `lib/workflows/masters.ts`,
  `docs/runbooks/go-live.md`, `docs/decisions.md` (a note on ADR-027). Test: `tests/int/import-payments.test.ts`, both sheets with receipt 1001;
  `tests/int/payments-schema.test.ts`.
- [x] **7.3 No two documents with one number** (DR-24). Decision 8. Files: `lib/db/schema/collection.ts`. Test:
  `tests/int/refund-schema.test.ts`, a refund with a cancelled receipt's credit-note number refused.
- [x] **7.4 A first number per year** (A6; DR-51). Files: `lib/db/schema/masters.ts`, `lib/db/numbers.ts`,
  `app/(staff)/masters/(setup)/page.tsx`, `docs/runbooks/go-live.md` (2026–2027's first number is set above the sheet's). Test:
  `tests/int/numbers.test.ts`, the next year starts at 1.

### PR 8 · Fee collection's loose ends (`claude/s1-fees`)
Migration `s1_refund_request`. **Test data:** each refund request gets its enrolment's year; nothing else changes.

- [x] **8.1 A refund request is decided once** (DR-25). Files: `lib/db/schema/collection.ts`, `lib/workflows/collection/money.ts`. Test:
  `tests/int/refund-schema.test.ts`, back to pending refused; another institution refused; two approvals at once give one refund.
- [x] **8.2 A correction after a payment needs a reason** (DR-26), and writes the fee note as F2 does. Files: `lib/workflows/correct.ts`,
  `components/CorrectSection.tsx`, `lib/validators/review.ts`. Test: `tests/int/correct.test.ts`; `tests/e2e/correct.spec.ts`.
- [x] **8.3 A withdrawal shows its balance** (DR-69), and marks an open refund request (gap 8). Files: `lib/workflows/students.ts`,
  `lib/db/refund-requests.ts`, `app/(staff)/students/page.tsx`. Test: `tests/int/withdrawal.test.ts`.
- [x] **8.4 A finished year's fees stay** (DR-60). F2's fee lines and discounts refuse a Completed enrolment; money on an old debt still
  goes through. Files: `lib/workflows/collection/fees.ts`. Test: `tests/int/fee-lines.test.ts`.
- [x] **8.5 A child is not its own sibling** (DR-50). Files: `lib/workflows/review.ts`. Test: `tests/int/review.test.ts`.

### PR 9 · Back in the same year (`claude/s1-return`)
Migration `s1_return` (one more reason for a letter's new version, and the months a withdrawal took off each fee line). **Test data:** nothing changes.

- [x] **9.1 Withdrawn → Approved** (C3; DR-30). The same enrolment, number and fee plan; the months the withdrawal unticked are ticked again
  from the month of return; refunds made stay; the person is Active; the letter gets a new version. Files:
  `lib/workflows/transitions.ts`, `lib/workflows/students.ts`, `lib/documents/refresh.ts`. Test:
  `lib/workflows/__tests__/transitions.test.ts`; `tests/int/withdrawal.test.ts`, out in October, back in January: 3 months
  owed again, and money held = receipts − refunds.
- [x] **9.2 On the screens** (C3; DR-30). Screen 12's Change status asks the day of return; the child waits for a division again; the form's
  "this child has a number" message points there. Files: `app/(staff)/students/page.tsx`, `lib/validators/students.ts`,
  `lib/workflows/review.ts`. Test: `tests/int/student-actions.test.ts`, `tests/e2e/students.spec.ts`.

### PR 10 · HR v1.2: find, move, come back (`claude/s1-hr-screens`)
Migration `s1_moves` (the fourth reason for leaving, whether the roles stay after a move, and an employment without its job yet).
**Test data:** nothing changes.

- [x] **10.1 Find the person first** (B1, B2; DR-02). H4: by Emirates ID or name, in both institutions; employed there now, left there, left
  here, or not found. It shows only whether, where and until when. Files: `app/(staff)/hr/staff/new/page.tsx`,
  `lib/db/hr/staff.ts`, `lib/workflows/hr/staff.ts`, `components/hr/StaffFields.tsx`. Test: `tests/int/hr-staff.test.ts`,
  each outcome; employed by the other refused on the server; `tests/e2e/hr.spec.ts`.
- [x] **10.2 The profile in two parts** (B1; DR-01, DR-82). H3: the person, the employment here, Earlier employments (gap 6). Its own HR and the super
  admin open an earlier one; the other HR sees the line. Only the HR of the current employment (after the last one ended, its HR) and the
  super admin change the person's part. Files: `app/(staff)/hr/staff/[id]/page.tsx`, `lib/db/hr/staff.ts`,
  `lib/db/hr/scope.ts`. Test: `tests/int/hr-staff.test.ts`, the other HR cannot read that salary, by page or by file;
  after a move the old institution's HR cannot change the person, refused on the server.
- [x] **10.3 Moving, taking back, coming back** (B2; DR-01). H5: "Moves to the other institution" starts the employment there from the next
  day, keeps the login and takes this institution's roles off, and with Teacher the class place here, unless its admin keeps them; what
  they have at the other stays. A login left with no role opens only My page from here on (11.1 adds the invitation). Take back until
  the last day; Make active again is a new employment, refused while employed by the other. Files:
  `lib/workflows/hr/leaving.ts`, `lib/auth/profile.ts`, `lib/validators/hr.ts`,
  `app/(staff)/hr/staff/[id]/page.tsx`. Test: `tests/int/hr-last-salary.test.ts`, a move in mid-month pays each side its
  days; `tests/int/hr-login.test.ts`, someone moved without a role signs in to My page and nowhere else, and keeps a class at the
  other institution.
- [x] **10.4 What waits after a move** (B2; DR-01). H1 and the bell: "Complete the job and salary of …" at the new institution. Files:
  `lib/hr/needs.ts`, `lib/db/hr/needs.ts`, `lib/db/hr/dashboard.ts`, `lib/db/bell.ts`. Test:
  `lib/hr/__tests__/needs.test.ts`, `tests/int/hr-dashboard.test.ts`.
- [x] **10.5 My page** (B1, B2; DR-01). H12: the year's leave, and the earlier employments' slips under their institution (the slips came
  with PR 5; left: one with no slips says so). Files: `app/(staff)/my/page.tsx`, `app/api/salary-slips/[id]/route.ts`. Test: `tests/int/hr-my.test.ts`.
- [x] **10.6 A start date inside a closed month is refused** (DR-35). Files: `lib/workflows/hr/staff.ts`, `lib/db/hr/salaries.ts`. Test:
  `tests/int/hr-salaries.test.ts`.
- [x] **10.7 The appraisal, leave and holiday year** (DR-55) is the employer's academic year, from its dates. Files:
  `lib/hr/days.ts`, `lib/workflows/hr/appraisals.ts`, `lib/db/hr/leave.ts`, `lib/db/hr/appraisals.ts`, `lib/validators/hr.ts`,
  `app/(staff)/hr/leave/page.tsx`, `app/(staff)/hr/setup/page.tsx`, `app/(staff)/hr/staff/[id]/page.tsx`. Test:
  `lib/hr/__tests__/days.test.ts`, `tests/int/hr-appraisals.test.ts`.
- [x] **10.8 A last salary below zero is booked** (DR-62), as money the person owes, in the employer's books; before the books start it stays
  listed in HR. Files: `lib/workflows/hr/finalize.ts`, `lib/workflows/books/people.ts`,
  `app/(staff)/hr/staff/[id]/last-salary/page.tsx`. Test: `tests/int/hr-last-salary.test.ts`, `tests/int/books-people.test.ts`.

### PR 11 · Logins and roles (`claude/s1-logins`)
Migration `s1_logins` (the two triggers of `m18_start`). **Test data:** logins stay. One that belongs to no staff record keeps
working until HR has started, as today; after that it waits in HR Setup (gap 7).

- [x] **11.1 A login without a role** (B4; DR-28). HR invites from the profile; it opens only My page; a person's last role may be taken off.
  Files: `lib/workflows/hr/login.ts`, `lib/workflows/inviteStaff.ts`, `lib/auth/profile.ts`, `lib/workflows/staff-rules.ts`,
  `lib/actions/hr.ts`. Test: `tests/int/hr-login.test.ts`, every other page and action refuses; `tests/e2e/login.spec.ts`.
- [x] **11.2 A role needs a current employment, at either institution** (B5; DR-28). In the form, the workflow and the trigger; the daily run also
  ends what is left of somebody already inactive. Files: `lib/workflows/masters.ts`, `lib/workflows/hr/leaving.ts`. Test:
  `tests/int/staff-roles.test.ts`, a leaver and a bare name refused; employed by one and teaching at the other allowed.
- [x] **11.3 Link a login to its record after HR's start** (B4; DR-28). Files: `lib/workflows/hr/start.ts`, `lib/db/hr/start.ts`,
  `app/(staff)/hr/setup/page.tsx`. Test: `tests/int/hr-login.test.ts`.
- [x] **11.4 A super admin is never locked out by a last day** (B5; DR-73). Files: `lib/auth/profile.ts`. Test: `tests/int/hr-login.test.ts`.
- [x] **11.5 One name and one email** (B4; DR-19). Saving the person changes the login's name and sign-in email in the same save, or saves
  nothing; role mails stop on the day after the last day. Files: `lib/workflows/hr/staff.ts`, `lib/workflows/hr/start.ts`,
  `lib/db/email.ts`, `lib/workflows/email.ts`. Test: `tests/int/hr-staff.test.ts`, `tests/int/email.test.ts`.
- [x] **11.6 The staff list** (B1, B4; DR-28). H2: only people employed here, whoever has a role here; its Login role column: the
  role, "My page only", "No login". Files:
  `app/(staff)/hr/staff/page.tsx`, `lib/db/hr/staff.ts`. Test: `tests/e2e/hr.spec.ts`.

### PR 12 · The Add menu (`claude/s1-add-menu`)
Migration `s1_add_menu` (the kind "money back from a supplier", a category's name unique within its type, who checked an entry).
**Test data:** nothing changes; old entries keep their kind and show the new name.

- [x] **12.1 Five groups, names that start with a verb** (D1, D4, D5). Income, Expenses, Other transactions, VAT, Accounting
  adjustments; the VAT group's two forms come with PR 14, and until then the group is not shown. Each form itself says whether money
  comes in or goes out, no longer its group. Files: `lib/books/forms.ts`,
  `app/(staff)/accounts/add/page.tsx`, `components/books/EntryForm.tsx`, `components/books/AdjustmentForm.tsx`. Test:
  `lib/books/__tests__/forms.test.ts`, the names and groups exactly as A2; `tests/e2e/accounts.spec.ts`.
- [x] **12.2 Income and its categories** (D2, D7). The three forms; Setup's list: Fees and Others never off, new ones added and renamed. Files:
  `lib/books/forms.ts`, `lib/workflows/books/setup.ts`, `lib/db/books/add.ts`, `app/(staff)/accounts/setup/page.tsx`,
  `lib/db/schema/books.ts`. Test: `tests/int/books-setup.test.ts`, `tests/int/books-add.test.ts`.
- [x] **12.3 Expenses** (D3, D6). Record an expense asks who paid; a person is then owed it, less what they hold from Give money, never less an
  advance or an opening debt. Get money back from a supplier, into an account or off an open bill, never more than is left. Files:
  `lib/books/forms.ts`, `lib/books/rules.ts`, `lib/workflows/books/entries.ts`, `lib/workflows/books/reverse.ts`. Test:
  `lib/books/__tests__/rules.test.ts`, `tests/int/books-add.test.ts`, the drawing's figures.
- [x] **12.4 Lists say what happened** (D8). An entry with nothing typed is stored under that name too, never as "Pay a bill". Files:
  `lib/books/kinds.ts`, `lib/books/forms.ts`, `app/(staff)/accounts/entries/page.tsx`,
  `lib/workflows/books/export.ts`. Test: `lib/books/__tests__/kinds.test.ts`, every kind has the name of remaining-portals §2.5 point 2.
- [x] **12.5 A person is picked, not typed** (DR-64). Staff by record, and for salary items the employment; typed names only for outsiders.
  Files: `lib/workflows/books/party.ts`, `lib/workflows/books/entries.ts`, `lib/workflows/books/setup.ts`,
  `lib/db/books/people.ts`, `components/books/EntryForm.tsx`, `components/books/OpeningFields.tsx`. Test:
  `tests/int/books-people.test.ts`, two staff with one name, and a supplier with a staff member's name.
- [x] **12.6 Entered by the other institution** (D4; DR-80). On the other's dashboard until looked at (gap 10); refused when its month is closed.
  Files: `lib/workflows/books/entries.ts`, `lib/db/books/dashboard.ts`, `lib/books/dashboard.ts`,
  `app/(staff)/accounts/page.tsx`. Test: `tests/int/books-entries.test.ts`, `lib/books/__tests__/dashboard.test.ts`.
- [x] **12.7 Where a posted entry is really put right** (DR-33). Gap 9's notes. Files: `lib/books/kinds.ts`. Test:
  `lib/books/__tests__/kinds.test.ts`, each kind names a way that exists.

### PR 13 · Income and expenses with VAT (`claude/s1-vat-figures`)
No migration. **Test data:** nothing changes; the figures are read differently.

- [x] **13.1 The VAT tick works both ways** (E1). Before VAT or the total with VAT; the server checks the same sum. Files:
  `components/books/EntryForm.tsx`, `lib/books/rules.ts`, `lib/validators/books.ts`. Test: `lib/books/__tests__/rules.test.ts`,
  1,050.00 ↔ 1,000.00 + 50.00 and totals that do not divide; `tests/e2e/accounts.spec.ts`.
- [x] **13.2 Figures including VAT, with the switches** (E2, E3). Dashboard: Income, Expenses and Left each on its own; the profit and loss has
  one switch and its VAT rows. The trial balance, the balance sheet and the year-end profit stay without VAT, and VAT owed and to
  reclaim as they are. Files: `lib/books/reports.ts`, `lib/books/dashboard.ts`, `lib/db/books/reports.ts`,
  `lib/db/books/dashboard.ts`, `app/(staff)/accounts/page.tsx`, `app/(staff)/accounts/reports/page.tsx`. Test:
  `lib/books/__tests__/reports.test.ts`, the drawing's A1 and A9 figures both ways; `tests/int/books-reports.test.ts`.
- [x] **13.3 VAT on the expense: All, With VAT, No VAT** (E4). On Entries and the profit and loss, and in their files. Files:
  `lib/db/books/entries.ts`, `lib/db/books/reports.ts`, `app/(staff)/accounts/entries/page.tsx`,
  `app/api/books/[list]/export/route.ts`. Test: `tests/int/books-entries.test.ts`, `tests/int/books-reports.test.ts`.

### PR 14 · Paying VAT and getting it back (`claude/s1-vat-settlement`)
Migration `s1_vat_settlement` (decision 9). **Test data:** each institution's accounts get the category VAT difference.

- [x] **14.1 The two forms** (D5, E5, E6). Closed months not settled yet, ticked one by one; the amount typed as on the return; the ticked
  months settle whole. Files: `lib/books/forms.ts`, `lib/books/rules.ts`, `lib/workflows/books/entries.ts`,
  `lib/db/books/add.ts`, `lib/validators/books.ts`, `lib/db/schema/books.ts`. Test: `tests/int/books-add.test.ts`, one month, a quarter and four
  months; an open month and a settled one refused.
- [x] **14.2 The gap settles itself** (E7). One entry, with VAT difference as an expense or an income. Files: `lib/books/rules.ts`. Test:
  `lib/books/__tests__/rules.test.ts`, typed above, below and equal; the books balance; nothing is left owed for those months.
- [x] **14.3 Reversing gives the months back** (E5, E6). Files: `lib/workflows/books/reverse.ts`. Test: `tests/int/books-entries.test.ts`.
- [x] **14.4 Where it shows** (E2, E3, E5). With VAT, a payment is the expense "VAT paid to the government" and a refund the income "VAT
  refund", on the dashboard and the profit and loss; without VAT only "VAT difference" is left. "VAT not settled yet" with Pay VAT on the
  dashboard; the VAT summary leaves the settlements' own lines out and has the Settled row; the
  opening VAT counts in the first month. Files: `lib/db/books/dashboard.ts`, `lib/db/books/reports.ts`,
  `lib/books/reports.ts`, `lib/books/dashboard.ts`, `app/(staff)/accounts/page.tsx`, `app/(staff)/accounts/reports/page.tsx`. Test:
  `tests/int/books-reports.test.ts`, a payment and a refund, each with VAT and without; `tests/e2e/accounts.spec.ts`.

### PR 15 · The books' year, and money around their start (`claude/s1-books-start`)
Migration `s1_books_year`. **Test data:** each started set of books gets 1 April, what the code uses today.
*Built (20 Dec):* what HR posts at the start is in a file of its own, `lib/workflows/hr/books.ts`, with the pure rules in `lib/books/opening.ts`.
What the opening list lacks of a month paid after the start comes off Opening balances, so that month can always be marked Paid.

- [x] **15.1 The financial year per institution** (A11; DR-81). Files: `lib/books/dates.ts`, `lib/books/reports.ts`,
  `lib/db/books/dashboard.ts`, `lib/db/schema/books.ts`, `lib/workflows/books/setup.ts`, `app/(staff)/accounts/setup/page.tsx`. Test:
  `lib/books/__tests__/reports.test.ts`, two institutions with different starts; `tests/int/books-setup.test.ts`.
- [x] **15.2 A month finalized before the start and paid after it** (DR-13) pays off the opening Salaries to pay of that month; one HR never had is
  paid with Pay a bill (gap 11). Files: `lib/workflows/books/people.ts`, `lib/workflows/hr/finalize.ts`, `lib/db/books/add.ts`.
  Test: `tests/int/books-people.test.ts`, December paid on 5 January; the bank agrees.
- [x] **15.3 Books started late take HR's money in too** (DR-14): advances, salary months, salaries paid, last salaries below zero. Files:
  `lib/workflows/books/start.ts`, `lib/workflows/books/people.ts`. Test: `tests/int/books-setup.test.ts`, the same books whether
  started before or after the advance.
- [x] **15.4 The import and the books' start** (DR-15). The import refuses a payment dated on or after the start; starting the books refuses a date
  with imported payments on or after it. Each names the rows. Files: `lib/workflows/collection/import.ts`,
  `lib/workflows/books/start.ts`, `docs/runbooks/go-live.md`. Test: `tests/int/import-payments.test.ts`.
- [x] **15.5 An advance from before the start is one debt** (DR-65). Setup's opening list takes it from HR and ties the two. Files:
  `lib/workflows/books/setup.ts`, `lib/db/hr/salaries.ts`, `lib/workflows/hr/finalize.ts`. Test:
  `tests/int/books-people.test.ts`, repaid in cash, the salary takes nothing more.
- [x] **15.6 An old receipt cancelled after the start** (DR-66) posts the money and the VAT on the day of the cancel. An imported one posts nothing:
  it corrects a copying mistake. Files: `lib/workflows/books/fees.ts`, `lib/db/books/reports.ts`. Test:
  `tests/int/books-fees.test.ts`, the VAT summary has the credit note.
- [x] **15.7 A month closes only once it is over** (DR-34). Files: `lib/db/books/month.ts`, `lib/workflows/books/month.ts`. Test:
  `tests/int/books-month.test.ts`, refused on 30 November, allowed on 1 December.
- [x] **15.8 The runbook, and a salary dated before the start** (DR-75). The three lines of DR-75 in the runbook; such a salary is dated on the start
  day. Files: `docs/runbooks/go-live.md`, `lib/workflows/books/people.ts`. Test: `tests/int/books-people.test.ts`.

### PR 16 · The last checks in the database (`claude/s1-last-guards`)
Migration `s1_last_guards`. **Test data:** no row changes; the migration stops with a count if one breaks a new rule.

- [x] **16.1 Fee sums** (DR-36). At the end of a transaction a child's term entries add up to what is held; a carry's two halves are the same
  child, opposite, and the next term. Files: `lib/db/schema/collection.ts`. Test: `tests/int/money-invariant.test.ts`, a refund
  entry put in the wrong term refused.
- [x] **16.2 Days and months close in order** (DR-36), a day never before it has come, a month only when it is over and its days are closed
  (decision 14). Files: `lib/db/schema/books.ts`. Test: `tests/int/books-day.test.ts`,
  `tests/int/books-month.test.ts`, a close dated ahead refused by the database.
- [x] **16.3 HR's records stay** (DR-36). Leaves never overlap; leave, warnings and holidays are switched off, never deleted. Files:
  `lib/db/schema/hr.ts`, `lib/workflows/hr/leave.ts`. Test: `tests/int/hr-leave.test.ts`, `tests/int/hr-schema.test.ts`.
- [x] **16.4 Counters, names and exports** (DR-36). A number counter never goes down; a person or supplier an entry names is never deleted and
  keeps their kind and institution (a name corrected behind the switch, as today, stays in the change log); the export log only grows. Files:
  `lib/db/schema/collection.ts`, `lib/db/schema/books.ts`, `lib/workflows/books/setup.ts`. Test:
  `tests/int/numbers.test.ts`, `tests/int/books-setup.test.ts`, `tests/int/audit.test.ts`.

## Stage 1 is finished when
Every task is ticked, each of the 28 lines has its test green and its screen compared with the drawing (the list's rule 3), and the
live site shows all sixteen. The last PR adds the comparison as a table, line by line, to `docs/audits/agreed-2026-12.md`.

## What stays out
- **Stage 2, Teachers:** A10 (student absences), B8, B9; DR-03, DR-04, DR-17, DR-27, DR-39, DR-40, DR-44, DR-56, DR-71.
- **Stage 3, Transportation:** A13, B7, C1, C5; DR-07, DR-16, DR-18, DR-38, DR-41, DR-57, DR-68.
- **Stage 4, Parents:** A9, A14, B6, C4; DR-05, DR-29, DR-42, DR-67, DR-71.
- **Stage 5, Re-registration and year end:** A4 (and its Next grade box), C2; DR-06, DR-09, DR-10, DR-11, DR-18, DR-31, DR-43, DR-49,
  DR-63, DR-71.
- **Stage 6, the rest:** DR-61 (the documents) and DR-12, DR-47, DR-48, DR-74.
- **Already right, nothing to build:** A12 (a sibling at either institution counts) and B3 (roles per institution).
- **Closed by the owner's answers:** DR-45, DR-70, DR-77.
- A new wish is first a new line on the list, then drawn, then planned (the list's rule 4). It never goes straight into this plan.

## The date, honestly
Handover is 3 January 2027: 15 days from 19 December.

- **What the past says.** Accounts (19 tasks) took about a day from its first merged task to its last, 13 to 14 December; HR's first
  build was done in an evening and its review and fixes in the next day. Those were new screens. Stage 1 has 83 tasks,
  and most change code that works and is tested, which is slower: one changed year touches every fee screen.
- **What I expect.** Four to five days of building without a break: **approved on 20 December, live by 24 or 25 December.** PRs 2, 3 and 5
  are the heavy ones, about half of it.
- **What is left then.** Nine or ten days for four new portals (Teachers, Transportation, Parents, Re-registration and year end), the
  client's own test, the real data and the go-live. Accounts and HR each took a day and a half to two days with review and live
  check, so the four need six to eight. That leaves one to four days for everything else. It fits, with nothing to spare.

| At risk | Why | What helps |
|---|---|---|
| Parents, and Re-registration and year end | They come last, so every delay lands on them | Year end is first used for 2028–2029: the first year with children in Raiz ends on 31 March 2028 |
| The client's own test (UAT) | One to four days, over New Year | Fix its dates with the client now; Admission and Fee collection can be tested while portals are built, from PR 9 on |
| PRs 2 and 3 | Every fee, receipt and list reads the year | The golden fee figures must not move by a dirham; each is live and checked before the next starts |
| Things only the client has | HR's bank file and sample staff file, the real opening balances, the email account | Ask for all of them now; none stops this stage |
| Waiting for a yes | Each day this plan waits is a day off the end | One approval for the whole stage, the clearing of test data included |

**If the days run short**, PRs 9, 13 and 14, and PR 12 without its task 12.5, can follow after go-live without touching real data: the
books post the same lines before and after them. Task 12.5 must be in before the real opening balances are entered, because a name
typed there could put a debt on the wrong person. PRs 1 to 8, 10, 11, 15 and 16 should be in before real data too. Moving any is the
owner's decision; this plan moves none.

## The count
Made by script on 19 December 2026, from the list's two tables, the audit's §11 and the checkboxes above. **No misses.**

- **The list:** 43 lines = 28 in this stage + 13 in later stages + 2 already right. Each of the 28 has a task; each of the other 15
  stands under "What stays out".
- **The audit:** 82 items = 46 in this stage + 33 later + 3 closed. Each of the 46 has a task; no task takes one from a later stage.
- **Back again:** 83 tasks in 16 pull requests. Each names at least one line or item of this stage, its files and its test; every file
  named exists today or is marked new. "The drawings' own changes" of §11 are counted as their lines: D1 to D8 and E1 to E7 for
  Accounts, B1, B2, B4 and B5 for HR, A1 to A3, A5, A7, A8 and C3 for Admission, A6 for Fee.
- The script was tried on a copy with three mistakes planted, and found all three. A count only shows that everything is
  named, so a second reader then read all 28 lines and 46 items in full against their tasks: eleven points were worded short or
  wrong, and are corrected above.

| Line | Tasks | Line | Tasks | Line | Tasks | Line | Tasks |
|---|---|---|---|---|---|---|---|
| A1 | 4.1, 4.3, 4.4, 4.5 | A2 | 2.1, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5 | A3 | 4.2, 4.3, 4.4, 4.5 | A5 | 6.2 |
| A6 | 7.1, 7.2, 7.4 | A7 | 6.1 | A8 | 2.2, 2.3, 2.4, 2.5, 2.6 | A11 | 15.1 |
| B1 | 5.1, 5.3, 5.5, 10.1, 10.2, 10.5, 11.6 | B2 | 5.2, 10.1, 10.3, 10.4, 10.5 | B4 | 11.1, 11.3, 11.5, 11.6 | B5 | 11.2, 11.4 |
| C3 | 9.1, 9.2 | D1 | 12.1 | D2 | 12.2 | D3 | 12.3 |
| D4 | 12.1, 12.6 | D5 | 12.1, 14.1 | D6 | 12.3 | D7 | 12.2 |
| D8 | 12.4 | E1 | 13.1 | E2 | 13.2, 14.4 | E3 | 13.2, 14.4 |
| E4 | 13.3 | E5 | 14.1, 14.3, 14.4 | E6 | 14.1, 14.3 | E7 | 14.2 |

| Item | Tasks | Item | Tasks | Item | Tasks | Item | Tasks |
|---|---|---|---|---|---|---|---|
| DR-01 | 5.1, 5.5, 10.2, 10.3, 10.4, 10.5 | DR-02 | 5.2, 10.1 | DR-08 | 2.2, 2.3, 2.4, 2.5 | DR-13 | 15.2 |
| DR-14 | 15.3 | DR-15 | 15.4 | DR-19 | 11.5 | DR-20 | 4.6 |
| DR-21 | 5.4 | DR-22 | 3.1, 3.2, 3.3, 3.4, 3.5 | DR-23 | 7.2 | DR-24 | 7.3 |
| DR-25 | 8.1 | DR-26 | 8.2 | DR-28 | 11.1, 11.2, 11.3, 11.6 | DR-30 | 9.1, 9.2 |
| DR-32 | 6.1 | DR-33 | 12.7 | DR-34 | 15.7 | DR-35 | 10.6 |
| DR-36 | 16.1, 16.2, 16.3, 16.4 | DR-37 | 1.1, 1.2 | DR-46 | 7.1 | DR-50 | 8.5 |
| DR-51 | 7.4 | DR-52 | 1.3 | DR-53 | 1.4 | DR-54 | 2.7, 3.3, 4.3 |
| DR-55 | 10.7 | DR-58 | 5.6 | DR-59 | 1.6 | DR-60 | 8.4 |
| DR-62 | 10.8 | DR-64 | 12.5 | DR-65 | 15.5 | DR-66 | 15.6 |
| DR-69 | 8.3 | DR-72 | 1.5 | DR-73 | 11.4 | DR-75 | 15.8 |
| DR-76 | 5.6 | DR-78 | 4.1, 4.2, 4.3, 4.4, 4.5 | DR-79 | 2.1, 2.6, 2.7 | DR-80 | 12.6 |
| DR-81 | 6.2, 15.1 | DR-82 | 5.3, 10.2 |  |  |  |  |

# Data relations audit — the whole project, December 2026 (final)

_Written 17 Dec 2026 for the owner, who asked for "a comprehensive review of how data are related and all of them are
consistent": a person and a role kept apart, every kind of data tied to the right scope (common, one institution, one
academic year), every change reaching every place that depends on it, so the app holds when it grows, when a new
institution is added and when the next year comes. **Report only: nothing in the code, schema or data was changed.**_

_Finalized 18 Dec 2026 after a second, independent pass that the owner asked for: the same audit run again without
sight of this report, then matched against it (§12)._

**Covered:** everything built and live (Admission, Fee collection, Accounts, HR, Masters, logins and roles, documents,
emails, the bell, the daily run, exports, the audit log), the four drawings approved on 14 Dec 2026 (Teachers,
Transportation, Parents, Re-registration and year end) and Store as `docs/blueprint.md` describes it.

**How:** six reviewers read one area each in parallel (shared foundations; Admission and Fee collection; Accounts; HR
and the person/role model; the four drawings; database enforcement, hard-coding and documents), then the lead
cross-checked their reports against each other and re-read the code behind every High finding and every place two
reports met. Read from `main` at `e7b99ae`: `lib/db/schema/*` (66 tables), all 63 migrations, `lib/workflows/**`,
`lib/db/**`, `lib/authz`, the eight wireframes, `docs/data-model.md`, `docs/blueprint.md`, `docs/remaining-portals.md`,
`docs/requirements.md`, `docs/decisions.md`. **Not done:** no database was queried (production or local), no test was
run, no scenario was reproduced; every finding is from reading. Paths are from the repository root; `file:n` is a line.

**Second pass (18 Dec 2026):** the same six reviewers, from the same briefs, ran the audit again and were told not to
open this report, the status or the journal. The lead matched their findings to this one, re-read the code behind
every new finding and behind every first-pass finding the second pass did not reach, and merged the two (§12). New
findings are DR-62 to DR-76; what the second pass added to an existing finding is marked *Second pass:*.

---

## 0. In one page

**The verdict.** The foundations are sound. Every one of the 66 tables has row-level security with no policies and no
grants; 64 carry the audit trigger (the other two by design); every write in `lib/` and `app/` runs inside
`withActor`; money rows are insert-only by trigger; the books balance by a database check; composite foreign keys
already keep a payment, refund, fee plan and division in the same institution and year as their enrolment. Admission
and Fee collection were built on "one student, one enrolment" and that is where the model now strains.

**What is wrong, in six sentences.**
1. **Staff: a person and an employment are one row.** `staff_member` is "one person employed by one institution": a
   person cannot move between institutions, be re-hired with their history, or be employed by both, and nothing in the
   database stops one human becoming two records with two salaries (DR-01, DR-02).
2. **Roles and classes do not follow each other.** Taking the Teacher role away leaves the person as class teacher;
   a teacher who teaches outside their employer cannot have leave entered there (DR-03, DR-04).
3. **Year-scoped facts live on the person.** The area (transport), the guardians and the student's status are on
   `student`, not on the year's enrolment, so next year's approval rewrites this year's cards and withdrawing one year
   withdraws the person while their other years stay open (DR-06, DR-07). There is no family: guardians are copied per
   child (DR-05).
4. **"The current year" is one switch for everything.** The public form, the dashboard, the lists and the reminders all
   follow one global flag; a new year starts with no fees, old-year debts drop out of sight on 1 April, and the fee
   code assumes 1 April whatever dates are typed (DR-08 to DR-10, DR-22).
5. **Some things assume exactly two institutions or forget the books' start.** "The other institution" in Accounts is
   whichever sorts first; salary months and imported payments either side of the books' go-live date are never
   posted (DR-12 to DR-15).
6. **Some money is known to one record and not the other** (second pass). A leaver's overpayment, a receipt from before
   the books' go-live cancelled after it, and an advance held both by HR and by the books' opening list are each
   recorded in one place only (DR-62, DR-65, DR-66).

**Counts:** 82 findings, after merging duplicates, both passes and the final check: **0 Critical, 19 High, 38 Medium,
22 Low**, and 3 closed by the owner's answers (DR-45, DR-70, DR-77). The owner answered all 20 questions on 18 Dec 2026
(§10.1) and set two decisions: the two institutions are separate in everything (ADR-048), and staff are a person with
one employer at a time, the history kept (ADR-049). The lead settled what a builder would otherwise guess (§10.4); two new
questions were answered the same day (§10.5).

**The one thing to know about timing.** Production holds **test data only** until the go-live wipe. Every schema change
here is cheap now and expensive once real families, receipts and salaries are in it. The work order (§11) puts the
changes in the order the portals need them; stage 1 belongs before real data goes in, stage 2 before Teachers is built.

**Severity used:** **Critical** money or a person's data wrong or lost without anyone noticing; **High** money wrong but
noticed, or it breaks at the next year, a new institution or the next portal; **Medium** only the app enforces it, or a
builder would have to guess; **Low** naming, edge cases, documents.

---

## 1. Scopes

Every entity belongs to exactly one of these. The audit checked each against its keys.

| Scope | Means | Examples that are right today |
|---|---|---|
| **Common** | one row for the whole group, every institution and year (since ADR-048, only people and logins should be: `academic_year`, `program`, `grade` and `area` become per institution, DR-78, DR-79) | `academic_year`, `program`, `grade`, `area`, `student` (the person), `user_profile` (the login) |
| **Institution** | belongs to one institution, not to a year | `institution`, `books`, `book_account`, `hr_list_item`, `holiday`, `staff_access` (a role there) |
| **Institution × year** | one institution in one academic year | `division`, `tuition_rate`, `fee_type`, `transport_rate`, `number_counter` (also by kind) |
| **Person × year** | one person in one year (and so one institution) | `enrolment`, its `fee_plan`, `payment`, `refund`, `term_entry`, `document` |
| **Person × month** | one person in one month (HR, Accounts) | `salary_line`, `salary_advance`, `staff_leave` (dated), `book_entry` (dated, per institution) |

The rule the owner set: a **person** (student, guardian, staff member) is common; **what a person does** (a role, a
job, a class, an enrolment, a bus place) is scoped to an institution and, where it changes yearly, to a year.

---

## 2. Entity register

### 2.1 Built (66 tables)

`writer` is the only code that writes it (enforced by `lib/__tests__/guards.test.ts` for the books, HR, email and
collection tables). Readers are the main ones.

**Masters, logins, audit**

| Table | Scope | Enforced by | Writer | Readers |
|---|---|---|---|---|
| academic_year | common | unique label; one `is_current` (partial unique). No date checks | workflows/masters.ts `saveAcademicYears` | every portal |
| institution | institution | unique `short_code`; number-start checks; format clash app-only | masters.ts `saveInstitution`, `saveReceiptSettings` | every portal |
| program | common | unique name | masters.ts | forms, letters |
| institution_program | institution × program | PK; target of composite FKs | masters.ts `setLinks` | rates, divisions, enrolments |
| grade | per program, so common | unique (program, name), (program, sequence) | masters.ts | fees, enrolments |
| area | common | unique name | masters.ts `saveTransport` | transport, cards |
| transport_rate | institution × year × area | unique | masters.ts, `copyFees` | fee engine, F2 |
| tuition_rate | institution × year × grade | unique; composite FKs | masters.ts | fee engine |
| fee_type | institution × year | unique (inst, year, name); month and term checks | masters.ts | fee engine, plan lines |
| fee_type_amount | fee type × grade | PK only; grade not tied to the institution's programs (app-only) | masters.ts | fee engine |
| division | institution × year × grade | unique; composite FKs; **class teacher is a plain FK** | workflows/divisions.ts, hr/leaving.ts | enrolment, cards, HR, Teachers |
| user_profile | one login, common | PK → auth.users (cascade). `full_name`, `is_active` never written after insert | inviteStaff.ts, masters.ts | everything |
| staff_access | login × institution × role | PK; trigger needs a staff record (any institution) once HR started | masters.ts `saveStaffAccess`, inviteStaff, hr/leaving.ts, hr/start.ts | `lib/authz` |
| bell_read | one login | PK | workflows/bell.ts | bell |
| change_log | common | written by trigger; update/delete refused (not TRUNCATE) | `audit_row()` | audit screens |
| export_log, unlock_event | per actor / per record | unlock_event append-only; export_log not | export workflows, unlock.ts | activity |
| rate_limit | per key | none (unaudited by design) | db/rate-limit.ts | public form |

**Admission and Fee collection**

| Table | Scope | Enforced by | Writer | Readers |
|---|---|---|---|---|
| application | institution × year | composite FKs to program and grade; `fee_plan_id` a plain FK | workflows/applications.ts, review.ts, fees.ts, approve.ts, correct.ts, retention.ts | screens 4–6, exports, email |
| student | **common: the person** | unique `admission_no`. Carries `status` and `area_id` (year facts) | approve.ts, students.ts | everything |
| guardian | **per student, not per family** | unique (student, relation); cascade from student | approve.ts, students.ts | letters, card QR, email |
| enrolment | person × year, with its institution | unique (student, year); composite FKs to fee_plan, division, program, grade | approve.ts, divisions.ts, students.ts, correct.ts | everything |
| fee_plan | institution × year | unique (id, inst, year); `grade_id` not tied to the enrolment's | workflows/fees.ts, collection/fees.ts | fee engine, F1, F2 |
| fee_plan_line, discount | via the plan | checks; `fee_type_id` a plain FK; cascade from plan | fees.ts, collection/fees.ts | F2, statement |
| document | per enrolment | partial unique version (letters, cards); never changes (trigger) | lib/documents/refresh.ts, collection | PDFs, email |
| document_print | per document | insert-only | collection/print.ts | print log |
| number_counter | institution × kind × year | PK; **no guard** on `last` | collection/numbers.ts `takeNumber` | screen 10 |
| payment | person × year via enrolment | composite FK; cancel-once guard; **receipt_no unique across institutions** | collect.ts, money.ts, import.ts | F2, F6, books |
| refund | person × year via enrolment | composite FK; insert-only | money.ts | F2, books |
| refund_request | per enrolment | `institution_id` **not tied** to the enrolment; status **not guarded** | money.ts | refund requests page |
| term_entry | per enrolment | composite FKs to payment and refund; insert-only; carry pairs app-only | collect.ts, money.ts, import.ts | F2, statement |
| fee_change_note | per enrolment | insert-only | collection/fees.ts | F2 activity |
| email_send | per document, form, enrolment, salary line or institution | insert-only except retention | workflows/email.ts | `lastSends` |

**Accounts** (no table has a year; the financial year 1 April is worked out on read, `lib/books/dates.ts:15`)

| Table | Scope | Enforced by | Writer | Readers |
|---|---|---|---|---|
| books | one per institution | unique; never changes | workflows/books/start.ts | every books guard |
| book_account | institution | unique (inst, key); seeded by trigger on a new institution; **cascade from institution** | books/setup.ts | add, reports, HR |
| book_party | institution | unique per staff / other institution; `staff_id` a plain FK (any institution's record) | books/party.ts, setup.ts | owed, finalize |
| book_item | institution, per account | composite FKs; only `note` changes; never past zero | books/post.ts | owed, waiting |
| book_entry, book_line | institution, dated | composite FKs; insert-only; balanced at commit; closed month refused | books/post.ts only | everything in Accounts |
| day_close (+ box, collector) | institution × day | unique; insert-only; order "not after today" app-only | books/day.ts | day close |
| receipt_flag | one per entry | settled once | books/day.ts, books/fees.ts | Fee collection payments, bell |
| month_close | institution × month | unique; conditions app-only | books/month.ts | entry guard |
| bank_match (+ line) | bank account × month | composite FKs; fixed once finished | books/month.ts | month close |

**HR** (`staff_member` is the person *and* the job, see §4)

| Table | Scope | Enforced by | Writer | Readers |
|---|---|---|---|---|
| staff_member | **person, with one employer for life** | `user_id` unique; `lower(email)` unique; job and department composite FKs to the employer's lists; completeness check | workflows/hr/staff.ts, start.ts, leaving.ts, record.ts; masters.ts (bare names, before HR started) | HR, authz, books, divisions, email |
| staff_salary (+ allowance) | person, from a month | unique (staff, month); finalized month refused | hr/staff.ts | payroll |
| staff_file | person × kind | unique (staff, kind); **no unique Emirates ID** | hr/staff.ts | profile, expiry |
| hr_list_item, hr_setting, holiday | institution | trigger-seeded lists; **cascade from institution** | hr/lists.ts, hr/leave.ts (hr_setting: no writer yet) | HR |
| hr_start | one row | check | hr/start.ts | `staff_access_record` trigger |
| staff_leave | person | checks; **no overlap is app-only** | hr/leave.ts | payroll, Teachers |
| salary_adjustment, salary_advance | person × month | fixed once finalized / paid out | hr/salary.ts, finalize.ts | payroll, books |
| salary_run | institution × month | partial unique; insert-only | hr/finalize.ts | H7, H8, month close |
| salary_line (+ part, advance part) | person × month | unique (staff, month); insert-only; **not tied to the run's institution** | hr/finalize.ts | slips, My page |
| salary_paid | per run | insert-only; accounts **not tied to the institution** | hr/finalize.ts | books |
| appraisal, staff_warning | person | frozen once finished | hr/appraisals.ts, warnings.ts | H10, H11, My page |
| staff_expiry_mail | person × paper × step | PK | hr/expiry.ts | daily run |

### 2.2 Planned (from the four drawings, `docs/remaining-portals.md` and `docs/blueprint.md` §5.1)

"§5.1" says whether the blueprint's list of table changes already has it.

| Entity | Portal | Scope it needs | Links to | §5.1 |
|---|---|---|---|---|
| Teacher (role) | Teachers | login × institution | `staff_access` role `teacher` | built |
| Class teacher, one class per teacher per year | Admission | institution × year | `division.class_teacher_id` | partly (the unique rule) |
| Acting class teacher (T4) | Teachers | division × dates of one leave | division, staff_member, staff_leave | **no** |
| Remark / appreciation about a teacher (T3, T11) | Teachers | person | staff_member | **no** |
| Student absence (T9), parent leave request (P6, T8) | Teachers, Parents | enrolment × date | enrolment, holiday | no |
| Student remark (T7), report card per term (T10) | Teachers | enrolment (× term) | enrolment | no |
| Timetable file (T10) | Teachers | division | division | no |
| Circular and its audience (T5, P8), read state | Teachers, Parents | institution **× year** (see DR-17) | grade, division, login | no |
| Transport coordinator role | Access | login × institution | `user_role` | yes |
| A child's transport for the year (wants it, area, pick-up point) | Transportation | enrolment | today on `student.area_id` and `enrolment.transport_opt_in` | yes (area moves) |
| Bus, crew, trip times, tracking phone (R5, R6) | Transportation | drawn per institution; a shared bus twice (DR-16) | institution | no |
| Route and its areas (R7) | Transportation | institution, kept across years | bus, area | no |
| Bus place and pick-up order (R2–R6, Y8) | Transportation | should be enrolment (DR-41) | enrolment, route | partly |
| Transport request (R8, P7) | Parents → Transportation | enrolment | enrolment | no |
| Position (30 days) | Transportation | phone | phone | no |
| Family and its login (P1, P11) | Parents | common | `student.family_id`, guardians under it | yes (D1); the login no |
| Health in four fields (T7, P3, Y4) | Admission | person | `student.medical_info` is one text | **no** |
| Contact or health request (P3, P11) | Parents | family / student | — | no |
| Online payment, payments to match (P5, P12) | Fee collection | family × institution | payment | yes |
| Re-registration window | Year end | institution × year | academic_year, institution | yes |
| Copy of fees to next year | Masters | institution × year | rates, fee types | yes |
| "Stays in the same grade" mark (Y2), re-registration answer (Y3, Y5) | Year end | person × target year | student, application | **no** |
| Which grade comes next (KG-2 → Grade 1 at the other institution) | Masters | per institution: each keeps its own setting (Q9) | grade | **no** |
| Leaving certificate (Y10) | Year end | enrolment; number per institution | document, number_counter | yes |
| Store: catalogue, stock movements, sizes, distribution | Store | institution; sizes per enrolment | enrolment, fee type | later (blueprint §2) |

---

## 3. The model in one picture

Solid boxes are built; dashed boxes are planned. Arrows point from a row to the row it belongs to.

```mermaid
flowchart LR
  subgraph C[Common]
    AY[academic_year]
    PR[program] --- GR[grade]
    AR[area]
    ST[student: the person]
    GU[guardian: copied per child]
    UP[user_profile: the login]
    SM[staff_member: person + job + employer]
    FAM[family]:::planned
    NEXT[next grade map]:::planned
  end
  subgraph I[Institution]
    IN[institution]
    SA[staff_access: role]
    BK[books, book_account, book_party]
    HL[hr_list_item, holiday]
    BUS[bus, route, crew]:::planned
  end
  subgraph IY[Institution x year]
    DIV[division]
    RATES[tuition_rate, fee_type, transport_rate]
    NC[number_counter]
    CIRC[circular]:::planned
  end
  subgraph PY[Person x year]
    EN[enrolment]
    FP[fee_plan + lines]
    PAY[payment, refund, term_entry]
    DOC[document]
    PLACE[bus place]:::planned
    ABS[absence, remark, report card]:::planned
  end
  subgraph PM[Person x month]
    SL[salary_run, salary_line]
    LV[staff_leave, advance, adjustment]
    BE[book_entry, book_line]
  end
  GU --> ST
  ST -.-> FAM
  EN --> ST
  EN --> AY
  EN --> IN
  EN --> DIV
  FP --> EN
  PAY --> EN
  DOC --> EN
  DIV --> IN
  DIV -->|class teacher, plain FK| SM
  RATES --> IN
  SA --> UP
  SA --> IN
  SM -->|user_id, unique| UP
  SM -->|employer, fixed| IN
  SL --> SM
  LV --> SM
  BE --> BK
  PAY -->|posts| BE
  SL -->|posts| BE
  PLACE -.-> EN
  ABS -.-> EN
  CIRC -.-> DIV
  classDef planned stroke-dasharray: 5 5
```

_Since ADR-048 (18 Dec 2026) the years, programs, grades, areas and the next-grade map drawn as common above become
per institution (DR-78, DR-79); only people, families, logins and the bus stay shared._

---

## 4. A person and what the person does

**Students.** Right in principle: `student` is the person with one admission number for life (unique across all
institutions), `enrolment` is the year with its institution, grade, division, fee plan and status. Wrong in detail:
`student.status` and `student.area_id` are facts of a year kept on the person (DR-06, DR-07).

**Families.** Not modelled. `guardian` hangs off one student and is deleted with it; a mother with two children has two
rows, three with three. A phone change on one child does not reach the other's card (DR-05).

**Staff.** The identity map as built:

```
auth.users(id, email) ─1:1─ user_profile(user_id, full_name, role = super_admin | null, is_active)
        │                         └──< staff_access(user_id, institution_id, role)   ← roles on the LOGIN, per institution
        └── staff_member.user_id (unique, nullable)
               staff_member(id, institution_id = EMPLOYER, full_name, email unique, joined_on, last_day,
                            job_title_id, department_id, contract, ministry_no, iban)  ← PERSON + ONE JOB, fixed employer
                 ├──< staff_salary, staff_leave, salary_advance, salary_adjustment, appraisal, staff_warning, staff_file
                 ├──< salary_line(staff_id, month unique) >── salary_run(institution_id = employer)
                 ├──< book_party(institution_id, staff_id)   one party per institution's books
                 └──< division.class_teacher_id              any institution where the login holds "teacher"
Drivers and bus supervisors: no table (planned as text on the bus).
```

What this means against the owner's rule:
- **Salary, leave, advances, appraisals and warnings belong to the person.** ✔ They hang on `staff_member`. *Since ADR-049
  (18 Dec 2026) they belong to the employment, one current at a time, the history kept.*
- **Roles belong to the person, per institution.** ✔ in principle, but they hang on the *login*: a person with no email
  has no login, so cannot hold a role, so cannot be a teacher or class teacher (DR-27).
- **The person and the employment are one row.** ✘ A person has one employer for life; there is no employment record,
  so a transfer, a re-hire with history, or being employed by both institutions cannot be expressed (DR-01).
- **One human, one record.** ✘ Only email (when given) and the login are unique; the Emirates ID, ministry number and
  IBAN are not, so the same person can be added twice, by each institution, and paid twice (DR-02).
- **Name and email live twice** (`user_profile` / Supabase Auth and `staff_member`) and drift apart (DR-19).
- **A role and the class it allows do not follow each other** (DR-03), and a teacher's leave is entered only at the
  employer (DR-04).
- **A staff member who is also a parent** has one email and so one login, which the parent side has no design for
  (DR-29). *Decided: two logins, the staff one and the parent one (Q2).*

---

## 5. Changes and what must follow

**How:** *same tx* = in the same transaction as the change; *later* = a job, the bell or read-time; *plan* = written in a
plan or drawing, not built; **MISSING** = neither.

| Change | What must follow | How | Evidence |
|---|---|---|---|
| Student's name, date of birth, photo | new letter and card versions; receipts unchanged | same tx, **every year and both institutions** (DR-32) | `lib/workflows/students.ts:39-53, 249`; `lib/documents/refresh.ts:111-122` |
| Guardian's phone or email | the card's QR; where mail goes; the siblings' records | cards same tx; mail later (read at send); **siblings MISSING** (DR-05) | `students.ts:230-249`; `lib/db/email.ts:54-79` |
| Area or villa (screen 12) | OT card; the fee plan's transport line | card same tx; **fee line MISSING** (DR-07) | `students.ts:206-229` vs `collection/fees.ts:168-183` |
| Grade, type or date corrected after approval | re-priced plan, letter, division cleared | same tx; **no reason or fee note even after payment** (DR-26) | `lib/workflows/correct.ts:122-153` |
| Division allocated, moved, renamed | cards | same tx | `divisions.ts:121, 202, 237` |
| Division removed | — | hard delete, only when empty; **timetables, circulars, acting teachers will dangle** (DR-40) | `divisions.ts:131-144` |
| Enrolment withdrawn | months unticked, note, letter, student status | same tx; **person withdrawn whatever their other years; other years' enrolments untouched** (DR-06) | `students.ts:91-118, 147-155` |
| Fee or discount changed after the first payment | reason, note, letter keeps its fees | same tx | `collection/fees.ts:79-100, 186, 204` |
| Fee structure (Masters) changed | unfrozen plans follow; frozen never | read-time | `lib/db/fee-plan.ts` |
| Payment | term entries, receipt, books, email | same tx; email later | `collect.ts:194-242`; `books/fees.ts:67-91` |
| Receipt cancelled, refund, refund request approved | books | same tx, dated to the first open day if closed | `money.ts:226, 301-340, 435`; `books/fees.ts:124-176` |
| Imported payment | books | **never posted, whatever its date** (DR-15) | `books/fees.ts:70` |
| Institution details, logo, letterhead | letters and cards (new versions); money documents as issued | same tx, **every year** (DR-32) | `masters.ts:300`; `refresh.ts:111-127` |
| TRN, bank, receipt formats | next receipts only | same tx (receipts are snapshots) | `masters.ts:341-353` |
| Grade, program, area, institution switched off | off the form and lists | **MISSING: nothing writes `is_active`** (DR-31) | grep; `admission-options.ts:22-27` |
| "Current" year switched | admissions year, dashboard, list defaults | one global flag (DR-08) | `masters.ts:407-414` |
| New academic year | fees, fee types, rates, divisions | **plan** (Year end); `copyFees` only copies between institutions | `masters.ts:519-575` |
| New institution | book accounts, HR lists, receipt formats | same tx (triggers); **public on the form at once** (DR-31) | `m17_books.sql:391`; `m18_staff.sql:199` |
| Role given or taken | portal opens or closes, bell | next request | `lib/auth/profile.ts:11-46` |
| Teacher role taken | the class-teacher place ends | **MISSING** (DR-03) | `masters.ts:480-493` |
| Staff name or email changed in HR | login name, login email, role mails | **MISSING** (DR-19) | `hr/staff.ts:186-189`; `email.ts:100-108` |
| Staff joins | record, salary, files; then login and roles; books party on first use | same tx each | `hr/staff.ts:130-148`; `hr/login.ts:37-44`; `books/party.ts:24-37` |
| Staff leaves | inactive; **every role in every institution** removed; classes of this and later years cleared | same tx, or the daily run the day after | `hr/leaving.ts:17-25, 83-89` |
| Staff leaves | open appraisal; coordinator told of the empty class | **MISSING** (DR-56) | `lib/hr/appraisal.ts:11-16` |
| Salary month finalized / paid | expense, recovered advances, salaries to pay / money out | same tx; **paid posts nothing if the month was before the books' go-live** (DR-13) | `finalize.ts:113-125, 222-249` |
| Advance paid out | owed by the person in the employer's books | same tx; **not back-posted if books start later** (DR-14) | `finalize.ts:257-286` |
| Books started with a past go-live | fee money since then back-posted | same tx; **HR money not** (DR-14) | `books/start.ts:46-67` |
| Long leave entered or changed | acting class teacher | **plan; dates kept in step MISSING** (DR-39) | remaining-portals §1.4.8, T4 |
| Transport starts, stops, skips a month, area changes | fee plan months and area through Fee collection's workflow, fee note, OT card, email | **plan** (blueprint §5); **next year's enrolment MISSING** (DR-18) | blueprint §5; Y4 |
| Driver or supervisor changes | printed list, the shared bus's other record | **MISSING** (DR-16, DR-38) | R5, R6 |
| Re-registration approved | place, fee plan, letter, email, class and bus lists | **plan**; sibling recheck later MISSING (DR-18) | blueprint §5; Y6 |
| Sibling's next-year place withdrawn | the other child's discount | **MISSING** (DR-18) | §11, Y6 |
| Holiday added | absences and leave stop counting it | **plan; absence rows MISSING** (DR-44) | blueprint §5 |
| Circular posted | bell for its audience | **plan; no year** (DR-17) | T5, §1.7 |
| Last day inside a month already paid | the overpayment, owed by the person | **MISSING: shown once, never booked** (DR-62) | `last-salary/page.tsx:175-177`; `finalize.ts:113-115` |
| Enrolment completed | the person becomes Alumni when no later year is open | **MISSING: nothing writes `alumni`** (DR-63) | `transitions.ts:25`; grep |
| Advance from before the books repaid in cash | HR's advance and the books' opening item | **MISSING: two records, no link** (DR-65) | `lib/db/hr/salaries.ts:109`; `finalize.ts:36-49` |
| Receipt from before go-live cancelled after it | VAT and money in the books | **MISSING** (DR-66) | `books/fees.ts:132` |
| 31 March / 1 April | complete, alumni, certificate, switch year, old debts in sight | **plan**; Approved enrolments cannot complete (DR-43); debts drop today (DR-10) | Y9, Y11; `transitions.ts:18` |

---

## 6. Scenarios

| # | Scenario | Built | Drawn | Findings |
|---|---|---|---|---|
| 1 | **A third institution** | Accounts and HR seed themselves by trigger; rates can be copied from another institution. Breaks: Accounts' "other institution" is the first by name; it is public on the form before any fees exist; it is purple. | Breaks: "which grade comes next" is hard-coded; a shared bus becomes three records; prices copied per institution; one April–March year for all | DR-11, DR-12, DR-16, DR-31, DR-45 |
| 2 | **The next academic year** (1 April 2028) | Per year: enrolment, fee plan, division, rates, counters — no collisions. Breaks: one current year; no fees until ~30 rows are typed; old-year debts leave the dashboard and reminders; area and guardians rewritten by next year's approval; withdrawing either year | Works on the happy path; breaks for circulars, bus places, moves between approval and April, the sibling discount, Approved enrolments on 31 March | DR-06 to DR-10, DR-17, DR-18, DR-41, DR-43 |
| 3 | **KG-2 at Raiz Global → Grade 1 at Raiz Learning Centre** | Works as a re-registration form at Raiz Learning Centre with the same admission number; Raiz Global's debt stays on its enrolment. Breaks: choosing "new" makes a second person; the approval rewrites the shared guardians and re-versions Raiz Global's documents | No data says which grade comes next; Raiz Global's officer answering for the parent creates the other institution's form | DR-07, DR-11, DR-30, DR-32, DR-42 |
| 4 | **Siblings in both institutions** | Sibling search spans institutions; the link is one-way and a child can name itself; guardians copied per child | One parent login works only once the family exists; which office may act on the family is unwritten | DR-05, DR-42, DR-50 |
| 5 | **One person, several roles, two institutions** | One login holds both; one record, one salary from the employer. Breaks: only the employer enters leave; giving the role at the other institution needs the super admin; leaving the employer removes both institutions' roles | Teachers lets the coordinator give the role; not possible as built | DR-01, DR-04, DR-27 |
| 6 | **A staff member who is also a parent** | No conflict yet (no parent logins); the staff-child discount is free text, never revisited when they leave | One email is one login; refused once they leave staff; not designed | DR-29 |
| 7 | **A student leaves and comes back** | Next year or later works; the same year is impossible (one enrolment per year, Withdrawn is final) | Reopening the family's login is missing | DR-06, DR-30 |
| 8 | **A teacher leaves mid-year** | Roles and classes end the day after, the last salary waits for the advance, what is left stays owed. Gaps: no one is told of the empty class; an open appraisal moves to HR silently | Acting places not modelled | DR-39, DR-56 |
| 9 | **One route serving both institutions** | Each child pays their own institution's rate into its own books; bus costs are a hand entry "paid for the other institution" | The parent sees two bus records; seats, pick-up order and crew counted per institution | DR-16, DR-45 |
| 10 | **A correction after the fact** | Fee change after payment: reason, note, version ✔. Grade correction after payment: no reason ✘. Cancel after the month closed: dated to the first open day ✔ | — | DR-26 |
| 11 | **Go-live wipe and payments import** | The wipe is one transaction and leaves no orphans (log rows point at deleted ids, no FKs). Import: matches by admission number to 2027-28; refuses a receipt number used by the other institution; never posts to the books | — | DR-15, DR-23 |
| 12 | **Store arrives later** | Nothing blocks it; but fee-plan line ids are not stable (deleted and re-inserted), fee types are known only by name, and the money ledger is per term, not per line | — | DR-48 |

**After the owner's answers (18 Dec 2026).** Scenario 1: per-institution prices are now the rule, so DR-45 is no longer
a break; one April-to-March year for all still is (DR-79). Scenario 4: Q18 says which office may act. Scenario 5: the
coordinator gives Teacher through the teachers list, as drawn (§10.4). Scenario 6: two logins (Q2), the student's email
(Q12). Scenario 9: drop DR-45. New for the staff model: scenario 8's leaver ends their one employment; a move to the other
institution ends one employment and starts another, the history kept (ADR-049).

**Second pass additions.** Scenario 7: a child who finishes is never marked Alumni, and an alumnus who comes back is
refused (DR-63). Scenario 8: a last day entered inside a paid month leaves an overpayment nobody records (DR-62).
Scenario 11: a receipt from before go-live cancelled after it posts nothing (DR-66), and the wipe deletes the books'
directors (DR-75). Scenario 4: one online payment for children of both institutions cannot be settled (DR-67).

---

## 7. What the database enforces

**Holds everywhere:** RLS on all 66 tables, no `CREATE POLICY`, no `GRANT`, every trigger function's EXECUTE revoked
from the API roles. Audit trigger on 64 tables (not `change_log` or `rate_limit`, by design). No write to an audited
table outside `withActor` in `lib/` or `app/`; the ops scripts set an actor. No cascade can delete money.

**Composite FKs that keep scope (good):** payment and refund → enrolment (id, institution, year); enrolment → fee plan
(id, institution, year) and → division (id, institution, year, grade); term entry and document → payment or refund
(id, enrolment); every books table by institution pairs; staff_member → its institution's lists; hr_setting → its
institution's account.

**Gaps (each is a finding below):**
- *Children that can disagree with their parent's scope* (no composite FK): `division.class_teacher_id`,
  `fee_plan_line.fee_type_id`, `fee_plan.grade_id`, `application.fee_plan_id`, `enrolment.application_id`,
  `fee_type_amount.grade_id`, `refund_request.institution_id`, `email_send.institution_id`, `book_party.staff_id`,
  `salary_line.staff_id` vs the run's institution, `salary_paid.bank_from`/`hand_from`, `salary_run.item_id`,
  `salary_advance.item_id`, `salary_part.leave_id`, `salary_advance_part.advance_id` (DR-20, DR-21).
- *Rows the rules call fixed but the database lets change:* `refund_request` status, `number_counter.last`,
  `staff_leave` and `staff_warning` ("never deleted"), `export_log` (DR-25, DR-36).
- *No TRUNCATE guard* although rows are protected: `change_log`, `unlock_event`, `email_send`, `salary_advance`,
  `salary_adjustment`, `staff_salary`, `staff_salary_allowance`, `appraisal`, `book_account`; and the app's own database
  role can switch guards off (the wipe script does) (DR-37).
- *Sums and order the app alone keeps:* term entries per enrolment adding up; day and month close order and
  conditions; leave without overlap (DR-36).
- *Cascades worth changing:* guardian ← student; book_account, hr_list_item, hr_setting, holiday ← institution
  (contradicts data-model §5.8 "RESTRICT"); `SET NULL` on HR "who" columns clashes with the fixed-row guards (DR-53).

---

## 8. Findings

Each: what is wrong · evidence · what goes wrong · fix in words · whether production rows need a data migration
(production holds test data only, so "yes" is cheap before the wipe). Findings from two or more reviewers are merged.

### High

**DR-01 · A staff member has one employer for life; there is no employment record.**
`staff_member` holds the person, the job and the employer in one row (`lib/db/schema/hr.ts:62-99`); its `user_id` and
email are unique (76-78, 103); the employer cannot change (M18 plan gap 5); `endWork` removes the person's roles in
**every** institution when they leave their employer (`lib/workflows/hr/leaving.ts:17-19`); re-hiring overwrites
`joined_on`, `last_day` and the contract. *Goes wrong:* a teacher moving from Raiz Global to Raiz Learning Centre cannot
be moved; a second record for them cannot reuse the email or the login (`email_exists`); a person employed or paid by
both institutions cannot be expressed; a teacher employed by Raiz Learning Centre who also teaches at Raiz Global loses
both when they leave Raiz Learning Centre. *Fix:* split the person from the employment: an employment (stint) record
(person, institution, joined, last day, reason, job, contract) under which salary, runs and leave hang; or, at the
least, a super-admin transfer workflow. **Owner question Q1.** Data migration: yes (schema). *Second pass:* M18's answer to a change of employer ("Remove, then Make active again", `docs/plans/M18.md:32`) cannot work: Make active again keeps the same employer (`leaving.ts:74-77`). *Decided (18 Dec 2026):* Q1 and ADR-049: a person, and an employment per institution; salary, allowances, leave, advances, appraisals, warnings and slips hang on the employment; a move or a re-hire is a new employment; the login and roles end with the last employment. The transfer workflow is dropped. *Changed the same day:* one employer at a time, following the client (ADR-049): the database holds at most one current employment per person.

**DR-02 · Nothing in the database stops one human becoming two staff records, with two salaries.**
Only `lower(email)` and `user_id` are unique (`hr.ts:76-78, 103`); ministry number and IBAN are format checks only
(120-121); the Emirates ID number has no unique key (`staff_file`, 181-186); `salary_line` is unique per record, not
per human (400). *Goes wrong:* Raiz Learning Centre's HR adds a person Raiz Global already employs, with no email or
another one; both drafts include them and both pay. *Fix:* partial unique indexes on ministry number, on the Emirates ID
in `staff_file`, probably on IBAN; a group-wide check on Add staff. Data migration: yes (indexes; check for duplicates
first). *Second pass:* Add staff searches nothing first (`hr/staff.ts:115-155`), each HR officer sees only their own institution's staff, and two records can never be merged once a salary line is finalized. *Final check:* under ADR-049 `salary_line` is unique per employment and month, not per human: a person employed by both has two lines in a month by design; what stops a duplicate is one person per Emirates ID. *Decided (18 Dec 2026):* one person per Emirates ID (unique on the person); IBAN is not unique, since two people may share one account; Add staff finds the person by Emirates ID and adds an employment without showing the other institution's; each HR seeing only its own staff is the rule.

**DR-03 · Taking the Teacher role away leaves the person as class teacher.**
`saveStaffAccess` deletes the role only (`lib/workflows/masters.ts:480-493`); the rule "a class teacher holds the
Teacher role there" is checked only when a division is saved (`divisions.ts:28-35, 112-114`); the column is a plain FK
(`masters.ts:226` in the schema). remaining-portals §4.1 says taking the role ends the class. Three reviewers found it.
*Goes wrong:* Grade 2 A still shows Noor; Teachers would route leave requests and absence alerts to someone without the
role. *Fix:* when a Teacher grant goes, clear that institution's current and later classes in the same transaction (as
`endWork` does), and add the composite FK `(class_teacher_id, institution_id)` → `staff_member` only if teaching across
institutions is ruled out (it is not: see DR-01). Data migration: no. *Decided (18 Dec 2026):* no composite foreign key: a class teacher is a person holding Teacher at the division's institution, employed by either (ADR-049).

**DR-04 · A teacher's leave can be entered only by their employer, and counts the employer's holidays.**
`addLeaveAction` is scoped to the employer (`lib/actions/hr.ts:193-196`, `employerNamed`); the workflow counts the
employer's holidays (`lib/workflows/hr/leave.ts:23-37`); appraisals already handle the teaching institution
(`lib/hr/appraisal.ts:22-31`). remaining-portals §1.4.2 says the coordinator enters leave for teachers of their
institution. *Goes wrong:* the absence of a Raiz Learning Centre employee teaching at Raiz Global never reaches HR; a
full salary is paid for unpaid days; Teachers' "who is away" is wrong. *Fix:* authorize leave entry at the employer or
any institution where the person teaches; decide whose holidays count. Data migration: no. *Decided (18 Dec 2026):* the employing institution's holidays count (Q19); the coordinator or the institution admin where the person teaches enters a teacher's leave, as drawn, and the employing HR verifies it (§10.4).

**DR-05 · Guardians are copied per child; there is no family.**
`guardian` belongs to one student, unique per relation, deleted with the student (`lib/db/schema/admission.ts:191-206`).
*Goes wrong:* a mother with children at both institutions is two rows; her phone change updates one child, and the
other child's card QR keeps the old number; the Parents portal's one login per family has nothing to hang on.
*Fix:* a family record (blueprint D1) with guardians under it, joined by the office from matching phone or email;
decide which email is the family's login (**Q12**). Data migration: yes. *Second pass:* the family has three sources today: a sibling verified by hand stores no `sibling_student_id` (`approve.ts:83`), the login email is copied into every `student.email` (`to-student.ts:13`), and the drawn family has one address while the area is per child and year; the family record should own all three. *Decided (18 Dec 2026):* the family login is the student's email (Q12); families and guardians are people, shared like the student (§10.4).

**DR-06 · Withdrawing one year withdraws the person, and leaves their other years open.**
Withdrawing an enrolment sets `student.status = 'withdrawn'` whatever the student's other years
(`lib/workflows/students.ts:147-153`, marked "shortcut: one enrolment per student in Phase 1 … revisit with
promotion"), and touches no other enrolment. *Goes wrong, both ways:* (a) approved for 2028-29 in February, then
withdrawn from 2027-28 in March: the person is Withdrawn while next year's place stands, and a sibling's discount is
refused ("must be active", `lib/workflows/review.ts:350`); (b) re-registered in January, leaves on 15 February: next
year's enrolment, frozen fee plan and letter stay, the child sits on next year's class and bus lists, and from 1 April
shows fees due and gets the reminder. *Fix:* the person's status is worked out from their enrolments (or set only when
no other enrolment is open); withdrawing a year also withdraws later years' enrolments in the same transaction, and
frees their bus place. Data migration: no. *Second pass:* the person's status also never becomes Alumni (DR-63), so a sibling check that reads it accepts a child who has finished and refuses one whose old year was withdrawn (`review.ts:350-352`).

**DR-07 · Year facts are kept on the person: area, transport, guardians.**
The area is on `student` (`admission.ts:182`), transport opt-in is fixed on the enrolment at approval
(`lib/applications/to-student.ts:58`), and the transport fee is a fee-plan line: three places. F2 adds transport without
touching opt-in (`collection/fees.ts:168-183`); screen 12 changes the area without touching the fee line
(`students.ts:206-229`); approval rewrites the shared student and guardian rows and re-versions the other year's and the
other institution's documents (`approve.ts:114-129, 145`); the OT card reads the student's area
(`lib/db/documents.ts:74, 315`). *Goes wrong:* a February approval for next year's new area re-issues this year's OT
card with next year's area; the card shows one area while the fees charge another's rate. *Fix:* the area, pick-up
point and transport live on the enrolment, written only by Transportation (blueprint §5.1, D4); next year's contact and
address changes wait on the re-registration until 1 April (DR-49). Data migration: yes. *Second pass:* the home address (`villa_details`) is overwritten the same way (`to-student.ts:27-28`), and blueprint §5.1 plans a next-year area but no next-year home. *Decided (18 Dec 2026):* next year's facts wait until that institution's next year starts (Q10).

**DR-08 · One "current year" for every institution and every screen.**
One `is_current` row (`lib/db/schema/masters.ts:30-32`); the public form takes only that year
(`lib/workflows/applications.ts:74-78`); the dashboard and lists default to it (`lib/db/dashboard.ts:195-204`,
`fee-collection/page.tsx:50`). *Goes wrong:* in January 2028 the office switches to 2028-29 so parents can re-register,
and Today's collection and Pending now go empty while 2027-28 fees are still being collected; if they do not switch,
next year's forms land in this year. *Fix:* an admission year (or opening dates) per institution, chosen on the form;
the dashboard reads the year that contains today (blueprint §5.1). Data migration: no. *Second pass:* the coordinator's divisions and allocation, and the submissions lists, follow the same flag (`lib/db/divisions.ts:92, 217`; `lib/actions/divisions.ts:67`; `lib/db/applications.ts:139, 155`), so switching to next year in January also takes the running year's classes off their screens. *Decided (18 Dec 2026):* each institution has its own academic years, dates and current year (ADR-048); the keys are DR-79.

**DR-09 · A new year starts with no fees, and nothing copies them.**
Fee types, tuition and transport rates are all per year (`masters.ts:118-199` in the schema); `copyFees` copies only
between institutions in the same year (`lib/workflows/masters.ts:519-575`). *Goes wrong:* after the switch every form
fails with "no tuition rate" (`lib/db/fee-structure.ts:30`) until about thirty rows are typed by hand. *Fix:* copy a
year's fee structure to the next (planned for Year end). Data migration: no. *Final check:* Copy fees (`lib/workflows/masters.ts:518-575`) copies one institution's tuition, fee types and transport prices to the other using one shared year and shared grades; it stays as a one-off tool a person starts (each institution then holds its own copy), and moves to per-institution years and grades with DR-78 and DR-79.

**DR-10 · On 1 April, old-year debts drop out of sight.**
The balance is worked out per enrolment (`lib/db/year-balance.ts:6-16`); Pending now covers the current year only
(`dashboard.ts:195-200`); reminders follow the list's year (`lib/workflows/email.ts:261-262`). *Goes wrong:* every
2027-28 debt vanishes from the dashboard and from the reminder on 1 April 2028. *Fix:* an "owed from earlier years" read
across a student's enrolments, on the dashboard, F1, the reminder and the parent's login (blueprint §5 "keep the old
year's debts in sight"). Data migration: no. *Decided (18 Dec 2026):* old debts are read across the student's enrolments at that institution only; the parent sees each institution apart (ADR-048).

**DR-11 · Which grade comes next is not data.**
`grade.sequence` is unique only inside one program (`masters.ts:105-108` in the schema); the drawings hard-code "for KG 2
that is Grade 1 at Raiz Learning Centre" and "Grade 9 finishes" (Y1, Y2, Y9). *Goes wrong:* a third institution that
feeds Grade 1, or runs Grade 10, cannot be expressed; promotion code would carry the two names. *Fix:* a Masters table
mapping (institution, grade) → (institution, program, grade) or "finishes". **Q9.** Data migration: no. *Decided (18 Dec 2026):* each institution keeps a next-grade setting, which may name a grade at another institution or say the child finishes (Q9).

**DR-12 · Accounts assumes exactly two institutions.**
"The other institution" is the first other institution with books, by name (`lib/db/books/add.ts:46-55`, marked
"shortcut: … a third needs a picker"); one "owed by / to the other institution" account each
(`m17_books.sql:207, 214`); reports net all "others owe us" against all "we owe others" (`lib/books/reports.ts:91-112`,
`lib/books/dashboard.ts:126-131`). *Goes wrong:* with a third institution, "paid for the other institution" reaches only
one of them, and the combined trial balance nets "A owes B" against "C owes A". *Fix:* pick the institution on the form;
net per pair through `book_party.other_id`. Data migration: no. *Second pass:* a transfer to "the other institution" pays off every "owed to the other" item whatever its party (`lib/books/forms.ts:271`). *Final check:* the combined reports merge the two institutions' accounts by key, or by type and lower-cased name (`lib/books/reports.ts:41-50`), so an account renamed in one institution splits its row.

**DR-13 · A salary month finalized before the books' go-live and paid after it posts nothing.**
`postSalaryMonth` returns no item for a date before go-live (`lib/workflows/books/people.ts:51-53`), the run stores a
null `item_id` (`lib/workflows/hr/finalize.ts:114-125`), and Paid posts only when there is an item (222-249). No form
pays off an opening "salaries to pay" item except an adjustment. *Goes wrong:* books go live 1 Jan; December is
finalized dated 31 Dec and paid on 5 Jan; the bank in the books stays too high and the opening item never closes, so
January's bank match and month close are stuck until the super admin writes an adjustment. (Graded High, not Critical:
the bank match catches it.) *Fix:* when a run has no item and is paid on or after go-live, post the payment against the
opening "salaries to pay" for that month. Data migration: no. *Second pass:* no Add form can pay "salaries to pay" at all (`lib/books/forms.ts`), so this will happen at every institution's go-live, not only at the edges.

**DR-14 · Books started with a past go-live date back-post fee money but not HR's.**
`startBooks` replays payments, cancels and refunds since go-live (`lib/workflows/books/start.ts:46-67`); advances
(`finalize.ts:269-271`), salary months and salaries paid in that gap are skipped. Go-live may be set up to 366 days back
(`books/setup.ts:144`). *Goes wrong:* an advance paid on 10 Dec, books set on 20 Dec with go-live 1 Dec: cash too high;
its later recovery is "unknown", so the salary expense is too low. *Fix:* replay HR's money too, or refuse a go-live
earlier than HR's newest money event. Data migration: no.

**DR-15 · Imported payments never post to the books, even when received after the books' go-live.**
`books/fees.ts:70` skips every imported payment; the import does not check the go-live date
(`lib/workflows/collection/import.ts:67-69`); the runbook allows the import after go-live
(`docs/runbooks/go-live.md:27-28, 242-243`). *Goes wrong:* a sheet receipt dated after go-live is real money in neither
the opening balances nor any entry; cash or bank in the books is too low. *Fix:* the import refuses, or posts, rows on or
after that institution's go-live; the runbook makes go-live follow the last sheet receipt. Data migration: no.

**DR-16 · A bus shared by both institutions is entered once per institution.**
remaining-portals §5 and R5: "entered in both"; seats counted over one institution's routes (§11); one tracking phone
linked to both records (§5.9). *Goes wrong:* a 30-seat bus shows "22 of 22" at Raiz Learning Centre while 15 more ride
for Raiz Global, 37 children with no warning; the supervisor gets two lists both starting at 1; a new driver entered at
one institution leaves the old driver's phone on the other's printed list. *Fix:* the bus, its crew, phone and trip times
are one common record; routes, places and fees stay per institution; seats are counted across both. **Q4.** Data
migration: no (not built). *Decided (18 Dec 2026):* one bus record with its crew for both (Q4); one pick-up order and one seat count per trip across both institutions' children; places, areas and fees stay per institution.

**DR-17 · Circulars have no year.**
The audience is the whole institution, chosen grades or chosen divisions (T5, remaining-portals §1.7). *Goes wrong:* a
"Grade 4" circular posted in March is matched after 1 April against the new Grade 4; last year's class loses it, the new
one sees old notices. *Fix:* store the year on the circular; resolve the audience against that year's enrolments, cut
off at a leaving date. Data migration: no (not built).

**DR-18 · Changes after re-registration do not reach next year.**
Y4 sets next year's area and transport at approval; a move "before April" is asked for "as during the year" and so
changes this year's enrolment only; P7's picker shows this year's months only; the sibling discount is checked only at
approval (Y6, §11). *Goes wrong:* approved in January for Baniyas, the family moves to Shamkha in February: 2028-29 keeps
Baniyas at the old rate and route; a child who stops in March is billed transport from April; Sara keeps 10% off after
her brother's next-year place is withdrawn, or never gets it when he re-registers after her. *Fix:* Transportation's
change workflow also looks at the later enrolment (applies the change before that plan's first payment, else raises a
Needs action); any change to a sibling's next-year place re-checks the discount the same way. **Q6, Q7.** Data
migration: no. *Second pass:* the result also depends on order: the first sibling approved cannot see the second's next-year place yet, and approving the second does not give the first the discount (`approve.ts:83-91`). *Decided (18 Dec 2026):* next year follows by itself (Q6) and the discount follows the sibling (Q7); after next year's first payment the change goes through Fee collection with a fee note written by the system, and an overpayment is handled like any other.

**DR-62 · A leaver's overpayment is shown but never booked.** When a last day falls inside a month already paid, the last
salary comes out below zero (`lib/payroll/index.ts:216`, `carried`); the last-salary page says more was paid than is due
and to ask the person for it (`app/(staff)/hr/staff/[id]/last-salary/page.tsx:175-177`), but Finalize posts only the pay
(`lib/workflows/hr/finalize.ts:113-115`) and nothing records the debt. *Goes wrong:* a teacher's last day is entered as 10
March after March was paid; the money owed back shows once on one screen and is in no Owed list in HR or Accounts. *Fix:*
when a last run ends below zero, post a "people owe us" item for the person in the employer's books (or keep an HR debt
while the books have not started). Data migration: no. *Decided (18 Dec 2026):* booked in the employing institution's books.

**DR-77 · Under ADR-049, one absence must reach two employments, and nothing designs it.** Leave hangs on the employment
(`staff_leave`, `hr.ts:256-286`), each institution's HR enters its own, and each counts its own holidays. *Goes wrong:* a
person employed by both is away unpaid for a day; Raiz Global's HR records it, Raiz Learning Centre's does not know, and
pays the day in full. *Fix:* record a leave once, on the person, with its dates and kind; each employment's draft applies it
under its own rules and holiday list; each HR sees the other's entries for that person and verifies its own part. Data
migration: part of DR-01. **Closed (18 Dec 2026):** one employer at a time (ADR-049), so an absence belongs to one employment.

### Medium

**DR-19 · A staff member's name and email are kept twice and drift.** HR edits `staff_member` only
(`lib/workflows/hr/staff.ts:186-189`); `user_profile.full_name` and the Supabase Auth email are never updated; refund and
HR mails go to the login's address (`lib/workflows/email.ts:100-108`), slips to the record's (143). *Goes wrong:* after
HR corrects an email, sign-in and role mails use the old one, slips the new one; "entered by" keeps the old name.
*Fix:* the HR record is the source: update `user_profile` and the Auth email in the same save, or refuse the change while
a login exists. Data migration: optional one-off resync. *Second pass:* HR's one-time join keeps the record's email even when it differs from the login's (`lib/workflows/hr/start.ts:40`), and role mails reach a leaver until the daily run because `staffWho` checks `is_active`, not the last day (`lib/db/email.ts:100-108`). *Decided (18 Dec 2026):* the person record is the source (ADR-049); either employing HR may correct it, and the change log shows who.

**DR-20 · Fee and class links are not tied to their scope in the database.** `fee_plan_line.fee_type_id`
(`admission.ts:83`), `fee_plan.grade_id` vs the enrolment's grade, `application.fee_plan_id` (351-353),
`enrolment.application_id` (226-228), `fee_type_amount.grade_id` (`m2_masters.sql:104-105`), `division.class_teacher_id`,
`email_send.institution_id`. *Goes wrong:* a future script or year-end copy writes a fee line with another institution's
or year's fee type, or a grade correction leaves the plan on the old grade, and nothing refuses it. *Fix:* composite FKs
where a unique key already exists (fee_plan has (id, institution, year)); a trigger for the fee type's institution and
year. Data migration: no (validate rows first). *Decided (18 Dec 2026):* `division.class_teacher_id` stays a plain link, since the teacher may be employed by the other institution.

**DR-21 · HR's links into the books and into its own rows are not tied to the institution.** `salary_line.staff_id` vs
the run's institution; `salary_paid.bank_from`/`hand_from`; `salary_run.item_id`; `salary_advance.item_id`;
`salary_part.leave_id`; `salary_advance_part.advance_id` (`m18_salaries.sql:97-107`); `book_party.staff_id`
(`m18_books_people_only.sql:4`; the migration `m18_books_people.sql:3-9` linked a login's parties in both institutions to
one record). The book lines themselves stay safe (composite FKs). *Goes wrong:* a finalize bug pays Raiz Global's
salaries from Raiz Learning Centre's account and HR shows the wrong figures. *Fix:* composite FKs with `institution_id`
added to `salary_paid` and `salary_line`; decide whether a staff party may point at another institution's record. Data
migration: yes (backfill from `salary_run`). *Second pass:* nothing in the database refuses a change of employer, and `salary_finalized()` and the advance checks follow the person's *current* employer (`m18_salaries.sql:118-124`), so a future transfer would move past advances and finalized months to the new institution; a trigger should refuse an employer change once `joined_on` is set. *Decided (18 Dec 2026):* a staff party points at the person, allowed across institutions; salary lines, runs, advances and paid rows tie to the employment and its institution, and an employment's institution never changes.

**DR-22 · Academic-year dates are free while the code assumes 1 April – 31 March.** No date checks
(`m0_skeleton.sql:3-10`, `lib/validators/masters.ts:214-233`); terms use fixed 1 April, 1 July, 1 September, 1 January
from the start year's digits (`lib/fees/terms.ts:10-14, 76-81, 111-114`, repeated at `lib/db/collection.ts:313` and
`lib/documents/receipt.ts:184`); the receipt year comes from the start date (`lib/db/numbers.ts:36`); dates can be edited
after money exists. *Goes wrong:* a year typed from 1 September gets April terms; two years with the same start year
issue the same receipt numbers and the unique index refuses every payment; editing a year in use re-terms past payments.
*Fix:* check start = 1 April and end = a year later less a day; no overlaps; no date edits once enrolments exist.
**Q10.** Data migration: no. *Decided (18 Dec 2026):* this replaces the fix above (Q10): the dates are data, per institution, with no overlap inside one; months, terms, due dates and the receipt year come from them; a date change is allowed unless it moves a billed month that has a payment or a tick (§10.4). Data migration: yes (terms' start dates and billed months get a place on the year; the fixed ten months of `lib/fees/terms.ts:17-20` go).

**DR-23 · Receipt numbers are unique across both institutions, not per institution.** `payment_receipt_no_unique`
(`lib/db/schema/collection.ts:93-95`); the import refuses a number the other institution used (`import.ts:78-107`).
*Goes wrong:* if Raiz Global's and Raiz Learning Centre's sheets both run "1001…", the go-live import is refused. Our own
formats cannot clash (`masters.ts:323-339`). *Fix:* unique on (institution, receipt number), or prefix imported numbers.
**Q16** (do the client's sheets overlap?). Data migration: yes if the index changes. *Second pass:* the import does not raise `receipt_no_start` itself (`import.ts:225-235`); until someone does, a new payment that reaches an imported number is refused. *Decided (18 Dec 2026):* unique per institution and receipt number (ADR-048); the import and the payment trigger stop refusing the other institution's numbers, and the format clash check goes.

**DR-24 · Credit-note numbers are unique per table, not across cancels and refunds.** `payment.credit_note_no` and
`refund.credit_note_no` are each unique (`collection.ts:82, 139`) but come from one counter (`money.ts:175, 413`).
*Goes wrong:* a counter reset or a bug gives a refund the number of a cancel's credit note; two tax documents share a
number. *Fix:* one issued-numbers table unique per (institution, kind, number), or a cross-table trigger. Data
migration: no (check first).

**DR-25 · A refund request can be decided twice, and can carry another institution.** No trigger guards its status
(the migration says so, `20261209104805_refund_requests.sql:33-34`); the check allows going back to pending once
`refund_id` is cleared; `institution_id` is a plain FK (25-26). *Goes wrong:* a bug sets an approved request back to
pending and it is approved again: a second refund; a mismatched institution lists it to the wrong accountant. *Fix:* a
trigger allowing only pending → approved or declined, once; a composite FK to the enrolment's institution. Data
migration: no (validate rows). *Second pass:* `refund_request` also has no year column, which the composite FK needs.

**DR-26 · A correction after approval re-prices a paid plan with no reason and no fee note.** `correctApplication`
never calls `recordPlanChange` (`lib/workflows/correct.ts:122-153`), unlike F2 (`collection/fees.ts:186, 204`). *Goes
wrong:* a grade corrected after AED 5,000 was paid changes the totals and the letter; F2's activity is silent, only the
audit log knows. *Fix:* require a reason and write the fee note when a payment exists. Data migration: no. *Second pass:* the letter is reissued with the new fees (reason "correction" skips the keep-fees-after-payment rule, `lib/documents/refresh.ts:25-40`), and the plan's lines get new ids (`freezePlan` deletes and re-inserts them), which breaks anything keyed to a line (DR-48). One reviewer graded this High; it stays Medium because the changed balance shows on F2.

**DR-27 · Roles hang on the login and are given only through the employer.** Giving a role from H3 needs staff
management at both institutions (`lib/actions/hr.ts:140-151`), effectively only the super admin (`admin_of_all` in
`staff-rules`); the coordinator has no staff management (`lib/authz` 93-100); no email means no login, no role, no class.
*Goes wrong:* Teachers §4.1 ("the coordinator gives the teacher role and invites") cannot be done as built. *Fix:* a
Teachers workflow that gives the teacher role at the teaching institution and invites through the HR record; decide
whether a teacher may have no login. Data migration: no. *Decided (18 Dec 2026):* a teacher has a login (a role lives on one); the Teacher role is given at the teaching institution by its admin in HR or by the coordinator through the teachers list, as drawn (ADR-049).

**DR-28 · After HR's start, a login cannot be joined to a record, and the guard accepts a bare name.** `confirmJoin`
refuses once started (`lib/workflows/hr/start.ts:19`) although `login.ts:47` tells the user "the super admin joins the two
in HR setup"; the trigger only checks a record with that login exists (`m18_start.sql:13`). *Goes wrong:* a super admin
who is also an employee, or an orphan login, never gets a My page or slips; a login whose only record is a bare name
passes as "has a record". *Fix:* a super-admin "link login to record" workflow; the trigger requires `joined_on is not
null`. Data migration: trigger only. *Second pass:* `saveStaffAccess` checks only that a record exists, not the last day (`masters.ts:466`), and `endLeavers` skips records already inactive (`leaving.ts:84`), so a leaver given roles again in Masters keeps them. *Decided (18 Dec 2026):* a role needs a person with a current employment at either institution (Q21: nobody signs in who is employed by neither institution, the super admin aside); a login with no role passes and opens My page, so taking off a person's last role is allowed (`lib/workflows/staff-rules.ts:43-44` refuses it today).

**DR-29 · A staff member who is also a parent has no design.** One email is one Supabase login; `staff_member` email is
unique (`hr.ts:103`); `loadAuthUser` refuses a login with no role or past the last day (`lib/auth/profile.ts:35-36`);
`bell_read` hangs off `user_profile`. *Goes wrong:* the family invitation collides with the teacher's login; once she
leaves staff she loses her child's fees and report cards. *Fix:* authorize the parent side from the family's login,
independent of staff roles and last day; define the family's login email. **Q2, Q12.** Data migration: no. *Decided (18 Dec 2026):* two logins, the staff one and the parent one, even with one email (Q2); the family login is the student's email (Q12).

**DR-30 · A child cannot come back in the same year; the workaround makes a second person.** One enrolment per student
and year (`admission.ts:249`); Withdrawn is final (`lib/workflows/transitions.ts:22`); choosing "new" on the form refuses
the existing number and issues another (`review.ts:151-155`). *Goes wrong:* withdrawn in October, back in January:
only as a new admission number, the same child twice. *Fix:* a re-admit workflow (withdrawn → approved, months
re-ticked) if the owner wants it. **Q8.** Data migration: no. *Decided (18 Dec 2026):* wanted (Q8): the withdrawn enrolment is reopened on the same plan (§10.4).

**DR-31 · Nothing can switch anything off.** No code writes `is_active` for institution, program, grade, area, fee type
or login (grep; `data-model.md:232` says masters are switched off that way). *Goes wrong:* a grade no longer taught
stays on the public form; a new institution is public as soon as a program is linked, before it has fees; a super admin
can be demoted but not switched off. *Fix:* switch-off on screen 10, and a new institution starts off. Data migration:
no. *Second pass:* rates, amounts and program links are hard-deleted (`masters.ts:70-73, 116-125, 139-142, 239-247`); clearing a tuition cell leaves that year's open forms unpriced with no warning.

**DR-32 · A change to a master or a person re-versions documents of every year and both institutions, in one
transaction.** `refreshDocuments` has no year filter (`lib/documents/refresh.ts:107-128`, "fine for a few hundred");
an officer of one institution saving a student re-issues the other institution's letter and cards (`students.ts:249`,
`approve.ts:145`). *Goes wrong:* a new letterhead in 2029 writes new 2027-28 letters, including for withdrawn and
completed students; with thousands of enrolments the save times out and rolls back. *Fix:* keep the rule (CLAUDE.md:
a changed printed detail gives every affected document a new version, the old ones kept) but take the refresh out of
the save: the save records what changed, and the refresh runs afterwards in batches (the daily run or a queue), so no
save times out. Leaving closed years or the other institution's documents unrefreshed would narrow that rule, so it is
the owner's decision (**Q17**), not a recommendation. Data migration: no. *Decided (18 Dec 2026):* this replaces the rule kept above (Q17): only the changing institution's documents of open years get a new version (an open year: its end date has not passed). The filter fixes built code, so it moves to stage 1.

**DR-33 · Money the system posted (advances, salaries paid, refunds) can be put right only by an adjustment entry.**
Reverse refuses these kinds and says "put right in HR" (`lib/books/kinds.ts:29-42`), but HR cannot undo a paid-out
advance or a Paid (`m18_salaries.sql:162-183`) and a refund is insert-only. *Goes wrong:* one recorded with the wrong
account or date stays wrong unless the super admin writes an adjustment. *Fix:* allow Reverse for these kinds with the
item checks, or give HR a "paid wrongly" path; at least change the wording. Data migration: no.

**DR-34 · A month can be closed on its own last day, before the day is over.** `over = to <= today`
(`lib/db/books/month.ts:146`); the close closes the remaining days as counted (`lib/workflows/books/month.ts:131-140`).
*Goes wrong:* closed on the morning of 30 November, that day's later cash moves to December, and a bank charge dated
30 November can no longer be entered. *Fix:* `to < today`. Data migration: no.

**DR-35 · A backdated start date can put a closed month into HR's draft.** A month with nobody in it closes
(`lib/db/hr/salaries.ts:391`); a record added later with an earlier start date makes it the next draft (63-66), and
finalizing it is refused (`books_month_closed`). *Goes wrong:* that institution's payroll is stuck. *Fix:* refuse a start
date inside a closed month, or let HR skip it. Data migration: no.

**DR-36 · Sums and order that only the app keeps.** Term entries per enrolment adding up (`data-model.md` §10
"invariants the application enforces"); carry pairs on one enrolment, opposite and next term (`collection.ts:234,
263-265`); day and month close order and conditions (`lib/workflows/books/day.ts:69-74`, `month.ts:106-144`); leave
without overlap (`hr/leave.ts:39-55`); `number_counter.last` never going down; leave and warnings "never deleted"
(data-model §14). *Goes wrong:* a bug writes a term-1 refund's entry to term 2; a stray future `day_close` blocks cash on
that day for good. *Fix:* deferred constraint triggers like `book_entry_balanced`; an exclusion constraint on leave;
append-only triggers where the rules say so. Data migration: no. *Second pass:* `number_counter`, `holiday` (deleted outright, `hr/leave.ts:114`) and `book_party` (no guard at all, so renaming a supplier renames it on old entries) have no trigger either.

**DR-37 · The audit trail can be truncated, and the app's database role can switch guards off.** No TRUNCATE guard on
`change_log`, `unlock_event`, `email_send` and six more (§7); the wipe script disables triggers inside its transaction
(`scripts/ops/wipe-test-data.ts:150-151`), so the role can; the retention exception lets a purge delete audit rows by
table, not by row (`email_send.sql:51-60`, `lib/workflows/retention.ts:88-102`). Production's database role is not
verified. *Goes wrong:* a stray `TRUNCATE change_log` erases the history silently; a bug in a purge's selection deletes
approved students' fee history. *Fix:* TRUNCATE guards on these tables; the retention trigger checks the row's subject
is gone; consider a separate role for the app without `ALTER TABLE`. Data migration: no. *Second pass:* the unguarded list also includes `document` (receipts, credit notes and refund letters), `staff_member` and `hr_list_item`. Locally the app connects as the table owner `postgres` (`.env.example:2`) and the wipe disables triggers through it (`wipe-test-data.ts:136-159`): the guards stop bugs, not hostile SQL.

**DR-38 · Drivers and bus supervisors are text on the bus, not people.** remaining-portals §1.2, §5.2 (history "in the
audit log", line 769). *Goes wrong:* a new driver is shown with the previous driver's licence and Emirates ID files
(personal data on the wrong person); "from when" is the typing date; if the school pays them, HR adds them separately
and nothing links. *Fix:* crew records owned by Transportation with dated assignments, or HR records if they are on the
payroll. **Q3.** Data migration: no. *Decided (18 Dec 2026):* the crew are Transportation's records (Q3); a school employee among them is a person with an employment and no role, linked from the crew record.

**DR-39 · The acting class teacher is not modelled.** T4; remaining-portals §4.3 ("holds no academic role") vs T4 ("holds
no class"); only a comment on `staff_leave.long_leave`. *Goes wrong:* written into `division.class_teacher_id`, the class
is lost when the leave ends, Teachers writes Admission's data, and HR changing the leave dates leaves the acting period
behind. *Fix:* a Teachers table (division, teacher, leave) taking its dates from the leave; ended by `endWork` and by
removing the leave. **Q13.** Data migration: no. *Decided (18 Dec 2026):* an acting teacher may also have a class of their own (Q13), so acting places do not count against one class per teacher.

**DR-40 · Removing a division is a hard delete.** `lib/workflows/divisions.ts:142`. *Goes wrong:* once timetables,
circulars and acting teachers point at divisions, a removal either fails on their FKs or leaves them dangling. *Fix:*
mark removed instead of deleting, or refuse while anything points at it. Data migration: no.

**DR-41 · A bus place has no stated scope or dates.** R3 "leaves Bus 1 after 30 November", R4 "starts in November", §5.4
"a skipped month keeps the seat", Y8 "same place in the order"; R2–R6 show no year. *Goes wrong:* the builder guesses;
this year's and next year's pick-up orders collide; the day's list includes a child who starts next month. *Fix:* a
place per enrolment (route, order); a day's list = place and that month ticked; order per route and year. Data
migration: no. *Decided (18 Dec 2026):* the pick-up order is per bus trip across both institutions; each place follows its child's enrolment and that institution's year.

**DR-43 · Year end cannot complete an enrolment still Approved (no class yet).** `approved` may become only enrolled or
withdrawn (`transitions.ts:18`); Y9 allows "2 approved, no class yet" on 31 March. *Goes wrong:* the 31 March run fails or
skips them. *Fix:* allow approved → completed at year end, or treat them on purpose. Data migration: no.

**DR-44 · Absences against holidays added later.** T8 "recorded as absences … nobody types them again"; blueprint §5 says a
new holiday stops counting. *Goes wrong:* absence rows made for an approved request still count a holiday added after.
*Fix:* count school days when reading, or have adding a holiday clean the rows. Data migration: no.

**DR-45 · "Raiz Global's transport price = Raiz Learning Centre's" is not enforced.** `transport_rate` is per institution
(`masters.ts:118-137` in the schema). *Goes wrong:* the two price lists drift apart. *Fix:* one area price list for every
institution, or a check that they match. **Q5.** Data migration: no. **Closed (Q5):** separate price lists per institution are the rule; nothing to fix.

**DR-46 · Money documents for an old year's debt, issued in the new year, take the old year's number series.**
`collect.ts:188-193`, `money.ts:175-180, 413-418`, `numbers.ts:36`, `terms.ts:10-14`. *Goes wrong:* in May 2028 a payment
for a 2027-28 debt prints "RLC-T3-2027-0412" while "RLC-T1-2028-0003" already exists: two series grow at once and numbers
no longer follow issue dates. *Fix:* decide with the accountant whether numbers follow the issue date's year (and whether
the tax authority minds). **Q11.** Data migration: no. *Decided (18 Dec 2026):* Q11: the series of that institution's year containing the day the money is received; credit notes and refund letters, the day they are issued (§10.4 item 10). It also covers money taken before the year starts, which comes with the first real receipts, so it is in stage 1.

**DR-47 · Who owns the fee plan is not enforced.** Blueprint §3: Admission until the first payment, then Fee collection;
the guard test lets both write the plan tables at any time (`lib/__tests__/guards.test.ts:153`). *Goes wrong:* an
Admission path edits a paid plan without a fee note (DR-26 is one). *Fix:* extend the guard test, or a database check on
frozen plans with payments. Data migration: no.

**DR-48 · Store will need stable keys the fee plan does not have.** Plan lines are deleted and re-inserted on a correction
(`lib/workflows/fees.ts:156, 162, 218`); fee types are known only by name per institution and year; the money ledger is per
term, not per line (`term_entry`). *Goes wrong:* a uniform distribution tied to a fee line breaks on a correction; "is
the uniform paid" has no exact answer. *Fix:* key Store on (enrolment, fee type); add a stable code to fee types (carried by
the year copy); get the client's "paid" rule. Data migration: no. *Second pass:* the 'Store' expense account is seeded with no key (`m17_books.sql:220`), so a Store posting cannot find it by key.

**DR-49 · Year end's own records are not in the blueprint's table list.** The re-registration answer (who said so, how,
last reminder: Y3, Y5), the "stays in the same grade" mark (Y2), and next year's address held until 1 April (§11, P11)
have no §5.1 row. *Goes wrong:* built ad hoc, or the address overwrites this year's at once. *Fix:* add them to §5.1 with
their keys (student, target year). Data migration: no. *Decided (18 Dec 2026):* held until that institution's next year starts.

**DR-63 · Nobody ever becomes Alumni, and an alumnus cannot come back.** No code writes `alumni` (grep: only the enum and
`transitions.ts:25`), so a Completed enrolment leaves the person Active; `STUDENT_MOVES.alumni` is empty and approval
refuses a returning alumnus (`approve.ts:102-103`), while remaining-portals §11 says "that rule changes". *Goes wrong:* a
child who finished Grade 9 still counts as an active sibling, so a younger sibling gets the 10% discount
(`review.ts:350-352`); once year end does mark alumni, a child who comes back is refused. *Fix:* the 31 March run marks the
person Alumni when no later enrolment is open; approval allows alumni → active on re-registration (blueprint §5.1 plans
the second). Data migration: no. *Decided (18 Dec 2026):* the run at each institution's year end.

**DR-64 · Accounts finds a person by typed name.** `personNamed` takes the first staff member whose name matches
(`lib/workflows/books/party.ts:70-73`), for every typed "who" on an Add form (`entries.ts:19`) and on the opening list
(`setup.ts:43`). *Goes wrong:* two staff with the same name, or a supplier with a staff member's name: the bill or the
debt lands on the wrong person, and Finalize then recovers the wrong person's opening debt. *Fix:* pick a staff member
from a list by id; keep typed names for outside parties only. Data migration: no. *Decided (18 Dec 2026):* pick the person; for salary items, the employment.

**DR-65 · An advance paid before the books started is counted in two places.** HR's owed amount for an advance with no
book item is "paid out less taken back" (`lib/db/hr/salaries.ts:109`); the books hold the same debt as a separate opening
"people owe us" item, which Finalize draws down (`lib/workflows/hr/finalize.ts:36-49`); nothing links the two. *Goes
wrong:* the person repays in cash and Accounts records "Money back from a person" against the opening item, while HR
still deducts the advance from the salary: the person pays twice, and the books count the deduction as an unknown
recovery (salary expense too low). *Fix:* link the opening item to the advance (`salary_advance.item_id`) when the
opening list is saved, and let HR read what is left from the item. Data migration: no.

**DR-66 · A receipt from before the books' go-live, cancelled after it, issues a credit note and posts nothing.**
`books/fees.ts:132` skips cancels of payments from before go-live (and imported ones); the credit note is issued
(`money.ts:407-435`); the VAT summary leaves out opening VAT (`lib/db/books/reports.ts:33-37`). *Goes wrong:* the credit
note's VAT reduction never reaches the VAT summary used for the return, and the money paid back is in neither cash nor
bank. Nobody is told. *Fix:* post the VAT and money parts of such a cancel on its own date, or refuse it with a message to
settle it by hand. Data migration: no.

**DR-67 · One online payment for children of both institutions cannot be settled.** A Nomod payout is settled within one
institution's books (`lib/workflows/books/settle.ts:10-20`), and blueprint §5.1 lets a family pay for several children
at once. *Goes wrong:* a family pays for a Raiz Global child and a Raiz Learning Centre child together; the payout reaches
one bank, and the other institution's "on its way" item can never be settled. *Fix:* one Nomod payment per institution,
or a settle between the institutions. **Q14.** Data migration: no (not built). *Decided (18 Dec 2026):* Q14: one Nomod account per institution, and a family pays each institution separately; the settle-between option is dropped.

**DR-68 · Transport months and lines can still change outside Transportation.** F2 adds and changes transport lines
(`lib/workflows/collection/fees.ts:169-176`) and a withdrawal unticks transport months directly
(`lib/workflows/students.ts:110-114`); remaining-portals §5.5 says only Transportation once it is live, but blueprint §5.1
locks only the area. *Goes wrong:* F2 stops a child's transport while the bus list still has them, or the reverse. *Fix:*
widen the §5.1 row to transport lines and months; F2 and withdrawal call Transportation's workflow. Data migration: no.

**DR-78 · Programs, grades and areas are shared masters.** `institution_program` links a program to any number of
institutions (`masters.ts:81-92`; "which institutions run each program", `lib/workflows/masters.ts:355-371`), `program.name`
and `area.name` are unique across both (`masters.ts:77, 114`), one institution's Transport screen adds to the one area list
(`lib/workflows/masters.ts:233-236`), and the public form lists every area for both (`lib/db/admission-options.ts:55-59`).
`masters.manage` is one action for both. *Goes wrong:* a program linked to both shares its grades; a grade renamed for one
institution re-versions the other's letters (against Q17); a parent of one institution picks an area priced only at the
other. *Fix:* program and area get an institution; grade follows its program; names unique per institution; the form lists
the chosen institution's areas. Data migration: yes (backfill an institution on each row; a program run by both is split).

**DR-79 · Years per institution need keys that tie every row to its own institution's year.** Once each institution has
its own years (Q10, ADR-048): `academic_year.label` is unique across both and one row is current for all
(`masters.ts:24, 30-32`); eight tables point at a year by id alone (`tuition_rate`, `transport_rate`, `fee_type`,
`division`, `enrolment`, `application`, `fee_plan`, `number_counter`); `enrolment_student_year` (`admission.ts:249`) no
longer stops one child having two enrolments over the same months, one at each institution; the import finds its year by
label (`lib/workflows/collection/import.ts:129`). *Goes wrong:* a Raiz Global row points at Raiz Learning Centre's year,
which sets its terms and receipt series; a child is billed by both for the same months. *Fix:* `academic_year` gets an
institution, a unique (institution, label), and no stored current year (it is worked out from the dates, §10.4 item 15); composite foreign keys to
`academic_year(id, institution_id)`; a check that a student's enrolments never overlap in dates. Data migration: yes.

**DR-80 · An accountant writes the other institution's books without a role there.** "Paid for the other institution"
and a transfer to it post the matching entry in the other's books (`lib/workflows/books/entries.ts:41-78`), as drawn
(remaining-portals §2.7 case 4), but the action checks `accounts.use` only where the user works (`lib/actions/books.ts:91`).
*Goes wrong:* under ADR-048 each institution's books are its own; Raiz Global's accountant puts an expense and a debt into
Raiz Learning Centre's books, and its accountant first sees it in a report. *Fix:* keep the posting, and show it on the
other institution's dashboard as "entered by the other institution" to check; refuse it when that month is closed there.
Data migration: no.

### Low

**DR-42 · No written rule for which office may act on a family across institutions.** P11 "either institution's office
can answer"; Y5 "Raiz Global's list … Raiz Learning Centre approves"; `authorize()` works per institution grant.
*Goes wrong:* Raiz Global's officer changes a phone, which makes Raiz Learning Centre cards, or answers for a parent and
so creates a Raiz Learning Centre form: either refused, or the scope check is loosened ad hoc. *Fix:* a rule (may act on a
family when granted where it has a current or owing enrolment) listed in blueprint §5. Data migration: no. *Second pass:* after a KG-2 child moves to Raiz Learning Centre, Raiz Global's officer can still change the shared record (health, area, parents) that Raiz Learning Centre uses, because the check is the old enrolment's institution and the save writes the person (`lib/db/students.ts:26-32`). **Q18.** *Decided (18 Dec 2026):* now Low (Q18): the first institution's office may change the child's person and family details while the child has an enrolment or an unpaid balance there, never the other institution's enrolment facts (area, transport, pick-up).

**DR-50 · The sibling link is one-way and a child can name itself.** One `application.sibling_student_id`
(`admission.ts:347`); no check that the sibling's number differs (`review.ts:337-363`). *Fix:* refuse self; keep the link on
the family once DR-05 exists.

**DR-51 · The receipt start number applies to every year.** `numbers.ts:23-30`: raised after the import, 2028-29 starts
there too. *Fix:* document it, or a start per year.

**DR-52 · Leftover role values.** `user_profile.role` kept old values with no check (`roles_per_institution.sql:5-9`);
`staff_access.role` accepts `super_admin`, which `holds()` ignores. *Fix:* null the old values, add both checks. Data
migration: yes (an update).

**DR-53 · Cascades and SET NULL to change.** guardian ← student; book_account, hr_list_item, hr_setting, holiday ←
institution (against data-model §5.8); `SET NULL` on HR "who" columns makes deleting a login fail on the fixed-row
guards (`m18_salaries.sql:96, 128`). *Fix:* NO ACTION for these; HR "who" columns without FK, like the audit log's actor. *Second pass:* `book_account` has an UPDATE guard and no DELETE guard, so deleting a mistaken institution would remove its chart of accounts silently (no screen deletes an institution today).

**DR-54 · Hard-coded names and constants.** `institutionTone` by name (`lib/institutions.ts:9`); brand names in the layout,
AuthShell, StaffNav, apply page; `IMPORT_YEAR = "2027-2028"` (`import.ts:11-12`, one-shot); the term dates repeated outside
`terms.ts`. *Fix:* tone in Masters; one source for term dates.

**DR-55 · The appraisal year is a calendar year; leave and holidays run April to March.** `lib/workflows/hr/appraisals.ts:20`
vs `lib/hr/days.ts:44-48`. *Fix:* use the school year. *Decided (18 Dec 2026):* the employing institution's academic year, from its stored dates.

**DR-56 · Leaving writes other portals' rows and drops context.** `endWork` writes `staff_access` and `division` directly
(`leaving.ts:17-25`), not through their owners; an open teacher appraisal moves to HR silently
(`lib/hr/appraisal.ts:11-16`); nobody tells the coordinator of the empty class; a leaver can get role mails until the
daily run (`email.ts:107`). *Fix:* call the owners' functions; a bell item for the coordinator; skip leavers in role mails.

**DR-57 · Small gaps in the drawings.** Health is four fields on the drawings, one text in the record
(`admission.ts:181`); the parent's map shows a pick-up pin but `pickup_point` is text (**Q15**); circulars' "new until
opened" needs a read row per circular, the bell has one "read up to"; the leaving certificate's number series has no year. *Decided (18 Dec 2026):* Q15: the parent sets a map pin and the transport coordinator verifies it; until then the bus list marks it not verified (stage 3).

**DR-58 · Small books gaps.** Joining a login to its record can leave a person's party, and an opening debt, on the old
name-only record (`lib/workflows/books/party.ts:40-52`); `pair_id` has no FK. (The receipt from before go-live
cancelled after it is now DR-66, graded Medium.)

**DR-59 · Test gaps.** No test checks grants or TRUNCATE guards (`tests/int/audit.test.ts:78-97`); "every write path sets
an actor" matches only `db().insert|update|delete` (`guards.test.ts:62-70`), not raw `execute` or `lib/db`. *Second pass:* the ownership scan misses `sql.raw` and scripts, `COLLECTION_MAY` allows the whole `document` table rather than the money kinds (`guards.test.ts:163`), and `tests/int/audit.test.ts` checks that an `audit_%` trigger exists, not that it is enabled.

**DR-60 · F2 saves do not check the enrolment's status.** A completed year's fees can be changed
(`collection/fees.ts:26-61`); whether that is intended is not verified.

**DR-61 · The documents disagree with the code.** See §9.

**DR-69 · A withdrawal leaves money loose ends.** Withdrawing (`lib/workflows/students.ts:124-167`) leaves pending refund
requests open, still approvable, and shows no balance; blueprint §5 lists the refund among a withdrawal's results.
*Fix:* close or flag pending requests and show what is owed or due back at withdrawal.

**DR-70 · One holiday list for staff and students.** `holiday` is one list per institution (`hr.ts:230-247`), and Teachers
counts student absences against it (T9). A training day (staff work, no school) or a holiday for students only cannot be
expressed. **Q19.** **Closed (Q19):** one holiday list per institution serves staff leave and student absences.

**DR-71 · Facts the drawings show that nothing stores.** The date a student's status changed (Y9 "Alumni from 31
March"); a class teacher's "since" (T3); the family on `email_send` (remaining-portals §10.2 logs reminders on the
family); a re-registration form must fill columns that mean nothing for a returning child (`previous_school` and
`completed_class` are required, `admission.ts:326-327`). Blueprint §5.1's "one payment per child" must read one payment
per enrolment, since a payment names one year (`collection.ts:58-80`). *Fix:* add them to §5.1 before those portals are
planned.

**DR-72 · Schema housekeeping.** Audit rows of tables with no `id` carry a null `row_id` (`m0_audit_rls.sql:73`:
`number_counter`, `institution_program`, `fee_type_amount`, `salary_paid`, `staff_salary_allowance` and others); nothing
makes only one institution "main" (`masters.ts:50`); `document.kind` and `email_send.kind` are not tied by a CHECK to the
columns they need; every opening of the bell writes an audit row (`bell_read` is audited). *Fix:* small checks, and fall
back to the key columns in `audit_row`.

**DR-73 · A Super Admin can be locked out by a last day.** `loadAuthUser` refuses a login past its record's last day,
Super Admins included (`lib/auth/profile.ts:36`); `removeStaff` refuses a Super Admin (`leaving.ts:34-36`), but nothing
stops a person who has a last day becoming one. *Fix:* refuse that grant, or leave Super Admins out of the last-day check. *Decided (18 Dec 2026):* a Super Admin stays outside the employment rule: their login never ends with an employment (ADR-046). Still to build.

**DR-74 · A person's whole pay goes to the employer's books.** Finalize posts the salary to the employer only
(`finalize.ts:114`), even for someone who also works for the other institution; there is no recharge between the books.
**Q20**, tied to Q1. *Decided (18 Dec 2026):* each employment is paid by its own institution's books (Q1); work for the other institution is a planned Accounts entry, designed with the owner when first needed (Q20). *With one employer at a time* nobody is paid by both; a charge for work done at the other institution through a role is the planned Accounts entry.

**DR-75 · Go-live loose ends in the books.** If go-live falls mid-month, an advance paid out after go-live but recovered
in a salary month dated before it leaves its item open (`people.ts:53`; `finalize.ts:164-167`); the wipe deletes the
books' directors and keeps the test accounts, which the runbook does not say (`wipe-test-data.ts:177`; `go-live.md` B9);
the books' go-live date can never change (`books_no_change`), so a wrong date needs a wipe. *Fix:* say all three in the
runbook; date such a salary at go-live.

**DR-76 · HR's one-time join leaves leftovers.** A class-teacher name can be joined only to a record of the same
institution (`lib/workflows/hr/start.ts:51`), and choosing "none" leaves the inactive name on its divisions (47-49).
*Fix:* clear or re-point those divisions at the join.

**DR-81 · Policies held once for both institutions.** The 10% sibling discount (`lib/fees/index.ts:18`), VAT at 5%
(`lib/fees/terms.ts:198-206`), the books' financial year from 1 April (`lib/books/dates.ts:15`), one mailbox and reply-to
for both (`lib/env.ts:18`, `lib/email/mailer.ts:40-43`), and the same default admission number format, so both draw one
series (`lib/db/review.ts:97-127`). *Fix:* per-institution settings when they first differ; refuse an identical admission
format, as receipt formats are refused today; a second mailbox when the client has one. *Decided (18 Dec 2026):* the
books' financial year is a setting per institution in Accounts Setup, 1 April by default (§10.4 item 1); the admission
format is each institution's own and an identical one is refused; the sibling discount, the VAT rate and the mailbox
stay held once until the two first differ.

**DR-82 · The ADR-049 split leaves some staff details unplaced.** The ministry number and IBAN (`hr.ts:120-121`), a visa and
work permit (issued per employer, `staff_file`), the expiry mails (`staff_expiry_mail` is keyed on the staff record, so
the second employer's HR would never be told, `hr.ts:531-547`), and the storage folders `staff/<id>/`
(`lib/workflows/hr/staff.ts:92, 105`). *Fix (the lead's call):* the person keeps name, Emirates ID, passport, photo and
IBAN; the employment keeps the contract, ministry number, visa, work permit, warnings and expiry mails.

---

## 9. Documents against code

To fix in the documents (no code change), each found by at least one reviewer:

- **CLAUDE.md** "receipt and credit-note numbers are gap-free per institution": they are per institution, kind **and
  academic year** (ADR-027, `number_counter` key).
- **data-model.md**: "created_at / updated_at on every table" (false); "ON DELETE RESTRICT by default" (NO ACTION, plus the
  cascades in DR-53); §5.6 append-only "by REVOKE" (by trigger) and its retention list omits `email_send`; §3
  `user_profile.role` lists 3 roles (the enum has 7); §3 `staff_member` still "Phase 1 class teachers, no login"; §3
  `document` unique (enrolment, kind, version) is partial (letters and cards only); `fee_plan_line` unique (plan, kind)
  holds for tuition only, transport is unique by (plan, area); §10 payment modes lack `cheque`; §10 `document_print`
  columns are `printed_by`/`printed_at`; credit notes "unique across institutions" (per table, DR-24); §5.5 "money ≥ 0"
  (book lines, salary lines, arrears and term entries are signed); §14 "never deleted" for leave and warnings (no
  trigger); line 216 "withdrawing is safe, one enrolment per year" (DR-06); line 537 officers act on fees only before a
  division (changed 7 Dec 2026); line 656 "a person works for one institution" (roles and classes in both); line 232
  masters switched off by `is_active` (no code, DR-31).
- **blueprint.md**: §2 HR "drawing approved" (built); §3 staff "two separate lists, D2" (merged in M18); §3 fee plan
  "Admission until the first payment" (closes at approval); §4 "email to parents, Phase 2 slice 6" (built); §1 Accounts
  as a cash book (full books, ADR-042); §5 the staff row omits ending the class when the role goes (DR-03); §5 the year
  end on "1 April" without alumni and the certificate (drawings: 31 March, with both); §4 phone sign-in for parents and
  driver logins (drawings: email and password; drivers have no login); §3 "the admins give roles" (Teachers: the
  coordinator gives the teacher role).
- **remaining-portals.md**: §2.3 "Profit kept from earlier years" is an account (worked out on read); §2.6 Paid lowers
  salaries to pay (not when the run has no item, DR-13); §2.13 "both institutions" (DR-12); §1.2 "making inactive ends the
  login the same moment" (the day after the last day); §1.4.2 leave by the teaching institution (DR-04); §4.3 vs T4 on
  long leave (DR-39); §1.6 vs §1.7 on read state.
- **decisions.md**: ADR-046 point 4 names a `staff_document` table (never built; snapshots on `salary_line` and
  `appraisal`); ADR-047 §4 login refused "from their last day" (from the day after); ADR-042 point 3 omits the expense
  posted at Finalize.
- **Second pass, more of the same.** data-model: `document` is described with letters and cards only (receipts, credit
  notes and refund letters exist); the counter is taken by "update … returning" (line 434 and ADR-027; it is "insert …
  on conflict"); §11 `email_send` omits `salary_line_id` and `institution_id`; §14 "only `lib/workflows/hr` writes these
  tables" (Masters writes `staff_member` names, `masters.ts:508, 513`); §3 a class teacher is "an active staff member of
  the division's centre" (the code accepts anyone holding Teacher there, whatever their employer); a party in one
  institution's books may point at the other institution's staff record, which §13 and §14 do not say. decisions.md:
  ADR-008 says the QR holds the admission number (plain-text lines since 8 Dec 2026). blueprint.md: §5.1's roles row lists
  Parents while saying parents are not a role; §5 shows a new class at once, Y7 from 1 April; the area has two writers by
  state (the office without the bus, Transportation with it) against §3's one owner. remaining-portals.md: §10.4.7
  "nothing happens by itself" against Y9, which completes the year; §1.4.3 holidays "per institution and year" with
  weekends (no year column; Saturday and Sunday are hard-coded); §2.7 case 4 "its accountant picks the account it
  reached" (choose-account refuses To-check items that are not receipts, `day.ts:139`; the working path is a Transfer);
  §2.9 "a salary never meets a closed month" (DR-35). M18 plan line 32: "Remove, then Make active again" for a change of
  employer (it keeps the employer, DR-01).
- **Final check (18 Dec 2026).** `blueprint.md` and `remaining-portals.md` were corrected to the owner's answers, ADR-048
  and ADR-049 in the same change as this report. `data-model.md` describes the schema as built and changes with each
  stage; what it will say then: years, programs, grades and areas per institution (lines 38-47); documents re-versioned
  only for the changing institution's open years (268-283); receipt numbers unique per institution, no format clash
  (400-423); months and terms from the year's dates (410, 452-454, 565); the receipt series of the year the money is
  received (466-467); a person with one current employment at a time, salary lines, leave and the rest on the employment (659-680).
- **HR wireframe H3** shows "Employed by" inside the lockable Job box; the code makes it unchangeable (see DR-01).
- **M18 plan** decision 2 "all keyed by institution" (leave, salary, files, appraisals are keyed by person) and
  "appraisal_mark" (stored as JSON).

---

## 10. Questions for the owner

Business decisions the audit cannot make. Each names the finding it settles.

| # | Question | Finding |
|---|---|---|
| Q1 | Can one person be employed by both institutions at once, move from one to the other, or be paid by both? If yes, salary and leave belong to each employment; if no, a transfer is still needed. | DR-01 |
| Q2 | A staff member who is also a parent: one login with both sides, or must the family use another email? | DR-29 |
| Q3 | Are drivers and bus supervisors on the school's payroll (HR), or outside staff known only to Transportation? | DR-38 |
| Q4 | May one bus be one record shared by both institutions, with routes, children and fees kept apart? | DR-16 |
| Q5 | One area price list for every institution, or may prices differ? | DR-45 |
| Q6 | A family that moves house or stops the bus in February or March, after re-registering: should next year follow by itself? | DR-18 |
| Q7 | If a sibling's next-year place is withdrawn, does the other child lose the sibling discount (and gain it if the sibling re-registers later)? | DR-18 |
| Q8 | Can a child withdrawn during a year come back in the same year, and on which fee plan? | DR-30 |
| Q9 | Will a future institution continue after Grade 9, or run its own KG feeding Grade 1? | DR-11 |
| Q10 | Will every future institution run April to March? | DR-22 |
| Q11 | (For the accountant) A payment in May 2028 for a 2027-28 debt: receipt number in the 2027 series or the 2028 one? | DR-46 |
| Q12 | Which email on the form is the family's login: the form's required email, the mother's, the father's? | DR-05, DR-29 |
| Q13 | May an acting class teacher already have a class of their own? | DR-39 |
| Q14 | One Nomod account for both institutions, or one each? (One payout mixing both institutions' money would need splitting.) | drawings §8, P13 |
| Q15 | The parent's map shows a pick-up pin: who sets it for each child, or does the pin go? | DR-57 |
| Q16 | (For the client) Do Raiz Global's and Raiz Learning Centre's receipt sheets use overlapping numbers? | DR-23 |
| Q17 | When a printed detail changes (a new letterhead, a child's name), should letters and cards of closed years and of the other institution get a new version too, as the rule says today, or only open years' documents of the institution that changed? | DR-32 |
| Q18 | After a child moves to the other institution, may the first institution's office still change the child's record (health, area, parents)? | DR-42 |
| Q19 | One holiday list for staff and students, or separate ones (a training day: staff work, no school)? | DR-70 |
| Q20 | If a person works for both institutions, should the other institution pay its share of the salary (a recharge between the books)? | DR-74, Q1 |

### 10.1 The owner's answers, 18 Dec 2026

**The rule that comes first (ADR-048).** The two institutions are separate in everything. They share many things today,
but every master, year, price, number series, account, payment provider, document and staff employment belongs to one
institution; nothing is made common because it is the same today, since what is common breaks later. A human stays one
person (a student with one admission number, a staff member) with a separate record under each institution they belong
to.

| # | Answer | What it settles |
|---|---|---|
| Q1 | First: a person may be employed and paid by both. Changed the same day, following the client: **one employer at a time, the history kept.** | DR-01: split the person from the employment, one current at a time; salary, leave, advances and slips hang on the employment; DR-77 closed. |
| Q2 | Kept separate: the same email may be used, but the staff login and the parent login are two logins. | DR-29: the parent side never depends on staff roles or a last day. One email is one account in Supabase Auth, so the parent's account is held under an internal address Raiz makes. The parent types their own email on the Parents sign-in page and the server finds the account; invitations and password mails go by Raiz's own mailer with a link from `generateLink`, as `createStaffWithLink` does, so `email_exists` never arises. The stage 4 plan proves it first, with one email holding both logins. |
| Q3 | Outside staff. Some may be the school's own: they go on the staff list with no role (HR may invite a My-page login, ADR-049). | DR-38: drivers and supervisors are Transportation's records; a school employee among them is linked to the staff record. |
| Q4 | Yes, one bus record shared by both institutions, confirmed when asked again: the rule's one exception. | DR-16: one bus record; each institution keeps its own children, places and fees on it. |
| Q5 | The same today, but they may differ: kept separate. | DR-45 closed: one area price list per institution. Copy fees stays a one-off tool a person starts; afterwards the two are independent. |
| Q6 | Yes: after a child re-registers, a change of area or a stop of the bus this year changes next year's place by itself. | DR-18. |
| Q7 | Yes: the other child loses the discount, and gains it if the sibling re-registers later. | DR-18. |
| Q8 | Yes, a child may come back in the same year, on the same fee plan. | DR-30: the withdrawn enrolment is reopened, not a new person or plan. |
| Q9 | Yes: which grade comes next, and at which institution, is a setting each institution keeps. | DR-11. |
| Q10 | April to March today, but never assumed: any dates can be set, and changed. | DR-22: the year's dates are data and every month, term and due date is worked out from them; with the rule, each institution has its own years. |
| Q11 | The receipt follows the year in which the money is received. | DR-46: a payment in May 2028 for a 2027-28 debt takes the 2028-29 series. |
| Q12 | The student's email (the form's required email). | DR-05, DR-29: it is the family's login. |
| Q13 | Yes: an acting class teacher may or may not have a class of their own. | DR-39. |
| Q14 | One each: each institution adds its own Nomod account, even if one is used today. | DR-67: a payment never crosses the two institutions. |
| Q15 | The parent places the pick-up pin (they know the place); the transport coordinator verifies it. | DR-57. |
| Q16 | Maybe; they are different institutions. | DR-23: receipt numbers unique per institution, by the rule. |
| Q17 | No: only the institution whose detail changed gets new versions. While the app is built the owner may ask for both; in production one institution's change never touches the other's. | DR-32. Closed years: left to the lead, who keeps them as they were (they record what was issued then). |
| Q18 | Yes. | DR-42: the first institution's office may still change the child's record after the move. |
| Q19 | One list: Raiz records leave and absences, not attendance, and neither counts a holiday. The client has no holiday list yet. | DR-70: one holiday list per institution (HR's) serves staff leave and the Teachers portal's student absences. |
| Q20 | Yes, but never worked out from a role at the other institution: it is planned on its own. | DR-74: each person is paid by their one employer (Q1); work done for the other institution is charged by a planned entry in Accounts. |

### 10.2 Asked again, answered the same day

Q4, Q6, Q9, Q15, Q19 and Q17's closed years were asked again more plainly on 18 Dec 2026 and answered the same day (the
rows above). No question of this audit is open.

### 10.3 Staff, roles and logins (agreed 18 Dec 2026, ADR-049)

The owner asked how staff, roles, logins and salary fit, since a person is paid as a person, works through roles that
may span both institutions, and may have no role at all. Agreed: four things kept apart, and one employer at a time
(the client's rule, which the owner chose over two employers once their cost was clear).

1. **Person:** the human, one for the whole group: name, Emirates ID, contact, documents. One Emirates ID is one person.
2. **Employment:** the person at one institution, kept by its HR: job, joined, last day, contract, salary, allowances,
   leave, advances, appraisals, warnings, salary lines and slips, paid by that institution's books. **At most one is
   current**, held by the database; a move to the other institution or a re-hire ends one and starts another, and each
   keeps its own history.
3. **Login:** optional and the person's, never an institution's; the parent login is separate (Q2). A staff member with a
   role signs in to their work and their own page. One without a role is invited from the HR portal, and the login opens
   only My page. A login needs an email, stays through a move, and ends on the last day of the person's employment (their
   last slip still comes by email).
4. **Roles:** per login and institution, given there by its admin or, for Teacher, by the coordinator through the
   teachers list. A role does not need an employment at that institution (a teacher employed by Raiz Global may teach at
   Raiz Learning Centre); roles end with the employment, and on a move the old institution's are taken off unless its
   admin keeps them. Salary never follows a role (Q20).

My page shows the current employment's slips, leave, appraisals and warnings, and the slips of earlier ones. What this
changes in the code: a login with no role is refused (`lib/auth/profile.ts:35`), and HR gives no login without a role
(`lib/workflows/hr/login.ts:1`); both change. It settles DR-01 and closes DR-77; DR-02, DR-19, DR-27, DR-28 and DR-73 are
settled with §10.4 and §10.5.

### 10.4 Decided by the lead, 18 Dec 2026

What the answers left for a builder to guess, settled here so the plan does not have to (technical, within the answers).

1. **Year dates (Q10, DR-22).** Each institution's year holds its dates, its terms' start dates and the months it bills,
   filled with today's pattern and changeable. A change is refused only when it would move a billed month that already
   has a payment or a tick. The books' financial year is a separate setting per institution, 1 April by default.
   A term starts on its first billed month (Term 2 on 1 September today); the months between terms count to the next
   term, as `termOf` does today (Term 2 from 1 July).
2. **Masters per institution (ADR-048, DR-78, DR-79).** Years, programs, grades and areas get an institution. A shared
   bus's stops are places on the bus; each child's place points at its own institution's area. Copy fees stays a one-off
   tool; the copies are independent.
3. **Re-versioning (Q17, DR-32).** A change made at one institution re-versions only its own documents of open years
   (an open year: its end date has not passed), a person-level change included; the other institution's documents follow
   the next time its office saves that child.
4. **Staff details (ADR-049, DR-02, DR-19, DR-82).** The person: name, Emirates ID, passport, photo, contact, IBAN (not
   unique). The employment: job, contract, ministry number, visa, work permit, salary, leave applied, warnings,
   appraisals, expiry mails. The HR of the person's current employment corrects the person; the change log shows who.
   Add staff finds an existing person by Emirates ID or name: one employed now by the other institution is not added
   (a move starts there, H5), one who has left gets a new employment. It shows only whether and where the person is
   employed, or when they left; nothing else of the other institution's record.
5. **Leave and appraisal across institutions (DR-04).** A leave belongs to the person's current employment and counts
   its institution's holidays; HR enters any leave and the coordinator or institution admin where the person
   teaches enters a teacher's, as drawn; the employing HR verifies it; a coordinator where the person teaches
   sees it. An appraisal belongs to the employment and its HR; the coordinator where the person teaches may fill it. One
   class per teacher per year is counted per institution.
6. **Roles (ADR-049, DR-27).** A role is given at an institution by whoever may give it there: its admin in HR, or the
   coordinator adding the person to the teachers list, as drawn. A role-holder without a login is invited then.
7. **The shared bus (Q4, DR-16, DR-41).** One bus record with its crew; one pick-up order and seat count per trip across
   both institutions' children; each child's place, area and fee stay with its own institution and year.
8. **Next year follows (Q6, DR-18).** After re-registration a change of area or bus this year is copied to next year by
   itself; after next year's first payment through Fee collection with a fee note written by the system.
9. **Same-year return (Q8, DR-30).** The withdrawn enrolment is reopened: months from the return month are ticked again,
   a division and bus place are chosen again, the letter gets a new version, refunds and credit notes from the withdrawal
   stay as issued, and the person is active again.
10. **Number series (Q11, DR-46).** A receipt takes the series, and `{T}`, of that institution's year containing the day
    the money is **received**, whichever year it pays for; a credit note or refund letter, the day it is issued. A day
    between two years takes the next year. So both institutions keep 2026–2027 too (its dates only, no children): money
    received on 28 March 2027 for 2027–2028 is Term 3 of 2026. The sheet numbers 2026–2027 receipts until 31 March, so
    that year's first number is set above what the sheet will reach (a first number per year, DR-51).
11. **Family login (Q12, DR-05).** The student's email is the login; it sees every child whose form gives that email;
    siblings with different emails have a login each, and the office can add a child to a login.
12. **Pick-up pin (Q15, DR-57).** Until the coordinator verifies it, the bus list marks the pin not verified.
13. **A move between the institutions (DR-01).** The login stays; the old institution's roles are taken off unless its
    admin keeps them, so a teacher who moves does not stay the old institution's teacher by accident. Leaving Raiz ends
    every role and the login.
14. **The year the parent form offers (DR-08).** Each academic year has a tick, open to the parent form (screen 10, v1.1):
    the form offers the chosen institution's open years, so a family applies for next year while this one runs; with
    two open, the parent picks one.
15. **Which year a page opens on (DR-08, found by the closed check of 19 Dec 2026).** The current year is worked out from
    the dates, never stored. Submissions shows the forms still waiting of every year. The other lists and the dashboard
    keep the year picker the drawings show and open on the year that contains today; while that year has no children in
    Raiz (January to March 2027, when 2026–2027 is still in the sheet) they open on the next one. On a day no year
    contains (two years of one institution need not touch), they open on the next year, and with none after it on the
    last one. Where both institutions show together, the picker lists the years by name and takes each institution's
    own year of that name.

### 10.5 New questions, 18 Dec 2026

| # | Question | Finding |
|---|---|---|
| Q21 | Will anyone sign in who is employed by neither institution (an outside accountant, a director)? Today only the super admin works without a staff record; if yes, they hold roles with no employment. | DR-28, DR-73 |
| Q22 | Does a brother or sister at the **other** institution still give the 10% sibling discount? Today it does ("an active student at any Raiz institution", requirements §4.6); the rule that the institutions are separate could change that. | DR-06, DR-81 |

**Answered 18 Dec 2026.** Q21: no. Nobody signs in who is employed by neither institution, the super admin aside, so
a role needs a person with a current employment (DR-28) and the super admin stays outside that rule (DR-73). Q22: a
sibling at either institution counts for the 10% discount, as today; siblings are a family fact, and families are
shared like the student (ADR-048 point 3).

---

## 11. Work order

In the order the portals need it, after the owner's answers. "Before real data" matters most: production holds test data
only until the go-live wipe, so schema changes are cheap now. The staff split and the per-institution keys moved into
stage 1 on 18 Dec 2026 for that reason.

**Stage 1 — Now, before real data goes in (built portals: Admission, Fee collection, Accounts, HR).** Q21 and Q22
are answered (§10.5).
- Institutions apart (ADR-048): DR-79 (years per institution and their keys) with DR-22 (year dates as data) and DR-08
  (the current year, the forms' years, what each page opens on), DR-78 (programs, grades, areas per
  institution), DR-32 (documents re-versioned only for the changing institution's open years), DR-81 (admission formats, the books' financial year).
- HR, the staff split (ADR-049), before real staff are entered: DR-01 with DR-02, DR-19, DR-28, DR-73 and DR-82;
  then DR-62 (a leaver's overpayment booked), DR-35 (backdated start), DR-76 (join leftovers).
- Accounts: DR-13, DR-14, DR-15 (money around the books' start), DR-34, DR-33, DR-64 (people by id), DR-65 (one record
  of an early advance), DR-66 (pre-go-live receipt cancelled later), DR-75 (runbook lines), DR-80 (entries made for the
  other institution).
- Fee collection: DR-46 (the number follows the year the money is received), DR-23 (receipt number per institution), DR-24 (credit-note numbers across tables), DR-25 (refund request
  decided once, its institution tied), DR-26 (correction needs a reason and a note), DR-69 (withdrawal's loose ends),
  DR-51 (a first number per year), DR-60 (a closed year's fees).
- Admission: DR-30 (a withdrawn child comes back in the same year).
- The drawings' own changes: Accounts v1.2 (the Add menu, its names and categories, VAT: lines D1 to D8 and E1 to E7 of
  `agreed-2026-12.md`), HR v1.2 and the admission drawing v1.1.
- Small, with the part they touch: DR-50 (a child cannot be its own sibling), DR-54 (names and dates in code), DR-55 (the
  appraisal year), DR-58 (books).
- Database: DR-20 and DR-21 (composite keys; validate rows on production first), DR-36 and DR-37 (guards, TRUNCATE,
  retention), DR-52, DR-53, DR-59, DR-72.

**Stage 2 — Before Teachers (M19).** DR-03 (role taken ends the class), DR-04 (leave seen where the person teaches),
DR-27 (Teacher given at the teaching institution), DR-39 (acting teacher), DR-40 (division removed, not deleted), DR-17
(circulars with a year), DR-44 (a holiday added later is not counted as an absence), DR-56 (leaving through the owners' functions), DR-71 (class teacher's "since").

**Stage 3 — Before Transportation.** DR-07 (area, pick-up and transport on the enrolment), DR-16 (one bus record), DR-38
(crew records), DR-41 (places and the order per trip), DR-18 (next year follows: area and bus), DR-68 (transport lines written only by
Transportation), DR-57 (the pick-up pin).

**Stage 4 — Before Parents.** DR-05 (family, its login), DR-29 (the parent login apart from staff), DR-42 (the office
after a move), DR-67 (one Nomod account per institution), DR-71 (the family on mail records).

**Stage 5 — Before Re-registration and year end (and before the first year end).** DR-06 (withdrawal across years), DR-18
(next year follows: the sibling discount), DR-09 (copy fees forward), DR-10 (old debts in sight), DR-11 (next-grade
setting), DR-43 (Approved at year end), DR-49 (year end's
records in §5.1), DR-31 (switch-off), DR-63 (Alumni set and allowed back), DR-71 (status dates, the re-registration
form's columns).

**Stage 6 — The documents (DR-61).** `data-model.md` changes with each stage's schema (§9); the rest of §9 in one pass. DR-12
(Accounts with a third institution), DR-47, DR-48, DR-74 (an entry for work done for the other institution, when first
needed) and the remaining Lows follow when a third institution, Store or a shared employee comes.

**Closed:** DR-45, DR-70, DR-77.

**Effect on the handover date.** Stage 1 now carries the two largest schema changes, the staff split and the
per-institution years and masters, against a handover on 3 January 2027. Both are cheapest now, before real staff,
families and receipts are entered, and every later portal builds on them.

---

## 12. The two passes compared

The owner asked on 18 Dec 2026 for the audit to be run again and matched against this report. The second pass used the
same six reviewers and briefs as the first (foundations; Admission and Fee collection; Accounts; HR and the person/role
model; the four drawings; database enforcement, documents and Store), told not to open this report, the status or the
journal. The lead matched every second-pass finding to a first-pass one or recorded it as new, and read the code behind
each new one before taking it in.

**Found again (55 of 61).** Every first-pass finding except the six below was reached again by at least one
second-pass reviewer, most by two or three: DR-01 to DR-29, DR-31 to DR-33, DR-35 to DR-44, DR-46 to DR-49 and DR-52 to
DR-61. No first-pass finding was contradicted.

**Not reached again, re-checked by the lead and kept (6).** DR-30 (`enrolment_student_year`, `admission.ts:249`; Withdrawn
final, `transitions.ts:22`), DR-34 (`over = to <= today`, `lib/db/books/month.ts:146`), DR-45 (`transport_rate` per
institution), DR-50 (the sibling verdict does not refuse the child's own number, `review.ts:337-363`), DR-51 (the start
number applies to every year, `lib/db/numbers.ts:19-37`), DR-60 (F2 saves do not read the enrolment's status,
`collection/fees.ts:26-61`).

**New (15).** DR-62 (High), DR-63 to DR-68 (Medium), DR-69 to DR-76 (Low). The second pass also added evidence to 23
existing findings (marked *Second pass:*), and moved the pre-go-live cancel out of DR-58 into DR-66 at Medium, because the
VAT summary is wrong without anyone being told.

**Severity, where the reviewers disagreed.** DR-26: one reviewer High; kept Medium (the changed balance shows on F2).
DR-03: graded Medium to High across reviewers; kept High (Teachers routes leave and absences through the class teacher).
DR-53's cascade from an institution: one reviewer Medium; kept Low (no screen deletes an institution). DR-59: one reviewer
Medium; kept Low (it is a test gap, not a data gap).

**Claims not taken in.**
- *"With a third institution, the 'admin of every institution' refusal lets an admin of the other two through."* The
  check compares against every institution row (`lib/workflows/staff-rules.ts:46-49`), so it holds as written.
- *"Refresh documents of open years only"* (two reviewers, again, for DR-32). It would narrow the CLAUDE.md rule that a
  changed printed detail versions every affected document; it was the owner's decision, **Q17**, answered on 18 Dec:
  only the changing institution's documents, open years only.
- *"A new institution's admission number shares the RZ series."* Not verified by the lead; left out.

**What neither pass did.** No database was queried, no test was run, no scenario was reproduced. Production's database
role, and whether production holds duplicate staff or name-only records joined to logins, are unverified.

**Final check (18 Dec 2026).** After the owner's answers, two fresh reviewers checked the report against them: one read
every finding's fix against the answers, ADR-048 and ADR-049; the other swept the schema and code for anything still
shared between the institutions. The first found fixes written before the answers: they now carry a *Decided* note, two
findings closed (DR-45, DR-70) and DR-42 dropped to Low; the stale parts of §0, §2.2, §3, §4, §6, §9 and §11 were
corrected, and the blueprint and the portals' requirements were brought in line. The second found six gaps the rule
creates, which the lead read in the code before taking them in: DR-77 (High), DR-78 to DR-80 (Medium), DR-81 and DR-82
(Low). Where a builder would still have guessed, the lead decided (§10.4); two business questions were asked and answered (§10.5). The
admission number series, "not verified" above, is now verified and is part of DR-81.

**One employer at a time (18 Dec 2026, evening).** The owner then followed the client: a person has one employer at a
time, the history kept through moves and re-hires (ADR-049). DR-77 closed; the staff model, the work order and the
documents were changed to match.

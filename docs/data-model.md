# Data model — Admission and the shared tables (§3), Fee collection (§10), Accounts (§13), HR (§14), Transportation (§15)

Postgres 17 on Supabase. Schema is defined in `lib/db/schema/*.ts` (Drizzle) and shipped as SQL migrations; this
document is the design the schema must match. Conventions: `uuid` primary keys (`gen_random_uuid()`), `timestamptz`
everywhere, `created_at`, or a moment by its own name (`asked_at`), only where a table needs it, and no `updated_at` but
`hr_setting`'s (the change log has every change), money as `integer` AED, enums as Postgres enums, soft
disable with `is_active` rather than deletes for masters, no `ON DELETE` action by default (what is referenced cannot be deleted; the few cascades: §5.9).

## 1. The shape in one picture
```
institution ──< program ──< grade (its own programs and grades) ──? next_grade (→ any grade, or Leaves)
   │  │  │
   ├─────< area (its own places)
   ├─────< academic_year (its own years; every (inst, year) below is a pair of one institution)
   │  │  └──< tuition_rate (inst, year, grade)
   │  ├─────< fee_type (inst, year) ──< fee_type_amount (grade)
   │  ├─────< transport_rate (inst, year, area)
   │  ├─────< staff_employment >── staff_member ──> user_profile ──< staff_access >── institution
   │  └─────< division (inst, year, grade)
   │
application (the submission; status submitted/needs_info/approved/rejected) ──> fee_plan
   │ approval creates ↓
family (login email, home) ──< guardian (father, mother)
   └──< student (one admission number for life)
           └──< enrolment (student × academic_year; status approved/enrolled/completed/withdrawn)
                     ├──> fee_plan ──< fee_plan_line
                     │             └──< discount
                     └──< document (letter / cards / leaving certificate, versioned; money documents, §10)
change_log  ← trigger on every audited table
```

## 2. Why the entities are split this way
- **Application ≠ Student.** The application is what the parent (or the office) submitted, plus the officer's
  workflow fields. A **student row is created only at approval**, so rejected and spam submissions never pollute the
  student table or the sibling search, and the original submission stays as a record. (ADR-007)
- **Family ≠ Student** (stage 4, `s4_family`; DR-05, C4). What brothers and sisters share is kept once, for both institutions: the
  login email, the father and the mother, the home. A change saved from one child's page is every child's. Phones and WhatsApp the
  form asks for the child, health and documents stay the child's own.
- **Student ≠ Enrolment.** The person is lifelong; grade, division, fee plan and status belong to one academic year.
  Re-registration (stage 5) inserts next year's enrolment instead of overwriting. (Client-agreed.)
- **Fee plan is its own entity** referenced by the application during review and by the enrolment after approval —
  the same row, no copying. Next year's plan starts on a form too, the parent's answer; only carried-over pupils have a plan without one. (ADR-006)
- **Programs, grades and areas are each institution's own** (ADR-048; `s1_programs_areas`): the same name at both is two
  rows, and renaming one leaves the other. Composite foreign keys (section 5) make it impossible to price, allocate or enrol
  a child in a grade of the other institution, or to give them its area.
- **Areas are places; prices are per year.** An enrolment's area (printed on the OT card) survives a price change, and next
  year's form never moves it (DR-07).

## 3. Tables

### Masters
- **academic_year** (ADR-048; `s1_years`): `id`, `institution_id`, `label` (`2027-2028`), `start_date`, `end_date`,
  `open_on_form` bool (the parent form offers it). Each institution has its own; UNIQUE (institution_id, label), UNIQUE (id,
  institution_id), and one institution's years never share a day (exclusion `academic_year_no_overlap`). A year may be any
  length up to 31 calendar months (the workflow; it only stops a slip of the pen). No stored "current": `lib/years.ts`
  works it out from the dates (`yearOn`: the year that contains the day, in a gap the next, after the last the last;
  `openingYear`: the next one while that one has no children) and `lib/db/years.ts` reads it per institution.
  **Every table that names an institution and a year names the institution's own**: `<table>_year_fk` (academic_year_id,
  institution_id) on transport_rate, tuition_rate, fee_type, division, enrolment, application, fee_plan, number_counter,
  circular and re_registration.
- **institution**: `id`, `name`, `short_code` unique (`RZG`, `RLC`), `trade_licence_no`, `address`,
  `phone` ("+971…", nullable; migration `institution_phone`), `map_lat`, `map_lng` (both or neither; the school's mark on the live map, printed nowhere), `tone` (`green` or `purple`: its colour in the lists, ADR-044), `logo_path`, `letterhead_path`, `admission_no_format` (no default; one format is one institution's, `sameFormat`, stage 1 PR 6) and `admission_no_start` (default 1, CHECK
  ≥ 1) for "next free" (ADR-019), `is_main` bool (one institution at most: `institution_one_main`), `is_active`.
- **program**: `id`, `institution_id`, `name` (`Raiz Buds`, `Raiz Junior Scholar`), `is_active`. UNIQUE (institution_id, name).
- **grade**: `id`, `institution_id` (its program's: `grade_program_fk`), `program_id`, `name` (`KG-1`, `GRADE-7`), `sequence` int,
  `is_active`.
  UNIQUE (program_id, name), UNIQUE (program_id, sequence), UNIQUE (id, program_id, institution_id) — the last one exists only so
  other tables can reference `(grade_id, program_id, institution_id)` together (`<table>_grade_fk`).
- **next_grade** (stage 5, `s5_masters`; screen 10): `grade_id` PK (one per grade), `institution_id` (the grade's:
  `next_grade_grade_fk`), `next_grade_id` → any institution's grade, or null for "Leaves (Alumni)"; CHECK not itself. No row is
  "Not set". Written only by `lib/workflows/masters.ts`; re-registration and the year end read it.
- **academic_year**, re-registration (stage 5 PR 3, `s5_rereg`; Y1): `rereg_opens`, `rereg_closes` (the first and the last day this
  institution asks its parents about this year: both or none, in order), `rereg_opened_at` (when the first day was done, once: the year
  ticked `open_on_form` and the parents asked; a tick taken off later stays off). `closed_at` (PR 7, `s5_certificate`): when the night
  after its last day completed it, once (`closeYears`); emptied by the wipe with the window.
- **area**: `id`, `institution_id`, `name` (`Baniyas`), `is_active`. UNIQUE (institution_id, name). Transport rates and forms name
  it with their institution (`<table>_area_fk`), enrolments included (`enrolment_area_fk`).
- **transport_rate**: `id`, `institution_id`, `academic_year_id`, `area_id`, `monthly_fee` int ≥ 0.
  UNIQUE (institution_id, academic_year_id, area_id).
- **tuition_rate**: `id`, `institution_id`, `academic_year_id`, `program_id`, `grade_id`, `annual_new` int ≥ 0,
  `annual_rereg` int ≥ 0. UNIQUE (institution_id, academic_year_id, grade_id).
  FK (grade_id, program_id, institution_id) → grade.
- **fee_type**: `id`, `institution_id`, `academic_year_id`, `name`, `charge_basis` enum (`one_time`, `monthly`),
  `applies_to` enum (`all_in_grade`, `new_admissions`, `selected`), `sort_order`, `is_active`.
  UNIQUE (institution_id, academic_year_id, name). Registration is a fee type with `applies_to = new_admissions`;
  books and uniform are `all_in_grade`; club-type fees are `selected`. Tuition and transport are **not** fee types.
- **fee_type_amount**: `fee_type_id`, `grade_id`, `amount` int ≥ 0; PK (fee_type_id, grade_id). No row = "—", the
  fee type does not apply to that grade.
- **staff_member**, **staff_employment**: a class teacher of Phase 1 is a person with only a name, and an employment without
  a joining date that says where. What HR adds: section 14.
- **division**: `id`, `institution_id`, `academic_year_id`, `program_id`, `grade_id`, `name` (`7-A`),
  `class_teacher_id` → staff_member (nullable), `class_teacher_since` date, `capacity` int > 0, `removed_at`,
  `removed_by` (stage 2, `s2_classes`).
  Partial UNIQUE INDEX `division_inst_year_grade_name` (institution_id, academic_year_id, grade_id, name) over the
  divisions not removed, so a removed division's name is free again; partial UNIQUE INDEX `division_teacher_year`
  (class_teacher_id, institution_id, academic_year_id) over those with a teacher and not removed: a teacher holds one
  class a year at an institution (B9); CHECK `division_teacher_since`: teacher and since are both null or both set;
  UNIQUE (id, institution_id, academic_year_id, grade_id) for the enrolment FK; UNIQUE (id, institution_id) for the acting
  place's FK; FK (grade_id, program_id,
  institution_id) → grade.
  **A division is removed, not deleted** (decision 5): `removeDivision` sets `removed_at` and `removed_by` and clears the
  teacher and the since; the triggers `division_no_delete` and `division_no_truncate` refuse every DELETE and TRUNCATE; every list and lookup leaves removed
  divisions out, and only while no enrolment names the division. `class_teacher_since` is the day of the save that names
  or changes the teacher (UAE date), or the year's first day when that is later (a class of next year); a save that
  keeps the teacher leaves it. A class teacher holds the Teacher role at the division's institution and has not left
  (decision 15; the database cannot tie a class to a role, so the workflow checks it, and taking the role away frees the
  class, PR 1 task 1.4). `s2_classes` stops, with a count and nothing changed, if a teacher holds two classes in one
  year at one institution; it fills `class_teacher_since` with the year's first day and frees the classes of a year that
  has not ended whose teacher holds no Teacher role there (it says how many).

- **acting_class_teacher** (stage 2, `s2_acting`; `lib/db/schema/teachers.ts`, written only by
  `lib/workflows/teachers/acting.ts`): `id`, `institution_id`, `division_id`, `staff_id` → staff_member (the person who
  acts), `leave_id` → staff_leave (the class teacher's long leave; the place has no dates of its own), `named_by`,
  `named_at`, `ended_at`, `ended_by` (null when the daily run ended it). FK (division_id, institution_id) → division
  (UNIQUE (id, institution_id) there). Partial UNIQUE INDEX `acting_class_teacher_live` (division_id, leave_id) over the
  places not ended. Ended, never deleted (triggers `acting_class_teacher_no_delete`, `_no_truncate`); audited, RLS. A
  place ends when the leave is removed, the class changes its teacher or is removed, the acting teacher loses the Teacher
  role or leaves, or somebody else is named for the same leave. It does not count against one class per teacher. Who has a
  class on a day is read by `lib/db/teachers/classes.ts` and worked out by `lib/teachers/classes.ts`.

- **teacher_remark** (stage 2, `s2_teacher_remarks`; `lib/db/schema/teachers.ts`, written only by
  `lib/workflows/teachers/remarks.ts`): `id`, `institution_id` (where it was written), `staff_id` → staff_member (whom it
  is about), `kind` (`appreciation` | `remark`), `text`, `path` and `file_name` (both or neither), `added_by`, `added_at`,
  `removed_at`, `removed_by`. Corrected behind the switch, removed but never deleted (triggers
  `teacher_remark_no_delete`, `_no_truncate`); audited, RLS. The file is in the private bucket `teachers` (2 MB; PDF, JPEG,
  PNG; no storage policies) at `<institution_id>/<uuid>.<pdf|jpg>`, a PNG kept as a JPEG; a replaced file's object stays.

- **student_remark** (stage 2, `s2_class`; `lib/db/schema/teachers.ts`, written only by
  `lib/workflows/teachers/student-remarks.ts`): `id`, `enrolment_id`, `institution_id`, `academic_year_id` (FK the three →
  enrolment), `kind` (the enum of `teacher_remark`), `text` (not blank), `path` and `file_name` (both or neither;
  `<institution_id>/<uuid>.<pdf|jpg>`), `added_by`, `added_at`, `removed_at`, `removed_by` (both or neither).
  Removed, never deleted (triggers `student_remark_no_delete`, `_no_truncate`); audited, RLS.

- **leave_request** (stage 2, `s2_absences`; `lib/db/schema/teachers.ts`, written only by
  `lib/workflows/teachers/requests.ts`): a parent's request for leave. `id`, `enrolment_id`, `institution_id`,
  `academic_year_id` (FK the three → enrolment), `from_date`, `to_date`, `half_day` (one day only), `reason`, `path` and
  `file_name` (both or neither, as a remark's), `asked_by`, `asked_at`, `outcome` enum `leave_request_outcome` (`approved`,
  `rejected`, `closed` when the child left, `taken_back`; null while it waits), `answer_reason` (a rejection's, and only
  its), `answered_by`, `answered_at` (with `outcome`: all or none; nobody answered one the night of the year's last day closed, here, in `family_request` and in `transport_request`). It ends once (trigger `leave_request_answered_once`),
  never deleted (`leave_request_no_delete`, `_no_truncate`). Who may answer it is worked out from the child's class today.
- **student_absence** (stage 2, `s2_absences`; `lib/db/schema/teachers.ts`, written only by
  `lib/workflows/teachers/absences.ts` and `requests.ts`): one child away on one day. `id`, `enrolment_id`,
  `institution_id`, `academic_year_id` (FK the three → enrolment), `day` (never a Saturday or Sunday), `half_day`, `reason`
  (null: "Not told"), `request_id` (FK (request_id, enrolment_id) → leave_request; null: without leave), `recorded_by`,
  `recorded_at`, `removed_at`, `removed_by` (both or neither). Partial UNIQUE INDEX `student_absence_live` (enrolment_id,
  day) over the rows not removed. Removed, never deleted (`student_absence_no_delete`, `_no_truncate`). Whether a row
  counts is decided when it is read (ADR-055). Both tables: audited, RLS.
- **report_card** and **division_timetable** (stage 2, `s2_class_files`; `lib/db/schema/teachers.ts`, written only by
  `lib/workflows/teachers/class-files.ts`): the files a class teacher uploads (T10). A report card names `enrolment_id`,
  `institution_id`, `academic_year_id` (FK the three → enrolment) and `term` (1 to 3); a timetable `division_id`,
  `institution_id` (FK the two → division). Both: `path` (`<institution_id>/<uuid>.pdf`, the timetable also `.jpg`) and
  `file_name`, `uploaded_by`, `uploaded_at`, `replaced_at`, `replaced_by` (both or neither). Partial UNIQUE INDEXES
  `report_card_newest` (enrolment_id, term) and `division_timetable_newest` (division_id) over the rows not replaced.
  Replace adds a row; the old one and its file stay, and are never served. Never deleted (triggers); audited, RLS.
- **circular**, **circular_audience** and **circular_read** (stage 2, `s2_circulars`; `lib/db/schema/teachers.ts`, written
  only by `lib/workflows/teachers/circulars.ts`): a notice for parents or teachers (T5). `circular`: `institution_id`,
  `academic_year_id` (FK the two → academic_year: the year of the day it is posted, DR-17, or the next one while that has no children in Raiz), `readers` (`parents`,
  `teachers`), `sender` (`academic`, `management`), `title`, `text` (not blank), `path` and `file_name` (both or neither) or
  `link` (`http(s)://`), never a file and a link, `posted_by`, `posted_at`, `withdrawn_at`, `withdrawn_by` (both or
  neither). Withdrawn, never deleted (`circular_no_delete`, `_no_truncate`). `circular_audience`: whom a parents' circular
  is for, a `grade_id` and, for one class of it, `division_id`; **no row means the whole institution**. Its keys (circular,
  institution, year, readers → circular; grade, institution → grade; division, institution, year, grade → division) refuse
  another institution's or year's class, and a CHECK any row on a teachers' circular; UNIQUE NULLS NOT DISTINCT
  (circular_id, grade_id, division_id). `circular_read` (PK circular_id, user_id; `read_at`) is what "New" is worked out
  from; it goes with the login and is not audited, as `bell_read`. All three: RLS; the first two audited.
- **family_circular_read** (stage 4 PR 7, `s4_reads`; written only by `lib/workflows/family/reads.ts`): what a family has opened, for its "New": PK (circular_id, family_id), `read_at`. It goes with the family; RLS; not audited.
- **family_bell_read** (stage 4 PR 8, `s4_bell`; written only by `lib/workflows/family/bell.ts`): the moment each family has read its bell to: PK `family_id`, `read_to`, which only moves forward. The items are worked out. It goes with the family; RLS; not audited.

Built in M2 (`lib/db/schema/masters.ts`; loader `lib/db/fee-structure.ts` feeds the fee engine). A fee type's letter
label is its name plus " fee" unless the name already ends in "fee" ("Books & activity" → "Books & activity fee",
"Lab fee" stays). Tables without an `id` (`fee_type_amount`, `hr_setting`) are audited under
the first uuid of their key (change_log, below).
Built in M7: Masters → Staff members (`saveStaffMembers`: names and the active flag per centre, never deleted) and the
division workflows (`lib/workflows/divisions.ts`: `createDivision`, `saveDivision`). The workflow, not a composite FK,
keeps a class teacher to a person who holds the Teacher role at the division's centre and has not left (one who lost
the role later stays on a record saved again; one class a year, a lock on teacher, institution and year), refuses a grade the centre does not run or has switched off, and compares division names without case
within a grade and year ("7-a" is "7-A").

### People and access
- **user_profile**: `user_id` PK → `auth.users(id)`, `full_name`, `role` (enum `user_role`: `super_admin`, `admission_officer`,
  `academic_coordinator`, `accountant`, `institution_admin`, `hr`, `teacher`, `transport_coordinator`), `is_active`. Since ADR-040 `role` says only "is Super Admin": `super_admin` or null, by a CHECK since `s1_guards`.
- **staff_access**: `user_id`, `institution_id`, `role` (`user_role`, not null); PK `(user_id, institution_id, role)`, so a person can hold several roles per institution (ADR-040). Super admins need no rows (all institutions), and no row may say `super_admin` (CHECK).

### Admission
- **application**: `id`, `reference` (random, unique, shown to the parent), `academic_year_id`, `institution_id`, `program_id`, `grade_id`, `admission_type` enum
  (`new`, `re_registration`), `status` enum (`submitted`, `needs_info`, `approved`, `rejected`), `source` enum
  (`public_form`, `manual`), `submitted_at`, `submitted_by_user_id` (nullable; manual entry),
  form snapshot columns: `student_name`, `dob`, `gender`, `nationality_state`, `emirates_id`,
  `emirates_id_valid_to`, `email`, `mobile`, `whatsapp`, `photo_path`, `father_name`, `father_profession`,
  `father_mobile`, `father_whatsapp`, `father_email`, `mother_*` (same five), `previous_school`, `completed_class`,
  `school_country`, `curriculum`, `medical_info`, `area_id`, `villa_details`, `transport_opt_in` bool,
  `pickup_point`, `claimed_admission_no`, `sibling_claimed` bool, `sibling_claim_text`;
  officer columns: `admission_no` (confirmed number), `admission_date`, `sibling_verdict` enum (null, `verified`,
  `not_eligible`), `sibling_student_id` → student (nullable), `sibling_verified_by`, `sibling_verified_at`,
  `fee_plan_id` → fee_plan (null until the first fee, discount or sibling change, or approval; ADR-017), `needs_info_note`, `rejection_reason`,
  `reviewed_by`, `decided_at`; `version` int (optimistic concurrency).
  Partial UNIQUE index on `admission_no` WHERE status IN (`submitted`, `needs_info`): two open forms cannot claim one
  number. Composite FKs as for division. Index on (institution_id, status, submitted_at).
  Built in M3 (`lib/db/schema/admission.ts`): `gender` enum (`girl`, `boy`); CHECKs: `emirates_id` matches
  `784-YYYY-NNNNNNN-N`, `emirates_id_valid_to` present when an Emirates ID is, `photo_path` is
  `applications/<uuid>/<file>`; index on (lower(trim(student_name)), dob) for the duplicate flag. The officer columns
  that reference later tables (`sibling_student_id`, `sibling_verified_*`, `fee_plan_id`) arrive with those tables.
  M4 adds `sibling_student_id`, `sibling_verified_by`, `sibling_verified_at`, CHECK `admission_no` upper-cased and
  trimmed, and CHECK father or mother name present (the form already required it; lock-switch saves now could clear it).
  M5 adds `fee_plan_id` UNIQUE, set by the first fee, discount or sibling change (ADR-017); until then the plan is
  the structure itself.
  Stage 5 PR 3 (`s5_rereg`) adds `student_id` → student: the child a re-registration is for (an ordinary form, already filled in; null
  on every other). `previous_school` and `completed_class` may be empty only with it (`application_previous_school`), and a child has
  one waiting re-registration for a year (`application_open_rereg`, partial UNIQUE).
  Stage 5 PR 4 (`s5_answer`) adds `health_allergies` and `health_medication`: the re-registration page asks them apart (Y4), and there
  `medical_info` is the Conditions; both stay null on every other form.
- **re_registration** (stage 5 PR 3, `s5_rereg`; DR-49; `lib/db/schema/reregistration.ts`, written only by
  `lib/workflows/reregistration.ts` and, for the held homes, `lib/workflows/year-end.ts`): what is known of a child's next school year before there is a place in it. UNIQUE (`student_id`,
  `academic_year_id`): one row for a child and the year re-registered for, with that year's `institution_id`
  (`re_registration_year_fk`): for KG 2 Raiz Learning Centre's, though Raiz Global asks. `enrolment_id` → this year's place, whose
  institution asks. The mark "Stays in the same grade": `stays_by`, `stays_at` (both or neither), `stays_note`. The question:
  `asked_at` (null while only marked). The answer: `answer` enum (`re_register`, `not_coming_back`), `answered_by` (a family's sign-in or
  a member of staff, so no foreign key), `answered_at` (all three or none), `reason` (exactly for not coming back), `said_so` (who said it
  and how, when the office answered). `application_id` → the form it made, of the same institution and year, UNIQUE, always there for
  `re_register`; `changed` (the sections that differ from the record); `held_address`, `held_pin_lat`, `held_pin_lng` (the new home and
  its pin, waiting for the year's first day; emptied by any later change of the family's home, `dropHeldHomes`, and once it has
  reached the family, `moveHomes`). The mails: `mail_queued_at`, `mailed_at`, `reminder_queued_at`, `reminded_at`. No row:
  the child moves up and has not been asked. The answer's columns are filled from PR 4 on (`reRegister`, `notComing`). The pair of
  the row and its form (`re_registration_application_fk`) is checked when the save ends (`s5_answer`), since a mark moves both to
  another institution's year; a purged form is let go of first (`letGoOfForms`). Once the form is approved among many (PR 5), the two
  mail days are the letter's: it waits since `mail_queued_at` (`letterWaits`, `sendLetters`). Next year's place given up alone writes
  `not_coming_back` with the withdrawal's reason, given back `re_register` again (`placeGivenUp`, `placeGivenBack`). Audited; RLS on, nothing granted; emptied by the wipe, with the years' windows.
- **student**: `id`, `admission_no` text UNIQUE (stored upper-cased, trimmed), `full_name`, `dob`, `gender`,
  `nationality_state`, `emirates_id`, `emirates_id_valid_to`, `mobile`, `whatsapp`, `photo_path`,
  `previous_school`, `completed_class`, `school_country`, `curriculum`, `health_conditions`, `health_allergies`, `health_medication`,
  `health_notes`, `family_id` → family NOT NULL (index `student_family`),
  `status` enum (`active`, `withdrawn`, `alumni`), `status_on` date (the day the status last changed, null while it never has;
  stage 5, `s5_status`, DR-71), `created_from_application_id`, `version`.
  Built in M4 (ADR-015) with `id`, `admission_no` (CHECK upper-cased and trimmed), `full_name`, `dob`, `gender`,
  `status`, `version`; M5 adds the other columns, all nullable (pupils carried over from before the system have only
  the M4 ones). Approval copies them from the form through `lib/applications/to-student.ts`; a unit test fails if a
  form field is neither copied nor listed as a workflow column (ADR-007).
  Stage 2 (`s2_class`): the student's `medical_info` became `health_conditions` (the form's one answer), with
  `health_allergies`, `health_medication` and `health_notes` beside it; the application keeps `medical_info`.
- **family** (stage 4, `s4_family`; `lib/db/schema/family.ts`, written with `guardian` only by `lib/workflows/family/`): `id`,
  `login_email` UNIQUE (small and trimmed, CHECK `family_login_email_normalised`; empty for a child whose record has no email),
  `villa_details` (the home, printed on the letter), `version`. Shared by both institutions, as the student is. The migration made one for each
  email the children's records gave, compared small and trimmed, and one of its own for a child with none; the home and each parent are the
  newest-approved child's that has one. It took `email` and `villa_details` off the student, and stops, changing nothing, if a child
  would be left without a family. Audited, RLS.
- **family_login** (stage 4 PR 2, `s4_login`; ADR-059; written only by `lib/workflows/family/login.ts`): `family_id` PK → family, `user_id` UNIQUE → `auth.users` (null
  until a password is chosen, emptied if the sign-in is deleted), `invited_at`, `password_set_at`, `last_signed_in_at`, `closed_at`. The sign-in in Supabase is under
  `family-<id>@parents.raiz.invalid`. A family a child leaves empty has its login closed. `invite_queued_at` (`s4_families`): "Invite all" marked it; the run that sends the invitation clears it.
- **family_link** (same migration): `family_id` → family_login, `kind` (`invite` 7 days, `password` 1 hour), `token_hash` UNIQUE (sha-256; the token itself is only in the
  mail), `until`, `used_at`. A new link and a chosen password end the ones before. A changed login email ends them and begins the login again (`restartLogin`: `user_id`,
  `invited_at` and `password_set_at` empty), so the old address's session and password open nothing. Both tables audited, RLS.
- **family_request** (stage 4 PR 3, `s4_families`; written only by `lib/workflows/family/requests.ts`): what a family asks the office to change. `family_id`, `student_id`
  (Health only: a CHECK), `about` enum (`contacts`, `health`), `ask` (1 to 1,000 characters), `asked_by` (the family's sign-in), `asked_at`, `outcome` enum (null while it waits;
  `answered`, `declined`, `taken_back`, `closed`), `answer_reason` (a declined one always has it, no other does), `answered_by`, `answered_at`. One waiting Contacts request
  a family and one waiting Health request a child (partial unique indexes). Ended once, never changed after, never deleted (triggers, as `transport_request`). Audited, RLS.
- **guardian**: `id`, `family_id`, `relation` enum (`father`, `mother`), `full_name`, `profession`, `mobile`,
  `whatsapp`, `email`. UNIQUE (family_id, relation). Built in M5 on the student, one row per parent the form names; the
  family's since `s4_family`.
- **enrolment**: `id`, `student_id`, `academic_year_id`, `institution_id`, `program_id`, `grade_id`, `division_id`
  (nullable until allocation), `application_id` UNIQUE (null only for pupils carried over from before the system),
  `admission_type`, `admission_date`, `status` enum (`approved`, `enrolled`, `completed`, `withdrawn`),
  `status_reason`, `status_effective_date`, `area_id`, `transport_opt_in`, `transport_until`, `pickup_point`,
  `fee_plan_id` UNIQUE NOT NULL, `approved_by`, `approved_at`, `allocated_by`, `allocated_at`, `version`.
  The year's transport facts (stage 3, `s3_area`; they were the student's `area_id` before): `area_id` is one of the
  institution's own (`enrolment_area_fk`), required with `transport_opt_in` (`enrolment_transport_area`);
  `transport_until` is the last day after a stop, empty while it runs to the year's end, and only with
  `transport_opt_in` (`enrolment_transport_until`). Approval copies the form's area. After it only
  Transportation changes them, and for a child without the bus the student's page the area; a stop and Add student move
  `transport_until`, a skip never does. `transport_check` (`address`, `next_year`) with its day is what the coordinator still has to
  look at (gaps 7 and 9); Change area clears it. The dashboard and the bell list it only for a child who uses transport.
  The pick-up pin (`s3_pin`): `pin_lat`, `pin_lng` (double precision) and `pin_placed_at`, all or none and on the earth;
  `pin_verified_at` with `pin_verified_by`, only with a pin. A changed `area_id` or `pickup_point` empties the last two,
  whoever writes it (trigger `enrolment_pin_unverify`); the pin stays. Each year's enrolment has its own.
  UNIQUE (student_id, academic_year_id), and a child's enrolments never overlap in dates, whichever institution they are
  at (trigger `enrolment_no_overlap`, on the enrolment and on a year whose dates move; a withdrawn one holds its days up
  to the leaving day: SQL function `enrolment_days`, `s1_years`). A year's days move under an advisory lock that placing
  a child shares, so two saves at once cannot pass each other.
  FK (division_id, institution_id, academic_year_id, grade_id) → division:
  a student can only sit in a division of their own institution, year and grade. Composite FKs to
  grade as above.
  Built in M4 (ADR-015) with `id`, `student_id`, `academic_year_id`, `institution_id`, `program_id`, `grade_id`,
  `status`, `version`, UNIQUE (student_id, academic_year_id) and the composite FKs; M5 adds `application_id`,
  `admission_type`, `admission_date` (both nullable for carried-over pupils), `transport_opt_in`, `pickup_point`,
  `fee_plan_id`, `approved_by`, `approved_at`; M7 the division columns, M9 `status_reason` and
  `status_effective_date`. The seed gives each carried-over pupil a frozen plan without lines, so `fee_plan_id` stays
  NOT NULL. Built in M7 (migration `m7_enrolment_division`): `division_id`, `allocated_by` → user_profile,
  `allocated_at`, FK `enrolment_division_fk` and an index on `division_id`. The roll number is not stored: it is the
  student's place in the division's alphabetical roll, computed on read.
  Built in M9a (migration `m9_enrolment_status`): `status_reason` text and `status_effective_date` date; CHECK
  `enrolment_withdrawn_reason` (Withdrawn has a reason) and `enrolment_status_dated` (Completed and Withdrawn have an
  effective date). The seed's withdrawn pupil has both.
  Of a year the night has closed, a Completed enrolment has a `status_reason` exactly when the child left at its end (stage 5 PR 7):
  one without it, of an Active child with no place after it, is a child who **waits** on the Year end page (`waiting`).

### Fees
- **fee_plan**: `id`, `institution_id`, `academic_year_id`, `grade_id`, `admission_type`, `frozen_at` (null while
  the plan still follows the structure; set in the approval transaction), `created_at`, `version` (M5: the fee and
  discount lock-switch saves check it). Before approval its grade and type follow the form's confirmation.
- **fee_plan_line**: `id`, `fee_plan_id`, `kind` enum (`tuition`, `fee_type`, `transport`, `adhoc`), `fee_type_id`
  (nullable), `area_id` (nullable, transport), `label` (what the letter prints), `charge_basis` enum (`one_time`,
  `monthly`, `termly`), `amount` int ≥ 0 (per month for monthly; annual before discounts for tuition),
  `standard_amount` int (nullable; what the structure said at the time), `is_overridden` bool, `is_removed` bool,
  `sort_order`. UNIQUE (fee_plan_id, fee_type_id) WHERE fee_type_id IS NOT NULL; CHECK (kind <> `tuition` OR NOT
  is_removed). **Before `frozen_at`** only overridden, removed and added lines exist; the effective plan is
  structure ⊕ these rows, computed by the fee engine on every read. **At freeze** every effective line is written
  as a row. After that, lines are edited directly behind the switch.
  Built in M5 (ADR-017): also UNIQUE (fee_plan_id, kind) WHERE kind = `tuition` and, since `m11_months_terms`, UNIQUE (fee_plan_id, area_id)
  WHERE kind = `transport`; CHECKs amounts ≥ 0,
  `fee_type_id` present exactly for `fee_type` lines, `termly` exactly for tuition; ON DELETE CASCADE from fee_plan.
  The freeze writes removed lines too (`is_removed`), each with its `standard_amount`, so a frozen plan is its own
  structure (standard amounts) ⊕ the same diff columns, and one save path serves both: after the freeze a line keeps
  its row and `is_overridden` means amount ≠ standard. A line's key is `tuition`, `transport`, its fee type's id or a
  one-off row's own id (`lib/applications/fee-plan.ts`). A save changes only lines whose box the officer changed
  (the form posts the amount it showed), so an untouched line keeps following the structure; a line set back to its
  standard amount loses its row before the freeze. A `selected` fee type is in the plan only while it has a row. ✕ on
  a one-off line deletes its row.
  `skipped_mask` (stage 3, transport only): the months skipped from this area's line, billed on it again when they are put back; they follow a
  new area, and a stop forgets them.
- **discount**: `id`, `fee_plan_id`, `kind` enum (`sibling`, `officer`), `name` (`Sibling`, or the typed reason),
  `percent` int 0–100, `flat_amount` int ≥ 0, `created_by`. Partial UNIQUE (fee_plan_id) WHERE kind = `sibling`.
  Phase 1 UI offers one officer discount; the table allows more without a migration. Built in M5: CHECKs as above,
  ON DELETE CASCADE from fee_plan; an officer discount saved with no name and nothing off is deleted.

### Audit and documents
- **change_log**: `id` bigserial, `at`, `actor_user_id` (nullable; null = system/public form), `table_name`,
  `row_id` uuid, `action` enum (`insert`, `update`, `delete`), `old` jsonb, `new` jsonb, `changed_columns` text[],
  `reason` text (nullable; `unlock` for lock-switch saves, `public_form` / `manual` for submissions, `export`).
  Written **only** by the trigger below. Index (table_name, row_id, at). Never updated or deleted by the application.
  `row_id` is the row's `id`; for a table without one, the first uuid of its primary key (its login, its institution, its
  salary run), the whole key being in `new` / `old` (`s1_guards`).
- **export_log** (M3): `id`, `at`, `actor_user_id` (no FK, as change_log: ADR-021), `what` (`submissions_csv`), `filters` jsonb,
  `row_count`. One row per staff export (standards §1.6), written through `withActor`, so it is audited as well.
- **unlock_event** (ADR-021): `id`, `at`, `actor_user_id` (no FK, as change_log: a staff account stays deletable), `record` enum (`application`, `enrolment`,
  `division`, `masters`, and since then `books`, `staff`, `hr`, `circular`, `bus`, `bus_route`, `family`), `record_id` uuid (required unless masters; for masters the institution, program or staff
  member, null for the program list), `academic_year_id` → academic_year (masters fee table, fee types,
  transport), `section`. One row per lock switch turned on, written before the section opens. Append-only (trigger),
  RLS on, audited like export_log; index (record, record_id, at). No family data: retention and the wipe keep it.
- **rate_limit** (M3): `key` PK (scope + SHA-256 of the caller), `window_start`, `hits`. Fixed-window counters for
  the public form and the bus phones' address (stage 3); RLS on, not audited (request counters, no personal data). Rows older than a day are
  deleted on write, found by the index on `window_start` (stage 3, PR 8).
- **document**: `id`, `enrolment_id`, `kind` enum (`admission_letter`, `id_card`, `ot_card`, `leaving_certificate`;
  the money kinds `receipt`, `credit_note`, `refund_letter`, §10), `version` int,
  `snapshot` jsonb (everything the template prints, already formatted: names upper-cased, amounts in whole AED,
  discount lines), `content_hash` text, `template_version` text, `generated_at`, `reason` enum (`approval`,
  `allocation`, `change`, `photo`, `return`, `leaving`; `payment`, `refund`, `cancellation`, §10). UNIQUE (enrolment_id,
  kind, version) over the versioned kinds: the letter, the cards and the leaving certificate. The current
  document is the highest version. Old versions are never deleted.
  Built in M6 (`lib/db/schema/documents.ts`): `kind` and `reason` are enums; FK to enrolment; CHECK
  version ≥ 1; audited; a trigger refuses UPDATE and DELETE, so a version once written never changes. No `pdf_path`:
  the PDF is rendered from the snapshot on every download (§9). The letter's snapshot holds the title, the
  institution header (name, address, logo and letterhead paths), the photo path, the sections of label/value rows and
  the fee engine's letter lines unchanged (`lib/documents/letter.ts`). Logos and letterheads live in the private
  `institution-assets` bucket at `institutions/<id>/<logo|letterhead>-<12 hex of sha256>.png`, a new name per image,
  so an old version still prints its own letterhead.
  Built in M8 (`lib/documents/cards.ts`): `id_card` and `ot_card` rows, template `card-1`. The ID card's snapshot holds
  the header (institution · year), the photo path (null prints the placeholder), the rows Name, Admission no. and
  Grade · division, the QR payload (the admission number) and the footer; the OT card's has no photo and the rows
  Student, Class, Parent (the father, else the mother) and Area. Names as entered, not upper-cased. The QR is rendered
  from the payload on every download, like the PDF. Since 8 Dec 2026 (`qrText`) the payload of both cards is plain
  text lines: Name, Admission no., Class, then Father, Father's mobile, Mother, Mother's mobile (a parent or a mobile
  not on record is left out; a mobile as the screens show it). The template stays `card-3`: a card made before keeps
  the admission number as its QR until a printed detail changes and a new version is written.

  Built in stage 5 PR 7 (`s5_certificate`, `lib/documents/certificate.ts`): kind `leaving_certificate`, reason `leaving` (Y10), template
  `certificate-1`, for the place a child left from. Its snapshot holds the institution's name and logo, the number, the date and the nine
  printed rows. Made by the leaving itself (`certifyLeaver`); leaving again in the same year after a return is a new version with the same
  number and reason `leaving`; a correction of the name, the admission number, the date of birth, the nationality or the parent while the child
  is away is one with reason `change`, also once the year is over, and nothing else of it ever moves (`correctCertificates`). It stands
  (`certified`) while the place is ended with a reason. **certificate_counter**: `institution_id` PK, `last` int ≥ 1: the number of the
  institution's last certificate (`RLC-TC-0007`), taken in the leaving's transaction, so gap-free; it never goes down (trigger). Audited; RLS on, nothing granted; emptied by
  the wipe.

## 4. State machines (enforced in `lib/workflows/transitions.ts`, tested exhaustively)
```
application:  submitted ─► needs_info ─► submitted        (info received, office action)
              submitted | needs_info ─► approved | rejected
enrolment:    approved ─► enrolled (allocation only) | withdrawn | completed (the night the year ends only)
              enrolled ─► completed | withdrawn
              enrolled ─► approved (a grade correction only, ADR-023)
              withdrawn ─► approved (back in the same year, on the same fees; a division is given again)
student:      active ─► withdrawn | alumni ;  withdrawn | alumni ─► active (rejoins, comes back)
```
Rules: `approved` and `enrolled` are reached only through `approveApplication` (or, from `enrolled`, a grade
correction: `correctApplication`) and `allocateDivision`; "Change status" sets only one of them: `approved` for a withdrawn child who comes back in the same year. The student's own status is worked out from
their years by one function (`settleStudent`; stage 5, DR-06, DR-63), in the transaction that changes a year: `active` while any year is
Approved or Enrolled, `withdrawn` when the last open one is withdrawn, unchanged by a completed year (the year end decides: `closeYears`, `decideLeaving`),
and `status_on` moves with it. Reason is mandatory for `rejected` and `withdrawn`.

## 5. Integrity rules the database enforces (not just the app)
1. Admission number unique across the whole group (`student.admission_no` UNIQUE) and never claimed by two open
   applications (partial unique index on `application.admission_no`).
2. One enrolment per student per academic year, and never two whose days overlap, at whichever institution.
3. An enrolment, division, tuition rate, application or fee plan can only name a grade of its own institution, and an
   application or transport rate an area of it (composite FKs). An application's plan is for its institution and year
   (`application_fee_plan_fk`); an enrolment's form too (`enrolment_application_fk`), and its plan also for its grade
   (`enrolment_fee_plan_fk`, checked when the save ends, since a grade correction moves both). What no key can say stands in
   the trigger `fee_scope`, raised as a foreign key violation: a plan line's fee type is of the plan's institution and year, its area of
   the plan's institution, and a fee type's amount is for a grade of the fee type's institution (DR-20).
4. A student's division belongs to the student's institution, year and grade (composite FK).
5. Fee amounts are integers ≥ 0; percent 0–100; capacity > 0. Signed by their nature: `term_entry.amount` (≠ 0, §10), a line
   of the books (≠ 0) and a bank statement's balance (§13), an arrear and what a salary line takes off (§14).
6. Every public table has the `change_log` trigger, except `change_log` itself, `rate_limit`, `bus_position` and the read marks (`bell_read`, `circular_read`, `family_bell_read`, `family_circular_read`) (reading is
   not a change, and a bus's position is kept 30 days only). `change_log` is append-only by trigger: no UPDATE, no DELETE, no TRUNCATE, for any role. One exception
   (M9b): the retention job's own transaction (`app.retention_purge` set) may delete the copies of `application`,
   `fee_plan`, `fee_plan_line`, `discount` and `email_send` rows, to purge a rejected form's audit copies 12 months after
   rejection (requirements §6 Q10, Q20), and only once that form or plan is gone (`s1_guards`): under the same switch the
   copies of a form that is still there are refused.
7. The tuition line of a fee plan cannot be removed.
8. Masters referenced by anything cannot be deleted (no `ON DELETE` action); they are disabled with `is_active = false`.
9. Nothing is deleted along with something else (`s1_guards`), but for what is only a part of its owner: a fee plan's lines
   and discounts, a salary's allowances, a login's profile, roles and read marks, and a family's read marks. A staff
   record keeps its person when the login goes, and a family its login's row. Who did something (`…_by` in HR's tables) has no foreign key, as the audit log's actor.
10. A table whose rows are kept refuses TRUNCATE too. The records checks in `tests/int/audit.test.ts` find by themselves a new
   table with a DELETE guard and no TRUNCATE guard, a trigger switched off, and a grant to the Data API's roles.
11. The rules of sums and order are kept here as well as in the workflows (`s1_last_guards`, DR-36): the terms hold what the money
   says (§10), days and months close in their order (§13), leaves never overlap (§14), a number counter never goes down, and
   `export_log` only grows.

## 6. Invariants the application enforces (with tests)
- Only `approveApplication` creates students, enrolments and letter v1, in one transaction (a parent can also be added on
  the student's page, below):
  lock the application `FOR UPDATE`; require status submitted/needs_info and a confirmed `admission_no`; if a
  student with that number exists it must have no enrolment this year (link it, set status active) else insert the
  student and guardians from the application's snapshot; compute the effective fee plan and **materialise** it
  (`frozen_at = now()`); insert the enrolment (status approved); build the letter snapshot → document v1; set the
  application to approved.
  Built in M5 (`lib/workflows/approve.ts`, ADR-017; the letter arrives with M6). Every check runs before the first
  write, so a refusal writes nothing: open status, confirmed number and date, then `lockAdmissionNo` and the number
  rule again (`numberConflict`), then the sibling verdict again (a chosen sibling still has a place in the form's year), then the number's holder:
  one whose name or date of birth differs from the form ("Not this child?") is linked only when the officer ticks
  "Same child" (`confirmLink`), never in bulk; an alumnus may come back (stage 5 PR 2); then a fee structure must exist. A
  linked student's person columns are refreshed from the form. **The family** (stage 4, `joinFamily`, `lib/workflows/family/family.ts`):
  the form's email finds it, under an advisory lock on that email, or a new one is made. A re-registered child who is the only one of
  theirs keeps it, and its login email becomes the form's; one with a brother or sister goes to the email's family. A family left without a
  child gives its email back. The form is the family's newest word: its home and the parents it names replace the family's, a blank clears
  nothing, and the same details change nothing. Then the documents of the family's children at the approving institution are refreshed
  (`inScope.family`), and a new home is marked for the transport coordinator on every year a child of the family rides. The audit log
  under the family's id is the note of what changed (reason `approve`). Bulk approve
  (`approveMany`) runs one transaction per form, those that claim no sibling first, then in admission-number order, and also refuses forms with open flags
  (sibling to verify, Emirates ID expired, photo missing, possible duplicate, this year changed, sibling's email differs).
  **An answer** (stage 5 PR 5; `application.student_id` set) is approved the same way, of that child only: `recordFromAnswer` writes the
  sections in `re_registration.changed` and any new file, `saveContacts` the family's (never `joinFamily`, never the home), and
  `pinForNextYear` the pin. The office's corrections on screen 5 add their sections (`answerCorrected`); columns the parent's page does not
  ask are refused there (`recordOnly`). The flags read the record's photo, the brother's or sister's waiting answer and whether this year changed: the grade the child
  goes to now (`answerChecks`). After any approval `siblingsFollow` looks at the brothers' and sisters' places and waiting answers.
  Built 20 Nov 2026: "Photo missing" can be fixed before approval, because the form's photo is a field behind the
  switch on screen 5 (`saveApplicationPhoto`, `lib/workflows/review.ts`), for open forms only. It is re-encoded and
  stored as the public form stores it, the row updated under the form's lock (so approval waits) with reason
  `unlock`, then the old object removed; a refused or failed save keeps the old photo. A decided form's photo is the
  student's (screen 12, `saveStudentPhoto`).
- `allocateDivision` (one or many enrolments): require status approved; set division; status enrolled; ID + OT card
  snapshots → document v1 each. Capacity exceeded = warning returned, not an error.
  Built in M7 (`lib/workflows/divisions.ts`; the cards arrive with M8): all or nothing. It locks the division row first
  (allocations into one division queue, so the count behind the warning is exact), then the enrolments in id order (no
  deadlock between overlapping selections); every one must be Approved and of the division's institution, year and
  grade, else nothing is written. It sets division, Enrolled, `allocated_by` / `allocated_at` and version + 1. From
  then on the form's list status is its enrolment's (`listStatus`, `lib/db/applications.ts`), so the dashboard
  counters, the tabs, the Status column and the CSV say Enrolled.
- A lock-switch save of a form, a student, a family or a fee plan (the rule `saveUnlocked`; each workflow does it
  itself): optimistic concurrency (`WHERE version = expected`),
  `reason = unlock` on the audit entry, then `refreshDocuments(enrolment)`.
- `refreshDocuments(enrolment)`: rebuild each snapshot; insert a new version only when `content_hash` changed. No
  hand-maintained list of "printed fields" — the snapshot builder *is* the list.
  Since stage 1 (PR 6, DR-32) only the changing institution's documents are refreshed (`inScope.student(id, institutionId)`), and a
  year whose last day is over writes a first version but never a new one.
  Built in M6 (`lib/documents/refresh.ts`): approval writes letter v1 in its own transaction; every fee or discount
  save on an approved form refreshes its letter (`bump` in `lib/workflows/fees.ts`); masters saves of what letters
  print (institution record, program, grade and the institution's own academic year names) refresh the letters in that scope
  (`refreshLetters`). A refresh locks the enrolment row, so two saves never write the same version. Details sections
  close once a form is decided, so nothing else changes a printed detail until student details unlock (M9).
  Built in M8: `refreshDocuments(tx, enrolment, reason)` rebuilds the letter and both cards and writes a version per
  kind whose hash moved. The letter is born only at approval (reason `approval`) and is refreshed later only if one
  exists, so a carried-over pupil gets none; the cards are born once the enrolment has a division (reason
  `allocation`), later versions `change` or `photo`. `refreshLetters` became `refreshDocumentsIn` (every enrolment
  with any document). `saveStudentPhoto` (`lib/workflows/students.ts`) refreshes the student's documents at that institution with
  reason `photo`; its upload control comes with M9's student record.
- `changeStatus` (M9a, `lib/workflows/students.ts`): `UPDATE enrolment … WHERE id AND version = expected AND status
  IN (choosableFrom(to))`, audited `change_status`; the moves offered are `statusChoices` (never `enrolled`; `approved` only
  from Withdrawn, below).
  Withdrawn also withdraws every later year of the child that is Approved or Enrolled, at either institution, with the same day and reason
  (stage 5 PR 2, DR-06): each loses its months, its bus place and its waiting requests as this one does. Locked first, in the one order: the
  student, the years by first day, their plans, then their buses. The student's status follows (§4); Completed leaves the student Active (Alumni
  comes with the year's end). No document gets a new version: none prints the status, and a withdrawn child's letter keeps its fees (`letterSnapshot`, the owner, 30 Dec 2026). A child who has left gets the leaving certificate in the same
  save (`certifyLeaver`), for the place they were last at school in; none for next year's place alone given up, or for a child who never came.
- `closeYears` (stage 5 PR 7, `lib/workflows/year-end.ts`; DR-43, DR-63), daily, before anything reads the new year: every institution's year
  whose last day has passed and that is not closed (or has a place given back since), one transaction each. Under the year's places lock
  (`lockPlacesOf`), the year, the students by id and their enrolments: every Approved or Enrolled place becomes Completed on the last day; leave,
  transport and change requests still waiting are closed, with no person as who answered; a child not coming back, or in a grade that leaves, with no
  later place becomes Alumni with the certificate; the others wait. `decideLeaving` does the same for one who waits; `moveHomes` gives a family the
  home held on the answer approved last, on the first day of the year it is for.
  **Back in the same year** (PR 9 of stage 1, migration `s1_return`; C3, the owner's Q8): Withdrawn → Approved on the same
  enrolment, number and fee plan. The date is the day of return, from the day they left to the year's last day. The
  withdrawal keeps what it took off each line in `fee_plan_line.unticked_mask`; those months are ticked again from the month of
  return (`tickFrom`), a month unticked by hand stays off, payments, refunds and credit notes stay. The division is given up,
  the student is Active again, and the letter is re-priced whatever was paid (reason `return`). The database refuses it
  (`enrolment_no_overlap`) when the child is placed for the same time in another year.
- `saveStudentSection` (M9a): the student record behind the switch (screen 5's sections on `student`, `family` and `guardian`;
  the pickup point on the opened enrolment, kept only with transport). The student's `version` guards the child's own and the family's
  `version` what is the family's (father, mother, home, email), since a brother's page saves the same record; a parent's save moves only the family's. The audit reason is
  `unlock`, then the documents at that institution are refreshed: the child's, or every child's of the family when something of the
  family changed. Rows are locked in one order: the student, the email, the family, the enrolments. **Who may** (DR-42, blueprint §5):
  the office that `officeHolds` the child, or for the parents any child of the family. A parent may be removed
  only while the other is on record. Its actions authorize `student.unlock.details` (Health: `student.health`) against the enrolment's
  institution before anything is read or stored, the photo included (`savePhotoAction` → `saveStudentPhoto`).
- Division moves (owner decision 23 Nov 2026, ADR-022, `lib/workflows/divisions.ts`):
  - `saveDivision` (screen 8, behind the switch, `division.manage`) also renames. A name another division of the
    institution, grade and year already has, in any letter case, is refused at the name field. The division row is
    locked before its name is read, and naming in one grade and year is serialised (`lockDivisionNames`, an advisory
    lock, also taken by `createDivision`), since the unique key compares names as typed. A changed name runs `refreshDocumentsIn(tx, inScope.division(id), "change")` in
    the same transaction: the cards get a new version; the letter prints no division and keeps its version.
  - `moveStudent` (screen 12's Division section, `moveDivisionAction`, `enrolment.allocate` against the enrolment's
    institution): locks the target division, then the enrolment; requires a division of the enrolment's institution,
    year and grade (the composite FK of §5.4 backs it), the expected `version` and status Enrolled; sets the division
    and version + 1, audited with reason `unlock`; `refreshDocuments(enrolment, "change")` gives both cards a new
    version. Over capacity warns, as in `allocateDivision`. `allocated_by` / `allocated_at` keep the first
    allocation. The roll is computed on read, so both divisions' rolls follow.
- Corrections after approval (owner decision 23 Nov 2026, "Option A", ADR-023, `lib/workflows/correct.ts`):
  `correctApplication` (screen 5's "Officer confirms" behind its switch, `correctAction`, `application.correct`
  against the form's institution) takes grade, type and date of an approved form whose enrolment is Approved or
  Enrolled; never the admission number, the institution or the year. Under the form's lock and at its `version`:
  a grade or type change re-prices the frozen plan (`repriceInput`: the corrected grade and type's tuition and fee
  types from the sheet; ✕ lines, selected fee types, one-off lines, discounts and the frozen transport line kept;
  amounts set by hand on grade lines go back to the sheet) and is written by `freezePlan` only when the request
  carries "checked" and the fingerprint of the plan the officer was shown; otherwise it answers `check_fees` with
  the changed lines and yearly totals and writes nothing. Then the form's and the enrolment's grade, program, type
  and date, and `refreshDocuments(enrolment, "change")` (one new letter version). A grade change of an Enrolled
  student also clears `division_id`, `allocated_by`, `allocated_at` and sets status `approved` (the composite FK
  forbids a division of another grade); the cards stay as printed until the next allocation writes their next
  versions. Audited with reason `unlock`.
- Fee structure edits never touch any `fee_plan` row (frozen plans are materialised; unfrozen plans recompute on read).
- Sibling verification (owner, 23 Nov 2026): a sibling chosen from the search must have an Approved or Enrolled year of the same name as
  the form's, at either institution (stage 5 PR 2, DR-06; before it, an `active` person), at any age; Verified
  with none chosen is a check by hand (`sibling_student_id` null). It stores the chosen student id, who verified and
  when. The 10% discount row is inserted/removed with the verdict (M5:
  `syncSiblingDiscount`, called by the verdict and again by approval). It follows the sibling's place in a year (stage 5 PR 5;
  `lib/workflows/siblings.ts`, called by an approval, a withdrawal, a return and an answer): `siblingsFollow`, one approval, withdrawal or return of a year at a time (`lockPlacesOf`, an advisory lock on the year's name), on
  each brother's and sister's place of the year of that name, through `recordPlanChange` (version, fee note, letter), and on their answers
  that wait (`settleAnswer`). A brother or sister is one of the family, or the one verified on a form of theirs (`siblingIds`).
- Admission number (M4, ADR-015): `confirmApplication` locks the form, takes `pg_advisory_xact_lock(hashtext('admission_no:'
  || no))`, refuses a number on any student for a new admission and, for a re-registration, a student who already has an
  enrolment in the form's year; the partial unique index refuses a second open form. `approveApplication` takes the same
  lock before inserting a student. Every other check (Emirates ID past the AY end, duplicate name + DOB, photo, sibling
  claim) is computed on read and only warns.
- Status changes (`lib/workflows/transitions.ts`) run as `UPDATE … WHERE status IN (<states that may move there>)`;
  lock-switch saves add `WHERE version = expected` and require an open form (`submitted`, `needs_info`).

## 7. Fee engine contract (pure TypeScript, `lib/fees`)
Input: structure for (institution, year, grade) — tuition new/rereg, applicable fee types with amounts, transport
rate for the chosen area; enrolment facts — admission type, transport opt-in; plan diff — overridden / removed /
added lines; discounts. Output: effective lines (label, basis, amount, annual value, standard amount, flags), tuition
breakdown (annual, total percent, percent amount, flat amount, net, terms t1/t2/t3), totals (one-time, monthly per
month, monthly per year, year total), the yearly table (on admission / term 1 / term 2 / term 3 / year) and the exact
letter lines including discount lines.

Arithmetic (integers only): `percentAmount = floor((annual × pct + 50) / 100)`; `net = max(0, annual −
percentAmount − flat)`; `t1 = floor((net × 30 + 50) / 100)`; `t2 = floor((net × 40 + 50) / 100)`; `t3 = net − t1 −
t2`; monthly lines × their ticked months (ten in the cases below). Golden cases (must all pass before anything else is built on the engine):

| Case | Tuition | Terms |
|---|---|---|
| G1–6 new | 6,500 | 1,950 · 2,600 · 1,950 |
| G1–6 new + sibling | 5,850 | 1,755 · 2,340 · 1,755 |
| G7–9 new | 6,800 | 2,040 · 2,720 · 2,040 |
| G7–9 new + sibling | 6,120 | 1,836 · 2,448 · 1,836 |
| G7–9 re-registration | 6,300 | 1,890 · 2,520 · 1,890 |
| G7–9 re-reg + sibling | 5,670 | 1,701 · 2,268 · 1,701 |
| G7 re-reg + sibling 10% + "Staff child" 5% + AED 100 | 5,255 | 1,577 · 2,102 · 1,576 |

Whole-plan goldens from the wireframe: Aisha (G7 re-reg, books 600, uniform overridden to 0, robotics 50 × 10,
Baniyas 330 × 10, registration 0, tuition 5,255) = **9,655**, yearly 600 / 2,717 / 3,622 / 2,716; Daniel (KG-1 new,
200 + 400 + 300 + 6,000 + Al Wathba 3,800) = **10,700**; Hannah (G7 re-reg, no transport, no discount,
0 + 600 + 350 + 6,300) = **7,250**. Plus: no discount → no discount lines; 0% + AED 0 → no line; percents summing
over 100 → net 0 and a warning; removed line absent from totals and letter.

Built in M1 (`lib/fees`, types in `lib/fees/types.ts`, fixtures in `tests/factories.ts`). Decisions made while
building it: a `selected` fee type joins a student's plan when an amount is set for it (an override row), so the M5
mapping is rows → `overrides` / `removed` / `added`; an override or removal for a line the structure no longer has is
ignored; a student without transport has no transport line (none on the letter); the letter's fee particulars run
one-time fees, then "Transportation fee / year", then other monthly fees "/ year", then terms 1–3, total tuition,
total fee, then one line per discount given; warnings are `percent_over_100` and `discount_exceeds_tuition`.

## 8. Identity and sensitive data
- `emirates_id` is stored as entered (format `784-YYYY-NNNNNNN-N`, validated) and shown masked in lists; shown in full
  on the record and the letter only.
- Photos live in a private Storage bucket under `applications/<id>/` then `students/<id>/`; served by short-lived
  signed URLs from the server. Built in M8: a photo saved after submission is stored as
  `students/<id>/photo-<12 hex of sha256>.jpg`, a new name per image, so earlier versions keep their photo; a form's
  photo stays at `applications/<id>/…` (nothing needs it moved). Since 20 Nov 2026 the form's photo is named the same
  way, `applications/<id>/photo-<12 hex>.jpg` (`photoPathFor`, the public form and screen 5 alike), so a replacement
  is a new object and the audit shows the change; forms from before keep `photo.jpg`.
- The sibling search endpoint returns only name, grade, institution (with its colour), admission number and active flag.
- The "Possible duplicate" flag (M3) compares name + date of birth against every form of a year whose days overlap this one's, in **any**
  institution, so an officer can learn that a same-name, same-birthday form exists somewhere they cannot open. This
  is less than the sibling search already discloses, and catching one child applied to both institutions is the
  point (requirements §6 Q15, answered: as built).

## 9. Open modelling points (decide when the milestone arrives, not before)
- ~~Whether `document.pdf_path` is populated eagerly or lazily~~ Decided at M6: neither; there is no PDF cache. A
  one-page letter renders in well under a second, and with no cache a version can never drift from its snapshot.
- Whether `application` keeps the form as columns (current design, needed for list filters) or additionally stores
  the raw submission JSON for forensic completeness. Default: columns only; the audit log already records changes.
- ~~Promotion will add `enrolment.promoted_from_enrolment_id`~~ Decided in stage 5: no such column; `re_registration` ties this
  year's place to the form that makes next year's.

## 10. Phase 2 — Fee collection (designed 24 Nov 2026; built from M10, requirements Part 2)
Designed before any migration, as §5 of `docs/workflow.md` asks. Money stays whole dirhams except the VAT split
(ADR-025). Every new table has RLS on, no policies and the audit trigger (the schema guards in `tests/int/audit.test.ts`
fail otherwise). Money records are append-only (ADR-026).

```
enrolment ──> fee_plan ──< fee_plan_line (+ month_mask, term)
    │
    ├──< payment (receipt_no; cancelled_* once) ──< term_entry >── refund
    ├──< refund (credit_note_no)                        (signed, per term; Σ = money held)
    ├──< fee_change_note
    └──< document (+ receipt, credit_note, refund_letter; payment_id / refund_id) ──< email_send
institution (+ TRN, bank, receipt and credit-note formats) ──< number_counter (institution, kind, year)
    └──< issued_number (institution, kind, number: each once)
```

### Changes to existing tables
- **user_role** gains `accountant` (ADR-028 for its permissions) and `institution_admin` (ADR-040; roles are per institution in `staff_access.role`).
- **institution** gains `trn`, `bank_name`, `bank_account_name`, `bank_account_no`, `iban` (text, nullable; a
  receipt is refused while TRN is empty), `receipt_no_format`, `credit_note_format` (ADR-019's rules plus a `{T}` token and a
  required year token). The migration sets `<SHORT_CODE>-T{T}-{YYYY}-{NNNN}` and `<SHORT_CODE>-CN-{YYYY}-{NNNN}`.
- **academic_year** holds the first numbers, `receipt_start` and `credit_note_start` (CHECK 1–999999, 1 for a new year). Until
  `s1_numbers` (stage 1, DR-51) they were the institution's; the migration moved them to its year of that day.
  Built in M10: `user_role` gained `accountant` in a migration of its own (`m10_accountant_role`); the institution
  columns came with `m10_institution_receipts` (formats added nullable, set from `short_code`, then NOT NULL). TRN 15 digits and IBAN `AE` + 21 digits with ISO 13616 check digits, both stored without
  spaces (`receiptSettingsInput`). `{T}` only in the receipt format; a credit note's format refuses it. The two formats of
  one institution differ, the counter width ignored (`sameFormat`); another institution may use the same one, its numbers
  are its own (stage 1, DR-23). A changed format or first number affects the next number only.
- **fee_plan_line** gains `month_mask` (since `s1_months` an integer ≥ 0, a month being its place in the year: below), used by monthly and tuition lines, and `term` smallint (1–3), present exactly for one-time lines (backfilled 1).
  The partial unique "one transport line per plan" becomes one per (plan, area), so an area change adds the new area
  as a second transport line; tuition stays one per plan.
- **document** gains kinds `receipt`, `credit_note`, `refund_letter`, reasons `payment`, `refund`, `cancellation` (and `return`, since `s1_return`),
  nullable `payment_id` and `refund_id`; prints are recorded in `document_print` (below), so documents stay
  unchangeable. The unique (enrolment, kind,
  version) becomes partial to the versioned kinds (letter, cards, and since `s5_certificate` the leaving certificate); a receipt or credit note is unique per payment and
  kind, a refund letter or credit note per refund. A money document is version 1 and never superseded.

### New tables
- **payment**: `id`, `enrolment_id`, `institution_id`, `academic_year_id` (composite FK to the enrolment's), `amount`
  int > 0, `received_on` date (not after the day it is saved), `mode` enum (`pos`, `cash`, `nomod`,
  `account_transfer`, `other`, `cheque`), `reference` (required unless cash or imported), `note` (required for other), `receipt_no` UNIQUE in its institution except over cancelled imported payments (a partial index, M16 Q8 A: the corrected row takes the sheet number again; `issued_number` keeps a receipt of ours off any used number),
  `before_vat_fils`, `vat_fils` (CHECK sum = amount × 100), `created_by`, `created_at`; `cancelled_at`,
  `cancelled_by`, `cancel_reason`, `credit_note_no`, all null or all set. A trigger refuses deletes and any
  update except setting the cancellation columns once.
- **online_payment** (stage 4 PR 6, `s4_online`; ADR-060; written only by `lib/workflows/collection/online.ts`): one asking of a family, or of a payment link, at one institution, or a payment Nomod reports that Raiz did not ask for. `id` (the reference Nomod gets),
  `institution_id`, `family_id` (a login's only), `what` (`month`, `all`), `amount_fils` asked, `paid_fils`, `currency`, `source` (`login`, `link`, `elsewhere`), `status` (`waiting` → `paid` or `to_match`; `to_match` → `matched` or `paid_back`: a trigger lets it only move forward), `why` it
  waits to be matched (`amount`, `above_pending`, `not_ours`, `not_ready`, `twice`, `no_charge`), `checkout_id`, `charge_id` (once for an institution, however Nomod writes it), `paid_at`, `fee_fils`, `asked_by`, `decided_by`, `decided_at`. What was asked never changes, what was reported is written once (the currency with it), no row is deleted.
- **online_payment_part**: what was asked for each child's year: `online_payment_id`, `enrolment_id`, `amount`; composite keys through `institution_id`, so one payment never holds two institutions. Insert-only.
- **nomod_event**: each event Nomod reported, once by its id for an institution; no payload and nothing of the payer is kept. Also a checkout of ours that Nomod calls expired or cancelled (`closed:<checkout id>`), which the daily run then stops asking about. Insert-only.
- **pay_link**: the officer's payment link for one child's year: `token_hash` (sha-256; the token is only in the link), `what`, `until` (30 days), `created_by`.
  `payment.online_payment_id`: set exactly when `created_by` is empty (CHECK), once for each child's year. `term_entry.created_by` may be empty for a payment and `book_entry.created_by` for a fee, no other.
- **term_entry**: the money held against each term. `id`, `enrolment_id`, `term` 1–3, `amount` int ≠ 0 (signed),
  `kind` enum (`payment`, `cancellation`, `carry_out`, `carry_in`, `refund`), `payment_id` / `refund_id` /
  `carry_id` (the one matching the kind), `created_by`, `created_at`. Insert-only (trigger). **Paid for a term = the
  sum of its entries.**
- **refund**: `id`, `enrolment_id`, `term`, `amount` int > 0, `refunded_on`, `mode`, `reference`, `reason` NOT NULL,
  `credit_note_no`, `before_vat_fils`, `vat_fils`, `created_by`, `created_at`. Insert-only.
- **issued_number** (`s1_numbers`, DR-24): PK (`institution_id`, `kind`, `number`), every number that is on a document. Triggers
  list a payment's receipt and a cancellation's and a refund's credit note, so no two documents of an institution share a number,
  whichever table they are in. Only an imported payment may repeat a listed number. Insert-only, audited, RLS on, no grants.
- **number_counter**: PK (`institution_id`, `kind` enum (`receipt`, `credit_note`), `academic_year_id`), `last` int.
  Taken with one `insert … on conflict do update … returning` (below) inside the transaction that writes the payment, so numbers are
  gap-free and two collectors queue (ADR-027).
  Built in M10 (`lib/db/schema/collection.ts`; migrations `m10_number_counter` and `m10_number_counter_audit_rls`):
  `last` CHECK ≥ 1, FKs to `institution` and `academic_year`, the audit trigger, RLS on with no policies, no grants
  to `anon` or `authenticated`. `takeNumber` (`lib/workflows/collection/numbers.ts`) is one statement, `insert …
  on conflict do update set last = greatest(number_counter.last + 1, start) returning`. The year is the institution's own one that
  the day is in (`seriesYear`; between two years the next), not the year the money is for, and `{YYYY}`, `{T}` and the start
  come from it (stage 1, DR-46); the day is the payment date, or the one a credit note is issued on. A number past the 40-character rule
  throws `NoNumbersLeft` (`no_numbers_left`) and the caller's transaction rolls back. `nextNumber` (`lib/db/numbers.ts`)
  reads the same without writing for screen 10's "Next". The test-data wipe deletes the rows.
- **fee_change_note** (M13): one row per F2 save of fee lines or discounts: `id`, `enrolment_id`, `fee_plan_version`
  (the version the save produced), `summary` NOT NULL (what changed, worded by the workflow), `note` (the reason;
  required once payments started, enforced by the workflow, NULL before), `created_by`, `created_at`; index on
  (`enrolment_id`, `created_at`). Insert-only (trigger, as the money rows), audited; written in the same transaction
  as the save; F2's Activity lists it beside the payments.
- **email_send**: see §12 (built in PR 5 of the owner's changes of 8 Dec 2026, which replaced M15's design). One row
  per address and attempt; "Send again" adds rows.

### Decided after the plan-ready review (24 Nov 2026; requirements P2.11)
- **academic_year** (since `s1_years` each institution's own, §3): 2027–2028 becomes 1 April 2027 – 31 March 2028 by migration (M10; built as
  `m10_academic_year_april`, the seed's fictional 2026–2027 likewise; no letter or card prints the year's dates). 
- **The year's months** (ADR-050; `s1_months`). A month is its place in the year, bit 0 = the calendar month of the first day.
  `academic_year.term_months integer[3]` NOT NULL: the billed months of Terms 1, 2 and 3 as masks, in order, none empty, inside the
  year (CHECKs). An April year of today is `{7,480,3584}`: April to June, September to December, January to March. `termOf(date, year)`
  is Term 1 up to the end of its last billed month (earlier dates included), then Term 2 up to the end of its own, then 3.
  `fee_plan.months_from date` and `fee_plan.term_months integer[3]` are the year as it was at approval: set exactly from then on
  (`fee_plan_frozen_year`). Money and columns of an approved child come from the plan's copy, due dates from the year.
  `month_mask` 2147483647 means every month the year bills: the default of `fee_type` and of a plan not yet approved; an approved
  plan holds its months one by one. A change of a year that takes away a month an approved child has ticked, or moves it to
  another term, is refused (`saveAcademicYears`).
- **document_print** (new, insert-only): `document_id`, `via` (`print`, `download`, `email`), `printed_by`, `printed_at`. The
  first row is the original; a later render says COPY. `document` itself stays unchangeable (M6's trigger).
  `s4_prints` (stage 4 PR 5): `printed_by` may be empty and `family_id` → family stands beside it, never both (CHECK
  `document_print_by_one`): a member of staff, a family through its own login, or, with neither, a mail the system sent by itself.
- **payment.imported** boolean: a carried-over payment keeps its original number in `receipt_no`, has no receipt
  document and no VAT columns of its own (the sheet's invoice was the tax invoice). The institution's first receipt
  number continues after the sheet's last. The rows come from `scripts/ops/import-payments.ts` (M16:
  `importPayments`, one transaction, reason `import`, each row split over the terms by `allocate`, no number taken);
  the web app never writes one. An imported payment can be cancelled (M16 Q7 A, migration `m16_cancel_imported`): the
  check `payment_cancelled_together` then needs the credit-note number to be present for a normal payment and absent
  for an imported one (`(credit_note_no is not null) <> imported`); `cancelReceipt` (the admins only) writes the
  cancellation columns and negating `cancellation` entries, no number, no document. A refund of a term overpaid by
  imported money is the ordinary refund (Q6 A, no schema change).
- **number_counter** rows are made on first use (`insert … on conflict do update set last = greatest(last + 1,
  start) returning`), for the academic year the money is received in; raising that year's first number skips ahead, lowering it
  does nothing.
- **enrolment** gains UNIQUE (`id`, `institution_id`, `academic_year_id`) if the composite FKs need it.
- **Discounts after approval** are written by fee collection's workflows (`fee.adjust`).
- **Phase 1 code that must change** (named so no milestone misses it): `freezePlan` deletes and re-inserts every line
  (`lib/workflows/fees.ts`), so the re-price of a correction (`correct.ts`) must keep each line's month ticks and
  term by line key (M13); the mid-year ticks and `term` follow the confirmed admission date on read before approval and are written by
  `freezePlan` (M11, plan decision 3); `frozenBase` / `lineKey`
  (`lib/applications/fee-plan.ts`) and `computeFeePlan` assume one transport line and must key transport by area
  (M13); `letterFacts` (`lib/db/documents.ts`) reads the plan as it is now and must follow the letter rule of P2.11
  (M11 for mid-year joiners, M13 for the rest); the test-data wipe (`scripts/ops/wipe-test-data.ts`) learns each new
  table in the milestone that adds it, money tables included, and resets `number_counter`.
- **Built in M11** (`docs/plans/M11.md`; migration `m11_months_terms`): `fee_plan_line.month_mask` (ten places then; the
  year's own months since `s1_months`, above) and `term` (1–3, set exactly on one-time lines; existing ones backfilled to 1); one tuition line per
  plan and one transport line per area (`fee_plan_line_transport_area`). Before approval the ticks come from the
  confirmed admission date on read (`loadPlan` → `joinTicks`), pre-approval rows store a placeholder `term = 1`, and
  `freezePlan` writes the real values; a row added to a frozen plan takes the join date's ticks at once; a grade or
  type correction re-derives every line's ticks from the date. `computeFeePlan` gives `terms` (one-time of the term +
  ticked monthly + ticked tuition shares), and the letter prints the ticked figures. Fee collection reads in
  `lib/db/collection.ts`; the pending CSV is logged in `export_log` as `fee_pending_csv`.
- **Built in M12** (`docs/plans/M12.md`; migrations `m12_document_kinds`, `m12_payments`, `m12_entry_payment_key`,
  `m12_receipt_payment_key`): `payment`, `term_entry` and `document_print`, insert-only (`payment_guard` lets only a
  first cancellation through and refuses a payment inserted already cancelled; entries and prints refuse UPDATE and
  DELETE; TRUNCATE refused on all three), audited, RLS on, no grants. Composite keys tie an entry and a receipt to
  their payment's own enrolment (`term_entry_payment_fk`, `document_payment_fk`). `collectPayment` locks the
  enrolment, then the fee plan, then takes the receipt number (`number_counter`, gap-free, rolled back with the
  payment). VAT in integer fils (`vatSplit`, ADR-025), checked by `payment_vat`. Paid figures come from the ledger
  (`paidByTerm`); the payments CSV is logged as `payments_csv`. Each serve of a receipt is a `document_print` row: the
  first is the original, later ones print COPY. For M13–M14: collect's balance sums every entry kind while the
  receipt's "paid this year" counts `payment` entries only; align them when carry and refund entries arrive.
- **Built in M13** (`docs/plans/M13.md`; migration `m13_fee_change_note`): `fee_change_note`, one insert-only,
  audited row per change to a frozen plan (an F2 fee-lines or discount save, a withdrawal), with the plan version it
  produced, the change in words (`changeSummary`) and the reason (NULL only before any payment that is not
  cancelled). Transport is keyed by area: the plan's first transport row keeps `transport`, each later area
  `transport:<areaId>`, and every row keeps its own `area_id`. F2's saves (`lib/workflows/collection/fees.ts`) lock the
  enrolment, then the plan, check its version, and end in `recordPlanChange` (version + 1, the note, the documents).
  Screen 6 refuses fee and discount saves once the form is approved. After the first payment that is not cancelled a
  new letter version keeps the previous version's fee section and transport figure, except for a correction or a return in the same year
  (`refreshDocuments(…, "correction")`). A withdrawal unticks every monthly and tuition row after the effective month;
  a grade or type correction keeps every row's ticks and term by line key (a line only the new grade has starts from
  the join), and a date correction moves them (`moveJoin`).
- **Built in M14** (`docs/plans/M14.md`; migration `m14_refunds`): `refund`, one insert-only, audited row per refund
  of an overpaid term (term 1-3, whole-dirham amount > 0, date, mode, reference unless cash, a non-blank reason, a
  `credit_note_no` no other document has (`issued_number`), the VAT split in fils summing to amount x 100; a trigger refuses UPDATE, DELETE and
  TRUNCATE, RLS on, no grants). `term_entry` gains `refund_id` (composite FK to the refund's own enrolment) and
  `carry_id` (shared by a carry's `carry_out` and `carry_in`, a partial UNIQUE (`carry_id`, `kind`)); the check
  `term_entry_key` lets each kind name only its own key. `document` gains `refund_id` (composite FK, partial UNIQUE
  with `kind`); a `refund_letter` needs it and a `credit_note` has exactly one of `payment_id` and `refund_id`. Since
  `s1_guards` a receipt names its payment alone, a refund letter its refund alone, and the letter and the cards neither. No row
  is updated or deleted by the migration. `m14_refund_entry_once`: one `term_entry` per refund (partial UNIQUE).
  A credit note is dated the day it is issued; a cancellation's cites the receipt by its printed (issue) date. The
  receipt's paid figures count every entry of a term, carries and refunds listed by name.
- **Ownership for the guard test** (blueprint §8): `lib/workflows/collection/**` may write `payment`, `term_entry`,
  `refund`, `refund_request`, `number_counter` (`issued_number` is written by its triggers), `online_payment`, `online_payment_part`, `nomod_event`, `pay_link`, `fee_change_note`, `document_print`, `document` (money kinds), `export_log`,
  `fee_plan_line`, `discount` and `fee_plan` (version); Phase 1's workflows never write the money tables.
  `email_send` has one writer for every portal, `lib/workflows/email.ts`.
- **The letter for a mid-year joiner:** each term and the yearly table count only the ticked months (a term with none
  shows 0); "Transportation fee / year" is the ticked months × the rate.

### Invariants the application enforces (with tests)
- **Money adds up:** for every enrolment, Σ `term_entry` = Σ non-cancelled payments − Σ refunds, after every action. The database
  checks it too when a transaction ends (`fee_sums_broken`, `s1_last_guards`): a payment is in the terms with its whole amount, a
  cancelled one is taken out of each of them, a refund leaves its own term, and a carry's two halves are the same child's,
  opposite, one term apart.
- **Oldest first:** a payment's entries fill terms 1 → 2 → 3, each up to what that term still owes (total − paid,
  never below 0); the payment is refused above the year's balance.
- **Cancel** writes, for each of the payment's entries, the same amount negated (`cancellation`), sets the payment's
  cancellation columns and takes a credit-note number, in one transaction; never twice.
- **Carry** moves at most a term's overpaid amount to the next term (`carry_out` −x on one, `carry_in` +x on the
  next, one `carry_id`); not from Term 3.
- **Refund** takes at most a term's overpaid amount (`refund` −x) and a credit-note number.
- **Admission side closed after approval:** screen 6's fee and discount saves are refused once the enrolment is
  approved; fees and discounts change in fee collection, and once there is a non-cancelled payment a save needs a
  `fee_change_note`.
- **Officer scope:** an admission officer collects, adjusts, carries and asks for a refund for every student of their
  institution, placed or not (ADR-040); refunds and cancels are others' (`lib/authz`).
- **Mid-year joiner:** at approval, monthly and tuition lines get the months before the admission month unticked,
  and one-time lines the term of the admission month (a month between two terms counts to the next one).
- **Withdrawal:** at the status change, every month after the effective date's month is unticked on every monthly
  and tuition line, in the same transaction.
- **Letter:** until the first payment a fee or discount save re-issues the letter; after it a new version for any
  other reason carries the previous version's fee section, as a withdrawn child's letter does paid or not, and only a correction (ADR-023) or a return in the same year re-prices it.
- **Cancel** is refused if it would leave any term with less than zero paid.

### Collection maths contract (pure, beside the fee engine in `lib/fees`, golden tests)
- `monthSplit(termAmount, months)`: whole dirhams, the first months one more when it does not divide (1,577 over 3 →
  526 · 526 · 525; 2,102 over 4 → 526 · 526 · 525 · 525).
- `computeFeePlan(…).terms`: each term's total from the lines, their month masks and terms, discounts applied to tuition as
  today. With every month ticked it equals the letter's yearly table (Aisha 3,317 · 3,622 · 2,716 = 9,655, the 600
  one-time fees in Term 1).
- `allocate(amount, owed[3])`, `vatSplit(amount)` (ADR-025), `termOf(date, year)`, `termStart(term, year)` and
  `isDue(term, today, year)`, where `year` is the first day and the three terms' billed months (ADR-050).
- Goldens: Aisha with December transport unticked 3,317 · 3,292 · 2,716 = 9,325; Daniel (KG-1 new, Al Wathba) with
  November–December transport unticked 3,840 · 3,160 · 2,940, Term 2 overpaid 760 after paying 3,920; VAT 960 →
  914.29 + 45.71, 1,292 → 1,230.48 + 61.52, 760 → 723.81 + 36.19.

## 11. The owner's changes of 7 Dec 2026 (ADR-038; plan `docs/plans/changes-7dec.md`)
Three additive changes, each with a default that leaves every existing row's figures as they are.

- **fee_type** gains `month_mask` (since `s1_months` `integer NOT NULL DEFAULT 2147483647`, every month the year bills; CHECK ≥ 0;
  CHECK `charge_basis = 'monthly' OR month_mask = 2147483647`) and `term smallint` (CHECK 1–3; CHECK `(charge_basis = 'one_time') = (term IS NOT NULL)`; the
  migration sets 1 on existing one-time types before adding the check). A type's grades stay its `fee_type_amount`
  rows; a new type is created with them in one transaction. `copyYearFees` (to the next year) and `copyFees` (from the other institution) carry both columns.
- **fee_plan_line** gains `month_amounts integer[]` (nullable; since `s1_months` one slot per calendar month of the year, CHECK 1 to
  31 slots, each null or ≥ 0; nulls inside mean "the usual figure"). Written only on a frozen plan (F2); an all-null
  save stores null. Every copy of a line (freeze, F2 saves, the drizzle row type through `planLineColumns`) carries
  it.
- **application** and **student** gain `emirates_id_doc_path`, `sponsor_emirates_id_doc_path`, `passport_doc_path`,
  `other_doc_path` (text, nullable): the path of one PDF in the private bucket `documents`, as `photo_path` is in
  `photos`. A CHECK keeps each under its record's folder (`applications/<uuid>/…pdf`; a student's also
  `students/<uuid>/…pdf`). Approval copies them; a re-registration's blank keeps the student's; retention deletes a
  rejected form's objects. Bucket `uploads` (private, JPEG or PDF, 2 MB) holds the parts chosen but not yet sent, named by a random
  token, swept after 24 hours. Neither bucket has storage policies.

**Engine contract additions** (`lib/fees`, golden tests unchanged):
- A month's figure is `month_amounts[i] ?? usual`, where usual is the line's amount (monthly lines) or the month's
  `monthSplit` share of its term (tuition). Term totals, the year, `monthlyIn`, `tuitionTerms` and `monthFigures` all
  read a month's figure; an unticked month counts 0 whatever its figure.
- A line from a fee type takes the type's months and term (`FeeTypeRate.months`, `.term`); in a plan not yet frozen
  they are combined with the joining date: months = type's ∩ the join ticks, term = the later of the type's and the
  join's. An added line (one-off or `selected` type) keeps the months and term chosen when it was added, combined the
  same way.

## 12. The owner's changes of 8 Dec 2026 (ADR-041; plan `docs/plans/changes-8dec.md`)
**New tables** (each audited, RLS on with no policies, as every table):
- **refund_request** (PR 2): `id`, (`enrolment_id`, `institution_id`, `academic_year_id`) → enrolment, `term` smallint 1–3, `amount`
  integer > 0 (whole dirhams), `reason` text not blank, `requested_by`, `requested_at`, `status` enum
  `refund_request_status` (`pending`, `approved`, `declined`), `decided_by`, `decided_at`, `decline_reason`,
  `refund_id` → refund. Checks: approved ⇒ `refund_id`, `decided_by`, `decided_at` set; declined ⇒
  `decline_reason` not blank and no refund; pending ⇒ none of the decision columns. A partial unique index allows one
  pending request per (`enrolment_id`, `term`). Not a money record: it changes state once, through
  `approveRefundRequest` or `declineRefundRequest`; the refund it leads to is the ordinary insert-only `refund`.
  Since `s1_refund_request` (stage 1, PR 8) the institution and the year are the enrolment's own, by that key, and a trigger
  (`refund_request_decided_once`) allows one change: pending → approved or declined, with nothing that was asked changed.
  As built (migration `20261209104805_refund_requests`): `requested_by` and
  `decided_by` → user_profile; (`refund_id`, `enrolment_id`) → refund (`id`, `enrolment_id`), so a request names
  only a refund of its own student; an index on (`institution_id`, `status`) for the Refund requests page; the
  checks are `refund_request_term`, `_amount`, `_reason`, `_decision`, the index `refund_request_one_pending`.
- **email_send** (PR 5, replaces M15's design of §10): `id`, `kind` enum `email_kind` (`form_received`,
  `needs_info`, `rejected`, `approved`, `allocated`, `receipt`, `refund`, `cancelled`, `fee_reminder`,
  `refund_requested`; since M18 `salary_slip`, `staff_expiry`; since `s2_absences` `absence` and `leave_answered`, since
  `s3_email_kind` `transport_answered`, all three about an enrolment; since `s4_login` `family_invite` and `family_password`, about a family), `family_id` → family (those two name it; the others may), `document_id` → document, `application_id` → application, `enrolment_id` → enrolment, `salary_line_id` → salary_line (a slip's), `institution_id` → institution (whose HR heard of staff documents) (a check: what
  each kind names, and nothing else, since `s1_guards`), `to_address`, `status` enum (`sent`, `failed`), `error`, `sent_by` (null for the parent's form),
  `sent_at`; insert-only trigger as the money rows; index on (`document_id`, `sent_at`) and (`enrolment_id`,
  `sent_at`).
  As built (migration `20261209150429_email_send`): `status` is the enum `email_status`; `sent_by` has no foreign
  key (as the audit log's actor); a second check, `email_send_error` (an error exactly when the status is
  `failed`), beside `email_send_subject`; a third index on (`application_id`, `sent_at`); one row per address and
  attempt, an attempt's rows sharing one `sent_at`; the row of an approval's mail names the form, the enrolment and
  the letter, a money mail's its first document and the enrolment. The trigger `email_send_no_change` lets a row go
  only inside the retention purge and only when it names a rejected form alone; `change_log_immutable` lets that purge
  remove the audit copies too, once the form is gone. Audited; RLS on, no policy, nothing granted to `anon` or `authenticated`.
  `family_id` (`s4_login`; `s4_families`): every mail to a family names it, read by Emails sent on the family's record. The check `email_send_family` asks it of new rows only (`NOT VALID`): mails
  from before stage 4 name none. The kinds `family_invite`, `family_password` and `family_answered` came with them.
  `rereg_open` and `rereg_reminder` (`s5_rereg`), about a family: which children, and that each is mailed once, is on `re_registration`.
  `leaving_certificate` (`s5_certificate`) names the document, the enrolment and the family. It goes once for each leaving, only while the child owes
  nothing (Q42 B): no `sent` row of that certificate since its last version with reason `leaving` (`certificatesToMail`), asked again under a lock.
  `month` (`s4_bell`; a CHECK: exactly for the kind `month_reminder`): the first day of the month the reminder of the 28th is about. One `sent` row for a family, month and address (`email_send_month_once`): the row is written before the mail goes and taken back when the mailbox refuses it.

**No schema change** for: exports (the format goes in `export_log.filters`), the month filter (computed from the plan
lines and term totals), Remove division (a delete then; since `s2_classes` a mark, §3; refused by the workflow while an enrolment names
the division), card pages and the QR (the card snapshot's `qr` text and
facts; a new version when they change), the dashboard (read queries).

**Collection maths addition** (`lib/fees`, golden tests): `owedThroughMonth(plan, month)`:
per term, the whole total once the month is past the term's last month, 0 before its first, else the month figures of
its lines up to the month plus its one-time lines (from the term's first billed month: its first month, or for a pupil
who joins mid-term the first month any line is ticked), capped at the term's total. Due to a month = Σ terms max(owed − paid,
0).

## 13. The Accounts portal (M17; ADR-042, ADR-043; plan `docs/plans/M17.md`)
Full double-entry books per institution, in integer fils. In a line, plus is where the money or value went and minus
where it came from. Every table is audited and has RLS on with no policy.

- **books**: one row per institution from its go-live date on. No row: nothing posts. `year_month`: the month the institution's
  financial year starts in, on the 1st; 4 unless Setup says another, and the only thing in the row that can change.
- **book_account**: the accounts list. `type`, in the reports' order: `cash`, `bank`, `petty_cash`, `waiting`,
  `to_check`, `owed_to`, `owed_by`, `own`, `income`, `expense`. Raiz's own accounts are made with the institution (trigger) and found
  by `key`; the others come from Setup. `by_item`: each of its lines names an open item. What an account is never
  changes; its name, its holder and whether it is in use do. An account is never deleted (trigger). A name is used once among
  the income categories, once among the expense categories and once among all other accounts. The built-in names are accounting's own words
  since ADR-066 ("VAT payable", "Bills payable", "POS"), set by `book_account_names(institution)` for each new institution; the keys did not change. Both
  institutions on the live site took the new names on 2 Jan 2027 (`20270102002139_accounts_names`). `holder_id`: who
  holds a petty cash box, a `book_party` of a director or of somebody on the staff; `holder` is their name, and alone on a box from before they were picked.
- **book_party**: who owes the school or is owed by it (`outside`, `director`, `staff`, `institution`). Staff and the other
  institution take their name from their own record; a staff party is the person, who may be employed by the other
  institution and have only a role here. Never deleted, and its kind and institution never change (trigger); a name put
  right stays in the change log.
- **book_item**: one thing still open (a bill, a debt, a deposit, a payment on its way to the bank, an amount to check, a cash
  difference). Its balance is the sum of its lines. Only `note` changes.
- **book_entry** and **book_line**: one event and its sides. `entry_date` is the payment date, `invoice_date` the date of the bill (empty on
  entries from before ADR-066), `invoice_counts_on` the day it counts by invoice date: the first day of the first open month when its own
  is closed (trigger). A mistake is a new entry of the kind `reversal`. `late`: its own
  day was closed already. `pair_id` is the first half's id on both halves of an event between the institutions. A payment, its cancel,
  the choice of its account and a refund each post once (partial unique indexes). `by_other`: the other institution's half, or its
  reversal, written here by them. **book_entry_check**: who here looked at such an entry on the dashboard, and when; once, and no figure
  changes by it. The kind `person_paid` is only on entries from before stage 1: it is now an `expense` whose party is the person who paid.
- **day_count**: a day's count that did not match, sent to the super admin: the form as it was typed. Insert-only, and only for an open day;
  the newest of a day is the one that waits. It is a proposal: the close works everything out again.
- **book_set_aside**: money of an account kept apart (reserved cash, money on hold) from a day on, with a note; of the rows up to a day the newest
  counts, and an amount of 0 releases it. It moves no balance. Insert-only, never on a closed day (`book_day_open_guard`).
- **day_close**, **day_close_box**, **day_close_collector**: a closed day, what each box should have held and what was
  counted, what each collector handed over. **receipt_flag**: a receipt that is not right, until a note settles it.
- **bank_match**, **bank_match_line**: a bank account's month against its statement; a line is ticked once, and what is
  not ticked stays for the next month. **month_close**: a closed month.
- **vat_settled_month**: a closed month whose VAT an entry of the kind `vat_paid` or `vat_refunded` settled, as the return was filed.
  One live row per institution and month (partial unique index); `freed_by` is the entry that reversed it, and the month can be
  settled again. The entry takes the month's VAT payable and VAT receivable to zero, moves the money typed as on the return, and puts
  the gap in the category **VAT difference** (`vat_difference`, made for every institution). A return of exactly nothing is not
  an entry: its months are ticked with the next return.

**What the database refuses** (triggers; the message is the name the workflows turn into a sentence): an entry whose
lines do not add up to zero, checked at commit (`books_not_balanced`); a line added to an entry of an earlier
transaction (`books_entry_sealed`); a date before the go-live (`books_before_go_live`) or in a closed month
(`books_month_closed`); anything that moves money dated in a closed day (`books_day_closed`; `book_line_moves` says what
moves money); an open item past zero (`books_item_passed`);
any change to an entry, a line, a close, a finished match or a settled flag; a settled month without its VAT entry, changed, or
freed by anything but the reversal of that entry (`vat_month_fixed`); a day closed before its turn (`books_day_order`) or before it has
come (`day_close_come`); a month closed before its turn (`books_month_order`), before its last day (`books_days_open`) or before it is
over (`month_close_over`); a person or supplier deleted or made another (`books_party_fixed`). An entry and a close take locks on the same `books`
row, so neither can miss the other.

**Around the go-live date.** What happened before it is in the opening balances, what happened on it or later is an entry, whenever
the books are started: the start brings in the payments, cancels, refunds, advances, finalized months and salaries paid since that
day. The opening list takes the advances HR had paid out by then, with what is left of each, and `salary_advance.item_id` names
that debt, so it is one debt however it is paid back; until the day comes the list follows what HR pays out and takes back. A
month finalized before the start and paid after it comes off the Salaries to pay of the list that name that month, then those that
name none, and what the list lacks comes off Opening equity. A month from before the start, finalized after it, counts on the
first day. A receipt from before the start, cancelled after it, gives its money and VAT back on the day of the cancel. Payments
imported from the sheet never post: the import refuses a row dated on or after the go-live, and the books never start on or
before such a row.

**Who writes what**: `lib/workflows/books` writes these tables and nothing else. Fee collection calls its `fees` functions,
and HR its `people` functions (through `lib/workflows/hr/books.ts`), inside their own transactions. HR's money, the books' start and their
opening list are saved one at a time (a lock on `salary_run`). Balances and reports are worked out on
every read (`lib/books`, no I/O); none is stored.

## 14. The HR portal (M18; ADR-046, ADR-047; plan `docs/plans/M18.md`)
A person has one employer at a time (ADR-049, ADR-051). Salaries are whole dirhams; a month's figures are integer fils. Every table but `bell_read` is audited;
all have RLS on with no policy.

- **staff_member**: a person, once for both institutions, with a login (`user_id`) or without: name, date of birth, contact,
  photo, bank account. All of the details or only a name (`staff_member_complete`).
- **staff_employment**: the person employed by one institution: title, department, dates, contract, ministry number. One
  without `joined_on` only says where a name belongs. `last_day` with its reason is the leaving; without another employment the
  login is refused from the day after, whatever `is_active` still says. Everything below that is paid, given or decided names
  the employment, never the person. Since `s1_moves` it may lack its title and department together: one that started with a move
  waits for them and for a salary (`toComplete`), and one that has ended without them is from before Raiz, its dates alone
  (`beforeRaiz`), which nobody opens. After a move (`leaving_reason` `moved`) `keeps_roles` says that this institution's roles and
  class stay; otherwise they go after the last day.
- **hr_list_item**: the short lists of H13 (job titles, departments, allowances, appraisal points). One already used is
  switched off, never deleted. **hr_setting**: what the bank's file needs of an institution. **holiday**: its days off; one taken
  off the list keeps its row (`removed_at`).
- **staff_salary**, **staff_salary_allowance**: a salary "from" a month. A raise is a new row.
- **staff_file**: the person's Emirates ID, passport and spouse's ID, and an employment's visa and work permit: number, end
  date, file.
- **staff_leave**: entered by whoever hears of it; `decision` null is "to verify". Removed, never deleted.
- **salary_adjustment** (a bonus, a deduction or an arrear of a month that is open), **salary_advance** (added by HR, paid
  out by the accountant, taken back by the salaries).
- **salary_run** (a month of an institution, or one person's last salary), **salary_line** (one person in it, with the
  `snapshot` the slip prints), **salary_part** (the days and leaves a line settled: what a later change is measured
  against), **salary_advance_part**, **salary_paid**. All insert-only, but for `item_id`: a run learns its Salaries to pay once, when
  the books start after it.
- **appraisal**: to fill in, to finish, finished; a finished one never changes and keeps what its PDF prints.
  **staff_warning**: removed, never deleted.
- **hr_start**: one row once today's logins are joined to their records. From then on the database refuses a role for a
  login whose person no institution employs on the day, and a record keeps a login that has a role. **bell_read**: the moment each login has read its bell to; the items themselves are worked out.
  **staff_expiry_mail**: which end date was told to HR at which step (60 days, 30, over), so nothing is told twice.

**What the database refuses**: two employments of one person that overlap, at either institution; an Emirates ID on a second
person; an employment that changes its person or institution; an advance, a line or a payment that crosses the institutions, or an
account of the other one; a change to a run, a line, a part, a payment or a finished appraisal; a line whose columns do
not add up; a second salary for one person in one month; a month finalized twice; two leaves of one employment that overlap
(`staff_leave_no_overlap`, removed ones aside); a leave, a warning or a holiday deleted.

**What is worked out, not stored**: the draft of an open month (`lib/payroll`), an advance's rest, the days of a leave that
count, what ends soon, the dashboard and the bell.

**Who writes what**: `lib/workflows/hr` writes these tables and nothing else does, but for Masters, which keeps the class teachers' names until
`hr_start`, and `lib/workflows/bell.ts`, which writes `bell_read`; the books only through Accounts' `people`
functions, in the same transaction. Where an institution's books have not started, nothing is posted.

## 15. The Transportation portal (stage 3; plan `docs/plans/stage-3.md`)
Every table but `bus_position` is audited; all have RLS on with no policy. Only `lib/workflows/transport` writes them.

- **bus**: one record for every institution that uses it, the one exception to ADR-048 (A13): number, plate, seats for each
  trip, Mulkiyah, two photos, one pair of morning and of afternoon times. One live bus for each plate, spaces and capitals aside.
  `phone_code_hash` (sha-256 of the tracking phone's code, unique; null = no phone) and `phone_code_at`.
- **bus_position** (`s3_positions`): where a bus's phone said it was: `bus_id`, `at` (the phone's time), `received_at`, `lat`,
  `lng`. Key (`bus_id`, `at`), so one sent twice is kept once. A stream, not a record: not audited, written without an actor
  (`lib/workflows/transport/positions.ts`), deleted after 30 days by the daily run. The latest of a bus is by `at`.
- **bus_institution**: who uses it. One taken off keeps its row (`ended_at`), which its old routes still name.
- **bus_crew**: a driver or a supervisor, a person outside staff with their own papers (DR-38). The same role, name and mobile is
  the same person on every bus. `staff_id` ties the school's own employee, set by itself, never shown, never a right.
- **bus_crew_turn**: who drove or supervised which bus, from and until; one of each on a bus a day (exclusion constraint).
- **bus_route**, **bus_route_area**: a route of one institution on trip 1 or 2 of a bus it uses, and the areas of that institution
  it covers. An area can be on several routes.
- **bus_place**: a child's place on a route from a first to a last day (empty: the year's end), with its own area and pick-up point,
  so October's list keeps October's point. `pin_lat`, `pin_lng` copy the child's pin when the place is made (on another route at the same point, the pin of the place before it), and a moved pin is written to the present and
  coming places at the present area and point only, so a place left for a new point keeps its pin. One for each enrolment and day (exclusion constraint). `position` orders the trip of the
  route's bus over both institutions; the number shown is the rank by it among those seated that day. Replaced or given up it ends,
  or is cancelled when it had not begun; never deleted. It counts while the child is Approved or Enrolled, uses transport and has not
  passed `transport_until` (`lib/db/transport/places.ts`); seats are counted over dates, never by a year's id (DR-41). At the approval of
  next year's place this year's goes on as a row of its own with the same `position` (`keepPlace`, stage 5 PR 6).
- **transport_note**: what happened to a child's transport (R3's Activity): a sentence, the reason, who and when. Insert-only. `follows`: a new area, a
  new point or a stop, which next year takes over, or has to look at when its form is approved later. `created_by` is a staff member's or a parent's sign-in, without a foreign key (stage 4, `s4_reads`): a parent has no `user_profile`.
- **transport_request** (`s3_requests`): a parent's request. `enrolment_id`, `institution_id`, `academic_year_id` (the enrolment's),
  `kind` (`start`, `stop`, `skip`), `area_id` (of that institution) and `pickup_point` for a start and only then, `months` (a mask > 0 in
  the months of the plan's year: to ride, to skip, or that come off from the first one on), `note` (the parent's words, or null),
  `asked_by`, `asked_at`, `outcome` (`accepted`, `declined`, `closed`, `taken_back`), `answer_reason` (declined only),
  `answered_by`, `answered_at`. One waiting for each enrolment (partial unique index). It ends once and is never deleted (triggers).
  Accepting runs the coordinator's own change in the same transaction, on the months that have not passed; a withdrawal or a
  completed year closes what waits.

**What the database refuses**: two places of one enrolment on a day, a route on a bus its institution never used, an area of the other institution, two drivers on a
bus on one day, a file under another record's id, a bus, a route or a crew member deleted.
**What the workflow refuses**, under the bus's lock: an institution taken off while it has a route on the bus, a route on a bus its
institution uses no longer, a bus removed while the other institution has a route on it; a place for a child whose bus is not
billed, or on a route that does not cover the area; a second waiting request for a student, of any year; a full trip without a reason; a route or a bus removed, or an area taken off a
route, while a child has a place there, today or later. The pick-up order typed on a bus's list (R6) is sorted as typed (a child moved to a number takes it) into the places of those shown: one who skips the month keeps the number, a child's place still to come goes
along; a list that changed meanwhile is refused. A place moves no fee: the plan's transport lines stay the only record of the
months a child rides.

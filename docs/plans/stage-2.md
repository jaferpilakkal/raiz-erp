# Stage 2: the Teachers portal (M19)

The second of the six stages of `docs/audits/data-relations-2026-12.md` §11. It builds the Teachers portal as drawn in
`docs/wireframes/raiz-teachers-wireframe.html` v1.1 (screens T0 to T13, approved by the owner on 19 December 2026), and
changes the parts of Admission and HR that the portal stands on. Nine small pull requests, one branch `claude/s2-<name>`
each, into `main`, one after the other, **after stage 1's sixteen are in**. **Approved by the owner on 20 December 2026** ("I approve
the plan. Dont start build yet"), the changes to the test data it names included. **The build started on 21 December 2026** (the owner: "Start stage 2").

**Changed on 21 December 2026 for the portal menu** (ADR-052, built that day; the owner's yes of 20 Dec, Q36): where a link, a
number or the first page goes, and nothing else. No task is added and no screen changes. A link or a waiting number is
added to the table of portals, `lib/portals/index.ts`, and its count to `lib/db/menu.ts`, no longer to
`app/(staff)/layout.tsx`. The Teachers group goes into Academics' menu, below its "Classes" group, as T1 and the menu's N4 draw it. My
class is a portal of its own with its tile. My page is under Me already. The coordinator's dashboard (T1) is Academics',
`/dashboard/academics`.

Sources: the fixed list `docs/audits/agreed-2026-12.md` (43 lines, 3 of them in this stage: A10's student absences, B8, B9),
the audit's §10.4 and §11 (9 DR items in this stage), ADR-048 and ADR-049, `docs/remaining-portals.md` §1.1, §1.2, §1.4,
§1.6, §1.7, §4, §10.3, §10.7 and §11, `docs/blueprint.md` §3, §5 and §5.1, and the "New portal checklist" of
`docs/design-system.md`. Tick a task in the commit that completes it. A task's brackets name its lines (A10, B8, B9), its
items (DR-…) and its screens (T0 … T13); their full text is in the list, the audit and the drawing and is not repeated here.

**Goal.** A coordinator keeps the teachers list, enters teachers' leave where they teach, names an acting class teacher and
posts circulars. A class teacher has their class on a phone: who is away, leave requests, remarks, report cards and the
timetable. Every teacher sees their own leave, remarks and circulars on My page. Raiz records absences, never attendance,
and never counts a weekend or a holiday.

## Questions for the owner
**None open.** The closed check found one, where two approved drawings disagree, and the owner answered it on 20 December
2026:

1. **May the institution admin fill in a teacher's appraisal? No** ("No, as HR's drawing"). The Teachers drawing (T0)
   gives the admin everything "as the coordinator", teachers' appraisals included; HR's drawing (H0, H10) and the answer of
   14 December (remaining-portals §3.11) say the coordinator fills a teacher's, HR other staff's, the super admin a
   coordinator's. HR's drawing holds, as it is built today. T0's row is read with that one exception; the drawing itself is
   corrected the next time the owner approves a change to it, not in this stage.

Everything else is settled by the drawing, the list and the owner's answers Q1 to Q22. Twenty
small gaps, where the drawing shows a thing but not how it behaves, are decided under "Small gaps in the drawing" below;
the owner may overrule any of them. The five most worth a look: gaps 1, 2, 5, 7 and 14.

## What you will notice, in order

| PR | What changes |
|---|---|
| 1 | Divisions: a teacher can have one class a year; taking the Teacher role away, or leaving, frees the class at once. A removed division is kept in the record |
| 2 | A new part of Academics' menu, **Teachers**: the teachers list, Add teacher, Take off the list, and a teacher's profile |
| 3 | **Teachers' leave**: the coordinator enters it, also for a teacher the other institution employs; that institution's HR verifies it. A long leave asks for the acting class teacher |
| 4 | Remarks and appreciations about a teacher, with a file; the teacher sees them on My page |
| 5 | A class teacher signs in and sees **My class** and each student's page, without fees or ID documents. Health is four fields, kept by the office |
| 6 | **Absences** and **Leave requests**: record who is away, approve or reject a request; the parent gets an email |
| 7 | **Report cards** for each term and the class **timetable**, as uploaded files |
| 8 | **Circulars** for parents and for teachers |
| 9 | The coordinator's dashboard shows what needs action and who is away today; the bell; the student's page in the office shows absences, remarks and report cards |

Until the Parents portal (stage 4) is live, no parent can send a leave request or read a circular. On the live site the
Leave requests list is therefore empty and says why; it is tried with fictional requests on the test copy, in the tests and
in the pictures of every screen. The parent's side of every sentence on these screens becomes true in stage 4.

## The order, and why
1. **What is already built is put right first** (PR 1). Leave requests and absence emails will go to whoever holds a
   class, so a class must never point at someone who lost the role or left.
2. **The list before the leave** (2, 3): leave and acting places are chosen from the teachers list.
3. **Who has a class on a day** (PR 3) **before the class teacher's pages** (5 to 7): every one of those pages asks it.
4. **Absences before the dashboard** (6, 9): the dashboard and the bell only list what the earlier PRs record.
5. **One at a time.** `docs/workflow.md` §4: the schema has one writer. Seven of the nine carry a migration, so they are
   built, merged and pushed to production in this order, after stage 1's last migration (`s1_last_guards`).
6. **Building can start while stage 1 waits for its reviews.** `claude/s2-classes` is cut from `claude/s1-last-guards`,
   each next branch from the one before. No pull request of this stage is opened into `main` before stage 1's sixteen are
   merged; then each is brought up to `main` first.

## The test data in production
Production holds fictional data only. **Nothing is cleared and nothing is deleted in this stage.**

- PR 1 fills in "class teacher since" for the classes that have a teacher today, with their year's first day, and frees a
  class whose teacher does not hold the Teacher role at that institution (decision 15), saying how many. It stops, with a
  count and nothing changed, if one teacher holds two classes in one year at one institution.
- PR 5 gives the student's one "Medical information" a new name (Health, Conditions) and adds three empty fields beside
  it. No text changes and no letter gets a new version.
- Every other migration only adds tables, columns and two kinds of email.
- `db-push` stops for a migration that rewrites rows (`docs/workflow.md` §11 step 5). **The owner's yes to this plan is
  the yes to PR 1's "since" and freed classes and PR 5's new name, and to nothing else.**
- After PR 9 the agent enters a fictional set for the live check, through the screens: seven teachers, a class with its
  students, a long leave with an acting teacher, absences, a report card, a timetable and four circulars. No screen enters a
  leave request before stage 4, and nothing is ever written to production by hand, so requests are in the local seed only.
  **Not entered for now** (22 Dec 2026): a teacher needs a staff record with an IBAN, which the agent does not type on the live
  site, and no class there opens before 1 April 2027, since its children are in 2027–2028 (`docs/status.md`).

## How the two institutions stay apart (ADR-048)
- **The Teacher role is per institution.** The teachers list of an institution is everyone who holds the role there,
  whoever employs them. A person who teaches at both is on both lists, with one class at most at each.
- **Every new record belongs to one institution**, and the database ties it to a division, enrolment and year of that same
  institution by key: acting places, remarks about a teacher, absences, leave requests, remarks about a student, report
  cards, timetables, circulars and their audiences.
- **A teacher's leave is one record on their employment** (ADR-049). It is entered where they teach, counts the employer's
  holidays and is verified by the employer's HR. The coordinator where they teach sees the days and "To verify", "Paid"
  or "Unpaid"; never the amount.
- **A child's absences count the child's own institution's holiday list.** The list is HR's (H13), one per institution.
- **Circulars** are posted in one institution, for one of its own years, to its own grades and classes.
- **Roles.** Every right below is asked for at the institution of the class, the teacher or the circular, through
  `authorize()`. A coordinator of one institution sees nothing of the other's classes.

| Who (T0) | What they may do here | Asked as |
|---|---|---|
| Academic coordinator, own institution | The teachers list, class teachers, teachers' leave, remarks about teachers, teachers' appraisals; every student's absences, remarks and report cards, read only; absences and leave requests of a class with no teacher or whose teacher is away today; circulars | `teachers.manage`, `leave.enter`, `appraisal.fill`, `class.cover`, `circular.post`, `student.unlock.details` |
| Class teacher, own class | Absences, leave requests, remarks, report cards, timetable of the class they hold today. No fees, no ID documents | `class.teach`, and the class must be theirs that day (decision 2) |
| Every teacher | Own leave, the remarks about them, teachers' circulars | My page: needs no role |
| Institution admin, super admin | As the coordinator, but for filling in appraisals: the coordinator fills a teacher's, the super admin a coordinator's (remaining-portals §3.11, HR's drawing). Their circulars show as Management | the same actions, without `appraisal.fill` for the admin, as today |
| HR | Verifies teachers' leave | `hr.manage`, as today |
| Admission officer | Reads absences, remarks and report cards on the student's page; keeps Health | `student.unlock.details`, `student.health` |
| Parents | Stage 4 | — |

## The bell and the daily run
- **The bell** (`lib/db/bell.ts`, remaining-portals §1.6) gets this portal's items, worked out from the records as HR's are,
  each from the institutions where the reader holds the role. **Coordinator:** an appraisal to fill in (there today), a
  class without a class teacher, an acting class teacher to name, a leave request of a class that has no teacher or whose
  teacher is away today. **Class teacher:** a new leave request. **Every teacher:** a new teachers' circular, a new remark
  or appreciation about them. What waits stays until it is done; what happened leaves after 60 days, as today.
- **The daily run** (`lib/jobs`) gets **no new job**. An acting place starts and ends with its leave's dates, a teacher is
  back on the day after, and a request moves to a new teacher, all by being worked out when read (decision 2). The one job
  that touches this portal is there already: `leavers`, which now ends the class, the acting places and the place on the
  teachers list through their owners' functions (task 1.5), and is tested to be safe when run twice (task 9.4).

## Small gaps in the drawing, decided here (told to the owner, who may overrule)
1. **Health starts from the form's one answer** (T12). The form asks "Medical information" in one box. It becomes
   **Conditions**; Allergies, Medication and Notes start empty and the office sorts the text behind the switch. Nothing is
   hidden behind a "None". The admission letter prints the four fields together under "Medical information", so it says
   the same as today and gets no new version; a later change behind the Health switch makes one, as a change does today.
2. **The coordinator no longer changes a child's medical details.** T12 gives Health to the admission officer and the admins.
   Today the coordinator can change it with the student's other details.
3. **T12's row of tabs** (Details, Fees, Letter and cards, Activity) is the look of the form's page. The student's page keeps
   the layout it has today, and gets the five parts.
4. **What waits for a later stage, or is so already.** "Bus" on T7 and T12 is stage 3's; Area and Pick-up and drop point
   are shown now, and the Area stays changeable on the student's page as it is today until stage 3 gives it to
   Transportation for a child on the bus. The leaving certificate under Letter and cards is stage 5's. "A child who moved"
   (T12, T13): the first institution's office can change the record today already (A14); stage 4 adds the rule for families.
5. **A teacher away for one full day keeps their class.** That day the coordinator can also record its absences and answer
   its requests. A half day hands nothing over. "That day" is the day the coordinator does it.
6. **A long leave with no acting teacher named yet:** the class counts as having no teacher, so the coordinator has it, and
   "Name an acting teacher" stays under Needs action. It opens a small window with the one field of the Add leave window.
7. **Days of an approved leave count from the day they come.** A leave approved for next week is not yet a day away.
8. **Teachers' leave (T4) lists from the first of this month**, and a leave still "To verify" whatever its month, as HR's
   page does. No month picker is drawn, so there is none.
9. **A posted circular** opens under the list, as a division does on Divisions: its record behind the switch, with
   **Withdraw**. Posted by someone who is both coordinator and admin there, it shows as Management.
10. **Behind the switch on remarks** (T3, T7): the kind, the text and the file can be corrected, or the remark removed. The
    row and the old file stay in the record, and the change log says who.
11. **My page** keeps the parts HR's drawing gave it (H12); T11's "From HR" list stands for them. For a teacher it gets
    the list under My leave (From, To, Days, Kind), "Remarks about me" and "Circulars". A teacher of both institutions sees both institutions' together, newest first.
12. **My page is under "Me"** at the foot of every portal's menu, as the Teachers, Transportation and Parents
    drawings all show it: done with the portal menu (ADR-052), nothing left to build here.
13. **T6's Parent and Mobile** are the father's, or the mother's when the father has no mobile. **Note** shows "Away today"
    or the child's Conditions.
14. **The email on Add teacher** (T2) is asked only for a person without a login, and is typed: nothing of the staff
    record is shown, least of all the other institution's. Where the record has an email, the typed one must be the same,
    or Raiz says to ask HR. Where it has none, Raiz says to ask HR to add it first: the email is the address the person
    signs in with, so only HR sets it (changed in the build, 22 Dec 2026: a typed address would have let anyone on the
    list sign in as that person).
15. **T9 lists today's absences.** Earlier days are on each student's page (T7), where the switch removes a wrong one. On
    a day the coordinator has a class (gap 5 or 6) they open its T6, T7, T8 and T9 as its teacher would, for absences and
    requests only: remarks, report cards and the timetable stay the class teacher's.
16. **"Days off this year"** (T2, T3) counts over the employing institution's school year, so it is the same number HR and
    the teacher see (remaining-portals §1.4.7).
17. **A request still waiting when a child leaves** is closed by itself in the same save (blueprint §5), and stands under
    Answered as "Closed"; one the parent takes back while it waits (Parents P6, stage 4) stands there as "Taken back".
    Nothing is recorded for either and no email goes out. No leave can be asked for a child who has left.
18. **An absence cannot be recorded for a day to come.** T9 says today and the days before. A day ahead is a leave request.
19. **Report cards open on the last term that has ended** (Term 1 before any has), on T10 and in T6's figure: the drawing's
    page of 25 October, in Term 2, shows Term 1.
20. **Leave for half a day does not cover a whole day away** (found in the build, 22 Dec 2026). A child with approved leave
    for half the day who is away all day counts as one day without leave, and the parent is emailed; leave for the
    whole day covers a half day away.
21. **A circular posted while the year of the day has no children in Raiz belongs to the next year** (found in the build,
    22 Dec 2026), as every page opens on that year until April 2027. In the year of the day no parent would ever get it.

## Decided here (technical, recorded)
1. **The portal's own tables** are in `lib/db/schema/teachers.ts`, read through `lib/db/teachers/`, and written only by
   `lib/workflows/teachers/` (the guard test's owner list). Pure rules are in `lib/teachers/`. Pages: `app/(staff)/teachers`
   (T2 to T5), `app/(staff)/class/[divisionId]` (T6, T7, T9, T10), `app/(staff)/leave-requests` (T8); T1 is the dashboard,
   T11 is `/my`, T12 is `/students`. A teacher's page takes the **person's** id (`staff_member.id`): a teacher is a person
   with the role, whoever employs them.
2. **Who has a class on a day is worked out, never stored** (ADR-054, written with PR 3; the plan named ADR-052, which went to the portal menu). One pure function answers, for a
   division and a day: its class teacher; or, while that teacher's long leave covers the day, the acting teacher named for
   that leave; or nobody. A class is somebody's only on the days of its own school year, and only while they hold the
   Teacher role there (decision 15). Before its year starts and after it ends a class has no pages and nobody is asked to
   cover it: it is on no dashboard, bell or menu. A second answer says whether the coordinator has it too that day (nobody, or the teacher on a full
   day's leave). Every page and action of T6 to T10 asks it. So a class comes back by itself on the day after a leave, and a
   leave that is removed takes its acting place with it.
3. **An acting place** (`acting_class_teacher`): division, person, leave, institution; one live row per division and leave.
   It has no dates of its own: they are the leave's. It does not count against one class per teacher (B9).
4. **One class per teacher** is a unique index on `division` (class teacher, institution, year) over the divisions that have
   a teacher and are not removed. `division.class_teacher_since` is the day of the save that names the teacher, or the year's first day when that is
   later (a class of next year).
5. **A division is removed, not deleted**: `removed_at`, `removed_by`, a DELETE guard, and the name is free again for a
   new division. Still only while no student is in it. Removing clears its teacher, which the change log keeps.
6. **An absence is a row for one child and one day** (`student_absence`: enrolment, date, half day, reason, the request it
   came from, who recorded it, `removed_at`); one live row per child and day. Approving a request writes a row for each of
   its days but Saturdays and Sundays, or ties the row that is already there to the request. **Whether a day counts is decided when it is
   read**, against the institution's holiday list as it stands then (ADR-055, written with PR 6; ADR-053 went to the database sockets): a holiday added later
   takes its days out of every figure, and taking it off the list brings them back, a day inside an approved leave included.
   No row is cleaned or rewritten.
   School days are `workingDays` of `lib/hr/days.ts`, the same rule as staff leave.
7. **A leave request** (`leave_request`: enrolment, dates, half day, reason, file, the answer, its reason, who and when)
   ends once: approved, rejected, closed because the child left, or taken back by the parent (gap 17). Who may answer it is worked out from the child's class today (decision 2), so a new class teacher, or
   a child's new class, gets the waiting requests with no row moved.
8. **Files** (a remark's file, a doctor's note, a report card, a timetable, a circular's file: PDF, JPG or PNG but for
   the report card, which is a PDF) go to a private bucket `teachers`, under the
   institution's id, hardened by `lib/uploads` as today's uploads are, each under 2 MB. A report card and a timetable are
   never overwritten: Replace adds a row and marks the old one replaced. Every file is served by one route that checks the
   reader as its page does, then gives a short-lived signed link.
9. **A circular** (`circular`) carries its institution and its **year** (DR-17: the year that contains the day it is
   posted, by `lib/years.ts`; the next one while that has no children, gap 21), who reads it (parents or teachers), who it is from, a file or a link but not both, and
   `withdrawn_at`. `circular_audience` holds its grades or classes, tied to the same institution and year; none means the
   whole institution. A teachers' circular is for all teachers of the institution and never has an audience row (T13). `circular_read` (circular, login) is what "New" is worked out from.
10. **Health** is four columns on `student`: `medical_info` is renamed `health_conditions`, with `health_allergies`,
    `health_medication` and `health_notes` beside it. The form's table keeps its one answer.
11. **Rights** (`lib/authz`): `teachers.manage`, `class.cover` and `circular.post` for the coordinator and the institution
    admin; `class.teach` for the teacher role, never enough without decision 2; `student.health` for the admission officer
    and the institution admin. The role list and the database enum do not change.
12. **Two kinds of email** (ADR-029, `email_send`): `absence` and `leave_answered`, both about an enrolment, both to the
    addresses the other mails to parents use (`lib/db/email.ts`).
13. **Across portals, through the owner's function, in one transaction** (blueprint §3): Teachers gives and takes the
    Teacher role through the roles' functions in `lib/workflows/masters.ts`, invites through `lib/workflows/hr/login.ts`
    and enters leave through `lib/workflows/hr/leave.ts`; HR's leaving and removing a leave end classes and acting places
    through `lib/workflows/divisions.ts` and `lib/workflows/teachers/acting.ts`.
14. **Three functions are built here for stage 4 to call, with tests and no screen**, as Accounts built what HR calls:
    `askLeave` and `takeBackRequest` (the parent's request, and taking it back while it waits) and
    `circularsOfEnrolment` (which circulars a child's parent sees).
15. **A class teacher is chosen from the teachers list** (T3; DR-03 as decided): only a person who holds the Teacher role
    at the division's institution. A name typed in Masters before HR started is no longer offered; HR's start joins those
    names to staff records, as agreed (remaining-portals §1.2), and the role is given there or on the teachers list.
    PR 1's migration frees the classes that name somebody without the role. The database cannot tie a class to a role,
    so decision 2 also answers "nobody" for such a class, and the coordinator has it.

## Every pull request also
Not tasks of their own, but none is merged without them (`docs/standards.md` §5):
- `pnpm typecheck`, `lint`, `test`, `test:int` and the browser tests pass; `pnpm db:reset` is clean; every fee, payroll and
  books golden test is green and unchanged.
- Each new table is in RLS with no policy, in the audit, in `lib/__tests__/guards.test.ts`'s owner lists and in the wipe
  script with its test; `supabase/seed.sql` follows the schema, with fictional names only.
- The "New portal checklist" of `docs/design-system.md`, point by point: the staff frame, one of the five page templates,
  `Section`, `Badge`, `Table`, `InstitutionName`, the format layer, no word "edit", saved records behind the unlabelled
  switch. T6 to T10 are comfortable on a phone (point 3) and are photographed at 375 px as well.
- Each new or changed screen is photographed (`docs/design-system.md` → Checking a screen) and **compared with its drawing,
  field by field**. The comparison goes in the PR.
- `docs/data-model.md`, `docs/requirements.md` where a rule is new, `docs/blueprint.md` §5.1's rows, CLAUDE.md's map,
  status and journal.
- After the merge: `db-push` (dry run, apply, dry run), then the live check with pictures.

## The pull requests

### PR 1 · Classes follow the role (`claude/s2-classes`)
Migration `s2_classes`. **Test data:** "since" filled in for today's class teachers; a class whose teacher does not hold the
Teacher role there is freed; stops if a teacher has two classes in a year. **Existing screens:** Divisions (screen 8), HR's Login and roles (H3), Masters → Staff access.

- [x] **1.1 One class per teacher a year** (B9; DR-39, DR-03). Decisions 4 and 15. The save on Divisions refuses a second
  class with the first one's name, and anybody who is not on that institution's teachers list; next year's class and a class
  at the other institution are allowed. Files: `lib/db/schema/masters.ts`,
  `lib/workflows/divisions.ts`. `lib/db/hr/staff.ts`. Test: `tests/int/divisions.test.ts`, the three cases, two saves at the same moment, and a name
  without the role refused.
- [x] **1.2 Class teacher "since"** (DR-71; T3). Set when a teacher is named or changed, emptied with the teacher. Files:
  `lib/db/schema/masters.ts`, `lib/workflows/divisions.ts`, `lib/db/divisions.ts`. Test: `tests/int/divisions.test.ts`,
  a change of teacher gives a new date; saving the capacity leaves it; a teacher named for a class of next year gets that
  year's first day.
- [x] **1.3 A division is removed, not deleted** (DR-40). Decision 5. Every list of divisions leaves removed ones out. Files:
  `lib/db/schema/masters.ts`, `lib/workflows/divisions.ts`, `lib/db/divisions.ts`, `lib/db/dashboard.ts`,
  `components/RemoveDivision.tsx`, `lib/__tests__/guards.test.ts` (nothing deletes from `division`). Test:
  `tests/int/divisions.test.ts`, the row stays and a DELETE is refused; `tests/int/division-actions.test.ts`;
  `tests/e2e/divisions.spec.ts`, the name can be used again.
- [x] **1.4 Taking the Teacher role away frees the class** (DR-03). `endClassesOf` (person, institution, day) clears the
  classes of this year and later ones there; the save of roles calls it in the same transaction when a Teacher line goes.
  Files: `lib/workflows/divisions.ts`, `lib/workflows/masters.ts`. Test: `tests/int/staff-roles.test.ts`, the class is
  free; a class at the other institution stays; last year's stays; when the class cannot be freed the role stays too.
- [x] **1.5 Leaving goes through the owners' functions** (DR-56). `endWork` no longer writes roles and divisions itself: it
  calls `endRoles` and `endClassesOf`. Files: `lib/workflows/hr/leaving.ts`, `lib/workflows/masters.ts`,
  `lib/workflows/divisions.ts`, `lib/__tests__/guards.test.ts` (`staff_access` is written by the roles' functions, the
  invitation and HR's one-time start and nobody else; `division` by its own workflow and that start).
  Test: `tests/int/hr-staff.test.ts`, leaving, a move with and without "keeps roles", and taking a leaving back.
- [x] **1.6 A mail to a role skips whoever has left** (DR-56). Files: `lib/workflows/email.ts`, `lib/db/email.ts`. Test:
  `tests/int/email.test.ts`, a refund request on the leaver's last day and the day after.

### PR 2 · The teachers list (`claude/s2-teachers`)
No migration. **Test data:** none. **Existing screens:** Academics' menu (a Teachers group below Classes, as T1 and the portal menu's N4 draw it).

- [x] **2.1 Who may do what** (T0; DR-27). Decision 11's `teachers.manage`, and the table of this plan as a test that later
  PRs add their rows to. The institution admin does not fill in appraisals (the owner's answer above). Files: `lib/authz/index.ts`. Test: `lib/authz/__tests__/authz.test.ts`, and
  `tests/int/teachers-rights.test.ts` (new): each role at each institution against each page and action, an id of the other
  institution answered like an unknown one.
- [x] **2.2 Add teacher, Take off the list** (DR-27, DR-03; T2). `addTeacher`: any active person on the staff list, also one
  the other institution employs; the Teacher role at this institution; an invitation when they have no login (gap 14).
  `takeOffList`: the role goes, the class is freed (task 1.4), the other roles, the remarks and the leave stay. Files:
  `lib/workflows/teachers/list.ts` (new), `lib/actions/teachers.ts` (new), `lib/validators/teachers.ts` (new),
  `lib/workflows/masters.ts`, `lib/workflows/hr/login.ts`. Test: `tests/int/teachers-list.test.ts` (new): a coordinator
  gives only Teacher and only at their own institution; someone who has left is refused; a second add changes nothing; a
  person without a login is invited once, and a typed email that is not the record's is refused (gap 14); Take off the
  list leaves the other roles and the login.
- [x] **2.3 Teachers** (T2). The count; Teacher, Job title, Class teacher of, Status, Days off this year (gap 16); Add
  teacher with Staff member and Email; the confirm of Take off the list, with the class it frees. The Teachers group
  of Academics' menu (gap 12). Files: `app/(staff)/teachers/page.tsx` (new), `lib/db/teachers/list.ts` (new),
  `lib/portals/index.ts` (the group's links, in Academics' entry). Test: `lib/portals/__tests__/portals.test.ts` (the
  coordinator's and the admins' menu); `tests/e2e/teachers.spec.ts` (new); `tests/int/teachers-list.test.ts`,
  the picker gives a name, a job title and an employer and nothing else of the other institution's record, the email
  included.
- [x] **2.4 A teacher's profile** (T3; DR-04, DR-71). The head with Take off the list; Teacher (Status, Mobile, Email, Class
  teacher of, since); Leave of the year with Days off, of which paid and unpaid, and From, To, Days, Kind; Appraisals with
  "Filled in by you" and Open (HR's page H10): only the appraisals this institution's coordinator fills. Never a salary or
  a document. Files: `app/(staff)/teachers/[id]/page.tsx`
  (new), `lib/db/teachers/list.ts`, `lib/db/hr/leave.ts`. Test: `tests/int/teachers-list.test.ts`, a coordinator sees the
  leave of a teacher the other institution employs, no appraisal the other institution's coordinator fills, and the read
  holds no salary, file or ID field;
  `tests/e2e/teachers.spec.ts`.

### PR 3 · Teachers' leave and the acting class teacher (`claude/s2-leave`)
Migration `s2_acting` (the table of decision 3). **Test data:** none. **Existing screens:** HR's Leave (H6): nothing looks
different; a leave entered at the other institution now appears there to verify.

- [x] **3.1 Leave is entered where the person teaches** (B8; DR-04; T4). `leave.enter` is asked at any institution where the
  person holds Teacher, for its coordinator and its institution admin, or at the employer for HR; the HR of an institution
  where the person only teaches enters nothing. The leave lands on the current employment, counts the employer's holidays
  and is verified by the employer's HR only. `addLeave` takes the caller's transaction. Files: `lib/workflows/hr/leave.ts`,
  `lib/actions/hr.ts`, `lib/db/hr/scope.ts`. Test: `tests/int/hr-leave.test.ts`: a teacher Raiz Global employs who teaches
  at Raiz Learning Centre, entered by its coordinator, shown on Raiz Global's H6, verified there, refused to the other HR; a
  day that is a holiday only at the employer is not counted; a coordinator is refused for someone who does not teach there,
  and so is the HR of the institution where the person only teaches.
- [x] **3.2 The acting place** (B9; DR-39; T4). `nameActing` (a long leave of a class teacher; any teacher on the list, also
  one with a class) and `endActing`, called when the leave is removed, the acting teacher comes off the list or leaves, or
  the class changes its teacher. Files: `lib/db/schema/teachers.ts` (new), `lib/workflows/teachers/acting.ts` (new),
  `lib/workflows/hr/leave.ts`, `lib/workflows/divisions.ts`. Test: `tests/int/teachers-acting.test.ts` (new): a teacher with
  a class acts for a second one; the other institution's teacher is refused; the place ends when HR removes the leave, when
  the acting teacher comes off the list or leaves, and when the class gets another teacher.
- [x] **3.3 Who has a class on a day** (B9; DR-39; T3). Decision 2, with ADR-054. Files: `lib/teachers/classes.ts` (new),
  `lib/db/teachers/classes.ts` (new). Test: `lib/teachers/__tests__/classes.test.ts` (new): the class teacher; a long leave
  with and without an acting teacher; the day after its last day; a full day and a half day of leave; a removed leave; an
  acting teacher who has a class of their own; a class with no teacher; a class teacher who does not hold the role; the
  day before the class's year starts and the day after it ends.
- [x] **3.4 Teachers' leave** (B8, B9; T4). The list from this month (gap 8): Teacher, From, To, Days, Kind, HR. Add leave:
  Teacher, Full days or Half day, From, To, Long leave, and Acting class teacher of the class, asked only for a long leave
  of a class teacher. One save enters the leave and the acting place. The Add leave links of T1 and T3 open the same window. Files: `app/(staff)/teachers/leave/page.tsx` (new),
  `lib/db/teachers/leave.ts` (new), `lib/workflows/teachers/leave.ts` (new), `lib/actions/teachers.ts`,
  `lib/validators/teachers.ts`, `lib/portals/index.ts`. Test: `tests/int/teachers-acting.test.ts`, the leave and the place are saved together or
  not at all; `tests/e2e/teachers.spec.ts`.
- [x] **3.5 Active, On long leave, Away today** (DR-39; T2, T3). The status on the list and the profile, from the leave of
  the day. Files: `lib/db/teachers/list.ts`, `lib/teachers/classes.ts`. Test: `tests/int/teachers-list.test.ts`, the day
  before, the first day, the last day and the day after a long leave; a one-day leave says Away today on its day only.

### PR 4 · Remarks about a teacher, and My page (`claude/s2-remarks`)
Migration `s2_teacher_remarks` (`teacher_remark`, the bucket of decision 8). **Test data:** none. **Existing screens:** My page (H12).

- [x] **4.1 The record** (T3). Appreciation or Remark, the text, an optional file (PDF, JPG or PNG under 2 MB), who and when,
  at one institution; corrected or removed behind the switch (gap 10), never deleted. Files: `lib/db/schema/teachers.ts`,
  `lib/workflows/teachers/remarks.ts` (new), `lib/db/teachers/remarks.ts` (new),
  `app/api/teacher-files/[kind]/[id]/route.ts` (new). Test: `tests/int/teachers-remarks.test.ts` (new): the other
  institution's coordinator neither reads nor writes it; a file that is not what its name says is refused; a removed
  remark stays in the table.
- [x] **4.2 Remarks and appreciations on the profile** (T3). The part behind the switch, Add remark with its two choices, Text
  and File, and the line "gets a bell and sees it on his page". Files: `app/(staff)/teachers/[id]/page.tsx`,
  `lib/actions/teachers.ts`, `lib/validators/teachers.ts`. Test: `tests/e2e/teachers.spec.ts`.
- [x] **4.3 My page for a teacher** (T11). "Remarks about me", with the date and without the writer's name, as drawn; the
  list under My leave (From, To, Days, Kind); HR's parts as they are (gap 11). Files: `app/(staff)/my/page.tsx`, `lib/db/teachers/remarks.ts`. Test:
  `tests/int/hr-my.test.ts`, a teacher sees their own remarks and leave and nobody else's; a login without the Teacher
  role sees the page as before.

### PR 5 · My class and a student (`claude/s2-my-class`)
Migration `s2_class` (Health's columns, `student_remark`). **Test data:** the new name of gap 1; no text changes.
**Existing screens:** the student's page (screen 12): Health is a part of its own, behind its own switch.

- [x] **5.1 Health in four fields** (T7, T12). Decision 10, gaps 1 and 2. Conditions, Allergies, Medication, Notes behind
  the switch for the admission officer and the admins (`student.health`), and not offered for a child who has left Raiz
  (T12: "all of it stays, read only"); on the student's page "Medical information" leaves the part it shares today, and on
  the form's page (screen 5) it stays where it is. T12 and remaining-portals §10.7 are later than screen 13's "coordinators
  can unlock student details": the coordinator keeps every other detail (gap 2). The two older sentences are corrected with this task: the student record's
  rule in `docs/requirements.md`, and "everyone keeps their Release 1 rights" in `docs/remaining-portals.md` §1.1, which
  gets this one exception. Files: `lib/db/schema/admission.ts`, `lib/applications/to-student.ts`, `lib/validators/students.ts`,
  `lib/workflows/students.ts`, `lib/db/students.ts`, `components/RecordSections.tsx`, `lib/documents/letter.ts`,
  `lib/authz/index.ts`, `docs/requirements.md`, `docs/remaining-portals.md`. Test: `tests/int/students.test.ts`, a coordinator is refused, and so is anybody for a child who has left; `tests/int/approve.test.ts`, the
  form's answer becomes Conditions; `lib/documents/__tests__/letter.test.ts`, no letter's hash moves, and all four fields are printed;
  `tests/e2e/students.spec.ts`.
- [x] **5.2 A class teacher's rights** (T0, T6; B9). `class.teach` and `class.cover` (decision 11), always with decision 2:
  the teacher of the class today, the acting teacher during the leave, the coordinator on the days of gaps 5 and 6. Files:
  `lib/authz/index.ts`, `lib/db/teachers/classes.ts`. Test: `tests/int/teachers-rights.test.ts`: another class answers
  like an unknown one; a teacher on long leave is refused and is back the day after; an acting teacher has both classes.
- [x] **5.3 My class** (T6). The class, its count, its teacher; Away today, Leave requests, Report cards of the term; the
  students with Admission no., Parent, Mobile, Days away and Note (gap 13); Record absence and Timetable. The first page of a
  login whose work is a class, and My class as a portal of its own with its tile (the portal menu's N4; a class teacher
  with no other portal lands in it by `landing`). Files: `app/(staff)/class/[divisionId]/page.tsx` (new),
  `lib/db/teachers/class.ts` (new), `lib/portals/index.ts`. Test: `lib/portals/__tests__/portals.test.ts`; `tests/e2e/class-teacher.spec.ts` (new), on a phone's
  width too.
- [x] **5.4 A student, for the class teacher** (T7). The head (admission number, class, boy or girl, date of birth);
  Parents, Health (read only, "Kept by the office"), Student and school.
  The read names its columns one by one: no fee, payment, letter, Emirates ID, passport or office note is in it. Files:
  `app/(staff)/class/[divisionId]/students/[enrolmentId]/page.tsx` (new), `lib/db/teachers/student.ts` (new). Test:
  `tests/int/teachers-class.test.ts` (new): the read has none of those fields; the document routes refuse a teacher; a
  child of another class is refused.
- [x] **5.5 Remarks about a student** (T7). `student_remark` on the enrolment; only the class teacher of that day writes,
  corrects or removes (gap 10); whoever opens the student's page reads. Add remark with its notice for the parent. Files:
  `lib/db/schema/teachers.ts`, `lib/workflows/teachers/student-remarks.ts` (new), `lib/db/teachers/student.ts`,
  `lib/actions/teachers.ts`, `lib/validators/teachers.ts`,
  `app/(staff)/class/[divisionId]/students/[enrolmentId]/page.tsx`. Test: `tests/int/teachers-class.test.ts`: the coordinator
  cannot write one; after a change of class the new teacher reads the old ones.

### PR 6 · Absences and leave requests (`claude/s2-absences`)
Migration `s2_absences` (`student_absence`, `leave_request`, the two kinds of email). **Test data:** none. **Existing
screens:** none.

- [x] **6.1 The two tables** (A10; DR-44). Decisions 6 and 7: each tied to its enrolment's institution, one live absence per
  child and day, a request answered once, neither ever deleted. Files: `lib/db/schema/teachers.ts`,
  `lib/db/schema/email.ts`. Test: `tests/int/teachers-absences.test.ts` (new): a second row for the day, the other
  institution's enrolment, a second answer and a DELETE are each refused.
- [x] **6.2 School days, counted when read** (A10; DR-44). Pure: Days away, With approved leave, Without, with a half day as
  half; a weekend or a holiday is never counted, whenever the holiday was added (ADR-055). Files:
  `lib/teachers/absences.ts` (new), `lib/db/teachers/absences.ts` (new). Test: `lib/teachers/__tests__/absences.test.ts`
  (new): a holiday added after an approved leave takes its day out, and taken off the list brings it back; a holiday that
  stood inside a leave when it was approved counts once it is taken off the list; the other
  institution's holiday changes nothing; a day that has not come is not counted (gap 7).
- [x] **6.3 Record absence** (A10; T9). The date (never a weekend, a holiday or a day to come; earlier days allowed), one or
  more students of the class, Full day or Half day, Reason (gap 18). Removing a wrong one behind the switch, with who did it. Files:
  `lib/workflows/teachers/absences.ts` (new), `lib/actions/teachers.ts`, `lib/validators/teachers.ts`. Test:
  `tests/int/teachers-absences.test.ts`: each refused date; the coordinator on a day the teacher is away, and refused on
  another day; a removed absence leaves the figures.
- [x] **6.4 Absences on the screens** (T9, T7). T9: today's absences with Student, Day, Reason, Leave and Parent; the Record
  absence window with its notice. T6: the Record absence button, the figure Away today, the column Days away and "Away today" under Note. T7: the year's three figures and Date, Day, Reason, Leave, behind the switch (gap 15).
  Files: `app/(staff)/class/[divisionId]/absences/page.tsx` (new),
  `app/(staff)/class/[divisionId]/students/[enrolmentId]/page.tsx`, `app/(staff)/class/[divisionId]/page.tsx`,
  `lib/db/teachers/absences.ts`. Test: `tests/e2e/class-teacher.spec.ts`.
- [x] **6.5 The absence email** (A10; T9). Decision 12. Only for an absence of today with no approved leave, and not while a
  request for that day waits; sent once the save has answered, and what became of it shown under Parent. Files:
  `lib/email/messages.ts`, `lib/workflows/email.ts`, `lib/db/email.ts`, `lib/workflows/teachers/absences.ts`. Test:
  `tests/int/email.test.ts`: today, yesterday, with a waiting request, with an approved one.
- [x] **6.6 Asking and answering leave** (DR-44; T8). `askLeave` and `takeBackRequest` (decision 14) and `answerRequest`: Approve records
  its days (decision 6) and turns an absence already recorded into an approved one; Reject asks a reason and records nothing; the
  parent is emailed either way. `closeRequestsOf`, called by the save that takes a child out of Enrolled (gap 17). Files:
  `lib/workflows/teachers/requests.ts` (new), `lib/db/teachers/requests.ts` (new), `lib/email/messages.ts`,
  `lib/workflows/email.ts`, `lib/workflows/students.ts`. Test: `tests/int/teachers-requests.test.ts` (new): a holiday inside
  the dates; approved after the absence; a new class teacher and a child's new class get the waiting ones; no teacher, so
  the coordinator; a child who is withdrawn while a request waits, and leave asked for a child who has left (gap 17); a
  request taken back cannot be answered, an answered one cannot be taken back; Reject without a reason is refused and
  with one records no absence. `tests/int/email.test.ts`: the parent is mailed on Approve and on Reject, with the reason,
  and not when a request is closed or taken back.
- [x] **6.7 Leave requests** (T8). To answer and Answered; Student, Dates, School days, Reason with its file, Approve and
  Reject with "Reason for the parent". One page for the class teacher and, on their days, the coordinator; the menu's count,
  which the portal's tile then shows too, and T6's figure Leave requests. Files: `app/(staff)/leave-requests/page.tsx` (new), `lib/actions/teachers.ts`,
  `lib/validators/teachers.ts`, `lib/portals/index.ts`, `lib/db/menu.ts`, `app/api/teacher-files/[kind]/[id]/route.ts`. Test: `tests/e2e/class-teacher.spec.ts`.

### PR 7 · Report cards and the timetable (`claude/s2-class-files`)
Migration `s2_class_files` (`report_card`, `division_timetable`). **Test data:** none. **Existing screens:** none.

- [x] **7.1 The files** (T10). Decision 8. A report card is a PDF for one child and one term of the year; the timetable a
  PDF, JPG or PNG for the class. Upload and Replace by the class teacher of the day; the old file stays in the record.
  Files: `lib/db/schema/teachers.ts`, `lib/workflows/teachers/class-files.ts` (new), `lib/db/teachers/class-files.ts` (new),
  `app/api/teacher-files/[kind]/[id]/route.ts`. Test: `tests/int/teachers-files.test.ts` (new): a JPG as a report card and
  a file over 2 MB are refused; after Replace both rows are there and only the newest is given; another class's teacher
  gets no link.
- [x] **7.2 Report cards and timetable on the screens** (T10, T6, T7). T10: Term 1, 2 and 3, opening as gap 19 says;
  Student, Report card, Uploaded, Upload or Replace; the Timetable part. T6's "Report cards, Term n: x of y" and its
  Timetable button; T7's Report cards part. Files: `app/(staff)/class/[divisionId]/report-cards/page.tsx` (new),
  `app/(staff)/class/[divisionId]/page.tsx`, `app/(staff)/class/[divisionId]/students/[enrolmentId]/page.tsx`,
  `lib/actions/teachers.ts`, `lib/portals/index.ts`. Test: `tests/e2e/class-teacher.spec.ts`;
  `lib/teachers/__tests__/files.test.ts`, which term opens in April, in October and in February.

### PR 8 · Circulars (`claude/s2-circulars`)
Migration `s2_circulars` (the three tables of decision 9). **Test data:** none. **Existing screens:** My page.

- [x] **8.1 The tables** (DR-17; T5). Decision 9. Files: `lib/db/schema/teachers.ts`. Test:
  `tests/int/teachers-circulars.test.ts` (new): a grade or a class of the other institution, or of another year, is
  refused by the database; an audience on a teachers' circular is refused; a file and a link together are refused; a
  circular is never deleted.
- [x] **8.2 Post, change, withdraw** (DR-17; T5). `postCircular`, the save behind the switch, `withdrawCircular`; Academic or
  Management by who posts (gap 9); the year of the day; `circularsOfEnrolment` (decision 14), cut off at the day a child
  leaves. Files: `lib/workflows/teachers/circulars.ts` (new), `lib/db/teachers/circulars.ts` (new), `lib/authz/index.ts`.
  Test: `tests/int/teachers-circulars.test.ts`: a Grade 4 circular of 2027–2028 is not shown to 2028–2029's Grade 4; a
  withdrawn one is given to no reader; a child who left sees none posted after; a file over 2 MB or of another kind is
  refused.
- [x] **8.3 Circulars** (T5). The count; For parents and For teachers; Title, From, For, Posted, Status; New circular with
  Parents or Teachers, Title, Text, For (the whole institution, grades or classes; not asked for Teachers, who all get it),
  File or a link; the record behind the
  switch with Withdraw (gap 9). No email goes out. Files: `app/(staff)/teachers/circulars/page.tsx` (new),
  `lib/actions/teachers.ts`, `lib/validators/teachers.ts`, `app/api/teacher-files/[kind]/[id]/route.ts`,
  `lib/portals/index.ts`. Test: `tests/e2e/teachers.spec.ts`; `tests/int/email.test.ts`, posting sends nothing.
- [x] **8.4 Circulars on My page** (T11). Teachers' circulars of the institutions where the reader teaches, newest first,
  "New" until opened. Files: `app/(staff)/my/page.tsx`, `lib/db/teachers/circulars.ts`,
  `lib/workflows/teachers/circulars.ts`. Test: `tests/int/hr-my.test.ts`: New goes once opened, for that reader only; a
  parents' circular is not listed.

### PR 9 · The office, the dashboard and the bell (`claude/s2-office`)
No migration. **Test data:** the fictional set for the live check. **Existing screens:** the dashboard, the student's page
(screen 12), the bell.

- [x] **9.1 The student's page, for the office** (T12). Health (task 5.1) and four more parts: Transport (Area, Pick-up and
  drop point; gap 4), Absences, Remarks and appreciations, Report cards with Open, all read only here, on the page's
  layout of today (gap 3). Shown to
  the coordinator, the admission officer and the admins; for a child who has left all five stay, read only. Files:
  `app/(staff)/students/page.tsx`, `lib/db/students.ts`, `lib/db/teachers/absences.ts`, `lib/db/teachers/student.ts`,
  `lib/db/teachers/class-files.ts`. Test: `tests/int/students.test.ts`; `tests/e2e/students.spec.ts`.
- [x] **9.2 The coordinator's dashboard** (T1; DR-56, DR-39). Needs action: a request to answer, an appraisal to fill in, a
  class with no teacher (Choose opens it on Divisions), an acting teacher to name (gap 6). Teachers away today, with Add
  leave, and the class the coordinator has today with Record absence. Coming up: planned long leaves and who acts. Files:
  `lib/teachers/needs.ts` (new), `lib/db/teachers/needs.ts` (new), `components/dashboard/Dashboard.tsx` (Academics' part,
  `/dashboard/academics`). Test:
  `lib/teachers/__tests__/needs.test.ts` (new); `tests/int/dashboard.test.ts`: a teacher who leaves puts "No teacher" on
  the coordinator's list the same moment, and a line goes when its work is done, not when it is read;
  `tests/e2e/dashboard.spec.ts`.
- [x] **9.3 The bell** (T1, T6, T11). The items of "The bell and the daily run" above, per institution. Files:
  `lib/db/bell.ts`, `lib/db/teachers/needs.ts`. Test: `tests/int/teachers-bell.test.ts` (new): each reader gets their
  own and not the other institution's; a remark about a teacher rings only for that teacher.
- [x] **9.4 The daily run ends a leaver's class the owners' way** (DR-56). No new job; the `leavers` job, run twice, ends
  the roles, the class, the acting places and the place on the teachers list once, and the coordinator's line appears.
  Files: `lib/jobs/index.ts`, `lib/workflows/hr/leaving.ts`. Test: `lib/jobs/__tests__/jobs.test.ts`,
  `tests/int/hr-staff.test.ts`.
- [x] **9.5 The comparison** (T0, T13; A10, B8, B9). Every row of T0's table but Parents (stage 4) has its row in
  `teachers-rights.test.ts`; every
  row of T13 is named beside the task and test that keep it; the three lines get their table "Stage 2, line by line" in the
  list, with the screens photographed. Files: `docs/audits/agreed-2026-12.md`, `tests/int/teachers-rights.test.ts`.
  Test: `tests/int/teachers-rights.test.ts`, complete for the five rows of T0 that sign in as staff.

## Stage 2 is finished when
Every task is ticked, each of the three lines has its test green and its screens compared with the drawing (the list's rule
3), and the live site shows all nine. Task 9.5 adds the comparison as a table to `docs/audits/agreed-2026-12.md`.

## What stays out
- **The parent's side of these screens (stage 4, Parents):** sending a leave request (P6), reading absences, remarks, report
  cards, the timetable and circulars, and the parent's bell. This stage builds what they will read and the three functions
  they call (decision 14).
- **Stage 3, Transportation:** A13, B7, C1, C5; DR-07, DR-16, DR-18, DR-38, DR-41, DR-57, DR-68; the Bus row of T7 and T12.
- **Stage 4, Parents:** A9, A14, B6, C4; DR-05, DR-29, DR-42, DR-67, DR-71 (the family on mail records).
- **Stage 5, Re-registration and year end:** A4, C2; DR-06, DR-09, DR-10, DR-11, DR-18, DR-31, DR-43, DR-49, DR-63, DR-71
  (status dates); class teachers of the next year at promotion; the leaving certificate on the student's page.
- **Stage 6, the rest:** DR-61 and DR-12, DR-47, DR-48, DR-74.
- **Not in Raiz** (T0): marks and subjects, lesson updates, a timetable maker, a daily register.
- **Already right:** A10's other half (the holiday list and staff leave, built with HR), B3.
- A new wish is first a new line on the list, then drawn, then planned (the list's rule 4). It never goes straight into this plan.

## The date, honestly
Handover is 3 January 2027: 14 days from 20 December.

- **Where stage 1 stands.** Steps 1 to 7 are live; steps 8 to 16 are built and wait for their reviews, which stopped on a
  usage limit on 20 December. Stage 2's pull requests cannot merge before them.
- **What the past says.** Accounts (19 tasks, new screens) took about a day, HR a day and a half to two with its review and
  live check. Stage 2 has 41 tasks; 26 are new screens and tables, 15 change code that works (PR 1, tasks 2.3, 3.1, 4.3, 5.1 and 8.4,
  and PR 9's first four).
- **What I expect.** Two to three days of building, which can start on its branches at once (order, point 6). **If approved
  on 20 or 21 December: built by 23 December, live two days after stage 1's last merge.**
- **What is left then.** Three more portals (Transportation, Parents, Re-registration and year end), the client's own test,
  the real data and go-live, in about nine days. It fits only if stage 1's reviews move again within a day or two.

| At risk | Why | What helps |
|---|---|---|
| The reviews | The same limit that holds stage 1 holds these nine | Building does not wait for it; small PRs review fast once it moves |
| The class teacher's pages on a phone | Five screens for a new kind of user | Each is photographed at a phone's width before its PR is opened |
| Leave across institutions (task 3.1) | It changes a rule of HR that payroll reads | HR's leave and salary tests must stay green unchanged; one new case is added |
| Parents not built yet | T8 and the parent's half of T5 cannot be tried on the live site | Tested and photographed on the test copy; stage 4's live check tries them end to end |

**If the days run short**, PRs 7 and 8 (report cards, timetable, circulars) can follow after go-live without touching real
data: nothing else reads them. PRs 1 to 6 and 9 should be in before teachers are invited. Moving any is the owner's
decision; this plan moves none.

## The count
Made by script on 20 December 2026, from the list's table ("stage 2" in its last column), the audit's §11, the drawing's own
list of screens and the checkboxes above. **No misses.**

- **The list:** 43 lines = 3 in this stage (A10's student absences, B8, B9) + 28 built by stage 1 + 10 in later stages + 2
  already right. Each of the three has a task.
- **The audit:** 9 items in this stage (DR-71 for its part on a class teacher's "since"); each has a task, and no task takes
  an item of another stage.
- **The drawing:** 14 screens, T0 to T13; each has a task.
- **Back again:** every task names at least one line, item or screen of this stage, its files and its test; every file named
  exists today or is marked new, and none marked new exists. The list's rule 2 speaks of lines and items; a new portal is
  mostly its drawing, so the sixteen tasks that only build a drawn screen name that screen, and the count takes the
  screens as a third source.
- The script was tried on a copy with seven mistakes planted (an item of a later stage, an item and a screen left without a
  task, a task with nothing named, a file that is not there, a task without a test, a wrong number of tasks) and found all
  seven.
- **The closed check, line by line** (the audit of `docs/audits/agreed-2026-12.md`), by readers who did not write the plan.
  A first reading of the drawing, the lines and the items gave 18 points. Then, on the corrected plan, one reader went
  line by line and another read the HR, Parents, Admission, Transportation and Year end drawings and the requirements
  against it: **3 of 3 lines and 9 of 9 items say this; 11 of 14 screens did**, and T0, T11 and T12 were short, with 17
  smaller points. All are corrected above, T0 as a question the owner has since answered. A third reader then read the corrected parts: 18 of the 20
  corrected, two partly, and four places where a correction did not fit its surroundings. Those six are corrected too, and
  the count run again; these last six have not been read by another reader.
  What each reading changed is in `docs/journal.md`.

<!-- count:start -->
- **Lines:** 3 (A10, B8, B9). **Items:** 9. **Screens:** 14 (T0 to T13).
- **Tasks:** 41 in 9 pull requests.

| Line | Tasks | Line | Tasks | Line | Tasks | Line | Tasks |
|---|---|---|---|---|---|---|---|
| A10 | 6.1, 6.2, 6.3, 6.5, 9.5 | B8 | 3.1, 3.4, 9.5 | B9 | 1.1, 3.2, 3.3, 3.4, 5.2, 9.5 |  |  |

| Item | Tasks | Item | Tasks | Item | Tasks | Item | Tasks |
|---|---|---|---|---|---|---|---|
| DR-03 | 1.1, 1.4, 2.2 | DR-04 | 2.4, 3.1 | DR-27 | 2.1, 2.2 | DR-39 | 1.1, 3.2, 3.3, 3.5, 9.2 |
| DR-40 | 1.3 | DR-17 | 8.1, 8.2 | DR-44 | 6.1, 6.2, 6.6 | DR-56 | 1.5, 1.6, 9.2, 9.4 |
| DR-71 | 1.2, 2.4 |  |  |  |  |  |  |

| Screen | Tasks | Screen | Tasks | Screen | Tasks | Screen | Tasks |
|---|---|---|---|---|---|---|---|
| T0 | 2.1, 5.2, 9.5 | T1 | 9.2, 9.3 | T2 | 2.2, 2.3, 3.5 | T3 | 1.2, 2.4, 3.3, 3.5, 4.1, 4.2 |
| T4 | 3.1, 3.2, 3.4 | T5 | 8.1, 8.2, 8.3 | T6 | 5.2, 5.3, 7.2, 9.3 | T7 | 5.1, 5.4, 5.5, 6.4, 7.2 |
| T8 | 6.6, 6.7 | T9 | 6.3, 6.4, 6.5 | T10 | 7.1, 7.2 | T11 | 4.3, 8.4, 9.3 |
| T12 | 5.1, 9.1 | T13 | 9.5 |  |  |  |  |
<!-- count:end -->

# Stage 5: Re-registration and year end (M22)

The fifth of the six stages of `docs/audits/data-relations-2026-12.md` §11. It builds re-registration and the year end as drawn in
`docs/wireframes/raiz-year-end-wireframe.html` v1.1 (screens Y0 to Y12, approved by the owner on 19 December 2026), the Next grade
box of the admission drawing's screen 10 (v1.1), and changes the parts of Masters, Admission, Fee collection, Teachers,
Transportation and Parents that a new school year touches. Eight pull requests, one branch `claude/s5-<name>` each, into `main`, one
after the other. No plan waits for the owner's yes (the owner, 21 Dec 2026); it is built once it has passed its audit.

Sources: the fixed list `docs/audits/agreed-2026-12.md` (two lines here: A4, C2), the audit's §10.4 and §11 (ten DR items: DR-06,
DR-09, DR-10, DR-11, DR-18, DR-31, DR-43, DR-49, DR-63, DR-71), ADR-048 and ADR-050, `docs/remaining-portals.md` §1.3, §10.4 and
§10.6, `docs/blueprint.md` §5 ("The year end", "A student leaves") and §5.1, the plans of stages 1 to 4 (what they built for this
stage to call, and what they left for it: stage 3's and stage 4's "What stays out"), the portal menu (ADR-052), and the "New portal
checklist" of `docs/design-system.md`. Tick a task in the commit that completes it. A task's brackets name its lines, items and
screens; their full text is in the list, the audit and the drawing and is not repeated here.

**Goal.** Once a year each parent says, for each child, whether the child comes back; nobody fills in the whole form again. The
office follows up and approves many answers at once, the coordinators give next year's classes and bus places, and on each
institution's last day of the year Raiz completes the old year by itself: children who leave or finish become Alumni with a leaving
certificate, and old debts stay in sight of the office and the parent.

## Questions for the owner
1. **Q42: may a family download the leaving certificate while fees are still owed? B, only once nothing is owed; until then the
   office prints it** (the owner, 23 Dec 2026, 16:16 UAE, in a Claude session, word for word: "q42 B"). The drawing drew yes and
   listed it under "Still to ask" (Y12; `docs/remaining-portals.md` §8). So, in task 7.1: the certificate is still made by itself
   and shown on the student's page, where the office prints it; the parent's page of the child shows it with its download, and the
   family gets its email, only while the child owes nothing in Fee collection (every year's fees, old debts too; money owed back
   to the family does not count). Since a child who has left disappears from the parent's pages once nothing is owed (§1.2 of
   the list), the email is what carries it: sent when the certificate is made if nothing is owed then, otherwise by the daily run
   on the first day the child owes nothing, once (gap 23).
2. **Q41 decides how fast the opening's emails go** (decision 8): **A, 40 an hour, as Y1 says** (the owner, 23 Dec 2026, 16:16 UAE,
   in a Claude session, word for word: "q41 A"; the hourly call is [#355](https://github.com/jaferpilakkal/raiz-erp/pull/355)).
   The note under the window stays the drawing's ("about 40 emails an hour, so a thousand take about a day"). Until the owner has
   saved the daily run's secret on GitHub too, the hourly call does nothing and the daily run sends 40 a day.

3. **Q43: should the one-time fees of a place given up before its year starts come off by themselves? A, yes, all but the registration
   fee; what was paid for them shows as due back** (the owner, 24 Dec 2026, 06:17 UAE, on WhatsApp, word for word: "Q43 A"). Built in
   task 5.3 (gap 25).

Everything else is settled by the drawing, the list and the owner's answers. The small gaps are decided below; the owner may overrule
any of them. The five most worth a look: gaps 4, 7, 13, 14 and 17.

## From the client, before the first certificate (not a question; nothing waits for it to be built)
1. **A sample of the leaving certificate used today** (Y10 "The words wait for the certificate the school uses today";
   `docs/remaining-portals.md` §8). PR 7 prints the fields Y10 draws; the wording and layout follow the sample when it comes.

## What you will notice, in order

| PR | What changes |
|---|---|
| 1 | Masters: each grade's **next grade**, a copy of this year's fees **to next year**, and switching a grade, program, area, fee type or institution off |
| 2 | A child's **years apart**: giving up next year's place leaves this year alone; leaving withdraws the later years too; Alumni can come back |
| 3 | **Re-registration opens** with a first and a last day; the coordinator marks who **stays in the same grade** |
| 4 | The parent's **question on Home** and the **re-registration page**, already filled in |
| 5 | The office's **Re-registration** list, reminders, answering for a parent, and **approving many at once**; the sibling discount follows the sibling |
| 6 | **Next year's classes** (a whole class at once) and **next year's bus places** |
| 7 | The **night of the last day**, the **Year end** page and the **leaving certificate** |
| 8 | **Old debts in sight**: Fee accounts, the dashboard, the reminder and the parent's Fees over two years |

## The order, and why
1. **Masters first** (PR 1): re-registration cannot open without next year's fees and each grade's next grade.
2. **The years apart before any answer** (PR 2 before 3 to 7): an answer makes a second year for a child, and today withdrawing one
   year withdraws the person (DR-06).
3. **The record before the screens** (PR 3 before 4 and 5): the parent's answer, the office's list and the coordinator's mark are rows
   of one table (DR-49).
4. **Approving before classes and buses** (5 before 6): a class or a bus place for next year is given to an approved place.
5. **The year end after everything it completes** (7 after 2 to 6), **old debts last** (8): they are read once a second year exists.
6. **One at a time**: the schema has one writer (workflow §4). Each PR with a migration is merged and pushed to production before the
   next is opened.

## The test data in production
Production holds fictional data only.
- Every migration only adds: a table, columns, kinds of document and of email, a counter. `s5_masters` fills the next grade of
  today's grades by name (PRE-KG → KG-1 → KG-2 → GRADE-1 at Raiz Learning Centre; GRADE-1 → … → GRADE-9 → Leaves); a grade it cannot
  match stays "Not set" on screen 10. No existing row is changed.
- **No live check opens re-registration or copies fees**: both change Masters, which the live check never does (workflow §2), and
  opening emails every family. The live check opens the pages, their windows and their lists, and cancels.
- The year end runs by itself after each institution's year's last day. On production the first is 31 March 2027, for 2026–2027,
  which holds no child (production's children are all in 2027–2028), so it completes nothing. The first real use is re-registration
  for 2028–2029 in January 2028 and the year end of 31 March 2028; until then the school's own children of 2026–2027 re-register
  through the parent form, as today.
- The wipe before go-live takes every re-registration row, leaving certificate and counter.

## How the two institutions stay apart (ADR-048)
- **The next grade** is each institution's own setting (A4); it may name a grade at the other institution (KG-2 → GRADE-1 at Raiz
  Learning Centre) or "Leaves".
- **Re-registration** opens per institution, with its own first and last day, on its own next year.
- **KG 2 is asked by Raiz Global and approved by Raiz Learning Centre** (Y5, Y12): the child is on Raiz Global's list, the answer is a
  form at Raiz Learning Centre for its year, and Raiz Learning Centre's officer approves it.
- **The sibling discount counts a brother or sister at either institution** (A12, Q22), in the year the discount is for.
- **Old debts are read per institution** (DR-10 Decided): what is owed to Raiz Global stays there when the child is at Raiz Learning
  Centre (Y11); the parent sees each institution apart.
- **The year end runs per institution, on its own dates** (Q10): each institution's year ends on its own last day.
- **The leaving certificate is numbered per institution** (Y10).

## Small gaps in the drawing, decided here (told to the owner, who may overrule)
1. **Who is asked** (Y1, Y2). Every child with a place of this year at the asking institution, Approved or Enrolled, on the day the
   question goes out, whose next grade is not "Leaves", and every child marked to stay in a grade whose next is "Leaves". A child
   approved for this year after the opening is asked too, from the next run. A child withdrawn this year, or whose place this year has
   ended, is not asked (Y3: "Bilal left in November"). **Unpaid fees never stop a child** from being asked, approved or moved up
   (Y0, Y12): a debt stays under its year (PR 8). Marks play no part; Raiz has none (Y0).
2. **Next year at another institution** (KG 2). The year re-registered for is the next grade's institution's year that contains the
   day after this year's last day, or the first one after it. Opening is refused, with the grade's name, while that year is missing or
   a grade asked has no fees in it (Y1: "For KG 2 that is Grade 1 at Raiz Learning Centre"), and while a grade asked has no next grade.
3. **The opening's email** (Y3). One mail per family on the day, naming the family's children asked that day, in the name of the
   institution that opened; when both institutions open on the same day, one mail names all the children, in the name of the
   institution of the eldest. A family with a child at each institution opening on different days gets one mail on each day. The
   mails take their turn in the one queue of decision 8; the window carries the drawing's note on their pace (question 2).
4. **"Not coming back"** (Y3, Y5). The answer and its reason are recorded; nothing else changes until the year end, which completes
   the year and makes the child Alumni with the certificate (Y9). Until then the office can change it (an answer is changed until
   approved, Y3). A parent who answers Not coming back for a child with a place for next year already approved is told to call the
   office (Y6: the office withdraws next year's place). Withdrawing next year's place while this year's stands (Y6) records the answer as Not coming back, with
   the withdrawal's reason, so the year end counts the child there (Y9) and makes the certificate. A later place withdrawn together
   with this year (the child leaves, 2.1) records no answer: the child is Withdrawn, with the certificate of that day (gap 14).
5. **A sent answer is changed until approved** (Y3). The parent's re-registration updates the form still waiting; "Not coming back"
   withdraws the waiting form (it is rejected with the reason "Not coming back", which the office's list shows). After approval the
   parent's card shows "Re-registered" and the new letter, and a change of mind goes through the office (Y6).
6. **After the last day** (Y3, Y12) the parent's card says "Please call the school"; the office still answers (Y5), also after the year
   end (Y9).
7. **What the parent changes, and when it counts** (Y4). The re-registration page is the form, already filled in from the record:
   phones, emails, health, the Emirates ID and the photo reach the record when the office approves it; the home address is kept on the
   re-registration and reaches the family on the first day of the year re-registered for (DR-49), as the area, transport and pick-up
   point of next year's place already do (stage 3). A move before then is asked for under "Ask for a change", as during the year (Y4).
   The home is the family's, one for every child (stage 4), so a held home reaches it only when its form was approved and its place
   for that year still stands, and only when the family's home has not been changed since the form was sent (a later change, through
   Ask for a change or on the family's record, is newer and wins; the year end's own update does not count). Of two brothers' or
   sisters' forms holding different homes, the one approved last is the family's newest word, as for a new form (stage 4, gap 1): of a
   family's held homes, at either institution, only that one is applied, on the first day of its own year; the others are dropped,
   also when the two years start on different days. **The pin** of a new pick-up point waits with the held home and is
   placed on next year's place when the form is approved (stage 3's `placePin`); this year's pin and bus do not move (Y4).
8. **The Emirates ID line** (Y4): "Ends <date>. Please add the new one" shows when the ID's valid-to date is before the last day of the
   year re-registered for. Adding one is part of the form, as on the parent form today.
9. **"Changed" on Submissions** (Y6) names the sections where the sent form differs from the record when it was sent: Contacts, Home,
   Transport, Health, Emirates ID, Photo, or "Nothing".
10. **The reminder** (Y5). "Remind all" sends one mail to each family with a child not answered on that list, and the bell; it records
    the day on each child ("Last reminder"). Raiz sends no reminder by itself.
11. **"Who said so, and how"** (Y5) is a sentence the office types, kept on the re-registration with the office's name.
12. **The stays mark** (Y2). Changeable until the child's re-registration is approved; then the office corrects the grade on the form's
    page as today (`correctApplication`). The fees on the re-registration page follow the mark (Y2: "The fees follow the grade").
13. **Where the Year end page is** (Y9): under Students in Admission's menu, as the drawing marks it, for the institution admin and the
    super admin: the Students page links "Year end" from the year's last month; the page lists what is still open of the institution's
    current year and, after the last day, the children waiting.
14. **A child withdrawn during the year** gets the certificate when the office records the leaving (Y10) and stays Withdrawn, as the
    decision log's states allow (screen 13: Active → Withdrawn or Alumni, Withdrawn → Active); the year end does not change them, and
    such a child may come back later as Y10 says. Alumni are the children whose year is completed and who do not go on (DR-63). Giving
    up next year's place only is not leaving and makes none then (Y6); the year end makes it (gap 4).
15. **A child nobody answered for** (Y9): the year end completes the year and the child waits on the Year end page, Active, with no
    class, bus or new fees, until the institution admin chooses "Re-register for the parent" (the re-registration page, as the office
    sees it) or "Not coming back" (Alumni from the year's last day, with the certificate). The parent still sees the old year (Y9).
16. **Approved, no class yet** (Y9). This year's place still Approved on the last day is completed like the others (DR-43); next year's
    places without a class are listed under Still open, for the coordinator.
17. **Switching off** (DR-31; screen 10 draws no control for it). Behind each section's switch on screen 10 and on the fees page, a
    program, a grade, an area or a fee type gets "Switch off" and "Switch on", as the Accounts drawing does for categories: switched
    off, it leaves the parent form and every new choice and stays on the records that have it. A new institution starts switched off,
    and is switched on by the super admin once it has a program and fees for a year open to the form (refused before). What prices a
    year's waiting forms cannot be removed while they wait (DR-31's second pass): a tuition rate, a transport rate, a fee type's amount
    (a program belongs to its institution since stage 1 and is never deleted); the refusal names the forms.
18. **Copy this year's fees** (Y1) copies tuition (both rates), the fee types with their amounts and months, and each area's bus price,
    from the institution's current year to its next; refused once the next year has any of them. "Start empty" leaves the year to be
    typed by hand. "Fees: Set" when every grade switched on has tuition in that year.
19. **Move a whole class** (Y7) gives the chosen division of next year to the children of this year's division whose next-year place is
    approved for that grade and has no class; the window counts the others by reason and leaves them. Their cards are made then.
20. **A bus place goes on by itself** (Y8) when next year's place keeps this year's area and wants transport: a place on the same
    route at the same position from the first day of next year, if the trip has a seat; otherwise "Not assigned". It is made when the
    re-registration is approved.
21. **The line on Fee accounts** (Y11) shows, on a year after one that still has balances at that institution: "n students still owe
    for <year>, AED x", with "Open that year". The dashboard's Pending now counts those balances too, with no new element.
22. **The certificate's number** (Y10): the institution's short code, "TC" and four digits (RLC-TC-0007), per institution, from 1,
    gap-free; a correction makes a new version with the same number.
23. **The certificate's email after a debt is paid** (Q42 B): the daily run looks for certificates whose child owes nothing now
    and whose email has not gone, and sends each once (the mail's row in `email_send`, tied to the document, is what makes it once).
    No mail is sent by the payment itself, so Fee collection's workflows stay as they are; the family gets it at the first daily
    run after the last payment.
24. **The sibling's year** (2.1; Y6 "must be at Raiz next year too", blueprint §5.1). A brother or sister counts with a place, Approved or
    Enrolled, in the year of the same name as the form's, at either institution. One not approved for that year yet is approved first, or
    verified by hand as today; from PR 5 on, the discount also comes by itself when the later one is approved.
25. **Leaving with a later place** (2.1; DR-06). The later place is withdrawn at whichever institution it is, and the answer names its year,
    since the page shows one year. A return in the same year brings back that year only; the later one is brought back on its own page.
    Its one-time fees stay on it, as every withdrawal leaves them today (M13, decision 10), until task 5.3 takes them off (Q43 A: a place
    given up before its year's first day; all but a fee type of new admissions only, the registration fee); until then, since what an
    ended year still owes is due at once, the parent's Home, Fees and the reminder of the 28th ask for them.

## Decided here (technical, recorded)
1. **Tables.** `next_grade` (institution, grade → a grade at any institution, or empty for "Leaves"; one per grade) in
   `lib/db/schema/masters.ts`. `re_registration` in `lib/db/schema/reregistration.ts` (new), keyed by the student and the year
   re-registered for (DR-49), with this year's place, the stays mark (who, when, note), the answer (re-register or not coming back), its
   reason, who said so and how, who answered (the family's login or a staff member), the form it made, the sections changed, the held
   home and pin, the day mailed and the last reminder. Written only by `lib/workflows/reregistration.ts` (new) and
   `lib/workflows/year-end.ts` (new) (the guard test's owner list); read through `lib/db/reregistration.ts` (new).
2. **The window** is two dates on the year re-registered for, `academic_year.rereg_opens` and `rereg_closes`, of the asking
   institution's year; on the first day the daily run ticks that year open to the parent form (Y1).
3. **An answer is an ordinary admission form** (Y0, DR-71): `application.student_id` names the child it re-registers; `previous_school`
   and `completed_class` may be empty only on such a form (a check). It is approved by `approveApplication`'s path for an existing
   child, which already keeps the number, uses the re-registration rate and charges no registration fee.
4. **The person's status is worked out from the years** (DR-06, DR-63): one function sets `student.status` and `student.status_on`
   (new, DR-71) after any change to an enrolment: Active while a place is Approved or Enrolled, and while the child waits on the Year
   end page (gap 15); Withdrawn when the last open place is withdrawn; Alumni at the year end, or when the institution admin decides
   for a waiting child. Approval moves Alumni and Withdrawn back to Active.
5. **The year end** (`lib/workflows/year-end.ts`, a job of `lib/jobs`): for each institution whose year's last day has passed and is
   not yet closed, in one transaction per institution, once (a mark `academic_year.closed_at`, safe to run twice). The daily run is at
   07:00 UAE, so the year closes on the morning of the new year's first day, and the same run then applies the held homes of the year
   that starts (DR-49). Bus places of the new year begin on its first day by their own dates (stage 3).
6. **The leaving certificate**: document kind `leaving_certificate`, versioned like the letter, belonging to the enrolment it ends; its
   number from `certificate_counter` (institution, last number), taken in the same transaction (gap 22).
7. **Email kinds** `rereg_open`, `rereg_reminder` and `leaving_certificate`, each about a family (`email_send.family_id`, stage 4).
8. **One queue of mail, 40 a run** (remaining-portals §1.3): the invitations (stage 4, decision 6), the opening's mails, "Remind all"
   and the letters of "Approve n chosen" take their turn in it, 40 in all a run, each kind stopping at the first refusal of the mailbox (since PR 3's review: one address refused for good must not hold back
   the kinds after it); a letter
   of an approval on its own page goes at once, as today. The run is the daily one, and the hourly call of PR #355 (Q41 A): a thousand
   families take about a day once its secret is saved on GitHub, and about 25 days until then.
9. **Actions**: `rereg.open` (the institution admin, the super admin), `rereg.stays` (the academic coordinator, the institution admin),
   `rereg.manage` (the admission officer, the institution admin), `yearend.decide` (the institution admin, the super admin); copying a
   year's fees and switching off are the super admin's `masters.manage`, as screen 10 is.
10. **Menus** (ADR-052): Admission gets "Re-registration" after Submissions (Y5); Academics gets "Re-registration" after Divisions (Y2).
11. **The staff's re-registration page** for a parent (Y5, Y9, Y10) is the parent's page (Y4) in the staff frame,
    `app/(staff)/re-registration/[enrolmentId]` (new), one form component for both.
12. **Staff leave counts again from zero** (Y0, Y9) already: HR counts each year on its own and stores no balance (`leaveTotals`). The
    new year is current on every page by its dates (stage 1). Nothing to build; the year end's test asserts both.

## Every pull request also
As stage 2's plan says under the same heading, each point: the full checks and `pnpm db:reset`; every golden test unchanged; each new
table in RLS, the audit, the guard test's owner list and the wipe with its test; the seed; the "New portal checklist" of
`docs/design-system.md`; each screen photographed at desktop width and 375 px and compared with its drawing in the PR;
`docs/data-model.md`, `docs/requirements.md`, `docs/blueprint.md` §5.1, CLAUDE.md's map, status and journal; after the merge `db-push`,
then the live check.

## The pull requests

### PR 1 · Masters for next year (`claude/s5-masters`)
Migration `s5_masters`. Existing screens: screen 10 (Masters) and its fees page.

- [x] **1.1 Each grade's next grade** (A4; DR-11; Y2). Decision 1; gap 2. The Next grade box of screen 10 behind its switch: each grade
  takes a grade at any institution, or "Leaves (Alumni)"; a grade at the other institution says "moves institution, keeps the
  admission number for life", as drawn; the migration fills today's (The test data). Year end and re-registration read it. Files: `lib/db/schema/masters.ts`, `lib/db/next-grade.ts` (new), `lib/workflows/masters.ts`, `lib/actions/masters.ts`,
  `lib/validators/masters.ts`, `app/(staff)/masters/(setup)/next-grade-section.tsx` (new), `app/(staff)/masters/(setup)/page.tsx`.
  Test: `tests/int/next-grade.test.ts` (new): KG-2 → GRADE-1 at the other institution, GRADE-9 → Leaves, a grade of a program switched
  off refused, one row per grade; `tests/e2e/masters.spec.ts`.
- [x] **1.2 This year's fees copied to next year** (DR-09; Y1). Gap 18. School years shows Fees (Set or –), Re-registration and the
  tags; "Start the fees of <next year>" with "Copy this year's fees" and "Start empty", super admin only, for each institution.
  `copyYearFees` beside `copyFees`, which stays the one-off copy between institutions. Files: `lib/workflows/masters.ts`,
  `lib/actions/masters.ts`, `lib/validators/masters.ts`, `components/CopyFees.tsx`, `app/(staff)/masters/(setup)/years-section.tsx`,
  `lib/db/years.ts`. Test: `tests/int/masters.test.ts`: tuition, fee types with their months and each area's price copied, the copies
  independent of the old year, a second copy refused, the other institution untouched; `tests/e2e/masters.spec.ts`.
- [x] **1.3 Switching off** (DR-31). Gap 17. Programs, grades, areas and fee types behind their switches; a new institution starts
  off and is switched on once it has a program and fees; a tuition rate, a transport rate or a fee type's amount that prices waiting
  forms cannot be removed. The parent form and every choice read `is_active` as today. Files: `lib/workflows/masters.ts`, `lib/actions/masters.ts`, `lib/validators/masters.ts`,
  `app/(staff)/masters/(setup)/programs-section.tsx`, `app/(staff)/masters/(setup)/areas-section.tsx`,
  `app/(staff)/masters/fees/page.tsx`, `lib/db/admission-options.ts`. Test: `tests/int/masters.test.ts`: a grade switched off leaves
  the form and stays on its children; a new institution off until it has fees; removing each of the three with a waiting form refused.

### PR 2 · A child's years apart (`claude/s5-years`)
Migration `s5_status`. Existing screens: the student's page (screen 12), the class teacher's lists.

- [x] **2.1 The person's status from the years** (DR-06, DR-63, DR-71; Y6, Y10). Decision 4. Withdrawing a year also withdraws the
  later years' places in the same transaction, as blueprint §5's "A student leaves" does for one year: their months unticked, what
  was paid into them shown as overpaid to be refunded, their bus places freed, their waiting requests closed; withdrawing next year's
  place only leaves this year as it is (Y6); `student.status_on`; Alumni and Withdrawn may return (approval), the shortcut of
  `changeStatus` removed. The sibling check, and the sibling search's "active", read the sibling's year, not the person (DR-06's
  second pass). Files: `lib/db/schema/admission.ts`, `lib/workflows/transitions.ts`, `lib/workflows/students.ts`,
  `lib/workflows/approve.ts`, `lib/workflows/review.ts`, `lib/db/review.ts`, `lib/workflows/transport/leaving.ts`. Test:
  `tests/int/student-actions.test.ts`: (a) and (b) of DR-06, next year's paid months overpaid, the same-year return still on the same
  fees (C3), the status date;
  `lib/workflows/__tests__/transitions.test.ts`; `tests/int/approve.test.ts`: an alumnus re-registered keeps the number.
- [x] **2.2 A withdrawal dated ahead, everywhere** (DR-06). Stage 4's gap 20: the class teacher's lists and the Bus line on the staff's
  student page keep the child until the day, as the parent's pages and the bus already do. Files: `lib/db/teachers/class.ts`,
  `lib/db/students.ts`. Test: `tests/int/teachers-class.test.ts`, `tests/int/students.test.ts`: on the class until the day, off after.

### PR 3 · Opening, and who stays (`claude/s5-open`)
Migration `s5_rereg`. New screens: Academics' Re-registration (Y2); School years gains the window (Y1).

- [x] **3.1 The re-registration record** (DR-49, DR-71; Y0). Decisions 1 to 3 and 7. `re_registration`, the window's two dates,
  `application.student_id` and its check, the email kinds; the rows of blueprint §5.1 for them. Files:
  `lib/db/schema/reregistration.ts` (new), `lib/db/schema/masters.ts`, `lib/db/schema/admission.ts`, `lib/db/schema/email.ts`,
  `lib/__tests__/guards.test.ts`, `scripts/ops/wipe-test-data.ts`, `docs/blueprint.md`, `supabase/seed.sql`. Test:
  `tests/int/rereg-schema.test.ts` (new): one row per child and year, a form without the two columns refused unless it names a child;
  `tests/int/wipe-test-data.test.ts`.
- [x] **3.2 Who stays in the same grade** (A4; DR-11, DR-49; Y2). Gaps 1 and 12. Academics' Re-registration: the year, the class, Show (All
  students, or those marked), each child's next year from the next grade, the answer, Stays and Moves up; the window with the note for
  the office. A child of a grade that leaves (GRADE-9 today) is listed with "Finishes" and is not asked until marked to stay; once
  marked, the child is asked for the same grade. Files: `app/(staff)/re-registration/grades/page.tsx` (new), `lib/db/reregistration.ts`
  (new), `lib/workflows/reregistration.ts` (new), `lib/actions/reregistration.ts` (new), `lib/validators/reregistration.ts` (new),
  `lib/portals/index.ts`, `lib/authz/index.ts`. Test: `tests/int/rereg-stays.test.ts` (new): marked, then the fees follow; refused
  after approval; a repeater of GRADE-9 asked; `tests/e2e/re-registration.spec.ts` (new).
- [x] **3.3 Opening re-registration** (DR-49; Y0, Y1). Gaps 2 and 3; decisions 2 and 8. The window on School years (institution, first
  and last day, how many are asked and who finishes), and the row's "Change dates" until the last day; refused while a grade asked has
  no next grade or no fees next year; on the first day the year is ticked open to the parent form, the mails queue and each family's
  bell rings; this year's lists, classes and buses stay as they are. Files: `lib/workflows/reregistration.ts`,
  `app/(staff)/masters/(setup)/years-section.tsx`, `components/ReregWindow.tsx` (new), `lib/jobs/index.ts`,
  `lib/workflows/email.ts`, `lib/email/messages.ts`. Test: `tests/int/rereg-open.test.ts` (new): refused for KG 2 without GRADE-1's
  fees at the other institution; on the first day the tick, 40 mails a run, one per family, none twice; a child who owes asked all the same (Y0); the dates changed
  until the last day; this year's lists unchanged.

### PR 4 · The parent answers (`claude/s5-answer`)
Migration `s5_answer` (it only adds: Y4 asks Allergies and Medication apart, and a form had one medical answer). New screens: the question on the parent's Home (Y3), the re-registration page (Y4).

- [x] **4.1 The question on Home** (Y3, Y12). Gaps 4 to 6. At the top of Home from the first day to the last: each child asked, now
  and next year, Re-register and Not coming back; the window with its reason; then "Sent, waiting for the school", "Re-registered:
  Grade 3" with the letter, or "Please call the school"; the bell item; the opening's mail as drawn. Files:
  `lib/db/family/home.ts`, `app/(family)/family/(home)/page.tsx`, `lib/db/family/bell.ts`, `lib/workflows/reregistration.ts`,
  `lib/actions/reregistration.ts`, `lib/email/messages.ts`. Test: `tests/int/family-rereg.test.ts` (new): only children asked, both
  institutions on one card, an answer changed until approved, after the last day refused; `tests/e2e/family-rereg.spec.ts` (new).
- [x] **4.2 Re-registering one child** (DR-49, DR-71; Y4, Y12). Gaps 7 to 9; decisions 3 and 11. The page filled in from the record:
  Contacts, Home, Transport, Health, Emirates ID and photo, each with Change; the window "Change: Home and Transport" with the area,
  the address, Transport yes or no and the pick-up and drop point, then the pin placed on the map, which the transport coordinator
  verifies (C5): it waits with the held home and reaches next year's place at approval (gap 7), and the sentence of next year's price ("Transport becomes AED 480 a month from April 2028. This
  year's bus does not change."); the table "What a change does, and when"; next year's fees for the next grade at the
  re-registration rate with the three terms and no registration fee, "Nothing is paid now"; the sibling discount shown when given this
  year; Re-register makes or updates the form, records the sections changed and holds the home. Left by PR 3, where no answer could
  exist yet: `setStays` refuses a child who has answered, so here a mark set or taken off while the form waits moves the form to the
  grade, institution and year it now is for, with its fees (Y2 draws "Stays" beside "Re-registered"); and the yearly clearing of
  rejected forms (`lib/workflows/retention.ts`) first lets go of `re_registration.application_id`. Files:
  `app/(family)/family/(home)/re-register/[enrolmentId]/page.tsx` (new), `app/(staff)/re-registration/[enrolmentId]/page.tsx` (new),
  `components/ReRegisterForm.tsx` (new), `lib/workflows/reregistration.ts`, `lib/validators/reregistration.ts`,
  `lib/applications/to-student.ts`, `lib/workflows/transport/pin.ts`. Test: `tests/int/rereg-answer.test.ts` (new): the form's figures equal the fee engine's for the
  next grade, the home and the pin held and this year's untouched, KG 2's form at the other institution, "Changed" right;
  `tests/e2e/family-rereg.spec.ts`.

### PR 5 · The office: who has answered, and approving (`claude/s5-office`)
No migration. New screens: Admission's Re-registration (Y5); Submissions gains the year's two tabs (Y6).

- [x] **5.1 Who has answered** (DR-49; Y5). Gaps 10 and 11. For the admission officer and the institution admin: open until, the four
  counts, the tabs Not answered, Re-registered and Not coming back, the class and find, the table with the parent's phone and the
  last reminder, Remind all n, Answer for the parent (Re-register or Not coming back, and for both "Who said so, and how", required;
  Re-register then opens the page of decision 11), Export as CSV, Excel and PDF; the menu's Re-registration carries the number not
  answered. KG 2 on Raiz Global's list. Files:
  `app/(staff)/re-registration/page.tsx` (new), `lib/db/reregistration.ts`, `lib/workflows/reregistration.ts`,
  `lib/actions/reregistration.ts`, `app/api/re-registration/export/route.ts` (new), `lib/portals/index.ts`, `lib/workflows/email.ts`,
  `lib/email/messages.ts`. Test: `tests/int/rereg-office.test.ts` (new): the counts, a reminder only to those not answered, one per
  family, through the queue (decision 8), the export audited;
  `tests/e2e/re-registration.spec.ts`.
- [x] **5.2 Approving the answers** (C2; DR-06, DR-18; Y6, Y12). Submissions for a year: New families and Re-registration; Next year,
  Changed, Sibling, Fees year; Approve n chosen, and one with something to check on its own page. Approving makes next year's place
  and fees at the re-registration rate, keeps the number (also KG 2 to Grade 1), emails the letter (many at once through the queue,
  decision 8), and puts the child on next year's lists, with the held pin on next year's place; this year's place, class, bus, pin and fees
  untouched; the held home not applied. The two institutions' years are of the same dates today; were they not, a year of the other
  institution that has begun before this one ends would be asked for (gap 2) and refused at approval (`enrolment_no_overlap`; since PR 4 already
  when the parent answers, by `numberConflict`): settle it here.
  Left by PR 4, for a form with `studentId`: `joinFamily` keeps the child in their own family whatever its email says (a new email
  would otherwise part brothers and sisters) and does not write the home; approval
  writes only the sections named in `re_registration.changed`, and those as they are, emptied values too (the form copies every
  value, so today a number or an allergy the office saved after the answer would go back to the old one, and `keepWhereBlank`
  keeps an emptied one); a form whose grade is not the one the child goes to now (this year's grade corrected, or a next grade
  changed in Masters, after the answer) has something to check and is not approved among many; the flags "Photo missing" and "Sibling to verify" are answered from the record and next year's
  places, or nothing could be approved many at once; the pin of this year goes on when neither the area nor the point changed.
  Files: `lib/db/applications.ts`, `app/(staff)/submissions/page.tsx`, `lib/workflows/approve.ts`, `lib/workflows/review.ts`,
  `lib/workflows/reregistration.ts`, `lib/workflows/email.ts`, `lib/workflows/transport/pin.ts`. Test:
  `tests/int/rereg-approve.test.ts` (new): many at once, the number kept across the institutions, this year untouched, the sibling
  checked against next year, a child who owes this year approved all the same (Y0); `tests/int/approve.test.ts`; `tests/e2e/rereg-approve.spec.ts` (new).
- [x] **5.3 The discount follows the sibling** (C2; DR-18, DR-06; Y6, Y12). Withdrawing next year's place of a brother or sister takes
  the 10% off the other child's plan of that year; a re-registration approved later gives it back; before that plan's first payment
  the plan and the letter change, after it the change goes through Fee collection with a fee note written by the system, and an
  overpayment is handled like any other (§10.4 item 8). Withdrawing next year's place only records the answer as Not coming back
  (gap 4). A place given up before its year's first day also loses its one-time fees, all but the registration fee (Q43 A, gap 25):
  `untickAfter` removes those lines where it unticks every month, marks them as it marks the months (`unticked_mask`), and a return in
  the same year puts them back. Files: `lib/workflows/siblings.ts` (new), `lib/workflows/students.ts`,
  `lib/workflows/approve.ts`, `lib/workflows/reregistration.ts`. Test: `tests/int/sibling-follows.test.ts` (new): lost, gained, order of approval either way, both
  institutions, after a payment a fee note; there and in `tests/int/withdrawal.test.ts`: the one-time fees off, the registration fee kept, what was
  paid overpaid, back on a return, and none off for a place given up once its year has begun.

### PR 6 · Classes and buses for next year (`claude/s5-classes`)
No migration. Existing screens: Divisions (Y7), Transportation's Students (Y8).

- [x] **6.1 Classes for next year** (Y7). Gap 19. Divisions with the school year and grade pickers and the From column; Move a whole
  class with its counts; the cards of next year made with the class; one class per teacher per year as today; the class teacher and the
  parent see the new class from the year's first day. Allocation gets the year too (blueprint §5.1: "a year to choose on the form,
  divisions, allocation and buses"), so a child approved later for next year waits there, as Y7 says. Files:
  `app/(staff)/divisions/page.tsx`, `app/(staff)/allocate/page.tsx`, `lib/db/divisions.ts`, `lib/workflows/divisions.ts`,
  `lib/actions/divisions.ts`, `components/MoveClass.tsx` (new). Test: `tests/int/class-moves.test.ts` (new): a whole class moved, the others
  counted and left, cards made, next year's approved child under Allocation for that year; `tests/e2e/divisions.spec.ts`.
- [x] **6.2 Buses for next year** (Y8). Gap 20. Transportation's Students for a year: Not assigned and Keeps the place, the Why column,
  Place; the place carried over at approval; a new area or a child new at the institution Not assigned; every billed month of next
  year billed at next year's price, none skipped again; a child who leaves or has not answered has no place; this year's lists, the
  printed list and the map unchanged until the first day. Files: `lib/db/transport/students.ts`,
  `app/(staff)/transport/students/page.tsx`, `lib/workflows/transport/next-year.ts`, `lib/transport/next-year.ts` (new),
  `lib/workflows/approve.ts`. Test:
  `tests/int/transport-next-year.test.ts`: kept on the same route and position, a full trip Not assigned, next year's price;
  `tests/e2e/transport.spec.ts`.

### PR 7 · The year end and the leaving certificate (`claude/s5-year-end`)
Migration `s5_certificate`. New screens: Year end (Y9), the leaving certificate (Y10).

- [x] **7.1 The leaving certificate** (DR-63; Y10, Y12). Decision 6; gaps 14, 22 and 23; Q42 B. Made by itself when a child leaves: withdrawn with
  no later place, not coming back, or finishing; never for moving up, also KG 2 to Grade 1. The drawn fields; numbered per institution;
  a correction a new version with the same number; on the student's page under Letter and cards (the office prints it); on the parent's
  page of a child who has left (P10) with a download, and emailed, only while the child owes nothing (Q42 B), and otherwise mailed
  by the daily run once nothing is owed (gap 23). Files: `lib/db/schema/documents.ts`, `lib/documents/certificate.ts` (new),
  `lib/documents/pdf/certificate.tsx` (new), `lib/documents/refresh.ts`, `lib/documents/response.ts`, `lib/db/family/child.ts`,
  `lib/workflows/students.ts`, `lib/workflows/email.ts`, `lib/db/schema/email.ts` (the check that ties a mail to its document),
  `lib/email/messages.ts`, `lib/jobs/index.ts`, `scripts/ops/wipe-test-data.ts`. Test: `tests/int/certificate.test.ts` (new):
  one on withdrawal, none on giving up next year only (the year end's, 7.2), none on moving up (in `tests/int/year-end.test.ts`), the number gap-free per institution, a new version keeps it;
  while the child owes: no download on the parent's page and no mail, the staff's copy still served; the debt paid: the daily run mails it once, a second run does not.
- [x] **7.2 The night of the last day** (DR-43, DR-63, DR-71, DR-49; Y0, Y9). Decisions 5 and 12; gaps 14 to 16. Per institution, once:
  every place of the year Approved or Enrolled is completed; children not coming back, and those finishing, with no later place
  become Alumni from the last day, with the certificate; a child withdrawn during the year stays Withdrawn; a child nobody answered for
  waits, Active, and the parent's pages keep showing its old year until the institution admin decides (Y9); in the same run, the held
  homes of the year that starts reach their families (gap 7). Files: `lib/workflows/year-end.ts` (new), `lib/jobs/index.ts`,
  `lib/workflows/transitions.ts`, `lib/db/family/children.ts`, `lib/__tests__/guards.test.ts`. Test: `tests/int/year-end.test.ts` (new): the four rows of Y9, twice run equals once, the other
  institution untouched, a child withdrawn in the year still Withdrawn, a child whose next year's place was withdrawn counted as Not coming back, the parent of a waiting child still seeing the old year,
  a held home older than the family's last change not applied, of two brothers' homes the one approved last, also at the two institutions with different first days, no second certificate for a
  child withdrawn during the year,
  staff leave from zero and the new year current on the first day.
- [x] **7.3 The Year end page** (Y9). Gaps 13 and 15. Still open (not answered, approved with no class yet, a division without a class
  teacher), each with Open; the year and "Ends <day>"; the night's table with today's counts; "Also on 1 April, by itself"; for a
  waiting child "What happens now?": Re-register for the parent, or Not coming back with its reason (Alumni from the last day, with the
  certificate). Reached from Students (gap 13). Left by PR 4: `placeNow` reads the place of the year the pages open on, so once the
  new year has begun `reRegister`, `notComing` and `answerPage` do not find a waiting child's old one (the `it.todo` of `rereg-answer.test.ts`).
  Left by PR 6: a place approved once the year before is completed keeps no bus place by itself (`keepPlace` holds a year that is Approved or
  Enrolled, and a completed year's place no longer counts), and Transportation's Why then says "Had no bus this year". Files: `app/(staff)/students/year-end/page.tsx` (new), `app/(staff)/students/page.tsx`,
  `lib/db/year-end.ts` (new), `lib/workflows/year-end.ts`, `lib/actions/reregistration.ts`. Test: `tests/int/year-end.test.ts`; `tests/e2e/re-registration.spec.ts`.
- [x] **7.4 Coming back later** (DR-63; Y10). On the student's page of a child who has left in an earlier year, "Re-register" opens
  the re-registration page for a year open to the form, the grade chosen by the office; approval keeps the number and history and
  makes the child Active. A same-year return stays the status change of screen 12 (C3, stage 1). Files: `app/(staff)/students/page.tsx`,
  `lib/workflows/reregistration.ts`. Test: `tests/int/year-end.test.ts`: an alumnus back after
  a year with the same number; `tests/e2e/re-registration.spec.ts`.

### PR 8 · Fees over two years (`claude/s5-old-debts`)
No migration. Existing screens: Fee accounts and the fee dashboard (Y11); the parent's Fees (Y11).

- [x] **8.1 Old debts in sight of the office** (DR-10; Y11). Gap 21. Fee accounts opens on the new year from its first day with the
  line of what is left of earlier years and "Open that year"; the dashboard's Pending now and the office's fee reminder count earlier
  years at that institution only. Files: `lib/db/collection.ts`, `app/(staff)/fee-collection/page.tsx`, `lib/db/dashboard.ts`,
  `lib/workflows/email.ts`. Test: `tests/int/collection.test.ts`: the line and its sum, only that institution's; `tests/int/dashboard.test.ts`;
  `tests/int/email.test.ts`.
- [x] **8.2 The parent's fees over two years** (DR-10; Y11). The parent's Fees with last year's row ("from last year") under its
  institution; Pay now pays the oldest owed to that institution first, last year's too; the 28th's reminder counts the old year;
  money paid too much in the old year is refunded, never carried into the new year; a receipt names its school year and takes the
  number of the year the money is received (stage 1). Most is built by stage 4; this task proves it across a year's turn and closes
  what is short. Files: `lib/db/family/fees.ts`, `app/(family)/family/(home)/fees/page.tsx`, `lib/workflows/collection/money.ts`,
  `lib/db/family/reminders.ts`. Test: `tests/int/family-fees.test.ts`: a carry across years refused;
  `tests/int/year-end.test.ts`: across 31 March, with the real night, both institutions apart; `tests/int/online-pay.test.ts`: last
  year's debt paid first, its receipt.

## Stage 5 is finished when
Every task is ticked, each of the two lines has its test green and its screens compared with the drawing, the audit of the finished
stage is written down, and the live site shows the new pages (nothing opened, copied or answered there).

## What stays out
- **Stage 6, the documents** (DR-61 and the remaining Lows), as §11 orders.
- **Not in Raiz** (Y0): marks; promotion decided by anything but re-registration and the stays mark.
- **Later** (`docs/deferred-items.md`): a reminder sent by itself (Y5: "Raiz sends no reminder by itself").
- **From the client**: the sample of the leaving certificate (above).

## The date, honestly
Handover is 3 January 2027: 11 days from 23 December. Stage 4's eight pull requests took about nine hours of building, and stage 3's
about a day and a half with the usage limit. This stage has 21 tasks and three migrations, and touches the approval path every portal
reads, so I expect about a day and a half: **live by 25 December**. Then the client's test and the real data have a week.

| At risk | Why | What helps |
|---|---|---|
| PR 2 | Every portal reads a child's status | One function sets it; the existing tests of every portal run unchanged |
| PR 5 | Approval is the busiest path of Admission | The existing path for an existing child is reused, not a second one |
| PR 7 | Runs by itself, once a year, with nobody watching | Safe to run twice; tested across a year's last day at both institutions |
| The re-registration mails | A thousand mails through the school's mailbox, besides the invitations | One queue of 40 a run for all of them, stopping at the first refusal (decision 8, Q41) |

## The count
Made by script on 23 December 2026, from the list's table ("stage 5" in its last column), the audit's §11, the drawing's own list of
screens and the checkboxes above. **No misses.** The script was tried first on twelve copies with one mistake planted in each (an item of a
later stage, a line, an item and a screen left without a task, a task naming nothing, a file that is not there, a task without a test, a
file wrongly marked new, a wrong number of tasks, a file marked new twice, a line of another stage, a task without files) and found all
twelve.

**The closed check, line by line**, by two readers who did not write the plan. One read the lines, the items and the drawing, screen by
screen and field by field, with screen 10's Next grade box; the other the requirements, the blueprint, the four other drawings the plan
touches (Admission, Parents, Transportation, Fee collection, Teachers) and the code. First reading: **2 of 2 lines, 9 of 10 items and 6 of
13 screens said it**; DR-31, Y0, Y1, Y2, Y4, Y5, Y9 and Y12 were short, with 24 points in all (13 and 11). The heaviest: Year end stood
under Re-registration, where the drawing has it under Students; a child of a grade that leaves could never be marked to stay; the
re-registration mails and the letters of "Approve n chosen" would have gone beside the invitations' 40, above the mailbox's limit; a home
held for next year had no rule against the family's one address; withdrawing a later year left its months ticked and its requests open.
All were corrected and the count run again (no misses). A third reader read the corrections: 18 of 19 closed, and four new points and one
case (where the parent's pin waits, gap 7 against itself, a program's link that no longer exists, gap 3 against question 2, a child whose
next year's place alone is withdrawn). A fourth reader read those: all nine closed, and two small tensions (gap 4 against gap 14 on the
certificate's day; which held home wins when the two institutions' years start on different days). Both are corrected and the count run
again; these last two corrections have not been read by another reader.

<!-- count:start -->
- **Lines:** 2 (A4, C2). **Items:** 10. **Screens:** 13 (Y0 to Y12).
- **Tasks:** 21 in 8 pull requests.

| Line | Tasks |
|---|---|
| A4 | 1.1, 3.2 |
| C2 | 5.2, 5.3 |

| Item | Tasks |
|---|---|
| DR-06 | 2.1, 2.2, 5.2, 5.3 |
| DR-18 | 5.2, 5.3 |
| DR-09 | 1.2 |
| DR-10 | 8.1, 8.2 |
| DR-11 | 1.1, 3.2 |
| DR-43 | 7.2 |
| DR-49 | 3.1, 3.2, 3.3, 4.2, 5.1, 7.2 |
| DR-31 | 1.3 |
| DR-63 | 2.1, 7.1, 7.2, 7.4 |
| DR-71 | 2.1, 3.1, 4.2, 7.2 |

| Screen | Tasks |
|---|---|
| Y0 | 3.1, 3.3, 7.2 |
| Y1 | 1.2, 3.3 |
| Y2 | 1.1, 3.2 |
| Y3 | 4.1 |
| Y4 | 4.2 |
| Y5 | 5.1 |
| Y6 | 2.1, 5.2, 5.3 |
| Y7 | 6.1 |
| Y8 | 6.2 |
| Y9 | 7.2, 7.3 |
| Y10 | 2.1, 7.1, 7.4 |
| Y11 | 8.1, 8.2 |
| Y12 | 4.1, 4.2, 5.2, 5.3, 7.1 |
<!-- count:end -->

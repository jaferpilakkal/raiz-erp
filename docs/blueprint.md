# System blueprint — all nine portals

How the whole ERP fits together: the portals, the data they share and who owns it, the building blocks every
portal reuses, how portals affect each other, the order to build them, and the decisions to settle before they get
expensive. **Read it before starting any phase; every phase's first step updates it.** It is deliberately not a
design of each portal: each still gets its own wireframe, agreed with the client, when its turn comes.

> **18 Dec 2026:** the owner's answers to the data relations audit (`docs/audits/data-relations-2026-12.md` §10.1) and
> ADR-048 (the two institutions are separate in everything) override this file where they differ.

Status: written 24 Nov 2026 (asked for by the owner); **checked against all the portals' drawings and the database on
14 Dec 2026**, which rewrote §3, §5 and §6. Details live elsewhere: tables in `docs/data-model.md`, code structure in `docs/architecture.md`, reasons in
`docs/decisions.md`, milestones in `docs/roadmap.md`.

## 1. Names
- A **portal** is an area of the app for one group of users (Admission, Fee collection, HR…). Portals are called by
  name. The client's numbers (interface 1–9 in `docs/initial client doc.pdf`) appear only in traceability tables,
  because the build order does not follow them.
- A **phase** is a delivery stage that brings one portal live: **Phase 1 — Admission**, **Phase 2 — Fee
  collection**, and later phases numbered as they are agreed (§7).
- Wireframe screens are numbered per portal: Admission 0–13, Fee collection F0–F9; each later portal takes its own
  letter.

## 2. The portals
| Portal (client no.) | Who uses it | What it does (client's list) | State |
|---|---|---|---|
| Admission (1) | Super admin, admission officer, academic coordinator; parents fill the form with no login | Admission form, review, fees (the coordinator is sent none, design of 31 Dec 2026 §9), letter, divisions, class teacher, ID and OT cards, student status | Phase 1: built; goes live with Fee collection (Release 1) |
| Fee collection (2) | Accountant (new role), admission officer at admission, super admin | Collect fee, receipt (tax invoice), refunds, refund letter | Phase 2: built; goes live with Admission (Release 1) |
| Accounts (8) | Accountant, super admin | Full books per institution (ADR-042): what comes in and goes out, what is owed both ways and on its way, day and month close, balance sheet and other reports, the VAT summary | Built (M17) |
| HR (9) | HR / office, super admin | Employees, salary sheet, leave approval, appraisals and warnings, offer letters, employee documents | Built (M18) |
| Teacher (3) | Academic coordinator, teachers (their own login) | Class students, absences, remarks (mentoring), report cards and timetable as files, leave requests. No marks, no lesson updates (14 Dec 2026) | Built (stage 2, M19) |
| Transport coordination (4) | Transport coordinator | Students who need transport, bus assignment | Built (stage 3, M20) |
| Bus / van (5) | Driver or bus attendant | Pick-up and drop order, list per bus, call and WhatsApp, live location that parents can see. No login and no bus attendance (14 Dec 2026) | Built with Transportation (stage 3) |
| Store (7) | Storekeeper | Uniform measurements and distribution, books and notebooks distribution, stock register | Needed; the client settles its details later (14 Dec 2026) |
| Parents (6) | Parents (their own login) | Payment history, fees due, online payment, leave and transport requests, bus live location, remarks, report cards, circulars. No lesson updates, marks or complaint box (14 Dec 2026) | Built (stage 4, 23 Dec 2026) |
| Re-registration and year end (part of 1) | Parents, admission officer, academic coordinator, institution admin | Each parent says whether the child comes back; next year's places, classes and buses; the move at each institution's year end (31 March today, Q10); the leaving certificate | Built (stage 5, M22) |

## 3. Shared data and its owner
**The rule: every kind of data has exactly one owning portal, which writes it. Other portals read it, or ask the
owner's workflow to change it.** This is what keeps interconnected portals from contradicting each other.

| Data | Owner (writes) | Read by | Today |
|---|---|---|---|
| Institutions, programs, grades, academic years, fee structure, transport areas and prices | Masters (super admin) | Every portal | Built, with each institution's own academic years and its current year worked out from them (stage 1, PR 2); its own programs, grades and areas (stage 1, PR 4) and each grade's next grade (stage 5, PR 1) (ADR-048; the owner, 18 Dec 2026, Q9, Q10) |
| Staff: every person employed, one person with one employer at a time, the history kept through moves and re-hires, found by Emirates ID or name before anybody is added (ADR-049) (drivers and bus supervisors are outside staff; a school employee among them is on the staff list with no role, Q3) | HR, each institution's for its own employments (ADR-049) | Every portal (class teacher, owed and advances, salaries) | Built: the person (`staff_member`, with the optional login) and their employments (`staff_employment`), ADR-051 |
| Logins and roles | The login is the person's; roles are given at each institution, by its admin or by the coordinator through the teachers list; HR invites a person with no role to a login that opens only My page (ADR-049) | Every portal | Built (`user_profile`, `staff_access`) |
| Staff leave, holiday list | HR: a leave belongs to the person's current employment, entered by HR, or for a teacher by the coordinator or institution admin where they teach, and verified by the employing HR (ADR-049); one holiday list per institution (Q19) | Teachers (who is away: the coordinator where the person teaches sees it), Parents and class teachers (school days) | Built (M18; entered where they teach, stage 2) |
| Salaries, advances, appraisals, warnings | HR | Accounts (posts them), My page | Built (M18) |
| Admission form | Admission | — | Built (`application`) |
| Student: the person, one admission number for life; health | Admission officer and admins | Every portal | Built; health is four fields, changed by the officer and the admins (stage 2 PR 5) |
| Family: one login per email (the student's email, Q12), one set of phone numbers and one address | Admission officer and admins, either institution, by the rule under §5 | Fee collection, Transportation, Teachers, Parents | Built (stage 4 PRs 1 to 3): `family` above the children, with the login email, the parents and the home; its login; its record and what it asks to change, in Admission's Families |
| Enrolment: year, grade, division, status | Admission | Every portal | Built |
| Divisions and class teachers, per school year | Admission (coordinator) | Teachers, Parents | Built |
| Re-registration answers | The parent, or the office for them | Admission, Transportation | Built (stage 5): `re_registration` |
| Fee plan: lines, discounts, month ticks | Admission until approval, then Fee collection; the months a child rides as Transportation decides (ADR-056) | Parents; Accounts reads from it the "Fees due by term" on its dashboard (Total, Collected, Due) and keeps no copy | Built |
| Transport of a year: area, pick-up point, months, route | Transportation; the fee plan's transport lines follow. For a child without the bus the area is the office's, on the student's page | Fee collection, Parents, OT card | Built (stage 3, PRs 2 to 4): area, point and last day on the year, months on the fee plan's transport lines, the place in `bus_place` (ADR-056), a parent's request in `transport_request` (PR 6; sent from the Parents portal, stage 4); the pick-up pin on the year, verified by the coordinator (PR 7; placed from the Parents portal); what waits on Transportation's dashboard and bell, and the Bus line on the student's pages (PR 8) |
| Buses (one record for both institutions, Q4, ADR-048), routes, positions | Transportation | Parents | Buses and routes built (stage 3, PR 1), children's places on them (PR 3); positions with its PR 8 |
| Payments, receipts, credit notes, refunds | Fee collection, also for online payments | Accounts, Parents | Built; online payments: stage 4 PR 6 (ADR-060) |
| Absences, remarks, report cards, timetable | Class teacher (absences: the coordinator when the teacher is away) | The student's page, Parents |Built (stage 2); for parents: stage 4 PRs 4 and 7 |
| Circulars | Whoever posts them | Parents, teachers |Built (stage 2); for parents: stage 4 PR 7 |
| The books | Accounts | — | Built, in `main` since 14 Dec 2026 (ADR-042) |
| Documents (letters, cards, receipts, certificates), each with versions | The portal whose step creates it | Every portal | Built pipeline |
| Stock, uniform and book distribution | Store | — | Later |
| Change log, unlock events, export log | Shared | Super admin | Built |

## 4. Building blocks every portal reuses
Built once, never rebuilt per portal. A new portal adds its own pieces (a role, actions, a document template) to
these, as Phase 1 did.

| Block | Where | State |
|---|---|---|
| Sign-in, roles, permissions, institution scope | `lib/auth`, `lib/authz` | Built; each portal adds its roles and actions |
| Server-only data access, one transaction with the actor set | `lib/db`, `withActor` | Built |
| Change log on every table, who unlocked | audit trigger, `unlock_event` | Built |
| Lock switch for saved records | `LockSection` | Built |
| Documents: snapshot, versions, PDF | `lib/documents`, `pdf/` | Built (letter, cards, receipts, refund letters, credit notes, the leaving certificate; slips and appraisals use its PDF) |
| Numbering in each institution's own format | `lib/applications/admission-no.ts` (ADR-019) | Built (admission numbers, receipts, credit notes) |
| Email to parents and staff | `lib/email`, `lib/workflows/email.ts` | Built (ADR-029, ADR-041); each portal adds its kinds; WhatsApp later |
| CSV exports, logged | `export_log` | Built |
| Design system, app shell, sidebar | `docs/design-system.md` (start at its "New portal checklist"), `components/ui/`, `StaffNav` | Built in the brand's look (ADR-044); each portal adds a sidebar group and follows the checklist from its wireframe on |
| Fee calculation (pure, golden tests) | `lib/fees` | Built; Phase 2 adds the collection maths beside it |
| Backups, restore, CI gates, smoke test | `.github/workflows`, `docs/runbooks` | Built |
| Logins beyond the office | `lib/auth/family`, `app/(family)/family` | Built: a family by email and password (ADR-059), a teacher by the staff login; drivers have none |

## 5. How the portals affect each other
A change in one portal often has to reach another. Each such flow is written here first, then built as a call into
the owning portal's workflow, in one transaction where both parts must happen together, with every step in the
change log.

**Students and families**

| When this happens | In | It must also | In |
|---|---|---|---|
| A form is approved | Admission | freeze the fee plan, issue and email the letter (built); join or make the family and invite it; put a child with transport on the list | Fee collection, Parents, Transportation |
| A student is placed in a division | Admission | issue the cards (built); show the child to the class teacher and the class to the parent, next year's class from that year's first day (Y7) | Teachers, Parents |
| A phone number or address changes | Families, or the student's page | change it for every child of the family; new ID and OT cards, because the QR code holds the number, only for the changing institution's open years (the owner, 18 Dec 2026, Q17); the other institution's follow when its office next saves the child; ask the transport coordinator for the new area | Admission, Transportation |
| The login email changes | Families | invite the new one; the old one can no longer sign in, and later emails go to the new one | Parents |
| Health changes | The student's page | show at once to the class teacher and the parent | Teachers, Parents |
| A student leaves (Withdrawn) | Admission | untick later months, refund what is overpaid (built); free the seat and the place in the order; close waiting requests; make and email the certificate; close the child in the login once nothing is owed | Fee collection, Transportation, Teachers, Parents |

**Which office may act on a family** (DR-42; the owner, 18 Dec 2026, Q18; built in stage 4 PR 1, `officeHolds`). The family is shared, so the
institution of the opened year is not enough. An office **holds a child** while the child has a year there that has not ended (Approved or
Enrolled), or an ended one with a balance either way. Once no institution has a year of theirs that has not ended, the one where they last
were holds them, so a leaver's record can still be corrected. An office **holds the family** while it holds a child of it in the first two
ways, or, when no child of the family has such a year anywhere, where one of them last was.
- The child's own details (name, health, photo, documents, previous school) need the child; the parents, the home and the email need the family.
- On the student's page the home and the email stand among the child's own details, so they are changed from the page of a child the office holds;
  an office that holds the family always has one. Father and Mother can be changed from the page of any child of the family.
- Nobody changes the other institution's facts of a year: area, transport, pick-up point.

**Money**

| When this happens | In | It must also | In |
|---|---|---|---|
| A payment is collected | Fee collection | issue the receipt (built); post it in the books by mode; show on the parent's Fees | Accounts, Parents |
| A parent pays online | Parents | become one online payment per institution (the owner, 18 Dec 2026, Q14), with one payment and one receipt per enrolment under it, oldest debt first; wait under Nomod waiting until settled. If it cannot be placed, wait under Payments to match, outside the books | Fee collection, Accounts |
| Fees change after payments | Fee collection | show pending or overpaid | Parents |
| Transport starts, stops, skips a month, or the area changes | Transportation | change the fee plan's months and amount, with the reason; a new OT card for a new area; before the first payment a new letter; once the child has re-registered, next year's place follows by itself (the owner, 18 Dec 2026, Q6) | Fee collection, Admission, Parents |
| An area's price changes | Masters | nothing for children already approved (their plan keeps its price); count for new placings and next year | Transportation |
| A salary month is finalized | HR | post the expense, take back advances, ask the accountant to pay it | Accounts |
| The accountant marks it Paid | Accounts | take the money from the bank, show and mail the slips, tell HR | HR, My page |
| A day is counted with a cash difference | Accounts | wait for the super admin, who alone closes it | the bell |
| An advance is added | HR | ask the accountant to pay it out; Finalize is refused until then | Accounts |
| A month is closed | Accounts | be refused while that month's salaries are not finalized; after it, a salary change is an arrear | HR |

**Staff**

| When this happens | In | It must also | In |
|---|---|---|---|
| A person is added to staff | HR | be choosable in Accounts (owed, advances); nothing else until a role is given, or HR invites a login that opens only My page (ADR-049) | Accounts |
| A role is given or taken | HR, by that institution's admin, or Teachers for the teacher role, by the coordinator through the teachers list (ADR-049) | open or close that portal; the teacher role puts them on the teachers list, and taking it away ends their class there | Every portal |
| A teacher is away | Teachers or HR | wait in the employing HR to be verified, then change the salary; give the class's absences and requests to the coordinator for that day; a long leave: an acting class teacher | HR, Accounts, Teachers, Parents |
| A holiday is added | HR | not count for staff leave, student absences or parents' requests; a finalized month changes only by an arrear | HR, Teachers, Parents |
| A person leaves | HR | end the employment, the login, the roles, the teachers list and the class; a move to the other institution ends one employment and starts another, and the login stays (ADR-049); last salary on its own; what is still owed stays in Accounts | Teachers, Accounts |

**The year end**

| When this happens | In | It must also | In |
|---|---|---|---|
| Next year's fees are set and re-registration opens | Masters, Admission | email the parents; open the admission form for next year, while every list stays on this year | Parents, Fee collection |
| An answer is approved | Admission | make next year's place, fee plan and letter; recheck the sibling discount; put the child on next year's list for a class and a bus. This year's place, seat and fees do not move | Fee collection, Transportation |
| The new year's first day, each institution on its own year's dates (1 April today; the owner, 18 Dec 2026, Q10) | By itself | complete the old year, the night after its last day, and make Alumni, with the leaving certificate, of whoever does not come back or has finished; open the new one on every page; start the new classes and bus places; keep the old year's debts in sight of the office, the reminder and the parent | Every portal |
| Uniform or books are handed out | Store | check the fee line is paid (if the client wants that) | Fee collection |

### 5.1 What the database must change for these links
Found by reading the tables on 14 Dec 2026. Each belongs to the portal that first needs it, as a migration of its own; the
milestone plan of that portal starts from this table.

| Today | Why it does not hold | Change | With |
|---|---|---|---|
| In the books a staff member who owes is a **login** (`book_party.user_id`) | HR's staff can have no login, so no advance could be booked for them | point it to the staff record; join the ones that exist | HR (done, M18) |
| `staff_member` is a list of names; logins are separate | One person, two records | a person with one employer at a time, the optional login on the person (ADR-049); every login has a person | HR (one record done, M18; the split done, ADR-051) |
| Five roles | HR, transport coordinator and teacher are missing | three more roles; parents are not a role but a family's login | HR (done, M18: HR and Teacher), Transportation (done, stage 3 PR 1); no role with Parents: the family's login (done, stage 4 PR 2) |
| `document`, `email_send` and `unlock_event` accept fixed kinds, and a document belongs to an enrolment | A salary slip or appraisal belongs to a staff member; certificates, reminders and invitations are new | staff documents in a table of their own; new kinds for the rest, with a number series for the certificate | HR (done, M18: its own files, slips and appraisals, and two kinds of email), Parents (done, stage 4), Year end (done, stage 5 PR 7: `leaving_certificate`, `certificate_counter`) |
| A class names its teacher but not since when | The teacher's profile shows "class teacher since" (T3) | a date on the division, set with the teacher (DR-71) | Teachers (done, stage 2 PR 1) |
| Nothing stops one teacher having two classes | The notes allow one class a school year | a unique rule per teacher, institution and year, acting places left out (the owner, 18 Dec 2026, Q13) | Teachers (done, stage 2 PR 1) |
| The **area sits on the student for life**; only the pick-up point and "wants transport" are on the year's place | Approving next year's answer in February would change this year's OT card and bus area | the area moves to the enrolment, beside the pick-up point | Transportation (done, stage 3 PR 2) |
| The area can be changed on the student's page, on F2 and in corrections | Two portals would write the same thing | only Transportation, for a child with transport | Transportation (done, stage 3 PR 4) |
| Each child has their own copy of the parents | A new number would be changed for one child and stay old for the others | a family record above the children | Parents (done, stage 4 PR 1) |
| A payment is for one enrolment and names the staff member who took it | An online payment covers several children and nobody takes it | one record per online payment, one per institution (Q14), unique by Nomod's number, with one payment per enrolment under it | Parents (done, stage 4 PR 6) |
| One current year, switched by hand | Next year must open while this one runs, and last year's debts must stay visible | each institution's own academic years, with their dates and its current year (ADR-048; done, stage 1 PR 2, with the year to choose on the parent form); a year to choose on the form, divisions, allocation and buses (done, stage 5 PRs 5 and 6); old debts shown beside the new year (done, stage 5 PR 8: `owingBefore`) | Year end (done) |
| Withdrawing any enrolment withdraws the student | Giving up next year's place would end this year | look at the child's other years first | Year end (done, stage 5 PR 2) |
| Alumni cannot be entered again | A child may come back | allow it, with the same number | Year end (done, stage 5 PR 2) |
| Fees can be copied between institutions, not between years | Next year starts from this year's fees | a copy to the next year | Year end (done, stage 5 PR 1: `copyYearFees`, with each grade's next grade in `next_grade`) |
| A sibling only has to be active today | A sibling who leaves in March would still give next year's discount | the sibling must have a place in that year, and the discount follows it | Year end (done, stage 5 PR 2; the discount that follows by itself, PR 5) |
| An admission form is filled in whole, and nothing says what a child does next year before there is a place | The parent only answers, and changes what is different; the coordinator marks who repeats | a record for a child and the year re-registered for (`re_registration`), the window on the asking institution's next year, the child on the form (`application.student_id`) | Year end (the record, the mark and the opening done, stage 5 PR 3; the answer done, PR 4; the office's list, the reminder and the approval done, PR 5; the held home reaches the family, PR 7) |
| No job runs by the clock | Reminder on the 28th, expiry emails, invitations in batches, 30-day positions, each institution's year end | one scheduled runner for all, safe to run twice | HR (done, M18: `lib/jobs`, a new portal adds its job there); each institution's year end (done, stage 5 PR 7: `closeYears`) |

## 6. Decisions to settle before they get expensive

**Settled for the five portals after Release 1** (the owner, 9–11 Dec 2026, `docs/remaining-portals.md`):
- D1, D2, D4, D5, D7 and D9;
- D3, by ADR-040;
- D8: remarks and appreciations are in; appraisals and warnings are in for staff (14 Dec 2026), later for students;
- D6, by yearly re-registration (14 Dec 2026).

The text below is kept as written.
Each needs a decision record (ADR) before the portal that needs it is built; the "when" says by which point.

- **D1 — One family record.** Parents are stored once per child today, so two siblings carry two copies of the same
  father. The Parents portal needs one login that sees every child, and fee collection gains one email per parent and
  a family view. Proposal: a family record linking each parent to all their children; existing rows merged by phone
  number and email, checked by the office. When: designed before Phase 2's email slice; built before the Parents
  portal. Not needed for go-live.
- **D2 — One staff record per person.** Logins (`user_profile`) and class teachers (`staff_member`) are separate
  lists today; HR, Teacher and Bus would add more. Proposal: one employee record, owned by HR, with an optional login.
  When: before HR or Teacher, whichever comes first. Phase 2's accountant is a login like today's staff.
- **D3 — Roles per person.** One role per person (Phase 1) works for Phase 2. A teacher who is also a coordinator, or
  one person doing HR and accounts, needs several. The permission table already maps roles to actions, so allowing
  several roles is a contained change. When: decided with the Teacher or HR portal.
- **D4 — Who owns transport use.** Today the fee plan holds it (area plus month ticks). When Transport coordination
  arrives it owns "this student rides from month X", and the fee months follow it automatically. Until then the
  accountant ticks by hand. **Settled 22 Dec 2026** (ADR-056): the plan's transport lines stay the one list of months,
  Transportation decides them, one function of Fee collection writes them.
- **D5 — What the Accounts portal holds.** Decided 12–13 Dec 2026 (ADR-042): full books in the ERP, per institution
  (`docs/remaining-portals.md` §2). The VAT return, e-invoicing and a fixed-asset register stay outside.
- **D6 — The year-end move up.** Promotion (deferred, from AY 2028–29) touches enrolment, fee plan, unpaid balances,
  divisions and transport. **Settled 14 Dec 2026:** by yearly re-registration; the plan is `docs/remaining-portals.md`
  §10.4.
- **D7 — Logins beyond the office.** Parents (phone number and a one-time code), teachers and drivers on their phones.
  The first users outside the office change the security picture (ADR-002 revisited). Sending codes by SMS or
  WhatsApp costs money per message. When: before Parents; earlier if Teacher comes first.
- **D8 — Student appraisals, warnings and complaints.** Parents see them; the client's list does not say who writes
  them (teachers, the office) or who answers complaints. **Settled 14 Dec 2026:** the class teacher writes remarks and
  appreciations; there is no complaint box.
- **D9 — One or both institutions.** Phase 1 scopes everything by institution. HR and Accounts may need both
  together (shared staff, one company's books). When: before HR and Accounts.

## 7. Build order
What depends on what:
```
Admission ──> Fee collection ──> Accounts (income, VAT register)
     │              └──────────────────────────────┐
     ├──> HR (employees) ──> Teacher ──────────────┤
     │         └──> Bus / van <── Transport coord. ┤
     └──> Store (reads fees paid)                  └──> Parents (reads almost everything)
```
**Order. All of it is one handover, by 3 January 2027** (the owner, 13 Dec 2026, ADR-045); no portal waits for Release 1
or for next year:
1. **Release 1 = Phase 1 — Admission and Phase 2 — Fee collection, one go-live** (the owner, 24 Nov 2026: what Raiz
   needs first). Built. One acceptance test covers both; the test data is wiped; and the 2027–28 applications and
   payments taken outside the system are carried over.
2. Each portal below is built once its drawing is approved, and merged into `main` when it is finished. Two can be built
   at the same time when neither changes the other's tables; the next one is drawn meanwhile.
3. **Accounts.** Receipts carry VAT from Phase 2, so a monthly VAT register is needed soon after.
4. **HR.** Brings the one staff record (D2) that Teacher and Bus need.
5. **Teacher.**
6. **Transport coordination and Bus / van,** together. Live location needs a phone app or GPS devices in the
   vehicles: the costliest item on the client's list.
7. **Store:** needed, and it stands alone; the client settles its details later (the owner, 14 Dec 2026).
8. **Parents,** because it shows what the others produce. It can open in steps (fees first).
9. **Re-registration and year end,** last: it needs the family's login, the transport of a year and the class of a year. Its
   first use is January 2028.

## 8. Rules that keep the portals connected
1. **Each phase starts here.** Before its wireframe, update this file: what the new portal reads and writes, which
   flows in §5 it adds, which decisions in §6 it needs. Any change to shared data gets an ADR and a
   `docs/data-model.md` change before code.
2. **A portal writes only its own data.** Another portal's data changes only through that portal's workflow function,
   so every link is visible in the code. A guard test enforces it from Phase 2's first milestone.
3. **Same structure for every portal.** Its own wireframe agreed with the client, its part in
   `docs/requirements.md`, its milestones in `docs/roadmap.md`, a route group `app/(staff)/<portal>`, workflows in
   `lib/workflows/<portal>`, its own sidebar group.
4. **The same rules and guardrails everywhere.** Everything in `CLAUDE.md`, `docs/standards.md` and
   `docs/workflow.md` applies to every portal unchanged: permission checks, the change log, row-level security, the
   lock switch and no "edit" wording, whole dirhams (the VAT split in fils, ADR-025), documents from steps, made-up example data, tests first for money
   and permissions, CI, Codex and the owner's approval before merge.
5. **Deferred stays deferred,** per portal, in `docs/deferred-items.md`.
6. **Unfinished work never reaches real families.** Until Release 1 goes live, production holds test data only and
   is where the owner tries each milestone. After it, a portal built while production is live gets a staging project
   and a switch that keeps it off on production until its own go-live (ADR-030 and ADR-031, taken up again then).

## 9. Questions for the client (high level, all portals)

Answered from 9 to 14 Dec 2026, except the Store. What is still open with the client is `docs/remaining-portals.md` §8. Kept
as asked:

1. In which order do you need the remaining portals (§7)?
2. Who keeps Raiz's books and files VAT today, and with which software? What must the Accounts portal show (D5)?
3. HR: how many staff in each institution? Are salaries paid through the Wage Protection System (a bank salary
   file)? Do staff work for both institutions (D9)?
4. Teachers: will they sign in on their phones? Who writes student appraisals and warnings (D8)?
5. Transport: are buses owned or contracted, and how many routes? For live location, are you ready for a phone app or
   GPS devices in the vehicles (a running cost)?
6. Parents: sign-in by phone number with a code by SMS or WhatsApp (a cost per message)? Who answers complaints?
7. Store: should uniform and books be handed out only once their fee is paid?

## 10. Traceability
Client list (`docs/initial client doc.pdf`) → this file (§2) → each portal's wireframe → `docs/requirements.md` →
`docs/data-model.md` and ADRs → `docs/roadmap.md` milestones → `docs/plans/M<n>.md` → tests → PR →
`docs/journal.md` → `docs/status.md`. Each document names the one before it, so any piece of work can be followed
both ways.

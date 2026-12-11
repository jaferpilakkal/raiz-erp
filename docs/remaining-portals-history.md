# Remaining portals — how the requirements were settled (9–11 Dec 2026)

History only, do not update. The owner's rough notes of 9 Dec, the review of 10 Dec and every round of answers, in order. The final, organized requirements are `docs/remaining-portals.md`; where the two differ, that file wins.

---

## Remaining portals — the owner's notes of 9 Dec 2026

The owner's rough notes for the portals after Release 1, written out in full. Nothing here is added: every line comes
from the rough notes. Where the notes leave a point open or say two different things, it is listed under
**To settle** in that portal's section and again in §6. The review the owner asked for (contradictions, gaps,
questions) follows at the end: **Review of 10 Dec 2026**.

Where these portals sit in the whole system (shared data, owners, build order, decisions D1–D9): `docs/blueprint.md`.
Wording follows the house rule: saved details are changed behind the 🔒 switch, never "edited".

Portals covered: **Transportation**, **HR (staff)**, **Accountant**, **Teachers**, **Parents**.

---

### 1. Transportation portal

**Who:** transport coordinator and super admin.
**Why it is sensitive:** every change here can change a student's total fees, so it must be planned with care.

#### 1.1 Students who need transport
- A list of every student marked "transport required".
- Filters: grade, division, area, assigned bus (including **not assigned**).

#### 1.2 Buses
Create a bus, with its **capacity** and:

| Detail | Notes |
|---|---|
| Bus number | e.g. "Bus 1" |
| Plate number | |
| Driver | Name and contact details. Uploads: licence, Emirates ID, Mulkiyah, two vehicle photos |
| Routes | Typed in by hand for now |
| Bus supervisor | Name, contact, photo (photo optional) |

Bus actions: change any detail, remove the bus, change its routes, remove routes.

#### 1.3 Students on transport
- Assign a bus to a student who has none.
- Move a student to another bus.
- Change a student's area, including the villa pickup and drop location.
- Remove a student from a bus.
- Take a student off "transport required" (they opt out).

#### 1.4 Adding a student mid-year
Students or parents may ask for transport at any time, so a student not on the list can be added:
1. **Add student** → search by name or admission number → the student appears.
2. Enter area and pickup / drop point.
3. A month picker appears: months already past are unticked, the remaining months are ticked.
4. On confirming, the total transport fee is shown, and the student's fees in the fee accounts change by that amount.
5. The rest (bus assignment and so on) follows as for any other student.

#### 1.5 When the fees must change
| What happens | Fee effect |
|---|---|
| Student added mid-year | Fee for the ticked months only |
| Student taken off "transport required" | Fee changes to match |
| Student's area changed | Fee changes to match |
| Parent opts out of a single month | That month is unticked on the student's months; fee changes to match |

**To settle (from the notes):** the owner asks for every gap in bus management and transport fees to be found,
"because this is a serious operation affecting students' total fees".

---

### 2. HR portal (staff)

**Who:** HR and super admin.

#### 2.1 Staff list and profile
- Staff list with filters. Shows **active staff only** by default; inactive / old staff appear only when that filter
  is chosen.
- Clicking a staff member opens their profile with all their details, which can be changed.

#### 2.2 Add staff
| Detail | Required? |
|---|---|
| Salary + allowances | required (the client, 10 Dec 2026) |
| Bonuses | not on the staff record: added monthly in payroll (the client, 10 Dec 2026) |
| Emergency contact number | required |
| Emirates ID (document) | optional, shown as optional |
| Emirates ID number and its expiry | optional, shown as optional |
| Passport (document) | optional |
| Photo | optional |
| Husband's Emirates ID (document) | optional, if it applies |

A staff member can be saved without any document, but a small, quiet marker shows when the Emirates ID is missing.

#### 2.3 Remove staff
Removing a staff member makes them **inactive**; they leave the list unless the inactive / old staff filter is used.

#### 2.4 Emirates ID renewal
When a staff member's Emirates ID is due for renewal it is shown **in red on the dashboard** and in **notifications**.
The owner asks for this to be planned the way a professional system does it.

#### 2.5 Leave
- Every new staff member starts with three leave types: **10 medical, 10 paid, 10 unpaid**. The balances can be
  changed later.
- HR records leave taken, **including half days**.

#### 2.6 Payroll
- Salary is worked out on the **1st of every month**, from the previous month's leave and attendance.
- Unpaid leave taken reduces the salary.
- The owner wants **options for how to show the monthly payroll**.

#### 2.7 Research the owner asked for
The client's list comes from their needs, but neither the client nor the owner knows how HR and payroll normally
work. So: research how other ERPs and HR portals work, bring in what is needed (the skeleton, or even code, may come
from open-source projects), and suggest options.

**To settle (from the notes):**
- **Staff vs logins.** How do HR's staff relate to the staff and roles in Masters (super admin)? Two options from
  the notes:
  1. Keep them apart: HR's staff list is its own; Masters' staff and roles only grant access to the portals.
  2. One record: HR or super admin adds a person once with all details, and the same record is given portal access
     and roles. The owner asks how complex this is and how to do it without conflicts. (Blueprint D2 already
     proposes this.)
- **Payroll and leave rules** are not clear yet; the owner asks to be asked the questions.
- How to show the monthly payroll (options).
- Any gaps that would be useful, or needed, in production for the client.

---

### 3. Accountant portal

**Who:** the accountant. The portal already exists; the accountant handles day-to-day income, expenses and anything
to do with money.

#### 3.1 Daily income check
1. Fees are collected in the other portals (e.g. by the admission officer) and show there as collected.
2. Each day they appear in the accountant portal as **income**.
3. The accountant **approves** each one once the money has reached them or is confirmed received.
4. On approving, the accountant records the **payment method**.

Result: income, expenses and payment mode are checked every day.

#### 3.2 Expenses
An expense has: amount, mode, category, note.

#### 3.3 Categories
| Type | Starting categories |
|---|---|
| Income | Fees |
| Expense | Academic, Salary, Management |

Categories can be renamed and new ones added.

#### 3.4 Filters
Income, expenses and balance, by day, month, custom dates, category and so on.

#### 3.5 Dashboard
Income, expense and balance for the day, month and year, with charts.

**To settle (from the notes):** this is not full accounting or bookkeeping. Should an open-source ERP (Odoo,
ERPNext) be used and adjusted to the client, or should it be built here? The owner wants a recommendation and help
to decide and carry it out — a first for them.

---

### 4. Teachers portal

All academic work is run by the **academic coordinator**. Every teacher also has their **own login**.

#### 4.1 Coordinator: the teachers list
- The coordinator adds teachers to the teachers list **from the staff list** (every teacher is a staff member).
- When a division is created, its **class teacher** is chosen from this list (today a division has no class-teacher
  choice).
- All of it can be changed: a teacher can be removed or moved to another division.

#### 4.2 How the pieces affect each other
| Event | Result |
|---|---|
| A division is removed | The teacher stops being its class teacher and stays a teacher |
| A teacher is removed | Their class is left with no class teacher |
| HR or admin removes the person from staff | They are removed from teachers automatically |

#### 4.3 Teacher status
Active · Inactive · **On long leave** — a teacher on long leave cannot take any academic role, class teacher included.

#### 4.4 Coordinator: other work
- Add an **appreciation** or a **remark** about any teacher, each with an optional file (under 2 MB); kept in the
  teacher's profile.
- The dashboard shows **which teachers are on leave today**.

#### 4.5 Class teacher's login
- Their division and its students, with the students' contact details and parents' names.
- Approve or reject **leave requests from parents**.
- Each student's profile, **without fees or the most sensitive details**.
- Add a remark or an appreciation for a student, each with an optional file; it shows in the student's record.
  Only class teachers write them; anyone with access to the student's profile (admin, academic coordinator, the
  class teacher) can see them (the owner, 10 Dec 2026).
- Add **report cards** and the **timetable**.
- Record **student leave** daily; the total shows in the student's profile in the coordinator's portal and in the
  class teacher's portal.

#### 4.6 Every teacher's login (class teachers too)
- Their own leave.
- The appreciations and remarks given to them.

**To settle (from the notes):**
- **Where a teacher can be removed.** §4.1 says the coordinator can remove a teacher; the notes then say it is better
  that the coordinator does not, and that removal happens in one place (HR / admin removing them from staff). Which
  one?
- Does removing a teacher also remove them from staff, or only from the teachers list?
- The owner asks for a correct report of gaps and possible problems before planning.

---

### 5. Parents portal

- Their child's profile, including the leave recorded by the class teacher.
- Fees: **total fees** and **pending fees**.
- Download: **OT card, ID card, timetable, report card**.
- **Request leave** (approved or rejected by the class teacher, §4.5).

**To settle (from the notes):** gaps and missing things.

---

### 6. Everything to settle, in one place

| # | Portal | Question |
|---|---|---|
| 1 | Transportation | Gaps in bus management and transport fees |
| 2 | HR | Staff vs logins: keep apart, or one record used for portal access (blueprint D2)? |
| 3 | HR | Payroll and leave deduction rules — questions for the owner |
| 4 | HR | How to show the monthly payroll — options |
| 5 | HR | Which open-source HR / payroll systems to learn from or build on |
| 6 | Accountant | Build here, or use Odoo / ERPNext and adjust it? |
| 7 | Teachers | Where can a teacher be removed: coordinator, HR / admin, or both? |
| 8 | Teachers | Does removing a teacher remove them from staff too? |
| 9 | Teachers | ~~Who writes and sees student remarks~~ — answered 10 Dec: class teachers write, anyone with access to the profile sees (§4.5) |
| 10 | All | Gaps, missing details and possible problems in every portal, before planning |

---

## Review of 10 Dec 2026: is it coherent, complete, clearly defined?

Checked against the notes above, what is built and agreed (requirements Parts 1 and 2, the roles of 7 Dec, the
changes of 8 Dec, ADR-024 and ADR-026) and the blueprint's open decisions D1–D9. Each point has an ID, what is wrong
or missing, what I recommend, and who answers it: **Owner** (a decision for you), **Client** (only Raiz knows), or
**Lead** (a technical detail I settle and record). Marked **Essential** (cannot be built or run safely without it) or
**Useful** (better with it).

### R1. Transportation

#### Contradictions and clashes with what is built
- **T1 — Who may change fees. Essential, Owner.** Today only the super admin, institution admin and admission officer
  may untick months or add a fee (Part 2, P2.1). The notes have the transport coordinator's actions change fees
  directly. *Recommend:* the coordinator's change moves the fee months automatically (blueprint D4: transport owns
  "rides from month X", fees follow). Before saving, it shows the fee effect ("+1,520 AED, Nov–Mar"). It is kept in
  the student's fee activity with who and why. The coordinator never handles money: if the change leaves the family
  overpaid, it shows as Overpaid for the officer to carry or refund, as today.
- **T2 — Two places change the same thing. Essential, Owner.** Fee collection's F2 already ticks transport months and
  changes the area (P2.4 "Transport area change"). Two portals changing it will clash. *Recommend:* once the
  Transportation portal is live, transport months and area change only there; F2 shows them without a switch, with a
  link across.
- **T3 — Changing the area reprints documents. Useful, Lead.** The area is printed on the OT card and the letter.
  Under existing rules a change makes a new card version; the letter re-prices only before the first payment. I follow
  those rules; noted here so it is not a surprise.

#### Not clearly defined
- **T4 — The month of a change. Essential, Owner.** Fees are whole months only (P2.3). *Recommend:* same as today's
  rule. A student added on 25 October pays from October. A student who stops on 10 November pays November and stops
  from December, as withdrawal does. An area change uses the new rate from the month of the move.
- **T5 — Opting out of one month. Essential, Owner.** Can a parent opt out of the current month once it has started,
  or only future months? If that month is already paid, it becomes Overpaid (carry or refund). *Recommend:* future
  months only.
- **T6 — The month picker has ten months.** April–June and September–March; July and August are never billed (P2.3).
  Noted only.
- **T7 — What a route is. Essential, Owner.** Today it is "typed in by hand". Is it only a name ("Route A – Khalifa
  City")? Or a list of areas, or stops in order with times? With several routes on a bus, is a student put on a bus or
  on a bus *and* a route? *Recommend:* a route = a name plus the areas it covers; a student is put on a bus, and the
  route follows from their area.
- **T8 — Capacity. Essential, Owner.** When a bus is full, does the system block or only warn? Do the supervisor and
  driver count? *Recommend:* warn, and allow with a reason (schools often overbook slightly and some children are
  absent).

#### Gaps
- **T9 — One way only, or a different drop point. Essential, Client.** Today there is one price per area, no
  pick-up-only rate (requirements §4.5). Do some children ride only one way, or get dropped somewhere else on some
  days?
- **T10 — Drivers and supervisors are staff or contractors? Essential, Client.** The blueprint lists drivers as
  employees (HR). The notes type the driver's details on the bus. If they are staff, their record and documents
  belong in HR and the bus only picks them; if buses are contracted, they stay on the bus. Also: history of who drove
  which bus when.
- **T11 — Expiry alerts for vehicles and drivers. Essential, Lead.** The driver's licence, Emirates ID, the Mulkiyah
  (yearly registration) and insurance expire. Use the same alerts as the staff Emirates ID (H8). Also: any Abu Dhabi
  school-transport permit the client must keep (Client).
- **T12 — Removing a bus or route that has students on it. Essential, Lead.** *Recommend:* blocked until its
  students are moved. Otherwise they silently become "not assigned".
- **T13 — Students join and leave the list by themselves. Essential, Lead.** An approved student who opted in appears
  automatically. A withdrawn student drops off the bus and stops being billed (blueprint §5).
- **T14 — How parents ask for transport. Useful, Owner.** The notes say parents may ask at any time, but the Parents
  portal has no transport request. Only through the office, or a request button for parents?
- **T15 — The two institutions share buses? Essential, Client.** Can a Raiz Buds child and a Junior Scholar child ride
  one bus? Each fee stays in its own institution either way.
- **T16 — A list for the bus. Useful, Owner.** A printable list per bus (students, pick-up points, parents' phones)
  for the supervisor. The Bus portal (later) would replace it.
- **T17 — An area with no price. Essential, Lead.** Moving a child to an area with no zone rate is blocked until the
  rate exists in Masters (today's rule for admission).

### R2. HR (staff)

#### Contradictions
- **H1 — Leave days vs UAE law. Essential, Client then Owner.** The notes give 10 medical, 10 paid and 10 unpaid.
  UAE Federal Decree-Law 33 of 2021 sets, for the private sector:
  - **annual leave:** 30 days a year after one year of service, 2 days a month after six months;
  - **sick leave:** up to 90 days a year after probation (15 days full pay, 30 days half pay, 45 days unpaid);
  - **other leave:** maternity, parental and bereavement leave.

  Unpaid leave is not a balance someone is "given"; it is what is taken beyond paid leave or by agreement. Teachers'
  annual leave usually falls in the school holidays.

  *Recommend:* leave types as a master list (name, paid / half / unpaid, days a year), seeded from Raiz's own written
  leave policy. Ask the client for that policy and a sample contract. 10 / 10 / 10 should not go in as-is: it may
  under-give what the law requires.
- **H2 — "Leave and attendance" but no attendance. Essential, Owner.** Payroll is to use attendance, but nothing in
  the notes records staff attendance (no clock-in, no biometric device). *Recommend:* phase 1 of HR pays from leave
  and recorded absences only; attendance comes later, only if the client has a device to read from.
- **H3 — Staff vs logins is already decided by the Teachers section. Essential, Owner.** The Teachers section says
  every teacher is a staff member and teachers have logins. That only works with **option 2**: one person, one record.
  HR owns the details; a login with roles is an optional part of that record (blueprint D2). *How to avoid
  conflicts:*
  - Masters' staff page becomes the "Access" part of the HR profile;
  - making a staff member inactive ends their login the same moment;
  - today's logins and today's class-teacher names are joined to staff records once, checked by you.

  *Recommend:* option 2.

#### Not clearly defined
- **H4 — Salary is more than one number. Essential, Owner.** In the UAE, gratuity and leave pay are worked out on
  **basic** salary only. The WPS salary file also needs basic and allowances apart. *Recommend:* salary = basic +
  housing + transport + other allowance. Bonuses are entered per month in the payroll (one-off), not as a fixed field
  (or both: ask).
- **H5 — Payroll rules. Essential, Owner (questions for you).**
  1. One unpaid day = monthly salary ÷ 30 (the usual UAE practice), ÷ 26, or ÷ that month's working days? Half day =
     half of that?
  2. Is the deduction on basic only, or on the full salary?
  3. Anything else on a payslip: advances or loans repaid, overtime, fines?
  4. The 1st of the month: does the system make a **draft** that HR checks, then approves, then marks paid? Once paid
     it never changes (as money records), and a mistake is put right next month.
  5. Sick leave on half pay (law: days 16–45) is a deduction too: confirm.
- **H6 — How to show the monthly payroll. Owner.** Three options:
  - **(A) Salary sheet:** one row per staff member (basic, allowances, bonus, unpaid days, deduction, net), with
    totals, Approve, and Export (Excel, and the WPS file for the bank);
  - **(B) A payslip PDF** per staff member from that sheet;
  - **(C) A month summary on the dashboard:** total payroll, change from last month, who has deductions.

  *Recommend:* A + B, then C.
- **H7 — Leaving. Essential, Owner.** "Removed = inactive" also needs the last working day and the reason (resigned,
  contract ended, terminated). The **final settlement** — gratuity (21 days' basic per year for the first five
  years, 30 after), unused leave paid out, last salary — is the law's requirement. In or out of the first HR release?
- **H8 — Expiry alerts, done properly. Essential, Lead.** Track the Emirates ID, the passport, the residence visa,
  the work permit, the teacher's licence (for teachers, under Abu Dhabi's rules: Client) and the contract end date.
  Each shows grey 60 days before, amber at 30 days, and red once expired. They appear on the HR dashboard and in a
  notifications list (the app has no notifications today: a bell with a list is new), with an email to HR once at
  each step. One alert system serves staff, drivers and buses (T11).
- **H9 — The leave year. Essential, Owner.** Is the balance per calendar year, per academic year, or from each
  person's joining date? Does unused leave carry over (the law limits carry-over)? A change to a balance asks for a
  reason, kept in the log.
- **H10 — Who asks for leave. Essential, Owner.** The notes have HR enter leave. Teachers see their own leave but
  cannot ask for it. Should staff request leave in their login, approved by HR (or the coordinator for teachers)?
  The coordinator's "teachers on leave today" only works if leave is entered before the day.

#### Gaps
- **H11 — The basic details the notes take for granted. Essential.** Full name, job title, department, institution,
  joining date, date of birth, gender, nationality, mobile, email, bank and IBAN (for WPS), contract type, probation
  end. To confirm the list with the client (sample staff file).
- **H12 — "Husband's EID". Useful, Owner.** What is it for (the husband sponsors the visa)? The label would be
  "Spouse's Emirates ID (if applicable)".
- **H13 — Who sees salaries. Essential, Lead.** Salary, documents and bank details are visible only to HR and the
  super admin; not to the institution admin unless you say so (Owner).
- **H14 — Staff of both institutions, and who pays. Essential, Client (D9).** Does a person work for both? Which
  company pays the salary?
- **H15 — Open-source HR to learn from (the research you asked for).** The well-known open models are **Frappe HR**
  (with ERPNext; free, open source: employees, leave types and allocations, attendance, salary structures, payroll
  runs, payslips, gratuity) and **Odoo** (Employees and Time Off are free; **Payroll is in the paid Enterprise
  edition**; UAE WPS add-ons are sold separately). Neither ships a ready UAE WPS file in the free version.
  *Recommend:* build HR here, using Frappe HR's model as the template (leave type → yearly allocation → leave taken;
  salary structure → monthly payroll run → payslip). Why: the staff record must be the same one used for logins,
  class teachers, teachers and drivers. A separate HR system would mean keeping two staff lists in step, which is
  exactly the conflict H3 is about.

### R3. Accountant

#### Contradictions
- **A1 — The mode is already recorded at collection. Essential, Owner.** Every payment already stores its mode (POS,
  cash, Nomod, transfer, other). The notes have the accountant record the method on approval. Payments are
  insert-only (ADR-026), so the accountant cannot overwrite it. *Recommend:* verifying is a new record next to the
  payment (verified by, when, "matches" or "differs" with a note). A wrong mode or amount is corrected the existing
  way: cancel the receipt and take it again (super admin or institution admin).
- **A2 — Open-source ERP vs what is already decided. Owner.** ADR-024 (24 Nov) decided: fee collection is built here,
  and the **statutory books** (double entry, VAT return, financial statements, e-invoicing) stay in proper accounting
  software chosen with Raiz's accountant, fed from the payments log. My recommendation, as you asked:
  - **Do not** move this to Odoo or ERPNext. Odoo's full Accounting and Payroll are paid Enterprise apps.
    ERPNext is free, but it is a second system to host, keep in step with students and payments, and learn. Either way
    every payment would live in two places.
  - **Build the small daily cash book here** (verify income, add expenses, balances, charts). It is tied to payments
    that only this system has.
  - **For the books**, Raiz's accountant picks UAE-approved accounting software they already know (often Zoho Books or
    Tally in the UAE). The ERP exports income and expenses to it monthly. Question for the client: who keeps the books
    and files VAT today (blueprint §9 Q2)?

#### Not clearly defined
- **A3 — When money has not arrived. Essential, Owner.** What happens when the accountant marks a payment "not
  received"? *Recommend:* it shows as a flag to the collector and the admins until a receipt cancel or a note settles
  it.
- **A4 — One by one, or by day. Useful, Owner.** *Recommend:* a **day close** per collector. Today's payments are
  grouped by mode with totals ("Cash 4,200 — counted 4,200"), each payment can be ticked or flagged, and the day is
  closed.
- **A5 — Expenses can't be changed either. Essential, Owner.** If expenses follow the money rule, a wrong expense is
  reversed with a new entry, not changed. Or are expenses changeable behind the switch, since they are not receipts?
  *Recommend:* the money rule, for a clean audit.

#### Gaps
- **A6 — Cash vs bank. Essential, Owner.** A balance needs an **opening balance**, and cash and bank kept apart. Cash
  taken to the bank is a **transfer** (not income, not expense). Without it the balance is wrong from week one.
- **A7 — What an expense needs. Essential, Owner.** Date, payee, paid from (cash or bank), the bill attached, and its
  **VAT** amount (needed for the VAT return).
- **A8 — Money that already exists elsewhere. Essential, Lead.** Refunds paid are outgoing money and appear on their
  own. Salaries, once payroll exists, could post as one expense per month.
- **A9 — Two institutions, two sets of books. Essential, Client (D9).**
- **A10 — The accountant's role today** is read-only on fees plus refunds (7–8 Dec). Verification and expenses are
  new rights for it; the institution admin probably sees the same (Owner).

### R4. Teachers

#### Contradictions
- **C1 — Class teachers already exist. Essential, Lead.** Today a division *does* have a class teacher, picked from a
  name list in Masters (no login, requirements §5). The notes say there is none. *Recommend:* that list becomes "staff
  who are teachers" in HR (H3). Today's names are joined to staff records once; nothing on a division is lost.
- **C2 — Removing a teacher. Essential, Owner.** §4.1 lets the coordinator remove; the notes then prefer that the
  coordinator does not. *Recommend:*
  - the coordinator chooses who is a teacher and moves teachers between divisions, but cannot remove a person;
  - taking someone off the teachers list leaves them on staff;
  - leaving the school happens only in HR, and ends their teacher role and class-teacher place at once.

#### Not clearly defined
- **C3 — Long leave. Essential, Owner.**
  - Who sets "on long leave": the coordinator by hand, or does it follow from HR's leave records? *Recommend:* from
    HR, so there is one source.
  - What happens to their division while they are away? *Recommend:* the coordinator names an **acting class
    teacher**, and the original returns automatically when the leave ends.
- **C4 — Student leave = attendance? Essential, Owner.** "Add student leaves daily": does the class teacher mark
  every child present or absent every day (an attendance register), or only enter absences? *Recommend:* only
  absences (full or half day, reason), with leave approved from a parent's request counted as approved leave.
- **C5 — Report card and timetable. Essential, Owner.** Is a report card an uploaded file (PDF per student per term),
  or made from marks entered in the system (mark lists are in the client's original list)? *Recommend:* uploaded files
  first. The timetable is one uploaded file per division.
- **C6 — Several divisions, assistants, subject teachers. Useful, Owner.** Can one teacher be class teacher of two
  divisions? Is there an assistant? Subject teachers see only their own leave and remarks: is that enough?
- **C7 — Remarks about teachers. Useful, Owner.** Teachers see every remark about themselves, critical ones too:
  confirm.

#### Gaps
- **C8 — Leave requests with no class teacher. Essential, Lead.** A parent's request for a division with no class
  teacher (or one on long leave) goes to the acting one, or else to the coordinator.
- **C9 — Files. Lead.** PDF, JPG or PNG, under 2 MB; stored privately like today's documents.
- **C10 — Teacher sign-in. Essential, Owner (D7).** Email and password like the office staff, or phone and a code?

### R5. Parents

- **P1 — Signing in. Essential, Owner then Client (D7).** Phone number + one-time code (SMS or WhatsApp costs money
  per message), or email + password (free; email is already set up)? Do both parents get a login?
- **P2 — One login for all their children. Essential, Lead (D1).** Today parents are stored once per child. Siblings
  need one family record so one login sees every child.
- **P3 — What else parents see. Owner.** The notes list profile, leave, total and pending fees, and four downloads.
  The client's original list also had:
  - payment history and receipts (they already exist as documents);
  - transport (bus, pick-up point);
  - remarks and appreciations (D8; you said class teachers write them; do parents see them?).

  Which are in?
- **P4 — The leave request form. Essential, Owner.** From and to dates, half day, reason, an optional attachment
  (a doctor's note); the parent is told when it is approved or rejected (by email).
- **P5 — When access ends. Essential, Lead.** A withdrawn or completed student's parents lose access to that child.

### R6. Across all portals

- **X1 — New roles. Essential, Owner.** Transport coordinator, HR, teacher, parent. Roles are per institution today;
  does the **institution admin** get these portals too? The notes say only "super admin".
- **X2 — One or both institutions (D9). Client.** Staff, buses and books may span both.
- **X3 — Order. Client.** Which portal first? Dependencies: HR's staff record comes before Teachers (C1, H3);
  Transport stands alone but touches fees (T1); Parents comes last, since it reads everything.
- **X4 — Year end (D6). Owner.** Leave balances, class teachers, transport and buses all roll over each year; still
  deferred with promotion?
- **X5 — Notifications. Lead.** None exist today; the expiry alerts (H8, T11) and leave decisions (P4) need one bell
  and list, plus email.
- **X6 — "Editable" means the 🔒 switch. Lead.** Every saved record in the new portals follows the lock-switch rule.
- **X7 — Wireframes come next. Lead.** As with Phases 1 and 2, each portal gets a wireframe agreed with you for the
  client before it is built (the UI source of truth).

### R7. Questions to send, in one list

**For you (Owner):** T1, T2, T4, T5, T7, T8, T14, T16, H2, H3, H4, H5 (1–5), H6, H7, H9, H10, H12, A1, A3, A4, A5, A6,
A7, A10, C2, C3, C4, C5, C6, C7, C10, P1, P3, P4, X1, X4.

**For the client:** T9 (one-way riders), T10 (drivers staff or contracted), T11 (transport permits), T15 (shared
buses), H1 (written leave policy, sample contract), H11 (sample staff file), H14 (staff of both, who pays), A2 (who
keeps the books, which software), A9 (one or two sets of books), teacher licence rules (H8), X3 (order).

---

## The owner's answers, 10 Dec 2026 (first round)

- **T1 / T2 — answered.** In the Transportation portal the coordinator ticks months and adds or removes students from
  "transport required". The student's fees change automatically. The coordinator has **no access to fee collection**:
  they see only the transport amount of their own change, never the fee account. Transport months and area are
  changed only in the Transportation portal once it exists.
- **H1 — answered, then replaced in the second round (below): no leave policy, no allowances.** As the client asked, record for now: **10 medical, 10 paid, 10 unpaid** a year. Annual leave is
  not tracked (the school's two-month holiday is the annual leave). So the client never has to change everyone's
  leave one by one:
  - leave types and their yearly days are a **leave policy** in HR's settings;
  - a change there applies to everyone from the next leave year (or now, if chosen);
  - a person's own figure is set only for exceptions, with a reason.
- **H2 — open, options given.** Teachers punch on a ZKTeco BioPro SA40; some staff do not punch. Options: no link,
  a monthly import of the device's export, or a live push (only if the SA40's firmware has ADMS / push).
- **H3 — answered in principle, design given.** One person, one staff record; the login is part of it.
- **A1 — answered.** For payments made in the ERP the accountant confirms them, and the mode is already there. Money
  received outside the ERP (cash or bank) is added by the accountant as **income** with amount, mode, category and
  note, like an expense.
- **A2 — question back.** Why not self-host Odoo or ERPNext? Answered in chat 10 Dec; decision still open.
- **H15 — accepted.** HR built here, on Frappe HR's model.
- **C1 / C2 — answered.**
  - HR adds the person.
  - The coordinator picks teachers from the staff list, which gives them the teacher role in that institution.
  - The coordinator picks a division's class teacher from the teachers list, as today.
  - Teachers are not in any plan yet; the Teachers portal is "later" in the blueprint.

## The owner's answers, 10 Dec 2026 (second round)

### Settled

- **T1 / T2 — confirmed** as recorded in the first round.
- **Super admin — sees and does everything**, in every portal, whatever a portal's notes say. Their login is the one
  login that needs no staff record (the rule "every login belongs to a staff record" exempts it).
- **H3 — confirmed.** One person, one staff record. The invite moves onto the staff record. The database refuses a
  login without a staff record. Making someone inactive ends their login. Today's logins are joined to staff records
  once.
- **A1 — confirmed.** Income from outside the ERP is entered by hand with amount, mode, category and note.
- **A2 — decided: no self-hosting.** No Odoo or ERPNext next to this system. The accountant's portal grows here,
  borrowing from how real ERPs do it (proposal A below).
- **C1 / C2 — confirmed.** HR adds the person. The coordinator makes them a teacher and picks class teachers from the
  teachers list.
- **HR — built here on Frappe HR's model** (proposal H below).

### Leave and salary (replaces H1, answers H5.1 and H9)

**No leave policy, no yearly allowance, no balance to give out.** Leave is a record of days off, nothing more:

1. **HR (or the super admin) adds a leave** when a staff member is off: the date or dates, full day or half day.
2. **Every new leave is unpaid.** It becomes paid only when HR verifies it, in one of two ways:
   - **Medical:** HR ticks "valid medical certificate received, copy kept on paper". Nothing is uploaded.
   - **Special reason:** HR writes the reason. It is required and must say clearly why.

   Who verified it and when is recorded.
3. **The staff profile shows the running total** for the year: days off, of which paid and unpaid. There is no
   "remaining" figure.
4. **Pay:** one day = **basic** salary ÷ 30, half day = ÷ 60 (L1), whatever the month's length. Each unpaid day is deducted.
5. **The 1st of the month** the salary of the month before is worked out. HR should verify that month's leaves by then.
   A leave still unverified counts as unpaid.
6. **Verified late:** the leave is resolved later anyway. Because a paid salary never changes (money rule), the
   difference is paid back as an adjustment in the next month's salary, naming the leave.

#### Still to settle on leave

- **L1 — answered (the owner, 10 Dec 2026): basic salary only.** One unpaid day = basic ÷ 30, half day = basic ÷ 60.
  Allowances are not reduced by unpaid leave, and a bonus is never part of the day rate (nor reduced by it).
- **L2 — Paid back to unpaid. Owner.** Can HR take back a verification made by mistake? *Recommend:* yes, with a
  reason; the deduction lands in the next salary.
- **L3 — Days that are not working days. Lead.** HR adds only days the person should have worked. Weekends, public
  holidays and the school holidays are never leave (a holiday list per institution and year, as in Frappe HR, stops
  them being entered).
- **L4 — Joining or leaving mid-month. Lead.** The same ÷ 30 rule: paid for the days employed.
- **L5 — A note on the law. Client.** UAE law gives sick leave with pay after probation (15 days full, 30 half). Your
  rule pays a certified sick day in full with no cap, which gives at least that. The one difference: the law allows no
  paid sick leave during probation; your rule would pay it. Fine if Raiz is happy with that.

### Attendance: the ZKTeco BioPro SA40 (H2)

What I found:
- Several suppliers' pages and integration listings say the **SA40 supports ADMS** (ZKTeco's "push" mode). In it the
  device itself sends every punch over the internet to a server address you type into its menu: **Comm → Cloud
  Server Setting**, Server Mode ADMS. ZKTeco's own documentation for the SA40 did not come up, so this is likely but
  not confirmed. Firmware older than about 2020 may lack it.
- The push protocol is open (the "iclock" protocol). Ready receivers exist for Frappe HR, Odoo and Laravel, so it is
  well-trodden.
- If the school runs **ZKTeco's BioTime** software, BioTime also has its own API to read punches from, and it exports
  to Excel.

**So live push is possible.** The ERP gets one address the device posts to. It accepts only the school's device
serial number(s). The device needs only the school's normal internet; nothing has to be opened at the school.

**To check at the school (Client):** on the device, does the Comm menu show "Cloud Server Setting" with ADMS? What
firmware version? Does the school use BioTime or other ZKTeco software on a PC?

**What punches do — Owner.** Pay is now driven by leave. *Recommend:* punches never change salary by themselves.
- HR sees each day who punched in and when.
- HR also gets a list of "worked day, no punch, no leave". From that list HR adds a leave in one click, or dismisses it.

Staff who do not punch simply never appear on that list.

*Order:* attendance comes after the first HR release (leave and payroll work without it).

### Proposal H — the HR portal, on Frappe HR's model

What Frappe HR has, and what fits Raiz. Frappe HR names are in brackets.

**First HR release:**
1. **Staff record** (Employee): the fields agreed; job title and department as short lists (Designation, Department);
   documents with expiry dates; bank and IBAN; the **Access** part (login and roles per institution).
2. **Salary with a start date** (Salary Structure Assignment). A raise is a new line "from 1 March". Past months keep
   the salary they were paid on. Salary is split into basic + allowances (needed for the WPS file and gratuity; L1).
3. **One-off additions and deductions for a month** (Additional Salary): the bonus "if applicable", an adjustment, a
   late-verified leave (rule 6). Each has a reason.
4. **Leave** as settled above. **Holiday list** per institution and year (Holiday List).
5. **Monthly payroll** (Payroll Entry → Salary Slip):
   - on the 1st a **draft** for the month before, one line per person: salary, additions, unpaid days, deduction, net;
   - HR checks and **approves**; approving makes each **payslip** PDF (a document from completing a step);
   - HR then marks it **paid** (date, bank). It never changes after that.
   - Export: Excel and the **WPS salary file** for the bank.
6. **Expiry alerts** (H8): Emirates ID, passport, visa, work permit, teacher's licence, contract end.
7. **Leaving** (Employee Separation, Full and Final Statement):
   - last working day and reason;
   - a final settlement worked out for HR to check: last salary, gratuity by the law's formula, anything owed either way;
   - the login ends that day.

**Later, in this order:** attendance from the SA40 (Employee Checkin) · staff see their own payslips and leave in
their login · advances and loans repaid monthly (Employee Advance, Loan) · staff ask for leave in their login (H10) ·
appraisals (D8).

**Not taken from Frappe HR:** shifts, overtime, tax exemptions, recruitment, training, expense claims (the
accountant's expenses cover them).

### Proposal A — the accountant's portal, on ERPNext's and Odoo's model

The accountant keeps a proper **cash book**, not the statutory books. Raiz's accountant or auditor still files VAT and
signs the accounts, from this system's exports (ADR-024 holds for those).

**First release (recommend):**
1. **Money accounts** (ERPNext: Bank Account, Mode of Payment):
   - cash in hand, each bank account and Nomod, per institution;
   - each with an **opening balance**;
   - **transfers** between them (cash taken to the bank) are neither income nor expense (A6).
2. **Income:**
   - ERP payments arrive on their own and are **verified by day close**: per collector, per mode, counted vs
     recorded, each payment ticked or flagged (A3, A4);
   - other income is entered by hand (A1).
3. **Expenses:** date, payee, category, paid from which account, amount, VAT, a photo of the bill (A7).
4. **Categories as a short chart** (Chart of Accounts, simplified): income and expense categories in groups, e.g.
   Staff costs → Salaries; Premises → Rent, Utilities.
5. **Money rule for the cash book** (A5): entries are never changed; a mistake is reversed by a new entry.
6. **Automatic entries:**
   - an approved payroll posts as one salary expense for the month;
   - refunds paid post as outgoing money (A8).
7. **Bank reconciliation** (Bank Reconciliation Tool):
   - the accountant uploads the bank's statement (CSV);
   - each line is matched to a payment, expense or transfer;
   - lines left over become new entries;
   - the bank balance is then proven.
8. **Month close** (Accounting Period): once a month is closed nothing dated in it can be added; corrections go in
   the open month.
9. **Reports:**
   - income and expense by category per month (a simple profit and loss);
   - balance per account;
   - **VAT summary** for the VAT filer: VAT on receipts against VAT on expenses;
   - fees still owed by age;
   - everything exported to Excel for the accountant.

**Later:**
- **budgets** per category per year, with spent vs budget (Budget);
- **recurring expenses** (rent, internet) that remind and prefill;
- a **payees list** with their tax numbers (TRN);
- **petty cash** with a fixed float and top-ups.

**Not taken:** full double-entry ledger, supplier invoices and payables, fixed assets and depreciation, e-invoicing.
Those are the statutory books.

### Still open after this round

- **L2** taking back a verification.
- **Payroll steps** (H5.4): draft on the 1st → HR approves → marked paid. Confirm.
- **Leaving** (H7): final settlement with gratuity in the first HR release? *Recommend:* yes, the law requires it.
- **SA40** checks at the school, and what punches do.
- **Proposals H and A:** which "first release" items to keep.
- The rest of R7's owner and client questions are unchanged.

## The client's updates, 10 Dec 2026 (third round)

The owner passed these on from the client. They replace the earlier answers where they differ.

### HR: payroll

- **Staff record:** salary + allowances. No bonus field.
- **Monthly, before the salary is finalized, HR can:**
  - **Add bonus:** pick staff from the list and enter one amount; every picked person gets it by default, and each
    can be changed.
  - **Add deduction:** a manual deduction for one staff member.
  - **Add advance:** a salary advance taken; it shows in its own "Advance" column on the sheet.
- **Unpaid leave deduction (replaces L1):** when HR verifies an unpaid leave they choose what it is deducted from:
  **total salary**, **allowances** or **basic salary**. The day is that figure ÷ 30 (half day ÷ 60).
- **Finalizing:** on the **first working day** of each month for the month before. HR verifies every leave by then.
- **Arrears:** anything found or put right after finalizing (a leave verified late, a leave wrongly marked paid) goes
  into next month's salary as an **arrear**, plus or minus.
- **L2 answered: yes.** A verification can be taken back; that is how a paid leave becomes unpaid (a minus arrear).
- **What can change when:** before finalizing, everything on the sheet can be changed (behind the 🔒 switch, as
  everywhere). After finalizing the sheet is fixed; only the leave records (dates, type, paid or unpaid) can still
  change, and the difference is cleared next month as an arrear.
- **Salary is not posted to the accounts portal automatically** (replaces proposal A item 6).

### Accounts: adding an expense

Fields: **particular** (what was bought), **purchased from**, **category**, **note**, **amount before VAT**, **VAT**,
**total amount**, then:
- **Deduction:** part of the total that is not a real cost. Example: total 1,050 with 50 VAT, but the real cost is
  1,000, so the deduction is 50.
- **Extra charges** (the client's "addition", renamed): a cost tied to this purchase that is not on the bill, such as
  delivery 10.
- **Final expense** = total − deduction + extra charges. In the example: 1,050 − 50 + 10 = **1,010**.

The expense reports count the **final expense**.

Is this normal accounting? Mostly yes. A cost is recorded at what the business really bears. VAT that Raiz claims
back from the tax authority is not a cost, and nor is a discount. Delivery is part of what the purchase cost. What
normal accounting adds is one more figure: **how much money actually left the account**. That figure is what the cash
and bank balances need, and it can differ from the final expense (questions A-Q1, A-Q5).

### Expense categories (from the client, addable)

Car Expenses · Car Fuel · Cleaning Items · Electronics - Assets · Finance & Banking · Fitout & Approval · Furniture -
Assets · Marketing & Digitalization · Mess · Minor Maintenance · Office Items · PRO Charges · Programs · Raiz Global
Expenses · Refreshments · Refund · Salary · Staff Welfare · Store · Student Transportation · Utilities - Printer ·
Utilities - Recharges · Utilities - Water & Electricity · Rent · Donation · Miscellaneous

These are seeded as the starting list. The accountant can add more and rename them. A category already used is
switched off, never deleted.

### Questions this round raises

#### HR
- **H-Q1 — Verifying a leave. Owner.** Verifying gives one of two results: **paid** (medical certificate or a
  written special reason) or **unpaid**, with what it is deducted from (total, allowances, basic). Is that right?
  And a leave still unverified at finalizing: deducted from which by default? *Recommend:* basic (your answer of
  10 Dec).
- **H-Q2 — Allowances. Client.** One allowance figure, or several (housing, transport, other)? If several, does
  "deduct from allowances" mean all of them together ÷ 30? *Recommend:* named allowances; the deduction uses their
  sum.
- **H-Q3 — Advance. Owner.** Is an advance taken back in full from the same month's salary, or over several months?
  Does the money for it come from the office cash, and does the accountant record it? *Recommend:* in full from
  that month's salary. Instalments can wait for "loans" later.
- **H-Q4 — Finalizing. Owner.** Does HR press **Finalize**, or does the system do it by itself on the first working
  day? What comes out of it: payslips for each person, and the bank's WPS salary file? Is a separate "paid" step
  needed? *Recommend:* HR presses Finalize; the system reminds them that morning and lists leaves not yet verified.
  Finalizing makes the payslips and the WPS file. No separate paid step.
- **H-Q5 — Other mistakes after finalizing. Owner.** A wrong bonus, deduction or advance found after finalizing:
  also an arrear next month? *Recommend:* yes, HR adds a plus or minus arrear with a reason.
- **H-Q6 — Net below zero. Lead (confirm).** If deductions and advance exceed the month's pay, net is 0 and the rest
  becomes a minus arrear next month.
- **H-Q7 — Leaving. Owner.** Arrears still owed when someone leaves are settled in the final settlement, with
  gratuity. Is gratuity in the first HR release? *Recommend:* yes, the law requires it.
- **H-Q8 — Who sees the salary sheet. Owner.** HR and the super admin prepare it. Since the accountant enters salary
  as an expense by hand, can they see the finalized sheet (read-only) to do it? *Recommend:* yes, the finalized sheet
  only.

#### Accounts
- **A-Q1 — The 1,050 example. Client.** How much money actually left the account: 1,000 or 1,050? If 1,050 was paid
  and the 50 is VAT Raiz claims back, the cash out is 1,050 and the expense is 1,000. If a discount meant only 1,000
  was paid, the cash out is 1,000. The balances depend on it.
- **A-Q2 — Extra charges. Owner.** Is an extra charge paid at the same time, from the same money, as the bill? Does
  each deduction and extra charge need a short reason? *Recommend:* a reason for each.
- **A-Q3 — Salary and refunds as expenses. Owner.** Salary is entered by hand under "Salary". Refunds paid in fee
  collection: also entered by hand under "Refund", or posted automatically? *Recommend:* by hand like salary. The
  screen shows refunds paid that are not yet entered, so none is missed.
- **A-Q4 — One list or two. Client (D9).** Is the category list shared by both institutions? What is "Raiz Global
  Expenses": Raiz Global's costs paid by Raiz Learning Centre?
- **A-Q5 — Paid from. Owner.** The fields do not say how it was paid (cash, bank, card). Without it there is no cash
  or bank balance. Add it? *Recommend:* yes.
- **A-Q6 — The bill. Owner.** Attach a photo of the bill? *Recommend:* optional.
- **A-Q7 — Income categories. Client.** For income entered by hand, what categories (like this expense list)?

#### The proposals (H and A of the second round, updated)
- **P-Q1 — HR first release:**
  - staff record;
  - salary with a start date;
  - bonus, deduction, advance and arrears;
  - leave and the holiday list;
  - payroll with payslips and the WPS file;
  - expiry alerts;
  - leaving with gratuity.

  Keep all?
- **P-Q2 — Accounts first release.** With salary no longer automatic:
  - money accounts with opening balances and transfers;
  - the day close that verifies collections;
  - income and expenses as above;
  - month close;
  - reports.

  Bank reconciliation and budgets move to later. Keep that?

## The owner's answers, 10 Dec 2026 (fourth round)

### HR
- **H-Q1 — yes.**
  - Verifying gives **paid** (medical certificate or special reason) or **unpaid** with what it comes off (total,
    allowances, basic).
  - A leave still unverified at finalizing comes off **basic**.
  - Leaves should be verified by the salary date. An unverified leave shows as a **priority item on HR's dashboard**.
- **H-Q2 — several named allowances;** "from allowances" deducts from their sum ÷ 30.
- **H-Q3 — an advance is taken back in full the same month by default.** Recovery over several months must also be
  possible: the advance is entered with the number of months (default 1), and an equal part is deducted each month.
- **H-Q4 — Finalize only.** HR finalizes on the 1st (the first working day). Finalized counts as paid; there is no
  separate paid step. It makes the payslips (and the WPS file, if used).
- **H-Q5 — yes:** a wrong bonus, deduction or advance found after finalizing is an arrear next month, with a reason.
- **H-Q6 — yes:** net never below 0; the rest is a minus arrear next month.
- **Gratuity — out of the HR portal.** Leaving records the last working day and reason, ends the login, and the last
  salary carries any arrears. Gratuity is worked out outside the system.

### Accounts
- **A-Q1 — understood.** The bill says 1,000 + 50 VAT = 1,050, but only 1,000 left the account. The entry keeps the
  bill's figures:
  - **Deduction:** 50, so the real cost is 1,000.
  - **Extra charges:** 10 delivery. It belongs to this purchase but is not on the bill.
  - **Net expense:** 1,050 − 50 + 10 = **1,010**. This is the figure counted as the expense, and the money that left
    the account.
- **VAT:** the expense has a **VAT applicable** tick. When ticked, VAT is worked out from the amount before VAT (5%);
  when not, VAT is 0.
- **A-Q2 — yes:** each deduction and extra charge has a short reason.
- **A-Q3 — by hand:** salary and refunds are entered by hand.
- **A-Q4 — each institution keeps its own income and expenses**, entered and shown apart. No splitting (see U3).
- **A-Q5 — yes:** "paid from" (cash, bank, card) is added.
- **A-Q6 — yes, optional:** a photo of the bill.
- **A-Q7 — income categories:** the list will come from the client. Until then "Others", with a note.

### Proposals
- **HR first release:**
  - staff record;
  - salary with a start date;
  - bonus, deduction, advance (with monthly recovery) and arrears;
  - leave and the holiday list;
  - payroll with payslips and the WPS file;
  - expiry alerts;
  - leaving, **without gratuity**.
- **Accounts first release, all kept:**
  - money accounts with opening balances and transfers;
  - day close;
  - income and expenses;
  - month close;
  - reports.

  Bank reconciliation and budgets come later.

### Still unclear after the fourth round
- **U1 — HR answer 7.** "Others with a note, add option" fits allowances better than leaving: allowance types
  Housing, Transport and Others (with a note), with more types addable. Is that what was meant? The H-Q8 question (the
  accountant sees the finalized sheet, read-only) is unanswered.
- **U2 — Fils on expenses. Owner.** Fees are whole dirhams. Bills carry fils (e.g. 47.62), and 5% VAT on most
  amounts gives fils. *Recommend:* expenses and manual income in fils (stored as whole fils, like the VAT on
  receipts). VAT is worked out to the fils and can be corrected to match the bill.
- **U3 — Splitting a common expense. Owner.** How is it split? Options:
  - 50/50 by default, changeable per expense;
  - a fixed ratio set once;
  - amounts typed each time.

  Which institution's money paid it? *Recommend:* 50/50 by default, changeable, with "paid by" naming the
  institution. The other institution's share is shown as owed between the two.
- **U4 — "Raiz Global Expenses". Client.** With separate books, is this category still needed?
- **U5 — Staff: one list or per institution. Client then Owner.** *Recommend:*
  - one staff list for the group (one record per person);
  - each person is **employed by** one institution, which pays their salary: payroll, payslips and the WPS file are
    per institution;
  - roles and logins can be in either or both, as today.

  To confirm with the client: does anyone get paid by both?

### Answers to U1–U4 (the owner, 10 Dec 2026)
- **U1:**
  - "Others with a note" was meant for **income categories** (A-Q7, as recorded), not for HR. Allowance types are a
    short list HR can add to (Lead).
  - **H-Q8 — yes:** the accountant sees the finalized salary sheet, read-only. They add salary as an expense by hand,
    and only after checking it against the money that actually left the account.
- **U2 — yes, fils.** Expenses and income entered by hand are kept in fils (stored as whole fils, never floats). VAT
  is worked out to the fils and can be corrected to match the bill. Fees stay in whole dirhams.
- **U3 / U4 — no splitting** (the client: it makes expenses complicated).
  - An expense is entered whole, in the books of the institution that paid it.
  - Each institution has a category for the other's costs: **Raiz Global Expenses** in Raiz Learning Centre's list,
    and **Raiz Learning Centre Expenses** in Raiz Global's.
  - So the category lists are **per institution**, each seeded with the client's list.
- **U5 — answered (the owner, 10 Dec 2026):**
  - one staff list for the group, one record per person;
  - each person is **employed by one institution**, which pays them: payroll, payslips and the WPS file are per
    institution;
  - roles and logins can be in either institution or both, as today.

HR and Accounts are now settled enough to wireframe. Still open from R7: the Transportation, Teachers and Parents
questions, and the client list.

## The owner's answers, 11 Dec 2026 (Transport, Teachers, Parents)

Questions put on 10 Dec. Where the owner gave no other answer, my recommendation is taken as agreed.

### Transportation
- **T4 — agreed:**
  - whole months: added on 25 Oct pays from October;
  - stopped on 10 Nov pays November and stops from December;
  - an area change takes the new rate from the month of the move.
- **T5 — agreed:** parents opt out of future months only.
- **T7 — routes:** a route can cover **several areas**, and an area can be on **several routes**. So a student's route
  cannot follow from their area alone; the coordinator picks it (TR-Q1).
- **T8 — agreed:** a full bus warns and allows with a reason.
- **T14 — changed:** parents get a **transport request** in their portal. It goes to the **super admin and the
  transport coordinator**, who accept or decline it. Accepting runs the mid-year add (§1.4), and the fees change.
- **T16 — agreed:** a printable list per bus.
- **T12, T13, T17 — lead's calls, as recommended:**
  - a bus or route with students on it cannot be removed;
  - students join and leave the list with their enrolment;
  - an area with no price is blocked.

### Teachers
- **C3 — agreed:** the coordinator marks "on long leave" with dates and names an acting class teacher.
- **"Teachers on leave today" — open, with the client.** HR enters leave (it may be after the day), so the
  coordinator cannot rely on it for today. The owner is checking with the client.
- **C4, C5, C6, C7, C10 — agreed:**
  - absences only;
  - report cards and timetables as uploaded files;
  - one division per class teacher, no assistants;
  - teachers see every remark about themselves;
  - teachers sign in with email and password.

### Parents
- **P1 — sign in with email and password.** Open: can both parents sign in (TR-Q3)?
- **P3 — open:** payment history and receipts, the bus and pick-up point, remarks and appreciations (TR-Q4).
- **P4 — agreed:** the leave request form; the parent is emailed the decision.

### Across portals
- **X1 — taken as agreed:** the institution admin gets Accounts, Transport and Teachers for their institution, and HR
  read-only (TR-Q5 asks to confirm).
- **X4 — agreed:** the year-end roll-over stays deferred with promotion.

### Client questions
T9, T10, T11 (permits), T15, teacher licences and X3: the owner answers after consulting the client. Also "teachers
on leave today".

### Questions these answers raise
- **TR-Q1 — Routes and buses. Owner.** Does a route belong to one bus? *Recommend:*
  - each route belongs to one bus and covers one or more areas;
  - when placing a student, the coordinator picks among the routes covering the student's area;
  - picking the route sets the bus.
- **TR-Q2 — What a parent can request. Owner.** *Recommend:* one request form for three things, each accepted or
  declined by the super admin or coordinator, with an email to the parent:
  - start transport (area, pick-up and drop point, from which month);
  - stop transport (from which month);
  - skip future months.
- **TR-Q3 — Both parents sign in? Owner.**
- **TR-Q4 — What else parents see. Owner.** Payment history and receipts; the bus and pick-up point; remarks and
  appreciations.
- **TR-Q5 — Institution admin and the new portals. Owner.** Confirm X1 as above.

## The owner's answers, 11 Dec 2026 (second round), with the client's

### Owner
- **TR-Q1, TR-Q2 — taken as agreed** (no other answer given):
  - each route belongs to one bus; the coordinator picks the route, and the route sets the bus;
  - the parents' request form covers start, stop and skipping future months.
- **TR-Q3 — one parent per family signs in.**
- **TR-Q4 — parents see all of it:**
  - payment history and receipts;
  - the bus and pick-up point;
  - remarks and appreciations;
  - **the child's leave**.

  The owner asks for any other suggestions (PA-Q2).
- **TR-Q5 — yes:** the institution admin gets Accounts, Transport and Teachers for their institution, and HR read-only.

### Client (through the owner)
- **T9 — one drop point per student.** One pick-up and drop point per student. The price is still one per area,
  with no one-way rate (PA-Q5).
- **T10 — drivers and supervisors are not staff.** Their details and documents stay on the bus; they have no login.
  The audit log keeps who drove which bus when. (The owner may confirm; not important.)
- **T11 — tracking instead of permits.** The owner has in mind a **live bus location**: an Android phone in each bus,
  seen in the parents' and the coordinator's portals (blueprint §7 already lists it as "the costliest item"). The
  vehicle and driver documents still get expiry dates and alerts (PA-Q4).
- **T15 — open:** will the two institutions share buses? The client will confirm.
- **Teacher licences — not tracked** for now.
- **X3 — order:** the owner asks for the easiest order to build. *Recommend*, following blueprint §7, each step
  standing on the one before:
  1. **Accounts** — stands alone, and its role already exists.
  2. **HR** — the staff record that logins and Teachers need.
  3. **Teachers** — needs the staff record.
  4. **Transport** — changes fees, so it comes once the rest is steady.
  5. **Parents** — reads everything the others produce.

  Live tracking comes as a step after Transport.

### Questions this round raises
- **PA-Q1 — Which parent, and siblings. Owner.** *Recommend:*
  - the login goes to the **primary contact's email** on the admission form, and the office can change it;
  - one login sees **all the family's children**: siblings are joined into one family (blueprint D1).
- **PA-Q2 — Other things parents could see. Owner.** *Suggest:*
  - the **admission letter** download (it already exists as a document);
  - **this month's amount due** (the monthly due figure exists);
  - a **"change my contact details"** request that goes to the office (parents cannot change the record
    themselves);
  - **the live bus location** once tracking exists.

  School notices or circulars would be new: later, if wanted.
- **PA-Q3 — Live tracking. Owner, then Client.** *Recommend*, the easiest to build:
  - each bus phone runs **Traccar Client**, a free, open-source Android app;
  - it sends the phone's position every 10–30 seconds to an address on the ERP, so there is no app for us to build;
  - the ERP keeps each bus's latest position and the day's trail;
  - maps use **OpenStreetMap** (free), not Google Maps (paid above a free quota);
  - parents see only their own child's bus, and only during trip times;
  - positions are kept 30 days.

  For the client: they provide the phones and a data SIM per bus (a monthly cost), and the phone stays on charge
  in the bus. Tracking is a step after the Transport portal.
- **PA-Q4 — Bus document expiry. Owner.** Mulkiyah, insurance, the driver's licence and Emirates ID each get an expiry
  date, with the same alerts as staff documents. *Recommend yes.*
- **PA-Q5 — One-way riders. Client.** Does any child ride one way only? If so, do they pay less? *Recommend:* same
  price.

## The owner's answers, 11 Dec 2026 (final flags)

- **F1–F7: accepted** as recommended in `docs/remaining-portals.md` §9.
- **F3 changed:** the owner asked whether a notification bell is better than the dashboards' "Needs action" lists, and
  to add it if so. Answer:
  - they do different jobs. The bell reaches the user from any page, and is the only way parents and teachers learn
    of new circulars and decisions, since circulars send no email. "Needs action" is the work queue, cleared by doing
    the work.
  - So both: a bell for every user, carrying the same action items plus events.
- **Income categories (the client, 11 Dec):** only Fees and Others; Others needs a note.
- **SA40 and tracking:** the owner shares the client's details when those steps come.

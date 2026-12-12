# Remaining portals — final requirements (11 Dec 2026, additions 12 Dec 2026)

What the five portals after Release 1 must do: **Accounts, HR, Teachers, Transportation, Parents**, plus
**circulars**, which they share. The owner settled every point from 9 to 11 Dec 2026, some after asking the client.
How each answer was reached is in `docs/remaining-portals-history.md` (history only); where the two differ, this file
wins. The ninth portal, **Store**, is not covered here (blueprint §2).

Everything here is decided. What still needs the client is in §8; the last flags, settled on 11 Dec, are listed in §9.
The features the owner added on 12 Dec 2026, after comparing Raiz with ERPNext, Frappe and Odoo, are in §10.

## 0. Ground rules

- **When.** Next year, after Release 1 (Admission + Fee collection) is live (blueprint §7).
- **Build order**, easiest first, each portal standing on the one before:
  1. Accounts;
  2. HR;
  3. Teachers;
  4. Transportation, then live bus tracking as its own step;
  5. Parents;
  6. Year end and promotion (§10.4), built with the rest so it is ready long before the first year end.

  Online fee payment and the monthly reminder (§10.1) come with Parents. Circulars arrive with Teachers (for teachers) and with Parents (for parents).
- **Wireframe first.** As in Phases 1 and 2, each portal gets a wireframe agreed for the client before it is built.
  The wireframe draws what this file says; it adds nothing this file lacks.
- **Project rules hold in every portal:**
  - every saved record sits behind the 🔒 switch, and the word "edit" never appears;
  - workflow actions are ordinary buttons;
  - money records are insert-only, so a mistake is put right with a new record;
  - documents come from completing a step;
  - deferred work stays deferred;
  - all data access is server-side.
- **Files:** PDF, JPG or PNG, under 2 MB, stored privately like today's documents.

---

## 1. Shared foundations

### 1.1 Roles

Roles are given per institution, and a person with several roles gets all their rights (ADR-040).

| Role | Accounts | HR | Teachers | Transportation | Parents' side |
|---|---|---|---|---|---|
| Super admin | all | all | all | all | all |
| Institution admin (own institution) | all | read-only | all | all | management circulars; contact-detail requests |
| Accountant (own institution) | all, plus today's fee rights | — | — | — | — |
| HR (staff employed by own institution) | — | all | — | — | — |
| Academic coordinator (own institution) | — | adds teachers' leave only | all | — | academic circulars |
| Transport coordinator (own institution) | — | — | — | all; sees only the transport amount of a change | transport requests |
| Teacher / class teacher | — | — | own login (§4.6, §4.7) | — | leave requests (class teacher) |
| Parent | — | — | — | — | own family only (§6) |

The admission officer and today's roles keep their Release 1 rights.

### 1.2 People and logins

**Staff**
- **One staff list for the group,** with one record per person, kept in HR. Each person is **employed by one
  institution**, which pays them. They may hold roles in either institution or both.
- **A login is part of the staff record** (its Access part). Roles are given there by the same people who may give
  them today (ADR-040). The teacher role is given by the coordinator when they add someone to the teachers list (§4.1).
  Giving a first role emails the person an invitation.
- **Every login belongs to a staff record.** A database rule enforces it. The super admin (the developer's account)
  and parents are the exceptions.
- **Making a staff member inactive** ends their login the same moment, and takes them off the teachers list and any
  class-teacher place.
- **At go-live of Release 1** the real staff are invited from Masters, as today. When HR arrives:
  - each existing login is joined to its new staff record once, on a screen the owner checks;
  - today's class-teacher names in Masters are joined the same way;
  - the "every login has a staff record" rule switches on.
- **Drivers and bus supervisors** are not staff and have no login.

**Parents**
- **One login per family,** for one parent: the primary contact's email on the admission form. The office can
  change it.
- **Siblings** are joined into one family, so one login sees every child (blueprint D1).
- **A family's access to a child ends** when the child is withdrawn or completes school.

### 1.3 Parent invitations and email

**When and who.**
- The system invites automatically when a child's admission is **approved**, if the family has no login yet. The
  invitation goes with the admission letter email: one mail, not two.
- A sibling joins the existing family login, and no new invitation is sent.
- The office (super admin, institution admin) can resend an invitation or change the email.
- **At the Parents portal's launch** every current family is invited once, in batches (below).

**Signing in:** email and password. "Forgot password" is self-service, as for staff today.

**Can the school's mail carry it?** Yes, with batching. Mail goes out through the school's Zoho Mail
(`office@raizlearning.ae`), for Supabase's sign-in mails and the system's own. Zoho allows **50–500 external emails
an hour**: a rolling hour, set by the sender's reputation.
- **A normal year is well inside that:** invitations come a few at a time with each approval, and password resets a
  few a week. Receipts and reminders already use the same mailbox.
- **The launch is the one peak:** 800–1,000 invitations at once would hit the limit. They are queued and sent about
  40 an hour, so all are out in about a day. Supabase's own limit on sign-in mails is set to match.
- **Circulars send no email** (§1.7). One notice to every parent would be about 1,000 mails each time.
- **If Zoho's limit ever bites:** Zoho's transactional service (ZeptoMail) takes the sign-in mails. It is paid per
  mail, so it needs the owner's OK. Nothing needs it now.

### 1.4 Staff leave (one model for HR and Teachers)

1. **A leave:**
   - covers one person;
   - runs from one date to another, or is a half day (one date only);
   - is entered on the day, or as soon as known.
2. **Who enters it:**
   - HR or the super admin, for anyone;
   - the **academic coordinator, for teachers** of their institution, daily (they know who is absent).

   Either way it appears in HR.
3. **Only working days count.** A holiday list per institution and year holds weekends, public holidays and the
   school holidays; those days are never leave.
4. **Every leave starts unverified.** HR (or the super admin) verifies it as one of:
   - **Paid — medical:** "valid medical certificate received, copy kept on paper" is ticked. Nothing is uploaded.
   - **Paid — special reason:** the reason is written, clearly.
   - **Unpaid:** HR chooses what it comes off: **total salary**, **allowances** (their sum) or **basic salary**.

   Who verified it, and when, is recorded.
5. **Unverified leaves are a priority item on HR's dashboard.** A leave still unverified when the salary is finalized
   counts as **unpaid from basic**.
6. **A verification can be taken back or changed.** That is how a paid leave becomes unpaid. Once a month's salary is
   finalized, the difference becomes an arrear in the next month (§3.6).
7. **The staff profile shows the year's totals:** days off, of which paid and unpaid. There is no allowance and no
   balance.
8. **Long leave (teachers):**
   - the coordinator ticks "long leave" when entering a teacher's leave;
   - for those dates the teacher's status is **On long leave**, and the coordinator names an **acting class
     teacher**;
   - the teacher returns automatically on the end date;
   - the days still go to HR like any leave.
9. **Teachers see their own leave.** Other staff have no login unless given a role.

### 1.5 Money

- **Fees** stay in whole dirhams (Release 1 rules unchanged).
- **The Accounts portal** keeps amounts in **fils** (bills carry fils, and so does 5% VAT), stored as whole fils,
  never floats.
- **Payroll** is worked out in **fils** too: a day of 5,500 ÷ 30 is 183.33, and the WPS file uses two decimals.
  Salaries themselves are entered in whole dirhams.
- **Insert-only:**
  - a finalized salary month never changes; arrears put things right;
  - an expense or income entry never changes; a mistake is reversed by a new entry.
- **What posts by itself, and what does not** (changed 12 Dec 2026):
  - fee payments taken in the ERP, and those paid by Nomod link (§10.1), arrive in Accounts as income (§2.2);
  - refunds paid in fee collection arrive by themselves, and the accountant checks each at the day close;
  - a salary month arrives as a Salary expense by itself once HR marks it **Paid** (§3.6);
  - a salary advance paid mid-month is still entered by hand (§2.6).

### 1.6 Notifications: the bell and "Needs action"

**The bell**
- Every portal's top bar has a **bell** for every signed-in user, staff and parents alike. It shows a count of unread
  items.
- Opening it lists the items, newest first. Each item opens the page it is about, and opening it marks it read.
- **Things to act on** (the same as the dashboard's "Needs action"):
  - **HR:** unverified leaves, documents expiring, payroll due;
  - **transport coordinator** (and super admin): new transport requests;
  - **class teacher:** new leave requests;
  - **office:** contact-detail requests.
- **Things that happened:**
  - **parent:** a new circular, a leave or transport request decided, a new remark or appreciation about their child;
  - **teacher:** a new teachers' circular, a new remark or appreciation about them.

**"Needs action" on the dashboard**
- The dashboard keeps its "Needs action" list: the same items, as the **work queue**.
- An item leaves it when the work is done (the leave verified, the request answered), not when it is read.
- The coordinator's dashboard also shows **teachers on leave today**.

**How it is built**
- Built simply: items are worked out from the records themselves (unverified leaves, open requests, circulars,
  expiring documents), plus a "read up to" mark per user.
- Nothing is pushed to phones or browsers, and no email is added beyond those already listed.

**Staff document expiry**
- Covers the Emirates ID, passport, visa, work permit and contract end.
- Grey 60 days before, amber at 30, red once expired.
- Shown in HR's bell and on HR's dashboard, with one email to HR at each step.
- Bus and driver documents have **no** expiry dates and so no alerts.

### 1.7 Circulars

**For parents**
- **Posted by:** the institution admin or super admin (shown as **Management**), or the academic coordinator (shown
  as **Academic**).
- **A circular has:**
  - a title and the text;
  - optionally one file (§0) or one link;
  - its **audience**: the whole institution, chosen grades, or chosen divisions;
  - the date posted.
- **What a parent sees:** the circulars whose audience includes any of their children. Newest first, marked "new"
  until opened, filtered by Management or Academic and by child.

**For teachers**
- Posted by the academic coordinator, institution admin or super admin.
- The audience is all teachers of the institution; each teacher sees them in their login.

**For both**
- A posted circular is a saved record behind the 🔒 switch.
- It can be **withdrawn**: hidden from readers, kept in the record. It is never deleted.
- **No email** is sent (§1.3).

---

## 2. Accounts portal

**Who:** the accountant, the institution admin, the super admin. **Each institution keeps its own books**: income,
expenses, categories and balances are entered and shown per institution, and nothing is split between them.

### 2.1 Money accounts
- Cash in hand, each bank account, and card / Nomod, per institution.
- Each has an **opening balance**.
- **Transfers** between them (cash taken to the bank) are neither income nor expense.
- Balances come from these.

### 2.2 Income
- **Payments taken in the ERP** arrive by themselves, with the mode recorded at collection. They are checked at the
  **day close**:
  - per collector and mode: recorded against counted ("Cash 4,200 — counted 4,200");
  - each payment ticked, or **flagged** with a note;
  - a flag shows to the collector and the admins until a receipt cancel or a note settles it;
  - the day is then closed.
- **Income from outside the ERP** is entered by hand:
  - date, amount, received into (account), category, note;
  - **income has two categories only** (the client, 11 Dec): **Fees** (ERP payments, and fees taken outside it) and
    **Others**, where a note is required.

### 2.3 Expenses

| Field | Notes |
|---|---|
| Date | |
| Particular | what was bought |
| Purchased from | |
| Category | §2.4 |
| Paid from | cash, bank, card: one of the money accounts |
| Amount before VAT | |
| VAT applicable | tick; when ticked, VAT = 5% of the amount before VAT, to the fils, correctable to match the bill |
| VAT | 0 when not ticked |
| Total | amount before VAT + VAT |
| Deduction | part of the total that was not paid; with a short reason |
| Extra charges | a cost of this purchase that is not on the bill (e.g. delivery); with a short reason |
| **Net expense** | **total − deduction + extra charges**: the cost counted, and the money that left the account |
| Note | |
| Bill photo | optional |

Example: a bill of 1,000 + 50 VAT = 1,050, of which only 1,000 was paid, plus delivery of 10. The deduction is 50,
the extra charges 10, and the **net expense 1,010**.

### 2.4 Categories
- **Expense categories, per institution,** seeded from the client's list:

  Car Expenses · Car Fuel · Cleaning Items · Electronics - Assets · Finance & Banking · Fitout & Approval ·
  Furniture - Assets · Marketing & Digitalization · Mess · Minor Maintenance · Office Items · PRO Charges · Programs ·
  Refreshments · Refund · Salary · Staff Welfare · Store · Student Transportation · Utilities - Printer ·
  Utilities - Recharges · Utilities - Water & Electricity · Rent · Donation · Miscellaneous

  Raiz Learning Centre's list also has **Raiz Global Expenses**; Raiz Global's has **Raiz Learning Centre
  Expenses**. A cost of the other institution is entered whole by the one that paid it, under that category.
- **Income categories:** Fees and Others only (§2.2); no more are added.
- The accountant can add and rename categories. One already used is switched off, never deleted.

### 2.5 Corrections
Entries are never changed: a wrong one is **reversed** by a new entry, and the right one is entered.

### 2.6 Salary and refunds
(Changed 12 Dec 2026.)
- When HR marks a salary month **Paid** (§3.6), its net total posts by itself as a "Salary" expense, dated the day
  paid, from the account HR chose. The accountant sees the salary sheet behind it, read-only.
- A **salary advance** paid out mid-month is entered by hand, under "Salary", when it is paid.
- Refunds paid in fee collection arrive by themselves under "Refund", and the accountant ticks or flags each one at
  the day close.

### 2.7 Month close
Once a month is closed, nothing dated in it can be added; corrections go in the open month.

### 2.8 Dashboard, filters, reports
- **Dashboard:** income, expense and balance for the day, month and year, with charts.
- **Filters:** day, month, custom dates, category, account.
- **Reports:**
  - income and expense by category per month (a simple profit and loss);
  - balance per account;
  - **VAT summary** (VAT on receipts against VAT on expenses) for whoever files VAT;
  - fees still owed, by age;
  - every list exported to Excel.
- **Combined reports** (12 Dec 2026): the super admin can open every report for one institution or for all of them
  together. Each institution's own reports stay as they are.

### 2.9 Later, and not at all
- **Later:** bank reconciliation (upload the bank statement and match it), budgets per category, recurring expenses,
  a payee list with tax numbers, petty cash.
- **Under review with the client (12 Dec 2026):** whether Accounts keeps full double-entry books after all, with card
  and Nomod settlement, supplier bills, cash over/short and a balance sheet. Until the client answers, the line
  below stands.
- **Not at all:** the statutory books (double entry, VAT return filing, financial statements, e-invoicing). They stay
  with Raiz's accountant, fed by the exports (ADR-024). No Odoo or ERPNext, self-hosted or not.

---

## 3. HR portal

**Who:** HR (staff employed by their institution), the super admin; the institution admin read-only. Built on Frappe
HR's model, simplified.

### 3.1 Staff list and profile
- **The list:** active staff by default, with "Inactive" as a filter. Other filters: institution, department, job
  title.
- **The profile** shows everything below; each part sits behind the 🔒 switch.

### 3.2 The staff record

| Detail | Required? |
|---|---|
| Full name, job title, department, employed by (institution), joining date | required |
| Date of birth, gender, nationality, mobile | required |
| Email | required for a login |
| Emergency contact number | required |
| **Basic salary** and **allowances** (named; types from a short list HR can add to) | required |
| Bank and IBAN | required (the WPS salary file needs them) |
| Contract type, probation end | optional |
| Photo | optional |
| Emirates ID: document, number, expiry | optional, shown as optional; a quiet marker while missing |
| Passport, visa, work permit: document and expiry | optional |
| Contract end date | optional |
| Spouse's Emirates ID (document) | shown as "if applicable" |
| Access: login and roles per institution | §1.2 |

- **No bonus** on the record (§3.6).
- **Job titles and departments** are short lists.

### 3.3 Salary with a start date
A raise or change is a new salary line "from" a month. Past months keep the salary they were paid on.

### 3.4 Leave
As §1.4. HR also keeps the **holiday list** per institution and year. Raiz records the leave taken; it does not apply
the UAE sick-leave pay steps by itself (owner, 12 Dec 2026).

### 3.5 Removing a staff member (leaving)
- HR records the **last working day** and the **reason** (resigned, contract ended, terminated).
- The person becomes inactive after that day (§1.2).
- Their last salary carries any arrears owed either way.
- **Gratuity is not in the system.** UAE law requires it, so it is worked out outside.

### 3.6 Monthly payroll (per institution)
1. **A draft for the month** holds one line per staff member employed by the institution:
   - basic and allowances;
   - unpaid-leave deductions: each unpaid day is the chosen figure ÷ 30, a half day ÷ 60;
   - bonuses, manual deductions, advance recoveries, arrears;
   - **net**.
2. **Before finalizing, HR can:**
   - **Add bonus:** pick staff from the list and enter one amount; each picked person gets it, and each can be
     changed.
   - **Add deduction:** one staff member, an amount, a reason.
   - **Add advance:** one staff member, an amount, and the **months to recover** it (default 1: in full the same
     month; otherwise an equal part each month). It shows in an **Advance** column. The cash paid out for it is entered
     by the accountant by hand, under Salary (§2.6).

   Everything on the draft can be changed until finalizing.
3. **Finalize:**
   - HR presses **Finalize** on the **first working day** of the month, for the month before. The dashboard reminds
     them that morning and lists unverified leaves (§1.4.5).
   - Finalizing makes each person's **payslip** (PDF), the bank's **WPS salary file** and an Excel sheet.
4. **Paid** (added 12 Dec 2026, replacing "finalized counts as paid"):
   - once the bank has sent the salaries, HR presses **Paid**, picks the account the money left and the date
     (today by default);
   - Raiz then posts the month's net total to Accounts as a Salary expense (§2.6);
   - a finalized month not yet marked Paid shows in HR's "Needs action" list.
5. **After finalizing the month is fixed.**
   - Only leave records can still change. A leave verified late or reversed becomes an **arrear**, plus or minus, in
     the next month.
   - A wrong bonus, deduction or advance found later is also put right as an arrear next month, with a reason.
6. **Net is never below 0.** What is left over becomes a minus arrear next month.

### 3.7 Expiry alerts
As §1.6.

### 3.8 Later
- **Attendance from the ZKTeco BioPro SA40:**
  - it pushes each punch to the ERP (ADMS mode); only the school's device serial is accepted;
  - punches never change salary;
  - HR sees who punched when, and a list of "worked day, no punch, no leave" from which a leave is added in one
    click.
- Staff see their own payslips in their login.
- Staff ask for leave in their login.
- Appraisals (blueprint D8).

---

## 4. Teachers portal

**Who:** the academic coordinator, the institution admin, the super admin; teachers in their own login.

### 4.1 The teachers list
- The coordinator adds **any active staff member** from the group's staff list. This gives them the **teacher role**
  in that institution, and an invitation if they have no login.
- Taking someone off the teachers list leaves them on staff and ends any class-teacher place.
- Leaving staff (HR, §3.5) takes them off automatically.
- Only HR removes a person from staff.

### 4.2 Class teachers
- Each division's class teacher is picked from the teachers list on the division, as today.
- A teacher is class teacher of **one** division at most; there are no assistants.
- Removing a division frees its teacher, who stays a teacher.
- A division may have none.

### 4.3 Teacher status
- **Active**, **Inactive**, or **On long leave** (from §1.4.8).
- A teacher on long leave holds no academic role; their division has the acting class teacher until they return.

### 4.4 Coordinator's daily work
- **Enters teachers' leave** (§1.4). The dashboard shows **teachers on leave today**.
- **Appreciations and remarks about a teacher,** each with an optional file. They are kept in the teacher's profile,
  and the teacher sees all of them.
- **Academic circulars** for parents, and **teachers' circulars** (§1.7).
- Sees each student's leave totals.

### 4.5 Parents' leave requests
- They go to the division's class teacher: the acting one during a long leave.
- With no class teacher, they go to the coordinator.

### 4.6 Class teacher's login
- **Their division:** its students, with contact details and parents' names.
- **A student's profile,** without fees, payment details, the child's and parents' identity documents (Emirates ID,
  passport) or the office's notes. Everything else on the record is shown.
- **Approve or reject parents' leave requests.** The parent is emailed the decision.
- **Record absences:** full or half day, with a reason. Approved requests count as approved absences. The total
  shows in the student's profile (coordinator, class teacher, parent). An absence without an approved request emails
  the parent the same day (§10.3).
- **Remarks and appreciations about a student,** each with an optional file. Only class teachers write them.
  Everyone with access to the student's profile sees them, the parent included.
- **Upload report cards** (a PDF per student per term) and **the timetable** (one file per division). The timetable
  stays a file made outside Raiz (client, 12 Dec 2026).
- **Subjects and marks** (§10.5): for the wireframe, final only once the client agrees.

### 4.7 Every teacher's login
Their own leave, the remarks and appreciations about them, and teachers' circulars.

---

## 5. Transportation portal

**Who:** the transport coordinator, the institution admin, the super admin.

- **Per institution.** A physical bus used by both institutions is entered in each, separately, with the same
  details.
- **Every change here can change a student's fees, so the fee rules are strict (§5.5).**

### 5.1 Students who need transport
- A list of every enrolled student marked "transport required". A student joins it on enrolment and leaves it on
  withdrawal, when billing stops too.
- **Filters:** grade, division, area, bus, route, and **not assigned**.

### 5.2 Buses
- **A bus has:**
  - bus number and plate number;
  - **capacity**;
  - **driver:** name and contact, with uploads of the licence, Emirates ID, Mulkiyah and two vehicle photos;
  - **supervisor:** name and contact, with an optional photo;
  - its **routes**.
- **No expiry dates** on any of these.
- **A bus with students on it cannot be removed** until they are moved.
- The record keeps who drove and supervised which bus when (the audit log).

### 5.3 Routes
- **A route belongs to one bus.** It has a name and covers **one or more areas**, and an area can be on several
  routes.
- **A route with students on it cannot be removed** until they are moved.

### 5.4 Placing and moving students
- **Placing:** the coordinator picks a route among those covering the student's area, and the route sets the bus.
- **Other changes:**
  - move the student to another route or bus;
  - remove them from a bus;
  - change their area and their **one pick-up and drop point**;
  - take them off "transport required".
- **A full bus warns,** and the coordinator may go ahead with a reason.

### 5.5 Fee effects
- **Fees change automatically.** The coordinator has no access to fee collection: before saving, they see only the
  transport amount of the change ("+1,520 AED, Nov–Mar"). It is kept in the student's fee activity with who and why.
- **Whole months:**
  - a student added on 25 Oct pays from October;
  - one who stops on 10 Nov pays November and stops from December;
  - an area change takes the new rate from the month of the move.
- **One price per area, both ways.** There is no one-way rate. An area with no price is blocked until Masters has
  one.
- **The month picker** shows the ten billed months (Apr–Jun, Sep–Mar). Months already past are unticked, and
  future months are ticked.
- **Opting out** is for future months only.
- **If the family is left overpaid,** it shows as Overpaid for the officer to carry or refund, as today.
- **An area change prints a new OT card version.** The admission letter changes only before the family's first
  payment (existing rules).
- **Once this portal is live,** transport months and area change only here. Fee collection's student page (screen F2) shows them
  read-only, with a link here.

| What happens | Fee effect |
|---|---|
| Student added mid-year | fee for the ticked months only |
| Student taken off "transport required" | stops from the next month |
| Student's area changed | the new area's rate from the month of the move |
| Parent opts out of a future month | that month unticked |

### 5.6 Adding a student mid-year
1. **Add student:** search by name or admission number.
2. Enter the area and the pick-up / drop point.
3. In the month picker, past months are unticked and the rest ticked.
4. Confirm: the transport total is shown, and the student's fees change by that amount.
5. Place the student on a route (§5.4).

### 5.7 Parents' transport requests
- **One form, three kinds:**
  - **start** (area, pick-up and drop point, from which month);
  - **stop** (from which month);
  - **skip future months**.
- The request goes to the transport coordinator and the super admin, who **accept** or **decline** it. Accepting runs
  the change above.
- The parent is emailed the decision.

### 5.8 Printable list per bus
Students, pick-up points and parents' phones, for the supervisor.

### 5.9 Live bus tracking (the step after this portal)
- **The device:** an Android phone in each bus runs **Traccar Client**, a free, open-source app. It sends the
  position every 10–30 seconds to one address on the ERP, which accepts only the phones registered to buses. A bus
  used by both institutions has one phone linked to both records.
- **Maps** use **OpenStreetMap**, which is free.
- **The coordinator** sees every bus. **A parent** sees only their child's bus, and only during that bus's morning
  and afternoon **trip times**, set by the coordinator.
- **Positions are kept 30 days.**
- **The client provides** the phones and a data SIM per bus (a monthly cost), with each phone on charge in the bus.

---

## 6. Parents portal

**Who:** one parent per family (§1.2), seeing each of their children.

- **Profile:** the child's name, photo, admission number, grade, division and class teacher, and the guardians'
  contacts. Read-only.
- **Change my contact details:** a request to the office (institution admin, admission officer). They update the
  record behind the switch.
- **Fees:**
  - total, pending, and this month's amount due;
  - **Pay now:** a Nomod payment link for the pending amount (§10.1);
  - **payment history**, with each receipt to download.
- **Downloads:** admission letter, ID card, OT card, timetable, report cards.
- **Leave:**
  - the child's absences and leave as the class teacher recorded them;
  - **request leave:** from, to, half day, reason, optional doctor's note (§0);
  - see each request's status, and get an email when it is decided.
- **Transport:**
  - bus, route and pick-up point;
  - **transport requests** (§5.7);
  - the live bus location once tracking exists (§5.9).
- **Remarks and appreciations** from the class teacher.
- **Circulars** (§1.7).

---

## 7. Across portals

- **Year end and promotion** are now planned (§10.4, owner, 12 Dec 2026). This covers class teachers, transport
  placements, buses and the leave year as well as students.
- **One staff list** and **one family per set of siblings** are the two shared records the new portals add
  (blueprint D1, D2). Each has one owner: HR for staff, the office for families.
- **Who owns what:**

  | Thing | Owned by |
  |---|---|
  | Fees | Fee collection |
  | Transport months and area | Transportation, fees follow |
  | Leave | HR (with the coordinator entering teachers') |
  | Student absences | The class teacher |
  | Circulars | Their poster |
  | The books | Accounts |

---

## 8. To ask the client

- **The staff file** (before the HR wireframe): a sample of how Raiz keeps a staff member's details today, either a
  filled-in staff form or a row of their staff spreadsheet, with fictional or blanked data. It checks the details in
  §3.2 (date of birth, nationality, contract type, probation end and so on), which came from the review rather than
  the client. If there is no such file, the owner confirms §3.2 instead.
- **The SA40:** does the device's Comm menu show "Cloud Server Setting" with ADMS, and what firmware is it on? Is
  ZKTeco's BioTime software in use? The owner shares it when attendance comes (§3.8).
- **Tracking:** phones and data SIMs per bus (§5.9). The owner shares it when tracking comes.
- **Nomod** (before Parents is built): an API key from the school's Nomod account, and a webhook set up in Nomod's
  settings for completed payments (§10.1).
- **Leaving certificate:** a sample of the TC the school issues today (§10.6).
- **Subjects and marks:** whether the client wants marks in Raiz at all, and if so the grading scale and how
  internal marks combine with the term exam (§10.5).
- **Salary advances:** should an advance also post to Accounts by itself when HR records it as paid?

## 9. The final flags, settled 11 Dec 2026

All accepted as recommended; each now stands in the text.

| Flag | Decision | Where |
|---|---|---|
| F1 | payroll worked out in fils; salaries entered in whole dirhams | §1.5 |
| F2 | the accountant enters a salary advance by hand, under Salary, when paid | §2.6, §3.6 |
| F3 | a **bell** for every user, alongside the dashboards' "Needs action" lists | §1.6 |
| F4 | the staff record as listed; bank and IBAN required for the WPS file | §3.2 |
| F5 | contact-detail requests go to the institution admin and the admission officer | §6 |
| F6 | parents are invited at approval, with the admission letter email | §1.3 |
| F7 | the class teacher does not see fees, payment details, identity documents or the office's notes | §4.6 |
| F8 | launch invitations queued at about 40 an hour | §1.3 |

## 10. Added on 12 Dec 2026

The owner compared Raiz with ERPNext, Frappe Education, Frappe HR and Odoo, and added these. Left out on purpose:
gratuity (§3.5), the UAE sick-leave pay steps (§3.4), the VAT return (stays outside for now), expiry alerts for buses
and drivers (they are contractors, §1.2), a timetable builder (§4.6) and a fixed-asset register.

### 10.1 Online fee payment by Nomod link
- Each family's fee page, and the parents' portal (§6), has **Pay now**: a Nomod payment link for the pending
  amount, made through Nomod's API with the family's reference on it.
- When Nomod reports the payment complete (its webhook), Raiz records it as a Nomod payment, pays the oldest term
  first as at the counter, and emails the receipt. Nomod's report carries its fee, so Accounts knows the net amount
  that will arrive.
- A payment Raiz cannot match to a family goes to a "To check" list for the officer; nothing is guessed.
- Each webhook is checked for Nomod's signature and recorded once, however often Nomod retries.

### 10.2 Monthly fee reminder (28th)
- On the **28th of every month**, Raiz emails every family with a pending amount: what is due, per child, and the
  Nomod link to pay it.
- Families with nothing pending get nothing. Every email sent is logged on the family's record.
- The manual reminder (P2.8) stays for one-off reminders. WhatsApp stays deferred.

### 10.3 Absence alert
- When the class teacher records an absence that has no approved leave request, the parent gets an email the same
  day, and it shows in their portal.

### 10.4 Year end and promotion
The deferred plan (`docs/deferred-items.md`, Promotion) is now in scope and built with the portals, so it is ready
before the first year end on 31 March 2028:
- pick a grade or division and move it up to the next grade, leaving out students held back or leaving;
- a new fee plan from next year's structure (re-registration rate, no registration fee), with sibling eligibility
  checked again;
- students who leave become **Alumni**;
- class teachers, transport places and the leave year roll over to the new year.

### 10.5 Subjects and marks (wireframe first; final after the client agrees)
The client keeps most academics outside Raiz, so uploading report-card PDFs stays. For the wireframe:
- the class teacher sets their division's **subjects**;
- **internal (CE) marks** per subject each month;
- **end-of-term exam marks** per subject;
- Raiz **prints the report card** from these marks.

### 10.6 Leaving certificate (TC)
- When a student is marked Withdrawn or Completed, the office can generate a **leaving certificate**: numbered,
  versioned and printed like the other documents.

### 10.7 Health record in the student's profile
- A **health** section in the student's profile: conditions, allergies, medication and notes, starting from the
  medical answers on the admission form.
- The office keeps it, behind the switch. The class teacher sees it (§4.6), and the parent sees it read-only and can
  ask the office to change it (§6).

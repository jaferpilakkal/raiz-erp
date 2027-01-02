# Remaining portals — final requirements (11 Dec 2026, additions 12 Dec 2026)

What the five portals besides Release 1 (Admission + Fee collection) must do: **Accounts, HR, Teachers, Transportation, Parents**, plus
**circulars**, which they share. The owner settled every point from 9 to 11 Dec 2026, some after asking the client.
How each answer was reached is in `docs/remaining-portals-history.md` (history only); where the two differ, this file
wins. The ninth portal, **Store**, is needed too, but the client settles its details later (the owner, 14 Dec 2026); it
stands alone, so nothing here waits for it.

Everything here is decided. What still needs the client is in §8; the last flags, settled on 11 Dec, are listed in §9.
The features the owner added on 12 Dec 2026, after comparing Raiz with ERPNext, Frappe and Odoo, are in §10. Accounts
(§2) was rewritten the same day for full books, and its open points were settled by the owner on 13 Dec 2026 (§2.15).

> **18 Dec 2026:** the owner's answers to the data relations audit (`docs/audits/data-relations-2026-12.md` §10.1) and
> ADR-048 (the two institutions are separate in everything) override this file where they differ.

## 0. Ground rules

- **When.** All are part of one handover, **by 3 January 2027** (the owner, 13 Dec 2026; ADR-045). None waits for Release
  1, its sign-off or next year. A portal is built as soon as its drawing is approved and merged into `main` when it is
  finished; two can be built at the same time when neither changes the other's tables.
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
- **All drawings first** (the owner, 14 Dec 2026): Teachers, Transportation, Parents and year end are drawn before HR is
  built, checked against each other and against Accounts and HR, then built one by one in the order above. Building
  Accounts goes on meanwhile. A change found later changes these notes and every drawing it touches together.
- **How each portal is worked** (the owner, 13 Dec 2026):
  1. the written summary is confirmed with the owner before a wireframe is drawn;
  2. work stops at the wireframe until the owner approves it, and again when the portal is complete;
  3. a design question is checked against the owner's notes, this plan and how Odoo, ERPNext and Zoho handle it before
     it is answered.

  The Accounts wireframe was approved by the owner on 13 Dec 2026, who then asked for building to start at once
  (ADR-043). The HR wireframe, `docs/wireframes/raiz-hr-wireframe.html` v1.0, has their answers (§3.10 to §3.13); they
  approved it on 14 Dec 2026 (v1.1 corrects what the check of all the drawings found). Teachers, Transportation, Parents,
  and Re-registration and year end (v1.0) were drawn and approved on 14 Dec 2026 too; what was settled while drawing them
  is in §11. On 19 Dec 2026 the owner approved the versions that carry the answers of 18 Dec: Accounts v1.2, HR v1.2 and
  v1.1 of the other four (`docs/audits/agreed-2026-12.md`). How a change in one portal reaches the others is `docs/blueprint.md` §5.
- **Project rules hold in every portal:**
  - every saved record sits behind the 🔒 switch, and the word "edit" never appears;
  - workflow actions are ordinary buttons;
  - money records are insert-only, so a mistake is put right with a new record;
  - documents come from completing a step;
  - deferred work stays deferred;
  - all data access is server-side;
  - every screen looks like the rest of Raiz ERP, from its wireframe on: the "New portal checklist" in
    `docs/design-system.md` (the owner, 13 Dec 2026, ADR-044).
- **Files:** PDF, JPG or PNG, under 2 MB, stored privately like today's documents.

---

## 1. Shared foundations

### 1.1 Roles

Roles are given per institution, and a person with several roles gets all their rights (ADR-040).

| Role | Accounts | HR | Teachers | Transportation | Parents' side |
|---|---|---|---|---|---|
| Super admin | all | all | all | all | all |
| Institution admin (own institution) | all | read-only, salaries included; enters teachers' leave as the coordinator does | all | all | management circulars; contact and health requests; re-registration (§10.4) |
| Admission officer (own institution) | — | — | — | reads a student's transport | contact and health requests; re-registration; online payments to match (§10.1) |
| Accountant (own institution) | all, plus today's fee rights | — | — | — | — |
| HR (staff employed by own institution) | — | all | — | — | — |
| Academic coordinator (own institution) | — | adds teachers' leave, fills in teachers' appraisals (§3.11); no salaries | all | — | academic circulars |
| Transport coordinator (own institution) | — | — | — | all; sees only the transport amount of a change | transport requests |
| Teacher / class teacher | — | — | own login (§4.6, §4.7) | — | leave requests (class teacher) |
| Parent | — | — | — | — | own family only (§6) |

Everyone keeps their Release 1 rights, with one exception (stage 2): a child's medical details (Health) are changed by the
admission officer and the institution admin, no longer by the academic coordinator, who reads them.

**"The office"** in this file means the admission officer and the institution admin of the child's institution (after a
move, the first institution's too: the owner, 18 Dec 2026, Q18), and the super admin.

### 1.2 People and logins

**Staff**
- **One staff list for the group,** with one record per person, kept in HR. Each person has **one employer at a time**: an
  employment kept by that institution's HR, which pays them; a move to the other institution or a re-hire starts a new
  employment and keeps the history (the client and the owner, 18 Dec 2026; ADR-049). They may hold roles in either institution or both.
- **Adding someone to staff** is HR's or the super admin's, and asks for no role. Without a role a person has no login
  unless HR invites them to one from their profile, which opens only My page (ADR-049). Taking off a person's last role
  leaves that login.
- **A login belongs to the person,** never to an institution, and is shown in the staff record's Login and roles part (ADR-049).
  Roles are given there, per institution, by the same people who may give them today (ADR-040): the super admin, and the
  institution admin in their own institution. Many people can hold the same role, and one person can hold several.
  Giving a first role emails the person an invitation. Whoever has left cannot be given a role.
- **The login has the record's name and email.** HR corrects them on the profile, and the sign-in email changes with the same
  save. An admin's sign-in email is changed only by somebody who could make that admin, or by themselves (ADR-049).
- **Teacher is a role like the others.** It can be given in two places, with the same result: in the Login and roles part, or by
  the coordinator adding the person to the teachers list (§4.1); either way the role is given in that institution. A job
  title such as "Teacher, Science" gives no role.
- **Every login belongs to a staff record.** A database rule enforces it. The super admin (the developer's account)
  and parents are the exceptions.
- **When a person's employment ends,** their login ends the same moment, and they come off the teachers list and any
  class-teacher place. A move to the other institution keeps the login; the old institution's roles are taken off unless
  its admin keeps them (ADR-049).
- **At go-live of Release 1** the real staff are invited from Masters, as today. When HR arrives:
  - each existing login is joined to its new staff record once, on a screen the owner checks;
  - today's class-teacher names in Masters are joined the same way;
  - the "every login has a staff record" rule switches on. A login that is left over waits in HR Setup until it is joined to a
    record without a login.
- **Drivers and bus supervisors** are outside staff and have no login; a school employee among them is on the staff list
  with no role (the owner, 18 Dec 2026, Q3).

**Parents**
- **One login per family,** for the student's email: the form's required email (the owner, 18 Dec 2026, Q12). The
  office can change it.
- **Siblings** are joined into one family, so one login sees every child whose form gives its email (blueprint D1).
  Siblings with different emails have a login each, and the office can add a child to a login. Before approval the
  officer sees a flag and asks the parent which it is to be (the owner, 30 Dec 2026).
- **A parent who is also staff** has two logins, even with one email (the owner, 18 Dec 2026, Q2).
- **When a child leaves** (the owner, 14 Dec 2026): leave, transport and circulars stop on the leaving day. Fees and documents stay open to
  the parent until nothing is owed either way; then the child is no longer shown, and a family with no other child
  loses its login. The leaving certificate (§10.6) is also emailed, once nothing is owed (Q42 B), because the child is then no longer shown.

### 1.3 Parent invitations and email

**When and who.**
- The system invites automatically when a child's admission is **approved**, if no login has the form's email yet. The
  invitation goes with the admission letter email: one mail, not two.
- A sibling whose form gives the same email joins that login, and no new invitation is sent (§1.2).
- The office can resend an invitation or change the email.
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
   - HR, for its own institution's employments (ADR-049), or the super admin;
   - the **academic coordinator** or the institution admin, **for teachers** of their institution, daily (they know who is
     absent).

   Either way it appears in the employing HR, on the person's current employment (ADR-049).
3. **Only working days count.** A holiday list per institution holds public holidays and the
   school holidays; those days, and every Saturday and Sunday, are never leave. The same list serves students' absences (the owner, 18 Dec 2026, Q19).
4. **Every leave starts unverified.** The employing HR (or the super admin) verifies it as one of:
   - **Paid — medical:** "valid medical certificate received, copy kept on paper" is ticked. Nothing is uploaded.
   - **Paid — special reason:** the reason is written, clearly.
   - **Unpaid:** HR chooses what it comes off: **total salary**, **allowances** (their sum) or **basic salary**.

   Who verified it, and when, is recorded.
5. **Unverified leaves are a priority item on HR's dashboard.** A leave still unverified when the salary is finalized
   counts as **unpaid from basic**.
6. **A verification can be taken back or changed.** That is how a paid leave becomes unpaid. Once a month's salary is
   finalized, the difference becomes an arrear in the next month (§3.6).
7. **The staff profile shows the year's totals** (the employing institution's school year, from its own dates: April to
   March today; the owner, 18 Dec 2026, Q10): days off, of which paid and unpaid. There is no allowance and no balance.
8. **Long leave (teachers):**
   - "long leave" is ticked when a teacher's leave is entered. When HR enters it, the coordinator's Needs action asks for
     the acting class teacher;
   - for those dates the teacher's status is **On long leave**, and the coordinator names an **acting class
     teacher**;
   - the teacher returns automatically on the end date;
   - the days still go to HR like any leave.
9. **Teachers see their own leave.** Other staff have no login unless given a role, or invited from HR to a login that
   opens only My page (ADR-049).

### 1.5 Money

- **Fees** stay in whole dirhams (Release 1 rules unchanged).
- **Accounts keeps full books** (two sides to every entry; §2), chosen by the owner on 12 Dec 2026.
- **The Accounts portal** keeps amounts in **fils** (bills carry fils, and so does 5% VAT), stored as whole fils,
  never floats.
- **Payroll** is worked out in **fils** too: a day of 5,500 ÷ 30 is 183.33, and the WPS file uses two decimals.
  Salaries themselves are entered in whole dirhams.
- **Insert-only:**
  - a finalized salary month never changes; arrears put things right;
  - an expense or income entry never changes; a mistake is reversed by a new entry.
- **What posts by itself, and what does not** (changed 12 Dec 2026):
  - fee payments taken in the ERP, and those paid by Nomod link (§10.1), arrive in Accounts as income (§2.6);
  - refunds paid in fee collection arrive by themselves, and the accountant checks each at the day close;
  - a salary month arrives as a Salary expense by itself once HR **finalizes** it, and leaves the bank once they mark it
    **Paid** (§3.6);
  - a salary advance starts in HR (**Add advance**, §3.6) and shows on the accountant's list as an advance to pay out;
    the accountant records the account it was paid from, so the staff member owes it until payroll takes it back
    (§2.5; changed with full books, 12 Dec 2026);
  - card, Nomod and cheque money waits until it is settled into the bank (§2.6).

### 1.6 Notifications: the bell and "Needs action"

**The bell**
- Every portal's top bar has a **bell** for every signed-in user, staff and parents alike. It shows a count of unread
  items.
- Opening it lists the items, newest first. Each item opens the page it is about; opening one marks it and everything older read. (A circular's own "new" goes when it is opened, §1.7.)
- **Things to act on** (the same as the dashboard's "Needs action"):
  - **HR:** unverified leaves, documents expiring, payroll due, appraisals due or ready to finish (§3.11);
  - **academic coordinator:** appraisals to fill in, a class without a class teacher, an acting class teacher to name, and the
    leave requests of a class that has no teacher or whose teacher is away that day;
  - **transport coordinator** (and super admin): new transport requests, students not assigned, a new address saved by the
    office for a child on the bus;
  - **class teacher:** new leave requests;
  - **accountant:** salary advances to pay out and finalized salaries to pay (§3.6);
  - **super admin:** a day counted with a cash difference, to close (§2.8);
  - **office:** contact and health requests, online payments to match (§10.1), re-registration answers to approve.
- **Things that happened:**
  - **parent:** a new circular, a leave or transport request decided, a new remark or appreciation about their child,
    an absence recorded without an approved request (§10.3), a new report card, a contact or health request answered,
    the monthly fee reminder (§10.2), re-registration opened or approved (§10.4);
  - **HR:** a salary advance paid out, a month's or a last salary paid;
  - **teacher:** a new teachers' circular, a new remark or appreciation about them;
  - **every staff member with a login:** a new salary slip, a finished appraisal, a warning (§3.13).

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

(Rewritten 12 Dec 2026: the owner chose **full books** after asking the client (ADR-042). Agreed with the owner on
12 and 13 Dec; §2.15 lists the last answers.)

**Who:** the accountant, the institution admin, the super admin. **Each institution keeps its own books**; the super
admin can also see them combined (§2.12).

### 2.1 How it works
- **Every entry has two sides** that are always equal: where the money or value went, and where it came from. The
  accountant never types debits or credits. They pick what happened on a plain form ("expense paid in cash",
  "bill to pay later", "money taken to the bank"), and Raiz writes both sides.
- **Two layers of work:**
  1. **Record what happened.** Fee payments, refunds, cancelled receipts and salaries arrive by themselves; the
     accountant enters everything else.
  2. **Check it against the real money.** Cash is counted at the day close (§2.8); card, Nomod and cheque money waits
     until it reaches the bank and is settled (§2.6); each bank account is matched to its statement at month end
     (§2.9).
- **Every book is kept separately:** each money account, each person and supplier owed, each income and expense
  category. A report's "cash" is all the money accounts added together, each listed underneath.
- **Self-check:** all the lines in the books always add up to zero; the trial balance (§2.12) shows it, and a
  database rule refuses an entry whose two sides differ.

### 2.2 When things count
- **Everything counts on its payment date** (the owner, 1 Jan 2027, in place of the bill-date rule of 12 Dec). A bill not paid yet is a payable, not
  an expense; the part of a bill that is paid is the expense of that day. The dashboard counts so since release 2, and the profit and loss since
  release 3: its **Basis** is **Payment date**, as it opens, or **Invoice date**. The VAT summary stays on the invoice date.
- **Fees count when paid**, on the payment's date (the owner, 12 Dec). A fee recorded late, for a day or month already
  closed, counts on the day it is recorded and is marked "late" (the owner, 13 Dec). Fees still owed stay in Fee
  collection's "fees owed" list, not in the books, so the same debt is never shown twice.
- **By invoice date**, a supplier bill is an expense on the day it is billed, even if paid later, and income billed to someone else (a hall
  rental) is income on the day it is billed. Until paid, each sits under Receivables & payables (§2.5).
- **Two dates on every income and expense** (the owner, 1 Jan 2027, ADR-066): the **payment date**, when the money moved, and the
  **bill (or invoice) date**, which starts equal to it. A bill of a closed month counts by invoice date on the first day of the first
  open month. An entry made before this has one date, which stands for both.
- **Salary counts on the day it is paid**, like everything else; by invoice date it counts in the month worked (the owner, 13 Dec): September's
  salary is a September expense, whether the bank sends it on 30 September or 1 October. After an advance, the full salary is the expense on
  payday and what is taken back is a plus under Other transactions (the owner, 1 Jan 2027). From Finalize until Paid it stands on the
  owed list as **Salaries to pay** (§2.6).
- **VAT paid to the government is an expense** on the day it is paid (the owner, 1 Jan 2027).
- **A move of money is not income or expense:** cash taken to the bank, a payout settled, a deposit paid, money lent
  to a person and returned.

### 2.3 The accounts list (per institution)
Raiz sets these up; the super admin adds the institution's own (each bank account, each petty-cash box). Plain names
are shown everywhere; the accounting group is shown only in the reports.

| Group | Accounts |
|---|---|
| **Money** | Cash in hand · each bank account · Petty cash (one per box, if used) |
| **Pending settlement** | POS · Nomod (counter and payment link) · Cheques · Unmatched |
| **Owed to the school** | Customers (one per customer) · Advances to people (one per person: a director's or staff member's personal use, salary advances) · Due from the other institution · Deposits paid (Ejari, DEWA, a supplier's deposit) · Prepaid expenses (rent paid ahead) · VAT receivable |
| **Owed by the school** | Bills payable (one per supplier) · People to repay (one per person: a bill they paid for the school) · Deposits held (one per vendor, staff member or other person who gave one) · Due to the other institution · Salaries payable (one per salary run) · VAT payable |
| **School's own money** | Opening equity (Retained earnings are worked out for the reports, never posted, §2.11) |
| **Income** | Income categories, a list per institution like the expense categories: Fees and Others (a note is required) are Raiz's own, and more are added in Setup (the owner, 18 Dec 2026, overriding the client's "no more are added" of 11 Dec). Fees can be renamed but never switched off: Fee collection posts to it. |
| **Expenses** | The client's categories (§2.4) · POS & Nomod charges · Bank charges · Cash over/short · VAT difference (VAT paid or refunded, more or less than the books say, §2.5) |

### 2.4 Expense categories
- **Per institution,** seeded from the client's list:

  Car Expenses · Car Fuel · Cleaning Items · Electronics - Assets · Finance & Banking · Fitout & Approval ·
  Furniture - Assets · Marketing & Digitalization · Mess · Minor Maintenance · Office Items · PRO Charges · Programs ·
  Refreshments · Refund · Salary · Staff Welfare · Store · Student Transportation · Utilities - Printer ·
  Utilities - Recharges · Utilities - Water & Electricity · Rent · Donation · Miscellaneous

- **Raiz Global Expenses / Raiz Learning Centre Expenses** are replaced by "Due from the other institution" (§2.7,
  case 4; the owner, 13 Dec 2026). That leaves 25 categories from the client's list, plus the four Raiz needs: POS
  & Nomod charges, Bank charges, Cash over/short, VAT difference.
- Electronics and Furniture stay expense categories: there is no fixed-asset register (§10). The outside accountant
  can spread a large one with an adjustment entry (§2.10).
- The accountant can add and rename categories behind the 🔒 switch. One already used is switched off, never deleted.

### 2.5 What the accountant enters
Each is a plain form; the two sides Raiz writes are shown under it before saving.

The **Add** button groups the forms by what the accountant means to do (the owner, 18 Dec 2026, replacing Money out /
Money in of 12 Dec; the way Zoho Books, Xero and QuickBooks put sales and expenses apart from other money). Income and
Expenses come first and stand out; Other transactions are second; VAT and Accounting adjustments sit apart (VAT in a
group of its own, the client, 18 Dec 2026). Every form's name
starts with a verb; its entries are listed under the name of what happened ("Pay a bill" makes "Bill payment"):
Income received · Income to collect · Owed income received · Expense · Bill · Bill payment · Person repaid · Money back
from supplier · Transfer · Money given to a person · Money back from a person · Deposit paid · Deposit back · Deposit
taken · Deposit returned · Paid for the other institution · VAT paid · VAT refund received · Adjustment entry, in the
menu's order.

| Group | Forms |
|---|---|
| **Income** · money earned by the school | Receive income · Record income to collect later · Receive income owed |
| **Expenses** · school costs and purchases | Record an expense · Record a bill to pay later · Pay a bill · Repay a person · Get money back from a supplier |
| **Other transactions** · transfers, deposits, money lent and paid back | Transfer between accounts · Give money to a person · Get money back from a person · Pay a deposit · Get a deposit back · Take a deposit · Return a deposit · Pay for the other institution |
| **VAT** · settling VAT with the government, after the return is filed | Pay VAT to the government · Receive a VAT refund |
| **Accounting adjustments** · manual changes to the books | Make an adjustment entry (super admin only) |

Not on Add, each on its own screen: settling a payout (Pending settlement, §2.6), bank charges and interest (Month close, §2.9),
Reverse (Entries), opening balances (Settings). Rare cases with no form (paying a supplier in advance, giving back income
other than a fee) are an adjustment entry.

"A person" is a staff member or a director. Directors are on no other list, so the super admin adds each one once in
setup, by name only, with no login (§2.13). A director taking money and paying it back is what Zoho Books calls
owner's drawings and owner's contribution; here it stays as Give money to a person and Get money back from a person.

| Form | What it records |
|---|---|
| **Record an expense** | Payment date and bill date · particular · supplier · category · paid from (a money account, or a person who paid with their own money: what they owe the school from Give money to a person is taken off first, never a salary advance or an opening debt, and the rest goes to People to repay; the owner, 18 Dec 2026) · amount · VAT 5% (correctable to match the bill) · deduction with reason · extra charges with reason · **net expense** · note · attachment. The rules of the client's sheet stay: net = before VAT + VAT − deduction + extra, and that is what leaves the account. VAT goes to VAT receivable, so the category counts the net expense less the VAT. VAT that cannot be reclaimed: the tick is left off and the whole amount is the expense. |
| **Record a bill to pay later** | The same fields, plus supplier, bill number and due date; no "paid from". The expense counts on the bill date; the bill sits in Bills payable. |
| **Pay a bill** | One or more open bills of a supplier, the amount (all or part), the account and date. |
| **Receive income** | Date · income category · amount before VAT · VAT applicable (the same tick as on expenses; the VAT goes to VAT payable) · received into · note (required for Others; Fees means fees taken outside Raiz, which never reach the student's fees). |
| **Record income to collect later** | Customer, income category, date, amount before VAT, VAT applicable (as above), due date, note. Counts as income on its date; the total with VAT sits in Customers. |
| **Receive income owed** | One or more open items of a customer, the amount, the account and date. |
| **Transfer between accounts** | From one money account to another: cash to the bank, bank to bank, topping up petty cash. Also to the other institution, to settle what is owed between them (§2.7, case 4). |
| **Give money to a person** | A director's or staff member's personal use of cash or the company card: the person, amount, from which account, reason. Goes to Advances to people. A salary advance is not entered here from nothing: HR adds it (§3.6), it waits on the accountant's list as an advance to pay out, and paying it asks only for the account it left from and the date. An advance is never an expense: the expense is the month's pay before the advance comes off, when the month is paid. |
| **Get money back from a person** | The person, amount, into which account. Picking the person shows what they owe now, and the amount cannot be more. Lowers what they owe, however it is paid back. There is no separate people page: who owes what is in the Owed report (§2.12) and on the dashboard (owner, 12 Dec 2026). |
| **Repay a person** | Pays back what the school owes a person who paid an expense (Record an expense, paid by a person): the person, amount, from which account, date. Picking the person shows what the school owes them, and the amount cannot be more. |
| **Pay a deposit / Get a deposit back** | A deposit the school gives: Ejari, DEWA, a supplier's. Not an expense; sits in Deposits paid until it comes back. |
| **Take a deposit / Return a deposit** | A deposit the school is given by a vendor, a staff member or anyone else (the owner, 13 Dec 2026; none from parents): who gave it, what for, amount, account, date. Not income; sits in Deposits held until returned. Returning shows what is held, and the amount cannot be more. A deposit the school keeps is moved to Others by an adjustment entry (§2.10). |
| **Pay for the other institution** | §2.7, case 4; the other institution's accountant sees it to check (audit DR-80). |
| **Get money back from a supplier** | The supplier, the expense category it comes off, amount before VAT, VAT, a note and the credit note's photo; into a money account, or off an open bill of that supplier. The category and VAT receivable go down (the owner, 18 Dec 2026). |
| **Pay VAT to the government / Receive a VAT refund** | After the return is filed outside Raiz (the client, 18 Dec 2026): the months it settles, ticked one by one from the closed months not settled yet (one month, a quarter, or several quarters at once); Raiz shows those months' VAT payable, VAT receivable and the difference; the amount paid or received is **typed as on the return**, whatever the books say; the account, the date, a note and the return's photo. The ticked months are settled whole: their VAT payable and VAT receivable go to nothing, and the gap between the books and the amount typed is the VAT difference (an expense when more is paid, income when less). Including VAT (§2.12), the payment counts as an expense and the refund as income; without VAT, only the VAT difference does. |
| **Make an adjustment entry** | §2.10, super admin only. |

Reverse (any entry made by hand: adds the opposite entry today, the original stays; entries made by Raiz are put right
where they came from) is in Entries.

**The VAT tick works both ways** (the client, 18 Dec 2026), on every form that has it (Record an expense, Record a bill to
pay later, Receive income, Record income to collect later, Pay for the other institution, Get money back from a
supplier): the accountant types the amount before VAT, and Raiz adds 5% for the total; or types the total with VAT, and
Raiz works out the amount before VAT. The VAT can still be corrected to match the bill. On an expense the deduction and
extra charges come after, as on the client's sheet.

**How the build connects it (the lead, 18 Dec 2026, checked against the code).** Each form posts lines that add up to
zero, and every debt is an open item paid off by its own form, as today; what the agreed menu changes underneath:
1. **Direction is the form's own.** Each form says whether money comes in or goes out, no longer read from its group
   (the code reads "in" from the group today, and Other transactions and Expenses now hold both ways).
2. **Two names.** Each form has its verb for Add and the name of what happened for Entries, the dashboard and the
   exports; an entry with nothing typed is named by the second, so it is never stored as "Pay a bill".
3. **Income categories.** Setup keeps them as it keeps expense categories, by type. A name has to be unique only within
   its type, so "Uniforms" can be income and an expense (the database's name rule is per institution today, across
   types: it becomes per type). Receive income and Record income to collect later offer every active income category
   (the second posts to Others today). Fee collection keeps posting to Fees by its key, and bank interest to Others;
   reports and the dashboard already sum by type.
4. **Record an expense, paid by a person.** The same lines as today's "A person paid for the school": the category and
   VAT receivable on one side, the person on the other. What that person owes the school from Give money to a person is
   taken off first; a salary advance, or a debt from the opening balances, never is, since HR takes those back from
   salary by their item. The rest opens in People to repay, which Repay a person pays off. "A person paid for the
   school" is no longer a form; its kind stays in the database for what was entered before.
5. **Get money back from a supplier** is a new kind of entry (a migration adds it): the exact opposite of Record an
   expense, the category and VAT receivable down, against a money account or an open bill of that supplier, never more
   than the bill has left. It can be reversed like any form.
6. **Unchanged:** Pay a bill, Repay a person, Receive income owed, the deposit and person forms, the transfer, Reverse
   (refused once something was paid against the entry), closed months, and who may make an adjustment entry.
7. **Figures including VAT** (the client, 18 Dec 2026). The books stay as they are: each entry still puts its VAT in VAT
   owed or VAT receivable, so both keep growing until a month is settled. The figures shown add the VAT back: an
   entry's VAT lines count with that entry's one income or expense category (a fee with Fees, a refund with Refund, a
   supplier's money back with its category). The sums read lines by entry, by category and month; the reports and
   the dashboard sum by type today, and gain that join. An adjustment entry with VAT across several categories shows
   its VAT on a line of its own; opening balances count in no income or expense. Including VAT, a VAT payment counts
   as an expense and a VAT refund as income; without VAT, only their VAT difference does. The profit and loss calls the
   two choices VAT: Included and Excluded. The trial balance, the
   balance sheet and the profit moved at year end are the books themselves: always without VAT.
8. **The VAT tick both ways.** Typed from the total: before VAT = the total × 100 ÷ 105, rounded to the fils (halves up),
   and VAT = the total less that, so the two always add up to the total typed. The server checks the same sum.
9. **Settling VAT.** Two new kinds of entry and one table (a migration): each settlement names its months, and the
   database lets a month be settled by one entry only, unless that entry is reversed (reversing frees its months). Only
   closed months can be ticked, and a closed month takes nothing new (its trigger), so a settled month's VAT can never
   change. The lines: VAT payable down by what those months owe, VAT receivable down by what they hold, the money
   account by the amount typed, and the gap to VAT difference, a new account Raiz sets up for each institution (it can
   be renamed, never switched off). The opening VAT from Settings counts in the first month. The VAT summary leaves out
   settlement lines and shows which entry settled each month. The gap is settled there and then (the owner, 18 Dec 2026:
   no separate income for what is reclaimed, no adjustment entry for the gap). A cause found later, such as a bill
   never entered, is entered in an open month with its VAT tick off, since the VAT difference already holds its VAT;
   ticked, its VAT would be reclaimed twice.

### 2.6 What Raiz posts by itself ⚙
| Event | Entry |
|---|---|
| **Fee payment** in Fee collection (counter or Nomod link) | Fees income (before VAT) and VAT payable, against the money account for its mode: cash → Cash in hand; account transfer → the bank (with two banks, chosen at the day close); POS → POS; Nomod → Nomod; cheque → Cheques; other → chosen at the day close. |
| **Receipt cancelled** | The opposite entry, dated the day of the cancel, so a closed day never changes. |
| **Refund** paid in Fee collection | Refund (expense) and VAT payable reduced, against the account it was paid from. Checked at the day close. |
| **Salary month, or one person's last salary, finalized** in HR (§3.6) | Salary expense for the month's pay (after unpaid leave and deductions, before advances come off); each advance recovered lowers Owed by that person; the net goes to Salaries to pay. Dated in the month worked: the day of Finalize, or that month's last day when Finalize comes after it (when advances take all of it and that day is closed: the next open day, ADR-066). The accountant sees the salary sheet behind it, read-only. |
| **The same marked Paid** by the accountant, in Receivables & payables (the owner, 1 Jan 2027) | Salaries to pay goes down, and so does each account they pick, on the day paid. No expense: it was counted at Finalize. |
| **Cash difference** at the day close | Cash over/short, with the reason (§2.8). |
| **Settlement** | POS or Nomod goes down by the payments covered, the bank goes up by what arrived, and the gap is a POS & Nomod charges expense. |
| **Paid for the other institution** | The matching entry in the other institution's books (§2.7, case 4). |

**Settling card and Nomod money.** When a payout shows in the bank, the accountant opens **Nomod settlement** or **POS settlement**, picks the
payments it covers (Raiz suggests them by date), and types the amount that arrived and the date. Raiz books the gap
as the provider's fee. A payout that matches nothing, a chargeback, or money the provider holds back goes to **Unmatched** with a note, and stays there until it is sorted. The dashboard shows how long money has waited; it turns red
after a set number of days (default 5).

### 2.7 Cases that will come up
1. **Cheques** (rare; the owner, 13 Dec 2026, in place of "no cheques" of 24 Nov): Fee collection gains a **Cheque**
   mode, built with Accounts. Until then a cheque is recorded as **Other**, with a note. A cheque received waits in
   Cheques and is settled into the bank when it clears. A bounced cheque reverses its payment in Fee collection
   (the receipt is cancelled), so the fee is owed again. Money from a cheque that has not cleared cannot be carried to
   another term or refunded, so its receipt can always be cancelled.
   **A post-dated cheque counts on its own date:** the payment is recorded that day, not when the cheque is handed
   over, so the fee stays owed until then.
2. **Deposits:** one the school gives (Ejari, DEWA, a supplier's) sits in Deposits paid, not an expense; one the school
   is given (a vendor, a staff member, anyone else) sits in Deposits held, not income. Each until it is returned.
3. **Rent paid a year ahead:** counted in full when paid, or spread by month with adjustment entries; the outside
   accountant decides.
4. **One institution paying for the other:** the payer enters **Paid for the other institution** with the other's
   category; Raiz writes "Due from the other institution" in the payer's books and the expense plus "Due to the other
   institution" in the other's books. The institution that owes settles it with a **Transfer** back to the one that
   paid: the money leaves the owing institution's account and waits in the other's Unmatched until its accountant moves it
   with a Transfer from there to the account it reached; both balances go down. Combined reports leave out what they owe each other.
5. **Petty cash:** a small box of cash for daily buying, held by one named person. Each box is its own money account:
   - topped up by a transfer from cash or the bank, which is not an expense;
   - each purchase from it is entered as Record an expense, paid by the box;
   - counted at its own close; a difference goes to Cash over/short with a reason.

   There is none at the start; the super admin adds a box when the school wants one and picks its holder from the directors and the staff (the
   owner, 1 Jan 2027). A box whose holder was typed before that keeps the name until somebody is picked.
6. **A card chargeback, or money the provider holds back:** Unmatched until sorted.
7. **Bank interest or charges** seen only on the statement: added at the bank match (§2.9).
8. **Wrong account picked** (entered as cash, but the bank paid): reversed and entered again.
9. **Personal use by a director or staff member,** of cash or the company card: Give money to a person; paid back by any
   means. Open balances show on the dashboard by person and age.

### 2.8 Day close (each day, per institution)
- **The cash box against the cash book:** the accountant counts all the cash in the box. Raiz shows what it should
  hold: the cash book's balance at the end of the day, which is the morning's balance plus cash received, less cash
  spent, refunded or taken to the bank. Only this difference is booked, so an expense already entered is never
  counted twice, and a purchase somebody forgot to enter shows up the same day.
- **Per collector and mode,** recorded against handed over, to show whose receipts to look at; nothing is booked here:
  - cash handed over against the collector's cash receipts;
  - POS: the card machine's day total against the card receipts;
  - Nomod and account transfer: listed, nothing to count (they are checked when settled or matched).
- **Each payment, refund and cancelled receipt of the day** is ticked, or flagged with a note. A flag shows to the
  collector and the admins until a note or a cancelled receipt settles it.
- **A cash-box difference** needs a reason, and **only the super admin closes such a day** (the owner, 1 Jan 2027, ADR-066). Anybody else's
  count is sent to them as it was typed (**Send to super admin**): their bell and Tasks show it, and the day opens with the
  counts, ticks and reasons filled in. It stays open until they close it, or until a new count matches. On the close Raiz books the
  difference to Cash over/short, so the cash book matches the box from the next day. The admin sees every difference in one list, with who closed the day.
- The open account choices (a second bank, mode Other) are made here.
- **Closed** by the accountant or an admin when the cash matches; a closed day is read-only. Each petty-cash box has the same count.
- **Nothing that moves money can be dated in a closed day** (a database rule, like the month's; the owner, 1 Jan 2027, ADR-066, before it
  only cash): cash, bank, money on its way, an expense a person paid, a salary, an adjustment. A bill or income still owed moves none and
  can be. A cash purchase found later is entered on the day it is found. If that closed day booked a shortage for it, the form's "Paid from" offers
  **Cash difference, 13 Oct** in place of the cash box, up to the amount still open: the purchase takes the place of the
  shortage, and the cash book does not go down twice. **A cash fee recorded late is the same the other way round:** if
  the closed day it was received on booked a surplus, Raiz posts the fee against that surplus ⚙, up to the amount still
  open, and only the rest to Cash in hand, so the same notes are not counted twice. A bank charge found while matching counts on the day it is found, with the bank's own date kept as its invoice date.
- Income counts on the day paid, so a fee paid on Tuesday is in Tuesday's close and Tuesday's count, whatever day the
  money reaches the bank. Cash taken to the bank the next day is a transfer.

### 2.9 Bank reconciliation and month close
- **Bank reconciliation (each bank account, each month):** the accountant types the statement's closing balance, ticks the
  entries the statement shows, and adds what only the statement has (bank charges, interest, a card surcharge) as
  entries. A line the statement does not show yet (a transfer made on the last day) stays unticked and moves to the
  next month's match. An entry made after the month for something its statement already shows (a charge found late) stands under "After"
  the month's last day, and can be ticked there. The month's match is done when the book balance, carried on from the last match,
  equals the statement's. Uploading the statement and matching it by itself comes later (§2.14).
- **Month close** is open once:
  - every day in the month is closed;
  - nothing from the month is left in Unmatched without a note;
  - every bank account is matched for the month;
  - once HR runs the salaries: the month's are finalized, last salaries included, so a salary never meets a closed month.
- Card, Nomod and cheque money still waiting at month end can stay waiting; it is settled in the next month.
- Closed by the accountant or an admin. A closed month is **never reopened**: nothing dated in it can be added, by
  any path (a database rule). A mistake found later is fixed with an entry in an open month that names the one it
  fixes.

### 2.10 Adjustment entries (super admin only)
- For a correction no form covers, usually from the outside accountant at month or year end: a cost in the wrong
  category in a closed month, rent spread by month, a year-end fix.
- The super admin picks two or more accounts and the amount on each side; Raiz refuses it unless the two sides are
  equal. A note is required, it can be dated only in an open month, and it can be reversed like any entry.
- Example: a 2,000 printer saved in May under Office Items, found in August: Electronics - Assets +2,000, Office
  Items −2,000, note "Fix for May printer, per auditor", dated in August.

### 2.11 Year end
- The financial year runs **1 April to 31 March** by default, a setting each institution keeps (the lead, 18 Dec 2026,
  from Q10). The year's profit moves to "Retained
  earnings" by itself on the first day of the new year; nothing to press. The last month of the year is closed like any
  month.

### 2.12 Dashboard and reports
- **Dashboard** (rebuilt on 1 Jan 2027 after the client's own daily sheet; `docs/design/accounts-sheets/README.md`, ADR-066), one institution at a time:
  - **the sheet** of a **Day, Month, Quarter, Term or Year**, with arrows, a picker and Open or Closed: opening balance, Income, Expenses, Other
    transactions, Transfers, closing balance, each for Cash, Bank, Pending settlement and the Total. Opening plus the four rows is the closing, and
    the next day opens with it. Everything counts on its payment date, VAT included;
  - under a day, its **transactions** one by one, filtered by All, Income, Expenses, Other transactions or Transfers; under a longer time, its
    profit and loss by category and a summary by day or by month;
  - **account balances** (cash in hand, petty cash boxes, cash advances by person; bank; Nomod, POS, Cheques, Unmatched). Part of the cash in hand
    can be kept as **reserved cash**, and part of a bank account as **on hold**: an amount, a date and a note behind "Update", on an open day, up to what the
    account holds. It only splits the balance: no total moves, and Day close still counts all of the cash;
  - **other receivables** and **payables**, **fees due by term** (Total, Collected, Due; read from Fee collection, never
    copied), **income by payment mode**, **VAT** paid and collected, and the year's income and expenses month by month;
  - **Tasks** (first when all institutions are shown): salaries and advances to pay, days not closed, a count waiting for the super admin, Unmatched, payouts
    waiting more than 5 days, bills due within 7 days, people's balances open over 30 days, bank accounts not matched and months not closed, entries
    the other institution made here;
  - **Print**: the sheet with its parts on one A4 page where it fits, or a day's filtered transactions. Each print is recorded in the export log.
  For all institutions together the super admin sees the tasks of both; a sheet is one institution's.
- **Reports**, each for any dates and exported to Excel (recorded in the export log):
  - profit and loss, by category and month, by **Basis** (Payment date, as it opens, or Invoice date), with **VAT** Included
    (the default) or Excluded. The categories stand under Income and Expenses, each with its total and, with VAT included,
    "VAT on income" or "VAT on expenses"; then **Net profit** (Net loss when the whole time comes out below zero);
  - balance sheet on a date, account by account: **Assets** (Cash and bank, Pending settlement, Receivables), then
    **Liabilities** and **Equity** (Opening equity, Retained earnings, the year's net profit). Like the trial balance it
    is the books themselves, so the Basis does not change it;
  - trial balance;
  - the book of any account (every line, with a running balance), including the cash book of each money account;
  - owed to and owed by the school, by age (under 30 days, 30–60, over 60);
  - VAT summary: VAT on income against VAT on expenses, by invoice date, for whoever files the return, and which months
    are settled;
  - day close history, with every difference and who closed the day.
- **Combined:** the super admin can open every report for one institution or all together; combined figures leave
  out what the institutions owe each other.
- **Filters:** dates, category, account, person, supplier; on Entries and the profit and loss, **VAT on the expense**:
  All, With VAT (the tick was on) or No VAT (the client, 18 Dec 2026), the totals following it.

### 2.13 Who does what, setup and go-live
- **Accountant and institution admin,** own institution: every form in §2.5 except adjustment entries; day close (with a cash difference the count goes to the super admin, §2.8), bank match, month close; paying out advances and
  salaries; reports; add, rename and switch off categories, customers and suppliers.
- **Super admin:** all of that in both institutions, plus setup (money accounts, petty-cash boxes, directors by name,
  the go-live date, the financial year's start, opening balances), adjustment entries, and closing a day with a cash difference.
- **HR:** posts salary only through Finalize; the accountant presses Paid (§3.6). **Collectors** take fees in Fee collection as today and see their
  own flags. Others: no access.
- **Go-live, per institution:** the super admin sets a go-live date and enters the opening balances on it: each money
  account, deposits paid and held, people's open balances, unpaid bills and owed income, VAT owed or to reclaim. The rest goes
  to Opening balances. Fee payments before the go-live date are not brought in; fees still owed stay in Fee
  collection.
- **Rules:** amounts in fils; entries insert-only (a mistake is reversed); every entry's two sides equal; nothing dated
  in a closed month or before go-live; RLS on with no policies, like every table.

### 2.14 Later, and not at all
- **Later:** uploading a bank statement and matching it by itself; budgets per category; recurring bills; a supplier
  list with tax numbers.
- **Not at all:** a fixed-asset register and depreciation (§10), the VAT return filing (stays outside for now),
  e-invoicing, other currencies (AED only), and Odoo or ERPNext alongside Raiz.

### 2.15 The last answers (the owner, 13 Dec 2026)
1. **Full books** stand; ADR-042 replaces ADR-024 on this point.
2. **Cheques** may come, rarely: a Cheque mode in Fee collection, built with Accounts; a post-dated cheque counts on
   its date (§2.7, case 1).
3. **Deposits:** none from parents; the school may hold one from a vendor, a staff member or anyone else (§2.5).
4. **Financial year:** 1 April to 31 March by default, a setting per institution (§2.11).
5. **One institution paying for the other:** "Owed by the other institution", in place of the two categories (§2.4).
6. **Waiting card or Nomod money** turns red after 5 days (§2.12).
7. **Petty cash:** no box at the start; the super admin adds one when needed (§2.7, case 5).
8. **Income and expenses are shown including VAT** (the client, 18 Dec 2026, replacing "VAT stays out" of 13 Dec):
   income is the money received and expenses the money spent, VAT included, and profit follows; each figure can be
   switched to without VAT. The VAT still sits in VAT owed and VAT to reclaim until the months are settled with Pay
   VAT to the government or Receive a VAT refund (§2.5). Both institutions are registered for VAT.
9. **No check of the legal limit on salary deductions** (§3.6): Raiz does not warn HR above 50% of a month's pay and has
   no consent tick. HR watches both.
10. **VAT on other income:** the same VAT tick as on expenses (§2.5).
11. **A fee recorded late** for a closed day counts on the day it is recorded; **salary** counts in the month worked
    (§2.2, changed by the owner the same day, §3.10).

---

## 3. HR portal

**Who:** HR (staff employed by their institution), the super admin; the institution admin read-only. Built on Frappe
HR's model, simplified.

### 3.1 Staff list and profile
- **The list:** active staff by default, with "Inactive" as a filter. Other filters: institution, department, job
  title.
- **The profile** shows everything below; each part sits behind the 🔒 switch.

### 3.2 The staff record

> Since ADR-049 (18 Dec 2026) these details split between the person (name, Emirates ID, passport, photo, contact, IBAN)
> and the employment, one at a time (employer, job, contract, ministry number, visa, work permit, salary): audit
> §10.4 item 4. The employer is the institution whose HR adds the employment, never chosen.

| Detail | Required? |
|---|---|
| Full name, job title, department, joining date (the employer is the institution whose HR adds them) | required |
| Date of birth, gender, nationality, mobile | required |
| Email | required for a login |
| Emergency contact number | required |
| **Basic salary** and **allowances** (named; types from a short list HR can add to) | required; an allowance can be 0 |
| Bank and IBAN | required (the WPS salary file needs them) |
| Ministry person number (14 digits, on the labour card) | optional until it arrives; needed for the bank file (§3.6) |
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
As §1.4. HR also keeps the **holiday list** per institution, which also serves students' absences (Q19). Raiz
records the leave taken; it does not apply the UAE sick-leave pay steps by itself (owner, 12 Dec 2026). A certified sick
day is paid in full, probation included (owner, 13 Dec 2026).

### 3.5 Removing a staff member (leaving)
- HR records the **last working day** and the **reason** (resigned, contract ended, terminated, moves to the other institution).
- The employment ends after that day and the person becomes inactive, unless they move to the other institution, which
  starts a new employment (§1.2, ADR-049).
- **Their last salary can be finalized on its own** (the owner, 13 Dec 2026), without waiting for the month: the days
  employed ÷ 30, plus a bonus if any, less unpaid leave and deductions, plus or minus arrears, less what is left of an advance. It has its own
  Finalize and Paid, and the person leaves the month's draft. The law gives 14 days after the contract ends (Federal
  Decree-Law 33 of 2021, art. 53); HR's dashboard shows the date.
- **Nothing is deleted.** The record, documents, leaves and salary slips stay, under the "Inactive" filter. HR can take the
  leaving back until the last working day; after it, **Make active again** starts a new employment of the same person,
  with a new joining date (ADR-049), the job and the salary they left with.
- **After a move** HR there sees "Complete the job and salary of …" until both are saved. The login stays; the roles of the institution
  they leave are taken off, with Teacher the class place, unless its admin keeps them.
- What was paid beyond the last working day is money the person owes, in Accounts; before its books start, HR shows it.
- **Gratuity is not in the system.** UAE law requires it, so it is worked out outside.

### 3.6 Monthly payroll (per institution)
1. **A draft for the month** holds one line per staff member employed by the institution:
   - basic and allowances;
   - unpaid-leave deductions: each unpaid day is the chosen figure ÷ 30, a half day ÷ 60;
   - bonuses, manual deductions, advance recoveries, arrears;
   - **net**.
   The current month's draft is open all month, so an advance is added on the day it is agreed.
2. **Before finalizing, HR can:**
   - **Add bonus:** pick staff from the list and enter one amount; each picked person gets it, and each can be
     changed.
   - **Add deduction:** one staff member, an amount, a reason.
   - **Add advance:** one staff member, an amount, and the **months to recover** it (default 1: in full the same
     month; otherwise an equal part each month). It shows in an **Advance** column. HR always starts an advance; it then waits on the
     accountant's list until the cash is paid out (§2.5), and the staff member owes it until payroll takes it back.
     See "A salary advance, start to end" below.

   Everything on the draft can be changed until finalizing.
3. **Finalize:**
   - HR presses **Finalize** on the **last working day of the month**, for that month (the owner, 13 Dec 2026). The
     dashboard reminds them from the 25th and lists unverified leaves (§1.4.5). The money may go out the same day or on
     the 1st of the next month, which is the last day the law allows (MOHRE Ministerial Resolution 340 of 2026, art. 1).
     A leave after Finalize becomes an arrear, like any late one.
   - Before it, Raiz lists what to look at; none of these blocks: unverified leaves, whoever has no ministry number (they
     are left out of the bank file and paid by hand), and **whoever would receive less than 85%** of their pay (the
     owner, 13 Dec 2026; under the same resolution less than that counts as not paid).
   - A month joined or left part-way pays the days employed, ÷ 30.
   - Finalizing is **refused while an advance in it is not paid out** (the owner asked for the block on Paid;
     moved here by the lead, 13 Dec 2026): it fixes the net pay and
     makes the bank file, so it would take back money the person never got. The accountant records the payout, or HR
     removes the advance.
   - Finalizing makes each person's **salary slip** (PDF), the bank's **WPS salary file** and an Excel sheet.
4. **Paid** (added 12 Dec 2026, replacing "finalized counts as paid"; **pressed by the accountant, not HR, since 1 Jan 2027**, the owner):
   - a finalized run stands under **Salaries to pay** in Accounts, Receivables & payables, and in the accountant's bell and Tasks, with the
     last day the law allows. Once the bank has sent the salaries (the same day or the 1st), the accountant presses **Paid**, picks the account the money left (one for the bank file and, when
     somebody is paid by hand, one for that money) and the date
     (today by default);
   - Raiz then takes the money out of that account in Accounts by itself. The month's pay was already counted at
     Finalize, as that month's Salary expense, with each advance recovered off what that person owes (§2.6);
   - HR has no Paid button. Its month reads "to be paid by the accountant", its bell says when it is paid, and its Salaries page lists the
     slips to print for whoever has no email.
5. **After finalizing the month is fixed.**
   - Only leave records can still change. A leave verified late or reversed becomes an **arrear**, plus or minus, in
     the next month.
   - A wrong bonus, deduction or advance found later is also put right as an arrear next month: HR presses **Add arrear**,
     plus or minus, with a reason.
6. **Net is never below 0.** What is left over becomes a minus arrear next month.

**A salary advance, start to end.** There is no separate loans feature: a loan is an advance recovered over more
months, with no interest.

| Step | Who | What Raiz does | In the books |
|---|---|---|---|
| **Add advance** | HR | state **To pay out**; the accountant's bell and Tasks show it | nothing yet |
| **Pay out** | Accountant | asks the account and date; state **Paid out**; HR's bell and the draft show it | the account goes down; **Owed by that person** goes up |
| **Finalize** | HR | takes off this month's part; refused while the advance is still To pay out; state **Recovered** once nothing is left | Salary expense for the month's pay before the advance comes off; **Owed by that person** goes down by the part; the net waits in Salaries to pay |
| **Paid** | Accountant | nothing more on the advance | Salaries to pay goes down, the bank too |

- **Add advance** asks over how many months it comes back and from which month (this one unless HR chooses another).
- HR can remove an advance only while it is To pay out. After that it comes back through payroll, or as Money back from
  a person (§2.5).
- Someone who leaves: the last salary recovers what it can; the rest stays in the Owed report until they pay it back.
- The law (Federal Decree-Law 33 of 2021, Art. 25): recovering a loan needs the worker's written consent and no
  interest, and all deductions together may not pass 50% of the wage. Raiz checks neither (§2.15); HR
  does.

### 3.7 Expiry alerts
As §1.6.

### 3.8 Later
- **Attendance from the ZKTeco BioPro SA40:**
  - it pushes each punch to the ERP (ADMS mode); only the school's device serial is accepted;
  - punches never change salary;
  - HR sees who punched when, and a list of "worked day, no punch, no leave" from which a leave is added in one
    click.
- Staff ask for leave in their login.

### 3.9 The owner's last answers (13 Dec 2026, with the approved summary)
1. **Payday.** Finalize on the last working day of the month; the payment may still go out on the 1st of the next
   month (§3.6).
2. **Leaving.** One person's last salary can be finalized on its own (§3.5).
3. **85%.** A small note to HR when someone would receive less than 85% of their pay; it blocks nothing (§3.6).

**For the bank file** Raiz also keeps each person's ministry number (§3.2), the institution's employer number and its
bank's routing code. Banks differ in the file's format, so the client's bank and its empty format are needed before this
part is built (§8).

### 3.10 The two questions of the drawing, answered (the owner, 13 Dec 2026)
1. **The month a salary counts in:** the month worked, "for now" (§2.2, §2.6). It replaces "the month it is paid".
2. **HR's own record:** HR may change it like any other. The super admin watches, and the change log shows who changed
   what.

### 3.11 Appraisals (the owner, 14 Dec 2026)
A simple yearly appraisal, after the manager's part of ERPNext, Odoo and Zoho. Left out: staff scoring themselves,
colleagues' feedback, targets and weights.

1. **Start:** HR picks a staff member and the period. HR's dashboard shows who has had no appraisal for a year, counted
   from the last finished one, or else from joining.
2. **Who fills it in:** the academic coordinator for anyone with the teacher role in their institution; HR for other
   staff; the super admin for HR and the coordinators.
3. **Fill in:** 1 to 5 for each point, what went well, what to improve. Raiz works out the average, to one decimal. HR
   keeps two short lists of points, for teachers and for other staff. The coordinator sees the appraisals they fill in
   and never a salary.
4. **Finish:** HR checks it and presses Finish, or sends it back with a note. Finish makes a PDF, kept in the profile,
   and the staff member sees it in their login (§3.13). A finished appraisal never changes; HR can start a new one, for
   other months or for exactly the same months to put it right, never for months that only partly overlap (30 Dec 2026).
   One that is not finished can be removed.
5. **A raise, if any:** on Finish HR can add the new salary and the month it starts: an ordinary new salary line (§3.3),
   from a month not yet finalized. The appraisal's PDF does not show it.

### 3.12 Warnings (the owner, 14 Dec 2026; "Appraisals and Warnings" on the client's list)
- HR or the super admin adds one: the staff member, the date, the reason and an optional file. It is kept in the profile
  behind the 🔒 switch, and the staff member sees it in their login.
- It changes nothing else: a deduction is added by hand (§3.6).

### 3.13 Salary slip and what staff see in their login (the owner, 14 Dec 2026)
- Finalize makes each person's salary slip (§3.6). Once the accountant presses **Paid**, the staff member sees it in their login, and
  Raiz emails it to whoever has an email address. HR prints it for the others. A last salary's slip is emailed or
  printed, because the login has ended by then (§1.2).
- **My page**, for every staff member with a login: their own salary slips, finished appraisals and warnings, the earlier
  employments' slips too, and the year's leave of the current employment (ADR-049, audit §10.3). Nothing on it can be
  changed, and nobody sees another person's. Remarks and circulars (§4.7) join it with the Teachers portal.

---

## 4. Teachers portal

**Who:** the academic coordinator, the institution admin, the super admin; teachers in their own login.

### 4.1 The teachers list
- **The list is everyone who holds the teacher role in that institution.** Nothing else makes a person a teacher; a job
  title does not.
- The coordinator adds **any active staff member** from the group's staff list. This gives them the **teacher role**
  in that institution, and an invitation if they have no login. An admin giving the role in HR (§1.2), in that
  institution, puts them on the list just the same.
- Taking someone off the teachers list takes the role away, leaves them on staff and ends any class-teacher place.
- Leaving staff (HR, §3.5) takes them off automatically when their employment ends (ADR-049).
- Only HR removes a person from staff.

### 4.2 Class teachers
- Each division's class teacher is picked from the teachers list on the division, as today.
- A teacher is class teacher of **one** division at most in a school year at each institution, an acting place left
  out (the owner, 18 Dec 2026, Q13); there are no assistants. Next year's class can be given while this year's goes on.
- Removing a division frees its teacher, who stays a teacher.
- A division may have none.
- **When the class teacher changes,** waiting leave requests go to the new one, who also sees the earlier absences and
  remarks.

### 4.3 Teacher status
- **Active**, or **On long leave** (from §1.4.8). "Away today" stands beside it on a day of leave. Someone inactive is not on
  the list (§4.1).
- A teacher on long leave holds no class for those dates (the role stays); their division has the acting class teacher until they return.

### 4.4 Coordinator's daily work
- **Enters teachers' leave** (§1.4). The dashboard shows **teachers on leave today**.
- **Appreciations and remarks about a teacher,** each with an optional file. They are kept in the teacher's profile,
  and the teacher sees all of them.
- **Academic circulars** for parents, and **teachers' circulars** (§1.7).
- Sees each student's absences, remarks and report cards on the student's page, as the admission officer and the admins do.
- **On a day a class has no teacher,** or its teacher is away, the coordinator records its absences and answers its leave
  requests. Otherwise nobody could, and no parent would be told (§10.3).

### 4.5 Parents' leave requests
- They go to the division's class teacher: the acting one during a long leave.
- With no class teacher, or on a day the class teacher is away, they go to the coordinator.
- **Approving records the days** as absences with approved leave. A request approved after the absence was recorded turns
  it into an approved one.

### 4.6 Class teacher's login
- **Their division:** its students, with contact details and parents' names.
- **A student's profile,** without fees, payment details, the child's and parents' identity documents (Emirates ID,
  passport), the admission letter (it prints the fees) or the office's notes. Everything else on the record is shown, the health section included (§10.7).
- **Approve or reject parents' leave requests.** The parent is emailed the decision.
- **Record absences:** full or half day, with a reason. Approved requests count as approved absences. The total
  shows in the student's profile (coordinator, class teacher, parent). The parent is told of an absence nobody
  asked leave for (§10.3).
- **Remarks and appreciations about a student,** each with an optional file. Only class teachers write them.
  Everyone with access to the student's profile sees them, the parent included.
- **Upload report cards** (a PDF per student per term) and **the timetable** (one file per division). The timetable
  stays a file made outside Raiz (client, 12 Dec 2026).
- **No marks in Raiz:** the uploaded report card is all (§10.5).
- **No lesson updates** (the owner, 14 Dec 2026): Raiz has no subjects and no subject teachers. Mentoring on the client's list is the remarks
  and appreciations above.

### 4.7 Every teacher's login
Their own leave, the remarks and appreciations about them, and teachers' circulars.

---

## 5. Transportation portal

**Who:** the transport coordinator, the institution admin, the super admin.

- **Per institution,** except the bus: a bus used by both institutions is one record for both (the owner, 18 Dec 2026,
  Q4; ADR-048), with one pick-up order per trip across both institutions' children. Each child's place, area and fee
  stay with its own institution.
- **Every change here can change a student's fees, so the fee rules are strict (§5.5).**

### 5.1 Students who need transport
- A list of every student marked "transport required". A student joins it when the admission is **approved**, before a
  division is given, and leaves it on withdrawal, when billing stops too.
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
- **A new area the route does not cover:** the coordinator picks a new route in the same step.
- **A skipped month** keeps the student's seat.
- **Pick-up order** (the owner, 14 Dec 2026): each student on a trip has an order number, set by the coordinator.
  A route says which trip of its bus it is on; routes on the same trip share the seats and the order (18 Dec 2026, Q4).
- **Pick-up pin** (the owner, 18 Dec 2026, Q15): the parent places it on the map and the coordinator verifies it; until
  then the bus list marks it not verified.

### 5.5 Fee effects
- **Fees change automatically.** The coordinator has no access to fee collection: before saving, they see only the
  transport amount of the change ("+1,900 AED, Nov–Mar"). It is kept in the student's fee activity with who and why, so every
  such change asks for a reason; on a parent's request it is the parent's own note.
- **Whole months:**
  - a student added on 25 Oct pays from October;
  - one who stops on 10 Nov pays November and stops from December;
  - an area change takes the new rate from the month of the move.
- **One price per area, both ways.** There is no one-way rate. An area with no price is blocked until Masters has
  one.
- **The month picker** shows the billed months of that institution's year, from its own dates (the owner, 18 Dec 2026,
  Q10; today the ten months Apr–Jun, Sep–Mar). Months already past are unticked, and future months are ticked.
- **Opting out** is for future months only.
- **If the family is left overpaid,** it shows as Overpaid for the officer to carry or refund, as today.
- **An area change prints a new OT card version.** The admission letter changes only before the family's first
  payment (existing rules).
- **Once this portal is live,** transport months and area change only here. Fee collection's student page (screen F2) shows them
  read-only, with a link here, and so do the student's page (screen 12) and the corrections of an approved form. The one
  exception: the area of a child without transport is set by the office on the student's page.

| What happens | Fee effect |
|---|---|
| Student added mid-year | fee for the ticked months only |
| Student taken off "transport required" | stops from the next month |
| Student's area changed | the new area's rate from the month of the move |
| Parent opts out of a future month | that month unticked |
| Area changed or bus stopped after re-registration | next year changes with it, by itself (the owner, 18 Dec 2026, Q6) |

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
One page for each trip of the bus, both institutions' children together: students in pick-up order, pick-up points and parents' phones, for the supervisor, who has no login. On the coordinator's
screen each student has **Call** and **WhatsApp** buttons (the owner, 14 Dec 2026). **There is no bus attendance.**

### 5.9 Live bus tracking (the step after this portal)
- **The device:** an Android phone in each bus runs **Traccar Client**, a free, open-source app. It sends the
  position every 10–30 seconds to one address on the ERP, which accepts only the phones registered to buses. A bus
  used by both institutions is one record, with one phone (ADR-048).
- **Maps** use **OpenStreetMap**, which is free.
- **The coordinator** sees every bus. **A parent** sees only their child's bus, and only during that bus's morning
  and afternoon **trip times**, set by the coordinator.
- **Positions are kept 30 days.**
- **The client provides** the phones and a data SIM per bus (a monthly cost), with each phone on charge in the bus.

---

## 6. Parents portal

**Who:** the family's login (§1.2), seeing each of its children.

- **Profile:** the child's name, photo, admission number, grade, division and class teacher, and the guardians'
  contacts and the health section (§10.7). Read-only.
- **Change my contact details or health notes:** a request to the office (institution admin, admission officer). They update the
  record behind the switch, or decline with a reason. A phone number or address is changed once, for every child
  of the family; health is each child's own. Only the saving institution's children get new cards; the other's follow when
  its office next saves the child (the owner, 18 Dec 2026, Q17).
- **Fees:**
  - total, pending, and this month's amount due;
  - **Pay now:** a Nomod payment link, for this month or for everything pending (§10.1);
  - **payment history**, with each receipt to download;
  - children in different institutions are paid separately, because each institution keeps its own books.
- **Downloads:** admission letter, ID card, OT card, timetable, report cards, the leaving certificate (§10.6).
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
- **No complaint box and no lesson updates** (the owner, 14 Dec 2026).
- **Next year's re-registration** (§10.4).

---

## 7. Across portals

- **Year end and promotion** are now planned (§10.4, owner, 12 Dec 2026). This covers class teachers, transport
  placements, buses and the leave year as well as students.
- **One staff list** and **one family per set of siblings** are the two shared records the new portals add
  (blueprint D1, D2). Each has one owner: HR for staff (each institution's HR owns its employments; the person is
  shared, ADR-049), the office for families.
- **Who owns what:**

  | Thing | Owned by |
  |---|---|
  | Fees | Fee collection |
  | Transport months and area | Transportation, fees follow |
  | Leave | The employing HR (with the coordinator entering teachers') |
  | Student absences | The class teacher |
  | Circulars | Their poster |
  | The books | Accounts |

---

## 8. To ask the client

- **The staff file** (before HR is built): a sample of how Raiz keeps a staff member's details today, either a
  filled-in staff form or a row of their staff spreadsheet, with fictional or blanked data. It checks the details in
  §3.2 (date of birth, nationality, contract type, probation end and so on), which came from the review rather than
  the client. If there is no such file, the owner confirms §3.2 instead.
- **The salary file** (before payroll is built): the bank's name and its empty WPS file format (§3.6).
- **The SA40:** does the device's Comm menu show "Cloud Server Setting" with ADMS, and what firmware is it on? Is
  ZKTeco's BioTime software in use? The owner shares it when attendance comes (§3.8).
- **Tracking:** phones and data SIMs per bus (§5.9). The owner shares it when tracking comes.
- **Nomod** (before Parents is built): an API key from each institution's own Nomod account (one each, the owner, 18 Dec
  2026, Q14), and a webhook set up in each account's settings for completed payments (§10.1).
- **Leaving certificate:** a sample of the TC the school issues today (§10.6).
- **The admission number from KG 2 to Grade 1:** no longer asked. A child keeps one admission number for life, also
  when moving from Raiz Global to Raiz Learning Centre (the owner, 18 Dec 2026, ADR-048).
- **The leaving certificate while fees are owed:** answered, B (the owner, 23 Dec 2026, Q42): the family gets it only once
  nothing is owed; until then the office prints it (§10.6).
- **Store:** what it must do; the client informs the owner later.

## 9. The final flags, settled 11 Dec 2026

All accepted as recommended; each now stands in the text.

| Flag | Decision | Where |
|---|---|---|
| F1 | payroll worked out in fils; salaries entered in whole dirhams | §1.5 |
| F2 | the accountant enters a salary advance by hand, under Salary, when paid (replaced 12 Dec 2026: with full books an advance is owed by the staff member and recovered through payroll) | §2.5, §3.6 |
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
- The parents' Fees page (§6) has **Pay now**: a Nomod payment link, made through Nomod's API with the family's reference on
  it. The parent pays this month or everything pending (§11). The officer can copy the same link from the student's fee
  account, for a family without a login.
- When Nomod reports the payment complete (its webhook), Raiz records it as a Nomod payment, pays the oldest term
  first as at the counter, and emails the receipt. Nomod's report carries its fee, so Accounts knows the net amount
  that will arrive.
- A payment Raiz cannot match to a family, or one for money already paid at the counter, goes to the officer's list
  **Payments to match**; nothing is guessed. The officer gives it to a student, or it is paid back in Nomod by whoever may
  refund. Until then it has no receipt and is not income.
- When the accountant settles a Nomod payout (§2.6), Raiz fills in the amount from Nomod's own report; the accountant
  checks it.
- Each webhook is checked for Nomod's signature and recorded once, however often Nomod retries.

### 10.2 Monthly fee reminder (28th)
- On the **28th of every month**, Raiz emails every family that has not paid up to the end of that month: what is due, per
  child and per institution, last year's debt included, and a link to their Fees page.
- The others get nothing. Every email sent is logged on the family's record.
- The manual reminder (P2.8) stays for one-off reminders. WhatsApp stays deferred.

### 10.3 Absence alert
- When an absence of the same day is recorded and no leave was asked for, the parent gets an email at once, and it shows in
  their portal. No email while a request for that day waits for an answer.

### 10.4 Year end and promotion
The deferred plan (`docs/deferred-items.md`, Promotion) is now in scope and built with the portals, so it is ready
before the first year end on 31 March 2028.

**Decided** (the owner, 14 Dec 2026):
- **Who moves up is decided by re-registration**, each year, without filling in the whole form again.
- **KG 2 to Grade 1** is a move from Raiz Global to Raiz Learning Centre (which grade comes next, and at which
  institution, is a setting each institution keeps; the owner, 18 Dec 2026, Q9): the same admission number, one for life
  (ADR-048), the re-registration rate, no registration fee. Money still owed for the old year stays with Raiz
  Global.
- **Unpaid fees do not stop a child moving up.** They stay under the old year, where the parent still sees and pays them.

**The plan** (worked out and confirmed by the owner on 14 Dec 2026; drawn in `docs/wireframes/raiz-year-end-wireframe.html`
v1.0, approved the same day):
1. **Open it.** The super admin sets next year's fees in Masters, starting from a copy of this year's. The institution
   admin opens re-registration with a first and a last day, per institution.
2. **Mark who stays.** Every child goes to the next grade unless the coordinator marks "Stays in the same grade".
3. **The parent answers** for each child, after an email and a bell: **Re-register** or **Not coming back** (with the
   reason). The page shows what Raiz already has and next year's fees. The parent changes only what is different:
   contacts, address and area, transport, health, the Emirates ID and the photo.
4. **The office follows up.** A list shows Not answered, Re-registered and Not coming back. The office can send a reminder,
   or answer for a parent who phones.
5. **The admission officer approves,** many at once. Each answer is an ordinary re-registration submission, already filled
   in. Approving rechecks the sibling discount, makes next year's enrolment and fee plan and emails the letter.
6. **The coordinator gives divisions and class teachers** as today, a whole class at a time. The cards are made then.
7. **On each institution's last day of the year** (31 March today, Q10) the old year's enrolments become Completed.
   Children who are not coming back, and those who finish the institution's last grade (Grade 9 today, by the setting of
   Q9), become **Alumni** and get the leaving certificate (§10.6). A child nobody answered for has the old year
   completed like the others and stays on a list, still Active, until the institution admin decides.
8. **Transport** carries over where the area is the same and transport is still wanted; others show as "not assigned".
   Months start fresh from the new year's first month (April today, Q10). Staff leave counts again from zero.

### 10.5 Subjects and marks: not in Raiz
The client does not need marks (the owner, 14 Dec 2026). The class teacher uploads each report card as a PDF (§4.6).

### 10.6 Leaving certificate (TC)
- A **leaving certificate** is made by itself when the office records that a child leaves, and at the year end for children
  not coming back and those who finish the institution's last grade (Grade 9 today, §10.4). No button makes one. It is numbered per institution, versioned and
  printed like the other documents, shown on the student's page and the parent's, and emailed. A child who moves up gets
  none, also from KG 2 to Grade 1. The parent's download and the email come only once the child owes nothing; until then the
  office prints it (the owner, 23 Dec 2026, Q42 B).

### 10.7 Health record in the student's profile
- A **health** section in the student's profile: conditions, allergies, medication and notes, starting from the
  medical answers on the admission form.
- The admission officer and the admins keep it, behind the switch. The class teacher sees it (§4.6), and the parent sees it read-only and can
  ask the office to change it (§6).

## 11. Settled while drawing Teachers, Transportation, Parents and the year end (14 Dec 2026)

These fill gaps the drawings showed. Each stands on its drawing's last screen. The owner approved them with the drawings
on 14 Dec 2026.

| Where | What was settled |
|---|---|
| Teachers | The absence email goes out only for an absence of the same day, and not while a leave request for that day waits. |
| Teachers | A replaced report card or timetable stays in the record; the parent sees the newest. |
| Teachers | On a day a class has no teacher or its teacher is away, the coordinator records its absences and answers its requests. |
| Teachers | Rejecting a leave request asks for a reason, which the parent sees. A wrong absence is removed behind the switch. |
| Teachers | The office's page of a student gets Health, Transport, Absences, Remarks and Report cards. |
| Transportation | Seats are counted for each trip of a bus, over both institutions' children (changed 18 Dec 2026, Q4). |
| Transportation | Every change that moves fees asks for a reason; so does declining a request. |
| Transportation | An area cannot be taken off a route while a student from it rides there. |
| Transportation | A route given to another bus takes its students with it. A newly placed student goes to the end of the order. |
| Transportation | With no signal, the map says since when; a parent sees "No position right now". |
| Parents | A parent pays either **this month** (all that should be paid up to the end of the month) or **everything pending**; no other amount can be typed. This widens §10.1, which says the pending amount, for the families who pay month by month. |
| Parents | Children of the same institution are paid in one payment, with a receipt for each child. |
| Parents | The school carries Nomod's fee; the parent pays exactly what is pending. |
| Parents | The reminder of the 28th (§10.2) goes to families who have not paid up to the end of that month. One that pays month by month and is up to date gets none. |
| Parents | A parent can take back a request while it waits. A new home address is asked for under Contacts; the transport coordinator then sets the new area. |
| Parents | One family record, shared by both institutions: a phone number or address is changed once, for every child. |
| Parents | Declining a contact or health request asks for a reason, which the parent sees. |
| Parents | An online payment nobody can place waits under "Payments to match" (§10.1). |
| Year end | From the first day of re-registration, which ticks next year open to the parent form, the admission form also takes new families for next year. After the last day parents can no longer answer; the office still can. |
| Year end | Phone, email, health, photo and Emirates ID change at approval. Home address, area and transport change on the new year's first day (1 April today, Q10), so this year's bus, fees and OT card stay right. |
| Year end | KG 2 is asked by Raiz Global and approved by Raiz Learning Centre. |
| Year end | A sibling discount stays only if the brother or sister has a place next year too. Other discounts are given again by the office. |
| Year end | Withdrawing next year's place leaves this year's as it is. |
| Year end | Money paid too much in the old year is refunded, not moved to the new one. Online, the oldest money owed to that institution is paid first. |
| Year end | A child who comes back later keeps the old admission number. Today Raiz refuses this for Alumni; that rule changes. |

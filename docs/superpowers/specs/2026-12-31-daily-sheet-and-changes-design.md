# Daily sheet, Pending settlement, Add, and six changes in other portals — design

**Status:** waits for the owner's yes. Written 31 Dec 2026. No code, migration or test exists yet.
**Drawing:** `docs/wireframes/raiz-daily-sheet-wireframe.html` (v0.1, ten screens, fictional names and figures; its figures are
worked out from each day's list of transactions, so they tie). Where the drawing and this text differ, this text wins.
**From:** the owner's nine changes of 31 Dec 2026 and their answers to every question about them, the same day.
"**My call**" marks what the owner has not said in their own words: they can change it when they read this.

## 1. What it is for

The client runs the school's money from one paper a day: what there was in the morning, what came in, what went out, what is left
and where it is. Raiz has every figure in its books but shows them in five places, in an accountant's terms, and the owner and the
client find the Accounts portal confusing. **The daily sheet puts one day on one page that anybody can check by adding up.**
The other changes in Accounts serve it: money rules that make the sheet tie, the payments behind a payout by name, and an Add
screen where one finds the right form without knowing bookkeeping.

**Goals**
- For any day and one institution: opening + income − expenses ± other ± transfers = closing, in each column and in the total.
- Each closing balance is broken down to where the money is, down to the person who holds it.
- Every figure can be traced to a line with a name on it, on the screen and on paper.
- A closed day prints the same tomorrow and next year.

**Not goals:** a second set of books, a budget, uploading bank statements, an Excel file of the sheet, new report types, new wording
or groups on Add, a new look for the app (the paused branch `redesign/ui-v2` is not used).

**It has failed if** a total does not tie on some day and nobody can say why; if the sheet and another Accounts screen show two
different figures under one name; or if the accountant has to type anything a second time to fill the sheet.

## 2. The one open decision (the owner)

**May the monthly reports and the VAT summary keep the bill date for bills entered to pay later?** Recommended: **yes**.
- Agreed today: everything but fees counts on its bill date (`docs/remaining-portals.md` §2.2, ADR-042 point 4).
- The daily sheet does not depend on the answer: there an expense always belongs to the day it is **paid**.
- The UAE tax authority allows payment-day accounts only up to AED 3 million of revenue a year
  ([Accounting Standards Guide](https://tax.gov.ae/datafolder/Files/Guides/CT/Accounting%20Standards%20Guide%20-%2006%2011%202023.pdf), §4.2).
  The school probably passes that; its accountant should confirm.
- On **yes**, nothing in the reports changes. On **no**, `bill`, `income_later`, `salary` and `paid_by_other` would have to count on the day
  paid in every report and the VAT summary: a piece of work of its own, to be designed first.

## 3. Limits

Everything in `CLAUDE.md` holds; what matters most here:
- One sheet per institution, never both together. Amounts are integer fils; fees due is in whole dirhams.
- Entries, payments and what is set aside are insert-only. Schema changes only by migration; RLS on, no policies; reads and writes on the server.
- The word "edit" nowhere. Fictional data only: the repository is public, and the client's own sheet is not in it.
- Handover is 3 January 2027 (ADR-045). Merges and releases at any hour (the owner, 2 Jan 2027; until then only between 18:00 and 07:00 UAE).

## 4. Approaches

**How the sheet gets its figures**

| | How | For | Against |
|---|---|---|---|
| **A. Read from the books (pick)** | each request adds up the book's lines of the day and before it, by column and kind of entry | one source of truth; works for every day since go-live at once; no figure can drift | needs a closed day to be truly closed (§6.3) |
| B. Store a sheet at each day close | a row or PDF per day | a fixed paper | open days have none; two sources to keep in step; days closed before have none |
| C. A separate cash book | the accountant keeps it | looks like the client's own | everything is typed twice, and it will differ from the books |

A is picked: the lines are insert-only and dated, so a day whose date is closed cannot change, and B's one advantage comes for nothing.

**Where money given to a person stands**

| | For | Against |
|---|---|---|
| **A line of its own inside Cash (pick, the owner's rule)** | the balance ties each day; who holds what is seen daily | the closing Cash is more than the notes in the office, so the breakdown under it is not optional |
| An expense on the day it is given | simple | wrong: it is a debt until it is spent, and the bill would count twice |
| Outside the sheet | matches the cash box | the total falls with no reason given |

**How Add is made clearer**

| | For | Against |
|---|---|---|
| **A page of all forms with marks, then one form alone (pick)** | one decision at a time; all words stay; the same on a phone | one more press for each entry |
| Today's list beside the form, with icons | no extra press | the 19 names still compete with the form, which is what confuses |
| Tabs per group over the form | fewer names at once | one must know the group first, which is the hard part |

**Emails for circulars** (§9.2): the school's Zoho mailbox bars bulk and automated mail on any plan
([usage policy](https://www.zoho.com/mail/help/usage-policy.html)), and receipts and reminders depend on it. A separate sending service is
recommended. **The client decides; nothing else waits for it.**

## 5. The daily sheet

### 5.1 Where it is
On top of the Accounts dashboard (drawing 1 and 2), for whoever may use Accounts there (`accounts.use`): the accountant, the institution
admin, the super admin. A date, with a day back and a day forward, from the go-live day to today; today is shown first. Beside it the day's state as on Day
close: **Closed**, or **Open** with "figures can still come in". With "All institutions" chosen, the sheet asks for one institution; the rest of the
dashboard stays as it is.

**My call:** the sheet takes the place of "Money today", "On its way to the bank" and "Left today", which would say the same or, by the bill date,
something else under a like name. Needs action, VAT not settled, Income less expenses (month and year), the chart and Owed follow
below, unchanged.

### 5.2 The columns
| Column | What it holds |
|---|---|
| **Cash** | cash in hand, every petty cash box, and what people hold of the school's money (given with "Give money to a person" and still open) |
| **Bank** | every bank account |
| **Pending settlement** | Nomod, POS and cheques waiting, and To check |
| **Total** | the three together |

Salary advances stay out (HR recovers them), and so do debts of people from the opening list (**my call**: nobody gave them out in Raiz).

### 5.3 The rows, and which entry goes where
Opening · Income · Expenses · Other money in and out · Transfers · Closing. Opening is the closing of the day before; on the go-live day it is the opening list.

For each entry of the day, take what each column gained or lost. **What nets to zero over the columns is a transfer; what is left belongs to one
row, by the kind of entry.** VAT goes with its entry: the sheet shows what was really paid.

| Row | Entries |
|---|---|
| **Income** | fee payments; receive income; receive income owed; bank interest. A cancelled receipt lowers it |
| **Expenses** | an expense; a bill **paid**; a person **repaid**; salaries **paid** (what really left); refunds of fees; bank charges; the charges of a payout, in the column the money left; a cash shortage (a surplus lowers it). Money back from a supplier lowers it |
| **Other money in and out** | deposits given, back, taken, returned; VAT paid to or refunded by the government; salary advances; money paid for the other institution, and what it pays back; a debt of the opening list or an advance paid back |
| **Transfers** | between accounts; cash to the bank; what arrived of a payout; money given to a person and brought back; the account chosen for a payment that waited in To check |
| **Nothing until it is paid** | a bill to pay later; income to collect later; a finalized salary month; a cost the other institution paid |

- **Paying the other institution back** for a cost it paid is an expense on that day, like repaying a person (**my call**).
- **An expense a person paid**: what they hold of the school's money comes off first and is an expense that day. What they paid with their own money shows when
  the school repays them (told to the owner, not objected to).
- **A purchase set against an old cash shortage** moves no money and does not show: the shortage already did.
- **A reversal** stands in the same row as what it takes back, with the opposite sign, on its own day.
- Transfers always total 0. If the total is not 0, or a column does not reach its closing balance, that is a fault to be shown, not hidden: a test holds it for every kind of entry.

### 5.4 What the closing balance is made of
Each list stands under its column and adds up to it.
- **Cash:** In the office · Reserved · each petty cash box with its holder · one line for each person who holds the school's money ("With …", since when, how much is spent).
- **Bank:** Available · Held by the bank. With more than one bank account, both lines for each (**my call**).
- **Pending settlement:** Nomod · POS · Cheques not cleared, each with its number of payments. **To check** shows as a line only when it is not zero.

### 5.5 Reserved, and held by the bank
An amount that can be set and released. **It only splits the balance; no entry is made and no total moves.** Reserved is for the office cash, held is for one bank account.
- An ordinary button, "Set or release", beside the line, on an open day only; a small window with the amount, the day it counts from and a note (drawing 8). 0 releases all of it.
- Each save is a new row with who and when; the newest one on or before a day is that day's amount. It cannot start on a closed day.
- More than the account holds is refused when it is set (**my call**). If the balance falls below it later, "In the office" or "Available" shows below zero, which is a warning in itself.
- The day close still counts all the cash in the box, the reserved part included.

### 5.6 Income by payment mode, fees due, transactions
- **Income by payment mode:** the number and the amount for Cash, POS, Nomod, Account transfer, Cheque, Other. It adds up to the Income row. Income that is not a fee
  goes by where it was received. A cancelled receipt lowers its own mode.
- **Fees due**, for the academic year the date is in: what is billed for each fee type (tuition after its discounts), then three totals: billed, **collected** until that date, **due**. Collected
  and due are totals only, since a payment is for a term and not for a fee type. Under Due: how much of it is **pending now**, the figure Fee collection shows
  under that name (**my call**, so that the two screens do not seem to differ). The same students and rules as Fee collection's list. Billed is as the fee plans stand today, and the sheet says so.
  "Annual Day" becomes a fee type in Masters, by the super admin, with its amounts; no code names it.
- **Transactions of the day:** date, type, reference, particulars, mode, income, expense, **other**, transfer. Every entry that moved money. Particulars name the student with the class, the supplier
  with what was bought, or the person; a bill's own date stands there too. A payout is one line that opens its entry with its payments (§7). The totals of income, expense and other are the rows' own.
- One line under the sheet: "Bills and salaries show on the day they are paid, so a month of sheets can differ from the monthly report."

### 5.7 On paper and on a phone
- **Print:** a page of its own like the bus list's, A4 upright, the same parts in the same order, with who closed the day (or "Open") and when it was printed (drawing 3). One page for about 15 transactions; more run on, the heads
  repeated. It carries children's names, so each print is recorded in `export_log`, as the bus list is (**my call**).
- **Phone:** the columns stand under each other as sections that fold to their closing balance, Total and Cash open first; the transactions are a list (drawing 9). Nothing scrolls sideways.

## 6. Money rules

### 6.1 Nomod and POS
Income on the day the parent pays, pending until the money reaches the bank, the charges an expense only on the day it arrives. This is so today; nothing to build but the wording. Example: 5,000 arrives as 4,940: pending
−5,000, bank +4,940, expenses 60.

### 6.2 Money given to a person
- A debt, not an expense. It shows on the sheet each day until it is spent or returned.
- **The owner's example must work, and becomes a test:** office cash 10,000. Day 1: 500 given for school buying: office 9,500, the person 500, expense 0. Day 2: the same. Day 3: a bill of 250, entered as paid **by that person**, never from Cash, and 250 brought back:
  office 9,750, the person 0, expense 250.
- **Day close** says "Given to <name>" for it, no longer "Cash spent".
- The form's explanation stays "Personal use by a director or staff member", since Add's wording stays as it is, although the same form is used for school buying.

### 6.3 A closed day can never change
Today only cash is locked on a closed day. An expense a person paid, a bank transfer or a payout can still be dated in one, and would change a printed sheet.
- **Refused, by the form with a sentence and by the database:** any line on cash, petty cash, a bank account, a waiting account or To check, and any expense paid by a person, dated on a closed day. The sentence (drawing 8): "9 Jan 2027 is closed. Use the day the bill was brought, and write the bill's own date in the note."
- **Still allowed** on a closed day of an open month, since no money moves: a bill to pay later, income to collect later, HR's Finalize.
- **My call, a consequence to know:** the exception for bank entries in §2.8 goes. A payout or transfer seen the morning after counts on that morning. A bank charge or interest found at the month-end match counts on the
  day it is entered, with the bank's date in the note, and is ticked in the match it was found in. HR's "Paid on" and the pay-out of an advance need an open day too. Without this the sheet of a closed day could still move.
- What is already dated on a closed day stays as it is.

### 6.4 Petty cash
Stays. It can be renamed, given another holder and closed once it is empty, in Setup, by the super admin, as today. **New:** the holder is chosen from the directors and the staff list, not typed. A box whose typed holder is on no list keeps the name until somebody chooses.

### 6.5 The day of an expense
On the sheet: the day it is paid, always; bills to pay later and salaries too. In the reports: §2.

## 7. Pending settlement
- The name replaces "Money on its way" **everywhere**: menu, page, dashboard, needs, reports, opening list, messages, documents. ("On its way" of a mail is something else and stays.) The address `/accounts/on-its-way` becomes `/accounts/pending`, the old one leads there.
- **The page** (drawing 4): Nomod, POS and Cheques not cleared, each with its number and sum; for the chosen one **every payment** with date, receipt number, student with class, and amount, each with its own tick, all of a day or all at once too. What waits more than 5 days is marked late, as today. Suggested ticks stay.
- **The form beside it** asks what it asks today. "What will be saved" is said in words: leaves Nomod, reaches the bank, Nomod's charges.
- **Afterwards** (drawing 5): the opened entry in Entries lists the same payments, with date, receipt number, student and amount, for good. It is read from the payments the entry settled, so payouts settled before this change show it too.
- An amount from the opening list has no student: it shows its own text. To check and Sort out stay as they are.

## 8. Add
- **Every group, name and explanation stays word for word**, in its order; the accounting adjustments stay the super admin's.
- Add opens on "What happened?" (drawing 6): the five groups as parts of the page, each form a line with its name, its explanation and a **mark**: money comes in · money goes out · still the school's, in another place · no money moves yet. The marks are the ones Entries has on a phone, plus one for "later"; a mark never speaks by colour alone, and the
  four are explained on the page.
- A form then stands alone (drawing 7): the same fields in the same order, what is seldom needed (deduction and extra charges, the note) folded until pressed, open when it holds something; "What will be saved" beside it, and one line saying what it does to the daily sheet. "Add" above leads back. A link to one form (`?form=`) opens it at once, as today.
- On a phone the page replaces the long select.

## 9. Other portals

1. **Academic coordinator, no fees.** No fee column on Students, in the export or in an opened record, for whoever has no `fee.read` in that institution. The server does not send the figure; hiding it is not enough. Checked per institution, since roles are.
2. **Circulars by email too**, to parents and to teachers; this turns round the no-email rule (§1.3, §1.7). **Waits for the client's choice of a sending service.** Then: one mail per family or teacher at their login address with the title, the text and a link; the file stays behind the login; through the one queue; none for a circular
   withdrawn before its turn; no second mail when a posted one is changed (**my calls**). A paid service needs the owner's yes first.
3. **The app's icon** carries the word "Raiz" and nothing else, for staff and parents, in all its sizes. A phone that has the app keeps the old icon until it is installed again.
4. **HR, Add staff** opens the form at once; the Find step goes. While one fills it, and again on saving, a person with the same name, Emirates ID, email or phone is pointed out with a link to them. A same name is a warning one may pass; what must be unique is refused as today. The link leads to a new employment for that person, so somebody who comes back is not
   entered twice.
5. **Transportation.** Students gets Export (CSV, Excel, PDF) and Print. Its filters (grade, division, area, bus, route) work in every combination, and the file holds exactly what the filters show. So the students of one bus is the list with that bus chosen, and the bus list of one class is the list with that class chosen, with bus and trips on each line. Recorded in `export_log`.
6. **My page:** "My warnings" shows only when there is one.

## 10. What was agreed before and changes with this
To be put right in the documents by the pull request that builds it: `docs/remaining-portals.md` §1.3 and §1.7 (circulars), §2.2 (the sheet's own day), §2.6 (the name), §2.7 case 5 (the holder), §2.8 (closed days, "Given to"), §2.9 (the day of a bank charge), §2.12 (the dashboard); ADR-042 with an addition; a new ADR for the sheet and
closed days; `docs/data-model.md`; `docs/blueprint.md` for the coordinator; the Accounts wireframe's screens A1, A2, A3 and A5 point to the new drawing.

## 11. Left to the builder
- The shape of the reads; one pure function that turns an entry's lines into columns and rows, in `lib/books`, is the heart of it and carries the tests.
- The table for what is set aside (insert-only, audited, RLS on, its guard against a closed day), the widened guard, the holder as a reference beside the old text.
- How "folded" and the marks reuse `components/ui`; the print page's file; the exact wording of refusals.
- The number of pull requests. Suggested order, each complete on its own: (1) the small ones, 9.1 and 9.3 to 9.6; (2) money rules and the daily sheet; (3) Pending settlement, Entries and Add; (4) circulars, when the client has chosen.

## 12. How we know it works
- **Tests for the pure part:** each kind of entry lands in the row of §5.3; every column and the total tie; the owner's three examples (20,000/15,000/0; 5,000 as 4,940; the 500) with their exact figures; a reversal; an expense half from held money, half from the person's own.
- **Against the database:** for a month of mixed entries, each day's closing is the next day's opening and equals the money accounts' own books plus what people hold; nothing can be dated on a closed day by any path, HR's included; both institutions stay apart.
- **In the browser:** the sheet, print and phone; a payout settled by single ticks and its list afterwards; Add on a phone; the coordinator's page and file hold no fee figure.
- **On the live site:** a printed sheet of a closed day, printed again after a late payment, is the same but for "Printed".

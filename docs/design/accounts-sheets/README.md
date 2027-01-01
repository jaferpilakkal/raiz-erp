# Accounts: the sheets, reports, Add and wording, as the owner approved them

**Approved by the owner on 1 Jan 2027** from real screens ("Yes. One change I need is to add a filter in the transactions in daily
report"). The filter is drawn and in the pictures. This document **wins over** `docs/superpowers/specs/2026-12-31-daily-sheet-and-changes-design.md`
and `docs/wireframes/raiz-daily-sheet-wireframe.html` wherever they differ (§2); what it does not mention stays as written there, the
other portals' changes (§9) included.

The pictures beside this file are made with the app's own components and made-up names and figures. Their source is in `source/` (`.tsx.txt`,
so that no page of it can reach the app): to open it, copy the files to `app/preview/` without `.txt` (`add-page.tsx` is `add/page.tsx`, and so on) and delete them before any pull request.

## 1. What the owner decided

1. **One date rule.** Everything counts on the **payment date**: the sheets, day close, the dashboard, the reports as they open.
2. **Two dates are kept** on every income and every expense: payment date and bill (or invoice) date. Reports can be counted by either.
3. **A closed day locks everything that moves money**, bank entries too. A December bank charge found in January counts in January.
4. **Sheets by Day, Month, Quarter, Term and Year**, one institution at a time. Only the day lists its transactions. The longer ones show profit and
   loss by category, then a summary by day (month) or by month (quarter, term, year).
5. **The day's transactions have a filter**: All, Income, Expenses, Other transactions, Transfers. The total follows it, and only the chosen amount
   column shows. On a phone it is a select. A settlement shows under Expenses with its charges and under Transfers with what reached the bank.
6. **Wording rule, for the whole app, Accounts first:** labels as accounting software has them, no sentences that explain, no helper texts. What the
   owner says in a chat never becomes text on a screen. §5 is the list; a text it misses follows the same rule.
7. **Account balances** in place of "where the closing balance is": Cash (cash in hand, reserved cash, each "Petty cash box (name)", each "Cash advance
   (name)"), Bank (available, on hold), Pending settlement (Nomod, POS, cheques). Nothing is said of when or how much was spent.
8. **Other receivables** and **Payables** in place of "not paid yet": outside income and bills, unpaid salaries and people to repay included.
9. **Fees due** by term and for the full year, side by side: total, collected, due.
10. **Reports:** Basis is "Payment date" or "Invoice date", nothing more. Categories stand under Income and Expenses, each with its total, then Net profit
    (Net loss below zero). The balance sheet is Assets, Liabilities, Equity. There is no section on why two figures differ.
11. **Add** keeps its groups and the names of its forms; the grey texts go. The form's side box is a journal entry with debit and credit.
12. **The purple side menu reaches the end of the page** on every portal (§3, last row).
13. Settling Nomod or POS lists each payment with date, receipt number, name and amount. Their charges are an expense on the day the money arrives.
14. Petty cash stays: changeable, closable, held by a member of staff or a director. Money given to a person shows on the sheet until it is settled.
15. **The accountant pays the salaries**, not HR (added 1 Jan 2027, with the go-ahead to build). "Salaries to pay" stands in Receivables & payables, Needs action
   and the bell; HR finalizes, follows and prints the slips.
16. **Only the super admin closes a day with a cash difference** (the same). Anybody else's count is sent to them as it was typed.

**The lead's calls, told to the owner, not objected to:** the payment date cannot lie in a closed day; the bill date starts equal to it and is changed
only when it differs; an entry made before this has one date, which stands for both; by invoice date, a bill of a month already closed counts in the first open month; fees
count on the day paid in both; the VAT summary stays on the invoice date (the school's accountant confirms it, and whether the AED 3 million covers both
institutions); quarter and year follow the financial year set in Settings, a term is the academic year's (July and August fall in Term 2).

**Two prints** (the owner, 1 Jan 2027: "so what if they want to print by filtered data?"). The Print at the top prints the whole sheet, whatever
the filter shows. The day's Transactions have their **own Print beside the filter**, which prints the list as it is shown: institution, date, the
day's state (Open or Closed), the filter as the title ("Expenses, 13 Jan 2027"; "Transactions, 13 Jan 2027" for All), the columns of the screen and the
list's total, and no opening or closing balance. On a phone it stands beside the select. Each print is recorded in `export_log` with the day and the
filter. Proof: for each filter the printed rows and total are the screen's, and the totals of Income, Expenses and Other transactions are those
rows of the day's sheet.

## 2. What this changes in the design of 31 Dec

| There | Now |
|---|---|
| §2, the open question (Q49) | Answered: payment date everywhere, with the invoice date as a choice in the reports. Close Q49 |
| §5.1 the blocks below the sheet "unchanged" | "Income less expenses" goes (the sheets show net profit). Owed becomes Other receivables and Payables; VAT, Tasks and the chart take their new words |
| §5.3, §5.4 names and the small texts under them | The names in §5 here; no texts under them |
| §5.6 fees due: billed by type, three totals, "pending now" | The table by term and full year |
| §5.6 the line under the sheet on bills and the monthly report | Removed: they now follow one date |
| §6.3 a late charge "with the bank's date in the note" | The bank's date goes in the invoice date |
| §8 "every explanation stays word for word"; the line on what a form does to the sheet | Names and groups stay, explanations go; no such line |

## 3. Keeping the database, the app and the documents in step

One row is one piece of work: it is done when all four columns are. Checked against the code on 1 Jan 2027.

| Change | Database (a migration, never by hand) | App | Documents | Proof |
|---|---|---|---|---|
| Two dates | `book_entry` has one date, `entry_date`. Add `invoice_date`, empty on older rows, which cannot be changed (`book_entry_no_change`) | every Add form with income or an expense, Entries, exports, `lib/validators/books.ts`, `addEntry` and its half in the other institution's books | `data-model.md`, ADR-042 (addition) | an expense paid 13 Jan on a bill of 9 Jan is on the 13th by payment date, on the 9th by invoice date |
| Counting by payment date | none: a `bill` entry puts the cost on its bill date today, and `pay_bill` only clears the debt | `sumsOf` and `resultSums` (`lib/db/books/reports.ts`) need both ways: by payment date a paid bill, a repaid person, paid salaries and income received later count on the day of payment, **in the category and with the VAT of the first entry**, part payments in proportion, to the fils | `remaining-portals.md` §2.2 | month sheet = its days added up = profit and loss by payment date, to the fils, for a month of every kind of entry |
| Closed day | `book_line_guard` refuses cash and petty cash only. Widen it to bank, pending and To check lines, and to an expense a person paid | `countsOn`, `addEntry`, `settle`, `month`, `people`, HR's "Paid on"; the refusal as a short message | `remaining-portals.md` §2.8, §2.9; new ADR | every path refused, HR's too; a closed day's sheet is the same after a late entry |
| Reserved cash, on hold | a new insert-only table: account, amount, from which day, note, who; RLS on, no policies, audited, guarded against a closed day | "Update" in Account balances | `data-model.md` | no total moves when it is set |
| Petty cash holder | `book_account.holder` is text. Add the reference to a member of staff or a director; the old text stays until somebody chooses | Settings, the sheet, Cash & bank | `data-model.md` | a closed box keeps its history |
| New words | **category names are rows, not code**: "Card and Nomod fees" is made by `book_accounts_for()` and stands in `book_account`. Change both (`book_account_guard` allows a new name). Keys (`vat_owed`, `to_check` …) and entry kinds keep their names. `book_entry.what` of old entries cannot change, so a screen takes its label from the kind | `lib/portals`, `lib/books/{forms,kinds,dashboard,reports}`, `components/books`, all of `app/(staff)/accounts`, the bell, mails, exports and refusals; `/accounts/on-its-way` becomes `/accounts/pending`, the old address leads there | `design-system.md` (the wording rule), the Accounts wireframe's notes, `development-guide.md` | a test that no old word of §5 is left in `app`, `components`, `lib` |
| Sheets by period | none: read from the books, nothing stored | `app/(staff)/accounts/page.tsx`, print page, `yearStart`, `termOf`; each print and export in `export_log` | the wireframe, `requirements.md`, `CLAUDE.md`'s maps | opening + movements = closing in each column, for each period |
| Fees due by term | none: fee plans hold total and paid for each term. "Annual Day" is a fee type the super admin adds in Masters | the same figures as Fee collection, from the same function | `blueprint.md` | due for each term equals Fee collection's list |
| Side menu | none | the hidden table in `components/ui/chart-columns.tsx` (`sr-only` on a `table`) makes the page about 380 px longer than its content, so the purple ends early: keep it inside a positioned, clipped box. Also give the page behind the menu the menu's colour in `app/(staff)/layout.tsx` | `design-system.md` | the page is as long as its content, on each dashboard with this chart |
| The other portals (§9 there) | circular mails need an `email_kind`, once the client has chosen a sending service | as written there | as written there | as written there |

**Before a pull request is called done:** schema and migrations agree (`pnpm db:generate` makes nothing new), the integration tests run on a fresh database, the screens are compared with the pictures
here at 1366 and 390 px, and the documents of its rows are in the same pull request. **After the merge:** `db-push` through its workflow (dry run, apply, dry run), then the live
screens are looked at. A migration only adds, so that the running version keeps working until the new one is up.

## 4. Order

1. Two dates, the closed day, the sheets with their print page and the filter, with the new words on the dashboard. 2. Reports. 3. Pending settlement, Add, and the words on
every other Accounts screen. 4. The small changes in the other portals. 5. Circulars by email, when the client has chosen the service.

Not drawn, to be built by the same rules: the printed page, Entries, Day close, Receivables & payables, Cash & bank, Month close, Settings, the trial balance, the VAT summary.

## 5. The words

| Now | New |
|---|---|
| **Menu** | |
| Money on its way | Pending settlement |
| Owed & advances | Receivables & payables |
| Money accounts | Cash & bank |
| Bank match & month close | Month close |
| Setup & categories | Settings |
| **Dashboard** | |
| Money today | Account balances |
| On its way to the bank | Pending settlement (column) |
| Income less expenses; Left today; Left in January so far; Left this year | Net profit, on the month, quarter, term and year sheets |
| Owed to the school | Other receivables |
| Owed by the school | Payables |
| VAT not settled yet; VAT owed; VAT to reclaim | VAT; VAT payable; VAT receivable |
| To pay when filed; To receive when filed | Net VAT payable; Net VAT receivable |
| Needs action | Tasks |
| Main bank account is not matched for Dec 2026 | Bank reconciliation · Main bank account · Dec 2026 |
| Income and expenses by month | Income and expenses |
| Including VAT, income is the money received and expenses the money spent, VAT and all. | _removed_ |
| Fees still owed are in Fee collection, not here. | _removed_ |
| Nobody owes the school now. The school owes nobody now. Nothing waits for you. | None |
| **Add** | |
| Record money earned by the school; Record school costs and purchases; and the line under every other group | _removed_ |
| Earned and paid to the school now; Bought now, paid by the school or by a person; and the line under every other form | _removed_ |
| Date | Payment date, and Bill date or Invoice date |
| Purchased from | Supplier |
| Paid by | Paid from |
| Amount before VAT; or type the total | Amount |
| VAT applicable, 5% | VAT 5% |
| Total, with VAT; or type this first | Total |
| Bill photo | Attachment |
| Deduction and extra charges | Deductions and charges |
| What will be saved; Where it went; Where it came from | Journal entry; Debit; Credit |
| Not income now: it already counted on its own date; and the note under every other form | _removed_ |
| Make an adjustment entry; For a correction no form covers. | Adjustment entry |
| **Entries** | |
| Nothing in the books here. | No entries |
| Payout settled | Settlement |
| Card and Nomod fees | POS & Nomod charges |
| Put right by an adjustment entry | Use an adjustment entry |
| **Day close** | |
| The box should hold | Expected cash |
| Cash counted | Counted cash |
| Days close in order. Close 11 Jan 2027 first. | Close 11 Jan 2027 first |
| What is not right | Reason |
| (Collector) sees it in Payments until it is settled. | _removed_ |
| How it was settled | Resolution |
| No payments that day. | No payments |
| **Pending settlement** | |
| Settle a payout | Nomod settlement; POS settlement |
| Reached the bank on | Settlement date |
| Into | Bank account |
| Amount that arrived | Amount received |
| Provider’s fee | Nomod charges; POS charges |
| Only some of them | A tick beside each payment |
| Nothing is on its way: every payment has reached the bank. | No pending payments |
| To check | Unmatched |
| A payout that matches no payment, a chargeback, money the provider holds back … | _removed_ |
| Sort out; What is known so far | Resolve; Note |
| **Receivables & payables** | |
| Nothing of that age. | None |
| Salary advances to pay out; Pay out | Salary advances; Pay |
| Taken back over | Deduction period |
| They owe now; The school owes them now | Balance |
| **Cash & bank** | |
| Balance today | Balance |
| Held by (name) | Petty cash box (name) |
| The balance is what they owe the school | _removed_ |
| Book | Ledger |
| **Month close** | |
| Bank match; Finish the match | Bank reconciliation; Reconcile |
| On the statement | Matched |
| Statement’s closing balance | Statement balance |
| Raiz’s balance of ticked lines | Book balance |
| Every day is closed; Every bank account is matched; HR has finalized the salaries of Dec 2026 | Days closed; Banks reconciled; Salaries finalized |
| Nothing in To check without a note | Unmatched items noted |
| The month can be closed from …, once all … | Available from … |
| **Reports** | |
| Figures: Including VAT; Without VAT | VAT: Included; Excluded |
| Profit | Net profit |
| VAT inside income; VAT inside expenses | VAT on income; VAT on expenses |
| What the school has | Total assets |
| What it owes and its own money | Total liabilities and equity |
| Profit kept from earlier years | Retained earnings |
| VAT owed, on fees and other income, less refunds | VAT on income |
| VAT to reclaim, on bills | VAT on expenses |
| No day closed in these dates. | No closed days |
| **Settings** | |
| Accounts has not started here yet. The super admin starts it in Setup & categories. | Accounts not started |
| What it is for; Who holds the box | Purpose; Holder |
| Has; Owes | Debit; Credit |
| A petty-cash box is a small box of cash for daily buying … | _removed_ |
| One already used is switched off, never deleted. | _removed_ |
| No directors yet. A director is a name only, with no login. | No directors |
| Worked out by Raiz: what the school has, less what it owes. | Opening equity |

On the sheet itself: Opening balance, Income, Expenses, Other transactions, Transfers, Closing balance; Transactions; Daily summary, Monthly summary; Income by payment mode.

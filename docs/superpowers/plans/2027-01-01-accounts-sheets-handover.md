# Accounts sheets: handover of 2 January 2027

For the session that finishes the plan `2027-01-01-accounts-sheets.md`. The status says what is live; this says how to go on.

## What the owner said on 2 January 2027
- Merges and releases at any hour: "remove this rule because I need to fix this fast. test is not happening now".
- "the words should change, that was one of the main goals of this fix . so the names should change": the built-in account names of both institutions on the live site take the new words.
- The rest is done by a session that leads subagents, each with the model and effort that suit its task, so that quality holds and tokens are not wasted.
- "Completing releases fully is the priority"; "stop only after all releases are done completely and merged".

Nothing else is waived: CI, Codex on the last commit, `db-push` through its workflow, no change by hand to a remote database, the repository is public (made-up names and figures only), money or credits are the owner's to spend.

## Where each release stands
1. Live (#394). Nobody has looked at Add, Day close and Month close signed in.
2. #395, branch `claude/vigilant-bohr-r9vpxx`. Codex's P1 on VAT refunds is fixed (`98b69a6e`). Codex's allowance was used up on 1 Jan, 23:03 UTC; asked again at 23:24 UTC, with no answer when this was written. No migration.
3. Task 11, branch `claude/accounts-reports-release-3` (`23c1f6fe`, on top of `98b69a6e`). Passed: unit, types, lint; database tests of reports, sheet and paid (52); browser tests of Accounts, accountant and phone. Left: the browser test `fee-collection` (shared `Table` and `globals.css` changed; its setup hung for 5 minutes while sending admission forms, cause not known, seen once before), the whole integration suite, the ticks in the plan, the pull request, and the documents: `docs/remaining-portals.md` §2.2, §2.11, §2.12 and "Figures including VAT"; `docs/runbooks/uat.md` step 112; `docs/design-system.md` (Table's `group` and `sum`, Statement).
4. Tasks 12, 13, 14, not started, plus the migration for the names: `SELECT public.book_account_names(id) FROM public.institution;` after reading that function in the migration `20270101175722_accounts_sheets`. It updates rows; the owner has said yes to that and to nothing wider.
5. Tasks 15 to 18, not started.

## Decisions of release 3, not yet in the list below
- The balance sheet has a group "Pending settlement"; Unmatched stands under Liabilities; accounts carry their names from Settings.
- "VAT on income" and "VAT on expenses" are small rows under each total. The "VAT on the expense" filter stays (the client, 18 Dec).
- A group is its heading, not a code; `Statement` is one component for Reports and the dashboard.
- On a phone with several months the total shows, each month on asking. The timing test takes the best of four.

## Useful to know
- One database for all integration and browser runs: never two at once. After a browser run `pnpm db:reset`, or `rereg-office` and others fail on left rows.
- Browser tests against a build: build with `.env.local` loaded, `next start`, and the settings `playwright.config.ts` gives its own server.
- `pnpm build` fails in a git worktree with a linked `node_modules`; unit and integration tests work there.
- The pre-commit hook takes about a minute; CI 11 to 22.

## Every ruling so far
For the owner's last message, in plain words.

- Task 1: Ruling: new account names come from one function book_account_names(institution) called for old and new institutions, not by re-creating book_accounts_for() — one list in place of two that could drift — cost if wrong: none, same rows.
- Task 1: Ruling: a built-in account keeps its old name where the institution already has an account with the new one — the migration must never fail on production — cost: that one name is changed by hand in Setup.
- Task 2: Ruling: "Get money back from a supplier" asks "Credit note date", not "Bill date" — the supplier's paper there is a credit note, and "Bill date" would make one type the old bill's date — cost: one label.
- Task 2: Ruling: a form sent without the bill date takes the payment date, and a bill sent with the old field is taken — a page opened before the release still saves — cost: none.
- Task 3: Ruling: what a closed day locks is one SQL function, book_line_moves, used by the guard and by firstBusyDay — the plan had the rule in the guard only — cost: none.
- Task 3: Ruling: besides the README's list it also locks an expense a person paid as it is entered today (kind "expense", the old "person_paid" kind is no longer made), a cash difference used in place of money, and an adjustment entry — each changes the closed day's sheet — cost if wrong: an adjustment is dated on the day it is made.
- Task 3: Ruling: the account chosen for a payment of a closed day is not refused, it counts today marked late, as before — it has no date to refuse — cost: none, the closed day's money does not move.
- Task 3: Ruling: a reversal whose other half is in an institution that closed today counts tomorrow there — else closing one school's day stops the other's correction — cost: none.
- Task 19: Ruling: the window names whoever has no email, and the links to print their slips moved to HR's Salaries page — the accountant may not open slips, and HR would no longer see the window — cost: none.
- Task 19: Ruling: for a last salary the window shows the person's bank and IBAN — the accountant may not open the staff record, and a last salary is on no sheet; they already have every IBAN in the month's sheet — cost if wrong: two lines to take out.
- Task 19: Ruling: the window's two explaining sentences are gone (README §1.6, no texts that explain) — cost: none.
- Task 19: Ruling: the institution admin and the super admin may press Paid too, as they may pay out an advance (the same right, accounts.use) — cost if wrong: one right to narrow.
- Task 20: Ruling: `waitingCounts(q, institutionId)` returns the newest count of every open day, in place of `waitingCount(…, day)` — the dashboard, the bell and the page read one function — cost: none.
- Task 20: Ruling: what a collector handed over against their receipts, short or over, still books nothing and does not go to the super admin — the owner said cash difference, and only the boxes' difference is booked — cost if wrong: one condition.
- Task 20: Ruling: Needs action shows the line to everybody who keeps the accounts ("sent to super admin"), the bell only to the super admin — the accountant must see why the day is open — cost: none.
- Task 20: Ruling: docs/runbooks/uat.md says to do step 207 the next day if today was closed in step 110 — a closed day refuses the bank too — cost: none.
- Task 4: Ruling: two lines of one item recorded in one transaction (HR's months brought in at the books' start) have the same time, so the one on the item's own side goes first — else a payment could be read as the start — cost: none.
- Task 6: Ruling: a period's key is the month it starts in ("2026-07"), not "2026-2", and a quarter reads "Q4, Jan–Mar 2027" as on the approved screen, not "Jan – Mar 2027" — one form of key for all, the screen the owner approved wins — cost if wrong: a word in a list.
- Task 6: Ruling: where no term has begun (no academic year) the Term tab shows the month — nothing else to show — cost if wrong: none seen with real data.
- Task 7: Ruling: income by payment mode comes with `sheet()` as `modes`, not from `incomeByMode` of its own - it needs the same rows, read once - nothing if wrong, a name.
- Task 7: Ruling: a period has `ends`, its real last day, so that a month or term still running reads Open and a past one Closed - the plan gave only `from` and `to` (to is cut to today) - a wrong badge.
- Task 7: Ruling: fees due on a day takes a payment's received day, a refund's refunded day, a cancel's `cancelled_at`, a carry's creation day - term entries have no date of their own - a past day's Collected.
- Task 7: Ruling: Collected is counted up to what each term comes to, so Total - Collected = Due as Fee collection lists it; money paid over a term stays out - a family's overpayment is not seen here.
- Task 7: Ruling: "Settlement" and "Bill payment" changed already here (the plan had the words in Tasks 13/14), since the day's list shows them - none.
- Task 7: Ruling: with more than one bank account the bank's lines carry its name ("Available (Example Bank)") - README names only one - wording.
- Task 1: Ruling (changed 1 Jan, 21:45 UTC): the migration of PR 1 no longer renames the built-in accounts both institutions have - it rewrites rows, which workflow 11.5 makes a question of its own and the owner was not told of it - old account names stay on the live site until the owner says yes; the new names are in book_account_names() for new institutions and in the local seed.
- Task 8: Ruling: a task's details carry the amount too, a late one keeps its Late badge, what the other institution entered is a task "Check entry" - the picture shows neither, the old Needs action did - wording.
- Task 8: Ruling: Other receivables and Payables are as of the shown day, without cash in people's hands (it is in the sheet's Cash); an item without a name shows what it is - a past day must read as it was - a list that differs from Receivables & payables today.
- Task 8: Ruling: VAT as of the shown day; "Record refund" when receivable, else "Pay VAT" - README 1.11 - a link.
- Task 8: Ruling: Fees due is the academic year the shown day is in (a child admitted for next year shows there only once it begins); the chart is the financial year of that day, by payment date with VAT - README names one year - payments for next year are in Income but not in this table.
- Task 8: Ruling: the sheet's browser test stands in accounts.spec.ts, not accountant.spec.ts - only there the books are started - none.
- Task 8: Ruling: the menu's words and "Accounts not started" changed everywhere they refer to the menu; Settings' own sentences and its money-accounts list wait for Task 14 - one page, one change - two words side by side until then.
- Task 8: Ruling: the blocks under the sheet are in Sheets.tsx and Tasks.tsx beside the components the plan names; a badge "Difference" shows if a sheet ever fails to tie - size of the files - none.
- Task 8: Ruling: a month, quarter, term or year reads Closed once its month close is done, a day once it is closed - before, September read Closed beside a task to close September - a badge.
- Task 9: Ruling: `sheetView` reads one sheet for the screen and for both prints, so they cannot differ — the plan had each read for itself — if wrong: none seen.
- Task 9: Ruling: the printed sheet holds the sheet, transactions or profit and loss with its summary, account balances, fees due and income by payment mode (the drawing's parts); receivables, payables, VAT, tasks and the chart are not on it, since the drawing's print has none of them — if wrong: a part is added.
- Task 9: Ruling: a day of about a dozen transactions fits one A4 page (the design says about 15; drawn with 10); a longer one runs on with its heads repeated — smaller type would be hard to read.
- Task 9: Ruling: the browser check stands in accounts.spec.ts (as Task 8), and a day that does not exist (31 June in the address) is today.
- Task 10: Ruling: "Update" shows to everybody who keeps the accounts (`accounts.use`), not behind the switch, as the design says; the window shows today's amount and note — if wrong: one permission word.
- Task 10: Ruling: more than the balance of that day is refused ("The balance is …"), and so is a day to come — if wrong: one line.
- Task 10: Ruling: a holder is checked against the people offered now (directors and staff); a name typed once, or somebody who has left, stays on the box until another is chosen — if wrong: none seen.
- Task 10: Ruling: the sentence explaining a petty cash box stays until Task 14 removes Settings' explanations.

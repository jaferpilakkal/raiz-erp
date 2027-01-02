# Accounts sheets, reports and wording: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the accountant and the directors read each day, month, quarter, term and year on one sheet that ties to the fils, and every Accounts screen uses plain accounting words.

**Architecture:** nothing of a sheet is stored: it is read from the books' lines. One SQL fragment (`lib/db/books/counted.ts`) turns the lines into income and expenses by payment date or by invoice date, and the sheets, the dashboard's chart and the profit and loss all read it, so they cannot differ. Two pure modules (`lib/books/sheet.ts`, `lib/books/period.ts`) hold the arithmetic and the dates.

**Tech Stack:** Next.js App Router, TypeScript strict, Drizzle + postgres.js, Postgres 17, zod, Tailwind + shadcn/ui, Vitest, Playwright. No new dependency.

**Spec:** `docs/design/accounts-sheets/README.md` (wins), then `docs/superpowers/specs/2026-12-31-daily-sheet-and-changes-design.md` for what the README does not mention. "README" below is the first, "design" the second.

## Global Constraints

- The owner's own yes, typed in this session: 1 Jan 2027, "Yes go ahead". Circulars by email are not in this plan: they wait for the client's sending service.
- Money in the books is integer fils, never a float. Fees are whole dirhams.
- Rows of the books are insert-only. Schema changes only through a migration, which only adds, so that the running version keeps working. RLS on, no policies.
- "Everything counts on the **payment date**: the sheets, day close, the dashboard, the reports as they open."
- "A closed day locks everything that moves money, bank entries too."
- "Labels as accounting software has them, no sentences that explain, no helper texts." The words are README §5, word for word. The word "edit" never appears in the UI.
- One institution at a time on a sheet; every read and write checks `accounts.use` for that institution.
- Made-up names and figures only, in code, tests, docs and pictures: the repository is public.
- Merges at any hour (the owner, 2 Jan 2027). `db-push` only through its workflow: dry run, apply, dry run.
- Each pull request carries its documents (the "Documents" column of README §3), its journal entry and the status; `pnpm db:generate` makes nothing new; screens compared with the pictures at 1366 and 390 px.

## Review Focus

1. A bill paid in parts, one part after its first day was closed: each part lands on its own day, the closed day's sheet does not move, and the parts add up to the bill to the fils (Task 4).
2. A reversal on a later day of a bill, a payment or a payout: it stands in the same rows with the opposite sign on its own day (Tasks 4, 5).
3. A bank movement of a closed month found while matching the statement: it can be entered today and still ticked in that month's match (Task 3).
4. Entries older than this change, and bills of the opening list, which have no invoice date and no category: they still count, once (Tasks 2, 4).
5. A period that begins before Accounts started or ends after today: it is cut to the days there are, and the opening list is the opening balance, not a movement (Tasks 6, 7).

## Decisions this plan makes (told to the owner with it)

| Point | Here | Why |
|---|---|---|
| VAT paid to the government, and a VAT refund | Under Expenses and Income of the sheet, as "VAT paid to the government" and "VAT refund" | The profit and loss counts them so since the client's rule of 18 Dec 2026, and the month sheet must equal it. Design §5.3 had them under Other transactions. **Yes** (the owner, 1 Jan 2027: "vat paid to gov is expense") |
| A salary after an advance | The full salary is the expense (10,000); the advance taken back (800) is + under Other transactions; 9,200 leaves the bank | The advance was − under Other transactions when it was given. Otherwise the year's profit would never hold it. **Yes** (the owner, 1 Jan 2027: "yes choose A") |
| A bill from before Accounts started, when paid | A line "Opening payables" under Expenses ("Opening receivables" under Income); salaries under Salary | The opening list has no category for it |
| Fees due, "Collected" | Up to each term's total; an overpayment stays out | So that Total fees − Collected = Due, always |
| A bill whose month is closed | Saved with its own date; in the books on the first day of the first open month | README: "counts in the first open month" |
| Salaries are paid by the accountant (the owner, 1 Jan 2027: "Accountant press paid ans make relative changes in wheraver applicable in the system. Dont make it just a button change") | Whoever may `accounts.use` in the institution marks them paid: the accountant, the institution admin, the super admin. HR prepares and finalizes, and follows (Task 19) | The same hand as a salary advance: who sets the salaries does not pay them out |
| A day closed with a cash difference (the owner, 1 Jan 2027: "should be able to done by super admin only") | `accounts.manage`, which only the super admin holds. Anybody else's count that does not match is sent to the super admin as it was typed, and the day stays open until they close it or a new count matches (Task 20) | Without the sending, the day would only be refused, and the super admin would have to count the cash again themselves |
| The names of the built-in accounts in the database | All renamed, not only "Card and Nomod fees" (Task 1) | "To check", "VAT owed", "Bills owed" are rows too and show in the trial balance |

## How it is released

Five pull requests, one at a time from `claude/vigilant-bohr-r9vpxx`, which is started again from `main` after each merge. Each is complete on its own; only the first has a migration.

| PR | Tasks | What one sees |
|---|---|---|
| 1 | 1–3, 19, 20 | Payment date and bill date on Add; a closed day locks the bank too; the accountant pays the salaries; a cash difference closes only by the super admin |
| 2 | 4–10 | The sheets with both prints, the filter, and the new dashboard |
| 3 | 11 | Reports by payment or invoice date |
| 4 | 12–14 | Pending settlement, Add, and the words on every other Accounts screen |
| 5 | 15–18 | The small changes in the other portals |

**By 3 January 2027:** PRs 1 to 3 are the ones that change figures and go first. Releases fit only in the nights of 1, 2 and 3 January. If the time does not reach, PR 5 and then PR 4 wait: they change words and lists, no money, and nothing in PRs 1 to 3 depends on them.

**Commands.** Unit: `pnpm exec vitest run <file>`. Integration: `pnpm exec vitest run -c vitest.int.config.ts <file>` after `pnpm exec supabase start`. Browser: `pnpm e2e <file> --trace off`. In each task "run, fails" and "run, passes" mean the command for its test file. Each task ends with `pnpm typecheck && pnpm lint` and a commit of its own files.

## The count: what was decided, and the task that builds it

| Source | Task |
|---|---|
| README §1: 1, 2 | 2, 4, 11 |
| README §1: 3 | 1, 3 |
| README §1: 4 | 5, 6, 7, 8 |
| README §1: 5, and the two prints | 5, 8, 9 |
| README §1: 6 | 1, 8, 13, 14 |
| README §1: 7, 14 | 1, 7, 8, 10 |
| README §1: 8, 9 | 7, 8 |
| README §1: 10 | 11 |
| README §1: 11 | 13 |
| README §1: 12 | 8 |
| README §1: 13 | 12 |
| README §3: Two dates · Counting by payment date · Closed day | 1, 2 · 4 · 1, 3 |
| README §3: Reserved cash, on hold · Petty cash holder · New words | 1, 10 · 1, 10 · 1, 8, 14 |
| README §3: Sheets by period · Fees due by term · Side menu · The other portals | 5–9 · 7, 8 · 8 · 15–18 |
| Design §9: 1 · 3 · 4 · 5 · 6 | 15 · 18 · 16 · 17 · 18 |
| The owner, 1 Jan 2027, in this session: who pays salaries · who closes a day with a difference | 19 · 20 |
| Design §9: 2, circulars by email | none: waits for the client |

---

## PR 1: Two dates and the closed day

### Task 1: The migration

**Files:**
- Modify: `lib/db/schema/books.ts`
- Create: `supabase/migrations/<stamp>_accounts_sheets.sql` (`pnpm db:generate`, then the hand-written part)
- Modify: `tests/int/books.ts` (`cleanBooks`: `book_set_aside` before `book_account`)
- Test: `tests/int/books-schema.test.ts`

**Interfaces — Produces:**
- `bookEntry.invoiceDate: date | null`, as typed; `bookEntry.invoiceCountsOn: date | null`, set only by the trigger.
- `bookAccount.holderId: uuid | null`, foreign key `(holder_id, institution_id)` → `book_party(id, institution_id)`, check: only on `petty_cash`. `holder` (text) stays and keeps its check.
- `bookSetAside` / `book_set_aside`: `id`, `institutionId`, `accountId` (foreign key with the institution), `amountFils >= 0`, `fromDay`, `note` (not blank), `createdBy`, `createdAt`.

The hand-written part:
- `book_entry_guard` also sets `NEW.invoice_counts_on`: null without `invoice_date`, else `greatest(invoice_date, go_live, first day of the month after the last closed month)`. It holds the lock on `books` there, so a month that closes at the same moment cannot slip in between.
- `book_line_guard` raises `books_day_closed` on a closed `entry_date` for a line on `cash`, `petty_cash`, `bank`, `waiting` or `to_check`, for a line on an item that a `to_person` entry opened, and for any line of a `person_paid` entry.
- `book_set_aside`: trigger that refuses an account other than cash or bank (`books_account_fixed`), a `from_day` that is closed (`books_day_closed`) or before go-live; `money_row_immutable`, `money_no_truncate`, `audit_row`; RLS on; `REVOKE ALL … FROM anon, authenticated`.
- `day_count` (Task 20): `id`, `institution_id`, `day`, `counted jsonb` (the form as typed), `sent_by`, `sent_at`; insert-only and audited as `book_set_aside`; a trigger refuses a closed day (`books_day_closed`).
- New names, in `book_accounts_for()` and `book_account_salaries()` and on the rows that still have the old one: Card waiting → POS, Nomod waiting → Nomod, Cheques waiting → Cheques, To check → Unmatched, Owed by customers → Customers, Owed by people → Advances to people, Owed by the other institution → Due from the other institution, Paid in advance → Prepaid expenses, VAT to reclaim → VAT receivable, Bills owed → Bills payable, Owed to people → People to repay, Owed to the other institution → Due to the other institution, VAT owed → VAT payable, Salaries to pay → Salaries payable, Opening balances → Opening equity, Card and Nomod fees → POS & Nomod charges. Keys keep their names.

- [x] **Step 1: Write the failing tests** (`b` is a `testBooks` institution with go-live `ago(60)`, its first month closed and the day `D` closed)

```ts
it("counts an invoice of a closed month on the first open day", async () => {
  expect(await invoiceOf({ entryDate: TODAY, invoiceDate: inClosedMonth })).toBe(firstOpenMonthDay);
  expect(await invoiceOf({ entryDate: TODAY, invoiceDate: inOpenMonth })).toBe(inOpenMonth);
  expect(await invoiceOf({ entryDate: TODAY, invoiceDate: null })).toBeNull();
});
it.each(["cash", "petty_cash", "bank", "nomod_waiting", "to_check"])("refuses %s on a closed day", …"books_day_closed");
it("refuses money a person holds, and an expense a person paid, on a closed day", …"books_day_closed");
it("takes a bill to pay later, an income to collect and a salary on a closed day of an open month", …resolves);
it("never changes or deletes what was set aside, and refuses a closed day", …);
it("gives every institution, old and new, the new names", async () => {
  expect(oldNamesLeft).toEqual([]); // of the sixteen above, over every row of book_account
});
```

- [x] **Step 2:** run, fails (`column "invoice_date" does not exist`)
- [x] **Step 3:** write the schema, generate, add the hand-written part, `pnpm db:reset`
- [x] **Step 4:** run with the other `tests/int/books-*.test.ts`, passes; `pnpm db:generate` says there is nothing to generate
- [x] **Step 5:** commit "feat(accounts): two dates, set-aside money and a closed day that locks the bank"

### Task 2: Payment date and bill date through Add

**Files:**
- Modify: `lib/books/forms.ts`, `lib/validators/books.ts`, `lib/workflows/books/entries.ts`, `components/books/EntryForm.tsx`, `lib/db/books/entries.ts`, `lib/workflows/books/export.ts`, `app/(staff)/accounts/entries/page.tsx`
- Test: `lib/books/__tests__/forms.test.ts`, `lib/validators/__tests__/books.test.ts`, `tests/int/books-add.test.ts`

**Interfaces — Produces:**
- `Ask` gains `"invoiceDate"`. Forms of income and expense ask `date` ("Payment date") and `invoiceDate` ("Invoice date" for income, "Bill date" for an expense); `bill` and `income_later` ask only `invoiceDate`; every other form only `date`, "Payment date" where money moves and "Date" where not.
- `EntryInput.invoiceDate?: string`; `EntryInput.date` is set for every form: for `bill` and `income_later` it is the invoice date.
- `entryDay(input: EntryInput, firstOpenMonth: string, goLive: string): string` in `lib/books/forms.ts`: the input's date, but for `bill` and `income_later` the later of it, the first open month's first day and go-live.

- [x] **Step 1: Write the failing tests**

```ts
expect(entryDay({ kind: "bill", date: "2026-12-20" }, "2027-01", "2026-09-01")).toBe("2027-01-01");
expect(entryDay({ kind: "bill", date: "2027-01-09" }, "2027-01", "2026-09-01")).toBe("2027-01-09");
expect(entryDay({ kind: "expense", date: "2026-12-20" }, "2027-01", "2026-09-01")).toBe("2026-12-20"); // the database refuses it
expect(parse({ form: "expense", date: "2027-01-13" }).invoiceDate).toBe("2027-01-13"); // starts equal
expect(refusal({ form: "expense", date: "2027-01-13", invoiceDate: "2027-02-01" }, "2027-01-13")).toBe("after_today");
// against the database: paid 13 Jan on a bill of 9 Jan
expect(saved).toMatchObject({ entryDate: "2027-01-13", invoiceDate: "2027-01-09", invoiceCountsOn: "2027-01-09" });
// "Paid for the other institution": both books hold both dates
expect(theirs).toMatchObject({ invoiceDate: "2027-01-09" });
```

- [x] **Step 2:** run, fails
- [x] **Step 3:** implement. In the form, the bill date follows the payment date until somebody changes it. Entries and its export get a column "Bill / invoice date", empty for an older entry
- [x] **Step 4:** run, passes
- [x] **Step 5:** commit "feat(accounts): payment date and bill date on every income and expense"

### Task 3: A closed day on every path

**Files:**
- Modify: `lib/workflows/books/run.ts` (`REFUSALS`), `entries.ts`, `settle.ts`, `reverse.ts`, `month.ts`, `people.ts`, `lib/db/books/{day,month}.ts`, `lib/workflows/hr/finalize.ts`, `components/books/MatchForm.tsx`
- Test: `tests/int/books-day.test.ts`, `tests/int/books-month.test.ts`, `tests/int/hr-finalize.test.ts`

**Interfaces — Produces:**
- The refusal for a closed day: code `day_closed`, message `"13 Jan 2027 is closed"` with the day typed.
- `addBankLine`: `entryDate = countsOn(date, today, closedTo).date`, `late` as it says, `invoiceDate = date`; ticked at once in the match it was found in.
- `MatchLine.later: boolean`; `matchOf` of an unfinished match also returns the lines dated after the month up to today, unticked, `later: true`. They stand under "After 31 Dec 2026". This is what lets a movement of a closed day, entered today, be ticked in its own month.
- `firstBusyDay` counts every day with a line the closed day locks, so that a day with bank entries alone is closed too.

- [x] **Step 1: Write the failing tests:** one row of `it.each` for each path, each on the closed day `D`: `addEntry` (every form that moves money), `addAdjustment`, `settlePayout`, `chooseAccount`, `payOutAdvance` through HR's `payAdvance`, HR's "Paid on" → `{ code: "day_closed" }`; `bill`, `income_later`, Finalize → ok. And:

```ts
it("counts a charge found in December's match on today, and ticks it in December", async () => {
  await addBankLine(ADMIN, { …, month: "2026-12", kind: "bank_charge", date: "2026-12-31", amount: 2500 }, "2027-01-05");
  expect(entry).toMatchObject({ entryDate: "2027-01-05", late: true, invoiceDate: "2026-12-31" });
  expect((await matchOf(db(), b, bank, "2026-12")).lines.find((l) => l.entryId === entry.id)?.ticked).toBe(true);
});
it("ticks a transfer of 20 December, entered on 5 January, in December's match", …later: true, then ticked);
it("leaves that line out of January's match", …);
```

- [x] **Step 2:** run, fails
- [x] **Step 3:** implement
- [x] **Step 4:** run with `tests/int/{books-*,hr-*}.test.ts` and `tests/e2e/{accounts,accountant,hr}.spec.ts`, passes
- [x] **Step 5:** commit "feat(accounts): a closed day locks everything that moves money"

### Task 19: The accountant pays the salaries

**Who does what after it:** HR fills and finalizes the month. From then on the salaries wait for the accountant, as an advance does. The accountant sends the money from the bank and presses Paid. HR is told, and the slips go out by email as today.

**Files:**
- Modify: `lib/actions/hr.ts` (`markPaidAction`), `lib/db/hr/{salaries,needs}.ts`, `lib/hr/needs.ts`, `lib/books/dashboard.ts` (`Pending.salaries`, `needsAction`), `lib/db/books/dashboard.ts`, `lib/db/bell.ts`, `components/hr/PaidDialog.tsx`, `app/(staff)/accounts/owed/page.tsx`, `app/(staff)/hr/salaries/page.tsx`, `app/(staff)/hr/staff/[id]/last-salary/page.tsx`
- Test: `lib/hr/__tests__/needs.test.ts`, `lib/books/__tests__/dashboard.test.ts`, `tests/int/{hr-actions,hr-dashboard,books-people}.test.ts`, `tests/e2e/{hr,accountant}.spec.ts`

**Interfaces — Produces:** `salariesToPay(q, institutionId): Promise<{ id; month; kind: "month" | "last"; who: string | null; lastDay: string | null; people: number; bank: number; hand: number; finalizedOn: string; finalizedAt: Date; finalizedBy: string | null; inBooks: boolean }[]>`, oldest first.

| Place | Today | After |
|---|---|---|
| Right | `hr.manage` | `accounts.use`; HR alone is refused |
| Accounts, Owed & advances | salaries stand only in "Owed by the school" | a part "Salaries to pay" beside the advances: what for, finalized by whom and when, bank file, by hand, amount, **Pay** (opens the same window) |
| Accounts dashboard, Needs action, and the accountant's bell | nothing | "Salaries to pay: Jan 2027, 92,000.00", due the 1st of the next month, the last day the law allows; a last salary due 14 days after the last day |
| HR's Needs action and bell | "not marked Paid yet" | that line goes, since HR can no longer act on it; the bell says "The salaries of Jan 2027 are paid" |
| HR, Salaries and Last salary | **Paid** | no button for HR; the state reads "Finalized 30 Jan 2027, to be paid by the accountant". Whoever may `accounts.use` keeps the button |
| The window | a person without an email: a link to print the slip | the accountant may not open slips (`hr.read`): it names them, "HR prints their slip" |
| Before Accounts started | HR marks it, no account asked | the accountant marks it, no account asked |

- [x] **Step 1: Write the failing tests**

```ts
// needs: a finalized month or last salary gives HR no line; gives Accounts one
expect(hrNeeds({ ...nothing, payroll: null }, T)).toEqual([]);
expect(needsAction({ ...none, salaries: [jan] }, names, "2027-01-30")).toMatchObject([
  { text: "Salaries to pay: Jan 2027, 92,000.00", link: "Pay", href: "/accounts/owed?institution=i&salary=run" },
]);
// action: HR alone "not_found", the other institution's accountant "not_found", the accountant ok, twice "salary_paid_pkey"
// bell: the accountant's has it from Finalize until Paid; HR's says it is paid
```

- [x] **Step 2:** run, fails — **Step 3:** implement — **Step 4:** run, passes
- [x] **Step 5:** commit "feat(accounts): the accountant pays the salaries HR finalized"

### Task 20: A day with a cash difference is closed by the super admin

**Who does what after it:** the accountant counts, ticks and types as today. When every box matches, **Close** closes the day. When one does not, the button reads **Send to super admin**: the reason is asked, and the count is kept as typed. The super admin's bell and Needs action say so; the day opens with the accountant's counts, ticks and reason filled in, and they close it, or change it. Meanwhile the accountant can still find the cause: they enter the forgotten purchase, count again, and a count that matches closes the day without the super admin.

**Files:**
- Modify: `lib/workflows/books/day.ts` (`closeDay`), `lib/actions/books.ts` (`closeDayAction`), `lib/db/books/{day,dashboard}.ts`, `lib/books/dashboard.ts`, `lib/db/bell.ts`, `components/books/DayForm.tsx`, `app/(staff)/accounts/day-close/page.tsx`, `scripts/ops/wipe-test-data.ts`
- Test: `tests/int/books-day.test.ts`, `lib/books/__tests__/dashboard.test.ts`, `tests/e2e/accountant.spec.ts`

**Interfaces — Produces:**
- `closeDay(actorId, input, today, { differs: boolean }, now?)`: with a difference and `differs` false nothing is booked and nothing closed; the checks are the same (order, `moved`, `unticked`, `reason`), then the input goes into `day_count`, and the result is `{ ok: true, sent: true }`.
- `waitingCount(q, institutionId, day): { id; input: CloseDayInput; sentBy; sentAt; differences: { box; fils }[] } | null`: the newest count of a day that is not closed.
- A count is a proposal, never the truth: closing works everything out again, so a figure that has moved since is refused as today.

- [x] **Step 1: Write the failing tests**

```ts
it("sends a count with a difference to the super admin, and closes nothing", …); // accountant, institution admin
it("needs the reason and the ticks before it is sent", …"reason", "unticked", "moved");
it("lets the super admin close it, with the difference and who closed it in the history", …);
it("lets the accountant close it once it matches, and the count waits no more", …);
it("shows the newest count, and never another institution's", …);
it("blocks the days after it until it is closed", …"earlier_open");
it("gives the super admin's bell the count, and nobody else's", …);
```

- [x] **Step 2:** run, fails — **Step 3:** implement — **Step 4:** run, passes
- [x] **Step 5:** commit "feat(accounts): only the super admin closes a day with a cash difference"; documents of the whole pull request (`data-model.md`, ADR-042 addition, new ADR "Two dates, a closed day locks all money, who pays salaries, who closes a day with a difference", `remaining-portals.md` §2.2, §2.6, §2.8, §2.9, §2.13, §3.6, `blueprint.md` line of the salary month, `runbooks/{uat,go-live}.md`, the HR and Accounts wireframes' logs); pull request 1

After its merge: `db-push` (dry run, apply, dry run), then Add, Day close and Month close looked at live.

---

## PR 2: The sheets

### Task 4: Lines as they are paid

**Files:**
- Create: `lib/db/books/counted.ts`
- Modify: `lib/db/books/reports.ts` (`resultSums`, `sumsOf`), `lib/db/books/vat.ts` (`unsettledVat`)
- Test: `tests/int/books-paid.test.ts`

**Interfaces — Produces:**
- `type Basis = "payment" | "invoice"`.
- `INVOICED: SQL` = `coalesce(e.invoice_counts_on, e.entry_date)`. The VAT summary and `unsettledVat` use it for a line's month.
- `counted(of: ReportOf[], o: { from: string; to: string; basis: Basis; tick?: Tick }): SQL`: common table expressions ending in `counted(entry_id, source_id, day, account_id, type, settled, apart, start, fils, vat)`.
- `resultSums(q, of, { from, to, tick, basis })`: as today, from `counted`. `basis` has no default, so that every caller says which.

By invoice date, `counted` is today's SQL on `INVOICED`. By payment date every line on a **deferring item** is replaced. This is the rule (proved on 200,000 random cases: each line keeps its entry balanced, and once an item is paid in full nothing of it is left):

```text
deferring item  an item on bills, customers, owe_people, salaries_to_pay or owe_other whose first entry has content
money           cash, bank, petty cash, waiting, to_check, and what a person holds: an item on people_owe that a to_person
                entry opened. A salary advance is not money: a salary takes it back when the salary is paid
content         the first entry's lines that are neither money nor the item's own: x(1)…x(n) in the order of their ids,
                N = their sum, X(k) = x(1)+…+x(k)
T               the item's first line. What waits of the content: S(k) = round(X(k) · −T / N)
b(j)            the item's balance after its j-th line, in the order they were POSTED: the first line, then created_at, then id
R(k, b)         round(S(k) · b / T)
line j becomes  for each k, on x(k)'s account: −[(R(k,b(j)) − R(k−1,b(j))) − (R(k,b(j−1)) − R(k−1,b(j−1)))], on line j's own day
```

The first line is j = 1 with b(0) = 0: it takes out of the first entry what was not paid at once. The order of posting, not of dates, is what keeps a printed day: a later entry never changes an earlier line. `source_id` is the item's first entry: its VAT goes with its category and `tick` is asked of it, so that one payment of two bills keeps both categories.
An item with N = 0 is left as it is (a transfer between the institutions). Items of an `opening` entry: a line on `bills`, `owe_people`, `owe_other` is an expense and on `customers` an income with `start = true` ("Opening payables", "Opening receivables"), on `salaries_to_pay` it is Salary. So is the line on `opening` that a `salary_paid` entry has. `opening` entries and their reversals themselves are never counted.

- [x] **Step 1: Write the failing tests**

```ts
// a bill of 1,000.00 + VAT 50.00 on 9 Jan, paid 350.00 on the 13th and 700.00 on the 20th
expect(await day("2027-01-09")).toEqual({ expenses: 0 });
expect(await day("2027-01-13")).toEqual({ "Office Items": 33333, vat: 1667, expenses: 35000 });
expect(await day("2027-01-20")).toEqual({ "Office Items": 66667, vat: 3333, expenses: 70000 });
// by invoice date all of it is on the 9th
expect(await byInvoice("2027-01-09")).toEqual({ "Office Items": 100000, vat: 5000, expenses: 105000 });
// the 13th is the same to the fils after the 20th is paid, after that payment is reversed, and after it is paid again
// an expense of 250.00, 200.00 of it from money the person held: 200.00 that day, 50.00 on the day they are repaid
// one payment of two bills of two categories: each in its own, no "VAT on adjustment entries"
// a credit note off an open bill: nothing on its day; then only the rest is paid
// a bill reversed unpaid: nothing on either day
// income collected later: on the day it came
// salaries of 10,000.00 less an advance of 800.00: nothing on the day HR finalizes, Salary 10,000.00 on the day they are paid
// salaries of the opening list: Salary; a bill of the opening list: "Opening payables"
// an entry without an invoice date: the same day by both
```

- [x] **Step 2:** run, fails
- [x] **Step 3:** implement with window functions over the items' lines; `reportOf` passes `basis: "invoice"`, so the reports stay as they are until PR 3; the dashboard passes `"payment"`
- [x] **Step 4:** run with `tests/int/books-reports.test.ts` (unchanged figures), passes
- [x] **Step 5:** commit "feat(accounts): income and expenses on the day they are paid"

### Task 5: The sheet's arithmetic

**Files:**
- Create: `lib/books/sheet.ts`
- Test: `lib/books/__tests__/sheet.test.ts`

**Interfaces — Produces:**

```ts
export type Cols = [cash: number, bank: number, pending: number];
export type Row = "income" | "expenses" | "other" | "transfers";
/** One entry: what its money lines moved in each column, its income and its expenses with VAT, and what came into an
 * account (`into`), which is the amount a transfer shows in the list. */
export type Moved = { id: string; day: string; cols: Cols; income: number; expenses: number; into: number };
export function rowsOf(m: Moved): Record<Row, Cols>;
export type Sheet = { opening: Cols; rows: Record<Row, Cols>; closing: Cols; difference: number };
/** `closing` is read from the accounts on its own; `difference` is what the movements do not explain: 0, or a fault to show. */
export function sheetOf(opening: Cols, moved: Moved[], closing: Cols): Sheet;
export type Part = { key: string; opening: number; income: number; expenses: number; other: number; closing: number };
/** The daily summary of a month, the monthly summary of a longer time. */
export function partsOf(opening: number, moved: Moved[], by: "day" | "month", from: string, to: string): Part[];
export const SHOWS = { income: "Income", expenses: "Expenses", other: "Other transactions", transfers: "Transfers" } as const;
export type Show = keyof typeof SHOWS;
/** A row of the Transactions list; the four amounts are signed, null where the entry has none. */
export type Transaction = { id: string; type: string; reference: string; particulars: string; more?: string; mode: string } & Record<Show, number | null>;
export function shown(all: Transaction[], show?: Show): { title: string; rows: Transaction[]; columns: Show[]; totals: Record<Show, number> };
```

`rowsOf`, the one thing its tests leave open:

```ts
// income, −expenses, then what is left of the movement (other) each take the columns that move their way, cash first;
// what no column moves with goes to the one that moved most, cash when none did. What remains of the columns is a
// transfer and adds up to 0. So a reversal mirrors its entry.
for (const [row, amount] of [["income", income], ["expenses", -expenses], ["other", sum(cols) - income + expenses]]) { … }
```

- [x] **Step 1: Write the failing tests** (README's and the owner's examples, in fils as dirhams × 100)

```ts
expect(rows({ cols: [0, 4940, -5000], expenses: 60 })).toEqual({ expenses: [0, 0, -60], transfers: [0, 4940, -4940] });
expect(rows({ cols: [0, -4940, 5000], expenses: -60 })).toEqual({ expenses: [0, 0, 60], transfers: [0, -4940, 4940] });
expect(rows({ cols: [0, -9200, 0], expenses: 10000 })).toEqual({ expenses: [0, -10000, 0], other: [0, 800, 0] });
expect(rows({ cols: [-5000, 5000, 0] })).toEqual({ transfers: [-5000, 5000, 0] });
expect(rows({ cols: [0, 0, 0], income: 100, expenses: 100 })).toEqual({ income: [100, 0, 0], expenses: [-100, 0, 0] });
// for 1,000 random entries: the four rows add up to cols, and transfers to 0
// the owner's example: 500 given on day 1, a bill of 250 and 250 back on day 3 → expenses 0 then 250, closing 10,000 then 9,750
// sheetOf: opening + rows = closing in each column; a closing that is 1 off gives difference 1
// partsOf: each part opens where the one before closed; the last closes as the sheet
// shown: a settlement stands under "expenses" with its charges and under "transfers" with what reached the bank
expect(shown(all, "expenses").columns).toEqual(["expenses"]);
expect(shown(all).title).toBe("Transactions");
```

- [x] **Steps 2–5:** run, fails; implement; run, passes; commit "feat(accounts): the sheet's rows and columns"

### Task 6: Day, month, quarter, term, year

**Files:**
- Create: `lib/books/period.ts`
- Modify: `lib/fees/terms.ts`, `lib/validators/books.ts` (`parseSheetQuery`)
- Test: `lib/books/__tests__/period.test.ts`, `lib/fees/__tests__/terms.test.ts`

**Interfaces — Produces:**

```ts
export function termSpan(term: Term, year: FeeYear & { endDate: string }): { from: string; to: string }; // lib/fees/terms.ts
export type By = "day" | "month" | "quarter" | "term" | "year";
export type Period = { by: By; key: string; label: string; title: string; from: string; to: string }; // title "Daily sheet", "Term sheet"
export type Calendar = { today: string; goLive: string; yearMonth: number; years: (FeeYear & { label: string; endDate: string })[] };
export function periodsOf(by: Exclude<By, "day">, c: Calendar): Period[]; // oldest first, cut to goLive…today
export function periodOf(by: By, key: string | undefined, c: Calendar): Period; // a key that does not exist: the current one
export const besides = (p: Period, c: Calendar): { previous?: string; next?: string };
```

- [x] **Step 1: Write the failing tests**

```ts
// every day of an April year and of a September year: termOf(day) is the term whose span holds it
expect(termSpan(2, APRIL_YEAR)).toEqual({ from: "2026-07-01", to: "2026-12-31" }); // July and August are in Term 2
expect(periodOf("quarter", undefined, { today: "2027-01-13", yearMonth: 4, … })).toMatchObject({ label: "Jan – Mar 2027", from: "2027-01-01", to: "2027-01-13" });
expect(periodOf("term", "2026-2", c)).toMatchObject({ label: "Term 2, 2026–2027", title: "Term sheet" });
expect(periodOf("month", "2026-09", { goLive: "2026-09-15", … }).from).toBe("2026-09-15");
expect(periodOf("day", "2027-02-01", c).key).toBe("2027-01-13"); // after today
expect(besides(periodOf("day", c.goLive, c), c).previous).toBeUndefined();
```

- [x] **Steps 2–5:** run, fails; implement; run, passes; commit "feat(accounts): the periods of a sheet"

### Task 7: The sheet's reads

**Files:**
- Create: `lib/db/books/sheet.ts`, `lib/db/books/fees-due.ts`
- Modify: `lib/fees/terms.ts` (`lineByTerm`), `lib/db/collection.ts` (`feeRows` also returns each row's `byType`)
- Test: `tests/int/books-sheet.test.ts`, `lib/fees/__tests__/terms.test.ts`

**Interfaces:**
- Consumes: `counted`, `resultSums` (Task 4); `sheetOf`, `partsOf`, `Transaction` (Task 5); `Period` (Task 6); `bookSetAside` (Task 1).
- Produces:

```ts
export async function sheet(q, of: Started, p: Period): Promise<Sheet & { closed: boolean; parts: (Part & { closed: boolean })[]; result: Report | null }>;
export async function transactions(q, of: Started, day: string): Promise<Transaction[]>;
export type Balance = { label: string; fils: number; setAside?: { account: string; kind: "reserved" | "hold" } };
export async function balances(q, institutionId: string, day: string): Promise<{ cash: Balance[]; bank: Balance[]; pending: Balance[] }>;
export async function incomeByMode(q, of: Started, p: Period): Promise<{ mode: string; count: number; fils: number }[]>;
export type FeesDue = { year: string; due: [string, string, string]; types: { label: string; terms: [Aed, Aed, Aed] }[]; collected: [Aed, Aed, Aed] };
export async function feesDue(user: AuthUser, institutionId: string, yearId: string, today: string): Promise<FeesDue>;
export function lineByTerm(line: FeeLine, plan: FeePlan): [Aed, Aed, Aed]; // discounts are in tuition
```

  Cash is cash in hand, petty cash and the items a `to_person` entry opened; Pending is Nomod, POS, cheques and Unmatched. Cash and bank lists leave "Reserved cash" and "On hold" out while they are 0. Modes, in order: Cash, POS, Nomod, Bank transfer, Cheque, Other.

- [x] **Step 1: Write the failing tests** on `fictionalMonth` with one entry added of each kind it lacks

```ts
for (const day of days) expect(closingOf(day)).toEqual(openingOf(nextDay(day)));
for (const day of days) expect((await sheet(db(), of, dayOf(day))).difference).toBe(0);
expect(monthRows).toEqual(addUp(dayRows)); // each row, each column
expect(sum(monthRows.income)).toBe(-total(incomeSums)); expect(sum(monthRows.expenses)).toBe(-total(expenseSums)); // resultSums by payment date, to the fils
expect(sumOf(await incomeByMode(…))).toBe(sum(monthRows.income));
expect(sum(balances.cash) + sum(balances.bank) + sum(balances.pending)).toBe(sum(closing));
expect(openingOf(GO_LIVE)).toEqual(theOpeningList); // not a movement
// a closed day read again after late entries of every path: the same sheet and the same transactions
// the other institution's entries never show
// fees due: each started term's Due equals Σ of Fee collection's Pending list for that term; Total − Collected = Due
expect(sum(plan.lines.map((l) => lineByTerm(l, plan)))).toEqual(plan.terms);
```

- [x] **Steps 2–5:** run, fails; implement; run, passes (a year's sheet under 300 ms on `tests/int/scale.test.ts`'s data); commit "feat(accounts): reads of the sheets"

### Task 8: The dashboard

**Files:**
- Modify: `app/(staff)/accounts/page.tsx`, `lib/db/books/dashboard.ts`, `lib/books/dashboard.ts`, `lib/portals/index.ts` (menu words), `components/ui/chart-columns.tsx`, `app/(staff)/layout.tsx`
- Create: `components/books/{SheetTable,Transactions,Balances,Statement,FeesDue}.tsx`
- Test: `lib/books/__tests__/dashboard.test.ts`, `tests/e2e/accountant.spec.ts`, `tests/e2e/phone.spec.ts`

From the preview's source (`docs/design/accounts-sheets/source/page.tsx.txt` and its parts) with the data of Task 7. Blocks in its order: the sheet with its tabs, period picker, state and Print; Transactions (day) or Profit and loss and the Daily or Monthly summary; Account balances; Other receivables and Payables; Fees due; Income by payment mode; VAT; Tasks; Income and expenses. Address: `?institution=&by=&on=&show=`.
"All institutions" keeps Tasks and asks for one institution for the sheet (design §5.1). `resultOf`, `WithoutVat` and the three VAT switches go. `Statement` takes `Report["rows"]` and is used again by Task 11.

- [x] **Step 1: Write the failing browser test**

```ts
await expect(page.getByTestId("sheet")).toContainText("Closing balance");
for (const show of ["Income", "Expenses", "Other transactions", "Transfers"]) {
  await page.getByRole("radio", { name: show }).check();
  await expect(listTotal).toHaveText(sheetTotal(show)); // and only that amount column is there
}
await expect(page.getByText(/Needs action|Money today|On its way|Left today/)).toHaveCount(0);
// the page is as long as its content: document height − main's foot < 8 px, on every dashboard with this chart
// at 390 px the filter is a select and nothing is wider than the screen
```

- [x] **Step 2:** run, fails
- [x] **Step 3:** implement; the chart's hidden table goes into a `relative overflow-clip` box, and the page behind the menu takes the menu's colour. The menu's words change together with the titles of the pages they lead to
- [x] **Step 4:** run, passes; each period photographed at 1366 and 390 px and compared with pictures 01 to 06, 13, 14 and 17 to 19
- [x] **Step 5:** commit "feat(accounts): the sheets on the dashboard"

### Task 9: The two prints

**Files:**
- Create: `app/print/accounts-sheet/page.tsx`, `app/print/accounts-transactions/page.tsx`, `lib/workflows/books/print.ts`
- Test: `tests/int/books-print.test.ts`, `tests/e2e/accountant.spec.ts`

**Interfaces — Produces:**

```ts
export async function printSheet(user: AuthUser, o: { institutionId: string; by: By; on?: string }): Promise<SheetPrint | null>;
export async function printTransactions(user: AuthUser, o: { institutionId: string; day: string; show?: Show }): Promise<ListPrint | null>;
```

Both return null for an institution the login has no `accounts.use` in, and record one row in `export_log`: `what` `"accounts_sheet"` with `{ institutionId, by, from, to }`, or `"accounts_transactions"` with `{ institutionId, day, show }`, and the number of rows. `PrintButton` opens them. A4 upright, as the bus list.

- [x] **Step 1: Write the failing tests**

```ts
const p = await printTransactions(ACCOUNTANT, { institutionId, day: "2027-01-13", show: "expenses" });
expect(p).toMatchObject({ title: "Expenses, 13 Jan 2027", state: "Closed" });
expect(p.rows).toEqual(shown(await transactions(db(), of, "2027-01-13"), "expenses").rows);
for (const show of ["income", "expenses", "other"]) expect(totalOf(show)).toBe(rowOfTheSheet(show)); // printed = the day's sheet
expect((await printTransactions(ACCOUNTANT, { institutionId, day })).title).toBe("Transactions, 13 Jan 2027");
expect(logged).toMatchObject({ what: "accounts_transactions", filters: { day: "2027-01-13", show: "expenses" } });
expect(await printSheet(COORDINATOR, …)).toBeNull(); expect(await printSheet(ADMIN_OF_THE_OTHER, …)).toBeNull();
// browser: the sheet's Print with a filter chosen still prints the whole sheet; the list's print has no "Opening balance"
```

- [x] **Steps 2–5:** run, fails; implement; run, passes, each print one A4 page for an ordinary day; commit "feat(accounts): print the sheet, and the transactions as filtered"

### Task 10: Reserved cash, on hold, and who holds a petty cash box

**Files:**
- Create: `lib/workflows/books/set-aside.ts`, `components/books/SetAsideDialog.tsx`
- Modify: `lib/validators/books.ts`, `lib/actions/books.ts`, `lib/workflows/books/setup.ts` (`saveMoneyAccounts`), `app/(staff)/accounts/setup/page.tsx`, `lib/db/books/owed.ts` (`moneyAccounts`)
- Test: `tests/int/books-set-aside.test.ts`, `tests/int/books-setup.test.ts`

**Interfaces — Produces:** `setAside(actorId: string, input: { institutionId; account; amount: number; fromDay: string; note: string }, today: string): Promise<BooksResult>`; `moneyAccountsInput` takes `holderId` from `pickable` (`partyOfStaff` makes the party of a member of staff). Saving a holder also writes their name into `holder`, which an older box shows until then.

- [x] **Step 1: Write the failing tests**

```ts
expect(await setAside(ADMIN, { account: cash, amount: 200000, fromDay: TODAY, note: "School trip" }, TODAY)).toEqual(done);
expect(cashOf(TODAY)).toMatchObject([{ label: "Cash in hand", fils: held - 200000 }, { label: "Reserved cash", fils: 200000 }]);
expect(sheetOf(TODAY)).toEqual(sheetBefore); // no total moves
expect(expectedCash(TODAY)).toBe(held); // Day close still counts all of the cash
// more than the account holds → "too_much"; a closed day → "day_closed"; 0 releases it; the newest row up to a day is that day's
// a box held by "Driver" keeps that text until somebody is chosen; a closed box keeps its history
```

- [x] **Steps 2–5:** run, fails; implement; run, passes; commit; documents (`requirements.md`, `data-model.md`, `blueprint.md`, `design-system.md` with the wording rule, `remaining-portals.md` §2.7, §2.12, the wireframe's notes, `CLAUDE.md`'s maps); pull request 2

---

## PR 3: Reports

### Task 11: Basis, groups, net profit

**Files:**
- Modify: `lib/books/reports.ts`, `lib/db/books/reports.ts`, `lib/validators/books.ts` (`parseReportQuery`), `lib/workflows/books/export.ts`, `app/(staff)/accounts/reports/page.tsx`
- Test: `lib/books/__tests__/reports.test.ts`, `tests/int/books-reports.test.ts`, `tests/e2e/accountant.spec.ts`

**Interfaces — Produces:** `ReportQuery.basis: Basis` (`?basis=invoice`, else payment) for the profit and loss alone; `ReportRow.group?: "income" | "expenses" | "assets" | "liabilities" | "equity"`. The trial balance and the balance sheet stay the books' own; the VAT summary stays on the invoice date.

- [x] **Step 1: Write the failing tests**

```ts
expect(labels(pl)).toEqual(["Fees", "Others", "Total income", "Cleaning Items", …, "Total expenses", "Net profit"]);
expect(lastOf(plAtALoss).label).toBe("Net loss"); expect(lastOf(plAtALoss).fils).toEqual([-1690000]);
expect(groupsOf(balanceSheet)).toEqual(["assets", "liabilities", "equity"]);
expect(totalOf("Total assets")).toBe(totalOf("Total liabilities and equity"));
expect(exported.title).toBe("Profit and loss, by payment date");
// for the fictional month: P&L by payment date = the month sheet; by invoice date = the figures of today's golden test
```

- [x] **Steps 2–5:** implement; commit; documents
- [ ] Run, passes, compared with pictures 07 to 09; pull request 3

---

## PR 4: Pending settlement, Add, and the words

### Task 12: Pending settlement

**Files:**
- Move: `app/(staff)/accounts/on-its-way/page.tsx` → `app/(staff)/accounts/pending/page.tsx`; `on-its-way/page.tsx` stays as a `permanentRedirect` that keeps the query
- Modify: `lib/db/books/waiting.ts` (`onItsWay` → `pendingOf`), `lib/books/waiting.ts`, `components/books/SettleForm.tsx`, `app/(staff)/accounts/entries/page.tsx`, `lib/portals/index.ts`, every link to the old address
- Test: `lib/books/__tests__/waiting.test.ts`, `tests/int/books-settle.test.ts`, `tests/e2e/accountant.spec.ts`

**Interfaces — Produces:** `Waiting` gains `student: string | null`, `className: string | null`; `settledPayments(q, entryId): Promise<Waiting[]>`, what a settlement covered, read from its lines, so an old one lists its payments too.

- [x] **Step 1: Write the failing tests**

```ts
expect(rows[0]).toMatchObject({ day: "2027-01-08", no: "RLC-T3-2027-010", student: "Aisha Example", className: "Grade 2 A", fils: 125000 });
// three of four payments ticked one by one, 4,940.00 received for 5,000.00: the charges are 60.00 on the settlement date, the fourth stays
// a day ticks its payments, "All" ticks all; suggested ticks stay; a payment of more than 5 days is late; cheques one by one
// the opened settlement in Entries lists its payments; /accounts/on-its-way?institution=x leads to /accounts/pending?institution=x
```

- [x] **Steps 2–5:** run, fails; implement; run, passes, compared with picture 10; commit "feat(accounts): pending settlement lists every payment"

### Task 13: Add

**Files:** Modify `lib/books/forms.ts` (`hint` and the group lines go), `components/books/{EntryForm,Sides,AdjustmentForm}.tsx`, `app/(staff)/accounts/add/page.tsx`; Test `lib/books/__tests__/forms.test.ts`, `tests/e2e/accountant.spec.ts`

**Interfaces — Produces:** `markOf(kind: FormKind): "in" | "out" | "between" | "later"`; `journal(lines: Line[], name): { account: string; debit: number | null; credit: number | null }[]`.

- [x] **Step 1: Write the failing tests**

```ts
expect(Object.values(FORMS).map((f) => f.label)).toEqual(LABELS_TODAY); // groups and names do not change
expect([markOf("transfer"), markOf("to_person"), markOf("expense"), markOf("bill"), markOf("other_income")]).toEqual(["between", "between", "out", "later", "in"]);
expect(totals(journal(lines)).debit).toBe(totals(journal(lines)).credit);
// every `?form=` link opens its form; on a phone it is two steps, and Back keeps what was typed
```

- [x] **Steps 2–5:** run, fails; implement; run, passes, compared with pictures 11 and 12; commit "feat(accounts): Add without the grey texts, with a journal entry"

### Task 14: The words everywhere else

**Files:** Modify `lib/books/{kinds,dashboard,opening,day}.ts`, `lib/workflows/books/*.ts` (refusals), `components/books/*.tsx`, `app/(staff)/accounts/{entries,day-close,owed,money,month-close,setup}/…`, the bell, the exports; Create and Test `lib/__tests__/accounts-words.test.ts`

README §5 is the list. `book_entry.what` of an old entry cannot change, so a screen takes its label from the entry's kind (`entryLabel`), never from `what`. In Day close, "Given to <name>" (design §6.2).

- [x] **Step 1: Write the failing test:** every "Now" of README §5 that is a whole label is read from the README's own table, and looked for in string literals and JSX text of `app/(staff)/accounts`, `components/books`, `lib/books`, `lib/workflows/books`, `lib/db/books`, `lib/portals`; single words that live on elsewhere ("Date", "Has", "Owes", "Into", "Book", "Profit") are matched as a whole literal

```ts
expect(found).toEqual([]); // [file, line, word]
```

- [x] **Steps 2–5:** run, fails; implement; run with every `books-*` and Accounts browser test, passes, compared with picture 15 at both widths; commit; documents (`development-guide.md`, `docs/runbooks/uat.md`, the wireframe's notes); pull request 4

---

## PR 5: The other portals (design §9)

### Task 15: The coordinator sees no fees

**Files:** Modify `lib/db/students.ts` (`studentsList`: `fee` and `feeHint` only where `may(user, "fee.read", institutionId)`), `lib/applications/export.ts`, `app/api/students/export/route.ts`, `app/(staff)/students/page.tsx`, `lib/db/students.ts` `studentRecord` and its activity; Test `tests/int/students.test.ts`, `tests/e2e/students.spec.ts`

- [x] Failing test: for a coordinator of one institution who is an officer in the other, `rows.filter((r) => r.institutionId === COORDINATED).every((r) => !("fee" in r) && !("feeHint" in r))` and the other's rows have both; the file of a coordinator has no "Fee" column; the page's HTML holds no fee figure. Run, fails; implement; run, passes; commit

### Task 16: HR, Add staff opens the form

**Files:** Modify `app/(staff)/hr/staff/new/page.tsx`, `lib/db/hr/staff.ts` (`findPeople`), `lib/workflows/hr/staff.ts` (`addStaff`), `lib/actions/hr.ts` (new `samePeopleAction`); Delete `components/hr/FindStaff.tsx`; Test `tests/int/hr-staff.test.ts`, `tests/e2e/hr.spec.ts`

**Interfaces — Produces:** `samePeople(user, { institutionId, name, emiratesId, email, phone }): Promise<{ id: string; name: string; same: ("name" | "Emirates ID" | "email" | "phone")[] }[]>`, which tells of a person under the other institution no more than Find does today.

- [x] Failing test: each of the four points the person out with a link to a new employment; a same name alone can be saved with "Save anyway"; an Emirates ID in use is refused as today; the address with a person chosen still opens a new employment. Run, fails; implement; run, passes; commit

### Task 17: Transportation's lists, exported and printed

**Files:** Modify `app/(staff)/transport/students/page.tsx`, `lib/db/transport/students.ts`; Create `lib/transport/filter.ts`, `app/api/transport/students/export/route.ts`, `app/print/transport-students/page.tsx`, `lib/workflows/transport/export.ts`; Test `lib/transport/__tests__/filter.test.ts`, `tests/int/transport-list.test.ts`

**Interfaces — Produces:** `type TransportFilter = { gradeId?; divisionId?; areaId?; busId?; routeId? }`; `filtered<T extends TransportStudent>(rows: T[], f: TransportFilter): T[]`; `exportTransportStudents(user, institutionId, f, format): Promise<Buffer | null>` and `printTransportStudents(user, institutionId, f)`, each with a row in `export_log`.

- [x] Failing test: all 32 combinations of the five filters give in the file and in the print exactly the ids of the screen; a bus chosen lists its students with trip and pick-up; a class chosen shows bus and trips on each line; a login of the other institution gets null. Run, fails; implement; run, passes; commit

### Task 18: The icon, and My warnings

**Files:** Modify `public/brand/app-192.png`, `public/brand/app-512.png`, `app/icon.png`, `app/apple-icon.png` (the same sizes, "Raiz" alone in the brand's letters), `app/(staff)/my/page.tsx`; Test `lib/__tests__/pwa.test.ts`, `tests/int/hr-my.test.ts`, `tests/e2e/hr.spec.ts`

- [x] Failing test: My page has no heading "My warnings" for a person without one and has it for a person with one; the four files keep their sizes. Run, fails; implement, the icon looked at in 48, 180 and 512 px and inside a round mask; run, passes; commit; documents (the pull request is not opened yet)

---

## Before each pull request is called done
- [ ] All unit tests, all `tests/int/books-*`, `hr-*` and the tests of its tasks on a fresh database, the browser tests named in its tasks
- [ ] README §3 read row by row against the change: database, app, documents and proof
- [ ] The closed check by a reader who did not write it (`docs/audits/agreed-2026-12.md` → The audit), CI and the Codex gate green
- [ ] After the merge: the smoke test, the live screens looked at, status and journal

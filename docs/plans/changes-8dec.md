# The owner's changes of 8 Dec 2026: plan

**Asked** (the owner, in an app session, 8 Dec 2026): thirteen changes, plus a monthly due filter the client asked
for. The understanding was shown twice; the owner answered every question and approved the recommended answers to
the rest, word for word: "use defaults". Sources: requirements §4.3, §4.8, §4.9, §5 (the line on email), P2.1, P2.2,
P2.5, P2.6, P2.8 and **P2.12** (each "owner, 8 Dec 2026"), the decision logs of both wireframes (screen 13, F9),
ADR-041, data-model §12. Six PRs after this plan's own, in this order, each merged before the next starts; tick a task in
the commit that completes it. Questions go to the owner on WhatsApp (workflow §11). **The dashboard (PR 6): Q31 taken as A**
(the owner, 9 Dec 2026, "go ahead"); the owner may still change its design before PR 6 starts.

## The owner's answers (8 Dec 2026)
1. Request info, rejection, approval and the other steps **email the parents** (until 8 Dec nothing was emailed;
   requirements §5 said so for Phase 1, and the email plan M15 waited for after go-live). Now: "implement all emails",
   in Release 1. The school's Zoho mailbox already sends sign-in mail (invites, "Forgot password?", set on 30 Nov
   2026, go-live B2); the owner has put the app's mail settings in Vercel as well (8 Dec 2026, not checked here).
2. The fee list keeps **Pending** as its due filter (students owing on a term already due).
3. **Exports** of all four lists (submissions, students, the fee list, the payments log) as CSV, Excel and PDF.
4. **Paying more than is due** asks once before saving and says where the extra goes.
5. The **accountant refunds** (not cancel receipt): super admin, institution admin and accountant, each in their
   institutions. Replaces "the accountant only reads" of 7 Dec (ADR-040) for refunds.
6. **Request refund**: the admission officer, on an overpaid student, asks for a refund with an amount and a reason;
   the accountant, the institution admin or the super admin approves (the refund then runs as today, its letter and
   credit note issued) or declines with a reason. They are told in the app (a count beside "Refund requests") and by
   email.
7. **The class list** printout shows the father's name and mobile and the mother's name and mobile.
8. **Remove division**: only while no student (enrolled or withdrawn) is in it; a division no longer needed next
   year is simply not created for that year. Moving a student between divisions stays as it is (screen 12).
9. **Cards**: landscape, the current size (85.6 × 54 mm, the standard card), **one card per page of that size**, for a
   card printer; the A4 sheet of 8 goes. The QR of both cards holds the student's name, grade and division, admission
   number, and the father's and mother's names and mobiles (requirements said "admission number only").
10. **Activity**: the latest 5 entries, then "Show full activity".
11. **A professional dashboard** with charts and percentages (design below, approved first: Q31).
12. Both suggestions kept: a **call list** of the students with fees pending (parents' names and mobiles, amount due),
    and **today's collection** on the dashboard.
13. **A monthly due filter** on the fee list (the client): fees stay due by term, officially; a Month picker shows what
    each student should have paid up to and including that month against what is paid. Nowhere else changes.
14. Defaults approved: one-time fees count in the first month of their term (April, September, January); the rejection
    email gives no reason; mail is sent in the institution's name ("Raiz Global", "Raiz Learning Centre"); fee
    reminders are sent by a button, never on their own; a lost card's QR showing the parents' mobiles is accepted (the
    usual emergency contact on a school card).

## Decided here (technical, recorded in ADR-041)
- **Excel** with `write-excel-file` (MIT, writes `.xlsx` in Node, `toBuffer()`), a new dependency; every cell a string
  or a number, never a formula (a name starting `=` stays text). **PDF** of a list with `@react-pdf/renderer` (already
  used), A4 landscape, title, the filters in words, the rows, page numbers. One route per list takes `format=csv|xlsx|pdf`;
  `export_log.filters` records the format (no migration).
- **Refund requests** are a table of their own (`refund_request`), not a money record: a request changes state once
  (pending → approved or declined), audited; the refund it leads to is the existing insert-only refund. Approval runs
  `refundOverpaid`'s own checks in the same transaction, so a term no longer overpaid is refused.
- **Email**: M15's design (`docs/plans/M15.md`, decisions 1–8) carried over and widened: `email_send` is not tied to a
  document (`kind`, and `document_id`, `application_id` or `enrolment_id`); sent after commit with `after()`; one row
  per address and attempt; off with "Email is not set up" while the settings are missing. M15's staging step goes
  (production holds test data until go-live). M15 itself is replaced by PR 5.
- **The monthly figure** is pure (`lib/fees`): for month *m*, each term owes its whole total once its last month is
  ≤ *m*, nothing before its first month, and in its own term the month figures of its lines up to *m* plus its
  one-time lines (in the term's first month), never more than the term's total as it stands. A student's figure is the
  sum over the terms of what that term owes minus what it has been paid, never below 0 per term. Over a whole term it
  equals today's term figure (a golden-plan test).
- **Charts** are the design system's own SVG components (`components/ui/chart-*`), server-rendered, each with the
  same numbers as text or a table for screen readers; no chart library.

## PR 0: this plan and the records (branch `claude/changes-8dec`)
- [x] 1. Records: this plan, requirements, both decision logs, ADR-041, data-model §12, M15 and the roadmap marked
      replaced, status and journal.

## PR 1: lists (branch `claude/8dec-lists`)
- [x] 2. `write-excel-file` added; `lib/export` (`toXlsx(columns, rows)`, `listPdf(title, filters, columns, rows)`)
      beside `toCsv`. Check: unit (a cell starting `=`, `+`, `-` or `@` stays a string cell; numbers stay numbers;
      the PDF has one row per record and the filters line).
- [x] 3. The four export routes take `format`; each list's header shows **Export** with CSV, Excel, PDF (one menu, not
      three buttons); `export_log` records the format. Check: integration (each format of each list: scope as today,
      the same rows as the CSV, one `export_log` row); e2e downloads all three for one list.
- [x] 4. Monthly figure: `owedThroughMonth` in `lib/fees` with golden tests (each golden plan: month 3, 7 and 10
      equal the term figures; a joiner in October owes nothing for April–September; a one-time fee of Term 2 counts
      from September; a withdrawal's emptied term caps it).
- [x] 5. F1: a **Month** picker (Apr … Mar, empty = by term as today) in the filter bar; with a month the Pending and
      Fully paid tabs and their counts, the amount column ("Due to <month>") and the exports follow it; choosing a month
      clears the Term filter and the reverse. Check: integration of `collectionList` with a month (a monthly payer
      paid to October shows in Pending for November, not for October); e2e.
- [x] 6. **Call list**: the fee list's PDF is laid out for calling (student, grade · division, father's name and
      mobile, mother's name and mobile, amount due, an empty Notes column); the Excel and CSV gain the parents' names.
      Check: integration of the columns; e2e opens the PDF from the Pending tab.

As built (9 Dec 2026): `export_log.what` keeps its four names, the format is in `filters`; the Excel file's VAT
columns are numbers, so they add up; a PDF prints a date, a class and an amount as paper reads them and sizes its
columns by their longest word; a term's one-time lines count from its first billed month, so a pupil who joins in
October owes nothing to September; the Month picker's options read "To Apr" … "To Mar" and its empty option
"By term".

## PR 2: money (branch `claude/8dec-money`; one migration)
- [x] 7. **Paying ahead**: on F3, an amount above Pending (and within the year's balance) asks before saving: "AED X is
      more than the AED Y due now. AED Z goes ahead to Term 2 (and AED W to Term 3)." with Save payment / Change
      amount; the split shown is `allocate`'s. Check: unit of the wording's split; e2e (above Pending asks, at or below
      does not, above the balance is refused as today).
- [x] 8. **The accountant refunds**: `fee.refund` added to the accountant in the permission table; F2 shows Refund to
      them; cancel receipt unchanged. Check: authz unit (accountant refunds in their institution, not another, never
      cancels); integration of `refundOverpaid` by an accountant.
- [x] 9. Migration: enum `refund_request_status` (`pending`, `approved`, `declined`); table `refund_request` (`id`,
      `enrolment_id` → enrolment, `institution_id`, `term` 1–3, `amount` > 0, `reason` not blank, `requested_by`,
      `requested_at`, `status`, `decided_by`, `decided_at`, `decline_reason`, `refund_id` → the refund), one pending
      request per enrolment and term (partial unique index), a check that an approved row has its refund and a
      declined one its reason; audit trigger; RLS on, no policies. Check: `pnpm db:reset`; integration (each check
      refuses; anon sees nothing).
- [x] 10. Workflows `requestRefund` (new action `refund.request`: the officer; amount ≤ the term's overpaid),
      `approveRefundRequest` (the approver's date, method and reference; runs the refund in the same transaction),
      `declineRefundRequest` (a reason). Check: integration (an officer requests, an accountant approves: refund,
      credit note, request approved and linked; a second pending request refused; approve after the overpay was
      carried refused "no longer overpaid"; another institution's approver refused).
- [x] 11. Screens: F2 shows **Request refund** to the officer on an overpaid term (beside Carry) and the request's
      state ("Refund requested · waiting", "Declined: <reason>"); a **Refund requests** page under Fees (pending first,
      then the last 30 days decided) with Approve (the refund's fields) and Decline; the sidebar item shows the pending
      count to whoever may refund. Check: e2e officer → accountant at desktop and 375 px.

As built (9 Dec 2026): the question is a dialog titled "Pay ahead?"; while nothing is due (before the year starts)
it read "Nothing is due now. AED X goes ahead to Term 1.", so every payment taken before 1 April asked (Q32). **Q32 B**
(the owner, 9 Dec 2026): while nothing is due, the first term that still owes counts as due (`paidAhead`), so only
what goes past it asks. Cancel receipt now checks `receipt.cancel` (it checked `fee.refund`), so the accountant refunds and never
cancels. `refund_request.institution_id` is a plain key to the institution, and `refund_id` with `enrolment_id` point
at the refund's own pair, so a request can only name a refund of its student. A refusal on approval (no longer
overpaid, overpaid by less, no TRN) leaves the request waiting, to be declined. F2 keeps Refund for whoever may
refund while a request waits, with a link to the Refund requests page; a request's state shows on F2 whether or
not the term is still overpaid (carried since), a declined one for the 30 days it stays on the requests page (Codex,
#174); the e2e's "at or below Pending does not ask"
runs only on a day something is due, and `paidAhead`'s unit test holds it on every day.

## PR 3: divisions, cards, activity (branch `claude/8dec-divisions`)
- [x] 12. **Class list**: father's name and mobile, mother's name and mobile; landscape A4. Check: integration of the
      list's facts; e2e of the print page.
- [x] 13. **Remove division** on the division record (a workflow button with a confirm, not behind the switch), for
      whoever may create divisions: refused while any enrolment, enrolled or withdrawn, names it. Check: integration
      (empty removed and audited; one with a withdrawn student refused; another institution refused); e2e.
- [x] 14. **Card pages**: `renderCardsPdf` puts each card on its own 85.6 × 54 mm page (no A4 sheet, no keylines); the
      division's Print ID cards and Print OT cards and a single card all use it. Check: unit (page size, one page per
      card); e2e opens a division's cards.
- [x] 15. **The QR**: both cards' payload as plain text lines (Name, Admission no., Class, Father, Father's mobile,
      Mother, Mother's mobile; a missing parent left out); the card facts gain the mobiles, so a changed mobile issues a
      new card version (as any printed detail); error correction stays M; requirements §4.9 amended. Check: unit of the
      payload; a decode test of the QR image (the payload reads back whole); one card scanned by a phone at the live
      check.
- [x] 16. **Activity**: the application's Activity tab and F2's Activity show the latest 5, then "Show full activity"
      (a link that loads the rest). Check: e2e.

**As built (PR 3).** The class list is still an HTML print page, now `@page A4 landscape`, with the mobiles in the
app's own format. Remove division is always on the record, under the roll's buttons; its confirm says the rule, the
workflow (`removeDivision`) locks the division's row as allocating does and refuses while an enrolment names it, and
the composite FK is the database's backstop. Cards: `renderCardsPdf` writes one 85.6 × 54 mm page per card and the
keyline is gone; the face is unchanged, so the template stays `card-3`. The QR's text is `qrText` (the father first,
a parent or mobile not on record left out, a mobile as the screens show it); the image is drawn at 8 px a module so
the longest payload (two 39-letter names and both mobiles) still reads at a card printer's 300 dpi (unit test). A
card made before this PR keeps the admission number as its QR until one of its details changes: no migration and
no rewrite of documents. The application's Activity tab keeps its oldest-first order and shows the latest five of
it; F2's is newest first; both links add `?activity=all`. The phone scan at the live check is the owner's: the
agent's browser cannot scan a printed or on-screen code with a phone.

## PR 4: today's collection and the call list on the dashboard (branch `claude/8dec-today`)
- [x] 17. Dashboard for whoever reads fees: **Today's collection** (money received today, receipts, by method, net of
      today's refunds, linked to the payments log for today) and **Pending now** (students and AED, linked to the call
      list). Built inside the current dashboard so PR 6 only rearranges it. Check: integration of the figures; e2e.

**As built (PR 4).** `feeFigures` (`lib/db/collection.ts`) reads the day through `paymentsLog` and what is pending
through `collectionList`, so the cards can never disagree with the payments log for today or with the fee list's
Pending tab. The dashboard's institution tab narrows both, and both links carry it: the payments log opens narrowed
to that institution (`?institution=`, named under its filters with Clear; F6 has no picker of its own) and so does
its export. The dashboard's institution choices are now every institution where the user reviews, allocates or reads
fees (`DASHBOARD_SCOPE`), so an officer of one institution who is the accountant of another chooses between both and
no fee figure is shown under the wrong name. Today's collection shows what came in, its receipts, each method that took money, and Refunds today and Net
only on a day with a refund. Pending now links to the fee list's Pending tab, whose Export gives the call list as
a PDF. The accountant still starts on the fee list and does not see the dashboard until PR 6, as that PR's design
says. Also here: the class list's admission number stays on one line (it wrapped at PR 3's live check).

## PR 5: email (branch `claude/8dec-email`; one migration; replaces M15)
- [x] 18. `nodemailer` added; `lib/email/mailer.ts` (transport from `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
      `SMTP_PASSWORD`, `MAIL_FROM`, all optional; none → off), `lib/env.ts`, `.env.example`, the env-names guard; the
      sender's name is the institution's. Check: unit (off without settings; a message carries only what its kind
      names).
- [x] 19. Migration: enum `email_kind`; table `email_send` (`id`, `kind`, `document_id`, `application_id`,
      `enrolment_id`, `to_address`, `status` sent | failed, `error`, `sent_by` (null for the public form), `sent_at`),
      a check that it names its subject, insert-only trigger, audit trigger, RLS on, no policies. Check: integration.
- [x] 20. Workflow `sendEmail(kind, subject, by)` scheduled with `after()` from the actions: **form received** (the
      reference number), **more information needed** (the officer's note; the parent contacts the office, no link),
      **not accepted** (no reason), **approved** (the admission letter attached), **division allocated** (grade and
      division), **payment** (the receipt attached; the first email is the original, later prints COPY),
      **refund** (refund letter and credit note), **receipt cancelled** (the credit note), **fee reminder**, and to
      staff: **refund requested** (to the approvers of that institution). Parents' addresses: father's and mother's
      on file, the same address once; none → nothing sent and the screen says so. Check: integration per kind (stream
      transport): recipients, attachment, the row; a throwing send leaves the save in place.
- [x] 21. Screens: **Send again** on a payment, **Send to parents** on the Letter tab, the state line (Emailed to … at
      …, Failed: Send again, No email on file, Email is not set up); **Send fee reminder** on F1's Pending tab for the
      ticked students (or all shown, at most 200 at a time), the reminder naming the amount due (by term, or to the
      chosen month). Check: e2e with the local mail catcher (Mailpit) at desktop and 375 px.
- [x] 22. Records: go-live B5 (the five names, already set by the owner: checked by the live check's first real
      mail), UAT steps 42, 43, 67 and new steps for the parent mails, the wipe reaching `email_send`, M15 marked replaced,
      CLAUDE.md's map.

**As built (PR 5).** One migration, `20261209150429_email_send`: the enums `email_kind` and `email_status`, the
table with two checks (`email_send_subject`: it names a document, an application or an enrolment;
`email_send_error`: an error exactly when it failed), an index on each subject with `sent_at`, the insert-only
trigger, the audit trigger, RLS on with no policy. `sent_by` has no foreign key (as the audit log's actor).
`sendEmail(job, by)` in `lib/workflows/email.ts` takes a job that names its kind and its subject (a form, a
student's year, a refund request, or the money documents) and is the only writer of `email_send` (guard test);
the actions schedule it after the response through `lib/email/after.ts`.
- **Who is written to.** Before approval: the father's and the mother's address on the form. After approval: the
  guardians on file. A refund request: the active staff with a role that may refund at that institution (the
  accountant, the institution admin; a Super Admin holds no grant there and is not mailed). The form's own
  required "Email ID" is not used. **Changed by Q33** (the owner, 9 Dec 2026): the form's required Email ID (the
  student's own after approval) and the mother's, never the father's. A manual entry also sets off "form received". That mail carries the
  form's reference and not the student's name: a stranger can set it off, so nothing typed on the form is sent on.
- **Money documents** go through the print record with `via = 'email'` (`recordPrints`): the first email of a
  receipt is its original, so a print at the counter after it says COPY, as P2.9 agreed. If no address took the
  mail the print is taken back and the original is still to come. A refund's mail carries the refund letter and
  the credit note; a cancellation's carries its credit note and names the receipt it cancels.
- **What the screens say**: Emailed to … at …, Failed: … (on its own line), No email on file, Email is not set up,
  Not emailed, and "Emailing to …" in the moment after a save. Send again needs `fee.read` at that institution
  (whoever may open the receipt), Send to parents `application.review`.
- **Send fee reminder** shows on the Pending tab only while email is set up: a tick box per student (the header
  box ticks all shown), at most 200 at a time, a student with no address cannot be ticked. The amount is worked
  out again on the server under the list's own filters: by term, one term, or up to the chosen month. A run sends
  one mail after another once the page has answered (`shortcut` in `lib/email/after.ts`: past about 200 mails or
  the host's time limit it needs a queue).
- **Kept and removed.** A mail's row is never changed or deleted, with two exceptions that the trigger allows: the
  yearly purge of rejected forms takes their mails and the audit copies with them, and the pre-go-live wipe
  reaches `email_send`.
- **Locally and in CI's e2e** the mails go to the Supabase CLI's mail catcher (`smtp_port = 44325` in
  `supabase/config.toml`, read back at `:44324`); `playwright.config.ts` points every e2e run at it, whatever
  `.env.local` holds, so a test run never reaches a real mailbox. A dialog that says "Emailing to …" looks again
  every few seconds (`components/Recheck.tsx`) until the outcome is there. Not checked: the daily sending limit of the school's mailbox at Zoho.

## PR 6: the dashboard (branch `claude/8dec-dashboard`; after Q31)
**Design for approval (Q31).** One page for every role, its parts shown by permission, the scope bar (institution)
over all of it, as the design system's List/Dashboard template. Numbers first, then charts, then the lists that need
action.
- **Top row, figures with a comparison**: Awaiting approval (with the oldest's age), Needs info, Awaiting division,
  Enrolled (admissions roles); Collected this year (AED and % of the year's fees), Pending now (AED and students),
  Today's collection (AED, receipts), Refund requests waiting (fee roles).
- **Charts** (each with its numbers as text):
  1. Admissions this year: a bar from Submitted to Enrolled with Needs info and Rejected beside it, counts and %.
  2. Students by grade: a bar per grade, coloured by institution.
  3. The year's fees: a ring of Collected, Pending (due), Not yet due, with % and AED.
  4. Money received by month, April to March, net of refunds.
  5. Payments by method: a short bar each (cash, card, transfer…), AED and %.
  6. Pending by grade: AED per grade, linked to the call list for that grade.
- **Lists**: the oldest forms awaiting approval (as today), the students owing most (top 10, linked to their fees),
  this intake's facts (as today, as small bars).
- The accountant starts on this dashboard (today they start on the fee list) and sees the fee parts only.
- [x] 23. Chart components (`chart-bar`, `chart-ring`, `chart-columns`) in `components/ui/` with their spec in
      `docs/design-system.md`. Check: unit (a ring's arcs add up to 100%; zero data shows the empty state); axe in e2e.
- [x] 24. `dashboardData` gains the fee and grade figures, scoped. Check: integration (an officer of one institution
      sees its figures only; the year's fees = collected + pending + not yet due).
- [x] 25. The page as designed, desktop and 375 px, captures in `docs/ui-audit/screenshots/8dec/`. Check: e2e,
      captures looked at.

**As built (PR 6).** One page for every role: `app/(staff)/dashboard/page.tsx` shows the admissions parts (four figures,
Admissions this year, Students by grade, Awaiting approval, This intake) to roles that review or allocate, and the fee
parts (Collected this year, Pending now, Today's collection, Refund requests waiting for whoever may refund; the
year's fees ring, Money received by month, Payments by method, Pending by grade, Students owing most) to roles that
read fees. The accountant now starts here (the redirect to the fee list is gone; Dashboard is in their sidebar) and
sees fee parts only. `dashboardData` moved to `lib/db/dashboard.ts` (it reads fee figures through `lib/db/collection`,
which sits above `applications` in the imports) and returns `admissions`, `grades` and `fees` beside its old fields.
The year's fees are the plans term by term: collected is what is paid up to each term's total, pending what is due
and unpaid (exactly the fee list's Pending tab), not yet due the rest, so the three add up to the year's fees; money
paid above a term's total is not counted as collected. Money by month is net of refunds and runs April to March, with a leading "Before Apr" column for money received before the year starts (every real payment today, as a payment cannot be dated in the future) and a trailing "After Mar" one, each only when it is not zero, so the columns add up to the net money in;
Payments by method is money in (not net). Admissions this year: Submitted is every form of the year, Approved those
past approval, Enrolled, then Needs info and Rejected, each against all forms. Students by grade counts the year's
enrolled students, coloured by institution with a legend. Dropped: the "Your institutions" card (the scope bar
names them). A phone shows the month columns without their short figures (no room); their full figures are in a
table for a screen reader. New dev dependency `axe-core` (the e2e spec runs it; recorded in ADR-041 and the
architecture). Captures in `docs/ui-audit/screenshots/8dec/` (officer and coordinator, 1440 and 375 px, with
fictional demo pupils and money that were removed afterwards). Not seen with data in the captures: Pending by grade
and Students owing most, because the year starts in April 2027, so nothing is due yet; their data is integration-tested.

## Definition of done (each PR)
`pnpm typecheck`, `pnpm lint`, `pnpm test`; `pnpm test:int` and `pnpm e2e` in CI; Codex's gate; `db-push` after a
migration's merge; the live check (screenshots looked at); status and journal.

## Not in this plan
Automatic fee reminders on a schedule, WhatsApp or SMS to parents, a parent's link back into the form, emailing the
ID or OT card. Ask before adding any of them.

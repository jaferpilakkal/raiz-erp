# Stage 4: the Parents portal (M21)

The fourth of the six stages of `docs/audits/data-relations-2026-12.md` §11. It builds the Parents portal as drawn in
`docs/wireframes/raiz-parents-wireframe.html` v1.1 (screens P0 to P13, approved by the owner on 19 December 2026), the office's
two screens of it (Families, P11; Payments to match, P12), and changes the parts of Admission, Fee collection, Teachers,
Transportation and Accounts that hold or show what a family sees. Eight pull requests, one branch `claude/s4-<name>` each, into
`main`, one after the other. No plan waits for the owner's yes (the owner, 21 Dec 2026); it is built once it has passed its audit.

Sources: the fixed list `docs/audits/agreed-2026-12.md` (four lines here: A9, A14, B6, C4), the audit's §10.4 and §11 (five DR items:
DR-05, DR-29, DR-42, DR-67, DR-71), ADR-048 and ADR-049, `docs/remaining-portals.md` §1.2, §1.3, §1.5, §1.6, §1.7, §4.5, §5.7, §6, §10.1
to §10.3 and §10.7, `docs/blueprint.md` §3, §5 and §5.1, the plans of stages 2 and 3 (what they built for this stage to call), the
portal menu (ADR-052), and the "New portal checklist" of `docs/design-system.md`. Tick a task in the commit that completes it. A
task's brackets name its lines, items and screens; their full text is in the list, the audit and the drawing and is not repeated here.

**Goal.** A family signs in once and sees every child, at both institutions, on the phone first: the class, absences and remarks,
the fees, and the bus. It pays each institution online, asks for leave and transport changes, and asks the office to change a phone
number, an address or a health note. The office keeps one record per family; a change to it reaches every child.

## Questions for the owner
1. **Q40: may the live site's test data be rewritten once for PR 1?** Each child's parents become one family record: children
   whose forms give the same email join one family, their father and mother are kept once on it, and the home address (villa) moves
   from the child to the family. No real data is there yet. Deleting or rewriting data is always the owner's to allow
   (workflow §3), so it is answered in a Claude session, as Q37 was. It blocks PR 1's `db-push`, and so its merge; nothing can be
   built before PR 1 is merged, since every later PR reads the family. **I recommend yes.** **Answered A** (the owner, 23 Dec 2026
   06:12 UAE, in a Claude session): yes.

Everything else is settled by the drawing, the list and the owner's answers. The small gaps are decided below; the owner may
overrule any of them. The five most worth a look: gaps 1, 4, 8, 11 and 15.

## From the owner, before families pay online (not questions; nothing waits for them to be built)
1. **Each institution's Nomod key and webhook secret** in Vercel's settings (A9: "the key is a hosting setting, not a screen").
   Secrets are the owner's (workflow §3); the names are in `.env.example` with PR 6. Until an institution has them, its Pay button
   and payment link do not show (gap 15).
2. **The hourly run's secret on GitHub**, for the invitations sent 40 an hour at launch (decision 6): `scripts/ops/cron-secret.mjs`
   sets it without showing it, as it set Vercel's. Until then the daily run sends one batch a day.
3. **Supabase's limit on sign-ins raised**, before the families are invited: it counts by address, and all parents and staff reach it from the app's server
   (`docs/runbooks/go-live.md` B2; found while building PR 2).

## What you will notice, in order

| PR | What changes |
|---|---|
| 1 | One **family** record above the children: a new phone or address is saved once, for every child. Nothing looks different yet |
| 2 | A family's own **login**, apart from staff even with one email; the invitation comes with the admission letter |
| 3 | **Families** in Admission's menu: the family's record, its login, its emails, and what parents ask |
| 4 | The parent's **Home** and **a child's page**, on the phone first; a child who has left |
| 5 | The parent's **Fees**: the same figures as Fee accounts, and every receipt |
| 6 | **Paying online** by Nomod, one institution at a time; **Payments to match** and the payment link for the officer |
| 7 | **Leave**, **Transport** with the bus on the map in its trip times, and **Circulars** |
| 8 | The parent's **bell** and the **emails**, the reminder on the 28th among them |

## The order, and why
1. **The family first** (PR 1): the login hangs on it, the office's screen keeps it, and every parent page reads it.
2. **The login before the pages** (2 before 4 to 8): a page is built behind the check that keeps it to its family.
3. **The office's record before the parent's asking** (3 before 4): a change the parent asks for is answered there.
4. **Fees before paying** (5 before 6): Pay now pays exactly what Fees shows.
5. **One at a time**: the schema has one writer (workflow §4). Each PR with a migration is merged and pushed to production before
   the next is opened.

## The test data in production
Production holds fictional data only.
- PR 1 makes the families (Q40): one for each email the children's records give (written small and trimmed, as the login compares
  it), one of its own for a child with none. Its father and mother are the newest-approved child's; the home (villa) is that
  child's. It stops, with a count and nothing changed, if a child would be left without a family. Every other row only moves its
  key.
- Every other migration only adds: tables, columns, kinds of email and of the lock switch's log.
- **No live check signs in as a parent** (the agent never types a password, workflow §2). The live check tries Families, the
  record of a "Livecheck" family and its requests, Payments to match and the payment link (copied, never paid). The parent's pages
  are tried end to end in the browser tests and photographed on the test copy; the owner can try them with a made-up form of their
  own email.
- The wipe before go-live takes every family, login (with its sign-in), request and online payment.

## How the two institutions stay apart (ADR-048)
- **The family is the one shared record of this stage** (blueprint §3, D1): one login, one father and mother, one home, shared by
  both institutions as the student is. A phone or address saved by one institution's office is the family's.
- **Everything else stays with its institution and year**: fees, payments and receipts, absences and remarks, the bus place, the
  area and the pick-up point. A parent pays **each institution separately** (DR-67, Q14): one Nomod payment never holds both.
- **Which office may act on a family** (DR-42, A14, Q18): an office granted at an institution where a child of the family has a
  current enrolment, or an unpaid balance either way, may change the family's and that child's person details (contacts, home,
  health). Never the other institution's enrolment facts (area, transport, pick-up point), which only that institution changes.
- **New cards** only for the saving institution's children of open years (Q17); the other institution's follow when its office
  next saves the child.

| Who (P0) | What they may do here | Asked as |
|---|---|---|
| The family's login | Its own children's pages, fees, payments, requests and circulars; nothing of another family; never a change to a record | the family's own login, `requireFamily` (decision 2) |
| Admission officer, institution admin, super admin | Families (P11): the record, its login, answering what parents ask, by the rule above | `family.manage` (new) |
| Admission officer (fee collection) | Payments to match: give a payment to a student; the payment link on a fee account | `fee.collect` |
| Whoever may refund | Mark a payment to match as paid back in Nomod | `fee.refund` |
| Class teacher, coordinator | Answer leave requests (P6), as built in stage 2 | `class.teach`, `class.cover` |
| Transport coordinator | Answer transport requests and verify the pin (P7), as built in stage 3 | `transport.manage` |

## Small gaps in the drawing, decided here (told to the owner, who may overrule)
1. **A later form's contacts.** When a second child's form is approved into a family, its father's and mother's phones and emails
   and its home are the family's newest word: they replace the family's, and the approving
   institution's children get new cards (Q17). What was there before is in the change log; P11 draws no notes on a family's record. A form that gives the same details changes nothing.
2. **A child without an email** (a pupil carried over from before the system) has a family of its own with no login, under "No
   login yet". The office gives it an email behind the lock (P11), which invites it.
3. **The first contact** ("First contact Imran Rahman, father", and "Dear …" in every mail) is the father when the form names one,
   else the mother. It is worked out, not stored, and so never falls out of step.
4. **Add a child** (P11) moves a brother or sister whose form gave another email into this family, with its record. The family it
   leaves, when it has no child left, loses its login. The child's form keeps the email it gave.
5. **Which children a login shows** (P10): every child of the family from approval on (before a division, the class says "Not given
   yet"); a child who has left until nothing is owed either way. A family with no child left loses its login (P10: "If it was the
   only child, the login closes").
6. **The invitation** works once and for 7 days; a new password's link for an hour (decision 3). "Send a new invitation" ends the
   one before. A family invited by "Invite all" in the last 7 days is not invited again.
7. **What a parent may ask to change** (P3): Contacts (phones, emails, home) and Health (one child's). The request is free text, as
   drawn; the office types the new values in the answer window P11 draws, with its own fields and "Save and answer". Answering is a
   workflow action, which is an ordinary button and never behind the switch (CLAUDE.md), so the drawing settles remaining-portals
   §6's "behind the switch": the values are saved into the record, as the switch's save would. A request waits until answered,
   declined with a reason, or taken back. A Health request is closed when its child leaves; a Contacts request, which is the
   family's, only when the family has no child left.
8. **Two amounts and nothing else** (P4, P13): a parent pays "This month" or "Everything pending" of one institution's children,
   each child's part as Fees shows it; nothing can be typed. An institution with nothing to pay shows no button.
9. **The oldest term first** (P5): each child's part is placed as at the counter, by the same function, one receipt each.
10. **A payment that cannot be placed** (P5, P12) goes, whole, to Payments to match: no Raiz reference on it, an amount that is not
    the one asked, or a child's part now above what that child has pending (paid at the counter meanwhile). Nothing is split by guess.
11. **The map in trip times** (P7): the child's own bus, only between the morning and the afternoon times on the bus's page (R6),
    the School mark when Masters has it. Under the map, as drawn: the bus and the time of its last position ("Bus 1 at 14:02") and
    the hours the map works; "No position right now" when the bus sent none in the last five minutes, as R10 counts.
12. **A child on no bus yet** shows Transport with "Not on a bus yet" and the Start form when the child does not use transport.
13. **The days away** (P6) are the year's absences as the class teacher recorded them, counted as ADR-055 counts them (a holiday
    never, A10).
14. **The doctor's note** (P6) is kept as the stage 2 request's file and opened by whoever has the class that day (the class
    teacher, or the coordinator on cover, remaining-portals §4.5), as the request itself.
15. **Online payment not set up.** Until an institution's Nomod key is set (From the owner, 1), Fees shows its amounts without a
    Pay button and the fee account offers no payment link.
16. **The reminder on the 28th** (P9, P13) goes to a family that has not paid up to the end of that month at either institution:
    one mail, as drawn (to every family with an address, the login email or the mother's), with what each child owes to the end of the month and to which institution, last year's debt included, all
    that is pending of the term, and Pay now, which opens Fees after signing in. It rings the parent's bell too. A family that is up
    to date gets none. If the 28th's runs are missed, the next day's send it, once. It has runs of its own, four a day from the 28th to the month's last day (09:00 to 13:00 UAE): the daily run is ended by the host after 300 seconds, and February has one day for all of them.
17. **The leaving certificate** on P10 and re-registration (P0, P9) are stage 5's: the row and the mail come with it.
18. **A re-registration form with another email** (decided while building PR 1): the form's email decides, as for a new child (C4). A child alone
    in the family keeps it, and the family's login email becomes the new one; a child with a brother or sister goes to the family that has
    that email, or to a new one, and the office can bring them together again with "Add a child" (P11). A child who reaches a family that is
    already there brings no parent along: the form's parents are added to it, never one from the family left, who may be a stranger to its
    children and would get their mail.
19. **A child who has left everywhere** (decided while building PR 1): when no institution has a year of theirs that has not ended and nothing is owed, the office
    where they last were may still correct the record, as today; the rule of A14 only decides between two offices. A year counts as ended by its status
    (Completed, Withdrawn), which stage 5's year end sets for every child.
20. **A withdrawal dated ahead** (decided while building PR 4): the parent's pages follow the day: until it the child is shown at school, with the class, the bus, new circulars and the month's fees; from the day after, "Left on".
    Nothing new can be asked from the moment the office saves it (leave, transport, a change), as the functions of stages 2 and 3 already refuse by the status.
    The bus follows it everywhere since PR 7: the seat, the lists, the printed list. A route, a bus or an area held only by such a child is removed after the day. The class teacher's lists and the Bus line on the student's page still drop the child at once: stage 5.
21. **A payment for several children that waits** (P12; decided while building PR 6): the drawing offers "For a student" and "Pay it back". A payment Raiz asked for with more than one child also offers "For the children it was paid for", since the whole of it
    seldom fits one child. Each gets the part that was asked, or none does.
22. **An overpaid term** (decided while building PR 6): a parent is never asked for more than the year still owes in all. Where one term holds too much and another lacks, Fee accounts shows what the second lacks until the office carries the money over; the parent's Fees shows
    the difference, which is what the counter would take.
23. **A child away whose leave was rejected** (decided while building PR 8): P9 sends the mail "if no leave was asked for". It goes for a rejected request too, as stage 2 built it ("No approved leave covers this absence"), since the child is not at school and the school had said no;
    Home and the bell say nothing then, because leave was asked for. While a request waits no mail goes.
24. **Where the pages differ from the drawing on purpose** (the audit of the finished stage): the payment link's window says "It works for 30 days", since the drawn "The same link as in the parent's Fees" is no longer so (ADR-060); "Receipts and report cards" of a child who left opens the
    child's page, which holds the report cards and leads to Fees; Emails sent has a row for each receipt, since each is a mail of its own; the invitation says "the letter, the year, the fees and the bus", not "her", which we would have to guess; Invite all's window says "about 40 at a time", which is true with Q41 answered either way.
25. **A login that holds both institutions** (a super admin, or an officer granted at both; found by the audit): what it saves on a family's record it saves for both, so the children of both get new cards. An officer of one renews that institution's only (Q17), and a child's own page always its own institution's.
26. **The mails about a form** (received, more information, not accepted; found by the audit): they are on the form's record, not on a family's. A form belongs to no family before it is approved, and anybody can type another family's email into one.

## Decided here (technical, recorded)
1. **Tables** in `lib/db/schema/family.ts`, read through `lib/db/family/` (the parent's side) and `lib/db/families.ts` (the office's),
   written only by `lib/workflows/family/` (the guard test's owner list). The parent's pages in `app/(family)/family`: the home,
   `children/[enrolmentId]`, `fees`, `pay`, `leave`, `transport`, `circulars`, and `sign-in`, `choose-password`, `forgot-password`.
   The office's in `app/(staff)/families`.
2. **Two logins, one email** (B6, DR-29; ADR-059, written with PR 2). Supabase keeps one sign-in per email, so a family's sign-in is
   made under an address of Raiz's own, built from the family's id, never shown and never mailed. The parent types their own email;
   the server finds the family and signs in under that address. Staff sign in as today. `loadAuthUser` already refuses a login with
   no staff profile; `requireFamily` refuses one that is not a family's, or is closed. One browser holds one of the two at a time.
3. **Links are Raiz's own**: an invitation or a new password is a random token kept as a hash, used once, 7 days or an hour (gap 6);
   the password is set through Supabase's admin API. Supabase's own links last a day at most, and the invitation goes with a
   letter a family may open days later.
4. **One check for every parent read and write**: `familyScope(familyUser)` gives the enrolments the login may see (gap 5); every
   page, document and action asks it first, as staff pages ask `collectionScope`. A parent's request goes through the functions
   stages 2 and 3 built for it (`askLeave`, `takeBackRequest`, `askTransport`, `takeBackTransport`, `placePin`,
   `circularsOfEnrolment`), with the family's sign-in as `askedBy`.
5. **An online payment** (DR-67, A9; ADR-060, written with PR 6): `online_payment`, one per institution and attempt, unique by
   Nomod's id, with one `payment` per child under it (`payment.online_payment_id`; `created_by` is then empty, a check keeps one or
   the other). Nomod's hosted checkout is made with the institution's own key and Raiz's reference; its webhook, one address per
   institution, is checked for the signature and recorded once by Nomod's event id (`nomod_event`), however often Nomod repeats it.
   The format is read from Nomod's documentation when PR 6 is built, and tested with its recorded examples.
6. **The invitations queue** (P11): a mark on the family's login; the job sends up to 40 a run and stops at the first refusal of the
   mailbox. An hourly GitHub schedule calls the run for this job alone with its own secret (ADR-047 said another trigger would be
   needed); the daily run sends a batch too.
7. **Email kinds** `family_invite`, `family_password`, `family_answered` and `month_reminder`, each about a family; `email_send` gets
   `family_id`, set on every mail to a family, so Emails sent (P11) reads one place (DR-71). **Where a family's mail goes:** the
   family's login email, and whoever else gets it today (the mother's email); once the login email changes, later mail goes to the
   new one (blueprint §5).
8. **Read marks of a family** (the bell, circulars) are tables of their own, keyed by the family (father and mother share the login), not audited, as
   `bell_read` is not; `bell_read` and `circular_read` stay staff's.
9. **The wipe** before go-live takes all of this stage's rows and every family's sign-in.
10. **Action** `family.manage`, for the admission officer and the institution admin by the existing rule.
11. **The parent's pages** are phone first and follow the "New portal checklist"; the bell is `components/Bell`, fed by its own
    family reader.
12. **A child's files for the parent** (P2, P3, P8): one route, `app/api/family/files/[kind]/[id]`, for the photo, report cards, the
    timetable, a remark's file and a circular's file, each checked by `familyScope` first, then served as the staff routes serve
    them (stage 2, decision 8). Documents (letter, cards, receipts) keep their own route, `app/api/family/documents/[id]`.
13. **No online payment has a staff member** (DR-67): `payment.created_by`, `term_entry.created_by` and `book_entry.created_by` may
    be empty for one, a check keeping one or the other; every list that shows who took a payment (F6, the day close, the books'
    entries) shows "Payment link" for it, as Accounts A4 draws.

## Every pull request also
As stage 2's plan says under the same heading, each point: the full checks and `pnpm db:reset`; every golden test unchanged; each new
table in RLS, the audit (but the read marks), the guard test's owner list and the wipe with its test; the seed; the "New portal
checklist" of `docs/design-system.md`; each screen photographed at desktop width and 375 px and compared with its drawing in the PR;
`docs/data-model.md`, `docs/requirements.md`, `docs/blueprint.md` §5.1, CLAUDE.md's map, status and journal; after the merge
`db-push`, then the live check.

## The pull requests

### PR 1 · One family (`claude/s4-family`)
Migration `s4_family`. **Q40 must be yes before its `db-push`.** Existing screens: the student's page (screen 12), the letter, the cards.

- [x] **1.1 The family in the database** (C4; DR-05). Decision 1; gaps 2 and 3. `family` (the login email, small and trimmed,
  unique, empty for gap 2; the home), `student.family_id`; `guardian` belongs to the family, one per relation. The filling and its
  stop, as "The test data in production" says. Files: `lib/db/schema/family.ts` (new), `lib/db/schema/admission.ts`,
  `lib/__tests__/guards.test.ts`, `scripts/ops/wipe-test-data.ts`, `supabase/seed.sql`. Test: `tests/int/family-schema.test.ts`
  (new): two families with one email refused, a guardian of no family refused; the migration's own statements on siblings at both
  institutions, a child without an email and two forms with different phones.
- [x] **1.2 Everything that reads the parents** (DR-05). The letter, both cards and their QR, the mail's addresses, the student's
  page, a teacher's student page, the transport child's page and the bus's list, the exports and the call list. Files:
  `lib/db/documents.ts`, `lib/documents/cards.ts`, `lib/db/email.ts`, `lib/db/students.ts`, `lib/db/teachers/student.ts`,
  `lib/db/transport/bus-list.ts`, `lib/db/transport/student.ts`, `lib/db/transport/needs.ts`, `lib/db/divisions.ts`,
  `lib/db/teachers/class.ts`, `lib/applications/export.ts`, `lib/db/collection.ts`. Test: `tests/int/documents.test.ts`,
  `tests/int/cards.test.ts`, `tests/int/students.test.ts`, `tests/int/transport-list.test.ts`, `tests/int/transport-bell.test.ts`,
  `tests/int/divisions.test.ts`, `tests/int/teachers-class.test.ts`: the same prints, pages and files as before.
- [x] **1.3 Approval joins or makes the family** (C4; DR-05; P1, P11). The form's email finds the family, or a new one takes the form's
  parents and home; gap 1. Files: `lib/applications/to-student.ts`, `lib/workflows/approve.ts`. Test: `tests/int/approve.test.ts`,
  `tests/int/join-approval.test.ts`: siblings at both institutions in one family; another email makes a second family; a newer form's
  phone reaches the family and only the approving institution's cards.
- [x] **1.4 A change on the student's page is the family's** (A14; DR-05, DR-42; P11). Contacts and home save the family, for every
  child; new cards only for the saving institution's open years (Q17); a new home of a child on a bus leaves the coordinator's "has a
  new address" on each such year (stage 3, gap 7). The student section's Email is the family's login email: until 3.2 a save there
  changes it, from 3.2 on it is shown there and changed only on the family's record. Who may: the rule under "How the two institutions stay apart", written into blueprint §5
  (DR-42's Fix). Files: `lib/workflows/students.ts`, `lib/db/students.ts`, `lib/authz/index.ts`, `components/RecordSections.tsx`,
  `lib/validators/students.ts`, `docs/blueprint.md`. Test: `tests/int/student-actions.test.ts`; `tests/int/family-rights.test.ts` (new): after a KG-2 move
  Raiz Global's officer changes the phone while a balance is owed, not after it; never the area or the pick-up point.

### PR 2 · The parent's login (`claude/s4-login`)
Migration `s4_login`.

- [x] **2.1 Two logins, one email** (B6; DR-29). Decisions 2 and 3; `family_login` (the family, its sign-in, invited, password set,
  last signed in, closed) and `family_link` (the token's hash, its kind, until, used). Files: `lib/db/schema/family.ts`,
  `lib/auth/family.ts` (new), `lib/auth/index.ts`, `lib/auth/profile.ts`, `lib/workflows/family/login.ts` (new). Test:
  `tests/int/family-login.test.ts` (new): a staff member and a family with one email sign in apart; a family's session opens no staff
  page and a staff session no family page; a leaver's staff login ends and her family login stays.
- [x] **2.2 Sign in, choose a password, forgot password** (B6; P1). At least 12 characters; a used or old link says so and offers
  "Forgot password". Files: `app/(family)/family/sign-in/page.tsx` (new), `app/(family)/family/choose-password/page.tsx` (new),
  `app/(family)/family/forgot-password/page.tsx` (new), `lib/actions/family-auth.ts` (new), `lib/validators/family.ts` (new),
  `proxy.ts`. Test: `tests/int/family-login.test.ts`: a link works once; `tests/e2e/family.spec.ts` (new): invited, chooses a
  password, signs out, signs in, forgets it.
- [x] **2.3 The invitation with the admission letter** (C4; P1, P9). One mail, the letter and the invitation, when the family has no
  login; a family with one gets the letter only; a sibling joining by email gets no invitation. Decision 7 (`family_invite`,
  `family_password`). Files: `lib/workflows/approve.ts`, `lib/workflows/email.ts`, `lib/email/messages.ts`, `lib/db/schema/email.ts`.
  Test: `tests/int/email.test.ts`, `tests/int/approve.test.ts`.

### PR 3 · Families, for the office (`claude/s4-families`)
Migration `s4_families`.

- [x] **3.1 Families** (DR-42; P11). Requests, All families and No login yet, both institutions together, each family once; Families
  in Admission's menu with the number of requests. Decision 10. Files: `app/(staff)/families/page.tsx` (new), `lib/db/families.ts`
  (new), `lib/authz/index.ts`, `lib/portals/index.ts`. Test: `tests/int/families.test.ts` (new): who sees which family by the rule;
  `lib/portals/__tests__/portals.test.ts`.
- [x] **3.2 A family's record** (C4; P11). Login, first contact (gap 3), last signed in, children with class and institution; Send a
  new invitation (gap 6); Add a child (gap 4); the login email behind the lock, which invites the new address and ends the old one;
  the student section's Email then only shows it (1.4). Files: `app/(staff)/families/[id]/page.tsx` (new), `components/RecordSections.tsx`, `lib/workflows/family/office.ts` (new), `lib/actions/families.ts` (new),
  `lib/actions/unlock.ts`, `lib/db/schema/audit.ts`. Test: `tests/int/family-office.test.ts` (new): the old email can no longer sign
  in and later mail goes to the new one (decision 7); a child added, and the family it left closed.
- [x] **3.3 The family on mail records** (DR-71; P11). `email_send.family_id` on every mail to a family; Emails sent reads it. Files:
  `lib/db/schema/email.ts`, `lib/workflows/email.ts`, `lib/db/email.ts`. Test: `tests/int/email.test.ts`: each kind that goes to a
  family names it.
- [x] **3.4 Invite all** (P11). Decision 6; about 40 an hour. Files: `lib/workflows/family/invitations.ts` (new), `lib/jobs/index.ts`,
  `app/api/cron/route.ts`; the hourly call, `.github/workflows/invitations.yml` (new) with `scripts/ops/cron-secret.mjs`, in a pull request of its own (#355), which the owner reads: it waits for Q41, and until then the daily run sends 40 a day. Test:
  `tests/int/family-invitations.test.ts` (new): 40 sent and the rest kept; a run twice sends once; a refusal stops the batch;
  `lib/jobs/__tests__/jobs.test.ts`.
- [x] **3.5 What families ask, and the answer** (A14; DR-42; P3, P11). `family_request`: Contacts, or Health of one child; its text;
  answered, declined with a reason, or taken back (gap 7). Save and answer saves through 1.4, so a phone is changed for every child
  and the cards follow Q17; a new home tells the transport coordinator. `askChange` and `takeBackChange` for the parent, with tests
  and no screen until PR 4. Email kind `family_answered`. A waiting request is in the office's bell (remaining-portals §1.6) and
  closed on leaving as gap 7 says (blueprint §5). Files: `lib/db/schema/family.ts`, `lib/workflows/family/requests.ts` (new),
  `lib/db/families.ts`, `lib/email/messages.ts`, `lib/db/bell.ts`, `lib/workflows/students.ts`. Test:
  `tests/int/family-requests.test.ts` (new): a phone for three children at two institutions; health is one child's; declined with its
  reason; taken back while it waits; two answers at once; in the bell of the office that may answer it; `tests/int/withdrawal.test.ts`:
  a Health request closed when its child leaves, a Contacts request not while a sibling stays.

### PR 4 · Home and a child's page (`claude/s4-home`)
No migration.

- [x] **4.1 The parent's frame** (B6; P0, P2). Phone first; Home, Fees, Leave, Transport, Circulars; the name and the bell. Decisions
  4 and 11; gap 5. Files: `app/(family)/family/(home)/layout.tsx` (new), `components/family/FamilyNav.tsx` (new), `lib/db/family/children.ts`
  (new). Test: `tests/int/family-children.test.ts` (new): another family's child never; a child who left and still owes; one paid up
  is gone, and with the only child gone the login closes.
- [x] **4.2 Home** (P2). To pay by the end of the month with Pay now, a child away today without leave, each child with the photo
  (its initials when there is none), class, class teacher and institution, the latest circulars. Files: `app/(family)/family/(home)/page.tsx` (new), `lib/db/family/home.ts` (new).
  Test: `tests/int/family-home.test.ts` (new); `tests/e2e/family.spec.ts`.
- [x] **4.3 A child's page** (P3). The photo, school (class teacher, days away, bus), remarks and appreciations, report cards and
  timetable, the admission letter, ID card and OT card, health, contacts; What you asked for with Take back; Ask for a change (3.5).
  Decision 12. Files: `app/(family)/family/(home)/children/[enrolmentId]/page.tsx` (new), `lib/db/family/child.ts` (new),
  `app/api/family/documents/[id]/route.ts` (new), `app/api/family/files/[kind]/[id]/route.ts` (new), `lib/documents/read.ts`. Test:
  `tests/int/family-child.test.ts` (new): each part, the latest version of each document, the photo, a report card and the timetable;
  another family's document and file refused.
- [x] **4.4 A child who has left** (P10). Left on, fees pending with Pay now, receipts and report cards; leave, transport and new
  circulars stop on the leaving day; gaps 5 and 17. Files: `app/(family)/family/(home)/children/[enrolmentId]/page.tsx`,
  `lib/db/family/children.ts`. Test: `tests/int/family-children.test.ts`: a request form refused after the leaving day.

### PR 5 · Fees (`claude/s4-fees`)
Migration `s4_prints` (found while building PR 4: `document_print` could only name a member of staff as the one who printed, so a parent's download could not be recorded).

- [x] **5.1 Fees** (P4). Pending now and To pay by the end of the month, a table for each institution with Together, a child's terms
  and fee lines, Payments; the same readers as Fee accounts, the same minute. Files: `app/(family)/family/(home)/fees/page.tsx` (new),
  `lib/db/family/fees.ts` (new), `lib/db/collection.ts`. Test: `tests/int/family-fees.test.ts` (new): each figure equals Fee
  accounts' for the same child and day, two institutions apart, one paying month by month.
- [x] **5.2 Receipts** (P4, P5). Each receipt and credit note through the family's document route, recorded as every money serve is.
  Files: `app/api/family/documents/[id]/route.ts`, `lib/documents/read.ts`. Test: `tests/int/money-documents.test.ts`: the parent's
  serve recorded; another family's refused.

### PR 6 · Paying online (`claude/s4-nomod`)
Migration `s4_online`.

- [x] **6.1 Nomod, one account for each institution** (A9; DR-67). Decision 5: a checkout made with the institution's key and Raiz's
  reference, a webhook's signature checked; the names of the keys. Files: `lib/nomod/index.ts` (new), `.env.example`,
  `lib/env.ts`. Test: `lib/nomod/__tests__/nomod.test.ts` (new): a signature right and wrong, Nomod's recorded
  examples, an institution without a key.
- [x] **6.2 The online payment in the database** (DR-67; P5). Decisions 5 and 13; `online_payment`, `nomod_event`,
  `payment.online_payment_id`. Files: `lib/db/schema/collection.ts`, `lib/db/schema/books.ts`, `lib/__tests__/guards.test.ts`, `scripts/ops/wipe-test-data.ts`.
  Test: `tests/int/online-schema.test.ts` (new): one Nomod id twice refused; a payment with both or neither of a staff member and an
  online payment refused; two institutions in one online payment refused.
- [x] **6.3 Pay** (DR-67; P5). This month or Everything pending of one institution (gaps 8 and 15), Continue to Nomod; back: Thank you
  with each receipt, or Waiting for Nomod. Files: `app/(family)/family/(home)/pay/page.tsx` (new), `lib/workflows/collection/online.ts`
  (new), `lib/actions/family-pay.ts` (new). Test: `tests/int/online-pay.test.ts` (new): the amounts asked equal Fees'; another
  family's child refused; `tests/e2e/family.spec.ts`, with Nomod answered by the test.
- [x] **6.4 Nomod's answer** (A9; DR-67; P5). `POST /api/nomod/[institution]`: the signature, once by event id; paid: one payment and
  one receipt for each child, the oldest term first, by the counter's own function (gap 9), the receipts emailed, the books' Nomod
  waiting as today; else Payments to match (gap 10), without a receipt and outside the books. Taken by "Payment link" wherever a
  list names who took a payment (decision 13). Files: `app/api/nomod/[institution]/route.ts` (new), `lib/workflows/collection/online.ts`,
  `lib/workflows/collection/collect.ts`, `lib/workflows/books/fees.ts`, `lib/db/payments.ts`, `lib/db/books/day.ts`,
  `lib/db/books/entries.ts`, `proxy.ts`. Test: `tests/int/online-webhook.test.ts` (new): twice is once; a wrong signature refused with
  nothing written; two children, two receipts with numbers in order; paid at the counter meanwhile goes to match; the books' entry;
  `tests/int/online-match.test.ts`: the online receipts listed, by "Payment link".
- [x] **6.5 Payments to match and the payment link** (P12). Payments gets "Payments to match" with its number; Decide: for a student
  (search; the receipt made and emailed), or paid back (marked by whoever may refund, once done in Nomod); the fee account gets
  Payment link, This month or Everything pending, Copy the link. A payment to match is in the officer's bell (remaining-portals §1.6).
  Files: `app/(staff)/fee-collection/payments/page.tsx`, `app/(staff)/fee-collection/[enrolmentId]/page.tsx`,
  `lib/workflows/collection/online.ts`, `lib/db/payments.ts`, `lib/portals/index.ts`, `lib/db/bell.ts`. Test:
  `tests/int/online-match.test.ts` (new): given to a student, paid back, decided twice at once; in the bell until decided;
  `tests/e2e/fee-collection.spec.ts`.
- [x] **6.6 Nomod's fee in Accounts** (DR-67; P5). Nomod's fee is kept with the payment; settling a Nomod payout offers the net from
  it, for the accountant to check (remaining-portals §10.1); the money counts from the moment it belongs to a student. Files:
  `lib/workflows/books/settle.ts`, `lib/books/waiting.ts`, `app/(staff)/accounts/on-its-way/page.tsx`. Test:
  `tests/int/books-settle.test.ts`, `tests/int/books-fees.test.ts`.

### PR 7 · Leave, transport and circulars (`claude/s4-requests`)
Migration `s4_reads` (New until opened, 7.4, needs a mark of its own: decision 8).

- [x] **7.1 Absences and leave** (P6). A tab for each child; Ask for leave (full days or a half day, from, to, reason, a doctor's note
  under 2 MB) through `askLeave`; Requests with Take back; Days away with and without approved leave (gaps 13 and 14). Files:
  `app/(family)/family/(home)/leave/page.tsx` (new), `lib/db/family/absences.ts` (new), `lib/actions/family.ts` (new). Test:
  `tests/int/family-leave.test.ts` (new): a request for days that have passed; weekends and holidays not counted; another
  family's child refused; `tests/e2e/family.spec.ts`.
- [x] **7.2 Transport** (P7). The child's bus, route, pick-up point, pin (Move the pin, `placePin`) and months; Ask for a change: stop,
  skip months, or start (area at its price, pick-up point, from), each with the fee it changes, from `transportChange`; What you
  asked for with Take back. Gap 12. Files: `app/(family)/family/(home)/transport/page.tsx` (new), `lib/db/family/transport.ts` (new),
  `components/transport/Map.tsx`. Test: `tests/int/family-transport.test.ts` (new): the figure the parent is shown equals what the
  coordinator's Accept shows; `tests/e2e/family.spec.ts`.
- [x] **7.3 The bus on the map** (P7). Gap 11. A child withdrawn with a date ahead keeps the seat to that day on the bus's lists too (gap 20; found while building PR 4:
  they drop the child when the withdrawal is saved). Files: `lib/db/transport/positions.ts`, `lib/db/transport/places.ts`, `app/(family)/family/(home)/transport/page.tsx`. Test:
  `tests/int/transport-positions.test.ts`: nothing outside the bus's times; another bus never; the line under the map with the last
  position's time and the hours; "No position right now".
- [x] **7.4 Circulars** (P8). From and Child, the list with New, a circular with its file or link (remaining-portals §1.7), the file
  through decision 12's route. Files: `app/(family)/family/(home)/circulars/page.tsx` (new), `app/(family)/family/(home)/circulars/[id]/page.tsx`
  (new), `lib/db/teachers/circulars.ts`, `lib/db/family/reads.ts` (new), `app/api/family/files/[kind]/[id]/route.ts`. Test: `tests/int/family-circulars.test.ts` (new): a grade's circular reaches that grade's families
  only; New until opened; withdrawn ones gone.

### PR 8 · The bell and the emails (`claude/s4-bell`)
Migration `s4_bell`.

- [x] **8.1 The parent's bell** (P9). Away today without leave, a new circular, a new remark or appreciation, a request answered
  (leave, transport, a change), a new report card, the reminder of the 28th (remaining-portals §1.6, gap 16); read marks (decision 8). Files: `lib/db/family/bell.ts` (new), `components/Bell.tsx`,
  `components/family/FamilyBell.tsx` (new), `lib/db/schema/family.ts`. Test: `tests/int/family-bell.test.ts` (new).
- [x] **8.2 The reminder on the 28th** (P9, P13). Gap 16; logged on the family (`month_reminder`). Files:
  `lib/workflows/family/reminders.ts` (new), `app/api/cron/reminders/route.ts` (new), `lib/jobs/index.ts`, `lib/email/messages.ts`, `lib/db/schema/email.ts`. Test:
  `tests/int/family-reminders.test.ts` (new): a family paid up to this month gets none; one owing at both institutions gets one mail;
  run twice, sent once; `lib/jobs/__tests__/jobs.test.ts`.
- [x] **8.3 Emails a parent gets** (P9). Every row of P9's table, to the family, with the family on its record; the absence mail only
  when no leave was asked for. Files: `lib/db/email.ts`, `lib/workflows/email.ts`. Test: `tests/int/email.test.ts`, row by row.
- [x] **8.4 The comparison** (A9, A14, B6, C4; P0, P13). Each row of P0's two lists and its table, and of P13, beside the task and
  test that keep it; "Stage 4, line by line" in the list. Files: `docs/audits/agreed-2026-12.md`, `tests/int/family-rights.test.ts`.
  Test: `tests/int/family-rights.test.ts`: every parent page and action asked by another family, by a staff login and by a closed
  login.

## Stage 4 is finished when
Every task is ticked, each of the four lines has its test green and its screens compared with the drawing, the audit of the finished
stage is written down, and the live site shows the office's two screens; the parent's pages pass their browser tests.

## What stays out
- **Stage 5, Re-registration and year end:** the yearly answer for each child (P0, P9), the leaving certificate (P10), DR-06, DR-09,
  DR-10, DR-11, DR-18's other half, DR-31, DR-43, DR-49, DR-63, DR-71's status dates; and a withdrawal dated ahead in the class teacher's lists and on the staff's
  student page, which drop the child when it is saved, not on the day (gap 20).
- **Not in Raiz** (P0): complaints, lesson updates, marks, writing to a teacher.
- **Later** (`docs/deferred-items.md`): sign-in by phone with a code (blueprint D7), WhatsApp messages to families.
- **From the owner**, before families pay online: the two settings above.

## The date, honestly
Handover is 3 January 2027: 11 days from 23 December. Stage 3's eight pull requests took about a day and a half, the usage limit
included. This stage has fewer tasks but a new login and a payment provider, so I expect about two days: **live by 25 December**, if
Q40 is answered by the time PR 1 is ready. Then stage 5, the client's test and the real data have about a week.

| At risk | Why | What helps |
|---|---|---|
| Q40 | Nothing after PR 1 can merge without it | Asked on the day the plan is written |
| PR 2 | Two logins with one email, which Supabase does not do by itself | Its own test file, staff and family side by side |
| PR 6 | Real money, and Nomod is not tried here | Nomod's recorded examples, once by event id, nothing placed by guess; tried with a small real payment once the keys are set |
| The launch's invitations | About a thousand mails through the school's mailbox | 40 an hour, stopping at the first refusal |

**If the days run short**, PR 8's reminder (8.2) can follow after go-live without touching real data. Moving it is the owner's
decision; this plan moves none.

## The count
Made by script on 23 December 2026, from the list's table ("stage 4" in its last column), the audit's §11, the drawing's own list of screens and the
checkboxes above. **No misses.** The script was tried first on nine copies with one mistake planted in each (an item of a later stage, a line, an item and a screen
left without a task, a task naming nothing, a file that is not there, a task without a test, a file wrongly marked new, a wrong number of tasks) and found all nine.

**The closed check, line by line**, by two readers who did not write the plan. One read the lines, the items and the drawing, screen by
screen; the other the requirements, the blueprint, the four other drawings the plan changes (Fee collection, Accounts, Teachers,
Transportation) and the code. First reading: **4 of 4 lines, 3 of 5 items and 10 of 14 screens said it**; DR-05, DR-42, P2, P3, P7 and P9
were short, with 16 points in all. The heaviest: an online payment could not have been written, since two more tables name the staff
member who took a payment, and three lists would have hidden it; a family had no way to its children's photos, report cards and
circular files; the student's page kept an email of its own beside the family's login. All were corrected and the count run again (no
misses). A third reader read the corrected parts: all 16 corrected, and two new points (a Contacts request is the family's, so one child
leaving does not close it; the student's Email had nobody to change it between PR 1 and PR 3). Both are corrected and the count run
again; these last two corrections have not been read by another reader.

<!-- count:start -->
- **Lines:** 4 (A9, A14, B6, C4). **Items:** 5. **Screens:** 14 (P0 to P13).
- **Tasks:** 32 in 8 pull requests.

| Line | Tasks |
|---|---|
| A9 | 6.1, 6.4, 8.4 |
| A14 | 1.4, 3.5, 8.4 |
| B6 | 2.1, 2.2, 4.1, 8.4 |
| C4 | 1.1, 1.3, 2.3, 3.2, 8.4 |

| Item | Tasks |
|---|---|
| DR-05 | 1.1, 1.2, 1.3, 1.4 |
| DR-29 | 2.1 |
| DR-42 | 1.4, 3.1, 3.5 |
| DR-67 | 6.1, 6.2, 6.3, 6.4, 6.6 |
| DR-71 | 3.3 |

| Screen | Tasks |
|---|---|
| P0 | 4.1, 8.4 |
| P1 | 1.3, 2.2, 2.3 |
| P2 | 4.1, 4.2 |
| P3 | 3.5, 4.3 |
| P4 | 5.1, 5.2 |
| P5 | 5.2, 6.2, 6.3, 6.4, 6.6 |
| P6 | 7.1 |
| P7 | 7.2, 7.3 |
| P8 | 7.4 |
| P9 | 2.3, 8.1, 8.2, 8.3 |
| P10 | 4.4 |
| P11 | 1.3, 1.4, 3.1, 3.2, 3.3, 3.4, 3.5 |
| P12 | 6.5 |
| P13 | 8.2, 8.4 |
<!-- count:end -->

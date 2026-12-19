# Runbook: user acceptance test (UAT)

The client's walk through the Admission Portal and Fee collection on production, before any real family's data enters it
(`docs/runbooks/go-live.md`, B11). **Fictional data only**: invented names, `example.com` emails, `+971 50 000 0000`
style numbers, no real Emirates ID. Each step says what to do and what must be seen; tick it or write what differed.
At the end the data is wiped. 88 steps (1–48 admission, 49–88 fee collection and the carry-over), about three hours for
the first part and two for the second, with an officer, a coordinator, an accountant and an institution admin.

**Who:** the client's super admin, one admission officer per institution, one academic coordinator, one accountant,
one institution admin (section O), a "parent" on a phone; the owner runs the script of section P. **Where:** the
production address, the parent without a login.

**Roles** (the owner, 7 Dec 2026, ADR-040): a role is given per institution, and one person may hold several (officer
in one, accountant in both). The **admission officer** collects fees all year, changes fee lines, carries an overpaid
amount and reads the Payments log. The **accountant** only reads: Fee accounts, a student's fees, the term statement,
the documents, the Payments log and its CSV. **Refund** and **Cancel receipt** belong to the super admin and the
institution admin. The **institution admin** does everything a super admin does within their own institution, except
the shared setup (academic years, programs, grades, institution details).

**Two cautions.**
- The wipe removes the forms and everything they made (students, letters, cards, photos, payments, receipts, refunds,
  number counters), nothing else. Masters,
  divisions, class teachers and staff accounts stay. So in sections A and E make only the changes the school wants
  anyway, or undo them before moving on, as each step says.
- Steps 42 and 43 send the sign-in mail: they need SMTP (go-live B2, Zoho Mail; set on 30 Nov 2026). Steps 67 to
  67f send the app's own mail to parents and staff (the owner, 8 Dec 2026): they need the five mail settings of
  go-live B5. For these steps use a mailbox you can open yourself (your own or the school's, never a parent's) as
  the form's Email ID (the family's mails go to it and to the mother's Email ID, never the father's: Q33). If a screen says "Email is not set up", write "blocked, B5" against the step, not "failed".

**The lock switch.** Every saved section is a read-only record with a small 🔒 beside its title. Clicking it asks
"Unlock this section? Changes are recorded with your name."; OK opens the fields, with Save and Cancel under them.

## A. Masters (super admin)
1. Screen 10 (sidebar Settings → Masters): both institutions with licence, address, logo, letterhead (Institutions tab); AY
   2027–2028 open on the parent form at both, each institution's years in its own box, Current marked by today's date (Academic years); grades Pre-KG … KG 2 (Raiz Buds) and Grade 1 … Grade 9 (Raiz Junior Scholar)
   (Grades; the names Masters stores, PRE-KG … GRADE-9, show formatted here). — Matches the school.
2. Institutions, each one: "Admission numbers" shows the next number in that format on line 1, and the format with "starts at N" (the
   first number agreed at go-live B8) on line 2. — Matches the school's numbering.
3. Lock switch, on one institution: click the 🔒 and answer Cancel to the question. — It stays locked. Click it again,
   OK. — The fields open. Press Cancel under them. — Locked again, nothing changed. Unlock once more, change nothing,
   open the Staff access tab and come back. — Locked.
4. Screen 11 (sidebar Settings → Fee structure): each grade's registration, books, uniform and tuition (new and re-registration), and the
   transport zones, against the FEE QUOTATIONS sheet. — Every figure matches.
5. Fees → pick Raiz Learning Centre under "Institution" → "Transport zones": unlock, change Baniyas's "Per month" from 330 to 331, Save. — "Per
   year (10 months, AED)" shows 3,310. Set it back to 330 and Save. — 3,300 again. (Add an area with "Add area" only if the school
   really serves it: a new area's name stays on the parent form's list for good, even after its rate is cleared.)
6. Fees → "Fee types": unlock. — "New fee type" offers Name, Charged (Monthly, with the months it runs, or One-time,
   with its term), Applies to (All students in the grade or Selected students only), All grades or Chosen grades, and
   one Amount (AED) for those grades. Add one only if the school charges it: a fee type cannot be removed afterwards.
   Otherwise press Cancel. (An existing fee type's months or term can be changed behind the switch; a change reaches
   only forms not yet approved.)
7. Fees, beside the Institution and Academic year pickers: "Copy fees from" with the other institution chosen, then "Copy". — Refused: "This institution
   already has fees for this year." Nothing changes (it copies only into an institution with no fees for that year).
8. Masters → Staff members: unlock one centre's list, press "Add staff member" and type a real class teacher's name, Save. —
   The name is listed. Unlock, untick its Active box, Save. — Listed with an "Inactive" tag. Tick it again and Save. (Names
   are never deleted, only switched off: enter the school's real class teachers, for step 30.)

## B. The parent's form (phone, no login)
9. Open `/apply`, fill a Raiz Junior Scholar Grade 7 form for a fictional child, with a photo, transport Baniyas,
   sibling claimed; type the mobile without its code (the picker beside it shows UAE +971). Tick "Same as mobile" under
   the student's and the father's WhatsApp. — The WhatsApp box shows the mobile and cannot be typed in. Under
   Documents, add an Emirates ID as two photos (front and back) and a Passport as one PDF (a made-up page, not a real
   passport). Press Review. — Every section's answers are listed, each with Change. Change one section, then back on
   the review the new value shows. "Confirm and submit". — A reference is shown. (Every form below ends the same way:
   Review, then Confirm and submit.)
9a. On the phone, open `/apply` again, type a child's name and a few answers, add a photo, then close the page and open
   `/apply` once more. — "Your earlier answers are filled in. Choose the photo and the documents again."; the answers are
   there, the photo is not. "Start again". — The form is empty, and stays empty when the page is opened again.
10. Submit a second form for a Raiz Buds KG 1 child, no photo, no transport. — A reference is shown.
11. A third form: Raiz Junior Scholar Grade 7, "Re-registration (already studying at Raiz)", "Existing admission
    number" `OLD-0042` (invented), no photo, no sibling, no transport. — A reference is shown.
12. A fourth form: Raiz Junior Scholar Grade 3, New admission, with a photo, no sibling, no transport. — A reference
    is shown.

## C. Review and verify (officer)
13. Screen 2 (Dashboard) shows the new forms; screen 4 (Submissions) lists them with flags: "Sibling to verify" on
    the first, "Photo missing" on the second.
14. Submissions → Export (top right). — `submissions.csv` downloads and opens in Excel: one row per form of the tab
    and filters shown.
15. Open the first: screen 5 shows every section as a locked record. Turn one 🔒 on, correct a spelling, Save. — The
    section relocks; the Activity log names the officer. Documents: the Emirates ID opens as one PDF of two pages, the
    Passport as its PDF; Sponsor's Emirates ID and Other say none sent. Unlock Documents, add an "Other" file, Save. —
    It opens.
16. Fees tab: "Officer confirms" sits above Approve. Confirm grade, type, admission number (the next free one) and
    admission date. — The tab reloads with that grade's fees and Approve ready. (Before this, Details says "Not
    confirmed yet. This is done on Fees, before approval." and its main button is "Continue to fees"; after it, Details
    shows the confirmed record behind the switch.)
17. Open the second form's Fees tab and, under "Officer confirms", type the first form's admission number. — Refused: "… is already
    on another open form. Next free now: …". Nothing is saved. Confirm it with the next free number instead.
18. Sibling search: find a fictional sibling entered earlier; or, for one not in the system, choose "Verified: apply
    10%" without picking anyone. — The verdict is kept ("Verified: checked by hand, not in the system" for the second);
    Verified adds the 10% sibling line on the Fees tab. Age is not checked.
19. Request info on the second form, then "Info received". — Needs info, then back in the queue.
20. Open the third form's Fees tab. — Admission type Re-registration, Admission number prefilled `OLD-0042`. Confirm
    it. — Registration 0 with no discount line; Tuition 6,300 (Grade 7 re-registration, not the
    new 6,800); terms 1,890 · 2,520 · 1,890.
21. Confirm the fourth form (next free number).

## D. Fees, discount, approve, letter (officer)
22. Fees tab of the first form: the lines equal screen 11's figures; transport 330 × 10. Add a discount (name,
    percent or flat). — The yearly table adds up; terms 1 and 2 round halves up and term 3 takes the remainder.
23. Approve. — The admission letter appears on the Letter tab as version 1; its fee lines equal the Fees tab.
24. Letter tab: "Download PDF". — `admission-letter-<number>-v1.pdf` downloads and matches the screen. "Print". — The
    print dialog opens with the letter.
25. Change one fee behind the switch after approval. — The letter gets version 2; version 1 is kept under Versions.
26. Approve the third form. — Its letter prints `OLD-0042`, registration 0 and tuition 6,300.
27. Submissions: the rows with a flag or without a confirmed number have their checkbox greyed out (the second
    form's, for "Photo missing"). — Only the fourth form's box can be ticked.
28. Tick the fourth form; under the table, "Approve". — Approved with its letter.

## E. Divisions and cards (coordinator)
29. Screen 8 (Divisions): pick Raiz Learning Centre, then Grade 7 (each pick reloads; the grades are that
    institution's). — The two approved Grade 7 students wait under "Approved, no division yet". Pick "All
    institutions" and "All grades". — Every division is listed with its institution and grade; the waiting list,
    Allocate and New division show only once one grade is chosen.
30. "+ New division in Grade 7": the school's real division named without the grade (e.g. A), its capacity and class
    teacher (step 8). Divisions stay after the wipe: create only real ones. — It is listed.
31. "Submissions" (the coordinator's list of students waiting for a division, every grade): in the first student's
    row pick that division, Allocate. — The row leaves the list and the "Allocated" dialog shows the student and
    "Grade 7 · Division A · 1 of …"; Print ID card and Print OT card each print this student's card; Close closes it.
    Status Enrolled; the ID card and the OT card (also on screen 9) print "GRADE-7 · A", the QR reads the admission
    number. With Grade 7 chosen in the filter, the list gets ticks: tick two students (if two wait), "Move selected
    to" the division, Allocate. — The message says how many were allocated and links the division.
32. Open the division: its record shows Class teacher and the seats ("Capacity" and "n of N allocated"). Unlock it, set Capacity to 1, Save.
    Allocate the second student (`OLD-0042`) into it here on screen 8. — Allowed, with a warning: "A now has 2 students for 1
    place." (A full division warns; it never refuses.) Unlock again, set the real capacity back, Save.
33. Rename it: unlock the division's record, change Division to a test name (e.g. Z), Save. — The divisions
    list and the record's title say Z; on screen 9 ("Print cards") both cards print "GRADE-7 · Z", a new version
    (the earlier ones are kept). Unlock again, set the real name back, Save: divisions stay after the wipe.
34. Print the class list ("Print class list"). — A landscape A4 page: roll, admission number, student, father,
    father's mobile, mother, mother's mobile. On the division's record, "Print ID cards" and "Print OT cards". —
    Each opens the division's cards of that kind, one card to a page of the card's own size (85.6 × 54 mm), for a
    card printer. Scan a card's QR with a phone. — It reads as lines of text: the student's name, admission number
    and class, then the father, the mother and their mobiles. (A card made before 9 Dec 2026 holds the admission
    number only, until one of its details changes.)
34a. Make an empty division (New division), open it and press "Remove division", then Remove. — It leaves the
    list. Try the same on a division with a student in it. — Refused: "… has students, enrolled or withdrawn."

## F. Students and status (officer, coordinator)
35. Screen 12 (Students): filter by year, grade and status; search by name and by admission number (matches appear as
    you type, in every status whichever is chosen); Export. — The CSV
    opens; the re-registration shows type "Re-registration" and number `OLD-0042`.
36. Open an enrolled student, change the father's name behind the switch. — The letter and the OT
    card get a new version.
37. Add a photo for the `OLD-0042` student, who has none. — "Photo pending" disappears; the ID card shows
    the photo. On that student's record, "Print ID card" and "Print OT card". — Each prints this student's current
    card alone. The Documents section lists the form's documents; replace one behind the switch. — The new file opens
    (the old one is kept).
38. As the coordinator, with the school's second real Grade 7 division created as in step 30 (skip this step if
    there is only one): open a Grade 7 student from the division's roll, unlock Division, choose the other
    division, Save. — The record says "Grade 7 B"; the student is on B's roll and no longer on A's; screen 9's
    cards print B (a new version). Signed in as an officer, the same student shows no Division section.
39. Change status, officer:
    - The Grade 3 student (Approved, no division): New status Withdrawn, no reason, "Update status". — Refused:
      "Write the reason for the withdrawal". With a reason and an effective date. — Enrolment and student say
      Withdrawn; the months after the date are unticked, so (no payment yet) the letter gets a new version.
    - An Enrolled student: New status Completed, "Update status". — Enrolment Completed; the student stays Active.
40. Grade correction after approval, officer: open an Enrolled Grade 7 student's form (screen 4, its name), unlock
    "Officer confirms", choose Grade 8, Save. — Not saved yet: "Check the new fees below…" and a table of the lines
    that move (the uniform, 350 on Grade 7's sheet, 400 on Grade 8's; a figure set by hand is marked) and the totals
    On admission, Terms 1–3 and Year, now and new; it says the division is given up. The admission number is shown,
    not offered. Tick "I have checked the new fees", Save. — "Saved. The student is back in Approved, no division
    yet"; the Fees tab shows Grade 8's figures, the Letter tab a new version printing GRADE-8 (the old one kept). As
    the coordinator: screen 8, Grade 8. — The student waits under "Approved, no division yet". If the school has a
    Grade 8 division, allocate them to it. — The ID and OT cards print GRADE-8 (new versions; the GRADE-7 ones kept).
    Then, as the officer, correct the grade back to Grade 7 the same way and allocate them to their division again.

## G. Carry-over (officer)
41. A pupil already issued a letter before the system: screen 4 → "+ Manual entry" with the details, Review, "Confirm
    and save"; on screen 5
    confirm with the **issued** admission number and the **original** admission date; set the fees; approve. —
    Letter v1 prints that number and date. (Each carried-over pupil is entered once, for AY 2027–2028.)

## H. Access (super admin, officer, coordinator)
42. **Needs SMTP.** Masters → Staff access → Invite staff: Email, Full name, then one line per institution with a tick per
    role (Institution Admin, Admission Officer, Academic Coordinator, Accountant) and, above them, "Super Admin" (the
    super admin sees it, an institution admin does not). Nothing is ticked at first. Tick Admission Officer on one
    institution's line only, Send invite. — The email arrives; they set a password and sign in; they see only their
    institution's forms.
43. **Needs SMTP.** On the sign-in page, "Forgot password?" with that staff member's email. — A reset email arrives;
    its link sets a new password; the old one no longer works.
44. An officer of one institution cannot open the other's forms (search a known name). — Nothing is found.
45. Masters → Staff access: click the officer's name, unlock, tick Admission Officer on the other institution's line, Save. — The record lists one line per institution with its role. After a reload the officer sees both institutions' forms. Untick it, Save. — After a
    reload the officer sees only their own again.
46. Signed in as an officer: the sidebar shows Dashboard, Submissions, Students, Fee accounts and Payments, no Masters or Fee structure. Add `/masters`
    after the address. — "This page could not be found."
47. Signed in as the coordinator: the sidebar shows Dashboard, Allocation (the students to allocate), Divisions,
    Students. Add `/submissions`, then
    `/masters`, after the address. — "This page could not be found." both times; there is no Approve button anywhere.

## I. Reject and retention
48. Reject a form with a reason. — Status Rejected; it leaves "This intake". (Rejected forms are purged with their
    photo 12 months after rejection by the daily job; not visible in a UAT.)

## J. Fee collection settings (super admin)
49. Screen 10 (sidebar Settings → Masters), Institutions tab, one institution: its "Receipts" box shows TRN, "VAT 5%, included in
    all fees", Receipt number format, Credit note format, "Bank name", "Account name", "Account no." and
    "IBAN", one value per line, as entered at go-live B8, the TRN grouped as "100 2345 6789 0003" and the IBAN in groups of 4, and the receipt and credit note numbers each with the next real number on line 1 and the format with "starts at N" on line 2. — Matches B8.
50. Unlock the Receipts box (OK to the question). Try each, then Save: a receipt format with no year token (e.g.
    `RLC-T{T}-{NNNN}`); a credit note format equal to the receipt format; a TRN of 14 digits. — Each is refused with a
    message at its field, nothing is saved. Press Cancel. — Locked, unchanged. (These settings stay after the wipe: in
    this UAT change one only to put it back, as steps 85 and 88 say.)

## K. Find and fees (accountant reads, officer changes)
*Before this section:* approve the second form (Raiz Buds KG 1) as in steps 22–23, so both institutions have a
student in fee collection. The accountant needs an account for both institutions: the super admin invites one with
Accountant ticked on both lines (step 42), or the owner makes one with `create-staff --role accountant --institutions
RZG,RLC` (go-live B10). The officer of steps 57–59 holds Admission Officer at Raiz Junior Scholar's institution. If this UAT runs before 1 April 2027 no term is due yet: every term reads "Not due" and
Pending is 0 until the year starts; payments are still taken, against Term 1 first.

51. Sign in as the accountant. — The sidebar has a "Finance" group with Fee accounts and Payments; no Masters,
    Submissions or Divisions. Add `/masters` after the address. — "This page could not be found."
52. Finance → Fee accounts (F1). — Academic year 2027–2028; the list holds every approved student of both
    institutions, with the Grade 3 student (step 39) marked Withdrawn; per row Adm. no., Institution, Grade · div.,
    Term 1, Term 2, Term 3 (each Not due · Unpaid · Part paid · Paid · Overpaid, "–" for a term with nothing to pay)
    and Pending; the student's name opens their fees. Tabs show counts: Pending · Nothing due · Overpaid · All. The Institution filter shows (this
    accountant has two).
53. The find box: type the first letters of a student's family name, one letter at a time. — The suggestions narrow
    with each letter; each shows name, admission number, grade and division, and pending. Type the last digits of an
    admission number, then capital letters. — The student is found both ways, whichever payment tab is open. Pick
    one. — F2 opens.
54. Back on F1, filters Grade, Payment (All · Pending · Nothing due · Overpaid), Term, and Institution = Raiz Global. —
    The list narrows each time; with Raiz Global only the KG 1 student is left.
55. "Export" above the list, then CSV. — A CSV downloads and opens in Excel: one row per listed student with admission
    number, grade and division, the parents' names and phone numbers, and each term's total, paid and pending.
    Excel gives the same as an .xlsx; PDF gives the call list (parents' names and mobiles, the amount due, room for
    a note). With Month = "To Oct" the amount column reads "Due to Oct": what should be paid up to October less
    what is paid.
56. Open the first student (F2, Enrolled, Grade 7). — The header shows name, admission number, "Grade 7 A", the
    institution, AY 2027–2028 and the status, with "Statement"; for the accountant no "Collect fee" and no 🔒
    anywhere on the page (signed in as the officer, the same page has "Collect fee" and the 🔒s). The three terms show
    their total, a bar of what is paid, Paid, then Pending (or "Due from" a date when the term is not due yet) and their
    state; beside them the dark box shows "Pending now" with the year, paid and still to come; "Fee lines and months 🔒" has the ten month columns, every
    monthly line (tuition, transport) ticked, and a Term total row. With nothing unticked the terms equal the letter's
    yearly table (step 22), Term 1 including the "on admission" fees; each term's tuition is shared across its months in
    whole dirhams, the first months one dirham more when it does not divide.
57. Officer from here to step 59. Fee lines: click the 🔒 and answer Cancel. — Locked. Unlock (OK), untick December of the Transportation fee. —
    Term 2 and the year fall by 330 as the tick goes, before saving. Save (no payment yet, so no reason is asked). —
    Locked again; the Activity box names you; the Letter tab has a new version with the new terms (until the first
    payment the letter follows the fees). Unlock, tick December again, Save. — Totals back; one more letter version.
    Unlock, type 200 in January's box of the Transportation fee (each month's box shows the usual figure, greyed),
    Save. — Term 3 and the year fall by 130; that month shows 200. Unlock, empty the box, Save. — Back to 330.
58. Unlock, "+ Add fee": "Another fee (name it)" "Science trip", Charged One-time, its term (today's term is
    offered: Term 1 before the year starts), Amount 120, Save. — The line shows in that term, which rises by 120. (A
    Monthly fee asks its months instead, from the current month to March at first.) Unlock, remove the line
    (the remove control on its row), Save. — Back to the letter's figures.
59. Discounts box on F2 (the same as screen 6's): unlock, Officer discount: Flat amount 100 with a name, Save. — The
    tuition line re-prices across its months and the year falls by 100. Unlock again, clear it, Save. — Back.

## L. Collect fee and the receipt (officer)
60. On the first student, "Collect fee" (F3). — The title names the student, with the class and the father's name. The form has Amount (AED), empty, with
    the figures it can take offered beside it (Pending now, Year balance: a click fills the amount); Received on (today);
    Payment method (POS · Cash · Nomod · Account transfer · Other), none chosen, marked required; Reference (marked required once a
    method other than Cash is picked); Note; "This payment" lists each term with what is pending and the part this
    payment pays, and a Total; the button reads "Save payment · AED <amount>" once an amount is typed.
61. Try each, one at a time; none may save: an amount above the year's balance; POS with no reference; Other with no
    note; a Received on date after today; an amount of 0 or of 100.50 ("Whole dirhams only"); no payment method chosen
    ("Choose a payment method"). — Each is refused with a message, nothing is recorded.
62. Amount 1,000, Cash, Received on today, "Save payment". — An amount above Pending now asks first ("Pay ahead?":
    before the year starts, "Nothing is due now. AED 1,000 goes ahead to Term 1."); "Change amount" goes back
    with nothing saved, "Save payment" saves. "Payment saved" shows the receipt number with "Next
    student" (back to Fee accounts), Print receipt and Download. The receipt: **TAX INVOICE** with the logo, address
    and TRN of the institution; an Invoice no. in the format and first number of step 49; the date; student, adm. no.,
    parent, grade · division, academic year; Term 1's fee lines with its total (discounts named under tuition as on
    the letter); "Payments for Term 1" listing this payment; Total paid and Pending; "Amount before VAT 952.38 · VAT 5%
    47.62 · Total paid 1,000.00"; the amount in words, mode; the bank details; the signature line. The first print or
    download carries no COPY.
63. Print or download the same receipt again. — It is marked **COPY**. Back on F2, Payments lists the receipt: date,
    receipt no., mode, reference, "Paid to Term 1", amount, PDF; Term 1 is Part paid; "Paid this year" 1,000; Activity
    says who collected 1,000, the method and the number. The row offers no way to change it; clicking its number
    opens the receipt, with no Cancel in it for the officer.
64. Collect again: POS, reference `004512`, amount = Term 1's pending + 500. — It asks first, naming the AED 500
    that goes ahead to Term 2; "Save payment". The receipt prints Term 1 and Term 2,
    each with its fee lines and payments; Term 1 is Paid, Term 2 Part paid; the number is the next one after step 62's,
    no gap.
65. Fee lines: unlock, untick December of the Transportation fee, Save with the Reason empty. — Refused (a reason is
    needed once payments have started). With "Family away in December". — Saved; Activity shows who, when, the
    reason and Term 2's change; the Letter tab has no new version (after the first payment the letter keeps its
    fees). Unlock, tick December again with reason "Family back", Save.
66. "Statement" for Term 3 (then another term). — A page titled FEE STATEMENT · TERM n: student, adm. no.,
    grade · division, "Due from", the term's particulars with their months, Term total, Paid, Pending, the bank
    details; no number, no VAT; it prints cleanly. The next receipt's number is not moved by it.
67. **Needs the mail settings (B5).** Collect a payment for a student whose form's Email ID you can open. — The
    dialog says "Emailing to …"; the mail arrives from the institution's name with the receipt PDF attached. Open
    the receipt again from the payment's row: it says "Emailed to … at …". "Send again". — A second mail arrives,
    its receipt marked COPY. For a student with no email on file the dialog says "No email on file" and offers
    nothing to send.
67a. The parent's form with an Email ID you can open (section B). — "Admission form received" arrives with
    the reference number, no attachment and no link.
67b. On that form: Request info with a note; later Reject another such form. — "More information needed" arrives
    with the note; "not accepted" arrives and gives no reason.
67c. Approve the form. — "Admission letter" arrives with the letter attached; the Letter tab says "Emailed to … at
    …". "Send to parents". — It arrives again.
67d. Allocate the student to a division (section E). — "Division allocated" arrives with the grade and division.
67e. Fee collection → Pending tab (choose a Month if nothing is due yet): tick the student, "Send fee reminder".
    — "Fee reminder" arrives with the amount the list shows; a student with no email on file cannot be ticked.
67f. Section M's refund, its request by the officer, and a cancelled receipt. — The parent gets the refund letter
    with its credit note, and the credit note of a cancelled receipt; when the officer asks for a refund the
    accountant and the institution admin of that institution get "Refund requested" (not the parents).

## M. Overpaid, carry, refund, cancel
68. Officer, first student: unlock, untick April of the Transportation fee, reason "Family away in April", Save. —
    Term 1 (paid in full) shows Overpaid 330 with "Carry to Term 2" and "Request refund"; no Refund for the officer.
    Press it. — "Carry 330 from Term 1 to Term 2?" Confirm. — Term 1 shows Paid and "Carried to Term 2 −330"; Term 2's
    payments show "Carried from Term 1 +330"; no new receipt and no new row in the Payments log.
69. Super admin, first student: untick May of the Transportation fee with a reason, Save. — Term 1 Overpaid 330 with
    "Carry to Term 2" and "Refund". Refund: Amount 331. — Refused (up to the overpaid). Amount 330, Date today, Paid
    back by Account transfer, Reference `TRF 90417`, Reason "Transport not used", "Record refund". — The refund row shows
    "Refund, Term 1 −330" with its Refund letter and Credit note links. The refund letter: REFUND LETTER, "Dear …" the father, "We have refunded AED 330 (three hundred thirty dirhams)", the student,
    the reason, "Paid back by", "Amount before VAT · VAT 5% 314.29 · 15.71", "Refunded 330.00", and a credit note
    number from the credit note format of step 49. Term 1 shows Paid; the refund is among its payments as −330.
69a. Officer, a student with an overpaid term (untick a paid month as in step 68): "Request refund", Amount up to
    the overpaid, a Reason, "Request refund". — The term reads "Refund requested · waiting"; nothing is paid back
    yet; Carry stays. Accountant: Finance → Refund requests shows a count in the sidebar and the request first in
    the list. "Decline" with a reason. — The officer's F2 reads "Declined: <reason>" and offers Request refund
    again. Ask again; the accountant presses "Approve": Date, Paid back by, Reference, "Approve and record
    refund". — The request reads Approved with its credit note number; F2 shows the refund row with its Refund
    letter and Credit note, as in step 69.
70. Super admin, the `OLD-0042` student: collect 200, POS, reference `000001` (a wrong amount). On F2, click that
    payment's receipt number: the Receipt dialog has "Cancel receipt" at its foot (the row itself has none). — Its facts, a
    Reason box and "Cancel receipt". With the reason empty. — Refused. "Wrong amount typed",
    "Cancel receipt". — The receipt keeps its number and the row is marked cancelled; its PDF prints CANCELLED with its
    credit note number (the next one after step 69's); the 200 leaves Term 1's payments. Collect 120 as a new payment.
    — Its receipt number is the next after the cancelled one's.

## N. Payments log (accountant, officer, super admin)
71. Accountant: Finance → Payments (F6). — Filters From, To, Method, Taken by; totals by method, Refunds and Net;
    rows newest first with date, receipt no., student (a link to their fees), For (term), method, reference, status,
    amount, taken by. The cancelled receipt stays listed, greyed with a "Cancelled" badge (its reason on hover), with its credit note, and
    counts in no total; the refund shows as a row; the carry does not appear. "Net" is the money the school holds: the receipts
    of steps 62, 64 and 70 less the cancelled one, less step 69's refund (the owner, Q-F7 A, 1 Dec 2026).
72. Method = Cash, then Taken by = the officer. — Only those rows remain and the totals follow.
73. "Export", then CSV (Excel and PDF give the same rows). — It downloads and opens in Excel: every column of the table plus VAT and amount before VAT (step
    62's receipt: 47.62 and 952.38); the cancelled receipt and the refund are rows.

## O. Who sees what
74. Super admin, Masters → Staff access: the accountant's name, unlock, untick Accountant on Raiz Global's line, Save. After a
    reload the accountant opens Fee collection. — Only Raiz Learning Centre students; no Institution filter; the KG 1
    student is not found by the find box; the Payments log lists Raiz Learning Centre receipts only. Tick it
    again, Save.
75. Accountant, a student's fees (F2): no 🔒, no Collect fee, no Carry and no Cancel in a receipt; an overpaid term
    offers Refund (the owner, 8 Dec 2026); Refund requests is in the sidebar;
    adding `/collect` to the address and `/masters` are both "This page could not be found."
76. Officer of Raiz Global (step 45 grants a second institution; use the account of step 42 or a test account): open
    the KG 1 application's Fees tab and press "Fee account". — F2 of that student. Finance → Fee accounts lists every
    approved student of the officer's institutions, allocated or not, withdrawn included. Collect 500, Cash. — A
    receipt is made. Unlock the fee lines, untick a month, Save with a reason. — Saved. No Refund on an overpaid term (Request refund instead)
    and no Cancel in a receipt; Payments is in the sidebar and opens.
77. Institution admin (Institution Admin ticked on Raiz Learning Centre's line only): the sidebar has Masters and Fee
    structure. — Masters shows Raiz Learning Centre only, its details without a 🔒 and its Receipts box with one; no
    Academic years, Programs or Grades; Fee structure offers that institution only; Staff lists only its staff, and
    Invite staff has no "Super Admin" tick and no Raiz Global line. On a Raiz Learning Centre student's fees: Refund and
    Cancel receipt are there. Super admin, Masters → Staff access: tick Institution Admin on both lines of one person, Save.
    — Refused: "Admin of every institution is a Super Admin"; nothing saved.
78. Coordinator: the sidebar has no Finance group. Add `/fee-collection`, then `/fee-collection/payments`, after the
    address. — "This page could not be found." both times.

## P. Carry-over of the sheet's payments (owner runs the script, super admin watches)
The script reads a CSV and writes the payments of the client's sheet as imported payments under their original
receipt numbers, with no receipt of ours. It needs `DATABASE_URL` and `SUPABASE_URL` set as in go-live B10 (not the
secret key), typed in a PowerShell window and cleared afterwards. The file holds fictional rows only; keep it out of
the repository.

79. Copy `ops/import-payments-template.csv` to `uat-import.csv` outside the repository and fill three rows, using the
    `OLD-0042` student twice and the KG 1 student once (their admission numbers are on screen 12). Columns
    `admission_no, receipt_no, received_on (YYYY-MM-DD, today or earlier, not before 1 April 2026), amount (whole AED),
    mode (pos · cash · nomod · account_transfer · other), reference, note`:
    ```
    admission_no,receipt_no,received_on,amount,mode,reference,note
    OLD-0042,UAT-0001,<a date last week>,500,cash,,
    OLD-0042,UAT-0002,<a date this week>,300,account_transfer,TRF 000123,
    <the KG 1 admission number>,UAT-0003,<a date this week>,<its Term 1 total on F2>,other,,Paid at the office desk
    ```
    Make a second file `uat-import-bad.csv` from it with four faults: an admission number nobody has, `UAT-0001`
    twice, the mode `cheque`, a date next year.
80. Dry run on the bad file (the owner):
    ```powershell
    pnpm exec tsx scripts/ops/import-payments.ts --file .\uat-import-bad.csv --year 2027-2028 --by <the super admin's email> --confirm ajuktuguejaucjmuqvfw
    ```
    — Every fault is listed with its line ("Line 2: No student has admission number …", "Receipt UAT-0001 is already
    on line …", "\"cheque\" is not a mode …", "Received on … is after today."), then "4 refusals: nothing was written.
    Fix the file and run again.", exit code 1. The Payments log is unchanged.
81. Dry run on the good file, same command with `--file .\uat-import.csv`. — "3 rows for <the year>", then per student
    the admission number and name, "terms … | paid before … | imported …" and "still due (below 0: overpaid) …" per
    term; per institution "<name>: n rows, <sum> in all, highest imported receipt number UAT-000n." with "Set this
    institution's first receipt number on screen 10 to continue after it."; last "Nothing changed. Check the report
    against the sheet, then run again with --apply 3." No parent phone or email is printed. The super admin checks
    each figure against the file. Nothing is on screen yet (F2 and the log are as before).
82. Add `--apply 2`. — "--apply 2, but the file has 3 rows: nothing was written." The log is unchanged.
83. Add `--apply 3`. — The report again, then "Applied 3 imported payments." Run the same line a second time. —
    Refused for every row ("Receipt UAT-0001 is already in the system."), nothing duplicated.
84. On screen, the `OLD-0042` student's F2: Payments lists UAT-0001 and UAT-0002 with their dates, modes and
    references, no PDF, the oldest term paid first, the year's pending lower by 800. The KG 1 student's Term 1 is
    Paid. The Payments log lists all three under their original numbers, in the totals by mode, and the CSV has them
    with no VAT split (the sheet's tax invoice holds it). The next receipt number on screen 10 has not moved.
85. Screen 10, Receipts box of the institution of the `OLD-0042` student: unlock, set First number as the report's last
    line says (one above the highest imported number's counter), Save. — Saved; note the next number it shows (numbers
    were already taken this year in this UAT). Put First number back to B8's value and Save.
86. Super admin, `OLD-0042` F2, row UAT-0002 (a carried-over payment has no receipt, so "Cancel payment" is on the row): press it, Reason "Typed 300
    instead of 30", "Cancel payment". — The row is
    marked cancelled and keeps its number; no credit note number is made (the sheet's tax invoice is not ours to
    reverse); the 300 leaves the terms; the Payments log shows it cancelled with no credit note, and the next credit
    note number in the series is unchanged. The accountant and the officer see no "Cancel payment" on that row.
87. Super admin, KG 1 student: unlock the fee lines, untick one tuition month with a reason, Save. — Term 1 is
    Overpaid, by money that came from the sheet. "Refund" the overpaid, as in step 69. — Allowed: the refund letter
    prints with a credit note number from the series, the VAT split as usual.

## Q. Finish
88. Wipe the UAT data (go-live B11; the script of B9), then confirm screen 2 shows nothing and the script's "Left:"
    line shows 0 for applications, payments, refunds, term entries, emails and number counters. Put any receipt or credit
    note setting you changed on screen 10 back to B8's values (settings stay after the wipe; numbering restarts at
    each institution's first number). Then sign the go-live checklist (`docs/runbooks/go-live.md`, B14) if every step
    passed.

# Runbook: user acceptance test (UAT)

The client's walk through every portal on production, before any real family's data enters it
(`docs/runbooks/go-live.md`, B11). **Fictional data only**: invented names, `example.com` emails, `+971 50 000 0000`
style numbers, no real Emirates ID. Each step says what to do and what must be seen; tick it or write what differed.
At the end the data is wiped.

| Part | Sections | Steps | Who | About |
|---|---|---|---|---|
| Admission | A to I | 1–48 | super admin, an officer, the coordinator, a "parent" on a phone | 3 hours |
| Fee collection | J to P | 49–87 | an officer, the accountant, super admin, an institution admin; the owner for P | 2 hours |
| The portal menu and Accounts | R | 101–113 | super admin, the accountant, an officer | 45 minutes |
| HR and My page | S | 201–213 | HR (or the super admin), a made-up staff member | 45 minutes |
| Teachers and My class | T | 301–308 | the coordinator, two made-up teachers | 40 minutes |
| Transportation | U | 401–412 | a transport coordinator, an officer | 45 minutes |
| Families and the parent's pages | V | 501–512 | an officer, a "parent" on a phone | 45 minutes |
| Re-registration and year end | W | 601–609 | super admin, an officer, the coordinator, the parent of V | 45 minutes |
| Finish | Q | 88 | the owner, super admin | with the wipe |

**Before the first step** the owner clears the live site's test data once, with the script of go-live B9 (their yes at the time, as always). The site
holds data of the building months: 53 load-test forms, six made-up students, and Accounts started at both institutions on 1 December 2026. With that
left in place section P's import is refused (it takes no payment from the day Accounts started on), step 102 does not see an institution that has not
started, and no figure of section R comes out. Afterwards the coordinator removes the empty divisions made in trials ("Remove division") that the
school does not want.

**Order and days.** From A to W, then Q. The later sections use the students of the first two parts. R needs a day of its own after L to P (it says
why), so two days at least; S follows R, and is written for 26 December 2026 to 3 January 2027 (its month is December); the portals of T to W can
each be walked by their own staff. **Where:** the production address; the parent's form needs
no login.

**"The system was updated".** A page that was open while a new version went live says this at its next button. Nothing was saved by that button:
"Load the page again", then repeat the step. New versions go live in the evening only while the school tests.

**What cannot be tried before 1 April 2027,** when the school year of these students starts: a class teacher's daily work (absences, report cards,
answering a leave request), a fee that is due, a parent paying online, and the night a school year ends. Each section says what is seen instead.

**Roles** (the owner, 7 Dec 2026, ADR-040): a role is given per institution, and one person may hold several (officer
in one, accountant in both). The **admission officer** collects fees all year, changes fee lines, carries an overpaid
amount and reads the Payments log; for money back the officer only asks (**Request refund**). The **accountant** reads
Fee accounts, a student's fees, the term statement, the documents and the Payments log, and may **Refund** (also by
approving a request), but not collect, change fees, carry or cancel. **Cancel receipt** belongs to the super admin and
the institution admin. The **institution admin** does everything a super admin does within their own institution,
except the shared setup (academic years, programs, grades, institution details, areas), and a few things of the
Accounts and HR portals.

**Finding the way.** After sign-in, a person with more than one portal sees tiles; each portal has its own sidebar and
its own Dashboard, and "All portals" leads back to the tiles. Masters and Fee structure are under the **Settings**
tile. On a phone the sidebar is a bar at the foot: the portal's first three pages and **Menu**, which has the rest and "All
portals"; Sign out is behind your initials at the top right. Where a step names a column, a phone shows it as a line of the
entry; where it names a filter, press **Filters** first.

**Two cautions.**
- The wipe removes the forms and everything they made (students, families and their logins, letters, cards, photos,
  payments, receipts, refunds, mails, number counters), and what was made in Accounts, HR, Teachers and Transportation
  (books, staff records, buses). Masters, divisions, the names in "Staff members", HR's lists and staff logins stay; a
  division whose class teacher had a staff record is left without one. So in sections A and E make only the changes the
  school wants anyway, or undo them before moving on, as each step says.
- Steps 42 and 43 send the sign-in mail: they need SMTP (go-live B2, Zoho Mail; set on 30 Nov 2026). Steps 67 to
  67f send the app's own mail to parents and staff (the owner, 8 Dec 2026): they need the five mail settings of
  go-live B5. The steps marked "Needs SMTP" or "needs mail" in sections S to V, and all of V, need them too. For these steps use a mailbox you can open yourself (your own or the school's, never a parent's) as
  the form's Email ID (the family's mails go to it and to the mother's Email ID, never the father's: Q33). If a screen says "Email is not set up", write "blocked, B5" against the step, not "failed".

**The lock switch.** Every saved section is a read-only record with a small 🔒 beside its title. Clicking it asks
"Unlock this section?" ("Changes are recorded with your name."); "Unlock" opens the fields, with Save and Cancel under
them, and "Cancel" in the question leaves it locked.

## A. Masters (super admin)
1. Settings → Masters, Institutions tab: both institutions with licence, address, logo, letterhead. Under each chosen
    institution, its own boxes: "Programs & grades" (Pre-KG … KG 2 for Raiz Buds, Grade 1 … Grade 9 for Raiz Junior
    Scholar), "Next grade" (where each grade's children move), "Academic years" (2026–2027, dates only, tagged
    "Current"; 2027–2028 with "Parent form" Open and "Fees" Set, tagged "Next"; on 1 April 2027 it becomes "Current")
    and "Transport areas". — Matches the school.
2. Institutions, each one: "Admission numbers" shows the next number; the "?" beside it shows the format and "starts at
    N" (the first number agreed at go-live B8). — Matches the school's numbering.
3. Lock switch, on one institution: click the 🔒 and press "Cancel" in the question. — It stays locked. Click it again,
    "Unlock". — The fields open. Press Cancel under them. — Locked again, nothing changed. Unlock once more, change
    nothing, open the Staff access tab and come back. — Locked.
4. Settings → Fee structure: for each institution, "Fees by grade" (registration, books, uniform and tuition, new and
    re-registration) and "Transport zones", against the FEE QUOTATIONS sheet. — Every figure matches.
5. Fee structure → pick Raiz Learning Centre under "Institution" → "Transport zones": unlock, change Baniyas's "Per
    month (AED)" from 330 to 331, Save. — "Per year (× 10 billed months, AED)" shows 3,310. Set it back to 330 and Save.
    — 3,300 again. (Add an area with "Add area" only if the school really serves it: an area is not removed; it can be
    switched off, "In use", in Masters → "Transport areas".)
6. Fee structure → "Fee types": unlock, press "New fee type". — It offers Name, Charged (One-time, with its term, or
    Monthly, with the months it runs), Applies to (All students in the grade or Selected students only), All grades or
    Chosen grades, and one Amount (AED) for those grades. Add one only if the school charges it: a fee type cannot be
    removed (the super admin can switch it off with "In use"). Otherwise press Cancel. (An existing fee type's months or
    term can be changed behind the switch; a change reaches only forms not yet approved.)
7. Fee structure, under the pickers: "Copy fees from another institution", leave "Copy fees from" on the other
    institution, "Copy". — Refused: "This institution already has fees for this year." Nothing changes (it copies only
    into an institution with no fees for that year).
8. Masters → "Staff members" tab: nothing to do. It is the old list of names, which stays after the wipe; staff are now
    entered in HR (section S), a class teacher is chosen from the teachers (section T), and the tab goes once HR setup
    has been confirmed.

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
10. Submit a second form for a Raiz Buds KG 1 child, no photo, no transport, **with another Email ID than the first
   form's**, for both parents. — A reference is shown. (Forms with the same email make one family: steps 504 and 511 need this
   child in a family of its own.)
11. A third form: Raiz Junior Scholar Grade 7, "Re-registration (already studying at Raiz)", "Existing admission
    number" `OLD-0042` (invented), no photo, no sibling, no transport. — A reference is shown.
12. A fourth form: Raiz Junior Scholar Grade 3, New admission, with a photo, no sibling, no transport. — A reference
    is shown.

## C. Review and verify (officer)
13. Admission → Dashboard shows the new forms under "Awaiting approval"; Admission → Submissions lists them with flags:
    "Sibling to verify" on the first, "Photo missing" on the second.
14. Submissions → "Export" (top right) → "CSV". — `submissions.csv` downloads and opens in Excel: one row per form of
    the tab and filters shown.
15. Open the first: screen 5 shows every section as a locked record. Turn one 🔒 on, correct a spelling, Save. — The
    section relocks; the Activity log names the officer. Documents: the Emirates ID opens as one PDF of two pages, the
    Passport as its PDF; Sponsor's Emirates ID and Other show a dash (none sent). Unlock Documents, add an "Other" file,
    Save. — It opens.
16. Fees tab: "Officer confirms" sits above Approve. Check grade, type, admission number (the next free one) and
    admission date, then "Confirm and continue". — The tab reloads with that grade's fees and Approve ready. (Before
    this, Details says "Not confirmed yet. This is done on Fees, before approval." and its main button is "Continue to
    fees"; after it, Details shows the confirmed record behind the switch.)
17. Open the second form's Fees tab and, under "Officer confirms", type the first form's admission number. — Refused: "…
    is already on another open form. Next free now: …". Nothing is saved. Confirm it with the next free number instead.
18. Sibling search: find a fictional sibling entered earlier; or, for one not in the system, choose "Verified: apply
    10%" without picking anyone. — The verdict is kept ("Verified: checked by hand, not in the system" for the second);
    Verified adds the 10% sibling line on the Fees tab. Age is not checked.
19. Request info on the second form, then "Info received". — Needs info, then back in the queue.
20. Open the third form's Fees tab. — Admission type Re-registration, Admission number prefilled `OLD-0042`. Confirm
    it. — Registration 0 with no discount line; Tuition 6,300 (Grade 7 re-registration, not the
    new 6,800); terms 1,890 · 2,520 · 1,890.
21. Confirm the fourth form (next free number).

## D. Fees, discount, approve, letter (officer)
22. Fees tab of the first form: the lines equal the Fee structure's figures; transport 330 × 10. Add a discount (name,
    percent or flat). — The yearly table adds up; terms 1 and 2 round halves up and term 3 takes the remainder.
23. Approve. — The admission letter appears on the Letter tab as version 1; its fee lines equal the Fees tab.
24. Letter tab: "Download PDF". — `admission-letter-<number>-v1.pdf` downloads and matches the screen. "Print". — The
    print dialog opens with the letter.
25. After approval, on that form's Details press "Fee account". Unlock "Fee lines and months", raise the Books amount by
    10, Save (no payment yet, so no reason is asked). — The form's Letter tab has version 2; version 1 is kept under
    Versions. (The form's own Fees tab has no 🔒 after approval.)
26. Approve the third form. — Its letter prints `OLD-0042`, registration 0 and tuition 6,300.
27. Submissions: the rows with a flag or without a confirmed number have their checkbox greyed out (the second
    form's, for "Photo missing"). — Only the fourth form's box can be ticked.
28. Tick the fourth form; under the table, "Approve". — Approved with its letter.

## E. Divisions and cards (coordinator)
29. Academics → Divisions: pick Raiz Learning Centre, then Grade 7 (each pick reloads; the grades are that
    institution's). — The two approved Grade 7 students wait under "Approved, no division yet". Pick "All
    institutions" and "All grades". — Every division is listed with its institution and grade; the waiting list,
    Allocate and New division show only once one grade is chosen.
30. "New division in Grade 7": the school's real division named without the grade (e.g. A), its capacity and "Class
    teacher", then "Create division". — It is listed. (Only a staff member with the Teacher role there is offered as
    class teacher; with none yet, leave "Not assigned". Divisions stay after the wipe: create only real ones.)
31. Academics → Allocation (every student waiting for a division, all grades): in the first student's row pick that
    division, "Allocate". — The row leaves the list and the "Allocated" dialog shows the student with "Grade 7",
    "Division A" and "1 of …"; "Print ID card" and "Print OT card" each print this student's card; close it. Status
    Enrolled; the ID card and the OT card print "GRADE-7 · A" and carry the QR code. With Grade 7 chosen in the filter,
    the list gets ticks: tick two students, "Move selected to" the division, Allocate (skip this when only `OLD-0042` waits: step 32 needs
    that student). — The message says
    how many were allocated and links "Open division".
32. Open the division: its record shows Class teacher and the seats ("Capacity" and "n of N allocated"). Unlock it, set
    Capacity to 1, Save. Allocate the second student (`OLD-0042`) into it here on Divisions (tick the student, "Move
    selected to" A, "Allocate"). — Allowed, with a warning: "A now has 2 students for 1 place." (A full division warns;
    it never refuses.) Unlock again, set the real capacity back, Save.
33. Rename it: unlock the division's record, change Division to a test name (e.g. Z), Save. — The divisions
    list and the record's title say Z; under "View cards" both cards print "GRADE-7 · Z", a new version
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
35. Admission → Students: filter by "Academic year", "Grade, div." and "Status" (it opens on Enrolled); search by name
    and by admission number (matches appear as you type, in every status whichever is chosen); "Export" → "CSV". — The
    CSV opens; with "All statuses" the re-registration shows type "Re-registration" and number `OLD-0042`.
36. Open an enrolled student, change the father's name behind the switch, in the "Father" box. — The letter and the OT
    card get a new version.
37. Add a photo for the `OLD-0042` student, who has none. — "Photo missing" disappears; the ID card shows
    the photo. On that student's record, "Print ID card" and "Print OT card". — Each prints this student's current
    card alone. The Documents section lists the form's documents; replace one behind the switch. — The new file opens
    (the old one is kept).
38. As the coordinator, with the school's second real Grade 7 division created as in step 30 (skip this step if there is
    only one): open a Grade 7 student from the division's roll, unlock Division, choose the other division, Save. — The
    record says "Grade 7 B"; the student is on B's roll and no longer on A's; the division's "View cards" print B (a new
    version). Move the student back the same way. Signed in as an officer, the same student shows no Division section.
39. "Change status", officer, on Students (set "Status" to "All statuses" and open the student):
    - The Grade 3 student (Approved, no division): New status Withdrawn, no reason, "Update status". — Refused:
      "Write the reason for the withdrawal". With a reason and an "Effective date" of today. — Enrolment and student say
      Withdrawn. The year has not started, so every monthly fee and one-time fee comes off except registration; the
      letter stays as it is, with no new version.
    - Completed cannot be taken back, so try it on a spare: after step 41, allocate that pupil to a division, then New
      status Completed, "Update status". — Enrolment Completed; the student stays Active. (Not on the first student or
      `OLD-0042`: later steps need them.)
40. Grade correction after approval, officer: open the first student's form (Admission → Submissions → Enrolled tab, the
    name), unlock "Officer confirms", choose Grade 8, Save. — Not saved yet: "Check the new fees below…" and a table of
    the lines that move (the uniform, 350 on Grade 7's sheet, 400 on Grade 8's; a figure set by hand is marked) and the
    totals On admission, Terms 1–3 and Year, now and new; it says the division is given up. The admission number is
    shown, not offered. Tick "I have checked the new fees", Save. — "Saved. The student is back in Approved, no division
    yet"; the Fees tab shows Grade 8's figures, the Letter tab a new version printing GRADE-8 (the old one kept). As the
    coordinator: Divisions, Grade 8. — The student waits under "Approved, no division yet". If the school has a Grade 8
    division, allocate them to it. — The ID and OT cards print GRADE-8 (new versions; the GRADE-7 ones kept). Then, as
    the officer, correct the grade back to Grade 7 the same way and allocate them to their division again.

## G. Carry-over (officer)
41. A pupil already issued a letter before the system (make this one a Grade 7 pupil): Admission → Submissions →
    "Manual entry" with the "School year" 2027–2028 and the details, "Review", "Confirm and save" (back to the list); open the form, "Continue to fees", and under "Officer
    confirms" type the **issued** admission number and the **original** admission date, "Confirm and continue"; set the
    fees; approve. — Letter v1 prints that number and date. (Each carried-over pupil is entered once, for AY 2027–2028.)

## H. Access (super admin, officer, coordinator)
42. **Needs SMTP.** Settings → Masters → "Staff access" → "Invite staff": Email, Full name, then one line per
    institution with a tick per role (Institution Admin, Admission Officer, Academic Coordinator, Accountant, HR,
    Teacher, Transport Coordinator) and, above them, "Super Admin" (the super admin sees it, an institution admin does
    not). Nothing is ticked at first. Tick Admission Officer on one institution's line only, "Send invite". — The email
    arrives; they set a password and sign in; they see the tiles of their portals and only their institution's forms.
    (Once HR setup has been confirmed there is no "Invite staff" here: a new login starts from a staff record in HR.)
43. **Needs SMTP.** On the sign-in page, "Forgot password?" with that staff member's email. — A reset email arrives;
    its link sets a new password; the old one no longer works.
44. An officer of one institution cannot open the other's forms (search a known name). — Nothing is found.
45. Masters → Staff access: click the officer's name, unlock, tick Admission Officer on the other institution's line,
    Save. — The record lists one line per institution with its role. After a reload the officer sees both institutions'
    forms. Untick it, Save. — After a reload the officer sees only their own again.
46. Signed in as an officer: tiles "Admission", "Fee collection" and "My page", no Settings. Admission's sidebar has
    Dashboard, Submissions, Re-registration, Students and Families; Fee collection's has Dashboard, Fee accounts and
    Payments. Add `/masters` after the address. — "Page not found".
47. Signed in as the coordinator: they land in Academics; the sidebar has Dashboard, Allocation, Divisions,
    Re-registration and Students, then Teachers, Teachers' leave, Circulars, Leave requests, Appraisals and My page; no
    Submissions. Add `/submissions`, then `/masters`, after the address. — "Page not found" both times; there is no
    Approve button on any form.

## I. Reject and retention
48. Reject a form with a reason (send one more on the parent's page for this; keep the second form for section K). —
    Status Rejected; it leaves "This intake". (Rejected forms are purged with their photo 12 months after rejection by
    the daily job; not visible in a UAT.)

## J. Fee collection settings (super admin)
49. Settings → Masters, Institutions tab, one institution: its "Receipts" box shows TRN, "VAT 5%, included in all fees",
    Receipt number format, Credit note format, "Bank name", "Account name", "Account no." and "IBAN", one value per
    line, as entered at go-live B8, the TRN grouped as "100 2345 6789 0003" and the IBAN in groups of 4, and the receipt
    and credit note formats each showing the next number, with the format and "starts at N" behind its "?". — Matches
    B8.
50. Unlock the Receipts box ("Unlock" in the question). Try each, then Save: a receipt format with no year token (e.g.
    `RLC-T{T}-{NNNN}`); a credit note format equal to the receipt format; a TRN of 14 digits. — Each is refused with a
    message at its field, nothing is saved. Press Cancel. — Locked, unchanged. (These settings stay after the wipe: in
    this UAT change one only to put it back, as steps 85 and 88 say.)

## K. Find and fees (accountant reads, officer changes)
*Before this section:* approve the second form (Raiz Buds KG 1) as in steps 22–23, so both institutions have a
student in fee collection. The accountant needs an account for both institutions: the super admin invites one with
Accountant ticked on both lines (step 42), or the owner makes one with `create-staff --role accountant --institutions
RZG,RLC` (go-live B10). The officer of steps 57–59 holds Admission Officer at Raiz Junior Scholar's institution. If this UAT runs before 1 April 2027 no term is due yet: every term reads "Not due" and
Pending is 0 until the year starts; payments are still taken, against Term 1 first.

51. Sign in as the accountant. — Tiles "Fee collection", "Accounts" and "My page"; Fee collection's sidebar has
    Dashboard, Fee accounts, Payments and Refund requests; no Submissions, Divisions or Settings. Add `/masters` after
    the address. — "Page not found".
52. Fee collection → Fee accounts (F1). — Academic year 2027–2028; it opens on the "Pending" tab, which is empty until a
    term is due. Press "All": every approved student of both institutions, with the Grade 3 student (step 39) marked
    Withdrawn; per row Adm. no., Institution, Grade, div., Term 1, Term 2, Term 3 (each Not due · Unpaid · Part paid ·
    Paid · Overpaid, "–" for a term with nothing to pay) and Pending; the student's name opens their fees. Tabs show
    counts: Pending · Nothing due · Overpaid · All. The Institution filter shows (this accountant has two).
53. The find box: type the first letters of a student's family name, one letter at a time. — The suggestions narrow
    with each letter; each shows name, admission number, grade and division, and pending. Type the last digits of an
    admission number, then capital letters. — The student is found both ways, whichever payment tab is open. Pick
    one. — F2 opens.
54. Back on F1, filters "Grade", "Term" and "Institution" = Raiz Global, and the tabs Pending · Nothing due · Overpaid ·
    All. — The list narrows each time; with Raiz Global and "All" only the KG 1 student is left.
55. "Export" above the list, then CSV. — A CSV downloads and opens in Excel: one row per listed student with admission
    number, grade and division, the parents' names and phone numbers, and each term's total, paid and pending.
    Excel gives the same as an .xlsx; PDF gives the call list (parents' names and mobiles, the amount due, room for
    a note). With Month = "To Oct" the amount column reads "Due to Oct": what should be paid up to October less
    what is paid.
56. Open the first student (F2, Enrolled, Grade 7). — The header shows name, "Enrolled", admission number, "Grade 7 A",
    the institution, AY 2027–2028, the father and "Transport: Baniyas", with "Statement"; for the accountant no "Collect
    fee" and no 🔒 anywhere on the page (signed in as the officer, the same page has "Collect fee" and the 🔒s). The
    three terms show their total, a bar of what is paid, Paid, then Pending (or "Due from" a date when the term is not
    due yet) and their state; beside them the dark box shows "Pending now" with Year, Paid and Not yet due; "Fee lines
    and months" has the ten month columns, a figure in every month of each monthly line (tuition, transport), and a
    "Term total" row. With nothing unticked the terms equal the letter's yearly table (the Letter tab), Term 1 including
    the one-time fees; each term's tuition is shared across its months in whole dirhams, the first months one dirham
    more when it does not divide.
57. Officer from here to step 59. Fee lines: click the 🔒 and press "Cancel" in the question. — Locked. "Unlock", untick
    December of the Tuition fee (the Transportation line has no ticks here: it is changed in Transportation, step 68). —
    Term 2 and the year fall by December's tuition as the tick goes, before saving. Save (no payment yet, so no reason
    is asked). — Locked again; the Activity box names you; the Letter tab has a new version with the new terms (until
    the first payment the letter follows the fees). Unlock, tick December again, Save. — Totals back; one more letter
    version. Unlock, type 200 in January's box of the Tuition fee (each month's box shows the usual figure, greyed),
    Save. — January shows 200; Term 3 and the year change by the difference. Unlock, empty the box, Save. — Back.
58. Unlock, "Add fee": "Name" `Science trip`, "Charged" One-time, its term (today's term is offered: Term 1 before the
    year starts), "Amount (AED)" 120, Save. — The line shows in that term, which rises by 120. (A Monthly fee asks its
    months instead, from the current month to the year's last at first.) Unlock, "Remove this fee" on its row, Save. —
    Back to the figures before.
59. Discounts box on F2 (the same as screen 6's): unlock, Officer discount: Flat amount 100 with a name, Save. — The
    tuition line re-prices across its months and the year falls by 100. Unlock again, clear it, Save. — Back.

## L. Collect fee and the receipt (officer)
60. On the first student, "Collect fee" (F3). — The title names the student, with the class and the father's name. The
    form has Amount (AED), empty, with the figures it can take offered under it ("Term 1" and "Year balance" before the
    year starts, "Pending now" once something is due: a click fills the amount); Received on (today); Payment method
    (POS · Cash · Nomod · Account transfer · Other; Cheque too once Accounts has started there), none chosen, marked required; Reference (marked required once a
    method other than Cash is picked); Note; "This payment" lists each term with what is pending and the part this
    payment pays, and a Total; the button reads "Save payment · AED <amount>" once an amount is typed.
61. Try each, one at a time; none may save: an amount above the year's balance; POS with no reference; Other with no
    note; a Received on date after today; an amount of 0 ("Enter an amount") or of 100.50 ("Whole dirhams only, like 350"); no payment
    method chosen ("Choose a payment method"). — Each is refused with a message, nothing is recorded.
62. Amount 1,000, Cash, Received on today, "Save payment". — Saved without a question: it is within Term 1, which counts
    as due before the year starts. "Payment saved" shows the receipt number with "Next student" (back to Fee accounts),
    "Print receipt" and "Download". The receipt: **TAX INVOICE** with the logo, address and TRN of the institution; an
    Invoice no. in the format and first number of step 49; the date; student, adm. no., parent, grade · division,
    academic year; Term 1's fee lines with its total (discounts named under tuition as on the letter); "Payments for
    Term 1" listing this payment; Total paid and Pending; "Amount before VAT 952.38 · VAT 5% 47.62 · Total paid
    1,000.00"; the amount in words, mode; the bank details; the signature line. The first print or download carries no
    COPY.
63. Print or download the same receipt again. — It is marked **COPY**. Back on F2, Payments lists the receipt: date,
    receipt no., mode, reference, "Paid to Term 1", amount, PDF; Term 1 is Part paid; "Paid this year" 1,000; Activity
    says who collected 1,000, the method and the number. The row offers no way to change it; clicking its number
    opens the receipt, with no Cancel in it for the officer.
64. Collect again: POS, reference `004512`, amount = Term 1's pending + 500. — "Pay ahead?" asks first, naming the AED
    500 that goes ahead to Term 2 ("Change amount" goes back with nothing saved); "Save payment". The receipt prints
    Term 1 and Term 2, each with its fee lines and payments; Term 1 is Paid, Term 2 Part paid; the number is the next
    one after step 62's, no gap.
65. Fee lines: unlock, untick December of the Tuition fee, Save with the Reason empty. — Refused (a reason is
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
67c. Approve the form. — A mail "<student> is admitted to <institution>" arrives with the letter attached (the first
    time, also with a link to choose a password for the family's login); the Letter tab says "Emailed to … at …". "Send
    to parents". — It arrives again.
67d. Allocate the student to a division (section E). — "Division allocated" arrives with the grade and division.
67e. Fee collection → Fee accounts, Pending tab (choose a Month if nothing is due yet): tick the student, "Send fee
    reminder". — "Fee reminder" arrives with the amount the list shows; a student with no email on file cannot be
    ticked.
67f. Section M's refund, its request by the officer, and a cancelled receipt. — The parent gets the refund letter
    with its credit note, and the credit note of a cancelled receipt; when the officer asks for a refund the
    accountant and the institution admin of that institution get "Refund requested" (not the parents).

## M. Overpaid, carry, refund, cancel
68. Super admin (transport is Transportation's): on the first student's fees press "Change it in Transportation", unlock
    "Months, 2027 to 2028", untick April, "Reason" `Family away in April`, Save. — It says the transport fees fall by
    AED 330. Officer, the same student's fees: "Overpaid AED 330 in Term 1" (it was paid in full) with "Carry to Term 2"
    and "Request refund"; no Refund for the officer. Press "Carry to Term 2". — "Carry AED 330 from Term 1 to Term 2?"
    "Carry". — Term 1 shows Paid and "Carried to Term 2 −330"; Term 2's payments show "Carried from Term 1 +330"; no new
    receipt and no new row in the Payments log.
69. Super admin, first student: in Transportation untick May the same way, with a reason, Save, then go back to the
    fees. — Term 1 Overpaid 330 with "Carry to Term 2" and "Refund". Refund: Amount 331. — Refused (up to the overpaid).
    Amount 330, Date today, "Refund method" Account transfer, Reference `TRF 90417`, Reason "Transport not used",
    "Record refund". — The refund row shows "Refund, Term 1 −330" with its Refund letter and Credit note links. The
    refund letter: REFUND LETTER, "Dear …" the father, "We have refunded AED 330 (three hundred thirty dirhams)", the
    student, the reason, "Paid back by", "Amount before VAT · VAT 5% 314.29 · 15.71", "Refunded 330.00", and a credit
    note number from the credit note format of step 49. Term 1 shows Paid; the refund is among its payments as −330.
69a. Officer, first student: unlock the fee lines, untick June of the Tuition fee with a reason, Save, then "Request
    refund": Amount up to the overpaid, a Reason, "Request refund". — The term reads "Refund requested · waiting";
    nothing is paid back yet and Carry is hidden until the request is decided. Accountant: Fee collection → Refund requests shows a count in the sidebar and
    the request first in the list. "Decline" with a reason. — The officer's F2 reads "Declined: <reason>" and offers
    Request refund again. Ask again; the accountant presses "Approve": Date, "Refund method", Reference, "Approve and
    record refund". — The request reads Approved with its credit note number; F2 shows the refund row with its Refund
    letter and Credit note, as in step 69.
70. Super admin, the `OLD-0042` student: collect 200, POS, reference `000001` (a wrong amount). On F2, click that
    payment's receipt number: the Receipt dialog has "Cancel receipt" at its foot (the row itself has none). — Its
    facts, a Reason box and "Cancel receipt". With the reason empty. — Refused. "Wrong amount typed", "Cancel receipt".
    — The receipt keeps its number and the row is marked cancelled; its PDF prints CANCELLED with its credit note number
    (the next one after step 69a's); the 200 leaves Term 1's payments. Collect 120 as a new payment. — Its receipt number
    is the next after the cancelled one's.

## N. Payments log (accountant, officer, super admin)
71. Accountant: Fee collection → Payments (F6); it shows today, so set "From" back if payments were taken on an earlier
    day. — Filters From, To, Method, Taken by; totals by method, Refunds and Net; rows newest first with date, receipt
    no., student (a link to their fees), For (term), method, reference, status, amount, taken by. The cancelled receipt
    stays listed, greyed with a "Cancelled" badge (its reason on hover), with its credit note, and counts in no total;
    the refund shows as a row; the carry does not appear. "Net" is the money the school holds: the receipts taken in
    this test less the cancelled one, less the refunds of steps 69 and 69a (the owner, Q-F7 A, 1 Dec 2026).
72. Method = Cash, then Taken by = the officer. — Only those rows remain and the totals follow.
73. "Export", then CSV (Excel and PDF give the same rows). — It downloads and opens in Excel: every column of the table
    plus VAT and amount before VAT (step 62's receipt: 47.62 and 952.38); the cancelled receipt and the refund are rows.

## O. Who sees what
74. Super admin, Settings → Masters → "Staff access": the accountant's name, unlock, untick Accountant on Raiz Global's
    line, Save. After a reload the accountant opens Fee accounts, "All". — Only Raiz Learning Centre students; no
    Institution filter; the KG 1 student is not found by the find box; the Payments log lists Raiz Learning Centre
    receipts only. Tick it again, Save.
75. Accountant, a student's fees (F2): no 🔒, no Collect fee, no Carry and no Cancel in a receipt; an overpaid term, if one
    is left, offers Refund (the owner, 8 Dec 2026); Refund requests is in the sidebar;
    adding `/collect` to the address and `/masters` are both "Page not found".
76. Officer of Raiz Global (step 45 grants a second institution; use the account of step 42 or a test account): open the
    KG 1 student's form (Admission → Submissions → Approved tab) and press "Fee account" on its Details. — F2 of that
    student. Fee accounts, "All", lists every approved student of the officer's institutions, allocated or not,
    withdrawn included. Collect 500, Cash. — A receipt is made. Unlock the fee lines, untick a month, Save with a
    reason. — Saved. No Refund on an overpaid term (Request refund instead) and no Cancel in a receipt; Payments is in
    the sidebar and opens.
77. Institution admin (Institution Admin ticked on Raiz Learning Centre's line only): tiles Admission, Academics, Fee
    collection, Accounts, HR, Transportation, Settings and My page. Settings has Masters and Fee structure. — Masters
    shows Raiz Learning Centre only, its details without a 🔒 and its Receipts box with one; "Academic years" without a
    🔒, and no "Programs & grades", "Next grade" or "Transport areas"; Fee structure offers that institution only; "Staff
    access" lists only its staff, and "Invite staff" has no "Super Admin" tick and no Raiz Global line. On a Raiz
    Learning Centre student's fees: "Refund" (on an overpaid term) and "Cancel receipt" are there. Super admin, "Staff
    access": tick Institution Admin on both lines of one person, Save. — Refused: "Admin of every institution is a Super
    Admin"; nothing saved.
78. Coordinator: no Fee collection anywhere. Add `/fee-collection`, then `/fee-collection/payments`, after the address.
    — "Page not found" both times.

## P. Carry-over of the sheet's payments (owner runs the script, super admin watches)
The script reads a CSV and writes the payments of the client's sheet as imported payments under their original
receipt numbers, with no receipt of ours. It needs `DATABASE_URL` and `SUPABASE_URL` set as in go-live B10 (not the
secret key), typed in a PowerShell window and cleared afterwards. The file holds fictional rows only; keep it out of
the repository.

79. Copy `ops/import-payments-template.csv` to `uat-import.csv` outside the repository and fill three rows, using the
    `OLD-0042` student twice and the KG 1 student once (their admission numbers are on the Students page). Columns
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
84. On screen, the `OLD-0042` student's F2: Payments lists UAT-0001 and UAT-0002 with their dates, modes and references,
    no PDF, the oldest term paid first, "Paid" is 800 higher and "Not yet due" 800 lower. The KG 1 student's Term 1 is Paid. The Payments
    log (with "From" set back to their dates) lists all three under their original numbers, in the totals by mode, and
    the CSV has them with no VAT split (the sheet's tax invoice holds it). The next receipt number on screen 10 has not
    moved.
85. Settings → Masters, Receipts box of the institution of the `OLD-0042` student: unlock, set First number as the report's last
    line says (one above the highest imported number's counter), Save. — Saved; note the next number it shows (numbers
    were already taken this year in this UAT). Put First number back to B8's value and Save.
86. Super admin, `OLD-0042` F2, row UAT-0002 (a carried-over payment has no receipt, so "Cancel payment" is on the row):
    press it, Reason "Typed 300 instead of 30", "Cancel payment". — The row is marked cancelled and keeps its number; no
    credit note number is made (the sheet's tax invoice is not ours to reverse); the 300 leaves the terms; the Payments
    log shows it cancelled with no credit note, and the next credit note number in the series is unchanged. The
    accountant and the officer see no "Cancel payment" on that row.
87. Super admin, KG 1 student: unlock the fee lines, untick one tuition month of Term 1 with a reason, Save. — Term 1 is
    Overpaid, by money that came from the sheet. "Refund" the overpaid, as in step 69. — Allowed: the refund letter
    prints with a credit note number from the series, the VAT split as usual.

## R. The portal menu and Accounts (super admin, accountant)
The super admin, the accountant and the Raiz Learning Centre officer, about 45 minutes. Each institution keeps its own
books. This walk uses Raiz Learning Centre: on every Accounts screen, check that "Institution" says so.
*Before this section:* walk it on a later day than sections L to P, and take no fee payment at Raiz Learning Centre
that day before step 104. Otherwise those payments come into the books too, and the figures below differ. Have the
date of receipt UAT-0001 (step 79) and a photo of a made-up bill.

101. Super admin, then the accountant, sign in. — Each arrives on "Portals", one tile per portal. The super admin has
    "Admission", "Academics", "Fee collection", "Accounts", "HR", "Transportation" and "Settings". The accountant has
    "Fee collection", "Accounts" and "My page" only. A yellow number on a tile is what waits inside; no number, nothing
    waits. Open "Accounts": the menu shows only Accounts pages, with "All portals" at the top. Sign in as the
    coordinator. — No tiles: they arrive straight in "Academics".
102. Super admin, Accounts → "Settings", Raiz Learning Centre. — "Accounts not started".
    Under "Cash & bank": "Cash in hand" ("Cash payments"), "Practice Bank" ("Account transfers")
    and "Practice petty cash" with its holder's name. These two were made in an earlier practice: use them, add nothing. (If one
    is missing, unlock and use "Add bank account" or "Add petty-cash box".) The money accounts and categories stay after
    the wipe: before real use the practice ones are renamed to the real ones or switched off.
103. Same page, unlock "Go-live" (answer "Unlock"). Keep "Financial year starts" at 1 April. Type Cash in hand
    3,000.00, Practice Bank 60,000.00, Practice petty cash 300.00. "Add a balance": "Unpaid bill", Who
    `Example Bus Company`, What for `December transport`, amount 1,050.00. — "Opening equity" shows
    62,250.00 and both totals 63,300.00 (a salary advance already paid out by HR is listed by itself and changes these
    two). Now try "Accounts starts on" 1 January 2025, "Save". — "Accounts must start within a year of today. Check
    the date." Try the date of receipt UAT-0001, "Save". — Refused: "Receipts carried over from the sheet are dated …
    or later, and the books never take those in: UAT-0001. Choose a day after the last of them." Set today, read it
    twice, "Save". — "Accounts starts on" today and the list with "Debit" and "Credit". Unlock again: the date is plain
    text and cannot be changed. "Cancel".
104. Officer, the first student, "Collect fee": 500, "POS", reference `007001`, "Save payment"; answer "Pay ahead?"
    with "Save payment". Collect again the same way: 100, "Cash". Then the accountant, Accounts → "Entries". — Beside "Opening balances", two rows "Fee
    payment", 500.00 and 100.00, which arrived by themselves; neither has "Reverse" (they read "Cancel in Fee
    collection"). Click "Fee payment" on the 500.00 row. — "Journal entry": "Debit" "POS" 500.00; "Credit" "Fees"
    476.19 and "VAT payable" 23.81.
105. Accountant, "Add". — The forms in their groups, each marked "Money in", "Money out", "Transfer" or "Not paid".
    "Record an expense": Category "Utilities - Printer", Particulars `Printer toner`, "Supplier"
    `Example Office Supplies`, "Paid from" Practice Bank, "Amount" 1,000.00, tick "VAT 5%", choose the
    "Attachment". — Before saving: VAT 50.00, total 1,050.00; "Journal entry": "Debit" "Utilities - Printer"
    1,000.00 and "VAT receivable" 50.00; "Credit" "Practice Bank" 1,050.00. "Save". — "Expense: saved."
    In "Entries", open the row: "Attachment" opens your photo, and it says who saved it.
106. A wrong entry. "Add" → "Record an expense": "Refreshments", `Water bottles`, "Paid from" Practice Bank, 84, no
    VAT, "Save". In "Entries" press "Reverse" on it. — "Reverse this entry?"; it cannot be done without a "Reason".
    Type `Entered twice`, "Reverse". — "Reversed: the opposite entry is dated today." Both rows stay: the first marked
    "Reversed", the second "Reversal". Neither offers "Reverse", and nothing can be changed or deleted.
107. A bill owed. "Receivables & payables". — "Payables": Example Bus Company 1,050.00, "from go-live". "Add" →
    "Pay a bill": Supplier Example Bus Company. — The bill is ticked and the amount reads 1,050.00. "Paid from"
    Practice Bank, amount 1,050.01, "Save". — "Not more than 1,050.00." and "That is more than is open now. Look at the
    amount again." Change to 1,000.00, "Save". — "Bill payment: saved."; "Receivables & payables" shows 50.00.
108. The card money reaches the bank. "Pending settlement". — "POS" AED 500.00, "1 payment", and "Total pending" AED
    500.00. "POS payments" lists the payment with its date, receipt number and student, ticked already; "Total, 1
    selected" 500.00. Under "POS settlement": "Settlement date" today, "Bank account" Practice Bank, "Amount received"
    500.01. — "Not more than 500.00." Type 492.50. — "Payments" 500.00, "Amount received" 492.50, "POS charges" 7.50.
    "Settle". — "Settled."; the list says "No pending payments" and "POS" is AED 0.00.
109. "Month close", Practice Bank, this month. — "Matched before" 60,000.00. "Add bank charge or
    interest": "Bank charge", today, 25.00, "Add and tick". — "Book balance" 59,975.00. Tick every
    other line. — 58,417.50. Type it in "Statement balance". — "0.00, matched". "Reconcile". —
    Refused: "… is not over yet." Under "Close <this month>" "Days closed" and "Banks reconciled" are
    crossed, there is no button, and it says "Available from …". (A bank can be reconciled only from
    the 1st of the next month.)
110. "Day close", today. — "Open". "Cash in hand": "Cash received: 1 fee payment" 100.00, "Opening balance"
    3,000.00, "Expected cash" 3,100.00; "Practice petty cash" expects 300.00. Under "Collectors" the
    officer has Cash 100.00 and POS 500.00 ("Handed over" beside them may stay empty). "Counted cash": 3,050.00 in Cash in hand, 300.00 in the petty cash. —
    "Short 50.00" and "Matches". Type the "Reason" `Wrong change given`. On the cash receipt press "Flag", write
    `Cash is 50 short`, "Flag". Tick "Checked" on the other payment. — The button reads "Send to super admin":
    press it. — "Sent to super admin."; the day stays "Open". The super admin: the bell says "Cash difference to close:
    <today>, Cash in hand short 50.00". Open it. — The counts, the reason and the ticks are filled in. "Close <today>". —
    "<today> is closed.", "Closed", and nothing on the day can be changed.
111. After the close. "Add" → "Record an expense": "Refreshments", `Tape`, "Paid from" Cash in hand, 10, "Save". —
    Refused: "<today> is closed"; nothing is saved. The same with "Paid from" Practice Bank. "Dashboard", today. —
    "Closed"; the sheet's "Closing balance": Cash 3,350.00, Bank 58,417.50, Pending settlement 0.00, Total 61,767.50; under "Account balances", Cash in hand 3,050.00
    and the petty cash box 300.00. "Month". — The same closing balance, with the month's income and expenses by category. "Print" on the sheet. — The same figures on paper. Then the officer, Fee
    collection → "Payments". — "Flagged at the day close: to settle" with the note. "Settle", "Resolution"
    `Change agreed`, "Settle". — "Flag settled."
112. "Reports" → "Profit and loss", leaving "From" and "To" as they are. — "Basis" reads "Payment date". Under "Income":
    "Fees" 600.00, "Total income" 600.00, "VAT on income" 28.57. Under "Expenses": "Utilities - Printer" 1,050.00,
    "POS & Nomod charges" 7.50, "Bank charges" 25.00, "Cash over/short" 50.00, "Opening payables" 1,000.00 (the bill
    paid in step 107, owed before the books started), "Total expenses" 2,132.50, "VAT on expenses" 50.00. Then "Net
    loss" −1,532.50. The reversed 84 is not there. "Basis" → "Invoice date". — No "Opening payables"; "Total expenses"
    1,132.50, "Net loss" −532.50. "Basis" → "Payment date", "VAT" → "Excluded". — "Total income" 571.43, "Total
    expenses" 2,082.50, "Net loss" −1,511.07. "Export" → "Excel". — The file has the same figures. "Balance sheet". — "Total assets" equals
    "Total liabilities and equity". "Trial balance". — In "Total", "Debit" equals "Credit".
113. Who may not. Officer: no "Accounts" tile; add `/accounts`, then `/accounts/day-close`, after the address. —
    "Page not found" both times. Accountant, "Settings". — No 🔒 on "Go-live", "Cash &
    bank" or "Directors"; there is one on each list of categories (save nothing there: what is added stays after
    the wipe). "Add" has no "Adjustment entry", and "Reports" has no "All institutions". — After the wipe
    (step 88) the start date, opening balances, entries and directors are gone, and Settings is done again with the real
    ones; the money accounts and categories are still there.

## S. HR and My page (HR, super admin, a staff member)

Walked by HR at Raiz Learning Centre (or the super admin), the accountant, the institution admin, and one made-up
staff member with an email inbox you can open. Walk it on a day from 26 December 2026 to 3 January 2027. The month paid
here is December 2026. Whoever has both institutions picks "Raiz Learning Centre" in "Institution" on every screen.

201. Super admin, then HR: invite the HR person in Masters → Staff access as in step 42, with "HR" ticked on the Raiz
    Learning Centre line (**needs mail, B5**; without it the super admin does the HR steps). HR → HR setup: under
    "Short lists" read "Job titles", "Departments", "Allowances" and the two lists of appraisal points. Under
    "Holidays, Apr 2026 to Mar 2027" unlock, "Add holiday": 1 January 2027, name "New Year's Day", "Save" (not if it
    is listed already). — The holiday is listed, and the section locks again. Holidays and lists stay after the wipe:
    enter only real holidays, and put no test name into a list. Do not press "Join them" under "Once, when HR starts"
    (the super admin sees it): it is done once, with the real staff, and can end logins. The wipe removes every staff
    record, so enter no real staff member before it. The test logins stay: the owner deletes them.
202. HR → Staff → "Add staff": the form opens at once. Fill in: full name "Sara Example", date of birth 9 June 1996, gender, nationality, mobile 50 000 0002, emergency contact
    number 50 000 0003, an email you can open, job title "Office assistant", department "Office", joining date 1 June
    2026, basic salary 6000, Housing allowance 1500, Transport allowance 600, bank "Example Bank", IBAN AE08 0331 2345
    6789 0123 456. Under "Visa" add any test picture, "Visa expires" 15 January 2027. Leave the ministry person number
    empty. "Add staff member". — Refused: "The IBAN's check digits do not match: look for a mistyped digit"; what you
    typed stays. Change the IBAN to AE07 0331 2345 6789 0123 456 and add again. — Sara's profile opens: the salary
    "Total" is 8,100, "now"; the visa shows the days left. On HR → Staff her line shows "No login", the visa's days,
    "no Emirates ID yet" and "no ministry number yet".
202a. HR → Staff → "Add staff": type "Sara Example" in "Full name" and leave the field. — "Sara Example · employed by
    Raiz Learning Centre · Same name" shows with "Open the profile" and a "Save anyway" box. Nothing is saved until
    "Add staff member", which without the box is refused: "Somebody has the same name or phone." Do not save.
203. HR → Dashboard: read "Needs action", then open the bell. — Both say Sara Example's visa ends on 15 Jan 2027, with
    the days left. The line stays until the visa gets a new date, also after it has been read.
204. HR, on Sara's profile: "Invite to a login" (**needs mail, B5**; without it steps 204 and 211 are "blocked, B5").
    — The staff list says "My page only". Sara opens the email, sets a password and signs in. — "My page" opens: no
    slip yet, no appraisal, and no "My warnings". The only menu line is "My page". Add `/students`, then `/hr/salaries`, after
    the address. — "Page not found" both times.
205. HR → Leave → "Add leave": Sara, "Whole days", From 14 December 2026, To 15 December 2026, "Add leave". — It said
    "Counts 2 working days"; the line is "To verify". Add the same dates again. — Refused: "They have leave already
    from 14 Dec 2026 to 15 Dec 2026." Then "Verify" on the line: "Unpaid", deducted from "basic salary", "Verify". —
    "Unpaid", "off basic salary". "Add leave" again: From 31 December 2026, To 4 January 2027. — "Counts 2 working
    days" (1 January is the holiday). Verify it as "Paid, medical" with the certificate ticked. On Sara's profile,
    "Leave, Apr 2026 to Mar 2027". — Days off 4, Paid 2, Unpaid 2. Raiz keeps no balance of days left. (In January,
    choose From "Dec 2026" to see December's lines.)
206. HR → Salaries, Month "Dec 2026" (a "Draft"): "Add bonus": "Amount for each (AED)" 300, "What for" "Open day",
    tick Sara, "Add". "Add deduction": Sara, 100, reason "Lost key", "Add". "Add advance": Sara, 1000, "Take back
    over" "2 months", "First month" Dec 2026, "Add". — Sara's line: Basic 6,000.00 · Allowances 2,100.00 · Unpaid
    leave −400.00 (6,000 ÷ 30 × 2) · Bonus 300.00 · Deduction −100.00 · Gross pay 7,900.00 · Advance repayment −500.00
    · Net pay 7,400.00. Press the 7,400.00. — Each part is listed, the advance as "Loan repayment", part 1 of 2.
207. HR, same month: "Finalize". — Refused: "Dec 2026 cannot be finalized yet. These advances are not paid out: Sara
    Example, 1,000.00". Close it. The accountant: Accounts → Receivables & payables, Raiz Learning Centre, under "Salary
    advances" press "Pay", then "Pay" again (today; once Accounts has started there, "Paid from"
    is asked: Practice Bank; if today is closed already in step 110, do it the next day). — Sara leaves the list. HR: "Finalize" again. — "Look at these first" says Sara has no ministry
    number and is left out of the bank file: pay AED 7,400.00 by hand. "Finalize Dec 2026". — The month says
    "Finalized" with today's date; the "Add …" buttons are gone. Beside it: "to be paid by the accountant"; HR has no "Paid" button.
    The accountant's bell and "Tasks" say "Salaries to pay: Dec 2026, 7,400.00". If Accounts has started for Raiz Learning Centre, Receivables & payables now owes these
    salaries under "Payables"; if not, nothing appears in Accounts.
208. The accountant: Accounts → Receivables & payables, under "Salaries to pay" on Dec 2026 press "Pay", "Paid on" today; with
    Accounts started, under "By hand, 7,400.00, from" choose Practice Bank instead of "Cash in hand"; "Paid". — It leaves
    the list. HR → Salaries, Dec 2026 says "Paid" and the date, and HR's bell "The salaries of Dec 2026 are paid". Sara gets "Salary slip · Dec 2026" by email with the PDF
    (mail, B5). "Salary slips (PDF)". — Sara's page: PAYSLIP, pay period Dec 2026, worked days 28, Net pay AED
    7,400.00 and the same in words. On the slip "Gross pay" is 8,400.00 (salary and bonus) and "Total deductions"
    1,000.00; on the screen "Gross pay" is 7,900.00 (after the leave and the deduction). The net pay is the same.
209. HR → Leave, From "Dec 2026": on the 14 December leave press "Change", choose "Paid, medical", tick the
    certificate, "Save". HR → Salaries, Dec 2026. — Nothing has moved: a finalized month never changes. Choose "Jan
    2027". — Sara's line has Arrears 400.00 ("Leave of 14 Dec 2026", paid after all), Advance repayment −500.00 and
    Net pay 8,000.00. Do not finalize January.
210. HR → Appraisals → "Start appraisal": Sara, keep the months offered, "Start". "Fill in": give the five points 4,
    5, 4, 4, 4, write "What went well" and "What to improve", "Save"; then "Open" it and "Finish", "Finish". — The
    average is 4.2; the state says "Finished"; "Open PDF" shows it; it can no longer be changed. HR → Warnings → "Add
    warning": Sara, today, reason "Test warning", "Add warning". — It is listed (under the year 2026–2027) and on her
    profile.
211. Sara, on her own login: open the bell, then "My page". — The bell has her salary slip of Dec 2026, her appraisal
    and the warning. "My salary slips" has Dec 2026, Net pay 7,400.00, "Download" opens it; her appraisal and warning
    are listed. Nothing on the page can be changed.
212. HR, a person who leaves: add "Omar Example" as in step 202 (same bank and right IBAN), no email, no visa: joined
    1 December 2026, basic 3000, Housing 900, Transport 0. On his profile "Remove staff member": "Last working day" 20
    December 2026, "Reason" "Resigned", "Remove staff member". — "Inactive"; "Needs action" says his last salary is
    due by 3 Jan 2027. "Last salary" → "Add deduction": 100, "Uniform not returned", "Add". — 20 days of 30: 2,600.00;
    the deduction −100.00; Net pay 2,500.00. "Finalize last salary", "Finalize last salary". — "Finalized", "to be paid by the accountant". The
    accountant: Receivables & payables, "Last salary of Omar Example", "Pay", with Accounts started "By hand, 2,500.00, from"
    Practice Bank again, "Paid"; the window said "No email, HR prints the slip: Omar Example". HR, on his "Last salary":
    "Paid"; the slip opens there.
213. Who may not. Officer and coordinator: add `/hr/salaries`, then `/hr/staff`, after the address. — "Page not
    found". The accountant: Accounts → Salaries (under "From HR"), Raiz Learning Centre. — Finalized months only, with
    "Export"; no draft, no "Add …", no slips, and "Paid" only on a month not paid yet; `/hr/staff` is not found. The institution admin of Raiz
    Learning Centre opens HR → Staff and Sara. — Reads everything; no "Add staff"; the only lock switch is "Login and
    roles".

## T. Teachers and My class (coordinator, a class teacher)
Who: the super admin (step 301), the academic coordinator, a made-up class teacher, an officer. All at Raiz Learning
Centre.
*Before this section:* the first student is in Grade 7 division A (section E). The invitations need SMTP (go-live B2).
Use two mail addresses of your own for the two made-up teachers.

The school year starts on 1 April 2027. Before that day a teacher has no "My class". So the class list, a child's page,
the timetable, a remark about a child, an absence, report cards and answering parents' leave requests cannot be tried
now, by the teacher or by the coordinator. Try them with real pupils in the first school week.

301. Super admin, HR → Staff → "Add staff": add two made-up
    teachers, each with one of your addresses under "Email", a joining date today or earlier and a made-up salary and
    bank, "Add staff member". (If "Job title" or "Department" has nothing to choose, add the school's real ones in HR →
    HR setup first: they stay after the wipe.) — Both are on the staff list.
302. **Needs SMTP.** Coordinator, Academics → Teachers → "Add teacher", choose the first under "Staff member". — "They
    have no login yet, so Raiz sends an invitation." Type another address under "Email", "Add teacher". — Refused: "That
    is not the email on their staff record. Ask HR." Type the right one. — Listed with Status "Active"; the invitation
    arrives. Add the second the same way.
303. Coordinator, Academics → Divisions, Raiz Learning Centre, Grade 7, open A: unlock its record, "Class teacher" = the
    first teacher, Save. — The record names them; on the Teachers list "Class teacher of" reads "Grade 7 A"; their
    profile says "Grade 7 A, since 1 Apr 2027". Then "New division in Grade 7": name Z, any capacity, the same teacher,
    "Create division". — Refused: "… is already the class teacher of A." No division Z is made.
304. Coordinator, the first teacher's profile: "Add remark", "Appreciation", a line of text, Save. — The window says "…
    gets a bell and sees it on their page."; the line is listed with your name and the date.
305. Coordinator, Teachers' leave → "Add leave": the first teacher, "Full days", From 5 April 2027, To 16 April 2027,
    tick "Long leave". — "Acting class teacher of Grade 7 A" is asked and must be filled. Choose the second teacher,
    "Save leave". — Listed as "Long leave", 10 days (fewer if HR setup has a holiday in them), HR "To verify". (No
    screen names the acting teacher before April.) Add the same leave again. — Refused: "They have leave already from 5
    Apr 2027 to 16 Apr 2027."
306. Coordinator, Circulars → "New circular": "Teachers", a Title and a Text, "Post". — Under "For teachers": For "All
    teachers", "Posted". Make another: "Parents", "Grades", tick Grade 7, "Post". — Under "For parents": For "Grade 7".
    Open its title, "Withdraw", and confirm. — "Withdrawn". No email goes out for a circular.
307. **Needs SMTP.** The first teacher opens the invitation, sets a password and signs in. — "My page" opens. "Remarks
    about me" shows the appreciation without the writer's name; "My leave, Apr 2026 to Mar 2027" is empty (the long leave falls in the next school year);
    "Circulars" lists the teachers' circular marked "New", and opening it removes "New". There is no "My class" yet, no
    student and no fee anywhere. Add `/teachers`, `/students`, then `/fee-collection` after the address. — "Page not
    found" each time.
308. Officer: there is no Teachers line in the menu. Add `/teachers`, then `/teachers/circulars`, after the address. —
    "Page not found" both times. Coordinator, Leave requests. — "No leave request is waiting."

Caution: the wipe removes the made-up staff records, their leave, remarks and circulars, and leaves their classes with
no class teacher. Every staff record entered in HR goes too, so choose real class teachers again after it. The two
logins stay: the super admin unticks their roles in Masters → Staff access after the test.

## U. Transportation (transport manager)
Who: the super admin (step 401), a transport coordinator (the app's name for the transport manager), an officer. All at
Raiz Learning Centre.
*Before this section:* the first student (transport Baniyas) is approved and in fee collection; the `OLD-0042` student
is enrolled, has no transport and has paid something (sections B to M). If step 39 ended that student, use another
enrolled Grade 7 student without transport.

401. **Needs SMTP.** Super admin: make a login with "Transport Coordinator" ticked on Raiz Learning Centre's line only
    (Masters → Staff access → "Invite staff"; once HR has started, add the person in HR and tick it on their profile
    under "Login and roles"). Sign in with it. — The Transportation "Dashboard" opens, with "Students with transport",
    "Not assigned" and "Requests to answer"; the menu has Dashboard, Students, Buses, Routes, Requests and Live map.
402. Students: open the first student. — Area Baniyas, "Not assigned". Look at "Months, 2027 to 2028". If any month is
    crossed out: unlock, click each one back on, type a Reason, Save. — Before saving it shows "Transport fees: +AED …",
    330 for each month put back; after saving all ten months are on (April to June, September to March).
403. Buses → "Add bus": "Used by" Raiz Learning Centre, Number T1, Plate UAT 1001, Seats 1 (on purpose), a made-up
    Driver and Supervisor with mobiles, "Save bus". Open T1: unlock "Driver" and attach a made-up picture as "Licence",
    Save; unlock "Bus" and attach one as "Mulkiyah", Save; unlock "Trip times", morning 06:15 to 07:30, afternoon 14:00
    to 15:15, Save. — Each file is named and opens; "Tracking phone" says "No phone". No paper has an expiry date: none
    was agreed. Never upload a real person's papers.
404. Routes → "Add route": Name "UAT first", Bus T1, under "Areas" one area that is not Baniyas, Trip "First", "Save
    route". Then Students → the first student's "Place". — "No route covers Baniyas yet. Add the area to a route in
    Routes." Routes → UAT first: unlock, tick Baniyas as well, Save. — The route lists both areas.
405. Students → "Place": Route "UAT first, T1, 0 of 1 seats", "Place". — The row shows "UAT first, T1". On the
    Dashboard, "Seats" shows T1 with 1 Student, 1 Seat, "Full".
405a. Students: choose Bus "T1", then "Export" → "Excel", then "Print". — The file and the printed page hold the one
    student the table shows, with class, area, pick-up point, bus, trip and route; the page names the institution and
    "T1".
406. Students → "Add student": find the `OLD-0042` student, "Find", click the name. Area "Baniyas, AED 330 a month", a
    pick-up and drop point, Route "UAT first, T1, 1 of 1 seats". — "T1 is full. Give a reason to go on." Under "Months"
    click off April to December, leaving January, February and March. — "Transport fees: +AED 990", "January to March, 3
    months at AED 330." (3 × 330; a student who joins in the middle of the year pays only for the months ticked.) Type
    the Reason, "Add to transport". — The student's page shows Jan, Feb and Mar on, "AED 330 a month.", and "Added to
    transport from January 2028" with your name under "Activity".
407. Officer, Fee accounts → the `OLD-0042` student. — Term 3 and the year are 990 higher than before; Terms 1 and 2 are
    unchanged; the Letter tab has no new version (the family has paid before). Press "See transport". — The student's
    transport page, with no buttons and no 🔒.
408. Transport coordinator, Routes → "Add route": "UAT second", Bus T1, area Baniyas, Trip "Second". Then on the
    `OLD-0042` student's transport page unlock "Transport", Route "UAT second, T1, second trip, 0 of 1 seats", Save. —
    Under the fields it says "None of these changes the fees."; after saving the route has changed and "Activity" says
    "Moved from the UAT first route to the UAT second route".
409. Try to remove what has a student on it. Routes → UAT first, "Remove route", "Remove". — Refused: "This route has
    students. Move them to another route first." Open bus T1, "Remove bus", "Remove". — Refused: "This bus has students.
    Move them to another bus first." Routes → UAT first: unlock, untick Baniyas, Save. — Refused: "A student from
    Baniyas rides on this route. Move them to another route first."
410. Bus T1 → "Print list". — A page for each trip, headed by the institution, with "T1, UAT 1001", the route and the
    trip, driver and supervisor with their mobiles and the print date. The first trip has "1 student": order 1, name,
    class, pick-up point, parent and mobile. The second has "0 students": the `OLD-0042` student rides from January, and
    before April the list shows the year's first day. (On the bus's page each student also has Call and WhatsApp.)
411. Live map. — T1 is listed with no "Last position" and Phone "No phone"; no bus is drawn. (A bus appears once an
    Android phone in it is registered; the school provides the phones.) Requests. — "No request is waiting." A parent's
    request is made and answered in section V, step 508.
412. Officer, then coordinator: there is no Transportation tile. Add `/transport`, then `/transport/buses`, after the
    address. — "Page not found" both times.
412a. On a phone that does not have Raiz yet, or after removing it: add the staff app, then the parents' app, to the home
    screen. — Both icons are the word "Raiz" in white on deep purple. A phone that had the app keeps the old icon until
    it is installed again.

Caution: the wipe removes the bus, its crew and routes and the students' places; "Transport zones" in the fee structure
stay as they are. The transport coordinator's login stays: keep it only if it is the real one.

## V. Families and the parent's pages (officer, a parent on a phone)

The officer, a "parent" on a phone, and for steps 508 and 510 the coordinator. The parent's pages are at the site
address followed by `/family`.
*Before this section:* the mail settings (B5) are set; without them no invitation can be sent: write "blocked, B5"
against the whole section. The first student is enrolled in a division (section E) and has payments (section L). The
tester has a mailbox they can open themselves (never a parent's).

501. Officer, the first student's family (Admission → Families): open the "All families" tab, then "Open" in the row of
    the first student. — The record shows the "Login" box (Login, First contact, Last signed in), "Send a new
    invitation", "Add a child", the "Children" list with each child's class and institution, and "Emails sent".
502. Officer, the same record: if "Login" is not an address the tester can open, unlock "Login", type that address in
    "Login email" and Save. If it already is, press "Send a new invitation". — "Your Raiz login" arrives, or the
    admission mail has already brought the link. "Emails sent" lists "Invitation to sign in" as "Sent". An address
    another family holds is refused: "Another family already has this email."
503. Parent, on the phone: open the link in the newest invitation. — "Choose your password" with the email under it.
    Type a password of at least 12 characters in "Password" and "Password again", "Save and open Raiz". — Home opens,
    greeting the father by first name, with the menu Home, Fees, Leave, Transport and Circulars, and the student's
    card with the class, the class teacher and the institution. Nothing sideways to scroll.
504. Officer, the same record: "Add a child", type the KG 1 student's name, choose them, "Add to this family". —
    Refused: "That child is another institution’s. Its office can add the child." Now do the same with the `OLD-0042`
    student. — Both are listed under "Children" (if both forms gave one email they were already). Parent, reload
    Home. — A card for each child. A family left with no child loses its login.
505. Parent: "Open … page" on the first student's card. — Name, admission number and class; "Fees and receipts";
    "School" (Class teacher, Days away this year 0, Bus "T1, UAT first route" from step 405, or "Not
    assigned" if section U was not walked); Remarks, Report cards,
    Health and Contacts as on the student's record. Under "Documents", "Download" the Admission letter, the ID card
    and the OT card. — Each opens and is the same as the office's copy. No fee line, note or identity number of the
    office's is on the page.
506. Parent: Fees. Beside it the officer opens the same student's fee account (Fee collection → Fee accounts). —
    "Pending now", "Paid" and "Year" in the table "Fees at Raiz Learning Centre" equal the office's figures (before
    1 April 2027 nothing is pending). The child's name shows each term and the fee lines. "Payments" lists every
    payment and refund; a receipt number downloads the receipt, marked COPY if the office printed it first. There is
    no "Pay … now" button: with no Nomod key nothing is paid online, and even with a key there is nothing to pay before
    1 April 2027. The office's fee account has no "Payment link". Write "cannot be tried yet" for paying online.
507. Parent: Leave → "Ask for leave". Keep "Full days", choose today in "From" and "To", type a Reason, "Send". —
    Refused: "Choose dates inside the school year." Change both to 6 and 7 April 2027, "Send". — The request shows "2
    school days" and "Waiting". The class teacher's answer cannot be tried before 1 April 2027: a class's leave
    requests appear to staff only once its school year has begun. Press "Take back". — "Taken back".
508. Parent: Transport → "Ask for a change", keep the student, choose "Skip months", tick June. — A sentence says AED
    330 comes off the fees if the school accepts. "Send". — "Waiting" under "What you asked for". Transport
    coordinator or super admin (Transportation → Requests): "Decline", write "Reason for the parent", "Decline". —
    Parent, on the page left open: go to another app or tab and come back. — The request reads "Declined" with the
    reason, without a reload, and the same reason arrives by email. The fees are unchanged.
    Do not press "Accept": it changes the fees.
509. Parent: the child's page → "Ask for a change", choose "Health", write "Allergic to peanuts." and "Send". — It is
    listed as "Waiting". Officer (Admission → Families, "Requests" tab): "Answer" in that row, type the allergy under
    "Allergies", "Save and answer". — Parent: the request reads "Done", Health shows the allergy, and the bell beside
    the family's name says "Your change of health details of … was made".
510. Coordinator (Academics → Circulars): "New circular", a Title and a Text marked as a test, "Parents", for "The
    whole institution", "Post". — Parent: Home shows it under "Latest circulars" with "New"; open it from Circulars or
    from the bell. "New" goes. No email is sent for a circular.
511. Parent, **what a family may not see** (a private window on a computer is easiest): the officer opens the KG 1
    student under Students and reads out the code after `open=` in the address bar. As the parent, open
    `/family/children/` followed by that code. — "Page not found", with "Go to Home". Open `/submissions`, then
    `/portals`. — The staff sign-in page. "Sign out", then type a staff member's email and password at
    `/family/sign-in`. — "Email or password is incorrect."
512. Parent: "Forgot password", type the family's login email, "Send a link". — "If that email belongs to a family
    login, a link to choose a new password is on its way." The same sentence shows for an email nobody has. The mail
    arrives; choose a new password with its link. — The old password is refused and the new one opens Home.

## W. Re-registration and year end (officer, coordinator, super admin)

The super admin, the officer, the coordinator, an institution admin, an accountant and the parent of section V.
*Before this section:* section V, steps 501 to 504 (the parent's login, with both children). The site has the school
years 2026–2027 (empty) and 2027–2028. Steps 601 and 602 need nothing more.

**Read before step 603.** A school year that has been added cannot be removed, and the wipe leaves it. Add 2028–2029
only if the school agrees to have it on the live site now, with the real first and last day (the school needs it for
re-registration in January 2028). If not, stop after step 602 and write "not tried" for steps 603 to 609. Opening
re-registration also puts 2028–2029 on the public admission form, and emails every family that has a child in the
year: do it only while the site holds test forms alone, and do step 609 the same day.

601. Officer: enter one more invented Grade 7 pupil by hand and approve the form, as in step 41 (that step's own pupil is
    Completed since step 39). Then Admission → Students, "All statuses", this pupil: "Change status", New status
    "Withdrawn", Effective date 1 April 2027, a Reason, "Update status". — The student is Withdrawn, the box says what is still owed, and "Print
    leaving certificate" appears. Print it. — The certificate names the child, "Joined", "Left on" and "Reason", with a
    number of Raiz Learning Centre. The family is emailed it only once nothing is owed.
602. Officer (Admission → Re-registration) and coordinator (Academics → Re-registration). — Both pages say "There is no
    school year after 2027–2028 yet. The super admin adds it in Masters." Signed in as the accountant, add
    `/re-registration` after the site address. — "Page not found".
603. Super admin (Settings → Masters, "Academic years · Raiz Learning Centre"): unlock, "Add year", 2028-2029, first day
    1 April 2028, last day 31 March 2029, leave "Open" unticked, Save. — The year is listed, its "Parent
    form" reading "Closed". In its row press "Open re-registration", First day today, Last day a week on, then "Open
    re-registration". — Refused: "It cannot be opened yet." with each grade that has no fees. Now Settings → Fee
    structure, Raiz Learning Centre, AY 2028–2029: unlock "Fees by grade", type both Tuition boxes for Grade 1 to Grade
    9 (for Grade 8: new 7,000, re-registration 6,500), Save; unlock "Transport zones", Baniyas "Per month" 330, Save.
    Type no other fee: a fee type cannot be removed. Open re-registration again. — The window says how many answers are
    asked for; the year's row shows the two days.
604. Coordinator (Academics → Re-registration): every child of the year is listed with "Next year" and "Not answered".
    In the `OLD-0042` row press "Stays", then "Stays in Grade 7". — "Grade 7 again", with the coordinator's name.
    Press "Moves up". — "Next year" reads Grade 8.
605. Parent: Home. — "Next school year: please answer by …" with each child, "Re-register" and "Not coming back".
    "Re-register" for the first student. — The record is filled in; "Fees, 2028–2029" shows Tuition 6,500 (the
    re-registration figure, less 10% if the sibling discount applies) and the bus at 330 a month, "No registration fee.
    Nothing is paid now." Change nothing, press "Re-register …". — "Sent, waiting for the school".
606. Officer (Admission → Re-registration): "Not answered" lists the `OLD-0042` student; "Re-registered" lists the
    first. "Remind all …". — "The parents of … will be reminded by email." In the `OLD-0042` row,
    "Answer for the parent",
    "Not coming back", fill "Who said so, and how" and "Reason", "Continue". — The student is on the "Not coming back"
    tab. They stay at school: nothing else changes until the year ends.
607. Officer (Admission → Submissions, Year 2028–2029, "Re-registration" tab): the first student's row shows Next year
    Grade 8 and the year's fees. Tick it and "Approve". If the box cannot be ticked, its Sibling column or Flags say
    why. A sibling still to verify: open the form, give the verdict ("Verified: apply 10%" only if a brother or sister
    really has a place next year), then approve on the Fees tab. — A letter for 2028–2029 with the same admission number and no registration fee.
    Parent: Home says "Re-registered: Grade 8", with "Open the letter". Fee accounts for 2028–2029 has the new account;
    the 2027–2028 account is unchanged.
608. Coordinator (Academics → Divisions, School year 2028–2029, Raiz Learning Centre, Grade 8): create the school's real
    division ("New division in Grade 8", "Create division"), then "Move a whole class": the student's Grade 7 class
    "From, this year", the new one "To, next year". — The window counts the class's children and offers "Move 1 child"
    (the one who is not coming back is left). Press "Cancel". Institution admin of Raiz Learning Centre: add
    `/students/year-end` after the site address. — "Year end": what is "Still open" and, under "What happens on the
    night of 31 March", how many have a place, are not coming back, finish or have not answered. Nothing on the page
    moves a child before that night. The night itself, "Waiting for your decision" and old years moving aside cannot be
    tried before a school year ends; the automatic tests cover them.
609. Put it back, same day. Super admin, 2028–2029: in Masters "Change dates", Last day today, "Save the dates"; unlock
    the Academic years box, untick "Open" for 2028–2029, Save; in Fee structure unlock and empty every Tuition box and
    Baniyas's "Per month", Save. Coordinator: open the new division and "Remove division" (a division stays after the
    wipe). — The public admission form offers 2027–2028 only. After the wipe all that is left of this section is the
    empty year 2028–2029.

## Q. Finish
88. Wipe the UAT data (go-live B11; the script of B9), then confirm the Admission dashboard shows nothing and the
    script's "Left:" line shows 0 everywhere. The logins made for the test stay: they are deleted as go-live B10 says. Put any
    receipt or credit note setting you changed on screen 10 back to B8's values (settings stay after the wipe; numbering
    restarts at each institution's first number). Then sign the go-live checklist (`docs/runbooks/go-live.md`, B14) if
    every step passed.

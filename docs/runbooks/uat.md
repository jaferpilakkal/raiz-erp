# Runbook: user acceptance test (UAT)

The client's walk through the Admission Portal on production, before any real family's data enters it
(`docs/runbooks/go-live.md`, B11). **Fictional data only**: invented names, `example.com` emails, `+971 50 000 0000`
style numbers, no real Emirates ID. Each step says what to do and what must be seen; tick it or write what differed.
At the end the data is wiped. 49 steps, about three hours with an officer and a coordinator.

**Who:** the client's super admin, one admission officer per institution, one academic coordinator, a "parent" on a
phone. **Where:** the production address, the parent without a login.

**Two cautions.**
- The wipe removes the forms and everything they made (students, letters, cards, photos), nothing else. Masters,
  divisions, class teachers and staff accounts stay. So in sections A and E make only the changes the school wants
  anyway, or undo them before moving on, as each step says.
- Steps 41 and 42 send email: they need SMTP (go-live B2, Google Workspace). Until it works, write "blocked, no
  SMTP" against them, not "failed".

**The lock switch.** Every saved section is a read-only record with a small 🔒 beside its title. Clicking it asks
"Unlock this section? Changes are recorded with your name."; OK opens the fields, with Save and Cancel under them.

## A. Masters (super admin)
1. Screen 10 (sidebar Masters): both institutions with licence, address, logo, letterhead (Institutions tab); AY
   2027–2028 current (Academic years); grades PRE-KG … KG-2 (Raiz Buds) and GRADE-1 … GRADE-9 (Raiz Junior Scholar)
   (Grades). — Matches the school.
2. Institutions, each one: "Admission numbers" shows the format and first number agreed at go-live B8, and "Next
   free: …" in that format. — Matches the school's numbering.
3. Lock switch, on one institution: click the 🔒 and answer Cancel to the question. — It stays locked. Click it again,
   OK. — The fields open. Press Cancel under them. — Locked again, nothing changed. Unlock once more, change nothing,
   open the Programs tab and come back. — Locked.
4. Screen 11 (sidebar Fees): each grade's registration, books, uniform and tuition (new and re-registration), and the
   transport zones, against the FEE QUOTATIONS sheet. — Every figure matches.
5. Fees → "Transport zones · Raiz Learning Centre": unlock, change Baniyas's "Per month" from 330 to 331, Save. — "Per
   year (×10)" shows 3,310. Set it back to 330 and Save. — 3,300 again. (Add an area with "+ Area" only if the school
   really serves it: a new area's name stays on the parent form's list for good, even after its rate is cleared.)
6. Fees → "Fee types · …": unlock. — "+ New fee type" offers Name, Charged (One-time · Monthly (× 10)) and Applies to
   (All students in the grade · Selected students only). Add one only if the school charges it: a fee type cannot be
   removed afterwards. Otherwise press Cancel.
7. Fees, top right: "Copy from another centre" with the other institution chosen. — Refused: "This centre already has
   fees for this year." Nothing changes (it copies only into a centre with no fees for that year).
8. Masters → Staff members: unlock one centre's list, type a real class teacher's name in "+ Staff member", Save. —
   The name is listed. Unlock, untick its Active box, Save. — Listed as "· inactive". Tick it again and Save. (Names
   are never deleted, only switched off: enter the school's real class teachers, for step 30.)

## B. The parent's form (phone, no login)
9. Open `/apply`, fill a Raiz Junior Scholar GRADE-7 form for a fictional child, with a photo, transport Baniyas,
   sibling claimed; type the mobile without its code (the picker beside it shows UAE +971). Submit. — A reference is
   shown.
10. Submit a second form for a Raiz Buds KG-1 child, no photo, no transport. — A reference is shown.
11. A third form: Raiz Junior Scholar GRADE-7, "Re-registration (already studying at Raiz)", "Existing admission
    number" `OLD-0042` (invented), no photo, no sibling, no transport. — A reference is shown.
12. A fourth form: Raiz Junior Scholar GRADE-3, New admission, with a photo, no sibling, no transport. — A reference
    is shown.

## C. Review and verify (officer)
13. Screen 2 (Dashboard) shows the new forms; screen 4 (Submissions) lists them with flags: "Sibling to verify" on
    the first, "Photo missing" on the second.
14. Submissions → Export (top right). — `submissions.csv` downloads and opens in Excel: one row per form of the tab
    and filters shown.
15. Open the first: screen 5 shows every section as a locked record. Turn one 🔒 on, correct a spelling, Save. — The
    section relocks; the Activity log names the officer.
16. Confirm grade, type, admission number (the next free one) and admission date; "Continue to fees →".
17. Open the second form and type the first form's admission number; "Continue to fees →". — Refused: "… is already
    on another open form. Next free now: …". Nothing is saved. Confirm it with the next free number instead.
18. Sibling search: find a fictional sibling entered earlier; or, for one not in the system, choose "Verified: apply
    10%" without picking anyone. — The verdict is kept ("Verified: checked by hand, not in the system" for the second);
    Verified adds the 10% sibling line on the Fees tab. Age is not checked.
19. Request info on the second form, then "Info received". — Needs info, then back in the queue.
20. Open the third form. — Admission type Re-registration, Admission number prefilled `OLD-0042`. Confirm it;
    "Continue to fees →". — Registration 0 with no discount line; Tuition 6,300 (GRADE-7 re-registration, not the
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
28. Tick the fourth form; under the table, "With selected: Approve". — Approved with its letter.

## E. Divisions and cards (coordinator)
29. Screen 8 (Divisions): pick Raiz Learning Centre, then GRADE-7 (each pick reloads; the grades are that
    institution's). — The two approved GRADE-7 students wait under "Approved, no division yet".
30. "+ New division in GRADE-7": the school's real division named without the grade (e.g. A), its capacity and class
    teacher (step 8). Divisions stay after the wipe: create only real ones. — It is listed.
31. "Submissions" (the coordinator's list of students waiting for a division, every grade): in the first student's
    row pick that division, Allocate. — The row leaves the list and the "Allocated" dialog shows the student and
    "GRADE-7 · Division A · 1/…"; Print ID card and Print OT card each print this student's card; Done closes it.
    Status Enrolled; the ID card and the OT card (also on screen 9) print "GRADE-7 · A", the QR reads the admission
    number.
32. Open the division: its record shows Class teacher and "Capacity · allocated". Unlock it, set Capacity to 1, Save.
    Allocate the second student (`OLD-0042`) into it here on screen 8. — Allowed, with a warning: "A now has 2 students for 1
    place." (A full division warns; it never refuses.) Unlock again, set the real capacity back, Save.
33. Rename it: unlock the division's record, change Division to a test name (e.g. Z), Save. — The divisions
    list and the record's title say Z; on screen 9 ("Print cards") both cards print "GRADE-7 · Z", a new version
    (the earlier ones are kept). Unlock again, set the real name back, Save: divisions stay after the wipe.
34. Print the class list and a card sheet ("Print class list", "Print cards"; A4, 8 cards). — Prints cleanly.

## F. Students and status (officer, coordinator)
35. Screen 12 (Students): filter by year, grade and status; search by name and by admission number; Export. — The CSV
    opens; the re-registration shows type "Re-reg" and number `OLD-0042`.
36. Open an enrolled student, change the father's name behind the switch. — The letter and the OT
    card get a new version.
37. Add a photo for the `OLD-0042` student, who has none. — "Photo pending" disappears; the ID card shows
    the photo.
38. As the coordinator, with the school's second real GRADE-7 division created as in step 30 (skip this step if
    there is only one): open a GRADE-7 student from the division's roll, unlock Division, choose the other
    division, Save. — The record says "GRADE-7 · B"; the student is on B's roll and no longer on A's; screen 9's
    cards print B (a new version). Signed in as an officer, the same student shows no Division section.
39. Change status, officer:
    - The GRADE-3 student (Approved, no division): New status Withdrawn, no reason, "Update status". — Refused:
      "Write the reason for the withdrawal". With a reason and an effective date. — Enrolment and student say
      Withdrawn; no new letter.
    - An Enrolled student: New status Completed, "Update status". — Enrolment Completed; the student stays Active.
40. Grade correction after approval, officer: open an Enrolled GRADE-7 student's form (screen 4, its name), unlock
    "Officer confirms", choose GRADE-8, Save. — Not saved yet: "Check the new fees below…" and a table of the lines
    that move (the uniform, 350 on GRADE-7's sheet, 400 on GRADE-8's; a figure set by hand is marked) and the totals
    On admission, Terms 1–3 and Year, now and new; it says the division is given up. The admission number is shown,
    not offered. Tick "I have checked the new fees", Save. — "Saved. The student is back in Approved, no division
    yet"; the Fees tab shows GRADE-8's figures, the Letter tab a new version printing GRADE-8 (the old one kept). As
    the coordinator: screen 8, GRADE-8. — The student waits under "Approved, no division yet". If the school has a
    GRADE-8 division, allocate them to it. — The ID and OT cards print GRADE-8 (new versions; the GRADE-7 ones kept).
    Then, as the officer, correct the grade back to GRADE-7 the same way and allocate them to their division again.

## G. Carry-over (officer)
41. A pupil already issued a letter before the system: screen 4 → "+ Manual entry" with the details; on screen 5
    confirm with the **issued** admission number and the **original** admission date; set the fees; approve. —
    Letter v1 prints that number and date. (Each carried-over pupil is entered once, for AY 2027–2028.)

## H. Access (super admin, officer, coordinator)
42. **Needs SMTP.** Masters → Staff access → Invite staff: Email, Full name, Role, Send invite, for a fictional
    officer of one institution. — The email arrives; they set a password and sign in; they see only their
    institution's forms.
43. **Needs SMTP.** On the sign-in page, "Forgot password?" with that staff member's email. — A reset email arrives;
    its link sets a new password; the old one no longer works.
44. An officer of one institution cannot open the other's forms (search a known name). — Nothing is found.
45. Staff access: click the officer's name, unlock, tick the other institution under "Institutions (a super admin
    works in all)", Save. — After a reload the officer sees both institutions' forms. Untick it, Save. — After a
    reload the officer sees only their own again.
46. Signed in as an officer: the sidebar shows Dashboard, Submissions, Students, no Masters or Fees. Add `/masters`
    after the address. — "This page could not be found."
47. Signed in as the coordinator: the sidebar shows Dashboard, Divisions, Students. Add `/submissions`, then
    `/masters`, after the address. — "This page could not be found." both times; there is no Approve button anywhere.

## I. Reject and retention
48. Reject a form with a reason. — Status Rejected; it leaves "This intake". (Rejected forms are purged with their
    photo 12 months after rejection by the daily job; not visible in a UAT.)

## J. Finish
49. Wipe the UAT data (go-live B11; the script of B9) and confirm screen 2 shows nothing; then sign the go-live
    checklist (`docs/runbooks/go-live.md`, B12) if every step passed.

# Runbook: user acceptance test (UAT)

The client's walk through the Admission Portal on production, before any real family's data enters it
(`docs/runbooks/go-live.md`, B11). **Fictional data only**: invented names, `example.com` emails, `+971 50 000 0000`
style numbers, no real Emirates ID. Each step says what to do and what must be seen; tick it or write what differed.
At the end the data is wiped. 26 steps, about two hours with an officer and a coordinator.

**Who:** the client's super admin, one admission officer per institution, one academic coordinator, a "parent" on a
phone. **Where:** the production address, the parent without a login.

## A. Masters (super admin)
1. Screen 10: both institutions with licence, address, logo, letterhead; AY 2027–2028 current; grades PRE-KG … KG-2
   (Raiz Buds) and GRADE-1 … GRADE-9 (Raiz Junior Scholar). — Matches the school.
2. Screen 11: each grade's registration, books, uniform and tuition, and the transport zones, against the FEE
   QUOTATIONS sheet. — Every figure matches.

## B. The parent's form (phone, no login)
3. Open `/apply`, fill a Raiz Junior Scholar GRADE-7 form for a fictional child, with a photo, transport Baniyas,
   sibling claimed. Submit. — A reference is shown.
4. Submit a second form for a Raiz Buds KG-1 child, no photo, no transport. — A reference is shown.

## C. Review and verify (officer)
5. Screen 2 shows the new forms; screen 4 lists them with flags (photo pending on the second).
6. Open the first: screen 5 shows every section as a locked record. Turn one 🔒 on, correct a spelling, save. — The
   section relocks; the Activity log names the officer.
7. Confirm grade, type, admission number (the next free one) and admission date.
8. Sibling search: find a fictional sibling entered earlier (or record "not found"). — The verdict is kept; Verified
   adds the 10% sibling line on the Fees tab.
9. Request info on the second form, then mark the info received. — Needs info, then back in the queue.

## D. Fees, discount, approve, letter (officer)
10. Fees tab: the lines equal screen 11's figures; transport 330 × 10. Add a discount (name, percent or flat). — The
    yearly table adds up; terms 1 and 2 round halves up and term 3 takes the remainder.
11. Approve. — The admission letter appears on the Letter tab as version 1; its fee lines equal the Fees tab.
12. Change one fee behind the switch after approval. — The letter gets version 2; version 1 is kept.
13. Bulk approve on screen 4 for a third, simple form. — Approved with its letter.

## E. Divisions and cards (coordinator)
14. Screen 8: create a division with a class teacher; allocate the approved students. — Status Enrolled; each gets an
    ID card and an OT card (screen 9), the QR reads the admission number.
15. Print the class list and a card sheet (A4, 8 cards). — Prints cleanly.

## F. Students and status (officer, coordinator)
16. Screen 12: filter by year, grade and status; search by name and by admission number; Export. — The CSV opens.
17. Open a student, change the father's name behind the switch. — The letter and the OT card get a new version.
18. Add a photo for the student without one. — "Photo pending" disappears; the ID card shows the photo.
19. Withdraw one student (reason required, effective date). — Enrolment and student say Withdrawn; no new letter.

## G. Carry-over (officer)
20. A pupil already issued a letter before the system: screen 4 → Manual entry with the details; on screen 5 confirm
    with the **issued** admission number and the **original** admission date; set the fees; approve. — Letter v1
    prints that number and date. (Each carried-over pupil is entered once, for AY 2027–2028.)

## H. Access (super admin)
21. Invite a fictional staff member for one institution only. — The email arrives; they set a password and sign in;
    they see only their institution's forms.
22. On the sign-in page, "Forgot password?" with that staff member's email. — A reset email arrives; its link sets
    a new password; the old one no longer works.
23. An officer of one institution cannot open the other's forms (search a known name). — Nothing is found.

## I. Reject and retention
24. Reject a form with a reason. — Status Rejected; it leaves "This intake". (Rejected forms are purged with their
    photo 12 months after rejection by the daily job; not visible in a UAT.)

## J. Finish
25. Wipe the UAT data (go-live B11; the method agreed at B9) and confirm screen 2 shows nothing.
26. Sign the go-live checklist (`docs/runbooks/go-live.md`, B12) if every step passed.

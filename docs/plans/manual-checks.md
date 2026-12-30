# Manual checks of 29 and 30 Dec 2026: what was found, and what is left to test

The live site was tested by hand with made-up records. This file holds the verdict on each of the 15 reports and the
plan for the tests that have no result yet. The test codes (AO-, E-, …) are those of the tester's own plan, which is
not in this repository; what a code covers is taken from the tester's notes.

## The 15 reports

| # | Report | Verdict | What was done |
|---|---|---|---|
| 1 | Carry works while a refund waits | Real, but no money could go out twice: approving after the carry was refused already (E-30, `refund.test.ts`). The waiting request was left with nothing to pay | A waiting request blocks Carry, on the server under the enrolment's lock and on the page |
| 2 | A sibling at the other school makes a second family | As agreed: children are one family by **email**, across both schools (`remaining-portals.md`, Parents; `approve.test.ts`). The new form gave another email. Real gap: with one school each, neither office can use "Add a child" | The owner, 30 Dec 2026: the same email joins by itself; another email is flagged "Sibling's email differs", and the officer asks the parent before approving |
| 3 | A year with no tuition can be saved | Real | Refused: "Tick at least one month" |
| 4 | Wrong message for a huge amount; Reference cut silently | Real | "That is too large"; the Reference box says its limit |
| 5 | One-letter search runs | Not a bug: lists search as you type (the owner, 12 Dec 2026). The two-letter hint is the sibling search's | Nothing |
| 6 | Appraisal periods can overlap | Real for a partial overlap. The same months again is how a finished appraisal is put right | A partial overlap is refused; the same months are allowed |
| 7 | Add teacher without email | Not a bug: pressing Add is refused with the expected words (`teachers-list.test.ts`); the tester cancelled before that, and no invitation goes out. The box shows on purpose, so the page tells nothing of the staff record (stage 2, 14) | Nothing |
| 8 | Collect fee forgets the method | Real; the refund window did the same | Both keep it; the old error goes when something is changed |
| 9 | Missing space on fee lines | Only in copied or read-aloud text; on screen there was a gap | Spaces added |
| 10 | Cancel receipt box stays open | Real; every window built the same way could do it | Fixed in the shared form, so for all of them |
| 11 | Fees flag sticks | Real: a removed added fee still counted as a change | Fixed |
| 12 | Withdrawn student's letter shows transport | Real before the first payment: the withdrawal made a new admission letter with the lower fees and the old transport lines | The owner, 30 Dec 2026: a withdrawal makes no new admission letter; it stays as it was |
| 13 | Activity lower-cases fee names | Real | Names are kept as written |
| 14 | "Both institutions" for one; no withdrawn mark | Real, both | Fixed |
| 15 | "There is already a division A" stays | Real | It goes when something is changed |

## What is left to test

### A. After the fixes are live: try them again (the agent, about ten screens)
Reports 1, 3, 4, 6, 8, 10, 11, 13, 14 and 15, on the "Livecheck" and "Example" records. Needs the officer, accountant,
institution admin, HR and coordinator signed in, one after another.

### B. Two windows at once: E-10, E-11, E-12, E-14, E-27, E-28, E-57, E-60, the rest of E-13 and E-43
The rules behind these (a stale page, two saves, two approvals, two payments at once) have automatic tests on every
change: `approve`, `collect`, `carry`, `refund`, `fee-lines`, `fees`, `divisions`, `family-requests` and `numbers`
under `tests/int`. By hand, two are enough, for the wording on screen: one form open twice and saved twice, and one fee
account open twice and paid twice.

### C. Other logins: AO-30, AO-35, E-58, X-05, X-06, X-07, HR-12's coordinator part, CO rows not run
AO-30 needs an officer of Raiz Global; AO-35 a payment to match; E-58 a parent whose only child has left and owes
nothing. Each can be made from test records by the super admin.

### D. A person must do these
- A real mailbox: AO-26, AO-27, PA-10, E-52, E-53, E-54 (the mail arrives, its link opens, its PDF opens).
- A printer: CO-07, AO-36's leaving certificate, the ID and OT cards with a 60-letter name (E-06), a receipt marked COPY.
- A real phone: X-10 (put the app on the home screen, open it again).
- Wrong passwords typed on purpose: E-59.

### E. Wait for something else
- The import sheet: SA-16, SA-17, SA-21 (the owner runs the script).
- A second super admin first: E-46.
- 1 April 2027 or the school's yes to a trial year 2028-2029: SA-19, SA-20, PA-11, PA-12, and parts of AO-37 and CO-17.
- After the wipe: AO-08, since `OLD-0042` is taken by a test student.
- A release: X-08, seen with this one.
- Not to be tried: the circular to a whole institution, while real families can sign in.

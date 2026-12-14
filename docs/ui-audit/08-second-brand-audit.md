# The brand and design audit, second round (13 Dec 2026)

The first round is the report in `docs/design/brand-audit/` (13 Dec 2026); the owner approved all its corrections, and
they were built as `docs/plans/brand-redesign.md` (ADR-044). This round looks at the result with the same two methods:
pictures of every screen on made-up data at 1440 and 375 px (63 screens, commit `6adec80`), judged by a reviewer who had
not built them.

| | Before | After |
|---|---|---|
| Brand (logo, colour, typeface, shapes, photos, voice, institutions; 4 each) | 14 / 28 | 21 / 28 |
| Ease of use (the ten usability heuristics; 4 each) | 25 / 40 | 28 / 40 |

The scores are of the pictures before the fixes below. Highest: the brand's shapes, 4 of 4. Lowest, 2 of 4: telling the
two institutions apart (a colour and a name, by design, not two themes), and one name per thing, which the fixes below
raise.

## Fixed

| Found | Fixed |
|---|---|
| The dropdown arrow of "UAE +971" sat in the corner | `Select` |
| "Collected this year" was less than "Today's collection", with no reason | the overpaid money it leaves out is said under it |
| "Change status" opened with "Completed" chosen, and went back to it after a refusal | "Choose…" when there are two ways on |
| The opened student was not marked in the list | the row is tinted |
| Feb, Mar and Year cut off while fee lines are unlocked | tighter cells; all fit at 1440 px |
| On a phone a wide table ended at the edge with no sign of more | the edge fades |
| The box that ticks all looked live when no row could be ticked | it is closed too |
| "Still to come" beside "Not yet due" | "Not yet due" everywhere |
| "Approved" was 32 in a tab and 47 on the dashboard | the dashboard's is "Approved so far" |
| An arrow on "Student" though the list is by age | "Oldest first" above the list |
| "This payment" amounts stopped short of the figure above | they end at the panel's edge; more room beside the form |
| Checkboxes had two outlines | one, drawn the same in every browser |
| Dialogs ended in three different ways | one rule, in `docs/design-system.md` under `Dialog` |
| The saved payment did not say whose it was | the student's name |
| A change of fees in Activity was one run-on line | drawn as the other lines |
| Refunds without their minus in the payments log | with it |
| A wrapped line ended in a dot | the dot is clipped there |
| "<" for "Before" on a phone | "Before" |
| Filters of ragged widths on a phone | two to a row |
| The parent form's ribbon touched the line above it | 12 px lower |
| Masters listed institutions without their colour | with it |
| Three empty messages at once on Divisions | one per panel |
| Bold text in two weights | one semibold |
| Seen on the live site: admission numbers and grades broken over two lines (Submissions, Divisions), a scroll bar under the divisions | one line each; the list has the wider side |
| Seen on the live site: digits of one width left gaps at a "1" in plain text ("+97 1 50") | only amounts and number columns have them |
| Seen on the live site: a date's text smaller than the boxes beside it on the parent form | the same size |

## Left as it is, and why

- **The dark "Pending now" at AED 0**: it is the one fixed landmark of the money screens; a place that changes colour
  would have to be found again.
- **The tabs' counts while a search is on**: a tab shows the count of the list it opens, and opening it ends the search.
  "All" also holds the withdrawn and the completed, which have no tab (wireframe).
- **"Pending" on the printed statement**: the paper has "Due from" beside it, and its wording is the agreed one.
- **Payment methods as round buttons in the refund box**: the five do not fit side by side in a box 448 px wide.
- **"Submitted" is the status, "Awaiting approval" the officer's queue**: both are the wireframe's.
- **Numbers on the month columns on a phone**: a column is 20 px wide there; the table a screen reader gets has them.

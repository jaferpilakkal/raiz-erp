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

## The last look (14 Dec 2026)

After the fixes above, a fresh reviewer scored new pictures of all 62 screens at both widths without seeing the earlier
scores.

| | Before | Second audit | Last look |
|---|---|---|---|
| Brand | 14 / 28 | 21 / 28 | **23 / 28** |
| Ease of use | 25 / 40 | 28 / 40 | **29 / 40** |
| Build quality | 18 / 20 | | **19 / 20** |

Build quality is the builder's own measure, not the reviewer's: accessibility 4 (axe finds nothing on the live sign-in
page and parent form, nor on the staff screens the browser tests scan), speed 3 (the largest part shows after 0.4 to 1.2 s,
but about 4.5 s on the first visit after a quiet spell, while the server wakes), one set of colours and sizes 4, phone and
desktop 4, no template patterns 4 (Impeccable 4.13.11's scanner: 0 in 141 files).

Nothing that blocks or misleads. The two parts scored 4 of 4: shapes, and photos. Consistency scored 2 of 4, for several
names for one thing; the first four rows below are its answer, made after the score.

| Found | Fixed |
|---|---|
| "Paid back by" in the refund box, "Refund method" elsewhere | "Refund method" (the printed letter keeps its agreed words) |
| "All my institutions" in three lists, "All institutions" in the others; cut off on a phone | "All institutions" |
| No page marked in the menu while a form is open | Submissions is marked |
| The open person not marked on Staff access | the row is tinted, as in the other lists |
| No institution on Collect fee | its name behind its bar |
| The dashboard's waiting list ran to 20 rows and pushed the fees down | six, as in the approved sample, and the link to the rest |
| On a phone the unlocked fee lines hid the fees' names | the name stays in place while the rest scrolls |
| Digits of one width in column headers ("1 0 months") | in the cells only |
| Seen on the live site: two scroll bars under a wide list on a phone, one box inside the other | one |
| Seen on the live site: "Grade" and "4" on two lines in Officer confirms | one line |

Left, with the reason:

- **"Not due" on a term, "Not yet due" on the year's figure**: the term's states are the agreed ones (requirements, P2.2).
- **A record opens under its list**: the link goes on to it (`#student`, `#division`); the pictures open the address without it.
- **No institution on the payments log's rows**: the receipt number starts with it, and the table has no room at 1440 px.
- **"Email is not set up"**: shows only while the server has no mail settings.
- **Tight word spaces in the pictures**: GitHub's browser draws at 100% without sub-pixel spacing.
- **Round buttons, the dark tile, 66 forms against 65 in the figures** (a withdrawn form has no figure): see above.

# UI quality audit · 04 · Summary

`main` at `82eecc4`, 1 Dec 2026. Audit only: no source file was changed. The files:

| File | What |
|---|---|
| `00-inventory.md` | The frontend: stack, tokens, shared components, formatters, every route with its roles |
| `01-helper-text.md` | P1: every explanatory string, its styling, a verdict and a treatment |
| `02-findings.md` | P2–P12: 156 findings with file:line, evidence, fix, severity and source; the tools' results |
| `03-root-causes.md` | Nine missing rules behind the findings, each with a proposed app-wide rule |
| `05-instances.md` | Every site of each countable pattern |
| `06-out-of-scope.md` | What would need a rule, default, behaviour or structure change: for the owner to decide |
| `screenshots/` | 18 of the 56 captures (1440x900) |
| `tools/` | The scripts that produced the counts and the captures, so the same numbers can be taken after a redesign |

## The short version

The product works and the build is technically sound: colours come from tokens, accessibility basics are in place,
Impeccable's technical audit scores it 14 out of 20. It reads as generated for nine reasons that are rules nobody
set, not bugs (`03-root-causes.md`). The largest: the wireframes' designer notes were built as on-screen text (70 of
112 helper strings are word for word from the wireframes); sizes chosen for a parent's phone were applied to staff
desktops (16 px inputs, 61 px table rows); there is no layer that formats a value before it is shown (grades, money,
seats, dates, empty values); and one white rounded card on a lavender page is the only layout tool.

Nothing found requires a change to a business rule, a permission, a route or the data. Five decisions are needed
before a redesign can be planned (`06-out-of-scope.md` A1–A5).

## Counts per pattern

| Pattern | Finding rows | High | Med | Low | The main numbers |
|---|---|---|---|---|---|
| P1 Helper text | 158 strings | | | | 112 always on screen, of which 87 can leave it (12 delete, 21 tooltip, 13 condition, 8 inline error, 20 placeholder or preview, 4 toast, 1 empty state, 8 help panel) and 25 stay; 46 already conditional; 70 of the 112 copied from the wireframes |
| P2 Copy and separators | 18 | 11 | 5 | 2 | 122 middle dots in 29 files doing six jobs; 5 "⚙"; 9 "→"; 16 concepts with more than one name |
| P3 Raw values | 16 | 7 | 7 | 2 | 37 raw grade sites; 71 money lines with no currency; 12 date fields in the PC's own format; 9 ways to show "nothing" on 45 lines; no tabular figures |
| P4 Typography | 8 | 4 | 2 | 2 | 10 font sizes; 93% of rendered text is 13 or 14 px; `font-medium` 117 times; inputs larger than their labels |
| P5 Surfaces, shape, spacing | 8 | 4 | 3 | 1 | 16 card variants; 1,165 pill shapes on the captures; 6 control heights; 52 padding utilities; card against page 1.08:1 |
| P6 Colour and status | 11 | 5 | 5 | 0 | 9 statuses on 6 tones; 5 badge implementations and 8 hand-written pills; purple, red and amber with nine meanings each; one row is a positive (tokens are clean) |
| P7 Tables and lists | 22 | 11 | 8 | 3 | 39 tables, no table component; median row 61 px; 8–10 rows per screen; 448 row buttons on the captures; up to 1,000 rows per page |
| P8 Forms | 23 | 13 | 9 | 1 | 62 required fields with no marker; 40 native selects, 12 native date fields; the browser's `confirm()` on 23 lock switches; 5 confirmation patterns |
| P9 Layout and templates | 12 | 6 | 6 | 0 | 5 page-header layouts; 1 width for every page type; no 404 or error page |
| P10 Navigation and shell | 8 | 3 | 4 | 1 | 2 links called "Students"; 6 names for one screen; 0 icons; current link 1.34:1 |
| P11 Component consistency | 17 | | | | 17 duplicate sets, each with the variant to keep (not rated one by one) |
| P12 Other generated-UI tells | 13 | 6 | 6 | 1 | |
| **Total** | **156** | **70** | **55** | **13** | plus the 158 helper strings |

## What was measured (1440x900, 52 staff screens)

| Measure | Value |
|---|---|
| Share of text at 13–14 px | 93.1% (14 px 69.6%, 13 px 23.5%) |
| Weights | regular 49.9%, medium 42.0%, semibold 7.8% |
| Median table row | 61 px (Submissions, Students, Fee students, Payments log, Allocate, dashboard queue); 53 px where names fit on one line |
| Rows visible in the first screen | Submissions 10, Students 10, Payments log 9, Fee students 8 |
| Control heights | inputs 41 and 46 px; selects 40, 43 and 47 px; buttons 40 px; row buttons 32 px; lock switch 36 px |
| Corner radius in use | pill 1,165 elements; 12 px 1,024; 9.6 px 675; 16.8 px 224 |
| Digits with `tabular-nums` on | ten "1"s 320 px, ten "8"s 630 px: not tabular |
| Collect fee | fields 535 px wide; Save button's top at 678 of 900 px; the date shows as "12/01/2026" for 1 December |
| Student fees | the Payments table is 686 px in a 512 px card and scrolls sideways |
| Page length | Submissions with 53 forms 3,559 px; Students with a record open 4,458 px |
| Sidebar name | cut off from about 20 characters |
| Display scaling on the owner's PC | 125% (so the brief's pixel figures are 1.25 times the CSS values) |

## The ten worst screens

Ranked by how much they hurt daily work and a first impression. The independent design review's own order is in
"Impeccable critique" below; where it differs, the reason is given there.

| # | Screen | Route | Why | Screenshot |
|---|---|---|---|---|
| 1 | Collect fee | `/fee-collection/[id]/collect` | The money form. Wide single-column fields, the balance as grey text, Save last on the page, a pre-selected mode with no mark, a date that reads as the wrong month, title said twice, 5 helper strings | `54-collect-fee.png` |
| 2 | Student fees | `/fee-collection/[id]` | The accountant's main screen. "Collect fee" on a line of its own under the pills, amounts with no currency, totals centred under right-aligned figures, the Payments table scrolling sideways, 20 middle dots | `52-student-fees.png` |
| 3 | Masters › Institutions | `/masters` | 16 helper strings, number templates shown as the value, a 61-word paragraph shown twice, values wrapping in a half-width grid, half the page empty, the unlabelled lock | `40-masters-institutions.png` |
| 4 | Submissions | `/submissions` | The officer's main list: 10 rows per screen, a button on every row, "Photo missing" on almost every row, unlabelled filters, the bulk bar under the table | `11-submissions.png` |
| 5 | Students, with a student open | `/students` | The record opens under the list; two state-diagram cards and a rationale sentence sit above the student's name; 18 middle dots; a 4,458 px page | `31-students-open.png` |
| 6 | Masters › Fees | `/masters/fees` | A nine-rule reference card and a worked example addressed to "your sheet"; raw grade names down the main table; 11 helper strings | `48-masters-fees.png` |
| 7 | Application › Fees | `/applications/[id]/fees` | The "⚙ On Approve" box, the "changes Aisha only" card, 12 helper strings; Approve far from the total | `14-application-fees-open.png` |
| 8 | Allocate | `/allocate` | A column of filled buttons, rows that behave differently, "3-A · 2/25", four names for the screen, the dashed note | `20-allocate.png` |
| 9 | Fee collection › Students | `/fee-collection` | Six unlabelled filters, then tabs, then a find box; three chips and a button on every 61 px row | `50-fee-students.png` |
| 10 | Masters › Staff access | `/masters/staff` | Invite staff as one wrapping row with placeholders for labels and the role opening on Super Admin; a table whose cells wrap | `46-masters-staff-access.png` |

Next in line: Divisions (the opened division below the fold, the bulk bar far from its checkboxes), the dashboard
(role name as the title, side-striped counters, "step 3 queue"), the parent form (no required marks on about 35
fields).

## The ten things a client notices first in a demo

1. **Explanatory text on every screen.** Sentences under titles, hints under fields, five dashed "⚙" boxes, two
   rules panels, a status diagram. 112 strings; 87 do not need to be there (`01-helper-text.md`).
2. **Lists show ten rows.** 61 px rows with an "Open" button on each; a column of purple "Review" or "Allocate"
   buttons (P7.1, P7.2, P7.6).
3. **Money without "AED", and figures that do not line up.** The typeface has no tabular digits; totals are centred
   under right-aligned columns (P3.3, P3.6, P3.7).
4. **The Collect fee form.** The most important screen for the accountant looks like a draft (P8.1–P8.4, P3.12).
5. **Codes instead of words.** `GRADE-3`, `KG-1`, `RZ-{YYYY}-{NNN}, first number 1`, "2/25", "Baniyas · 330",
   "Institution · all mine" (P3.1, P3.2, P3.9, P2.1).
6. **The middle dot everywhere**, including titles: "Collect fee · Bilal Sample · RZ-2027-005", "Approved, no
   division yet · 3" (P2.1, P2.6, P2.7).
7. **Everything is the same white rounded card on lavender**, and everything is purple. Nothing on a screen is
   primary (P5.1, P5.7, P6.5).
8. **Status colours that mislead.** Withdrawn is the same red as Rejected; "Photo missing" on almost every row;
   red "Unpaid" chips before anything is overdue; the goal state is blue while a middle step is green (P6.1, P6.2,
   P6.4, P6.7).
9. **The sidebar.** Two links called "Students", no icons, one group with a heading and one without, a current-page
   mark that is hard to see (P10.1–P10.4).
10. **Browser parts showing through.** The operating system's confirm box on every unlock, native selects and date
    pickers, the browser's "Please fill out this field" bubble; and a lock icon with no label on every card (P8.6,
    P8.7, P8.8, P9.6).

## Impeccable critique (independent design review)

One isolated sub-agent reviewed the 16 main routes from the screenshots, following Impeccable's critique method,
without seeing any detector output. (Impeccable asks for a second isolated assessment for the detector evidence; that
evidence was gathered in the main and cloud sessions instead, so the run is partly degraded.)

**Design specificity.** "The content is authored for this product; the shell is not." The term cards, the live split
on Collect fee and the lock on every record could only belong to a school fee office. The frame is stock: white
rounded cards on a lilac page, pill chips, side-striped counters. Each screen composes its own header and scope
controls, and the dashed "⚙" boxes read as wireframe notes shipped as UI.

| # | Heuristic | Score (0–4) | Its key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Fees tab: no Approve button until the admission number is confirmed, and the reason is at the bottom of a side box |
| 2 | Match with the real world | 3 | Build language in the UI: "step 3 queue", "the client's 'update student status'" |
| 3 | User control and freedom | 3 | The cancel-receipt dialog has "Back", "Cancel receipt" and "Done" |
| 4 | Consistency and standards | 2 | The academic year is a select, pills or a static chip depending on the screen; two "Students" links |
| 5 | Error prevention | 3 | Invite staff opens on "Super Admin"; "New status" opens on "Completed" |
| 6 | Recognition rather than recall | 3 | The opened student renders about 2,500 px under the list |
| 7 | Flexibility and efficiency | 2 | No shortcuts, no autofocus, rows not clickable, bulk bars under their tables |
| 8 | Aesthetic and minimalist design | 2 | About 10 rows per screen; 27 "Not due" chips in one viewport; 12 filled "Allocate" buttons |
| 9 | Error recovery | 3 | Refusals keep the typed values and take focus (from source); on Allocate the refusal lands beside a row button |
| 10 | Help and documentation | 2 | Help is always-on prose; the lock has no visible hint |
| | **Total** | **26 / 40** | "Acceptable": significant improvements needed before users are happy |

Per route, out of 40, worst first: Students with a record open 21 · Allocate 22 · Application › Fees 25 · Student fees
25 · Divisions 26 · Fee collection › Students 26 · Masters › Staff access 26 · the parent form 26 · Dashboard 27 ·
Submissions 27 · Application details 27 · Masters 27 · Masters › Fees 27 · Payments log 27 · Collect fee 28 ·
Letter 29.

**Its ranking of the worst screens** differs from this audit's in one way worth knowing: it puts Students (opened)
and Allocate first, because their structure is wrong, and Collect fee near the bottom, because that form's logic is
clear even though its layout is not. This audit ranks Collect fee first because it is the money screen, used the most,
and the one the owner singled out. Both orders agree on the same ten screens except two: the review has Divisions and
the parent form where this audit has Masters › Institutions and Submissions.

**What it says works** (keep): the lock switch's consistency and its unlocked state; that money always shows its
arithmetic (the live split, the term cards, "Tuition worked out"); status badges that are always dot plus text; the
letter preview beside its versions; the receipt dialog opening with Print focused.

**For the accountant at the counter** it flags: the find box is third in the stack and not focused; "Collect fee"
floats mid-page on the left; amounts and receipt links in Payments are off the card's right edge; Amount is not
focused; the balance is small grey text; "Cancel" sits 20 px above "Save payment".

## Tools used

| Tool | Ran | How | Findings from it |
|---|---|---|---|
| Impeccable `detect`, static | Yes | The skill's bundled detector (`impeccable detect --json app components`; the project has no `src/`), skill v4.3.1 | 1 raw finding (side-tab), true: rows P6.8 and P12.7 |
| Impeccable `detect`, rendered | Yes | `npx impeccable detect --json` over the 56 captured pages, in the cloud session | 171 raw findings in 6 rules. After checking each rule against code and screenshots: 4 rules hold (nested cards 8 of 10, em dashes as empty values, 1 purple heading, 2 cramped tiles) and support P5.1, P3.14, P6.5 and P1; 2 rules are by design or brand (10 px document previews, brand-purple document titles). No finding beyond what the manual review had, except the side-tab |
| Impeccable `audit` | Yes | Its five-dimension technical checklist applied to the whole portal | Score 14 / 20; 13 gaps, all mapped to rows of `02-findings.md` (table there) |
| Impeccable `critique` | Yes, partly degraded | One isolated sub-agent did the design review from the 16 main routes' screenshots without seeing detector output. The second isolated assessment (detector and browser evidence) was not a separate agent: that evidence was gathered in the main and cloud sessions. No snapshot was written to `.impeccable/` and its closing questions were not asked: the brief asks for a summary and a stop instead | Score 26 / 40 ("Acceptable"). 10 rows came from it first (P7.20–P7.22, P8.18–P8.23, P11.17); it reached 14 of this audit's main conclusions on its own; one of its points (tabular figures) was overruled by measurement |
| Dashboard Design `dashboard-review` | Yes | Its nine-area checklist over the dashboard, the five lists and the fee screens, on the rendered captures | 10 rows carry it as a source; 3 came from it first (P7.9 no count or pages, P7.10 filters that do not show what is applied, P9.11 no 404 or error page) |
| Dashboard Design `data-display` | Yes | Its table and number rules over the same screens (the product has no charts) | Included in the 10 rows above (P3.3, P3.6, P7.2, P7.8, P7.17) |
| Playwright | Yes, in a cloud session | The PC could not finish a build (364 MB of memory free), so on the owner's word the app, the e2e suite (for data) and the captures ran in the cloud environment `raiz-erp`: 56 captures at 1440x900 with measurements, on branch `claude/ui-quality-audit-shots` (`38a4cbf`) | 16 rows carry measured evidence; 1 came from it first (P7.19, the Payments table scrolling sideways) |
| Static counts (`tools/scan.mjs`) | Yes | Class and glyph counts over 79 files | 19 rows; all of `05-instances.md` |
| Manual review | Yes | Every file under `app/` and `components/` read in full (8,438 lines) | 106 of the 156 rows; all 158 helper strings |

Not used: the UXKIN reference library behind the Dashboard Design skills (needs the owner's sign-in; optional).

## What was not covered

Stated exactly, so nothing is assumed checked.

- **Widths other than 1440 px.** No tablet width. Phone width (375 px) was checked in the earlier design pass, not here.
- **Unlocked states.** Captured: the division record, the student's "Student" section, the institution and its
  receipts, the fee table of Masters › Fees, the fee lines of a student's fees. Reviewed in code only: Father, Mother,
  Previous school, Photo, both Discounts sections, Officer confirms (before and after approval), grades, years,
  programs, staff members, staff access, fee types, transport zones.
- **Error and refusal states.** No refused save, validation bubble or over-balance error was captured; their markup and
  wording were read in code. The "Needs info" and "Rejected" banners and the "no fees for this grade" state likewise.
- **Set password** (`/set-password`) needs an invite link: code only.
- **Per role.** Officer (two institutions), coordinator and accountant were captured on their list and dashboard
  screens (10 captures), not on every route. The one-institution officer's view (no Institution column or filter) is
  code only.
- **Keyboard-only and screen-reader walkthroughs** were not performed; semantics were reviewed in code.
- **Printed documents** (letter, cards, receipt, credit note, refund letter, statement PDF) are outside this audit;
  they were redesigned on 30 Nov 2026. Their on-screen previews are covered.
- **Performance** was not measured.
- **The live site** was not audited. Two facts were read from `/submissions` there, without changing anything: the
  display scaling and the tab row's scrollbar.
- **Impeccable critique's second isolated assessment** (above).
- **Sorting, paging, a flag filter, defaults, confirmations, navigation grouping**: seen, and deliberately left to
  `06-out-of-scope.md`.

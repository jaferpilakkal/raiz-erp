# UI redesign: progress in numbers

One column per stage (`docs/plans/ui-redesign.md` §9 and §11). Stages 1 and 2 were measured on their PRs (#107,
#109); this table starts at stage 3. Measured on the local stack after the e2e suite, `capture.sh` at 1440 x 900 and
`shots.mjs --375`, and `scan.mjs --summary`.

| Measure (target) | Audit | Stage 3 | Stage 4 | Stage 5 | Stage 6 |
|---|---|---|---|---|---|
| Badge implementations · hand-written pills (1 · 0) | 5 · 8 | 1 · 0 | 1 · 0 | unchanged | unchanged |
| `window.confirm` (0) | 1, behind 23 switches | 0 | 0 | unchanged | unchanged |
| Statuses on red (Rejected only) | Rejected, Withdrawn | Rejected | Rejected | unchanged | unchanged |
| Old status tokens · hand-tinted boxes outside `components/ui/` (0 · 0) | | 0 · 0 | 0 · 0 | unchanged | unchanged |
| Staff buttons at 32 or 36 px | | 152 of 153 (the 44 px one: the parent form's Save, reused for manual entry; stage 9) | unchanged | unchanged | unchanged |
| Pages wider than the window at 375 px (0) | | 0 of 54 | 0 of 54 | 0 of 54 (and 0 of 54 at 1440) | 0 of 56 at 375 and at 1440 |
| Shadow classes (2 tokens) | 4 | 7 classes in the scan (stage 3 left the hand-written ones on their screens) | 8 classes in the scan (this stage adds none; the count moved with the deleted files) | unchanged | unchanged |
| e2e: tests · `expect(` (never down) | | 58 → 58 · 592 → 604 | 58 → 58 · 604 → 607 | 58 → 59 · 607 → 614 | 59 → 59 · 615 → 617 |
| Staff inputs and selects at 32 or 36 px (2 heights; six from 32 to 47) | | | 36 px everywhere at 1440, but manual entry (the parent form's fields, 41 and 42 px; stage 9); a date's box is 36 px, its native input inside 34 | unchanged | unchanged |
| `<select` · `inputClass` · native date inputs under `app/(staff)` (0 · 0 · 0) | | | 0 · 0 · 0 (the scan's 3 native dates: `DateField` itself and the parent form) | unchanged | unchanged |
| Dates shown in the PC's own format (0; 12) | 12 | | 0: Collect fee shows "2 Dec 2026" | unchanged | unchanged |
| Hand-written empty states (0; 20) · tab implementations (1; 4) | 20 · 4 | | 0 · 1 (`Tabs`; `NavTabs` deleted) | unchanged | unchanged |
| Tab rows with a scroll box (0) | | | 0 (Submissions' Status row: overflow visible, no scrollbar) | unchanged | unchanged; tabs 36 px (§4.6; were 43) |
| Sidebar: links with the same name (0; 2) · names for `/allocate` (1; 6) · icons per link (1; 0) | 2 · 6 · 0 | | | 0 · 1 ("Allocation") · 1 | unchanged |
| Sidebar: the current link's fill against the sidebar (3:1 or better; 1.34:1) | 1.34:1 | | | 3:1 (`#875bb7`, the design-tokens test), white text at 600, no yellow edge | unchanged |
| Sidebar links per role (same addresses as before) | | | | super admin 9; officer 4 (Dashboard, Submissions, Students, Fee accounts); coordinator 4 (Dashboard, Allocation, Divisions, Students); accountant 2 (Fee accounts, Payments); e2e `login.spec.ts` asserts each list and href | unchanged |
| The 28-character name in the user block (not cut off) | | | | "Demo Accountant Example Name" on two lines, whole; Sign out in the account menu | unchanged |
| Hand-typed H1 strings under `app/(staff)` (0; 15) · header layouts (1; 5) | 15 · 5 | | | 0 · 1 (`PageHeader` on every staff page; every staff H1 20 px / 600) | unchanged |
| Page widths by template | one `max-w-7xl` | | | lists full (1128 px at 1440); Collect fee 960 px; records and the dashboard 1200 px; Masters 960 px | unchanged |
| Median list row (40 px or less; 61) | 61 | | | | 36 px on Submissions, Students, Fee accounts, Payments; 40 on Allocation (its actions column) |
| Rows in the first 1440 x 900 screen (18 or more; 8 to 10) | 8 to 10 | | | | Submissions 18, Students 19, Fee accounts 18, Payments 10 of 10 (all), Allocation 19 |
| Buttons in list rows (0; 448) | 448 | | | | 0 on Submissions, Students, Fee accounts, Payments; Allocation: one ghost "Allocate" per row, no filled button |
| Filters with no visible label (0) | every filter | | | | 0 (Fee accounts' find box carries its name in its placeholder and for screen readers, helper-text row 59) |
| Submissions with 53 forms (2,300 px or less; 3,559) | 3,559 | | | | 2,209 px (2,461 with 60 forms) |
| Always-visible helper strings that leave (`helper-text.mjs`; 0 after stage 12) | 87 | | | | 81 |

**Stage 9** (Collect fee, PR from `claude/ui-redesign-stage9`; measured on the built app after the e2e suite): Save
payment's top at 453 px at 1440 x 900 and at 1366 x 768 (678 in the audit; target above 600 and in view); the amount
field 320 px (535; target 320 or less); 0 grey sentences carrying an amount; helper strings that leave 57 → 53; pages
too wide 0 of 56 at 1440 and at 375; e2e 60 → 60 tests, 644 → 645 `expect(`.

**Stage 10** (Settings, working tree of `claude/ui-redesign-stage10`; measured on the built app with the masters, accountant and divisions specs green and a script that loads each page): helper strings that leave 53 → 26 (`helper-text.mjs`: rows 77 to 83, 85 to 97, 100 to 105 and 107 gone; the plan's 40 counted before stage 9's four); "Add" buttons on 5 of 5 blank rows (grades, years, programs, staff members, areas); templates shown as the value 0 (3: the admission, receipt and credit-note formats now lead with their next number, the credit note's too, live while typed); the 61-word paragraph shown twice 0 (one `Help`); half-width grids on Masters and Fee structure 0 (the Institutions list is a 14 rem column beside the sections; every section full width); pages wider than the window 0 of 7 at 1440 and at 375; middle dots typed in these pages 0 in titles; e2e 61 → 61 tests, 649 → 649 `expect(` (`masters` locators and `divisions`' one added "Add staff member" step only).

**Stage 11** (the dashboard, branch `claude/ui-redesign-stage11`; measured on the built app after the `admission`, `login`, `review` and `divisions` specs, signed in as the super admin, the officer and the coordinator): Impeccable's detector on `app` and `components` 0 findings (side-tab 1 → 0); stat tiles' figures 24 px (were 30), no coloured edge; helper strings that leave 26 → 22 (rows 3 to 6 gone; row 1 kept as the audit's CONDITIONAL says: the institutions show under the title only for a one-institution user); the queue through `Table`, its order an arrow on the Student column; pages wider than the window 0 of 6 at 1440 and at 375; axe-core 0 violations on the 6; e2e 61 → 61 tests, 660 → 660 `expect(`, no spec changed.

**Stage 13** (close-out, branch `claude/ui-redesign-stage13`; measured on the built app after a clean e2e run (73
passed), `capture.sh` at 1440 x 900 and `shots.mjs --375`, 56 of 56 routes at each; `scan.mjs --summary`). Every row
of the plan's §11 with its "after":

| Measure (target) | Audit | After stage 13 |
|---|---|---|
| Always-visible helper strings (25 or fewer) | 112 | 13 of the 87 that leave (`helper-text.mjs`) |
| Raw grade names · money without a currency · ways to show "nothing" (0 · 0 · 1) | 37 · 71 · 9 | 0 · 0 (the lint refuses a bare `formatAed`) · 1 (`Empty`) |
| Seat fractions · number templates shown as the value (0 · 0) | 3 · 3 | 0 · 0 |
| Native date fields in the PC's format (0) | 12 | 0 |
| Digits tabular | 320 against 630 px | equal (stage 1, unchanged) |
| Staff text at 12 or 13 px (90% or more) | 23.5% | 94.8% |
| Staff text sizes in use (the 6 steps, and 10 px in previews) | 10 | 12, 13, 14, 16, 20, 24, and 10 px in the letter and card previews (18 px only on the letter preview's paper) |
| Weight 500 as a share of staff text (15% or less) | 42% | **34.4%, not met** (43.6% before this stage's Badge, Tag, label and tile change). What carries it now is what `docs/design-system.md` gives 500: the student's name that opens a row, buttons, form labels, table headers, sidebar links. Meeting 15% means changing that rule; left to 13.3's critique |
| Arbitrary font sizes · hand-typed H1 strings (0 outside paper mirrors · 0) | 25 · 15 | 0 · 0 |
| Control heights on staff screens (32, 36 px) | 6 | 32 and 36 px (a date's native input 34 inside its 36 px box; checkboxes and inline links apart) |
| Corners (4, 6, 8 px; round only avatar, dot, count) | 9.6, 12, 16.8 px and pills | rounded-xl or larger 0 |
| Padding utilities · half-step spacings (12 or fewer · 0 outside `components/ui/`) | 52 · 120 | 12 outside `components/ui/` and the paper mirrors (+ `pl-9`, marked) · 0 |
| Box variants · shadows (3 · 2) | 16 · 4 | `Section` boxed, sunken, plain; inline card classes 0 · 2 tokens (menu, dialog) |
| Badge implementations · hand-written pills (1 · 0) | 5 · 8 | 1 · 0 |
| Tables through the table component (all, paper mirrors apart) | 0 of 39 | all; raw `<table>` only in `TermStatementSheet` and `app/print/divisions` |
| Median list row (40 px or less) | 61 px | 36 (Submissions, Students, Fee accounts, Payments), 40 (Allocation) |
| Rows in the first 1440 x 900 screen (18 or more) | 8 to 10 | Submissions 18, Students 19, Fee accounts 18, Allocation 19 (Payments 9 of 9, all) |
| Row buttons on lists (0) | 448 | 0 (Allocation: one ghost "Allocate" per row) |
| Submissions page with 53 forms (2,300 px or less) | 3,559 | 2,281 px (with this run's 58 forms) |
| Filters with no visible label (0) | every filter | 0 |
| Middle dots typed in `app/` and `components/` (0 outside `MetaList` and paper mirrors) | 122 in 29 files | 0 (three joins written by `lib/` matched as `·`) |
| "⚙" · typed arrows · other typed glyphs (0 · 0 · 0) | 5 · 9 · 4 kinds | 0 · 0 · 0 |
| `window.confirm` · `<details>` used as a control (0 · 0) | 1 · 3 | 0 · 0 (`Disclosure`) |
| Required fields with a mark (all) | 0 of 62 | all (stages 4 and 12) |
| Sidebar: duplicate names · icons · current link's fill | 2 · 0 · 1.34:1 | 0 · one per link · 3:1 |
| Placeholder contrast (4.5:1) | 3.3:1 | 4.5:1 (the design-tokens test) |
| Collect fee: field width · Save's top | 535 px · 678 of 900 | 320 px · 453 (stage 9, unchanged) |
| A student's fees: Payments scrolls sideways at 1440 px | yes | no |
| Pages wider than 375 px · axe-core violations (0 · 0) | 0 · 0 | 0 of 56 at 375 and 0 at 1440 (three were 4 to 54 px too wide at 375 until `Table` scrolled sideways below the desktop width) · axe-core 0 on the critique's 16 routes at 1440 and 375 (cloud run `cloud-20261203T0836Z`, after the scroll-box fix below) |
| Impeccable audit · critique · detector | 14 / 20 · 26 / 40 · 1 side-tab, 8 nested cards | audit **16 / 20, not the 17 target** · critique owed (needs the stage-13 captures) · detector 0 static (rendered not run) |

e2e: 61 → 61 tests, 660 → 661 `expect(` (`assertions.mjs`). Two of `shots.mjs`'s own money set-ups (a carry, a part
payment in cash) fail since stages 3 and 9 changed those controls; the screens are captured from the other payments.

**Task 13.3, part 1: Impeccable's audit** (PC run `pc-20261203T0654Z`, Impeccable skill as installed on the PC, its
`audit` reference, on the code of `claude/ui-redesign-stage13`; no build, the PC had 0.8 GB of memory free).

Detector (`impeccable detect --json app components`): one finding, true: `LockSection` marked an unlocked
section with a 4 px left stripe in primary (a side-tab, banned by Impeccable's floor). Fixed in this run: the whole
border turns primary instead, the same signal. Detector after: 0. The rendered detector (over captures) is not run.

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | 3 | 13.4's keyboard walk is clean and the contrast test holds 4.5:1; left: the account menu stays open when Tab leaves it, `Disclosure` ignores Escape, axe-core not run in this pass |
| 2 | Performance | 3 | Server-rendered pages, `next/font` for Inter and Poppins, one animation (the link bar), no heavy client library; not measured (no Lighthouse), and record photos are plain `<img>` without `loading="lazy"` |
| 3 | Responsive | 3 | 0 of 56 routes too wide at 375 px; the parent form and sign-in at 44 px targets; staff controls stay 32 and 36 px on a phone, by the dense register (PRODUCT.md: staff work on desktops) |
| 4 | Theming | 3 | Colours only from tokens in `globals.css` (two marked exceptions: the theme-color meta and the select's chevron SVG); no dark theme, which the product does not ask for but the rubric's 4 needs |
| 5 | Implementation integrity | 4 | After the fix: detector 0, one `Table`, one `Badge`, `Section` with three variants, two shadows, no typed glyphs; the system in `docs/design-system.md` is the one on screen |
| | **Total** | **16 / 20** | "Good" (14 to 17); the target was 17 |

Below "High" (P2 and P3, listed, not hidden): P2 the account menu not closing when focus leaves it; P2 `Disclosure`
not closing on Escape; P3 record photos without `loading="lazy"`; P3 weight 500 at 34.4% of staff text against the
15% target (the rule in `docs/design-system.md`, not drift); P3 axe-core not re-run. No P0 or P1.

What would reach 17: closing the two keyboard gaps and re-running axe-core with 0 violations (accessibility 4), or a
measured Lighthouse pass (performance 4). Left to the critique's round, so both are judged together.

**The two keyboard gaps closed** (PC run `pc-20261203T0813Z`): the account menu folds when Tab leaves it (and on
Escape, focus back on its button); `Disclosure` folds on Escape with focus back on its button (Request info, Reject,
New division). e2e checks added in `login.spec.ts` and `review.spec.ts`; CI runs them (the PC cannot build). axe-core
is still to be re-run with the critique's captures, then accessibility is scored again.

**The critique's captures and axe-core** (cloud run `cloud-20261203T0836Z`, 3 Dec 2026, on the built branch after a
clean e2e run, 74 passed): `capture.sh` at 1440 x 900, 56 of 56 routes; the critique's 16 main routes (the list in
`04-summary.md`, same file names as the audit's) committed to `screenshots/stage13/`. axe-core 4.10 (WCAG 2.0 to 2.2
A and AA, best practice) on those 16 at 1440 x 900 and 375 x 812, signed in as the super admin: first run 6
violations, all one rule, `scrollable-region-focusable` (serious): a table box that scrolls sideways held nothing a
keyboard could reach (Application › Fees' yearly table, the Payments log at both widths; Masters › Fees and a student's
fees at 375). Fixed at the root: `components/ui/scroll-box.tsx` (`ScrollBox`) takes a Tab stop only while it actually
scrolls, used by `Table` and the 18 page boxes around a table; e2e check in `collect.spec.ts` (no box scrolls without
a stop, no box that fits has one). After: **0 violations** on the 16 at both widths; `keyboard.mjs` again 0 without
visible focus, 0 unreachable, 0 off screen on 41 routes, every dialog as before.

For the critique: at 1440 x 900 the Payments log is 1,554 px wide in a 1,144 px box, so Amount and Receipt sit
beyond its right edge (`62-payments-log.png`), the point the audit's accountant review made.

**Task 13.3, part 2: the critique and the re-score** (PC run `pc-20261203T1012Z`, 3 Dec 2026, Impeccable as
installed on the PC, its `critique` reference). Method: two isolated sub-agents, as Impeccable asks. A, the design
review, judged the 16 captures in `screenshots/stage13/` without detector output or earlier scores. B ran the static
detector (`impeccable detect --json app components`): exit 0, **0 findings**. B's browser overlay was skipped: the
only viewable target is production, where an autopilot run may only look; no local build (the PC is short of memory).
So the run is partly degraded, as the audit's was.

| # | Heuristic | Audit | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | Submitted and Approved share one blue |
| 2 | Match with the real world | 3 | 3 | "Fully paid 39" before anything is due (the wireframe's word); "Oldest 0 days"; native mm/dd/yyyy date entry |
| 3 | User control and freedom | 3 | 3 | Copy fees from another institution in one click (drawn in the wireframe) |
| 4 | Consistency and standards | 2 | 2 | Row links three ways (underlined, plain, "Open" buttons); two page widths; "Confirm and continue" twice on Details |
| 5 | Error prevention | 3 | 2 | Invite staff opens on Super Admin; Allocation rows open with a division chosen |
| 6 | Recognition rather than recall | 3 | 3 | Purple dots in Students' Fee column without a legend |
| 7 | Flexibility and efficiency | 2 | 2 | Search needs its button on Submissions and Students; no shortcuts |
| 8 | Aesthetic and minimalist design | 2 | 3 | Calm and dense; noise left: row-count footers, a card for "Photo missing" |
| 9 | Error recovery | 3 | 3 | Approve says why it is greyed out and links to the fix |
| 10 | Help and documentation | 2 | 3 | The "?" hints sit at the hard decisions |
| | **Total** | **26 / 40** | **27 / 40** | "Acceptable"; **the target 33 is not met** |

Per route, out of 40, worst first: Payments log 23 · Application › Fees 24 · Masters › Staff access 25 · Allocate 25 ·
Application details 26 · Collect fee 26 · Fee accounts 27 · Submissions 27 · Divisions 27 · Masters › Fees 27 ·
Students 28 · Masters › Institutions 28 · Dashboard 29 · Student fees 30 · Letter 30 · the parent form 30.

Its priority issues (P1, none P0):
1. **Payments log**: Amount and Taken by sit past the right edge at 1440 px; cancelled notes clipped. Visual.
2. **Application › Fees**: the Summary card clips its own table ("Total (AED", "1,62"): money cut at the moment of
   approval. Visual.
3. **Risky defaults**: Invite staff opens on Super Admin; every Allocation row opens with a division chosen; Copy fees
   in one click. Behaviour, not visual (ADR-036): the first two are Q20; Copy is drawn.
4. **Fee accounts**: "Fully paid" counts students with nothing due yet; "Overpaid 0" beside a student overpaid in
   Term 2. The words and counts are the wireframe's (F1); recorded, not changed.
5. P2 **Consistency**: one way to open a row (the name link), one page width rule, one "Confirm and continue".

Below "High", listed, not hidden (P2, P3): the sibling box shows "Parent says: no elder sibling" beside a verdict, and
both verdict buttons stay live; Save payment and Cancel sit in Collect fee's summary, Cancel a text link; native date
inputs in mm/dd/yyyy; Logo and Letterhead as empty squares on Masters; "Photo pending" on Divisions against "Photo
missing"; Print, Download PDF and the versions' "PDF" (three ways to one file); row-count footers under short tables;
"Oldest 0 days"; an "Open" header over "Open" buttons; the heading "E2E's fees" (a possessive of the first word); a
lone "?" on the Discounts card; two-line headers on Masters › Fees; the find box the only filter without a label;
"−AED 330" under Account transfer reads like an error; "Export" against "Export CSV"; the nationality example
"Indian, Kerala"; a whole card for "Photo missing". Not seen by the reviewer: error, empty and loading states, 375 px.

What it keeps: a student's fees (the term cards, the overpaid band with its two actions, the month grid) as the best
screen; reasons at the point of need; one purple primary, quiet tables, status as dot and word.

**The audit re-scored**: accessibility 3 → 4 (the two keyboard gaps closed, axe-core 0 on the 16 routes at 1440 and
375, `keyboard.mjs` 0 · 0 · 0); the others as part 1. **17 / 20, the target met.**

The critique's visual findings become task 13.6 (the plan; wording the wireframes draw stays), built and measured on a cloud run, then a fresh isolated
critique on the PC.

**Task 13.6: the critique's visual findings** (cloud run `cloud-20261203T1036Z`, 3 Dec 2026, on the built branch).
(a) Payments log at 1440 x 900: every column in view, Amount and Taken by included, no sideways scroll; text columns
and cancelled notes wrap. (b) Application › Fees: the Summary's yearly table fits its 320 px column, "Total (AED)" and
every figure whole. (c) Rows open one way, the name link (`ROW_LINK`); no "Open" button or column left. (d) Widths:
every staff page on its template (`Page`); the statement keeps its paper-width sheet. (e) One "Confirm and continue"
on Details (the panel's). (f) Logo and Letterhead read "None" with no file. (g) "N rows" only under Submissions,
Students, Allocation, Fee accounts and Payments (`Table`'s `showCount`). (h) Photo and Student share one card. (i)
"Oldest today". (j) Fee accounts' find box labelled "Find a student". Captures redone in `screenshots/stage13/`;
axe-core 4.14 on the 16 at 1440 and 375: **0 violations**; e2e 74 passed. The fresh isolated critique waits for a PC
run.

**Task 13.3, part 3: the fresh isolated critique after 13.6** (PC run `pc-20261203T2055Z`, 4 Dec 2026, Impeccable's
`critique` reference). A: one isolated sub-agent judged the 16 captures in `screenshots/stage13/` (as 13.6 left
them) with `PRODUCT.md`, `design-system.md` and the wireframes, no earlier scores or notes. B: the detector
(`impeccable detect --json app components`), exit 0, **0 findings**; no browser overlay (production only, PC short
of memory: 0.2 GB free). **26 / 40, "Acceptable": the target 33 is not met** (27 in part 2).

| # | Heuristic | Part 2 | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | A paid or overpaid future term reads "Not due" on a student's fees |
| 2 | Match with the real world | 3 | 2 | Native mm/dd/yyyy date entry on the parent form; "Fully paid 39" before anything is due; raw number formats on Masters |
| 3 | User control and freedom | 3 | 3 | No undo seen; carry, refund and cancel give a way back on money |
| 4 | Consistency and standards | 2 | 2 | Two page left edges (lists vs Masters, Fee structure, Collect fee); Submitted and Approved one blue; "Export" vs "Export CSV" |
| 5 | Error prevention | 2 | 2 | Invite staff on Super Admin (**stale**: the captures, `718aee3`, predate Q20 A, `1e291fc`, 4 minutes later); Copy fees among the filters |
| 6 | Recognition rather than recall | 3 | 3 | The purple dot in Students' Fee column without a legend |
| 7 | Flexibility and efficiency | 2 | 2 | No accelerators; Allocation one row, one select, one button each |
| 8 | Aesthetic and minimalist design | 3 | 3 | The payments log's rows two to four lines tall since 13.6 (a) made them wrap |
| 9 | Error recovery | 3 | 3 | Correction paths visible; no error states captured |
| 10 | Help and documentation | 3 | 3 | "?" hints at the decisions |
| | **Total** | **27 / 40** | **26 / 40** | |

Per route, worst first: Payments log 22 · Fee accounts 24 · Student fees 25 · Staff access 25 · the parent form 26 ·
Allocate 26 · Collect fee 27 · Divisions 27 · Application › Fees 27 · Submissions 28 · Masters › Fees 28 · Students 28
· Masters › Institutions 28 · Application details 28 · Letter 30 · Dashboard 30.

Priority issues: P1 a fully paid or overpaid term that is not yet due reads "Not due" (`termState` checks the date
first, as requirements Part 2 and wireframe F1/F2 order the states), so F2 shows "Not due" under an "Overpaid" band
and F1's Overpaid tab counts 0: a rule the wireframe agreed, so the owner's (Q23). P1 Invite staff's Super Admin
(stale, fixed by Q20 A). P1 the payments log's wrapping rows. P2 the parent form's native date fields; two page
widths; one blue for Submitted and Approved; header actions change by tab; "Export" vs "Export CSV" (the
wireframe's); faint row checkboxes on Submissions; Collect fee's "Year balance" against F2's "Still to come" and Save
in the side card. P3 the Students fee dot without a legend; the chosen division not marked in Divisions' list; the
Allocation page's repeated buttons; the sibling block's verdict state; raw format tokens on Masters; the Letter's
versions table wrapping its date; the dashboard's unlabelled institution counts. Not seen: other widths, focus,
hover, loading, empty and error states, dialogs.

Two isolated rounds (27, then 26 after ten visual fixes) put the critique well short of 33; most of what is left is
wording the wireframes draw or behaviour ADR-036 keeps out of the redesign. How stage 13 closes is asked (Q22).

**Task 13a.5, the captures** (cloud run `cloud-20261204T0236Z`, 4 Dec 2026, after 13a.1 to 13a.4): a fresh local
database, the built branch, e2e 74 passed, `capture.sh` 56 of 56 routes at 1440 x 900. The critique's 16 are in
`screenshots/stage13a/` (same names as `stage13/`). Payments log at 1440: table 1144 px in a 1144 px box, every row
36 px. The fresh isolated critique (target 33 / 40) is owed on the PC.

**Task 13a.5, the fresh isolated critique after 13a.1 to 13a.4** (PC run `pc-20261204T0414Z`, 4 Dec 2026,
Impeccable's `critique` reference). A: one isolated sub-agent judged the 16 captures in `screenshots/stage13a/` with
`PRODUCT.md` and `design-system.md`, no earlier scores or notes. B: the detector (`impeccable detect --json app
components`), exit 0, **0 findings**; no browser overlay (production only; the PC had 1.2 GB free). **27 / 40,
"Acceptable" (top of the band): the target 33 is not met** (26 in part 3).

| # | Heuristic | Part 3 | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | The greyed Letter tab gives no reason |
| 2 | Match with the real world | 2 | 3 | "NIL" as typed; "E2E's fees"; format tokens still shown as tokens; "Account transfer −AED 330" beside "Refunds AED 330" |
| 3 | User control and freedom | 3 | 3 | Collect fee's Cancel a text link in the summary |
| 4 | Consistency and standards | 2 | 2 | Filter labels above, inline (Fee structure) or missing (Divisions); "All mine" vs "All my institutions"; "Grade and div." / "Grade, div."; name links underlined on Masters only |
| 5 | Error prevention | 2 | 3 | Approve gated; Save payment while empty not seen |
| 6 | Recognition rather than recall | 3 | 3 | Collect fee's title is the admission number, the name only in the side card |
| 7 | Flexibility and efficiency | 2 | 2 | Search needs its button (Submissions, Students); Allocation one row at a time, no filter |
| 8 | Aesthetic and minimalist design | 3 | 3 | The term split three times on Application › Fees; a seven-fact meta line on a student's fees |
| 9 | Error recovery | 3 | 2 | No error state captured (low confidence) |
| 10 | Help and documentation | 3 | 3 | "?" at the decisions |
| | **Total** | **26 / 40** | **27 / 40** | |

Per route, worst first: Payments log 25 · Application › Fees 25 · Allocate 26 · Divisions 26 · Application details 26 ·
Masters › Fees 27 · Masters › Institutions 27 · Student fees 27 · Collect fee 28 · Staff access 28 · Fee accounts 28 ·
Students 28 · Dashboard 29 · Letter 29 · the parent form 29 · Submissions 30.

Priority issues: P1 the payments log's summary does not reconcile at a glance (a refund as "−AED 330" under Account
transfer and again under Refunds; the strip and "Mode" are the wireframe's, F6) and names cut at 1440; P1 the filter
bars three ways (labels above, inline, none; option wording); P1 the sibling box ("Parent says: no elder sibling"
beside a verified sibling, both verdict buttons live; drawn on screen 5); P2 Collect fee: the student's name not in the
title, Save and Cancel in the side card; P2 two filled primaries and the amber band on a student's fees (Collect fee,
Carry to Term 3). Minor: "E2E's fees" (first name made possessive), "← Details" beside the Details tab, "NIL" as typed,
format tokens, plain grey logo and letterhead squares (the test data's uploaded images), "Activity log" vs "Activity", "Adm. no.", the parent form's Title Case heading and mm/dd/yyyy date, the
dashboard subtitle "Super Admin". Not seen: error, empty and loading states, dialogs, 375 px, hover and focus.

Three isolated rounds after stage 13's fixes (27, 26, 27) hold at the band's top; the points left are mostly in the
filter bars, Collect fee's layout and wording the wireframes draw ("Mode", the payments strip, the sibling box). The
score and the leftovers go to the owner (Q24).

**Round 13b (Q24 A), the captures** (cloud run `cloud-20261204T0836Z`, 4 Dec 2026, after 13b.1 to 13b.5): a fresh
local database, e2e 74 passed, `capture.sh` 56 of 56 at 1440 x 900; the critique's 16 in `screenshots/stage13b/`.
Payments log: the table fits its box, Taken by in view; the strip reads each method, Refunds, Net (22,740 − 330 =
22,410 in the capture). The fourth isolated critique (target 33 / 40) is owed on the PC.

**Round 13b (Q24 A), the fourth fresh isolated critique** (PC run `pc-20261204T1955Z`, 5 Dec 2026, Impeccable's
`critique` reference). A: one isolated sub-agent judged the 16 captures in `screenshots/stage13b/` with `PRODUCT.md`
and `design-system.md`, no earlier scores or notes. B: the detector (`impeccable detect --json app components`),
exit 0, **0 findings**. **27 / 40, "Acceptable" (top of the band): the target 33 is not met** (27, 26, 27, 27 in four
rounds).

| # | Heuristic | 13a.5 | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | The greyed Letter tab gives no reason |
| 2 | Match with the real world | 3 | 3 | Format tokens `RZ-{YYYY}-{NNN}` on Masters; "Charged", "Grade, div." as headers |
| 3 | User control and freedom | 3 | 3 | "Copy fees from" in Fee structure's filter row, no visible guard |
| 4 | Consistency and standards | 2 | 2 | A student's fees "Still to come AED 2,940" vs Collect fee's "Year balance AED 2,610" (the AED 330 overpaid, not carried); "Photo pending" vs "Photo missing"; `0` vs `–`; institution as tabs (dashboard) vs a select; names linked on some lists only (Allocation, Payments) |
| 5 | Error prevention | 3 | 2 | Collect fee opens with POS chosen; the sibling box's "Parent says: no elder sibling" beside a verified sibling, no warning |
| 6 | Recognition rather than recall | 3 | 3 | Names cut on the payments log at capture width; the Fee column's purple dot on Students has no key |
| 7 | Flexibility and efficiency | 2 | 2 | Allocation: a select and a button per row, no filter; search needs its button |
| 8 | Aesthetic and minimalist design | 3 | 3 | "Photo missing" on almost every Flags cell; five "?" on Application › Fees; a column of zeros; a seven-fact meta line |
| 9 | Error recovery | 2 | 3 | Approve disabled with its reason and a link (no error state captured) |
| 10 | Help and documentation | 3 | 3 | A lone "?" on Fee structure |
| | **Total** | **27 / 40** | **27 / 40** | |

Per route, worst first: Allocation 24 · Application › Fees 25 · Students 25 · Masters › Institutions 25 · Payments log
26 · Fee structure 26 · Student fees 27 · Application details 27 · Divisions 27 · Submissions 28 · Dashboard 28 · Fee
accounts 28 · Letter 28 · Collect fee 29 · the parent form 30 · Staff access 30.

Priority issues: P1 two figures for what is left this year (F2's "Still to come" vs F3's "Year balance" while an
overpayment is not yet carried); P1 Collect fee's method opens on POS (receipts never change); P1 the sibling box
shows the parent's "no elder sibling" beside a verified sibling without a flag; P2 Allocation (filters, linked names,
one way to allocate); P2 consistency (one photo term, `–` for empty, one institution control, names linked everywhere,
no middle dots inside values on Application › Fees, "Receipt no." on the log); P2 the payments log (names cut, a
cancelled row's badge in the Reference column); P3 Masters (a plain example instead of format tokens, `–` for a
missing logo, "Copy fees from" out of the filter row with a confirmation); P3 the Fee column's dot on Students. Minor:
the parent form's date as mm/dd/yyyy (the capture's en-US locale), the dashboard subtitle, the Letter's details
repeating its versions table, "Find a student" label and placeholder alike, Collect fee's empty right side, the
overpaid band's two actions at equal weight. Not seen: error, loading and empty states, dialogs, 375 px, focus, hover.

The live check of #136 the same night (journal) found the payments log at 1440 on production's data 1144 px in its
1144 px box, Taken by in view, so the cut names in the capture are the column widths at the fixtures', not overflow.
The score and the leftovers go to the owner (Q25).

**Round 13c (Q25 A), the fifth fresh isolated critique** (PC run `pc-20261205T0008Z`, 5 Dec 2026, Impeccable's
`critique` reference). A: one isolated sub-agent judged the 16 captures in `screenshots/stage13c/` with `PRODUCT.md`
and `design-system.md`, no earlier scores or notes. B: the detector (`impeccable detect --json app components`),
exit 0, **0 findings**. **26 / 40, "Acceptable": the target 33 is not met** (27, 26, 27, 27, 26 in five rounds).

| # | Heuristic | 13b | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | Application details: a green "Verified" sibling above the amber "form says otherwise"; the header badge differs between tabs |
| 2 | Match with the real world | 3 | 3 | The parent form's dates as mm/dd/yyyy; "Grade, div.", "Adm. no." as headers |
| 3 | User control and freedom | 3 | 3 | A red Cancel receipt inline in a payment row on a student's fees |
| 4 | Consistency and standards | 2 | 3 | "Export" vs "Export CSV"; a Search button on three lists, live find on Fee accounts; term states shown two ways |
| 5 | Error prevention | 2 | 2 | Allocation: a select and Allocate on every row; Collect fee's method has no required mark |
| 6 | Recognition rather than recall | 3 | 2 | Students' purple dot read as unexplained (its key sits under the table); the greyed Letter tab gives no reason; blank logo boxes on Masters |
| 7 | Flexibility and efficiency | 2 | 2 | No bulk ticks on Allocation; find focused on arrival on Fee accounts only |
| 8 | Aesthetic and minimalist design | 3 | 3 | The payments log's rows wrap to three lines; Allocation repeats one button 29 times |
| 9 | Error recovery | 3 | 2 | Little to judge: no validation state captured |
| 10 | Help and documentation | 3 | 3 | Fee structure's "?" stranded at the far right |
| | **Total** | **27 / 40** | **26 / 40** | |

Per route, worst first: Payments log 22 · Allocation 23 · Application details 24 · Student fees 25 · Students 25 · the
parent form 26 · Application › Fees 26 · Divisions 26 · Fee structure 26 · Masters › Institutions 27 · Letter 28 · Fee
accounts 28 · Dashboard 28 · Collect fee 28 · Submissions 29 · Staff access 29.

Priority issues: P1 the sibling box (one verdict badge, the mismatch as a hint under it, the badge in the header on every
tab); P1 the payments log (names on one line, rows of one height; Adm. no. and Grade in one cell; Status only on
cancelled rows); P1 the Students Fee column's dot (a tag or icon with its meaning); P1 Allocation (Allocate disabled
until a division is chosen, quieter until then; ticks for several at once, as Divisions has). P2 a student's fees (one
badge per term state, one label set; Cancel receipt out of the row); P2 the parent form's dates (en-GB or the date
field); P2 one "Export CSV" and one search behaviour. Minor: Application › Fees' term split inside "Letter prints",
"0" and "–" in one column; the Letter's versions "PDF" beside "Download PDF"; Divisions' panel tops not aligned and
the Cards column mixing a badge and text; Masters' "1 program" underline; Fee structure's crowded sub-labels; the
dashboard's "Signed in as super admin"; Collect fee's summary far from the form. Not seen: hover, focus, dialogs,
validation, loading, 375 px, below the fold, empty states. Several points of round 13b are gone (two year figures, POS
chosen, Copy without a guard, format tokens, the photo term) and new ones came up: each fresh reviewer finds a new set.

The live check of #139 the same night (journal) found the payments log at 1440 on production's data 1,159 px in a
1,129 px box (the page's scrollbar takes 15 px; the captures have none), Taken by cut by 30 px: it goes with the
payments log's point above. The score and the leftovers go to the owner (Q26).

**Round 13d (Q26 A), the sixth fresh isolated critique** (PC run `pc-20261207T0717Z`, 7 Dec 2026, Impeccable's
`critique` reference). A: one isolated sub-agent judged the 16 captures in `screenshots/stage13d/` with `PRODUCT.md`,
`design-system.md` and the wireframes, no earlier scores or notes. B: the detector (`impeccable detect --json app
components`), exit 0, **0 findings**; run in the parent after A had returned (the sub-agent call was refused three
times by the app's permission check, so B was not isolated; A never saw it); no browser overlay (production only).
**26 / 40, "Acceptable": the target 33 is not met** (27, 26, 27, 27, 26, 26 in six rounds).

| # | Heuristic | 13c | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | Collect fee: "Pending AED 0" beside "Year balance AED 9,850", what is owed now unclear; the greyed Letter tab gives no reason |
| 2 | Match with the real world | 3 | 3 | "Letter prints (AED)", "Grade, div.", "Next free:"; "Not due" in every cell of Fee accounts |
| 3 | User control and freedom | 3 | 2 | A student's fees: a red "Cancel" link beside "PDF" in the receipt row |
| 4 | Consistency and standards | 3 | 3 | Payments log names not links; a typed "+" on "+ Manual entry"; Settings pages 960 px beside 1200 px records |
| 5 | Error prevention | 2 | 2 | Collect fee: no figure offered, method with no required mark, Save with no review; Fee structure's "Copy fees from" at filter weight |
| 6 | Recognition rather than recall | 2 | 3 | Approval split across tabs: Confirm on Details, Approve on Fees |
| 7 | Flexibility and efficiency | 2 | 2 | Allocation one student at a time; no quick fill on Collect fee; no keyboard accelerators |
| 8 | Aesthetic and minimalist design | 3 | 3 | 5–7 lock switches per record; "Photo missing" on most rows; an all-zero Monthly fees column |
| 9 | Error recovery | 2 | 2 | No error state captured; cancelled payments give no reason or link to the credit note |
| 10 | Help and documentation | 3 | 3 | Fee structure's "?" without an anchor |
| | **Total** | **26 / 40** | **26 / 40** | |

Per route, worst first: Collect fee 22 · Allocation 23 · Students 23 · Fee structure 24 · Application › Fees 24 ·
Application details 25 · Dashboard 25 · Staff access 25 · Fee accounts 26 · Masters › Institutions 26 · Divisions 26 ·
Submissions 28 · Letter 28 · Payments log 28 · Student fees 28 · the parent form 29.

Round 13d's own points are gone from the review (the sibling box now praised, the payments log reconciles and fits,
the Fee column's tag, Allocate's guard, the form's dates). Priority issues now: P0 Collect fee gives no reassurance
before money is saved (offer the pending or term figure, mark the method required, the amount on the button, a success
state with the receipt number); P1 approval split across Details and Fees; P1 Cancel receipt and Copy fees at link or
filter weight; P2 Allocation one row at a time (bulk ticks); P2 Students' institution name wrapping, "Photo missing" on
most rows. Most of what is left changes what the agreed screens do (a figure offered on Collect fee, approval in one
place, bulk allocation, a success screen): ADR-036 keeps those out of the redesign. The score and the leftovers go to
the owner (Q27).

**Q27 answered C** (the owner, 7 Dec 2026, "q27 C"): round 13e may change the agreed screens' flows for these points,
not their rules (ADR-039); plan in `docs/plans/ui-redesign.md`, "Stage 13 follow-up 5". The seventh critique follows it.

**Round 13e (Q27 C), the seventh fresh isolated critique** (PC run `pc-20261207T1814Z`, 7 Dec 2026, Impeccable's
`critique` reference). A: one isolated sub-agent judged the 16 captures in `screenshots/stage13e/` with `PRODUCT.md`,
`design-system.md`, the requirements and the wireframes, no earlier scores or notes. B: the detector was not run (the
sub-agent ran the method in one context; nothing in the parent either); no browser overlay (production only).
**27 / 40, "Acceptable": the target 33 is not met** (27, 26, 27, 27, 26, 26, 27 in seven rounds).

| # | Heuristic | 13d | Now | Its key issue now |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 3 | Collect fee: "Pending AED 0" beside "Year balance AED 9,850"; "This payment" all "AED 0" until something is typed |
| 2 | Match with the real world | 3 | 3 | "Letter prints (AED)"; "Confirmed on Fees, with approval" reads as internal phrasing |
| 3 | User control and freedom | 2 | 3 | Details: "Reject" beside "Request info", red-outlined, nothing to balance it |
| 4 | Consistency and standards | 3 | 2 | Students' short names ("Learning Centre", "Global"); Tuition "3 terms" on Fees, "Monthly" on a student's fees; "Copy fees from another centre" reads as text |
| 5 | Error prevention | 2 | 2 | The parent form's sibling question arrives answered "No"; Collect fee: no method default, nothing confirms an amount above what is due |
| 6 | Recognition rather than recall | 3 | 3 | The greyed Letter tab (the capture shows no tooltip) |
| 7 | Flexibility and efficiency | 2 | 3 | Bulk ticks, CSV, the figure buttons; Allocation with no grade chosen still a select and a greyed Allocate per row |
| 8 | Aesthetic and minimalist design | 3 | 3 | "Photo missing" on most rows; "Not due" ×3 on Fee accounts; six lock switches on Details |
| 9 | Error recovery | 2 | 2 | No error state captured |
| 10 | Help and documentation | 3 | 3 | Fee structure's page-level "?" without context |
| | **Total** | **26 / 40** | **27 / 40** | |

Per route, worst first: Allocation 22 · Collect fee 23 · Application › Fees 24 · Fee accounts 25 · Application
details 25 · Fee structure 26 · Students 26 · Staff access 26 · Divisions 27 · Masters › Institutions 27 · Dashboard
28 · Submissions 29 · the parent form 29 · Letter 30 · Student fees 30 · Payments log 31.

Round 13e's own points are gone from the review (approval reachable from Fees, Cancel in the receipt, Copy behind a
dialog, the payments log fits and links). Priority issues now: P1 Collect fee: one figure for "owed today" in place of
"Pending AED 0", Cash as the default method (this reverses Q25 A's "opens with no method chosen"); P1 Allocation: one
division picker for ticked rows; P1 the parent form's sibling question unanswered by default and required; P1 Details
→ Fees: "Approve on the Fees tab" wording, the Letter tab's reason visible; P2 Students' full institution names (13e.7
chose the short ones), the Fee column's tags into Flags; Tuition shown one way; "Copy fees from another centre" as a
secondary button; Fee accounts' "Not due" as muted dashes; P3 flags only when exceptional, empty logo boxes labelled,
Staff access's invite in a dialog, a link from "Letterhead: None" to Masters. The reviewer sees no business-rule change
except the sibling question's default if that was agreed. Several points undo earlier rounds' answers (the method
default, the institution names). The score and the leftovers go to the owner (Q28).

**Live check of round 13e** (PC run `pc-20261207T1814Z`, 22:30 UAE, app on raiz-erp-six.vercel.app, signed in as super
admin; screenshots at 1440 and 375, nothing written): the payments log (1 Nov–7 Dec, 15 rows) fits at 1440 (table
1,129 in a 1,129 px box) and its names link to the student's fees; a student's fees: no Cancel on the payment row,
the receipt dialog with the number large, Print receipt first and Cancel at its foot; Collect fee: "Term 1 AED 2,490"
and "Year balance AED 9,350" under Amount (Pending 0 left out), the method marked required, "Term 1" fills 2490 and
the button reads "Save payment · AED 2,490" (left without saving); Allocation: "Choose a grade to allocate several at
once"; Submissions: Manual entry with the plus icon, "Photo missing" a small tag; Students: short institution names,
Discount and Changed in the Fee column; Fee structure: the quiet Copy button opens "Copy fees?" naming the centre,
year and that it replaces nothing (closed with Cancel). No console errors. **Passed.** Not seen: Officer confirms on
the Fees tab (no form waiting for approval) and bulk allocation (the only waiting student's grade has no division;
the check may not create one). Small point: with an amount filled, Collect fee's side panel wraps each term row to
three lines at 1440.

**Q28 answered A** (the owner, 7 Dec 2026 22:35 UAE, word for word: "A", the only open question): **27 / 40 is the
redesign's final critique score**; the critique rounds end. The round 13e list above goes to the client's UAT for their
view.

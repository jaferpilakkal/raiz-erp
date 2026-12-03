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

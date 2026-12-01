# UI quality audit · 02 · Findings (P2–P12)

`main` at `82eecc4`. P1 (helper text) is `01-helper-text.md`. Every row names the element, where it is, the evidence
and the fix. Full instance lists for the countable patterns (every `·`, every raw grade, every card) are in
`05-instances.md`.

**Severity.** High: a client sees it in the first minute of a demo, or it slows a daily task, or it can cause a
money or data mistake. Med: visible on a second look, or inconsistent. Low: polish.

**Source** of each finding:

| Code | Source |
|---|---|
| M | Manual review: every file under `app/` and `components/` read in full |
| S | Static count, `docs/ui-audit/tools/scan.mjs` |
| C | Computed from the theme tokens in `app/globals.css` (contrast, radius, heights) |
| R | Measured on the rendered page, `docs/ui-audit/tools/shots.mjs` at 1440x900 |
| I | Impeccable (`impeccable detect`, and its audit and critique checklists) |
| D | Dashboard Design skills (`dashboard-review`, `data-display` checklists) |

A note on the brief's pixel figures. They match the code once multiplied by 1.25 (Windows display scaling): the
"66 px" row is 53 CSS px, the "50 px" input is 40–43, the "32 px" H1 is 26. This file uses CSS pixels.

---

## P2 · Copy and separators

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P2.1 | 122 uses in 29 files; worst: `fee-collection/[enrolmentId]/page.tsx` (20), `students/page.tsx` (18), `masters/fees/page.tsx` (10), `fee-collection/page.tsx` (8), `allocate/page.tsx` (7) | all | The middle dot `·` is the app's only separator. It does six different jobs (rows P2.1a–f). | One rule: a dot only between two short facts of the same kind in a metadata line. Never in a title, a label, a control or a value. | High | S, M |
| P2.1a | `collect/page.tsx:29`; `allocate/page.tsx:42`; `dashboard/page.tsx:97, 118, 125, 142`; `masters/(setup)/page.tsx:196`; `masters/fees/page.tsx:180, 254, 357`; `grades/page.tsx:21`; `staff-members/page.tsx:26`; `RecordSections.tsx:172`; `fee-collection/[enrolmentId]/page.tsx:258, 476` | several | Dot joins data into **titles**: "Collect fee · Bilal Sample · RZ-2027-005", "Approved, no division yet · 3", "Raiz Global · AY 2027-2028 · AED per grade", "Previous school · medical · residence", "Refund · {name} · Term 2". | Titles are noun phrases. The subject goes in the page header; a count goes in a count badge: "Unallocated (3)". | High | M |
| P2.1b | `students/page.tsx:171, 137, 360`; `payments/page.tsx:92`; `StudentFind.tsx:76`; `masters/(setup)/page.tsx:216, 219`; `ConfirmFields.tsx:28`; `applications/[id]/page.tsx:85` | several | Dot joins **two fields into one label**: "Grade · division", "Grade · div.", "Bank · account name", "Account no. · IBAN", "Program · grade". | One label, one value. Split into two columns or two fields. | High | M |
| P2.1c | `submissions/page.tsx:106, 115, 120`; `students/page.tsx:129, 138, 146`; `fee-collection/page.tsx:91, 100, 108, 116, 122`; `payments/page.tsx:53, 61` | filters | Dot builds the **default option of every filter**: "Institution · all mine", "Type · all", "Sibling · any", "Payment · all", "Taken by · all". The filter has no visible label; the option text is the label. | A visible label on the control and plain options: "All institutions", "All types". | High | M |
| P2.1d | `allocate/page.tsx:74, 111, 114`; `divisions/page.tsx:265`; `lib/applications/labels.ts:15`; `students/page.tsx:192, 262, 331`; `applications/[id]/header.tsx:38`; `fees/page.tsx:197, 324`; `fee-collection/[enrolmentId]/page.tsx:114, 117, 205-206, 348, 379, 406, 493, 510, 513`; `CollectForm.tsx:125-126`; `StudentFind.tsx:57`; `FeeLinesForm.tsx:163, 259`; `SiblingCheck.tsx:101` | several | Dot joins **values of different kinds**: "3-A · 2/25", "Baniyas · 330", "25 · 2 allocated", "One-time · Term 1", "1,577 · 2,102 · 1,576", "Term 1 500 · Term 2 200", "Cancelled · {no.} · {reason}", "Term 1 · pending 2,700 · due 1 Sep 2027". | Each value gets its own cell, with its own label or unit. | High | M |
| P2.1e | `fee-collection/page.tsx:140` | `/fee-collection` | Dot joins a **tab and its count**: "Pending · 12". Submissions shows the same thing as a count pill (`submissions/page.tsx:95`), Allocate in the card title. Three count styles. | One count badge component. | Med | M |
| P2.1f | `students/page.tsx:306-316`; `masters/fees/page.tsx:29, 276, 325`; `staff-members/page.tsx:34` | several | Dot as "or" and "and": "Approved · Needs info · Rejected", "All · new admissions only", "30% · 40% · 30%", "· inactive". | Words or separate cells; "Inactive" as a tag. | Med | M |
| P2.2 | `allocate/page.tsx:104`; `divisions/page.tsx:245`; `fees/page.tsx:369`; `letter/page.tsx:116`; `divisions/[id]/cards/page.tsx:112` | 5 screens | The gear glyph "⚙" opens five note boxes. `docs/design-system.md:83` prescribes it. | Remove with the boxes (P1). | High | S, M |
| P2.3 | `header.tsx:66, 70` ("Continue to fees →"); `fees/page.tsx:63` ("← Details"); `fees/page.tsx:87`, `lib/workflows/fees.ts:25` ("Masters → Fees"); `fees/page.tsx:377`, `allocate/page.tsx:104`, `divisions/page.tsx:245` ("status → Enrolled"); `activity/page.tsx:31`, `fee-collection/[enrolmentId]/page.tsx:464` (old → new); `students/page.tsx:59` | several | The arrow "→" as button decoration, as a path, as "becomes", and as a table column. | Buttons: a drawn chevron icon after the label, or none. Paths: a link. Changes: "From / To" columns. | Med | S |
| P2.4 | `fees/page.tsx:249` ("✕" as the label of a checkbox column); `FeeLinesForm.tsx:181` ("↺" as a button's text); `SiblingCheck.tsx:74` ("🔍" in a placeholder); `fees/page.tsx:23, 275`, `masters/fees/page.tsx:27, 280, 298, 337, 367` ("Monthly × 10") | several | Typed glyphs and one emoji used as icons. `lucide-react` is installed and used for only 7 icons. | Drawn icons with an accessible name. "Monthly (10 months)". | Med | S, M |
| P2.5 | `submissions/page.tsx:75`; `masters/(setup)/page.tsx:92`; `divisions/page.tsx:150`; `fees/page.tsx:256`; `FeeLinesForm.tsx:232, 318`; `masters/fees/page.tsx:288` | several | "+" typed in front of every add action: "+ Manual entry", "+ Institution", "+ New division in GRADE-3", "+ Add fee", "+ New fee type". Three of them are `<details>` summaries or a purple `h3`, not buttons. | A button with a plus icon: "Add institution". | Low | M |
| P2.6 | `allocate/page.tsx:35, 42`; `divisions/page.tsx:179`; `fees/page.tsx:163, 287, 405`; `masters/fees/page.tsx:428`; `dashboard/page.tsx:118, 125, 142`; `students/page.tsx:108`; `divisions/[id]/cards/page.tsx:42` | several | **Sentence titles**: "Waiting for a division", "Approved, no division yet", "Aisha's fees" (built from the first word of the name, `fees/page.tsx:44`), "Tuition worked out", "Changing Aisha's fees changes Aisha only", "How the sibling discount works in your sheet", "Submitted · awaiting approval", "Students & status", "ID card & OT card". | Noun titles: "Unallocated students", "Fee lines", "Tuition breakdown", "Students", "Cards". | High | M |
| P2.7 | `collect/page.tsx:23` + `:29`; `allocate/page.tsx:35` + `:42`; `masters/(setup)/layout.tsx:9` + `page.tsx:60`; `staff/page.tsx:41`; `years/page.tsx:15`; `fee-collection/[enrolmentId]/page.tsx:172` + `:174`; `divisions/page.tsx:64` + `:103` | several | **The title said twice**: H1 "Collect fee" then card "Collect fee · …"; H1 "Waiting for a division" then card "Approved, no division yet"; tab "Institutions" then card "Institutions"; tab "Staff access" then card "Staff access"; tab "Academic years" then card "Academic years"; a breadcrumb ending in the student's name directly above an H1 that is the student's name. | One title per level. A card inside a single-purpose page needs no title. | High | M |
| P2.8 | `lib/actions/collection.ts:35` | `/fee-collection/[id]/collect` | The refusal **"Set the TRN on screen 10 first."** "Screen 10" is the wireframe's number for Masters. An accountant has no way to know that. | "Add the institution's TRN in Masters before taking payments." with a link. | High | M |
| P2.9 | `CollectForm.tsx:151` ("is refused"); `submissions/page.tsx:106`, `students/page.tsx:129`, `fee-collection/page.tsx:91` ("all mine"); `masters/(setup)/page.tsx:112, 205, 214` ("first number 1"); `CollectForm.tsx:100, 113`; `dashboard/page.tsx:127`, `fees/page.tsx:377` ("step 3 queue"); `masters/(setup)/page.tsx:128, 186` ("Switch on to add…", "switch it on, fill + Program"); `CollectForm.tsx:132` ("clears it"); `SiblingCheck.tsx:42` ("Parent says:"); `SiblingCheck.tsx:118` ("Verified: apply 10%"); `fees/page.tsx:175` ("Letter prints"); `fees/page.tsx:269, 272` ("Name of a one-off fee", "A one-off fee is charged"); `set-password/form.tsx:23` ("The same password again") | several | **System voice**: the copy describes the mechanism instead of naming the thing. | Product voice: "All institutions", "Starts at 1", "Required", "Confirm password", "Sibling claim", "Verify (10% off)", "On the letter". | Med | M |
| P2.10 | `masters/fees/page.tsx:428, 455` ("your sheet", "your GRADE quote sheet"); `students/page.tsx:297` ("the client's “update student status”") | 2 screens | Copy written **to the client** about the build, left in the product. | Delete (P1 rows 32 and 108). | High | M |
| P2.11 | `FlagTags.tsx:14`; `students/page.tsx:192`; `fee-collection/[enrolmentId]/page.tsx:206`; `FeeLinesForm.tsx:371`; `masters/(setup)/page.tsx:80` ("main"); `payments/page.tsx:80` ("refunds 1,200") | several | Lower-case one-word values and labels: "none", "main", "refunds". | Sentence case everywhere; an empty value is the one empty mark (P3.6). | Low | M |
| P2.12 | see the table below | all | **One concept, several names.** | One term per concept, in a short glossary the redesign follows. | High | M |

### P2.12 · Terminology

| Concept | Names in the UI | Where |
|---|---|---|
| How money was paid | "Mode"; "Paid back by"; and "Payment" for a filter that is really payment *status* | `CollectForm.tsx:72`, `payments/page.tsx:52, 94`, `fee-collection/[enrolmentId]/page.tsx:324`; `MoneyBack.tsx:120`; `fee-collection/page.tsx:115` |
| Bank payment | "Account transfer" only. "Bank transfer", the usual term, appears nowhere; Masters calls the same account "Bank" | `lib/documents/receipt.ts:23`; `masters/(setup)/page.tsx:274` |
| The `/allocate` screen | "To allocate" (sidebar, super admin); "Submissions" (sidebar, coordinator); "Waiting for a division" (H1); "Approved, no division yet" (card); "Approved · awaiting division" (dashboard); "step 3 queue" | `app/(staff)/layout.tsx:16`; `allocate/page.tsx:35, 42`; `dashboard/page.tsx:125, 127` |
| Two different screens called "Students" | sidebar link to `/students` and sidebar link to `/fee-collection`; the first one's H1 is "Students & status" | `app/(staff)/layout.tsx:19, 22`; `students/page.tsx:108` |
| Three things called "Fees" | the sidebar link and H1 of `/masters/fees`; the tab of an application; the button "Open fees" (fee collection). The copy calls the first one "the fee structure" | `layout.tsx:21`, `masters/fees/page.tsx:133`; `header.tsx:91`; `header.tsx:62`; `fees/page.tsx:371, 407` |
| Admission type | "New" / "Re-reg"; "New admission" / "Re-registration"; "new" / "re-registration" | `dashboard/page.tsx:162`, `submissions/page.tsx:176`, `allocate/page.tsx:64`, `divisions/page.tsx:211`, `students/page.tsx:194`; `header.tsx:40`, `applications/[id]/page.tsx:88`, `fee-collection/[enrolmentId]/page.tsx:25`; `fees/page.tsx:294`, `masters/fees/page.tsx:120, 125` |
| Admission number | "Adm. no." (8 table headers); "Admission number"; "admission no."; "Existing admission number" | tables; `ConfirmFields.tsx:68`; `submissions/page.tsx:129`; `AdmissionForm.tsx:228` |
| The school unit | "Institution"; "centre"; "Raiz institution" | everywhere; `divisions/page.tsx:99`, `masters/fees/page.tsx:148, 381`, `lib/workflows/masters.ts:411`; `AdmissionForm.tsx:234` |
| Money still owed | "Pending" (column, term, tab); "Due now"; "Still to come"; "year balance"; "balance left"; "Nothing left to pay"; "pending 2,700" | `StudentFind.tsx:80`; `fee-collection/[enrolmentId]/page.tsx:222, 244, 246, 193`; `CollectForm.tsx:125, 146, 151` |
| Paid in full | "Fully paid" (tab, filter); "Paid" (chip) | `fee-collection/page.tsx:19, 118`; `lib/fees/terms.ts:86` |
| No photo | "Photo missing" (flag); "Photo pending" (chip); "Photo uploaded: No" (check) | `lib/applications/flags.ts:6`; `divisions/page.tsx:320`, `students/page.tsx:344`; `lib/applications/checks.ts:37` |
| Transport | "Transport"; "Transportation required?"; "Transportation fee"; "Transport zones" | `submissions/page.tsx:151`; `AdmissionForm.tsx:373`; `FeeLinesForm.tsx:246`; `masters/fees/page.tsx:357` |
| History | "Activity log" (tab); "Activity" (card). "Payments log" (page); "Payments" (card) | `header.tsx:93`; `fee-collection/[enrolmentId]/page.tsx:447, 316` |
| Receipt number | "Receipt no."; "No." | `fee-collection/[enrolmentId]/page.tsx:323`; `payments/page.tsx:89` |
| Leaving without saving | "Cancel" (button); "Cancel" (text link); "Back"; "Done"; "Do not add"; "Back to fees"; "← Details" | `LockSection.tsx:159`; `CollectForm.tsx:157`, `MoneyBack.tsx:162`; `MoneyBack.tsx:44, 205`; `Dialog.tsx:31`; `FeeLinesForm.tsx:309`; `statement/page.tsx:42`; `fees/page.tsx:63` |
| "Cancel" with two meanings | leave the form (above) and void a receipt ("Cancel" red link, "Cancel receipt") | `fee-collection/[enrolmentId]/page.tsx:371`; `MoneyBack.tsx:183` |

---

## P3 · Raw values without a formatting layer

Formatters that exist: `formatAed`, `formatFils`, `formatDate`, `formatDateTime` (`lib/format.ts`); label maps for
status, role, payment mode and flags. There is none for grade, admission type, academic year, seats, empty values,
phone, TRN or the number templates (`00-inventory.md` §3).

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P3.1 | 37 render lines in 20 files (35 listed in `05-instances.md` §9, plus `applications/[id]/header.tsx:38` and `program-catalogue.tsx:47`); e.g. `submissions/page.tsx:177`, `dashboard/page.tsx:163`, `allocate/page.tsx:61, 86`, `divisions/page.tsx:80, 103, 150`, `students/page.tsx:192, 331`, `fee-collection/[enrolmentId]/page.tsx:177`, `StudentFind.tsx:57, 94`, `payments/page.tsx:113`, `masters/fees/page.tsx:192`, `ConfirmFields.tsx:32`, `AdmissionForm.tsx:195` | all lists | **Grade names as stored**: `GRADE-3`, `KG-1`, `PRE-KG`, and built strings "Create a GRADE-3 division", "GRADE-3 divisions", "GRADE-3 · A". No formatter exists. The name is master data (`grade.name`), not a code enum. | A display formatter `formatGrade`: "Grade 3", "KG 1", "Pre-KG"; a class is "Grade 3 A". (Renaming the master data instead touches printed documents: `06-out-of-scope.md`.) | High | M |
| P3.2 | `masters/(setup)/page.tsx:112, 205, 214` | `/masters` | **Templates shown as the value**: `RZ-{YYYY}-{NNN}, first number 1`, `RLC-T{T}-{YYYY}-{NNNN}, first number 1`, `RZG-CN-{YYYY}-{NNNN}, first number 1`. The useful fact ("Next: RLC-T1-2027-0006") is the muted second line, and the credit note has no "Next" at all. | Lead with the next real number; show the template small and monospaced under it. | High | M |
| P3.3 | `lib/format.ts:4`; 71 render lines use it | all money | **Money has no currency.** `formatAed(2700)` gives "2,700". "AED" appears only in five field labels, in discount strings ("10% + AED 100") and in one card title. Not on: the Pending column (`StudentFind.tsx:100`), the term and year tiles (`fee-collection/[enrolmentId]/page.tsx:216, 239`), the payments totals (`payments/page.tsx:74, 79`), the split on Collect fee (`CollectForm.tsx:125-138, 151`), the Fee column on Students (`students/page.tsx:196`). | One money component: currency code in the column header or as a small prefix, figures right-aligned in tabular digits. Decimals: see `06-out-of-scope.md` (the product rule is whole dirhams). | High | M, D |
| P3.4 | `masters/fees/page.tsx:26`; `students/page.tsx:196`; `StudentFind.tsx:58, 100` | 3 screens | Four places **bypass** `formatAed` with their own `toLocaleString("en-US")`. Three more aliases exist (`aed` in `fees/page.tsx:18` and `CorrectSection.tsx:5`, `Intl.NumberFormat` in `lib/fees/index.ts:26`). | Everything through the one money component. | Med | S |
| P3.5 | `lib/applications/labels.ts:15` → `submissions/page.tsx:179` | `/submissions` | Transport cell **"Baniyas · 330"**: an area and an unformatted monthly amount with no unit, in a text column. | Area only; the rate belongs to the fees. Or two columns. | Med | M |
| P3.6 | `fee-collection/[enrolmentId]/page.tsx:121-123, 137-139`; `FeeLinesForm.tsx:189, 217` | `/fee-collection/[id]` | One-time amounts and **term totals are centred** under the month columns (`text-center` across a `colSpan`), while the month figures above and beside them are right-aligned. Totals do not line up with what they add. | Right-align every figure in the grid. | High | M, D |
| P3.7 | `app/globals.css:190-193`; `app/layout.tsx:6-10` | all tables | `td` asks for `tabular-nums`, but Poppins as loaded from Google Fonts has no tabular figures, so the rule has no effect: a "1" is narrower than an "8" and columns of amounts do not align digit by digit. (The PDFs already needed a separate "Poppins Tabular" build for this: `docs/status.md`, the documents' redesign.) | A data typeface with real tabular figures for numbers (P4.1). | High | C, R |
| P3.8 | `fee-collection/[enrolmentId]/page.tsx:216, 239`; `payments/page.tsx:74, 79`; `dashboard/page.tsx:39` (has `tnum`) | tiles | The large figures outside tables (term tiles, year tile, payment totals) do not even ask for tabular figures. | Same money component. | Med | S |
| P3.9 | `allocate/page.tsx:74`; `allocate/page.tsx:114`; `divisions/page.tsx:265` | `/allocate`, `/divisions` | **Seats as a fraction**: "3-A · 2/25", "· 2/25 full", "25 · 2 allocated". "2/25" reads as a date. Divisions shows the same two numbers properly as two columns (`divisions/page.tsx:122-123`). | "2 of 25 seats"; "Full" as a tag. | High | M |
| P3.10 | `masters/(setup)/page.tsx:201, 220`; `RecordSections.tsx:96-97, 128, 137-138`; `fee-collection/[enrolmentId]/page.tsx:205` | several | **Long numbers ungrouped**: TRN as 15 digits, bank account number, phone as `+971500000000`, Emirates ID as typed. The IBAN is the one exception, grouped in fours (`:220`). | Group for reading: `100 0000 0000 0003`, `+971 50 000 0000`, `784-2019-1234567-1`. | Med | M |
| P3.11 | `masters/(setup)/years/page.tsx:32-33` | `/masters/years` | **ISO dates as stored**: "2027-04-01" in the Starts and Ends columns. Every other date uses `formatDate` ("1 Apr 2027"). | `formatDate`. | Med | M |
| P3.12 | 12 native date inputs: `CollectForm.tsx:62`, `MoneyBack.tsx:110`, `payments/page.tsx:46, 50`, `students/page.tsx:286`, `ConfirmFields.tsx:94`, `RecordSections.tsx:146, 160`, `years/page.tsx:59, 68, 89, 92` | forms | The browser's date control shows the **operating system's format** ("30-11-2026" here, "11/30/2026" on a US machine) next to text that says "30 Nov 2026". Two date formats on one screen, and the format changes per PC. | One date field that displays "30 Nov 2026". | High | S, M |
| P3.13 | with the en dash: `allocate/page.tsx:38`, `dashboard/page.tsx:97`, `divisions/page.tsx:88`, `cards/page.tsx:44`, `apply/page.tsx:14`; without: `students/page.tsx:113, 262`, `fee-collection/page.tsx:85`, `fee-collection/[enrolmentId]/page.tsx:179`, `masters/fees/page.tsx:142, 180`, `years/page.tsx:31` | several | **Academic year two ways**: "AY 2027–2028" and "AY 2027-2028", the conversion retyped inline 5 times. | `formatYear`. | Low | M |
| P3.14 | `FlagTags.tsx:14` ("none") beside `submissions/page.tsx:173` and `labels.ts:11, 15` ("—") in the same row; `students/page.tsx:192` (an amber chip reading "none" for no division) beside `:194, 196` ("—"); `CardView.tsx:7` ("–"); `masters/(setup)/page.tsx:28` ("Not uploaded yet"); `fees/page.tsx:58` ("No claim"); `lib/applications/checks.ts:29, 35` ("Not given", "None"); blank cells in `fee-collection/[enrolmentId]/page.tsx:122, 127` and `payments/page.tsx:118, 120`; "Not assigned" as an amber chip (`divisions/page.tsx:121, 260`) and as plain text (`print/divisions/[id]/page.tsx:23`) | several | **Nine ways to show "nothing"**, two of them in the same table row. "No division" and "Not assigned" are drawn as amber warning chips. | One muted "—" for an empty value. A missing thing that needs action is a status, not an empty value. | Med | M |
| P3.15 | `fees/page.tsx:28`; `fee-collection/[enrolmentId]/page.tsx:154`; `lib/fees/index.ts:178` | fees | The discount text "10% + AED 100" is assembled three times. | One formatter. | Low | M |
| P3.16 | `dashboard/page.tsx:88` | `/dashboard` | The page's H1 is the **role name** ("Super Admin"), not a page title. | "Dashboard"; the role is already in the sidebar footer. | Med | M |

---

## P4 · Typography

### The type scale in use

Class counts from `tools/scan.mjs`; sizes as the theme resolves them. The share of rendered text per size is in
`04-summary.md` once measured.

| Size | Class or rule | Uses | Used for |
|---|---|---|---|
| 10 px | `text-[10px]` | 8 | document previews (letter, cards) only |
| 13 px | `text-xs` (re-defined, `globals.css:13`); `th` (`globals.css:163`) | 68 + every table header | hints, chips, labels of read-only values, table headers |
| 14 px | `text-sm` | 140 | tables, form labels, card bodies, notes, buttons |
| 15 px | body (`globals.css:123`); `text-[0.9375rem]` ×2 | default | read-only values, subtitles, anything unclassed |
| 16 px | `text-base` ×13; every input, select, textarea (`globals.css:143`) | 13 + every control | card titles (600), input text, large buttons |
| 18 px | `text-lg` | 6 | dialog title, parent-form section titles |
| 20 px | `text-xl` | 2 | the opened student's name (`students/page.tsx:328`) |
| 24 → 26 px | `text-2xl sm:text-[1.625rem]` | 15 (typed by hand in 15 files) | every H1 |
| 30 px | `text-3xl` | 3 | dashboard counters, parent form H1 |

Weights: `font-medium` 117, `font-semibold` 53, `font-normal` 15; 700 is loaded but used only by 14 `<b>` / `<strong>`
tags. Line heights: body 1.55, headings 1.25, `text-xs` 1.4, `text-sm` 1.43; `leading-*` appears once. Letter spacing:
`tracking-wide` ×3, `tracking-[0.12em]` ×1.

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P4.1 | `app/layout.tsx:6-10`; `globals.css:8-9` | all | **Poppins everywhere**, including 14 px table cells. It is a geometric display face: wide letters (names and grades wrap in 11-column tables), a heavy 500, no tabular figures (P3.7). | Keep Poppins where the brand shows (sign-in, the parent form's title, printed documents). Use a UI face with tabular figures for the staff portal's data (Inter or the system UI font). An owner decision of 19 Nov 2026 chose Poppins: `06-out-of-scope.md`. | High | M, C |
| P4.2 | `globals.css:123, 143, 163`; `Card.tsx:17`; `Field.tsx:15-16`; `RecordSections.tsx:19-20` | all | **Four sizes inside three pixels** carry all the hierarchy under the H1: 16 (card title), 15 (body, values), 14 (tables, labels), 13 (hints, headers). The steps are too small to see, so everything reads as one level. | A dense scale with visible steps: 12 (meta), 13 (table, label, control), 14 (body), 16 (section title), 20 (page title). | High | S, C |
| P4.3 | `globals.css:136-145` | all forms | **Input text (16 px) is larger than its label (14 px), than body text (15 px) and than table text (14 px).** The comment gives the reason: "no zoom on focus on an iPhone". A phone rule sizes every control of a desktop back office. | 13–14 px controls for the staff portal; keep 16 px on the parent form. | High | M |
| P4.4 | 117 uses of `font-medium`; `Field.tsx:16`, `RecordSections.tsx:20`, `StatusBadge.tsx:28, 36`, `button.tsx:11`, first cells of tables | all | **Medium (500) is the default emphasis**: labels, values, names, buttons, chips, tabs, links. In forms the label (14 px, 500) is heavier than the value typed under it (16 px, 400); in read-only cards both label and value are near the same size. | Labels 12–13 px regular muted; values regular ink; 600 only for titles and totals. | High | S |
| P4.5 | the 15 files in `05-instances.md` ("H1 class") | all | The H1 is a hand-typed class string (`text-2xl font-semibold sm:text-[1.625rem]`) repeated in **15 files**, with an off-scale size. | One `PageHeader`. | Med | S |
| P4.6 | `dashboard/page.tsx:96` (14 px muted); `Card.tsx:17` (16 px); `students/page.tsx:328` (20 px); `LetterView.tsx:48` | several | `h2` has **four looks**; `h3` appears once as a purple "+ New fee type" (`masters/fees/page.tsx:288`). | Heading level maps to one style. | Low | M |
| P4.7 | `text-[0.9375rem]`: `RecordSections.tsx:26`, `divisions/page.tsx:257`; `text-[1.625rem]` ×15; `text-[10px]` ×8 | several | **Off-scale sizes**: 25 arbitrary font sizes. | Scale tokens only. | Low | S |
| P4.8 | `globals.css:124` | all | Body line-height 1.55 on 15 px text is reading-prose leading; in tables and forms it adds height to every row and control (an input is 16 x 1.55 + padding = 43 px). | 1.4–1.45 for UI text. | Med | C |

---

## P5 · Surfaces, shape, spacing

### Card and panel variants

Sixteen ways to draw the same white rounded bordered box (all `rounded-xl border bg-card`, differing in padding,
title and extras):

| # | Variant | Where | Uses |
|---|---|---|---|
| 1 | `Card` (p-5, 16 px title) | `components/Card.tsx:16` | 25 |
| 2 | `LockSection` (same box, title row with the switch) | `components/LockSection.tsx:128` | 23 |
| 3 | Dashboard card (no padding, own title string) | `dashboard/page.tsx:46-47` | 3 |
| 4 | Counter with a 4 px coloured left edge | `dashboard/page.tsx:36` | 4 |
| 5 | Term and year tiles (p-5; the year tile `bg-muted/40`) | `fee-collection/[enrolmentId]/page.tsx:46, 237` | 4 |
| 6 | Payment total tiles (px-4 py-2) | `payments/page.tsx:72, 77` | 6 |
| 7 | List wrapper (two class strings) | `submissions/page.tsx:135`; `students/page.tsx:164`, `payments/page.tsx:84`, `StudentFind.tsx:69` | 4 |
| 8 | Activity item (px-5 py-4) | `activity/page.tsx:16` | per entry |
| 9 | Letter empty panel | `letter/page.tsx:14` | 1 |
| 10 | Parent form section (p-4 / p-6, green dot) | `AdmissionForm.tsx:57` | 6 |
| 11 | Dialog (p-5, shadow-xl) | `Dialog.tsx:23` | 4 |
| 12 | Pop-over under a button (p-4, shadow-lg) | `ReasonAction.tsx:27` | 2 |
| 13 | Dashed purple note (three paddings) | `allocate/page.tsx:103`, `divisions/page.tsx:244`, `fees/page.tsx:366`, `letter/page.tsx:115`, `cards/page.tsx:111` | 5 |
| 14 | Tinted boxes: amber, green, red, and the overpaid box | `fees/page.tsx:26, 386`; `masters/fees/page.tsx:425`; `LockSection.tsx:111, 167`; `fee-collection/[enrolmentId]/page.tsx:254` | 20+ |
| 15 | Document sheets (white, one with a shadow) | `LetterView.tsx:30`, `TermStatementSheet.tsx:21`, `CardView.tsx:33` | 3 |
| 16 | Confirmation card (p-6 / p-8) | `apply/done/page.tsx:11` | 1 |

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P5.1 | `Card.tsx:16`; `LockSection.tsx:128`; the 16 variants above; `docs/design-system.md:147` ("every list in a card") | all | **Every region is the same box**: white, 1 px `#e2dcea` border, 16.8 px radius, 20 px padding, on a `#f7f5fa` page. The card is 1.08:1 against the page and its border 1.34:1 against the card, so the only thing separating regions is a faint line. Nothing is primary: the fee table, a rules note and a filter result look identical. | Three surface levels: the page (plain), sections (a title and a rule, no box), and raised surfaces only for what floats (dialogs, menus). Boxes only where content needs grouping. | High | S, C |
| P5.2 | `globals.css:85` (`--radius: 0.75rem`), `:75-81` | all | **One large radius drives everything**: `rounded-md` 9.6 px, `rounded-lg` 12 px, `rounded-xl` 16.8 px. A 12 px radius on a 32–40 px control, and 9.6 px on a 22 px chip, are close to pills. Uses: `rounded-lg` 49, `rounded-xl` 26, `rounded-full` 12, `rounded-md` 10. | Radius scale 4 / 6 / 8: controls and chips 6, cards 8, pills only for status badges. | High | S, C |
| P5.3 | `globals.css:136-145`; `Field.tsx:3`; `AdmissionForm.tsx:9`; `login/page.tsx:21`; `button.tsx:23-26` | all forms | **Control heights**: 43 px (`inputClass`), 40 px (filters, `sel`; default buttons), 47 px (parent form and sign-in), 44 px (`lg` buttons), 36 px (the lock switch), 32 px (`sm` buttons). `min-height: 2.5rem` is forced on every input globally, so even the small amount boxes in the fee grid (`FeeLinesForm.tsx:171`, classed `py-1!`) are 40 px. | Staff controls 32 px (dense) and 36 px (default); 44 px only on the parent form. | High | C, R |
| P5.4 | padding and gap counts in `05-instances.md` | all | **Spacing has no scale**: 52 different padding utilities; half-steps (`1.5`, `2.5`, `3.5`, `0.5`) are used 120 times across padding, gap and margin (`py-1.5` alone 42). Section gap is `gap-5` (20 px) 36 times and card padding is `p-5` (20 px): the space between cards equals the space inside them, so grouping is not visible. | A 4 px scale (4, 8, 12, 16, 24, 32): inner 12–16, between sections 24–32. | Med | S |
| P5.5 | `submissions/page.tsx:137` (`px-2`); `dashboard/page.tsx:144`, `students/page.tsx:165`, `payments/page.tsx:85`, `StudentFind.tsx:70` (`px-2.5`); `fees/page.tsx:333`, `CorrectSection.tsx:12` (`px-1.5`); `masters/fees/page.tsx:37` (`px-2`); hand-typed `py-1.5 pr-3` on 40+ cells in `fee-collection/[enrolmentId]/page.tsx`, `FeeLinesForm.tsx`, `CollectForm.tsx`; global `0.625rem 0.75rem` | all tables | **Five table densities**, each a per-table override of the global cell padding. | One table component with two densities. | Med | S |
| P5.6 | `Dialog.tsx:23` (xl); `ReasonAction.tsx:27` (lg); `StudentFind.tsx:50` (md); `LetterView.tsx:30` (sm) | 4 | **Four shadows for four overlays**, no elevation scale. | Two: menu, dialog. | Low | S |
| P5.7 | `globals.css:63-73, 86, 94-101` | all | **Every neutral is tinted purple**: the page `#f7f5fa`, muted fills `#f1edf6`, borders `#e2dcea`, greys at hue 300. With the purple sidebar and purple actions, the whole screen is one hue. | Neutral greys for the page, lines and text; purple only for brand and primary actions (P6.5). | High | C |
| P5.8 | `app/(staff)/layout.tsx:47-48` | all staff pages | One content width for everything: `max-w-7xl` (1,280 px). Forms and settings stretch to it: on Collect fee the Amount field is about 540 px wide for a 7-digit number. | Per-template widths: lists full, forms about 720, settings about 960. | Med | M, R |

---

## P6 · Colour and status semantics

### Every badge, chip and pill

| Component | Shape | Value | Colour | Where |
|---|---|---|---|---|
| `StatusBadge` | pill with a leading dot | Submitted | purple (the brand purple family) | `StatusBadge.tsx:4-14` |
| | | Needs info | amber | |
| | | Approved | green | |
| | | Active (student) | green | |
| | | Enrolled | blue | |
| | | Completed | grey | |
| | | Alumni (student) | grey | |
| | | Rejected | red | |
| | | Withdrawn (enrolment and student) | red | |
| `FlagTags` | rounded chip | Sibling to verify, Photo missing | amber | `FlagTags.tsx:4-11` |
| | | Emirates ID expired, Possible duplicate | red | |
| `TermChip` | rounded chip | Paid | green | `StudentFind.tsx:21-22` |
| | | Part paid | amber | |
| | | Unpaid | red | |
| | | Overpaid | blue | |
| | | Not due, — | grey | |
| `chip()` | rounded chip | Not assigned, Photo pending, Photo missing, "none" (no division) | amber | `divisions/page.tsx:121, 260, 320`; `students/page.tsx:28, 192, 344`; `applications/[id]/page.tsx:126` |
| | | Generated, "{n} generated", Current, Sibling verified | green | `cards/page.tsx:82, 86`; `divisions/page.tsx:322`; `years/page.tsx:34`; `header.tsx:41` |
| `tag()` | rounded chip | Unique, Valid, Generated, Pass | green | `applications/[id]/page.tsx:94`; `RecordSections.tsx:133`; `letter/page.tsx:61` |
| | | Taken, Expired, Cancelled | red | `payments/page.tsx:107` |
| `SiblingCheck` own class | rounded chip | Active / Not active | green / grey | `SiblingCheck.tsx:10, 105-109` |
| hand-written | grey pill | New, Re-reg | grey | `allocate/page.tsx:63`; `divisions/page.tsx:210` |
| hand-written | grey pill | institution, admission type, "AY 2027–2028", grade names, tab counts | grey | `header.tsx:13`; `allocate/page.tsx:37`; `divisions/page.tsx:87`; `grades/page.tsx:28`; `submissions/page.tsx:95` |
| hand-written | grey rounded chip | admission no., grade, institution, year | grey | `fee-collection/[enrolmentId]/page.tsx:26` |
| plain text | none | Verified, Not eligible, Claimed (sibling) | none | `lib/applications/labels.ts:4-11` → `submissions/page.tsx:178` |

### Colours shared across meanings

| Colour | Means, at the same time |
|---|---|
| Red | Rejected (the office refused) · Withdrawn (the family left) · Unpaid (nothing wrong yet) · a flag to act on · Expired · Taken · Cancelled · a form error · a destructive button |
| Amber | Needs info · Part paid · flags to look at · Not assigned · Photo pending · no division · every warning banner · the "Overpaid" box (`fee-collection/[enrolmentId]/page.tsx:254`) · the notice after a save (`LockSection.tsx:167`) |
| Green | Approved (a middle step) · Active · Paid · Generated · Current · Verified · Unique · Valid · success text · the sibling example box (`masters/fees/page.tsx:425`) |
| Blue | Enrolled · Overpaid |
| Purple | Submitted · primary buttons · links · the current tab · the focus ring · the selected table row (4 files) · an unlocked card · the dashed notes · the "On Approve" title |
| Grey | Completed · Alumni · Not due · Not active · type pills · fact pills · counts · disabled tabs |

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P6.1 | `StatusBadge.tsx:10-11` | all lists | **Rejected and Withdrawn are both red.** A withdrawal is a family's choice, not a refusal or an error. | Withdrawn neutral grey; red only for Rejected and for errors. | High | M |
| P6.2 | `StatusBadge.tsx:7-9` | all lists | **The end of the journey is unclear.** The middle step (Approved) is green, the goal (Enrolled) is blue, the finished state (Completed) is grey. On Students the two status columns sit side by side: "Enrolled" blue beside "Active" green; "Approved" green beside "Active" green. | A lifecycle scale: in progress (neutral or blue), needs action (amber), done and good (green) for Enrolled, closed (grey) for Completed and Withdrawn, refused (red). | High | M |
| P6.3 | `StatusBadge.tsx:38` | all lists | **Every badge has a leading dot** in its own colour. With a tinted pill and coloured text the dot is a third signal for the same thing. | Either dot + plain text (quiet, for dense tables) or a tinted pill; not both. | Med | M |
| P6.4 | `FlagTags.tsx:9`; `lib/applications/flags.ts:6`; `dashboard/page.tsx:165`; `submissions/page.tsx:184`; the photo input is not required (`AdmissionForm.tsx:298-305`) | `/dashboard`, `/submissions` | **"Photo missing" on almost every row.** The photo is optional on the form, so most new forms carry the amber chip: the warning column is full and stops meaning anything. Empty rows show the word "none". | In the row: a small icon with a count of open flags, the names on hover. Above the table: counts per flag. (A flag filter is a new control: `06-out-of-scope.md`.) | High | M, D |
| P6.5 | `globals.css:44-47, 86-111`; `StaffNav.tsx:36, 71, 83`; `LinkPending.tsx:20` | all | **Three brand hues compete with six status hues**: lavender page, deep-purple sidebar, purple actions, a yellow accent (current link edge, avatar, loading bar, sidebar focus ring), a green accent (form section dots, the ribbon). Purple alone carries nine meanings (table above). | Neutral page and lines. Purple for the sidebar and the one primary action. Yellow and green stay in the logo and on sign-in. | High | M, C |
| P6.6 | `lib/applications/labels.ts:4-11`; `submissions/page.tsx:178` | `/submissions` | Sibling result is **plain text**: "Verified", "Not eligible", "Claimed", "—" look alike, while "Sibling to verify" is also an amber flag two columns to the right. The same fact appears twice in a row, in two styles. | One place, with the same status treatment as everything else. | Med | M |
| P6.7 | `StudentFind.tsx:21`; `fee-collection/page.tsx` list | `/fee-collection` | **Unpaid is red.** At the start of a term every student has up to three red chips: the list is a wall of red before anything is overdue. Overpaid shares blue with Enrolled. | Unpaid neutral; red only for overdue. Overpaid its own treatment. | High | M |
| P6.8 | `dashboard/page.tsx:14-21, 36` | `/dashboard` | The four counters carry a **4 px coloured left edge**. Impeccable's detector flags it ("side-tab accent border", its most recognisable generated-UI tell). `docs/design-system.md:95` prescribes it. | Plain stat tiles: label, number, one line of context. | Med | I |
| P6.9 | `students/page.tsx:28, 192`; `divisions/page.tsx:121, 260` | `/students`, `/divisions` | "No division" is an **amber chip reading "none"**; "Not assigned" (no class teacher) is an amber chip. Empty values drawn as warnings. | Muted "—" or a quiet "Unassigned". | Med | M |
| P6.10 | scan: 1 hex in TSX (`app/layout.tsx:18`, allowed), `text-white` ×4, `bg-white` ×3 (document sheets), `text-neutral-400` ×1 (`NavTabs.tsx:12`, allowed) | all | **Hardcoded colours: effectively none.** The lint guard `scripts/design-colours.mjs` works. The colour problems are in the token choices, not in stray values. | Keep the guard. | (good) | S |
| P6.11 | `globals.css:97` | all | Helper text colour `#5f586b` is 6.3:1 on the page and 6.8:1 on white: strong enough to read as content, which is part of why helper text competes (P1). Placeholder text computes to about 3.3:1, under the 4.5:1 minimum. | Tertiary text about 4.6:1; placeholders the same. | Med | C |

---

## P7 · Tables and lists

39 `<table>` elements, no table component. Page lists: Submissions (11 columns), Students (9), Fee collection ›
Students (9), Payments log (10), Allocate (6), the dashboard queue (6).

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P7.1 | `globals.css:169-171` (cell padding 10 px top and bottom); `button.tsx:24` (`sm` = 32 px); `allocate/page.tsx:14` | all lists | **Row height.** A text-only row is 41 px. A row with the "Open" button is 53 px. A row with a select and a button (Allocate) is 61 px. A row whose flags, fee hint or name wraps is taller still. | 36–40 px rows with 13 px text; no control taller than the text line inside a row. | High | C, R |
| P7.2 | `dashboard/page.tsx:168-176`; `submissions/page.tsx:188-199`; `divisions/page.tsx:125-133`; `students/page.tsx:202-210`; `StudentFind.tsx:102-110` | 5 lists | **An outlined "Open" button on every row.** On Submissions every waiting row has a filled purple "Review" button instead: a column of primary buttons. The row itself is not clickable. | The whole row opens the record (hover state, a chevron at the end). Where a row has several actions, one menu. | High | M, D |
| P7.3 | button: the 5 lists above; link on the name: `masters/(setup)/page.tsx:72-79`, `staff/page.tsx:54-61`, `divisions/page.tsx:309-316`; primary button: `submissions/page.tsx:193` | several | **Three ways to open a row**: a button at the end, a link on the name, a primary button. | One. | Med | M |
| P7.4 | `globals.css:178-180`; 10 overrides listed in `05-instances.md` | all tables | **Every table row has a hover tint, clickable or not** (it is a global rule), and no row is clickable. Ten tables switch it off by hand with `[&_tr:hover]:bg-transparent`; the rest (fee lines, payments, read-only settings tables) highlight under the mouse and do nothing. | Hover only on rows that respond to a click. | High | M |
| P7.5 | `dashboard/page.tsx:164-166`; `submissions/page.tsx:183-185`; `FlagTags.tsx` | 2 lists | The **Flags column** repeats the same chips row after row (P6.4). | Icon and count; summary above. | High | M |
| P7.6 | `allocate/page.tsx:68-89` | `/allocate` | **Rows of one table behave differently**: some hold a select and a filled "Allocate" button (one primary button per row), others a text link "Create a GRADE-3 division". The action's result or refusal appears as text inside the cell (`ActionForm.tsx:31-40`). | One row pattern: the division select in its column, one action at the row's end; a row that cannot be allocated shows the reason in the same place. | High | M |
| P7.7 | `allocate/page.tsx:63`; `divisions/page.tsx:210`; plain text in `dashboard/page.tsx:162`, `submissions/page.tsx:176`, `students/page.tsx:194` | several | **"New" and "Re-reg" are grey pills on two screens and plain text on three.** The pills look like buttons and do nothing. | Plain text (it is a property, not a status). | Med | M |
| P7.8 | `submissions/page.tsx:140-144, 162-172, 220-229`; `divisions/page.tsx:188-190, 199-206, 226-240` | `/submissions`, `/divisions` | **The bulk bar exists but is easy to miss.** It sits under the table, after up to 1,000 rows, always visible ("With selected: [Approve]" and a sentence), with no count of what is selected. Rows that cannot be approved have a disabled checkbox and no reason. | The bar appears above the table when a row is ticked: "3 selected · Approve". A disabled checkbox explains itself on hover. | High | M, D |
| P7.9 | `lib/db/applications.ts:122` (`LIST_CAP = 1000`); `submissions/page.tsx:210-215`; `students/page.tsx:223-227` | `/submissions`, `/students` | **Lists render up to 1,000 rows on one page**, with no page controls, no row count, no sticky header. At 53 px a row that is a 53,000 px page. | Presentation: a row count ("128 forms") and a sticky header. Pages or sorting are behaviour: `06-out-of-scope.md`. | High | M, D |
| P7.10 | `submissions/page.tsx:102-134`; `students/page.tsx:126-161` vs `PickerForm` in `fee-collection/page.tsx:81`, `payments/page.tsx:43`, `divisions/page.tsx:65` | lists | **Filters work two ways**: two lists need a "Search" button after choosing; three reload on every change. None shows which filters are on, and none has "Clear". | One filter bar: applies at once, shows active filters as removable chips, one "Clear". | High | M, D |
| P7.11 | `staff/page.tsx:64-70`; `masters/(setup)/page.tsx:82-86`; `program-catalogue.tsx:44-55` | `/masters` | **Lists of names in one cell**: "Raiz Global, Raiz Learning Centre"; nine grade names in the Grades cell, in half-width cards, so they wrap over three lines. | Tags or a count ("2 institutions") with the names on hover; full-width tables. | Med | M, R |
| P7.12 | `fees/page.tsx:209, 316` (`border-t-2 … font-semibold`); `fee-collection/[enrolmentId]/page.tsx:133, 433`, `CollectForm.tsx:136`, `FeeLinesForm.tsx:213` (`border-t font-medium`); `fees/page.tsx:344` | fees | **Three styles of total row.** | One. | Low | M |
| P7.13 | `fee-collection/[enrolmentId]/page.tsx:338-353` (`<s>` cell by cell); `payments/page.tsx:102` (`line-through` on the row) | fees | **Cancelled payments are struck through**, two ways. Struck-through amounts are hard to read and easy to misread. | A "Cancelled" badge and muted text; the amount stays readable. | Med | M |
| P7.14 | `students/page.tsx:197`; `fees/page.tsx:183-185, 190-192, 347-348`; `SiblingCheck.tsx:98-103` | several | **Two-line cells**: a note under the value makes the row twice as tall. | Tooltip or a tag on the same line (P1). | Med | M |
| P7.15 | `globals.css:160-168` (filled header) vs `Card.tsx:24-25` (`[&_th]:bg-transparent`) | all | **Two table header styles**: grey fill for page lists, none inside cards. | One. | Low | M |
| P7.16 | `students/page.tsx:231-238` | `/students` | **The opened student appears under the whole list.** "Open" reloads the page and jumps to an anchor below up to 1,000 rows; the list stays above. | A detail page or a side panel (P9.4). | High | M |
| P7.17 | `divisions/page.tsx:307`; `fee-collection/[enrolmentId]/page.tsx:121, 137`; `submissions/page.tsx:179` | several | Numbers **not right-aligned**: roll numbers left; one-time amounts and term totals centred (P3.6); "Baniyas · 330" in a text column. Money columns elsewhere are right-aligned. | Right-align all numbers. | Med | M, D |
| P7.18 | `students/page.tsx:53-64`; `masters/fees/page.tsx:319-349`; `applications/[id]/page.tsx:182-200`; `cards/page.tsx:78-93` | several | **Label-value lists drawn as tables** (with the hover switched off by hand). | A description list. | Low | M |

---

## P8 · Forms

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P8.1 | `collect/page.tsx:21-40`; `CollectForm.tsx:42-160` | `/fee-collection/[id]/collect` | **Collect fee layout.** One column in a full-width card: four fields in two rows, each about 540 px wide; then a full-width table whose labels sit at the left edge and whose amounts sit at the right edge of the card, over 1,000 px apart; then the two key figures as a grey sentence; then a text link "Cancel"; then the Save button. | Two columns: the form (about 480 px) and a summary beside it that stays in view: student, due now, year balance, this payment's split, Save. | High | M, R |
| P8.2 | `CollectForm.tsx:150-152` | same | **The most important numbers are the least visible**: "Due now 0 · year balance 6,900" is 14 px grey text at the bottom. | The balance and the amount due are the largest figures on the page. | High | M |
| P8.3 | `CollectForm.tsx:153-158`; `ActionForm.tsx:26-30` | same | **Cancel is a bare text link above the primary button**; the primary button is the last element and, with the note text and the table, sits near or below the fold at 900 px. | Save and Cancel together, in the summary, always visible. | High | M, R |
| P8.4 | `CollectForm.tsx:71-87` | same | The payment mode is a row of five native radio buttons labelled "Mode", one pre-selected, with nothing marking it as a default. (Whether a default should exist is a rule question: `06-out-of-scope.md`.) | A segmented control or select labelled "Payment method"; the selected option clearly marked. | High | M |
| P8.5 | `staff/page.tsx:120-146` | `/masters/staff` | **Invite staff** is one wrapping row: email, full name (placeholders instead of labels), a role select, one checkbox per institution with no group label, then an outline "Send invite". | A form with labels: Email, Full name, Role, Institutions (a labelled group), and a primary button. | High | M, R |
| P8.6 | `Field.tsx:13-20`; `AdmissionForm.tsx:15-41`; 62 `required` attributes | all forms | **Nothing marks a field as required or optional.** `Field` has no slot for it. Required is found by pressing Save and reading the browser's own bubble ("Please fill out this field"). Optional is written into labels ad hoc: "(if known)", "(if any)", "optional; needed for Other". | `Field` gets `required` / `optional`, `hint` and `error` slots; one visual rule. | High | M |
| P8.7 | `LockSection.tsx:82` | every record (23 sections) | **Unlocking uses the browser's `confirm()` box**: an unstyled operating-system dialog titled with the site's address, on the most repeated interaction in the product. | The app's own dialog, same words. | High | M |
| P8.8 | 40 `<select>`, 12 date inputs, 17 radios, 14 checkboxes, 6 file inputs; `fees/page.tsx:255`, `divisions/page.tsx:148`, `ReasonAction.tsx:21` (`<details>` used as a disclosure, an accordion and a pop-over) | all forms | **Native controls throughout**: the browser's select arrow, date picker, radio and checkbox, at 16 px in 40 px boxes. They differ per browser and per operating system. | Styled select, date field, checkbox, radio, popover from the installed kit (Radix is already a dependency). | High | S, M |
| P8.9 | `staff/page.tsx:122-136`; filters in `submissions/page.tsx:105-132`, `students/page.tsx:128-159`; table-cell inputs in `grades/page.tsx`, `years/page.tsx`, `staff-members/page.tsx`, `program-catalogue.tsx`, `masters/fees/page.tsx` | several | **Three label patterns**: label above (most forms); placeholder as the only label (Invite staff); no visible label (filters, where the first option is the label). | Label above, always. Filters get a visible label or a labelled chip. | Med | M |
| P8.10 | filled per row: `submissions/page.tsx:193`, `allocate/page.tsx:69`; outline for a main action: `staff/page.tsx:121` ("Send invite"), `submissions/page.tsx:223` (bulk "Approve", while the single "Approve" is filled: `fees/page.tsx:67`), `masters/fees/page.tsx:148`; `MoneyBack.tsx:183` ("Cancel receipt", a destructive action, as a plain outline button); `SiblingCheck.tsx:117-122` (the two verdicts identical) | several | **Button hierarchy is not consistent.** `ActionForm` draws an outline button unless told `primary`, so several main actions are outlines, one destructive action is not red, and lists carry a filled button per row. | One primary per view; destructive actions red; per-row actions quiet. | High | M |
| P8.11 | five link styles: `CollectForm.tsx:155`, `MoneyBack.tsx:161, 204`, `fee-collection/[enrolmentId]/page.tsx:198`; `allocate/page.tsx:84`, `divisions/page.tsx:312`, `cards/page.tsx:48`; `dashboard/page.tsx:196`, `masters/(setup)/page.tsx:75, 182`, `staff/page.tsx:57`; `fee-collection/[enrolmentId]/page.tsx:360, 383, 416, 424`; `:368` (red) | several | **Text links with hand-written classes**: always underlined; underlined on hover; never underlined; purple; red. "Print term statement" is a small text link while "Collect fee" beside it is a button. | `Button variant="link"` and one link style. | Med | M |
| P8.12 | `ActionForm.tsx:31-40`; `LockSection.tsx:92-103` | all actions | **Feedback is inline text**: a refusal appears as red text to the right of the button; success as green "Done." that stays until the next action. Saving a record gives no confirmation at all: the card simply relocks. | Field errors under the field; a toast for success; a visible "Saved". | High | M |
| P8.13 | `fees/page.tsx:242-250` (a checkbox labelled "✕" means remove); `FeeLinesForm.tsx:175-182` (a button with an X that becomes "↺") | fees | **Two different controls remove a fee line** on the two fee screens; neither is a labelled "Remove". | One icon button with a tooltip and an undo state. | Med | M |
| P8.14 | `grades/page.tsx:69-82`; `years/page.tsx:79-95`; `staff-members/page.tsx:70-79`; `program-catalogue.tsx:78-83`; `masters/fees/page.tsx:407-419` | `/masters` | **Adding a row means typing into a blank last row** whose placeholder says "+ Grade", "+ Year, e.g. 2028-2029", "+ Staff member". There is no add button. | An "Add" button that appends a row. | Med | M |
| P8.15 | `masters/(setup)/page.tsx:132, 227`; `divisions/page.tsx:271`; `RecordSections.tsx:101-110` (no grid at all) vs `:143` (3 columns) | records | **Unlocked forms use whatever grid the card had**: a fixed two columns inside half-width cards (fields about 250 px), three columns for Student, one long column for Father and Mother. | Form layout rules: one column to 480 px, two above; related fields grouped. | Med | M |
| P8.16 | `submissions/new/page.tsx:20`; `AdmissionForm.tsx:9` | `/submissions/new` | Staff's manual entry reuses the **parent's phone-sized form**: 47 px controls, 16 px radios with 20 px boxes, one card per section, the parent's explanatory copy. | The same fields in the staff form style. | Med | M |
| P8.17 | `MoneyBack.tsx:13-54` (inline two-step); `LockSection.tsx:82` (browser confirm); `Dialog` from the URL (refund, cancel receipt); `ReasonAction.tsx` (pop-over); none for Approve, Allocate, bulk Approve | several | **Five confirmation patterns**, and the two heaviest actions (Approve, Allocate) have none while unlocking a card has a browser dialog. | One confirm dialog for consequential actions, showing what will happen (this is where the "On Approve" text belongs). Adding a confirmation is behaviour: `06-out-of-scope.md`. | Med | M |

---

## P9 · Layout and page templates

### Page types today

| Route | Type | Header pattern | Layout |
|---|---|---|---|
| `/dashboard` | Dashboard | H1 (role name) + subtitle | 4 counters; table 2/3 + two fact cards 1/3 |
| `/submissions` | List | H1 + actions right | tabs, filter row, table in a card, bulk bar under it |
| `/submissions/new` | Form | H1 + subtitle | `max-w-4xl`, six section cards |
| `/applications/[id]` and tabs | Record (master-detail) | name as H1 + pills + status + actions in one wrapping row; tabs | 2/3 + 1/3 |
| `/allocate` | List | H1 + year pill | one card |
| `/divisions` | Master-detail | H1 + pickers + year pill in one row | list card, then queue 1/2 + record and roll 1/2 |
| `/divisions/[id]/cards` | Document preview | H1 + subtitle | 3 columns |
| `/students` | List + record below it | H1 + year select + Export | filter row, table, then the opened record |
| `/masters/*` | Settings | H1 + tabs | 1/2 + 1/2, or stacked cards |
| `/masters/fees` | Settings | H1 + year pills + copy form in one row; tabs | wide table, then two 1/2 + 1/2 rows |
| `/fee-collection` | List | eyebrow + H1 + Export | filter row, tabs, find box, table |
| `/fee-collection/[id]` | Record (account page) | breadcrumb + H1 + pills, then a button, a link and a facts line stacked under it | 4 tiles, 2 full-width cards, 1/2 + 1/2 |
| `/fee-collection/[id]/collect` | Form | H1 + subtitle | one full-width card |
| `/fee-collection/[id]/statement` | Document preview | eyebrow + H1 + actions | `max-w-2xl` sheet |
| `/fee-collection/payments` | List (report) | eyebrow + H1 + Export | filter row, total tiles, table |

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P9.1 | the Header column above; 15 hand-typed H1s | all | **Five page-header layouts.** The title shares a wrapping row with pickers, pills and forms on three screens; actions are top-right on some, stacked under the title on others. | One `PageHeader`: breadcrumb, title, meta, actions (right). Filters in their own bar. | High | M |
| P9.2 | `masters/(setup)/page.tsx:59-97` | `/masters` | **Institutions**: `md:grid-cols-2`. The left card is a two-row list and ends early; the right column stacks two tall cards, so the left half is empty below the list. | Settings template: a narrow list or sub-navigation on the left, one detail pane; or a single column of sections. | High | M, R |
| P9.3 | `masters/(setup)/page.tsx:200-222` | `/masters` | **Receipt settings**: a two-column label-value grid inside a half-width card. Each value has about 250 px, so templates, the IBAN and "Bank · account name" wrap over two or three lines. | Full-width section, labels left, values right, one per line. | High | M, R |
| P9.4 | `students/page.tsx:231-238, 263-378` | `/students` | The record opens **under** the list (P7.16), led by "Change status" and two reference cards; the student's name comes after them (`:328`), as an `h2`. | A student detail page with a header (name, number, status) and the actions in it. | High | M |
| P9.5 | `allocate/page.tsx:33-106` | `/allocate` | A short list (often under ten rows) in a full-width card on a full page; six columns spread over 1,100 px. | List template with sensible column widths; the queue could also sit beside Divisions. | Med | M, R |
| P9.6 | `LockSection.tsx:134-149` | every record | **The lock switch is an unlabelled 36 px square with a lock icon.** No tooltip, no text. It reads as "this is locked" (a state), not as "click to change" (an action). This is the product's own rule (`CLAUDE.md`: "small unlabelled switch", the word "edit" banned), so the brief's "explicit Edit action" is in `06-out-of-scope.md`. | Within the rule: a tooltip ("Unlock to change"), a visible unlocked state with Save and Cancel pinned, and the same position on every card. | High | M |
| P9.7 | `NavTabs.tsx:9-10` | every tab row | Tab rows are `overflow-x-auto` and each tab has `-mb-px` to sit on the row's border. A box with overflow set clips that 1 px, so the row **shows a scrollbar** even when all tabs fit. | No overflow container on desktop; the underline drawn inside the tab. | Med | M, R |
| P9.8 | `layout.tsx:48`; `submissions/new/page.tsx:13`; `statement/page.tsx:64`; `StudentFind.tsx:33` | all | **Widths**: 1,280 px for every staff page, except three one-off limits. Forms and settings have none. | Width per template (P5.8). | Med | M |
| P9.9 | `header.tsx:35-97`; `fee-collection/[enrolmentId]/page.tsx:168-173`; `cards/page.tsx:43-53` | records | **No way back.** An application page has no link to Submissions; F2 has a text breadcrumb whose middle item ("Students") is not a link; only the cards page and the statement link back. | Breadcrumb in `PageHeader` on every detail page. | Med | M |
| P9.10 | `fee-collection/[enrolmentId]/page.tsx:182-207` | `/fee-collection/[id]` | The page's **main action, "Collect fee", is a default button on its own line under the pills**, followed by a text link and a grey sentence. | Actions in the header, right: "Collect fee" primary, "Statement" secondary. | High | M |
| P9.11 | no `app/not-found.tsx`, `app/error.tsx`, `app/**/loading.tsx` (26 `notFound()` calls) | all | **No designed 404 or error page.** A wrong link or a page outside the user's scope shows Next.js's default black-and-white "404 | This page could not be found." with no sidebar. | A 404 and an error page inside the shell. | Med | M, D |
| P9.12 | `fees/page.tsx:331-417` | `/applications/[id]/fees` | The right column of the Fees tab is three explanation blocks (a yearly table, the "On Approve" box, the "changes Aisha only" card). The Approve button is in the header, away from the total. | Summary column: total, yearly split, Approve. | Med | M |

---

## P10 · Navigation and app shell

| ID | File:line | Route | Evidence | Fix | Sev | Src |
|---|---|---|---|---|---|---|
| P10.1 | `app/(staff)/layout.tsx:19, 22` | shell | **Two links called "Students"** for the super admin and the officer. | Different names (structure suggestions in `06-out-of-scope.md`). | High | M |
| P10.2 | `layout.tsx:10-24`; `StaffNav.tsx:58-64` | shell | The first seven links have **no group heading**; the last two sit under "FEE COLLECTION". The order is the order the features were built. | Group headings for every group, or none. | High | M, D |
| P10.3 | `StaffNav.tsx:65-75` | shell | **No icons.** Nine text links in one weight. | An icon per link (the icon set is installed). | Med | M |
| P10.4 | `StaffNav.tsx:71`; `globals.css:108` | shell | **The current link is hard to see**: its fill is white at 10% on deep purple (1.34:1 against the sidebar), its text goes from `#ede6f5` to white (no visible change), plus a 3 px yellow inner edge. | A clear fill and weight change; drop the side stripe. | High | C, R |
| P10.5 | `StaffNav.tsx:79-93` | shell | The user's **name is truncated** (about 150 px beside the avatar) and "Sign out" is a full bordered button under it. | Name and role on two lines that fit; sign out in a small menu. | Med | M, R |
| P10.6 | `layout.tsx:20-21`; `masters/(setup)/layout.tsx:7-16` | shell | **Settings is split in two**: "Masters" (six tabs) and "Fees" are separate sidebar links, and Fees is not one of the Masters tabs. | One settings area. | Med | M |
| P10.7 | `layout.tsx:14-17` | shell | The coordinator's "Submissions" link opens `/allocate`; the officer's "Submissions" opens `/submissions`. **Same label, different screen, by role.** (The owner chose the label on 23 Nov 2026: `06-out-of-scope.md`.) | One name per screen. | Med | M |
| P10.8 | `layout.tsx:38-44` | shell | By role the sidebar has 9 (super admin), 4 (officer), 4 (coordinator) or 2 (accountant) links. The accountant sees a heading with two links and no dashboard. | Fine as permissions; the shell should still look complete with two links. | Low | M |

---

## P11 · Component consistency

Each set, and the variant that should become the one.

| ID | Concept | Variants today | Canonical |
|---|---|---|---|
| P11.1 | Text input, select | `inputClass` (`Field.tsx:3`); `control` (`AdmissionForm.tsx:9`); `sel` typed in 6 files (`allocate`, `divisions`, `students`, `submissions`, `fee-collection`, `payments` `page.tsx`); an inline string in `login/page.tsx:21, 31`, `forgot-password/form.tsx:24`, `set-password/form.tsx:19, 29`; `StudentFind.tsx:44`; plus the global base rule | `Input`, `Select` components with sizes `sm` (32) and `md` (36) |
| P11.2 | Card | the 16 variants in P5 | `Card` with `flush` (tables), `stat`, `note`; sections without a box |
| P11.3 | Badge, chip, pill | `StatusBadge`; `chip()`; `tag()`; `FlagTags`' own classes; `TermChip`; `SiblingCheck.tsx:10`; hand-written amber chips (`applications/[id]/page.tsx:76, 192`); grey pills (`allocate/page.tsx:37, 63`, `divisions/page.tsx:87, 210`, `header.tsx:13`, `grades/page.tsx:28`, `submissions/page.tsx:95`); grey rounded chip (`fee-collection/[enrolmentId]/page.tsx:26`) | `Badge` (status, with a tone), `Tag` (neutral fact), `Count` |
| P11.4 | Tabs and segmented choices | `NavTabs`; `TAB` / `TAB_ROW` by hand (`submissions/page.tsx:85`, `fee-collection/page.tsx:131`, `masters/fees/page.tsx:163`); pill links (`dashboard/page.tsx:58`, retyped in `masters/fees/page.tsx:140`); bordered links (`statement/page.tsx:51-63`) | `Tabs` (pages), `SegmentedControl` (a filter of 2–4 values) |
| P11.5 | Page title | one class string in 15 files | `PageHeader` |
| P11.6 | Table | global `th` / `td`; `cardTable`; five paddings; three total rows; two headers | `Table` with density and a `numeric` column type |
| P11.7 | Link-style action | five hand-written link styles (P8.11); 8 raw `<button>` (`layout.tsx:40`, `submissions/page.tsx:133`, `FeeLinesForm.tsx:175, 304, 313`, `LockSection.tsx:134`, `PrintButton.tsx:21`, `StaffNav.tsx:42`) | `Button` variants `link`, `ghost`, `icon` |
| P11.8 | Alert, note | dashed purple (5, three paddings); amber (`fees/page.tsx:26` and 7 inline); red (6, two paddings); green (4) | `Alert` with a tone; no dashed style |
| P11.9 | Empty state | 20 hand-written (`py-6` or `py-8`, muted text, one dashed box) | `EmptyState` (text, optional action) |
| P11.10 | Label and value | `Val` + `recordGrid`; the same retyped in `divisions/page.tsx:257-268`; `letter/page.tsx:58` (a grid); F2's tiles; `Fact` (`dashboard/page.tsx:50`); tables used as lists (P7.18) | `DescriptionList` |
| P11.11 | Field | `Field` (`Field.tsx`); `F` and `G` (`AdmissionForm.tsx`); `Input` and `Phone` (`RecordSections.tsx:28-51`) | one `Field` with label, required / optional, hint, error |
| P11.12 | Confirmation | browser `confirm`; inline two-step; URL dialog; `<details>` pop-over; none (P8.17) | `ConfirmDialog` |
| P11.13 | Filter bar | `<form role="search">` + Search button (2); `PickerForm` (3); pill links (2) | `FilterBar` |
| P11.14 | Money | `formatAed`; `n` (`masters/fees/page.tsx:26`); `toLocaleString` (3); `aed` aliases (2); `Intl.NumberFormat` (`lib/fees/index.ts:26`) | `<Money>` and one formatter |
| P11.15 | Icons | `lucide-react` for 7; typed glyphs and an emoji for the rest (P2.2–P2.5) | the icon set |
| P11.16 | Selected row | the tint class typed in 4 files (`divisions/page.tsx:119`, `students/page.tsx:185`, `masters/(setup)/page.tsx:70`, `staff/page.tsx:52`) | a `Table` row state |

---

## P12 · Other generated-UI tells

| ID | File:line | Evidence | Sev | Src |
|---|---|---|---|---|
| P12.1 | `docs/design-system.md:83-85, 95, 147`; `docs/wireframes/*.html` | **The annotations were built.** The wireframes' designer notes ("⚙ On Allocate…", rules tables, "how it works" boxes) are in the product word for word (70 of 112 helper strings), and the design system then wrote the dashed "⚙" box, the side-striped counter and "every list in a card" down as rules. | High | M |
| P12.2 | `lib/actions/collection.ts:35`; `dashboard/page.tsx:127`; `fees/page.tsx:377` | **Build vocabulary in the UI**: "screen 10", "step 3 queue", "On Approve", "switch on". | High | M |
| P12.3 | `students/page.tsx:303-319` | A **state-machine diagram** ("Submitted → Approved · Needs info · Rejected") rendered as two cards on a working screen. | High | M |
| P12.4 | `masters/fees/page.tsx:318-351, 424-458` | A nine-row **rules reference** and a worked example addressed to "your sheet" on a settings screen. | High | M |
| P12.5 | `fees/page.tsx:44, 163, 405` | **Titles assembled from data**: "{first word of the name}'s fees", "Changing Aisha's fees changes Aisha only". | Med | M |
| P12.6 | `cards/page.tsx:60, 69`; `students/page.tsx:303, 313`; `divisions/page.tsx:180` | The **"title + small grey word on the right"** card header ("ID card — student", "Enrolment status — per year"). | Low | M |
| P12.7 | `dashboard/page.tsx:36` | Counter cards with a coloured side stripe (Impeccable: side-tab). | Med | I |
| P12.8 | `globals.css:178`; P7.4 | Hover highlight on rows that do nothing. | High | M |
| P12.9 | `ActionForm.tsx:38` | Every action answers with the inline word "Done." | Med | M |
| P12.10 | `grid gap-5` ×36; `md:grid-cols-2` halves in `masters/(setup)/page.tsx:59`, `staff/page.tsx:40`, `masters/fees/page.tsx:250, 354`, `divisions/page.tsx:174`, `students/page.tsx:265`, `fee-collection/[enrolmentId]/page.tsx:315` | **One layout move everywhere**: stack cards with a 20 px gap, split in two equal halves when there are two things, whatever their size. | Med | S |
| P12.11 | `StudentFind.tsx:34-36`; `fee-collection/page.tsx:81-129` | A labelled "Find a student" box under a six-select filter row and a tab row: three stacked ways to narrow one list. | Med | M |
| P12.12 | `header.tsx:35-43`; `fee-collection/[enrolmentId]/page.tsx:175-181` | A **row of grey pills** after the title for plain facts (institution, admission type, grade, year). | Med | M |
| P12.13 | all of P1 | An explanatory sentence under most titles; semicolon hints; notes in dashed boxes. | High | M |

## What is already good (keep)

- Colours come from tokens only; the lint guard holds (P6.10).
- Accessibility basics are solid: labels or `aria-label` on every control (71), a skip link, a visible focus ring,
  `aria-current` on tabs and links, alerts that take focus, reduced-motion handled, status text never colour-only.
- All six status colour pairs pass 5.5:1 or better.
- Dates and date-times have one formatter and one format, where it is used. A real minus sign is used for negative
  amounts. Money is right-aligned in most columns.
- Empty states exist for every list.
- The pages hold at 375 px (checked in the earlier design pass).
- Server refusals are written in plain language ("Someone else saved this form since you opened it. Reload the page
  to see their changes.").

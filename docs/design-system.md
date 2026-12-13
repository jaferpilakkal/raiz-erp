# Design system

How every RAIZ ERP screen looks: the admission portal, fee collection and every portal after them. ADR-018 splits the
work: the wireframe decides what is on a screen (fields, options, actions, order, flows); this file decides how it
looks. The brand comes from the designer's folder "Raiz Works" (brand book, logo, letterhead, brochures). The first
look, direction **A, "Roots"** (`docs/design/directions/index.html`), was chosen on 19 Nov 2026; the redesign of
1 Dec 2026 (ADR-036, ADR-037; the plan is `docs/plans/ui-redesign.md`, the direction the owner approved is
`docs/design/redesign/index.html`) keeps the brand colours and changes the rest: Inter on staff screens, true-grey
neutrals, five status roles, one `Badge`, two densities, a display-format layer, five page templates. The audit it
answers is `docs/ui-audit/` (start at `04-summary.md`); `docs/ui-audit.md` is the older one.

**State of the build.** Done (the UI redesign's stages 1 to 13, `docs/plans/ui-redesign.md`): every staff and public
screen is built from the parts below, and the lint guards hold every file in `app/` and `components/`. Measured at the close (`docs/ui-audit/07-progress.md`):
Impeccable's audit 17 / 20 (target met); its critique 26 / 40, short of the 33 target, so stage 13 closed with the
score recorded (the owner, Q22 A, 4 Dec 2026) and the critique's visual leftovers go to a follow-up that keeps 33 as
its target. The product
rules in `CLAUDE.md` come first and are not changed by anything below.

## Principles

- **Raiz, not a template.** Deep purple sidebar, one purple action per view, the root mark. The yellow-and-green
  ribbon appears on sign-in, the parent pages' bar and the admission letter's foot only (one shape, `lib/ribbon.ts`,
  the foot of the designer's letterhead page). Colour carries meaning; it is not decoration.
- **A status is a dot and a word.** One `Badge`. No tinted pill, no second look for the same meaning.
- **The page is white; a box is a hairline, not a fill.** One sunken tint for summary panels. Shadows only on what
  floats (menus, popovers, tooltips, toasts, dialogs).
- **Two densities, one component.** Staff screens are dense (a tool used all day); the parent form and sign-in are
  comfortable (used once, often on a phone). A component reads the density; it does not have two versions.
- **Nothing prints a raw value.** Dates, money, grades, phone numbers and empty values go through the format layer.
- **A component sets the look, a page composes.** Pages write no visual classes of their own.
- **Same content, any width.** Nothing scrolls sideways on a 375 px phone; a wide table scrolls inside its own box.
- **Everything can be reached, any height.** Whatever is pinned to the window (`sticky`, `fixed`, `h-screen`: the sidebar,
  a side panel, a dialog) is capped at the window's height and scrolls itself (`max-h-[calc(100dvh-…)]` or `h-screen`
  with `overflow-y-auto`), so its last control (Sign out, Save, Confirm) is never cut off on a short window. No
  `overflow-hidden` on a box whose content can grow; nothing locks the page's own scroll. The sidebar lost Sign out
  at 700 px on 10 Dec 2026 when a link was added: assume every pinned thing will grow.
- **Readable first.** Text meets 4.5:1, control edges and dots 3:1; below 640 px a control takes 16 px text so an
  iPhone does not zoom.
- **The lock switch rule holds** (`CLAUDE.md`): a saved section is a read-only record behind a small unlabelled
  switch, and the word "edit" appears in no UI text, label, route or component name.

## Where it lives

| What | File |
|---|---|
| Colours, type steps, densities, radius, shadows, base styles for inputs, focus, tables | `app/globals.css` |
| Typefaces (Poppins and Inter through `next/font`) | `app/layout.tsx` |
| Density: `data-density="dense"` on the staff frame, `"comfortable"` on the parent pages and sign-in | `app/(staff)/layout.tsx`, `app/(public)/layout.tsx`, `components/AuthShell.tsx` |
| Staff frame: sidebar, current page, who is signed in, sign out, phone menu | `components/StaffNav.tsx`, `app/(staff)/layout.tsx` |
| Sign in, Forgot password, Set password frame: the deep purple panel with the logo and the tagline centred and (md and wider) the pupils' photo in a white arch on the ribbon; the ribbon | `components/AuthShell.tsx`, `public/brand/sign-in.webp`, `lib/ribbon.ts` |
| Parent pages' brand bar | `app/(public)/layout.tsx` |
| Logos, favicon, the letter's pale mark | `public/brand/logo-white.png`, `public/brand/logo-colour.png`, `public/brand/mark-white.png`, `app/icon.png`, `public/brand/mark-watermark.png` |
| Display formats that exist today | `lib/format.ts` |
| Guard test (font wiring, input edge, brand purple, contrast of the token pairs) | `lib/__tests__/design-tokens.test.ts` |
| Colour guard, run by `pnpm lint` | `scripts/design-colours.mjs` (test: `scripts/__tests__/design-colours.test.ts`) |
| Scale guard, run by `pnpm lint` | `scripts/design-scale.mjs` (test: `scripts/__tests__/design-scale.test.ts`) |
| The plan, stage by stage, with the numbers each stage must meet | `docs/plans/ui-redesign.md` |
| The product register: who uses it, what it must not look like | `PRODUCT.md` |
| The components, one file each | `components/ui/`: `alert`, `badge`, `button`, `chart-bar`, `chart-card`, `chart-columns`, `chart-ring`, `chart-tone`, `checkbox`, `confirm-dialog`, `count`, `date-field`, `date-text`, `description-list`, `empty`, `empty-state`, `export-menu` (a list's **Export**: one button, a menu of CSV, Excel and PDF), `field`, `file-input`, `filter-bar`, `flags`, `help`, `input`, `meta-list`, `money`, `name-list`, `number-format`, `page`, `page-header`, `radio`, `scope-bar`, `scroll-box` (a box round a wide table; a Tab stop only while it scrolls), `section`, `segmented-control`, `select`, `status-roles`, `table`, `tabs`, `tag`, `term-badge`, `toast`, `tooltip` |

### Parts outside `components/ui/` that stay

The old parts (`StatusBadge`, `FlagTags`, `Card`, `NavTabs`, `components/Field.tsx`) are gone. These stay, built from
the component set:

| Part | File | What it is |
|---|---|---|
| `LockSection` | `components/LockSection.tsx` | the lock switch's section (the product rule) |
| `Dialog` | `components/Dialog.tsx` | a modal shown from the URL |
| `Disclosure` | `components/Disclosure.tsx` | a button that shows a panel under it (Request info, Reject, New division) |
| `PickerForm` | `components/PickerForm.tsx` | the form round `ScopeBar` and `FilterBar` that reloads on change |
| `ReloadOnChange` | `components/ReloadOnChange.tsx` | wraps a `FilterBar`: a dropdown or date applies when chosen (the owner, 9 Dec 2026), the search box `q` as it is typed, without a reload (the owner, 12 Dec 2026) |
| `Val`, `recordGrid` | `components/RecordSections.tsx` | the form's record sections (screens 5 and 12) |

## The five page templates

Every staff route declares one. Width is the template's, not one value for all, but every template starts at the
same left edge: a narrower page is left-aligned in the content column, never centred (13a.2). Built in stages 5 to 11.

| Template | Structure | Width | Routes |
|---|---|---|---|
| **List** | header (title, count, actions), scope and filter bar, table, a bulk bar above the table once a row is ticked | full | `/submissions`, `/allocate`, `/students` (the list), `/fee-collection`, `/fee-collection/payments` |
| **Record** | header (breadcrumb, name, key facts, status, actions), tabs, a main column and a 320 px summary column | 1200 px | `/applications/[id]` and its Fees, Letter and Activity tabs; `/students?open=...` (the opened student); `/fee-collection/[enrolmentId]` and `/statement`; `/divisions` and `/divisions/[id]/cards` |
| **Form** | header, one form column of 480 to 560 px, a summary that stays in view, Save and Cancel together, always visible | 960 px | `/fee-collection/[enrolmentId]/collect`, `/submissions/new`; the same rules inside a dialog (refund, cancel receipt) and inside a settings section (Invite staff) |
| **Settings** | header, sub-navigation (tabs), full-width sections, label left and value right | 1200 px, the records' width | `/masters` and its five other tabs, `/masters/fees` |
| **Dashboard** | header, the scope bar, a row of stat tiles, charts, then the lists that need action; each part shown by the user's role | 1200 px | `/dashboard` |

Outside the five, unchanged in structure: the sign-in pages (`AuthShell`), the parent pages (`/apply`, `/apply/done`)
and the print pages. A document preview (letter, cards, statement) is a Record tab with a sheet.

### Charts (PR 6, Q31 A)

Plain SVG and CSS from the tokens, no chart library, no script. Every chart is **a figure with its numbers as text**: the
bars and arcs are `aria-hidden`, the label, number and percent are real text (a table for the columns), so a screen
reader gets the same facts and nothing rests on colour. The arithmetic (percents that add up to 100, ring arcs) is
`lib/charts.ts`, tested. A chart with no data shows its `empty` sentence through `EmptyState`, never an empty frame.

| Component | For | Props that matter |
|---|---|---|
| `ChartBar` | counts or money by category: admissions steps, students by grade, payments by method, pending by grade | `items` (`label`, `value`, `text`, `tone`, `href`), `total` (what the percent is of; a funnel passes its first row), `share`, `legend`, `empty` |
| `ChartRing` | parts of one whole: the year's fees | `segments` (`label`, `value`, `text`, `tone`), `center`, `empty`; the percents beside it add up to 100 |
| `ChartColumns` | a series over time: money by month | `columns` (`label`, `value`, `text`, `short`, `wide`), `tone`, `empty`; sized by the chart's own width: under 26rem (a phone, two charts to a row at 1024 px) the `short` labels (a month's initial), from 26rem the full labels, from 31rem a short figure above each column too; a `wide` column ("Before Apr") takes two columns |
| `ChartCard` | the box on the page: a noun for a title, one line of note, the chart, a link row | `title`, `note`, `footer` |

**Colour** (`chart-tone`): meaning uses the status dots (Collected is success, Pending warning, Not yet due neutral,
Rejected danger), an institution uses its brand colour (Raiz Global purple, Raiz Learning Centre green) and says so in a
legend; a single series is purple. A bar that leads somewhere (Pending by grade, to the call list for that grade) is a
link in its label. The dashboard puts its charts two to a row from 1024 px and one per row below.

**The page header**, the same on every staff page (`PageHeader`, stage 4, used from stage 5):

1. a breadcrumb, 12 px, on every page below a list ("Fee accounts / Bilal Sample"): the way back;
2. the title: a noun, 20 px, 600, with nothing joined to it by a dot; a list's count beside it as a `Count`; a
   record's status beside it as a `Badge`;
3. a meta line of plain facts (`MetaList`): institution, grade and class, admission type, year;
4. actions on the right: one primary, the rest secondary;
5. under it, tabs or the scope bar. Filters never share the title's row.

**The staff sidebar** (stage 5): Dashboard; Admissions (Submissions); Academics (Allocation, Divisions, Students);
Finance (Fee accounts, Payments, Refund requests for whoever may refund, with a yellow count of what waits); Accounts (Add, Entries, Day close, Money on its way, Setup & categories; the portal's screens join it one by one, M17); Settings (Masters, Fee structure). Addresses do not change; Fee structure is still
`/masters/fees`. Below 1024 px the sidebar folds into a top bar with a Menu button. Content sits in a column with a
skip link to it.

## Copy

- A title is a noun phrase and is said once per level. A count is a `Count`, never part of the title.
- The middle dot appears only inside `MetaList`, between short facts of one kind. Nowhere else: not in a title, a
  label, a control or a value.
- A label names one thing; two fields are two labels. A filter has a visible label and plain options: "All
  institutions", never "Institution · all mine".
- Product voice, not build voice: no "screen 10", "step 3 queue", "switch on", "is refused".
- Sentence case. An add action is a button "Add institution" with a plus icon.
- Required fields carry a red asterisk after the label (hidden from screen readers; the control itself is marked
  required). Optional fields carry nothing. A field whose need depends on another answer gains or loses the asterisk
  as that answer changes. "(if known)", "(if any)" and "optional" leave the labels.
- The empty value is "–" (an en dash, muted, read out as "None"), the mark the ID and OT cards already print. An
  empty list of flags or tags shows nothing.
- Where a word is also printed on a document or written into a CSV file, the screens use that word.
- Names that differ from the wireframes' text (the wireframes show the stored value; paper and CSV keep it):
  - Grade names are "Grade 7", "KG 1", "Pre-KG", not `GRADE-7`, `KG-1`, `PRE-KG`; the grade select on the parent form too.
  - A class is "Grade 7 A", not "GRADE-7 · A" (the ID and OT cards still print "GRADE-7 · A").
  - The Type column says "Re-registration", not "Re-reg"; "New" stays.
  - Seats read "2 of 25" ("2 of 25 allocated"), not "2/25" or "25 · 2".
  - Every empty value is the one mark "–", not "—", "none", "Not assigned" or "Not uploaded yet".
  - The sidebar says "Allocation" (the wireframe's Submissions for the coordinator), "Fee accounts" (F1's Students), "Payments" (F6's Payments log) and "Fee structure" (screen 11's Fees); sign out is in the account menu under the name.
  - A page is titled by its sidebar name ("Allocation", "Fee accounts", "Payments", "Fee structure"), a record by its name; the role is no longer the dashboard's title ("Dashboard"). Every page below a list has a breadcrumb back to it; widths follow the page template (`components/ui/page.tsx`).
  - The dashboard's tiles read "Awaiting approval", "Needs info", "Awaiting allocation", "Enrolled" (the wireframe's "Submitted · awaiting approval" and "Approved · awaiting division"); its queue is titled "Awaiting approval", the order an arrow on the Student column.
  - A dialog closes with "Close", not "Done"; the lock switch asks in the app's own dialog ("Unlock" / "Cancel"), the same words as before.
  - Masters: an add action is a button ("Add grade", "Add year", "Add program", "Add staff member", "Add area") that shows the blank row, not a "+ Grade" placeholder; section titles carry no middle dot ("Raiz Learning Centre staff members", "Receipts", "Fees by grade" with the unit "AED per grade" as the table's caption); "Monthly (10 months)", not "Monthly × 10"; a super admin's institutions read "All institutions".
- The word "edit" stays out, in every form (`pnpm lint`, `scripts/no-edit-wording.mjs`).
- Help: a sentence a user needs before acting is a `Hint`; longer is a `Help` popover; a limit is said under the
  field when it is broken, not before; a condition is shown by the UI (the asterisk that follows the rule, a disabled
  control with its reason), not explained in a line.

**One term per concept.** The full table is `docs/plans/ui-redesign.md` section 8; the terms a new screen must use:

| Concept | The one term |
|---|---|
| How money was paid | "Payment method" (column "Method"); a refund's: "Refund method" |
| A bank payment | "Account transfer", as the receipt prints it; in Masters the section is "Bank account" |
| `/allocate` | "Allocation"; the dashboard's tile "Awaiting allocation" |
| `/students`, `/fee-collection` | "Students", "Fee accounts" |
| The three "Fees" | settings: "Fee structure"; an application's tab: "Fees"; a student's fee page link: "Fee account" |
| Admission type | "New admission", "Re-registration" (in a column headed "Type": "New", "Re-registration") |
| Admission number | "Admission number"; in table headers and tight labels "Admission no." |
| The school unit | "Institution" |
| Due and not yet paid, today | "Pending"; not yet due: "Not yet due"; left this year: "Year balance" |
| No photo | "Photo missing" |
| History | "Activity" (an application's tab and a student's card); "Payments" (the page and a student's card) |
| Receipt number | "Receipt no." |
| Leaving without saving | "Cancel", a secondary button beside the primary one; "Close" on a dialog that only informs; a way back is a breadcrumb |
| Voiding a receipt | "Cancel receipt"; in its dialog "Keep receipt" and "Cancel receipt" (red) |
| The lock switch | no label; tooltip "Unlock to change" |

## Lint guards

Both run in `pnpm lint` (the `lint` script in `package.json`), beside `scripts/no-edit-wording.mjs`.

- **Colours, `scripts/design-colours.mjs`.** Refuses, in `app/` and `components/`, a raw hex value, an arbitrary colour
  (`bg-[#...]`), a palette class the theme does not define (`text-red-500`, `neutral-950`), and text lighter than
  `neutral-500` (under 4.5:1 on white). A line that must break the rule carries `design-colours: allow` and why:
  today the browser's `themeColor` (a literal) and the tab of a step not open yet (an inactive control, which WCAG
  1.4.3 exempts).
- **Scale, `scripts/design-scale.mjs`.** Refuses, in `app/` and `components/` outside `components/ui/`, an arbitrary
  font size (`text-[...px]`), a half-step spacing (`px-2.5`, `gap-1.5`), `rounded-xl` and larger, a shadow class,
  `toLocaleString(`, and a typed "—", "–" or "·" in JSX text. A line that must break a rule carries
  `design-scale: allow` and why.
- **No list of exemptions.** The list of files not yet migrated was emptied and deleted at stage 13: the guard holds
  every file. The paper mirrors (`LetterView`, `CardView`, `TermStatementSheet`, `app/print/`) print what the paper
  prints and are held to neither the scale nor the raw-value rules.

## New portal checklist

Each of the eight portals after admissions and fee collection starts from this list, so it looks like the rest of
RAIZ ERP.

1. Wireframe first (ADR-018): build what is drawn; this file decides how it looks.
2. Pages sit inside the staff frame (`app/(staff)/layout.tsx`, `StaffNav`), which sets `data-density="dense"`. Add the
   portal's links to the sidebar under the portal's group, not a second navigation, one `lucide-react` icon each.
3. Pick one of the five templates (List, Record, Form, Settings, Dashboard) for every route, with its width and its
   `PageHeader`: breadcrumb, noun title, `Count` or `Badge`, meta line, one primary action.
4. Colours from the tokens only; both lint guards must pass, with `design-scale: allow` only where a line must break a rule and says why.
   A status is a `Badge` with one of the five roles, added to the status table above; a fact is a `Tag`; a count a
   `Count`; a note an `Alert`.
5. Build from the house parts (The component set): `Section`, `Table`, `DescriptionList`, `Field` with `Input`, `Select`,
   `DateField`, `Checkbox`, `Radio`, `Button`, `Tabs`, `Dialog` or `ConfirmDialog`, `Toast`, `EmptyState`. Before a
   part exists (the stage that builds it is in the table), use today's part named under "Parts that exist today".
6. Saved records are a `LockSection` behind the unlabelled lock switch; workflow actions are ordinary buttons. The
   word "edit" appears nowhere.
7. Every value through the format layer: `Money`, `DateText`, `formatClass`, `formatGrade`, `formatPhone` and the rest;
   an empty value is `Empty`. No `toLocaleString(`, no typed dash or dot.
8. Type from the six steps only; spacing from 4, 8, 12, 16, 24, 32, 48; radius 4, 6, 8; shadows only on what floats.
9. Every table is a `Table` in a `ScrollBox` with `overflow-x-auto` (it takes a Tab stop while it scrolls); a list sits straight on the page; money columns are headed
   "(AED)" with figures only, right-aligned. Whole dirhams are a column of type `money`; the books keep fils, so a
   column of Accounts is of type `fils` (two decimals, a true minus).
10. Copy follows the Copy section: noun titles, one term per concept, a required mark that follows the rule, no
    build-voice strings.
11. Printed output is a document: it follows the Documents section, never the screen styles.
12. Check each screen at 1440 and 375 px (Checking a change): no sideways scrolling, nothing too faint to read; and at
    a short window (1536 × 600, 1024 × 500): every pinned part and dialog scrolls, its last control reachable.

## Documents (PDFs)

Every printed document is drawn by `@react-pdf/renderer`, which reads none of these styles, on one frame (direction
"Register", `docs/plans/doc-redesign.md`, ADR-035). Where it lives:

| What | File |
|---|---|
| Fonts (Poppins, Poppins Tabular for amounts), colours, the type scale, `fit`, `lineCount` | `lib/documents/pdf/brand.ts`, `lib/documents/pdf/fonts/` |
| The A4 frame: margins and grid, head, title row, section heads, ruled rows, money box, signatures, COPY and CANCELLED, the page foot | `lib/documents/pdf/frame.tsx` |
| Letter, receipt, refund letter and credit note, cards | `letter.tsx`, `receipt.tsx`, `refund.tsx`, `cards.tsx` beside it |
| A list's PDF (ADR-041): A4 landscape, title, the filters in words and the row count, the table with its headings on every page, page numbers; columns sized by their longest word, amounts right-aligned in Poppins Tabular | `lib/export/pdf.tsx` |
| Every document rendered with fictional data, to look at a change | `DOC_SAMPLES=<folder> pnpm vitest run lib/documents/__tests__/samples.test.ts` |

- **Page.** A4, margins 14 mm top and foot, 18 mm left and right: a 174 mm text block in halves (18 pt gutter) and
  quarters. Everything starts on the left edge, the half, a quarter or ends on the right edge.
- **Head.** The institution's name (12 pt semibold, deep purple) and address (and TRN on money documents) left, the logo
  right (34 pt high), a 1.5 pt purple rule under both, as Raiz's letterhead draws it. An uploaded letterhead replaces
  it on the letter, edge to edge across the top (at most 130 pt high), as the designer's letterhead page prints it.
- **The letter's page** (`letter-4`, the owner, 10 Dec 2026): the Raiz root mark in purple at 7 %, 300 pt wide,
  behind the middle of the page; the yellow and green ribbon across the foot, 46 pt high, its lowest point 5 mm above
  the edge (inside an office printer's reach); the signatures end above it. Money documents do not carry them.
- **Title row.** The title (14 pt semibold purple, tracked) on the left half; the number and date as label-over-value
  in the right half's quarters; COPY or CANCELLED as an outlined stamp under the title.
- **Type.** Labels and captions 7.5 pt grey; data 8.5 pt ink (line 1.25); prose and key totals 10 pt; institution
  12 pt; title 14 pt. Section heads 7.5 pt semibold purple capitals over a 0.75 pt deep-purple rule. Amounts in
  Poppins Tabular, right-aligned under "AED". Text breaks at spaces only; a single word too wide for its box is set
  smaller (`fit`, never below 6.5 pt).
- **Rows.** 0.5 pt hairlines (`#d4cce0`) between rows; a total has a 0.75 pt ink rule above it and is semibold.
- **Colour in black and white.** Nothing is told by colour alone: purple prints dark grey, green and yellow light grey
  (logo and the cards' ribbon only), red (CANCELLED only) dark grey.
- **Marks.** COPY: the stamp and a 7 % ink diagonal on every page. CANCELLED: a red stamp with the credit note's number
  and a 13 % red diagonal. Drawn at render, never stored (P2.11). A document past one page prints its number and
  "Page n of m" at the foot.
- **Cards** (CR80, 85.6 × 54 mm; each card is its own page of that size, for a card printer, with no keyline: the
  owner, 8 Dec 2026): a 7.5 mm deep-purple band
  with the white root mark (`public/brand/mark-white.png`) and the header; the yellow-and-green ribbon; the photo
  25 × 31.25 mm; the name across the full width (11 pt, 8.5 pt when it would take three lines); the other facts beside
  a 17 mm QR whose foot lines up with the photo's; an empty value prints "–".
- **Templates.** A layout change bumps the template id; old documents keep printing as they were made (ADR-008). The
  current ids are `letter-4`, `card-3`, `receipt-v2`, `refund-letter-v2`, `credit-note-v2`; the older ids, on test
  data only, print in them until the go-live wipe (ADR-035).
- **Screens that mirror paper.** The Letter tab (`LetterView`), the card previews (`CardView`) and the term statement
  (`TermStatementSheet`, printed from `app/print/statement` on A4 with the same margins) follow the frame; they are
  exempt from the 13 px floor.

## Checking a change

Build, then for every screen at 1440 and 375 px: no sideways scrolling, axe-core clean (WCAG 2.0–2.2 A/AA), and a
look against the mock-up. Then at a short window (1536 × 600 and 1024 × 500): nothing pinned (sidebar, side panel,
dialog) is taller than the window without its own scroll, and no `overflow-hidden` box cuts its content off. The audit's script did this on 19 Nov 2026: 23 screens, no page wider than the phone,
no axe violation. If a style change seems to have no effect after `pnpm build`, delete `.next` and build again: on
this PC Turbopack once kept an older compiled `globals.css`.

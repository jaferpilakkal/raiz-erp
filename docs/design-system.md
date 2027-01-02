# Design system

How every RAIZ ERP screen looks: the admission portal, fee collection and every portal after them. The wireframe
decides what is on a screen (fields, options, actions, order, flows; ADR-018); **this file decides how it looks**. The
brand comes from the designer's folder "Raiz Works" (brand book, logo, letterhead, brochures, uniforms).

How it got here: direction "Roots" (19 Nov 2026), the redesign for speed (ADR-036, ADR-037, December 2026), and the
**brand redesign** (ADR-044), approved whole by the owner on 13 Dec 2026 after the audit
`docs/design/brand-audit/index.html`. The six sample pages beside that audit are the look in full. Where an older
document says otherwise (Inter, grey neutrals, boxed sections), this file is right.

## The idea

**Raiz on paper and Raiz on screen are one school.** A parent holds a brochure, a child wears the uniform, an officer
opens the ERP: the same purple, the same letters, the same roots. And a person at the desk works in it all day, so
the brand sits in the frame and the type, and the working area stays white, quiet and quick to read.

Five rules decide everything else:

1. **The brand book's four colours, exactly, each with one job.** Nothing is "a purple like Raiz's".
2. **One typeface, Poppins, in the two weights the brand prints.** Amounts have digits of one width, so money lines up.
3. **Lines and space, not boxes.** A part of a page is a purple label with a line running on from it, as the brand book
   sets its own pages. A box means one thing only: this is open for changes, or this floats.
4. **One thing stands out on a page.** One primary button; one dark tile, and it is always "Pending now".
5. **An institution has its colour, always beside its name.** Raiz Global is green, Raiz Learning Centre purple.

## Colours

Tokens in `app/globals.css`; the printed documents take the same four from `lib/documents/pdf/brand.ts`.

| Colour | Value | Its job | Never |
|---|---|---|---|
| Purple `brand-purple`, `primary` | `#743c9d` | the primary button, links, the part labels, the current page, Raiz Learning Centre; the sign-in panel and the parent form's header | a decoration |
| Deep purple `brand-deep`, `sidebar` | `#361f53` | the staff menu, the page title, the "Pending now" tile, the bar of selected rows | a second dark tile |
| Green `brand-green` | `#00ab7b` | the root mark on purple, the ribbon, Raiz Global's bar | text, or a fill under white text (2.95:1) |
| Yellow `brand-yellow` | `#ffd43f` | on deep purple: the current page's icon, the waiting count, "Raiz!"; on the parent form: the part labels; the ribbon; selected text | a staff page's white area; a warning |

- **Neutrals** carry a little of the purple: ink `#231b2e`, secondary text `#5d5569`, hints `#6f667c`, lines `#e6e1ec`,
  control edges `#8b8398`, the sunken tint `#f8f6fb`, the hover and selected tint `#efe9f5`.
- **Status** colours are apart from the brand and mean only status: neutral, info, warning, success, danger, each a dot, a
  text and a soft tint (`components/ui/status-roles.ts` maps every status word to one). Money is success when
  collected, warning when pending, neutral when not yet due.
- Nothing is told by colour alone: a dot has its word, a bar its number, an institution its name.

## Type

- **Poppins**, Regular (400) and SemiBold (600), nothing else; `font-medium` and `font-bold` fail the build. SemiBold is for
  titles, part labels, the current tab, a student's name in a list, and the figure that matters. Not for a table's
  header, which is Regular in secondary text.
- **Figures.** Amounts and number columns (`Money`, a table's `money` and `numeric` columns) have digits of one width, so
  they line up: the class `tabular-nums` reads them from a digits-only cut of Poppins Tabular (`app/fonts`, the same
  figures the receipts print). Every other number keeps Poppins' own digits: equal ones leave a gap at each "1"
  ("+97 1").
- Sizes: the six steps, set per density.

| Step | Staff (dense) | Parent form, sign-in (comfortable) | For |
|---|---|---|---|
| `xs` | 12 / 16 | 13 / 18 | table headers, notes, hints |
| `sm` | 13 / 20 | 14 / 20 | tables, controls, most staff text |
| `base` | 14 / 20 | 16 / 24 | part labels, text a parent reads |
| `lg` | 16 / 24 | 18 / 26 | a dialog's title |
| `xl` | 20 / 28 | 24 / 32 | a total |
| `2xl` | 24 / 32 | 28 / 36 | the page title; the number in a `Figure` |

`text-display` is the tagline on the sign-in page and nothing else.

## Shapes

- Corners: 4 px (tags, checkboxes), 6 px (controls, buttons), 8 px (dialogs, menus, the dark tile). Nothing is rounder but the parts of a phone
  ("On a phone").
- Spacing: 4, 8, 12, 16, 24, 32, 48. More space between two parts than inside either.
- Two shadows, only under what floats: a menu, a dialog, the bar of selected rows.
- **The ribbon** (`Ribbon`, `lib/ribbon.ts`), the yellow and green waves at the foot of the letterhead: large on sign-in and the
  parent form, thin above the account in the staff menu, at the letter's foot and on the cards. Never inside a page.
- **The root mark**: green and white on deep purple (`logo-deep.png`), colour on white, pale lilac over an empty list
  (`mark-lilac.png`). Never stretched, recoloured by hand or used as a bullet.
- **The pupils' photo** (`pupils.webp`, the brand's own): sign-in and the parent form's header. Never on a staff page.

## Principles

- **A status is a dot and a word**, on a phone a pill with the word. One `Badge`, no second look for the same meaning.
- **An institution is a bar and its name** (`InstitutionName`; `lib/institutions.ts` decides the colour from the name). A
  bar, never a dot: a dot is a status. The same colour draws its columns in a chart.
- **Two densities, one component.** Staff screens are dense (a tool used all day); the parent form and sign-in are
  comfortable (used once, often on a phone). A component reads the density; it does not have two versions.
- **Nothing prints a raw value.** Dates, money, grades, phone numbers and empty values go through the format layer.
- **A component sets the look, a page composes.** Pages write no visual classes of their own.
- **An empty list says why**, and when filters emptied it, has the button that clears them (`EmptyList`).
- **What cannot be used yet is not drawn greyed out on every row**: it appears once it can be used (Allocate, once a
  division is chosen; the bar of selected rows, once one is ticked).
- **Same content, any width.** Nothing scrolls sideways on a 375 px phone, neither the page nor a box in it ("On a phone",
  below). From 768 px a wide table scrolls inside its own box (`ScrollBox`), whose edge fades while there is more to the right.
- **Everything can be reached, any height.** Whatever is pinned to the window (`sticky`, `fixed`, `h-screen`: the sidebar,
  a side panel, a dialog) is capped at the window's height and scrolls itself (`max-h-[calc(100dvh-…)]` or `h-screen`
  with `overflow-y-auto`), so its last control (Sign out, Save, Confirm) is never cut off on a short window. No
  `overflow-hidden` on a box whose content can grow; nothing locks the page's own scroll. The sidebar lost Sign out
  at 700 px on 10 Dec 2026 when a link was added: assume every pinned thing will grow.
- **Readable first.** Text meets 4.5:1, control edges and dots 3:1; below 768 px a control takes 16 px text so an
  iPhone does not zoom.
- **The lock switch rule holds** (`CLAUDE.md`): a saved section is a read-only record behind a small unlabelled
  switch, and the word "edit" appears in no UI text, label, route or component name.

## On a phone

Below 768 px (`md`) the same pages work like an app (ADR-062) and have a composition of their own (ADR-064, on ADR-063's shapes and pills): white
surfaces on a pale lilac ground in place of lines and boxes, 16 px corners, no edge and no shadow. The components do it; a page writes nothing for it
but its columns' places and the few choices below. Never `overflow-x-auto` as the answer to a wide thing.

**Compose the page first.** What must be seen at once, what decides, what can wait? Then:

| What the page shows | How it stands on a phone |
|---|---|
| people | one surface, `person` for the initials; under the name only what tells two people apart; the status at the end |
| things to decide on, or with more than a line to each | `phone="cards"`, the facts as `tile`s and `pair`s, the button last |
| money that came and went, in the order of days | `day` (said once over its entries) and `mark` (`components/ui/marks.ts`: in, out, between, cancelled) |
| many small figures of one thing | `tile` columns behind `tiles="Show each month"` |
| two or three plain columns | still a small table on a surface; the last amount in bold |
| one person's or one thing's record | `PageHeader` with `person` and `dock`; the first section open, the others folded with a `summary` |
| the figures of a dashboard | `Figure` with an `icon`, and `tone="warning"` only while something waits; `bare` on the `Section` round them |

| Part | On a phone |
|---|---|
| `Section` | a white surface under its title in ink, without a line; `bare` where what it holds has surfaces of its own (figures, cards) |
| `Table` | up to three columns stay a table whose words wrap; more become a **list**, an entry for each row; `cards` gives each its own surface. `phone` on a column says where it stands: `title` (left out, the first column), `end` (the end of the title's line: a status or the amount that matters), `line` (small facts under it, without a label), `pill` (a second status, under the facts), `pair` (label and value; the default), `tile` (three small ones to a row), `more` (a line of its own once the switch of `tiles` is on), `actions` (last), `hidden` (what the entry's own page says, or the tab). A row whose name is a link (`ROW_LINK`) opens wherever it is pressed. A statement's `group` is said over its entries as a day is, without its band, and a `sum` row stands apart |
| `DescriptionList`, `Val` | the label left, its value right; a label of more than 24 letters may wrap, and an item that is a sentence is `long`, its value under the label; what is empty is named in one line under them ("Nothing entered: ...") |
| `FilterBar` | the search box with the Filters icon beside it (without a search, a button with the word); the filters in a `Sheet`, what is on as chips that each come off. One or two filters without a search stay on the page |
| `Sheet` | what comes up from the foot, with its grabber, title and cross; on a computer its content stands on the page as if the sheet were not there |
| `InstallApp` | a phone only, and not in the installed app: the button and its `Sheet` with the steps for an iPhone and for Android, on both sign-in pages and in the menu behind the initials |
| `PageHeader` | the way back is in the purple bar; `person` draws the initials of whom it is about; `dock` stands the actions in a bar at the foot, in place of the tabs. Two actions in words or more share the width, one stands beside the title. **`AddLink`** is a list's own "add": a purple + there, with its words for who listens; `ExportMenu` is its icon |
| `ScopeBar` | the institution is a line under the title, with the arrow that changes it |
| `Badge` | a soft pill in the status's colour, in place of the dot; on the page's own ground it is white |
| `InstitutionName` | in an entry it takes a line of its own, so no dot is left at the end of one |
| `SegmentedControl` | each choice a soft shape of its own, short ones in one row, longer ones two to a row, wrapping in their half |
| `EmptyState` | on a surface only its sentence; the emblem is for a page that is empty |
| `Tabs` | a pale tray, the current one white on it; up to four side by side, more in even rows; a count stands above its word |
| `Figures` | pale tiles, two to a row, `stack` for one to a row; `OwedTile` first, the only deep purple one; a number longer than half a phone takes the row |
| `Dialog`, `ConfirmDialog` | a sheet from the foot of the screen, its buttons sharing the width |
| `LockSection` | a surface like `Section`; with `fold` it is folded to its title and its `summary` until it is pressed; unlocked, its Save and Cancel stay at the foot, in place of the page's own actions |
| `components/ui/open-record.tsx` | a list that opens its record on the same page: one of the two, with the way back |
| `StaffNav`, `FamilyNav` | a bar at the foot: the portal's first three links and Menu, the current one's icon on a pale shape; the menu is a sheet of icons. So **the order of a portal's links decides what is under the thumb**; a label is one or two short words |

Controls are 44 px high, the page has 16 px of air at each side, and what is pinned keeps clear of the phone's own bars
(`--inset-top`, `--inset-bottom`). `tests/e2e/phone.spec.ts` visits every page a login can reach by links and fails on one
that is wider than the phone.

## Where it lives

| What | File |
|---|---|
| Colours, type steps, densities, radius, shadows, base styles for inputs, focus, tables | `app/globals.css` |
| Typefaces: Poppins through `next/font`, and its equal-width digits for amounts | `app/layout.tsx`, `app/fonts/` (made as `lib/documents/pdf/fonts/README.md` says) |
| Density: `data-density="dense"` on the staff frame, `"comfortable"` on the parent pages and sign-in | `app/(staff)/layout.tsx`, `app/(public)/layout.tsx`, `components/AuthShell.tsx` |
| Staff frame: sidebar, current page, who is signed in, sign out, phone menu | `components/StaffNav.tsx`, `app/(staff)/layout.tsx` |
| The portal menu: its page and top bar; which portal, tile and link a login has; the icons | `app/(menu)/`, `lib/portals`, `components/nav-icons.ts` |
| Sign in, Forgot password, Set password frame: the brand purple with the logo, the tagline "Get Rooted with Raiz!", the pupils and the ribbon (on a phone a band above the form) | `components/AuthShell.tsx`, `components/Ribbon.tsx`, `lib/ribbon.ts`, `public/brand/pupils.webp` |
| An institution's colour and its mark | `lib/institutions.ts`, `components/ui/institution-name.tsx` |
| A parent page's head (logo, title, the pupils, the ribbon) | `components/ParentHeader.tsx` |
| Logos, favicon, the pale marks | `public/brand/logo-deep.png` (green and white, for purple), `public/brand/mark-lilac.png` (empty lists), `public/brand/logo-white.png`, `public/brand/logo-colour.png`, `public/brand/mark-white.png`, `public/brand/mark-watermark.png`; the app's icon, the word "Raiz" in white on deep purple: `app/icon.png`, `app/apple-icon.png`, `public/brand/app-192.png`, `public/brand/app-512.png` |
| Display formats that exist today | `lib/format.ts` |
| Guard test (font wiring, input edge, brand purple, contrast of the token pairs) | `lib/__tests__/design-tokens.test.ts` |
| Colour guard, run by `pnpm lint` | `scripts/design-colours.mjs` (test: `scripts/__tests__/design-colours.test.ts`) |
| Scale guard, run by `pnpm lint` | `scripts/design-scale.mjs` (test: `scripts/__tests__/design-scale.test.ts`) |
| The brand redesign's plan (19 corrections) and the older plan, stage by stage | `docs/plans/brand-redesign.md`, `docs/plans/ui-redesign.md` |
| The product register: who uses it, what it must not look like | `PRODUCT.md` |
| A chart's hidden table | kept inside a positioned, clipped box (`chart-columns`), so it never makes the page longer than its content and the side menu reaches the end; the page behind the menu has the menu's colour (`app/(staff)/layout.tsx`) |
| The components, one file each | `components/ui/`: `alert`, `badge`, `button`, `chart-bar`, `chart-card`, `chart-columns`, `chart-share`, `chart-tone`, `checkbox`, `confirm-dialog`, `count`, `date-field`, `date-text`, `description-list`, `empty`, `empty-state`, `export-menu` (a list's **Export**: one button, a menu of CSV, Excel and PDF), `field`, `file-input`, `figures` (`Figures`, `Figure`, `OwedTile`: the one dark tile of a page, what a family owes today; `Meter`; `PAIRS`), `filter-bar`, `filter-chips` (what is on, each with its way off), `flags`, `help`, `input`, `institution-name`, `marks` (what an entry of money did), `meta-list`, `money`, `name-list`, `number-format`, `open-list` (what is still open, a line each: the warning, a note, the way there), `open-record` (a list and its opened record on a phone), `page`, `page-header`, `radio`, `scope-bar`, `scroll-box` (a box round a wide table; a Tab stop only while it scrolls), `section`, `segmented-control`, `select`, `sheet`, `status-roles`, `table`, `tabs`, `tag`, `term-badge`, `toast`, `tooltip` |

### Parts outside `components/ui/` that stay

The old parts (`StatusBadge`, `FlagTags`, `Card`, `NavTabs`, `components/Field.tsx`) are gone. These stay, built from
the component set:

| Part | File | What it is |
|---|---|---|
| `LockSection` | `components/LockSection.tsx` | the lock switch's section (the product rule): a label with its line and the switch at the line's end; a box appears round it only while it is unlocked |
| `Ribbon` | `components/Ribbon.tsx` | the ribbon (Shapes, above) |
| `Statement` | `components/books/Statement.tsx` | a statement of Accounts on the shared `Table`: each group's heading, lines and total, then what the whole comes to between two lines. The profit and loss and the balance sheet of Reports and the profit and loss under a sheet; with `head` the columns are named |
| `Dialog` | `components/Dialog.tsx` | a modal shown from the URL. One that informs ends in Close, with another action at the other end of that line (`footer`); one with a form has no Close (`closeButton={false}`): its button and its way out stand side by side |
| `Disclosure` | `components/Disclosure.tsx` | a button that shows a panel under it (Request info, Reject, New division) |
| `PickerForm` | `components/PickerForm.tsx` | the form round `ScopeBar` and `FilterBar` that reloads on change |
| `ReloadOnChange` | `components/ReloadOnChange.tsx` | wraps a `FilterBar`: a dropdown or date applies when chosen (the owner, 9 Dec 2026), the search box `q` as it is typed, without a reload (the owner, 12 Dec 2026) |
| `Val`, `recordGrid` | `components/RecordSections.tsx` | the form's record sections (screens 5 and 12) |

## The five page templates

Every staff route declares one. Width is the template's, not one value for all, but every template starts at the
same left edge: a narrower page is left-aligned in the content column, never centred (13a.2).

| Template | Structure | Width | Routes |
|---|---|---|---|
| **List** | header (title, count, actions), scope and filter bar, table, a deep purple bar at the foot of the window once a row is ticked ("2 selected" and what can be done with them) | full | `/submissions`, `/allocate`, `/students` (the list), `/fee-collection`, `/fee-collection/payments` |
| **Record** | header (breadcrumb, name, key facts, status, actions), tabs, a main column and a 320 px summary column | 1200 px | `/applications/[id]` and its Fees, Letter and Activity tabs; `/students?open=...` (the opened student); `/fee-collection/[enrolmentId]` and `/statement`; `/divisions` and `/divisions/[id]/cards` |
| **Form** | header, one form column of 480 to 560 px, a summary that stays in view, Save and Cancel together, always visible | 960 px | `/fee-collection/[enrolmentId]/collect`, `/submissions/new`; the same rules inside a dialog (refund, cancel receipt) and inside a settings section (Invite staff) |
| **Settings** | header, sub-navigation (tabs), full-width sections, label left and value right | 1200 px, the records' width | `/masters` and its five other tabs, `/masters/fees` |
| **Dashboard** | header (the portal as its breadcrumb, the day and the institution under the title), the scope bar, the figures, the list that waits for this person, then the charts; each portal's dashboard holds what that portal is about | 1200 px | `/dashboard/admission`, `/dashboard/academics`, `/dashboard/fees`, `/accounts`, `/hr` |

Outside the five, unchanged in structure: the sign-in pages (`AuthShell`), the parent pages (`/apply`, `/apply/done`)
and the print pages. A document preview (letter, cards, statement) is a Record tab with a sheet.

**A statement** is a `Table` with `group` (the heading a row stands under: a band over its rows) and `sum` (a row that is
what its `group` comes to, in bold, or what the whole `report` comes to, between two lines).

### Charts

Plain SVG and CSS from the tokens, no chart library, no script. Every chart is **a figure with its numbers as text**: the
bars and arcs are `aria-hidden`, the label, number and percent are real text (a table for the columns), so a screen
reader gets the same facts and nothing rests on colour. The arithmetic (percents that add up to 100, ring arcs) is
`lib/charts.ts`, tested. A chart with no data shows its `empty` sentence through `EmptyState`, never an empty frame.

| Component | For | Props that matter |
|---|---|---|
| `ChartBar` | counts or money by category: admissions steps, payments by method, pending by grade; a bar is as long as the percent printed beside it, so two charts side by side can be compared | `items` (`label`, `value`, `text`, `tone`, `href`), `total` (what the percent is of; a funnel passes its first row), `share`, `legend`, `empty` |
| `ChartShare` | parts of one whole as one wide bar: the year's fees | `parts` (`label`, `value`, `text`, `tone`), `empty`; the percents under it add up to 100 |
| `ChartColumns` | an ordered series: money by month, students by grade | `columns` (`label`, `name`, `value`, `text`, `short`, `wide`, `tone`), `head` (the two headers of the table a screen reader gets), `legend`, `empty`; sized by the chart's own width: under 26rem (a phone, two charts to a row at 1024 px) the `short` labels (a month's initial), from 26rem the full labels, from 31rem a short figure above each column too (at any width when every figure has three signs at most, as students by grade); a `wide` column ("Before Apr") takes two columns |
| `ChartCard` | a chart's part of the page: a noun for a title on its line, one line of note under it, the chart, a link row | `title`, `note`, `footer` |

**Colour** (`chart-tone`): meaning uses the status dots (Collected is success, Pending warning, Not yet due neutral,
Rejected danger), an institution uses its own colour (Raiz Global green, Raiz Learning Centre purple) and says so in a
legend; a single series is purple. A bar that leads somewhere (Pending by grade, to the call list for that grade) is a
link in its label. **Order on a dashboard** (the owner, 13 Dec 2026): the figures, then what waits for this person, then
the charts, two to a row from 1024 px and one per row below. The dark "Pending now" tile comes first among the fee
figures. **Three dashboards since the portal menu** (ADR-052, N5; one component, `components/dashboard/Dashboard.tsx`):
Admission's has the four figures of the year's forms, the list "Awaiting approval" with "This intake" beside it, and the
chart "Admissions this year"; Academics' has the figure "Awaiting division" and the chart "Students by grade"; Fee
collection's has the fee figures, "The year's fees", the charts "Money received by month", "Pending by grade" and "Payments
by method", and "Students owing most". No figure or chart is on two of them but "Awaiting division", and none is counted in
a new way.

**The page header**, the same on every staff page (`PageHeader`, stage 4, used from stage 5):

1. a breadcrumb, 12 px, on every page below a list ("Fee accounts / Bilal Sample"): the way back;
2. the title: a noun, 24 px, 600, deep purple, with nothing joined to it by a dot; a list's count beside it as a `Count`; a
   record's status beside it as a `Badge`;
3. a meta line of plain facts (`MetaList`): institution, grade and class, admission type, year;
4. actions on the right: one primary, the rest secondary;
5. under it, tabs or the scope bar. Filters never share the title's row.

**The portal menu** (ADR-052, approved by the owner on 20 Dec 2026, built 21 Dec 2026): after sign-in the page "Portals"
(`/portals`), one tile for each portal a login may use, in one order for everyone. It has no sidebar: the logo, the bell and
the account menu stand on a deep purple bar across the top, the thin ribbon under it. A tile is a white card with a hairline,
8 px corners, the portal's icon in purple (24 px), its name in deep purple (600) and one line of what is inside (12 px); a
yellow number in its corner is the sum of the numbers in that portal's menu, the same pill the sidebar's link shows, and it is
the one place a page draws that yellow. Two tiles to a row on a phone, as many as fit from 640 px. Only a login with more than
one portal sees it; with one it opens in that portal, with none on My page. What is on it, for whom:
`docs/wireframes/raiz-portal-menu-wireframe.html`; which login gets which tile and link: `lib/portals`, read from the
permission table.

**The staff sidebar** (deep purple, 14.5 rem; the logo with its green mark at the top; the current page in brand purple with
a yellow icon; the thin ribbon above the account) holds one portal at a time: "All portals" on top for a login with more than
one, the portal's name in white (16 px, 600), that portal's links, then My page under "Me". The portals and their links:
Admission (Dashboard, Submissions, Students); Academics (Dashboard; under "Classes": Allocation, Divisions, Students; under
"From HR", for the coordinator: Appraisals); Fee collection (Dashboard, Fee accounts, Payments, Refund requests for whoever
may refund, with a yellow count of what waits); Accounts (Dashboard, Add, Entries, Day close, Pending settlement,
Receivables & payables, Cash & bank, Month close, Reports, Settings; under "From HR", for the accountant:
Salaries); HR (Dashboard, Staff, Leave, Salaries, Advances, Appraisals, Warnings, HR setup); Settings (Masters, Fee
structure). A page that two portals list (Students) stays in the portal one came from. Addresses do not change; Fee
structure is still `/masters/fees`; the three dashboards that were one page are `/dashboard/admission`,
`/dashboard/academics` and `/dashboard/fees`. Below 1024 px the sidebar folds into a top bar with a Menu button, "All
portals" its first line. Content sits in a column with a skip link to it.

## Copy

- A title is a noun phrase and is said once per level. A count is a `Count`, never part of the title.
- The middle dot appears only inside `MetaList`, between short facts of one kind. Nowhere else: not in a title, a
  label, a control or a value.
- Two figures of one kind that differ say why beside them ("Not counting AED 660 overpaid"), and one thing has one name
  on every screen.
- A choice that is hard to take back (a status, a division) starts at "Choose…", never with an answer already there.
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
  - The dashboard's tiles read "Awaiting approval", "Needs info", "Awaiting division", "Enrolled" (the wireframe's "Submitted · awaiting approval" and "Approved · awaiting division"); its queue is titled "Awaiting approval", the order an arrow on the Student column.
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
| `/allocate` | "Allocation"; the dashboard's figure "Awaiting division" |
| `/students`, `/fee-collection` | "Students", "Fee accounts" |
| The three "Fees" | settings: "Fee structure"; an application's tab: "Fees"; a student's fee page link: "Fee account" |
| Admission type | "New admission", "Re-registration" (in a column headed "Type": "New", "Re-registration") |
| Admission number | "Admission number"; in table headers and tight labels "Admission no." |
| The school unit | "Institution" |
| Due and not yet paid, today | One student's or the dashboard's figure: "Pending now"; a term's, a list's column and tab, and printed papers: "Pending"; nobody owing yet or any more: "Nothing due"; not yet due: "Not yet due"; left this year: "Year balance" |
| No photo | "Photo missing" |
| History | "Activity" (an application's tab and a student's card); "Payments" (the page and a student's card) |
| Receipt number | "Receipt no." |
| Leaving without saving | "Cancel", a secondary button beside the primary one; "Close" on a dialog that only informs; a way back is a breadcrumb |
| Voiding a receipt | "Cancel receipt"; in its dialog "Keep receipt" and "Cancel receipt" (red) |
| The lock switch | no label; tooltip "Unlock to change" |
| Accounts (the owner, 1 Jan 2027) | accounting's own words, as on the client's daily sheet: "Pending settlement", "Unmatched", "Receivables", "Payables", "POS", "VAT payable", "VAT receivable", "Closing balance"; the whole list is `docs/design/accounts-sheets/README.md` §5. A screen carries labels and figures, **no sentence that explains it**: no hint under a field or a form, no line saying what a page does |
| What a form of Accounts does to the money (on Add) | "Money in", "Money out", "Transfer", "Not paid", each with its mark (`MARK_LOOK`, `components/ui/table`) |
| An entry's two sides (Accounts) | "Journal entry": "Account", "Debit", "Credit" (`components/books/Journal`) |

## When something goes wrong

Never the framework's or the browser's own screen. No portal adds its own version of these.

| What happened | What shows | Where |
|---|---|---|
| The address leads nowhere, or is not this login's | "Page not found" | `not-found.tsx` |
| A page failed (server, database, a fault in the app) | "Something went wrong", "Try again", and the code to report | `error.tsx` → `ErrorPage` |
| A page left open over a release pressed a button | "The system was updated", "Load the page again" | `ErrorPage` |
| The root layout itself failed | the same, on its own document | `app/global-error.tsx` |
| The connection went while a page is open | a band across the bottom | `Connection` |
| Somebody else changed what an open page shows | the page is brought up to date when one comes back to Raiz; never under a form that saves, so a form that only finds or chooses says `method="get"` | `RefreshOnReturn` |
| A page is opened while the device has no network | "No internet connection" | `public/offline.html`, shown by `public/sw.js` |

A new frame (a layout with its own way around) gets its own `error.tsx`, so that its menu stays.

## Lint guards

Both run in `pnpm lint` (the `lint` script in `package.json`), beside `scripts/no-edit-wording.mjs`.

- **Colours, `scripts/design-colours.mjs`.** Refuses, in `app/` and `components/`, a raw hex value, an arbitrary colour
  (`bg-[#...]`), a palette class the theme does not define (`text-red-500`, `neutral-950`), and text lighter than
  `neutral-500` (under 4.5:1 on white). A line that must break the rule carries `design-colours: allow` and why:
  today the browser's `themeColor` (a literal) and the tab of a step not open yet (an inactive control, which WCAG
  1.4.3 exempts).
- **Scale, `scripts/design-scale.mjs`.** Refuses, in `app/` and `components/`, any weight but `font-normal` and
  `font-semibold`; and outside `components/ui/` an arbitrary
  font size (`text-[...px]`), a half-step spacing (`px-2.5`, `gap-1.5`), `rounded-xl` and larger, a shadow class,
  `toLocaleString(`, and a typed "—", "–" or "·" in JSX text. A line that must break a rule carries
  `design-scale: allow` and why.
- **No list of exemptions.** The list of files not yet migrated was emptied and deleted at stage 13: the guard holds
  every file. The paper mirrors (`LetterView`, `CardView`, `TermStatementSheet`, `app/print/`) print what the paper
  prints and are held to neither the scale nor the raw-value rules.

## New portal checklist

For every portal after admissions and fee collection (Accounts first). A parent, a teacher or an accountant should not be
able to tell which portal was built first. Follow it from the first drawing: **a wireframe is drawn in this look too**, so
the owner approves what will be built.

**Before you build**
1. Read "The idea" above and open the sample pages in `docs/design/brand-audit/samples/` beside the live app. They are the
   look; this file is the rule.
2. The wireframe decides what is on a screen (ADR-018); this file decides how it looks.

**The frame**
3. Pages sit inside the staff frame (`app/(staff)/layout.tsx`, `StaffNav`), dense. A portal adds **one entry to the table
   of portals** (`lib/portals`: its name, the line on its tile, the right that opens it, its links in order), which gives it
   its tile on the menu page and its own menu inside the frame; or its pages join the portal the drawing names (ADR-052,
   `docs/wireframes/raiz-portal-menu-wireframe.html` N4) as links of that entry. Its first link is an address no other
   portal lists, and every page sits under one of its links; the tests of `lib/portals` hold both. A number that waits
   behind a link is counted in `lib/db/menu.ts`. One `lucide-react` icon each (`components/nav-icons.ts`); never its own
   colour or logo. A portal for
   parents, teachers on a phone or drivers is comfortable, as the parent form is, under `ParentHeader`.
4. Every route is one of the five templates (`Page`) with a `PageHeader`: breadcrumb, a noun for a title, `Count` or
   `Badge`, a meta line, one primary button.

**The page**
5. Parts are a `Section` (a purple label on its line), never a card round each. A box means open for changes
   (`LockSection` while unlocked) or floating (a dialog, a menu).
6. One dark tile at most (`OwedTile`), and it is always money a family owes today. Other figures are `Figures`.
7. An institution is always `InstitutionName`: its colour and its name. A third institution gets its colour in
   `lib/institutions.ts` and its row under Colours.
8. A status is a `Badge`: a dot and a word, its role added to `components/ui/status-roles.ts`. A fact is a `Tag`, a count a
   `Count`, a note an `Alert`.
9. A list is a `Table` straight on the page, in a `ScrollBox`, with its columns' places on a phone (`phone`, "On a phone"); money columns are headed "(AED)", right-aligned, figures
   only. What can be done with ticked rows is the bar at the foot (`SelectAll`); a list
   whose ticks are the form itself (Pending settlement) gives the column `phone: "select"`. An empty list says why (`EmptyList`).
   Whole dirhams are a column of type `money`; the books keep fils, so a column of Accounts is of type `fils` (two
   decimals, a true minus). A report of many money columns says "Amounts in AED" once, in the table's caption.
10. Charts are the parts under "Charts": an institution's colour or the status colours, the numbers as text.
11. Build from `components/ui/` and nothing else. A part that is missing is added there, with its row here, not inside a
    page.

**The words**
12. The Copy section: one term per concept (a new concept adds its row), sentence case, plain words, the next step as the
    button's own words. The word "edit" appears nowhere; saved records are behind the unlabelled switch.
13. Every value goes through the format layer: `Money`, `DateText`, `formatClass`, `formatGrade`, `formatPhone` and the
    rest; an empty value is `Empty`.

**The paper**
14. What is printed, emailed or exported follows "Documents (PDFs)": the same four colours, the same typeface.

**Before it merges**
15. `pnpm lint` and `pnpm test` hold what a program can see: colours, sizes, weights, corners and shadows outside the
    tokens, the word "edit", a staff page with no template, a second dark tile, brand yellow or green inside a page.
16. Look at every screen as "Checking a screen" says, on a phone too, beside the sample pages, and ask: would a parent holding the
    brochure know this is Raiz? Is one thing clearly first on this page?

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
  (`TermStatementSheet`, printed from `app/print/statement` on A4 with the same margins), like the Accounts sheets (`app/print/accounts-paper.tsx`), follow the frame; they are
  exempt from the 13 px floor.

## Checking a screen

Every screen is looked at before it merges and again on the live site: at 1440 and 375 px no sideways scrolling, axe-core
clean (WCAG 2.0 to 2.2 A/AA), beside the sample pages; then at a short window (1536 × 600 and 1024 × 500), nothing
pinned (sidebar, side panel, dialog) taller than the window without its own scroll, and no `overflow-hidden` box that cuts
its content off.

Every page a login can reach, at phone size: `PHONE_SHOTS=<folder> pnpm exec playwright test phone` writes a picture of each
(`tests/e2e/phone.spec.ts`; `PHONE_LOGINS` adds logins, `PHONE_BROWSER=webkit` uses an iPhone's engine).

GitHub takes the pictures (`.github/workflows/captures.yml`): it builds the commit, fills a fresh local database with
fictional data by running the e2e suite, and photographs every screen at both widths (`docs/ui-audit/tools/capture.sh`,
which a PC with the local stack can run too).

```sh
git push origin HEAD:refs/heads/shots/<name>     # starts it, about 10 minutes
gh run download <run id> -n captures             # the pictures, and e2e.log
git push origin --delete shots/<name>            # when done
```

A new screen adds its line to `docs/ui-audit/tools/shots.mjs`. If a style change seems to have no effect after `pnpm
build`, delete `.next` and build again: Turbopack once kept an older compiled `globals.css`.

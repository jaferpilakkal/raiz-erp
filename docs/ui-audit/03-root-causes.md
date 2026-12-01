# UI quality audit · 03 · Root causes

Nine missing rules explain almost every finding. Each has the count of instances, the files hit hardest and the rule
that would close it across the app. Counts come from `01-helper-text.md`, `02-findings.md` and `05-instances.md`.

The pattern behind all nine: the UI was built screen by screen from two inputs, a wireframe that says *what* is on
each screen and a design system that was written to fix legibility (the first build was 14 px grey Times New Roman).
Neither says how a dense back-office tool should *behave as a system*: what is primary, what is help, how a value is
shown, what a list page is. So each screen answered those questions again, locally.

---

## RC1 · The wireframe's annotations were built as product copy (no content policy)

**What is missing.** A rule for what text may be on a screen. The wireframes carry notes written for the people
agreeing and building the product: what a button will do ("⚙ On Allocate: status → Enrolled …"), the fee rules, the
status diagram, a worked example of "your sheet". "Build what is drawn" turned every note into a string in the UI,
and `docs/design-system.md:83` then gave the notes their own component (the dashed "⚙" box).

| | |
|---|---|
| Instances | 112 always-visible helper strings; 70 are word for word from the wireframes; 87 can leave the screen; 5 "⚙" boxes; 3 explanation cards; 2 rules or example panels; the same sentence shown twice in 6 places |
| Most affected | `masters/(setup)/page.tsx` (16), `applications/[id]/fees/page.tsx` (12), `AdmissionForm.tsx` (11), `masters/fees/page.tsx` (11), `fee-collection/[enrolmentId]/page.tsx` + `FeeLinesForm.tsx` (10), `students/page.tsx` (8) |
| Findings | all of P1; P2.2, P2.8, P2.10, P12.1–P12.4, P12.13 |

**Rule.** *A screen shows data, labels and controls. Nothing else is on screen by default.* Every other sentence must
be one of six things, and the component decides where it goes:

1. a **field hint** (one short line under a field, 12 px, only when the format cannot be shown by a mask or placeholder);
2. a **tooltip** behind a `?` beside a label or title (rules, definitions; reachable by keyboard);
3. a **condition** shown by the UI itself (a Required marker that follows the rule, a disabled control with its reason);
4. an **inline error** (appears when the limit is broken);
5. **feedback** after an action (a toast, or the confirmation dialog of a consequential action);
6. an **empty state**.

Anything longer than two lines is help content and lives in a help panel or the docs. A wireframe annotation is a
note to the builder, never screen content (needs the owner: `06-out-of-scope.md` A1).

---

## RC2 · No display-format layer

**What is missing.** A single place that turns a stored value into what a person reads. `lib/format.ts` covers money
(without currency) and dates. Everything else is formatted where it is printed, so the same kind of value has several
looks and some have none.

| | |
|---|---|
| Instances | 37 raw grade render sites; 13 inline admission-type ternaries in 3 spellings; 71 money lines with no currency and 4 bypasses; 3 seat fractions; 3 number templates shown as values; 9 ways to show an empty value on 45 lines; 12 native date inputs in the operating system's format; 4 raw ISO dates; ungrouped TRN, phone and account numbers; the academic year assembled inline 9 times, two ways |
| Most affected | `fee-collection/[enrolmentId]/page.tsx`, `students/page.tsx`, `masters/(setup)/page.tsx`, `allocate/page.tsx`, `divisions/page.tsx`, `submissions/page.tsx`, `lib/applications/labels.ts` |
| Findings | all of P3; P2.12 (admission type, seats); P6.9; P7.17; P11.14 |

**Rule.** *No component prints a raw value.* One module of formatters, and small display components built on it:
`<Money>` (currency, tabular digits, right-aligned, one rule for zero and negative), `<DateText>`, `formatGrade`,
`formatClass`, `formatYear`, `formatAdmissionType`, `formatSeats` ("2 of 25"), `formatPhone`, `formatTrn`, and one
`EMPTY` mark. A lint check, like the existing colour guard, refuses `toLocaleString`, a bare `{x.gradeName}` and a
literal "—" in `app/` and `components/`.

---

## RC3 · One type and size scale for a phone form and a desktop back office

**What is missing.** A density decision. The design system's first principle is "Readable first: body 15 px, inputs
16 px", and `globals.css:136-145` forces 16 px text and a 40 px minimum height on every input "so an iPhone does not
zoom". That is right for the parent's form and wrong for staff who process lists all day on a desktop. Everything
under the H1 then sits inside three pixels (16, 15, 14, 13), in a display typeface with no tabular figures.

| | |
|---|---|
| Instances | 10 font sizes in use, 4 of them within 3 px; `font-medium` 117 times; 25 arbitrary sizes; the H1 string typed in 15 files; 6 control heights (32–47 px); rows 41–61 px; body line-height 1.55 everywhere |
| Most affected | `app/globals.css` (the base rules), `components/Field.tsx`, `components/ui/button.tsx`, every list page |
| Findings | all of P4; P3.7; P5.3; P7.1; P8.16 |

**Rule.** *Two densities, declared once.* The public form keeps the comfortable scale (16 px controls, 44 px targets).
The staff portal gets a dense scale as tokens: text 12 / 13 / 14 / 16 / 20; line-height 1.4; controls 32 and 36 px;
table rows 36–40 px; weights 400 for text, 500 for labels in forms only, 600 for titles and totals. Numbers use a
face with tabular figures. No arbitrary sizes: the scale is the only source.

---

## RC4 · No surface hierarchy: the card is the only layout tool

**What is missing.** Levels. `docs/design-system.md:147` says "every list in a card", and every other region followed:
the white, bordered, 17 px-rounded box is used for tables, forms, records, counters, notes, activity entries, empty
states and documents. The card is 1.08:1 against the page, so a screen is a set of equal boxes with a 20 px gap, and
20 px inside. Nothing can be primary because everything has the same container.

| | |
|---|---|
| Instances | 16 card variants; 48 component uses plus 16 hand-written copies; one radius variable inflating four radii (9.6, 12, 16.8 px, and pills); 52 padding utilities and 120 half-step spacings; 5 table densities; 4 shadows; every neutral tinted purple |
| Most affected | `components/Card.tsx`, `components/LockSection.tsx`, `app/globals.css:63-112`, `dashboard/page.tsx`, `fee-collection/[enrolmentId]/page.tsx`, `masters/fees/page.tsx` |
| Findings | all of P5; P12.10 |

**Rule.** *Three levels and one spacing scale.* Level 0 is the page: neutral, no box. Level 1 is a section: a title
and space, a hairline where needed, a box only when the content is a self-contained object (a table, a record).
Level 2 floats: menus, popovers, dialogs, and only these have a shadow. Radius 4 / 6 / 8. Spacing on a 4 px scale
with a bigger step between sections (24–32) than inside them (12–16). A screen has one primary region.

---

## RC5 · Colour carries too many meanings

**What is missing.** A semantic map. The tokens are clean (the lint guard works), but the choices behind them were
made per component. The brand purple is the page tint, the sidebar, the primary button, links, the current tab, the
focus ring, a status (Submitted), the selected row, the unlocked card and the note boxes. Red means refused, left,
not yet paid, expired and error. Empty values are drawn as amber warnings.

| | |
|---|---|
| Instances | 9 statuses on 6 tones with 3 shared pairs; 5 badge implementations and 8 hand-written pills; purple with 9 meanings; red with 9; amber with 9; one flag on most rows of two lists; up to 3 red chips per row on the fee list |
| Most affected | `components/StatusBadge.tsx`, `components/FlagTags.tsx`, `components/StudentFind.tsx`, `app/globals.css:49-61, 84-112` |
| Findings | all of P6; P3.14; P7.5; P7.7 |

**Rule.** *Colour means one thing, and most of the screen has none.* Neutral greys for the page, lines and text.
The brand purple for the shell and the one primary action per view. Five status roles with fixed meanings: neutral
(in progress, or closed without fault), info (waiting), warning (needs someone's action), success (reached the goal),
danger (refused, error, overdue). Every status in the product is assigned to a role in one table, and one `Badge`
draws them. A property (New, Re-registration, a grade) is text, not a pill. An empty value is never a colour.

---

## RC6 · No page templates

**What is missing.** A small set of page types. Fifteen screens have five header layouts, the title is typed by hand
in fifteen files, filters live in the title row on some pages and under it on others, the main action of a page can
be top-right, in a table row or under a line of pills, and a detail view can be a page, a tab or a block under a
1,000-row list. Width is one value (1,280 px) for lists, forms and settings alike.

| | |
|---|---|
| Instances | 5 header patterns; 15 hand-typed H1s; 7 two-halves grids with unequal content; 4 one-off max-widths; 3 pages with no way back; no 404, error or loading page; 1 detail view rendered under its list |
| Most affected | `masters/(setup)/page.tsx`, `students/page.tsx`, `fee-collection/[enrolmentId]/page.tsx`, `collect/page.tsx`, `allocate/page.tsx`, `divisions/page.tsx`, `app/(staff)/layout.tsx` |
| Findings | all of P9; P2.7; P7.16; P8.1–P8.3 |

**Rule.** *Five templates, and every route declares one.*

| Template | Structure | Routes |
|---|---|---|
| List | header (title, count, actions) · filter bar · table · bulk bar on selection | Submissions, Allocation, Students, Fee accounts, Payments |
| Record | header (breadcrumb, name, key facts, status, actions) · tabs · main column + summary column | Application, Student, Fee account, Division |
| Form | header · one form column (about 480–720 px) · a summary that stays in view · actions pinned | Collect fee, Manual entry, Invite staff |
| Settings | header · sub-navigation · full-width sections, label left and value right | Masters, Fee structure |
| Dashboard | header · stat row · work queues | Dashboard |

Document previews (letter, cards, statement) are a Record tab with a sheet.

---

## RC7 · Navigation follows the build order

**What is missing.** A task model for the sidebar. Links were added as each milestone shipped: seven admission-era
links with no heading, then a "Fee collection" group. The result has two links called "Students", settings split
over two links, one screen with a different name per role, no icons and a current-page state that is 1.34:1 against
its background.

| | |
|---|---|
| Instances | 9 links, 1 heading, 2 duplicate labels, 6 names for one screen (`/allocate`), 3 things called "Fees", 0 icons |
| Most affected | `app/(staff)/layout.tsx:10-24`, `components/StaffNav.tsx` |
| Findings | all of P10; P2.12 |

**Rule.** *Group by the job, name each screen once.* Every link belongs to a named group; a screen has one name in
the sidebar, its page title and every link to it; each link has an icon; the current page is unmistakable. The
grouping itself is a structure change and is evaluated in `06-out-of-scope.md` E.

---

## RC8 · No component contracts

**What is missing.** Components for the things the app does most. shadcn is installed and only `Button` is used.
There is no Input, Select, Table, Badge, Tooltip, Toast, PageHeader, FilterBar, EmptyState or ConfirmDialog, so each
is a class string or a few lines of JSX, retyped: the filter select in six files, the page title in fifteen, the card
sixteen ways, a badge five ways, a link five ways, a confirmation five ways. With no Tooltip and no Toast, text that
should be a tooltip or a toast had nowhere to go except the page (this feeds RC1).

| | |
|---|---|
| Instances | 16 duplicate sets (P11); 40 native selects, 12 native date inputs, 31 native radios and checkboxes; 1 browser `confirm()` behind 23 lock switches; 39 tables with no table component; 20 hand-written empty states; 0 tooltips |
| Most affected | `components/Field.tsx`, `components/Card.tsx`, `components/StatusBadge.tsx`, `components/ActionForm.tsx`, `components/LockSection.tsx`, every page file |
| Findings | all of P11; P7.1–P7.4, P7.8, P7.10; P8.6–P8.12 |

**Rule.** *If it appears three times, it is a component with a contract.* The set this product needs: `PageHeader`,
`FilterBar`, `Table` (density, numeric columns, row link, selection, sticky header, empty state), `Field` (label,
required or optional, hint, error), `Input`, `Select`, `DateField`, `Checkbox`, `Radio`, `SegmentedControl`, `Badge`,
`Tag`, `Count`, `Money`, `DescriptionList`, `Tooltip`, `Toast`, `Alert`, `EmptyState`, `ConfirmDialog`, `Card`,
`Tabs`. Pages compose these and write no visual classes of their own; a lint check refuses the retyped strings.

---

## RC9 · Forms describe their rules instead of expressing them, and start on unsafe defaults

**What is missing.** A form contract. `Field` has a label and a control, nothing else, so required, optional, format
and limit are written as sentences ("Needed for every mode except Cash", "(if known)", "TRN (15 digits)"), required
fields are found through the browser's validation bubble, results are inline text beside a button, and a form's
primary action sits wherever the markup ended. Selects and radios start on their first option, which on two screens
is the most consequential one.

| | |
|---|---|
| Instances | 62 `required` attributes and 0 visible markers; 13 rule sentences that the UI already enforces; 8 limits written as hints; 3 label patterns; 5 confirmation patterns; 5 text-link styles for secondary actions; 4 defaults on sensitive fields (payment mode POS, role Super Admin, refund by account transfer, the first status) |
| Most affected | `components/CollectForm.tsx`, `components/MoneyBack.tsx`, `masters/(setup)/staff/page.tsx`, `components/Field.tsx`, `components/ActionForm.tsx`, `components/FeeLinesForm.tsx` |
| Findings | all of P8; P1's CONDITIONAL and INLINE ERROR rows |

**Rule.** *The form shows its own rules.* Required and optional are marks on the label and follow the rule live. A
limit is an inline error. A format is a mask, a placeholder or a live preview. Every form has one primary action in
a fixed place with Cancel beside it, and money forms keep the amount due, the balance and that action in view. A
choice that changes a money record or a permission never starts pre-selected (the defaults themselves are a
behaviour decision for the owner: `06-out-of-scope.md` B).

---

## How the causes relate

RC8 (no components) is the enabler: without Tooltip, Toast, Field slots, Table, Badge and PageHeader there was nowhere
correct to put help (RC1), rules (RC9), values (RC2), statuses (RC5) or page structure (RC6). RC3 and RC4 are two
decisions in `app/globals.css` and `docs/design-system.md` that every screen inherited. RC1 and RC7 are the only two
that need a decision outside the code (the status of wireframe annotations; the sidebar grouping).

A redesign that starts from the foundation (tokens for density, surfaces and colour roles; the format layer; the
component set; the five templates) fixes most findings without touching a screen's logic, and the screens then
change by composition, one template at a time.

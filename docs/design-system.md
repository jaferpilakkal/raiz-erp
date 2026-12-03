# Design system

How every RAIZ ERP screen looks: the admission portal, fee collection and every portal after them. ADR-018 splits the
work: the wireframe decides what is on a screen (fields, options, actions, order, flows); this file decides how it
looks. The brand comes from the designer's folder "Raiz Works" (brand book, logo, letterhead, brochures). The first
look, direction **A, "Roots"** (`docs/design/directions/index.html`), was chosen on 19 Nov 2026; the redesign of
1 Dec 2026 (ADR-036, ADR-037; the plan is `docs/plans/ui-redesign.md`, the direction the owner approved is
`docs/design/redesign/index.html`) keeps the brand colours and changes the rest: Inter on staff screens, true-grey
neutrals, five status roles, one `Badge`, two densities, a display-format layer, five page templates. The audit it
answers is `docs/ui-audit/` (start at `04-summary.md`); `docs/ui-audit.md` is the older one.

**State of the build.** The tokens, the two densities, the typeface wiring and the lint guards exist (stage 1). The
components of "The component set" and the display-format layer do not exist yet; each row names the stage that
builds it. Until a stage lands, a screen keeps its current part (`StatusBadge`, `Card`, `NavTabs` and the rest, see
"Parts that exist today") and the rule here is what the new part must do. The product rules in `CLAUDE.md` come first
and are not changed by anything below.

## Principles

- **Raiz, not a template.** Deep purple sidebar, one purple action per view, the root mark. The yellow-and-green
  ribbon appears on sign-in and the parent pages' bar only. Colour carries meaning; it is not decoration.
- **A status is a dot and a word.** One `Badge`. No tinted pill, no second look for the same meaning.
- **The page is white; a box is a hairline, not a fill.** One sunken tint for summary panels. Shadows only on what
  floats (menus, popovers, tooltips, toasts, dialogs).
- **Two densities, one component.** Staff screens are dense (a tool used all day); the parent form and sign-in are
  comfortable (used once, often on a phone). A component reads the density; it does not have two versions.
- **Nothing prints a raw value.** Dates, money, grades, phone numbers and empty values go through the format layer.
- **A component sets the look, a page composes.** Pages write no visual classes of their own.
- **Same content, any width.** Nothing scrolls sideways on a 375 px phone; a wide table scrolls inside its own box.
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
| Sign in, Forgot password, Set password frame; the ribbon | `components/AuthShell.tsx` |
| Parent pages' brand bar | `app/(public)/layout.tsx` |
| Logos, favicon | `public/brand/logo-white.png`, `public/brand/logo-colour.png`, `public/brand/mark-white.png`, `app/icon.png` |
| Display formats that exist today | `lib/format.ts` |
| Guard test (font wiring, input edge, brand purple, contrast of the token pairs) | `lib/__tests__/design-tokens.test.ts` |
| Colour guard, run by `pnpm lint` | `scripts/design-colours.mjs` (test: `scripts/__tests__/design-colours.test.ts`) |
| Scale guard, run by `pnpm lint` | `scripts/design-scale.mjs`, its list `scripts/design-scale-pending.json` (test: `scripts/__tests__/design-scale.test.ts`) |
| The plan, stage by stage, with the numbers each stage must meet | `docs/plans/ui-redesign.md` |
| The product register: who uses it, what it must not look like | `PRODUCT.md` |
| New components (stage 3 and 4), one file each | `components/ui/` (today only `button.tsx`) |

### Parts that exist today

These stay in use until the stage named in the table replaces them. New code uses the new part once it exists, and
the old part before that.

| Part | File | Replaced in |
|---|---|---|
| `Button`, `buttonVariants` | `components/ui/button.tsx` | stage 3 (variants and heights) |
| `StatusBadge`, `chip(tone)`, `STATUS_TONE` | `components/StatusBadge.tsx` | stage 3 (`Badge`) |
| `FlagTags` | `components/FlagTags.tsx` | stage 3 (`Badge`) |
| `Card`, `cardTable` | `components/Card.tsx` | stage 6 (`Section`, `Table`) |
| `NavTabs`, `TAB`, `TAB_ROW` | `components/NavTabs.tsx` | stage 4 (`Tabs`) |
| `Field`, `inputClass`, `choiceClass`, `legendClass`, `fileClass` | `components/Field.tsx` (removed in stage 12; `PhoneInput` is `components/PhoneInput.tsx`) | stage 4 and 12 |
| `Val`, `recordGrid` | `components/RecordSections.tsx` | stage 7 (`DescriptionList`) |
| `LockSection` | `components/LockSection.tsx` | stage 3 and 4 (rebuilt from the new parts; it stays) |
| `Dialog` | `components/Dialog.tsx` | stage 3 (restyled) |
| `PickerForm` | `components/PickerForm.tsx` | stage 6 (`ScopeBar`, `FilterBar`) |
| `LinkPending` | `components/LinkPending.tsx` | stays |

## Type

Staff screens use **Inter** (400, 500, 600) with tabular figures on every number. The parent pages and sign-in use
**Poppins** (400, 500, 600, 700). Documents use Poppins (see Documents). `--font-ui` is Poppins by default and Inter
under `[data-density="dense"]`; `--font-sans` and `--font-heading` follow it. Six steps, set per density; no other
size class is allowed (document previews keep their print sizes). The Tailwind classes read the steps through
`--text-<step>` and `--text-<step>--line-height`.

| Step (class) | Variables | Dense (staff), size / line | Comfortable (parent form, sign-in) | Weight | Used for |
|---|---|---|---|---|---|
| `text-xs` | `--step-xs`, `--step-xs-lh` | 12 / 16 | 13 / 18 | 400; 500 in table headers | table headers, hints, tags, counts, breadcrumbs, meta lines |
| `text-sm` | `--step-sm`, `--step-sm-lh` | 13 / 20 | 14 / 20 | 400; 500 for labels, buttons, a row's name | table cells, controls, labels, values, sidebar links |
| `text-base` | `--step-base`, `--step-base-lh` | 14 / 20 | 16 / 24 | 400 | prose: dialogs, alerts, empty states; on the parent form, controls and body |
| `text-lg` | `--step-lg`, `--step-lg-lh` | 16 / 24 | 18 / 26 | 600 | section titles, dialog titles |
| `text-xl` | `--step-xl`, `--step-xl-lh` | 20 / 28 | 24 / 32 | 600 | the page title |
| `text-2xl` | `--step-2xl`, `--step-2xl-lh` | 24 / 32 | 28 / 36 | 600, tabular | stat figures, the key amounts on a money screen |

Weights: 400 for text; 500 for form labels, table headers, buttons and the name that links a row; 600 for titles,
totals and key figures; 700 is not loaded for Inter. No capitals, no letter spacing. Line heights are the table's; no
other is set. Below 640 px a dense control takes 16 px text (base styles in `app/globals.css`).

## Spacing and radius

- **Spacing:** 4, 8, 12, 16, 24, 32, 48 px (Tailwind `1 2 3 4 6 8 12`). Half steps are refused outside
  `components/ui/`. Inside a control group 8; between fields 16; inside a section 12 to 16; between sections 32; the
  page's edge 24 (16 on a phone); the page header to the content 24.
- **Radius:** `--radius-sm` 4 px (tags, checkboxes), `--radius-md` 6 px (controls, buttons, menu items),
  `--radius-lg` 8 px (boxes, dialogs, popovers). Fully round only for the avatar, a status dot and a `Count`.
  `--radius-xl` to `--radius-4xl` are 8 px aliases until stage 13 removes them; `rounded-xl` and larger are refused
  by the scale guard.

## Surfaces: three levels

| Level | What | Look | Used for |
|---|---|---|---|
| 0, page | `--background` white | no box, no border | the work area; a list's table sits straight on it |
| 1, section | a title and space; where the content is one object, a box: white, 1 px `--border`, 8 px corners. A summary panel is sunken: `--muted`, no border | no shadow | a table, a record, a form panel; the summary beside a form |
| 2, floating | `--popover` white, 1 px border, one of two shadows | the only shadows in the product | menus, popovers, tooltips, toasts, dialogs |

The two shadows are `--shadow-menu` (menus, popovers, tooltips, toasts) and `--shadow-dialog` (dialogs). A screen
has one primary region. Sections are told apart by space and titles (32 px between, 12 to 16 inside), not by equal
boxes.

## Colour roles

Tokens are in `app/globals.css`; a Tailwind class is the token without `--` and with its prefix (`text-foreground`,
`bg-muted`, `border-input`). Neutrals are true greys: no purple tint on the page, lines or text. Contrast is checked by
`lib/__tests__/design-tokens.test.ts`.

| Role | Token | Value | Contrast | Use |
|---|---|---|---|---|
| Ink | `--foreground` | `#18181b` | 17.7:1 on white | text, values |
| Secondary | `--muted-foreground` | `#52525b` | 7.7:1 | labels, table headers |
| Tertiary | `--subtle-foreground` | `#6b6b76` | 5.3:1 (4.9:1 on sunken) | hints, placeholders, meta, the empty mark |
| Hairline | `--border` | `#e0e0e4` | decoration | box and row lines |
| Control edge | `--input` | `#8a8a94` | 3.4:1 (WCAG 1.4.11) | input, select, checkbox edges |
| Sunken | `--muted` | `#f7f7f8` | | summary panels, a totals row |
| Hover, selected | `--accent` | `#f1f1f3` | | a hovered menu item, the selected row |
| Secondary fill | `--secondary` | `#f1f1f3` | | a quiet fill (secondary surfaces) |
| Brand | `--primary` | `#6e4099` (hover `--primary-hover` `#5b3382`) | 7.4:1; white on it 7.4:1 | the one primary action per view, text links, the focus ring (`--ring`) |
| Destructive | `--destructive` | `#b42318` | | a refusal, a destructive action |
| Sidebar | `--sidebar` | `#2e1a47` | links `--sidebar-foreground` `#c9bcdb` 8.6:1 | the staff sidebar; the current link takes `--sidebar-current` `#875bb7` (3:1 against the sidebar) with white 600 text; hover `--sidebar-accent`; focus `--sidebar-ring` yellow |
| Brand colours | `brand-purple`, `brand-deep`, `brand-green`, `brand-yellow` | `#6e4099`, `#2e1a47`, `#47a87e`, `#fcd535` | | the logo, the ribbon on sign-in, the parent pages' bar, the sidebar's avatar and mark. Nowhere else. Yellow is never text; green is never text on white |

Focus is a 3 px `--ring` outline 2 px off the element (yellow in the sidebar).

### Status roles

Five roles. Each has a dot colour, a text colour and a soft fill: `--status-<role>-dot`, `--status-<role>-text`,
`--status-<role>-soft` (Tailwind: `bg-status-info-dot`, `text-status-danger-text`, `bg-status-warning-soft`). `Badge`
uses the dot and ink text; `Alert` uses text and soft. Every dot is 3:1 or better on white; every text colour 5.6:1
or better on its soft fill.

| Role | Means | Dot | Text | Soft |
|---|---|---|---|---|
| neutral | nothing to do, or closed without fault | `#8a8a94` | `#3f3f46` | `#f1f1f3` |
| info | in progress, waiting for the office's next step | `#2e6fd9` | `#1d4f91` | `#eaf2fd` |
| warning | waiting on someone, or needs a look | `#c77700` | `#8a5300` | `#fdf3e1` |
| success | reached its goal | `#2e9467` | `#1f6b4b` | `#e6f4ec` |
| danger | refused, failed, or blocks | `#d92d20` | `#b42318` | `#fdeceb` |

The old names (`status-office`, `status-parent`, `status-ok`, `status-enrolled`, `status-closed`, `status-done`, each
with `-soft`) are aliases in `app/globals.css` that point at the roles above. New code does not use them; stage 3
removes the last use and the aliases.

## Status table

Every status, flag and chip has one role. One `Badge` draws every row marked "Badge"; nothing else draws a status
(`StatusBadge` and `chip()` do it until stage 3). The source is `docs/plans/ui-redesign.md` section 4.5.

| What | Value | Role | Drawn as |
|---|---|---|---|
| Application, enrolment | Submitted | info | Badge |
| | Needs info | warning | Badge |
| | Approved | info | Badge |
| | Enrolled | success | Badge |
| | Completed | neutral | Badge |
| | Rejected | danger | Badge |
| | Withdrawn | neutral | Badge |
| Student | Active | success | Badge |
| | Alumni | neutral | Badge |
| | Withdrawn | neutral | Badge |
| Flag | Emirates ID expired | danger | Badge |
| | Possible duplicate | danger | Badge |
| | Sibling to verify | warning | Badge |
| | Photo missing | neutral | Badge |
| Term | Paid | success | Badge |
| | Part paid | warning | Badge |
| | Unpaid | neutral | Badge |
| | Overpaid | info | Badge |
| | Not due | | muted text, no dot |
| | a term with nothing in it | | the empty mark |
| Sibling result (list column) | Verified | success | Badge |
| | Not eligible | neutral | Badge |
| | Claimed | warning | Badge (the export's word stays) |
| Checks | Unique, Valid, Pass | success | Badge |
| | Taken, Expired | danger | Badge |
| Sibling search | Active, Not active | success, neutral | Badge |
| Payment | Cancelled | neutral | Badge; the row muted, the amount readable |
| Header facts | Sibling verified | success | Badge |
| | institution, admission type, grade, year | | plain text in the header's meta line |
| Table cells | New, Re-registration | | plain text |
| Empty drawn as a warning | Not assigned (class teacher), none (no division) | | the empty mark |
| | Photo pending (cards) | neutral | Badge, worded "Photo missing" |
| Facts | Current (year), Main, Inactive, Full, Added | | `Tag` |
| | Generated, "{n} generated" | | plain text |
| Counts | tab counts, the number beside a title | | `Count` |
| Dashboard counters | | | none: stat tiles carry no colour |
| Notes | what a step will do, a warning, a decision made, a refusal | by tone: info, warning, success, danger | `Alert`; no dashed style |

On a list with a Sibling column the "Sibling to verify" flag is not repeated in the Flags column. The Flags cell
shows the most severe flag by name and "+n" for the rest, with the full list in a tooltip; no flags shows nothing.

## Heights

| Element | Dense (staff) | Comfortable (parent form, sign-in) |
|---|---|---|
| Input, select, button | 32 px (`sm`: filter bars, table rows) and 36 px (`md`: forms) | 44 px |
| Icon button, lock switch | 32 px | 44 px |
| Checkbox, radio | 16 px box in a 24 px target | 20 px box in a 44 px row |
| Table header / row / row holding a control | 32 / 36 / 40 px, one line of text, long names cut with the full text on hover | not used |
| Tab | 36 px | 44 px |
| Sidebar | 240 px wide, links 32 px | none |
| Dialog | 400 or 560 px wide | full width less 16 px on a phone |

Today `app/globals.css` sets the base input height (44 px comfortable, 36 px dense), the 16 px text under 640 px, and
a 36 px table row. The 32 px size, the icon button, the 24 px checkbox target, the 240 px sidebar (248 px today) and
the tab heights come with the components (stages 3 to 5).

## Icons

`lucide-react` only: 16 px (14 px beside 12 px text), stroke 1.75, hidden from screen readers beside text, with a
name and a tooltip when alone. One per sidebar link: Dashboard `LayoutDashboard`, Submissions `Inbox`, Allocation
`ListChecks`, Divisions `Rows3`, Students `GraduationCap`, Fee accounts `Wallet`, Payments `Receipt`, Masters
`Settings`, Fee structure `Table2`. Typed glyphs are not used as icons: no "⚙", "→", "←", "✕", "↺", "🔍", "+" or "×"
(use a chevron or a breadcrumb, `X`, `RotateCcw`, `Search`, `Plus` in an "Add ..." button). The sidebar and its icons
are stage 5.

## The display-format layer

Rule: no component prints a raw value. One module, `lib/format.ts`, and four display components in `components/ui/`.
**Built in stage 2.** Today `lib/format.ts` has `formatAed`, `formatFils`, `dirhamsInWords`, `formatDate` and
`formatDateTime`; their outputs do not change (documents and exports use them). The `lib/format.ts` table below is
the contract each new function is tested against, with exactly these inputs and outputs.

| Formatter or component | Input | Output |
|---|---|---|
| `formatGrade(name)` | `GRADE-3`, `KG-1`, `PRE-KG`, `GRADE-10`, `Nursery` | "Grade 3", "KG 1", "Pre-KG", "Grade 10", "Nursery" (a name outside the three patterns is shown as stored) |
| `formatClass(grade, division)` | (`GRADE-3`, `A`), (`KG-1`, none), the joined label `GRADE-4 · B` | "Grade 3 A", "KG 1", "Grade 4 B" |
| `formatYear(label)` | `2027-2028` | "2027–2028" (en dash); with `{ ay: true }` "AY 2027–2028" |
| `formatAdmissionType(type)` | `new`, `re_registration` | "New admission", "Re-registration"; with `{ short: true }`, in a column headed "Type": "New", "Re-registration" |
| `formatSeats(allocated, capacity)` | (2, 25), (25, 25), (26, 25) | "2 of 25", "25 of 25", "26 of 25"; `isFull(25, 25)` is true and draws the tag "Full" |
| `formatMoney(n)` | 2700, 0, -500, 1234567 | "AED 2,700", "AED 0", "−AED 500" (a real minus sign), "AED 1,234,567" |
| `<Money value>` | 2700, none | "AED 2,700" in tabular digits, never wrapping; `bare` gives "2,700" for a column headed "(AED)"; none gives the empty mark |
| `<Money fils>` (VAT lines only) | 154476 | "AED 1,544.76" (from `formatFils`, unchanged) |
| `formatDate(iso)` (exists) | `2026-12-01` | "1 Dec 2026" |
| `formatDateTime(date)` (exists) | a moment | "14 Nov 2026, 13:05" (UAE time) |
| `<DateText value>` | an ISO date or a moment, none | a `<time>` with the text above, the empty mark |
| `formatPhone(stored)` | `+971500000000`, `+97125551234`, `+447700900123` | "+971 50 000 0000", "+971 2 555 1234", as stored |
| `formatTrn(trn)` | `100000000000003`, anything not 15 digits | "100 0000 0000 0003", as stored |
| `formatIban(iban)` | `AE070331234567890123456` | "AE07 0331 2345 6789 0123 456" |
| Emirates ID | `784-2019-1234567-1` | as stored (it is saved with its dashes) |
| `formatDiscount(percent, flat)` | (10, 100), (10, 0), (0, 100) | "10% + AED 100", "10%", "AED 100" |
| `<NumberFormat>` (admission, receipt, credit note) | the template, the next number, the first number | line 1 the next real number, "RLC-T1-2027-0006"; line 2, 12 px monospaced and muted, the template and "starts at 1" |
| `EMPTY`, `<Empty />` | none, an empty string | "–", muted, read out as "None"; replaces every other empty mark and blank cell |

Money: outside a table "AED 2,700"; inside a table the column header carries "(AED)" and the cells are figures only,
right-aligned. In whole dirhams everywhere (`CLAUDE.md`); the VAT split is the one place in fils. Not formatted on
screen: what a screen that mirrors paper shows (`LetterView`, `CardView`, `TermStatementSheet`, the print pages). They
print what the paper prints, grade names included. Label maps and read functions (`FLAG_LABEL`, `siblingLabel`,
`transportLabel`, `STATUS_LABEL`) are not changed: they are written into the submissions CSV; the screens format
around them. The scale guard refuses `toLocaleString(` and a typed "—", "–" or "·" in JSX text, outside the files
still on its list.

## The component set

All in `components/ui/`. Pages compose them and write no visual classes of their own. **None of these exists yet
except `Button`** (and `components/Dialog.tsx` and `components/LockSection.tsx`, which are rebuilt). "Built" is the
stage that writes the component; "Used from" is the stage that first puts it on a screen. Native form controls stay
native elements, restyled; Radix is used only for what has no native element (tooltip, popover, toast).

| Component | Contract, in one line | Replaces | Built | Used from |
|---|---|---|---|---|
| `Badge` | `role` and text in, a dot and the text out; the only way to draw a status | `StatusBadge`, `chip()`, `FlagTags`' classes, `SiblingCheck`'s chip, hand-written pills | 3 | 3 |
| `Tag` | a neutral fact: outlined, 4 px corners, 12 px | grey pills, "main", "inactive", "added" | 3 | 3 |
| `Count` | a number beside a title or tab, tabular | three count styles | 3 | 3 |
| `Alert` | `tone` and content; `role="alert"` when it reports a refusal and takes focus | dashed purple, amber, red and green boxes | 3 | 3 |
| `Tooltip`, `Hint` | text on hover and on keyboard focus; `Hint` is the `?` beside a label or title | nothing | 3 | 3 |
| `Help` | a `?` that opens a popover on click, for help longer than a sentence | the rules cards and worked examples | 3 | 7 |
| `Toast` | `role="status"`, one line, leaves after 5 seconds, stays while focused | inline "Done." beside buttons, the "Form saved" banner | 3 | 3 |
| `ConfirmDialog` | a question, what will happen, one confirm (red when it cancels something), one way out | `window.confirm`, the inline two-step, two-exit money dialogs | 3 | 3 |
| `Dialog` | the existing one, restyled: 8 px corners, the dialog shadow, one "Close" | itself (`components/Dialog.tsx`) | 3 | 3 |
| `Button` | variants `primary`, `secondary`, `ghost`, `danger`, `link`, `icon`; sizes `sm` 32 and `md` 36; `pending` | today's six variants and three heights; hand-written link styles; raw `<button>` | 3 | 3 |
| `Field` | label, a required mark that follows the rule, hint, error; wires `aria-describedby` and `aria-invalid` | `Field`, `F` and `G` (`AdmissionForm`), `Input` and `Phone` (`RecordSections`) | 4 | 4 |
| `Input`, `Textarea` | sizes `sm` and `md`; a red edge when refused | `inputClass`, `control`, inline strings on the sign-in forms | 4 | 4 |
| `Select` | the native element with the system's arrow; sizes `sm`, `md` | `sel` typed in six files, `inputClass` on 40 selects | 4 | 4 |
| `DateField` | shows "1 Dec 2026"; the native date input underneath holds the value | 12 native date inputs | 4 | 4 |
| `Checkbox`, `Radio` | the native element, 16 px, in a 24 px target, label beside | `choiceClass`, bare controls | 4 | 4 |
| `SegmentedControl` | radios drawn as one joined control, for 2 to 5 choices | the row of payment-mode radios | 4 | 9 |
| `FileInput` | a secondary button and the file's name; the size limit said only when broken | `fileClass` | 4 | 4 |
| `Tabs` | links with `aria-current`, a `Count` slot, no scroll box on desktop | `NavTabs`, `TAB` and `TAB_ROW` by hand, pill links, bordered links | 4 | 4 |
| `EmptyState` | one sentence, an optional action | hand-written variants | 4 | 4 |
| `PageHeader` | breadcrumb, title, `Count`, meta line, status, actions on the right | one class string in 15 files; five header layouts | 4 | 5 |
| `MetaList` | short facts of one kind on one line; it draws the separators itself | the middle dot typed by hand in metadata lines | 4 | 5 |
| `Section` | a title (16 px, 600), an optional `Hint`, actions, content; `boxed` or `sunken` when asked | `Card` and its variants | 4 | 6 |
| `ScopeBar`, `FilterBar` | labelled controls under the header; shows what is applied; "Clear" | `PickerForm` rows, two `<form role="search">`, pill pickers | 4 | 6 |
| `Table` | density, column types (`text`, `numeric`, `money`, `date`, `status`, `actions`), sticky header, row count, selection with a bulk bar above, selected row, total row, empty state | hand-styled tables, `cardTable`, five paddings, three total rows, two header styles | 4 | 6 |
| `DescriptionList` | label and value pairs; `columns` or label-left for settings | `Val` and `recordGrid`, tables used as lists | 4 | 7 |
| `Money`, `DateText`, `Empty`, `NumberFormat` | the format layer above | `formatAed` calls, bypasses, nine empty marks | 2 | 2 |

Rules that hold for the set:

- A status is a `Badge`; a neutral fact is a `Tag`; a number beside a title is a `Count`; a note is an `Alert`.
- Buttons: one primary action per view. Workflow actions (approve, request info, reject, verify, allocate, update
  status) are ordinary buttons; changing a saved record goes through the lock switch. A link that acts as a button
  takes the button's classes, not its own.
- A form's refusal is one `role="alert"` `Alert` that takes focus; a field's error sits under it and its edge turns
  red (`aria-invalid`).
- Help longer than a sentence goes behind a `Help` popover. No help drawer is built.
- A waiting link shows the `LinkPending` bar; a running button is disabled and shows its spinner (`<Button pending>`).
  Staff links take `prefetch={false}` (ADR-020).
- A dialog is a native `<dialog>` (focus stays inside, Esc closes), shown from the URL where the page already does
  that, so a reload never loses it.
- **Lock switch.** `LockSection` stays (the product rule) and is rebuilt from these parts: the box, the unlabelled
  switch with a tooltip ("Unlock to change"), the question in `ConfirmDialog` ("Unlock this section? Changes are
  recorded with your name."), asked every time, and an unlocked state anyone can see: a brand-coloured edge and a
  sunken foot holding Save and Cancel. The switch is a small square button with a drawn lock (`Lock` and `LockOpen`
  from `lucide-react`), `role="switch"`, with an `aria-label` of the form "Unlock ...". Today's `LockSection`
  (`components/LockSection.tsx`) does this with the old look until stages 3 and 4.
- **Layout safety.** `fieldset` and every grid child have `min-width: 0` (base styles), so a long label or a table
  never pushes a phone page sideways. A table sits in an `overflow-x-auto` box (made `position: relative` globally so
  a screen-reader-only header cannot stretch the page).

## The five page templates

Every staff route declares one. Width is the template's, not one value for all. **The templates are built stage by
stage (5 to 11); today the pages use `max-w-7xl` and `Card`.**

| Template | Structure | Width | Routes |
|---|---|---|---|
| **List** | header (title, count, actions), scope and filter bar, table, a bulk bar above the table once a row is ticked | full | `/submissions`, `/allocate`, `/students` (the list), `/fee-collection`, `/fee-collection/payments` |
| **Record** | header (breadcrumb, name, key facts, status, actions), tabs, a main column and a 320 px summary column | 1200 px | `/applications/[id]` and its Fees, Letter and Activity tabs; `/students?open=...` (the opened student); `/fee-collection/[enrolmentId]` and `/statement`; `/divisions` and `/divisions/[id]/cards` |
| **Form** | header, one form column of 480 to 560 px, a summary that stays in view, Save and Cancel together, always visible | 960 px | `/fee-collection/[enrolmentId]/collect`, `/submissions/new`; the same rules inside a dialog (refund, cancel receipt) and inside a settings section (Invite staff) |
| **Settings** | header, sub-navigation (tabs), full-width sections, label left and value right | 960 px (the fee table may use the full width) | `/masters` and its five other tabs, `/masters/fees` |
| **Dashboard** | header, a row of stat tiles, work queues | 1200 px | `/dashboard` |

Outside the five, unchanged in structure: the sign-in pages (`AuthShell`), the parent pages (`/apply`, `/apply/done`)
and the print pages. A document preview (letter, cards, statement) is a Record tab with a sheet.

**The page header**, the same on every staff page (`PageHeader`, stage 4, used from stage 5):

1. a breadcrumb, 12 px, on every page below a list ("Fee accounts / Bilal Sample"): the way back;
2. the title: a noun, 20 px, 600, with nothing joined to it by a dot; a list's count beside it as a `Count`; a
   record's status beside it as a `Badge`;
3. a meta line of plain facts (`MetaList`): institution, grade and class, admission type, year;
4. actions on the right: one primary, the rest secondary;
5. under it, tabs or the scope bar. Filters never share the title's row.

**The staff sidebar** (stage 5): Dashboard; Admissions (Submissions); Academics (Allocation, Divisions, Students);
Finance (Fee accounts, Payments); Settings (Masters, Fee structure). Addresses do not change; Fee structure is still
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
- **The list of files not yet migrated, `scripts/design-scale-pending.json`.** Files on it are skipped. It may only
  shrink: a listed file with no violation left fails (remove it from the list), and a file added to the list that is
  not on the list on `main` fails. Each stage removes the files it migrates; stage 13 deletes the list and the guard
  then covers everything. Never add a file to it to make a check pass.

## New portal checklist

Each of the eight portals after admissions and fee collection starts from this list, so it looks like the rest of
RAIZ ERP.

1. Wireframe first (ADR-018): build what is drawn; this file decides how it looks.
2. Pages sit inside the staff frame (`app/(staff)/layout.tsx`, `StaffNav`), which sets `data-density="dense"`. Add the
   portal's links to the sidebar under the portal's group, not a second navigation, one `lucide-react` icon each.
3. Pick one of the five templates (List, Record, Form, Settings, Dashboard) for every route, with its width and its
   `PageHeader`: breadcrumb, noun title, `Count` or `Badge`, meta line, one primary action.
4. Colours from the tokens only; both lint guards must pass without a new entry in `scripts/design-scale-pending.json`.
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
9. Every table is a `Table` in an `overflow-x-auto` box; a list sits straight on the page; money columns are headed
   "(AED)" with figures only, right-aligned.
10. Copy follows the Copy section: noun titles, one term per concept, a required mark that follows the rule, no
    build-voice strings.
11. Printed output is a document: it follows the Documents section, never the screen styles.
12. Check each screen at 1440 and 375 px (Checking a change): no sideways scrolling, nothing too faint to read.

## Documents (PDFs)

Every printed document is drawn by `@react-pdf/renderer`, which reads none of these styles, on one frame (direction
"Register", `docs/plans/doc-redesign.md`, ADR-035). Where it lives:

| What | File |
|---|---|
| Fonts (Poppins, Poppins Tabular for amounts), colours, the type scale, `fit`, `lineCount` | `lib/documents/pdf/brand.ts`, `lib/documents/pdf/fonts/` |
| The A4 frame: margins and grid, head, title row, section heads, ruled rows, money box, signatures, COPY and CANCELLED, the page foot | `lib/documents/pdf/frame.tsx` |
| Letter, receipt, refund letter and credit note, cards | `letter.tsx`, `receipt.tsx`, `refund.tsx`, `cards.tsx` beside it |
| Every document rendered with fictional data, to look at a change | `DOC_SAMPLES=<folder> pnpm vitest run lib/documents/__tests__/samples.test.ts` |

- **Page.** A4, margins 14 mm top and foot, 18 mm left and right: a 174 mm text block in halves (18 pt gutter) and
  quarters. Everything starts on the left edge, the half, a quarter or ends on the right edge.
- **Head.** The institution's name (12 pt semibold, deep purple) and address (and TRN on money documents) left, the logo
  right (34 pt high), a 1.5 pt purple rule under both, as Raiz's letterhead draws it. An uploaded letterhead replaces
  it on the letter, at most 66 pt high.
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
- **Cards** (CR80, 85.6 × 54 mm, 8 to an A4 sheet at 100 %, a 0.4 pt keyline to cut on): a 7.5 mm deep-purple band
  with the white root mark (`public/brand/mark-white.png`) and the header; the yellow-and-green ribbon; the photo
  25 × 31.25 mm; the name across the full width (11 pt, 8.5 pt when it would take three lines); the other facts beside
  a 17 mm QR whose foot lines up with the photo's; an empty value prints "–".
- **Templates.** A layout change bumps the template id; old documents keep printing as they were made (ADR-008). The
  current ids are `letter-3`, `card-3`, `receipt-v2`, `refund-letter-v2`, `credit-note-v2`; the older ids, on test
  data only, print in them until the go-live wipe (ADR-035).
- **Screens that mirror paper.** The Letter tab (`LetterView`), the card previews (`CardView`) and the term statement
  (`TermStatementSheet`, printed from `app/print/statement` on A4 with the same margins) follow the frame; they are
  exempt from the 13 px floor.

## Checking a change

Build, then for every screen at 1440 and 375 px: no sideways scrolling, axe-core clean (WCAG 2.0–2.2 A/AA), and a
look against the mock-up. The audit's script did this on 19 Nov 2026: 23 screens, no page wider than the phone,
no axe violation. If a style change seems to have no effect after `pnpm build`, delete `.next` and build again: on
this PC Turbopack once kept an older compiled `globals.css`.

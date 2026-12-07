# Plan: UI redesign of both portals (UI-R)

**Asked** (the owner, 1 Dec 2026): the UI "looks amateur" and must become a professional back-office product. The
audit (`docs/ui-audit/`, PR #99) is approved, word for word: "Approve, plan it". This is the plan. **Status: approved by the owner** (Q16,
WhatsApp, 1 Dec 2026 20:30 UAE, word for word: "All as recommeded, A for all questions"). Stage 0 is done: drawn (`docs/design/redesign/`, `PRODUCT.md`,
PR #104) and **the direction approved by the owner** (Q17 A, in the app, 1 Dec 2026 22:13 UAE, word for word: "Q17 A: approve"). Stage 1 is
next.

**Sources.** ADR-036 (the ground rules) and ADR-018; the roadmap's UI-R; the audit: `03-root-causes.md` (the nine
rules, this plan's backbone), `02-findings.md` (156 findings), `01-helper-text.md` (158 strings), `04-summary.md`,
`05-instances.md`, `06-out-of-scope.md`, `00-inventory.md`; `docs/design-system.md` and `app/globals.css` (what is
replaced); `tests/e2e/` (what breaks when words change). ADR-037 holds the technical decisions that outlive this
plan.

**Goal.** The staff portal reads as a dense, calm, daily-use admin tool (the quality of Linear, Stripe Dashboard,
Vercel, Notion's admin): values shown as words and money, lists of twenty rows, one way to do each thing, help that
appears when it is needed. Nothing about how the product works changes.

**How to use this file.** Fourteen stages, each its own branch and pull request, each able to ship alone, in the order
of ADR-036 point 5. One checkbox per task with its check; tick a task in the commit that completes it;
`docs/status.md` names the first unticked one. One stage per session (`docs/workflow.md` §2, §11); a stage's session
may break its tasks down further (`superpowers:writing-plans`), but may not add scope.

**Q12 to Q15 are answered**: the owner, in the app, 1 Dec 2026 19:55 UAE, word for word: "Q12 A, Q13 A, Q14 A, Q15 A"
(ADR-036). The redesign ships before go-live, in stages; staff screens are set in Inter; money reads "AED 2,700"; the
sidebar is grouped by task with one name per screen. The plan is written on these as settled (§2).

---

## 1. Ground rules (ADR-036; not reopened here)

1. **UI and visual only.** Allowed: typography, spacing, colours, surfaces, component styling, table density, icons,
   copy wording, the formatting of displayed values, and how an existing rule is presented (a tooltip, an inline
   error, a conditional field). Not allowed: any change to a business rule, a validation, a status or transition, a
   permission, a route, the data model, an API or a default.
2. A wireframe's annotations are not screen content. Every explanatory sentence is one of six things (a field hint,
   a tooltip, a condition the UI shows, an inline error, feedback after an action, an empty state) or it leaves the
   screen. The rule a note described stays enforced in code and tested.
3. The design system is rewritten; the brand stays (Raiz purple, the logo, the ribbon on sign-in).
4. Two densities: the parent form keeps phone sizes; the staff portal becomes dense desktop and still must not break
   at 375 px.
5. Foundation first: tokens, the display-format layer, the component set, the app shell, then screens by template.
6. The lock switch and the ban on the word "edit" stay (`pnpm lint` enforces the word).
7. Nothing from `06-out-of-scope.md` B to G is in scope, except what the owner has picked: the sidebar's regrouping
   (section E, E1 to E3; Q15 A). The other items are listed once, in §13, for the owner to pick.
8. Acceptance is measured with `docs/ui-audit/tools/` against the audit's numbers.

Two more, added by this plan (ADR-037):

9. **Nothing that reaches a CSV file or a printed document changes.** Exports and PDFs are not part of the redesign.
   Labels they share with the screens keep their words (§8), and the functions that feed them are not touched.
10. **No new dependency.** Everything needed is installed: `radix-ui` (tooltip, popover, toast), `lucide-react`,
    `class-variance-authority`. The typeface comes through `next/font`, as Poppins does today.

---

## 2. Owner decisions

**Answered** by the owner in the app, 1 Dec 2026 19:55 UAE, word for word: "Q12 A, Q13 A, Q14 A, Q15 A" (recorded in
`docs/status.md` and ADR-036).

| Question | The answer | Where it lands in this plan |
|---|---|---|
| **Q12** when | A: before go-live, in stages; go-live and the client's UAT wait for it | §12: the stages reach production one by one; the client's UAT starts after stage 13 |
| **Q13** typeface | A: Inter for the staff screens (tables, forms, amounts); Poppins stays on sign-in, the parent form and every printed document | §4.1, task 1.3. It reverses "Poppins only" for the staff screens only; the documents keep Poppins (ADR-035 unchanged) |
| **Q14** money | A: "AED 2,700": whole dirhams, no decimals | §5 (`formatMoney`), task 2.1. The VAT lines of a receipt keep their fils |
| **Q15** sidebar | A: grouped by task (Admissions, Academics, Finance, Settings); each screen has one name; the two "Students" become "Students" and "Fee accounts"; same pages, same permissions | §3 decision 14, §8's glossary, tasks 5.1 to 5.3. The regrouping of `06-out-of-scope.md` section E (E1 to E3) is therefore in scope; the rest of B to G stays out |

**The plan itself (Q16)** is approved: the owner on WhatsApp, 1 Dec 2026 20:30 UAE, word for word: "All as recommeded, A for all questions" (A:
approve the plan; the same message repeats A for Q12 to Q15).

**To ask when it is ready.** The direction (stage 0): three mocked screens for the owner's approval before the
foundation is built. **Answered: Q17 A**, the owner in the app session that drew stage 0, 1 Dec 2026 22:13 UAE, word for word (the reply button under the
three pictures): "Q17 A: approve". The direction is approved (A: approve the direction; B was: changes first).

**What the approval of this plan also covers**, because each sits close to the line between look and behaviour and the
owner should see it named:

1. On Fee accounts (F1) the "Payment" filter and the four tabs set the same thing; the filter leaves, the tabs stay
   (P7.21). No function is lost.
2. Filter bars get a "Clear" link (the list with no filter). It is a link, not a new rule (P7.10).
3. With Q15 A's "one name per screen", the coordinator's "Submissions" (the owner's choice of 23 Nov 2026) becomes
   "Allocation" for every role. The mock-ups show the sidebar of all four roles before it is built.
4. The opened student stays under the list on `/students` (same address), with its own header first. A page of its
   own is §13, D5.
5. A row's name becomes its one link; the "Open" and "Review" buttons leave the rows (P7.2). The row itself is not
   clickable unless §13, D6 is picked.
6. "Find a student" and "Amount" take the cursor when their page opens (P8.23).
7. Some labels on screen will differ from the words in the wireframes (§8's glossary). `docs/design-system.md` keeps
   the list, so a review against the wireframe knows which differences are meant.

---

## 3. Decided here (technical; recorded, the owner may overrule)

1. **Native form controls stay native elements, restyled** (ADR-037): `<select>`, checkbox, radio and the file
   picker keep their elements, with the design system's look (own arrow, tick and focus). Server actions read the
   same `FormData`, phones keep their own pickers, and the tests' `selectOption` and `check` keep working. Radix is
   used only for what has no native element: tooltip, popover, toast.
2. **One date field** (`DateField`): the native date input stays underneath for the value, the keyboard and the
   picker; what is shown is always "1 Dec 2026". The submitted value is the same ISO date.
3. **Dialogs on the native `<dialog>`**, as `components/Dialog.tsx` already is. The lock switch's question keeps its
   words ("Unlock this section? Changes are recorded with your name.") in the app's own dialog, asked every time
   (how often it asks is §13, C2).
4. **A status is a dot and a word.** One `Badge`: a 6 px dot in the role's colour, the text in ink. No tinted pill,
   no second look. Facts are a `Tag` (outlined, 4 px corners); counts a `Count`.
5. **The empty value is "–"** (an en dash, muted, read out as "None"): the mark the ID and OT cards already print. An
   empty list of flags or tags shows nothing.
6. **Money**: outside a table "AED 2,700"; inside a table the column header carries "(AED)" and the cells are
   figures only, right-aligned. `formatAed` is not changed (documents and exports use it); the new `formatMoney`
   builds on it.
7. **The format sweep happens once, in stage 2**, across every screen, not screen by screen: it is mechanical, it
   closes all of P3 early, and its lint rule can be switched on for the whole app at once.
8. **Label maps and read functions are not changed.** `FLAG_LABEL`, `siblingLabel`, `transportLabel` and
   `STATUS_LABEL` are written into the submissions CSV (`lib/applications/export.ts`); the joined labels built under
   `lib/db/` ("GRADE-4 · B", the fee hint) sit behind the proof's first command (§10). The screens format around
   them: `formatClass` also accepts the joined label and splits it at " · " (marked `shortcut:` in code).
9. **Density is an attribute**: `data-density="dense"` on the staff layout, `"comfortable"` on the public and
   sign-in layouts. The type steps, control heights and the UI typeface are CSS variables set per density, so one
   component serves both. Below 640 px the dense scale's controls take 16 px text (an iPhone zooms a smaller one).
10. **The page is white; boxes are drawn by a hairline, not a fill.** One sunken tint for summary panels. Shadows
    only on what floats.
11. **A lint ratchet** (`scripts/design-scale.mjs`, beside the colour guard): it refuses off-scale classes and raw
    values in `app/` and `components/`, with a list of files not yet migrated that may only shrink. Stage 13 deletes
    the list.
12. **Component tests without a new dependency**: Vitest with `react-dom/server` (`renderToStaticMarkup`) for
    markup and ARIA; behaviour that needs a browser is covered by the e2e suite.
13. **Help longer than a sentence goes behind a `?`** that opens a popover (`Help`). No help drawer is built: the
    audit's eight "help drawer" strings fit a popover each.
14. **The sidebar (Q15 A)**: Dashboard; Admissions (Submissions); Academics (Allocation, Divisions, Students);
    Finance (Fee accounts, Payments); Settings (Masters, Fee structure). Allocation sits with the coordinator's other
    work and Fee structure with settings (`06-out-of-scope.md` E1, E2). Addresses do not change: Fee structure is
    still `/masters/fees`.
15. **One wording change under `lib/actions/`**: the refusal "Set the TRN on screen 10 first." (P2.8). Two workflow
    messages keep their wording so that no file under `lib/workflows/` is touched: "Masters → Fees"
    (`lib/workflows/fees.ts:25`) and "centre" (`lib/workflows/masters.ts:411`); they are §13, H3.
16. **Captures and the built app run in a cloud session** (this PC cannot build reliably): each stage's PR is
    measured there before it is approved. Writing stays on the PC, where Impeccable and the Dashboard Design skills
    are.
17. **`PRODUCT.md`** (one page: who uses it, the register "product", what it must not look like) is written in stage
    0, so Impeccable's later runs judge a dense admin tool as one (`06-out-of-scope.md` H2).

---

## 4. The proposed system

Every value below is a token in `app/globals.css`; `docs/design-system.md` is rewritten from this section in stage 1.
The hex values are proposals: stage 1's contrast test decides the last digit, never the role.

### 4.1 Type

Staff screens: **Inter** (Q13 A), with tabular figures on every number. Sign-in, the parent form and documents:
Poppins. Six steps, set per density; no other size class is allowed (document previews keep their print sizes).

| Step | Dense (staff) size / line | Comfortable (parent form, sign-in) | Weight | Used for |
|---|---|---|---|---|
| `text-xs` | 12 / 16 | 13 / 18 | 400; 500 in table headers | table headers, hints, tags, counts, breadcrumbs, meta lines |
| `text-sm` | 13 / 20 | 14 / 20 | 400; 500 for labels, buttons, a row's name | table cells, controls, labels, values, sidebar links |
| `text-base` | 14 / 20 | 16 / 24 | 400 | prose: dialogs, alerts, empty states; on the parent form, controls and body |
| `text-lg` | 16 / 24 | 18 / 26 | 600 | section titles, dialog titles |
| `text-xl` | 20 / 28 | 24 / 32 | 600 | the page title |
| `text-2xl` | 24 / 32 | 28 / 36 | 600, tabular | stat figures, the key amounts on a money screen |

Weights: 400 for text; 500 for form labels, table headers, buttons and the name that links a row; 600 for titles,
totals and key figures; 700 is not loaded. No capitals, no letter spacing. Line heights are the table's; no other is
set.

### 4.2 Spacing and radius

- **Spacing**: 4, 8, 12, 16, 24, 32, 48 px (Tailwind `1 2 3 4 6 8 12`). Half steps are refused outside
  `components/ui/`. Inside a control group 8; between fields 16; inside a section 12 to 16; between sections 32; the
  page's edge 24 (16 on a phone); the page header to the content 24.
- **Radius**: 4 px (tags, checkboxes), 6 px (controls, buttons, menu items), 8 px (boxes, dialogs, popovers). Fully
  round only for the avatar, a status dot and a `Count`. `rounded-xl` and larger go.

### 4.3 Surfaces: three levels

| Level | What | Look | Used for |
|---|---|---|---|
| 0 · Page | `--background` `#ffffff` | no box, no border | the work area; a list's table sits straight on it |
| 1 · Section | a title and space; where the content is one object, a box: white, 1 px `--border` `#e0e0e4`, 8 px corners; a summary panel is sunken: `--muted` `#f7f7f8`, no border | no shadow | a table, a record, a form panel; the summary beside a form |
| 2 · Floating | `--popover` white, 1 px border, one of two shadows (`--shadow-menu`, `--shadow-dialog`) | the only shadows in the product | menus, popovers, tooltips, toasts, dialogs |

A screen has one primary region. Sections are told apart by space and titles (32 px between, 12 to 16 inside), not by
equal boxes.

### 4.4 Colour roles

| Role | Token | Value | Contrast | Use |
|---|---|---|---|---|
| Ink | `--foreground` | `#18181b` | 17.7:1 on white | text, values |
| Secondary | `--muted-foreground` | `#52525b` | 7.7:1 | labels, table headers |
| Tertiary | `--subtle-foreground` | `#6b6b76` | 5.3:1 (4.9:1 on sunken) | hints, placeholders, meta, the empty mark |
| Hairline | `--border` | `#e0e0e4` | decoration | box and row lines |
| Control edge | `--input` | `#8a8a94` | 3.4:1 (WCAG 1.4.11) | input, select, checkbox edges |
| Sunken | `--muted` | `#f7f7f8` | | summary panels, a totals row |
| Hover, selected | `--accent` | `#f1f1f3` | | a hovered menu item, the selected row |
| Brand | `--primary` | `#6e4099` (hover `#5b3382`) | 7.4:1, white on it 7.4:1 | the one primary action per view, text links, the focus ring |
| Sidebar | `--sidebar` | `#2e1a47` | links `#c9bcdb` 8.6:1 | the staff sidebar; the current link: fill `#875bb7` (3:1 against the sidebar), white 600 text |
| Brand yellow, green | unchanged | | | the logo, the ribbon on sign-in, the parent pages' bar. Nowhere else |

Neutrals are true greys: the purple tint leaves the page, the lines and the text (P5.7). Five status roles, each a
dot colour, a text colour and a soft fill (the last two for `Alert` only):

| Role | Means | Dot | Text | Soft |
|---|---|---|---|---|
| neutral | nothing to do, or closed without fault | `#8a8a94` | `#3f3f46` | `#f1f1f3` |
| info | in progress, waiting for the office's next step | `#2e6fd9` | `#1d4f91` | `#eaf2fd` |
| warning | waiting on someone, or needs a look | `#c77700` | `#8a5300` | `#fdf3e1` |
| success | reached its goal | `#2e9467` | `#1f6b4b` | `#e6f4ec` |
| danger | refused, failed, or blocks | `#d92d20` | `#b42318` | `#fdeceb` |

Every dot is 3:1 or better on white; every text colour 5.6:1 or better on its soft fill.

### 4.5 Every status, flag and chip, assigned to a role

From `02-findings.md` P6. One `Badge` draws every row marked "Badge"; nothing else may draw a status.

| What | Value | Today | Role | Drawn as |
|---|---|---|---|---|
| Application, enrolment | Submitted | purple pill | neutral (new, nothing done yet; not Approved's blue, 13a.3) | Badge |
| | Needs info | amber pill | warning | Badge |
| | Approved | green pill | info | Badge |
| | Enrolled | blue pill | success | Badge |
| | Completed | grey pill | neutral | Badge |
| | Rejected | red pill | danger | Badge |
| | Withdrawn | red pill | neutral | Badge |
| Student | Active | green pill | success | Badge |
| | Alumni | grey pill | neutral | Badge |
| | Withdrawn | red pill | neutral | Badge |
| Flag | Emirates ID expired | red chip | danger | Badge |
| | Possible duplicate | red chip | danger | Badge |
| | Sibling to verify | amber chip | warning | Badge |
| | Photo missing | amber chip | neutral | Badge |
| Term | Paid | green chip | success | Badge |
| | Part paid | amber chip | warning | Badge |
| | Unpaid | red chip | neutral | Badge |
| | Overpaid | blue chip | info | Badge |
| | Not due | grey chip | neutral | muted text, no dot |
| | "—" (a term with nothing in it) | grey chip | | the empty mark |
| Sibling result (list column) | Verified | plain text | success | Badge |
| | Not eligible | plain text | neutral | Badge |
| | Claimed | plain text | warning | Badge (the export's word stays) |
| Checks | Unique, Valid, Pass | green chip | success | Badge |
| | Taken, Expired | red chip | danger | Badge |
| Sibling search | Active / Not active | green / grey chip | success / neutral | Badge |
| Payment | Cancelled | red chip, struck-through row | neutral | Badge; the row muted, the amount readable |
| Header facts | Sibling verified | green chip | success | Badge |
| | institution, admission type, grade, year | grey pills | | plain text in the header's meta line |
| Table cells | New, Re-reg | grey pill or text | | plain text: "New", "Re-registration" |
| Empty drawn as a warning | Not assigned (class teacher), "none" (no division) | amber chip | | the empty mark |
| | Photo pending (cards) | amber chip | neutral | Badge, worded "Photo missing" |
| Facts | Current (year), "main", "inactive", a full division, "added" | green chip or grey text | | Tag: "Current", "Main", "Inactive", "Full", "Added" |
| | Generated, "{n} generated" | green chip | | plain text |
| Counts | tab counts, "· 3" in titles | pill, dot, title text | | Count |
| Dashboard counters | four coloured left edges | | | none: stat tiles carry no colour |
| Notes | dashed purple, amber, green, red boxes | | by tone | Alert (info, warning, success, danger); no dashed style |

On a list with a Sibling column the "Sibling to verify" flag is not repeated in the Flags column (P6.6). The Flags
cell shows the most severe flag by name and "+n" for the rest, with the full list in a tooltip; no flags shows
nothing (P6.4, P7.5).

### 4.6 Heights

| Element | Dense (staff) | Comfortable (parent form, sign-in) |
|---|---|---|
| Input, select, button | 32 px (`sm`: filter bars, table rows) and 36 px (`md`: forms) | 44 px |
| Icon button, lock switch | 32 px | 44 px |
| Checkbox, radio | 16 px box in a 24 px target | 20 px box in a 44 px row |
| Table header / row / row holding a control | 32 / 36 / 40 px, one line of text, long names cut with the full text on hover | not used |
| Tab | 36 px | 44 px |
| Sidebar | 240 px wide, links 32 px | none |
| Dialog | 400 or 560 px wide | full width less 16 px on a phone |

### 4.7 Icons

`lucide-react` only: 16 px (14 px beside 12 px text), stroke 1.75, hidden from screen readers beside text, with a
name and a tooltip when alone. One per sidebar link (each exists in the installed version, checked 1 Dec
2026): Dashboard `LayoutDashboard`, Submissions `Inbox`, Allocation `ListChecks`, Divisions `Rows3`, Students
`GraduationCap`, Fee accounts `Wallet`, Payments `Receipt`, Masters `Settings`, Fee structure `Table2`. The typed
glyphs go: "⚙" (with its boxes), "→" and "←" (a chevron icon, or a breadcrumb), "✕" (`X`), "↺" (`RotateCcw`), "🔍"
(`Search`), "+" (`Plus` in an "Add …" button), "×" ("10 months").

---

## 5. The display-format layer

One module, `lib/format.ts` (existing functions keep their outputs byte for byte), and four display components in
`components/ui/`. The rule (RC2): no component prints a raw value. Every row below gets a unit test with exactly
these inputs and outputs.

| Formatter or component | Input | Output |
|---|---|---|
| `formatGrade(name)` | `GRADE-3` · `KG-1` · `PRE-KG` · `GRADE-10` · `Nursery` | "Grade 3" · "KG 1" · "Pre-KG" · "Grade 10" · "Nursery" (a name outside the three patterns is shown as stored) |
| `formatClass(grade, division)` | (`GRADE-3`, `A`) · (`KG-1`, none) · the joined label `GRADE-4 · B` | "Grade 3 A" · "KG 1" · "Grade 4 B" |
| `formatYear(label)` | `2027-2028` | "2027–2028" (en dash); with `{ ay: true }` "AY 2027–2028" |
| `formatAdmissionType(type)` | `new` · `re_registration` | "New admission" · "Re-registration"; with `{ short: true }`, for a column headed "Type": "New" · "Re-registration" |
| `formatSeats(allocated, capacity)` | (2, 25) · (25, 25) · (26, 25) | "2 of 25" · "25 of 25" · "26 of 25"; `isFull(25, 25)` is true and draws the tag "Full" |
| `formatMoney(n)` (Q14 A) | 2700 · 0 · −500 · 1234567 | "AED 2,700" · "AED 0" · "−AED 500" (a real minus sign) · "AED 1,234,567" |
| `<Money value>` | 2700 · none | "AED 2,700" in tabular digits, never wrapping; `bare` gives "2,700" for a column headed "(AED)"; none gives the empty mark |
| `<Money fils>` (VAT lines only) | 154476 | "AED 1,544.76" (from `formatFils`, unchanged) |
| `formatDate(iso)` (exists) | `2026-12-01` | "1 Dec 2026" |
| `formatDateTime(date)` (exists) | a moment | "14 Nov 2026, 13:05" (UAE time) |
| `<DateText value>` | an ISO date or a moment · none | a `<time>` with the text above · the empty mark |
| `formatPhone(stored)` | `+971500000000` · `+97125551234` · `+447700900123` | "+971 50 000 0000" · "+971 2 555 1234" · as stored |
| `formatTrn(trn)` | `100000000000003` · anything not 15 digits | "100 0000 0000 0003" · as stored |
| `formatIban(iban)` | `AE070331234567890123456` | "AE07 0331 2345 6789 0123 456" |
| Emirates ID | `784-2019-1234567-1` | as stored (it is saved with its dashes) |
| `formatDiscount(percent, flat)` | (10, 100) · (10, 0) · (0, 100) | "10% + AED 100" · "10%" · "AED 100": the same text the three inline builders give today |
| `<NumberFormat>` (admission, receipt, credit note) | the template, the next number, the first number | line 1 the next real number, "RLC-T1-2027-0006"; line 2, 12 px monospaced and muted, the template and "starts at 1". The credit note gets its next number too (`nextNumber` already serves it) |
| `EMPTY`, `<Empty />` | none, an empty string | "–", muted, read out as "None"; replaces "—", "–", "none", "None", "Not assigned", "Not uploaded yet", "No claim", "Not given" and blank cells |

Not formatted on screen: what a screen that mirrors paper shows (`LetterView`, `CardView`, `TermStatementSheet`, the
print pages). They print what the paper prints, grade names included (`06-out-of-scope.md` G1).

---

## 6. The component set

All in `components/ui/` (RC8, P11). Pages compose them and write no visual classes of their own. "Used from" is the
stage that first puts the component on a screen.

| Component | Contract, in one line | Replaces | Built | Used from |
|---|---|---|---|---|
| `Badge` | `role` and text in, a dot and the text out; the only way to draw a status | `StatusBadge`, `chip()`, `tag()`, `FlagTags`' classes, `TermChip`, `SiblingCheck`'s chip, 8 hand-written pills | 3 | 3 |
| `Tag` | a neutral fact: outlined, 4 px corners, 12 px | grey pills, "main", "inactive", "added" | 3 | 3 |
| `Count` | a number beside a title or tab, tabular | three count styles (P2.1e) | 3 | 3 |
| `Alert` | `tone` and content; `role="alert"` when it reports a refusal and takes focus | dashed purple, amber, red and green boxes | 3 | 3 |
| `Tooltip`, `Hint` | text on hover and on keyboard focus; `Hint` is the `?` beside a label or title | nothing (there are none today) | 3 | 3 |
| `Help` | a `?` that opens a popover on click, for help longer than a sentence | the rules cards and worked examples | 3 | 7 |
| `Toast` | `role="status"`, one line, leaves after 5 seconds, stays while focused | inline "Done." beside buttons, the "Form saved" banner | 3 | 3 |
| `ConfirmDialog` | a question, what will happen, one confirm (red when it cancels something), one way out | `window.confirm`, the inline two-step, two-exit money dialogs | 3 | 3 |
| `Dialog` | the existing one, restyled: 8 px corners, the dialog shadow, one "Close" | itself | 3 | 3 |
| `Button` | variants `primary`, `secondary`, `ghost`, `danger`, `link`, `icon`; sizes `sm` 32 and `md` 36; `pending` | the six variants and three heights of today; five hand-written link styles; 8 raw `<button>` | 3 | 3 |
| `Field` | label, a required mark that follows the rule, hint, error; wires `aria-describedby` and `aria-invalid` | `Field`, `F` and `G` (`AdmissionForm`), `Input` and `Phone` (`RecordSections`) | 4 | 4 |
| `Input`, `Textarea` | sizes `sm` and `md`; a red edge when refused | `inputClass`, `control`, inline strings on the sign-in forms | 4 | 4 |
| `Select` | the native element with the system's arrow; sizes `sm`, `md` | `sel` typed in six files, `inputClass` on 40 selects | 4 | 4 |
| `DateField` | shows "1 Dec 2026"; the native date input underneath holds the value | 12 native date inputs | 4 | 4 |
| `Checkbox`, `Radio` | the native element, 16 px, in a 24 px target, label beside | `choiceClass`, 31 bare controls | 4 | 4 |
| `SegmentedControl` | radios drawn as one joined control, for 2 to 5 choices | the row of payment-mode radios | 4 | 9 |
| `FileInput` | a secondary button and the file's name; the size limit said only when broken | `fileClass` | 4 | 4 |
| `Tabs` | links with `aria-current`, a `Count` slot, no scroll box on desktop | `NavTabs`, `TAB` and `TAB_ROW` by hand, pill links, bordered links | 4 | 4 |
| `EmptyState` | one sentence, an optional action | 20 hand-written variants | 4 | 4 |
| `PageHeader` | breadcrumb, title, `Count`, meta line, status, actions on the right | one class string in 15 files; five header layouts | 4 | 5 |
| `MetaList` | short facts of one kind on one line; it draws the separators itself | the middle dot typed by hand in metadata lines | 4 | 5 |
| `Section` | a title (16 px, 600), an optional `Hint`, actions, content; `boxed` or `sunken` when asked | `Card` and its 16 variants | 4 | 6 |
| `ScopeBar`, `FilterBar` | labelled controls under the header; shows what is applied; "Clear" | `PickerForm` rows, two `<form role="search">`, pill pickers | 4 | 6 |
| `Table` | density, column types (`text`, `numeric`, `money`, `date`, `status`, `actions`), sticky header, row count, selection with a bulk bar above, selected row, total row, empty state | 39 hand-styled tables, `cardTable`, five paddings, three total rows, two header styles | 4 | 6 |
| `DescriptionList` | label and value pairs; `columns` or label-left for settings | `Val` and `recordGrid`, tables used as lists, `Fact` | 4 | 7 |
| `Money`, `DateText`, `Empty`, `NumberFormat` | §5 | `formatAed` at 71 lines, four bypasses, nine empty marks | 2 | 2 |

`LockSection` stays (the product rule) and is rebuilt from these: the box, the unlabelled switch with a tooltip
("Unlock to change"), the question in `ConfirmDialog`, and an unlocked state anyone can see: a brand-coloured edge
and a sunken foot holding Save and Cancel.

---

## 7. The five page templates

Every staff route declares one (RC6). Width is the template's, not one value for all (P5.8, P9.8).

| Template | Structure | Width | Routes |
|---|---|---|---|
| **List** | header (title, count, actions) · scope and filter bar · table · bulk bar above the table once a row is ticked | full | `/submissions`, `/allocate`, `/students` (the list), `/fee-collection`, `/fee-collection/payments` |
| **Record** | header (breadcrumb, name, key facts, status, actions) · tabs · a main column and a 320 px summary column | 1200 px | `/applications/[id]` and its Fees, Letter and Activity tabs; `/students?open=…` (the opened student); `/fee-collection/[enrolmentId]` and `/statement`; `/divisions` and `/divisions/[id]/cards` |
| **Form** | header · one form column of 480 to 560 px · a summary that stays in view · Save and Cancel together, always visible | 960 px | `/fee-collection/[enrolmentId]/collect`, `/submissions/new`; the same rules inside a dialog (refund, cancel receipt) and inside a settings section (Invite staff) |
| **Settings** | header · sub-navigation (tabs) · full-width sections, label left and value right | 960 px (the fee table may use the full width) | `/masters` and its five other tabs, `/masters/fees` |
| **Dashboard** | header · a row of stat tiles · work queues | 1200 px | `/dashboard` |

Outside the five, unchanged in structure: the sign-in pages (`AuthShell`), the parent pages (`/apply`,
`/apply/done`) and the print pages. A document preview (letter, cards, statement) is a Record tab with a sheet.

**The page header**, the same on every staff page:

1. a breadcrumb, 12 px, on every page below a list ("Fee accounts / Bilal Sample"): the way back (P9.9);
2. the title: a noun, 20 px, 600, with nothing joined to it by a dot; a list's count beside it as a `Count`; a
   record's status beside it as a `Badge`;
3. a meta line of plain facts (`MetaList`): institution, grade and class, admission type, year;
4. actions on the right: one primary, the rest secondary;
5. under it, tabs or the scope bar. Filters never share the title's row.

---

## 8. Copy

**Rules.**

- A title is a noun phrase and is said once per level (P2.6, P2.7). A count is a `Count`, never part of the title.
- The middle dot appears only inside `MetaList`, between short facts of one kind (P2.1). Nowhere else: not in a
  title, a label, a control or a value.
- A label names one thing; two fields are two labels (P2.1b). A filter has a visible label and plain options: "All
  institutions", never "Institution · all mine" (P2.1c).
- Product voice, not build voice (P2.9, P12.2): no "screen 10", "step 3 queue", "switch on", "is refused".
- Sentence case. An add action is a button "Add institution" with a plus icon (P2.5).
- Required fields carry a red asterisk after the label (hidden from screen readers; the control itself is marked
  required). Optional fields carry nothing. A field whose need depends on another answer gains or loses the
  asterisk as that answer changes. "(if known)", "(if any)" and "optional" leave the labels.
- Where a word is also printed on a document or written into a CSV file, the screens use that word (rule 9).
- The word "edit" stays out, in every form (`pnpm lint`).

**Glossary: one term per concept** (the table in `02-findings.md` P2.12).

| Concept | The one term | Leaves |
|---|---|---|
| How money was paid | "Payment method" (column: "Method"); a refund's: "Refund method". The values are the receipt's: Cash, POS, Account transfer and the rest | "Mode", "Paid back by", "Payment" as a filter's name |
| A bank payment | "Account transfer", as the receipt prints it; in Masters the section is "Bank account" | "Bank" as a field name |
| `/allocate` | "Allocation" (sidebar, title, links); the dashboard's tile: "Awaiting allocation" | "To allocate", "Submissions" (coordinator), "Waiting for a division", "Approved, no division yet", "step 3 queue" |
| `/students` and `/fee-collection` | "Students" and "Fee accounts" | two links called "Students", "Students & status" |
| The three "Fees" | `/masters/fees`: "Fee structure"; an application's tab: "Fees"; the link to a student's fee page: "Fee account" | "Fees" for the settings screen, "Open fees" |
| Admission type | "New admission", "Re-registration" (in a column headed "Type": "New", "Re-registration") | "Re-reg", lower-case forms |
| Admission number | "Admission number"; in table headers and tight labels "Admission no." | "Adm. no.", "admission no.", "Existing admission number" |
| The school unit | "Institution" | "centre", "Raiz institution" |
| Due and not yet paid, today | "Pending" (the list's column and tab already say it; the two screens show one figure) | "Due now", "pending 2,700" in a sentence |
| Not yet due | "Not yet due" | "Still to come" |
| Left to pay this year | "Year balance"; at zero the page still says "Nothing left to pay this year." | "year balance" in a sentence, "balance left" |
| A term paid, a student with nothing due | "Paid" (a term); "Fully paid" (the tab, as agreed in the UAT's Q4) | no change: two levels, two words |
| No photo | "Photo missing" (the flag and the export say it) | "Photo pending", "Photo uploaded: No" |
| Transport | "Transport" | "Transportation required?", "Transportation fee" as a choice's label, "Transport zones" stays as a section name |
| History | "Activity" (an application's tab and a student's card); "Payments" (the page and a student's card) | "Activity log", "Payments log" |
| Receipt number | "Receipt no." | "No." |
| Leaving without saving | "Cancel", a secondary button beside the primary one; "Close" on a dialog that only informs; a way back is a breadcrumb | "Back", "Done", "Do not add", "Back to fees", "← Details", Cancel as a bare link |
| Voiding a receipt | "Cancel receipt"; in its dialog "Keep receipt" and "Cancel receipt" (red) | a bare red "Cancel" |
| The lock switch | no label (the rule); tooltip "Unlock to change" | |

**How `01-helper-text.md`'s verdicts are carried out.** Each verdict has one treatment, and each row is done in the
stage that owns its screen (the row numbers are Part A's).

| Verdict (rows) | Treatment |
|---|---|
| DELETE (12) | The string is removed |
| TOOLTIP (21) | A `Hint` beside the label or title it explains; one sentence |
| HELP DRAWER (8) | A `Help` popover: the fee rules, the sibling example, the two status diagrams, the number-format legend, the "changes this student only" note |
| CONDITIONAL (13) | The UI shows the condition: the asterisk that follows the rule, a disabled control with its reason, a line that appears only for the answer it concerns |
| INLINE ERROR (8) | Said under the field when the limit is broken, not before |
| PREVIEW/PLACEHOLDER (20) | A placeholder, a mask, or a live preview ("Next: RZ-2027-012") |
| TOAST (4) | A `Toast` after the action, or the dialog the action already opens |
| EMPTY STATE (1) | An `EmptyState` |
| KEEP (25) | Stays, at 12 or 13 px, in the form the row's note gives |

| Stage | Routes | Rows that leave the screen | Always-visible strings after it |
|---|---|---|---|
| start | | | 112 |
| 6 Lists | `/submissions`, `/allocate`, `/fee-collection`, `/students` (the list) | 6 | 106 |
| 7 Records A | `/applications/[id]`, its Fees and Letter tabs | 19 | 87 |
| 8 Records B | `/students` (the record), `/fee-collection/[id]` and its dialogs, `/divisions`, the cards | 16 | 71 |
| 9 Forms | `/fee-collection/[id]/collect` | 4 | 67 |
| 10 Settings | `/masters` and its tabs, `/masters/fees` | 27 | 40 |
| 11 Dashboard | `/dashboard` | 5 | 35 |
| 12 Parent form | `/apply`, `/submissions/new` (the shared form) | 10 | 25 |

Part B's 46 strings (already shown only when relevant) take the shared styles as their screens are done: 24 become
`EmptyState`, 2 a `Toast`, 3 an inline error; the rest stay.

**Before a rule's sentence is removed**, the stage names the test that enforces the rule (ADR-036's risk). Each of
stages 6 to 12 puts a table in its PR: the row, the rule, the test's file and name. Where no test exists, the test is
written first, in the same PR; it is a test of today's behaviour, not a change to it.

---

## 9. The stages

**Every stage ends the same way** (its last task, not repeated below):

- `pnpm lint`, `pnpm typecheck`, `pnpm test` green on the PC; the PR's CI `check` and `e2e` green; Codex clean.
- The proof that no logic changed (§10) pasted into the PR, with the e2e assertion counts before and after.
- A cloud session builds the PR's branch, runs the e2e suite and `docs/ui-audit/tools/capture.sh` at 1440 x 900 and
  at 375 px, and reports the numbers of §11 with six to ten screenshots. The stage's targets must be met before the
  label `approved` goes on.
- At 375 px no staff or public page scrolls sideways; axe-core finds nothing (as the first design pass checked).
- `docs/status.md`, the journal entry, `docs/ui-audit/07-progress.md` (one column per stage) and, where a label
  changed, `docs/runbooks/uat.md` and the "names that differ from the wireframes" list in `docs/design-system.md`.
- After the merge: the live check (`docs/workflow.md` §2).

### Stage 0 · Direction (docs only)

Three screens drawn in the new system, for the owner's approval before anything is built, as the first design pass
did in `docs/design/directions/`.

**Files.** `docs/design/redesign/index.html` (static, self-contained), `docs/design/redesign/*.png`, `PRODUCT.md`.

- [x] 0.1 `PRODUCT.md`: who uses each portal and how often, the register (a dense, calm, daily-use admin tool), the
  references (Linear, Stripe Dashboard, Vercel, Notion's admin) and what it must not be (bold, distinctive,
  marketing). *Check*: Impeccable's `shape` reads it without asking for the register. *Done 1 Dec 2026*: `impeccable
  context` resolves it (`productPath: PRODUCT.md`, platform `web`) with no finding. The installed Impeccable has
  retired the `## Register` heading (it now reports one as deprecated and picks a mode per surface), so the register
  is written under "Brand Commitments" and the staff portal is named an Operate surface under "Operating Context".
- [x] 0.2 The mock-up page: a specimen (the type steps, the colour roles, §4.5's table drawn, controls, a table) and
  three screens at 1440 px with fictional data: **the Submissions list**, **a student's fees**, **Collect fee**, each
  beside its screenshot from the audit. *Check*: opened in the app's browser pane; Submissions shows 18 rows or more
  in 1440 x 900; on Collect fee the amount due, the balance and Save are visible together at 1366 x 768. *Done 1 Dec
  2026*, measured in the app's browser pane and again by Playwright on the plain file: Submissions 19 full rows in
  1440 x 900 (row 36 px, header 32 px, first row at 196 px, 0 row buttons); Collect fee at 1366 x 768: Pending and
  Year balance at 185 to 237 px, Save payment at 486 to 522 px, the page does not scroll; at 1440 x 900 Save's top
  is at 486 px and the amount field is 240 px wide; on a student's fees the Payments table is as wide as its
  section (1152 px) and each term total shares its last month's right edge; on all three screens no sideways
  scroll and no element wider than its box. Captures: `submissions.png`, `student-fees.png` (the whole page, 1440 x
  1177), `collect-fee.png`, `collect-fee-1366x768.png`.
- [x] 0.3 The sidebar of all four roles as Q15 A groups and names it (§3 decision 14), on the same page. *Check*:
  each role shows exactly the links it may open today, under the new groups and names. *Done 1 Dec 2026*, from the
  seven permissions `app/(staff)/layout.tsx` reads (`lib/authz/index.ts`): Super Admin: Dashboard; Admissions
  (Submissions); Academics (Allocation, Divisions, Students); Finance (Fee accounts, Payments); Settings (Masters,
  Fee structure). Admission Officer: Dashboard; Admissions (Submissions); Academics (Students); Finance (Fee
  accounts). Academic Coordinator: Dashboard; Academics (Allocation, Divisions, Students). Accountant: Finance (Fee
  accounts, Payments). Capture: `sidebars.png`.
- [x] 0.4 Ask the owner (a question with the next free number; three images on WhatsApp, the page in the app
  session): approve the direction, or say what to change. *Check*: the answer recorded word for word in status and
  here. Stage 1 starts only then. *Asked 1 Dec 2026 as Q17*: on WhatsApp at 21:25 UAE as text, the three pictures in
  the app session (the WhatsApp tool takes a picture only from a public link and the repository is private).
  *Answered*: the owner in the app session that drew stage 0, 1 Dec 2026 22:13 UAE, word for word (the reply button under the
  three pictures): "Q17 A: approve". A: the direction is approved; stage 1 may start.

**As drawn** (choices the plan left open, made in the drawings; the stages build them unless the owner says
otherwise):

- A filter is one 32 px box holding its name and its select ("Institution", then "All institutions"); the search
  field carries a search icon; "Clear" is a link at the bar's end.
- The fee account: the three terms are one box of three cells; the year's figures are the sunken panel of the
  summary column, with the father's name, mobile and the transport area as labelled facts under it; Payments and
  Activity span the page under the two columns (in the 808 px main column the Payments table was 59 px too wide).
- In the fee grid the months sit under their term, a one-time amount sits at the right edge of its term's months,
  where the term total also sits, and the unit is said once ("Amounts in AED").
- In Payments the receipt number is the row's link to the receipt (today a separate "PDF" link); "Cancel receipt"
  is the one quiet action at the row's end.
- Collect fee: a 528 px form column and a 400 px summary; "This payment" is a small table (Term, To pay, Payment)
  whose first cell says "Paid", "Paid in full" with a tick, or "Due 1 Jan 2027".
- The sidebar's user block has no initials circle, so a 28-character name wraps instead of being cut; the menu
  with "Sign out" opens above it.
- Not drawn: an unlocked section, a dialog, a toast, the 375 px width. They come with their stages.

### Stage 1 · Foundation: tokens and the design system

**Closes.** P3.7, P4.1, P4.2, P4.3, P4.8, P5.2, P5.3 (the base rule), P5.7, P6.5 (neutrals),
P6.11, P7.4, P7.15, P12.1 (the rules that prescribed it), P12.8. P6.10, the one good finding, is kept: the colour guard
stays in `pnpm lint`.
**Files.** `app/globals.css`, `app/layout.tsx`, `app/(staff)/layout.tsx`, `app/(public)/layout.tsx`,
`components/AuthShell.tsx` (the density attribute only), `docs/design-system.md` (rewritten),
`lib/__tests__/design-tokens.test.ts`, `scripts/design-scale.mjs` with its test and its list of files not yet
migrated, `package.json` (the `lint` script), `docs/ui-audit/tools/` (three small additions).
**e2e.** None expected: no word on any screen changes.

- [x] 1.1 The tokens of §4 in `app/globals.css`: neutrals, brand, the five status roles, radius 4 / 6 / 8, two
  shadows, the six type steps as variables per density. The old status tokens stay as aliases until stage 3 removes
  their last use. *Check*: the unit test computes WCAG contrast for every pair in §4.4 and fails under its floor
  (text 4.5:1, control edges and dots 3:1).
- [x] 1.2 Two densities: `data-density` on the three layouts; the global input rule (16 px, 40 px) moves under
  `comfortable`; `dense` gets 13 px and 36 px, and 16 px text below 640 px. *Check*: a unit test reads the CSS for
  both blocks; in the capture, staff inputs measure 36 px and the parent form's 44 px or more.
- [x] 1.3 The typeface (Q13 A): Inter through `next/font` as the staff portal's UI face, Poppins kept for the
  public and sign-in layouts; `font-variant-numeric: tabular-nums` on staff numbers. *Check*: the font-wiring test
  (no variable refers to itself; staff resolves to Inter, public to Poppins); measured in the capture: ten "1"s and
  ten "8"s are the same width.
- [x] 1.4 Base rules: the global row hover and the filled table header go; table cells 8 px and a 36 px row; body
  line height by step. *Check*: capture: no row changes colour under the mouse on a table with no link.
- [x] 1.5 `scripts/design-scale.mjs` in `pnpm lint`: refuses, outside `components/ui/`, an arbitrary font size, a
  half-step spacing, `rounded-xl` and larger, a shadow class, `toLocaleString(`, a typed "—", "–" or "·" in JSX text;
  files not yet migrated are listed and the list may only shrink. *Check*: its unit test (each rule on a fixture;
  adding a file to the list fails).
- [x] 1.6 `docs/design-system.md` rewritten from §4 to §8 (principles, tokens, roles, the status table, templates,
  copy rules, the new portal checklist); the documents' section kept as it is. *Check*: every file and token it
  names exists.
- [x] 1.7 Tools: `scan.mjs --summary` prints §11's static numbers as one table; `shots.mjs` also records elements
  wider than their box and runs at 375 px; `assertions.mjs` prints, per e2e spec, the count of tests and of
  `expect(` for two git refs. *Check*: each run once against `main`; the numbers match the audit's.

**Targets.** Staff text at 12 or 13 px: 90% or more (23.5% today, the rest larger). Inputs, selects and buttons with
a corner of 9 px or more: 0. Placeholder contrast 4.5:1 or better (3.3:1 today). Digits tabular. No page wider than
375 px. (Page titles and a few figures keep an off-scale size until their stage: the six steps alone are stage 13's
proof.)

### Stage 2 · The display-format layer

**Closes.** P3.1, P3.3, P3.4, P3.5, P3.8, P3.9, P3.10, P3.11, P3.13, P3.14, P3.15, P6.9, P11.14; part of P2.1d and
P2.11.
**Files.** `lib/format.ts`, `lib/__tests__/format.test.ts`, `components/ui/money.tsx`, `date-text.tsx`, `empty.tsx`,
`number-format.tsx`; every file with a render site in `05-instances.md` §9 (about 30 under `app/` and `components/`).
**e2e.** Text only, as §5's table says: `helpers.ts` (the grade options "KG 1", "Grade 3"), `allocate`, `cards`,
`correct`, `division-moves`, `divisions`, `fees`, `masters`, `review`, `students` (grade and class names); `collect`,
`fee-changes`, `fee-collection`, `money-back`, `accountant` (amounts asserted as whole text).

- [x] 2.1 The formatters of §5, test first: one unit test per row of §5's table, plus
  the existing tests of `formatAed`, `formatFils`, `formatDate` unchanged and green. *Check*: `pnpm test`; coverage
  of `lib/format.ts` 100%.
- [x] 2.2 `Money`, `DateText`, `Empty`, `NumberFormat`. *Check*: a `renderToStaticMarkup` test each (the text, the
  `<time>` element, the screen-reader word for empty).
- [x] 2.3 Grades, classes, years, admission types and seats through their formatters at all 37 + 13 + 9 + 3 sites.
  *Check*: `scan.mjs`: 0 raw grade sites, 0 inline type ternaries, 0 inline "AY".
- [x] 2.4 Money through `Money` at the 71 lines and the 4 bypasses; column headers carry "(AED)". *Check*: `scan.mjs`:
  0 `toLocaleString` and 0 bare `formatAed` under `app/` and `components/` outside `components/ui/` and the paper
  mirrors.
- [x] 2.5 Empty values through `Empty`; the two ISO dates through `formatDate`; phone, TRN and IBAN grouped; the
  Transport cell shows the area only. *Check*: `scan.mjs`: 1 empty mark (9 today).
- [x] 2.6 The lint rules for raw values switched on for the whole app (no file left on the list for them). *Check*:
  `pnpm lint`; a raw `{x.gradeName}` added by hand fails it.

**Targets.** Raw grade names on screen 0 (37 sites); money lines without a currency 0 (71); ways to show "nothing" 1
(9); seat fractions 0 (3); formatter bypasses 0 (4). Exports and PDFs byte for byte as before (their tests untouched
and green).

### Stage 3 · Components A: status and feedback

**Closes.** P5.6, P6.1, P6.2, P6.3, P6.7, P7.7, P8.7, P8.10, P8.11, P8.12, P9.6 (the tooltip), P11.3, P11.7, P11.8,
P11.12 (the lock), P11.15, P12.9; part of P8.17.
**Files.** `components/ui/` `badge.tsx`, `tag.tsx`, `count.tsx`, `alert.tsx`, `tooltip.tsx`, `help.tsx`, `toast.tsx`,
`confirm-dialog.tsx`, `button.tsx`; `components/Dialog.tsx`, `LockSection.tsx`, `ActionForm.tsx`; removed:
`StatusBadge.tsx`, `FlagTags.tsx`; every file that draws a status, a chip or a note (about 35).
**e2e.** Every spec that answers the browser's confirm box uses a new helper `unlock(page, section)` in `helpers.ts`,
which clicks the switch and confirms in the app's dialog: `cards`, `correct`, `division-moves`, `divisions`,
`fee-changes`, `fees`, `letter`, `masters`, `money-back`, `review`, `students`. Specs that read "Done." beside a
button read the toast instead (same words, `role="status"`). Status words do not change, so their assertions do not.

- [x] 3.1 `Badge`, `Tag`, `Count` with §4.5 as data: one map from every status, flag, term state and check to its
  role. *Check*: a unit test that every value of `STATUS_LABEL`, `STUDENT_STATUS_LABEL`, `FLAG_LABEL` and `TermState`
  has a role, and that Rejected is the only application status on `danger`.
- [x] 3.2 Every status, chip and pill in the app drawn by them; the hand-written grey pills become plain text.
  *Check*: `scan.mjs`: 0 uses of the old status tokens outside `components/ui/`; the old tokens deleted.
- [x] 3.3 `Tooltip`, `Hint`, `Help` (Radix, already installed). *Check*: e2e: the lock switch's tooltip appears on
  keyboard focus and is announced (`aria-describedby`).
- [x] 3.4 `ConfirmDialog`; the lock switch asks in it, same words, every time; unlock is still recorded (ADR-021).
  *Check*: the existing e2e steps (confirm unlocks, cancel keeps it locked) pass through the helper; the integration
  test of `recordUnlock` untouched and green.
- [x] 3.5 `Toast`; `ActionForm` reports success in it and a refusal in an `Alert` that takes focus. *Check*: e2e: a
  workflow button's result is read from the toast; a refused action still focuses its message.
- [x] 3.6 `Button` resized (32 and 36 px), variants renamed, `danger` for what cancels or rejects, one link style;
  the eight raw buttons and five link styles use it. *Check*: `button.test.ts` extended; capture: buttons measure 32
  or 36 px.
- [x] 3.7 `Alert` replaces the tinted note boxes that stay (warnings, a decision already made). The dashed "⚙" boxes
  are not restyled here: stages 6 to 8 remove them with their text. *Check*: `scan.mjs`: 0 tinted boxes written by
  hand (a status fill on a `div`) outside `components/ui/`.

**Targets.** Badge implementations 1 (5 and 8 hand-written pills today). `window.confirm` 0 (1, behind 23 switches).
Statuses sharing red: Rejected only (Rejected and Withdrawn today). Shadow tokens 2 (4 shadows today; the last
hand-written one goes with its screen).

### Stage 4 · Components B: forms and structure

**Closes.** P3.12, P5.3 (control sizes), P8.6 (staff forms), P8.8, P8.9 (label above), P9.7, P11.1, P11.4, P11.9,
P11.11 (staff forms).
**Files.** `components/ui/` `field.tsx`, `input.tsx`, `select.tsx`, `date-field.tsx`, `checkbox.tsx`, `radio.tsx`,
`segmented-control.tsx`, `file-input.tsx`, `tabs.tsx`, `empty-state.tsx`, `page-header.tsx`, `meta-list.tsx`,
`section.tsx`, `scope-bar.tsx`, `filter-bar.tsx`, `table.tsx`, `description-list.tsx`; removed: `NavTabs.tsx`;
`components/Field.tsx` shrinks to what the parent form still uses until stage 12; every staff file that uses `inputClass`, `sel`, a native date input, a tab
row or a hand-written empty state (about 30). No layout changes: each swap is one for one.
**e2e.** Expected: none. Labels keep their text (the asterisk is hidden from the accessibility tree), selects stay
selects, and a date is still typed into the same input. Any spec that breaks is fixed by its locator, never by its
expectation.

- [x] 4.1 `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `Radio`, `FileInput`. *Check*: `renderToStaticMarkup`
  tests: label wired to the control, the asterisk present exactly when `required`, hint and error wired through
  `aria-describedby`, `aria-invalid` on refusal.
- [x] 4.2 The staff forms use them, one for one: `inputClass`, `sel` and the inline strings go. *Check*: `scan.mjs`:
  0 `<select` and 0 `inputClass` under `app/(staff)`; capture: inputs and selects 32 or 36 px; every required
  control on a staff screen has its asterisk.
- [x] 4.3 `DateField` at the 12 date inputs. *Check*: capture of Collect fee on 1 December shows "1 Dec 2026", never
  "12/01/2026"; e2e still fills dates as ISO.
- [x] 4.4 `Tabs` and `EmptyState` replace `NavTabs`, the hand-typed tab rows and the 20 empty states. *Check*: on a
  Windows browser the tab row has no scrollbar (`scrollHeight` equals `clientHeight`).
- [x] 4.5 `PageHeader`, `MetaList`, `Section`, `ScopeBar`, `FilterBar`, `Table`, `DescriptionList`, `SegmentedControl`
  built and tested, first used in stages 5 to 9. *Check*: `renderToStaticMarkup` tests for each contract in §6: a
  `money` column is right-aligned with "(AED)" in its header; the bulk bar renders only with a selection; the
  header's actions follow the title in the DOM.

**Targets.** Control heights on staff screens: 2 (32 and 36 px; six heights from 32 to 47 today). Native date inputs
showing the PC's own format: 0 (12). Hand-written empty states 0 (20). Tab implementations 1 (4).

### Stage 5 · The app shell

**Closes.** P2.7, P3.16, P4.5, P4.6, P5.8, P9.1, P9.8, P9.9, P10.1 to P10.8, P11.5, P12.12; the page titles
of P2.1a and P2.6.
**Files.** `components/StaffNav.tsx`, `app/(staff)/layout.tsx`, every staff `page.tsx` and `header.tsx` for its
header (20 files), `docs/runbooks/uat.md` (screen names).
**e2e.** `login` (the links per role), `accountant` (the sidebar's two links and the page title), `allocate` (the
"To allocate" link), `students` (the "Students" link), `masters`; any spec that finds a page by its heading.

- [x] 5.1 The sidebar (Q15 A): the groups and names of §3 decision 14, an icon per link, the current link filled
  and in 600, the yellow edge gone. What each role may open is read from the same permission table as today.
  *Check*: e2e, per role, the exact list of links and that each opens the same address as before; the unit tests of
  `lib/authz` untouched and green.
- [x] 5.2 The user block: name and role on two lines that fit 28 characters, sign out in a small menu. *Check*:
  capture with the 28-character seed name: not cut off.
- [x] 5.3 `PageHeader` on every staff page with §8's titles: noun titles, said once,
  the role name no longer the dashboard's title, facts in the meta line, a breadcrumb on every page below a list.
  *Check*: `scan.mjs`: 0 hand-typed H1 strings (15 today); e2e: from a record, the breadcrumb returns to its list.
- [x] 5.4 Widths by template (§7) in the layout. *Check*: capture: the Collect fee page's column is 960 px or less;
  lists use the full width.
- [x] 5.5 Below 1024 px the sidebar still folds into the top bar with its Menu button. *Check*: capture at 375 px:
  the menu opens, every link is reachable, nothing scrolls sideways.

**Targets.** Links with the same name 0 (2). Names for the `/allocate` screen 1 (6). Icons per link 1 (0). The
current link's fill against the sidebar 3:1 or better (1.34:1). Header layouts 1 (5).

### Stage 6 · Lists

**Closes.** P2.1c, P2.1e, P6.4, P6.6, P7.1, P7.2, P7.3, P7.5, P7.6, P7.8 (Submissions), P7.9 (the count and the
sticky header), P7.10 (the bar; the trigger stays), P7.13 (the payments list), P7.14 (the fee hint), P7.21, P7.22,
P8.23 (the find box), P9.5, P11.13, P11.16, P11.17 (lists), P12.11; helper-text rows 7, 8, 23, 29, 30, 59.
**Files.** `app/(staff)/submissions/page.tsx`, `allocate/page.tsx`, `students/page.tsx` (the list part),
`fee-collection/page.tsx`, `fee-collection/payments/page.tsx`, `components/StudentFind.tsx`, `SelectAll.tsx`,
`PickerForm.tsx`.
**e2e.** `helpers.ts` (`confirmFromList` opens a form by its name link), `review` (`openFromList`), `admission`
(filters and tabs), `allocate`, `students` (the search), `fee-collection`, `accountant`, `fees` (the bulk bar).

- [x] 6.1 The five lists in `Table`: 36 px rows on one line, the name as the row's link, no button per row, a sticky
  header, the row count in the header ("128"). The "newest 1000" line stays as it is. *Check*: capture: median row
  40 px or less; rows in the first 1440 x 900 screen 18 or more on each list. *Done 2 Dec 2026*: Submissions, Allocation, Students, Fee accounts and Payments in `Table`; rows 36 px (Allocation 40, its actions column; a selection box fits 36, §4.6), the name the row's link, the count in the header; tabs 36 px; 1440 x 900: Submissions, Students and Fee accounts 18, 19 and 18 rows in view, Payments all 10 of its 10.
- [x] 6.2 `ScopeBar` and `FilterBar`: a visible label on every filter, plain options, what is applied shown, "Clear".
  Each list keeps its own trigger (a Search button, or reload on change). *Check*: e2e: every filter is found by its
  label; the same filter values give the same rows as before. *Done 2 Dec 2026*: every list's filters in `FilterBar` with a visible label, "All …" options, "Showing" and "Clear"; Fee accounts and Payments reload on change (`ReloadOnChange`, the query `PickerForm` built), Submissions and Students keep Search. The same field names and parameters.
- [x] 6.3 The bulk bar above the table, shown once a row is ticked, with the count: "3 selected" and Approve. A row
  that cannot be ticked says why in a tooltip. *Check*: e2e: the existing bulk-approve steps, the same rows approved
  and the same rows refused. *Done 2 Dec 2026*: `Table`'s `select`: the bar shows "2 selected" and Approve once a box is ticked (`BulkBar`), stays in view with a refusal; a blocked row's box says why in a tooltip; the same `approve.<id>` boxes; `fees.spec.ts` asserts the bar hidden, then "2 selected".
- [x] 6.4 Flags and the sibling result as §4.5 says. *Check*: capture of Submissions: no row carries more than one
  named flag; no "none". *Done 2 Dec 2026*: the existing `Flags` (the most severe by name, "+n", nothing when none) without "Sibling to verify" beside the Sibling column, the sibling result a `Badge`.
- [x] 6.5 Allocation: one row pattern (the division in its column, one quiet action at the row's end; a row that
  cannot be allocated shows its reason in the same place); the dashed note goes. *Check*: e2e `allocate` unchanged
  in what it asserts; capture: 0 filled buttons in rows. *Done 2 Dec 2026*: the division select in its column, a ghost "Allocate" at the row's end (`AllocateAction`), "No Grade 3 division yet" and "Create a division" in the same places; the dashed note gone; 0 filled buttons in rows; `allocate.spec.ts` unchanged.
- [x] 6.6 Fee accounts: the find box in the filter bar and focused on arrival; the duplicate "Payment" select goes,
  the tabs stay with their counts. Payments: one summary row, the total first and larger, refunds its own figure; a
  cancelled payment is a muted row with a badge, its amount readable. *Check*: e2e `fee-collection` and `accountant`:
  the same counts per tab and the same totals. *Done 2 Dec 2026*: the find box first in the filter bar, focused on arrival, its placeholder "Find a student: name or admission no." (its name stays for screen readers); the "Payment" select gone, the tabs keep their counts; Payments: "Total in" first at 20 px, each mode, then Refunds; a cancelled receipt's row muted with its badge, no line-through.
- [x] 6.7 `docs/ui-audit/tools/helper-text.mjs`: one distinctive phrase for each of the 87 rows of
  `01-helper-text.md` that leave the screen; it prints how many are still in `app/` and `components/`. *Check*: 87
  on `main`, 81 on this branch (0 after stage 12). *Done 2 Dec 2026*: 87 on `main`, 81 on this branch (rows 7, 8, 23, 29, 30, 59 gone).

**Targets.** Median list row 40 px or less (61). Rows in the first screen 18 or more (Submissions 10, Students 10,
Payments 9, Fee accounts 8). Row buttons 0 (448 on the captures). Filters with no visible label 0. Submissions with
53 forms 2,300 px long or less (3,559). Always-visible helper strings 106.

### Stage 7 · Records A: the application

**Closes.** P2.2 and P2.3 (these pages), P2.4 (the fees tab), P7.12, P8.13 (screen 6), P8.18, P8.19, P8.21, P9.12,
P12.2 (this stage's strings), P12.5; helper-text rows 37 to 58 and 108.
**Files.** `app/(staff)/applications/[id]/page.tsx`, `header.tsx`, `fees/page.tsx`, `letter/page.tsx`,
`activity/page.tsx`; `components/RecordSections.tsx`, `ConfirmFields.tsx`, `OfficerConfirmForm.tsx`,
`CorrectSection.tsx`, `SiblingCheck.tsx`, `ReasonAction.tsx`, `LockSection.tsx` (the unlocked state).
**e2e.** `helpers.ts` and the six specs that press "Continue to fees →" (they go through the helper), `review`,
`fees`, `letter`, `correct`.

- [x] 7.1 The Record header: breadcrumb to Submissions, the student's name, the meta line, the status, the actions.
  "Continue to fees →" becomes "Confirm and continue" and is repeated at the foot of the panel it saves. *Check*:
  e2e: the same save, the same next page. *Done 2 Dec 2026*: `PageHeader` already held the breadcrumb, name, meta line and status; "Confirm and continue" in the header and again at the foot of Officer confirms (both submit `officer-confirm`); seven specs press the first.
- [x] 7.2 Locked sections as `DescriptionList`; unlocked: the brand edge, fields in the form grid (one column to
  480 px, two above), Save and Cancel in the section's foot. *Check*: e2e `review`: every lock-switch save as
  before; capture of one unlocked section. *Done 2 Dec 2026*: locked sections as `DescriptionList`; unlocked: a 4 px brand edge, `LockSection`'s opt-in `grid` (a container query: one column to 480 px, two above), Save and Cancel in the foot; the same fields and actions. Capture: `32-students-record-unlocked`.
- [x] 7.3 Details: the checks as a list with badges and a `Hint` on the title; the sibling search with a search icon
  and its rule behind a `Hint`. *Check*: rows 37 to 43 done; the rule-test table in the PR. *Done 2 Dec 2026*: the checks a list with badges and a `Hint` on "Checks"; Admission type's `Hint`, a lock marker on a number for life, "Next free: …" as placeholder and a one-click fill; the sibling search with a search icon, its rule (with the hand check) behind a `Hint`. Rows 37, 40, 42, 43 gone; 38, 39, 41 and 108 now inside a `Hint` (the tool still finds the sentence).
- [x] 7.4 Fees: the fee lines in `Table` with one total row; one remove control (an icon button with a tooltip and
  an undo state); the summary column holds the total, the yearly split and Approve. Approve is shown disabled with
  its reason and a link to Details until the admission number is confirmed; the server's rule is unchanged. *Check*:
  e2e `fees`: approve allowed and refused in the same cases; rows 44 to 55 done. *Done 2 Dec 2026*: the fee lines in `Table` with one total row (the net tuition under its terms, as drawn); one remove icon with a tooltip and an undo state (`FeeLineFields`); the summary holds the total, the yearly split and Approve; Approve disabled with "Confirm the admission number and date on Details before approving." and a link, on `!admissionNo || !admissionDate`, the server's `not_confirmed` rule. Rows 45, 46, 49, 54, 55 gone; 44, 51, 53 inside a `Hint`.
- [x] 7.5 The "On Approve" box goes; a toast after approval says what was made ("Approved. Admission letter v1 is
  ready."). No confirmation is added (§13, C1). *Check*: e2e reads the toast; the letter is still made in the same
  transaction (integration test untouched). *Done 2 Dec 2026*: the box gone; `ApproveAction` raises "Approved. Admission letter v1 is ready." (`fees.spec.ts` and `letter.spec.ts` read it); the action and the workflow untouched.
- [x] 7.6 Letter: Print as the main action, Download beside it, version rows keep their links; Activity: "From" and
  "To" instead of an arrow. *Check*: e2e `letter`: the same file from each link. *Done 2 Dec 2026*: Print first (primary), Download PDF beside it, the version links unchanged; "Generated": "On approval, <date, time>"; the letterhead "Uploaded"/"None" with a `Hint`; the "⚙" note a `Hint` on Versions; Activity shows each change's label, then From and To (`review.spec.ts` reads both values).

**Targets.** Always-visible helper strings 87. "⚙" on these pages 0. Sentence titles on these pages 0.

### Stage 8 · Records B: the student, the fee account, the division

**Closes.** P2.2 (divisions, cards), P2.10 (students), P3.6, P7.8 (divisions), P7.13 (a student's payments), P7.14,
P7.17, P7.19, P8.13 (F2), P8.15, P8.20, P9.10, P11.17 (divisions), P12.3, P12.6; part of P7.16 and P9.4 (the record's
own header; a page of its own is §13, D5); helper-text rows 24 to 28, 31 to 36, 60 to 67, 73, 74.
**Files.** `app/(staff)/students/page.tsx` (the record part), `fee-collection/[enrolmentId]/page.tsx`,
`statement/page.tsx`, `divisions/page.tsx`, `divisions/[id]/cards/page.tsx`; `components/FeeLinesForm.tsx`,
`MoneyBack.tsx`.
**e2e.** `students`, `division-moves`, `divisions`, `cards`, `fee-collection`, `fee-changes`, `money-back`, `correct`
and `letter` (the "Open fees" link becomes "Fee account").

- [x] 8.1 The opened student: its header first (name, admission number, both statuses, Change status as an action),
  then the sections; the two status diagrams and the note about the sibling check move behind one `Help`; the
  rationale sentence goes. *Check*: e2e `students`: every status change allowed and refused as before. *Done 2 Dec 2026*: the header first (name, both statuses, one `Help` "status changes" holding the two diagrams and the sibling note, a `MetaList` with admission number, institution, class and year, "Change status" as a link to its box under the same rule); the rationale sentence gone; "Photo" with its limits as the field's hint; `record-title` on the header block.
- [x] 8.2 The fee account (F2): "Collect fee" primary and "Statement" secondary in the header; the facts as a meta
  line; the term and year tiles with `Money` at 24 px; the fee grid with every figure right-aligned and totals under
  what they add; Payments at full width, Activity under it. *Check*: capture: the Payments table does not scroll
  sideways at 1440 px; totals share their column's right edge. *Done 2 Dec 2026*: "Statement" secondary beside "Collect fee"; the facts in one `MetaList`; the grid's figures and totals right-aligned; Payments full width, Activity under it; cancelled rows muted (the receipt number keeps its strike, which `money-back` reads).
- [x] 8.3 The fee lines and discounts behind the switch: the instructions go, the reason's asterisk follows the
  rule, one remove control. *Check*: e2e `fee-changes`: the same saves and refusals. *Done 2 Dec 2026*: the two instruction paragraphs gone; "+ Add fee" with a `Hint`; "Reason" marked required (and `aria-required`) only once payments have started, the server still refusing an empty one; one remove icon with a tooltip and undo per one-time row; field names unchanged.
- [x] 8.4 Carry, refund and cancel receipt: one way out and one confirm in each dialog ("Keep receipt", "Cancel
  receipt" in red); the consequences stay in the dialog; limits become inline errors. *Check*: e2e `money-back`: the
  same money moves, the same documents made. *Done 2 Dec 2026*: carry asks in `ConfirmDialog` (Back / Carry, pending until saved); refund keeps the dialog's Close as its one way out, the limit an inline error ("At most AED x, the overpaid amount."), the reference's mark following the mode; cancel: "Keep receipt" and the red "Cancel receipt", the dialog's Close hidden (`Dialog`'s opt-in `closeButton`).
- [x] 8.5 Divisions: the scope bar, the divisions list beside the selected division's record and roll, the bulk bar
  above its checkboxes; the cards page with a breadcrumb, titles "ID card (student)" and "OT card (parent)", the
  print layout on the Print buttons' tooltips. *Check*: e2e `divisions`, `division-moves`, `cards` unchanged in what
  they assert. *Done 2 Dec 2026*: `ScopeBar` ("Scope") with the pickers; the list and queue beside the record and roll as `Table`s; the queue's `select` with `BulkBar`; the record a `DescriptionList`; cards titled "ID card (student)" / "OT card (parent)", "A4, 8 per sheet" a tooltip on each Print button (`PrintButton` passes props through); the "⚙" boxes now `Hint`s beside the titles (`Card`'s opt-in `hint`).

**Targets.** Always-visible helper strings 71. The Payments table's sideways scroll at 1440 px: none. Centred
figures 0. Struck-through amounts 0.

### Stage 9 · Forms

**Closes.** P2.8, P8.1, P8.2, P8.3, P8.4 (how it looks; the default is §13, B1), P8.23 (the amount); helper-text
rows 68 to 72.
**Files.** `app/(staff)/fee-collection/[enrolmentId]/collect/page.tsx`, `components/CollectForm.tsx`,
`lib/actions/collection.ts` (one message's wording).
**e2e.** `collect`.

- [x] 9.1 Collect fee in the Form template: the form column (amount focused on arrival, "Payment method" as a
  `SegmentedControl` with the same option selected as today, reference and note with asterisks that follow the
  method, the date as "1 Dec 2026") and beside it a summary that stays in view: the student, Pending and Year
  balance as the largest figures, this payment's split, Save payment and Cancel together. *Check*: capture: Save's
  top above 600 px at 1440 x 900 and in view at 1366 x 768; the amount field 320 px wide or less; e2e `collect`: the
  same receipts for the same inputs. *Done 2 Dec 2026*: the form column (520 px) and a 320 px summary, sticky
  from 1024 px, holding the student, Pending and Year balance at 20 px, "This payment" with its `Hint`, Save payment
  and Cancel (in that tab order, `ActionForm`'s opt-in `after`); the fields join the summary's form by `form=`;
  "Payment method" a `SegmentedControl` (POS selected, wraps at 375 px) mirrored into the same `mode` field. Measured
  on the built app: Save's top at 453 px at 1440 x 900 and at 1366 x 768; the amount field 320 px and focused;
  e2e `collect` 3 of 3.
- [x] 9.2 The four helper strings go as their rows say; "more than the balance" stays the inline error it is.
  *Check*: the rule-test table (reference required unless Cash; note required for Other; over the balance refused).
  *Done 2 Dec 2026*: rows 68 (sentence 2 now the `Hint` beside "This payment"), 69, 70 and 72 gone; 71 kept with a
  tick; the marks follow the method on the label and the input; `helper-text.mjs` 57 → 53.
- [x] 9.3 The refusal "Set the TRN on screen 10 first." becomes "Add the institution's TRN in Masters before taking
  payments.", with a link beside it on the page. *Check*: the diff under `lib/actions/` is that one string. No test
  expects the old words today (checked 1 Dec 2026); if one does by then, only its expected words change. *Done 2 Dec
  2026*: that one string; the link ("Open Masters") is `ActionForm`'s opt-in `refusalLinks`, given only to those
  who may open Masters (super admin), since `/masters` is a 404 for the collecting roles.

Manual entry (`/submissions/new`) is a Form too, but it is the parent's form shown to staff: it is done with that
form, in stage 12.

**Targets.** Always-visible helper strings 67. On Collect fee: fields 320 px or less (535), Save visible without
scrolling at 1366 x 768 (top at 678 of 900 today), 0 grey sentences carrying an amount.

### Stage 10 · Settings

**Closes.** P2.1f, P2.4 ("× 10"), P2.10 (fees), P3.2, P7.11, P7.18, P8.5 (how it looks; the default role is §13, B2),
P8.14, P8.22, P9.2, P9.3, P11.10, P11.17 (fee structure), P12.4; helper-text rows 76 to 107.
**Files.** `app/(staff)/masters/(setup)/layout.tsx`, `page.tsx`, `program-catalogue.tsx`, `programs/`, `grades/`,
`years/`, `staff/`, `staff-members/` pages; `app/(staff)/masters/fees/page.tsx`.
**e2e.** `masters`.

- [x] 10.1 Masters in the Settings template: tabs as sub-navigation, full-width sections, label left and value
  right, one value per line; the institutions list beside one institution's sections. *Check*: capture of
  Institutions: no value wraps; no half of the page empty. *Done 3 Dec 2026*: the Settings template (960 px) with the tabs as sub-navigation; Institutions is a 14 rem list (name, "Main" tag, "1 program" with the names in a tooltip, "Add institution") beside the institution's two sections, each a `DescriptionList` with the label left and one value per line (Bank name, Account name, Account no. and IBAN now four lines; the section is titled "Receipts", no dot in a title); Staff access a full-width table and the person's section under it; the lists of names in a cell are `NameList` (up to three tags, else "9 grades" with the names in a tooltip); `DescriptionList`'s inline layout stacks below 640 px. Measured at 1440 x 900 and 375 px: 0 of 7 pages wider than the window, no value wraps on Institutions.
- [x] 10.2 Number formats shown with `NumberFormat` (the next number first, the credit note's too); the 61-word
  paragraph, shown twice today, becomes one `Help`; the unlocked form previews the next number live. The formats and
  the numbering rules are untouched. *Check*: rows 77, 79, 86 to 91 done; the integration tests of `takeNumber`
  untouched and green. *Done 3 Dec 2026*: `NumberSetting` (a client component) shows "Next: RLC-T1-2027-0001" under each format (admission number, receipt, credit note: the credit note's too), live while a receipt's or credit note's format or first number is typed, and only for a format the server accepts ("No valid number yet" otherwise; their counter does not depend on the format); an admission number's preview is the saved one only, hidden while it is changed (its counter depends on numbers already given, which only the server knows; review fix); the 61-word paragraph is one `Help` ("receipt number format", the same words in the section and its form, reworded into four lines), the credit note and admission number each have their own; VAT a disabled field with no `name`; "First number" and "TRN" plain labels; the no-year fallbacks that printed the template are gone. No file under `lib/` changed; `takeNumber`'s integration tests untouched. `helper-text.mjs` rows 77, 79, 86 to 91 gone.
- [x] 10.3 Adding a row is an "Add …" button that shows the same blank row; lists of names in a cell become tags or
  a count with the names in a tooltip. *Check*: e2e `masters`: the same rows added. *Done 3 Dec 2026*: `AddRow` ("Add grade", "Add year", "Add program", "Add staff member", "Add area") shows the blank row; its inputs are in the form from the start (hidden until pressed), so every save posts the same field names, empty or filled, as before; the row's first control takes focus. The names that were in a cell are `NameList` (10.1). e2e `masters` unchanged in what it asserts; `divisions` gained the step that presses "Add staff member" (the route to the field changed).
- [x] 10.4 Invite staff as a form with labels: Email, Full name, Role, Institutions, and a primary "Send invite";
  for a super admin the boxes read "All institutions". The role that is selected first stays as it is today.
  *Check*: e2e `masters`: the same invite. *Done 3 Dec 2026*: Invite staff is a `Section` with a form of labelled fields (Email and Full name starred, Role, Institutions) and a primary "Send invite"; `RoleInstitutions` (shared with the Staff access section) replaces the boxes by "All institutions" for a super admin and keeps them in the form, hidden (the server ignores them for that role, so the post is the same). The role selected first is the same as today (the first of `ROLE_LABEL`, Super Admin: §13, B2). e2e `accountant` (desktop and 375 px) the same invite.
- [x] 10.5 Fee structure: the scope bar (institution, year), the unit as a caption ("AED per grade"), the "Fee
  rules" card and the sibling example behind one `Help`, "Copy fees from…" as a labelled control. *Check*: rows 98 to
  107 done; the fee engine's golden tests untouched and green. *Done 3 Dec 2026*: the settings template; `PickerForm` and `ScopeBar` with labelled "Institution" and "Academic year" selects (same `inst` and `year` query), "Copy fees from" with its select and a "Copy" button; the table is "Fees by grade" with "AED per grade" as its caption and the dash's meaning in a `Hint`; the nine rules and the sibling example (no longer "your sheet") in one wide `Help` beside the title; "Monthly (10 months)" for "Monthly × 10", "New admissions only" for "All · new admissions only", "All students" with a `Hint` for the tuition row, "Selected students only" with its note in the legend's `Hint`, "Per year (10 months, AED)", "Add area"; Fee types and Transport zones full width. Rows 98 to 107 done; `lib/fees` untouched.

**Targets.** Always-visible helper strings 40. Templates shown as the value 0 (3). Paragraphs shown twice 0. Half-width
grids 0 on these pages.

### Stage 11 · Dashboard

**Closes.** P6.8, P12.7; part of P7.20 (the order shown on the column; a date column is §13, D7); helper-text rows 1
to 6.
**Files.** `app/(staff)/dashboard/page.tsx`. **e2e.** `admission`, `login` and `review` where they read the dashboard.

- [x] 11.1 The Dashboard template: the scope control, a row of plain stat tiles (label, figure at 24 px, one line of
  context), the work queues in `Table`. *Check*: Impeccable's detector on the capture: 0 "side-tab".
- [x] 11.2 Rows 1 to 6: "Awaiting approval" as the queue's title, the order as an arrow on its column, "step 3
  queue" and the three restating notes gone, "Oldest 12 days" kept. *Check*: e2e: the same counts and the same forms
  in the queue.

**Targets.** Always-visible helper strings 35. Counters with a coloured edge 0 (4).

### Stage 12 · The parent form and sign-in

**Closes.** P8.6 (the parent form), P8.16, P11.11 (the parent form); helper-text rows 9 and 10 to 20; rows 21, 22
and 109 to 111 are kept and restyled.
**Files.** `components/AdmissionForm.tsx`, `components/Field.tsx` (removed), `app/(public)/apply/page.tsx`,
`apply/done/page.tsx`, `app/(staff)/submissions/new/page.tsx`, `app/login/page.tsx`, `app/forgot-password/form.tsx`,
`app/set-password/form.tsx`, `components/AuthShell.tsx`.
**e2e.** `helpers.ts` (`fillForm`'s labels), `admission`, `passwords`, `login`.

- [x] 12.1 The form on `Field` in the comfortable density (44 px controls, 16 px text): about 35 asterisks, no
  "(if known)" or "(if any)", placeholders as rows 12, 15, 16 and 19 say (a real example for the Emirates ID), the
  transport note shown only when transport is chosen, the photo's limit said only when broken. No field, option or
  required rule changes. *Check*: e2e `admission`: the same submissions accepted and refused; a unit test (under
  `lib/__tests__/`) compares the form's `required` fields with the zod schema's. *Done 3 Dec 2026*: `AdmissionForm` on `Field`, `Input`, `Select`, `DateField`, `Radio`, `Checkbox`, `FileInput`; 44 px controls; the mark on the 12 required fields and the admission type (the schema's required set, matched by `lib/__tests__/admission-form.test.ts`); "(if known)", "(if any)", the photo's limit and "NIL if none" gone (the server still turns a blank into NIL; the limit shows when a file is refused); the transport note only with transport Yes; the Emirates ID placeholder `784-2019-1234567-1`. `components/Field.tsx` removed, `PhoneInput` in its own file. Same field names and options; `helper-text.mjs` 22 → 13.
- [x] 12.2 Sign-in pages: `Input` and `Button`, "Confirm password", the password rule as a hint under its field;
  the ribbon and the brand line stay. *Check*: e2e `login`, `passwords`. *Done 3 Dec 2026*: the three forms on `Field`, `Input`, `Button`; "Confirm password"; "Use at least 12 characters." under New password; `AuthShell` untouched.
- [x] 12.3 At 375 px: every target 44 px, no zoom on focus, no sideways scroll. *Check*: capture at 375 px of
  `/apply`, `/apply/done`, `/login`. *Done 3 Dec 2026*: measured on the built app at 375 px: `/apply`, `/apply/done`, `/login`, `/forgot-password`: 0 targets under 44 px (the sign-in fields and the two links raised to 44), 0 text fields under 16 px, 0 too wide.
- [x] 12.4 Manual entry: the same form inside the staff layout takes the dense sizes by itself (the density
  attribute); the parent's explanations are not shown to staff, and the page's subtitle goes. Same fields, same
  sections, same rules. *Check*: e2e `admission`: a manual entry saves the same record; capture: its controls
  measure 36 px. *Done 3 Dec 2026*: the form's heights follow `data-density`; in the staff frame its controls measure 36 px and the three parent notes (fees, re-registration, transport) are hidden; the page's subtitle gone.

**Targets.** Always-visible helper strings 25. Required fields without a mark 0 (62 across the product at the start).

### Stage 13 · Close-out

**Closes.** The proof for the file-by-file findings: P2.1, P2.5, P2.6, P2.9, P2.11, P2.12, P4.4, P4.7, P5.1, P5.4,
P5.5, P11.2, P11.6, P12.10, P12.13.
**Files.** `scripts/design-scale.mjs` (the list deleted), leftovers under `components/` (`Card.tsx`, old class
strings), `docs/design-system.md`, `docs/ui-audit/07-progress.md`, `CLAUDE.md` (the repository map),
`docs/roadmap.md` (UI-R's note).

- [x] 13.1 The lint ratchet's list is empty and deleted; unused components and tokens removed. *Check*: `pnpm lint`
  with no exemptions; `scan.mjs --summary` meets every final number of §11. *Done 3 Dec 2026*: `scripts/design-scale-pending.json` deleted and the check holds every file (the paper mirrors keep the paper's sizes); it now also reads `export const` class strings. `Card` removed (no component left unused); `<details>` 0 (`Disclosure`); `Table` gains row test ids, a caption, a second header line, spans, rows after a row and an `AddRow` slot, so every table but the paper mirrors' goes through it; outside `components/ui/` and the paper mirrors: 12 padding utilities (plus `pl-9` beside the find box's icon, marked), 0 half steps, 0 typed dots, arrows or `×`; shadows 2 tokens. Three data joins keep a dot written as `\u00b7` because `lib/` writes them (`fee-collection` page and the payments log); unused tokens not checked.
- [x] 13.2 The full capture (56 routes, 1440 x 900 and 375 px) and the measurements beside the audit's, in
  `docs/ui-audit/07-progress.md`. *Check*: every row of §11's table has its "after". *Done 3 Dec 2026*: the table in `docs/ui-audit/07-progress.md` (stage 13): 56 of 56 routes at 1440 x 900 and 375 px, 0 too wide; staff text sizes the 6 steps (and 10 px in the previews); weight 500 34.4% of staff text, **not** the 15% target (below).
- [x] 13.3 Impeccable's audit and critique run again on the captures, the critique by an isolated reviewer, as the
  audit did. *Check*: audit 17 / 20 or better (14); critique 33 / 40 or better (26); findings below "High" listed,
  not hidden. *In part, 3 Dec 2026 (PC run `pc-20261203T0654Z`)*: the audit 16 / 20 (`07-progress.md`, stage 13), the detector's one finding (a side-tab on `LockSection`) fixed, detector 0; the critique waits for the stage-13 captures, which no branch holds (the PC cannot build them: 0.8 GB free). The two keyboard gaps the audit names are closed (PC run `pc-20261203T0813Z`; `07-progress.md`). The 16 captures are in `docs/ui-audit/screenshots/stage13/` and axe-core is 0 on them at 1440 and 375 after the `ScrollBox` fix (cloud run `cloud-20261203T0836Z`); left: the critique and the re-score, on the PC. *Run, 3 Dec 2026 (PC run `pc-20261203T1012Z`)*: two isolated sub-agents (the design review; the detector, 0 findings); the critique **27 / 40, not the 33 target**; the audit re-scored **17 / 20, met** (accessibility 4). Every finding listed in `07-progress.md`. Ticked when 13.6's re-run meets 33. *Fresh round after 13.6, 4 Dec 2026 (PC run `pc-20261203T2055Z`)*: one isolated reviewer, detector 0; **26 / 40**, not 33 (`07-progress.md`, 13.3 part 3). How the stage closes is Q22.
- [x] 13.6 The critique's visual findings (`07-progress.md`, 13.3 part 2), no rule, route or data change (ADR-036):
  (a) the Payments log fits 1440 px with Amount in view, cancelled notes wrap; (b) Application › Fees' Summary never
  clips a figure; (c) one way to open a row, the name link, styled one way (no "Open" buttons or column); (d) one
  content width rule for List, Record, Form and Settings as `design-system.md` gives them; (e) one "Confirm and
  continue" on Details (the panel's); (f) Logo and Letterhead show "None" instead of empty squares; (g) row-count
  footers only where a list can be long; (h) Details' "Photo missing" folded into the Student card, not a card of
  its own; (i) "Oldest 0 days" reads "Oldest today"; (j) the find box gets its label. Behaviour findings wait for
  Q20; wording the wireframes draw stays ("Fully paid", "Copy from another centre", "Export" and "Export CSV",
  "Photo missing" and "Photo pending"). *Check*: e2e
  green with what it asserts unchanged; the 16 captures again; a fresh isolated critique on the PC 33 / 40 or better;
  axe-core 0. *Built, 3 Dec 2026 (cloud run `cloud-20261203T1036Z`)*: (a) to (j) on the branch (`07-progress.md`,
  13.6), e2e 74 passed with locators only changed, the 16 captures redone, axe-core 0 at 1440 and 375; left: the
  fresh critique on the PC, then the tick. *Critique, 4 Dec 2026*: 26 / 40 (13.3 part 3); closed under Q22 A.
- [x] 13.4 A walk through every screen with the keyboard only (the audit did not cover it). *Check*: every action
  reachable, focus always visible, dialogs keep and return focus. *Done 3 Dec 2026*: `docs/ui-audit/tools/keyboard.mjs` on the built app, every route as each role at 1440 x 900: 0 elements without a visible focus, 0 unreachable, 0 left off screen; the lock switch's question, the receipt, cancel and Allocated dialogs take focus, keep Tab inside and close on Escape, returning focus to the opener (to the page when opened from a URL). Found and fixed: Sign out sat before its button, so Tab skipped it. Left: the account menu stays open when Tab leaves it (closes on Escape or a click outside); `Disclosure` does not close on Escape. Both closed by PC run `pc-20261203T0813Z`, with e2e checks.
- [x] 13.5 Records: `docs/design-system.md` final, `CLAUDE.md`'s component list, the roadmap's UI-R note, the
  milestone message to the owner. *Check*: links and names resolve. *Done 4 Dec 2026 (cloud run
  `cloud-20261204T0236Z`)*: `StatusBadge` and `NavTabs` (gone) out of `CLAUDE.md`'s map, `ui/` in; the close's
  numbers in `design-system.md` and the roadmap's UI-R note; the message goes when the PR merges.

### Stage 13 follow-up · The critique to 33 / 40 (Q22 A)

The owner closed stage 13 at 26 / 40 on the condition that 33 is reached eventually. Its own PR after stage 13's,
same rules (ADR-036: no rule, route or data change; wireframe wording stays). From `docs/ui-audit/07-progress.md`,
13.3 part 3:

- [x] 13a.1 The payments log's rows one line at 1440 px again, Amount in view (part 3, P1).
- [x] 13a.2 One page left edge for every staff page (lists, Masters, Fee structure, Collect fee).
- [x] 13a.3 Submitted and Approved in different status roles; Submissions' row checkboxes at 3:1.
- [x] 13a.4 The chosen division marked in Divisions' list; the Students fee dot given a legend; raw format tokens on
  Masters through the format layer; the Letter's versions table keeps its date on one line; the dashboard's
  institution counts labelled.
  *Built 4 Dec 2026 (cloud run `cloud-20261204T0236Z`)*: the payments log one line per row (text cut with its whole
  text in the title, 36 px rows, Amount and Taken by in view at 1440 px); `Page` left-aligned, every template at
  x = 272 at 1440 px; Submitted neutral, Approved info; row checkboxes with the 3.4:1 control edge; the open division's
  row `aria-current` and filled; a key under Students' fees for the dot; "Format" before a number template; the
  Letter's version dates on one line; "Open applications: submitted, needs info or approved" under Your institutions.
- [x] 13a.5 The 16 captures again and a fresh isolated critique. *Check*: 33 / 40 or better; if not, the leftovers
  and the score go to the owner.
  *Captures, 4 Dec 2026 (cloud run `cloud-20261204T0236Z`)*: e2e 74 passed on a fresh local database, then
  `capture.sh` 56 of 56; the critique's 16 in `docs/ui-audit/screenshots/stage13a/`. The payments log needed one
  more pass at 1440 px (the table measured 1168 in a 1144 box): narrower Student, Reference and Taken by, and a
  cancelled row shows its badge with the reason in the title and for screen readers; now 1144 in 1144, rows 36 px.
  Left: the fresh isolated critique, on the PC.
  *Critique, 4 Dec 2026 (PC run `pc-20261204T0414Z`)*: **27 / 40**, detector 0 (`07-progress.md`, 13a.5): the
  target is not met, so the score and the leftovers went to the owner (Q24). The live check the same morning found the
  payments log 1181 px in its 1144 px box at 1440 on production's data (receipt numbers such as `RZG-CN-2027-0001` are
  wider than the fixtures'), "Taken by" cut by 37 px. The next round (13b) waits for Q24.

### Stage 13 follow-up 2 · Round 13b (Q24 A)

The owner chose Q24 A (4 Dec 2026, 11:31 UAE, word for word: "Q24 A"): the critique's visual points **and** three
small changes to what the wireframes draw (the payments summary, "Method", the sibling box); then a fourth isolated
critique, target 33 / 40. Same rules as 13a otherwise (ADR-036): no route, permission or data change. From
`docs/ui-audit/07-progress.md`, 13a.5, and the live check of 4 Dec.

- [x] 13b.1 Payments log (F6): the summary reconciles at a glance: received by method (money in only), Refunds, and
  the period's net total once (received minus refunds); a refund is no longer counted under its method as well.
  "Method" instead of "Mode" on the screens (the log's filter and column, a student's payments); the CSV and the
  printed receipt keep their wording (money documents, ADR-026). At 1440 px the table fits its box with production's
  widest numbers (`RZG-CN-2027-0001`), Taken by in view. *Check*: unit test of the totals (net = sum of methods −
  refunds); e2e asserts the labels and the table's width at 1440.
- [x] 13b.2 Collect fee (F3): the title is the student's name (admission number, grade and division under it); Save
  and Cancel as buttons under the form, not in the side card. A student's fees (F2): one filled button (Collect fee);
  Carry, refund and cancel secondary. *Check*: e2e for the title and the buttons' place.
- [x] 13b.3 Filter bars in one style: labels above every control (Fee structure, Divisions included), one wording for
  the institution option ("All my institutions"), "Grade, div." everywhere, name links styled alike on every list.
  *Check*: e2e on two lists' labels; the captures.
- [x] 13b.4 The sibling box (screen 5): once a verdict is recorded it shows the verdict (with the parent's claim);
  the search and the verdict buttons sit behind a "Check again" button (`Disclosure`), so a wrong verdict can still be
  changed. *Check*: e2e: after a verdict the buttons are hidden until "Check again".
- [x] 13b.5 Wording slips: no possessive of a first name in titles ("E2E's fees"); no "← Details" link beside the
  Details tab; "Activity" one name; number formats on Masters shown through the format layer; the parent form's
  heading in sentence case; the dashboard's subtitle names the role in plain words. *Check*: the captures.
- [x] 13b.6 The 16 captures again (`docs/ui-audit/screenshots/stage13b/`), e2e green; records. Then, on the PC, a
  fresh isolated critique: 33 / 40 ticks it, else the score and leftovers go to the owner.
  *Built 4 Dec 2026 (cloud run `cloud-20261204T0836Z`)*: two `sonnet` workers (13b.1–13b.2; 13b.3–13b.5), checked
  here; a code review of the totals and the sibling box found no issues. The summary: each method (money in only),
  Refunds, Net (pure `logTotals`, unit-tested); "Method" on the screens; Student and Reference narrower, and e2e
  writes `RZG-CN-2027-0001` into a row and asserts the table still fits at 1440. Collect fee titled by the name, Save
  payment and Cancel under the form; Carry secondary. Divisions and Fee structure labels above (`Field`), "All my
  institutions", "Grade, div.", one name-link style. Sibling box: verdict shown, the rest behind "Check again". The
  Fees tab's section "Fee lines" (no possessive), no "← Details", "Activity", "Admission form {year}", "Signed in as
  super admin". Masters' number formats already show an example number; the tokens left are help text, kept.
  Exception to §10's proof check: `lib/db/payments.ts`, `payments-totals.ts` and `collection.ts` (`owedFor` returns
  the grade, read only) change, as 13b.1 and 13b.2 need. *Checks*: unit 821, integration 426, e2e 74 passed on a fresh
  local database; `capture.sh` 56 of 56; the critique's 16 in `docs/ui-audit/screenshots/stage13b/`. Left: the
  fourth isolated critique, on the PC.
  *Critique, 5 Dec 2026 (PC run `pc-20261204T1955Z`)*: **27 / 40**, detector 0 (`07-progress.md`, round 13b): the
  target is not met, so the score and the leftovers went to the owner (Q25). The live check of #136 the same night
  passed (journal).


### Stage 13 follow-up 3 · Round 13c (Q25 A)

The owner chose Q25 A (5 Dec 2026, 00:38 UAE, word for word: "Q25 A"): one more round with the points the fourth
critique left (`docs/ui-audit/07-progress.md`, round 13b), then a fifth isolated critique, target 33 / 40. Same rules
as 13a and 13b (ADR-036): no route, permission or data change; the first three points change what F2, F3 and screen 5
show, as Q25 asked. Decisions of this plan (PC run `pc-20261204T2017Z`): the payment cap stays the year's net balance
(`collectPayment` unchanged, money rule); 13c.1 is display only, and both screens name an overpayment not yet carried
so their figures reconcile.

- [x] 13c.1 One figure for what is left this year. F3 (Collect fee) keeps "Year balance" (total − paid, the cap the
  workflow applies) and, while a term is overpaid and not carried, shows under it one line "Includes AED n overpaid in
  Term k, not yet carried" (with the link to the student's fees). F2's year box adds, in the same case, a row
  "Overpaid, not carried" with the amount, so Due now + Still to come − overpaid = F3's Year balance. No workflow, cap
  or stored figure changes. *Check*: unit test of the reconciling sum on the fixture with AED 330 overpaid (2,940 −
  330 = 2,610); e2e asserts both lines on an overpaid student.
- [x] 13c.2 Collect fee's method opens on "Choose…" (no method chosen; `useState("")`); Save payment refuses with
  "Choose a payment method" until one is picked (the zod schema already requires it; the form says it first). *Check*:
  e2e: the form opens with no method checked; saving without one shows the message and saves nothing.
- [x] 13c.3 The sibling box (screen 5): when the parent's claim and the recorded verdict disagree (the parent says no
  elder sibling but a sibling is verified, or names one and the verdict is Not eligible), the box shows a warning line
  "The parent's form says otherwise: check before approving" (`Alert` tone warning), not a block. *Check*: e2e on an
  application whose form claims no sibling with a verified sibling.
- [x] 13c.4 Allocation (the coordinator's list): a filter bar in the house style (labels above: Grade, Find by name),
  filtering the list already loaded; each student's name links to the application, styled as on every other list; the
  per-row division select and Allocate button stay as they are (one way to allocate). *Check*: e2e: filtering by
  grade narrows the rows; the name is a link.
- [x] 13c.5 Consistency: one photo term ("Photo missing" everywhere, Divisions, the cards page and Students
  included); `–` for an empty value instead of `0` or blank in tables (the Flags cell, Masters' missing logo); "Receipt
  no." as the payments log's header; no middle dot inside a value on Application › Fees; the payments log's cancelled
  badge in the Status place, not in Reference, and the Student column wide enough for a full name at 1440 px; a key
  for the purple dot in the Students list's Fee column (a `Hint`). *Check*: the captures; e2e locators updated per
  §10's rule.
- [x] 13c.6 Masters › Fee structure: "Copy fees from" leaves the filter row for its own line under the table's title
  and asks once in the app's `Dialog` before copying. Masters' number formats show a plain example
  ("RZG-2027-001") with the tokens in the help text only. *Check*: e2e: copying asks first; cancel copies nothing.
- [x] 13c.7 The 16 captures again (`docs/ui-audit/screenshots/stage13c/`), e2e green; records. Then, on the PC, a
  fresh isolated critique: 33 / 40 ticks it, else the score and leftovers go to the owner.
  Exception to §10's proof check, as 13c.1 needs: `lib/db/collection.ts` may add the overpaid-not-carried figure to
  F2's and F3's reads (read only); no file under `lib/workflows`, `lib/fees` or `supabase` changes.
  *Built (cloud run `cloud-20261204T2235Z`)*: 13c.1's sum is `lib/db/year-balance.ts` (`yearBalance`, unit-tested).
  13c.4: `allocationQueue` carries no application id, so the page reads `enrolment.applicationId` for the rows it
  already has (as Masters' pages read in the page), only for a role with `application.review`; the coordinator, who
  may not open an application, keeps the name as plain text (no permission change). 13c.6: the copy line sits above
  "Fees by grade" (not inside `LockSection`'s title) and confirms in `ConfirmDialog`, as `MoneyBack` does.
  The review (a `superpowers:code-reviewer` agent) found F3's sentence named only the first overpaid term: it now
  names every one ("Terms 1 and 2"). The captures showed the payments log still 72 px too wide at 1440 px with the new
  Status column, so Student, Method and Taken by now wrap (every name whole, Taken by at least 96 px) and the table
  fits its 1144 px box. `shots.mjs --money` picks the method by its label (13c.2); its "carry" step already failed on
  `main` (no `carry-2-yes`), left as it is. *Checks*: unit 824, e2e 77 passed on a fresh local database;
  `capture.sh` 56 of 56; the 16 in `docs/ui-audit/screenshots/stage13c/`. Left: the fifth isolated critique, on the
  PC.
  *Critique, 5 Dec 2026 (PC run `pc-20261205T0008Z`)*: **26 / 40**, detector 0 (`07-progress.md`, round 13c): the
  target is not met, so the score and the leftovers went to the owner (Q26). The live check of #139 the same night
  passed but for the payments log, 30 px too wide at 1440 on production's data (journal).

### Stage 13 follow-up 4 · Round 13d (Q26 A)

The owner chose Q26 A (5 Dec 2026, 10:37 UAE, word for word: "Q26 A"): one more round with the points the fifth
critique left (`docs/ui-audit/07-progress.md`, round 13c), then a sixth isolated critique, target 33 / 40. Same rules
as 13a to 13c (ADR-036): no route, permission, data or workflow change, nothing the wireframes lack. Decisions of this
plan (PC run `pc-20261205T0708Z`): Allocation gets no bulk ticks (the critique's wish; the wireframe draws one
division per row, so it would be a new feature): only the guard on Allocate; the payments log keeps every name whole
(13c's rule) and fits by moving Adm. no. and Grade under the name, not by wrapping.

- [x] 13d.1 The sibling box (screen 5, `components/SiblingCheck.tsx`): one verdict badge. When the parent's form says
  otherwise, the mismatch is a quiet line under the badge (warning icon, muted text, the same words "The parent's form
  says otherwise: check before approving"), not a second coloured box beside a green "Verified". The application's
  header shows the same status badge on every tab (Details, Fees, Letter). *Check*: e2e on the mismatch application:
  one verdict badge, the line under it; the header badge's text equal on the three tabs.
- [x] 13d.2 The payments log (F6): the Student cell holds the name (one line, never cut) with "Adm. no. · Grade, div."
  muted under it, so those two columns go; every row the same height; Status shows the badge only on a cancelled row
  (empty otherwise). The table fits its box at 1440 px **with** the page's scrollbar (the live check's 1,129 px):
  Taken by whole. *Check*: e2e at 1440 x 900 with a long fixture name: the table's `scrollWidth` ≤ its box's
  `clientWidth`, all rows one height, Taken by not cut.
- [x] 13d.3 Students' Fee column: the purple dot becomes a small neutral tag with its meaning in words ("Discount" or
  "Changed", from `feeHint`'s parts; the full hint stays the tooltip), and the column's `Hint` key goes. *Check*: e2e:
  a student with a discount shows the tag's word beside the fee.
- [x] 13d.4 Allocation (`components/AllocateAction.tsx`): Allocate is disabled, in the quiet button style, until a
  division is chosen in that row; choosing one makes it the row's primary button. *Check*: e2e: Allocate disabled on
  arrival, enabled after choosing a division.
- [x] 13d.5 The parent form's dates (`components/ui/date-field.tsx`): an empty, unfocused date shows the house format's
  example ("e.g. 14 Mar 2021") instead of the browser's mm/dd/yyyy; focused, the native control as today. Same on every
  `DateField`. *Check*: unit or e2e: an empty date field shows the example text; typing an ISO date still submits it.
- [x] 13d.6 Consistency: "Export CSV" on every list (Submissions, Students and the rest); one search behaviour on the
  lists (a Search button as on three of four, or live find on all; the worker picks the one most lists already have and
  records it); a student's fees (F2): one badge per term state with one label set, and Cancel receipt quieter in the
  payment row (the ghost danger style, not a filled red button; where the F2 wireframe draws it, it stays). *Check*: the captures; e2e
  locators updated per §10's rule.
- [x] 13d.7 The 16 captures again (`docs/ui-audit/screenshots/stage13d/`), e2e green; records. Then, on the PC, a
  fresh isolated critique: 33 / 40 ticks it, else the score and leftovers go to the owner.
  Sixth critique (PC run `pc-20261207T0717Z`, 7 Dec 2026): **26 / 40**, detector 0, target not met
  (`docs/ui-audit/07-progress.md`, round 13d); the captures and e2e done by `cloud-20261205T0835Z`; Q27 to the owner,
  answered C (round 13e below).

### Stage 13 follow-up 5 · Round 13e (Q27 C)

The owner chose Q27 C (7 Dec 2026, in an app session, word for word: "q27 C"): the redesign may change the agreed
screens for the critique's top points (a figure offered on Collect fee, approval in one place, bulk allocation), then
a seventh isolated critique, target 33 / 40. ADR-039 records how far that goes: **the screens' flows may change, the
rules under them may not.** No schema, migration, permission, route, workflow function, validation, status or money
rule changes; every change moves, reuses or relabels an existing action. The in-screen points of Q27's B list come in
too (they cost little and the seventh reviewer would find them again). Both wireframes' decision logs carry the
changed flows (screen 13 and F9, "owner, 7 Dec 2026, Q27 C").

**When**: after the owner's PR 4 (documents, `docs/plans/changes-7dec.md`) merges, because 13e.3 and 13e.7 touch the
application and student pages PR 4 changes. The autopilot is paused until then; its first round after it builds 13e
on `claude/autopilot-13e` from `main` (a cloud run can: no captures need the PC), then the critique on the PC.

- [x] 13e.1 Collect fee (F3) offers the figure: under Amount, one small secondary button per figure that is above 0,
  each filling the amount when clicked: "Pending AED x" (`dueNow`), "Term n AED y" (the oldest term with something
  owed, only when its figure differs from Pending), "Year balance AED z". Typing stays as today; nothing is filled on
  arrival (Q20 A's rule: one click must not take money). *Check*: e2e: click Pending, the amount box holds the
  figure and "This payment" splits it; type over it, the split follows.
- [x] 13e.2 Collect fee's save: the payment method carries the required mark like Amount and Received on (the
  group's `aria-required`); Save payment carries the amount once it is valid ("Save payment · AED 2,500", formatted
  by `formatMoney`), plain "Save payment" otherwise; the refusals stay as they are. After saving, F2's receipt dialog
  (`?receipt=`) is the success state: title "Payment saved", the receipt number large, the amount and method under it,
  Print receipt its primary button. *Check*: e2e: the button's text follows the amount; after saving, the dialog's
  title, receipt number and amount.
- [x] 13e.3 Approval in one place (screens 5 and 6): while a form is open and not confirmed, the Fees tab shows
  "Officer confirms" (the same `OfficerConfirmForm` and `confirmAction`) above Approve, in place of the blocked line
  "Confirm the admission number and date on Details before approving"; confirming reloads the tab with that grade's
  fees and Approve ready. Details shows, before confirming, one line with a link: "Confirmed on Fees, with approval";
  after it, the confirmed record behind the switch as today. Approve, its fee fingerprint and its refusals stay as
  they are. *Check*: e2e: a new form confirmed and approved without leaving the Fees tab; Details then shows the
  confirmed values; the existing approval e2e still passes.
- [x] 13e.4 Allocation, several at once: with one grade chosen in the filter (and that grade having a division), the
  rows get ticks and the bulk bar of the Divisions screen ("Move selected to" a division, Allocate; the Table's
  `select` and `bulk`, `allocateAction`, which already takes many students); each row's own Allocate stays. With no
  grade chosen there are no ticks, and one quiet line says "Choose a grade to allocate several at once". After a bulk
  allocation the toast says how many and links the division's record, where Print ID cards and Print OT cards are
  (the owner's PR 2). *Check*: e2e: two students of one grade ticked and allocated, both leave the list, the
  division's count goes up by two; integration: `allocateAction` refuses a student of another grade (add the test if
  none exists).
- [x] 13e.5 A student's fees (F2): Cancel leaves the payment row; it sits at the foot of that payment's receipt
  dialog (ghost danger style) and opens the same Cancel dialog (`?cancel=`). A cancelled row shows its reason as the
  row's tooltip and links its credit note when one exists. *Check*: e2e: the row has no Cancel; the receipt dialog's
  Cancel opens the cancel dialog; the cancel e2e passes with the new path.
- [x] 13e.6 Settings › Fee structure: "Copy fees from" leaves the filter row; a quiet "Copy fees from another centre" (the action copies another centre's fees for the same year; "another year" in the first draft of this line was a slip)
  button opens a dialog that names the centre and year copied from, what it replaces, and Copy as its primary button (the same
  action). The "?" gets its anchor (the tooltip names what it explains). *Check*: e2e: the copy goes through the
  dialog; the copy integration test unchanged.
- [x] 13e.7 The lists: Students' institution name on one line (the short name, the full one as tooltip); "Photo
  missing" a small muted tag, not a sentence; the payments log's names link to the student's fees (F2) and the table
  fits at 1440 px on production's data with the page's scrollbar (the live check's 11 px, round 13d); "Manual entry"
  with the plus icon, not a typed "+"; the Letter tab, while greyed, says why in its tooltip ("Made on approval");
  Settings pages at the records' width. *Check*: the captures; e2e: a payments-log name opens F2; at 1440 x 900 the
  log's `scrollWidth` ≤ its box's `clientWidth` with a long fixture name and a long staff name.
- [x] 13e.8 The 16 captures again (`docs/ui-audit/screenshots/stage13e/`), e2e green; records. Then, on the PC, a
  seventh fresh isolated critique: 33 / 40 ticks it and ends the redesign's critique rounds, else the score and
  leftovers go to the owner.
  *Seventh critique (PC run `pc-20261207T1814Z`, 7 Dec 2026): **27 / 40**, target not met (`07-progress.md`,
  round 13e); Q28 to the owner. Live check of round 13e passed. **Q28 A** (the owner, 7 Dec 2026 22:35 UAE,
  word for word: "A"): 27 / 40 recorded as the redesign's final score; the critique rounds end, the list goes to the
  client's UAT.*

---

## 10. Tests, and the proof that no logic changed

**Unit.** One test per formatter row of §5 (stage 2). One contract test per component of §6 (stages 3 and 4). The
contrast test and the font-wiring test (stage 1). The lint scripts' own tests (stages 1 and 2). Existing unit tests
change in three files only: `format.test.ts` (added to), `design-tokens.test.ts`, `button.test.ts`.

**Integration.** No file under `tests/integration/` changes in any stage.

**e2e.** The specs find elements by visible text and labels, so they change with the copy, in the same PR, as §9
lists per stage. The rule:

1. Only locators and the copy they match may change (a label, a link's name, a heading, a formatted value as §5
   gives it).
2. No expectation about behaviour is weakened: what is saved, refused, allowed, made, counted or reached stays
   asserted with the same data. A changed expected value is allowed only where §5 changes its format ("GRADE-3" to
   "Grade 3", "2,700" to "AED 2,700").
3. No test is removed, skipped or narrowed. `assertions.mjs` prints, per spec, the number of tests and of `expect(`
   on `main` and on the branch; neither may go down, and the table goes in the PR.
4. A step may be added where the route to a thing changed (confirming in the app's dialog instead of the
   browser's); a step may not be dropped.

**The proof, pasted into every PR.**

```bash
# 1. no logic, data, permission, document, export or schema file touched: must print nothing
git diff --stat origin/main...HEAD -- lib/workflows lib/db lib/authz lib/fees lib/validators lib/documents \
  lib/uploads lib/auth lib/applications supabase tests/integration app/api proxy.ts next.config.ts
# 2. no route added, removed or renamed: must print nothing
git diff --name-status origin/main...HEAD -- app | grep -E "^[ADR].*(page|route|layout)\.tsx?$"
# 3. no dependency: the lockfile is unchanged
git diff --stat origin/main...HEAD -- pnpm-lock.yaml
# 4. the e2e assertions did not shrink
node docs/ui-audit/tools/assertions.mjs origin/main HEAD
```

Named exceptions, each stated in its PR: stage 1 changes `package.json`'s `lint` script; stage 9 changes one string
in `lib/actions/collection.ts`. Under `lib/` nothing else changes except `lib/format.ts` (added to) and its tests.
Codex reviews every PR as usual; its brief for these PRs adds one line: "this PR must not change behaviour".

---

## 11. Acceptance in numbers

Measured with `docs/ui-audit/tools/`: `scan.mjs` on the PC (static), `capture.sh` and `shots.mjs` in a cloud session
on the built app with the e2e suite's data (rendered, 52 staff screens and 4 public, 1440 x 900 and 375 px), as the
audit did. The audit's value is the start; the stage is where the number must be met and must hold afterwards.

| Measure | Audit | Target | By stage | Tool |
|---|---|---|---|---|
| Always-visible helper strings | 112 | 25 or fewer | 6 to 12 (§8's table) | `helper-text.mjs` (task 6.7) |
| Raw grade names · money without a currency · ways to show "nothing" | 37 · 71 · 9 | 0 · 0 · 1 | 2 | `scan.mjs` |
| Seat fractions · number templates shown as the value | 3 · 3 | 0 · 0 | 2 · 10 | `scan.mjs`, capture |
| Native date fields in the PC's format | 12 | 0 | 4 | `scan.mjs`, capture |
| Digits tabular (ten "1"s against ten "8"s) | 320 against 630 px | equal | 1 | `shots.mjs` |
| Staff text at 12 or 13 px | 23.5% (93% at 13 or 14 px) | 90% or more | 1 | `shots.mjs` |
| Staff text sizes in use | 10 | the 6 steps (and 10 px in document previews) | 13 | `shots.mjs` |
| Weight 500 as a share of staff text | 42% | 15% or less | 13 | `shots.mjs` |
| Arbitrary font sizes · hand-typed H1 strings | 25 · 15 | 0 outside paper mirrors · 0 | 13 · 5 | `scan.mjs` |
| Control heights on staff screens | 6 (32 to 47 px) | 2 (32, 36 px) | 4 | `shots.mjs` |
| Corners | 9.6, 12, 16.8 px and pills | 4, 6, 8 px (stage 1); round only avatar, dot, count (stage 3) | 1 · 3 | `shots.mjs` |
| Padding utilities · half-step spacings | 52 · 120 | 12 or fewer · 0 outside `components/ui/` | 13 | `scan.mjs` |
| Box variants · shadows | 16 · 4 | 3 (box, sunken, floating) · 2 | 13 | `scan.mjs` |
| Badge implementations · hand-written pills | 5 · 8 | 1 · 0 | 3 | `scan.mjs` |
| Tables through the table component | 0 of 39 | all (paper mirrors apart) | 6 to 10, proof at 13 | `scan.mjs` |
| Median list row | 61 px | 40 px or less | 6 | `shots.mjs` |
| Rows in the first 1440 x 900 screen | 8 to 10 | 18 or more on each of the four big lists | 6 | `shots.mjs` |
| Row buttons on the captures | 448 | 0 on lists | 6 | `shots.mjs` |
| Submissions page with 53 forms | 3,559 px | 2,300 px or less | 6 | `shots.mjs` |
| Filters with no visible label | every filter | 0 | 6 | capture |
| Middle dots typed in `app/` and `components/` | 122 in 29 files | 0 outside `MetaList` and paper mirrors | 13 | `scan.mjs` |
| "⚙" · typed arrows · other typed glyphs | 5 · 9 · 4 kinds | 0 · 0 · 0 | 8 · 13 · 13 | `scan.mjs` |
| `window.confirm` · `<details>` used as a control | 1 · 3 | 0 · 0 | 3 · 13 | `scan.mjs` |
| Required fields with a mark | 0 of 62 | all | 4 (staff), 12 (parent form) | capture |
| Sidebar: duplicate names · icons · current link's fill | 2 · 0 · 1.34:1 | 0 · one per link · 3:1 or better | 5 | capture, contrast test |
| Placeholder contrast | 3.3:1 | 4.5:1 or better | 1 | contrast test |
| Collect fee: field width · Save's top | 535 px · 678 of 900 | 320 px or less · above 600, in view at 1366 x 768 | 9 | `shots.mjs` |
| A student's fees: Payments scrolls sideways at 1440 px | yes | no | 8 | `shots.mjs` |
| Pages wider than 375 px · axe-core violations | 0 · 0 (first pass) | 0 · 0, at every stage | all | `shots.mjs` |
| Impeccable audit · critique | 14 / 20 · 26 / 40 | 17 or better · 33 or better | 13 | Impeccable |
| Impeccable detector: side-tab · nested cards | 1 · 8 | 0 · 0 | 11 · 8 | Impeccable |

These refine the roadmap's UI-R targets: 16 rows becomes 18; "about 25" helper strings becomes "25 or fewer";
"above 32 / 40" becomes "33 or better"; the rest are added.

---

## 12. Order, size and risks

### Order against go-live (Q12 A)

The redesign ships before go-live. The stages run in order, each merged, deployed and live-checked on production,
which holds only test data. The owner's own go-live steps (`docs/runbooks/go-live.md`, steps 1 to 7: the accounts,
the secrets, backups, the super admin, the masters) do not depend on the look and may carry on alongside. The
client's UAT (step 8) and everything after it (the wipe, the carry-over, the real staff accounts, sign-off) wait for
stage 13, so the client tests and is trained on the final screens; `docs/runbooks/uat.md` is brought up to date by
each stage that renames something. The agent's own UAT pass (`docs/plans/uat-e2e.md`) is repeated once, after stage
13. Go-live moves by the length of the redesign. M15 (emails) is independent and may be built in between.

### Pull requests and their size

Fourteen, in order. Stages 10 and 11 share no file and may be built side by side; every other stage waits for the
one before it. Sizes are rough: files touched and changed lines, tests included.

| Stage | PR | Files | Lines | Note |
|---|---|---|---|---|
| 0 Direction | docs | 3 | 700 | waits for the owner's approval of the direction |
| 1 Foundation | app | 10 | 800 | every screen changes at once, through tokens |
| 2 Format layer | app | 45 | 600 | mechanical; 15 specs' texts |
| 3 Components A | app | 45 | 1,000 | the lock dialog touches 11 specs |
| 4 Components B | app | 45 | 1,400 | the largest component PR; no layout change |
| 5 App shell | app | 28 | 600 | the sidebar regrouped, screens renamed (Q15 A) |
| 6 Lists | app | 14 | 900 | the most visible gain |
| 7 Records A | app | 16 | 1,000 | |
| 8 Records B | app | 14 | 1,300 | may be split in two: student and division; fee account |
| 9 Forms | app | 4 | 400 | the money form |
| 10 Settings | app | 11 | 900 | |
| 11 Dashboard | app | 3 | 250 | |
| 12 Parent form, sign-in | app | 12 | 550 | manual entry comes with the shared form |
| 13 Close-out | app | 15 | 300 | mostly deletions and records |

At the pace of the last milestones (one to two PRs a day with CI, Codex and the cloud capture), about 8 to 12
working days of runs, not counting the wait for the direction's approval or for answers.

### Risks

| Risk | What is done about it |
|---|---|
| A copy change breaks an e2e spec, and the fix quietly weakens the test | §10's rule and `assertions.mjs`; Codex is told the PR must not change behaviour |
| Removing a note removes the reminder of its rule | The rule's test is named, or written, before the sentence goes (§8) |
| Stage 1 changes every screen at once | It changes tokens only, no word and no structure; the capture at 1440 and 375 px of all 56 routes gates it |
| The PC cannot build, so a screen is "checked" from code | No stage is approved without the cloud capture's numbers and screenshots, and the live check follows every merge |
| Dense text is too small on the owner's 125% display | 13 px is 16 device pixels there; the mock-ups (stage 0) are judged on that display first |
| A restyled native control behaves differently in a browser | The elements stay native (decision 1); `DateField` falls back to the plain date input where `showPicker` is missing |
| A formatter meets a grade name it does not know | It shows the name as stored (§5); a unit test covers it |
| A screen label differs from the wireframe and a later review flags it | The list of meant differences in `docs/design-system.md`, kept by each stage |
| Something printed or exported changes by accident | Rule 9; the proof's first command covers `lib/documents`, `lib/applications`, `app/api`; their tests are untouched |
| The redesign and go-live work collide on the same branch or lease | One stage, one branch, one lease holder at a time (`docs/workflow.md` §11); stages are small |
| Go-live waits for the redesign (Q12 A) | The stages are small and ship one by one; the owner's go-live steps 1 to 7 carry on alongside; no scope is added to a stage |

---

## 13. Optional steps, for the owner to pick later

Not in scope (ADR-036 point 7). Each is from `docs/ui-audit/06-out-of-scope.md`, where it is described in full. An
item the owner picks becomes a small PR of its own, after the stage named; "Suggested" is the lead's recommendation.

| Id | What | After stage | Suggested |
|---|---|---|---|
| B1 | Collect fee starts with no payment method selected | 9 | yes: a payment is an insert-only record |
| B2 | Invite staff starts with no role selected (today: Super Admin) | 10 | yes |
| B3 | A refund starts with no method selected | 8 | yes |
| B4 | Change status starts on "Choose a status" | 8 | yes |
| B5 | The two sibling verdict buttons | | no change needed; the redesign already tells them apart |
| C1 | A confirmation before Approve and bulk Approve, saying what will be made | 7 | yes |
| C2 | The unlock question asked once per record per sitting | 3 | the owner's call |
| C3 | A fee being added counts in the totals before it is saved | 8 | later |
| D1 | Pages of 50 on the long lists | 6 | later, when a list passes a few hundred rows |
| D2 | Sorting by column | 6 | later |
| D3 | A filter by flag, with counts above the list | 6 | yes |
| D4 | Every list filters at once, with no Search button | 6 | yes |
| D5 | A page of its own for a student (or a side panel) | 8 | yes: it finishes P7.16 and P9.4 |
| D6 | The whole row opens the record | 6 | yes |
| D7 | A "Waiting" column on the dashboard's queue | 11 | yes |
| E1, E2, E3 | The sidebar's regrouping: Allocation under Academics, Fee structure under Settings, "Allocation" as the one name for every role | 5 | **in scope**, by the owner's Q15 A (§3 decision 14, task 5.1); listed here only because the audit filed it under E |
| E4 | Fee structure as a tab of Masters; a 404 and an error page inside the shell (P9.11) | 5 | the two pages: yes |
| F1 | A labelled lock button ("Unlock") instead of the unlabelled switch | 3 | no: the switch is a product rule the client agreed |
| G1 | Renaming the grades in the data ("Grade 3" on the letter and cards too) | | not before go-live |
| G2 | The number formats | | no change |
| G3 | Whether a missing photo is a flag at all | | the client's question |
| G4 | An "Overdue" state, so that red can mean overdue | | a new rule; later |
| H1 | Update Impeccable on the PC (4.3.1 to 4.12.1) | 0 | the owner's call |
| H3 | Two refusal messages that keep build wording ("Masters → Fees", "centre"), in workflow files this plan does not touch | 13 | yes: one line each |

---

## 14. Not settled here

- **The direction**: the owner approves the three mock-ups (stage 0) before stage 1.
- **The exact hex values** of §4.4 are proposals; stage 1's contrast test fixes them. The roles do not move.
- **Unlocked states and refusals not captured by the audit** (`04-summary.md`, "What was not covered"): each stage
  captures the ones on its screens; stage 13 walks the keyboard.

# UI quality audit · 00 · Frontend inventory

_Audit of `main` at `82eecc4`, 1 Dec 2026. Audit only: no source file was changed. The earlier `docs/ui-audit.md`
(19 Nov 2026) measured the UI before the design system; this folder audits the UI the design system produced._

## 1. Stack

| Area | What is used | Where |
|---|---|---|
| Framework | Next.js 16.4.6, App Router, React 19.3, TypeScript strict, server components and server actions | `app/` |
| Routing | File routes in two groups: `app/(public)` (parent form, no login) and `app/(staff)` (signed-in portal); auth pages and print pages at the top level | `app/` |
| Styling | Tailwind CSS 4.3 (CSS-first: `@theme inline` in one file). Utility classes written inline in JSX. No CSS modules, no styled-components, no per-component CSS | `app/globals.css` |
| Component kit | shadcn/ui is installed but only its `Button` is used (`class-variance-authority`). `radix-ui` is used only for `Slot`. Icons: `lucide-react` (7 icons in the whole app: `Lock`, `LockOpen`, `LogOut`, `Menu`, `X`, `LoaderCircle`, `CircleCheck`) | `components/ui/button.tsx` |
| Font | Poppins 400/500/600/700 from `next/font/google` as `--font-poppins`; it is `--font-sans` and `--font-heading`. Mono is the system stack, used once (the parent's reference number) | `app/layout.tsx:6-10`, `app/globals.css:8-10` |
| Tokens | CSS variables in `:root` (13 semantic colours, 8 sidebar colours, `--radius: 0.75rem`) mapped to Tailwind in `@theme inline`; 4 brand colours; 6 status pairs (text + soft fill); the neutral scale re-tinted purple-grey; a radius scale derived from `--radius` | `app/globals.css:7-112` |
| Global CSS | Base rules, all in `@layer base`: body 15 px / 1.55; `h1–h3` line-height 1.25; a 3 px focus outline; **every** input, select and textarea gets `min-height: 2.5rem`, `font-size: 1rem`, the `--input` edge and `--radius-md`; checkboxes 18 px; `th` 13 px semibold on `muted`; `td` padding `0.625rem 0.75rem`; row hover tint; `td` and `.tnum` get `tabular-nums` | `app/globals.css:114-194` |
| Guards | `pnpm lint` runs `scripts/design-colours.mjs` (tokens only, no raw hex or palette classes) and `scripts/no-edit-wording.mjs` (the word "edit" never appears) | `package.json` |
| Design rules | `docs/design-system.md` (direction A "Roots", 19 Nov 2026). It prescribes several of the patterns this audit reports (dashed "⚙" note boxes, 15 px body, 40 px inputs, "every list in a card") | `docs/design-system.md:72-133` |
| Dark mode | None ("Light only") | `app/globals.css:5` |

## 2. Shared components

The brief asks for Button, Input, Select, Card, Table, Badge/Pill, Tabs, Tooltip, Modal, Sidebar. Four of the ten do
not exist as components.

| Concept | Component | Status | Notes |
|---|---|---|---|
| Button | `components/ui/button.tsx` `Button`, `buttonVariants` | exists | 6 variants (default, outline, secondary, ghost, destructive, link), 4 sizes (40, 32, 44 px, icon). Used 16× as `<Button>`, 30× as `buttonVariants()` on links; 8 raw `<button>` with hand-written classes |
| Input | none | **missing** | A class string `inputClass` (`components/Field.tsx:3`) plus the global base rule. Three more hand-written variants: `control` (`components/AdmissionForm.tsx:9`), `sel` (six page files), and an inline string on the three sign-in forms and `StudentFind` |
| Select | none | **missing** | 40 native `<select>` with `inputClass` or `sel` |
| Date picker | none | **missing** | 12 native `<input type="date">` |
| Checkbox / radio | none | **missing** | 14 native checkboxes, 17 native radios; `choiceClass` and `legendClass` strings (`components/Field.tsx:5-7`) |
| Field (label + control) | `components/Field.tsx` `Field`, `PhoneInput` | exists | Label above control; no slot for hint, error, required or optional. `AdmissionForm` has its own `F` and `G` with hint and error slots (`components/AdmissionForm.tsx:15-53`) |
| Card | `components/Card.tsx` `Card`, `cardTable` | exists | Used 25×. The same look is hand-written 16 more times (`rounded-xl border bg-card …`) and `LockSection` (23×) draws it a third way |
| Record card behind the switch | `components/LockSection.tsx`, `CorrectSection.tsx`, `RecordSections.tsx` (`Val`, `recordGrid`) | exists | The lock switch, the read-only `dl`, Save / Cancel. Uses `window.confirm` |
| Table | none | **missing** | Native `<table>` styled by the global `th`/`td` rule, the `cardTable` string, and per-table overrides (`[&_td]:px-2`, `[&_td]:px-2.5`, `[&_td]:px-1.5`, `py-1.5 pr-3` on cells) |
| Badge / pill | `components/StatusBadge.tsx` `StatusBadge`, `chip()`; `components/FlagTags.tsx`; `RecordSections.tsx` `tag()`; `StudentFind.tsx` `TermChip` | exists, five ways | Plus 8 hand-written pills (`rounded-full bg-muted …`, `rounded-md bg-muted …`) |
| Tabs | `components/NavTabs.tsx` `NavTabs`, `TAB`, `TAB_ROW` | exists | Also two hand-written pill-tab rows (dashboard institution filter, masters fees year picker) and one button-tab row (term statement) |
| Tooltip | none | **missing** | One native `title` attribute in the whole app (`app/(staff)/applications/[id]/page.tsx:94`) |
| Modal | `components/Dialog.tsx` | exists | Native `<dialog>`, opened from the URL. Also `window.confirm` (`LockSection.tsx:82`) and `<details>` pop-overs (`ReasonAction.tsx:21`) |
| Toast | none | **missing** | Results are inline `role="status"` text beside the button (`ActionForm.tsx:36-40`) or a banner |
| Sidebar | `components/StaffNav.tsx` | exists | Text links only, one optional group heading |
| Page header | none | **missing** | The same H1 class string is typed in 15 files |
| Filter bar | `components/PickerForm.tsx` (reload on change) | partial | Two behaviours: `PickerForm` reloads on change; Submissions and Students need a Search button |
| Empty state | none | **missing** | 20 hand-written variants |
| Other | `ActionForm`, `ReasonAction`, `SelectAll`, `PrintButton`, `LinkPending`, `AuthShell`, `StudentFind`, `SiblingCheck`, `CollectForm`, `FeeLinesForm`, `MoneyBack`, `ConfirmFields`, `OfficerConfirmForm`, `AdmissionForm`; document views `LetterView`, `CardView`, `TermStatementSheet` | | |

## 3. Formatting utilities

| What | Function | Where | Gap |
|---|---|---|---|
| Money | `formatAed(n)` → `"9,655"` | `lib/format.ts:4` | No currency, no decimals. Used at 71 lines; bypassed at 4 (`toLocaleString("en-US")`) |
| Money in fils | `formatFils`, `dirhamsInWords` | `lib/format.ts:7,24` | Used by the PDFs only |
| Date | `formatDate(iso)` → `"7 Sep 2027"` | `lib/format.ts:41` | Bypassed in Masters › Academic years (raw ISO, `years/page.tsx:32-33`) and by every native date input |
| Date and time | `formatDateTime(d)` → `"14 Nov 2026, 13:05"` | `lib/format.ts:47` | |
| Application / enrolment status | `STATUS_LABEL`, `STUDENT_STATUS_LABEL` | `lib/applications/labels.ts:17-28` | |
| Role | `ROLE_LABEL` | `lib/authz/index.ts:5` | |
| Payment mode | `MODE` (also exported as `MODE_LABEL`) | `lib/documents/receipt.ts:19` | |
| Flag | `FLAG_LABEL` | `lib/applications/flags.ts:3` | |
| Sibling, transport | `siblingLabel`, `transportLabel` | `lib/applications/labels.ts:4-15` | `transportLabel` builds `"Baniyas · 330"`: an unformatted amount with no unit |
| Admission type | none | | Written inline 9 times as a ternary, three spellings: "New" / "Re-reg", "New admission" / "Re-registration", "new" / "re-registration" |
| Grade | none | | `grade.name` is master data (`GRADE-3`, `KG-1`, `PRE-KG`) and is printed as stored everywhere |
| Academic year | none | | `"AY " + label.replace("-", "–")` typed inline in 6 places; without the replace in 4 |
| Seats / capacity | none | | `"{allocated}/{capacity}"`, `"{capacity} · {allocated} allocated"` inline |
| Empty value | none | | `"—"`, `"–"`, `"none"`, `"None"`, `""`, "Not assigned", "Not uploaded yet", "No claim", "Not given" |
| Number formats (admission, receipt, credit note) | none for display | | The stored template (`RZ-{YYYY}-{NNN}`) is shown as the value |

## 4. Routes

Roles: **SA** Super Admin, **AO** Admission Officer, **AC** Academic Coordinator, **ACC** Accountant. Scope is by
institution for every role except SA. Template: the page type the screen is closest to today.

| Route | File | Roles | Template | Main components |
|---|---|---|---|---|
| `/` | `app/page.tsx` | all | redirect to `/dashboard` | |
| `/login` | `app/login/page.tsx` | public | Auth form | `AuthShell`, `Button`, raw inputs |
| `/forgot-password` | `app/forgot-password/page.tsx`, `form.tsx` | public | Auth form | `AuthShell`, `Button` |
| `/set-password` | `app/set-password/page.tsx`, `form.tsx` | invited staff | Auth form | `AuthShell`, `Button` |
| `/apply` | `app/(public)/apply/page.tsx` | parents | Form | `AdmissionForm` |
| `/apply/done` | `app/(public)/apply/done/page.tsx` | parents | Confirmation | hand-written card |
| `/dashboard` | `app/(staff)/dashboard/page.tsx` | SA, AO, AC (ACC is sent to `/fee-collection`) | Dashboard | local `Kpi`, local card strings, `FlagTags`, `buttonVariants` |
| `/submissions` | `app/(staff)/submissions/page.tsx` | SA, AO | List | `TAB`, `FlagTags`, `StatusBadge`, `SelectAll`, `ActionForm` |
| `/submissions/new` | `app/(staff)/submissions/new/page.tsx` | SA, AO | Form | `AdmissionForm` |
| `/applications/[id]` | `app/(staff)/applications/[id]/page.tsx`, `header.tsx` | SA, AO | Master-detail (record + side panel) | `ReviewHeader`, `NavTabs`, `LockSection`, `RecordSections`, `ConfirmFields`, `OfficerConfirmForm`, `CorrectSection`, `SiblingCheck`, `Card` |
| `/applications/[id]/fees` | `…/fees/page.tsx` | SA, AO | Detail | `LockSection`, `Card`, `cardTable`, `ActionForm` |
| `/applications/[id]/letter` | `…/letter/page.tsx` | SA, AO | Document preview | `LetterView`, `Card`, `PrintButton` |
| `/applications/[id]/activity` | `…/activity/page.tsx` | SA, AO | Log | hand-written cards |
| `/allocate` | `app/(staff)/allocate/page.tsx` | SA (nav label "To allocate"), AC (nav label "Submissions") | List | `Card`, `cardTable`, `ActionForm`, `Dialog`, `PrintButton` |
| `/divisions` | `app/(staff)/divisions/page.tsx` | SA, AC | Master-detail | `PickerForm`, `Card`, `LockSection`, `SelectAll`, `ActionForm`, `chip` |
| `/divisions/[id]/cards` | `app/(staff)/divisions/[id]/cards/page.tsx` | SA, AC | Document preview | `CardView`, `Card`, `PrintButton` |
| `/students` | `app/(staff)/students/page.tsx` | SA, AO, AC | List with the opened record under it | `StatusBadge`, `LockSection`, `RecordSections`, `ActionForm`, `Card` |
| `/masters` | `app/(staff)/masters/(setup)/page.tsx` | SA | Settings (master-detail) | `NavTabs`, `Card`, `LockSection`, `Val`, `ProgramCatalogue` |
| `/masters/programs` | `…/programs/page.tsx`, `program-catalogue.tsx` | SA | Settings | `LockSection`, `cardTable` |
| `/masters/grades` | `…/grades/page.tsx` | SA | Settings | `LockSection` |
| `/masters/years` | `…/years/page.tsx` | SA | Settings | `LockSection`, `chip` |
| `/masters/staff` | `…/staff/page.tsx` | SA | Settings (master-detail + invite form) | `Card`, `LockSection`, `ActionForm` |
| `/masters/staff-members` | `…/staff-members/page.tsx` | SA | Settings | `LockSection` |
| `/masters/fees` | `app/(staff)/masters/fees/page.tsx` | SA | Settings | `TAB`, `LockSection`, `Card`, `ActionForm` |
| `/fee-collection` | `app/(staff)/fee-collection/page.tsx` | SA, AO, ACC | List | `PickerForm`, `TAB`, `StudentFind`, `TermChip` |
| `/fee-collection/[enrolmentId]` | `…/[enrolmentId]/page.tsx` | SA, AO, ACC | Detail (account page) | `Card`, `FeeLinesForm`, `DiscountForm`, `MoneyBack`, `Dialog`, `StatusBadge`, `TermChip` |
| `/fee-collection/[enrolmentId]/collect` | `…/collect/page.tsx` | SA, ACC, AO until the student has a division | Form | `Card`, `CollectForm`, `ActionForm` |
| `/fee-collection/[enrolmentId]/statement` | `…/statement/page.tsx` | SA, AO, ACC | Document preview | `TermStatementSheet`, `PrintButton` |
| `/fee-collection/payments` | `app/(staff)/fee-collection/payments/page.tsx` | SA, ACC | List (report) | `PickerForm`, hand-written total tiles |
| `/print/divisions/[id]` | `app/print/divisions/[id]/page.tsx` | SA, AC | Print page, no shell | |
| `/print/statement/[enrolmentId]` | `app/print/statement/[enrolmentId]/page.tsx` | SA, AO, ACC | Print page, no shell | `TermStatementSheet` |

Dialog states opened from the URL: `/allocate?allocated=…` (Allocated), `/fee-collection/[id]?receipt=…` (Receipt),
`?refund=N` (Refund), `?cancel=…` (Cancel receipt). Unlocked states: every `LockSection` (23 call sites).

API routes serve files only (`app/api/documents/[id]`, four CSV exports, the card sheets); they have no UI.

## 5. Sidebar by role

Built in `app/(staff)/layout.tsx:10-24`.

| Role | Links, in order |
|---|---|
| Super Admin | Dashboard · Submissions · To allocate · Divisions · Students · Masters · Fees · **Fee collection:** Students · Payments log |
| Admission Officer | Dashboard · Submissions · Students · **Fee collection:** Students |
| Academic Coordinator | Dashboard · Submissions (this is `/allocate`) · Divisions · Students |
| Accountant | **Fee collection:** Students · Payments log |

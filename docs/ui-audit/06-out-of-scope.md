# UI quality audit · 06 · Out of scope: suggestions for the owner to decide

The redesign is UI and visual only. Everything here would change a rule, a default, a behaviour, the structure, the
data, or something the client or the owner already agreed. None of it is in `02-findings.md` as a redesign item, and
the redesign does not assume any of it. Each row says what was seen, what the suggestion is and what a "yes" would
touch.

## A. Decisions the redesign needs before it starts

These are not rule changes, but the audit cannot settle them. They decide how far the redesign may go.

| # | Question | Why it must be asked | If yes |
|---|---|---|---|
| A1 | **May text that the wireframes draw be removed, shortened or moved behind a `?`, a tooltip, an error or a toast?** | 70 of the 112 always-visible helper strings come word for word from the client-agreed wireframes (`01-helper-text.md`, column "In wireframe"). `CLAUDE.md` says "Build what is drawn" and ADR-018 says the wireframe decides what is on a screen. The designer's annotations (the "⚙" notes, the rules tables, the "how it works" boxes) were treated as content. | ADR-018 gets one line: annotations in a wireframe are notes to the builder, not screen content. The rules themselves stay. |
| A2 | **May the design system's own rules change?** | `docs/design-system.md` prescribes several patterns this audit reports: the dashed "⚙" note box (line 83), the counter with a coloured left edge (95), 15 px body and 16 px / 40 px inputs (13, 107), "every list in a card" (147), a square-cornered chip that renders as a pill (70). | The redesign rewrites `docs/design-system.md` (direction A "Roots" stays as the brand; the scale, surfaces and components change). |
| A3 | **Typeface for the staff portal.** | The owner chose Poppins on 19 Nov 2026 because Raiz's print material uses it. It has no tabular figures, so columns of amounts cannot align, and it is wide in dense tables (P4.1, P3.7). | Poppins stays on sign-in, the parent form and all printed documents. The staff portal's data uses a UI face with tabular figures (Inter or the system font). No licence cost for either. |
| A4 | **Decimals on money.** | The brief asks for `AED 2,700.00`. The product rule is "whole dirhams everywhere; never fils" (the only fils are the VAT split on receipts). `.00` on every figure is always zero. | Recommended: currency without decimals on screen, "AED 2,700", and decimals only where fils exist (the VAT lines of a receipt). Display only either way; no stored value changes. |
| A5 | **One staff density, or two?** | Inputs are 16 px and 40 px tall because the parent form must work on a phone; the staff portal inherited that (P4.3, P5.3). | The parent form keeps phone sizes; the staff portal gets desktop density (13–14 px, 32–36 px controls). The staff pages must still not break at 375 px (they are checked there today), but they stop being sized for it. |

## B. Defaults on sensitive fields (behaviour)

The audit saw these; changing a default changes behaviour, so they are suggestions only.

| # | Where | Today | Suggestion | Touches |
|---|---|---|---|---|
| B1 | `components/CollectForm.tsx:33` | The payment mode starts on **POS** on every payment. A cash payment saved without looking is recorded as POS, on an insert-only money record. | No mode selected; Save disabled until one is chosen. | The form's state and its client-side validation; the server already requires a mode. The fee wireframe (F3) would need the same note. |
| B2 | `app/(staff)/masters/(setup)/staff/page.tsx:137-143` | The role select in **Invite staff** has no empty option, so it starts on the first role in the list: **Super Admin**. | A "Choose a role" placeholder, or start on the least-privileged role. | The select's options; the server already validates the role. |
| B3 | `components/MoneyBack.tsx:73, 75` | A refund starts on **Account transfer** with the **full overpaid amount** filled in. | Mode unselected. The pre-filled amount is reasonable; keep. | As B1. |
| B4 | `app/(staff)/students/page.tsx:277-286` | **Change status** starts on the first allowed status (for an Enrolled student, "Completed") with today's date. | "Choose a status" first. | The select's options. |
| B5 | `components/SiblingCheck.tsx:117-122` | "Verified: apply 10%" and "Not eligible" act on one click, with or without a sibling picked. | Keep (the owner decided on 23 Nov 2026 that a sibling can be verified by hand); the redesign only makes the two buttons visibly different. | Nothing. |

## C. Confirmations and feedback (behaviour)

| # | Where | Today | Suggestion | Touches |
|---|---|---|---|---|
| C1 | `applications/[id]/fees/page.tsx:67`; `allocate/page.tsx:69`; `divisions/page.tsx:228`; `submissions/page.tsx:223` | **Approve, Allocate and bulk Approve act at once**, while unlocking a card asks first. Approve creates a student, an enrolment, a frozen fee plan and a letter. | A confirmation for Approve and bulk Approve that says what will happen (the place for today's "⚙ On Approve" text). | A new step in three flows; the wireframes draw none. |
| C2 | `components/LockSection.tsx:82` | The unlock question is the browser's `confirm()`. Replacing it with the app's own dialog is in scope (P8.7). Whether the question is needed **every time** is not. | Ask once per record per sitting. | ADR-021 (every unlock is recorded) stays; only the question's frequency changes. |
| C3 | `components/FeeLinesForm.tsx:300-303` | "The totals above do not show it until it is saved": a fee being added is not in the live totals. | Include the pending line in the preview totals. | The form's client-side calculation; the saved figures are the server's either way. |

## D. Lists: sorting, pages, filters (new behaviour)

The wireframes draw none of these; the lists work without them at today's sizes.

| # | Where | Today | Suggestion |
|---|---|---|---|
| D1 | `lib/db/applications.ts:122`; `submissions/page.tsx:210`; `students/page.tsx:223` | Up to 1,000 rows on one page, newest first, no page controls. | Pages of 50 with a count, or a virtual list. |
| D2 | every list | No column sorting. | Sort on the columns people scan: name, admission number, pending amount, date. |
| D3 | `FlagTags.tsx`; `submissions/page.tsx` | No way to filter by flag. | Filter chips with counts above the list: "Missing photo (7)", "Sibling to verify (3)". This is what makes it safe to shrink the per-row flag chips to an icon. |
| D4 | `submissions/page.tsx:102-134`; `students/page.tsx:126-161` | Two lists need a "Search" button; three reload on change. | Unify on apply-at-once. (Presentation of the filter bar is in scope; the changed trigger is behaviour.) |
| D5 | `students/page.tsx:231-238` | The opened student renders under the list on the same URL (`?open=`). | A student detail route, or a side panel. A new route is structure (section E). |
| D6 | every list | Rows are opened by a button. Making the whole row a link is presentation, but keyboard and screen-reader behaviour changes with it. | Whole-row link with the name as the accessible link. |
| D7 | `dashboard/page.tsx:142-156` | The "oldest first" queue has no date or age column. | A "Submitted" or "Waiting" column. It shows data the app already has, but the wireframe does not draw it. |

## E. Navigation and structure

The brief proposes: **Admissions** (Submissions, To allocate) / **Academics** (Divisions, Students) / **Finance**
(Fee accounts, Payments, Fee structure) / **Settings** (Masters). Evaluated against what each role may open today
(`app/(staff)/layout.tsx:10-24`); no permission changes:

| Role | Dashboard | Admissions | Academics | Finance | Settings |
|---|---|---|---|---|---|
| Super Admin | yes | Submissions · To allocate | Divisions · Students | Fee accounts · Payments · Fee structure | Masters |
| Admission Officer | yes | Submissions | Students | Fee accounts | none |
| Academic Coordinator | yes | To allocate | Divisions · Students | none | none |
| Accountant | none (starts in Finance) | none | none | Fee accounts · Payments | none |

It works for every role: no group is ever a heading with nothing under it that the role cannot use, and the two
"Students" links become "Students" and "Fee accounts". Three notes:

| # | Note | Suggestion |
|---|---|---|
| E1 | "To allocate" is the coordinator's only admissions task and their whole day is academics. | Put it under Academics as "Allocation", beside Divisions. Then the coordinator has one group, not two. |
| E2 | "Fee structure" (`/masters/fees`) is set up once a year by the super admin; it is configuration, not daily finance. | Put it under Settings, as a tab of Masters. That also ends today's split of settings across two sidebar links (P10.6). |
| E3 | The coordinator's link to `/allocate` is labelled "Submissions" because the owner asked for that on 23 Nov 2026. | One name for the screen for every role ("Allocation"). Needs the owner's word since it reverses that decision. |
| E4 | Moving `/masters/fees` under the Masters tabs, a student detail page (D5), and a 404 page inside the shell (P9.11) change routes or add them. | Listed here, not assumed. The 404 page adds a file but no behaviour; it could be taken with the redesign if the owner agrees. |

Sidebar labels, group headings, icons and the current-link style are presentation and are in `02-findings.md` (P10).
The grouping itself is structure and waits for the owner.

## F. The lock switch

| # | Where | The brief | The product rule | Suggestion |
|---|---|---|---|---|
| F1 | `components/LockSection.tsx:134-149` | "Lock icons on Masters cards: unclear meaning. Should be an explicit 'Edit' action." | `CLAUDE.md`, a rule that "never bends": every saved section is a read-only record behind a small unlabelled switch; the word "edit" never appears in UI text, labels, routes or component names (`pnpm lint` enforces it). The client agreed the switch (wireframe screen 13). | The redesign keeps the switch and makes it clearer within the rule: a tooltip, a consistent position, a visible unlocked state (P9.6). A labelled button is possible without the banned word ("Unlock", "Change"), but "unlabelled" is part of the rule, so that needs the owner. |

## G. Data, not UI

| # | Where | Seen | Note |
|---|---|---|---|
| G1 | `grade.name` (master data, set by migration `m9b_masters`) | Grades are stored as `GRADE-3`, `KG-1`, `PRE-KG`. | The redesign formats them on screen ("Grade 3"). Renaming the data instead (Masters › Grades, behind the switch) would also change what the admission letter and the cards print, and create new document versions. Not recommended before go-live. |
| G2 | `institution.admission_no_format`, `receipt_no_format`, `credit_note_format` | The number formats are templates typed by the super admin. | The formats and the numbering rules stay exactly as they are. The redesign only shows the next real number first. |
| G3 | `lib/applications/flags.ts` | "Photo missing" is a flag on every form without a photo, and the photo is optional. | Whether a missing photo should be a flag at all, or the photo required, is a rule. The redesign only makes the flag quieter. |
| G4 | `lib/fees/terms.ts:78-87` | A term that is due and not paid is "Unpaid" from the first day. | An "Overdue" state (unpaid after a date) would let red mean overdue only. That is a new rule; the redesign only stops drawing "Unpaid" in red. |

## H. Tooling

| # | Seen | Note |
|---|---|---|
| H1 | Impeccable reports a newer skill (installed 4.3.1, latest 4.12.1). | "A newer Impeccable (v4.12.1) is available. Update now? It runs `npx impeccable update`." Not run in this session; the owner's call. |
| H2 | Impeccable has no `PRODUCT.md` or `DESIGN.md` for this project. | Its `init` and `document` commands would write them. Useful before the redesign so every later Impeccable run knows this is a dense, calm admin tool; not needed for the audit. |

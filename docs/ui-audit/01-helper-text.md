# UI quality audit · 01 · Helper text (P1)

Every explanatory string the UI renders: page subtitles, field hints, notes under tables, callout boxes, rule
footers, "how this works" cards, format documentation. Found by reading every file under `app/` and `components/`
(79 files, 8,438 lines) on `main` at `82eecc4`. Line numbers are in that commit.

- **Part A** lists the 112 strings that are on screen all the time (or all the time once a section is unlocked).
- **Part B** lists the 46 strings that already appear only when relevant (empty states, warnings, results).
  They are here so the list is complete; most only need one shared style.

Sizes in the styling column are what the classes resolve to: `text-xs` is 13 px in this theme
(`app/globals.css:13`), `text-sm` 14 px, body 15 px, inputs 16 px. "Muted grey" is `--muted-foreground` `#5f586b`.

## What the table shows

1. **87 of the 112 always-visible strings can leave the screen** (deleted, or moved behind a `?`, a
   condition, an error, a placeholder, a toast or a help panel). 25 stay, most of them at a smaller size.
2. **70 of the 112 were copied from the wireframes.** The wireframes carry designer annotations (the "⚙ On
   Allocate …" notes, the rules tables, the "how it works" boxes). They were built as product copy, word for word.
   Column "In wireframe" marks them. This is the main root cause; see `03-root-causes.md`.
3. **The same sentence is often shown twice**: the receipt-number paragraph (`masters/(setup)/page.tsx:223` and
   `:286`), "Needed for every mode except Cash" (`CollectForm.tsx:100`, `MoneyBack.tsx:147`), "⚙ On Allocate"
   (`allocate/page.tsx:103`, `divisions/page.tsx:244`), "(JPEG, PNG or WebP, up to 2 MB)" (5 places), the VAT
   sentence (`:202` and `:231`), "Fees are calculated by the admission office …" (form and confirmation page).
4. **Nothing is helper-sized.** Helper text is 13–15 px against 14 px table text and 15 px body, in a grey that passes
   contrast at 5.9:1, so it reads as content. Five of the notes sit in a dashed purple box, which is louder than the
   data beside it.
5. **Rules are described instead of enforced in the layout**: "Needed for every mode except Cash", "optional; needed
   for Other", "Required for withdrawn", "a super admin works in all", "enabled only for rows with …". In each case
   the code already enforces the rule (`required={mode !== "cash"}`, a disabled checkbox); only the presentation is
   a sentence.

## Totals

### Part A by verdict

| Verdict | Strings |
|---|---|
| DELETE | 12 |
| TOOLTIP | 21 |
| CONDITIONAL | 13 |
| INLINE ERROR | 8 |
| PREVIEW/PLACEHOLDER | 20 |
| TOAST | 4 |
| EMPTY STATE | 1 |
| HELP DRAWER | 8 |
| KEEP | 25 |
| **Total** | **112** |

### Part A by route

| Route | Strings | Leave the screen | Keep |
|---|---|---|---|
| `/masters` | 16 | 14 | 2 |
| `/applications/[id]/fees` | 12 | 8 | 4 |
| `/apply · /submissions/new` | 11 | 9 | 2 |
| `/masters/fees` | 11 | 8 | 3 |
| `/fee-collection/[id]` | 10 | 6 | 4 |
| `/students` | 8 | 8 | 0 |
| `/applications/[id]` | 8 | 8 | 0 |
| `/dashboard` | 6 | 5 | 1 |
| `/fee-collection/[id]/collect` | 5 | 4 | 1 |
| `/divisions/[id]/cards` | 4 | 3 | 1 |
| `/applications/[id]/letter` | 3 | 3 | 0 |
| `/submissions` | 2 | 2 | 0 |
| `/set-password` | 2 | 0 | 2 |
| `/submissions/new` | 1 | 1 | 0 |
| `/apply` | 1 | 0 | 1 |
| `/apply/done` | 1 | 0 | 1 |
| `/allocate` | 1 | 1 | 0 |
| `/divisions` | 1 | 1 | 0 |
| `/fee-collection` | 1 | 1 | 0 |
| `/fee-collection/payments` | 1 | 0 | 1 |
| `/masters/grades` | 1 | 1 | 0 |
| `/masters/years` | 1 | 1 | 0 |
| `/masters/staff-members` | 1 | 1 | 0 |
| `/masters/programs` | 1 | 1 | 0 |
| `/masters/staff` | 1 | 1 | 0 |
| `/login · /forgot-password · /set-password` | 1 | 0 | 1 |
| `every lock switch` | 1 | 0 | 1 |

### Part B by verdict

| Verdict | Strings |
|---|---|
| EMPTY STATE | 24 |
| KEEP | 16 |
| INLINE ERROR | 3 |
| TOAST | 2 |
| CONDITIONAL | 1 |
| **Total** | **46** |

## Flags asked for in the brief

- **Helper text at body size or larger** (15 px and up): `dashboard/page.tsx:89`, `submissions/new/page.tsx:16`,
  `divisions/[id]/cards/page.tsx:43`, `apply/page.tsx:15`, `apply/done/page.tsx:25`, the read-only number
  templates on Masters (`masters/(setup)/page.tsx:112, 205, 213`), and the three explanation cards with 16 px
  titles (`students/page.tsx:303, 313`, `applications/[id]/fees/page.tsx:405`, `masters/fees/page.tsx:318, 428`).
- **Semicolon and fragment hints**: "optional; needed for Other" (`CollectForm.tsx:113`), "Set by hand; the sheet's
  figure now" (`CorrectSection.tsx:78`), "None uploaded; the institution's name and address are printed"
  (`letter/page.tsx:77`), "Status → Approved; the student joins the step 3 queue" (`fees/page.tsx:377`),
  "The receipt keeps its number and prints CANCELLED; a credit note reverses its VAT." (`fee-collection/[enrolmentId]/page.tsx:499`),
  "(for life: it stays as approved)" (`ConfirmFields.tsx:63`), "Amount (blank: the fee type's own)" (`fees/page.tsx:278`).
- **Developer-style notes**: the five "⚙" boxes (`allocate/page.tsx:104`, `divisions/page.tsx:245`,
  `applications/[id]/fees/page.tsx:369`, `applications/[id]/letter/page.tsx:116`, `divisions/[id]/cards/page.tsx:112`);
  "status → Enrolled" (`allocate/page.tsx:104`, `divisions/page.tsx:245`), "Status → Approved"
  (`fees/page.tsx:377`); "step 3 queue" (`dashboard/page.tsx:127`, `fees/page.tsx:377`); token syntax shown to
  users: `{YYYY}`, `{YY}`, `{NNN}`, `{T}`, `{N…}` (`masters/(setup)/page.tsx:32-35, 145, 234`) and
  `784-YYYY-NNNNNNN-N` (`AdmissionForm.tsx:272`); state-machine tables (`students/page.tsx:303-319`).

## Part A · always on screen

| # | File:line | Route | Text | Current styling | In wireframe | Verdict | Proposed treatment |
|---|---|---|---|---|---|---|---|
| 1 | `app/(staff)/dashboard/page.tsx:89-91` | `/dashboard` | Raiz Global · Raiz Learning Centre (the user's institutions, under the H1) | 15 px (body), 400, muted grey |  | **CONDITIONAL** | Show only for a one-institution user. With two or more, the filter pills on the next row already name them. 13 px. |
| 2 | `app/(staff)/dashboard/page.tsx:120` | `/dashboard` | none waiting / oldest {n} days | 13 px, 400, muted grey | admission | **KEEP** | "Oldest 12 days" is data. Drop "none waiting" when the count is 0. 12–13 px muted. |
| 3 | `app/(staff)/dashboard/page.tsx:123` | `/dashboard` | waiting on parent | 13 px, 400, muted grey | admission | **DELETE** | Restates the label "Needs info". |
| 4 | `app/(staff)/dashboard/page.tsx:127` | `/dashboard` | step 3 queue | 13 px, 400, muted grey | admission | **DELETE** | Internal step numbering; staff do not know "step 3". |
| 5 | `app/(staff)/dashboard/page.tsx:134` | `/dashboard` | cards generated | 13 px, 400, muted grey | admission | **DELETE** | Restates what Enrolled means. |
| 6 | `app/(staff)/dashboard/page.tsx:142` | `/dashboard` | Awaiting approval · oldest first (sort order written into the card title) | 16 px, 600 | admission + fee | **DELETE** | Title "Awaiting approval"; show the order as a sort arrow on the column. |
| 7 | `app/(staff)/submissions/page.tsx:129` | `/submissions` | Name, admission no., mobile | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | Already a placeholder. Add a search icon; "Search name, admission no. or mobile". |
| 8 | `app/(staff)/submissions/page.tsx:222-227` | `/submissions` | With selected: … enabled only for rows with a confirmed admission number and no open flags, such as an unverified sibling or expired ID | 13 px, 400, muted grey | admission | **CONDITIONAL** | A row that cannot be bulk-approved keeps its disabled checkbox; the reason is that checkbox's tooltip. The bar appears only when a row is ticked. |
| 9 | `app/(staff)/submissions/new/page.tsx:16-18` | `/submissions/new` | The office fills the same form for a family. It is recorded as a manual entry. | 15 px (body), 400, muted grey | no | **DELETE** | The title "Manual entry" says it. |
| 10 | `components/AdmissionForm.tsx:223` | `/apply · /submissions/new` | Re-registration (already studying at Raiz) | 16 px radio label | admission | **KEEP** | Parents need the definition. Move the bracket to a 13 px muted line under the option. |
| 11 | `components/AdmissionForm.tsx:228` | `/apply · /submissions/new` | (if known) | 14 px, 400, muted, beside the label | admission | **CONDITIONAL** | A standard "Optional" tag in the label row. |
| 12 | `components/AdmissionForm.tsx:239` | `/apply · /submissions/new` | Elder sibling: name · grade · institution (the format, written into the label) | 14 px, 500, ink (inside the field label) | admission | **PREVIEW/PLACEHOLDER** | Label "Elder sibling"; placeholder "Name, grade, institution". |
| 13 | `components/AdmissionForm.tsx:243-245` | `/apply · /submissions/new` | Fees are calculated by the admission office and confirmed on approval. | 14 px, 400, muted grey | admission | **KEEP** | Keep once for parents (it is repeated on /apply/done:26). Hide on the staff's manual entry. |
| 14 | `components/AdmissionForm.tsx:269, 337, 340` | `/apply · /submissions/new` | Indian, Kerala · UAE / Other · CBSE / Other | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | Already examples in placeholders. Keep. |
| 15 | `components/AdmissionForm.tsx:272` | `/apply · /submissions/new` | 784-YYYY-NNNNNNN-N | placeholder, 16 px, grey | admission | **PREVIEW/PLACEHOLDER** | Token syntax as a placeholder. Use an input mask and a real example (784-2019-1234567-1). |
| 16 | `components/AdmissionForm.tsx:331, 334, 347` | `/apply · /submissions/new` | NIL if none | placeholder, 16 px, grey | admission | **CONDITIONAL** | An instruction that vanishes on the first key. Leave the box empty and mark the field "Optional". |
| 17 | `components/AdmissionForm.tsx:298` | `/apply · /submissions/new` | (JPEG, PNG or WebP, up to 2 MB) | 14 px, 400, muted, beside the label | no | **INLINE ERROR** | The file picker already filters by type. Say the limit only when a file breaks it. |
| 18 | `components/AdmissionForm.tsx:342` | `/apply · /submissions/new` | Medical information (if any) | 14 px, 500, ink (inside the field label) | admission | **CONDITIONAL** | "Optional" tag. |
| 19 | `components/AdmissionForm.tsx:377` | `/apply · /submissions/new` | (defaults to the villa above) | 14 px, 400, muted, beside the label | no | **PREVIEW/PLACEHOLDER** | Placeholder "Same as the villa address". |
| 20 | `components/AdmissionForm.tsx:381-384` | `/apply · /submissions/new` | Transport is optional. If chosen, its fee is added to the fee particulars and the admission officer finalises it. One price per area: no separate pickup-only or drop-only rate. | 14 px, 400, muted grey | admission | **CONDITIONAL** | One line, shown only when "Transportation required?" is Yes: "One price per area, added to the fees." |
| 21 | `app/(public)/apply/page.tsx:15` | `/apply` | Raiz Global · Raiz Learning Centre (under the H1) | 15 px (body), 400, muted grey |  | **KEEP** | Names the two schools for the parent. 14 px. |
| 22 | `app/(public)/apply/done/page.tsx:22-28` | `/apply/done` | Please keep it. … The admission office will review it and contact you. Fees are calculated by the admission office and confirmed on approval. | 15 px (body), 400, muted grey | no | **KEEP** | This page exists to say this. |
| 23 | `app/(staff)/allocate/page.tsx:103-105` | `/allocate` | ⚙ On Allocate: status → Enrolled · ID card and OT card generated · the student leaves this list. | dashed purple box, 13 px, purple | admission | **TOAST** | The "Allocated" dialog (line 122) already says it after the action. Delete the box. |
| 24 | `app/(staff)/divisions/page.tsx:244-246` | `/divisions` | ⚙ On Allocate: status → Enrolled · ID card and OT card generated for each student. | dashed purple box, 13 px, purple | admission | **TOAST** | Success message after Allocate: "3 students enrolled. Cards are ready to print." |
| 25 | `app/(staff)/divisions/[id]/cards/page.tsx:43-53` | `/divisions/[id]/cards` | {institution} · AY {year} · {grade} · Division {name} (under the H1) | 15 px (body), 400, muted grey |  | **KEEP** | It is the page's location and the only way back. Make it a 13 px breadcrumb. |
| 26 | `app/(staff)/divisions/[id]/cards/page.tsx:60, 69` | `/divisions/[id]/cards` | student / parent (right of the two card titles) | 14 px, 400, muted grey |  | **DELETE** | Fold into the titles: "ID card (student)", "OT card (parent)". |
| 27 | `app/(staff)/divisions/[id]/cards/page.tsx:94-95` | `/divisions/[id]/cards` | Print layout — A4 · 8 per sheet | 13 px muted label + 14 px 500 | admission | **TOOLTIP** | On the two Print buttons. |
| 28 | `app/(staff)/divisions/[id]/cards/page.tsx:111-115` | `/divisions/[id]/cards` | ⚙ Kept current automatically. A card generated without a photo shows a placeholder and regenerates when the photo is uploaded. Changing a printed detail (name, division, parent, area) regenerates the card too. | dashed purple box, 13 px, purple | admission | **TOOLTIP** | `?` beside the "Photo pending" count. |
| 29 | `app/(staff)/students/page.tsx:156` | `/students` | Name or admission no. | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | Already a placeholder. Keep. |
| 30 | `app/(staff)/students/page.tsx:197` | `/students` | {fee hint under the amount, e.g. "sibling 10% · differs from standard"} | 13 px muted, second line of the cell | admission | **TOOLTIP** | A small marker beside the amount, the text on hover. Also removes the second line that makes rows tall. |
| 31 | `app/(staff)/students/page.tsx:289` | `/students` | Required for withdrawn | placeholder, 16 px, grey | no | **CONDITIONAL** | A "Required" marker on Reason that appears when New status is Withdrawn. |
| 32 | `app/(staff)/students/page.tsx:296-299` | `/students` | Status changes are a normal action (the client's “update student status”), so they aren't behind the switch. | 13 px, 400, muted grey | admission | **DELETE** | A design rationale written to the client, not to the person using the screen. |
| 33 | `app/(staff)/students/page.tsx:303-312` | `/students` | Card "Enrolment status · per year": Submitted → Approved · Needs info · Rejected; Needs info → Approved · Rejected; Approved → Enrolled (by allocation) · Withdrawn; Enrolled → Completed · Withdrawn | white card, 16 px title, 14 px rows | admission | **HELP DRAWER** | A state diagram. The "New status" select already offers only the allowed moves. |
| 34 | `app/(staff)/students/page.tsx:313-319` | `/students` | Card "Student status · lifelong": Active → Withdrawn · Alumni; Withdrawn → Active (rejoins) | white card, 16 px title, 14 px rows | admission | **HELP DRAWER** | Same: reference material, not part of the task. |
| 35 | `app/(staff)/students/page.tsx:320-323` | `/students` | Active is what the sibling check looks for: a sibling who joined Raiz earlier must be an active student for the 10% to apply (age is not checked). | 13 px, 400, muted grey | admission | **HELP DRAWER** | Or a tooltip on the Student status badge. |
| 36 | `app/(staff)/students/page.tsx:348` | `/students` | Photo (JPEG, PNG or WebP, up to 2 MB) | 14 px, 500, ink (inside the field label) | no | **INLINE ERROR** | Label "Photo"; the limit only when broken. |
| 37 | `app/(staff)/applications/[id]/page.tsx:131` | `/applications/[id]` | Photo (JPEG, PNG or WebP, up to 2 MB) | 14 px, 500, ink (inside the field label) | no | **INLINE ERROR** | Same. |
| 38 | `app/(staff)/applications/[id]/page.tsx:202-204` | `/applications/[id]` | These warn rather than block, except a duplicate admission number. | 13 px, 400, muted grey | admission | **TOOLTIP** | `?` beside the "Checks" title. |
| 39 | `components/ConfirmFields.tsx:54-56` | `/applications/[id]` | From the form. Re-registration waives the registration fee and uses the re-registration tuition rate. | 13 px, 400, muted grey | admission | **TOOLTIP** | `?` beside "Admission type". |
| 40 | `components/ConfirmFields.tsx:63` | `/applications/[id]` | (for life: it stays as approved) | 13 px, 400, muted grey | admission | **TOOLTIP** | A lock glyph on the read-only number, the sentence on hover. |
| 41 | `components/ConfirmFields.tsx:80-85` | `/applications/[id]` | Re-registration keeps the existing number. For a new admission, next free: {RZ-2027-012}. | 13 px, 400, muted grey | admission | **PREVIEW/PLACEHOLDER** | "Next free: RZ-2027-012" as a one-click suggestion under the field for a new admission; the re-registration sentence only for a re-registration. |
| 42 | `components/SiblingCheck.tsx:74` | `/applications/[id]` | 🔍 Search all institutions (an emoji inside the placeholder) | placeholder, 16 px, grey | admission | **PREVIEW/PLACEHOLDER** | A drawn search icon; placeholder "Search all institutions". |
| 43 | `components/SiblingCheck.tsx:130-133` | `/applications/[id]` | Applies when the sibling joined Raiz earlier and is active; age is not checked. Not in the search? Choose Verified without picking anyone: it is recorded as checked by hand. | 13 px, 400, muted grey | no | **TOOLTIP** | Rule: `?` on the card title. "Not in the search?" belongs under the empty result ("No student matches."). |
| 44 | `app/(staff)/applications/[id]/fees/page.tsx:127-130` | `/applications/[id]/fees` | Tuition only. Percents add up; a flat amount then comes off tuition, split 30/40/30. Every discount given prints on the letter under its name; one left at 0% and AED 0 prints nothing. | 13 px, 400, muted grey | admission | **TOOLTIP** | `?` beside "Discounts". |
| 45 | `app/(staff)/applications/[id]/fees/page.tsx:137` | `/applications/[id]/fees` | Sibling (follows the verdict on Details) | 13 px muted label | no | **TOOLTIP** | Read-only value with a link "Change on Details". |
| 46 | `app/(staff)/applications/[id]/fees/page.tsx:184` | `/applications/[id]/fees` | annual, before discounts | 13 px muted, second line of the cell | admission | **TOOLTIP** | On the Amount column header. |
| 47 | `app/(staff)/applications/[id]/fees/page.tsx:185` | `/applications/[id]/fees` | added | 13 px muted, second line of the cell |  | **KEEP** | As a small neutral tag "Added" on the same line. |
| 48 | `app/(staff)/applications/[id]/fees/page.tsx:191` | `/applications/[id]/fees` | standard {amount} | 13 px muted, second line of the cell | admission + fee | **KEEP** | Data (what it was). One line: the old figure struck through. |
| 49 | `app/(staff)/applications/[id]/fees/page.tsx:278` | `/applications/[id]/fees` | Amount (blank: the fee type's own) | 14 px, 500, ink (inside the field label) | no | **PREVIEW/PLACEHOLDER** | Label "Amount"; the placeholder shows the fee type's own amount. |
| 50 | `app/(staff)/applications/[id]/fees/page.tsx:292-295` | `/applications/[id]/fees` | ({grade} new admission rate) | 13 px, 400, muted grey |  | **KEEP** | Names the rate used. Fine at 13 px. |
| 51 | `app/(staff)/applications/[id]/fees/page.tsx:321-323` | `/applications/[id]/fees` | Split 30% / 40% / 30%, whole dirhams. Term 3 takes any remainder so the terms add up. | 13 px, 400, muted grey | admission | **TOOLTIP** | `?` on the terms row. |
| 52 | `app/(staff)/applications/[id]/fees/page.tsx:347-348` | `/applications/[id]/fees` | one-time fees / {n} months (under each "When") | 13 px muted, second line of the cell |  | **KEEP** | On one line: "Term 1 (3 months)". |
| 53 | `app/(staff)/applications/[id]/fees/page.tsx:358-360` | `/applications/[id]/fees` | Monthly fees = {Books 60 + Transport 330}, per month. | 13 px, 400, muted grey | admission | **TOOLTIP** | On the "Monthly fees" column header. |
| 54 | `app/(staff)/applications/[id]/fees/page.tsx:364-379` | `/applications/[id]/fees` | ⚙ On Approve — The fee list stops following the fee structure · Admission letter is generated automatically with these exact amounts and a line for each discount given · Status → Approved; the student joins the step 3 queue | dashed purple box, 16 px 600 purple title, 14 px bullets | admission | **TOAST** | Say it at the moment of the action: in the Approve confirmation and its success message. |
| 55 | `app/(staff)/applications/[id]/fees/page.tsx:405-416` | `/applications/[id]/fees` | Card "Changing {name}'s fees changes {name} only": The list is {name}'s own copy, made from the fee structure. No other student reads from it. + 3 bullets | white card, 16 px 600 title, 14 px text | admission | **HELP DRAWER** | An explanation of the data model. One tooltip on the fees title at most. |
| 56 | `app/(staff)/applications/[id]/letter/page.tsx:65` | `/applications/[id]/letter` | automatically on approval (the value of "Generated") | 14 px | admission | **DELETE** | "On approval, 14 Nov 2026, 13:05". |
| 57 | `app/(staff)/applications/[id]/letter/page.tsx:76-77` | `/applications/[id]/letter` | {institution}, from the institution record / None uploaded; the institution's name and address are printed | 14 px | admission | **TOOLTIP** | Value "Uploaded" or "None"; the rest on hover. |
| 58 | `app/(staff)/applications/[id]/letter/page.tsx:115-118` | `/applications/[id]/letter` | ⚙ Regenerates itself. If any printed detail or fee changes after approval, the letter is generated again as a new version, and the earlier versions stay here. | dashed purple box, 14 px | admission | **TOOLTIP** | `?` beside "Versions". |
| 59 | `components/StudentFind.tsx:34-43` | `/fee-collection` | Find a student (label) + Name or admission no. (placeholder) | 14 px 500 label | fee | **PREVIEW/PLACEHOLDER** | One search input in the filter bar; the placeholder is enough. |
| 60 | `app/(staff)/fee-collection/[enrolmentId]/page.tsx:204-207` | `/fee-collection/[id]` | Father {name} · {phone} · New admission · Transport: none | 14 px, 400, muted grey |  | **KEEP** | Data, not help. Lay it out as labelled facts. |
| 61 | `app/(staff)/fee-collection/[enrolmentId]/page.tsx:109` | `/fee-collection/[id]` | standard {amount} | 13 px, 400, muted grey | admission + fee | **KEEP** | Data. |
| 62 | `components/FeeLinesForm.tsx:127-130` | `/fee-collection/[id] (unlocked)` | Each month is a tick box and each amount a box. One-time lines can be removed; tuition can't be removed, only its months unticked. The totals move as you tick. | 13 px, 400, muted grey | fee | **DELETE** | Describes the controls on the screen. The tuition rule is already enforced: tuition has no remove button. |
| 63 | `components/FeeLinesForm.tsx:232` | `/fee-collection/[id] (unlocked)` | + Add fee · for this student only | 14 px 500 legend | fee | **DELETE** | Drop the suffix; the whole page is one student. |
| 64 | `components/FeeLinesForm.tsx:300-303` | `/fee-collection/[id] (unlocked)` | One-time: the current term. Monthly: ticked from the current month to March. The totals above do not show it until it is saved. | 13 px, 400, muted grey | fee | **CONDITIONAL** | One sentence, for the "Charged" value chosen. |
| 65 | `components/FeeLinesForm.tsx:323, 384` | `/fee-collection/[id] (unlocked)` | Reason (payments have started, so it is needed) | 14 px, 500, ink (inside the field label) | fee | **CONDITIONAL** | Label "Reason" with a Required marker. The field already renders only then. |
| 66 | `components/FeeLinesForm.tsx:371` | `/fee-collection/[id] (unlocked)` | Sibling: 10% on tuition fee, as it was verified | 14 px | no | **KEEP** | As a read-only field "Sibling discount: 10%". |
| 67 | `app/(staff)/fee-collection/[enrolmentId]/page.tsx:496-500` | `/fee-collection/[id] (cancel dialog)` | The receipt keeps its number and prints CANCELLED; a credit note reverses its VAT. / A payment carried over from the sheet: it keeps its number, its money leaves the terms, and no credit note is made. | 14 px, 400, muted grey | admission + fee | **KEEP** | Consequences inside the confirmation of a money action: the right place. 13 px. |
| 68 | `app/(staff)/fee-collection/[enrolmentId]/collect/page.tsx:24-27` | `/fee-collection/[id]/collect` | Type what the parent pays and how. It pays the oldest unpaid term first; anything more flows into the next term. Saving the payment creates the receipt. | 14 px, 400, muted grey | fee | **TOOLTIP** | Sentence 1: delete. Sentence 2: `?` beside "This payment" (the live split already shows it). Sentence 3: the receipt dialog after saving already says it. |
| 69 | `components/CollectForm.tsx:100` | `/fee-collection/[id]/collect` | Needed for every mode except Cash | 13 px, 400, muted grey | fee | **CONDITIONAL** | A Required marker on Reference that follows the chosen mode (the input already has `required={mode !== "cash"}`). |
| 70 | `components/CollectForm.tsx:113` | `/fee-collection/[id]/collect` | optional; needed for Other | 13 px, 400, muted grey | fee | **CONDITIONAL** | "Optional" tag that turns into Required when the mode is Other. |
| 71 | `components/CollectForm.tsx:132` | `/fee-collection/[id]/collect` | clears it | 13 px muted | fee | **KEEP** | Live feedback. As a tick with "Paid in full". |
| 72 | `components/CollectForm.tsx:150-152` | `/fee-collection/[id]/collect` | Due now {0} · year balance {6,900}. More than the year's balance is refused. | 14 px, 400, muted grey | fee | **INLINE ERROR** | The two figures move to a summary panel as the main numbers. The rule is already an inline error at line 146; delete the sentence. |
| 73 | `components/MoneyBack.tsx:104` | `/fee-collection/[id] (refund dialog)` | Up to the overpaid {760} | 13 px, 400, muted grey | fee | **INLINE ERROR** | Show when the amount is above it. The field is pre-filled with the maximum. |
| 74 | `components/MoneyBack.tsx:147` | `/fee-collection/[id] (refund dialog)` | Needed for every mode except Cash | 13 px, 400, muted grey | fee | **CONDITIONAL** | Same as Collect fee. |
| 75 | `app/(staff)/fee-collection/payments/page.tsx:80` | `/fee-collection/payments` | refunds {amount} (under "Total in") | 13 px, 400, muted grey |  | **KEEP** | Data. Its own tile "Refunds". |
| 76 | `app/(staff)/masters/(setup)/page.tsx:80` | `/masters` | main (beside the main institution's name) | 13 px, 400, muted grey |  | **KEEP** | As a small tag "Main". |
| 77 | `app/(staff)/masters/(setup)/page.tsx:112-117` | `/masters` | {RZ-{YYYY}-{NNN}}, first number {1} — Next free: {RZ-2027-012} | 15 px 500 value, 15 px 400 muted second line | fee | **PREVIEW/PLACEHOLDER** | Lead with the next number; the template small and monospaced under it. |
| 78 | `app/(staff)/masters/(setup)/page.tsx:128` | `/masters` | Switch on to add the new institution. | 14 px, 400, muted grey | no | **EMPTY STATE** | "+ Institution" should open the form; no sentence about the switch. |
| 79 | `app/(staff)/masters/(setup)/page.tsx:145` | `/masters (unlocked)` | Admission number format ({YYYY} or {YY} for the year, {NNN} for the counter) | 14 px, 500, ink (inside the field label) | no | **PREVIEW/PLACEHOLDER** | Label "Admission number format"; a live "Next: RZ-2027-012" under the field; the token legend behind a `?`. |
| 80 | `app/(staff)/masters/(setup)/page.tsx:154` | `/masters (unlocked)` | First number (the counter starts here; numbers already given never change) | 14 px, 500, ink (inside the field label) | no | **TOOLTIP** | Label "First number"; the rest behind a `?`. |
| 81 | `app/(staff)/masters/(setup)/page.tsx:165` | `/masters (unlocked)` | Logo (JPEG, PNG or WebP, up to 2 MB) | 14 px, 500, ink (inside the field label) | no | **INLINE ERROR** | Label "Logo". |
| 82 | `app/(staff)/masters/(setup)/page.tsx:168` | `/masters (unlocked)` | Letterhead (printed at the top of the admission letter) | 14 px, 500, ink (inside the field label) | no | **TOOLTIP** | Label "Letterhead". |
| 83 | `app/(staff)/masters/(setup)/page.tsx:178-187` | `/masters (unlocked)` | Or create a new program in the program catalogue below: switch it on, fill + Program and tick this institution. | 13 px, 400, muted grey | admission | **DELETE** | A link "Manage programs". |
| 84 | `app/(staff)/masters/(setup)/page.tsx:202` | `/masters` | 5%, included in every fee, tuition too (the value of "VAT") | 15 px 500 | fee | **KEEP** | Shorter: "5%, included in all fees". |
| 85 | `app/(staff)/masters/(setup)/page.tsx:231-233` | `/masters (unlocked)` | VAT 5%, included in every fee, tuition too | 14 px, 400, muted grey | fee | **DELETE** | Repeats the read-only value. Show VAT as a disabled field. |
| 86 | `app/(staff)/masters/(setup)/page.tsx:205-211` | `/masters` | {RLC-T{T}-{YYYY}-{NNNN}}, first number {1} — Next: {RLC-T1-2027-0006} | 15 px 500 value, 15 px 400 muted second line | fee | **PREVIEW/PLACEHOLDER** | Lead with "Next receipt: RLC-T1-2027-0006". |
| 87 | `app/(staff)/masters/(setup)/page.tsx:213-215` | `/masters` | {RZG-CN-{YYYY}-{NNNN}}, first number {1} | 15 px 500 | fee | **PREVIEW/PLACEHOLDER** | Give it a "Next credit note:" line too (the receipt has one, the credit note has none). |
| 88 | `app/(staff)/masters/(setup)/page.tsx:223` | `/masters` | {T} is the term of the payment date: up to 30 June 1 (payments before the year starts included), July–December 2, from 1 January 3. A year token is required: {YYYY} or {YY}, the academic year. {N…} is the counter, which restarts each academic year and is never reused. A changed format affects the next number only; issued numbers never change. (61 words) | 13 px, 400, muted grey | fee | **HELP DRAWER** | `?` beside "Receipt number format". The live preview replaces most of it. |
| 89 | `app/(staff)/masters/(setup)/page.tsx:286` | `/masters (unlocked)` | The same 61-word paragraph again, under the form | 13 px, 400, muted grey | fee | **HELP DRAWER** | Same. |
| 90 | `app/(staff)/masters/(setup)/page.tsx:228` | `/masters (unlocked)` | TRN (15 digits) | 14 px, 500, ink (inside the field label) | no | **INLINE ERROR** | Label "TRN"; say "15 digits" when it is not. |
| 91 | `app/(staff)/masters/(setup)/page.tsx:234` | `/masters (unlocked)` | Receipt number format ({T} for the term) | 14 px, 500, ink (inside the field label) | no | **PREVIEW/PLACEHOLDER** | Label "Receipt number format" with the live preview. |
| 92 | `app/(staff)/masters/(setup)/grades/page.tsx:71` | `/masters/grades (unlocked)` | + Grade (a placeholder acting as an "add" control) | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | An "Add grade" row button; no placeholder. |
| 93 | `app/(staff)/masters/(setup)/years/page.tsx:83` | `/masters/years (unlocked)` | + Year, e.g. 2028-2029 | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | "Add year" button; placeholder "2028-2029". |
| 94 | `app/(staff)/masters/(setup)/staff-members/page.tsx:74` | `/masters/staff-members (unlocked)` | + Staff member | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | "Add staff member" button. |
| 95 | `app/(staff)/masters/(setup)/program-catalogue.tsx:80` | `/masters/programs (unlocked)` | + Program | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | "Add program" button. |
| 96 | `app/(staff)/masters/fees/page.tsx:409` | `/masters/fees (unlocked)` | + Area | placeholder, 16 px, grey |  | **PREVIEW/PLACEHOLDER** | "Add area" button. |
| 97 | `app/(staff)/masters/(setup)/staff/page.tsx:107` | `/masters/staff (unlocked)` | Institutions (a super admin works in all) | 14 px, 500, ink (inside the field label) | no | **CONDITIONAL** | When the role is Super Admin, replace the boxes with "All institutions". |
| 98 | `app/(staff)/masters/fees/page.tsx:112-114` | `/masters/fees` | new only / one-time / monthly × 10 / · selected (under each fee type's column header) | 13 px 400 muted | admission | **KEEP** | The unit of the column. One short line. |
| 99 | `app/(staff)/masters/fees/page.tsx:180` | `/masters/fees` | … · AED per grade (the unit, written into the card title) | 16 px 600 | admission | **KEEP** | Keep the unit; as a caption over the table, not in the title. |
| 100 | `app/(staff)/masters/fees/page.tsx:208` | `/masters/fees` | “—” means the fee type doesn't apply to that grade. | 13 px, 400, muted grey | admission | **TOOLTIP** | On the dash, or delete. |
| 101 | `app/(staff)/masters/fees/page.tsx:245` | `/masters/fees (unlocked)` | Whole dirhams. Leave a box empty for “—”. | 13 px, 400, muted grey | no | **INLINE ERROR** | Say "Whole dirhams" when someone types a decimal. |
| 102 | `app/(staff)/masters/fees/page.tsx:276` | `/masters/fees` | All · the only fee discounts touch | 14 px | admission | **TOOLTIP** | Value "All students"; the note on hover. |
| 103 | `app/(staff)/masters/fees/page.tsx:307-308` | `/masters/fees (unlocked)` | Selected students only (officer adds it to a student's fees) | 14 px radio label | admission | **TOOLTIP** | Option "Selected students only". |
| 104 | `app/(staff)/masters/fees/page.tsx:311-313` | `/masters/fees (unlocked)` | It appears as a new column above; enter an amount for each grade it applies to. | 13 px, 400, muted grey | admission | **TOAST** | After saving the new fee type. |
| 105 | `app/(staff)/masters/fees/page.tsx:318-351` | `/masters/fees` | Card "Fee rules": nine rules (Year, Terms, Registration, Discounts, Sibling, Officer discount, Monthly fees, Rounding, Changes), about 110 words | white card, 16 px title, 14 px rows | admission | **HELP DRAWER** | A reference document shown on a settings screen at half width, all the time. |
| 106 | `app/(staff)/masters/fees/page.tsx:367` | `/masters/fees` | Per year (×10) | 13 px 600 header | admission | **KEEP** | "Per year (10 months)". |
| 107 | `app/(staff)/masters/fees/page.tsx:428-457` | `/masters/fees` | Box "How the sibling discount works in your sheet": an example table and "10% off each tuition term, applied after the re-registration rate. Books and uniform are unchanged (600 and 350 on your GRADE quote sheet). The officer discount uses exactly the same calculation." | green tinted box, 16 px 600 title, 14 px text | admission | **HELP DRAWER** | A worked example written to the client ("your sheet"). |
| 108 | `components/CorrectSection.tsx:78-80` | `/applications/[id] (unlocked, after approval)` | Set by hand; the sheet's figure now | 13 px muted, second line of the cell | no | **TOOLTIP** | A marker on the line. |
| 109 | `components/AuthShell.tsx:11-13` | `/login · /forgot-password · /set-password` | Admissions, students and fees for Raiz Buds and Raiz Junior Scholar. | 18–24 px, 500, white on deep purple |  | **KEEP** | The sign-in page's one brand line. |
| 110 | `app/set-password/form.tsx:12` | `/set-password` | New password (at least 12 characters) | 14 px, 500, ink (inside the field label) |  | **KEEP** | A password rule should be seen before typing. Move it out of the label to a 13 px hint under the field. |
| 111 | `app/set-password/page.tsx:10` | `/set-password` | {the signed-in email, under the title} | 14 px, 400, muted grey |  | **KEEP** | Shows whose password is being set. |
| 112 | `components/LockSection.tsx:42` | `every lock switch` | Unlock this section? Changes are recorded with your name. (shown in the browser's own confirm box) | native browser dialog | admission | **KEEP** | Keep the words; show them in the app's own dialog. |

About 1102 words of always-visible text are in the rows that can leave the screen.

## Part B · already shown only when relevant

| # | File:line | Route | Text | Verdict | Note |
|---|---|---|---|---|---|
| 1 | `app/(staff)/dashboard/page.tsx:90` | `/dashboard` | No institution assigned yet | EMPTY STATE | ok |
| 2 | `app/(staff)/dashboard/page.tsx:183` | `/dashboard` | Nothing is waiting for approval. | EMPTY STATE | ok |
| 3 | `app/(staff)/dashboard/page.tsx:192` | `/dashboard` | {20} of {34} shown · All forms awaiting approval | KEEP | "View all (34)" link in the card footer |
| 4 | `app/(staff)/submissions/page.tsx:82` | `/submissions` | Form saved. Reference {ref}. | TOAST | now a full-width inline banner |
| 5 | `app/(staff)/submissions/page.tsx:206` | `/submissions` | No forms match. | EMPTY STATE | add "Clear filters" |
| 6 | `app/(staff)/submissions/page.tsx:213` | `/submissions` | Showing the newest 1000 forms. Narrow the filters, or export to get every row. | KEEP | until the list has pages; then a count "1–50 of 312" |
| 7 | `app/(staff)/allocate/page.tsx:96` | `/allocate` | No approved students are waiting for a division. | EMPTY STATE | ok |
| 8 | `app/(staff)/allocate/page.tsx:117-120` | `/allocate (dialog)` | Division {A} now has {26} students for {25} places. | KEEP | a warning at the moment it matters |
| 9 | `app/(staff)/allocate/page.tsx:122` | `/allocate (dialog)` | Enrolled. The ID card and OT card are ready to print. | KEEP | this is the success message that makes the dashed box above redundant |
| 10 | `app/(staff)/divisions/page.tsx:95-99` | `/divisions` | No institution assigned yet. / No academic year is current. / This centre runs no grades yet. | EMPTY STATE | ok |
| 11 | `app/(staff)/divisions/page.tsx:140` | `/divisions` | No divisions in {grade} yet. | EMPTY STATE | with the "New division" action inside it |
| 12 | `app/(staff)/divisions/page.tsx:219` | `/divisions` | No approved students are waiting for a division. | EMPTY STATE | ok |
| 13 | `app/(staff)/divisions/page.tsx:242` | `/divisions` | Create a division first. | EMPTY STATE | ok |
| 14 | `app/(staff)/divisions/page.tsx:330` | `/divisions` | No students allocated yet. | EMPTY STATE | ok |
| 15 | `app/(staff)/divisions/page.tsx:355-357` | `/divisions` | Create a division to see its record and roll. | EMPTY STATE | a dashed box; use the one empty-state style |
| 16 | `app/(staff)/divisions/[id]/cards/page.tsx:17` | `/divisions/[id]/cards` | No students allocated yet. | EMPTY STATE | ok |
| 17 | `app/(staff)/students/page.tsx:217` | `/students` | No students match. | EMPTY STATE | add "Clear filters" |
| 18 | `app/(staff)/students/page.tsx:224-226` | `/students` | Showing the first 1000. Narrow the filters, or Export for every row. | KEEP | until the list has pages |
| 19 | `app/(staff)/students/page.tsx:294` | `/students` | {Completed}: no further status change for this year. | KEEP | ok |
| 20 | `app/(staff)/applications/[id]/page.tsx:74-78` | `/applications/[id]` | On student: {name} — Not this child? | KEEP | a conditional warning |
| 21 | `app/(staff)/applications/[id]/header.tsx:79-86` | `/applications/[id]` | Info requested: {note} / Rejected: {reason} | KEEP | status banners |
| 22 | `components/ConfirmFields.tsx:87` | `/applications/[id]` | this institution's number format has no numbers left: set a longer one in Masters, or type a number. | INLINE ERROR | ok, under the field |
| 23 | `components/SiblingCheck.tsx:114` | `/applications/[id]` | No student matches. | EMPTY STATE | put "Verified without picking anyone records it as checked by hand" here |
| 24 | `app/(staff)/applications/[id]/fees/page.tsx:74` | `/applications/[id]/fees` | Same child as {name} (the name or date of birth differs) | KEEP | a required tick before Approve |
| 25 | `app/(staff)/applications/[id]/fees/page.tsx:87` | `/applications/[id]/fees` | There are no fees for {grade} at {institution} this year yet. Set them up in Masters → Fees. | EMPTY STATE | a link, not an arrow |
| 26 | `app/(staff)/applications/[id]/fees/page.tsx:102-109` | `/applications/[id]/fees` | The discounts add up to more than 100%: tuition is 0. (and two more warnings) | KEEP | warnings |
| 27 | `app/(staff)/applications/[id]/fees/page.tsx:381` | `/applications/[id]/fees` | Confirm the admission number on Details before approving. | CONDITIONAL | ok; best as the reason on a disabled Approve button |
| 28 | `app/(staff)/applications/[id]/fees/page.tsx:386-387` | `/applications/[id]/fees` | This student is approved. Fees and discounts are kept in Fee collection. | KEEP | ok |
| 29 | `app/(staff)/applications/[id]/letter/page.tsx:36-37` | `/applications/[id]/letter` | The admission letter is generated when the form is approved. | EMPTY STATE | ok |
| 30 | `components/StudentFind.tsx:64, 117` | `/fee-collection` | No student matches. / No students match. | EMPTY STATE | two wordings for one state |
| 31 | `app/(staff)/fee-collection/[enrolmentId]/page.tsx:160, 444, 471` | `/fee-collection/[id]` | No discounts. / No payments yet. / No activity yet. | EMPTY STATE | ok |
| 32 | `app/(staff)/fee-collection/[enrolmentId]/page.tsx:193` | `/fee-collection/[id]` | Nothing left to pay this year. | KEEP | better as a status: "Paid in full" |
| 33 | `components/CollectForm.tsx:146` | `/fee-collection/[id]/collect` | That is more than the balance left for this year. | INLINE ERROR | ok: this is the pattern to copy |
| 34 | `components/MoneyBack.tsx:27` | `/fee-collection/[id]` | Carry {760} from Term 2 to Term 3? | KEEP | a confirmation |
| 35 | `app/(staff)/fee-collection/payments/page.tsx:128` | `/fee-collection/payments` | Nothing in this period. | EMPTY STATE | ok |
| 36 | `app/(staff)/masters/(setup)/page.tsx:28` | `/masters` | Not uploaded yet | EMPTY STATE | one empty-value style (see findings P3) |
| 37 | `app/(staff)/masters/(setup)/page.tsx:115, 208` | `/masters` | No numbers left in this format: set a longer one. | INLINE ERROR | ok |
| 38 | `app/(staff)/masters/(setup)/grades/page.tsx:34` | `/masters/grades` | No grades yet | EMPTY STATE | ok |
| 39 | `app/(staff)/masters/(setup)/staff-members/page.tsx:37` | `/masters/staff-members` | No staff members yet | EMPTY STATE | ok |
| 40 | `app/(staff)/masters/fees/page.tsx:65` | `/masters/fees` | Add an institution and an academic year first. | EMPTY STATE | ok |
| 41 | `app/(staff)/masters/fees/page.tsx:381` | `/masters/fees` | No transport zones for this centre and year. | EMPTY STATE | ok |
| 42 | `components/CorrectSection.tsx:91, 114-117` | `/applications/[id]` | No fee line changes. / {3-A} is a division of the old grade: the student goes back to Approved, no division yet, and is allocated again. … | KEEP | a consequence shown at the decision |
| 43 | `components/LockSection.tsx:26, 29` | `every lock switch` | Not saved. Try again; if this repeats, reload the page. | KEEP | error |
| 44 | `components/ActionForm.tsx:38` | `every workflow button` | Done. (the default success text, inline beside the button) | TOAST | inline text that never goes away until the next action |
| 45 | `app/forgot-password/page.tsx:11` | `/forgot-password` | That link has expired or was already used. Ask for a new one below. | KEEP | ok |
| 46 | `app/(public)/apply/page.tsx:19` | `/apply` | Admissions are not open yet. | EMPTY STATE | ok |

## Not counted as helper text

Labels, column headers, button labels, values and status names are in `02-findings.md` (P2 copy, P3 raw values).
Server refusals (the messages in `lib/workflows/` and `lib/validators/`) appear only after a refused action and are
listed under P2 for their wording. Text printed on documents (letter, cards, receipt, statement) is not UI copy.

# UI quality audit · 05 · Instance lists

Every place each countable pattern occurs, so the redesign can be checked against the same lists. Produced by
`docs/ui-audit/tools/scan.mjs` and a few targeted searches over `app/` and `components/` (79 files) on
`main` at `82eecc4`. Paths are relative to `app/(staff)/`, `app/` or `components/`.

## 1. Middle dot "·" in rendered text (122 in 29 files)

| File | Lines | n |
|---|---|---|
| `fee-collection/[enrolmentId]/page.tsx` | 114, 117, 205, 206, 214, 258, 348, 379, 406, 458, 476, 493, 510, 513 | 20 |
| `students/page.tsx` | 129, 137, 138, 146, 171, 192, 262, 306, 307, 308, 309, 316, 331, 360 | 18 |
| `masters/fees/page.tsx` | 29, 49, 113, 180, 253, 276, 325, 357 | 10 |
| `fee-collection/page.tsx` | 45, 91, 100, 108, 116, 122, 140, 153 | 8 |
| `allocate/page.tsx` | 42, 74, 104, 111, 114 | 7 |
| `dashboard/page.tsx` | 90, 97, 118, 125, 142, 192 | 6 |
| `masters/(setup)/page.tsx` | 195, 216, 217, 219, 220 | 5 |
| `divisions/[id]/cards/page.tsx` | 44, 95 | 4 |
| `fee-collection/payments/page.tsx` | 53, 61, 92, 107 | 4 |
| `applications/[id]/fees/page.tsx` | 53, 197, 324 | 3 |
| `submissions/page.tsx` | 106, 115, 120 | 3 |
| `CollectForm.tsx` | 125, 126, 151 | 3 |
| `FeeLinesForm.tsx` | 163, 232, 259 | 3 |
| `StudentFind.tsx` | 57, 76 | 3 |
| `(public)/apply/page.tsx` | 7, 15 | 2 |
| `applications/[id]/page.tsx` | 85, 86 | 2 |
| `divisions/page.tsx` | 245, 265 | 2 |
| `fee-collection/[enrolmentId]/collect/page.tsx` | 29 | 2 |
| `masters/(setup)/staff-members/page.tsx` | 26, 34 | 2 |
| `print/divisions/[id]/page.tsx` | 21 | 2 |
| `AdmissionForm.tsx` | 239 | 2 |
| `ConfirmFields.tsx` | 28, 32 | 2 |
| `RecordSections.tsx` | 172 | 2 |
| `SiblingCheck.tsx` | 101 | 2 |
| `(public)/apply/done/page.tsx` | 5 | 1 |
| `applications/[id]/activity/page.tsx` | 22 | 1 |
| `applications/[id]/header.tsx` | 38 | 1 |
| `masters/(setup)/grades/page.tsx` | 21 | 1 |
| `TermStatementSheet.tsx` | 31 | 1 |

Two more come from `lib/`: `lib/applications/labels.ts:15` ("Baniyas · 330") and `lib/db/students.ts:135, 175`
(the fee hint and "GRADE-3 · A").

## 2. Other glyphs used as UI

| Glyph | Uses | Where |
|---|---|---|
| → | 9 | `allocate/page.tsx:104`, `applications/[id]/activity/page.tsx:31`, `applications/[id]/fees/page.tsx:87`, `applications/[id]/fees/page.tsx:377`, `applications/[id]/header.tsx:66`, `applications/[id]/header.tsx:70`, `divisions/page.tsx:245`, `fee-collection/[enrolmentId]/page.tsx:464`, `students/page.tsx:59` |
| ← | 1 | `applications/[id]/fees/page.tsx:63` |
| ⚙ | 5 | `allocate/page.tsx:104`, `applications/[id]/fees/page.tsx:369`, `applications/[id]/letter/page.tsx:116`, `divisions/[id]/cards/page.tsx:112`, `divisions/page.tsx:245` |
| × | 7 | `applications/[id]/fees/page.tsx:23`, `applications/[id]/fees/page.tsx:275`, `masters/fees/page.tsx:27`, `masters/fees/page.tsx:280`, `masters/fees/page.tsx:298`, `masters/fees/page.tsx:337`, `masters/fees/page.tsx:367` |
| ✕ | 1 | `applications/[id]/fees/page.tsx:249` |
| ↺ | 1 | `FeeLinesForm.tsx:181` |
| 🔍 | 1 | `SiblingCheck.tsx:74` |
| › | 2 | `fee-collection/[enrolmentId]/page.tsx:172` |
| — (em dash, mostly as the empty value) | 29 | see §9 |

## 3. Type

### Font-size classes

| Value | Uses | |
|---|---|---|
| `text-sm` | 140 | 14 px |
| `text-xs` | 68 | 13 px (re-defined in the theme) |
| `text-2xl` | 20 | 24 px |
| `text-[1.625rem]` | 15 | 26 px, off-scale |
| `text-base` | 13 | 16 px |
| `text-[10px]` | 8 | document previews |
| `text-lg` | 6 | 18 px |
| `text-3xl` | 3 | 30 px |
| `text-[0.9375rem]` | 2 | 15 px, off-scale |
| `text-xl` | 2 | 20 px |

Set outside classes: body 15 px (`globals.css:123`); inputs, selects and textareas 16 px (`globals.css:143`); table
headers 13 px (`globals.css:163`).

### Font-weight classes

| Value | Uses | |
|---|---|---|
| `font-medium` | 117 |  |
| `font-semibold` | 53 |  |
| `font-normal` | 15 |  |

700 is loaded (`app/layout.tsx:9`) and reached only through `<b>` and `<strong>`: `(public)/apply/done/page.tsx:19`, `allocate/page.tsx:104`, `applications/[id]/fees/page.tsx:199`, `applications/[id]/fees/page.tsx:377`, `applications/[id]/letter/page.tsx:116`, `divisions/[id]/cards/page.tsx:112`, `divisions/page.tsx:245`, `masters/fees/page.tsx:51`, `students/page.tsx:321`, `submissions/page.tsx:82`, `ConfirmFields.tsx:84`, `SiblingCheck.tsx:42`, `SiblingCheck.tsx:131`, `SiblingCheck.tsx:132`.

### The H1 class string, typed by hand (15)

`allocate/page.tsx:35`, `applications/[id]/header.tsx:36`, `dashboard/page.tsx:88`, `divisions/[id]/cards/page.tsx:42`, `divisions/page.tsx:64`, `fee-collection/[enrolmentId]/collect/page.tsx:23`, `fee-collection/[enrolmentId]/page.tsx:174`, `fee-collection/[enrolmentId]/statement/page.tsx:38`, `fee-collection/page.tsx:71`, `fee-collection/payments/page.tsx:33`, `masters/(setup)/layout.tsx:6`, `masters/fees/page.tsx:133`, `students/page.tsx:108`, `submissions/new/page.tsx:15`, `submissions/page.tsx:65`

### Tabular figures asked for explicitly (8; `td` gets it globally)

`dashboard/page.tsx:39`, `dashboard/page.tsx:53`, `submissions/page.tsx:95`, `LetterView.tsx:97`, `TermStatementSheet.tsx:51`, `TermStatementSheet.tsx:56`, `TermStatementSheet.tsx:60`, `TermStatementSheet.tsx:64`

## 4. Shape

### Border radius classes

| Value | Uses | |
|---|---|---|
| `rounded-lg` | 49 | 12 px |
| `rounded-xl` | 26 | 16.8 px |
| `rounded-full` | 12 | pill |
| `rounded-md` | 10 | 9.6 px |
| `rounded-sm` | 1 | 7.2 px |
| `rounded-none` | 1 |  |

### Heights and sizes of controls

| Value | Uses | |
|---|---|---|
| `min-h-10` | 13 |  |
| `size-4` | 8 |  |
| `size-5` | 4 |  |
| `size-10` | 2 |  |
| `h-32` | 2 |  |
| `h-11` | 2 |  |
| `size-9` | 2 |  |
| `size-2.5` | 1 |  |
| `h-0` | 1 |  |
| `h-16` | 1 |  |
| `h-24` | 1 |  |
| `h-0.5` | 1 |  |
| `size-8` | 1 |  |
| `h-1` | 1 |  |
| `min-h-9` | 1 |  |
| `size-1.5` | 1 |  |
| `min-h-8` | 1 |  |
| `min-h-11` | 1 |  |

### Shadows

`shadow-xl`: `Dialog.tsx:23` · `shadow-sm`: `LetterView.tsx:30` · `shadow-lg`: `ReasonAction.tsx:27` · `shadow-md`: `StudentFind.tsx:50`

## 5. Spacing

Half-step values (`x.5`) are used 120 times across padding, gap and margin.

### Padding (52 different utilities)

| Value | Uses | |
|---|---|---|
| `py-1.5` | 42 |  |
| `px-3` | 39 |  |
| `py-2` | 28 |  |
| `px-4` | 22 |  |
| `pr-3` | 18 |  |
| `py-0.5` | 11 |  |
| `py-3` | 11 |  |
| `p-5` | 11 |  |
| `py-2.5` | 10 |  |
| `py-1` | 9 |  |
| `px-1.5` | 9 |  |
| `px-2` | 8 |  |
| `px-2.5` | 7 |  |
| `pt-4` | 6 |  |
| `p-8` | 5 |  |
| `p-4` | 5 |  |
| `py-6` | 5 |  |
| `px-5` | 5 |  |
| `px-0` | 5 |  |
| `pl-3` | 5 |  |
| `py-8` | 5 |  |
| `pt-1` | 4 |  |
| `px-8` | 3 |  |
| `p-6` | 3 |  |
| `pl-5` | 3 |  |
| `px-6` | 3 |  |
| `pb-2` | 3 |  |
| `py-10` | 2 |  |
| `py-4` | 2 |  |
| `pt-3` | 2 |  |
| `pb-1.5` | 2 |  |
| `p-0` | 2 |  |
| `pr-2` | 2 |  |
| `px-3.5` | 2 |  |
| `py-14` | 1 |  |
| `pt-2.5` | 1 |  |
| `py-3.5` | 1 |  |
| `pb-3` | 1 |  |
| `pr-4` | 1 |  |
| `pt-6` | 1 |  |
| `px-12` | 1 |  |
| `pt-12` | 1 |  |
| `pt-2` | 1 |  |
| `px-2!` | 1 |  |
| `py-1!` | 1 |  |
| `p-3` | 1 |  |
| `px-1` | 1 |  |
| `pb-0.5` | 1 |  |
| `py-0` | 1 |  |
| `pb-4` | 1 |  |
| `pb-0` | 1 |  |
| `pb-1` | 1 |  |

### Gap (17)

| Value | Uses | |
|---|---|---|
| `gap-2` | 48 |  |
| `gap-4` | 41 |  |
| `gap-5` | 36 |  |
| `gap-3` | 22 |  |
| `gap-1.5` | 13 |  |
| `gap-1` | 11 |  |
| `gap-2.5` | 11 |  |
| `gap-x-4` | 4 |  |
| `gap-x-6` | 3 |  |
| `gap-x-3` | 3 |  |
| `gap-6` | 3 |  |
| `gap-y-4` | 2 |  |
| `gap-y-2` | 2 |  |
| `gap-8` | 2 |  |
| `gap-x-5` | 2 |  |
| `gap-y-2.5` | 1 |  |
| `gap-y-1` | 1 |  |

### Margin (28)

| Value | Uses | |
|---|---|---|
| `mt-4` | 19 |  |
| `mt-3` | 14 |  |
| `mb-4` | 10 |  |
| `mb-1` | 8 |  |
| `mt-1` | 7 |  |
| `mb-3` | 7 |  |
| `mt-2` | 5 |  |
| `mt-0.5` | 5 |  |
| `mr-1` | 3 |  |
| `mr-2` | 2 |  |
| `ml-1.5` | 2 |  |
| `ml-3` | 2 |  |
| `ml-2` | 2 |  |
| `mr-3` | 2 |  |
| `mt-6` | 2 |  |
| `-mt-2` | 2 |  |
| `mb-8` | 1 |  |
| `mt-2.5` | 1 |  |
| `mb-2` | 1 |  |
| `-mb-2` | 1 |  |
| `-mt-3` | 1 |  |
| `mt-14` | 1 |  |
| `mt-5` | 1 |  |
| `mr-5` | 1 |  |
| `mt-10` | 1 |  |
| `mb-5` | 1 |  |
| `mb-1.5` | 1 |  |
| `mt-0` | 1 |  |

### Max widths

`max-w-xl`: `(public)/apply/done/page.tsx:10`, `StudentFind.tsx:33` · `max-w-4xl`: `(public)/apply/page.tsx:13`, `(public)/layout.tsx:8`, `submissions/new/page.tsx:13` · `max-w-2xl`: `fee-collection/[enrolmentId]/statement/page.tsx:64`, `print/divisions/[id]/page.tsx:18`, `print/statement/[enrolmentId]/page.tsx:29` · `max-w-7xl`: `layout.tsx:48` · `max-w-full`: `masters/(setup)/page.tsx:26` · `max-w-none`: `print/statement/[enrolmentId]/page.tsx:29` · `max-w-[20ch]`: `AuthShell.tsx:11` · `max-w-sm`: `AuthShell.tsx:18`, `CardView.tsx:33` · `max-w-44`: `LetterView.tsx:45`, `TermStatementSheet.tsx:29`

## 6. Surfaces

- `<Card>`: 25 uses. `<LockSection>`: 23 uses.
- The card classes written by hand (`rounded-xl border bg-card`), 16 places:
  `(public)/apply/done/page.tsx:11`, `applications/[id]/activity/page.tsx:16`, `applications/[id]/letter/page.tsx:14`, `dashboard/page.tsx:46`, `fee-collection/[enrolmentId]/page.tsx:46`, `fee-collection/payments/page.tsx:72`, `fee-collection/payments/page.tsx:77`, `fee-collection/payments/page.tsx:84`, `students/page.tsx:164`, `submissions/page.tsx:135`, `AdmissionForm.tsx:57`, `Card.tsx:16`, `Dialog.tsx:23`, `LockSection.tsx:128`, `ReasonAction.tsx:27`, `StudentFind.tsx:69`
- Dashed boxes (6): `allocate/page.tsx:103`, `applications/[id]/fees/page.tsx:366`, `applications/[id]/letter/page.tsx:115`, `divisions/[id]/cards/page.tsx:111`, `divisions/page.tsx:244`, `divisions/page.tsx:355`
- Tinted boxes and chips using a status "soft" fill (37 lines):

| File | Lines | n |
|---|---|---|
| `applications/[id]/fees/page.tsx` | 26, 72, 366, 386 | 4 |
| `StatusBadge.tsx` | 19, 20, 21, 23 | 4 |
| `allocate/page.tsx` | 103, 117 | 2 |
| `applications/[id]/header.tsx` | 79, 84 | 2 |
| `applications/[id]/page.tsx` | 76, 192 | 2 |
| `divisions/page.tsx` | 119, 244 | 2 |
| `FlagTags.tsx` | 4, 5 | 2 |
| `LockSection.tsx` | 111, 167 | 2 |
| `SiblingCheck.tsx` | 47, 106 | 2 |
| `applications/[id]/letter/page.tsx` | 115 | 1 |
| `divisions/[id]/cards/page.tsx` | 111 | 1 |
| `fee-collection/[enrolmentId]/page.tsx` | 254 | 1 |
| `masters/(setup)/page.tsx` | 70 | 1 |
| `masters/(setup)/staff/page.tsx` | 52 | 1 |
| `masters/fees/page.tsx` | 425 | 1 |
| `students/page.tsx` | 185 | 1 |
| `submissions/page.tsx` | 81 | 1 |
| `forgot-password/form.tsx` | 28 | 1 |
| `forgot-password/page.tsx` | 10 | 1 |
| `login/page.tsx` | 35 | 1 |
| `set-password/form.tsx` | 33 | 1 |
| `AdmissionForm.tsx` | 136 | 1 |
| `CorrectSection.tsx` | 114 | 1 |
| `ui/button.tsx` | 19 | 1 |

## 7. Controls

| Control | Count | Where |
|---|---|---|
| `<Button>` | 16 | |
| `buttonVariants()` on a link | 30 | |
| raw `<button>` with its own classes | 8 | `layout.tsx:40`, `submissions/page.tsx:133`, `FeeLinesForm.tsx:175`, `FeeLinesForm.tsx:304`, `FeeLinesForm.tsx:313`, `LockSection.tsx:134`, `PrintButton.tsx:21`, `StaffNav.tsx:42` |
| native `<select>` | 40 | |
| native date input | 12 | `fee-collection/payments/page.tsx:46`, `fee-collection/payments/page.tsx:50`, `masters/(setup)/years/page.tsx:59`, `masters/(setup)/years/page.tsx:68`, `masters/(setup)/years/page.tsx:89`, `masters/(setup)/years/page.tsx:92`, `students/page.tsx:286`, `CollectForm.tsx:62`, `ConfirmFields.tsx:94`, `MoneyBack.tsx:110`, `RecordSections.tsx:146`, `RecordSections.tsx:160` |
| native radio | 17 | |
| native checkbox | 14 | |
| native file input | 6 | `applications/[id]/page.tsx:133`, `masters/(setup)/page.tsx:166`, `masters/(setup)/page.tsx:169`, `students/page.tsx:349`, `globals.css:136`, `AdmissionForm.tsx:301` |
| `<textarea>` | 6 | |
| `window.confirm` and `<details>` | 4 | `applications/[id]/fees/page.tsx:255`, `divisions/page.tsx:148`, `LockSection.tsx:82`, `ReasonAction.tsx:21` |
| filter class `sel` retyped | 6 | `allocate/page.tsx:14`, `divisions/page.tsx:19`, `fee-collection/page.tsx:16`, `fee-collection/payments/page.tsx:12`, `students/page.tsx:27`, `submissions/page.tsx:28` |
| hand-written link styles | 21 | `allocate/page.tsx:84`, `applications/[id]/letter/page.tsx:104`, `dashboard/page.tsx:196`, `divisions/[id]/cards/page.tsx:48`, `divisions/page.tsx:312`, `fee-collection/[enrolmentId]/page.tsx:198`, `fee-collection/[enrolmentId]/page.tsx:360`, `fee-collection/[enrolmentId]/page.tsx:368`, `fee-collection/[enrolmentId]/page.tsx:383`, `fee-collection/[enrolmentId]/page.tsx:416`, `fee-collection/[enrolmentId]/page.tsx:424`, `masters/(setup)/page.tsx:75`, `masters/(setup)/page.tsx:182`, `masters/(setup)/staff/page.tsx:57`, `forgot-password/page.tsx:15`, `login/page.tsx:43`, `CollectForm.tsx:155`, `FeeLinesForm.tsx:306`, `MoneyBack.tsx:161`, `MoneyBack.tsx:204`, `ui/button.tsx:20` |
| lines with `required` | 62 | |

### Row "Open" buttons (5)

`dashboard/page.tsx:174`, `divisions/page.tsx:131`, `students/page.tsx:208`, `submissions/page.tsx:197`, `StudentFind.tsx:108`

### Tables that switch the global row hover off by hand (10)

`applications/[id]/page.tsx:182`, `divisions/[id]/cards/page.tsx:78`, `masters/(setup)/grades/page.tsx:38`, `masters/(setup)/program-catalogue.tsx:62`, `masters/(setup)/staff-members/page.tsx:41`, `masters/(setup)/years/page.tsx:41`, `masters/fees/page.tsx:213`, `masters/fees/page.tsx:319`, `masters/fees/page.tsx:385`, `students/page.tsx:54`

## 8. Badges and pills

| Kind | Uses | Where |
|---|---|---|
| `<StatusBadge>` | 6 | |
| `chip()` | 8 | `applications/[id]/header.tsx:41`, `applications/[id]/page.tsx:126`, `divisions/[id]/cards/page.tsx:16`, `divisions/page.tsx:21`, `masters/(setup)/years/page.tsx:34`, `students/page.tsx:28`, `RecordSections.tsx:12`, `StudentFind.tsx:22` |
| `tag()` | 14 | `applications/[id]/letter/page.tsx:61`, `applications/[id]/page.tsx:94`, `applications/[id]/page.tsx:191`, `divisions/[id]/cards/page.tsx:82`, `divisions/[id]/cards/page.tsx:86`, `divisions/[id]/cards/page.tsx:90`, `divisions/page.tsx:121`, `divisions/page.tsx:260`, `divisions/page.tsx:320`, `divisions/page.tsx:322`, `fee-collection/payments/page.tsx:107`, `students/page.tsx:192`, `students/page.tsx:344`, `RecordSections.tsx:133` |
| hand-written grey pill (`rounded-full bg-muted`) | 7 | `allocate/page.tsx:37`, `allocate/page.tsx:63`, `applications/[id]/header.tsx:13`, `divisions/page.tsx:87`, `divisions/page.tsx:210`, `masters/(setup)/grades/page.tsx:28`, `submissions/page.tsx:95` |
| hand-written grey chip (`rounded-md bg-muted`) | 1 | `fee-collection/[enrolmentId]/page.tsx:26` |

## 9. Raw values

### Grade and class names printed as stored (35 lines)

| File | Lines | n |
|---|---|---|
| `divisions/page.tsx` | 103, 140, 150, 180, 80 | 5 |
| `students/page.tsx` | 192, 331, 360, 141 | 4 |
| `masters/fees/page.tsx` | 192, 218, 224, 235 | 4 |
| `fee-collection/page.tsx` | 153, 103, 111 | 3 |
| `allocate/page.tsx` | 61, 86, 114 | 3 |
| `applications/[id]/fees/page.tsx` | 87, 294 | 2 |
| `StudentFind.tsx` | 57, 94 | 2 |
| `masters/(setup)/grades/page.tsx` | 29, 51 | 2 |
| `applications/[id]/page.tsx` | 86 | 1 |
| `dashboard/page.tsx` | 163 | 1 |
| `submissions/page.tsx` | 177 | 1 |
| `ConfirmFields.tsx` | 32 | 1 |
| `SiblingCheck.tsx` | 101 | 1 |
| `divisions/[id]/cards/page.tsx` | 44 | 1 |
| `fee-collection/[enrolmentId]/page.tsx` | 177 | 1 |
| `fee-collection/payments/page.tsx` | 113 | 1 |
| `print/divisions/[id]/page.tsx` | 21 | 1 |
| `AdmissionForm.tsx` | 195 | 1 |

### Admission type written inline (13 lines)

| File | Lines | n |
|---|---|---|
| `ConfirmFields.tsx` | 42, 51 | 2 |
| `allocate/page.tsx` | 64 | 1 |
| `applications/[id]/fees/page.tsx` | 294 | 1 |
| `applications/[id]/header.tsx` | 40 | 1 |
| `applications/[id]/page.tsx` | 88 | 1 |
| `dashboard/page.tsx` | 162 | 1 |
| `divisions/page.tsx` | 211 | 1 |
| `fee-collection/[enrolmentId]/page.tsx` | 25 | 1 |
| `masters/fees/page.tsx` | 235 | 1 |
| `students/page.tsx` | 194 | 1 |
| `submissions/page.tsx` | 176 | 1 |
| `AdmissionForm.tsx` | 212 | 1 |

### "AY …" assembled inline (9 lines)

`allocate/page.tsx:38`, `dashboard/page.tsx:97`, `divisions/[id]/cards/page.tsx:44`, `divisions/page.tsx:88`, `fee-collection/[enrolmentId]/page.tsx:179`, `fee-collection/page.tsx:85`, `masters/fees/page.tsx:142`, `students/page.tsx:113`, `print/divisions/[id]/page.tsx:21`

### Empty values (45 lines: "—", "–", "none", "Not assigned", "Not uploaded yet", "No claim")

| File | Lines | n |
|---|---|---|
| `applications/[id]/fees/page.tsx` | 28, 58, 124, 125, 350, 351 | 6 |
| `divisions/page.tsx` | 52, 88, 121, 260, 323 | 5 |
| `fee-collection/[enrolmentId]/page.tsx` | 206, 344, 400, 402, 403 | 5 |
| `masters/fees/page.tsx` | 197, 201, 202 | 3 |
| `students/page.tsx` | 192, 194, 196 | 3 |
| `AuthShell.tsx` | 32, 38, 44 | 3 |
| `fee-collection/payments/page.tsx` | 114, 118 | 2 |
| `masters/(setup)/page.tsx` | 28, 85 | 2 |
| `masters/(setup)/program-catalogue.tsx` | 48, 54 | 2 |
| `submissions/page.tsx` | 124, 173 | 2 |
| `print/divisions/[id]/page.tsx` | 21, 23 | 2 |
| `(public)/apply/page.tsx` | 14 | 1 |
| `allocate/page.tsx` | 38 | 1 |
| `dashboard/page.tsx` | 97 | 1 |
| `divisions/[id]/cards/page.tsx` | 44 | 1 |
| `masters/(setup)/staff/page.tsx` | 69 | 1 |
| `CardView.tsx` | 7 | 1 |
| `CorrectSection.tsx` | 13 | 1 |
| `FeeLinesForm.tsx` | 371 | 1 |
| `RecordSections.tsx` | 21 | 1 |
| `SiblingCheck.tsx` | 101 | 1 |

### Seats as a fraction or a pair (3)

`allocate/page.tsx:74`, `allocate/page.tsx:114`, `divisions/page.tsx:265`

### Money

- Through `formatAed` (or its alias `aed`): 71 lines.
- Bypassing it with `toLocaleString`: `masters/fees/page.tsx:26`, `students/page.tsx:196`, `StudentFind.tsx:58`, `StudentFind.tsx:100`.
- `formatDate`: 12 lines. `formatDateTime`: 4 lines.

## 10. Colour

- Hex values in TSX: `layout.tsx:18` (the browser theme colour, allowed by the guard).
- Raw palette classes: `text-white` ×4 (`layout.tsx:40`, `AuthShell.tsx:8`, `CardView.tsx:36`, `StaffNav.tsx:88`); `bg-white` ×3 (`CardView.tsx:33`, `LetterView.tsx:30`, `TermStatementSheet.tsx:21`); `text-neutral-400` ×1 (`NavTabs.tsx:12`).

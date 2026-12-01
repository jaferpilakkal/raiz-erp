# Design system

How every RAIZ ERP screen looks: the admission portal now and every portal after it. ADR-018 splits the work: the
wireframe decides what is on a screen (fields, options, actions, order, flows); this file decides how it looks. The
look is direction **A, "Roots"**, chosen by the owner on 19 Nov 2026 from three mock-ups
(`docs/design/directions/index.html`, open it in a browser and use the switcher). The brand comes from the designer's
folder "Raiz Works" (brand book, logo, letterhead, brochures); `docs/ui-audit.md` is what it replaced and why.

## Principles

- **Raiz, not a template.** Deep purple frame, purple actions, the root mark, the yellow-and-green ribbon used once
  (sign-in). Colour carries meaning; it is not decoration.
- **Readable first.** Body 15 px, inputs 16 px, nothing under 13 px except inside document previews that mimic print.
- **One meaning per colour.** A status looks the same on every screen (see Status).
- **Same content, any width.** Nothing scrolls sideways on a 375 px phone; wide tables scroll inside their own box.

## Where it lives

| What | File |
|---|---|
| Colours, type scale, radius, base styles for inputs, focus, tables | `app/globals.css` |
| Typeface (Poppins via `next/font`) | `app/layout.tsx` |
| Staff frame: sidebar, current page, who is signed in, sign out, phone menu | `components/StaffNav.tsx`, `app/(staff)/layout.tsx` |
| Sign in, Forgot password, Set password frame; the ribbon | `components/AuthShell.tsx` |
| Parent pages' brand bar | `app/(public)/layout.tsx` |
| Buttons (main, outline, destructive, link; `pending` spinner) | `components/ui/button.tsx` |
| Status badge | `components/StatusBadge.tsx` |
| Lock switch | `components/LockSection.tsx` |
| Logos, favicon | `public/brand/logo-white.png`, `public/brand/logo-colour.png`, `app/icon.png` |
| Guard test (font wiring, input edge, brand purple) | `lib/__tests__/design-tokens.test.ts` |
| Colour guard, run by `pnpm lint`: tokens only in `app/` and `components/` | `scripts/design-colours.mjs` |

## Colour

| Token (Tailwind class) | Value | Use |
|---|---|---|
| `primary` | `#6e4099` Raiz purple | the one main action per screen, current tab, links, focus ring |
| `brand-deep` / `sidebar` | `#2e1a47` deep purple | the staff sidebar, the parent pages' bar, the sign-in panel |
| `brand-green` | `#47a87e` | the logo mark, small markers (form section dots); not for text on white |
| `brand-yellow` | `#fcd535` | the sidebar's current-page edge, the avatar, the reference number; never text |
| `background` | `#f7f5fa` | the page behind cards |
| `card` | `#ffffff` | cards, tables, inputs |
| `foreground` | `#1f1a27` | text |
| `muted-foreground` | `#5f586b` | labels, hints, secondary text (5.9:1 or better on the page and cards) |
| `border` | `#e2dcea` | card and table lines |
| `input` | `#8f86a0` | input edges (3.4:1 on white: WCAG 1.4.11) |
| `destructive` | `#b42318` | refusals and destructive actions |

The raw Tailwind `neutral-*` scale is retinted to Raiz's purple-grey at the same lightness, so older screens that still
use `text-neutral-500` match. New code uses the semantic tokens above, not raw palette values. `pnpm lint` refuses
anything else (`scripts/design-colours.mjs`): a raw hex value, an arbitrary colour (`bg-[#…]`), a palette class the
theme does not define (`text-red-500`, `neutral-950`), and text lighter than `neutral-500` (under 4.5:1 on white). A
line that must break the rule carries `design-colours: allow` and why: today the browser's `themeColor` (a literal)
and the tab of a step not open yet (an inactive control, which WCAG 1.4.3 exempts).

## Status

`<StatusBadge status=… />`; never a hand-made chip for a status.

| Tone | Statuses | Colour |
|---|---|---|
| office (waiting on the office) | Submitted | purple on lavender |
| parent (waiting on the parent) | Needs info | dark amber on yellow |
| ok | Approved, Active | green |
| enrolled | Enrolled | blue |
| closed | Rejected, Withdrawn | red |
| done | Completed, Alumni | grey |

Flags (`FlagTags`) use two of them: amber (`parent`) to look at, red (`closed`) to act on. A fact that is not a status (a check, a
count, "Not assigned", "Photo pending") is a small square-cornered `chip(tone)` in the same colours, never a badge.

## Type

Poppins 400, 500, 600, 700, one family for everything. Scale: page title 26–30 px semibold; card title 16 px
semibold; body 15 px; tables 14 px; labels and hints 13 px (`text-xs` is 13 px here, not Tailwind's 12). Inputs are
16 px so an iPhone does not zoom on focus. Numbers in tables use tabular figures.

## Components and patterns

- **App shell.** Desktop: a 248 px deep-purple sidebar (white logo, links, signed-in user, Sign out) beside the page;
  the current link has a lighter fill and a yellow left edge. Below 1024 px the sidebar folds into a top bar with a
  Menu button. Content sits in a `max-w-7xl` column with a skip link to it.
- **Notes.** What a step will do ("⚙ On Approve", "⚙ Regenerates itself") sits in a dashed purple box on a soft
  purple fill; a warning to the officer in the `parent` (amber) tint; a decision already made (Approved) in the `ok`
  tint. Reject, a destructive workflow action, is the `destructive` button.
- **Buttons.** `<Button>` from `components/ui/button.tsx` (shadcn's, resized): `default` is the main action (purple,
  white text), `outline` the others (white, `input`-coloured edge, purple on hover), `destructive` a refusal (red text
  on white), `link` a text link. Sizes: `default` 40 px, `sm` 32 px (table rows), `lg` 44 px (a form's submit). All
  `rounded-lg`, `font-medium`, the global focus outline. A link that acts as a button takes
  `className={buttonVariants({ variant, size })}`. One main action per area. Workflow actions are ordinary buttons;
  changing a saved record goes through the lock switch.
- **Tabs.** `TAB_ROW` on the row, `TAB` on each link (`components/NavTabs.tsx`): 14 px medium, muted, the current one
  in ink with a 3 px purple underline (`aria-current="page"`); the row scrolls sideways on a phone. A count sits in a
  small round `muted` pill.
- **Counters.** A white card with a 4 px left edge in the status colour of what it counts, a 13–14 px label, the
  number at 30 px pushed to the bottom (so a row of counters lines up), a 13 px note.
- **Cards.** `<Card title>` (`components/Card.tsx`): `rounded-xl border bg-card p-5`, a 16 px semibold title, and
  `min-w-0` so a table inside can scroll in a grid column. A table inside a card takes `cardTable`: the card's padding
  is its edge and its header has no fill.
- **Records.** A locked record is a `dl` of `Val`s (`components/RecordSections.tsx`, grid `recordGrid`): a 13 px
  muted label above a 15 px medium value; an empty value is a muted dash, so a sparse card reads quietly. Unlocked,
  the card takes a purple edge and a soft purple ring; Save is `<Button pending>`, Cancel an outline button; a refused
  save shows one `status-closed` box. Labels above inputs are 14 px medium (`Field`); inputs are `inputClass`
  (full width, `rounded-lg`, red edge when refused).
- **Lock switch.** A small square button with a drawn lock (`lucide` `Lock` / `LockOpen`), no text, `role="switch"`
  with `aria-label="Unlock …"`. The product rule (CLAUDE.md) is unchanged: no "edit" anywhere.
- **Inputs.** 40 px tall at least (44 px on the sign-in pages and the parent form), 16 px text, `input` edge,
  `rounded-lg`; base styles give every input the edge, height and size. Labels sit above, 14 px medium; hints beside
  or below in `muted-foreground`; a field's error below in `destructive`, and its edge turns red (`aria-invalid`).
  A form's refusal is one `role="alert"` box (`status-closed` on its soft tint) that takes focus.
- **Choices.** A checkbox or radio with its label is a 40 px inline row (`choiceClass`); the question above a group
  is a 14 px medium legend (`legendClass`).
- **Form sections.** A `fieldset` card whose `legend` is floated, so the title (18 px semibold, deep purple, a green
  dot) sits inside the card as its first row; radio answers are rows at least 40 px tall. The file picker's button is
  drawn like an outline button (`file:` classes).
- **Tables.** Header row on `muted` with 13 px semibold labels; cells `0.625rem 0.75rem`; row hover tint. Wrap a table
  in `overflow-x-auto` (made `position: relative` globally so a screen-reader-only header cannot stretch the page).
  Page-level lists sit in a card (`rounded-xl border bg-card`). Below 640 px the rows of a scrollable table stay on
  one line and the table scrolls inside its card.
- **Focus.** A 3 px purple outline 2 px off the element; yellow inside the sidebar.
- **Waiting.** A link whose page is loading runs a 4 px bar along the top of the window (`LinkPending` inside the
  `Link`; yellow over the deep-purple frame, purple over the work area; it fades in after 100 ms so a fast page does
  not flash it). A button whose action is running is disabled and shows a spinning `LoaderCircle` before its label
  (`<Button pending>`, `ActionForm`, the lock switch's Save). Staff links take `prefetch={false}`: their pages are rendered per request,
  so a prefetch cost a call to Supabase Auth and made no click faster (ADR-020).
- **Dialogs.** `<Dialog title closeHref>` (`components/Dialog.tsx`): a native modal `<dialog>` (focus stays inside,
  Esc closes) in a `rounded-xl border bg-card p-5` card on a 40 % ink backdrop, at most 28 rem wide and 1 rem off a
  phone's edges; an 18 px semibold title; Done (outline) at the foot. The page shows it from its URL (e.g.
  `/allocate?allocated=…`), so closing goes to `closeHref` and a reload never loses it. Use one to confirm a step that
  just finished and offer its next action (the "Allocated" dialog's Print buttons), never to ask a question a page
  can show.
- **Layout safety.** `fieldset` and every grid child have `min-width: 0` (base styles), so a long label or a table
  never pushes a phone page sideways.

## New portal checklist

Each of the eight portals after admissions starts from this list, so it looks like the rest of RAIZ ERP.

1. Wireframe first (ADR-018): build what is drawn; this file decides how it looks.
2. Pages sit inside the staff frame (`app/(staff)/layout.tsx`, `StaffNav`); add the portal's links to the sidebar,
   not a second navigation, under the portal's heading (`group` on each link, as Fee collection does).
3. Colours from the tokens above only; `pnpm lint` refuses the rest. A status is a `<StatusBadge>`, a fact a
   `chip(tone)`, a note in its tint (Notes).
4. Build from the house parts: `Card` and `cardTable`, `LockSection` and `Val` for saved records (no "edit" anywhere),
   `Field` and `inputClass` for inputs, `<Button>` for actions, `NavTabs` for tabs, `LinkPending` in every link.
5. Type from the scale: page title 26 px, card title 16 px, body 15 px, nothing under 13 px.
6. Every table in `overflow-x-auto`; every list in a card.
7. Check each screen at 1440 and 375 px (Checking a change): no sideways scrolling, nothing too faint to read.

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

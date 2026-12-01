# Plan: the printed documents' redesign

**Asked** (the owner, 30 Nov 2026, through the go-live session): before the full UAT and go-live, every printed
document gets a professional, precise design fit for a serious school. Scope: the admission letter, the ID and OT
cards with their A4 sheets, the receipt (TAX INVOICE), the refund letter, the credit note, the brand pieces, and the
screens that mirror them (the Letter tab, the card previews, the term statement's print page). What is on each
document stays as the wireframes and requirements say (ADR-018); only how it looks changes. Branch
`claude/doc-redesign-740779`. **Status: approved by the owner (Q-D1, 30 Nov 2026); built on the branch.**

## 1. What the sources say

**Brand** (the designer's folder "Raiz Works", the copy downloaded on 19 Nov 2026 to `raiz-brand/` beside the repo;
read again page by page):
- *Brand book* (8 pages): the root mark with the wordmark "Raiz" in purple and "Learning Centre" in green; the
  palette purple, green, yellow and deep purple; the type Cocogoose Pro (the owner chose Poppins instead, 19 Nov);
  the quiet pages use a small running head ("Raiz | Brand Identity … Academy of Roots") and a hairline with a label.
- *Letterhead* (one page, US Letter): the institution's name top left (green, 15 pt) with the address under it in
  Poppins Light 7.7 pt grey; the logo top right; a purple bar across the page carrying phone and website; a pale root
  mark in the middle; yellow and green waves along the foot. **This is the model for the documents' head**: name and
  address left, logo right, purple across.
- *Brochures* (Buds, Junior Scholar): marketing pages, full purple fields with yellow labels. Not a model for formal
  documents; they confirm the palette and Poppins.

**The client's templates** (the ADMISSION LETTER TEMPLATE, the current tax invoice): the Drive and Sheets
connectors were refused by the permission system in this session, so the sheets were not opened again. The
wireframes were drawn from those templates and are the agreed contract (screen 7, screen 9, F4, F5), so nothing
here depends on reading them; the owner can allow the connectors if a side-by-side check is wanted.

**What each document must carry**: wireframe screen 7 and requirements §4.7 (letter), screen 9 and §4.9 (cards),
F4 and P2.5 (receipt, term statement), F5 and P2.6 (refund letter, credit note), P2.11 (COPY, CANCELLED).

## 2. Audit of the current documents (rendered with fictional data, 30 Nov 2026)

Rendered by `lib/documents/__tests__/samples.test.ts` (new; `DOC_SAMPLES=<folder>`), PNGs in
`docs/design/documents/before/`.

| Document | Measured problems |
|---|---|
| All A4 | Margins 12 mm (34 pt): tight for a formal page. Five documents, four different heads. The logo is drawn in a 44 × 44 pt square, so the 3 : 1 wordmark prints 44 × 15 pt and "Learning Centre" cannot be read. Amounts are proportional figures (Poppins has no tabular figures: `1` is 3.2 pt wide, `0` 6.3 pt at 10 pt), so a column of money does not line up. No currency on any amount column. |
| Admission letter | Dotted fill-in lines under every value, as on a blank form. The photo (78 × 96 pt) is taller than its five rows and starts above the first. The label column (128 pt) is not the grid the second column uses. 120 pt of empty page at the foot. |
| ID card | The mark is green on deep purple (low contrast) and 13 pt. Photo, text and QR are each centred on their own, so they do not line up. The lower half of the card is empty; a three-line name pushes the rows down. Dashed cut lines through the card's own edge. |
| OT card | A long name and a long parent's name overflow the card: the label "Student" is drawn under the ribbon. An empty area prints a label with nothing under it. |
| Receipt | **The institution's name overprints its address and TRN** (line height). The payments table has no column heads, though F4 draws "Date · Invoice no. · Mode · Amount" and this payment in bold. The CANCELLED stamp's box and its rotated text separate and cover the invoice number. "7 Sept 2027" beside "15 Nov 2027" (the runtime's en-GB month). |
| Refund letter | The two signatures F5 draws ("Received by parent", "Signature · Accounts Dept.") are one line of text, hyphenated "Ac-counts". "Amount before VAT · VAT 5%" wraps in its label column. |
| Credit note | The same overprinted head. The VAT block floats in the middle of an empty page. |
| Term statement (screen) | A different head from the PDFs (logo left, "Printed …" under the name), a 2 px purple rule under the column heads, no currency. |

## 3. The direction: "Register"

One frame for every A4 document, drawn after Raiz's own letterhead, and the restraint of a school register: white
paper, one purple rule under the head, ruled rows, figures that line up, nothing decorative. The colour stays in the
brand's places (the logo, the title, section heads); the cards, which are brand objects, keep the deep-purple band
and the yellow-and-green ribbon.

**Page and grid (A4, 210 × 297 mm).** Margins 14 mm top, 18 mm left and right, 14 mm foot: a 174 mm (493 pt) text
block. Two halves of 237.6 pt with an 18 pt gutter; quarters of 109.8 pt for facts. Everything starts on one of four
lines: the left edge, the half (306.6 pt from the paper's edge), the quarters, the right edge. The number and date
beside the title, the "Parent" and "Grade" facts, the VAT box and the right-hand signature all start on the half.

**Type** (Poppins 400 and 600 only; sizes in pt):

| Role | Size / weight | Use |
|---|---|---|
| Label, caption, section head | 7.5 / 400 grey; section heads 600 purple, capitals, +0.9 pt tracking | field labels, column heads, notes, the address |
| Data | 8.5 / 400 ink, line 1.25 | every value and table row |
| Prose, key total | 10 / 400 (prose 1.5 line) or 600 | the refund letter's sentences, "Total paid" in the VAT box |
| Institution | 12 / 600 deep purple | the head |
| Title | 14 / 600 purple, +0.6 pt tracking | ADMISSION FORM, TAX INVOICE, REFUND LETTER, CREDIT NOTE, FEE STATEMENT |

Amounts are set in **Poppins Tabular**: Poppins with every digit made one width (0.635 em), the outlines centred, made
with fontTools from the same OFL files (Poppins declares no Reserved Font Name; renamed anyway). Right-aligned under an
"AED" head. A single word wider than its box (a long email) is set smaller to fit, never broken with a false hyphen;
names break only at spaces.

**Colour** (from `brand.ts`; the B/W column is the grey an office printer makes of it):

| Colour | Use | In B/W |
|---|---|---|
| Ink `#1f1a27` | values, rows, the signature lines | near black |
| Grey `#5f586b` | labels, captions (6.3 : 1 on white) | dark grey |
| Purple `#6e4099` | the title, section heads, the rule under the head | dark grey (35 %) |
| Deep purple `#2e1a47` | the institution, totals, section rules, the cards' band | black |
| Green, yellow | the logo; the cards' ribbon only | mid and very light grey: never alone carries meaning |
| Hairline `#d4cce0`, 0.5 pt | rules between rows | light grey line (0.5 pt is the thinnest a laser printer keeps) |
| Red `#b42318` | CANCELLED only | dark grey; the word, not the colour, says it |

**Marks** (P2.11, drawn, never stored): COPY is an outlined stamp under the title plus a pale diagonal COPY across
every page (ink at 7 %); CANCELLED is a red outlined stamp with the credit note's number plus a pale red diagonal
CANCELLED (13 %). Both repeat on every page of a long receipt. A receipt that runs past one page prints its number
and "Page n of m" at the foot of each page; a one-page document prints no foot.

**Cards** (CR80, 85.6 × 54 mm, 8 to an A4 sheet at 100 %): a 7.5 mm deep-purple band with the white root mark and the
header line; a 0.5 mm yellow-and-green ribbon; the photo 25 × 31.25 mm (4 : 5) on the left; the name across the full
width at 11 pt (8.5 pt when it would need three lines); the other facts beside a 17 mm QR whose foot lines up with the
photo's; the footer line at the foot. The OT card has the same band, QR place and footer, with class and area side by
side and the parent under them; an empty value prints "—". A solid 0.4 pt keyline is the cut line.

**Screens that mirror paper**: the Letter tab (`LetterView`) and the card previews (`CardView`) follow the new
layouts; the term statement's print page uses the same head, title row, facts and table, in Tailwind with the design
system's tokens, and prints on A4 with the same margins (`@page`).

## 4. Mock-ups (rendered by the code below, fictional data)

`docs/design/documents/after/` (before: `docs/design/documents/before/`):
`letter.png`, `letter-letterhead-long.png` (an uploaded letterhead, a 39-character name, a 36-character email, a long
address: still one page), `cards-id.png`, `cards-ot.png`, `receipt-two-terms.png`, `receipt-copy.png`,
`receipt-cancelled.png`, `refund-letter.png`, `credit-note-cancel.png`, `statement.png` (the print page's look; the
page itself is HTML).

## 5. Rules kept, and the template versions

- Fields: no field added or removed. Snapshots are not touched, so **no document gets a new version** and every total
  is unchanged; the one formatting fix ("Sep", not "Sept", task 6) reaches only snapshots built after it.
- Words added are units and column heads only: "AED" over amounts; the payments heads F4 draws; "Page n of m" on a
  receipt past one page. F5's "Amount before VAT · VAT 5%" line prints as two rows, as the receipt's VAT box does.
- Whole dirhams everywhere; the VAT split in fils on the receipt, refund letter and credit note only (ADR-025). QR =
  admission number. No "generate" button, no "edit" anywhere.
- **Template versions** (ADR-008, ADR-026): new documents carry `letter-3`, `card-3`, `receipt-v2`,
  `refund-letter-v2`, `credit-note-v2`. The older ids still render, in the new layout. That is safe because no document
  was ever issued to a family: production holds test data only, no receipt exists there yet (the TRN is not set,
  M12–M14 live checks), and the go-live wipe (runbook B11) removes every test document before the first real one.
  After go-live, a layout change keeps the old renderer beside the new one, as ADR-008 says. The aliases are marked
  `shortcut:` in the code; removing them after the wipe is a status item.

## 6. Tasks

Each lands with its check; the branch is `claude/doc-redesign-740779`.

- [x] 0. This plan, the before PNGs and the mock-ups; the owner approves the direction (Q-D1).
- [x] 1. **Brand and frame**: `brand.ts` (Poppins Tabular, `fit`, `lineCount`, colours, the type scale),
  `fonts/PoppinsTabular-*.ttf` with `fonts/README.md` (how they were made), `mark-white.png`, `frame.tsx`;
  `next.config.ts` traces the new files. *Check*: unit tests for `fit` and `lineCount` (a long email shrinks, a short
  one does not, never below 6.5 pt); every digit of Poppins Tabular one width; `pnpm build` and a PDF from the built
  route.
- [x] 2. **Admission letter** `letter-3`. *Check*: letter tests (Poppins and Poppins Tabular embedded; one page; one
  page with a letterhead and the long values; `letter-1` and `letter-2` render; `letter-0` refused); the PNG against
  screen 7 field by field.
- [x] 3. **ID and OT cards** `card-3`. *Check*: card tests (8 to a page, the white mark embedded, a 39-character name
  fits, an empty area prints "—"); the PNG against screen 9 field by field; one sheet printed at 100 % by the owner
  measures 85.6 × 54 mm (optional).
- [x] 4. **Receipt** `receipt-v2`. *Check*: receipt tests (COPY and CANCELLED drawn only when asked; a receipt with
  many payments runs to two pages with "Page 1 of 2" on both); totals and VAT strings unchanged; the PNGs against F4.
- [x] 5. **Refund letter and credit note** `refund-letter-v2`, `credit-note-v2`. *Check*: refund tests; two
  signature lines; the PNGs against F5.
- [x] 6. **Dates**: `formatDate` from a fixed month table ("7 Sep 2027" on every runtime). *Check*: a format test for
  each month.
- [x] 7. **Screens**: `LetterView` and `CardView` follow the new layouts. *Check*: the Letter tab and screen 9 at 1440
  and 375 px on the local stack, no sideways scroll, no console error.
- [x] 8. **Term statement** print page in the same frame (`TermStatementSheet`, `@page` A4). *Check*: the print page
  at A4 in the browser's print preview against F4.
- [x] 9. **Template ids** bumped, older ids accepted as above (`read.ts`, the renderers). *Check*: `pnpm test:int`
  (documents, receipt, refund) on the local stack.
- [x] 10. **Records**: `docs/design-system.md` § Documents rewritten for the new frame; an ADR for the frame, the
  tabular cut and the template aliases; status and journal. *Check*: links and file names resolve.
- [ ] 11. **Verify and ship**: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:int`, `pnpm build`; the samples
  re-rendered, each document checked against its wireframe field by field (a table in the PR); the PR with before and
  after PNGs, CI, Codex, `approved` (workflow §3); the live check after merge (a letter and a card sheet of the test
  data on production).

## 7. Question for the owner

**Q-D1** (brand): approve the direction "Register" as drawn in the mock-ups? **Answered** by the owner in the app
session, 30 Nov 2026 21:03 UAE, word for word: "do a thoorough check once more to confirm all align and visually good.
and then build as drawn" (A, with a check first).

**The check before building** (30 Nov 2026), on every sample PDF, measured with PyMuPDF rather than by eye: every text
span inside the 174 mm block; no two spans overlapping; every size on the scale (6.5 pt only for a fitted email); every
left edge on a grid line; amounts sharing one right edge; on the cards, all text inside the card's inner margin,
nothing under the QR, each QR's foot level with its photo's; the words of every old PDF still present in the new one
(added: "AED", F4's payment heads, the number and date labels, "Adm. no." split from the student line); a grey render
of the receipt and the cards. Found and fixed before building: the head's name box touching the address line, "AED"
0.9 pt left of its digits (trailing tracking), a long wide line 2.7 pt past the margin (react-pdf's space shrink),
tracked COPY and CANCELLED stamps that a PDF reader could not find as words, an em dash on the OT card that copied out
as "�", and the page foot, which react-pdf dropped (an empty first answer; `bottom` with the page's line height).

# The owner's changes of 9 Dec 2026: plan

**Asked** (the owner, in an app session, 9 Dec 2026; the letterhead and the sign-in photo widened on 10 Dec): four changes, to be built **after** `docs/plans/changes-8dec.md`
(its PRs 5 and 6 first). The understanding was shown first and confirmed word for word: "Yes. Go ahead". The owner
also approved, with that answer, the defaults proposed for the lists that were not named (below). One PR after this
plan's own; tick a task in the commit that completes it. Questions go to the owner on WhatsApp (workflow §11).

## The owner's answers (9 Dec 2026)
1. **Sign-in tagline**: the line under the logo on the sign-in frame, "Admissions, students and fees for Raiz Buds
   and Raiz Junior Scholar.", becomes **"Get Rooted With Raiz"** (Raiz's tagline). The frame (`AuthShell`) is shared, so
   every sign-in screen (sign in, "Forgot password?", set password) shows it.
2. **A filter applies when it is chosen**: picking an option in any list's filter dropdown reloads the list at once,
   without pressing Search. The text search keeps its Search button and Enter (no reload on every key).
3. **The most useful view by default**: a list opened with no filter starts on the view people work from, "All" still
   one click away and kept once chosen:
   - Submissions → **Submitted** (the asked one);
   - Fee accounts (F1) → **Pending** (the asked one; P2.12's due filter unchanged);
   - Students (screen 12) → **Enrolled** (proposed, approved);
   - unchanged, already right: the payments log (F6) opens on today; Allocation lists only the students waiting for a
     division; Divisions opens on the first grade; Refund requests shows the waiting ones first.
4. **Logo and letterhead**: the designer's logo and letterhead from the Drive folder "Raiz Works" (the brand inputs of
   19 Nov 2026, status "In progress"), the **same pair for both institutions** (Raiz Global and Raiz Learning
   Centre), uploaded by the agent on screen 10.

## The owner's answers (10 Dec 2026)
After the agent found that the designer's letterhead names **Raiz Learning Centre** (its Baniyas address and phone)
and recommended it for that institution only, the owner answered in the same session, 10 Dec 2026: "use the uploaded
letterhead for both" (the band the owner sent: Raiz Learning Centre's name and address on the left, the Raiz and Raiz
Global Learning marks on the right, the purple bar with the phone and website), "use logo watermark blurred behind the
admission letter", "use the design stripes at the bottom" (the yellow and green ribbon at the foot of the designer's
letterhead page), "plan this professionally and verify they appear professionally"; and on the sign-in page "use the
third image" (two pupils in Raiz uniform reading a book) "and integrate it professionally ... the design
responsibility is on you"; the second image (the two buildings) only if it is professionally good to add.

## What is there today (looked at 9 Dec 2026)
- `components/AuthShell.tsx` line 12 holds the tagline.
- Dropdowns that already reload on change: F1 (`StudentFind` inside `ReloadOnChange`), the payments log
  (`ReloadOnChange`), Divisions and the fee masters (`PickerForm`). Dropdowns that wait for Search: **Submissions**
  (institution, type, sibling), **Students** (year, institution, class, status), **Allocation** (grade). No other
  list has a filter dropdown.
- `ReloadOnChange` reacts to every named control, a text box included, so wrapping a list whose search box has a
  `name` would reload on each key: it must ignore typed text.
- Defaults: Submissions' `parseFilters` and Students' `parseStudentFilters` read a missing status as "all"; F1's page
  reads a missing payment as "all". The export routes call the same parsers, so a default set in the parser reaches
  the page, its counts and its Export alike. The dashboard calls `parseFilters` only for the institution.
- The letter draws an uploaded letterhead as a band across the top (full width, at most 66 pt high, `frame.tsx`),
  and **a letterhead replaces the printed name and address** (`lib/documents/letter.ts`). Receipts, refund letters,
  credit notes and the term statement print the name, address and TRN with the **logo**. The ID and OT cards print the
  app's own white Raiz mark (`brand.ts`), not the uploaded logo, so the cards do not change.
  Upload rules: JPEG, PNG or WebP up to 2 MB, stored as PNG up to 2000 px (requirements §4.8).
- `scripts/ops/wipe-test-data.ts` empties only the form buckets (photos, documents, uploads): the institutions' logos
  and letterheads survive the wipe before go-live, so they are uploaded once.
- The colour logo from "Raiz Works" is already in the repository (`docs/design/directions/assets/logo-colour.png`);
  the letterhead is not.

## Decided here (technical)
- **One component, not three**: `ReloadOnChange` ignores `input` of type `text` and `search` (typed text waits for
  Search or Enter) and drops `class` with `institution` (the Students class picker is per institution, as grade and
  division are elsewhere). Submissions, Students and Allocation wrap their `FilterBar` in it. Dates still reload on
  change (the payments log does so today).
- **Defaults live in the parsers** (`parseFilters`, `parseStudentFilters`, `parseCollectionFilters`): a missing value
  gives the default; the explicit value `all` gives everything. The "All" tab or option links with `status=all` /
  `payment=all`, so it stays chosen through other filters, Export and Clear. Counts on the tabs are unchanged (they
  count under the other filters, as now).
- **Letterhead artwork**: the letter wants a header band, not a full A4 page. If "Raiz Works" holds the letterhead as a
  page (PDF or AI), its top band is cropped to a PNG about 2000 × 220 px with the logo and the line that runs across;
  the file sent to screen 10 is ≤ 2 MB. The logo is the colour PNG on a transparent ground, trimmed to its edges.
- **Not in the seed**: the local stack and CI keep no logo or letterhead, so the letter's own drawn head (name,
  address, logo) stays covered by the tests; the uploads are production data entered on screen 10, as B8 says.

## Things the owner should know (not questions; told with the plan)
- **One letterhead for both** (the owner's answer of 10 Dec): Raiz Global's admission letters carry the band that
  names Raiz Learning Centre and its address, as the owner chose; the band shows both institutions' marks. The
  receipts, refund letters and credit notes still print each institution's own name, address and TRN.
- **New letter versions**: a new logo or letterhead is a printed detail, so every unpaid family's letter gets a new
  version (requirements P2.11); production holds test data only, so nothing real changes.

## PR 0: this plan and the records (branch `claude/changes-9dec`)
- [x] 1. Records: this plan, status (Next 0c) and the journal.

## PR 1: tagline, filters, defaults (branch `claude/9dec-filters`)
- [x] 2. **Tagline**: `AuthShell`'s line reads "Get Rooted With Raiz". Check: the sign-in e2e reads it.
- [x] 3. **Dropdowns apply at once**: `ReloadOnChange` ignores text and search boxes and drops `class` with
      `institution`; Submissions, Students and Allocation wrap their filters in it; their Search button stays for the
      typed text. Check: e2e per list (choosing an option changes the rows and the URL with no click on Search;
      typing in the search box does not reload until Enter); the existing e2e that pressed Search after a dropdown
      still pass.
- [x] 4. **Defaults**: the three parsers give Submitted, Pending and Enrolled when the value is missing and nothing
      for `all`; the "All" tab or option carries `all`; the page header, its count, the tab marked current and Export
      follow. Check: unit of each parser (missing → default, `all` → none, a bad value → default); integration of one
      export route (no status → only Submitted rows); e2e updated where a test opened a list and expected every row
      (it now opens `?status=all` or `?payment=all`).
- [x] 5. Records: requirements (the sign-in line; "a filter applies when chosen"; the three defaults, "owner, 9 Dec
      2026"), both decision logs (screen 13, F9), the design system's filter-bar line if it names the Search button,
      status and journal.

## PR 2: the letterhead page and the sign-in photo (branch `claude/9dec-letterhead`)
**Design, decided by the agent (the owner gave it the design, 10 Dec 2026), checked on rendered PDFs.**
- **The letter (`letter-4`)** follows the designer's letterhead page in Drive "Raiz Works": the uploaded band edge to
  edge across the top (its own white space above the text, its purple bar running off both sides, its text lined up
  with the letter's left margin); the Raiz root mark in purple at 7 % behind the middle of the page, 300 pt wide; the
  yellow and green ribbon across the foot, 46 pt high, its lowest point 5 mm above the paper's edge so an office
  printer does not cut it; the signatures end above it. Without an uploaded band the letter keeps its drawn head
  (name, address, logo, purple rule) with the same mark and ribbon.
- **Not blurred**: the owner asked for the mark "blurred"; the designer's own page draws it sharp and pale, and a
  blurred mark under text reads as a printing fault or a smudge, so it is drawn pale (as the designer's), made from the
  app's 256 px mark scaled up, which softens its edge a little. The social icons on the designer's page are left out:
  the school's accounts are not in the app, and icons without names tell a parent nothing.
- **The sign-in panel** (md and wider): the deep purple panel keeps the white logo and "Get Rooted With Raiz" at the
  top; below them the photo of the two pupils stands in a white arch (the photo's own ground is white, so the picture
  has no edge inside the arch), on the same ribbon as the letter's foot, which runs across the arch's base. On a phone
  the photo is left out so the form stays near the top. On a short screen the arch shrinks so the panel never scrolls. The
  logo stays (Raiz Learning Centre's, as on the band the owner chose for both);
  the tagline stays. **The buildings image is not used**: its fisheye view and drawn-in signs look like a mock-up,
  not a photograph, next to a real form; one picture says enough.
- [x] 9. **Letter `letter-4`**: `frame.tsx` draws an uploaded letterhead edge to edge; `letter.tsx` adds the mark
      (`public/brand/mark-watermark.png`) and the ribbon (`lib/ribbon.ts`, shared with the sign-in panel) behind the
      page; `LETTER_TEMPLATE` is `letter-4`, the older ids print in it until the go-live wipe (ADR-035); the Letter
      tab (`LetterView`) mirrors it. `DOC_SAMPLES` renders take `DOC_LETTERHEAD` (a real band) to look at. Check: unit
      (one page with a band and the longest values; the older ids); the sample PDFs looked at with the real band (head
      sharp, mark pale behind the text, ribbon clear of the signatures).
- [x] 10. **Sign-in photo**: `public/brand/sign-in.webp` (900 px, 79 KB); `AuthShell` as designed above. Check: a
      static copy of the panel's markup at 1440 × 900, 1536 × 730, 1024 × 768, 768 × 1024 and 375 × 812 (the PR's
      Vercel preview asks for a Vercel login); e2e of the sign-in unchanged.
- [x] 11. Records: design system (Sign-in, the letter), status and journal.

## After PR 2 merges: logo and letterhead (production data, no code)
- [x] 6. **The files**: the band the owner sent on 10 Dec (2000 × 440 px, the head of Drive "Raiz Works" ›
      "Letterhead"), cropped to its ink with 56 px of air above: 2000 × 295 px PNG; the logo is the app's own copy of
      the designer's logo, `public/brand/logo-colour.png` (480 × 160 px). Kept outside git (artwork, not code).
- [x] 7. **Upload on screen 10** for Raiz Global and for Raiz Learning Centre: the same logo and the same letterhead,
      through the lock switch, on the live site in the agent's browser. The owner signs in as super admin in the
      browser pane (the agent never types a password); the agent does the rest. Done 10 Dec 2026, 14:13 UAE: the owner picked the two files in the
      browser's file window (the agent's browser cannot choose a file from the PC), the agent saved; every letter got its v2.
- [x] 8. **Live check** (screenshots looked at, the owner's rule of 3 Dec 2026): for each institution an admission
      letter (the PDF and the Letter tab), a receipt, a refund letter and the term statement; the letter's band edge to edge and sharp, the mark
      pale, the ribbon whole; the logo sharp beside the name on the receipt. Records: go-live B8's logos and letterheads ticked, status and journal.
      Passed 10 Dec 2026 (after #186 merged): Bilal Sample's (Raiz Global) and Dilshad Tester's (Raiz Learning
      Centre, transport and a sibling discount, the fullest letter) v2 letters on one page with the band, the pale mark
      and the ribbon, the PDF and the Letter tab; the two term statements with the logo; new receipts RZG-T1-2027-0003
      and RLC-T1-2027-0017 (AED 100 cash on test students, the owner's yes) with the logo; older receipts keep no logo
      (a money document never changes, ADR-026). The refund letter was not reissued (same head as the receipt).
      The sign-in page at 1440 × 900, 1536 × 730 and 375 × 812.
- [x] 12. **Sign-in header centred** (the owner, 10 Dec 2026, after the live check: "Change Raiz Logo and tagline
      into centre. Make Logo a little bit bigger and tagline a little bit smaller"): logo 156 → 192 px wide, tagline one
      step smaller at each width, both centred over the arch (and over the ribbon on a phone). Check: a static copy at
      1440 × 900, 1536 × 730 (no scroll), 1024 × 768 and 375 × 812; then the live page. Merged as `a92ca5b` (#188); the live page passed at
      1440 × 900, 1536 × 730 (no scroll) and 375 × 812, 10 Dec 2026.

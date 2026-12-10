# The owner's changes of 9 Dec 2026: plan

**Asked** (the owner, in an app session, 9 Dec 2026): four changes, to be built **after** `docs/plans/changes-8dec.md`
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
- **One letterhead for both means one head on every admission letter**: with a letterhead uploaded, the letter no
  longer prints the institution's own name and address under it. If the designer's letterhead names neither Raiz
  Global nor Raiz Learning Centre, a parent's letter will not say which institution admitted the child (the receipts
  still do). Seen at the live check; if it matters, the owner asks the designer for one band per institution.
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

## After PR 1 merges: logo and letterhead (production data, no code)
- [ ] 6. **The files**: the letterhead (and the logo, to check it against the copy in the repository) from "Raiz
      Works" in Drive. On 9 Dec 2026 the agent's Drive search was refused by the session's permission check: the
      build session either has the Drive connector allowed or asks the owner to put the letterhead file in the
      session's folder. Cropped and sized as decided above, kept outside git (artwork, not code).
- [ ] 7. **Upload on screen 10** for Raiz Global and for Raiz Learning Centre: the same logo and the same letterhead,
      through the lock switch, on the live site in the agent's browser. The owner signs in as super admin in the
      browser pane (the agent never types a password); the agent does the rest.
- [ ] 8. **Live check** (screenshots looked at, the owner's rule of 3 Dec 2026): for each institution an admission
      letter, a receipt, a refund letter and the term statement; the letter's head as wide as the text and not
      blurred, the logo sharp beside the name on the receipt. Records: go-live B8's logos and letterheads ticked, status and journal.

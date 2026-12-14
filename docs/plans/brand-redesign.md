# Brand redesign: plan

**Asked** (the owner, in an app session, 13 Dec 2026, after reading the brand and design audit
`docs/design/brand-audit/index.html`): "Plan the entire correction based on the updated findings, I approve every
correction." Also: a change that is not only looks must reach the whole app; after it, test live, audit again and
finalise; then make sure that all new portals follow the same design philosophy, colours and alignment, packaged in
the project's docs. So the audit's **eight decisions and five steps are all approved** (ADR-044, requirements P2.13).

The findings were checked again with the updated Impeccable (4.13.11) on 13 Dec 2026: 0 findings in the source, the same
problem list. The look to build is the six sample pages (`docs/design/brand-audit/samples/`).

## What each correction touches

"Looks" changes only how a screen is drawn. "Whole app" changes a word, a rule of presentation or a behaviour, so it
reaches every screen, export, test and document that says it. No correction changes stored data, a fee rule, a
permission or the database: **no migration**.

| # | Correction | Kind | Reaches |
|---|---|---|---|
| 1 | Brand-book colours: purple `#743c9d`, green `#00ab7b`, yellow `#ffd43f`, deep purple `#361f53`; greys with a little purple; no fourth purple in the menu | Whole app | `globals.css`, the browser bar (`layout.tsx`), the charts, the printed documents (`lib/documents/pdf/brand.ts`), the token test, design-system, `PRODUCT.md` |
| 2 | Poppins on staff screens, in two weights (400 and 600), with equal-width figures | Whole app | `layout.tsx`, `globals.css`, a digits-only font file, every `font-medium`, the scale guard, the token test; replaces ADR-036 §10 (Q13 A) |
| 3 | Institution colours: Raiz Global green, Raiz Learning Centre purple, never by list position | Whole app | one helper (`lib/institutions.ts`), one mark (`InstitutionName`), dashboard charts, Submissions, Students, Fee accounts and its find box, Payments, Allocation, design-system's Charts → Colour |
| 4 | Sign-in: the brand's group photo, "Get Rooted with Raiz!", brand purple; the pupils also on a phone | Whole app (wording) | `AuthShell` (sign in, forgot, set password), `public/brand`, requirements, `filters.spec`, UAT |
| 5 | Sidebar: green root mark, yellow icon on the current page, thin ribbon at the foot | Looks | `StaffNav`, `public/brand/logo-deep.png` |
| 6 | Headings with a line instead of boxes; page title 24 px in deep purple | Looks | `Section`, `LockSection`, `ChartCard`, `PageHeader`, `Tabs`, every caller of `surface="boxed"` |
| 7 | "Fully paid" → **"Nothing due"** (what it counts and its address `payment=paid` stay) | Whole app | Fee accounts' tab, the export's file title and filter words, requirements, UAT, test titles |
| 8 | One name for what is owed today: **"Pending now"**, in the one dark tile; what is left is printed in each term | Whole app | Student fees, Collect fee, dashboard, requirements, UAT, e2e and unit tests. The printed receipt and statement keep "Pending" for a term, as screens use the paper's word |
| 9 | Receipt dialog: **"Cancel receipt"** instead of "Cancel"; **"Next student"** is the main button after a payment | Whole app | Student fees' dialog, the payments table's row for a carried-over payment ("Cancel payment"), e2e, UAT |
| 10 | Copy fees: "another institution", drawn as a button; "centre" leaves every message the user reads | Whole app | `CopyFees`, Divisions, Fee structure, messages in validators and workflows, UAT, e2e |
| 11 | An application shows its next step as one main button from the start | Whole app (flow of a screen) | `applications/[id]` header and page, `review` and `fees` e2e, requirements §4.4 |
| 12 | Collect fee: the father's name in the heading; a larger amount; "clears it" beside a term | Whole app (a read returns one more fact) | `owedFor`, the collect page, `CollectForm`, int test |
| 13 | Allocation: no greyed-out Allocate on every row; it appears once a division is chosen | Looks | `AllocateAction`, e2e |
| 14 | Submissions: institution mark, selected forms in a bar with Approve, an empty list that says why and offers to clear the filters | Looks | `Table`'s bulk bar, `EmptyState`, Submissions, Students, Fee accounts, Allocation |
| 15 | Dashboard: the waiting list under the admission figures, one scale for every share, one wide bar instead of the ring, "Pending now" the one dark tile, "Signed in as" gone | Looks | dashboard page, `ChartBar`, new `ChartShare`, `ChartRing` and `ringArcs` deleted, dashboard tests, design-system |
| 16 | "Awaiting division" is the one term (the dashboard and requirements already say it) | Docs | design-system's two places |
| 17 | Parent form: purple header with pupils and ribbon, yellow section labels that stay in view with "3 of 7" | Looks | `app/(public)`, `AdmissionForm`; the staff's Manual entry keeps the plain staff look |
| 18 | Parent form: answers kept on the phone until the form is sent | Whole app (behaviour) | `AdmissionForm` (parents only), requirements §4.1, standards (what is stored on a device), unit and e2e tests |
| 19 | Parent form: says where the letter and receipts go, which institution has which grades, "Same as mobile" beside its label, "a photo, or a PDF up to 2 MB" | Whole app (wording) | `AdmissionForm`, `DocumentUpload`, the mail's addresses checked against `lib/db/email.ts`, requirements, e2e |

## Decided here (technical)

- **Equal-width figures in Poppins**: a digits-only web font cut from `PoppinsTabular-*.ttf` (already in the repository for
  the PDFs) stands before Poppins in the staff screens' font list, limited to U+0030–0039. So every figure in every
  staff table, box and tile lines up with no class to remember. Inter is no longer loaded.
- **Two weights.** The brand prints Regular and SemiBold; the equal-width figures exist in those two. `font-medium` and
  `font-bold` are refused by the scale guard.
- **Printed documents take the same four colours.** The stored documents render on demand, so they all change together; that is
  allowed only now, while production holds test data that is wiped before go-live (ADR-035 §4's reasoning). No layout
  change, so no new template ids.
- **Green never carries text** (2.95:1 with white): it is for shapes beside a label.
- **The institution's colour comes from its name** (`startsWith("Raiz Global")` → green, else purple): the name is what
  every list already reads; a third institution would be purple until it is given a colour.
- **Answers on the phone**: `localStorage`, one draft, the typed answers only (never a file or the photo), removed when the form
  is sent, by "Start again", or after 7 days. Nothing is sent to the server before Submit. The staff's Manual entry keeps
  nothing: an office PC is shared.
- **Captures**: the owner's PC is short of memory, so each stage is built and photographed in GitHub Actions from a throwaway
  branch, and looked at here.

## Left out, with why

- **A contact number on the parent form** (audit P3): the school must say which number parents should call. Asked of the
  owner; the first answer (14 Dec 2026, "student phone number, if not father's") is about the family's numbers, so it is
  asked again, with the number on the letterhead and the banner as the suggestion.
- **"Learning Centre" in the logo for Raiz Global's parents** (audit P3): the designer's folder has no separate Raiz Global
  logo, so both institutions' parents see the one logo.
- **The dark logo and the purple: settled** (the owner, 14 Dec 2026: "You can take the logo from design"). `logo-deep.png`
  is the designer's own version on purple (the bag, the mug, the brand book's page 5): green mark, white "Raiz", green
  "Learning Centre", the mark's shape equal to the one in the Illustrator banner. The purple stays the brand book's
  `#743c9d`; the banner and the brochure print `#6e4098`, a difference nobody sees.

## Pull requests

Each merges and reaches the live site on its own. Tick a task in the commit that completes it.

### PR 1: the audit, this plan and the decisions (branch `claude/brand-redesign`)
- [x] 1.1 The audit report and samples, this plan, ADR-044, requirements P2.13, status, journal.

### PR 2: the look (corrections 1 to 6, 13, 14)
- [x] 2.1 Tokens, fonts, two weights, guards and their tests.
- [x] 2.2 Sidebar, sign-in, institution colours and mark.
- [x] 2.3 Sections, locks, tabs, page header, bulk bar, empty lists.
- [x] 2.4 Printed documents' colours; design-system, `PRODUCT.md`, requirements, UAT.
- Check: unit, int and e2e green; every staff screen looked at at 1440 and 375 px; axe clean; no sideways scroll.

### PR 3: words and next steps (corrections 7 to 12)
- [x] 3.1 "Nothing due", "Pending now" and the dark tile, what is left per term.
- [x] 3.2 Receipt dialog, Collect fee, the application's next step, "institution".
- [x] 3.3 Requirements, UAT, tests.
- Check: as PR 2, plus the Fee accounts export's title read in CSV, Excel and PDF.

### PR 4: the dashboard (corrections 15, 16)
- [x] 4.1 Order, tiles, `ChartShare`, one scale; `ChartRing` deleted.
- Check: as PR 2, for an officer, a coordinator, an accountant and the super admin.

### PR 5: the parent form (corrections 17 to 19)
- [x] 5.1 Header, labels, progress, the four lines of wording.
- [x] 5.2 Answers kept until sent.
- Check: as PR 2 at 375 px first; the draft survives a reload, is gone after sending, and never holds a file.

### PR 6: finalise
- [x] 6.1 Live check: every changed screen on the live site, desktop and phone.
- [x] 6.2 The audit again with the same two methods, beside 14 / 28, 25 / 40 and 18 / 20; what it finds is fixed.
- [x] 6.3 The design rules packaged for every new portal: `docs/design-system.md` (philosophy, colours, type, shapes, voice,
  institution identity, the new portal checklist), `DESIGN.md` at the root pointing to it for design tools, `PRODUCT.md`,
  `CLAUDE.md`, `docs/blueprint.md`; every rule a program can check is in a guard that fails the build.

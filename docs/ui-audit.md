# UI audit, admission portal (18 Nov 2026)

Step 1 of the UI and design work: what the portal looks like today, measured, before a design direction is chosen.
Facts and screenshots only; nothing here changes the app. The outline of the whole design work is in `docs/status.md`
→ In progress.

## How it was measured

- **Build:** `origin/main` at `7157c47` (after PR #21), production build (`pnpm build && pnpm start`), local Supabase
  with `supabase/seed.sql` plus the fictional records the e2e suite creates (names such as "E2E mwmhsjrk Students B
  10"). Signed in as the local super admin.
- **Screens:** 23 routes, every Phase 1 screen except `/lock-demo` and `/apply/done`, each at 1440 × 900 and 375 × 812,
  full page.
- **Per page:** the computed font, the share of visible text at each size, the WCAG contrast of every visible text
  node against its background, the page width (sideways scrolling), and axe-core 4.14 (WCAG 2.0–2.2 A and AA, best
  practice; desktop).
- **Code:** a scan of `app/` and `components/` against Vercel's Web Interface Guidelines; keyboard focus checked with
  Playwright on `/login` and `/apply`.
- **Not covered:** the PDFs as printed (letter, cards), a screen reader pass, real phones, performance, dark mode (not
  used), Arabic.

Screenshots (all 46): branch `pr-assets`, folder
[`ui-audit/`](https://github.com/jaferpilakkal/raiz-erp/tree/pr-assets/ui-audit). File names are
`<nn>-<screen>-desktop.png` and `-mobile.png`; `report.json` there holds every number below, page by page.

| Dashboard                                                                                                               | Review (screen 5)                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| ![dashboard](https://github.com/jaferpilakkal/raiz-erp/blob/pr-assets/ui-audit/10-dashboard-desktop.png?raw=true)       | ![review](https://github.com/jaferpilakkal/raiz-erp/blob/pr-assets/ui-audit/13-review-submitted-desktop.png?raw=true)           |
| **Parent form**                                                                                                         | **Dashboard at 375 px**                                                                                                         |
| ![apply](https://github.com/jaferpilakkal/raiz-erp/blob/pr-assets/ui-audit/04-apply-desktop.png?raw=true)               | ![dashboard on a phone](https://github.com/jaferpilakkal/raiz-erp/blob/pr-assets/ui-audit/10-dashboard-mobile.png?raw=true)     |

## Verdict

The structure is sound: the screens follow the wireframe, every input has a label, radio questions are fieldsets, the
lock switch is a real switch with a name, and refusals take focus. What is missing is the whole visual layer. There is
no design system, so each screen was styled by hand in greyscale. Six root causes explain nearly everything; fixing
them once lifts every screen, including the portals still to come.

## Root causes

1. **The intended font never loads: every screen renders in Times New Roman.** `app/layout.tsx:6` loads Geist as
   `--font-geist-sans`, but `app/globals.css:10` sets `--font-sans: var(--font-sans)`, which refers to itself. The
   browser drops the circular value (computed `--font-sans` is empty) and falls back to its default serif. Measured
   body font on all 23 screens: "Times New Roman". The repair is one line; which font to use is a design decision.
2. **No colour system.** `globals.css` holds shadcn's default palette with zero chroma: no hue at all, no brand colour.
   The code uses about 200 raw palette classes (`text-neutral-500` ×64, `text-neutral-600` ×32, yellow, green and red
   for tags) against about 30 semantic ones (`bg-primary`, `text-muted-foreground`, …). Colour means different things
   on different screens: the review header shows the status in the same grey pill as the institution and the type;
   Submissions shows status as plain text; Students colours "Approved" and "Active" the same green and "Withdrawn"
   yellow; Checks use yellow for "Not given" and green for "None".
3. **No component library in use.** `components/ui/button.tsx` (the shadcn Button, with focus and hover states) is
   imported nowhere. Instead there are 17 hand-written `<button>`s, 23 `rounded border px-… py-…` buttons and links,
   11 `bg-black` primary buttons and two input styles: `components/Field.tsx:3` (`rounded border px-2 py-1`, staff
   screens) and `components/AdmissionForm.tsx:7` (`border-neutral-400 px-3 py-2 text-base`, parent form). The whole UI
   has 6 `hover:` styles. Tables use `p-1` cells (86 of them) with no hover or zebra rows.
4. **Small, flat type.** Across the 23 desktop screens, 71% of the text is 14 px, 18% is 12 px and 4% is 10–11 px;
   only 5% is 16 px. Labels and helper text are 12 px grey; headings are 20–24 px bold. The share under 14 px is
   highest on Review (47%), Letter (66%) and Cards (67%). Staff inputs are 14 px, which makes an iPhone zoom in on
   focus; the parent form's are 16 px and do not.
5. **No app shell.** The staff header (`app/(staff)/layout.tsx:11`) is a row of plain links: no logo, no mark on the
   current page, no institution or year context, and at 375 px it wraps to three lines with no menu. Content width
   is not consistent: Dashboard, Divisions, Review and Students fill the window (1440 px) while Submissions and the
   masters stop at 1152 px (`max-w-6xl`). Short pages leave half the screen empty below the content.
6. **The wireframe's sketch style was built literally.** Wireframe v1.0 is drawn in greys at 10–13 px, as a wireframe
   should be, and the build copied that look. CLAUDE.md makes the wireframe the UI source of truth but does not say
   whether that covers visual style. A recorded decision is needed: the wireframe governs screens, fields, actions and
   their order; the look comes from the design system.

## Accessibility (WCAG 2.2 AA)

| Finding                                                                                                   | Where                              | Criterion                       |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------- |
| Focus ring is the browser's 1 px ring tinted 50% light grey (`outline-ring/50`): barely visible on white  | every control                      | 2.4.7 Focus visible (at risk)   |
| Input borders: staff inputs `#e5e5e5` on white ≈ 1.2:1; parent form `#a1a1a1` ≈ 2.6:1 (3:1 needed)       | every input                        | 1.4.11 Non-text contrast (fail) |
| No `<main>` landmark; content outside landmarks; two unnamed `<nav>`s (header and tabs); no skip link      | 18 of 18 staff screens (axe)       | best practice / 2.4.1           |
| One 12 px label at 4.35:1 (4.5:1 needed)                                                                  | Masters                            | 1.4.3 Contrast (fail)           |
| Three controls smaller than 24 × 24 px                                                                    | Masters → Staff access             | 2.5.8 Target size (fail)        |
| Disabled "Letter" tab at 2.58:1                                                                           | Review before approval             | exempt (inactive control)       |

Already right, keep it: every input labelled, radio questions as fieldsets, the lock switch as `role="switch"` with a
name, refusals in `role="alert"` that take focus, `aria-current` on tabs, 16 px inputs on the parent form.

## On a phone (375 px)

- **Sideways scrolling:** Dashboard is 409 px wide and Submissions 589 px; their tables are not in a scroll container.
  The other 21 screens fit.
- The staff header takes three lines; the dashboard table squeezes names onto four lines each.
- The parent form fits (an e2e test checks this), but it is 3,255 px long with six sections and one button at the end.

## Screen by screen

Beyond the root causes above.

| Screen                    | Route                         | Notes                                                                                                                                                                                                  |
| ------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 Login, password screens | `/login`, `/forgot-password`  | A 196 px column alone in a blank page; "RAIZ ERP" in bold serif is the only branding; input borders almost invisible.                                                                                 |
| 3 Admission form          | `/apply`                      | Good structure, clear labels and hints. No school name or logo banner for parents; the native file picker ("Choose File · No file chosen"); section titles are 14 px legends; no sense of length.   |
| 2 Dashboard               | `/dashboard`                  | Counters use 12 px labels and no colour for state; table rows 29 px with small "Open" buttons; empty space below.                                                                                    |
| 4 Submissions             | `/submissions`                | Status is plain text; two row-button styles (black "Review", outlined "Open") with no visible reason; native selects for filters.                                                                    |
| 5 Review                  | `/applications/[id]`          | Clear two-column layout. Labels 12 px grey against 14 px values; a card of empty fields shows a column of "—"; the 🔒 emoji renders differently per OS; status pill grey like the others.           |
| 6 Fees                    | `…/fees`                      | Amounts carry no "AED" in the tables (only in some headings); explanations are 12 px grey paragraphs.                                                                                                  |
| 7 Letter                  | `…/letter`                    | The preview mirrors the paper form (10–11 px labels); the side panel is plain.                                                                                                                         |
| 8 Divisions               | `/divisions`                  | Opens on the first grade (PRE-KG) even when it is empty; "+ New division" is a bare disclosure triangle; empty states are one grey sentence; wide gaps between table columns.                         |
| 9 ID and OT card          | `/divisions/[id]/cards`       | Previews in dashed outlines with 10 px labels, no logo, no colour.                                                                                                                                     |
| 12 Students               | `/students`                   | The only list with coloured status chips, but the colours do not match their meaning elsewhere (see root cause 2).                                                                                    |
| 10, 11 Masters            | `/masters/…`, `/masters/fees` | Readable; the fee rules sit in a dense definition list; "AED per grade" appears only in the heading.                                                                                                  |

## The PDFs (a separate track)

The admission letter and both cards are drawn by `@react-pdf/renderer` in Helvetica at 6.5–13 pt with their own
colours (`lib/documents/pdf/`). Only the letter prints the institution's logo; the cards print none. They do not use
the web styles, so they need their own pass with the same brand colours and font, and were not screenshotted here.

## What the next step needs

- From Raiz: the logo (SVG if possible), brand colours, any fonts, and one existing printed item (prospectus, letter,
  website), and whether Raiz Buds and Raiz Junior Scholar have their own look.
- From the owner: the decision in root cause 6, to be recorded as an ADR.
- Then: two or three directions mocked on Login, the parent form, Submissions and Review; one is chosen and becomes
  the design system (tokens, components, `docs/design-system.md`).

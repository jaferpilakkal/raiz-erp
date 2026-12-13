# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Raiz runs two institutions in Abu Dhabi (Raiz Global and Raiz Learning Centre). Five kinds of people use the product.

| Who                  | Portal                                                 | How often                                                                      | Where                   | Their job on it                                                                 |
| -------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------- |
| Parent               | Admission (the public form, no sign-in)                | Once per child per year                                                        | A phone                 | Fill in and send the admission form                                             |
| Admission Officer    | Admission; fee accounts until a student has a division | Daily in the admission season, lists of forms in one sitting                   | A desktop in the office | Review each form, verify the sibling, price it, approve it                      |
| Academic Coordinator | Admission (allocation, divisions, students)            | In bursts: before the year starts and when a student joins                     | A desktop               | Give each approved student a division, print the ID and OT cards                |
| Accountant           | Fee collection                                         | Every working day, about forty payments a day, a parent waiting at the counter | A desktop               | Find the student, take the payment, print the receipt, check the day's payments |
| Super Admin          | Both, plus settings                                    | Now and then: set-up once a year, staff, oversight                             | A desktop               | Masters, the fee structure, staff access, refunds and cancelled receipts        |

Staff work on desktops (the owner's own screen is set to 125% scaling). The parent form is used on phones.

## Product Purpose

A school ERP for Raiz. Release 1 is two portals that go live together: **Admission** (form, review, approval with the
admission letter, division with the ID and OT cards) and **Fee collection** (fee accounts, payments with receipts,
refunds, the payments log). Seven more portals follow on the same parts. It replaces the sheets the school works
from today (the admission form's responses, the fee sheet). Success for the screens: values shown as words and money,
lists of twenty rows, one way to do each thing, help that appears when it is needed.

## Operating Context

- The staff portal is an **Operate** surface: lists of twenty rows, records, short forms, settings. Staff keep it open
  all day beside the phone and the till.
- Money is whole dirhams ("AED 2,700"). Every figure matches the client's fee sheet. Receipts, letters and cards are
  printed from it; the printed documents have their own design (ADR-035) and are not part of the screens' design.
- Saved data is shown read-only behind a small unlabelled lock switch; the word "edit" never appears.

## Capabilities and Constraints

- Next.js, Tailwind CSS, native form controls restyled, Radix only for tooltip, popover and toast (ADR-037).
- What is on each screen (fields, options, actions, order) comes from the agreed wireframes; the design system
  decides how it looks (ADR-018, ADR-044): `docs/design-system.md`. The plan in force: `docs/plans/brand-redesign.md`.
- Two densities: dense for staff (12 and 13 px text, 32 and 36 px controls, 36 px table rows), comfortable for the
  parent form and sign-in (16 px text, 44 px controls).

## Brand Commitments

- **Register: a dense, calm, daily-use admin tool.** It should read like **Linear, Stripe Dashboard, Vercel and
  Notion's admin**: quiet, exact, quick to scan, the same everywhere.
- **It must not be** bold, distinctive or marketing-style: no hero type, no gradients, no decorative cards, no colour
  for its own sake, no motion that makes a task slower. A reviewer should not ask it to be more expressive.
- The brand sits in the frame and the type, not in the working area (ADR-044): the brand book's purple `#743c9d` for
  the one primary action, links and part labels; the deep purple `#361f53` menu with the green root mark; green for
  Raiz Global and purple for Raiz Learning Centre, always beside the name; yellow `#ffd43f` only on purple and on the
  parent form. Lines and space instead of boxes.
- Type: Poppins everywhere, Regular and SemiBold only; figures of one width on staff screens and printed documents.
- Voice: plain product words, sentence case, one term per concept (the glossary in the plan's §8).

## Evidence on Hand

- The audit of the current screens with measurements and 18 captures: `docs/ui-audit/` (start at `04-summary.md`).
- The agreed direction for the redesign: `docs/design/redesign/index.html`.
- Example data is fictional everywhere. Never use a real parent's or student's details.

## Product Principles

1. Values are shown as words and money ("Grade 3", "AED 2,700", "1 Dec 2026"), never as stored codes.
2. One way to do each thing, one name for each thing.
3. Help appears when it is needed (a hint, a tooltip, an inline error), not as sentences on the page.
4. A status is a dot and a word; colour means something or it is not used.
5. The redesign changes how the product looks and reads, never how it works.

## Accessibility & Inclusion

WCAG 2.2 AA: text 4.5:1, control edges and status dots 3:1, a visible focus ring, every action reachable by keyboard.
No staff or public page scrolls sideways at 375 px.

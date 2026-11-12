> **Historical record (design phase, 12 Nov 2026).** Superseded as the entry point by `CLAUDE.md` and `docs/status.md`; decisions now live in `docs/decisions.md` and `docs/requirements.md`. Do not update this file.

# RAIZ ERP — Phase 1 (Admission Portal) handoff — 12 Nov 2026

## Goal
Design Phase 1 of a school ERP for the client Raiz (UAE, AED): the Admission Portal only, from parent form to
enrolled student with ID card. 8 more portals follow (fee collection is next).

## Outcome
Wireframe finalized as v1.0, single self-contained HTML file, 15 screens with left-nav:
`C:\Users\jafer\OneDrive\Desktop\Projects\RAIZ ERP PROJECT\docs\wireframes\raiz-admission-wireframe.html`
Deferred (not Phase 1) items: `docs\deferred-items.md`. Client brief: `docs\initial client doc.pdf`.
Not a git repo. No code written yet.

Sources (Google, read via Drive/Sheets connectors, not the Docs-only connector):
- Doc "Raiz ERP Start" (id 1ylJPevOzAGopFCIg3SWRKBqFUMtAjLGPV8fbvvYxeRI): 3-step journey + org hierarchy
- Sheet "ADMISSION FORM 2027-2028 (Responses)" copy (id 1Ttoa4NPqrB_vGyESa0mogOKpVFutdXRfRYoUQ2ZLDG8): 45 form columns, letter template
- Sheet "FEE QUOTATIONS" (id 1SIOJBmgX0T1Dmrnc3ZH9nPnLZhKXDmyk5nkxafx4Of4): current fees, re-registration and sibling rates, transport zones

## Journey
Step 1 parent submits form (no enquiry stage) -> Step 2 admission officer reviews, verifies sibling, sets admission
number, approves -> admission letter auto-generated -> Step 3 academic coordinator allocates division -> ID + OT cards
auto-generated -> Enrolled. Statuses: Submitted, Needs info, Approved, Enrolled, Rejected, Withdrawn.

## Key decisions (full log on wireframe screen 13)
- Org: Institution -> Program -> Grade -> Division -> Student. Programs are a global catalogue linked many-to-many to
  institutions, no shared/specific flag. Today: Raiz Global runs Raiz Buds (PRE-KG, KG-1, KG-2); Raiz Learning Centre
  runs Raiz Junior Scholar (GRADE-1..9).
- Staff: one role per person; officers/coordinators get one institution by default, super admin can add more; combined
  dashboard. Sibling lookup searches all institutions (minimal fields).
- Student (lifelong, admission number for life) is separate from Enrolment (per academic year) so next year's
  promotion adds a row instead of overwriting.
- Admission number manual: re-registration keeps old number; new gets next free RZ-2027-NNN suggested; duplicates blocked.
- Re-registration this year = same full form, admission type "re-registration" (whole school re-registers; no legacy
  import). Promotion from AY 2028-29 is deferred.
- Fees belong to institution + academic year. Tuition = one annual figure per grade, new vs re-registration
  (KG 6000/6000, G1-6 6500/6000, G7-9 6800/6300). Terms 30/40/30 over 10 months (3+4+3); T1, T2 rounded, T3 = remainder.
- Registration fee (= admission fee, AED 200) for new admissions only, 0 for re-registration.
- Discounts reduce tuition only. Sibling 10% when an elder sibling is active at any Raiz institution (parent declares,
  officer verifies). Officer discount: typed reason + percent and/or flat; percents ADD (10%+5%=15%, "for now"); flat
  comes off tuition split 30/40/30. No cap, no second approval.
- Transport optional, one price per area x 10 months: Baniyas 330, Al Wathba 380, Shawamekh 380, Shamkha 480,
  Al Falah 480, Riyad City 480, MBZ/Shabiya 480, Samha/Shahama 650.
- Custom fee types: super admin adds per institution as a new column; one-time or monthly (x10); all students in a
  grade or selected students only.
- Per-student fees: each student has their OWN COPY of fee lines; any line (incl. tuition) can be changed, removed or
  added; changing one student never affects another; unchanged lines follow the structure until approval.
- Fee structure changes apply to forms not yet approved, except lines changed for that student.
- Letter: current template layout, ONE fee column with final figures, registration 0 for re-reg; names EVERY discount
  applied ("Sibling discount: 10% on tuition fee", "<typed name> discount: 5% + AED 100 on tuition fee"); no discount,
  no line. Changed amounts print plainly. Whole dirhams, no fils, everywhere.
- OT card = parent card: student name, class, parent name, area, QR. QR on both cards = admission number only.
- UI rule: everything changeable but shown read-only behind a small unlabelled lock switch; never the word "edit";
  confirm once, logged, relocks on save/leave. Approve/allocate/verify/status changes stay normal actions.
- Example data in the wireframe is fictional (Aisha Rahman, G7 re-reg + sibling + Staff child 5% + AED 100, uniform
  set to 0, robotics club example fee -> total 9,655). Never use real parent data from the response sheet.

## Verified
- Fee rule reproduces all 7 tuition cases in FEE QUOTATIONS exactly.
- All wireframe figures consistent (fee list, yearly breakdown, letter, student list = 9,655).
- No "edit" wording in UI labels; no input boxes inside locked sections.

## Not verified / assumptions (screen 13)
- Lock switch visual look not checked at full size (preview pane too small).
- "New forms" = any form not yet approved; halves round up; coordinators can unlock details and divisions but not
  fees/discounts/masters; term months Apr-Jun, Sep-Dec, Jan-Mar; status change stays a normal action.

## Next steps
1. Client review of v1.0 wireframe; resolve any assumption they reject.
2. Choose tech stack, then build in the 8 slices on screen 13 (masters first; "done means" column defines acceptance).
3. Fee collection portal next: start from docs\deferred-items.md (VAT 5% on receipts, collection at admission,
  monthly transport opt-out, fee changes after payments, discounts on invoices/receipts).

## Working style with this user
Confirm understanding and ask questions before design changes; change lists arrive numbered and may reverse earlier
calls; keep deferred items out of the current phase; match fee sheets exactly.

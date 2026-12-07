# The owner's changes of 7 Dec 2026: plan

**Asked** (the owner, in an app session, 7 Dec 2026): nine changes to the admission form, the fees and the
divisions. The understanding and this plan were shown to the owner, who answered every question (below) and approved
it, word for word: "Approve, start". Sources: requirements §4.2, §4.5, §4.8, P2.3, P2.4 (each "owner, 7 Dec 2026"),
the decision logs of both wireframes (screen 13, F9), ADR-038, data-model §11. Four PRs, in this order, each merged
before the next starts; tick a task in the commit that completes it. The autopilot is paused (issue #52 closed) until
PR 4 merges.

## The owner's answers (7 Dec 2026)
1. The review page on both the parent's form and staff manual entry.
2. Documents: photo or PDF, 2 MB each, up to two files per document (the camera takes front and back), joined into
   one PDF when saved; photos shrunk on the phone to fit ("it is very parents friendly"); the student photo too.
3. Staff: "B, view and add": documents shown and added or replaced behind the 🔒 on screens 5 and 12, as the photo.
4. A month's own figure, for any fee including tuition, per student in Fee accounts (F2); the default stays one
   amount every month (tuition its 30/40/30 shares); an empty box is back to the usual figure.
5. and 6. Monthly fees' months and one-time fees' term chosen when added: Settings (a new fee type), F2's Add fee and
   (asked later) screen 6's Add fee.
7. A new or changed fee type reaches forms not yet approved only; existing fee types' months and term can be changed.
8. Divisions: All institutions / All grades lists every division; the queue, Allocate and New division need one grade.
9. Two buttons on the division record: Print ID cards, Print OT cards.

## Decided here (technical, recorded in ADR-038)
- A month's figure is an array column on the line, not a table; fee types carry `month_mask` and `term`; documents are
  four path columns on `application` and `student` with buckets `documents` and `uploads`; files go up as chosen
  (Vercel's 4.5 MB body cap), joined with pdf-lib (new dependency).
- "Same as mobile" keeps the WhatsApp box visible, filled with the mobile and read-only; the server stores the mobile
  as the WhatsApp whatever the box sends.
- The review page is the same form hidden, not a second form: nothing typed is lost by Change.

## PR 1 — Same as mobile, the review page (branch `claude/owner-form-review`)
- [x] 1. Records: decision logs, requirements, ADR-038, data-model §11, this plan.
- [ ] 2. "Same as mobile" for the student, father and mother: validator (`fatherWhatsappSame`, `motherWhatsappSame`
  as the student's), the box mirrors the mobile and is read-only while ticked. Check: unit tests of the validator
  (ticked → the mobile stored; unticked → own number), e2e: tick, the box shows the mobile and refuses typing.
- [ ] 3. Review page on `AdmissionForm` (parent and manual): Review checks the form, shows every section's answers
  with Change, then "Confirm and submit" (parent) or "Confirm and save" (staff). Check: e2e helpers go through Review;
  an e2e changes a section from the review and sees the new value; no "edit" in the UI (the guard test).

## PR 2 — Divisions: All filters, two print buttons
- [ ] 4. `divisionScreen` takes `all` for institution and grade (scoped to the user's institutions); the list shows
  Institution and Grade; the queue, Allocate and New division appear only with one grade chosen. Check: integration
  of the scope (an officer of one institution never sees the other's); e2e of the All view.
- [ ] 5. The division record: Print ID cards and Print OT cards (`/api/divisions/[id]/cards/id|ot`), a quiet
  "View cards" link to screen 9. Check: e2e opens both PDFs.

## PR 3 — Fees: a month's figure, fee-type months and terms, Add fee's months and term
- [ ] 6. Migration (drizzle + hand SQL): `fee_type.month_mask`, `fee_type.term` (existing one-time types Term 1),
  `fee_plan_line.month_amounts`, with their checks. Check: `pnpm db:reset`; integration inserts that break each check
  are refused.
- [ ] 7. Engine: `FeeTypeRate.months/term`, `PlanDiff.monthAmounts`, a month's figure in terms, year, `monthlyIn`,
  `tuitionTerms`, `monthFigures`. Check: every golden unchanged; unit: a tuition month changed (the term moves by the
  difference, the others keep their shares), a transport month changed, an unticked month with a figure counts 0, a
  fee type Sep–Mar, a one-time type in Term 2.
- [ ] 8. `fee-plan.ts`: rows carry month figures; `withJoin` combines months and term; added rows keep their chosen
  ones; `repriceInput` keeps transport and one-off figures and drops the others; `changeSummary` names a month's
  change. Check: unit tests of each.
- [ ] 9. F2: per-month figure boxes behind the switch (placeholder the usual figure, empty = usual), Add fee's months
  or term (current month to March / current term at first). Check: integration of `saveFeeLines` (figures saved,
  all-empty stores null, a payment needs a reason, term totals and the statement follow); e2e.
- [ ] 10. Screen 6 Add fee's months or term (the fee type's own at first). Check: integration of `saveFees` with an
  added monthly fee Sep–Mar and a one-time fee in Term 2, then approval freezes them combined with the join.
- [ ] 11. Settings → Fee structure: a new fee type with months or term, All grades or chosen grades, one amount, in
  one transaction; existing types' months and term changeable behind the switch; the view says "Monthly, Sep–Mar" or
  "One-time, Term 2". Check: integration (rows written for the chosen grades only; another institution's grade
  refused; a change reaches an unapproved form and not an approved one); e2e.
- [ ] 12. `db-push` after merge; live check.

## PR 4 — Documents
- [ ] 13. Migration: the four `*_doc_path` columns on `application` and `student`; buckets `documents` (PDF, 5 MB)
  and `uploads` (JPEG/PDF, 2 MB), private, no policies. Check: `pnpm db:reset`; the RLS guard test still passes.
- [ ] 14. Upload on choose: public action (zod → rate limit → workflow) that checks bytes, re-encodes photos, refuses
  a PDF over 2 MB, encrypted or not a PDF, returns a token; the browser shrinks photos (documents and the student
  photo) before sending. Check: unit tests of the checks; integration of the staging workflow.
- [ ] 15. Submit joins each document's parts into one PDF (pdf-lib), stores it, deletes the parts after commit;
  approval copies the paths; re-registration keeps the student's when blank; retention deletes a rejected form's and
  sweeps parts older than 24 hours. Check: integration of each.
- [ ] 16. Staff: Documents section behind the 🔒 on screen 5 (while the form is open; the old file deleted) and
  screen 12 (the old file kept); open by signed URL. Check: integration (scope, replace), e2e.
- [ ] 17. `docs/architecture.md` (the buckets, the upload path, pdf-lib); `db-push` after merge; live check; issue #52
  reopened.

## Definition of done (each PR)
`pnpm typecheck`, `pnpm lint`, `pnpm test`; `pnpm test:int` and `pnpm e2e` in CI; Codex's gate; status and journal.

## Not in this plan
Email of the documents to the school, scanning or OCR of an Emirates ID, a document list beyond the four (deferred
items if ever asked).

# Agents

All instructions for coding agents in this repository (Claude Code, Codex, Antigravity or any other) live in
[CLAUDE.md](CLAUDE.md). Read it first, then `docs/status.md`, then the document for the area you are touching.
The one agent-specific part is below: Codex reads it when it reviews a pull request (ADR-016).

## Code Review Rules

Review the change against CLAUDE.md ("Product rules" and "Engineering rules") and `docs/standards.md`. Lint, types,
formatting and test results are CI's job; do not report them.

What the change is meant to do: the PR description (its claims and evidence), the PR's entry in `docs/journal.md`
(request, plan, earlier review rounds and how each finding was settled), the milestone's "Done means" in
`docs/roadmap.md`, and, for a screen, its section of `docs/requirements.md`. Report a change that does less than its
plan or the "Done means" claims, or more than the wireframe draws. Do not raise again a finding the journal records
as settled, unless the new commits reopen it.

### Server, authorization and data

- Every server action and mutating route handler validates with zod, calls `authorize()` (role and institution scope)
  and then one workflow function. A missing or weakened `authorize()`, a query that can reach another institution's
  rows, database access from the browser, an RLS policy, grant or exposed schema, or a secret in code is a security
  finding.
- Multi-step writes to audited tables run inside `withActor(userId, tx => …)`; a write outside it loses the audit
  trail. Schema changes arrive only as new files in `supabase/migrations/`; an applied migration never changes.
- Example data is fictional. Real names, Emirates IDs or phone numbers in code, tests, seeds or docs are a finding.

### Money, records and wording

- Money is a whole number of AED: no floats, no fils, halves round up, tuition term 3 takes the remainder. The one
  exception is the VAT split on a receipt, credit note or refund letter (ADR-025): integer fils, never floats. That
  is the rule for fees; the books (ADR-042) and payroll keep integer fils throughout, never floats (CLAUDE.md). A
  change to the expected figures in the fee golden tests is a finding unless the PR says the client's fee sheet
  changed.
- Saved sections are read-only records behind the 🔒 switch; the word "edit" (Edit, editable, edit mode) must not
  appear in UI text, labels, routes or component names. Documents come from completing a step, never from a "generate"
  button. Grade, division, fee plan and status belong to the enrolment (one academic year), not to the student.

### Tests and the gate itself

- New logic without a test that would fail without it, or a test deleted, skipped or loosened to make CI pass, is a
  finding.
- A change to `.github/`, the merge gate (`scripts/codex-gate.ts`), the git hooks, this section or CLAUDE.md's rules:
  point it out so the owner reads it.

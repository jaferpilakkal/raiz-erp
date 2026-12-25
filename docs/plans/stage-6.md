# Stage 6: The documents

The last of the six stages of `docs/audits/data-relations-2026-12.md` §11. No migration, and no code but three small texts (task 6.5): the documents say what the
code does today. One pull request, branch `claude/s6-documents`, after stage 5's last one is in `main`.

Sources: the audit's §9 ("Documents against code", written 18 December 2026, before stages 1 to 5 were built) and its item DR-61; the
documents and the code as they are on 25 December 2026. No line of `docs/audits/agreed-2026-12.md` and no drawn screen belongs to this stage.

**Goal.** Whoever builds on these documents, a person or an agent, is not misled by a sentence that was true once.

## The rule for each kind of document
- **What describes today** (`CLAUDE.md`, `docs/data-model.md`, `docs/blueprint.md`, `docs/remaining-portals.md`): the wrong words are
  replaced, nothing else around them.
- **What records a decision or a day** (an accepted ADR, the plan of a finished milestone, the journal, dated status entries): never
  rewritten. Where it misleads, a short dated note stands under it.
- A rule of the product is not changed here. Where a document and the code disagree on a rule, the owner's recorded answer decides which
  is wrong; none of the rows below needed a new one.

## Tasks
- [x] **6.1 The audit's list** (DR-61, §9). Its 69 statements read again against today's code: 25 were put right by stages 1 to 5, 36
  are corrected, 8 are records and get a note. Files: `CLAUDE.md`, `docs/data-model.md`, `docs/blueprint.md`,
  `docs/remaining-portals.md`, `docs/decisions.md`, `docs/plans/M18.md`. Check: each corrected sentence names a file and line of the code
  that proves it (the list is in the pull request), and a reader who did not write them finds each closed.
- [x] **6.2 The data model and the map against the code** (DR-61). `docs/data-model.md` once in full against `lib/db/schema/*` and the
  migrations' triggers, `CLAUDE.md`'s map against the folders: 31 more statements, and 15 met on the way, half of them cells that still called a built
  portal "drawn" or "new". Files: the same, and `docs/architecture.md`. Check: as 6.1; every one of the schema's tables is named in the data model.
- [x] **6.3 What stays open, in one place.** Four items of the audit wait for something that does not exist yet and move to
  `docs/deferred-items.md` with what brings them back: DR-12, DR-47, DR-48 and DR-74 (below). Check: the count below.
- [x] **6.4 The client's test and the go-live list** (added on 25 December 2026, while #374 waited for its review). `docs/runbooks/uat.md` still tested Admission and Fee
  collection alone, as they were on 19 December, and `docs/runbooks/go-live.md` still spoke of the go-live of those two; the whole project is handed
  over by 3 January 2027 (ADR-045). The 88 steps read against today's app and corrected; a section for each newer portal (the menu and Accounts, HR,
  Teachers, Transportation, the parents, re-registration and year end); in the go-live list the roles, the GitHub secret of Q41 and what each portal
  needs typed in after the wipe. Check: each label and figure proved by the code that shows it, read again by someone who wrote none of it.
- [x] **6.5 Three small texts of the app**, found while 6.4 was written, the stage's only code: the empty lists of Leave requests and of Transportation's
  Requests no longer say that the parents' login is still to come, and the row of a reversal in Accounts' Entries no longer says "Super admin only".
  Files: `app/(staff)/leave-requests/page.tsx`, `app/(staff)/transport/requests/page.tsx`, `lib/books/kinds.ts`. Test: `lib/books/__tests__/kinds.test.ts`.

## What stays out, and what brings it back
| Item | Waits for |
|---|---|
| DR-12: Accounts knows one "other institution" | a third institution with books |
| DR-47: who may write a fee plan before and after the first payment is a rule of the code, not of the database | Store, the next portal that would write fee lines |
| DR-48: Store needs keys that stay when a fee line is written again, and the client's rule for "paid" | Store |
| DR-74: an entry in Accounts for work done for the other institution | the first shared employee; designed with the owner (Q20) |

## The count
By script on 25 December 2026, over the audit's 82 items (DR-01 to DR-82): 74 stand in stages 1 to 5, each with its line in that stage's
audit; 3 were closed without work (DR-45, DR-70, DR-77); DR-61 is this stage; the 4 above are deferred. None stands nowhere.

**The closed check** (a reader who wrote none of it, 25 December 2026): the 131 added lines read against the code, all true; no decision's words
changed and no rule but the wording of the number series, which ADR-027 already had. Two numbers of this plan were wrong (75 for 74, and what the 15 were) and are corrected.

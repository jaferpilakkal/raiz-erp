# Roles per institution, fee collection by the officer, the institution admin: plan

**Asked** (the owner, 7 Dec 2026, in an app session; held until the redesign's critique closed, Q28 A, 22:35 UAE;
settled, never asked again): `docs/status.md` "Next" item 0. Plan written by PC run `pc-20261207T1915Z` on
`claude/roles-plan` (its own PR); the build on a new branch `claude/roles` cut from `main` once the plan has merged,
one PR, one migration (`db-push` after its merge, §11 step 5). Tick a task in the commit that completes it.

## The owner's decisions (7 Dec 2026)
1. **Several roles per person, given per institution** (examples: accountant in both; officer in one; accountant in
   one and officer in both). Super Admin stays global.
2. **Fee collection moves to the admission officer, for the whole year**: the "until a division" limit goes; the
   officer also gets carry overpaid and the payments log with its CSV, and sees every fee account in scope, withdrawn
   included. Overrides F9's decision log, requirements P2.1 and ADR-028.
3. **The accountant keeps** a read-only fees view (F1, F2, the term statement, the documents) plus the payments log
   and its CSV: no collect, no fee changes, no carry.
4. **Refund and cancel receipt** stay Super Admin (and institution admin, 5).
5. **A new role, institution admin**: all a Super Admin can do, within their institution: the admission and
   allocation work, refunds, cancels, the payments log, that institution's fee structure, receipt settings and class
   teachers. Shared setup (academic years, programs, grades, institution details) stays Super Admin. They invite staff
   and give any role, admin included, for their own institution only.
6. **Admin of both institutions = another Super Admin**: only Super Admins create Super Admins; the last Super Admin
   can never be removed or demoted.

## Decided here (technical; recorded in ADR-040 by task 1)
1. **Schema.** `staff_access` gets `role user_role not null` (backfilled from `user_profile.role`), its key becomes
   `(user_id, institution_id, role)`; the enum gains `institution_admin`; `user_profile.role` becomes nullable and is
   read only as "is Super Admin" (`= 'super_admin'`); new staff store null there. Additive only: no row deleted or
   rewritten beyond the backfill of the new column. Dropping `user_profile.role` for a boolean is a later cleanup
   (one-line pointer in `docs/deferred-items.md`).
2. **`AuthUser`** becomes `{ id, isActive, superAdmin, grants: { institutionId, role }[], institutionIds }`
   (`institutionIds`: every institution with a grant, kept so the lists' code reads as before). `authorize(user,
   action, scope)`: a Super Admin may everything; a scoped action needs a grant **at that institution** whose role has
   the action; a global action (`sibling.search`) needs it in any grant. `may(user, action)` (any grant, or Super
   Admin) replaces `can[user.role].has(…)` in pages, routes and the sidebar. `institutionsFor(user, action)` takes the
   action: officer in X and accountant in Y lists X's submissions only, and X and Y's fee accounts.
3. **Permission table** (`lib/authz`): `institution_admin` = every action but `masters.manage`, plus two new scoped
   ones also held by the Super Admin: `institution.settings` (fee structure, fee types, transport, copy fees, receipt
   settings, class teachers) and `staff.manage` (the Staff screen, within their institutions). `masters.manage` stays
   global and Super Admin only (years, programs, grades, institution details, new institution). The officer adds
   `fee.carry` and `payment.log`; the accountant keeps `fee.read` and `payment.log` only. `staffAccess.manage` is
   replaced by `staff.manage`.
4. **`collectionScope`** loses the officer's condition (approved, no division): every enrolment from approval on, in
   the institutions where the user has `fee.read`. The workflows' own `authorize` with the enrolment's institution
   decides collect, change, carry, refund and cancel.
5. **The Staff screen** (screen 10 "Staff", behind the 🔒 as today): one line per institution the actor may manage,
   with a tick per role (Institution Admin, Admission Officer, Academic Coordinator, Accountant), and above them a
   "Super Admin" tick shown to Super Admins only. Invite uses the same block. An institution admin sees and changes
   only the lines of their own institutions; a person's grants elsewhere are left as they are and not shown.
6. **The rules of a save** (`saveStaffAccess`, `inviteStaff`): only a Super Admin gives or takes Super Admin; Institution
   Admin ticked in every institution is refused ("Admin of every institution is a Super Admin") so that case is made
   only by a Super Admin, as Super Admin; the last active Super Admin is never demoted; nobody takes away their own
   Super Admin or their own admin of an institution (the existing self-demotion rule, widened); at least one role
   somewhere, or Super Admin.
7. **What each sees.** The sidebar shows a section when any grant allows it. The dashboard's "Signed in as" lists the
   roles ("admission officer, accountant"). Institution details on the Institutions page stay read-only for an
   institution admin (no 🔒), its Receipts box behind the 🔒 as today; Years, Programs and Grades are not in their
   Settings menu. F2 for a user who may only read (accountant) shows no 🔒, no Collect fee, no carry, refund or cancel;
   the officer sees Collect fee and carry, not refund or cancel.
8. **Seeds and scripts**: `supabase/seed.sql`, `scripts/ops/create-staff.ts`, the test helpers and fixtures write a
   role per `staff_access` row; the seed gains one institution admin (fictional) for the e2e.

## Tasks (branch `claude/roles`)
- [x] 1. Records: requirements P2.1 and §4 (staff and roles), §5's decision list ("the owner, 7 Dec 2026"), ADR-040
  (decisions above; ADR-028's officer limit marked replaced), F9's decision log and screen 13's (both wireframes,
  one line each), data-model (`staff_access.role`, the key, `user_profile.role` nullable), the deferred pointer.
  Check: `git grep -n "until.*division" docs/requirements.md` names no live officer limit; the guard test for "edit"
  still passes.
- [x] 2. Migration (drizzle-kit + hand SQL): `ALTER TYPE user_role ADD VALUE 'institution_admin'`; `staff_access.role`
  added, backfilled from `user_profile.role`, then not null; the primary key `(user_id, institution_id, role)`;
  `user_profile.role` drop not null. Seed, `create-staff`, test fixtures updated. Check: `pnpm db:reset` loads the
  seed; integration: a `staff_access` row without a role is refused, two roles at one institution are accepted, the
  backfill leaves every seeded staff member with the role they had; the audit trigger records a grant.
- [x] 3. `lib/authz` (tests first): `institution_admin`, the table of decision 3, `authorize` per grant, `may`,
  `institutionsFor(user, action)`; the ROLES ↔ enum test. Check: unit tests: officer of X collects in X, not in Y;
  accountant in X and officer in Y reads X and collects in Y; the accountant cannot collect, change or carry; the
  officer carries and reads the log, cannot refund or cancel; the institution admin refunds and cancels in their
  institution, not the other, and has no `masters.manage`; a Super Admin with no grants may everything.
- [x] 4. `loadAuthUser` reads the grants; every caller of `can[user.role]`, `user.role` and `institutionsFor` moves to
  `may` / `authorize` / `institutionsFor(user, action)` (pages, layout, the four CSV routes, `lib/db` lists,
  `collectionScope` per decision 4, `payments`, `documents/read`). Check: `git grep -n "can\[\|\.role\b"` over `app`,
  `lib`, `components` shows only `lib/authz` and the Staff screen; typecheck; integration: the officer sees an
  allocated and a withdrawn student's fees and collects for them, carries an overpayment, opens the payments log and
  its CSV; the accountant's collect, fee save and carry are refused; a mixed user's lists follow each grant.
- [x] 5. Settings for an institution admin (decision 3, 7): `institution.settings` on the fee-structure, fee-type,
  transport, copy-fees, receipt-settings and class-teacher actions, each authorized with the institution it writes;
  the masters layout lets in `masters.manage` or `institution.settings`; Years, Programs, Grades and the institution
  details' 🔒 need `masters.manage`; the institution pickers list only the actor's institutions. Check: integration:
  an institution admin's save in the other institution is refused for each workflow, years/programs/grades refused;
  e2e: the institution admin opens Fees, Receipts and Class teachers of their institution only.
- [x] 6. Staff screen and invite (decisions 5, 6): `RoleInstitutions` becomes the per-institution role ticks;
  `saveStaffAccess` and `inviteStaff` take grants and apply every rule of decision 6 in one transaction under
  `withActor`. Check: integration of each rule (an institution admin cannot give Super Admin, cannot touch the other
  institution's grants and leaves them intact, admin in every institution refused, the last Super Admin not demoted,
  no self-demotion, no empty save); e2e: a Super Admin gives a person officer in one institution and accountant in the
  other; an institution admin invites an officer for their institution.
- [x] 7. What each sees (decision 7): sidebar and dashboard from the grants; F2 read-only for a reader, Collect fee and
  carry for the officer, refund and cancel for admins. Check: e2e: the accountant sees F2 with no 🔒 and no Collect
  fee and opens the payments log; the officer collects for an allocated student and carries; the institution admin
  refunds in their institution; `accountant.spec.ts` and the officer's fee specs updated, nothing weakened.
- [x] 8. Definition of done (`docs/standards.md` §5): unit, integration, e2e, lint, typecheck; a
  `superpowers:code-reviewer` review (authorization, schema, money); CLAUDE.md map (`lib/authz` `may`), journal,
  status. Then the PR, and after its merge `db-push` (the one migration) and the live check: the Staff screen, one
  fee account as Super Admin, nothing written beyond Livecheck data (no staff, no settings changed).

## Not in this plan
- Real staff accounts and their roles: the owner's, at go-live (runbook step 9).
- Dropping `user_profile.role`: deferred (decision 1).
- Anything for the portals of next year (`docs/blueprint.md`).

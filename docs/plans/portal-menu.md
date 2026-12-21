# The portal menu: tiles after sign-in, and each portal with its own menu

The build plan of ADR-052. **What is on each screen** is `docs/wireframes/raiz-portal-menu-wireframe.html` v1.0 (screens N0
to N8), approved by the owner on 20 December 2026 (Q36: "Approve as drawn"); how it looks is `docs/design-system.md`. Two
pull requests into `main`, one after the other. Tick a task in the commit that completes it. A task's brackets name the
screen it builds.

**When.** After stage 1's sixteenth PR (`claude/s1-last-guards`) is merged, and before stage 2's PR 2. Not earlier: the
stage 1 session holds the lease and its work is merged first. This plan was written on 20 Dec 2026 with stage 1's PRs 13
to 16 still to merge; nothing of it is built yet.

**Goal.** After sign-in a login with more than one portal sees a page of tiles, one for each portal it may use. Inside a
portal the sidebar holds only that portal's links, under "All portals" and the portal's name, with My page under Me. Today's
one Dashboard becomes Admission's, Academics' and Fee collection's. No permission, table, migration or page address
changes; only the menu page and the three dashboards' addresses are new.

## What the owner will notice, in order

| PR | What changes |
|---|---|
| 1 | After sign-in: the page "Portals" with a tile for each portal. Inside a portal: only its links, "All portals" on top. Someone with one portal opens straight in it. Admission, Academics and Fee collection each open at an address of their own, which still shows today's shared Dashboard. The old Dashboard address leads to where the login lands |
| 2 | Admission, Academics and Fee collection each show their own dashboard: only what that portal is about |

The two are merged one right after the other; the owner is told the menu is finished after PR 2, not after PR 1.

## What the tests must find (from N0, N2 and N4, for what is built by the end of stage 1)

Transportation and My class have no tile until their stage builds them (N1, "Until every portal is built").

| Login | Tiles, in this order | After sign-in |
|---|---|---|
| Super admin | Admission, Academics, Fee collection, Accounts, HR, Settings; My page too when on the staff list | Portals |
| Institution admin | Admission, Academics, Fee collection, Accounts, HR, Settings, My page | Portals |
| Admission officer | Admission, Fee collection, My page | Portals |
| Academic coordinator | Academics, My page | Academics, no "All portals" |
| Accountant | Fee collection, Accounts, My page | Portals |
| HR | HR, My page | HR, no "All portals" |
| Teacher, or staff with no role | My page | My page |
| Accountant who is also HR | Fee collection, Accounts, HR, My page | Portals |

| Portal | Its links, in this order | Who sees which |
|---|---|---|
| Admission | Dashboard, Submissions, Students | Super admin, institution admin, admission officer: all three |
| Academics | Dashboard; **Classes**: Allocation, Divisions, Students; **From HR**: Appraisals | Super admin, institution admin, coordinator: Dashboard and Classes. From HR: the coordinator only |
| Fee collection | Dashboard, Fee accounts, Payments, Refund requests | The first three: super admin, institution admin, officer, accountant. Refund requests: not the officer |
| Accounts | Dashboard, Add, Entries, Day close, Money on its way, Owed & advances, Money accounts, Bank match & month close, Reports, Setup & categories; **From HR**: Salaries | Super admin, institution admin, accountant. From HR: the accountant only |
| HR | Dashboard, Staff, Leave, Salaries, Advances, Appraisals, Warnings, HR setup | Super admin, institution admin, HR |
| Settings | Masters, Fee structure | Super admin, institution admin |
| every portal | **Me**: My page | Everyone on the staff list |

## The order, and why
1. **The frame before the dashboards.** The frame decides where a login lands and which portal a page belongs to; the three
   dashboards are then three pages placed in it. The other way round, three dashboards would sit in the one long sidebar.
2. **After stage 1, before stage 2's PR 2.** Stage 2's PR 2 adds the Teachers group to the menu. It adds it once, to
   Academics' menu, instead of to a sidebar that is replaced days later.
3. **One writer of the frame.** No other branch changes `app/(staff)/layout.tsx` or `components/StaffNav.tsx` while these
   two PRs are open.

## Small gaps in the drawing, decided here (told to the owner, who may overrule)
1. **The heading "Classes"** (N4). N4 draws Academics' own links under the heading "Classes", while its text says no other
   name changes. Inside a portal called Academics a group called Academics would say the same thing twice, so the heading
   is built as drawn: "Classes".
2. **The numbers on N1 and N6.** They draw 4 on Admission and Submissions and 1 on Academics, and say nothing new is
   counted. Today only Refund requests carries a number. Built by the rule: a tile shows the sum of its links' numbers,
   so today only Fee collection can show one. A later stage that gives a link a number gets the tile's number with it.
3. **The date under the title** (N1, N3). Drawn on the menu page and on Fee collection's dashboard. Built on the menu page
   and on the three dashboards this plan makes. Accounts' and HR's dashboards stay as they are (N5).
4. **The titles of Accounts' and HR's first pages.** The links become "Dashboard" (N4). The pages keep their titles
   "Accounts dashboard" and "HR dashboard", since N5 says "as it is" and no page changes.
5. **A page that two portals list.** Students is in Admission and in Academics, and My page is under Me everywhere. The
   sidebar stays on the portal the person is in. Opened from outside (a saved link, a reload), Students shows the first
   portal of the person's that lists it, and My page shows "All portals" and Me alone.
6. **"Needs action" on N3.** N3 draws the waiting refund requests as a "Needs action" list; today they are the figure
   "Refund requests waiting" with its link. N3 also says the page is today's page, and N5 that each figure moves as it is.
   So the figure moves to Fee collection's dashboard unchanged, and no new list is built.
7. **Between PR 1 and PR 2** Admission, Academics and Fee collection each open at their own address, and all three show
   today's shared Dashboard, with the parts of the login's roles as today. PR 2 leaves each with its own part.

## Decided here (technical, recorded)
1. **One table, no I/O**: `lib/portals/index.ts`. Each portal has its name, its line on the tile, its icon, the rule that
   makes its tile, and its links, each with the `may()` check the layout uses today. Pure, like `lib/fees`: it reads
   `lib/authz` and nothing else. The layout, the menu page and the tests all read it. A later portal adds one entry.
2. **A tile is there** when the login may open one of the portal's own pages. A link that is a guest never makes a tile:
   Students in a portal whose other pages the login cannot open, and the two "From HR" lines. A "From HR" line shows only
   to a login without the HR tile, so the admins and HR open those pages in HR (N8).
3. **The menu page is `/portals`**, in a route group of its own, `app/(menu)/portals/`, with a small layout: the logo, the
   bell, the account menu, the ribbon. It is outside `app/(staff)` because it has no sidebar; no staff page moves.
4. **Where a login lands is decided in one place**: `landing(user)` in `lib/portals`. More than one portal: `/portals`;
   one: that portal's first link; none: `/my`. My page does not count as a portal (N2: the coordinator and HR have My page
   and still open straight in their portal). Sign-in, a new password, the site's root and the old `/dashboard` all go to
   `/portals`, and that page sends a login with one portal or none onwards. One hop more for them, one rule for all.
5. **Which portal a page is in** is worked out from its address by `portalOf(path, portals, last)`: the portal whose link
   is the longest start of the address; of several, the one shown last, else the first in tile order. The sidebar is a
   client component that stays mounted, so "last" is its own state. Shortcut: a reload forgets it; upgrade to a cookie
   only if the owner minds. **A tile never relies on "last"**: the menu page is outside the frame, so a tile opens a
   sidebar that has shown nothing yet. So the first link of every portal is an address no other portal lists, from PR 1
   on, and a test holds that (Codex on PR 301).
6. **The dashboards' addresses**: `/dashboard/admission`, `/dashboard/academics`, `/dashboard/fees`. Admission and Academics
   have no address of their own to open on, and `/fee-collection` is the fee accounts list. `/dashboard` itself answers
   with a redirect to `/portals`. **All of this is in PR 1**, where each of the three shows today's shared Dashboard; PR 2
   changes only what each shows.
7. **Who may open which dashboard** is today's rule, split: Admission's needs `application.review`, Academics'
   `enrolment.allocate`, Fee collection's `fee.read`. `dashboardData` gets the part to work out, so a page runs only its
   own queries.
8. **The numbers** come from one server function, `menuCounts(user)`, which today holds `pendingRefundRequests`. The
   layout and the menu page call it; the table says which link carries which number.

## Every pull request also
Not tasks of their own, but none is merged without them (`docs/standards.md` §5):
- `pnpm typecheck`, `lint`, `test`, `test:int` and the browser tests pass. On the PC commit with `VITEST_MAX_WORKERS=1`;
  the build, the browser tests and the captures run in CI or in the cloud.
- Each changed screen is photographed (`docs/design-system.md` → Checking a screen) and compared with its drawing, line
  by line. The comparison goes in the PR.
- Nothing in `lib/authz`, `lib/db/schema` or `supabase/migrations` changes. The PR says so, and the diff shows it.
- CLAUDE.md's map, status and journal.
- After the merge: the live check with pictures. No `db-push`: there is no migration.

## The pull requests

### PR 1 · The frame and the menu page (`claude/portal-menu-frame`)
No migration. **Test data:** none. **Existing screens:** the sidebar of every staff page; where every login lands.

- [x] **1.1 The table of portals** (N0, N4, N8). `PORTALS` in tile order: Admission, Academics, Fee collection, Accounts,
  HR, Settings, and My page. `portalsOf(user)` gives a login's portals with its links; `landing(user)`; `portalOf(path, …)`.
  Names as N4: "Dashboard" for Accounts' and HR's first link, the tiles "Admission" and "Fee collection", the heading
  "Classes", the two "From HR" lines. Files: `lib/portals/index.ts` (new). Test: `lib/portals/__tests__/portals.test.ts`
  (new): the two tables above, row for row, for each of the seven roles and the three two-role cases of N2; a super admin
  off the staff list has no My page tile; for every role the addresses in its menus are exactly those today's sidebar
  gives it, so nothing is lost and nothing is added; the first link of each portal is listed by no other portal, so a
  tile always opens in its own portal; the old names "Finance", "Admissions", "Accounts dashboard" and
  "HR dashboard" are in no menu.
- [x] **1.2 Every staff page belongs to a portal** (N3: "every page of the portal, and its address"). Test: the same file
  walks `app/(staff)/**/page.tsx` and finds a portal for each address for a super admin, a form's pages under Submissions
  included; a page added later without a portal fails here.
- [x] **1.3 The numbers** (N1, N8 question 3). `menuCounts(user)`; a tile's number is the sum of its links' numbers, and
  nothing is drawn for 0. Files: `lib/db/menu.ts` (new), `lib/portals/index.ts`. Test: `portals.test.ts`, the sum;
  `tests/int/refund.test.ts`, the count is the one the link shows today, per institution of the login.
- [x] **1.4 The sidebar inside a portal** (N3, N4). "All portals" on top for a login with more than one portal, the
  portal's name under it, only that portal's links with their headings, then Me with My page. The logo leads to
  `/portals`. Everything else as today: the bell, the ribbon, the account menu, the folding below 1024 px, the current
  link. Files: `app/(staff)/layout.tsx`, `components/StaffNav.tsx`. Test: `tests/e2e/portals.spec.ts` (new): the
  accountant in Fee collection sees four links and Me (N3); a super admin on Students stays in the portal they came from.
- [x] **1.5 The menu page** (N1, N2). The title "Portals", the date, the login's institutions, the tiles in order, each
  with its icon, name, line and yellow number. The bell and the account menu with Sign out. A login with one portal or
  none is sent onwards and never sees it. Files: `app/(menu)/layout.tsx` (new), `app/(menu)/portals/page.tsx` (new, the tile
  drawn in it: one use, no component), `components/StaffBell.tsx` (new: the bell and Sign out, for both frames),
  `components/StaffNav.tsx` (`AccountMenu` shared), `components/nav-icons.ts` (new), `components/Bell.tsx`. Test:
  `portals.spec.ts`: the tiles of a super admin, an institution admin, an officer and an accountant, in order; a pending
  refund request shows on Fee collection's tile and on its link, the same number; the coordinator, HR and a teacher who
  type `/portals` land in Academics, HR and My page; axe finds nothing.
- [x] **1.6 Where a login lands** (N0, N8 question 4). Sign-in, a new password and the site's root go to `/portals`.
  Files: `lib/actions/auth.ts`, `app/page.tsx`. Test: `tests/e2e/login.spec.ts`, each seeded role lands where the first
  table says; `tests/e2e/passwords.spec.ts`, after a new password too.
- [x] **1.7 The dashboards' addresses** (N5; decisions 5 and 6). `/dashboard/admission`, `/dashboard/academics` and
  `/dashboard/fees`, each opened by its portal's own right (decision 7) and each showing today's shared Dashboard, moved
  into one component and not rewritten. `/dashboard` goes to `/portals`. The three Dashboard links of the table, each
  action that refreshes the dashboard after a save, and each bell or "needs action" line that opens it, use the right
  one of the three. Files: `app/(staff)/dashboard/page.tsx`, `app/(staff)/dashboard/admission/page.tsx`,
  `academics/page.tsx` and `fees/page.tsx` (new), `components/dashboard/Dashboard.tsx` (new, today's page), `app/(staff)/dashboard/layout.tsx`
  (new: the template, which the guard on staff pages asks of every page), `lib/portals/refresh.ts` (new),
  `lib/actions/applications.ts`, `lib/actions/review.ts`, `lib/actions/divisions.ts`, `lib/actions/students.ts`. (No
  bell or "needs action" line opened the shared Dashboard: the three `lib` files first named here only import
  `lib/books/dashboard`.) Test: `lib/__tests__/guards.test.ts`, no
  code links to the bare `/dashboard` but the redirect; `portals.spec.ts`: an officer who presses Fee collection is in
  Fee collection's sidebar, and a super admin who presses Academics in Academics', each on its Dashboard link; a saved
  `/dashboard` link lands on Portals for an officer and in Academics for the coordinator; a login without the right is
  refused at each of the three; an approval is seen on Admission's dashboard at once. `tests/e2e/dashboard.spec.ts`,
  `admission.spec.ts`, `collect.spec.ts`, `divisions.spec.ts`, `accountant.spec.ts` and `money-back.spec.ts` use the new
  addresses.
- [x] **1.8 On a phone** (N6). The tiles two to a row at 375 px; inside a portal the Menu button, "All portals" its first
  line; a login with one portal has no such line. Files: the same. Test: `portals.spec.ts` at 375 px, no sideways scroll.
- [x] **1.9 The tests and the pictures that walk through the sidebar**. They open the portal first, and use the new
  names. Files: `tests/e2e/helpers.ts` (`signIn` waits for the menu page, a portal or My page; a helper that opens a
  portal), `tests/e2e/login.spec.ts`, `accountant.spec.ts`, `accounts.spec.ts`, `hr.spec.ts`, `roles-settings.spec.ts`,
  `money-back.spec.ts`, `review.spec.ts`, `fee-collection.spec.ts`, `filters.spec.ts`,
  `docs/ui-audit/tools/shots.mjs` (it reads the menu of each page), `docs/ui-audit/tools/hr.ts`,
  `docs/ui-audit/tools/books.ts`. Test: the whole browser suite green in CI; a captures run (`shots/portal-menu`) with the
  menu page of each role and one page of each portal, at 1440 and 375.
- [ ] **1.10 The documents**. `docs/design-system.md`: the sidebar paragraph and point 3 of the "New portal checklist" say it
  is built, and the tiles' icons join the icon list. CLAUDE.md's map (`lib/portals`, `app/(menu)/portals`),
  `docs/architecture.md`, a dated note on ADR-052 with the decisions above. One line of stage 2's plan on
  `claude/stage-2-plan`: PR 2 adds the Teachers group to Academics in `lib/portals`, as T1 and N4 draw it, and wherever
  that plan names `app/(staff)/layout.tsx` for a link or a number it means the table; My page is already under Me.

### PR 2 · The dashboards (`claude/portal-menu-dashboards`)
No migration. **Test data:** none. **Existing screens:** the three dashboard addresses of PR 1, which until now all show
the shared Dashboard.

- [x] **2.1 The figures by part** (N5: "nothing is counted in a new way"). `dashboardData(user, f, part)` works out the
  admissions part, the academics part or the fees part. Files: `lib/db/dashboard.ts`. Test: `tests/int/dashboard.test.ts`:
  each part's figures equal today's for the same data, per institution; a part the login may not see gives nothing.
- [x] **2.2 Admission's dashboard** (N5). The four admission figures of the year, "Awaiting approval", "This intake", the
  chart "Admissions this year". The breadcrumb "Admission", the title "Dashboard". Files:
  `components/dashboard/Dashboard.tsx` (built as one component that shows the part of the portal it is opened as: taking it
  apart into three files would have copied the header, the scope bar and the data call three times). Test: `tests/e2e/dashboard.spec.ts`, the officer sees no fee figure here.
- [x] **2.3 Academics' dashboard** (N5). The figure "Awaiting division" and the chart "Students by grade". Stage 2 adds
  its parts (T1). Files: `app/(staff)/dashboard/academics/page.tsx`. Test: `dashboard.spec.ts`, the coordinator at
  1440 and 375.
- [x] **2.4 Fee collection's dashboard** (N3, N5). Today's fees part as it is: Pending now, Today's collection, Collected this
  year, Not yet due, Refund requests waiting (gap 6), Students owing most, and the charts about money: Money received by
  month, Pending by grade, Payments by method. The breadcrumb "Fee collection", the title "Dashboard". Files:
  `app/(staff)/dashboard/fees/page.tsx`. Test: `dashboard.spec.ts`, the accountant and the officer; the dark tile
  is still the only one on the page.
- [x] **2.5 The tests, the pictures and the documents**. `tests/e2e/dashboard.spec.ts`, `docs/ui-audit/tools/shots.mjs`;
  `docs/design-system.md`
  (the dashboard paragraph: three dashboards), CLAUDE.md's map, `docs/requirements.md` where it describes screen 2.
  Test: the browser suite green; a captures run with the three dashboards for each role that has them.

## The portal menu is finished when
Both PRs are merged with CI green; every role's tiles and menus match N0, N2 and N4 in `portals.test.ts`; the live check is
done as screenshots of the menu page and of one portal for a super admin; and a walk through N0 to N8 finds nothing of the
drawing unbuilt and nothing added.

## What stays out
- **The tiles Transportation and My class, and the links with a stage tag on N4** (Teachers, Teachers' leave, Circulars,
  Leave requests, Re-registration, Families): each comes with its stage, as one entry or one link in `lib/portals`.
- **Numbers on Submissions or Allocation** (gap 2): not counted today, so not built here.
- **Remembering the portal across a reload** (decision 5).
- **Any change to a page**: the pages inside the frame are today's pages.

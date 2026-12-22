# Stage 3: the Transportation portal (M20)

The third of the six stages of `docs/audits/data-relations-2026-12.md` §11. It builds the Transportation portal as drawn in
`docs/wireframes/raiz-transport-wireframe.html` v1.1 (screens R0 to R11, approved by the owner on 19 December 2026), and changes the
parts of Admission, Fee collection and Teachers that touch a child's transport. Eight pull requests, one branch
`claude/s3-<name>` each, into `main`, one after the other. No plan waits for the owner's yes (the owner, 21 Dec 2026); it is built once
it has passed its audit.

Sources: the fixed list `docs/audits/agreed-2026-12.md` (four lines here: A13, B7, C1, C5), the audit's §10.4 and §11 (seven DR items:
DR-07, DR-16, DR-18, DR-38, DR-41, DR-57, DR-68), ADR-048 and ADR-049, `docs/remaining-portals.md` §1.1, §1.2, §1.6, §5 and §11,
`docs/blueprint.md` §3, §5 and §5.1, the portal menu (ADR-052, its N0 and N4), and the "New portal checklist" of
`docs/design-system.md`. Tick a task in the commit that completes it. A task's brackets name its lines, items and screens; their full
text is in the list, the audit and the drawing and is not repeated here.

**Goal.** A transport coordinator puts each child on a bus. The months a child rides and the area are changed in one place, and the
fees follow by themselves. The supervisor gets a printed list, both institutions' children in one order. The parents' requests and
pins are answered here, and a map shows where each bus is.

## Questions for the owner
1. **Q37: may the live site's test data be rewritten once for PR 2? Yes** (A, the owner, 22 Dec 2026). The area moves from the child to the child's school year, so
   PR 2 fills the new column from the old one and then takes the old one away. Deleting or rewriting data is always the owner's to
   allow (workflow §3). It blocks PR 2's `db-push`, and so its merge; PR 1 does not need it.
2. **Q38: where does the "School" mark on the live map (R10) come from? From Masters** (A, the owner, 22 Dec 2026): each institution's record gets a "Map
   location", set on the map (task 8.3). It is an addition to screen 10, which the drawing takes in the next time it is changed.

Everything else is settled by the drawing, the list and the owner's answers. The small gaps are decided below; the owner may
overrule any of them. The five most worth a look: gaps 1, 2, 5, 9 and 14.

## What you will notice, in order

| PR | What changes |
|---|---|
| 1 | A new role, **Transport coordinator**, and a new tile, **Transportation**, with Buses and Routes |
| 2 | A child's area belongs to the school year: approving next year's form no longer changes this year's OT card |
| 3 | **Students**: everyone who needs transport, who is not assigned, and Place. Each child's transport page |
| 4 | **Change area, Stop transport, Skip months, Add student.** Each shows what it does to the transport fees before it is saved. Fee accounts, the student's page and a corrected form show transport read only. Next year follows |
| 5 | A bus's list in pick-up order, with Call and WhatsApp, and its **printed list** |
| 6 | **Requests** of parents: accept or decline, with an email |
| 7 | The pick-up **pin** on the map, verified by the coordinator |
| 8 | The **live map**, the dashboard and the bell; the Bus line on the student's pages |

Until the Parents portal (stage 4) is live, no parent can send a request or place a pin. On the live site Requests is empty and says
why; both are tried with fictional data on the test copy, in the tests and in the pictures.

## The order, and why
1. **New tables first** (PR 1): it changes nothing that is built, so it does not wait for Q37.
2. **The area before the places** (2, 3): a route is offered for the child's area of that year.
3. **The places before the fee changes** (3, 4): a new area may need a new route in the same save.
4. **Fee collection lets go of transport in the same PR in which Transportation takes it** (PR 4), so on no day can nobody, or
   two portals, change it.
5. **One at a time**: the schema has one writer (workflow §4). Each PR with a migration is merged and pushed to production before
   the next is opened.

## The test data in production
Production holds fictional data only.
- PR 2 fills each enrolment's area and removes `student.area_id` (Q37). An enrolment gets the area its fees were last ticked for;
  without a transport fee, the child's area when it is one of that institution's; else its form's. One whose transport months end early gets its last day of transport (decision 3). It stops, with a count and
  nothing changed, if a child with transport would be left without an area. An enrolment whose fees bill transport but
  which does not say so is marked as using it.
- Every other migration only adds: tables, columns, a role, an email kind, kinds of the lock switch's log.
- No live check enters a driver's papers or a real phone number. "Livecheck" buses are removed in the portal after the check, and
  the wipe before go-live takes everything this portal holds (decision 13).

## How the two institutions stay apart (ADR-048)
- **The bus is the one exception** (A13): one record with one crew, one phone and one pair of trip times, used by one institution or
  by both. Its seats and its pick-up order count both institutions' children, trip by trip.
- **Everything else belongs to one institution**, tied by composite keys: a route and its areas, a child's place, a request. A
  child's area is one of the child's own institution's list, at its price and in its year.
- **On a shared bus** a coordinator sees the other institution's children in the bus's list and on paper (name, class, pick-up point,
  parent and phone), because the order is one. They cannot open those children's pages or change anything about them but their
  number in the order.

| Who (R0) | What they may do here | Asked as |
|---|---|---|
| Transport coordinator, own institution | Everything in this portal; only the transport amount of a change, never the other fees | `transport.manage` |
| Institution admin, super admin | The same | `transport.manage` |
| Admission and fee officers | A child's transport on the fee account and the student's page, read only, with a link to the child's page here (R3), which they read without its buttons and switches | `fee.read`, at the child's institution |
| Class teacher | The Bus line on their student's page (T7) | `class.teach`, as today |
| Parents | Stage 4 | — |
| Drivers and supervisors | No login (B7) | — |

## Small gaps in the drawing, decided here (told to the owner, who may overrule)
1. **What a fee officer can no longer do.** Once a form is approved, a transport line's months, area and amount change only in
   Transportation (§5.5, DR-68). A special transport price for one child is therefore set before approval, on screen 6; one already
   set stays until the area changes. Before approval nothing changes.
2. **Which months may be changed.** "From" and "Last month" offer this month and the coming ones; Skip months takes off, or puts back, only coming
   ones. On Add student the past months stay off, as drawn. Until the child's first billed month is over, "Last month" also offers "None, never rode" (gap 15).
   A past month billed by mistake is otherwise put right only by a corrected admission date (gap 14).
3. **A place has a first and a last day, and its own area and pick-up point.** A new area from November keeps the child on the old bus, at the old
   point, until 31 October. A child who stops after November holds the seat until 30 November. The seats shown for a route are those
   taken on or after the day the child would start. The child's year and the OT card take the new area when it is saved.
4. **Which day a list shows.** Today; before the school year starts, its first day, as every other page opens on that year. In a
   month the year does not bill (July, August) it shows the next billed month's children. A child who skips a month keeps
   the number and the seat, and is left out of that month's list.
5. **After the family's first payment a change here makes no new letter** (R3). The letter keeps its Conveyance information, as it
   keeps its fees; the OT card is new. For a child without the bus the letter follows a changed area as today.
6. **A child who uses transport but is not billed for it** (an area without a price, or a line taken off before approval) is on the list as "Not
   assigned", with the reason in place of the Place button: nobody rides unbilled by accident. Add student finds them too, and bills them.
7. **A new address** (R1). When the office changes the home address of a child on the bus, the coordinator gets "has a new address" under Needs action,
   for every year of the child that uses transport and is not over, at either institution. Approving next year's form does not raise it for
   this year. It goes when the coordinator saves Change area, where the same area may be kept with a new pick-up point. Then no fee
   moves, no reason is asked and no card is made; the letter, which prints the point, is new before the first payment only (gap 5).
8. **A new driver or a correction.** Behind the switch of Driver and Supervisor (R6) the coordinator says which: "Correct the
   details", or "A new driver from" a day. A new one starts with no papers; the one before stands under Earlier. The drawing shows
   Earlier but not how it comes about.
9. **Next year** (C1). A new area, a new pick-up point, another route and a stop follow by themselves on next year's approved place. When next year has no transport, only
   its area changes and nothing is billed. When the child is at the other institution by then (KG-2 to Grade 1), a stop follows, and a new area
   follows when that institution has a priced area of the same name; otherwise its coordinator gets "check next year's transport"
   under Needs action. The same line comes up when next year's form was sent before the change and approved after it with other answers. A
   skip never follows (Y8), nor does Add student.
10. **Next year's route.** The new route is next year's too at the same institution, when it covers next year's area. Else next year's place stays while its own route covers that area; only otherwise is the child "Not assigned" next year.
11. **A bus that drives twice** shows its students and seats for each trip. Trip times stay one pair for the bus, as drawn.
12. **Who may change a shared bus**: the coordinator of either institution that uses it, and only they (or a super admin) may add the other one. The same plate cannot be
    entered twice: whoever tries is told that it is in Raiz, and to ask the other institution's coordinator to add theirs; nothing else of the bus is shown. An
    institution can be taken off only when it has no route on the bus.
13. **Removing.** A bus or a route goes only when nobody has a place on it, today or later. A removed bus takes its empty routes with it, and is refused while
    the other institution has a route on it. Rows stay in the record.
14. **A date corrected on an approved form** moves the transport months with the others, written by the correction's own `freezePlan` (decision 2): a child who joined in October is not billed from April. A later date takes the earlier months off every transport line; an earlier one adds months only to the line that was billed in the old join month, so nobody is billed a month they did not ride. Nobody changes transport there by hand (§5.5). A withdrawal and a return move them too, through this portal's function (4.8).
15. **"None, never rode"** takes every month off and the child off "transport required": the letter says NO. A stop later in the year leaves it at YES,
    with the months billed.
16. **One waiting request for each child.** A month that has passed while a request waited is not changed any more: Accept shows the months
    it will really change. A parent who wrote no note is kept as "Asked by the parent".
17. **The student's page** (T12): the office may change the area only for a child without the bus. The pick-up point moves to
    Transportation with it.
18. **The printed list** is a print view, as the term statement is, and not a stored document. A pin that is not verified is marked on it.
19. **A full trip** warns on every way onto it: Place, another route, Change area, Add student, a route moved, Accept. Where the window already asks for a reason, that one serves; on
    Accept a full trip asks for one of its own, beside the parent's words.
20. **The route on Accept** (R8). With one route for the area it is filled in; with several the coordinator picks; with none, or none picked, the child is "Not assigned", as R4
    allows.
21. **A family that thinks again before a stop is reached.** Until its last day a stop can be moved earlier in Stop transport; to ride on, the child is added again
    (Add student) for the months after it. (Found in PR 4's review.)
22. **A skipped month put back** is billed at the price of the area the child rides from in that month, not of a new area that begins later. The area's line remembers it (`skipped_mask`). At least one month stays on: for none at all there is Stop transport.

## Decided here (technical, recorded)
1. **Tables** in `lib/db/schema/transport.ts`, read through `lib/db/transport/`, written only by `lib/workflows/transport/` (the guard
   test's owner list). Pure rules in `lib/transport/`. Pages in `app/(staff)/transport`: the dashboard, `students`,
   `students/[enrolmentId]`, `students/add`, `buses`, `buses/[id]`, `routes`, `requests`, `map`; the printed list under
   `app/print/bus-list`.
2. **The months a child rides are stored once: the ticks of the fee plan's transport lines** (ADR-056, written with PR 4; it settles blueprint
   D4). There is no second list of months to fall out of step. Once a plan is frozen, Transportation decides them and one function of Fee collection writes them, `setTransport` in
   `lib/workflows/collection/transport.ts`. Before approval screen 6 writes them, as today, and `freezePlan` writes every line at approval and at a correction, where transport comes out as it
   went in but for the join month (gap 14). The guard test holds who may import `setTransport`; since it sees tables and not a line's kind, a test on each other writer holds the rest. `setTransport`
   makes no version of its own: its caller ends in one `recordPlanChange`. It keeps `unticked_mask` for a return, and a line that comes back is no longer marked removed.
3. **The year's facts are the enrolment's** (DR-07), all with PR 2: `area_id` (composite key to the institution's areas) beside `transport_opt_in` and
   `pickup_point`, and `transport_until`, the last day after a stop. PR 2's filling and, until PR 4 takes transport off F2, F2's save work them out from the plan's transport lines, so nothing is filled a second time. That may say a child uses transport, never that they do not for want of a billed line (gap 6). It counts the months a withdrawal took off as ticked, so a withdrawal never looks like a stop. From PR 4 on only a stop, "None, never rode" and Add student move `transport_until`; a skip never does, whichever month it is. With PR 4 `transport_check` and its day (a new address, or next year to look at: gaps 7 and 9); with PR 7 the pin
   (`pin_lat`, `pin_lng`, `pin_placed_at`, `pin_verified_at`, `pin_verified_by`). Using transport on a day = opted in and not past `transport_until`.
4. **A place** (`bus_place`): enrolment, institution, year, route, area, pick-up point (and with PR 7 the pin), position, first day, last day (empty: the year's end), who and when,
   `cancelled_at`. Lists, seats and the rule of an area in use (R7) read the place's own. An exclusion constraint keeps one place per **enrolment** and day; a child's years are already kept apart, and seat counts read the
   year's last day where the field is empty. A place replaced before it began is cancelled; none is deleted. The trip is the route's, so a route given to another bus or trip takes its children along
   and puts them at the end of that trip's order.
5. **Seats and order are worked out over dates, never over a year's id** (DR-41): two institutions' years need not match, and next
   year's places do not count today. Every write that moves places locks the bus before it counts seats or gives a number (decision 8), so two coordinators cannot take the last seat unseen or write one number twice. The number shown is the rank by position.
6. **A bus** (`bus`), who uses it (`bus_institution`), its crew (`bus_crew`: a person with their papers; `bus_crew_turn`: who
   drove or supervised which bus, from and until), its routes (`bus_route` with bus and trip 1 or 2, tied to `bus_institution`, and
   `bus_route_area`, tied to the institution's areas). A driver known by role, name and mobile is one record on every bus the coordinator's institutions use now (DR-38); the mobile alone is not enough, since a bus's phone goes to its next driver. `bus_crew.staff_id` links the school's own
   employee: set by itself when one current staff member of an institution using the bus has that mobile, never shown, never a right.
7. **The fee effect is worked out by one pure function** (`transportChange`: lines, months, rates → new ticks and the difference in
   dirhams), used by the preview, by the save and by the parents' pages of stage 4. The save compares it with what the coordinator was shown and
   refuses a figure that moved. One line per area, as the plan's unique key asks: coming back to an earlier area ticks its old line at
   its old price.
8. **A change after the first payment** is an ordinary plan change: `recordPlanChange` with the reason, the version and the documents. **One lock order everywhere:** this year's enrolment, next
   year's enrolment, their plans in that order (the enrolment before its plan, as `collectPayment` does), then every bus in id order. A document refresh over a child's years, and the mark of gap 7, take them by the year's first day too, so `refreshDocumentsIn` orders by it.
9. **What happened** (R3's Activity) is `transport_note`: insert-only, a sentence, the reason, who and when. A full bus's reason is there.
10. **A request** (`transport_request`): start, stop or skip; area, pick-up point, months, note; ended once, as a leave request is. `askTransport`,
    `takeBackTransport` and `placePin` are built here for stage 4 to call, with tests and no screen.
11. **Files** (licence, Emirates ID, Mulkiyah, photos) go to a private bucket `transport`, hardened and served as the bucket `teachers`
    is, checked as the bus's page is.
12. **The live map.** `POST` and `GET /api/bus-position` take what Traccar Client sends (its OsmAnd protocol: `id`, `lat`, `lon`, `timestamp`;
    newer versions send JSON: checked against the app's release when PR 8 is built). `id` is a long random code made by Raiz for the bus,
    shown once and stored as its hash; anything else gets the same 404, and requests are rate-limited. `bus_position` is not audited (it is a
    stream, not a record), and the daily run deletes rows older than 30 days. Leaflet draws OpenStreetMap's tiles
    with their attribution; only map squares are asked of them, never a name or a pin.
13. **The wipe** before go-live takes all of this portal's rows and files, buses included: until then every one is made up.
14. **Role** `transport_coordinator`, action `transport.manage`: the institution admin gets it by the existing rule. The enum value is a migration of its
    own, as earlier roles were. Email kind `transport_answered`, about an enrolment.

## Every pull request also
As stage 2's plan says under the same heading, each point: the full checks and `pnpm db:reset`; every golden test unchanged; each new
table in RLS, the audit (but `bus_position`), the guard test's owner list and the wipe with its test; the seed; the "New portal
checklist" of `docs/design-system.md`; each screen photographed at desktop width and 375 px and compared with its drawing in the PR; `docs/data-model.md`,
`docs/requirements.md`, `docs/blueprint.md` §5.1, CLAUDE.md's map, status and journal; after the merge `db-push`, then the live check.

## The pull requests

### PR 1 · Buses and routes (`claude/s3-buses`)
Migrations `s3_role`, `s3_buses`. New tables only.

- [x] **1.1 The role** (R0). Decision 14; it is given in HR's Login and roles and in Masters → Staff access like the others, and "Hari", employed by
  one institution, may hold it at the other. Files: `lib/authz/index.ts`, `lib/db/schema/access.ts`,
  `lib/workflows/staff-rules.ts`. Test: `lib/authz/__tests__/authz.test.ts`, `tests/int/staff-roles.test.ts`.
- [x] **1.2 The tile and its menu** (R0, R1). Transportation after HR, with the links whose pages exist; each later PR adds its own. Files:
  `lib/portals/index.ts`, `components/nav-icons.ts`. Test: `lib/portals/__tests__/portals.test.ts`, every role's tiles and the coordinator
  landing straight in it.
- [x] **1.3 The bus, its crew and its routes in the database** (A13, B7; DR-16, DR-38). Decisions 4 (trip on the route), 6 and 11. Files:
  `lib/db/schema/transport.ts` (new), `lib/__tests__/guards.test.ts`, `scripts/ops/wipe-test-data.ts`, `supabase/seed.sql`. Test:
  `tests/int/transport-schema.test.ts` (new): a route on a bus its institution does not use, an area of the other institution
  and two drivers on one day are refused; nothing can be deleted.
- [x] **1.4 Buses** (R5; A13; DR-16). The list, Add bus, a bus used by both. Gap 12. Files: `app/(staff)/transport/buses/page.tsx` (new),
  `lib/workflows/transport/buses.ts` (new), `lib/actions/transport.ts` (new), `lib/validators/transport.ts` (new). Test:
  `tests/int/transport-buses.test.ts` (new): both coordinators see one record; a stranger to the bus is refused, and typing its plate shows and joins nothing.
- [x] **1.5 A bus's page** (R6; B7; DR-38). Driver, Supervisor, Bus and Trip times, each behind its switch, with their files; Earlier; Remove bus.
  Gaps 8 and 13. Tracking phone comes with PR 8, the list with PR 5. Files: `app/(staff)/transport/buses/[id]/page.tsx` (new),
  `app/api/transport-files/[kind]/[id]/route.ts` (new), `lib/actions/unlock.ts`, `lib/db/schema/audit.ts`. Test: `tests/int/transport-buses.test.ts`, a new driver has none of the old one's
  papers and the old one ends the day before; a file is refused to the other institution unless the bus is shared.
- [x] **1.6 Routes** (R7). The list, Add route, and a route's record behind the switch: name, bus, areas, trip, Remove. Files:
  `app/(staff)/transport/routes/page.tsx` (new), `lib/workflows/transport/routes.ts` (new). Test: `tests/int/transport-routes.test.ts` (new);
  `tests/e2e/transport.spec.ts` (new): a bus and its route are added.

### PR 2 · The area belongs to the year (`claude/s3-area`)
Migration `s3_area`. **Q37: yes** (the owner, 22 Dec 2026). Existing screens: the student's page (screen 12), T7, the letter, the OT card.

- [x] **2.1 The area moves to the enrolment** (DR-07). Decision 3. Files: `lib/db/schema/admission.ts`, `lib/applications/to-student.ts`,
  `lib/workflows/approve.ts`. Test: `tests/int/approve.test.ts`, next year's form approved in February leaves this year's area and
  OT card as they are; `tests/int/transport-schema.test.ts`, the other institution's area refused.
- [x] **2.2 Everything that reads it** (DR-07; T7, T12). Files: `lib/db/documents.ts`, `lib/documents/refresh.ts`, `lib/db/students.ts`,
  `lib/db/teachers/student.ts`, `lib/workflows/students.ts`. Test: `tests/int/documents.test.ts`, `tests/int/students.test.ts`,
  `tests/int/teachers-class.test.ts`: the same print and pages as before; a renamed area re-versions only the enrolments that have it.
- [x] **2.3 The test data** (DR-07). The filling, and its stop, as "The test data in production" says. F2's save keeps the year's facts in step until PR 4 (decision 3). Files: the migration `s3_area`, `lib/workflows/collection/fees.ts`. Test:
  `tests/int/transport-area-fill.test.ts` (new), the migration's own statements on rows of each kind; a line added and one stopped on F2 after it; a withdrawn child who then comes back rides and is billed to the year's end.

### PR 3 · Students and their places (`claude/s3-places`)
Migration `s3_places`.

- [x] **3.1 A place, its days and its seats** (A13; DR-41, DR-16). Decisions 4, 5 and 9; gaps 3 and 4. Files: `lib/db/schema/transport.ts`,
  `lib/transport/places.ts` (new): who rides on a day, seats taken from a day on, ranks. Test:
  `lib/transport/__tests__/places.test.ts` (new): a skipped month, July, a start next month, two institutions with different years, two
  trips; `tests/int/transport-places.test.ts` (new): two places on one day refused, two coordinators for the last seat at the same moment.
- [x] **3.2 Students** (R2). Everyone who needs transport from approval on, All and Not assigned, the five filters, the open requests aside. Files:
  `app/(staff)/transport/students/page.tsx` (new), `lib/db/transport/students.ts` (new). Test: `tests/int/transport-students.test.ts` (new): an approved child without a
  division is on it, a withdrawn one is not, the other institution's never.
- [x] **3.3 Place** (R2). Only routes that cover the area; a full trip asks for a reason (gap 19); last in the order; no fee moves; only a child who is billed (gap 6). Files:
  `lib/workflows/transport/places.ts` (new). Test: `tests/int/transport-places.test.ts`, with the plan's version unchanged; an unbilled child refused.
- [x] **3.4 A student's transport** (R3). The Transport part with Call and WhatsApp, Months read only, Activity; behind the switch another route, another number in the order, or off the bus. The officers read it, without buttons or switches (R0). Files: `app/(staff)/transport/students/[enrolmentId]/page.tsx` (new),
  `lib/db/transport/student.ts` (new). Test: `tests/int/transport-places.test.ts`; `tests/e2e/transport.spec.ts`: placed, moved, off the bus.
- [x] **3.5 A route or a bus that has children** (R5, R7). A route given to another bus or trip takes them along, with a full trip's reason; an area in use, a route or a
  bus with places cannot go. Files: `lib/workflows/transport/routes.ts`, `lib/workflows/transport/buses.ts`. Test:
  `tests/int/transport-routes.test.ts`, no fee and no letter moves.

### PR 4 · Changes that move the fees (`claude/s3-fees`)
Migration `s3_fees`. Existing screens: F2, screen 12, "Officer confirms" after approval.

- [x] **4.1 What a change does to the fees** (DR-68; R3, R4). Decision 7. Files: `lib/transport/change.ts` (new). Test:
  `lib/transport/__tests__/change.test.ts` (new), golden: +750, −1,320, −330 and +1,900 as drawn; a month's own figure; back to an earlier area, also one whose line was removed; a year from September.
- [x] **4.2 One writer of transport lines** (DR-68). Decisions 2 and 8. Files: `lib/workflows/collection/transport.ts` (new),
  `lib/__tests__/guards.test.ts`. Test: `tests/int/transport-fees.test.ts` (new): before and after a payment, the note, the version, a payment at the same
  moment; overpaid shows as such; a completed year refused; two coordinators and a payment at once never deadlock. (From PR 3's review: enrolments are
  locked `for no key update` wherever a bus is locked after them, since a note's foreign key holds its enrolment; and `saveAreas` locks the enrolments it will refresh before it renames the area.)
- [x] **4.3 Change area** (R3; DR-07). The new route in the same save when the old one does not cover it. A new OT card; a new letter before the first payment
  only (gap 5). Gaps 3 and 7. Files: `lib/workflows/transport/changes.ts` (new), `lib/documents/refresh.ts`. Test:
  `tests/int/transport-changes.test.ts` (new), the documents before and after the first payment, and that a later save by the office does not bring the area into the letter; on 28 October the list still has the old point.
- [x] **4.4 Stop transport and Skip months** (R3). Gaps 2 and 15. Files: `lib/workflows/transport/changes.ts`. Test: `tests/int/transport-changes.test.ts`: a stop on 10
  November bills November; the seat until the 30th; a skip keeps it; this month cannot be skipped; a skipped month put back; the year's last month skipped, and the seat kept; "None, never rode" in February for a year from April.
- [x] **4.5 Add a student during the year** (R4). Search by name or admission number among children who do not use transport or are not billed for it. Gaps 2 and 6. Files:
  `app/(staff)/transport/students/add/page.tsx` (new), `lib/workflows/transport/changes.ts`. Test: `tests/int/transport-changes.test.ts`: added on 25
  October pays from October; again after a stop; `tests/e2e/transport.spec.ts`: added, area changed, stopped.
- [x] **4.6 Fee accounts and corrections read transport only** (DR-68; R0, R11). F2's rows without boxes, no transport under Add fee, a link to R3;
  gaps 1 and 14. Files: `components/FeeLinesForm.tsx`, `lib/workflows/collection/fees.ts`, `lib/validators/collection.ts`, `lib/workflows/correct.ts`,
  `lib/applications/fee-plan.ts`. Test: `tests/int/fee-lines.test.ts`, `tests/int/correct.test.ts`, `tests/e2e/fee-changes.spec.ts`: a posted transport row is refused, not ignored; a corrected date moves the transport months; an earlier one bills no bus month to a child added in November, to two areas at once or to one who never rode. (From PR 3's review: a place that has not begun takes `startDay` again when the ticks move, under the bus's lock; the same in 4.4 when a skipped first month is put back.)
- [x] **4.7 The student's page** (T12; R11). Area there only for a child without the bus; an address change of one with it leaves the mark of gap 7 on each year it is for. Files:
  `lib/workflows/students.ts`, `components/RecordSections.tsx`, `lib/validators/students.ts`. Test: `tests/int/students.test.ts`, `tests/int/student-actions.test.ts`.
- [x] **4.8 Leaving and coming back** (DR-68; R0). A withdrawal ends the place that day and takes the transport months off through
  Transportation; a return ticks them again and the child is "Not assigned". One version, one note and one letter for the whole status change; the place ends even when no month moves. Files: `lib/workflows/transport/leaving.ts` (new), `lib/workflows/students.ts`. Test:
  `tests/int/withdrawal.test.ts`, every figure and the count of notes as today, and the seat free, also in the year's last month.
- [x] **4.9 Next year follows** (C1; DR-18; R3). Gaps 9 and 10; the note names this year's change, and an overpayment is one like any other. Files:
  `lib/workflows/transport/next-year.ts` (new), `lib/workflows/approve.ts`. Test: `tests/int/transport-next-year.test.ts` (new): a new area and a stop, before and after next year's first
  payment, at the same and at the other institution, without transport next year, another route alone (also when next year's area is another one), and a form approved after the change; a skip does not follow; if next year cannot be saved, neither is this year.

### PR 5 · The bus's list (`claude/s3-list`)
No migration.

- [x] **5.1 Students in pick-up order** (R6; A13; DR-41). One table for each trip, both institutions together, Call and WhatsApp; the order behind the
  switch. Files: `app/(staff)/transport/buses/[id]/page.tsx`, `lib/db/transport/bus-list.ts` (new), `lib/workflows/transport/places.ts`. Test:
  `tests/int/transport-list.test.ts` (new): one order over both; a stale order refused; the other institution's child's page refused.
- [x] **5.2 The printed list** (R9; DR-41). One page for each trip, with the count and the day; gap 18. Printing is recorded in `export_log`. Files:
  `app/print/bus-list/[busId]/page.tsx` (new). Test: `tests/int/transport-list.test.ts`, who is on it on a day; `tests/e2e/transport.spec.ts`, two trips are two pages.

### PR 6 · Parents' requests (`claude/s3-requests`)
Migrations `s3_email_kind`, `s3_requests`.

- [x] **6.1 A request** (R8; DR-41). Decision 10, gap 16; it closes by itself when the child leaves. Files: `lib/db/schema/transport.ts`,
  `lib/workflows/transport/requests.ts` (new), `lib/workflows/transport/leaving.ts`. Test: `tests/int/transport-requests.test.ts` (new).
- [x] **6.2 Requests, Accept and Decline** (R8). To answer and Answered; Accept shows the months, the route (gap 20) and the fee, and runs PR 4's own change; Decline asks for
  the reason. Files: `app/(staff)/transport/requests/page.tsx` (new), `lib/db/transport/requests.ts` (new). Test: `tests/int/transport-requests.test.ts`: the three kinds; two answers at the same
  moment; a price that moved; no route, several, and a full one; `tests/e2e/transport.spec.ts`.
- [x] **6.3 The email** (R0, R8). `transport_answered`, accepted or declined with the reason, to the family's addresses. Files: `lib/db/schema/email.ts`, `lib/workflows/email.ts`,
  `lib/email/messages.ts`. Test: `tests/int/email.test.ts`.

### PR 7 · The pick-up pin (`claude/s3-pin`)
Migration `s3_pin`. Leaflet is added (`docs/architecture.md`).

- [x] **7.1 The pin** (C5; DR-57). Decision 3; `placePin` for stage 4; moving it, or a new pick-up point, makes it not verified again; the place on the old bus keeps the old pin until its last day. Files:
  `lib/db/schema/admission.ts`, `lib/workflows/transport/pin.ts` (new). Test: `tests/int/transport-pin.test.ts` (new).
- [x] **7.2 Verify** (C5; DR-57; R3, R6, R9). Verify opens the pin on the map with one button; "Pin not verified" on R6 and R9 until then; no pin says "Not placed yet". Files:
  `components/transport/Map.tsx` (new), `app/(staff)/transport/students/[enrolmentId]/page.tsx`. Test: `tests/int/transport-pin.test.ts`; `tests/e2e/transport.spec.ts`, with the map's squares answered by the test.

### PR 8 · The live map, the dashboard and the bell (`claude/s3-map`)
Migration `s3_positions`.

- [x] **8.1 The bus's phone** (A13; R6, R10). Decision 12. On R6 "Tracking phone" says Connected, No signal or No phone; behind the switch a new code is made, which
  ends the old one. Files: `lib/db/schema/transport.ts`, `lib/workflows/transport/phone.ts` (new). Test: `tests/int/transport-positions.test.ts` (new): one phone for a shared bus; an old code refused.
- [x] **8.2 Positions** (R10). Files: `app/api/bus-position/route.ts` (new), `lib/transport/positions.ts` (new), `lib/jobs/index.ts`. Test: `lib/transport/__tests__/positions.test.ts` (new), both formats, a
  time to come and a place off the earth refused; `tests/int/transport-positions.test.ts`; `lib/jobs/__tests__/jobs.test.ts`: the daily run removes them; `tests/int/transport-positions.test.ts`: 31 days old goes, 29 stays.
- [x] **8.3 Live map** (R10). Every bus the institution uses, the School mark (Q38: "Map location" on the institution's record in Masters, behind its switch, set with the map of PR 7; no mark while it is empty), the table with the trip of the hour and "No signal for n minutes" after five; it
  refreshes itself. Files: `app/(staff)/transport/map/page.tsx` (new), `lib/db/transport/positions.ts` (new), `lib/db/schema/masters.ts`, `lib/workflows/masters.ts`. Test: `tests/int/masters.test.ts`, the location saved and emptied; `tests/int/transport-positions.test.ts`, the other institution's own bus is not on it; `tests/e2e/transport.spec.ts`.
- [x] **8.4 The dashboard** (R1). The three figures, Needs action and Seats, a row for each trip. Files: `app/(staff)/transport/page.tsx` (new), `lib/transport/needs.ts` (new),
  `lib/db/transport/needs.ts` (new). Test: `lib/transport/__tests__/needs.test.ts` (new), `tests/e2e/transport.spec.ts`.
- [x] **8.5 The bell and the numbers** (R1). Requests, students not assigned, a new address, next year's area to set, for the coordinator, the institution admin and the super admin
  (§1.6); Students and Requests carry their numbers, and so the tile. Files: `lib/db/bell.ts`, `lib/db/menu.ts`, `lib/portals/index.ts`. Test: `tests/int/transport-bell.test.ts` (new).
- [x] **8.6 The Bus line** (R0; T7, T12). "Bus 1, Baniyas route" for the class teacher and the office, T12's Transport part read only. Files:
  `app/(staff)/class/[divisionId]/students/[enrolmentId]/page.tsx`, `app/(staff)/students/page.tsx`, `lib/db/teachers/student.ts`. Test: `tests/int/teachers-class.test.ts`, `tests/int/students.test.ts`.
- [x] **8.7 The comparison** (R0, R11; A13, B7, C1, C5). Each row of R0's table and of R11 beside the task and test that keep it; "Stage 3, line by line" in the list. Files:
  `docs/audits/agreed-2026-12.md`, `tests/int/transport-rights.test.ts` (new). Test: `tests/int/transport-rights.test.ts`: every action asked by every role, here and at the other institution.

## Stage 3 is finished when
Every task is ticked, each of the four lines has its test green and its screens compared with the drawing, the audit of the finished stage is
written down, and the live site shows all eight.

## What stays out
- **Stage 4, Parents:** sending a request, placing the pin, the parent's map in trip times (P7), and the request answered in the parent's bell.
- **Stage 5, Re-registration and year end:** buses for next year (Y8: the year picker, "Keeps the place", carrying places over), DR-18's other half (the sibling
  discount, C2), DR-49 (home address and contacts of next year waiting for its first day).
- **Not in Raiz** (R0): bus attendance, expiry dates of papers, a one-way price, running costs by bus.
- **From the client**, when tracking starts: an Android phone and a data SIM for each bus.

## The date, honestly
Handover is 3 January 2027: 12 days from 22 December. Stage 2's nine pull requests went from the owner's start (21 Dec, 22:15 UAE) to live in 16 hours.
This stage has fewer tasks but touches fees, so I expect one to one and a half days: **live by 24 December**, if Q37 is answered by the time PR 1 is merged.
Then stages 4 and 5, the client's test and the real data have about ten days.

| At risk | Why | What helps |
|---|---|---|
| PR 4 | It changes who writes fee lines, after payments too | The golden tests stay unchanged; the overpaid and same-moment cases are tests |
| PR 2 | It moves a column every document reads | The prints are compared before and after |
| Q37 | PR 2 onwards wait for it | Asked on the day the plan was written |
| The live map | The phone and its app are not here to try | Both formats are tested; it is tried with the client's phone when it comes |

**If the days run short**, tasks 8.1 to 8.3 (the phone and the live map) can follow after go-live without touching real data. Moving them is the owner's decision; this plan
moves none.

## The count
Made by script on 22 December 2026, from the list's table ("stage 3" in its last column), the audit's §11, the drawing's own list of screens and the
checkboxes above. **No misses.** The script was tried on nine copies with one mistake planted in each (an item of a later stage, a line, an item and a screen
left without a task, a task with nothing named, a file that is not there, a task without a test, a file wrongly marked new, a wrong number of tasks) and found
all nine; on the plan itself it found one, task 8.6 with no screen of this stage, now corrected.

**The closed check, line by line**, by two readers who did not write the plan. One read the lines, the items and the drawing; the other the seven other drawings, the
requirements and the code the plan changes. First reading: **4 of 4 lines, 6 of 7 items and 8 of 12 screens said it**; DR-18, R0, R3, R4 and R8 were short, with 21 points in all. The heaviest: past bus months could be ticked by
hand (the drawing keeps them off); the old bus's list would have shown the new address before the move; a child could ride unbilled; a plate number would have opened a shared bus to a stranger.
All were corrected, and both readers read the corrected parts again: most right, and seven points left or new, two of them the same (an earlier admission date billing bus months nobody rode; a skipped last month read as a stop). Those are
corrected too and the count run again; these last corrections have not been read by another reader.

<!-- count:start -->
- **Lines:** 4 (A13, B7, C1, C5). **Items:** 7. **Screens:** 12 (R0 to R11).
- **Tasks:** 37 in 8 pull requests.

| Line | Tasks |
|---|---|
| A13 | 1.3, 1.4, 3.1, 5.1, 8.1, 8.7 |
| B7 | 1.3, 1.5, 8.7 |
| C1 | 4.9, 8.7 |
| C5 | 7.1, 7.2, 8.7 |

| Item | Tasks |
|---|---|
| DR-07 | 2.1, 2.2, 2.3, 4.3 |
| DR-16 | 1.3, 1.4, 3.1 |
| DR-18 | 4.9 |
| DR-38 | 1.3, 1.5 |
| DR-41 | 3.1, 5.1, 5.2, 6.1 |
| DR-57 | 7.1, 7.2 |
| DR-68 | 4.1, 4.2, 4.6, 4.8 |

| Screen | Tasks |
|---|---|
| R0 | 1.1, 1.2, 4.6, 4.8, 6.3, 8.6, 8.7 |
| R1 | 1.2, 8.4, 8.5 |
| R2 | 3.2, 3.3 |
| R3 | 3.4, 4.1, 4.3, 4.4, 4.9, 7.2 |
| R4 | 4.1, 4.5 |
| R5 | 1.4, 3.5 |
| R6 | 1.5, 5.1, 7.2, 8.1 |
| R7 | 1.6, 3.5 |
| R8 | 6.1, 6.2, 6.3 |
| R9 | 5.2, 7.2 |
| R10 | 8.1, 8.2, 8.3 |
| R11 | 4.6, 4.7, 8.7 |
<!-- count:end -->

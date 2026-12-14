# System blueprint — all nine portals

How the whole ERP fits together: the portals, the data they share and who owns it, the building blocks every
portal reuses, how portals affect each other, the order to build them, and the decisions to settle before they get
expensive. **Read it before starting any phase; every phase's first step updates it.** It is deliberately not a
design of each portal: each still gets its own wireframe, agreed with the client, when its turn comes.

Status: **proposal, 24 Nov 2026** (asked for by the owner). The build order (§7) and the questions (§9) wait for the
client. Details live elsewhere: tables in `docs/data-model.md`, code structure in `docs/architecture.md`, reasons in
`docs/decisions.md`, milestones in `docs/roadmap.md`.

## 1. Names
- A **portal** is an area of the app for one group of users (Admission, Fee collection, HR…). Portals are called by
  name. The client's numbers (interface 1–9 in `docs/initial client doc.pdf`) appear only in traceability tables,
  because the build order does not follow them.
- A **phase** is a delivery stage that brings one portal live: **Phase 1 — Admission**, **Phase 2 — Fee
  collection**, and later phases numbered as they are agreed (§7).
- Wireframe screens are numbered per portal: Admission 0–13, Fee collection F0–F9; each later portal takes its own
  letter.

## 2. The portals
| Portal (client no.) | Who uses it | What it does (client's list) | State |
|---|---|---|---|
| Admission (1) | Super admin, admission officer, academic coordinator; parents fill the form with no login | Admission form, review, fees, letter, divisions, class teacher, ID and OT cards, student status | Phase 1: built; goes live with Fee collection (Release 1) |
| Fee collection (2) | Accountant (new role), admission officer at admission, super admin | Collect fee, receipt (tax invoice), refunds, refund letter | Phase 2: wireframe v0.4 agreed; milestones M10–M16 |
| Accounts (8) | Accountant, super admin | Income from the fee register by mode, expenses by category, monthly report and cash balance, yearly records, monthly VAT register | Being built (M17) |
| HR (9) | HR / office, super admin | Employees, salary sheet, leave approval, appraisals and warnings, offer letters, employee documents | Drawing approved 14 Dec 2026 |
| Teacher (3) | Teachers (their own login) | Class students, absences, remarks (mentoring), report cards and timetable as files, leave requests. No marks, no lesson updates (14 Dec 2026) | Drawn, waits for approval |
| Transport coordination (4) | Transport coordinator | Students who need transport, bus assignment | Drawn, waits for approval |
| Bus / van (5) | Driver or bus attendant | Pick-up and drop order, list per bus, call and WhatsApp, live location that parents can see. No login and no bus attendance (14 Dec 2026) | Drawn with Transportation |
| Store (7) | Storekeeper | Uniform measurements and distribution, books and notebooks distribution, stock register | Needed; the client settles its details later (14 Dec 2026) |
| Parents (6) | Parents (their own login) | Payment history, fees due, online payment, transport status, bus live location, remarks, report cards, circulars. No lesson updates, marks or complaint box (14 Dec 2026) | Drawn, waits for approval |

## 3. Shared data and its owner
**The rule: every kind of data has exactly one owning portal, which writes it. Other portals read it, or ask the
owner's workflow to change it.** This is what keeps interconnected portals from contradicting each other.

| Data | Owner (writes) | Read by | Today |
|---|---|---|---|
| Institutions, programs, grades, academic years, fee structure, transport zones | Masters (super admin) | Every portal | Built |
| Staff logins, role, institutions they work in | Masters → HR once it exists | Every portal | Built (`user_profile`, `staff_access`) |
| Employees: every person on staff (office, teachers, drivers) | HR | Admission (class teacher), Teacher, Transport, Bus, Accounts (salaries) | Partly: class teachers are a name list without login (`staff_member`) — see D2 |
| Admission form | Admission | — | Built (`application`) |
| Student: the person, one admission number for life | Admission | Every portal | Built |
| Parents / family | Admission; the Parents portal adds their logins | Fee collection (emails), Transport, Parents | One record per child today — see D1 |
| Enrolment: year, grade, division, status | Admission | Every portal | Built |
| Divisions and class teachers | Admission (coordinator) | Teacher, Parents | Built |
| Fee plan: lines, discounts, month ticks | Admission until the first payment, then Fee collection | Parents (dues), Accounts | Built; month ticks in Phase 2 |
| Payments, receipts, credit notes, refunds | Fee collection | Accounts, Parents | Phase 2 |
| Which months a student uses transport, and the area | Fee collection now (month ticks); Transport coordination later | Bus, Parents | Partly — see D4 |
| Routes, vehicles, stops, bus assignments | Transport coordination | Bus, Parents | Later |
| Live location | Transport coordination | Parents | Later |
| Absences, remarks, report cards, timetable | Teacher | Parents | Later |
| Stock, uniform and book distribution | Store | Accounts | Later |
| Expenses, cash balance, VAT register | Accounts | — | Later (full books in the ERP, ADR-042) |
| Salaries, leave, offer letters, employee documents | HR | Accounts (salary costs) | Later |
| Documents (letters, cards, receipts…), each with versions | The portal whose step creates it | Every portal | Built pipeline |
| Change log, unlock events, export log | Shared | Super admin | Built |

## 4. Building blocks every portal reuses
Built once, never rebuilt per portal. A new portal adds its own pieces (a role, actions, a document template) to
these, as Phase 1 did.

| Block | Where | State |
|---|---|---|
| Sign-in, roles, permissions, institution scope | `lib/auth`, `lib/authz` | Built; each portal adds its roles and actions |
| Server-only data access, one transaction with the actor set | `lib/db`, `withActor` | Built |
| Change log on every table, who unlocked | audit trigger, `unlock_event` | Built |
| Lock switch for saved records | `LockSection` | Built |
| Documents: snapshot, versions, PDF | `lib/documents`, `pdf/` | Built (letter, cards); receipts and refund letters reuse it |
| Numbering in each institution's own format | `lib/applications/admission-no.ts` (ADR-019) | Built for admission numbers; receipts reuse the rules |
| Email to parents | — | Phase 2 slice 6, then reused; WhatsApp later |
| CSV exports, logged | `export_log` | Built |
| Design system, app shell, sidebar | `docs/design-system.md` (start at its "New portal checklist"), `components/ui/`, `StaffNav` | Built in the brand's look (ADR-044); each portal adds a sidebar group and follows the checklist from its wireframe on |
| Fee calculation (pure, golden tests) | `lib/fees` | Built; Phase 2 adds the collection maths beside it |
| Backups, restore, CI gates, smoke test | `.github/workflows`, `docs/runbooks` | Built |
| Logins for parents, teachers and drivers | — | Later: phone sign-in for parents, ADR-002 revisited (D7) |

## 5. How the portals affect each other
A change in one portal often has to reach another. Each such flow is written here first, then built as a call into
the owning portal's workflow, in one transaction where both parts must happen together, with every step in the
change log.

| When this happens | In | It must also | In | Built |
|---|---|---|---|---|
| A form is approved | Admission | Freeze the fee plan, issue the letter (and email it) | Admission, Fee collection | Letter yes; email Phase 2 |
| A student joins mid-year | Admission | Start with earlier months unticked | Fee collection | Phase 2 |
| A student is placed in a division | Admission | Issue the cards; the class list | Admission, Teacher | Cards yes; Teacher later |
| A payment is collected | Fee collection | Issue the receipt; count as income by mode | Fee collection, Accounts | Phase 2; Accounts later |
| Fees change after payments | Fee collection | Show pending or overpaid; show parents their dues | Fee collection, Parents | Phase 2; Parents later |
| A student is withdrawn | Admission | Untick later months, refund what is overpaid; drop from the bus route; end parent access to that child | Fee collection, Transport, Parents | Phase 2; the rest later |
| Transport starts or stops | Transport (later); Fee collection by hand today | Fee months follow | Fee collection | By hand in Phase 2 |
| An employee joins | HR | Can be chosen as class teacher, get a teacher or driver login | Admission, Teacher, Bus | Later |
| Uniform or books are handed out | Store | Check the fee line is paid (if the client wants that) | Fee collection | Later, open |
| The year ends | All | Promote students: new enrolment and fee plan; carry balances; renew transport | Admission, Fee collection, Transport | Deferred (from AY 2028–29), D6 |

## 6. Decisions to settle before they get expensive

**Settled for the five portals after Release 1** (the owner, 9–11 Dec 2026, `docs/remaining-portals.md`):
- D1, D2, D4, D5, D7 and D9;
- D3, by ADR-040;
- D8 in part: remarks and appreciations are in; appraisals and warnings are in for staff (14 Dec 2026), later for students.

D6 stays deferred. The text below is kept as written.
Each needs a decision record (ADR) before the portal that needs it is built; the "when" says by which point.

- **D1 — One family record.** Parents are stored once per child today, so two siblings carry two copies of the same
  father. The Parents portal needs one login that sees every child, and fee collection gains one email per parent and
  a family view. Proposal: a family record linking each parent to all their children; existing rows merged by phone
  number and email, checked by the office. When: designed before Phase 2's email slice; built before the Parents
  portal. Not needed for go-live.
- **D2 — One staff record per person.** Logins (`user_profile`) and class teachers (`staff_member`) are separate
  lists today; HR, Teacher and Bus would add more. Proposal: one employee record, owned by HR, with an optional login.
  When: before HR or Teacher, whichever comes first. Phase 2's accountant is a login like today's staff.
- **D3 — Roles per person.** One role per person (Phase 1) works for Phase 2. A teacher who is also a coordinator, or
  one person doing HR and accounts, needs several. The permission table already maps roles to actions, so allowing
  several roles is a contained change. When: decided with the Teacher or HR portal.
- **D4 — Who owns transport use.** Today the fee plan holds it (area plus month ticks). When Transport coordination
  arrives it owns "this student rides from month X", and the fee months follow it automatically. Until then the
  accountant ticks by hand.
- **D5 — What the Accounts portal holds.** Decided 12–13 Dec 2026 (ADR-042): full books in the ERP, per institution
  (`docs/remaining-portals.md` §2). The VAT return, e-invoicing and a fixed-asset register stay outside.
- **D6 — The year-end move up.** Promotion (deferred, from AY 2028–29) touches enrolment, fee plan, unpaid balances,
  divisions and transport. **Settled 14 Dec 2026:** by yearly re-registration; the plan is `docs/remaining-portals.md`
  §10.4.
- **D7 — Logins beyond the office.** Parents (phone number and a one-time code), teachers and drivers on their phones.
  The first users outside the office change the security picture (ADR-002 revisited). Sending codes by SMS or
  WhatsApp costs money per message. When: before Parents; earlier if Teacher comes first.
- **D8 — Student appraisals, warnings and complaints.** Parents see them; the client's list does not say who writes
  them (teachers, the office) or who answers complaints. **Settled 14 Dec 2026:** the class teacher writes remarks and
  appreciations; there is no complaint box.
- **D9 — One or both institutions.** Phase 1 scopes everything by institution. HR and Accounts may need both
  together (shared staff, one company's books). When: before HR and Accounts.

## 7. Build order
What depends on what:
```
Admission ──> Fee collection ──> Accounts (income, VAT register)
     │              └──────────────────────────────┐
     ├──> HR (employees) ──> Teacher ──────────────┤
     │         └──> Bus / van <── Transport coord. ┤
     └──> Store (reads fees paid)                  └──> Parents (reads almost everything)
```
**Order. All of it is one handover, by 3 January 2027** (the owner, 13 Dec 2026, ADR-045); no portal waits for Release 1
or for next year:
1. **Release 1 = Phase 1 — Admission and Phase 2 — Fee collection, one go-live** (the owner, 24 Nov 2026: what Raiz
   needs first). Built. One acceptance test covers both; the test data is wiped; and the 2027–28 applications and
   payments taken outside the system are carried over.
2. Each portal below is built once its drawing is approved, and merged into `main` when it is finished. Two can be built
   at the same time when neither changes the other's tables; the next one is drawn meanwhile.
3. **Accounts.** Receipts carry VAT from Phase 2, so a monthly VAT register is needed soon after.
4. **HR.** Brings the one staff record (D2) that Teacher and Bus need.
5. **Teacher.**
6. **Transport coordination and Bus / van,** together. Live location needs a phone app or GPS devices in the
   vehicles: the costliest item on the client's list.
7. **Store:** needed, and it stands alone; the client settles its details later (the owner, 14 Dec 2026).
8. **Parents,** last, because it shows what the others produce. It can open in steps (fees first).

## 8. Rules that keep the portals connected
1. **Each phase starts here.** Before its wireframe, update this file: what the new portal reads and writes, which
   flows in §5 it adds, which decisions in §6 it needs. Any change to shared data gets an ADR and a
   `docs/data-model.md` change before code.
2. **A portal writes only its own data.** Another portal's data changes only through that portal's workflow function,
   so every link is visible in the code. A guard test enforces it from Phase 2's first milestone.
3. **Same structure for every portal.** Its own wireframe agreed with the client, its part in
   `docs/requirements.md`, its milestones in `docs/roadmap.md`, a route group `app/(staff)/<portal>`, workflows in
   `lib/workflows/<portal>`, its own sidebar group.
4. **The same rules and guardrails everywhere.** Everything in `CLAUDE.md`, `docs/standards.md` and
   `docs/workflow.md` applies to every portal unchanged: permission checks, the change log, row-level security, the
   lock switch and no "edit" wording, whole dirhams (the VAT split in fils, ADR-025), documents from steps, made-up example data, tests first for money
   and permissions, CI, Codex and the owner's approval before merge.
5. **Deferred stays deferred,** per portal, in `docs/deferred-items.md`.
6. **Unfinished work never reaches real families.** Until Release 1 goes live, production holds test data only and
   is where the owner tries each milestone. After it, a portal built while production is live gets a staging project
   and a switch that keeps it off on production until its own go-live (ADR-030 and ADR-031, taken up again then).

## 9. Questions for the client (high level, all portals)
1. In which order do you need the remaining portals (§7)?
2. Who keeps Raiz's books and files VAT today, and with which software? What must the Accounts portal show (D5)?
3. HR: how many staff in each institution? Are salaries paid through the Wage Protection System (a bank salary
   file)? Do staff work for both institutions (D9)?
4. Teachers: will they sign in on their phones? Who writes student appraisals and warnings (D8)?
5. Transport: are buses owned or contracted, and how many routes? For live location, are you ready for a phone app or
   GPS devices in the vehicles (a running cost)?
6. Parents: sign-in by phone number with a code by SMS or WhatsApp (a cost per message)? Who answers complaints?
7. Store: should uniform and books be handed out only once their fee is paid?

## 10. Traceability
Client list (`docs/initial client doc.pdf`) → this file (§2) → each portal's wireframe → `docs/requirements.md` →
`docs/data-model.md` and ADRs → `docs/roadmap.md` milestones → `docs/plans/M<n>.md` → tests → PR →
`docs/journal.md` → `docs/status.md`. Each document names the one before it, so any piece of work can be followed
both ways.

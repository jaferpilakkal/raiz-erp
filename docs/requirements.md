# Requirements — Phase 1 Admission, Phase 2 Fee collection

Part 1 (sections 1–7) is the written form of wireframe v1.0 (11 Nov 2026) and its decision log (screen 13), plus the client brief
(`initial client doc.pdf`, interface 1). Every item carries one label:

- **Confirmed** — agreed with the client or stated in the brief.
- **Assumed** — our reading; the client has not objected yet. Build it, but keep it visible.
- **Open** — needs an answer; the default we build in the meantime is stated.

When the client answers, move the item and note the date. This file, not the HTML, is what agents read.

## 1. Purpose and scope (Confirmed)
Replace the Google Form + spreadsheet admission process with one portal that takes a family from the admission form
to an enrolled student holding an ID card. There is **no enquiry stage**: every submission is a decision to enrol,
either a new admission or a re-registration. In year one (AY 2027–2028) **the whole school re-registers through the
form**, so there is no legacy import; manual entry by the office is a first-class path and bulk approval matters.

Not in Phase 1: everything in `docs/deferred-items.md` (fee collection, VAT, receipts, invoices, monthly transport
opt-out, promotion from AY 2028–29, refunds, all other portals).

## 2. Actors and access (Confirmed)
| Role | Institutions | Does | Can unlock |
|---|---|---|---|
| Super Admin | All (global) | Approves any submission; masters, fees, fee types, staff access; the only one who makes Super Admins | Everything |
| Institution Admin | Assigned | All a Super Admin does, inside their institutions: admission and allocation, refunds, cancels, the payments log, the fee structure, receipt settings, class teachers, staff | Everything in their institutions |
| Admission Officer | Assigned (one by default; super admin can add more) | Step 2: review, verify sibling, discount, approve or reject | Student details, fees, discounts |
| Academic Coordinator | Assigned | Step 3: divisions, allocation, class teacher | Student details, divisions |
| Transport Coordinator | Assigned | Stage 3: buses, routes and who rides them; needs no employment at the institution (22 Dec 2026) | Students and their places, buses and routes |
| Parent | — | Fills and submits the admission form. **No login.** | — |

A person can hold several roles, given per institution (7 Dec 2026, §5). A staff member with several institutions sees them together on one dashboard with an
institution column and filter; with one institution, no column or filter. Sibling lookup searches **all**
institutions for every officer but returns only name, grade, institution, admission number and active status.

## 3. Journey and statuses (Confirmed)
Step 1 parent submits → status **Submitted**, lands on the dashboard of the super admin and every officer assigned to
that institution, oldest first. Step 2 officer reviews as a locked record, confirms grade, sets the admission number,
verifies the sibling, works out fees and discounts, then **Approve** → letter generated → **Approved**, or **Request
info** → **Needs info** (stays open, returns to the same queue), or **Reject** → **Rejected**. Step 3 coordinator
places the approved student in a division and assigns the class teacher → ID card + OT card generated → **Enrolled**.
Later: **Withdrawn**; end of year **Completed** (student status Alumni when leaving the school).

Allowed moves (screen 12): Submitted → Approved · Needs info · Rejected; Needs info → Approved · Rejected (and back
to Submitted when the information arrives — Assumed); Approved → Enrolled (by allocation) · Withdrawn;
Enrolled → Completed · Withdrawn; Withdrawn → Approved (back in the same year, §4.10). Student (lifelong): Active → Withdrawn · Alumni; Withdrawn → Active (rejoins); Alumni → Active (comes back).

## 4. Confirmed requirements by area

### 4.1 Organisation
> **Changing (screen 10 v1.1, approved 19 Dec 2026; ADR-048):** each institution keeps its own programs,
> grades, academic years (dates, terms' starts, billed months, open to the parent form), next grade and transport areas.
> Where this document says otherwise (a global program catalogue, "KG-1 means KG-1 everywhere", a fixed ten months,
> April to March, one list of areas, one admission format to start), the drawing wins; the plan of stage 1 rewrites
> these parts. **Built so far:** each institution's own academic years, below (PR 2), with their terms' starts and billed months
> (PR 3, P2.3); its own programs, grades and transport areas (PR 4).

- Hierarchy: Institution → Program → Grade → Division (class) → Student.
- **Programs and their grades are each institution's own** (ADR-048): the same name at both is two programs, and renaming one
  leaves the other. Today: Raiz Global has Raiz Buds (PRE-KG, KG-1, KG-2); Raiz Learning Centre (main) has Raiz Junior
  Scholar (GRADE-1 … 9).
- **Transport areas too**: each institution has its own list, the parent form offers the chosen institution's, and a child
  holds only an area of their own. Both lists start with the same eight names. The area belongs to the child's school year
  (DR-07): next year's form never changes this year's area, letter or OT card.
- Institution record: name, short code, trade licence no., logo, letterhead (used on the letter), address, phone number (§4.2), and, with
  the live map (stage 3, PR 8), a map location for its "School" mark (the owner, 22 Dec 2026, Q38): a latitude and a longitude,
  typed or clicked on a map, both or neither. The short code cannot change while the institution takes payments online: its Nomod settings and webhook carry it.
- **Live tracking** (R6, R10): a phone in each bus runs Traccar Client; its code is made behind the switch of the bus's record,
  shown once, and ends the one before. The coordinator sees every bus of the institution with its last position, the trip of
  the hour and, after five minutes of silence, "No signal for n minutes". Positions are kept 30 days.
- **Academic years are each institution's own** (ADR-048): name, first day, last day, and a tick that opens the year to the
  parent form. A year may be of any length (above 31 months it is refused as a slip), and two years of one institution
  never share a day. **The current year is worked out**: the one that contains today; between two years the next, after the
  last one the last. Pages open on the next year while the current one has no children in Raiz. A child is never in
  two years at once, whichever institution each is at.
- Super admin creates institutions and, for one institution at a time, its programs, grades, transport areas and academic years. Staff access is
  given by the super admin, and for their own institutions by an institution admin (§5, 7 Dec 2026).

### 4.2 Admission form (step 1, screen 3)
Same fields as the current Google Form, same order, with three additions: admission type, elder-sibling question,
student photo. Area is a dropdown of the priced zones and is asked of everyone (printed on the OT card). Phone
numbers are typed without the country code, which is picked beside them (UAE +971 only for now; owner, 23 Nov 2026).

Sections and fields: **Admission** — institution, program, grade, admission type (New admission / Re-registration),
existing admission number (re-registration only, if known), elder sibling currently studying at any Raiz institution
(No/Yes; if yes: name · grade · institution). **Student** — name, date of birth, gender, nationality & state,
Emirates ID number, valid to, email, mobile, WhatsApp (same as mobile tick), student photo upload. **Father** and
**Mother** — name, profession, mobile, WhatsApp, email. **Previous academic information** — previous school,
completed class, country of school, curriculum ("NIL if none"). **Medical information**. **Residence &
transportation** — area, villa details, transportation required (No/Yes), drop/pick-up point (only if yes, defaults
to the villa). Note shown to the parent: "Fees are calculated by the admission office and confirmed on approval."

**Owner changes of 7 Dec 2026** (app session; wireframe screen 13's log):
- **Same as mobile** beside the WhatsApp of the student, the father and the mother: ticked, the WhatsApp box shows the
  mobile as it is typed and cannot be typed in (no message says so); unticked, it is free again. The server ignores a
  ticked box's text and stores the mobile.
- **Documents** section after the student: Emirates ID, Sponsor's Emirates ID ("optional" written on this one only),
  Passport, Other; every one optional. Up to two files each (a photo, the camera included, or a PDF), 2 MB each:
  photos are shrunk on the phone before they are sent, a PDF over 2 MB or locked with a password is refused. The two
  files are joined into one PDF before it is saved. Each file is sent as it is chosen, so a refused submit keeps
  them. The student photo is shrunk the same way.
- **Review before submitting**, on the parent's form and on manual entry: every section summarised, a **Change**
  button per section back to it, then **Confirm and submit** (manual entry: **Confirm and save**).

**Owner changes of 13 Dec 2026** (P2.13), on the parent's form and not on manual entry:
- Each section's yellow label stays in view while its questions scroll by and says how far along the form it is ("3 of 7").
- Under Institution, the grades each institution runs, read from Masters; under Email ID, "The admission letter and
  receipts go to this address."
- **The typed answers are kept on the parent's own phone or computer** until the form is sent, so a call or a closed page
  loses nothing: never the photo or a document, never on the school's side, gone once the form is sent, when the parent
  presses **Start again**, or after seven days. The form says so beside Review.
- **The school's number** at the foot of the form and of the page after it (owner, 14 Dec 2026): "Questions? Call the
  school." with each institution's name and number, which dials when tapped. Each institution has its own number, changed
  in Masters behind the switch (owner, 14 Dec 2026; an institution without one is not listed). The same number stands
  wherever the school's contact details do: under the address on a letter without a letterhead, a receipt and a credit
  note; on the ID card's return line; and under the institution's name at the foot of every email to parents. Money
  documents already issued keep what they say (ADR-026). An uploaded letterhead prints its own number.

- **The years open to parents** (screen 3 v1.1): a form is for a year its institution has ticked open. With one open it is
  not asked; with two the form asks **School year** first; with none it says "The admission form is closed." The server
  refuses a year that is not open. Manual entry also offers the institution's current year, so the office can enter a
  child who joins after the form has closed.

### 4.3 Submissions and dashboard (screens 2, 4)
- **Which year** (ADR-048): Submissions lists the forms still waiting whatever their year (submitted, needs info, approved
  without a division) and every form from the year the pages open on; its tabs count what they list. The dashboard, Students,
  Fee accounts, Divisions and To allocate show each institution's own current year; where the two differ, the year picker
  opens on "Current", and a picked year is each institution's year of that name.
- Since the portal menu (ADR-052, 21 Dec 2026) screen 2 is Admission's dashboard: what follows is on it, the fee parts are
  on Fee collection's dashboard, and Academics' has "Awaiting division" and the students by grade.
- Dashboard counters: Submitted · awaiting approval (with oldest age), Needs info, Approved · awaiting division,
  Enrolled; "Awaiting approval, oldest first" list with flags (sibling to verify, Emirates ID expired, photo missing);
  "This intake" totals (new, re-registrations, sibling claims to verify, transport opted in); per-institution counts.
- Submissions list: status tabs (All / Submitted / Needs info / Approved / Enrolled / Rejected), filters
  (institution, type, sibling), search (name, admission no., mobile), columns (adm. no., student, institution, type,
  grade, sibling, transport with zone and price, status), **Export**, **+ Manual entry** (office fills the same form).
- **Bulk approve** of selected rows, enabled only for rows with no open flags.
- **Owner, 8 Dec 2026** (P2.12): Export offers CSV, Excel and PDF; the dashboard gains charts and percentages (its
  design approved first, Q31); an application's Activity shows the latest 5 entries, then "Show full activity".
- **Owner, 9 Dec 2026**: a filter applies when it is chosen, on every list. Submissions opens on **Submitted**; "All"
  is one tab away and stays chosen through the other filters and Export.
- **Owner, 12 Dec 2026**, on every screen with a search box (Submissions, Students, Allocation, Fee accounts, the
  sibling check): matches appear **as you type**, so there is no Search button, and a search finds its student
  **whichever tab or status is open**. While there is text in the box, "All" is the tab shown; emptying it brings the
  tab back, and opening a tab or choosing a status ends the search. The other filters (year, institution, grade …)
  still narrow it, and Export follows what is listed. Replaces the Search button kept on 9 Dec.

### 4.4 Review and verify (step 2, screen 5)
- Submitted form shown as a locked record (student, father, mother, previous school · medical · residence).
- Officer confirms program · grade and admission type (from the form). Until confirmed, this step also sits on the Fees
  tab above Approve, so confirming and approving happen on one page (owner, 7 Dec 2026, Q27 C, ADR-039).
- **Admission number is manual.** Re-registration keeps its existing number; a new admission is offered the next free
  one in its institution's format (RZ-2027-NNN today; each institution sets its own, ADR-019). **Duplicates are
  blocked — the one hard stop in Phase 1.** Everything else warns.
- Admission date (defaults to today).
- **Sibling verification**: parent's claim shown; officer searches all institutions; result rows show admission no.,
  grade, institution, Active; officer chooses "Verified: apply 10%" or "Not eligible". Applies when the sibling
  joined Raiz earlier and has a place (Approved or Enrolled) in the form's own school year, at either institution (Active in
  the search means that; stage 5 PR 2, DR-06, year-end drawing Y6); the officer judges it, age is not checked. A sibling not yet in the system is
  verified by hand: Verified with no one chosen (owner, 23 Nov 2026). A child is never its own sibling: its own record is
  refused as the sibling, and the sibling's number as its own.
- **A sibling with another email** (the owner, 30 Dec 2026): with the same email the children are one family by themselves.
  When the form's email is not the login of the verified sibling's family, the form is flagged "Sibling's email differs" and
  the officer asks the parent: for one login the officer corrects the form's email, and approval joins the family; for two
  the form is approved as it is. The other family's email is not shown, since it may be the other school's. A sibling verified
  by hand has no family to compare.
- Checks panel: Emirates ID valid past AY end, duplicate (name + DOB), photo uploaded, sibling claim. Warn, not block.
- Actions: Request info, Reject, and **Continue to fees** as the one main button from the moment the form arrives (owner,
  13 Dec 2026, P2.13). Tabs: Details, Fees, Letter, Activity log.

### 4.5 Fees (step 2, screen 6; masters screen 11)
- Fees belong to an **institution + academic year**: tuition (per grade, new vs re-registration), fee types (per grade
  amount, one-time or monthly × 10, applies to all students in the grade / selected students only / new admissions
  only for Registration), transport zones (area → monthly fee × 10 months).
- **Registration fee = the admission fee, AED 200, new admissions only; 0 for re-registration** (not a discount).
- **Tuition**: one annual figure per grade. Terms **30% / 40% / 30%** over 10 billable months (3 + 4 + 3). Terms 1
  and 2 round to whole dirhams; term 3 takes the remainder.
- **Transport optional**: one price per area × 10 months; no separate pick-up-only or drop-only rate.
- **Per-student fee plan**: each student has their **own copy** of fee lines built from the structure when first
  opened. Behind the switch the officer can change any amount (tuition included), remove any line except tuition, or
  add a line (a fee type or a one-off, charged one-time or monthly × 10). A line that differs from the structure shows
  its standard amount in grey, staff only; the letter prints plain figures.
- **Fee structure changes apply to forms not yet approved, except lines an officer changed for that student.**
  After approval the plan is frozen; it changes only if someone deliberately unlocks it, and the letter regenerates.
  (Phase 2 moves this to fee collection and keeps the letter's fees after the first payment: Part 2, P2.4.)
- **Fee types (owner, 7 Dec 2026):** New fee type asks name, charged, the **months** a monthly fee charges (all ten at
  first) or the **term** a one-time fee falls in (Term 1 at first), applies to, the **grades** (All grades, or ticked
  ones) and **one amount** written for those grades only (each grade adjustable in the fee table afterwards). An
  existing fee type's months and term can be changed behind the switch; its name, charged and applies to stay. Like
  every structure change they reach forms not yet approved only. A student joining later keeps the months before
  joining unticked, and a one-time fee whose term is before the joining term falls in the joining term.
- **Add fee on screen 6 (owner, 7 Dec 2026)** asks the months (monthly) or the term (one-time), starting from the fee
  type's own (a selected fee type) or all months and Term 1 (a one-off); combined with the joining date as above.
- Yearly fee details table: on admission (one-time fees), term 1 (3 months), term 2 (4 months), term 3 (3 months),
  year; columns tuition, monthly fees, total.
- **Whole dirhams everywhere, no fils.**

Current figures (FEE QUOTATIONS sheet, AY 2027–2028, AED). Raiz Learning Centre, per grade:

| Grade | Registration (new only) | Books & activity | Uniform | Tuition new | Tuition re-registration |
|---|---|---|---|---|---|
| GRADE-1, 2 | 200 | 500 | 300 | 6,500 | 6,000 |
| GRADE-3 | 200 | 500 | 350 | 6,500 | 6,000 |
| GRADE-4, 5, 6 | 200 | 550 | 350 | 6,500 | 6,000 |
| GRADE-7 | 200 | 600 | 350 | 6,800 | 6,300 |
| GRADE-8 | 200 | 600 | 400 | 6,800 | 6,300 |
| GRADE-9 | 200 | 650 | 400 | 6,800 | 6,300 |

Raiz Global (Raiz Buds: PRE-KG, KG-1, KG-2): registration 200, books 400, uniform 300, tuition 6,000 new and 6,000
re-registration; no custom fee types. Transport zones (Raiz Learning Centre, per month): Baniyas 330, Al Wathba 380,
Shawamekh 380, Shamkha 480, Al Falah 480, Riyad City 480, MBZ / Shabiya 480, Samha / Shahama 650. The wireframe's
"Exam fee" and "Robotics club" fee types are **made-up examples**; do not seed them as real data.

### 4.6 Discounts (Confirmed)
- Discounts reduce **tuition only**. Every other fee is always the standard amount.
- **Sibling 10%** when a sibling who joined earlier has a place at any Raiz institution in the same school year (not necessarily
  older; owner, 23 Nov 2026; the year: stage 5 PR 2, §4.4); parent declares, officer verifies;
  applied automatically on verification.
- **Officer discount**: typed reason/name (required), percent and/or flat amount. **Percents add** (sibling 10% +
  officer 5% = 15%, "for now"); the flat amount then comes off tuition. No cap, no second approval.
- Order: annual tuition at the new or re-registration rate → minus total percent → minus flat → split 30/40/30.
  Worked example: 6,300 × 85% − 100 = 5,255 → 1,577 · 2,102 · 1,576.

### 4.7 Admission letter (screen 7) — generated automatically on approval
- Follows the current ADMISSION LETTER TEMPLATE layout: admission details (date, photo, program, admission number,
  class, type), student details, parent details, previous academic information, conveyance information (transport
  required, area, pick/drop point, transport fee / month), **fee particulars with one final figure per line**
  (registration, books & activity, uniform, transportation / year, custom fee types / year, term 1–3 fees, total
  tuition, total fee), then **one line per discount applied** ("Sibling discount — 10% on tuition fee",
  "Staff child discount — 5% + AED 100 on tuition fee"). No discount, no line; 0% and AED 0 prints nothing.
  Registration prints 0 for re-registration without a discount line. Changed amounts print plainly.
- Letterhead from the institution record. Download PDF, Print. Versioned: v1 on approval; any later change to a printed
  detail or fee → v2, v1 kept with timestamp.
- Signature lines: parent, admission office.

### 4.8 Division allocation (step 3, screen 8)
- Coordinator picks institution, grade, academic year; creates divisions under the grade, named A, B (printed
  "GRADE-7 · A"; owner, 23 Nov 2026), with capacity and class teacher.
- Queue "Approved, no division yet" by grade; select students → Move to division → **Allocate** → status Enrolled,
  ID + OT cards generated for each. One action can enrol a cohort.
- Division record (locked): class teacher, capacity · allocated, roll list with card status (Generated / Photo pending).
  Print class list, print cards.
- **Owner, 7 Dec 2026:** the pickers also offer **All institutions** (staff with more than one) and **All grades**;
  with "All" the list shows every division of the year with its institution and grade, and the queue, Allocate and
  New division wait for one grade. The division record prints **Print ID cards** and **Print OT cards** with a button
  each (screen 9 stays reachable from it).
- **Owner, 8 Dec 2026** (P2.12): the class list prints the father's name and mobile and the mother's name and mobile
  (landscape). **Remove division** on the division record, only while no student, enrolled or withdrawn, is in it; a
  division not needed next year is simply not created for that year.

### 4.9 ID card and OT card (screen 9) — generated automatically on allocation
- ID card (student): institution · academic year, photo, name, admission no., grade · division, QR, "If found, return
  to the school office" and that institution's number.
- OT card (parent): "Parent card", institution · year, student name, class (grade · division), parent name, area, QR,
  "Present at pickup".
- **QR payload** (owner, 8 Dec 2026, replaces "admission number only"): on both cards, plain text lines with the
  student's name, admission number, class (grade · division), and the father's and mother's names and mobiles. Each
  card prints on its own 85.6 × 54 mm page (the standard card size, landscape) for a card printer (replaces the A4
  sheet of 8). A card without a photo shows a placeholder and regenerates when the photo arrives; changing a printed
  detail, a QR detail included, regenerates the card.

### 4.10 Students and status (screen 12)
- Students list per selected year (institution, grade · division, type, fee total with "discount · differs from
  standard" hint, enrolment status, student status), export, search.
- **No fees for who reads none** (the owner, 31 Dec 2026): the Fee column, its hint and its place in the export are only for
  who may read fees in the student's institution (`fee.read`), so not for a coordinator; nor is what a withdrawn child owes.
  The server does not send the figures. It is checked per institution: a coordinator of one who is an officer in the
  other sees the other's fees.
- **Owner, 9 Dec 2026**: the list opens on **Enrolled** ("All statuses" one choice away, kept once chosen); its
  dropdowns apply when chosen, as on every list. A search looks in every status (§4.3, 12 Dec 2026).
- **Change status** is a normal action (client's "Update student status"): new status, effective date, reason
  (required for Rejected and Withdrawn).
- **Back in the same year** (the owner, 18 Dec 2026, Q8): a withdrawn child may come back in the same year, on the same
  fees. Change status offers Approved and asks the day of return; the months the withdrawal unticked are charged again from
  that month, refunds made stay, and the child waits for a division again. A form that carries the number of a child who left
  this year says to bring them back there.
- **A child's years apart** (stage 5 PR 2; DR-06, DR-63; year-end drawing Y6, Y10): the student's own status follows their years.
  Withdrawing next year's place leaves this year as it is, and the child Active. Withdrawing this year means leaving Raiz, so every
  later place is withdrawn in the same save, at either institution, with the same date and reason: its months come off, what was paid into
  them shows as overpaid, its bus place is freed and what was asked is closed; the answer names the year. A return brings back only the
  year it is made on; a later place is brought back on its own page the same way. A child who left, or became Alumni, and is
  registered again keeps the admission number and becomes Active. The day the status last changed is kept. A place given up before its
  year starts also loses its one-time fees by itself, all but the registration fee, and what was paid for them shows as due back (the owner,
  24 Dec 2026, Q43 A; built in stage 5 PR 5, until then the office takes them off by hand).
- **A leaving day still to come**: until it, that day included, the child stays with the class teacher (the class list, the child's page,
  absences, remarks, report cards), on the bus and on the parent's pages; from the day after, not. The seat in the division is free at once.

### 4.11 Changing data — the lock switch (Confirmed)
Everything stays changeable, nothing looks changeable. Each section is a read-only record with a small unlabelled 🔒
switch in its corner; no "edit" buttons or wording anywhere. Switching on asks once ("Unlock this section? Changes
are recorded with your name."), records who unlocked, relocks on Save, Cancel or leaving. Every change is logged with
old and new values; any document that prints the changed detail regenerates as a new version: the changing institution's
own, of years that have not ended (the owner, 18 Dec 2026, audit Q17). What was printed for a finished year stays as it was.

### 4.12 Non-functional (Confirmed or implied by the brief)
- Users: a handful of staff (one super admin, two or three officers, one or two coordinators) plus a public form.
  Volume: about 190 submissions in the first intake, a few hundred students in total.
- Printable, downloadable PDF documents; cards one to a card-size page.
- Every change attributable to a person; old document versions kept.
- Data is children's and parents' personal data including Emirates IDs and medical notes: treat as sensitive.

## 5. Assumptions (build these; keep visible to the client)
From screen 13:
- "New forms" means any form not yet approved: a form submitted before a fee change but approved after it gets the new fee.
- Rounding: halves round up; term 3 absorbs the remainder.
- Coordinators can unlock student details and divisions, but not fees, discounts or masters.
- Term months: term 1 Apr–Jun, term 2 Sep–Dec, term 3 Jan–Mar, Jul–Aug off (fits 3 + 4 + 3; not stated by the client). Since
  stage 1 (PR 3) each academic year says its own in Masters; this is what today's years say.
- Status changes stay a normal action, not behind the switch.

Added by engineering (12 Nov 2026):
- Admission numbers are unique across **all** institutions; stored as text so legacy numbers in any format work.
  Changed 19 Nov 2026 (the owner, §6 Q3; ADR-019): each institution has its own format and first number on screen 10,
  and "next free" counts only numbers in that format, from that first number. Since stage 1 (PR 6, DR-81) a format
  another institution already uses is refused, as receipt formats are.
- A Student record is created **at approval**, never at submission; a rejected or spam submission never becomes a student.
- "Needs info" is resolved by the office: the officer records what the parent supplies (phone/WhatsApp) behind the
  switch and moves the form back to Submitted. No parent-facing resume link in Phase 1.
- ~~No outbound email to parents in Phase 1.~~ Replaced (owner, 8 Dec 2026, P2.8, P2.12): every step emails the
  parents in Release 1 (form received, more information needed, not accepted, approved with the letter, division
  allocated). No SMS or WhatsApp; no link back into the form.
- Class teachers are names in a staff list maintained by the super admin; they have no login in Phase 1.
- Division capacity warns when exceeded; it does not block (consistent with "one hard stop").
- A verified sibling who leaves during a year does not change that year's approved (frozen) fee plan. The years still to begin follow
  (the owner, Q7, 18 Dec 2026; stage 5 PR 5): see "The office, the answers and the sibling's discount" below.
- Transport zones are priced per institution + year; if Raiz Global offers transport, its zones are entered separately.
- Display timezone Asia/Dubai; admission date is a calendar date.
- Change status (screen 12) is done by admission officers and the super admin; coordinators allocate divisions but do
  not change enrolment status (permission table in `lib/authz`, M0).
- Change status (M9a): an Approved enrolment can be Withdrawn, an Enrolled one Completed or Withdrawn; the effective
  date is always asked, the reason only for Withdrawn. Withdrawing makes the student Withdrawn; Completed leaves the
  student Active, and Alumni comes with the year's end (§4.10). Completed is final for
  that year; a Withdrawn one may come back (§4.10).
- Student record (M9a): opening a student on screen 12 shows screen 5's sections (student with photo, father,
  mother, previous school · residence) behind the switch, for officers, coordinators and the super admin. Health (stage 2:
  Conditions, Allergies, Medication, Notes; Conditions starts as the form's medical answer) is a section of its own:
  everyone who opens the student reads it; officers, institution admins and the super admin change it, not coordinators,
  and nobody once the child has left Raiz. The letter prints the four under Medical information.
  A change there gives the letter and cards a new version where they print it. Transport and its fee are
  read only there: with the bus the area and the pick-up point are Transportation's too, without it the area is changed here. A new home address
  of a child with the bus is marked for the transport coordinator (`transport_check`). A parent can be removed while the other is on record.
- **One family above the children** (stage 4 PR 1; C4, A14, DR-05, DR-42): children whose forms give the same email are one family. Its father, mother,
  home and email are kept once: saved on one child's page, they are changed for every brother and sister, at both institutions, and the
  saving institution's children get new cards and letters (Q17). A later form is the family's newest word; a blank on it clears nothing. Which office
  may change them once a child has moved to the other institution: `docs/blueprint.md` §5.
- **Families** (stage 4 PR 3; P11), in Admission's menu for the admission officer and the institution admin: every family their office holds, once,
  with both institutions together. Three tabs: Requests, All families, No login yet. A family's record shows its login, whom the mails address, when it last signed in, its children
  and the emails sent to it. "Send a new invitation" ends the one before. The login email is behind the switch, there only (a student's page shows it): saving another one signs the old address out and
  invites the new one. "Add a child" moves in a brother or sister whose form gave another email. "Invite all" queues every family without a login; about 40 invitations go out an hour.
- **What a family asks to change** (P3, P11): Contacts (phones, emails, home), or one child's Health, in its own words, one waiting request about each. The office types the new values and presses "Save and answer":
  they are saved as from the student's page, for every child, and the family is told by email; or it declines with a reason, which the family reads. A Health request closes when its child leaves, a
  Contacts request when the family has no child left.
- **The parent's pages** (stage 4 PR 4; P2, P3, P10), under `/family`, made for the phone first. The login shows every child of the family from approval on, at both institutions; a child who has left stays until nothing is
  owed either way, and with the last child gone the login is closed, worked out each time it is opened, so a child who comes back opens it again. Home: what is to pay by the end of the month (Fee accounts' monthly view, a debt of an ended year
  included), a child away today with no leave asked, a card for each child, the newest circulars. A child's page: class teacher, days away, bus, remarks and appreciations, report cards, timetable, the latest letter and
  cards, health, contacts, "Ask for a change" and what was asked, with Take back while it waits. Every page, document and file asks first whether the year is one of the family's; anything else is "not found".
- **The parent's Fees** (stage 4 PR 5; P4): Pending now and "To pay by the end of" this month, then a table for each institution with This month, Pending now, Paid and Year for each child, and Together; a year that is not the current one
  has a row of its own while it has a balance, or something is due in it. The figures are Fee accounts' own, the same minute. A child's row opens the terms (Paid, Pending, Later, or what is overpaid) and the fees as the letter names them. Payments lists every
  receipt, credit note and refund letter. A receipt opened by a parent is recorded as one the office prints: whoever opens or gets it first has the original, every later one says COPY (P2.11).
- **Paying online** (stage 4 PR 6; P5, P12; A9, Q14; ADR-060): a family pays one institution at a time, "This month" or "Everything pending", on Nomod's page; no other amount can be typed. When Nomod confirms, each child's year gets its receipt, the oldest term first, by email and on the page, method Nomod, taken by "Payment link".
  A payment that does not fit whole (another amount than asked, a child who by now owes less, one Raiz did not ask for, a second one, one whose charge Nomod does not name) waits in Payments → **Payments to match**, without a receipt and outside the books, until the officer gives it to a student or whoever may refund marks it as paid back in Nomod. **Payment link** on a fee account copies a link for one child's
  year, good for 30 days, that shows the amount of the day it is opened and needs no login. An institution without its Nomod key shows no Pay button and no link. Nomod's fee is the school's: it is offered when the payout is settled (A5).
- **Leave, transport and circulars for the parent** (stage 4 PR 7; P6, P7, P8). *Leave*: asked for a child who has a class, for full days or a half day, with a reason and, if there is one, a doctor's note; taken back while it waits; the days away of the year, with approved leave and without.
  *Transport*: the child's bus, route, point, pin and months. The parent places or moves the pin, by the map or a button under it, and the school verifies it again (a pin saved where it stood stays verified). Start, stop and skip months are asked for with the change to the fees shown before sending, the same figure the coordinator's Accept shows;
  a stop says when next year's transport stops too. The map shows the child's own bus only, in that bus's trip times, with a position not older than five minutes, and not in a month the child does not ride. *Circulars*: those for the child's grade, class or whole institution, New until the family opens one, with the file or link; a child who left keeps those of that year up to the leaving day.
- **The parent's bell and mails** (stage 4 PR 8; P9). The bell stands beside the family's name on every page: a child away today without leave asked, a new circular, a new remark or appreciation (never what it says), a request answered (leave, transport, a change), a new report card, and the reminder of the 28th; 60 days back, 30 at most.
  An item opens its page, which reads it and everything older; father and mother share the login, and so the mark. *The reminder*: from the 28th to the month's last day, one mail a month to each family that owes something up to the end of it, for all its children at both institutions: who pays what to which institution, and all that is pending.
  "Pay now, after signing in" opens Fees; where no institution takes payments online it says "See the fees"; a family without a chosen password is asked to contact the office. A family that is up to date gets none, and one that pays between two runs gets none after. The other rows of P9's table go out as their steps are saved; the absence mail not while a leave request waits.
- **Masters for next year** (stage 5 PR 1; A4, DR-09, DR-11, DR-31; screen 10, Y1). *Next grade*: each grade of an institution names the
  grade its children move to next year, at either institution, or "Leaves (Alumni)"; no choice is "Not set"; a grade at the other
  institution reads "moves institution, keeps the admission number for life". Behind the box's switch, the super admin's; only a grade
  in use, of a program and an institution in use, is offered. Today's were filled by name (KG 2 → Grade 1 at Raiz Learning Centre,
  Grade 9 → Leaves). *Next year's fees*: Academic years shows Fees (Set once every grade in use has tuition that year) and
  Re-registration (its dates come with opening re-registration); "Start the fees of <next year>" copies this year's tuition, fee types
  with their amounts and months, and each area's bus price into the next year, or starts it empty, once, the super admin's.
  *Switching off*: a program, grade, area, fee type or institution is switched off behind its section's switch ("In use"), never
  deleted; switched off it leaves the parent form and every new choice and stays on the records that have it. A new institution starts
  switched off and is switched on once it has a program with a grade and tuition in a year open on the form. A tuition rate, a bus price
  or a fee type's amount that prices a waiting form (submitted or needing information) is not removed, nor that fee type switched off;
  the refusal names up to three of the forms. A grade switched off gets no new division (switch it on to add one); its existing classes
  stay on Divisions while it has children.
- **Opening re-registration, and who stays** (stage 5 PR 3; A4, DR-11, DR-49; year-end drawing Y0 to Y3). *This year and the next* are the
  year an institution's pages open on and the one after it. *Who stays* (Academics › Re-registration, the academic coordinator and the
  institution admin): each child with a place this year, by class, with the grade they go to; "Stays" (with a note for the office) keeps
  the child in the same grade, "Moves up" takes the mark off, until next year's place is approved; the fees follow the grade. A child
  whose next grade is "Leaves" shows "Finishes" and is not asked, unless marked to stay. *Opening* (Masters › Academic years, on the next
  year's row; the institution admin, who now sees that section read-only, and the super admin): a first and a last day, the last at the
  latest this year's last day. Refused, with the grade's name, while a grade in use (or one a child is asked for) has no next grade, no
  year to go to or no tuition in it. The first day is fixed once it has come, the last until it has passed. On the first day, by the
  daily run or at once when it is today, the year is ticked open to the parent form (once: a tick taken off later stays off) and every
  child with a place, no place for a later year and a next grade is asked; whoever is approved for this year later is asked by the next
  run, until the last day. Debts never matter. A window that can no longer open (its fees were taken away) stays closed and fails the
  daily run, so it is heard of. *The mail*: one for a family and all its children asked and not yet answered, to the login email and the mother's as every family mail,
  signed by the eldest child's institution; with two last days it names the earlier. A family without a chosen password is asked to contact
  the office. The bell carries the question until each child has an answer, however long the window (its other items leave after 60 days). *The queue*: 40 mails in all a run (the daily run and the
  hourly call), the invitations first, since a family without a login cannot answer; the first refusal of the mailbox ends that kind's mails for the run (an address refused for
  good must not keep the others from going). After the last day neither the mail nor the bell asks any more.
- **The parent's answer** (stage 5 PR 4; DR-49, DR-71; year-end drawing Y3, Y4, Y12). *On Home*, from the first day: each child asked, with
  this year's class and next year's grade, Re-register or Not coming back (with a reason). An answer that was sent says "Sent, waiting for the
  school" and can be changed until the school approves it, at the latest on the last day; then "Re-registered: Grade 3" with the letter. After
  the last day, and when the office has rejected the form, "Please call the school". *Not coming back* changes nothing else until the year end;
  a form that waited is rejected with that reason. *The page of one child* is filled in from the record: Contacts (each parent on record and
  the login email), Home, Transport, Health (Conditions, Allergies, Medication), the Emirates ID and the photo, each with Change; next year's
  fees for the next grade at the re-registration rate, with the sibling discount when it was given this year. The Emirates ID's number is not
  shown (a new card has the same one; it is asked only when there is none on record). *Re-register* makes an ordinary admission form at the
  institution the child goes to (KG 2: Raiz Learning Centre), of type re-registration, with the child's own admission number and next year's
  first day as the admission date, so nobody types them; answering again changes the form that waits and keeps what the office corrected on
  it. A new address and its pick-up pin are held on the re-registration and touch nothing of this year. Where the sent form differs from the
  record is kept for the office ("Changed"). The child's own mobile and WhatsApp, which the page does not show, follow a parent's number when they were that
  parent's. Refused: another family's login email, an area of another institution, a second open form with the child's number. *The office*
  (admission officer, institution admin; the asking institution's) opens the same page for a parent who calls, also after the last day, and
  says who said so and how. *A mark set or taken off while the form waits* moves the form to that grade, institution and year; at another
  institution the area is the one of the same name, and fees the office had changed start again from that institution's. The coordinator's note about a child who stays is on the office's list too.
- **The office, the answers and the sibling's discount** (stage 5 PR 5; C2, DR-18, DR-49; Q7, Q22, Q43 A; year-end drawing Y5, Y6).
  *Who has answered* (admission officer, institution admin; Admission → Re-registration, with the number not answered beside it): the
  asking institution's children under Not answered, Re-registered and Not coming back, and how many finish; class, and find by name,
  admission number or a parent's mobile; Export of the open tab. The tab Re-registered names where each child goes next year and what became of the form. *Remind all* mails each family with a child not answered, once a day at
  most, in the one queue of 40 a run, and rings the parent's bell again; Raiz reminds nobody by itself. *Answer for the parent* until
  next year's place is approved, also after the last day: who said so and how, for both answers, and for Not coming back the reason too
  (the parent's own window asks it, and the leaving certificate prints it; the drawing's window shows the first only). *Submissions* has
  a Year: with one picked the page lists that year's forms that wait, in two tabs, New families and Re-registration, the second with next
  year's grade, what the parent changed, the sibling's discount and the year's fees. *Something to check* keeps an answer out of
  "approve many": no photo on the form or the record, an Emirates ID that ended, a possible duplicate, this year changed since (a grade
  corrected, or a next grade in Masters, so that the child goes elsewhere; or the child has left), or a sibling discount of this year with no brother or sister who has a place
  or an answer waiting for next year. One whose brother's or sister's answer waits is approved after it: approving many takes them in that
  order. *Approving an answer* writes on the record only the sections the parent changed (or the office, on the form), emptied ones too; the
  child stays in the family they are in, and the login email moves only when the answer changed it; the home waits for the new year; the pin placed on the answer goes on next year's place, else this year's while neither the area
  nor the point changed (still verified at the same institution). A name, date of birth or a parent's name is the record's: it is changed
  on the student's page, not on the answer's form, and the admission number and type cannot be changed there. The letters of many wait in
  the queue; one approved on its own page goes at once. *The 10%* of a year follows the brother or sister: given when the later one is
  approved, taken off when a place whose year has not begun is given up and no other one has a place, given again on a return, at either
  institution, always with a fee note by the system; before the first payment the letter is priced again. "Not eligible" stays so, and one
  verified by hand with nobody chosen is taken off too when a brother or sister gives up and no other one has a place. *Next
  year's place given up alone* is the answer "Not coming back" with the withdrawal's reason. *A place given up before its year's first
  day* owes no one-time fees but the registration fee; a return charges them again.
- **Next year's classes and buses** (stage 5 PR 6; year-end drawing Y7, Y8). *School year*: Divisions, Allocation and Transportation's
  Students open on this year and take another one from a picker; the menu's numbers stay this year's. *From*, on next year's Divisions: the
  classes its children were in the year before, the largest first, and how many stay in the grade; nothing for a child new to Raiz. The other columns are the page's own, Allocated and Capacity as on screen 8. *Move a
  whole class* (academic coordinator, institution admin, on next year's page): a class of this year and one of next year, neither chosen for
  you (Q20 A); the window counts every child of the class once, by reason, and moves those whose place is approved for that grade and who
  have no class yet. The classes offered are the institution's own and, by their name and counts only, those of the other institution whose
  children come here (KG 2); next year's are of the next grade, or of the same one for the children who stay. The others wait under
  Allocation for that year once approved. The cards are made with the class, and more children than places warns, as every allocation does.
  *Who sees next year's class, and when*: the class teacher and the parents from the year's first day; until then a child at Raiz this year
  shows this year's class, the new cards are not on the parent's pages, a receipt or refund paper of next year names the grade alone, and no "Division allocated" mail goes out for it, then or later
  (Y7's rule; a child new to Raiz is mailed at once, as since 8 Dec 2026). *A bus place goes on by itself* when next year's place is
  approved: the same route and the same place in its order, from next year's first billed day, when the child rides to this year's last day,
  the area is the same, transport is still wanted and billed, and the trip has a seat on every day of the year; an order changed on this
  year's list later does not move next year's. Otherwise the child is Not assigned, with the reason: New student, New at the institution,
  Had no bus this year, Stopped this year, New area, This year's route changed, This year's trip is full, or No place yet. Every billed
  month of the new year is billed at its own price; a month skipped this year is not skipped again. The tab Keeps the place names each child's route.
- **The year's end and the leaving certificate** (stage 5 PR 7; DR-43, DR-49, DR-63, DR-71; Q42 B; year-end drawing Y0, Y9, Y10, Y12). *The night of the last
  day*, for each institution on its own dates, by itself and once: every place of the year is Completed, one without a class too. A child with a
  place for next year moves up; one not coming back, and one whose grade "Leaves", becomes Alumni from the last day with the certificate; one nobody
  answered for, or whose answer the office has not approved yet or has rejected, stays Active and waits. Requests still waiting are closed. *Year end*
  (institution admin, super admin; linked from Students in the year's last month and while a child waits): what is still open (not answered, answered and not
  approved, approved without a class, next year's classes without a class teacher), what the night does with how many children, and after it the
  children who wait, each with "What happens now?": Re-register for the parent (the office's page, for the year that has begun) or Not coming back with a
  reason, which rejects an answer that waited. Until then the child has no class, bus or new fees, and the parent still sees the old year; the
  parent's Home says "Please call the school". Only the institution admin and the super admin decide Not coming back then; the admission officer can still
  re-register the child for the parent, by "Re-register" on the student's page. A child re-registered then has no fees before the month it is answered in. If
  re-registration was never opened, every child of the year waits that way, one by one: it has to be opened in time. *A held home* reaches the family by itself on the first day of the year its answer is for, when the place still
  stands: the answer approved last wins, at either institution, and any change of the home made after the answer was sent wins over it. Transportation
  is asked to look at the brothers and sisters whose own answer did not say so. *The leaving certificate* is made by itself when a child leaves:
  withdrawn (at once, also for a day still to come), not coming back, or finishing; never for moving up, for next year's place alone given up, or for a
  child who never came. It prints Name, Admission number, Date of birth, Nationality, Parent (the father, else the mother), Joined (the first day at that
  institution, of this stay), Last class, Left on and Reason (as the office or the parent wrote it), with the institution's own number (RLC-TC-0007); the date
  beside the number is the day the child left. A correction on the student's page (name, date of birth, nationality, parent) makes a new version with the same number; a renamed class or
  institution does not. The reason and the last day of a child withdrawn this year are put right by taking the withdrawal back and entering it again; once the
  year is over they cannot be changed. A child back in the same year who leaves again gets a new version with the same number. The office prints it on the student's page. The
  family gets its download and its email only while the child owes nothing for any year at either institution (money due back does not count): at once when
  nothing is owed, else with the first run of the mail queue after the last payment; once for each leaving, never again for a correction. *Coming back
  later*: on the page of a child who has left, once that year is over, "Re-register" opens the office's page with a choice of grade and year (the grades in
  use with fees, in a year open to the form or the current one, at either institution); approved, the child is Active again under the same number, with
  the old years kept. One who comes back during a year is billed from that month. *A bus place* goes on by itself also for a place approved after the year's end.
- **Fees over two years** (stage 5 PR 8; DR-10; Q11; year-end drawing Y11). *Fee accounts* opens on the new year from its first day (once a child has a
  place in it), with a line on top for each earlier year of each institution that is still owed: "31 students still owe for 2027–2028", the amount, and "Open that
  year". Its figures are that year's own Pending tab, whatever grade, term or month is chosen below; a person of both institutions sees each
  institution's line apart. *Pending now* on the dashboard counts those debts too, a student once; the year's own figures and charts stay
  the year's. *Send fee reminder* asks for what the student still owes that institution for earlier years as well, on a line of its own;
  with a Term chosen the mail is about that term alone, as before. Sent from the old year's own list it names that year. It never asks for more than the old year still owes in all. *The
  parent's Fees*: with two years on the page every row names its year, and one that is over says "from last year" until twelve months have passed;
  an institution with nothing but such years comes first, without a This month column and with one Pay button; the pay pages name the year. Paid online, the oldest year goes first; at the counter the
  officer opens the year. Money paid too much in the old year is refunded, never moved to the new one. A receipt names the school year it is for and takes
  its number from the year the money is received.
- Later printing of one student's cards (Q21 A, the owner, 3 Dec 2026, word for word: "Q21A"): the student's record
  on screen 12 has Print ID card and Print OT card once the enrolment has a division, printing that student's current
  cards, as the Allocated dialog does.
- Screen 12 (M9a): all three staff roles see the students of their institutions and may export them (audited, as
  `students_csv`); rows are ordered by name. "Grade · division" filters by a grade or by one division. The fee is the
  year total of the student's frozen plan; the hint names "discount" when any discount is given and "differs from
  standard" when any line was changed, removed or added. A pupil from before the system shows no fee.
- Change status takes effect when it is recorded; the effective date is recorded with it (no change is scheduled for
  later). A parent's details cannot be kept without a name: clear every field to remove the parent (M9a).
- Screen 12 layout (M9a): Open shows the drawn Change status box under the list for that student, and below it the
  record, with the photo as its own section behind the switch. The reason's hint says "Required for withdrawn" (the
  wireframe's "rejected and withdrawn": a form is rejected on screen 5, never here). A Completed enrolment
  shows that no further change is possible this year.
- Staff passwords (M9b, owner's decision of 18 Nov 2026; not drawn in the wireframe): an invite or reset email links
  to "Set your password" (at least 12 characters, typed twice); "Forgot password?" on the sign-in page sends a reset
  link and never says whether the email has an account. Needed for the agreed sign-in rule (§6 Q9).
- The sign-in frame's line under the logo (sign in, "Forgot password?", set password) reads **"Get Rooted with
  Raiz!"**, Raiz's tagline (the owner, 9 Dec 2026; its wording as the brochures print it and the brand's own group photo
  beside it, 13 Dec 2026, P2.13).
- A student who does not take transport gets no "Transportation fee / year" line on the letter (M1; not drawn).
- Masters (M2): "Copy fees from another institution" fills an institution that has no fees yet for that year, with the
  other's tuition, fee types with amounts and transport prices; it never overwrites. The copies are the institution's own: grades
  are matched by program and grade name, an area it has not is added to its own list, and the screen says which grades
  it left out because the institution has none by that name (ADR-048). A blank
  fee box means "—" (the fee type does not apply to that grade). The fee rules panel is shown read-only: the rules are
  fixed in the fee engine. A super admin cannot change their own role.
- Review (M4): "Continue to fees →" saves the officer's confirmation (program · grade, type, admission number, date);
  status stays Submitted. Before the first Continue those four are inputs; afterwards they are a locked record behind
  the switch like every other section. A rejected form releases its admission number, but "next free" never offers it
  again. Admission numbers are upper-cased; letters, digits, "-" and "/" are accepted (legacy formats). Request info
  needs a note and Reject a reason. "Info received" moves a Needs info form back to Submitted (its place in the
  queue is its original submission time). The Emirates ID check warns "Not given" when there is no ID. The sibling
  search matches a name or admission number as it is typed (at least two characters, ten rows at most); grade and institution are
  the pupil's latest enrolment.
- Fees and approve (M5): Continue now opens the Fees tab. A line becomes the student's own only when the officer
  changes its box; saving with a box untouched never pins it, and a line set back to its standard amount follows the
  structure again. "+ Add fee" offers the structure's "selected" fee types (a fee type's own amount when left blank)
  and a one-off fee, one line per save; ✕ on a one-off line deletes it, on any other line it can be unticked later.
  Fees and discounts stay changeable behind the switch after approval (the letter's new version arrives with M6); a
  rejected form's fees cannot change. A pupil who opts into transport in an area the institution has no rate for gets
  no transport line, and the Fees tab says so.
- Approve (M5): a re-registration whose number belongs to a student with another name or date of birth is approved
  only after the officer ticks "Same child as …"; approving a re-registration refreshes that student's details and
  parents from the form, except fields the new form leaves blank (last year's photo or Emirates ID stays). A pupil
  who left as an alumnus may be re-registered with the old number (since stage 5 PR 2, DR-63; refused before). Approve is refused when the fees changed since
  the page was opened (another officer's save or a fee structure change): reload and check them. Bulk approve (Q2
  default) takes forms with a confirmed number and no open flags (sibling to verify, Emirates ID expired, photo
  missing, possible duplicate, sibling's email differs), at most 100 at once, approves each on its own and lists the ones it refused with the
  reason; the header box ticks every row that can be approved.
- Admission letter (M6): the title reads "ADMISSION FORM <academic year>" as on the template; values print in capitals
  except e-mail addresses, dates as DD-MM-YYYY. A blank field prints an empty line, and a parent the form does not name
  prints empty rows. Without transport the letter says "NO" and still prints the area (asked of everyone), with no
  pick/drop point and no monthly fee; the pick/drop point is the form's pickup point, else the villa. Without a
  letterhead the letter prints the institution's logo, name and address. A change to anything the letter prints makes
  a new version, including the institution's name, address, phone number, logo or letterhead and the names of its program, grade
  or academic year, while that year has not ended (§4.11); each version keeps the letterhead it was made with. The Letter tab opens once the form is
  approved; Print opens the browser's print dialog for the PDF. Coordinators never open a letter, since it
  prints the fees (the owner, 2 Jan 2027, ADR-067; `letter.read`), and do not open the review screens; ID and OT cards stay theirs. Logo and letterhead: JPEG, PNG or WebP up to 2 MB, stored as PNG up to 2000 px.

Decided by the owner (23 Nov 2026, after the audit):
- The two sign-in pages say whose they are, "Staff sign in" and "Parent sign in", and each has a link to the other (the
  owner, 28 Dec 2026). A refused sign-in keeps the email that was typed and empties the password (the owner, 29 Dec 2026).
- On a phone's browser "Install the app" stands on both sign-in pages and in the menu behind one's initials: it lists the
  steps for an iPhone and for Android. The installed app opens on the logo with a ring that fills in 5 seconds (the owner,
  29 Dec 2026; ADR-065).
- Staff sign in by email only. Screen 1's label "Email / staff ID" reads "Email": no staff IDs exist in Phase 1.
- A division can be renamed behind the division record's switch, and an enrolled student can move to another division
  of the same grade and year behind the student record's switch; the cards get a new version (screen 0: "Everything
  stays changeable"; screen 9: a changed division regenerates the cards).
  Built (ADR-022): the rename on screen 8's division record; the move as a "Division" section on screen 12, shown to
  the coordinator and the super admin for an Enrolled student, listing that grade's divisions of the year. A full
  division warns, as allocation does; the letter prints no division, so only the cards get a new version.
- "Option A" (23 Nov 2026): after approval an officer or the super admin corrects grade (same institution and year),
  admission type and admission date behind "Officer confirms"' switch on screen 5; the admission number stays. A
  grade or type correction re-prices the standard fees from the sheet, keeps the officer's discounts and one-off
  lines, shows the old and new totals before saving and gives the letter a new version; a student with a division
  goes back to "Approved, no division yet" and is allocated again (new card versions). A date correction only gives
  the letter a new version. Built: ADR-023. Once payments have started the new fees also ask for a reason, as F2 does, and
  every correction that changes the fees is written in F2's activity (stage 1, PR 8).

Decided by the owner (23 Nov 2026, second list):
- **Sibling, verified by hand**: the sibling may not be in the system yet, so the officer can record Verified without
  choosing anyone from the search; the search stays. Shown as "Verified: checked by hand, not in the system".
  Once a verdict is recorded the box shows it, with the search and the verdict buttons behind "Check again" (the
  owner, Q24 A, 4 Dec 2026).
- **Sibling, no age check**: the sibling must have joined earlier, not be older; the officer judges it. A sibling
  chosen from the search must still be active (at the verdict and again at approval; since stage 5 PR 2 in the form's own
  school year, §4.4). Supersedes Q21's answer.
- **Grade picker follows the institution** on screen 8 (a bug: the grade list kept the old institution's grades).
- **Allocate from one list**: the coordinator's "Submissions" (`/allocate`; "To allocate" for the super admin, whose
  Submissions is the officers' list) lists every approved student waiting for a division, across grades, each with
  its grade's divisions (allocated / capacity) and its own Allocate; a grade without a division links to screen 8.
- **Divisions under their grade**: "+ New division in GRADE-7" sits in the grade's card and asks for "A", not "7-A".
  Existing names are kept (rename one behind its switch).
- **Phone numbers without the country code**: a code picker (UAE +971, the only one for now) beside a 9-digit UAE
  mobile starting 5; a leading 0 or a pasted +971 is accepted. Stored as before, "+971500000000".

Decided by the owner (24 Nov 2026):
- **Allocated dialog**: Allocate on the coordinator's "Submissions" (`/allocate`) opens a dialog: the student, "GRADE ·
  Division · allocated/capacity" (an over-capacity note when over), and Print ID card / Print OT card, which print
  that student's current cards (one card on its own card-size page); Done closes it. Not a generate button: the cards were made
  by the allocation (CLAUDE.md). Screen 8's bulk "Move selected to … Allocate" is unchanged (its message stays in
  place; the whole division prints from screen 9).
- **Allocation, several at once** (owner, 7 Dec 2026, Q27 C, ADR-039): with one grade chosen, `/allocate` gets ticks
  and screen 8's "Move selected to … Allocate" bar; each row keeps its own Allocate and its dialog.

Decided by the owner (7 Dec 2026, ADR-040):
- **Several roles per person, given per institution** (for example accountant in both institutions; officer in one;
  accountant in one and officer in both). Super Admin stays global. This replaces "one role per person".
- **Fee collection moves to the admission officer, for the whole year**: no "until a division" limit; the officer also
  carries overpaid, has the payments log with its CSV, and sees every fee account in their institutions, withdrawn
  included. This overrides F9's decision log, P2.1 and ADR-028.
- **The accountant keeps** a read-only fees view (F1, F2, the term statement, the documents) and the payments log with
  its CSV: no collect, no fee changes, no carry.
- **Refund and cancel receipt** stay with the Super Admin and the institution admin.
- **A new role, Institution Admin**: all a Super Admin can do inside their institution: the admission and allocation
  work, refunds, cancels, the payments log, that institution's fee structure, receipt settings and class teachers.
  Shared setup (academic years, programs, grades, institution details) stays Super Admin. They invite staff and give
  any role, admin included, for their own institution only.
- **Admin of every institution = another Super Admin**: only Super Admins create Super Admins; the last Super Admin is
  never removed or demoted.

## 6. Questions and answers
Every question below is answered (the owner, 18 and 19 Nov 2026); each answer sits under its question. None is open.

For the client (ask at the v1.0 review; defaults in brackets are what we build until answered):
1. Needs info: how does the parent supply what is missing — call/WhatsApp to the office [default], or a resume link
   by email (needs mail sending and tokens)?
   **Answered (19 Nov 2026):** Office contacts the parent (phone, WhatsApp, or email by hand); no resume link.
2. Bulk approve: for new admissions the admission number must exist first. Officer sets it on each row during review
   [default: bulk approve only rows whose number is already confirmed], or auto-assign sequentially?
   **Answered (19 Nov 2026):** Yes: only forms whose number is confirmed.
3. Admission number format and scope: `RZ-YYYY-NNN` unique across both institutions [default]? Will any year exceed
   999 new admissions (then NNNN)?
   **Answered (19 Nov 2026):** **Changed.** Each institution gets its own editable admission-number format and
   starting number in its settings; counters are not shared, and a later institution may use a completely different
   system. Numbers already given never change. (ADR-019.)
4. Class teacher: a staff name list without logins is enough for Phase 1 [default]?
   **Answered (19 Nov 2026):** Yes for Phase 1; a teachers' portal later (`docs/deferred-items.md`).
5. Slice 8 carry-over: students whose letters were already issued from the sheet — the system still generates its own
   letter v1 at approval [default], or should the issued letter be stored as v1?
   **Answered (19 Nov 2026):** The system makes a new letter v1 for every student.
6. Parent communication: confirm nothing is emailed or messaged to parents in Phase 1 [default: nothing].
   **Answered (19 Nov 2026):** Nothing is sent by the system in Phase 1. Later the admission letter should reach
   parents by email or WhatsApp; decided later (`docs/deferred-items.md`).
   **Decided (24 Nov 2026, the owner):** the letter is emailed to the parents when it is issued, built with the fee
   collection portal's email (receipts too), once the school's email account works (go-live B2). WhatsApp stays
   deferred.
7. Transport at Raiz Global: same zones and prices as Raiz Learning Centre, or none?
   **Answered (19 Nov 2026):** The same zones and monthly fees as Raiz Learning Centre (migration
   `20261119125653_raiz_global_transport`).
8. The March 2026 prototype had an "on vacation" student status. Not in v1.0 — confirm it is not needed.
   **Answered (19 Nov 2026):** Not needed now (`docs/deferred-items.md`).
9. Staff sign-in: email + password with reset by email, super admin invites staff [default]. Is MFA wanted?
   **Answered (19 Nov 2026):** No MFA.
10. Data retention: rejected applications and their photos purged after 12 months [default proposal]; withdrawn
    students kept.
11. Term month labels only appear in the yearly fee table ("3 months", "4 months"); confirm no dates are printed.
   **Answered (19 Nov 2026):** Keep Term 1/2/3 with their month counts; no dates.
12. KG re-registration tuition: FEE DETAILS says 6,000 (1,800 · 2,400 · 1,800), but the KG quote tab of FEE QUOTATIONS
    shows re-registration as 1,800 · 2,000 · 1,800 = 5,600. Which is right [default: 6,000, the FEE DETAILS figure]?
   **Answered (19 Nov 2026):** 6,000. Closed.

Raised at the M3 review (13 Nov 2026); the bracketed default is what M3 builds:
13. Public form limit: 10 accepted forms per connection per 10 minutes [default]. Enough for an open day on the
    school Wi-Fi, or for families sharing a mobile carrier's address?
   **Answered (19 Nov 2026):** Raise to 50 accepted forms per connection per 10 minutes (ADR-011 amended).
14. "Emirates ID expired" flag: valid-to before today [default], or before the end of the academic year (the M4
    checks panel)? Should an expired ID block bulk approve?
   **Answered (19 Nov 2026):** As built: valid-to before today; a warning, it does not block.
15. "Possible duplicate" (same name + date of birth this year) looks across both institutions and includes rejected
    forms [default]. Acceptable for officers of one institution to see that flag?
   **Answered (19 Nov 2026):** As built: a warning only; the officer decides whether it is the same child. "This year" is
   any year whose days overlap the form's, since the two institutions' years are their own (stage 1, PR 2).
16. Required on the form: student email and mobile, one parent's name [default]; Emirates ID and photo optional
    [default], although the letter and ID card print the photo. Date of birth on or after 1 Jan 2000 [default].
   **Answered (19 Nov 2026):** As built.
17. Drop / pickup point: a place, defaulting to the villa [default, free text], or the service type the wireframe
    shows ("Drop and pick up")? Country of school and curriculum: free text [default] or fixed lists ("UAE / Other",
    "CBSE / Other" as drawn)?
   **Answered (19 Nov 2026):** As built (free text).
18. Phone numbers must start with a country code [default]. Accept local "05…" numbers and assume +971?
   **Answered (19 Nov 2026):** As built (a country code is required).
19. Dashboard: "This intake" and the per-institution counts leave out rejected forms; the All tab includes them
    [default]. The wireframe's figures add up as if all three counted every form.
   **Answered (19 Nov 2026):** As built.
20. Retention (Q10): the audit log keeps a full copy of every application for good, so purging rejected
    applications after 12 months would leave their details there. Purge the audit copies too, or keep them?
    **Answered by the owner (18 Nov 2026, M9b):** purge rejected applications 12 months after rejection, with
    their photos and their audit copies (Q10 too).

Raised at M4 (14 Nov 2026):
21. Sibling verdict: "Verified: apply 10%" is refused unless the chosen sibling is an active student and older than
    the child [default, data-model §6]. The wireframe says "checked by hand at approval": should the office be able
    to record Verified anyway (a warning instead of a refusal)?
   **Answered (19 Nov 2026):** As built: refused unless the sibling is older and active.
   **Superseded (23 Nov 2026, the owner):** no age check; a chosen sibling must be active; Verified with no one chosen
   is a check by hand (§5, second list).

For the user (engineering): see `docs/status.md` → Decisions pending.

## 7. Sources
- `docs/wireframes/raiz-admission-wireframe.html` v1.1 (screens 0–13) and the three SVG diagrams beside it.
- `docs/initial client doc.pdf` — the nine portals; interface 1 is Phase 1.
- `docs/raiz phase 1 initial wireframes cha.txt` — client's numbered change list.
- Google Sheets "FEE QUOTATIONS" (fees, sibling rates, transport zones) and "ADMISSION FORM 2027-2028 (Responses)"
  (form fields, letter template); Google Doc "Raiz ERP Start" (journey, hierarchy). Read through the Drive/Sheets
  connectors; never copy real family data out of them.
- `docs/handoff.md` — design-phase record (historical).

---

# Part 2 — Phase 2, Fee collection

The written form of `docs/wireframes/raiz-fee-wireframe.html` v0.5 (screens F0–F9, decision log on F9), agreed by
the owner for the client on 24 Nov 2026, plus the client brief (interface 2: collect fee, invoice, refund, refund
letter) and the items parked for it in `docs/deferred-items.md`. How it fits the other portals:
`docs/blueprint.md`. Labels as in Part 1; everything below is **Confirmed** (the owner, 24 Nov 2026) unless marked.
Built now: Phase 1 and Phase 2 go live together as Release 1 (the owner, 24 Nov 2026), after one acceptance test
covering both.

## P2.1 Who and what
- Every student from **approval** onwards is in fee collection; withdrawn students stay, for refunds. AY 2027–2028
  onwards; 2026–2027 is finished in the client's sheet, nothing imported (F0).
- **Accountant**, a new role, limited to the institutions the super admin assigns, like the other roles. Changed by
  the owner, 7 Dec 2026: the **admission officer** collects, adjusts and carries overpaid for the whole year, from
  approval on, with no "until a division" limit, and has the payments log and its CSV; the accountant has a read-only
  fees view (F1, F2, the term statement, the documents) and the payments log with its CSV. Refund and cancel receipt
  are the **super admin's** and the **institution admin's** (inside their institutions). The academic coordinator does
  not see fee collection (F7). The earlier rule (officer only until a division, 24 Nov 2026, ADR-028) is replaced by
  ADR-040.

| Action | Super admin | Institution admin | Accountant | Admission officer | Coordinator |
|---|---|---|---|---|---|
| Find students, see fees | ✓ | ✓ | ✓ | ✓ | — |
| Collect fee | ✓ | ✓ | — | ✓ | — |
| Untick months, add a fee, change an amount | ✓ | ✓ | — | ✓ | — |
| Carry overpaid to the next term | ✓ | ✓ | — | ✓ | — |
| Refund (owner, 8 Dec 2026: the accountant too) | ✓ | ✓ | ✓ | — | — |
| Request a refund (owner, 8 Dec 2026) | — | — | — | ✓ | — |
| Approve or decline a refund request (8 Dec 2026) | ✓ | ✓ | ✓ | — | — |
| Cancel a receipt | ✓ | ✓ | — | — | — |
| Payments log and its CSV | ✓ | ✓ | ✓ | ✓ | — |
| Receipt settings | ✓ | ✓ | — | — | — |

Each ✓ holds in the institutions where the person has that role (Super Admin: all). A person with several roles has
the union, institution by institution.

## P2.2 Find and list (F1)
- One box finds a student by name or admission number as you type, narrowing with each letter. It matches the name
  from the start of any word on (so a full name too), and an admission number from its start or by its last digits; case ignored. Each suggestion
  shows name, admission number, grade and division, and pending.
- Filters: academic year, grade, division, payment (all · pending · nothing due · overpaid), term; institution for
  staff with more than one.
- Term states: Not due · Unpaid · Part paid · Paid · Overpaid; "—" for a term with nothing to pay.
  "Not due" only while nothing is paid on a term not yet due; money paid ahead shows as Part paid, Paid or Overpaid
  at once (the owner, Q23 A, 4 Dec 2026).
- **Export CSV** of the filtered list for follow-up calls: student, admission number, grade and division, parents'
  phone numbers, each term's total, paid and pending; logged in `export_log` like the Phase 1 exports.
- **Owner, 8 Dec 2026** (P2.12): Export offers CSV, Excel and PDF, the PDF laid out as a **call list** (parents' names
  and mobiles, amount due, a Notes column). A **Month** picker (April … March) shows what each student should have
  paid up to and including that month against what is paid (the client's monthly payers); fees stay due by term and
  Pending without a month is unchanged. One-time fees count in their term's first month.
- **Owner, 9 Dec 2026**: F1 opens on **Pending** ("All" one tab away, kept once chosen); its dropdowns apply when
  chosen, as on every list.
- **Owner, 12 Dec 2026**: the find box looks in **every payment tab**, whichever is open (§4.3). A student found outside
  the Pending tab cannot be ticked for a fee reminder there. Export keeps to the open tab: the box is not part of it.

## P2.3 Months, terms and the student's fees (F0, F2)
- **The year says its billed months** and the month Terms 2 and 3 start in (Masters, Academic years; stage 1, ADR-050). Today's years
  have ten: **Term 1** April–June, **Term 2** September–December, **Term 3** January–March. A term is **due** from the first of its
  first billed month, or from the year's first day when that is later: 1 April, 1 September, 1 January. **Pending** = what is due so far and unpaid;
  a student's own figure for today is labelled **"Pending now"** on every screen (owner, 13 Dec 2026).
- An approved child keeps the billed months the year had at their approval: a month added later changes nobody's fees. A month that an
  approved child has ticked cannot leave the year's billed months or change its term.
- Every monthly line, **tuition included**, has a tick for each billed month, all ticked at first. Unticking a month removes its
  amount from its term; term, year and pending follow. Whole months only (no part months).
- Tuition stays 30 / 40 / 30 (Part 1 §4.5). Each term's tuition is shared across its months in whole dirhams; when it
  does not divide evenly the first months take one dirham more (5,255 → 526 · 526 · 525 | 526 · 526 · 525 · 525 |
  526 · 525 · 525). With nothing unticked the terms equal the admission letter's yearly table, Term 1 including its
  "on admission" column (Aisha: 600 + 2,717 = 3,317).
- One-time fees in the plan at approval belong to Term 1, or to the term their fee type names (owner, 7 Dec 2026). A
  one-time fee added later falls in the term chosen when it is added, the current term at first (owner, 7 Dec 2026;
  this replaced "the term of the day, with no choice of term").
- **Joining mid-year:** when the confirmed admission date is after 1 April of the academic year, the months before
  the admission month start unticked on every monthly line, and the plan's one-time fees go to the term of the
  admission date (P2.11). The letter prints what the family pays: each term and the year count only the ticked
  months, and "Transportation fee / year" is the ticked months × the rate.
- The student page shows each term's total, paid and pending, the year, the fee lines with their months, every
  payment, and an activity log (who, when, why).

## P2.4 Changes behind the switch (F2, F8)
- Month ticks, amounts and added fees sit behind the 🔒 switch, as every saved record does. Unlocked: tick or untick
  months, set a one-time line's amount or remove it (tuition is never removed, only its months unticked), **+ Add
  fee** (own particular, one-time or monthly; a monthly one starts ticked from the current month to March).
- **A month's own figure (owner, 7 Dec 2026):** every fee keeps one amount for every month, and tuition its
  30 / 40 / 30 shares; behind the switch any ticked month of any line, tuition included, can be given its own figure
  for this student, and an empty box puts it back. A changed month keeps its figure when a discount changes; a grade
  or type correction (ADR-023) puts tuition and fee-type months back to the sheet's, transport and one-off months keep
  theirs.
- **Add fee asks the months or the term (owner, 7 Dec 2026):** a monthly fee shows its ten ticks,
  ticked from the current month to March at first; a one-time fee a Term picker, the current term at first.
- **Transport is read only here** (stage 3, DR-68, ADR-056): its months, area and amount change only in Transportation (Change area, Stop
  transport, Skip months, Add student), from this month or the coming ones, each with the difference shown before it is saved and a
  reason. Each area has its own line; coming back to an earlier area bills that line at its old price. A special transport price for one
  child is set on screen 6, before approval.
- **A parent's transport request** (stage 3, R8): start, stop or skip months, one waiting for each child; the transport coordinator accepts it, which makes the
  same change with the parent's words as its reason, or declines it with a reason. The parents get an email either way. A month that has passed while it waited is
  left as it was. The parents' own page for sending one comes with the Parents portal.
- **The pick-up pin** (stage 3, C5): the parent places it on the map; the transport coordinator opens it and verifies it. Until then
  the child's page says so and the bus's list, on screen and on paper, marks "Pin not verified". Moving the pin, or a new area or
  pick-up point, takes the verification off; no fee or document moves. The parents' page for placing it comes with the Parents portal.
- **What waits, and the Bus line** (stage 3, R1, T7, T12): the dashboard and the bell of Transportation list the waiting requests, the students
  not assigned, a new address and next year's transport to check, for the transport coordinator, the institution admin and the super admin;
  Students and Requests carry their numbers in the menu. A mark is listed only for a child who uses transport. The dashboard's Seats shows each
  trip of each bus. The class teacher and the office read "Bus 1, Baniyas route" (of today) on the student's page, or "Not assigned".
- At least one tuition month stays ticked ("Tick at least one month", 30 Dec 2026); only a withdrawal takes them all off.
- Once payments have started, saving a fee change needs a **reason**, kept in the activity log; a correction after approval
  (ADR-023) too. A **Completed** year's fees and discounts stay as they are; what is owed on it is still collected.
- **After approval** fees and discounts change only in fee collection (F2 has screen 6's discounts box); screen 6
  shows them without its switch, with Open fees. Until the first payment a change re-issues the admission letter;
  after it the letter keeps its fees, and only a grade, type or date correction (ADR-023) re-prices it, its new totals
  showing the difference as pending or overpaid (P2.11).
- **Withdrawal** (screen 12): every month after the effective date's month is unticked on every monthly line; what was
  paid beyond what is owed shows as Overpaid. Change status then says what is still owed or due back for the year, and a
  refund request waiting for that child says "Withdrawn on …" with what is due back now; it is not declined by itself.
  A child who comes back in the same year (§4.10) has those months ticked again from the month of return.

## P2.5 Collect fee and the receipt (F3, F4)
- Amount (whole dirhams, never more than the year's balance), **mode** POS · Cash · Nomod · Account transfer · Other
  (no cheques), **reference** (needed except for Cash), note (needed for Other), **received on** (today by default;
  earlier allowed, never later).
- **Figures offered** (owner, 7 Dec 2026, Q27 C, ADR-039): buttons fill the amount with Pending now, the oldest
  owed term or the year balance; nothing is filled on arrival. The mode is marked required, Save payment shows the
  amount, and the saved payment's receipt opens as "Payment saved" with its number and **"Next student"**, back to Fee
  accounts (owner, 13 Dec 2026). The father's name stands beside the student's: whoever pays gives it at the desk.
- A payment pays the **oldest unpaid term first**; anything more flows into the next term, even before it is due.
  An amount above Pending now asks once before saving and names where the extra goes (owner, 8 Dec 2026). While nothing
  is due yet (before the year starts) a payment that stays within the first term that still owes saves without the
  question; only what goes past that term asks (the owner, 10 Dec 2026, Q32 B, word for word: "For q32 , dont ask").
- Saving the payment creates the **receipt** ⚙ with the next number. A payment and its receipt never change; a wrong
  one is cancelled (P2.6).
- The receipt prints as **TAX INVOICE**, as today: logo, address, TRN, number, date of issue and the received date
  when earlier; student, admission number, parent, grade and division, academic year; the fee lines of each term the
  payment went to and the term total; the term's payments and this one; total paid and pending; the VAT split; amount
  in words, mode and reference; bank details; signature. Discounts are named under tuition, worded as on the letter.
- **VAT** is 5% on every fee, tuition included, and inside the price. The receipt splits the payment into amount
  before VAT and VAT, to the fils (ADR-025); everything else stays in whole dirhams.
- The first print, download or email is the original; every later one is marked **COPY** (P2.11).
- A printable **term statement** (no number, no VAT) from the student page, for any term, any time.

## P2.6 Overpaid, refunds and cancelling (F5)
- A term paid beyond its total shows **Overpaid**. The accountant or super admin **carries** it to the next term (a
  move between terms, no receipt, shown in both terms' payments) or the super admin **refunds** it. In Term 3, refund
  only; nothing is carried into the next year (promotion is deferred).
- **Owner, 8 Dec 2026** (P2.12, ADR-041): the **accountant refunds** too (not cancel). The admission officer sees
  **Request refund** on an overpaid term (amount, reason); the accountant, institution admin or super admin of that
  institution approves it (the refund runs as above) or declines it with a reason; they see a count beside "Refund
  requests" and get an email. While a request waits, that term's money is not carried (30 Dec 2026): Carry comes back
  once the request is declined.
- A **refund** records amount (up to the overpaid), date, mode, reference and reason, and generates the **refund
  letter** ⚙ with a **credit note** for its VAT. Raiz holds a learning centre licence, not ADEK's: ADEK's refund rules
  do not apply; no refund policy is quoted (one can be added if Raiz writes one).
- **Cancelling a receipt:** super admin only, with a reason. The receipt keeps its number and prints CANCELLED; a
  credit note reverses its VAT; its amount leaves the term's payments. Receipts, credit notes and refund letters are
  never deleted. A cancellation that would leave a term with less than nothing paid is refused (P2.11). **"Cancel receipt"** sits
  at the foot of the payment's receipt ("Cancel payment" on the row of a carried-over payment, which has no receipt), not in its row; a cancelled row shows its reason and links its credit note
  (owner, 7 Dec 2026, Q27 C, ADR-039).

## P2.7 Payments log and settings (F6, F7)
- Every receipt, refund and cancellation, newest first; filter by dates, mode and who took it; totals by mode; CSV
  with VAT and amount before VAT. Accountants and the super admin, each for their institutions.
  The summary shows money received by method, refunds, and the period's net total once (received minus refunds);
  the screens say "Method" (the CSV and the receipt keep "Mode"). The owner, Q24 A, 4 Dec 2026 ("Q24 A").
  Opened from the dashboard's Today's collection with one institution chosen there, the log, its totals and its
  export are narrowed to that institution, named under the filters with Clear (the owner's changes of 8 Dec 2026,
  PR 4); the log has no institution picker of its own.
- Per institution, behind the switch (screen 10): TRN, bank name, account name, account number, IBAN; **receipt
  number format** and first number; **credit note format** and first number, set as admission numbers are (ADR-019). The
  first numbers are those of the academic year the money is received in; a new year starts at 1 (stage 1, DR-51).
  `{T}` in a format is the term of the payment date (P2.11); `{YYYY}` the academic year (a year token is required; both
  follow the year the money is received, whichever year it pays for: the owner, 18 Dec 2026, Q11); the counter restarts each academic year and a number is
  never reused. A changed format affects the next number only.

## P2.8 Email to parents (F4, F8)
- Each receipt is emailed as a PDF to the family's email on file (the form's required Email ID and the mother's; Q33
  below) when the payment is saved; **Send
  again** on the payment. The admission letter is emailed when it is issued at approval; **Send to parents** on the
  Letter tab sends the current version. With no email on file nothing is sent and the screen says so.
- Needs the school's email account (go-live step B2); until then documents are printed or downloaded. Nothing goes by
  WhatsApp (deferred).
- **Who is written to** (the owner, 10 Dec 2026, Q33, word for word: "Required email id is better and mothers"): every
  mail to the family goes to the form's required **Email ID** (after approval the student's own Email ID, copied from
  the form) and to the **mother's** Email ID, the same address once. The father's Email ID is kept on file and not
  written to. Replaces "the father's and mother's email on file" above and in the decision logs of 8 Dec 2026.
- **Owner, 8 Dec 2026** (P2.12, ADR-041): in Release 1 (no longer after go-live), and every step: form received (its
  reference), more information needed (the officer's note; the parent contacts the office), not accepted (no reason
  given), approved (the letter), division allocated, payment (the receipt), refund (refund letter and credit note),
  receipt cancelled (credit note), and **Send fee reminder** on the fee list's Pending tab (by hand, never on a
  schedule). Approvers get an email when a refund is requested. Mail goes out in the institution's name from the
  school's mailbox; the sign-in mail (invites, "Forgot password?") already uses it (30 Nov 2026).

## P2.9 Assumptions (confirmed by the owner, 24 Nov 2026)
"At admission" for the officer = from approval until a division (replaced 7 Dec 2026: the officer works the whole year, P2.1); due dates as in P2.3; the monthly tuition split as in
P2.3; a monthly fee added mid-year starts ticked from the current month; the month of a withdrawal's effective date is
still charged; a payment is at most the year's balance; carrying makes no receipt and no VAT entry; cancelling is the
super admin's, with credit notes from each institution's own series; afternoon ("AN") students are ordinary
divisions; `{T}` as in P2.7.

## P2.10 Not in Phase 2
Online payment by parents, anything by WhatsApp, carrying money into the next year, cheques, expenses, reports and the
VAT register (Accounts), and paying a one-time fee monthly (add it as a monthly fee instead).

## P2.11 Decided after the plan-ready review (24 Nov 2026)
The owner's three answers, and the lead's decisions on the points an independent review found before planning:
- **Academic year 1 April – 31 March.** The billing months need it; production's 2027–2028 row still says 1 September
  – 30 June (M9b masters) and is corrected by a migration in M10. Phase 1's Emirates-ID check reads the year's end,
  which moves to 31 March.
- **The term of a date**, one rule everywhere (a fee added later, where a monthly fee's ticks start, the mid-year
  joiner, the receipt's `{T}`): up to the end of Term 1's last billed month → Term 1 (dates before the year starts included, except
  for the receipt's `{T}`: the owner, 18 Dec 2026, Q11), then up to the end of Term 2's → Term 2, then Term 3. In today's years: up to
  30 June, 1 July – 31 December, from 1 January.
- **Fees and discounts after approval change only in fee collection** (the owner): F2 has the discounts box screen 6
  has (sibling, the officer's discount with its reason), behind the switch; screen 6 shows fees and discounts without
  its switch, with Open fees.
- **The letter** (the owner): until the first payment, a fee or discount change re-issues it, as in Phase 1. After the
  first payment it keeps its fees: a new version for another reason (a name, a photo) prints the previous version's
  fee section, and only a grade, type or date correction (ADR-023) or a return in the same year (§4.10) re-prices it.
  **A withdrawal makes no new letter**, paid or not (the owner, 30 Dec 2026): the letter is the admission's and keeps its fees and
  transport as they were; leaving has its certificate, and the lower fees show in Fee collection.
- **Carry-over at go-live** (the owner): payments taken in the sheet keep their original tax-invoice numbers, recorded
  as paid with no new receipt; each institution's first receipt number is set to continue after the sheet's last.
- **The original** of a receipt is its first print, download or email; every later one says COPY. COPY and CANCELLED
  are drawn on the PDF, never stored.
- **Cancelling** is refused if it would leave a term with less than nothing paid (its money was carried or refunded
  since); nothing moves money back, so a mistake on such a receipt is put right with a refund or a new payment (the
  owner, Q5, 28 Nov 2026 23:05 UAE, word for word: "Q5 A").
- **Imported money** (the owner on WhatsApp, 29 Nov 2026 09:42 UAE, word for word: "Q6 A, Q7 A"): a term overpaid
  by a payment carried over from the sheet is refunded like any other (refund letter and a credit note of our series,
  VAT split as usual; Q6 A). A wrong imported payment (a typing mistake) is cancelled by the super admin with a
  reason, like a receipt but with no credit note, number or document (it has no VAT of ours); its money leaves the
  terms and F2 and F6 show it as cancelled (Q7 A).
- **Year balance** = the three terms' totals as they stand − what is paid.
- **Receipt formats** need a year token; two formats that differ only in counter width count as the same; an
  institution's receipt and credit-note formats differ; the database refuses a repeated number. Each institution's numbers
  are its own: the two may use the same format, and their sheets may hold the same numbers (ADR-048).
- **Who reads money documents:** receipts, credit notes and refund letters under the fee permissions (ADR-028), not the
  coordinator's `document.read`.

## P2.12 The owner's changes of 8 Dec 2026
Asked in an app session, 8 Dec 2026; the owner approved the recommended answers ("use defaults"). Plan
`docs/plans/changes-8dec.md`, ADR-041. In short (the sections above carry the detail):
1. Every step emails the parents (P2.8, §5); staff sign-in mail already works.
2. Exports of the four lists as CSV, Excel and PDF (§4.3, P2.2); the fee list's PDF is a call list.
3. Paying above Pending asks first (P2.5).
4. The accountant refunds; the officer requests a refund, an approver decides (P2.1, P2.6).
5. Class list with both parents' names and mobiles; Remove division while empty (§4.8).
6. Cards one per 85.6 × 54 mm page; the QR carries name, admission number, class and both parents' names and mobiles
   (§4.9).
7. Activity: the latest 5, then "Show full activity" (§4.3, F2).
8. A dashboard with charts and percentages, today's collection and pending now; its design approved first (Q31).
9. A Month picker on the fee list for monthly payers; fees stay due by term (P2.2).

## P2.13 The owner's changes of 13 Dec 2026: the brand redesign
The owner read the brand and design audit (`docs/design/brand-audit/`) and approved every correction, 13 Dec 2026, in an
app session. Plan `docs/plans/brand-redesign.md`, ADR-044. What changes for a person using the app (each is written into its
section above by the pull request that builds it):
1. The sign-in photo is the brand's own group photo; the tagline reads "Get Rooted with Raiz!".
2. Fee accounts' tab "Fully paid" reads **"Nothing due"**: it also holds families with nothing due yet. What it counts
   does not change.
3. What a student owes today is called **"Pending now"** on every screen; each term shows what is left of it.
4. After a payment, **"Next student"** goes back to Fee accounts; the red button is named "Cancel receipt".
5. An application shows its next step as one main button from the start.
6. The dashboard's waiting list sits under the admission figures; every figure, chart and list stays.
7. The parent form says where the letter and receipts are sent and which institution has which grades, shows how far the
   parent is, and keeps the typed answers on the phone until the form is sent.
8. Raiz Global is green and Raiz Learning Centre purple wherever a colour stands for them.
9. The parent form, and the page after it, show each institution's number to call, set in Masters (the owner, 14 Dec 2026).

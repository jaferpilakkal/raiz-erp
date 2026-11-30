# UAT end to end on the live site: plan and results

The agent's own pass of the client's acceptance test (`docs/runbooks/uat.md`, steps 1–88), on production at
`https://app.raizlearning.ae`, in the Claude app's built-in browser pane, before the client's UAT, the wipe and sign-off
(`docs/runbooks/go-live.md`, "Go-live day" step 8 and B9). Every step keeps its number from `uat.md`; this file adds
who runs it, the fictional data to type, the figures to expect and, during the run, the result. What each screen and
document must show comes from `docs/requirements.md` (Part 1 and Part 2), `docs/wireframes/raiz-admission-wireframe.html`
v1.0 and `docs/wireframes/raiz-fee-wireframe.html` v0.4.

**Status.** Plan written 30 Nov 2026. The run waits for both gates below. Results: not run yet.

## Gates: the run starts when both hold
- **G1.** The document redesign (session "doc-redesign") is merged, deployed to production, and the smoke test is green
  after it. The redesign's PR is read first: its layout notes join the document checks below.
- **G2.** The owner says the client's settings are entered (go-live B8): on screen 10, for both institutions, the
  licence number, address, logo, letterhead, admission-number format and first number, and the Receipts box (TRN, bank
  and account name, account number and IBAN, receipt and credit-note formats and first numbers); on screen 11, the fee
  figures checked against the FEE QUOTATIONS sheet. Without a TRN no payment can be saved ("Set the TRN on screen 10
  first"), so every step from 60 on, and 76, waits for it.

## Ground rules
- **Fictional data only**, from the table below: names that are plainly invented, `@example.com` emails, `50 000 00nn`
  mobiles, no real Emirates ID. The only real addresses are the three the owner gives for the staff invites.
- **The agent never** types a password, runs the wipe, deletes anything, changes a master or a setting (screens 10 and
  11, Supabase, Vercel, GitHub), takes the autopilot lease (the doc-redesign session holds it), or pushes outside its
  own `claude/` branch. Steps of `uat.md` that change a master are left to the client's UAT: 5 (a transport rate), 6's
  "add a fee type", 8 (a staff member, kept for good), 30 (a new division, kept for good) and 85 (a receipt first
  number). Steps 5 and 85 put the value back, so they run here only if the owner says yes at the time.
- **The UAT's own test accounts** are test data: steps 45, 74 and 76 change their institutions and put them back.
- **Divisions.** None is decided yet (status, 30 Nov), and the wipe keeps divisions, so this run creates none. It uses
  the existing test division **3-A** (Raiz Learning Centre, GRADE-3, capacity 25), so the students who need a
  division are GRADE-3, not GRADE-7 as in `uat.md`. If the client has renamed 3-A by then, use its new name. Steps
  that need a second division, or one in GRADE-4 or KG-1 (38's move, 40's re-allocation in GRADE-4, 77), are skipped
  unless the client has made one.
- **A real bug** found here is fixed by its own small PR (a failing test first, then the fix, the normal flow), linked
  in "Bugs found". The step is run again once the fix is live.

## Accounts and the two addresses
| Code | Who | Institutions | Made by | Signs in at |
|---|---|---|---|---|
| SA | the owner's super admin, already signed in | all | B10 | the main address `https://app.raizlearning.ae` |
| OFF | "UAT Officer Example", admission officer | Raiz Learning Centre (more in 45 and 76) | invite, step 42 | the second address |
| CO | "UAT Coordinator Example", academic coordinator | both | invite, step 42 | the second address |
| ACC | "UAT Accountant Example", accountant | both | invite, step 42 | the second address |
| PARENT | nobody signed in | — | — | the second address, before anyone signs in there |

- **Emails:** three addresses the owner gives, one per invite, each a mailbox the owner can open (for example their
  own mailbox with `+uat-officer`, `+uat-coordinator`, `+uat-accountant` before the `@`, if it accepts that). They are
  written in the session only, never in this file or a commit.
- **Two addresses, two sessions.** The browser keeps one sign-in per address. SA stays signed in at the main address
  for the whole run; OFF, CO and ACC take turns at the second address, `https://raiz-erp-six.vercel.app` (the same
  production deployment and database). So a role change costs one sign-in, not two. Pre-flight P2 checks that the
  second address serves the same build without redirecting; if it redirects, every role change at the main address
  is a sign-out, the role's sign-in, and the owner signing SA back in afterwards.
- **Passwords** are typed by the owner only. Invite and reset links (they go to the main address) are opened in the
  owner's own browser or phone, never in the pane, so SA's session in the pane is not replaced.
- After the run the accounts stay; the owner deletes them in Authentication → Users before go-live (B10).

## What only the owner's hands can do
1. **Sign in** at the second address as OFF, CO or ACC when a block starts (about five times; the order is below).
2. **The lock switch's question.** The switch asks through the browser's own confirm dialog, and the pane closes it
   as "Cancel" when the agent clicks (seen 28 Nov). Pre-flight P3 picks the way through, once:
   - **A** (preferred): when a step says "unlock", the agent asks, the owner clicks the 🔒 in the pane and OK, and the
     agent carries on with the open fields.
   - **B**: if the pane closes the question for the owner too, the agent asks the owner's yes, then answers that one
     question OK with a one-line script before its click (`window.confirm` returns true once, then is restored). The
     unlock is still recorded with the signed-in name, as with a click.
   - **C**: if neither works, unlock steps are "blocked, pane" and the client walks them in their UAT.
   The pane's own "Cancel" is used where a step asks for Cancel (step 3, 57).
3. **Pick a photo file** in the file picker (steps 9, 12, 37): the agent makes a drawn placeholder, `uat-photo.png`
   (initials on a plain background, no face), in its scratch folder and gives the owner the path.
4. **Email** (steps 42, 43): open each invite and the reset mail in their own browser, set the password.
5. **Scan a QR** with a phone (step 31, once per card kind): the pane cannot read a QR inside a PDF.
6. **Section P** (79–83): run the import script from a helper the agent writes, in the owner's Terminal tab, which asks
   `DATABASE_URL` and `SUPABASE_URL` at hidden prompts and clears them at the end; the agent reads only the report.
7. **Look at a print dialog** once (step 24) if the pane does not show it.

## Order of the run (by role; numbers are `uat.md`'s)
| Block | Who, where | Steps |
|---|---|---|
| 0 | SA, main | pre-flight P1–P9; 1, 2, 3, 4, 6 (Cancel only), 7, 49, 50; 42 (send the three invites) |
| 1 | PARENT, second, 375 px | 9, 10, 11, 12, and form 5 (for 48) |
| 2 | OFF, second | 42 (signs in), 44, 46; SA ticks Raiz Global (45, first half); 13–28; form 2 approved; 41; 48; 39 (first part); SA unticks Raiz Global (45, second half) |
| 3 | CO, second | 47, 78; 29; 31; 32; Farah allocated; 33; 34; 38 (skipped unless a second division) |
| 4 | OFF, second | SA ticks Raiz Global again (for 76); 35, 36, 37, 38's officer check, 39 (second part), 40 (SA stands in for the coordinator's parts), 76; then 43; SA unticks Raiz Global |
| 5 | ACC, second | 51–66, 67 (blocked, M15), 68, 75 |
| 6 | SA, main | 69, 70 |
| 7 | ACC, second (still signed in) | 71, 72, 73 |
| 8 | SA, main, and the owner's Terminal | 79–84, 86, 87; 74 (untick Raiz Global for ACC) |
| 9 | ACC, second | 74 (the check), 86 (the accountant's view); SA ticks Raiz Global back |
| 10 | SA, main | every UAT account's institutions read back to its invite; 77, 85, 88 recorded as not run here |

Where a step only repeats an action already proven for that role, and the role changes nothing on the screen, SA may
stand in to save a sign-in; the result says so (40's screen 8 look and re-allocation).

## Evidence
- **Per step**, in its Result line: pass, fail or blocked (with the reason), the figures read off the screen (terms,
  totals, numbers), and the screenshot ids. A fail says what was done, what was seen and what was expected.
- **Every screen visited:** (C1) no console error from the app (`read_console_messages`, errors only; noise from the
  browser itself is noted once in pre-flight P8 and not counted); (C2) the word "edit" nowhere in the visible text
  (CLAUDE.md); (C3) money in whole dirhams with thousands separators, fils only in the VAT block of a money document.
- **Screenshots** at desktop width and at 375 px (the pane's mobile preset) of: `/apply` (each form section), the
  sign-in page, dashboard, submissions, screen 5, screen 6, the Letter tab, divisions, the coordinator's Submissions and
  its Allocated dialog, students, screen 10's Institutions with the Receipts box, F1, F2, F3, the payments log and the
  term statement. At 375 px also (C4): no sideways scroll (`document.documentElement.scrollWidth` not above
  `window.innerWidth`, read with the pane's script tool) and nothing cut off. PDFs at desktop width only (A4).
  Screenshot ids are the step and width (`62-d`, `62-m`). The pane's screenshot tool returns images to the session,
  not files: they stay in this session's transcript, which can be exported for the client; a fail is also described
  in words.
- **CSV exports** (14, 35, 55, 73) are read from the response in the network panel: status 200, the file name, the
  header row and the rows. With the owner's yes (P6) they and the PDFs are also saved to the agent's scratch folder,
  outside the repository, to read the text exactly.

## How each document is checked
Every document is opened, read field by field against the list below, and screenshotted. Money in whole dirhams with
thousands separators (6,500), dates as the document prints them, capitals as the letter prints them. A field that is
missing, wrong or not in the wireframe is a fail. The redesign's layout notes (G1) are checked as well.

**Opening money documents.** Each serve of a receipt, credit note or refund letter is recorded, and the first is the
original; every later one prints COPY. So a money document is opened only when its step says, through the app's own
link (inline: `?via=print`), never fetched by a script first.

- **D1 Admission letter** (steps 23–26, 36, 40, 41; wireframe screen 7, requirements §4.7 and §5 "Admission letter
  (M6)", P2.11). Letterhead from the institution record (or its logo, name and address when it has none). Title
  "ADMISSION FORM 2027-2028". Admission details: date of admission (DD-MM-YYYY), photo, admitted program, admission
  number, admitted class, admission type. Student details: name, date of birth, gender, nationality & state, email
  (lower case), Emirates ID number and valid upto, mobile, WhatsApp. Parent details: father and mother, each name,
  profession, email, mobile, WhatsApp. Previous academic information: school, completed class, country, curriculum.
  Medical information. Conveyance: transportation required YES or NO, area (always), pick/drop point and transport
  fee / month only with transport. Fee particulars, one figure per line: registration, books & activity, uniform,
  transportation fee / year (only with transport), each custom fee type / year, term 1, 2 and 3 fee (tuition), total
  tuition fee, total fee; then one line per discount ("Sibling discount — 10% on tuition fee", "Staff child discount —
  5% + AED 10 on tuition fee"), none for registration 0 on a re-registration. Signature lines for the parent and the
  admission office. Values in capitals except emails. Its version on the Letter tab; older versions kept under
  Versions; the download's file name `admission-letter-<number>-v<n>.pdf` (read from the response).
- **D2 ID card** (31, 33, 37, 40; screen 9, §4.9). Institution · academic year, photo (a placeholder when none), name,
  admission no., grade · division, QR, "If found, return to the school office". QR = the admission number only.
- **D3 OT card** (31, 33, 36, 40). "Parent card", institution · year, student name, class (grade · division), parent
  name, area, QR (admission number only), "Present at pickup".
- **D4 Card sheet and class list** (34). A4, eight cards per sheet; the class list names the division's roll.
- **D5 Receipt, TAX INVOICE** (62, 63, 64, 70, 76; F4, P2.5, P2.11). Logo, institution name, address and TRN; TAX
  INVOICE; invoice number in the institution's receipt format (`{T}` = the term of the payment date: Term 1 before
  1 July 2027); date of issue, and "Received" when the money came earlier; student, adm. no., parent, grade ·
  division, academic year; for each term the payment went to: its fee lines with their months and the term total
  (discounts named under tuition, worded as on the letter), the term's payments with this one, total paid and pending
  for the term; the year line; "This payment": amount before VAT, VAT 5%, total, in fils, where before + VAT = total
  exactly and VAT = total × 5 / 105 to the fils; the amount in words, mode and reference; bank, account name and
  IBAN; signature line. First serve without COPY, later ones COPY; a cancelled receipt prints CANCELLED with its
  credit note number; the receipt itself never changes.
- **D6 Credit note** (69, 70, 87; M14 plan decision 6). Logo, institution name, address and TRN; CREDIT NOTE; its
  number in the credit-note format; date; student · adm. no., parent, grade, academic year; "Cancels receipt <no> of
  <date>" or "Refund of Term <n> overpaid"; amount before VAT, VAT 5%, total credited, in fils as in D5; no bank
  details, no signature. Opened from F2's "Credit note" link.
- **D7 Refund letter** (69, 87; F5). Logo and institution; date · credit note number; REFUND LETTER; "Dear <the
  parent the receipt names>,"; "We have refunded AED <amount> (<amount in words>) for <student>, <adm. no.>, <grade ·
  division>, academic year 2027–2028."; Reason; Paid back by (mode · reference · date); Amount before VAT · VAT 5%;
  Refunded (fils); "Received by parent" and the signature line. No refund policy.
- **D8 Term statement** (66; F4). Not a stored document. FEE STATEMENT · TERM n; printed date; student, adm. no.,
  grade · division, "Due from"; the term's particulars with their months; term total, paid, pending; bank details; no
  number, no VAT; the print page prints cleanly.

## Fictional data
Photo: `uat-photo.png` (P5). Phones are typed without the code (the picker shows UAE +971). Every form: previous
school NIL, completed class NIL, country UAE, curriculum CBSE, medical NIL, unless the row says otherwise.

| Form | Student | Institution · grade · type | Parents (mobile · email) | Other answers |
|---|---|---|---|---|
| 1 | Uma Example, girl, 12-03-2018, "Indian, Kerala", Emirates ID `784-2018-0000000-1` valid to 31-12-2029, uma.example@example.com, 50 000 0001, WhatsApp same | Raiz Learning Centre · GRADE-3 · New admission | Father Karim Example, profession typed "Enginer" (corrected in 15), 50 000 0002, karim.example@example.com · Mother Lina Example, Teacher, 55 000 0003, lina.example@example.com | photo; elder sibling Yes "Omar Example · GRADE-5 · Raiz Learning Centre"; area Baniyas, villa "Villa 1, Example Street", transport Yes, point left to default |
| 2 | Bilal Sample, boy, 05-09-2022, bilal.sample@example.com, 50 000 0011 | Raiz Global · KG-1 · New admission | Father Sami Sample, 50 000 0012, sami.sample@example.com · Mother Hana Sample, 55 000 0013 | no photo; sibling No; area Al Wathba, transport No |
| 3 | Celine Testa, girl, 20-07-2018, celine.testa@example.com, 50 000 0021 | Raiz Learning Centre · GRADE-3 · Re-registration, existing number `OLD-0042` | Father Dev Testa, 50 000 0022, dev.testa@example.com · Mother Rina Testa, 55 000 0023 | no photo; sibling No; previous school "Raiz Learning Centre", completed GRADE-2; area Shamkha, transport No |
| 4 | Dina Demo, girl, 02-02-2016, dina.demo@example.com, 50 000 0031 | Raiz Learning Centre · GRADE-5 · New admission | Father Faris Demo, 50 000 0032 · Mother Maya Demo, 55 000 0033 | photo; sibling No; area Al Falah, transport No |
| 5 | Eli Mock, boy, 10-10-2023, eli.mock@example.com, 50 000 0041 | Raiz Global · PRE-KG · New admission | Father Gabe Mock, 50 000 0042 | no photo; sibling No; area Baniyas, transport No (rejected in 48) |
| 41 | Farah Placeholder, girl, 15-01-2018, farah.placeholder@example.com, 50 000 0051 | Raiz Learning Centre · GRADE-3 · New admission, by "+ Manual entry" | Father Hadi Placeholder, 50 000 0052 | no photo; area Baniyas, transport No; admission number `LEG-0101`, admission date 10-06-2026 |

Officer discount (step 22): name "Staff child discount", 5% and AED 10. Step 59 sets the flat amount to 110 and back.

## Expected fee figures (AED, worked from requirements §4.5–4.6 and P2.3)
- **Uma Example** (GRADE-3 new, sibling 10% verified, officer 5% + 10, transport Baniyas 330 × 10). Registration
  200, books & activity 500, uniform 350 (on admission 1,050). Tuition 6,500 × 85% − 10 = 5,515 → terms 1,655 ·
  2,206 · 1,654 (term 1 is 1,654.5 rounded up; term 3 takes the rest). Transport 3,300 (990 · 1,320 · 990). Letter:
  total tuition fee 5,515, total fee 9,865. F2 terms: **3,695 · 3,526 · 2,644, year 9,865**. Tuition by month: term 1
  552 · 552 · 551; term 2 552 · 552 · 551 · 551; term 3 552 · 551 · 551. With the sibling line only (step 18, before
  22): tuition 5,850 → 1,755 · 2,340 · 1,755, year 10,200.
- **Bilal Sample** (KG-1 new, no transport). 200 + 400 + 300 = 900 on admission; tuition 6,000 → 1,800 · 2,400 ·
  1,800 (600 a month). Terms **2,700 · 2,400 · 1,800, year 6,900**; letter total fee 6,900.
- **Celine Testa** (GRADE-3 re-registration, no transport). Registration 0, books 500, uniform 350 (850); tuition
  6,000 (not the new 6,500) → 1,800 · 2,400 · 1,800. Terms **2,650 · 2,400 · 1,800, year 6,850**. In GRADE-4 (step
  40): books 550, so 900 on admission, year 6,900.
- **Dina Demo** (GRADE-5 new). 200 + 550 + 350 = 1,100; tuition 6,500 → 1,950 · 2,600 · 1,950; letter total fee
  7,600.
- **Farah Placeholder** (GRADE-3 new). 1,050 + 6,500 → letter total fee 7,550.
- **VAT** (total × 5 / 105, to the fils): 1,000 → 952.38 + 47.62; 3,195 → 3,042.86 + 152.14; 330 → 314.29 + 15.71;
  200 → 190.48 + 9.52; 120 → 114.29 + 5.71; 500 → 476.19 + 23.81; 600 → 571.43 + 28.57.

Numbers: `<RLC-n>` and `<RZG-n>` below are the admission numbers "Next free" offers, read in P4; `R1`… are Raiz
Learning Centre's receipt numbers in issue order, `CN1`… its credit notes, `GR1` and `GCN1` Raiz Global's.

## Pre-flight (block 0, SA, main address; nothing written)
- [ ] **P1** Gates: G1 (the redesign's merge commit is the production deployment, smoke test green) and G2 (the owner's
  word). Result: —
- [ ] **P2** Main address signed in as SA (sidebar shows the super admin's name). The second address answers `/login`
  without a redirect and from the same build (the same `/_next/static/` chunk names in both pages' HTML). Result: —
- [ ] **P3** Lock switch: the owner clicks the 🔒 of Raiz Global on screen 10 by hand. Does the question show, and does
  OK open the fields? Then Cancel under the fields (no change). Method A, B or C chosen and written here. Result: —
- [ ] **P4** Read only, noted here: screen 10, each institution's admission format and "Next free", and Receipts box
  (TRN, bank, formats, "Next: …" for receipts and credit notes); screen 8, 3-A's capacity, class teacher and roll;
  the test data already there (e.g. Smoke Test Zara Example in 3-A, Livecheck Amal Example). Result: —
- [ ] **P5** `uat-photo.png` made in the scratch folder; its path given to the owner. Result: —
- [ ] **P6** The owner's yes or no to saving the UAT's PDFs and CSVs in the scratch folder. Result: —
- [ ] **P7** The three invite addresses from the owner (in the session only). Result: —
- [ ] **P8** Console baseline on the dashboard: any error already there is noted and not counted later. Result: —
- [ ] **P9** Today's date and its term (before 1 April 2027: Term 1, every term "Not due", Pending 0). Result: —

## A. Masters (SA)
- [ ] **1** Screen 10: Institutions tab shows both institutions with licence, address, logo and letterhead; Academic
  years: 2027–2028 current, 1 April – 31 March; Grades: PRE-KG, KG-1, KG-2 (Raiz Buds) and GRADE-1 … GRADE-9 (Raiz
  Junior Scholar). Values as the client entered them (G2). Result: —
- [ ] **2** Each institution's "Admission numbers": the format and first number of B8, "Next free: …" in that format.
  Result: —
- [ ] **3** Lock switch on Raiz Learning Centre: the agent clicks the 🔒; the pane answers Cancel. — Still locked.
  Unlock (P3's method). — Fields open with Save and Cancel. Cancel. — Locked, nothing changed. Unlock again, change
  nothing, open the Programs tab, come back. — Locked. Result: —
- [ ] **4** Screen 11: each grade's registration, books, uniform, tuition new and re-registration, and the transport
  zones, against requirements §4.5's table (Raiz Learning Centre and Raiz Global; zones Baniyas 330, Al Wathba 380,
  Shawamekh 380, Shamkha 480, Al Falah 480, Riyad City 480, MBZ / Shabiya 480, Samha / Shahama 650, both centres).
  Every figure matches; no "Exam fee" or "Robotics club". Result: —
- [ ] **5** Not run here (changes a master): the client's UAT, or the owner's yes at the time. Result: —
- [ ] **6** Fees → "Fee types · Raiz Learning Centre": unlock. — "+ New fee type" offers Name, Charged (One-time ·
  Monthly (× 10)), Applies to (All students in the grade · Selected students only). Press Cancel; nothing added.
  Result: —
- [ ] **7** Fees, top right: "Copy from another centre" with the other institution. — Refused: "This centre already has
  fees for this year."; nothing changes (screen 11's figures read again). Result: —
- [ ] **8** Not run here (adds a staff name for good): the client's UAT with a real class teacher. Result: —

## B. The parent's form (PARENT, second address, 375 px)
- [ ] **9** `/apply`, form 1 (Uma Example): every field of the table, in the order of wireframe screen 3; the photo by
  the owner's file pick; the note "Fees are calculated by the admission office and confirmed on approval." shown;
  Submit. — A reference is shown. Result: —
- [ ] **10** Form 2 (Bilal Sample), no photo, no transport. — A reference. Result: —
- [ ] **11** Form 3 (Celine Testa), Re-registration, existing number `OLD-0042`. — A reference. Result: —
- [ ] **12** Form 4 (Dina Demo), with the photo. — A reference. Then form 5 (Eli Mock), for step 48. — A reference.
  Result: —

## C. Review and verify (OFF)
- [ ] **42** (first half in block 0) SA: Masters → Staff access → Invite staff, three times: the owner's first address,
  "UAT Officer Example", Admission officer, Raiz Learning Centre; the second, "UAT Coordinator Example", Academic
  coordinator, both institutions; the third, "UAT Accountant Example", Accountant, both. — Each is listed with its
  role and institutions. The owner: each email arrives, "Set your password" takes a 12+ character password twice and
  signs in. In block 2 the owner signs OFF in at the second address. — OFF sees only Raiz Learning Centre's forms
  (forms 1, 3, 4), no institution column or filter. Result: —
- [ ] **44** OFF: search "Bilal" on Submissions and the dashboard. — Nothing found. Result: —
- [ ] **46** OFF: sidebar Dashboard, Submissions, Students and Fee collection → Students; no Masters, no Fees. Add
  `/masters` to the address. — "This page could not be found." Result: —
- [ ] **45** (first half) SA: Staff access → UAT Officer Example → unlock, tick Raiz Global, Save. OFF reloads. — Forms
  of both institutions, with an institution column and filter. Result: —
- [ ] **13** OFF: Dashboard (screen 2) counters (Submitted · awaiting approval with the oldest age, Needs info,
  Approved · awaiting division, Enrolled) count the new forms; "Awaiting approval, oldest first" lists them with flags:
  "Sibling to verify" on form 1, "Photo missing" on forms 2, 3 and 5; "This intake" and per-institution counts move.
  Submissions (screen 4): tabs All / Submitted / Needs info / Approved / Enrolled / Rejected; the same flags; form 1's
  transport "Baniyas · 330". Result: —
- [ ] **14** Submissions → Export. — `submissions.csv`: one row per form of the tab and filters shown, the columns of
  the list. Result: —
- [ ] **15** Open form 1: screen 5 shows every section as a locked record (student, father, mother, previous school ·
  medical · residence), tabs Details, Fees, Letter, Activity log, and the checks panel (Emirates ID, duplicate, photo,
  sibling claim). Unlock Father, correct "Enginer" to "Engineer", Save. — Relocks; the Activity log names UAT Officer
  Example. Result: —
- [ ] **16** Confirm GRADE-3, New admission, the next free number `<RLC-1>`, admission date today; "Continue to fees →".
  — The Fees tab opens. Result: —
- [ ] **17** Open form 2, type `<RLC-1>` as its number, "Continue to fees →". — Refused: "<RLC-1> is already on another
  open form. Next free now: …"; nothing saved. Confirm with Raiz Global's next free `<RZG-1>` and today. Result: —
- [ ] **18** Form 1, sibling: search "Zara" (finds Smoke Test Zara Example: admission no., grade, institution, Active),
  then choose "Verified: apply 10%" without picking anyone. — "Verified: checked by hand, not in the system"; the
  Fees tab gains the 10% sibling line: tuition 5,850, terms 1,755 · 2,340 · 1,755, year 10,200. Result: —
- [ ] **19** Form 2: Request info with a note ("Photo to follow"). — Needs info. "Info received". — Submitted, back in
  the queue in its original place. Result: —
- [ ] **20** Open form 3. — Type Re-registration, number prefilled `OLD-0042`. Confirm; "Continue to fees →". —
  Registration 0 with no discount line; tuition 6,000 (GRADE-3 re-registration, not 6,500); terms 1,800 · 2,400 ·
  1,800; year 6,850. Result: —
- [ ] **21** Confirm form 4 with the next free `<RLC-2>`. Result: —

## D. Fees, discount, approve, letter (OFF)
- [ ] **22** Form 1's Fees tab: lines equal screen 11 (registration 200, books 500, uniform 350, tuition 6,500,
  Transportation Baniyas 330 × 10). Add the officer discount "Staff child discount", 5% and AED 10. — Tuition 5,515,
  terms 1,655 · 2,206 · 1,654; yearly table: on admission 1,050, term 1 2,645, term 2 3,526, term 3 2,644, year
  9,865. Result: —
- [ ] **23** Approve. — Approved; Letter tab v1 (D1): fee particulars 200 · 500 · 350 · transport / year 3,300 · term
  fees 1,655 · 2,206 · 1,654 · total tuition 5,515 · total 9,865; the two discount lines; father's profession
  ENGINEER. Result: —
- [ ] **24** Letter tab: "Download PDF". — File name `admission-letter-<RLC-1>-v1.pdf`; it matches the screen. "Print".
  — The print dialog with the letter (or the owner looks once). Result: —
- [ ] **25** Fees tab now shows the fees without a switch and "Open fees". Open fees → F2 → unlock "Fee lines and
  months" → Uniform 350 → 300, Save (no reason asked: no payment yet). — Letter v2 prints uniform 300, total 9,815; v1
  kept under Versions. Unlock, set 350 back, Save. — v3, total 9,865. Result: —
- [ ] **26** Approve form 3. — Letter v1 prints `OLD-0042`, RE-REGISTRATION, registration 0 with no discount line,
  term fees 1,800 · 2,400 · 1,800, total tuition 6,000, total 6,850; transport NO, area SHAMKHA, no point, no monthly
  fee. Result: —
- [ ] **27** Submissions: the boxes of forms with a flag or no confirmed number are greyed (forms 2 and 5); only form
  4's can be ticked. Result: —
- [ ] **28** Tick form 4; "With selected: Approve". — Approved with letter v1 (total 7,600). Then open form 2 and
  approve it on its own (photo missing warns, does not block). — Letter v1, total 6,900. Result: —

## G, I. Carry-over and reject (OFF)
- [ ] **41** Screen 4 → "+ Manual entry": Farah Placeholder (table). On screen 5 confirm GRADE-3, New admission,
  number `LEG-0101` (typed), admission date 10-06-2026; fees as offered; approve. — Letter v1 prints LEG-0101 and
  10-06-2026, total 7,550. Result: —
- [ ] **48** Form 5 (Eli Mock): Reject with no reason. — Refused. With "UAT: test form". — Rejected; it leaves "This
  intake". Result: —
- [ ] **39** (first part) Dina Demo (Approved, no division) on screen 12: New status Withdrawn, no reason, "Update
  status". — Refused: "Write the reason for the withdrawal". With "Family moved (UAT)" and today. — Enrolment and
  student say Withdrawn; no new letter version. Result: —
- [ ] **45** (second half) SA: untick Raiz Global for UAT Officer Example, Save. OFF reloads. — Only Raiz Learning
  Centre's forms again. Result: —

## E. Divisions and cards (CO)
- [ ] **47** CO: sidebar Dashboard, Submissions (the list of students to allocate, `/allocate`), Divisions, Students;
  no Fee collection. `/submissions`, then `/masters`. — "This page could not be found." both times; no Approve button
  anywhere. (`uat.md` names three links; the coordinator's Submissions came with #45.) Result: —
- [ ] **78** CO: `/fee-collection`, then `/fee-collection/payments`. — "This page could not be found." both. Result: —
- [ ] **29** Screen 8: Raiz Learning Centre, then GRADE-3 (each pick reloads; the grades are that institution's). —
  Uma Example, Celine Testa and Farah Placeholder wait under "Approved, no division yet" (with any earlier test
  student). Result: —
- [ ] **30** Not run here (creates a division for good): the client's UAT, with the school's real divisions. Result: —
- [ ] **31** CO's Submissions: Uma Example's row, pick 3-A, Allocate. — The row leaves; the "Allocated" dialog shows
  Uma Example and "GRADE-3 · Division 3-A · n/25"; Print ID card and Print OT card each give this student's card (D2,
  D3: "GRADE-3 · 3-A", photo, parent Karim Example, area Baniyas); Done closes it. Status Enrolled. The owner scans one
  QR of each kind: it reads `<RLC-1>`. Result: —
- [ ] **32** Open 3-A: Class teacher (as set, or not assigned) and "Capacity · allocated". Unlock, Capacity 1, Save.
  Allocate Celine Testa here on screen 8. — Allowed, with "3-A now has n students for 1 place." Unlock, Capacity back
  to P4's value, Save. Also allocate Farah Placeholder. Result: —
- [ ] **33** Unlock 3-A's record, Division "Z", Save. — The list and the title say Z; screen 9: both cards print
  "GRADE-3 · Z", a new version, earlier ones kept. Unlock, back to "3-A", Save. — 3-A again. Result: —
- [ ] **34** "Print class list" and "Print cards" (D4). — A4, eight cards a sheet, prints cleanly. Result: —
- [ ] **38** Skipped unless the client has a second GRADE-3 division (the officer's half is in block 4). Result: —

## F. Students and status (OFF; SA stands in for the coordinator in 40)
- [ ] **76 setup** SA ticks Raiz Global for UAT Officer Example again (`uat.md` 76: "step 45 grants a second
  institution"). Result: —
- [ ] **35** Screen 12: filter by year, grade (GRADE-3, then 3-A) and status; search "Uma", then `OLD-0042`; Export.
  — The CSV opens; Celine Testa shows type "Re-reg" and `OLD-0042`; fee totals 9,865 (Uma, "discount"), 6,850. Result: —
- [ ] **36** Open Uma Example: unlock Father, name "Karim J Example", Save. — Letter and OT card get a new version
  printing KARIM J EXAMPLE; the ID card does not (it prints no parent). Result: —
- [ ] **37** Celine Testa: add the photo (owner's file pick) in its section. — "Photo pending" goes; the ID card's new
  version shows the photo. Result: —
- [ ] **38** (officer's half) OFF opens Uma Example on screen 12. — No Division section. Result: —
- [ ] **39** (second part) Farah Placeholder (Enrolled): New status Completed, today, "Update status". — Enrolment
  Completed; the student stays Active; no further change offered this year. Result: —
- [ ] **40** Celine Testa's form (screen 4, her name): unlock "Officer confirms", GRADE-4, Save. — Not saved yet:
  "Check the new fees below…" with the line that moves (books & activity 500 → 550), on admission 850 → 900, year
  6,850 → 6,900; the division given up; the admission number shown, not offered. Tick "I have checked the new fees",
  Save. — "Saved. The student is back in Approved, no division yet"; Fees tab GRADE-4's figures; Letter tab a new
  version printing GRADE-4. SA (standing in): screen 8, GRADE-4 — she waits under "Approved, no division yet"
  (allocation skipped: no GRADE-4 division). OFF corrects back to GRADE-3 the same way (550 → 500, year 6,850). SA
  allocates her to 3-A again. — The ID and OT cards print "GRADE-3 · 3-A", new versions, old kept. Result: —
- [ ] **76** OFF: Bilal Sample's application, Fees tab, "Open fees". — F2 of Bilal. Fee collection → Students lists
  only the officer's approved students with no division (Bilal, any earlier test student), not Uma, Celine or Farah.
  "Collect fee": 500, Cash, today. — Receipt `GR1` (D5: VAT 476.19 · 23.81 · 500.00). Unlock fee lines, untick March of
  Tuition, Save with no reason. — Refused (payments started). With "UAT check". — Saved; Term 3 1,200. Unlock, tick
  March, reason "UAT check back", Save. — 1,800 again. No "Carry to Term 2" anywhere, no Cancel on the payment row, no
  Payments log in the sidebar; `/fee-collection/payments` — "This page could not be found." Result: —
- [ ] **43** OFF signs out. On the sign-in page "Forgot password?" with OFF's address. — The page says a link is on
  its way, without saying whether the address has an account. The owner: the mail arrives; its link sets a new
  password; at the second address the old password is refused and the new one signs in. Then SA unticks Raiz Global
  for OFF. Result: —

## K. Find and fees (ACC)
- [ ] **51** ACC signs in. — Sidebar: Fee collection with Students and Payments log; no Masters, Submissions,
  Divisions. `/masters` — "This page could not be found." Result: —
- [ ] **52** F1. — AY 2027–2028; every approved student of both institutions (Uma, Celine, Farah, Dina marked
  Withdrawn, Bilal, earlier test students); columns Adm. no., Institution, Grade · div., Term 1, Term 2, Term 3, Pending,
  Open; terms read "Not due" (P9) or "—"; tabs Pending · Fully paid · Overpaid · All with counts; the Institution
  filter shows. Result: —
- [ ] **53** Find box: type "T", "Te", "Tes", "Testa" — the suggestions narrow each time, each with name, admission
  no., grade · division, pending. The last digits of `<RLC-1>`, then the number in capitals. — Uma found both ways.
  Pick her. — F2 opens. Result: —
- [ ] **54** F1 filters Grade, Payment, Term, then Institution = Raiz Global. — The list narrows each time; with Raiz
  Global only Bilal Sample is left (and any earlier Raiz Global test student). Result: —
- [ ] **55** "Export CSV". — One row per listed student: admission number, grade and division, the parents' phones,
  each term's total, paid, pending. Result: —
- [ ] **56** Uma's F2. — Header: name, `<RLC-1>`, "GRADE-3 · 3-A", Raiz Learning Centre, AY 2027–2028, Enrolled, "Print
  term statement", "Collect fee". Term cards 3,695 · 3,526 · 2,644 with paid 0, pending and state; year 9,865. "Fee
  lines and months 🔒": ten month columns, Tuition and Transportation ticked in every month, a Term total row; tuition
  by month 552 · 552 · 551 | 552 · 552 · 551 · 551 | 552 · 551 · 551; transport 330 a month. Result: —
- [ ] **57** Fee lines: the agent's click on the 🔒 is answered Cancel. — Locked. Unlock; untick December of
  Transportation. — Term 2 3,196 and year 9,535 before saving. Save (no reason asked). — Locked; Activity names UAT
  Accountant Example; a new letter version printing transportation fee / year 2,970 and total fee 9,535. Unlock, tick
  December, Save. — 3,526, 9,865; one more letter version. Result: —
- [ ] **58** Unlock, "+ Add fee": "Another fee (name it)" "Science trip", One-time, 120, Save. — The line shows; Term
  1 (today's term, P9) 3,815. Unlock, remove the line, Save. — 3,695 again. Result: —
- [ ] **59** Discounts box: unlock, officer discount flat amount 10 → 110, Save. — Tuition 5,415 re-priced across its
  months; terms 3,665 · 3,486 · 2,614, year 9,765. Unlock, back to 10, Save. — 9,865. Result: —

## L. Collect fee and the receipt (ACC)
- [ ] **60** "Collect fee" (F3): Amount (AED), Received on (today), Mode POS · Cash · Nomod · Account transfer · Other,
  Reference ("Needed for every mode except Cash"), Note; "This payment" lists each term with its pending and the part
  this payment pays, and a Total. Result: —
- [ ] **61** One at a time, none may save: 9,866 (above the year's balance); POS with no reference; Other with no note;
  Received on tomorrow; 0; 100.50. — Each refused at its field; Payments still empty. Result: —
- [ ] **62** 1,000, Cash, today, "Save payment". — Receipt `R1` opens (D5): TAX INVOICE, logo, address, TRN; `R1` in
  the format and first number of 49; Uma Example, `<RLC-1>`, Karim J Example, GRADE-3 · 3-A, 2027–2028; Term 1: tuition
  (Apr–Jun) 1,655 with both discounts named, registration 200, books 500, uniform 350, transportation · Baniyas
  (Apr–Jun) 990, Term 1 total 3,695; payments: this one 1,000; total paid 1,000, pending for Term 1 2,695; "Amount
  before VAT 952.38 · VAT 5% 47.62 · Total paid 1,000.00"; "One thousand dirhams only · Cash"; bank details;
  signature. No COPY. Result: —
- [ ] **63** Open `R1` again from the payment row. — COPY. F2's Payments: date, `R1`, Cash, —, "Paid to Term 1",
  1,000, PDF; Term 1 Part paid; "Paid this year" 1,000; Activity: who collected 1,000, Cash, `R1`. No way to change
  the row; no Cancel for ACC. Result: —
- [ ] **64** Collect: POS, reference `004512`, 3,195 (Term 1's 2,695 + 500). — `R2`, the next after `R1`, no gap: Term
  1's lines and payments (`R1` 1,000, this 2,695), Term 1 paid; Term 2's lines (tuition Sep–Dec 2,206, transport
  1,320, total 3,526) and this 500, pending 3,026; VAT 3,042.86 · 152.14 · 3,195.00; "Three thousand one hundred
  ninety-five dirhams only · POS · ref. 004512". F2: Term 1 Paid, Term 2 Part paid. Result: —
- [ ] **65** Unlock, untick December of Transportation, Save with Reason empty. — Refused. Reason "Family away in
  December". — Saved; Activity: who, when, the reason, Term 2 3,526 → 3,196; no new letter version. Unlock, tick
  December, "Family back", Save. Result: —
- [ ] **66** "Print term statement", Term 3 (D8): tuition (Jan–Mar) 1,654, transportation · Baniyas (Jan–Mar) 990,
  total 2,644, paid 0, pending 2,644, due from 1 Jan 2028; then Term 1: 3,695, paid 3,695, pending 0. Screen 10's
  "Next: …" receipt number (read by SA) unchanged. Result: —
- [ ] **67** Blocked, M15 (emailing receipts to parents is not built yet; `docs/plans/M15.md`). Result: blocked, M15

## M. Overpaid, carry, refund, cancel
- [ ] **68** ACC, Uma: unlock, untick April of Transportation, reason "Family away in April", Save. — Term 1 3,365,
  paid 3,695, Overpaid 330, a "Carry to Term 2" button, no Refund button. Carry. — "Carry 330 from Term 1 to Term 2?"
  Confirm. — Term 1 Paid, "Carried to Term 2 −330"; Term 2's payments "Carried from Term 1 +330" (paid 830); no new
  receipt, no new Payments log row. Result: —
- [ ] **75** ACC: no Cancel on any payment row (63), no Refund on the overpaid term (68), `/masters` — "This page could
  not be found." Result: —
- [ ] **69** SA, Uma: unlock, untick May of Transportation, reason "Transport stopped in May", Save. — Term 1 3,035,
  Overpaid 330, "Carry to Term 2" and "Refund". Refund 331. — Refused (up to the overpaid). 330, today, Account
  transfer, `TRF 90417`, "Transport not used", "Record refund". — Refund letter (D7): "Dear Karim J Example,"; "We have
  refunded AED 330 (three hundred thirty dirhams) for Uma Example, `<RLC-1>`, GRADE-3 · 3-A, academic year 2027–2028.";
  Account transfer · TRF 90417 · today; 314.29 · 15.71; Refunded 330.00; credit note `CN1` in the format of 49. The
  credit note (D6): "Refund of Term 1 overpaid", 314.29 · 15.71 · 330.00. Term 1 Paid; −330 among its payments.
  Result: —
- [ ] **70** SA, Celine Testa: collect 200, POS, `000001` → `R3`. Its row: Cancel. — "Cancel receipt R3" with Reason.
  Empty — refused. "Wrong amount typed", "Cancel receipt". — The row keeps `R3`, marked cancelled; its PDF prints
  CANCELLED with `CN2` (next after `CN1`); the credit note (D6) "Cancels receipt R3 of <date>", 190.48 · 9.52 · 200.00;
  the 200 leaves Term 1. Collect 120, Cash. — `R4`, next after `R3`; VAT 114.29 · 5.71. Result: —

## N. Payments log (ACC, then SA)
- [ ] **71** ACC: Payments log (F6). — Filters From, To, Mode, Taken by; totals by mode Cash 1,620 (1,000 + 120 + 500),
  POS 3,195, "Total in" 4,815, refunds 330; rows newest first: date, number, student, adm. no., grade · div., For
  (term), mode, reference, amount, taken by; `R3` struck through with `CN2` and its reason, counted nowhere; the refund
  row with `CN1`; no row for the carry; `GR1` listed (ACC has both). Result: —
- [ ] **72** Mode = Cash, then Taken by = UAT Accountant Example. — Only those rows (`R1`), totals follow. Result: —
- [ ] **73** "Export CSV". — Every column of the table plus VAT and amount before VAT (`R1`: 47.62 and 952.38); `R3`
  and the refund are rows. Result: —

## P. Carry-over of the sheet's payments (owner's Terminal, SA watches)
- [ ] **79** The agent writes `uat-import.csv` and `uat-import-bad.csv` in its scratch folder (outside the
  repository), from `ops/import-payments-template.csv`: `OLD-0042,UAT-0001,<last week>,500,cash,,` ·
  `OLD-0042,UAT-0002,<this week>,300,account_transfer,TRF 000123,` · `<RZG-1>,UAT-0003,<this week>,2700,other,,Paid at
  the office desk`. The bad file: an unknown admission number, `UAT-0001` twice, mode `cheque`, a date next year.
  Result: —
- [ ] **80** Dry run on the bad file (the helper). — Each fault with its line; "4 refusals: nothing was written. Fix the
  file and run again."; exit code 1; the Payments log unchanged. Result: —
- [ ] **81** Dry run on the good file. — "3 rows for 2027–2028"; per student the number and name, terms, "paid before",
  "imported", "still due" per term; per institution rows, sum and the highest imported receipt number with "Set this
  institution's first receipt number on screen 10 to continue after it."; last line "Nothing changed. Check the report
  against the sheet, then run again with --apply 3." No phone or email printed. Nothing on screen yet. Result: —
- [ ] **82** `--apply 2`. — "--apply 2, but the file has 3 rows: nothing was written." Result: —
- [ ] **83** `--apply 3`. — The report, then "Applied 3 imported payments." Again. — Every row refused ("Receipt
  UAT-0001 is already in the system."), nothing doubled. Result: —
- [ ] **84** SA: Celine's F2 lists UAT-0001 and UAT-0002 with dates, modes, references, no PDF, oldest term first; her
  year balance 6,850 − 120 − 800 = 5,930. Bilal's Term 1 Paid (his 500 and the 2,200 of the 2,700; 500 into Term 2).
  The Payments log lists all three under their numbers, in the mode totals; its CSV has them with no VAT split. Screen
  10's next receipt number unmoved. Result: —
- [ ] **85** Not run here (changes a receipt setting): the client's UAT, or the owner's yes at the time. Result: —
- [ ] **86** SA, Celine, row UAT-0002: Cancel, "Typed 300 instead of 30", "Cancel receipt". — Marked cancelled, number
  kept, no credit note number made; 300 leaves the terms; the log shows it cancelled with no credit note; screen 10's
  next credit note number unchanged. (ACC's view in block 9.) Result: —
- [ ] **87** SA, Bilal: unlock, untick June of Tuition, reason "UAT: June off", Save. — Term 1 2,100, paid 2,700,
  Overpaid 600. Refund 600, today, Cash, reason "UAT refund of sheet money". — Allowed: refund letter (D7) with `GCN1`
  from Raiz Global's series, 571.43 · 28.57 · 600.00; its credit note (D6). Result: —

## O. Who sees what (SA, ACC)
- [ ] **74** SA (block 8): untick Raiz Global for UAT Accountant Example, Save. ACC reloads (block 9). — Only Raiz
  Learning Centre students; no Institution filter; "Sample" finds nothing; the Payments log lists Raiz Learning
  Centre receipts only. SA ticks Raiz Global again, Save. Result: —
- [ ] **86** (ACC's view) Celine's F2: no Cancel on UAT-0002 or any row. Result: —
- [ ] **77** Skipped unless Raiz Global has a KG-1 division (none on 30 Nov 2026). Result: —

## Q. Finish
- [ ] **88** Not run here: the wipe is the owner's (B9, B11), with the client's OK, after the client's UAT. Result: not
  run (owner's step)
- [ ] **End** SA reads Staff access: OFF Raiz Learning Centre only, CO and ACC both. No master or setting changed by
  the run (screen 10 read against P4, screen 11 against step 4). The summary below written; the owner told. Result: —

## Bugs found
| # | Step | What happened | PR |
|---|---|---|---|

## Summary (after the run)
Pass —, fail —, blocked —, not run here —. Recommendation for the client's UAT and go-live: —

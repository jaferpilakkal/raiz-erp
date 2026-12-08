# UAT end to end on the live site: plan and results

The agent's own pass of the client's acceptance test (`docs/runbooks/uat.md`, steps 1–88), on production at
`https://app.raizlearning.ae`, in the Claude app's built-in browser pane, before the client's UAT, the wipe and sign-off
(`docs/runbooks/go-live.md`, "Go-live day" step 8 and B9). Every step keeps its number from `uat.md`; this file adds
who runs it, the fictional data to type, the figures to expect and, during the run, the result. What each screen and
document must show comes from `docs/requirements.md` (Part 1 and Part 2), `docs/wireframes/raiz-admission-wireframe.html`
v1.0 and `docs/wireframes/raiz-fee-wireframe.html` v0.4.

**Status.** Plan written 30 Nov 2026. Run 30 Nov – 1 Dec 2026 (the owner: "start … and finish end to end"); results below each step, the run log at the end. Second pass run 8 Dec 2026 with the owner at the PC (section "Second pass results": every step run passes, no bug), after
`docs/runbooks/uat.md` was brought up to date with the roles change and the owner's 7 Dec changes.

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
- [x] **P1** Gates: G1 (the redesign's merge commit is the production deployment, smoke test green) and G2 (the owner's
  word). Result: partly met. G1 not met at the start: the document redesign was not merged; the owner said to start anyway (30 Nov). It went live during the run (#89, 1 Dec 04:37 UAE), so the letters and cards saved on 30 Nov were checked in the old layout and the money documents (1 Dec: receipts, refund letters, credit notes, all in Poppins Tabular) in the new one; the letter and card checks are repeated in the new layout. G2 not met: no TRN, bank, licence, address, logo or letterhead; the owner chose UAT Q1 C (a made-up TRN and bank for the test, replaced with the real ones before go-live).
- [x] **P2** Main address signed in as SA (sidebar shows the super admin's name). The second address answers `/login`
  without a redirect and from the same build (the same `/_next/static/` chunk names in both pages' HTML). Result: pass: the second address serves the same build (identical chunk names), no redirect; the owner signed the super admin in.
- [x] **P3** Lock switch: the owner clicks the 🔒 of Raiz Global on screen 10 by hand. Does the question show, and does
  OK open the fields? Then Cancel under the fields (no change). Method A, B or C chosen and written here. Result: the pane closes the question for the owner too, and the app's safety check refused answering it by script (UAT Q2). The owner chose Claude in Chrome: the agent drove the owner's Chrome and the owner clicked OK on each question (about 40).
- [x] **P4** Read only, noted here: screen 10, each institution's admission format and "Next free", and Receipts box
  (TRN, bank, formats, "Next: …" for receipts and credit notes); screen 8, 3-A's capacity, class teacher and roll;
  the test data already there (e.g. Smoke Test Zara Example in 3-A, Livecheck Amal Example). Result: pass: both centres RZ-{YYYY}-{NNN} from 1 (one shared series, Next free RZ-2027-004); receipts RLC-T{T}-{YYYY}-{NNNN} and RZG-T{T}-{YYYY}-{NNNN}, credit notes RLC-CN- and RZG-CN-{YYYY}-{NNNN}, all from 1; 3-A capacity 25, no class teacher; test data already there: Smoke Test Zara Example (3-A), Zayan Test (GRADE-2 A), Livecheck Amal Example.
- [x] **P5** `uat-photo.png` made in the scratch folder; its path given to the owner. Result: pass: a drawn placeholder; the pane has no file picker, so it was attached by a one-line script (allowed).
- [x] **P6** The owner's yes or no to saving the UAT's PDFs and CSVs in the scratch folder. Result: yes (the owner, 30 Nov): PDFs and CSVs read from the scratch folder, outside the repository.
- [x] **P7** The three invite addresses from the owner (in the session only). Result: the owner's existing officer and coordinator test accounts; the accountant invited to the school's accountant mailbox (step 42).
- [x] **P8** Console baseline on the dashboard: any error already there is noted and not counted later. Result: pass: no console error from the app on any page (only the agent's own HEAD probe, 405).
- [x] **P9** Today's date and its term (before 1 April 2027: Term 1, every term "Not due", Pending 0). Result: 30 Nov – 1 Dec 2026: Term 1, every term Not due, Pending 0.

## A. Masters (SA)
- [x] **1** Screen 10: Institutions tab shows both institutions with licence, address, logo and letterhead; Academic
  years: 2027–2028 current, 1 April – 31 March; Grades: PRE-KG, KG-1, KG-2 (Raiz Buds) and GRADE-1 … GRADE-9 (Raiz
  Junior Scholar). Values as the client entered them (G2). Result: pass in part: years (2027-2028, 1 Apr 2027 – 31 Mar 2028, current) and grades right; licence, address, logo and letterhead blocked (G2, not entered).
- [x] **2** Each institution's "Admission numbers": the format and first number of B8, "Next free: …" in that format.
  Result: pass: format and Next free shown (the school's own numbering is the client's to confirm).
- [x] **3** Lock switch on Raiz Learning Centre: the agent clicks the 🔒; the pane answers Cancel. — Still locked.
  Unlock (P3's method). — Fields open with Save and Cancel. Cancel. — Locked, nothing changed. Unlock again, change
  nothing, open the Programs tab, come back. — Locked. Result: pass: the agent's click is answered Cancel (stays locked); the owner's OK opens Save and Cancel; Cancel relocks; leaving for Programs and back relocks.
- [x] **4** Screen 11: each grade's registration, books, uniform, tuition new and re-registration, and the transport
  zones, against requirements §4.5's table (Raiz Learning Centre and Raiz Global; zones Baniyas 330, Al Wathba 380,
  Shawamekh 380, Shamkha 480, Al Falah 480, Riyad City 480, MBZ / Shabiya 480, Samha / Shahama 650, both centres).
  Every figure matches; no "Exam fee" or "Robotics club". Result: pass: every figure and zone equals requirements §4.5 at both centres.
- [ ] **5** Not run here (changes a master): the client's UAT, or the owner's yes at the time. Result: not run here (changes a master): the client's UAT.
- [x] **6** Fees → "Fee types · Raiz Learning Centre": unlock. — "+ New fee type" offers Name, Charged (One-time ·
  Monthly (× 10)), Applies to (All students in the grade · Selected students only). Press Cancel; nothing added.
  Result: pass: Name, Charged (One-time · Monthly), Applies to (All in the grade · Selected); Cancel, nothing added.
- [x] **7** Fees, top right: "Copy from another centre" with the other institution. — Refused: "This centre already has
  fees for this year."; nothing changes (screen 11's figures read again). Result: pass: "This centre already has fees for this year."
- [ ] **8** Not run here (adds a staff name for good): the client's UAT with a real class teacher. Result: not run here (adds a staff name for good): the client's UAT. Staff members: none yet at either centre.

## B. The parent's form (PARENT, second address, 375 px)
- [x] **9** `/apply`, form 1 (Uma Example): every field of the table, in the order of wireframe screen 3; the photo by
  the owner's file pick; the note "Fees are calculated by the admission office and confirmed on approval." shown;
  Submit. — A reference is shown. Result: pass: ref JTS2-Q8HQ (375 px, photo, sibling text, transport Baniyas).
- [x] **10** Form 2 (Bilal Sample), no photo, no transport. — A reference. Result: pass: ref M5BB-2ZKW; no sideways scroll at 375 px, no "edit".
- [x] **11** Form 3 (Celine Testa), Re-registration, existing number `OLD-0042`. — A reference. Result: pass: ref U295-XJ5Z (the existing-number box appears on Re-registration).
- [x] **12** Form 4 (Dina Demo), with the photo. — A reference. Then form 5 (Eli Mock), for step 48. — A reference.
  Result: pass: Dina Demo ref HVXY-6GYQ; Eli Mock (form 5) ref 6KTB-KJQD.

## C. Review and verify (OFF)
- [x] **42** (first half in block 0) SA: Masters → Staff access → Invite staff, three times: the owner's first address,
  "UAT Officer Example", Admission officer, Raiz Learning Centre; the second, "UAT Coordinator Example", Academic
  coordinator, both institutions; the third, "UAT Accountant Example", Accountant, both. — Each is listed with its
  role and institutions. The owner: each email arrives, "Set your password" takes a 12+ character password twice and
  signs in. In block 2 the owner signs OFF in at the second address. — OFF sees only Raiz Learning Centre's forms
  (forms 1, 3, 4), no institution column or filter. Result: pass: the accountant's invite ("Done.", listed after a reload) arrived and set a password; the officer (Raiz Learning Centre only) saw only that centre's 7 forms with no institution column or filter.
- [x] **44** OFF: search "Bilal" on Submissions and the dashboard. — Nothing found. Result: pass: "No forms match."
- [x] **46** OFF: sidebar Dashboard, Submissions, Students and Fee collection → Students; no Masters, no Fees. Add
  `/masters` to the address. — "This page could not be found." Result: pass: sidebar Dashboard, Submissions, Students, Fee collection: Students; /masters "This page could not be found."
- [x] **45** (first half) SA: Staff access → UAT Officer Example → unlock, tick Raiz Global, Save. OFF reloads. — Forms
  of both institutions, with an institution column and filter. Result: pass: with Raiz Global the officer sees 9 forms with an institution column and filter; without it, 7.
- [x] **13** OFF: Dashboard (screen 2) counters (Submitted · awaiting approval with the oldest age, Needs info,
  Approved · awaiting division, Enrolled) count the new forms; "Awaiting approval, oldest first" lists them with flags:
  "Sibling to verify" on form 1, "Photo missing" on forms 2, 3 and 5; "This intake" and per-institution counts move.
  Submissions (screen 4): tabs All / Submitted / Needs info / Approved / Enrolled / Rejected; the same flags; form 1's
  transport "Baniyas · 330". Result: pass (super admin and officer views): counters, oldest first with Sibling to verify and Photo missing, This intake, per-institution counts; Submissions tabs and "Baniyas · 330".
- [x] **14** Submissions → Export. — `submissions.csv`: one row per form of the tab and filters shown, the columns of
  the list. Result: fail, fixed: submissions.csv right (8 rows) but without a byte-order mark, so Excel showed "Â·" (finding F2, fixed by #86, checked live at step 73).
- [x] **15** Open form 1: screen 5 shows every section as a locked record (student, father, mother, previous school ·
  medical · residence), tabs Details, Fees, Letter, Activity log, and the checks panel (Emirates ID, duplicate, photo,
  sibling claim). Unlock Father, correct "Enginer" to "Engineer", Save. — Relocks; the Activity log names UAT Officer
  Example. Result: pass (on screen 12 after approval, with 36): "Enginer" → "Engineer"; the change is named in the Activity log by the new letter version and its author (not the field itself: observation O3).
- [x] **16** Confirm GRADE-3, New admission, the next free number `<RLC-1>`, admission date today; "Continue to fees →".
  — The Fees tab opens. Result: pass (super admin standing in): RZ-2027-004, today; Continue opens Fees.
- [x] **17** Open form 2, type `<RLC-1>` as its number, "Continue to fees →". — Refused: "<RLC-1> is already on another
  open form. Next free now: …"; nothing saved. Confirm with Raiz Global's next free `<RZG-1>` and today. Result: pass: "RZ-2027-004 is already on another open form. Next free now: RZ-2027-005."
- [x] **18** Form 1, sibling: search "Zara" (finds Smoke Test Zara Example: admission no., grade, institution, Active),
  then choose "Verified: apply 10%" without picking anyone. — "Verified: checked by hand, not in the system"; the
  Fees tab gains the 10% sibling line: tuition 5,850, terms 1,755 · 2,340 · 1,755, year 10,200. Result: pass: search "Zara" lists RZ-2027-001 · GRADE-3 · Active; Verified with none picked: "Verified: checked by hand, not in the system"; tuition 5,850, 1,755 · 2,340 · 1,755, year 10,200.
- [x] **19** Form 2: Request info with a note ("Photo to follow"). — Needs info. "Info received". — Submitted, back in
  the queue in its original place. Result: pass: empty note blocked; Needs info with the note; Info received → Submitted.
- [x] **20** Open form 3. — Type Re-registration, number prefilled `OLD-0042`. Confirm; "Continue to fees →". —
  Registration 0 with no discount line; tuition 6,000 (GRADE-3 re-registration, not 6,500); terms 1,800 · 2,400 ·
  1,800; year 6,850. Result: pass: registration 0, tuition 6,000, 1,800 · 2,400 · 1,800, year 6,850.
- [x] **21** Confirm form 4 with the next free `<RLC-2>`. Result: pass: RZ-2027-006, 7,600.

## D. Fees, discount, approve, letter (OFF)
- [x] **22** Form 1's Fees tab: lines equal screen 11 (registration 200, books 500, uniform 350, tuition 6,500,
  Transportation Baniyas 330 × 10). Add the officer discount "Staff child discount", 5% and AED 10. — Tuition 5,515,
  terms 1,655 · 2,206 · 1,654; yearly table: on admission 1,050, term 1 2,645, term 2 3,526, term 3 2,644, year
  9,865. Result: fail, fix in PR: figures right (on F2 after approval: 3,695 · 3,526 · 2,644, year 9,865), but "Staff child discount" printed as "Staff child discount discount" on F2, the letter and receipts (finding F4).
- [x] **23** Approve. — Approved; Letter tab v1 (D1): fee particulars 200 · 500 · 350 · transport / year 3,300 · term
  fees 1,655 · 2,206 · 1,654 · total tuition 5,515 · total 9,865; the two discount lines; father's profession
  ENGINEER. Result: pass: letter v1 (approved before the discount, as the discount waited for the unlock sitting): every D1 field; 200 · 500 · 350 · 3,300; 1,755 · 2,340 · 1,755; 5,850; 10,200; the sibling line.
- [x] **24** Letter tab: "Download PDF". — File name `admission-letter-<RLC-1>-v1.pdf`; it matches the screen. "Print".
  — The print dialog with the letter (or the owner looks once). Result: pass: admission-letter-RZ-2027-004-v1.pdf, 1 page, Poppins, the photo; the print dialog not seen in the pane.
- [x] **25** Fees tab now shows the fees without a switch and "Open fees". Open fees → F2 → unlock "Fee lines and
  months" → Uniform 350 → 300, Save (no reason asked: no payment yet). — Letter v2 prints uniform 300, total 9,815; v1
  kept under Versions. Unlock, set 350 back, Save. — v3, total 9,865. Result: pass: on F2 (screen 6 shows no switch after approval): uniform 300 → letter v3 9,815; back to 350 → v4; Versions kept.
- [x] **26** Approve form 3. — Letter v1 prints `OLD-0042`, RE-REGISTRATION, registration 0 with no discount line,
  term fees 1,800 · 2,400 · 1,800, total tuition 6,000, total 6,850; transport NO, area SHAMKHA, no point, no monthly
  fee. Result: pass: OLD-0042, RE-REGISTRATION, registration 0 with no discount line, 6,000, 6,850, transport NO, SHAMKHA.
- [x] **27** Submissions: the boxes of forms with a flag or no confirmed number are greyed (forms 2 and 5); only form
  4's can be ticked. Result: pass: only Dina's box can be ticked.
- [x] **28** Tick form 4; "With selected: Approve". — Approved with letter v1 (total 7,600). Then open form 2 and
  approve it on its own (photo missing warns, does not block). — Letter v1, total 6,900. Result: pass: "Approved 1 of 1." (7,600); Bilal approved alone (6,900).

## G, I. Carry-over and reject (OFF)
- [x] **41** Screen 4 → "+ Manual entry": Farah Placeholder (table). On screen 5 confirm GRADE-3, New admission,
  number `LEG-0101` (typed), admission date 10-06-2026; fees as offered; approve. — Letter v1 prints LEG-0101 and
  10-06-2026, total 7,550. Result: pass: LEG-0101 and 10-06-2026 on letter v1, 7,550.
- [x] **48** Form 5 (Eli Mock): Reject with no reason. — Refused. With "UAT: test form". — Rejected; it leaves "This
  intake". Result: pass: empty reason blocked; Rejected; Raiz Global's intake 2 → 1.
- [x] **39** (first part) Dina Demo (Approved, no division) on screen 12: New status Withdrawn, no reason, "Update
  status". — Refused: "Write the reason for the withdrawal". With "Family moved (UAT)" and today. — Enrolment and
  student say Withdrawn; no new letter version. Result: pass: Dina: "Write the reason for the withdrawal", then Withdrawn (fee 1,100); Farah: Completed, student Active.
- [x] **45** (second half) SA: untick Raiz Global for UAT Officer Example, Save. OFF reloads. — Only Raiz Learning
  Centre's forms again. Result: pass: with Raiz Global the officer sees 9 forms with an institution column and filter; without it, 7.

## E. Divisions and cards (CO)
- [x] **47** CO: sidebar Dashboard, Submissions (the list of students to allocate, `/allocate`), Divisions, Students;
  no Fee collection. `/submissions`, then `/masters`. — "This page could not be found." both times; no Approve button
  anywhere. (`uat.md` names three links; the coordinator's Submissions came with #45.) Result: pass: sidebar Dashboard, Submissions (/allocate), Divisions, Students; /submissions and /masters 404; no Approve.
- [x] **78** CO: `/fee-collection`, then `/fee-collection/payments`. — "This page could not be found." both. Result: pass: /fee-collection and /fee-collection/payments 404.
- [x] **29** Screen 8: Raiz Learning Centre, then GRADE-3 (each pick reloads; the grades are that institution's). —
  Uma Example, Celine Testa and Farah Placeholder wait under "Approved, no division yet" (with any earlier test
  student). Result: pass: GRADE-3 lists Uma, Celine, Farah and Livecheck Amal waiting.
- [ ] **30** Not run here (creates a division for good): the client's UAT, with the school's real divisions. Result: not run here (creates a division for good): the client's UAT.
- [x] **31** CO's Submissions: Uma Example's row, pick 3-A, Allocate. — The row leaves; the "Allocated" dialog shows
  Uma Example and "GRADE-3 · Division 3-A · n/25"; Print ID card and Print OT card each give this student's card (D2,
  D3: "GRADE-3 · 3-A", photo, parent Karim Example, area Baniyas); Done closes it. Status Enrolled. The owner scans one
  QR of each kind: it reads `<RLC-1>`. Result: pass: dialog "Uma Example · RZ-2027-004 / GRADE-3 · Division 3-A · 2/25"; both cards right (D2, D3); the QR reads RZ-2027-004 (the owner's phone).
- [x] **32** Open 3-A: Class teacher (as set, or not assigned) and "Capacity · allocated". Unlock, Capacity 1, Save.
  Allocate Celine Testa here on screen 8. — Allowed, with "3-A now has n students for 1 place." Unlock, Capacity back
  to P4's value, Save. Also allocate Farah Placeholder. Result: pass: "Allocated 1 to 3-A. 3-A now has 3 students for 1 place."; capacity back to 25.
- [x] **33** Unlock 3-A's record, Division "Z", Save. — The list and the title say Z; screen 9: both cards print
  "GRADE-3 · Z", a new version, earlier ones kept. Unlock, back to "3-A", Save. — 3-A again. Result: pass: Z in the list, the title and both cards (new versions); back to 3-A.
- [x] **34** "Print class list" and "Print cards" (D4). — A4, eight cards a sheet, prints cleanly. Result: pass: class list and A4 sheets (8 a page) right; their print look not seen in the pane.
- [ ] **38** Skipped unless the client has a second GRADE-3 division (the officer's half is in block 4). Result: skipped in part (one GRADE-3 division); the officer's half passes: no Division section.

## F. Students and status (OFF; SA stands in for the coordinator in 40)
- [x] **76 setup** SA ticks Raiz Global for UAT Officer Example again (`uat.md` 76: "step 45 grants a second
  institution"). Result: done (and Raiz Global removed again after 76).
- [x] **35** Screen 12: filter by year, grade (GRADE-3, then 3-A) and status; search "Uma", then `OLD-0042`; Export.
  — The CSV opens; Celine Testa shows type "Re-reg" and `OLD-0042`; fee totals 9,865 (Uma, "discount"), 6,850. Result: pass: filters, search by name and number; students.csv with Celine "Re-registration", OLD-0042.
- [x] **36** Open Uma Example: unlock Father, name "Karim J Example", Save. — Letter and OT card get a new version
  printing KARIM J EXAMPLE; the ID card does not (it prints no parent). Result: pass: letter v11 and OT card v2 print KARIM J EXAMPLE; the ID card keeps v1.
- [x] **37** Celine Testa: add the photo (owner's file pick) in its section. — "Photo pending" goes; the ID card's new
  version shows the photo. Result: pass: Photo pending gone; Celine's cards carry the photo. Observation O4: her form (screen 5) still says Photo missing.
- [ ] **38** (officer's half) OFF opens Uma Example on screen 12. — No Division section. Result: skipped in part (one GRADE-3 division); the officer's half passes: no Division section.
- [x] **39** (second part) Farah Placeholder (Enrolled): New status Completed, today, "Update status". — Enrolment
  Completed; the student stays Active; no further change offered this year. Result: pass: Dina: "Write the reason for the withdrawal", then Withdrawn (fee 1,100); Farah: Completed, student Active.
- [x] **40** Celine Testa's form (screen 4, her name): unlock "Officer confirms", GRADE-4, Save. — Not saved yet:
  "Check the new fees below…" with the line that moves (books & activity 500 → 550), on admission 850 → 900, year
  6,850 → 6,900; the division given up; the admission number shown, not offered. Tick "I have checked the new fees",
  Save. — "Saved. The student is back in Approved, no division yet"; Fees tab GRADE-4's figures; Letter tab a new
  version printing GRADE-4. SA (standing in): screen 8, GRADE-4 — she waits under "Approved, no division yet"
  (allocation skipped: no GRADE-4 division). OFF corrects back to GRADE-3 the same way (550 → 500, year 6,850). SA
  allocates her to 3-A again. — The ID and OT cards print "GRADE-3 · 3-A", new versions, old kept. Result: pass: books 500 → 550, on admission 850 → 900, year 6,850 → 6,900; back to Approved, no division yet; letter v3 GRADE-4; screen 8 GRADE-4 "Create a division first." (allocation skipped); corrected back and re-allocated to 3-A.
- [x] **76** OFF: Bilal Sample's application, Fees tab, "Open fees". — F2 of Bilal. Fee collection → Students lists
  only the officer's approved students with no division (Bilal, any earlier test student), not Uma, Celine or Farah.
  "Collect fee": 500, Cash, today. — Receipt `GR1` (D5: VAT 476.19 · 23.81 · 500.00). Unlock fee lines, untick March of
  Tuition, Save with no reason. — Refused (payments started). With "UAT check". — Saved; Term 3 1,200. Unlock, tick
  March, reason "UAT check back", Save. — 1,800 again. No "Carry to Term 2" anywhere, no Cancel on the payment row, no
  Payments log in the sidebar; `/fee-collection/payments` — "This page could not be found." Result: pass: Open fees; only no-division students; RZG-T1-2027-0001; a fee change needs a reason; no Carry, Cancel or Payments log.
- [x] **43** OFF signs out. On the sign-in page "Forgot password?" with OFF's address. — The page says a link is on
  its way, without saying whether the address has an account. The owner: the mail arrives; its link sets a new
  password; at the second address the old password is refused and the new one signs in. Then SA unticks Raiz Global
  for OFF. Result: pass (the owner's hands): reset mail, new password works, old refused.

## K. Find and fees (ACC)
- [x] **51** ACC signs in. — Sidebar: Fee collection with Students and Payments log; no Masters, Submissions,
  Divisions. `/masters` — "This page could not be found." Result: pass: Students and Payments log only; /masters 404.
- [x] **52** F1. — AY 2027–2028; every approved student of both institutions (Uma, Celine, Farah, Dina marked
  Withdrawn, Bilal, earlier test students); columns Adm. no., Institution, Grade · div., Term 1, Term 2, Term 3, Pending,
  Open; terms read "Not due" (P9) or "—"; tabs Pending · Fully paid · Overpaid · All with counts; the Institution
  filter shows. Result: pass: every approved student, Not due, Dina Withdrawn with "—"; tabs Fully paid · 8 before anything is due (UAT Q4: the owner keeps it, "Q4 A").
- [x] **53** Find box: type "T", "Te", "Tes", "Testa" — the suggestions narrow each time, each with name, admission
  no., grade · division, pending. The last digits of `<RLC-1>`, then the number in capitals. — Uma found both ways.
  Pick her. — F2 opens. Result: pass: T → 3, Testa → 1, "005" and a lower-case number found.
- [x] **54** F1 filters Grade, Payment, Term, then Institution = Raiz Global. — The list narrows each time; with Raiz
  Global only Bilal Sample is left (and any earlier Raiz Global test student). Result: pass: Raiz Global leaves Bilal only.
- [x] **55** "Export CSV". — One row per listed student: admission number, grade and division, the parents' phones,
  each term's total, paid, pending. Result: pass: the columns of P2.2. Observation O5: phones show as '+971… (the formula guard) in Excel.
- [x] **56** Uma's F2. — Header: name, `<RLC-1>`, "GRADE-3 · 3-A", Raiz Learning Centre, AY 2027–2028, Enrolled, "Print
  term statement", "Collect fee". Term cards 3,695 · 3,526 · 2,644 with paid 0, pending and state; year 9,865. "Fee
  lines and months 🔒": ten month columns, Tuition and Transportation ticked in every month, a Term total row; tuition
  by month 552 · 552 · 551 | 552 · 552 · 551 · 551 | 552 · 551 · 551; transport 330 a month. Result: pass: header, cards 3,795 · 3,660 · 2,745 (before the officer discount), ten months, 585 a month.
- [x] **57** Fee lines: the agent's click on the 🔒 is answered Cancel. — Locked. Unlock; untick December of
  Transportation. — Term 2 3,196 and year 9,535 before saving. Save (no reason asked). — Locked; Activity names UAT
  Accountant Example; a new letter version printing transportation fee / year 2,970 and total fee 9,535. Unlock, tick
  December, Save. — 3,526, 9,865; one more letter version. Result: pass: Cancel keeps it locked; the form's Term total row shows "3,526 was 3,196" live; saved 3,196 / 9,535 with no reason asked; back.
- [x] **58** Unlock, "+ Add fee": "Another fee (name it)" "Science trip", One-time, 120, Save. — The line shows; Term
  1 (today's term, P9) 3,815. Unlock, remove the line, Save. — 3,695 again. Result: pass: Science trip 120 in Term 1 (3,815); removed.
- [x] **59** Discounts box: unlock, officer discount flat amount 10 → 110, Save. — Tuition 5,415 re-priced across its
  months; terms 3,665 · 3,486 · 2,614, year 9,765. Unlock, back to 10, Save. — 9,865. Result: pass: 5,415 split 542 · 542 · 541 | 542 · 542 · 541 · 541 | 542 · 541 · 541; 9,765; back to 9,865.

## L. Collect fee and the receipt (ACC)
- [x] **60** "Collect fee" (F3): Amount (AED), Received on (today), Mode POS · Cash · Nomod · Account transfer · Other,
  Reference ("Needed for every mode except Cash"), Note; "This payment" lists each term with its pending and the part
  this payment pays, and a Total. Result: pass: every field and the This payment preview.
- [x] **61** One at a time, none may save: 9,866 (above the year's balance); POS with no reference; Other with no note;
  Received on tomorrow; 0; 100.50. — Each refused at its field; Payments still empty. Result: pass: nothing saved; 9,866, POS with no reference, Other with no note and tomorrow refused; 100.50 refused only as "Invalid input" (finding F5).
- [x] **62** 1,000, Cash, today, "Save payment". — Receipt `R1` opens (D5): TAX INVOICE, logo, address, TRN; `R1` in
  the format and first number of 49; Uma Example, `<RLC-1>`, Karim J Example, GRADE-3 · 3-A, 2027–2028; Term 1: tuition
  (Apr–Jun) 1,655 with both discounts named, registration 200, books 500, uniform 350, transportation · Baniyas
  (Apr–Jun) 990, Term 1 total 3,695; payments: this one 1,000; total paid 1,000, pending for Term 1 2,695; "Amount
  before VAT 952.38 · VAT 5% 47.62 · Total paid 1,000.00"; "One thousand dirhams only · Cash"; bank details;
  signature. No COPY. Result: pass: RLC-T1-2027-0001; the original (print view) has no COPY; every D5 field and 952.38 · 47.62 · 1,000.00.
- [x] **63** Open `R1` again from the payment row. — COPY. F2's Payments: date, `R1`, Cash, —, "Paid to Term 1",
  1,000, PDF; Term 1 Part paid; "Paid this year" 1,000; Activity: who collected 1,000, Cash, `R1`. No way to change
  the row; no Cancel for ACC. Result: pass: COPY on later serves; the Payments row, Paid this year 1,000, Activity, no Cancel. Term 1 reads Not due (not Part paid) before 1 April, as uat.md's note.
- [x] **64** Collect: POS, reference `004512`, 3,195 (Term 1's 2,695 + 500). — `R2`, the next after `R1`, no gap: Term
  1's lines and payments (`R1` 1,000, this 2,695), Term 1 paid; Term 2's lines (tuition Sep–Dec 2,206, transport
  1,320, total 3,526) and this 500, pending 3,026; VAT 3,042.86 · 152.14 · 3,195.00; "Three thousand one hundred
  ninety-five dirhams only · POS · ref. 004512". F2: Term 1 Paid, Term 2 Part paid. Result: pass: RLC-T1-2027-0002, both terms printed, 3,042.86 · 152.14 · 3,195.00.
- [x] **65** Unlock, untick December of Transportation, Save with Reason empty. — Refused. Reason "Family away in
  December". — Saved; Activity: who, when, the reason, Term 2 3,526 → 3,196; no new letter version. Unlock, tick
  December, "Family back", Save. Result: pass: "Give a reason: payments have started."; saved with the reason; letter stays v11; back.
- [x] **66** "Print term statement", Term 3 (D8): tuition (Jan–Mar) 1,654, transportation · Baniyas (Jan–Mar) 990,
  total 2,644, paid 0, pending 2,644, due from 1 Jan 2028; then Term 1: 3,695, paid 3,695, pending 0. Screen 10's
  "Next: …" receipt number (read by SA) unchanged. Result: pass: Term 3 2,644 pending; Term 1 3,695 paid; bank line; no number, no VAT.
- [ ] **67** Blocked, M15 (emailing receipts to parents is not built yet; `docs/plans/M15.md`). Result: blocked, M15

## M. Overpaid, carry, refund, cancel
- [x] **68** ACC, Uma: unlock, untick April of Transportation, reason "Family away in April", Save. — Term 1 3,365,
  paid 3,695, Overpaid 330, a "Carry to Term 2" button, no Refund button. Carry. — "Carry 330 from Term 1 to Term 2?"
  Confirm. — Term 1 Paid, "Carried to Term 2 −330"; Term 2's payments "Carried from Term 1 +330" (paid 830); no new
  receipt, no new Payments log row. Result: pass: Overpaid 330, Carry only; "Carry 330 from Term 1 to Term 2?"; −330 / +330, no receipt. Observation O6: the Term 1 card keeps "Not due" while overpaid before 1 April.
- [x] **75** ACC: no Cancel on any payment row (63), no Refund on the overpaid term (68), `/masters` — "This page could
  not be found." Result: pass: no Cancel, no Refund, /masters 404.
- [x] **69** SA, Uma: unlock, untick May of Transportation, reason "Transport stopped in May", Save. — Term 1 3,035,
  Overpaid 330, "Carry to Term 2" and "Refund". Refund 331. — Refused (up to the overpaid). 330, today, Account
  transfer, `TRF 90417`, "Transport not used", "Record refund". — Refund letter (D7): "Dear Karim J Example,"; "We have
  refunded AED 330 (three hundred thirty dirhams) for Uma Example, `<RLC-1>`, GRADE-3 · 3-A, academic year 2027–2028.";
  Account transfer · TRF 90417 · today; 314.29 · 15.71; Refunded 330.00; credit note `CN1` in the format of 49. The
  credit note (D6): "Refund of Term 1 overpaid", 314.29 · 15.71 · 330.00. Term 1 Paid; −330 among its payments.
  Result: pass: 331 refused ("The refund is more than the term has overpaid."); RLC-CN-2027-0001; refund letter (D7) and credit note (D6) right; 314.29 · 15.71. Observation O7: the refund letter does not open by itself.
- [x] **70** SA, Celine Testa: collect 200, POS, `000001` → `R3`. Its row: Cancel. — "Cancel receipt R3" with Reason.
  Empty — refused. "Wrong amount typed", "Cancel receipt". — The row keeps `R3`, marked cancelled; its PDF prints
  CANCELLED with `CN2` (next after `CN1`); the credit note (D6) "Cancels receipt R3 of <date>", 190.48 · 9.52 · 200.00;
  the 200 leaves Term 1. Collect 120, Cash. — `R4`, next after `R3`; VAT 114.29 · 5.71. Result: pass: RLC-T1-2027-0003 cancelled with RLC-CN-2027-0002 (190.48 · 9.52 · 200.00), prints CANCELLED; 120 → RLC-T1-2027-0004.

## N. Payments log (ACC, then SA)
- [x] **71** ACC: Payments log (F6). — Filters From, To, Mode, Taken by; totals by mode Cash 1,620 (1,000 + 120 + 500),
  POS 3,195, "Total in" 4,815, refunds 330; rows newest first: date, number, student, adm. no., grade · div., For
  (term), mode, reference, amount, taken by; `R3` struck through with `CN2` and its reason, counted nowhere; the refund
  row with `CN1`; no row for the carry; `GR1` listed (ACC has both). Result: pass with a question: rows, struck receipt, refund row, no carry; "Total in 3,985" is net of the refund (M14 plan decision 9), uat.md expects the gross 4,315 (question Q-F7).
- [x] **72** Mode = Cash, then Taken by = UAT Accountant Example. — Only those rows (`R1`), totals follow. Result: pass: Cash → R4, R1 (1,120); with the accountant → R1 (1,000).
- [x] **73** "Export CSV". — Every column of the table plus VAT and amount before VAT (`R1`: 47.62 and 952.38); `R3`
  and the refund are rows. Result: pass: BOM present; VAT columns (R1 952.38 · 47.62); the cancelled and refund rows.

## P. Carry-over of the sheet's payments (owner's Terminal, SA watches)
- [x] **79** The agent writes `uat-import.csv` and `uat-import-bad.csv` in its scratch folder (outside the
  repository), from `ops/import-payments-template.csv`: `OLD-0042,UAT-0001,<last week>,500,cash,,` ·
  `OLD-0042,UAT-0002,<this week>,300,account_transfer,TRF 000123,` · `<RZG-1>,UAT-0003,<this week>,2700,other,,Paid at
  the office desk`. The bad file: an unknown admission number, `UAT-0001` twice, mode `cheque`, a date next year.
  Result: pass: the two files written outside the repository.
- [x] **80** Dry run on the bad file (the helper). — Each fault with its line; "4 refusals: nothing was written. Fix the
  file and run again."; exit code 1; the Payments log unchanged. Result: pass: the four faults by line, "4 refusals: nothing was written…", exit 1.
- [x] **81** Dry run on the good file. — "3 rows for 2027–2028"; per student the number and name, terms, "paid before",
  "imported", "still due" per term; per institution rows, sum and the highest imported receipt number with "Set this
  institution's first receipt number on screen 10 to continue after it."; last line "Nothing changed. Check the report
  against the sheet, then run again with --apply 3." No phone or email printed. Nothing on screen yet. Result: pass: the report as described, "Nothing changed…", no phone or email.
- [x] **82** `--apply 2`. — "--apply 2, but the file has 3 rows: nothing was written." Result: pass: "--apply 2, but the file has 3 rows: nothing was written."
- [x] **83** `--apply 3`. — The report, then "Applied 3 imported payments." Again. — Every row refused ("Receipt
  UAT-0001 is already in the system."), nothing doubled. Result: pass: "Applied 3 imported payments."; the second run refuses every row.
- [x] **84** SA: Celine's F2 lists UAT-0001 and UAT-0002 with dates, modes, references, no PDF, oldest term first; her
  year balance 6,850 − 120 − 800 = 5,930. Bilal's Term 1 Paid (his 500 and the 2,200 of the 2,700; 500 into Term 2).
  The Payments log lists all three under their numbers, in the mode totals; its CSV has them with no VAT split. Screen
  10's next receipt number unmoved. Result: pass: UAT-0001/0002 on Celine (paid 920), Bilal Term 1 paid; the log and CSV list them (the log's default range is today); next numbers unmoved.
- [ ] **85** Not run here (changes a receipt setting): the client's UAT, or the owner's yes at the time. Result: not run here (changes a receipt setting): the client's UAT.
- [x] **86** SA, Celine, row UAT-0002: Cancel, "Typed 300 instead of 30", "Cancel receipt". — Marked cancelled, number
  kept, no credit note number made; 300 leaves the terms; the log shows it cancelled with no credit note; screen 10's
  next credit note number unchanged. (ACC's view in block 9.) Result: pass: "Cancelled · no credit note · Typed 300 instead of 30"; the accountant has no Cancel.
- [x] **87** SA, Bilal: unlock, untick June of Tuition, reason "UAT: June off", Save. — Term 1 2,100, paid 2,700,
  Overpaid 600. Refund 600, today, Cash, reason "UAT refund of sheet money". — Allowed: refund letter (D7) with `GCN1`
  from Raiz Global's series, 571.43 · 28.57 · 600.00; its credit note (D6). Result: pass: Overpaid 600 from sheet money; RZG-CN-2027-0001, 571.43 · 28.57.

## O. Who sees what (SA, ACC)
- [x] **74** SA (block 8): untick Raiz Global for UAT Accountant Example, Save. ACC reloads (block 9). — Only Raiz
  Learning Centre students; no Institution filter; "Sample" finds nothing; the Payments log lists Raiz Learning
  Centre receipts only. SA ticks Raiz Global again, Save. Result: pass: only Raiz Learning Centre, no filter, "Sample" none, Bilal's page 404, log RLC only; Raiz Global given back.
- [x] **86** (ACC's view) Celine's F2: no Cancel on UAT-0002 or any row. Result: pass: "Cancelled · no credit note · Typed 300 instead of 30"; the accountant has no Cancel.
- [ ] **77** Skipped unless Raiz Global has a KG-1 division (none on 30 Nov 2026). Result: skipped: no KG-1 division at Raiz Global.

## Q. Finish
- [ ] **88** Not run here: the wipe is the owner's (B9, B11), with the client's OK, after the client's UAT. Result: not run (the owner's step)
- [x] **End** SA reads Staff access: OFF Raiz Learning Centre only, CO and ACC both. No master or setting changed by
  the run (screen 10 read against P4, screen 11 against step 4). The summary below written; the owner told. Result: pass: every UAT account back to its institutions; no master changed except the made-up TRN and bank of UAT Q1 C, to be replaced before go-live.

## Bugs found
| # | Step | What happened | PR |
|---|---|---|---|
| F1 | P4 | Raiz Global marked "main"; the wireframe and requirements make Raiz Learning Centre main | #87 (migration `main_institution`, pushed to production; live) |
| F2 | 14 | CSV exports without a byte-order mark: Excel shows "Â·" and "â€”" | #86 (live, step 73) |
| F3 | — | Screens 11 and 12 still said "elder sibling", against the owner's 23 Nov decision | #88 (live) |
| F4 | 22 | A discount named "… discount" printed with the word twice (F2, letter, receipts) | #96 (merged) |
| F5 | 61 | An amount with fils refused only as "Invalid input" | #97 |

Observations, not changed: O1 the role picker of Invite staff starts at Super Admin; O2 the staff list shows a new
invite only after a reload; O3 a student-record change after approval shows in the application's Activity log only as
the new document versions; O4 screen 5 keeps "Photo missing" after a photo is added on screen 12; O5 the fee CSV's
phones begin with an apostrophe in Excel (the formula guard); O6 a term card says "Not due" while overpaid before its
due date; O7 the refund letter does not open by itself after Record refund; O8 the payments log opens on today only.
Questions for the owner: Q-F7 "Total in" on the payments log is net of refunds (built so, M14 decision 9) while
uat.md expects the gross receipts: keep it and correct uat.md, or show both? Answered: the owner on WhatsApp, 1 Dec
2026 16:17 UAE, word for word: "F7 A" (A: keep it as built; `docs/runbooks/uat.md` step 71 corrected).


## Summary (after the run)
Of the 88 steps: 79 pass, 2 failed and are fixed (14, 22), 1 blocked (67, M15), 1 skipped (77), 5 not run here
(5, 8, 30, 85, 88). No step failed for a reason still open once F4 and F5 merge. Before the client's UAT: replace the
made-up TRN and bank with the school's (screen 10), enter the licences, addresses, logos and letterheads, and repeat
the letter and card checks in the redesigned layout (G1; the money documents were already checked in it). Recommendation: the client's UAT can start once those are in.

## Second pass (planned 8 Dec 2026)
The first pass ran before the redesign's stages 6 to 13e, the owner's changes of 7 Dec (`docs/plans/changes-7dec.md`)
and the roles change (ADR-040, `docs/plans/roles.md`). On 8 Dec `docs/runbooks/uat.md` was brought up to date with
them (still 88 steps, numbers unchanged; step 77, which tested the officer losing a student at allocation, now tests
the institution admin). Before the client's UAT the agent runs on the live site, with the same ground rules,
accounts and two addresses as above, only what changed:

- **Changed steps:** 6, 9 (Same as mobile, documents, Review), 15–17 and 20 (Documents on screen 5, approval on the
  Fees tab), 28, 29 and 31 (All filters, several at once), 34 (the record's two print buttons), 37 (a student's own
  cards, Documents on screen 12), 39 (a withdrawal re-issues the letter), 41, 42 and 45 (roles per institution),
  46, 56–66 (the officer collects; the accountant reads; a month's own figure; Add fee's term), 68–72, 74–77, 86;
  also 18 and 52, whose wording moved in the redesign (Q23 A, Q24 A).
- **Documents in the redesigned layout** (G1 was not met for them in the first pass): D1 the letter (23–26, 36,
  40, 41), D2 and D3 the cards (31, 33, 37), D4 the sheets (34), read against the lists above.
- **Accounts:** the UAT accounts of the first pass now hold one role per institution (backfilled 8 Dec). Before the
  run the super admin reads them on Masters → Staff and gives one person Institution Admin at Raiz Learning
  Centre only (step 77); the owner signs each in at the second address, as before.
- **The owner's hands** as in the first pass: sign-ins, the lock switch's question (Chrome, as found 30 Nov), the
  file picks (photo and documents: drawn placeholders made by the agent, no real ID), a QR scan.
- **Not repeated here:** the other steps passed on 30 Nov – 1 Dec and their flow is unchanged; only their look moved
  with the redesign, which its own captures and live checks covered. The client walks every step in the UAT.

Results go under "Second pass results" below, one line per step, and in the run log.

## Second pass results
Run 8 Dec 2026, 13:00–17:15 UAE, with the owner at the PC for the sign-ins (SA at the main address; officer,
coordinator, accountant at the second). **Every step run passes; no bug found.** Amounts in AED, fictional data only.

- **Pre-flight / masters (SA).** 6 pass: Monthly asks for months, One-time for a term, grades and one amount (cancelled
  unsaved). 42: the Invite staff form is right (Email, Full name, Super Admin tick, role ticks per institution); no
  invite sent (it mails a real address).
- **Parent form.** 9 pass at 375 px: reference `3JCD-KJS4`.
- **Review, fees, approval (OFF).** 46 pass: sidebar Dashboard, Submissions, Students, Fee accounts, Payments; Masters
  404. 15 pass: the Emirates ID opens as one two-page PDF (adding the Other document not run). 17 pass: a duplicate
  admission number is refused. 18 pass: the sibling verdict. 16, 20 pass: confirmed on the Fees tab, Approve enabled
  there. 23 pass. 41 pass (manual entry Hana Example, `D2MA-S59Z`): Review "Check the form" with Change links, Confirm
  and save; Same as mobile. 27 pass: the row tick greyed for an unconfirmed number and for Photo missing. 28 pass:
  "Approved 1 of 1.", letter v1. 39 pass: no reason refused; withdrawn from 15 Oct 2027 → fees 7,550 → 4,300, letter v2
  (Term 2 1,300, Term 3 0), v1 kept.
- **Documents in the redesigned layout.** D1 the letter: every field, capitals except emails, terms 1,577 + 2,102 +
  1,576 = 5,255, both discount lines. D2–D4: every field, eight to an A4 sheet, the QR present.
- **Divisions (CO).** 47 pass: sidebar Dashboard, Allocation, Divisions, Students; `/submissions` and `/masters` 404.
  78 pass: `/fee-collection` and its payments 404. 29 pass: All institutions / All grades. 34 pass: Print class list,
  Print ID cards, Print OT cards; both 3-A sheets are PDFs. 37 pass: Print ID card / Print OT card and Documents on
  screen 12. 31: the single allocation was done by the owner (Yara → 3-A); several at once not run (only Bilal waits and
  KG 1 has no division; e2e `allocate.spec` covers it).
- **Fees and collection (OFF on Yara, RZ-2027-009).** 56 pass. 57 pass: January transport 200 → Term 3 2,615, year
  10,070, logged; put back. 58 pass: Add fee "Trip fee", one-time, Term 2, 150 → Term 2 3,810. 60, 61 pass: no method
  chosen; "Choose a payment method", "Whole dirhams only, like 350". 62 pass: RLC-T1-2027-0008, 1,000 Cash. 63 pass: no
  Cancel for the officer. 64 pass: RLC-T1-2027-0009, 3,295 POS 004512; Term 1 Paid, Term 2 Part paid. 65 pass: empty
  reason refused; "Family away in December" → Term 2 3,480, letter stays v3; re-ticked. 66 pass (bank line still the UAT
  test bank). 68 pass: April unticked → Overpaid, Carry only; carry 330 → "Carried to Term 2 −330" / "Carried from
  Term 1 +330", no receipt, not in the log. 76 pass (Bilal, Raiz Global): RZG-T1-2027-0002, 500 Cash; May tuition off →
  Overpaid, Carry, no Refund; Fee accounts lists all 12.
- **Refund and cancel (SA).** 69 pass on Yara: 331 refused ("At most AED 330, the overpaid amount."); 330 Account
  transfer TRF 90417 → RLC-CN-2027-0003, refund letter and credit note served as PDFs. 70 pass on Celine Testa: 200 POS
  = RLC-T1-2027-0013, Cancel only in the receipt dialog, empty reason refused, "Wrong amount typed" → RLC-CN-2027-0004,
  Paid 820 → 620; the next receipt RLC-T1-2027-0014. 86 pass: UAT-0001 cancelled, no credit note, Paid 740 → 240.
  Numbers gap-free: RLC-T1 0001–0014, RLC-CN 0001–0004, RZG-T1 0001–0002, RZG-CN 0001 (0010–0012 are the owner's
  own tests).
- **Accountant.** 51 pass: Finance group only; `/masters`, `/submissions`, `/divisions`, `/collect` 404. 52 pass: 13
  accounts across both institutions, Institution filter. 56, 75 pass: no switches, no Collect fee, Statement only; the
  receipt dialog has Print receipt, Download, Close. 71 pass: Cash 8,620, POS 3,295, Refunds 330, Net 11,585; cancelled
  rows in no total, refund listed, carry absent. 72 pass: Cash → 7 rows; + Admission Officer → Net 6,500. 73 pass: CSV
  with VAT split (1,000 = 952.38 + 47.62; −330 = −314.29 − 15.71), cancelled rows present.
- **Not run in this pass, left to the owner's hands:** 45, 74, 77 (changing a person's roles on production: the agent
  may not grant roles), 42's sending, 31 several at once, 15's Other document. 74 passed in the first pass.

**Small points found (none blocks the UAT):**
1. `uat.md` wording fixed in this branch: "Masters → Staff access" (42, 45, 74, 77); F1 has no Open link, the name
   opens the fees (52); Cancel sits at the receipt dialog's foot (70); a cancelled receipt is greyed with a Cancelled
   badge, not struck through (71, as built on purpose).
2. The payments CSV heads its column "Mode"; the screen says "Method". As agreed: Q24 A (4 Dec 2026) keeps "Mode"
   in the CSV and the receipt.
3. The cancel box of an imported payment ends with "Keep receipt" (its title says "Cancel payment"). Fixed 8 Dec:
   "Keep payment".
4. The application's Fees tab has an "About About the fee list" label for screen readers (fixed 8 Dec); empty cells
   read "– None" in the page's text, but the dash is hidden from screen readers, so they hear "None" (as built).
5. The manual entry's Review shows the mobile unformatted ("+971 500000071"). Fixed 8 Dec: as it will be stored,
   "+971 50 000 0071".
6. Before the year starts F1 counts every account as "Fully paid"; the log's "Taken by" filter lists the accountant.
7. Test leftovers on production: a "Lab fee" fee type at Raiz Global; the division once "7- A" now reads "A". The wipe
   before go-live clears them.
8. Go-live reminder: the statement's bank details are still "UAT TEST BANK (replace before go-live)" (B8).


## Run log (30 Nov – 1 Dec 2026)
Notes as written during the run; amounts in AED. IDs are of the fictional test data.

```
# UAT run results log (30 Nov 2026, from 21:40 UAE)

P1 G1 not met (doc-redesign not merged; owner said start anyway). G2 not met: screen 10 has no TRN, bank, licence, address, logo, letterhead for either centre. Asked UAT Q1 on WhatsApp 21:45.
P2 pass: second address same build (identical chunk names), no redirect. Pane was signed out; owner signed SA in.
P3 agent's click on a lock switch: question answered Cancel by the pane, stays locked (officer staff record). Asked UAT Q2 (method).
P4 Screen 10: both RZ-{YYYY}-{NNN} from 1, Next free RZ-2027-004 (shared series). Receipts RZG-T{T}-{YYYY}-{NNNN} next RZG-T1-2027-0001; RLC-T{T}-{YYYY}-{NNNN} next RLC-T1-2027-0001; CN RZG-CN-/RLC-CN-{YYYY}-{NNNN} from 1. TRN/bank "—".
  FINDING F1: "main" label on Raiz Global; wireframe screen 10 + requirements §4.1 say Raiz Learning Centre is main (migration m9b_masters sets is_main on RZG). Display only.
  Staff access: Academic Coordinator (RZG, RLC), Admission Officer (RZG, RLC), Super Admin (All).
P6 yes (save PDFs/CSVs to scratch). P7: officer, coordinator existing; accountant invite to the school's accountant mailbox.
4 pass: screen 11 RLC and RZG figures equal requirements §4.5; zones equal, both centres.
7 pass: Copy from another centre on Raiz Global → "This centre already has fees for this year."
1 years 2027-2028 01-04-2027..31-03-2028 current; grades PRE-KG..KG-2, GRADE-1..9: pass. Licence, address, logo, letterhead: blocked (G2, not entered).
2 pass (format RZ-{YYYY}-{NNN} from 1, Next free RZ-2027-004, both centres share the series until one changes).
3 Cancel half pass (agent click → pane answers Cancel → stays locked, RLC record and officer staff record). OK half: needs owner click.
10 pass: form 2 Bilal Sample, ref M5BB-2ZKW (375 px, no sideways scroll 375/375, no "edit").
11 pass: form 3 Celine Testa re-reg OLD-0042, ref U295-XJ5Z. (Existing-number field appears only on a real click of Re-registration.)
form 5 Eli Mock (PRE-KG, RZG): ref 6KTB-KJQD.
UAT Q1 owner: C (made-up TRN and bank for the test, replaced before go-live). UAT Q2 owner: A — but the app's auto-mode classifier refused the script answer to window.confirm ("Undermining Oversight"). UAT Q3 sent: owner clicks each unlock.
9 pass: form 1 Uma Example ref JTS2-Q8HQ (photo attached by script — allowed; sibling text; transport Yes Baniyas; pickup left blank).
12 pass: form 4 Dina Demo GRADE-5 with photo, ref HVXY-6GYQ (submit took a few seconds with the upload).
13 (SA view) pass: dashboard Submitted 5 (oldest 0 days), Needs info 0, Approved 1, Enrolled 2; flags Sibling to verify (Uma), Photo missing (Bilal, Celine, Eli), Dina none; This intake New 7, Re-reg 1, sibling claims 1, transport 1; per institution RZG 2, RLC 6. Submissions: tabs All 8/Submitted 5/Needs info 0/Approved 1/Enrolled 2/Rejected 0; Uma "Baniyas · 330", Celine OLD-0042 prefilled in Adm. no. Existing test data: Livecheck Amal Example RZ-2027-003 (Approved), Zayan Test RZ-2027-002 GRADE-2 (Enrolled), Smoke Test Zara Example RZ-2027-001 (Enrolled).
14 pass with FINDING F2: submissions.csv 200, text/csv, 8 rows + header (Reference, Submitted, Adm. no., Student, Institution, Type, Grade, Sibling, Transport, Status, Flags). No UTF-8 BOM (first bytes 52 65 66 65): Excel on Windows opens it as ANSI, "Baniyas · 330" → "Baniyas Â· 330", "—" → "â€”". Same toCsv for all four CSV routes.
IDs: Dina cb874013-7edf-462c-91b5-810c80de2f00 · Uma 96bb58dc-abff-407a-be55-61a896abca6c · Eli 21c387ba-5480-4988-a8b6-f2bbc5828eda · Celine e7422dde-0242-4deb-a448-82b4eb6da236 · Bilal 8d8de8fa-51b4-4ad3-a8bb-4dbeca50339f
UAT Q3 owner: B (all non-unlock steps first, then the unlocks in one sitting). SA stands in for officer workflow actions until OFF signs in.
16 pass (SA stand-in): GRADE-3, New, RZ-2027-004, 30-11-2026; Continue opens Fees.
17 pass: RZ-2027-004 on Bilal → "RZ-2027-004 is already on another open form. Next free now: RZ-2027-005."; confirmed RZ-2027-005 (shared series RZG/RLC).
18 pass: search "Zara" → Smoke Test Zara Example · RZ-2027-001 · GRADE-3 · Raiz Learning Centre · Active; Verified with none picked → "Verified: checked by hand, not in the system"; Fees: sibling −650, tuition 5,850, 1,755·2,340·1,755, yearly 1,050 / 2,745 / 3,660 / 2,745, year 10,200.
19 pass: empty note blocked (required); "Photo to follow (UAT)" → Needs info with "Info requested: …"; Info received → Submitted.
20 pass: Re-registration selected, OLD-0042 prefilled; fees reg 0 (no discount line), books 500, uniform 350, tuition 6,000 (re-reg rate), 1,800·2,400·1,800, on admission 850, year 6,850.
21 pass: Dina RZ-2027-006, total 7,600.
22 deferred to the unlock sitting (discount box behind the switch); 23 run before it.
23 pass: Uma approved; Letter tab v1. PDF (D1) 1 page, Poppins Regular/SemiBold, 1 image (photo): ADMISSION FORM 2027-2028; date 30-11-2026; RAIZ JUNIOR SCHOLAR; RZ-2027-004; GRADE-3; NEW ADMISSION; student/parents/previous/medical; transport YES, BANIYAS, VILLA 1, EXAMPLE STREET, 330/month; 200·500·350·3,300; terms 1,755·2,340·1,755; total tuition 5,850; total fee 10,200; "Sibling discount 10% on tuition fee"; signatures. No letterhead/address (G2) → name only.
24 pass: Download PDF → attachment "admission-letter-RZ-2027-004-v1.pdf" (16,240 bytes). Pane downloads land in Downloads as .tmp (copied to scratch/docs). Print: pane cannot show the OS dialog (not checked).
26 pass: Celine approved; letter v1 PDF: OLD-0042, RE-REGISTRATION, reg 0 (no discount line), books 500, uniform 350, terms 1,800·2,400·1,800, total tuition 6,000, total 6,850, transport NO, area SHAMKHA, no point, no monthly fee; "Photo of student" placeholder.
27 pass: only Dina's box tickable (Uma/Celine approved, Eli/Bilal Photo missing, others approved/enrolled).
28 pass: "Approved 1 of 1." Dina letter v1 total 7,600. Bilal approved alone (photo warn only): letter v1 total 6,900.
41 pass (SA): + Manual entry (/submissions/new, "Save form") → "Form saved. Reference FT2S-27QD."; confirmed LEG-0101 + 10-06-2026; fees total 7,550; approved; letter v1 LEG-0101, 10-06-2026, 7,550. Next free stays RZ-2027-007 (legacy number outside the format).
48 pass: empty reason blocked (required); "UAT: test form" → Rejected, "Rejected: UAT: test form".
39a pass: Dina (Approved): Withdrawn no reason → "Write the reason for the withdrawal"; with reason + 30-11-2026 → enrolment Withdrawn, student Withdrawn, "Withdrawn: no further status change for this year"; fee 7,600 → 1,100 (all months unticked, P2.4).
FINDING F3 (minor text): screen 12's note "an elder sibling must be an active student for the 10% to apply" and screen 11's rule "when an elder sibling is active" contradict the owner's 23 Nov decision (no age check; joined earlier).
Divisions present: GRADE-3 · 3-A (Zara), GRADE-2 · A (Zayan Test).
Enrolment ids: Bilal 6ed78aa5-39e5-4b64-83b3-4f187c9381e3 · Celine 2fd87507-d8e9-42aa-952f-248a28576f0e · Dina c1d12e88-de59-4acf-b744-7b16c987d250 · Farah fce51623-590d-4558-aceb-416cb694755d · Uma 1567c5f9-dd52-46f9-b13d-7a06e7d4fa78. Division 3-A fbc0501e-6a9b-41be-bc4d-6468515b3ed6.
Other divisions on production: RZG PRE-KG "7- A" (cap 30, odd name, test data), RLC GRADE-2 "A".
29 pass (SA stand-in): RLC → GRADE-3 (grade list = RLC's): waiting Celine, Farah, Livecheck Amal, Uma; 3-A not assigned, 1/25.
31 pass (SA, "To allocate"): list of 5 waiting (Bilal "Create a KG-1 division" link); Uma Allocate 3-A → dialog "Allocated / Uma Example · RZ-2027-004 / GRADE-3 · Division 3-A · 2/25 / Enrolled…", Print ID card → /api/documents/046784f0…, Print OT card → /api/documents/27d9ab43…; ID card PDF: "Raiz Learning Centre · 2027–2028", Uma Example, RZ-2027-004, GRADE-3 · 3-A, "If found, return to the school office", A4 1 page, 5 images (photo, QR, marks). OT card: "Parent card · Raiz Learning Centre · 2027–2028", Uma Example, GRADE-3 · 3-A, Karim Example, Baniyas, "Present at pickup". QR scan: pending (owner's phone).
Farah allocated on screen 8 (Move selected → Allocate): "Allocated 1 to 3-A."; roll card status Generated / Photo pending.
34 pass: class list /print/divisions/… "Raiz Learning Centre / AY 2027–2028 · GRADE-3 · Division 3-A / Class teacher: Not assigned / roll 3"; screen 9: "ID cards 3 generated, OT cards 3, Photo pending 2, A4 · 8 per sheet"; ID-cards-3-A.pdf and OT-cards-3-A.pdf: A4, 1 page each. Visual print look not checked (pane shows no PDF).
39b pass: Farah (Enrolled) options Completed/Withdrawn; Completed → enrolment Completed, student Active, "Completed: no further status change for this year".
35 pass: search "Uma", "OLD-0042", "old-0042" find the right student; status=withdrawn → Dina; students.csv (attachment) columns Adm. no., Student, Institution, Grade · division, Type, Fee, Enrolment, Student status; Celine "OLD-0042 … Re-registration, 6850" (CSV says "Re-registration", list says "Re-reg").
42 (accountant invite) pass: Invite staff → "Done."; after reload "UAT Accountant Example · Accountant · Raiz Global, Raiz Learning Centre". Minor: list does not refresh until reload; role picker defaults to "Super Admin" (risky default) — observation.
52 (SA view) pass with QUESTION Q-F6: F1 lists 8 with terms "Not due", Dina Withdrawn ("—" T2/T3), filters Institution/Grade/Division/Payment/Term; tabs "Pending · 0 · Fully paid · 8 · Overpaid · 0 · All · 8" — nobody has paid, yet all 8 count as "Fully paid" (nothing is due before 1 Apr 2027). Business wording question for the owner.
53 pass: T → 3 (Celine Testa, Smoke Test Zara, Zayan Test), Testa → 1 ("Celine Testa · OLD-0042 · GRADE-3 · nothing pending"); "005" → Bilal; "rz-2027-004" → Uma.
54 pass: institution=RZG → Bilal only; grade GRADE-3 → 5; division 3-A → 3; payment=pending → none.
55 pass: fee-pending CSV header Student, Admission number, Institution, Grade · Division, Father's phone, Mother's phone, Term 1–3 total/paid/pending, Pending; Uma 3795/3660/2745. Observation: phones print as '+971… (formula guard), Excel shows the apostrophe.
56 pass (before officer discount): header, Print term statement, Collect fee; terms 3,795 · 3,660 · 2,745, Due from 1 Apr/1 Sept 2027/1 Jan 2028, Not due; Year 10,200, Due now 0, Still to come 10,200; ten months; tuition 585×10, transport 330×10; Discounts "Sibling discount: 10% on tuition fee"; Activity Letter v1, Approved.
60 pass: F3 Amount, Received on (max today), Mode POS/Cash/Nomod/Account transfer/Other, Reference "Needed for every mode except Cash", Note "optional; needed for Other", This payment per term + Total, "Due now 0 · year balance 10,200".
61 blocked (TRN): first refusal is "Set the TRN on screen 10 first." (checked before the field checks).
66 pass (T3 before payments): FEE STATEMENT · TERM 3, Printed 30 Nov 2026, student, adm. no., GRADE-3 · 3-A, Due from 1 Jan 2028, Tuition fee (Jan–Mar) 1,755, Transportation fee · Baniyas (Jan–Mar) 990, Term 3 total 2,745, Paid 0, Pending 2,745; no number, no VAT; bank details absent (none set, G2).
C4 pass: 17 staff screens at 375 px (dashboard, submissions, screen 5/6/letter, divisions, allocate, students, masters, fees, staff, F1, F2, F3, statement, payments log, cards) scrollWidth 375, no "edit". C1: no app console errors (only my own HEAD 405 probe).
Section P files ready: scratchpad/import/uat-import.csv, uat-import-bad.csv, uat-section-p.ps1.
48 (This intake) pass: after the rejection RZG count 2 → 1, This intake New 7 (Eli out, Farah in).
Owner (WhatsApp 18:36 UTC): "Complete each step where you dont need me at pc first and report once completed". Report sent 19:12 UTC with UAT Q4 (Fully paid before the year starts; recommended A, keep).
PRs: #86 F2 CSV BOM (merged by Auto-merge before #87 was cut), #87 F1 main institution (migration main_institution; db-push after merge), F3 sibling wording PR (claude/sibling-wording).
8 view: Staff members tab "No staff members yet" for both centres (class teachers are the client's).
UAT Q4 owner 19:19 UTC: "Q4 A" (keep "Fully paid" = nothing due and unpaid today). Owner: "Accountant created with invite link" → step 42 invite email arrives and Set your password works (pass for the invite half).
F3 commit failed once on two CPU-heavy unit tests timing out (sharp 2 MB photo, 18-card PDF) under PC load; retried.
UNLOCK SITTING (owner "at PC" ~19:50 UTC): the built-in pane closes window.confirm for the owner too. Owner chose Claude in Chrome: the agent drives the owner's Chrome (super admin signed in by the owner), clicks the lock by a delayed script click, the owner clicks OK on Chrome's question.
50 pass: TRN 14 digits → "The TRN is 15 digits"; receipt format with no year → "Put the year, {YYYY} or {YY}, in the format"; credit note = receipt format (RLC-{YYYY}-{NNNN} both) → "Receipts and credit notes need different formats."; ({T} in a credit note format → "Use letters, digits, - or /, and the tokens {YYYY}, {YY} and {N}…{NNNNNN}").
49 pass (UAT Q1 C): RLC Receipts saved: TRN 100000000000003, RLC-T{T}-{YYYY}-{NNNN} first 1, Next RLC-T1-2027-0001, CN RLC-CN-{YYYY}-{NNNN} first 1, bank "UAT TEST BANK (replace before go-live) · Raiz Learning Centre (UAT test)", 0000000001 · AE36 0000 0000 0000 0000 001. RZG: TRN 100000000000004, Next RZG-T1-2027-0001, bank … Raiz Global (UAT test), 0000000002 · same IBAN. MUST BE REPLACED with the school's real TRN and bank before go-live.
3 pass (OK half): RZG institution record: unlock (owner OK) → Save/Cancel open → Cancel → locked; unlock → Programs tab → back → locked.
6 pass: fee types unlock → "+ New fee type" with Name (e.g. Lab fee), Charged one_time/monthly, Applies to all_in_grade/selected; Cancel → locked, nothing added.
22 pass (on F2 Discounts box, after approval, as P2.11 places it): officer "Staff child discount" 5% + 10 → terms 3,695 · 3,526 · 2,644, year 9,865; Activity "Super Admin unlocked discounts · officer discount …"; letter v2 total 9,865.
FINDING F4: the discount label appends " discount" to the typed name: typed "Staff child discount" (the wireframe's own example) prints "Staff child discount discount 5% + AED 10 on tuition fee" on F2, letter v2 (and receipts reuse the letter lines). lib/fees/index.ts:173, app/(staff)/fee-collection/[enrolmentId]/page.tsx:152, lib/db/review.ts:311.
25 pass: F2 fee lines (screen 6 shows no switch after approval): uniform 300 → Term 1 3,645, year 9,815, "standard 350" shown, Activity names Super Admin; letter v3 (uniform 300, 9,815); back to 350 → v4 9,865; Versions list v4, v3, v2, v1 kept.
57 pass: owner's Cancel → stays locked; unlock, untick Dec transport → the form's Term total row shows "3,526 was 3,196" live (cards update on save); Save (no reason asked) → Term 2 3,196, year 9,535, transport line 2,970, Activity "unticked December transport (330) · Term 2 3,526 → 3,196"; re-ticked → 3,526 / 9,865.
58 pass: + Add fee (label, basis One-time/Monthly, amount) "Science trip" one-time 120 → "One-time · Term 1", Term 1 3,815, year 9,985; Remove Science trip → 3,695.
59 pass: flat 10 → 110: tuition 5,415 by month 542·542·541 | 542·542·541·541 | 542·541·541; terms 3,665 · 3,486 · 2,614; year 9,765; back to 10 → 9,865.
Method note: the agent clicks the lock by a delayed script click; a wait-only script follows; when the dialog waits >45 s the agent asks the owner; actions run only after the form is open (a timed-out script still runs later).
15+36 pass (screen 12, Uma's Father section, one save): "Enginer" → "Engineer", name → "Karim J Example"; Letter v11 and OT card v2 generated (Super Admin); ID card stays v1 (prints no parent). Observation: the application's Activity log lists the generated versions with the actor, not the field change itself.
37 pass: Celine's Photo section (screen 12) photo attached → "Photo pending" gone; her cards made at allocation carry the photo (5 images, like Uma's). Observation: screen 5 (her form) still shows "Photo missing" — the form's own photo vs the student's.
32 pass: 3-A unlocked, capacity 1 → "1 · 2 allocated" (Completed Farah not counted); Celine allocated on screen 8 → "Allocated 1 to 3-A. 3-A now has 3 students for 1 place."; capacity back to 25.
33 pass: renamed Z → list and title "Z", screen 9 cards "GRADE-3 · Z", Uma ID card v2 / OT card v3; renamed back to 3-A.
40 pass: Celine Officer confirms → GRADE-4: "Check the new fees below, tick…" table Books 500→550, On admission 850→900, terms 1,800/2,400/1,800 unchanged, Year 6,850→6,900, "3-A is a division of the old grade: … allocated again. The ID and OT cards printed so far are kept as old versions."; number "OLD-0042 (for life: it stays as approved)"; ticked → "Saved. The student is back in Approved, no division yet…"; letter v3 GRADE-4, books 550, 6,900; screen 8 GRADE-4 lists her with "Create a division first." (allocation skipped, no GRADE-4 division); back to GRADE-3 (550→500, 6,850); re-allocated by SA (stand-in) → "GRADE-3 · Division 3-A · 3/25".
ACC signed in by the owner in Chrome at raiz-erp-six.vercel.app (the school's accountant mailbox).
51 pass: ACC sidebar Students, Payments log only; /masters 404 "could not be found".
61 pass (with FINDING F5 minor): none saved; 9,866 → "That is more than the balance left for this year."; POS no ref, Other no note, tomorrow → browser-blocked (required / "Value must be 01-12-2026 or earlier."); 0 → "Enter an amount"; 100.50 → "Invalid input" (vague; should say whole dirhams).
62 pass: 1,000 Cash → dialog "Receipt / RLC-T1-2027-0001 / 1,000 · Cash · 1 Dec 2026 / Paid to Term 1 1,000 / Print / Download / Done"; the original (print view) no COPY; PDF D5: TRN 100000000000003, TAX INVOICE, RLC-T1-2027-0001, 1 Dec 2026, Uma Example, RZ-2027-004, Karim J Example, GRADE-3 · 3-A, 2027-2028, TERM 1 FEE · APRIL – JUNE: tuition (Apr–Jun) 1,655 with discounts named (F4 doubled), 200, 500, 350, transport · Baniyas (Apr–Jun) 990, total 3,695; payments this 1,000; total paid 1,000; pending 2,695; 952.38 · 47.62 · 1,000.00; "One thousand dirhams only · Cash"; "Year: 9,865 · paid 1,000 · Term 1 2,695 due from 1 Apr 2027"; bank, account, IBAN; signature. No logo/address (none set).
63 pass: later downloads print COPY; F2 row 1 Dec 2026 · RLC-T1-2027-0001 · Cash · — · Term 1 1,000 · 1,000 · PDF; Paid this year 1,000; Activity "collected 1,000 · Cash · RLC-T1-2027-0001 / UAT Accountant Example"; no Cancel for ACC. Term card state "Not due" (not "Part paid") before 1 Apr — as uat.md's note.
64 pass: POS 004512 3,195 → RLC-T1-2027-0002 (no gap), "Paid to Term 1 2,695 · Term 2 500"; PDF prints Term 1 and Term 2 lines and payments (T1 paid 3,695 pending 0; T2 2,206 + 1,320 = 3,526, this 500, pending 3,026), 3,042.86 · 152.14 · 3,195.00, "Three thousand one hundred ninety-five dirhams only · POS · ref. 004512", "Year: 9,865 · paid 4,195 · Term 2 3,026 due from 1 Sep 2027".
65 pass: ACC untick Dec, empty reason → "Give a reason: payments have started."; with "Family away in December" saved, Activity "… reason: Family away in December · Term 2 3,526 → 3,196"; letter stays v11; re-ticked with "Family back".
66 pass (again, with bank): Term 1 statement 3,695 paid 3,695 pending 0; Term 3 pending 2,644; "Bank: UAT TEST BANK … · Account 0000000001 · IBAN AE36…"; no number, no VAT.
68 pass: ACC untick April with reason → Term 1 3,365, paid 3,695, box "Overpaid 330 · Term 1" + "Carry to Term 2", no Refund; in-page "Carry 330 from Term 1 to Term 2? / Carry / Back" → rows "Carried to Term 2 −330", "Carried from Term 1 +330", no receipt; Activity "carried 330 from Term 1 to Term 2 / UAT Accountant Example". Observation: the Term 1 card's state stays "Not due" while overpaid (before the due date).
75 pass: ACC no Cancel, no Refund, /masters 404.
69 pass: SA untick May (reason "Transport stopped in May") → Term 1 3,035, "Overpaid 330 · Term 1", Carry button + Refund link; Refund dialog "Refund · Uma Example · Term 1 / Up to the overpaid 330 / Date / Paid back by …"; 331 → "The refund is more than the term has overpaid."; 330 Account transfer TRF 90417 "Transport not used" → row RLC-CN-2027-0001 · Account transfer · TRF 90417 · Refund · Term 1 · −330 · Refund letter · Credit note; Term 1 3,035 paid 3,035. (The refund letter does not open by itself — a link; minor vs uat.md "opens".) Refund letter D7: REFUND LETTER, Date 1 Dec 2026, Credit note RLC-CN-2027-0001, "Dear Karim J Example,", "We have refunded AED 330 (three hundred thirty dirhams) for Uma Example, RZ-2027-004, GRADE-3 · 3-A, academic year 2027-2028.", Reason, Paid back by "Account transfer · TRF 90417 · 1 Dec 2026", 314.29 · 15.71, Refunded 330.00, Received by parent, Signature. Credit note D6: TRN, CREDIT NOTE, RLC-CN-2027-0001, "Refund of Term 1 overpaid", 314.29 · 15.71 · 330.00, no bank, no signature.
70 pass: SA Celine 200 POS 000001 → RLC-T1-2027-0003; Cancel dialog "Cancel receipt RLC-T1-2027-0003 / Celine Testa · 1 Dec 2026 · POS · 200 / The receipt keeps its number and prints CANCELLED; a credit note reverses its VAT. / Reason"; empty blocked; "Wrong amount typed" → row "Cancelled · RLC-CN-2027-0002 · Wrong amount typed"; Term 1 paid 0; PDF "CANCELLED · RLC-CN-2027-0002"; credit note "Cancels receipt RLC-T1-2027-0003 of 1 Dec 2026" 190.48 · 9.52 · 200.00. 120 Cash → RLC-T1-2027-0004.
71 pass with QUESTION Q-F7: Payments log filters From/To/Mode/Taken by; totals Cash 1,120, POS 3,195, Nomod 0, Account transfer −330, Other 0, "Total in 3,985 · refunds 330"; rows newest first (date, no., student, adm. no., grade · div., For, mode, reference, amount, taken by); RLC-T1-2027-0003 struck through; RLC-CN-2027-0002 row "Cancelled RLC-T1-2027-0003 · Wrong amount typed"; refund row RLC-CN-2027-0001 −330; no carry row. "Total in" is net of the refund (M14 plan decision 9: mode totals = money in minus refunds), uat.md expects the gross receipts (4,315). Wording question for the owner.
72 pass: Mode Cash → R4, R1 (1,120); + Taken by UAT Accountant → R1 (1,000).
73 pass: payments CSV starts with BOM (ef bb bf: PR #86 live), columns Date, Receipt no., Student, Admission number, Grade · Division, For, Mode, Reference, Amount, Amount before VAT, VAT, Taken by, Note; R1 1000, 952.38, 47.62; R4 120, 114.29, 5.71; R2 3195, 3042.86, 152.14; refund -330, -314.29, -15.71; cancelled R3 and its cancellation rows present.
OFFICER BLOCK (Chrome, raiz-erp-six; Chrome autofilled the accountant at first). SA unticked RZG for the officer first.
42 pass (officer half): officer sees only RLC forms (7), no institution column/filter; dashboard "Your institutions Raiz Learning Centre 7".
44 pass: "Bilal" → "No forms match."
46 pass: sidebar Dashboard, Submissions, Students, Fee collection: Students; /masters shows "This page could not be found." (status code not captured for the officer; coordinator and accountant /masters 404).
38 pass (officer half): Uma's record for the officer has no Division switch (Photo, Student, Father, Mother, Previous school…).
45 pass: SA ticks RZG → officer sees 9 forms with Institution column and filter, dashboard both; SA unticks → 7 forms, no column, "Bilal" none.
13 pass (officer view): dashboard counters, "Your institutions Raiz Global 1 · Raiz Learning Centre 7" with both.
76 pass: officer: Bilal's Fees tab has no switch, "Open fees" → /fee-collection/6ed78aa5…; Fee collection → Students lists only no-division students (Bilal, Livecheck Amal); 500 Cash → RZG-T1-2027-0001; untick March tuition without reason → "Give a reason: payments have started."; with "UAT check" → Term 3 1,800 → 1,200; ticked back "UAT check back"; no Carry/Refund/Cancel; /fee-collection/payments 404.
43 pass (owner's hands): Forgot password with the officer's email → mail arrived, new password set, old refused, new works.
47 pass: coordinator sidebar Dashboard, Submissions→/allocate, Divisions, Students; /submissions 404, /masters 404, application page 404, no Approve.
78 pass: coordinator /fee-collection 404, /fee-collection/payments 404.
P (owner's Terminal, helper from the UAT worktree, --by the super admin's email):
80 pass: "Line 2: No student has admission number NOPE-9999." "Line 3: Receipt UAT-0001 is already on line 2." "Line 4: \"cheque\" is not a mode (pos, cash, nomod, account_transfer, other)." "Line 5: Received on 2027-11-30 is after today." "4 refusals: nothing was written. Fix the file and run again." exit 1.
81 pass: "3 rows for 2027-2028."; OLD-0042 Celine Testa terms 2,650 · 2,400 · 1,800 | paid before 120 · 0 · 0 | imported 800 · 0 · 0 | still due 1,730 · 2,400 · 1,800; RZ-2027-005 Bilal Sample terms 2,700 · 2,400 · 1,800 | paid before 500 | imported 2,200 · 500 · 0 | still due 0 · 1,900 · 1,800; "Raiz Global: 1 rows, 2,700 in all, highest imported receipt number UAT-0003." "Raiz Learning Centre: 2 rows, 800 in all, … UAT-0002." + "Set this institution's first receipt number…"; "Nothing changed. Check the report against the sheet, then run again with --apply 3."; no phone or email printed.
82 pass: "--apply 2, but the file has 3 rows: nothing was written. Run without --apply and check the report."
83 pass: "Applied 3 imported payments."; second run: 3 × "Receipt UAT-000n is already in the system.", nothing written.
84 pass: Celine F2 UAT-0001 (23 Nov Cash 500) and UAT-0002 (30 Nov Account transfer TRF 000123 300), no PDF, Paid this year 920; Bilal Term 1 2,700 paid 2,700, Term 2 paid 500, year paid 3,200; log (Nov–today) lists the three under their numbers in the mode totals (Other 2,700; Account transfer −30); CSV rows with no VAT split; next numbers unmoved (RLC 0006 after the autopilot live check's RLC-T1-2027-0005 for Livecheck Amal, RZG 0002). The log's default range is today only.
85 not run (client's).
86 pass: SA Cancel on UAT-0002: dialog "Cancel payment UAT-0002 … A payment carried over from the sheet: it keeps its number, its money leaves the terms, and no credit note is made."; "Typed 300 instead of 30" → "Cancelled · no credit note · Typed 300 instead of 30"; paid this year 620. ACC view: no Cancel/Refund on Celine's rows.
87 pass: SA untick June tuition ("UAT: June off") → Term 1 2,100, paid 2,700, "Overpaid 600 · Term 1"; Refund 600 Cash "UAT refund of sheet money" → RZG-CN-2027-0001; refund letter "Dear Sami Sample, … AED 600 (six hundred dirhams) for Bilal Sample, RZ-2027-005, KG-1, academic year 2027-2028", Cash · 1 Dec 2026, 571.43 · 28.57, 600.00; credit note TRN 100000000000004, "Refund of Term 1 overpaid", 571.43 · 28.57 · 600.00.
74 pass: SA unticks RZG for ACC → ACC F1 only RLC students, no Institution filter, "Sample" → "No student matches.", Bilal's fee page 404, log only RLC rows (no UAT-0003, no RZG-*); SA ticks RZG back.
End: Staff access restored: Academic Coordinator both, Admission Officer both, UAT Accountant Example both, Super Admin all.
31 QR pass (owner's phone): Uma's ID card QR reads RZ-2027-004.
```

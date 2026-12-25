# RAIZ ERP — Deferred items

These came up while designing Phase 1 (the Admission Portal) and were agreed to be **out of Phase 1**.
None of them are in the Phase 1 wireframe. Pick them up with the portal they belong to.

Last updated: 26 Dec 2026 (five ideas of the owner for after the test)

---

## Fee collection portal (client interface 2)

Designed in `docs/wireframes/raiz-fee-wireframe.html` (v0.4, agreed 24 Nov 2026; its F9 maps each item below; requirements Part 2).

- **5% VAT on every receipt.**
- **Fee collection at admission.** The admission officer collects the fee and issues a receipt, and the payment
  appears in the fee collection portal. The payment collection hooks into the admission portal; the collection itself
  is built with the fee portal.
- **Fee changes once payments start.** In Phase 1 the admission officer can already change, remove or add any fee
  line for a student (behind the lock switch). Once fees are being collected, those changes move to the fee portal,
  which has to account for amounts already paid. Keep the same lock switch there: no “edit” wording.
- **Tuition collected monthly or term-wise**, decided per student in the fee portal.
- **Changing how a fee is charged for one student**, e.g. paying a one-time fee monthly. Not in Phase 1.
- **Monthly transport opt-out.** A parent can skip transport for particular months and that month's transport fee
  drops. The yearly transport fee (monthly × 10) becomes a set of 10 monthly lines.
- **Invoices and payment schedule** against the fee plan frozen at approval. They use the same figures the
  admission letter prints: whole dirhams, with every discount already applied to tuition.
- **Discounts on invoices and receipts.** The admission letter names every discount applied. Decide whether invoices
  and receipts list them the same way.
- **Withdrawal refunds.** A withdrawal needs a refund decision and a refund letter.
- **Cheques.** Rare (the owner, 13 Dec 2026). A Cheque mode comes with the Accounts portal
  (`docs/remaining-portals.md` §2.7, case 1); until then a cheque is recorded as Other, with a note.

## Promotion (from AY 2028–29; planned 12 Dec 2026, see `docs/remaining-portals.md` §10.4)

No longer deferred: it is yearly re-registration, confirmed by the owner on 14 Dec 2026 (`docs/remaining-portals.md` §10.4)
and drawn (`docs/wireframes/raiz-year-end-wireframe.html`). What stood here:

From next year a returning student is promoted, not re-entered:

- Select a cohort (grade or division) and roll it to the next grade in the program.
- Edit only what changed: Emirates ID expiry, phone numbers, area, transport, medical.
- New fee plan from next year's structure: re-registration rate, no registration fee.
- Recheck sibling eligibility. The elder sibling must still be an active student.
- Exclude held-back or leaving students from the roll rather than deleting them.
- **Alumni.** A student leaving the school becomes Alumni at year end. In Phase 1, Completed leaves the student
  Active (owner decision, 18 Nov 2026, M9).
- No legacy import is needed. Every continuing student re-registers during the 2027–28 intake, so the whole school is
  already in the database.

Phase 1 already prepares for this by keeping **Student** (the person, admission number for life) separate from
**Enrolment** (one academic year: grade, division, fee plan, status).

## Other portals

- **Teachers' portal.** Class teachers sign in (Phase 1 keeps them as a name list without logins; owner, 19 Nov 2026,
  requirements §6 Q4).
- **The admission letter sent to parents** by WhatsApp. Phase 1 sends nothing (19 Nov 2026, Q6). By email: decided
  24 Nov 2026 (the owner), built with the fee collection portal's email to parents (its wireframe, F8 and slice 6).
- **An "on vacation" student status** (the March 2026 prototype had one). Not now (19 Nov 2026, Q8).

## From the data relations audit (December 2026)

Left on purpose by the six stages (`docs/plans/stage-6.md`); each comes back with what it waits for
(`docs/audits/data-relations-2026-12.md` has the full text).

- **A third institution in Accounts** (DR-12). "The other institution" is the one other with books. A third needs a
  choice on the form and the combined reports netted pair by pair.
- **Who writes a fee plan** (DR-47). Admission until approval, then Fee collection: held by the code and its guard test,
  not by the database. Look at it again before Store writes a fee line.
- **Keys for Store** (DR-48). A fee line can be written again on a correction, and money is held by term, not by line.
  Store ties to the enrolment and the fee type, with a code that stays, and needs the client's rule for "the uniform is paid".
- **Work done for the other institution** (DR-74, Q20). The whole pay is in the employer's books. An entry between the
  two books is designed with the owner when somebody first works for both.

## After go-live

- **Staging first** (the owner, 27 Nov 2026; ADR-030). Once admission and fee collection are handed over and the
  client works on them, every change goes to a staging environment on Vercel (with its own database) for the live
  check and all testing; production, on the real domain, gets it only after the build is complete and tested end to
  end there. Built with M16, the go-live; nothing changes before.

- **Five ideas of the owner** (25 Dec 2026, in the Claude session; "I will do it after testing"). None is drawn, planned or agreed with the client:
  1. An app to install (PWA) for parents and teachers, "and may be staff and owners". **Install only is built**
     (26 Dec 2026, ADR in `docs/decisions.md`). Still later: phone notifications, and using the app without internet.
  2. A read-only MCP for the super admin.
  3. An AI agent inside the super admin's and the staff's panels ("not necessary").
  4. An AI agent that guides teachers through the application, or extracts from documents, or both.
  5. WhatsApp reminders for monthly fees due, "if client approves".

- **Errors in the browser, reported to Sentry** (found 26 Dec 2026, Codex on #380). Only the server reports (`instrumentation.ts`); a page that breaks in the browser shows its error page and leaves no trace for us.
  It needs Sentry's browser part, its address given to the browser, and first a decision on what may leave a parent's phone (`lib/sentry.ts` scrubs the server's events only).

Teacher, transportation coordination, bus/van, parent, store, accounts and HR portals are listed in the
client document (`initial client doc.pdf`) and follow after Phase 1.

- Dropping `user_profile.role` for an `is_super_admin` boolean: a later cleanup (ADR-040, `docs/plans/roles.md`).
- A separate database login for the app, without the right to change tables or switch guards off (DR-37 says "consider"; not
  in stage 1, 19 Dec 2026, `docs/plans/stage-1.md` decision 11): it needs a new secret in three places.
- The sibling discount, the VAT rate and the mailbox per institution: held once for both until the two first differ (DR-81,
  decided 18 Dec 2026).

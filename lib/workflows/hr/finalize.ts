// Finalize and Paid (H8, plan M18 decision 6): what the draft showed is written down for good and posted in the books
// (remaining-portals §2.6). Accounts' own functions write there; the screens read the lines, never the records again.
import { eq, inArray, sql } from "drizzle-orm";
import type { Open } from "@/lib/books/rules";
import { today } from "@/lib/db/applications";
import { moneyAccounts } from "@/lib/db/books/owed";
import type { Tx } from "@/lib/db/client";
import { draftOf, lastSalaryOf, salaryMonths, seenIn, type DraftRow } from "@/lib/db/hr/salaries";
import {
  institution,
  salaryAdvance,
  salaryAdvancePart,
  salaryLine,
  salaryPaid,
  salaryPart,
  salaryRun,
  staffEmployment,
} from "@/lib/db/schema";
import { SLIP_TEMPLATE, type SlipSnapshot } from "@/lib/documents/slip";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import type { FinalizeInput, PaidInput, PayAdvanceInput } from "@/lib/validators/hr";
import { partyOfStaff } from "@/lib/workflows/books/party";
import { payOutAdvance, paySalaries, postOverpaid, postSalaryMonth } from "@/lib/workflows/books/people";
import { openBooks } from "@/lib/workflows/books/post";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { lockStaff, NOT_THERE } from "./staff";

const REFUSALS = {
  salary_run_month: "That month is finalized already. Reload the page.",
  salary_line_staff_month: "Somebody here has a salary in this month already. Reload the page.",
  salary_paid_pkey: "This is marked Paid already. Reload the page.",
  books_item_passed: "An advance was paid back at this moment. Look at the figures again.",
};

/**
 * What is left of the employee's debts on the opening list: an advance paid out before Accounts started is in the books
 * only there, so taking it back brings those down.
 */
const openingDebts = async (tx: Tx, institutionId: string, employmentId: string): Promise<Open[]> =>
  (
    await tx.execute<{ item: string; fils: string }>(sql`
      select i.id as item, sum(l.amount_fils) as fils
      from book_item i join book_account a on a.id = i.account_id and a.key = 'people_owe'
        join book_party p on p.id = i.party_id join staff_employment s on s.staff_id = p.staff_id
        join book_line l on l.item_id = i.id
      where i.institution_id = ${institutionId} and s.id = ${employmentId}
        and exists (select 1 from book_line o join book_entry e on e.id = o.entry_id
          where o.item_id = i.id and e.kind = 'opening')
      group by i.id having sum(l.amount_fils) > 0 order by i.opened_on, i.created_at, i.id`)
  ).map((r) => ({ item: r.item, fils: Number(r.fils) }));

/** The lines of one run, written down and posted: a month's, or one person's last salary. Its people are locked by now. */
async function fix(
  tx: Tx,
  {
    actorId,
    institutionId,
    kind,
    month,
    what,
    rows,
  }: {
    actorId: string;
    institutionId: string;
    kind: typeof salaryRun.$inferInsert.kind;
    month: string;
    what: string;
    rows: DraftRow[];
  },
): Promise<BooksResult> {
  const waiting = rows.flatMap((r) => r.waiting);
  if (waiting.length)
    return fail(
      "advance_waiting",
      `Not paid out yet: ${waiting.map((a) => `${a.name}, ${formatFils(a.fils)}`).join("; ")}. The accountant pays it out, or you remove it in Advances.`,
    );

  const taken = rows.flatMap((r) => r.line.advances.map((a) => ({ ...a, employmentId: r.id })));
  const items = new Map(
    taken.length
      ? (
          await tx
            .select({ id: salaryAdvance.id, itemId: salaryAdvance.itemId })
            .from(salaryAdvance)
            .where(
              inArray(
                salaryAdvance.id,
                taken.map((a) => a.id),
              ),
            )
        ).map((a) => [a.id, a.itemId])
      : [],
  );
  const recovered: Open[] = [];
  const debts = new Map<string, Open[]>();
  let unknown = 0; // taken back of a debt the books never heard of: to them the month simply cost less
  for (const a of taken) {
    const item = items.get(a.id);
    if (item) {
      recovered.push({ item, fils: a.fils });
      continue;
    }
    if (!debts.has(a.employmentId)) debts.set(a.employmentId, await openingDebts(tx, institutionId, a.employmentId));
    let rest = a.fils;
    for (const debt of debts.get(a.employmentId)!) {
      const fils = Math.min(debt.fils, rest);
      if (!fils) continue;
      recovered.push({ item: debt.item, fils });
      debt.fils -= fils;
      rest -= fils;
    }
    unknown += rest;
  }
  const gross = rows.reduce((s, r) => s + r.line.pay, 0) - unknown;
  const itemId =
    gross > 0 ? await postSalaryMonth(tx, { institutionId, createdBy: actorId, month, what, gross, recovered }, today()) : null; // prettier-ignore

  const [school] = await tx
    .select({ name: institution.name, logo: institution.logoPath, letterhead: institution.letterheadPath })
    .from(institution)
    .where(eq(institution.id, institutionId));
  const first = `${month}-01`;
  const [{ id: runId }] = await tx
    .insert(salaryRun)
    .values({ institutionId, kind, month: first, finalizedOn: today(), finalizedBy: actorId, itemId })
    .returning({ id: salaryRun.id });
  const lines = await tx
    .insert(salaryLine)
    .values(
      rows.map(({ line: l, ...r }) => ({
        ...{ basic: l.basic, allowances: l.allowances, leave: l.leave, bonus: l.bonus, deduction: l.deduction },
        ...{ arrears: l.arrears, advance: l.advance, pay: l.pay, net: l.net, carried: l.carried },
        runId,
        month: first,
        employmentId: r.id,
        institutionId,
        byHand: r.byHand,
        snapshot: {
          template: SLIP_TEMPLATE,
          institution: school,
          month,
          name: r.name,
          jobTitle: r.jobTitle,
          department: r.department,
          joined: r.joinedOn,
          days: l.days,
          bank: r.bank,
          iban: r.iban,
          ministryNo: r.ministryNo,
          items: l.items,
        } satisfies SlipSnapshot,
      })),
    )
    .returning({ id: salaryLine.id, employmentId: salaryLine.employmentId });
  const lineOf = new Map(lines.map((l) => [l.employmentId, l.id]));
  await tx.insert(salaryPart).values(
    rows.flatMap((r) =>
      r.line.parts.map((p) => ({
        lineId: lineOf.get(r.id)!,
        employmentId: r.id,
        month: `${p.month}-01`,
        leaveId: p.leaveId,
        fils: p.fils,
      })),
    ),
  );
  if (taken.length)
    await tx.insert(salaryAdvancePart).values(
      taken.map((a) => ({
        lineId: lineOf.get(a.employmentId)!,
        employmentId: a.employmentId,
        advanceId: a.id,
        fils: a.fils,
      })),
    );
  return done;
}

const STALE = fail("stale", "The figures have changed since you opened this. Reload the page and look at them again.");
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** The month fixed for good, for everybody in it, as the screen showed it. */
export function finalizeMonth(actorId: string, { institutionId, month, seen }: FinalizeInput): Promise<BooksResult> {
  return run(
    actorId,
    "salary",
    async (tx) => {
      // everybody here, in one order: whoever saves something about one of them waits, and so does a second press
      await tx
        .select({ id: staffEmployment.id })
        .from(staffEmployment)
        .where(eq(staffEmployment.institutionId, institutionId))
        .orderBy(staffEmployment.id)
        .for("update");
      const { drafts } = await salaryMonths(institutionId, today(), tx);
      if (!drafts.includes(month))
        return fail("finalized", `${formatMonth(month)} is finalized already. Reload the page.`);
      if (month > today().slice(0, 7)) return fail("future", `${formatMonth(month)} has not started yet.`);
      // before the first Finalize the month before is open too, and closes unpaid with this one
      const [older] = drafts.filter((d) => d < month);
      if (older && (await draftOf(institutionId, older, { q: tx })).some((r) => r.added.length))
        return fail("order", `A bonus, deduction or arrear is added to ${formatMonth(older)}. Finalize that month first, or remove it there.`); // prettier-ignore
      const rows = await draftOf(institutionId, month, { q: tx });
      if (!rows.length) return fail("nobody", `Nobody has a salary in ${formatMonth(month)}.`);
      if (seenIn(rows) !== seen) return STALE;
      const what = `${formatMonth(month)}, ${people(rows.length)}`;
      return fix(tx, { actorId, institutionId, kind: "month", month, what, rows });
    },
    REFUSALS,
  );
}

/** The bank has sent the money: what was owed goes down with the accounts it left from (§2.6). It cost nothing today. */
export function markPaid(actorId: string, runId: string, input: PaidInput): Promise<BooksResult> {
  return run(
    actorId,
    "salary",
    async (tx) => {
      const [r] = await tx.select().from(salaryRun).where(eq(salaryRun.id, runId));
      if (!r) return NOT_THERE;
      if (input.paidOn < r.finalizedOn)
        return fail("before", `It was finalized on ${formatDate(r.finalizedOn)}: it was paid on that day or later.`);
      if (input.paidOn > today()) return fail("future", "That day is still to come.");
      const sums = await tx
        .select({ byHand: salaryLine.byHand, fils: sql<string>`sum(${salaryLine.net})` })
        .from(salaryLine)
        .where(eq(salaryLine.runId, runId))
        .groupBy(salaryLine.byHand);
      const from: { account: string; fils: number }[] = [];
      if (r.itemId) {
        const offered = await moneyAccounts(tx, r.institutionId, today());
        for (const { byHand, fils } of sums) {
          if (!Number(fils)) continue;
          const account = offered.find((a) => a.id === (byHand ? input.handFrom : input.bankFrom));
          if (!account || (!byHand && account.type !== "bank"))
            return fail("account", `Choose the account the money ${byHand ? "paid by hand" : "of the bank file"} left from.`); // prettier-ignore
          const same = from.find((f) => f.account === account.id);
          if (same) same.fils += Number(fils);
          else from.push({ account: account.id, fils: Number(fils) });
        }
      }
      await tx.insert(salaryPaid).values({
        runId,
        institutionId: r.institutionId,
        paidOn: input.paidOn,
        paidBy: actorId,
        bankFrom: r.itemId ? (input.bankFrom ?? null) : null,
        handFrom: r.itemId ? (input.handFrom ?? null) : null,
      });
      if (r.itemId)
        await paySalaries(tx, {
          institutionId: r.institutionId,
          createdBy: actorId,
          item: r.itemId,
          what: formatMonth(r.month),
          date: input.paidOn,
          from,
        });
      return done;
    },
    REFUSALS,
  );
}

/** The accountant pays out an advance HR added (A6): from now the person owes it, and the salary takes it back. */
export function payAdvance(actorId: string, id: string, { from, date }: PayAdvanceInput): Promise<BooksResult> {
  return run(actorId, "advance", async (tx) => {
    const [of] = await tx
      .select({ employmentId: salaryAdvance.employmentId })
      .from(salaryAdvance)
      .where(eq(salaryAdvance.id, id));
    const m = of && (await lockStaff(tx, of.employmentId));
    // looked up again now that nobody else can pay it out or remove it
    const [a] = m ? await tx.select().from(salaryAdvance).where(eq(salaryAdvance.id, id)) : [];
    if (!m || !a) return fail("not_found", "HR has removed this advance.");
    if (a.paidOn) return fail("paid", `It was paid out on ${formatDate(a.paidOn)} already.`);
    if (date > today()) return fail("future", "That day is still to come.");
    const b = await openBooks(tx, m.institutionId);
    let itemId: string | null = null; // before Accounts started it is on the opening list, not posted
    if (b && date >= b.goLive) {
      const account = (await moneyAccounts(tx, m.institutionId, today())).find((o) => o.id === from);
      if (!account) return fail("account", "Choose the account it is paid from.");
      itemId = await payOutAdvance(tx, {
        institutionId: m.institutionId,
        createdBy: actorId,
        partyId: await partyOfStaff(tx, m.institutionId, m.staffId),
        fils: a.fils,
        from: account.id,
        date,
      });
    }
    await tx.update(salaryAdvance).set({ paidOn: date, paidAt: new Date(), itemId }).where(eq(salaryAdvance.id, id));
    return done;
  });
}

/** The last salary of whoever left (H5): it does not wait for the month, and is one person's run of its own. */
export function finalizeLast(actorId: string, employmentId: string, { seen }: { seen: string }): Promise<BooksResult> {
  return run(
    actorId,
    "salary",
    async (tx) => {
      const m = await lockStaff(tx, employmentId);
      const last = m && (await lastSalaryOf(m, today(), tx));
      if (!m || !last) return NOT_THERE;
      if (last.run) return fail("finalized", "This last salary is finalized already. Reload the page.");
      if (m.lastDay! > today()) return fail("future", `Their last working day is ${formatDate(m.lastDay!)}: it can be finalized from then on.`); // prettier-ignore
      if (last.before) return fail("order", `Finalize ${formatMonth(last.before)} first, with everybody else.`);
      const rows = await draftOf(m.institutionId, last.month, { only: employmentId, q: tx });
      if (seenIn(rows) !== seen) return STALE;
      const what = `${m.fullName}, last salary`;
      const by = { institutionId: m.institutionId, createdBy: actorId };
      const r = await fix(tx, { actorId, institutionId: m.institutionId, kind: "last", month: last.month, what, rows });
      const over = -rows[0].line.carried;
      if (r.ok && over > 0)
        await postOverpaid(tx, { ...by, partyId: await partyOfStaff(tx, m.institutionId, m.staffId), fils: over, date: today() }); // prettier-ignore
      return r;
    },
    REFUSALS,
  );
}

// What HR adds to a month that is not finalized (H7) and the advances it takes back (H9). Amounts are integer fils. The
// person is locked first, as Finalize locks them, so nothing slips into a month while it is being fixed.
import { eq } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { lastSalaryOf, salaryMonths } from "@/lib/db/hr/salaries";
import { salaryAdjustment, salaryAdvance } from "@/lib/db/schema";
import { formatMonth } from "@/lib/format";
import type { AdjustmentsInput, AdvanceInput } from "@/lib/validators/hr";
import { done, fail, Refused, run, type BooksResult } from "@/lib/workflows/books/run";
import { lockStaff, NOT_THERE, paidSince } from "./staff";

const REFUSALS = {
  salary_month_finalized:
    "That month is finalized. Reload the page: a correction goes into the next one, as an arrear.",
  salary_advance_fixed: "This advance is paid out already. Reload the page.",
};

/** The person, locked, with their next salary still to come: `month` is not finalized for them, and they are there in it. */
async function openTo(tx: Tx, employmentId: string, institutionId: string, month: string) {
  const m = await lockStaff(tx, employmentId);
  if (!m || m.institutionId !== institutionId) throw new Refused("not_found", "This person is not available to you.");
  if (await paidSince(tx, employmentId, month))
    throw new Refused("finalized", `${m.fullName}'s salary of ${formatMonth(month)} is finalized.`);
  if (m.joinedOn.slice(0, 7) > month)
    throw new Refused("not_employed", `${m.fullName} joins in ${formatMonth(m.joinedOn)}.`);
  const last = await lastSalaryOf(m, today(), tx);
  if (m.lastDay && (!last || last.month < month)) throw new Refused("left", `${m.fullName} left before that month.`);
  return { ...m, lastMonth: last?.month };
}

/** A bonus for everyone ticked, a deduction or an arrear for one person, in the month that is open (§3.6). */
export function addAdjustments(actorId: string, input: AdjustmentsInput): Promise<BooksResult> {
  const { institutionId, month, kind, what, rows } = input;
  return run(
    actorId,
    "salary",
    async (tx) => {
      const { drafts } = await salaryMonths(institutionId, today(), tx);
      for (const { employmentId, fils } of [...rows].sort((a, b) => a.employmentId.localeCompare(b.employmentId))) {
        const m = await openTo(tx, employmentId, institutionId, month);
        // the month itself is open, or it is the month of their last salary, which does not wait for the others
        if (!drafts.includes(month) && m.lastMonth !== month)
          return fail("finalized", `${formatMonth(month)} is not open. Reload the page.`);
        await tx.insert(salaryAdjustment).values({ employmentId, kind, month: `${month}-01`, fils, what, enteredBy: actorId }); // prettier-ignore
      }
      return done;
    },
    REFUSALS,
  );
}

/** One added by mistake, taken off again while the month is open. */
export function removeAdjustment(actorId: string, id: string): Promise<BooksResult> {
  return run(
    actorId,
    "salary",
    async (tx) => {
      const [a] = await tx.select().from(salaryAdjustment).where(eq(salaryAdjustment.id, id));
      if (!a || !(await lockStaff(tx, a.employmentId))) return NOT_THERE;
      const gone = await tx.delete(salaryAdjustment).where(eq(salaryAdjustment.id, id)).returning({ id: salaryAdjustment.id }); // prettier-ignore
      return gone.length ? done : NOT_THERE;
    },
    REFUSALS,
  );
}

/** An advance, or a loan over more months (H9). Nobody owes it before the accountant has paid it out. */
export function addAdvance(actorId: string, input: AdvanceInput): Promise<BooksResult> {
  const { employmentId, institutionId, fils, months, first } = input;
  return run(actorId, "advance", async (tx) => {
    const m = await openTo(tx, employmentId, institutionId, first);
    if (m.lastDay && m.lastDay < today()) return fail("left", `${m.fullName} has left.`);
    const { drafts } = await salaryMonths(institutionId, today(), tx);
    if (first < drafts.at(-1)!) return fail("finalized", `${formatMonth(first)} is finalized. Choose a later first month.`); // prettier-ignore
    await tx.insert(salaryAdvance).values({
      employmentId,
      institutionId,
      fils,
      months,
      firstMonth: `${first}-01`,
      addedOn: today(),
      addedBy: actorId,
    });
    return done;
  });
}

/** Removed while it still waits to be paid out; after that the person owes it. */
export function removeAdvance(actorId: string, id: string): Promise<BooksResult> {
  return run(
    actorId,
    "advance",
    async (tx) => {
      const [a] = await tx.select().from(salaryAdvance).where(eq(salaryAdvance.id, id));
      if (!a || !(await lockStaff(tx, a.employmentId))) return NOT_THERE;
      const gone = await tx.delete(salaryAdvance).where(eq(salaryAdvance.id, id)).returning({ id: salaryAdvance.id });
      return gone.length ? done : NOT_THERE;
    },
    REFUSALS,
  );
}

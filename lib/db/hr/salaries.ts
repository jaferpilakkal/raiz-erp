// The month's salaries (H7), its advances (H9), and what Finalize and the last salary are worked out from. The draft is
// never stored: it is worked out on each read, by the function Finalize uses (plan M18, decision 3).
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, min, or, sql, sum } from "drizzle-orm";
import { monthEnd, nextMonth } from "@/lib/books/dates";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  bookLine,
  hrListItem,
  salaryAdjustment,
  salaryAdvance,
  salaryAdvancePart,
  salaryLine,
  salaryPaid,
  salaryPart,
  salaryRun,
  staffLeave,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  userProfile,
} from "@/lib/db/schema";
import { monthBefore } from "@/lib/hr/days";
import { salaryLine as workOut, type Person } from "@/lib/payroll";
import { holidaysOf } from "./leave";

const ym = (c: typeof salaryRun.month | typeof staffSalary.fromMonth | typeof salaryPart.month | typeof salaryAdvance.firstMonth | typeof salaryLine.month) => sql<string>`to_char(${c}, 'YYYY-MM')`; // prettier-ignore
/** Integer fils added up in the database. */
const fils = (c: typeof bookLine.amountFils | typeof salaryAdvancePart.fils) => sum(c).mapWith(Number);

/** The months finalized for an institution, the newest first, and the ones still a draft: after the last one only its next. */
export async function salaryMonths(institutionId: string, today: string, q: Db | Tx = db()) {
  const runs = await q
    .select({
      id: salaryRun.id,
      month: ym(salaryRun.month),
      finalizedOn: salaryRun.finalizedOn,
      finalizedBy: userProfile.fullName,
      paidOn: salaryPaid.paidOn,
    })
    .from(salaryRun)
    .leftJoin(salaryPaid, eq(salaryPaid.runId, salaryRun.id))
    .leftJoin(userProfile, eq(userProfile.userId, salaryRun.finalizedBy))
    .where(and(eq(salaryRun.institutionId, institutionId), eq(salaryRun.kind, "month")))
    .orderBy(desc(salaryRun.month));
  const now = today.slice(0, 7);
  return { runs, drafts: runs.length ? [nextMonth(runs[0].month)] : [now, monthBefore(now)] };
}
export type SalaryMonths = Awaited<ReturnType<typeof salaryMonths>>;

/** What people still owe of their advances: the book's own figure once Accounts paid it out, else what is not taken yet. */
export async function advancesOf(staffIds: string[], q: Db | Tx = db()) {
  if (!staffIds.length) return [];
  const rows = await q
    .select({
      id: salaryAdvance.id,
      staffId: salaryAdvance.staffId,
      name: staffMember.fullName,
      fils: salaryAdvance.fils,
      months: salaryAdvance.months,
      first: ym(salaryAdvance.firstMonth),
      addedOn: salaryAdvance.addedOn,
      paidOn: salaryAdvance.paidOn,
      itemId: salaryAdvance.itemId,
    })
    .from(salaryAdvance)
    .innerJoin(staffMember, eq(staffMember.id, salaryAdvance.staffId))
    .where(inArray(salaryAdvance.staffId, staffIds))
    .orderBy(desc(salaryAdvance.addedOn), asc(salaryAdvance.id));
  const ids = rows.map((r) => r.id);
  const items = rows.flatMap((r) => r.itemId ?? []);
  const [parts, open] = await Promise.all([
    ids.length
      ? q
          .select({ id: salaryAdvancePart.advanceId, fils: fils(salaryAdvancePart.fils) })
          .from(salaryAdvancePart)
          .where(inArray(salaryAdvancePart.advanceId, ids))
          .groupBy(salaryAdvancePart.advanceId)
      : [],
    items.length
      ? q
          .select({ id: bookLine.itemId, fils: fils(bookLine.amountFils) })
          .from(bookLine)
          .where(inArray(bookLine.itemId, items))
          .groupBy(bookLine.itemId)
      : [],
  ]);
  return rows.map((r) => {
    const taken = parts.find((p) => p.id === r.id)?.fils ?? 0;
    return { ...r, taken, owed: r.itemId ? (open.find((o) => o.id === r.itemId)?.fils ?? 0) : r.fils - taken };
  });
}
export type AdvanceRow = Awaited<ReturnType<typeof advancesOf>>[number];

/** Everyone in a month's draft: employed to its end and beyond. Whoever leaves during it has a last salary of their own (`only`). */
export async function draftOf(
  institutionId: string,
  month: string,
  { only, q = db() }: { only?: string; q?: Db | Tx } = {},
) {
  // prettier-ignore
  const end = monthEnd(month);
  const members = await q
    .select({
      id: staffMember.id,
      name: staffMember.fullName,
      jobTitle: hrListItem.name,
      joinedOn: sql<string>`${staffMember.joinedOn}`,
      lastDay: staffMember.lastDay,
      email: staffMember.email,
      ministryNo: staffMember.ministryNo,
      iban: sql<string>`${staffMember.iban}`,
      bank: sql<string>`${staffMember.bank}`,
    })
    .from(staffMember)
    .innerJoin(hrListItem, eq(hrListItem.id, staffMember.jobTitleId))
    .where(
      and(
        eq(staffMember.institutionId, institutionId),
        isNotNull(staffMember.joinedOn),
        lte(staffMember.joinedOn, end),
        only ? eq(staffMember.id, only) : or(isNull(staffMember.lastDay), gt(staffMember.lastDay, end)),
      ),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffMember.id));
  const ids = members.map((m) => m.id);
  if (!ids.length) return [];
  const [pay, leaves, adjustments, advances, settled, last, [{ first }], holidays] = await Promise.all([
    q
      .select({
        staffId: staffSalary.staffId,
        from: ym(staffSalary.fromMonth),
        basic: staffSalary.basic,
        name: hrListItem.name,
        amount: staffSalaryAllowance.amount,
      })
      .from(staffSalary)
      .leftJoin(staffSalaryAllowance, eq(staffSalaryAllowance.salaryId, staffSalary.id))
      .leftJoin(hrListItem, eq(hrListItem.id, staffSalaryAllowance.allowanceId))
      .where(inArray(staffSalary.staffId, ids))
      .orderBy(asc(staffSalary.fromMonth), asc(hrListItem.sort), asc(hrListItem.name)),
    q
      .select({
        id: staffLeave.id,
        staffId: staffLeave.staffId,
        from: staffLeave.fromDate,
        to: staffLeave.toDate,
        half: staffLeave.halfDay,
        decision: staffLeave.decision,
        unpaidFrom: staffLeave.unpaidFrom,
        removed: sql<boolean>`(${staffLeave.removedAt} is not null)`,
      })
      .from(staffLeave)
      .where(and(inArray(staffLeave.staffId, ids), lte(staffLeave.fromDate, end)))
      .orderBy(asc(staffLeave.fromDate), asc(staffLeave.id)),
    q
      .select()
      .from(salaryAdjustment)
      .where(and(inArray(salaryAdjustment.staffId, ids), eq(salaryAdjustment.month, `${month}-01`)))
      .orderBy(asc(salaryAdjustment.enteredAt), asc(salaryAdjustment.id)),
    advancesOf(ids, q),
    q
      .select({
        staffId: salaryLine.staffId,
        month: ym(salaryPart.month),
        leaveId: salaryPart.leaveId,
        fils: salaryPart.fils,
      })
      .from(salaryPart)
      .innerJoin(salaryLine, eq(salaryLine.id, salaryPart.lineId))
      .where(inArray(salaryLine.staffId, ids)),
    q
      .selectDistinctOn([salaryLine.staffId], { staffId: salaryLine.staffId, carried: salaryLine.carried })
      .from(salaryLine)
      .where(inArray(salaryLine.staffId, ids))
      .orderBy(asc(salaryLine.staffId), desc(salaryLine.month)),
    q
      .select({ first: sql<string | null>`to_char(${min(salaryRun.month)}, 'YYYY-MM')` })
      .from(salaryRun)
      .where(and(eq(salaryRun.institutionId, institutionId), eq(salaryRun.kind, "month"))),
    holidaysOf(institutionId, undefined, q),
  ]);
  return members.map((m) => {
    const mine = <T extends { staffId: string }>(rows: T[]) => rows.filter((r) => r.staffId === m.id);
    const salary: Person["salary"][number][] = [];
    for (const { from, basic, name, amount } of mine(pay)) {
      const s = salary.at(-1)?.from === from ? salary.at(-1)! : { from, basic, allowances: [] };
      if (s !== salary.at(-1)) salary.push(s);
      if (name) (s.allowances as { name: string; amount: number }[]).push({ name, amount: amount! });
    }
    const waiting = mine(advances).filter((a) => !a.paidOn && a.first <= month);
    const line = workOut(
      {
        joined: m.joinedOn,
        lastDay: m.lastDay,
        salary,
        leaves: mine(leaves),
        adjustments: mine(adjustments),
        // one still to pay out counts as if it were: the month is not finalized before the accountant has paid it
        advances: mine(advances)
          .filter((a) => a.owed > 0)
          .map((a) => ({ ...a, on: a.paidOn ?? a.addedOn }))
          .reverse(),
        settled: mine(settled),
        carried: last.find((l) => l.staffId === m.id)?.carried ?? 0,
      },
      { month, first: first ?? month, holidays, last: only !== undefined },
    );
    return {
      ...m,
      line,
      /** What HR added to this month, and can take off again while it is open. */
      added: mine(adjustments).map((a) => a.id),
      /** Advances of this month nobody has paid out: the only thing that stops Finalize. */
      waiting,
      /** Leave of this month nobody has verified: it counts as unpaid, off basic. */
      unverified: mine(leaves).filter((l) => !l.removed && l.decision === null && line.parts.some((p) => p.leaveId === l.id)), // prettier-ignore
    };
  });
}
export type DraftRow = Awaited<ReturnType<typeof draftOf>>[number];

/** Every advance of an institution's people (H9): the ones not back yet, or the ones that are. */
export async function advanceList(institutionId: string, state: "open" | "recovered", q: Db | Tx = db()) {
  const given = await q
    .selectDistinct({ id: salaryAdvance.staffId })
    .from(salaryAdvance)
    .innerJoin(staffMember, eq(staffMember.id, salaryAdvance.staffId))
    .where(eq(staffMember.institutionId, institutionId));
  const rows = await advancesOf(given.map((s) => s.id), q); // prettier-ignore
  return rows.filter((a) => (a.paidOn !== null && a.owed <= 0) === (state === "recovered"));
}
/** The one advance's employer, for whoever may act on it; null when there is none. */
export const advanceInstitution = async (id: string): Promise<string | null> =>
  (
    await db()
      .select({ id: staffMember.institutionId })
      .from(salaryAdvance)
      .innerJoin(staffMember, eq(staffMember.id, salaryAdvance.staffId))
      .where(eq(salaryAdvance.id, id))
  )[0]?.id ?? null;
export const adjustmentInstitution = async (id: string): Promise<string | null> =>
  (
    await db()
      .select({ id: staffMember.institutionId })
      .from(salaryAdjustment)
      .innerJoin(staffMember, eq(staffMember.id, salaryAdjustment.staffId))
      .where(eq(salaryAdjustment.id, id))
  )[0]?.id ?? null;

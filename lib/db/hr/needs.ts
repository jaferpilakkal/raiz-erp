// What an institution's records say waits for HR (H1). The lines themselves are `lib/hr/needs`.
import { and, asc, eq, isNotNull, isNull, lte, max, notExists, sql } from "drizzle-orm";
import { monthEnd } from "@/lib/books/dates";
import { db } from "@/lib/db/client";
import {
  appraisal,
  salaryLine,
  salaryPaid,
  salaryRun,
  staffFile,
  staffLeave,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import { daysAfter, lastWorkingDay } from "@/lib/hr/days";
import { hrNeeds, type Ending, type HrOpen, type Need } from "@/lib/hr/needs";
import { holidaysOf } from "./leave";
import { lastSalaryOf, salaryMonths } from "./salaries";
import { employedOn } from "./staff";

/** Documents and contracts of people employed today that end within 60 days, or have ended. */
export async function endingPapers(institutionId: string, today: string): Promise<Ending[]> {
  const soon = daysAfter(today, 60);
  const here = and(eq(staffMember.institutionId, institutionId), isNotNull(staffMember.joinedOn), employedOn(today));
  const [files, contracts] = await Promise.all([
    db()
      .select({
        staffId: staffFile.staffId,
        name: staffMember.fullName,
        paper: staffFile.kind,
        on: staffFile.expiresOn,
      })
      .from(staffFile)
      .innerJoin(staffMember, eq(staffMember.id, staffFile.staffId))
      .where(and(here, lte(staffFile.expiresOn, soon))),
    db()
      .select({ staffId: staffMember.id, name: staffMember.fullName, on: staffMember.contractEnds })
      .from(staffMember)
      .where(and(here, lte(staffMember.contractEnds, soon))),
  ]);
  return [
    ...files.map((f) => ({ ...f, on: f.on! })),
    ...contracts.map((c) => ({ ...c, on: c.on!, paper: "contract" as const })),
  ];
}

/** The month HR has to finalize next, from the 25th of it on (§3.6); null when that is not now. */
async function payrollDue(institutionId: string, runs: { month: string }[], drafts: string[], today: string) {
  const month = runs.length ? drafts[0] : today.slice(0, 7);
  if (today < `${month}-25`) return null;
  const [somebody] = await db()
    .select({ id: staffMember.id })
    .from(staffMember)
    .where(
      and(
        eq(staffMember.institutionId, institutionId),
        lte(staffMember.joinedOn, monthEnd(month)),
        sql`(${staffMember.lastDay} is null or ${staffMember.lastDay} > ${monthEnd(month)})`,
      ),
    )
    .limit(1);
  if (!somebody) return null;
  const holidays = await holidaysOf(institutionId, { from: `${month}-01`, to: monthEnd(month) });
  return { month, lastWorkingDay: lastWorkingDay(month, holidays) };
}

/** Whoever left and is still to get their last salary, or to have it marked Paid. */
async function leavers(institutionId: string, today: string): Promise<HrOpen["leavers"]> {
  const q = db();
  const paid = q
    .select({ id: salaryLine.id })
    .from(salaryLine)
    .innerJoin(salaryRun, eq(salaryRun.id, salaryLine.runId))
    .innerJoin(salaryPaid, eq(salaryPaid.runId, salaryRun.id))
    .where(
      and(
        eq(salaryLine.staffId, staffMember.id),
        eq(salaryRun.kind, "last"),
        sql`${salaryLine.month} >= date_trunc('month', ${staffMember.lastDay})`,
      ),
    );
  const left = await q
    .select({
      id: staffMember.id,
      name: staffMember.fullName,
      institutionId: staffMember.institutionId,
      lastDay: staffMember.lastDay,
    }) // prettier-ignore
    .from(staffMember)
    .where(
      and(
        eq(staffMember.institutionId, institutionId),
        isNotNull(staffMember.joinedOn),
        lte(staffMember.lastDay, today),
        notExists(paid),
      ),
    )
    .orderBy(asc(staffMember.lastDay), asc(staffMember.id));
  const found = await Promise.all(left.map(async (m) => ({ ...m, last: await lastSalaryOf(m, today) })));
  return found.flatMap(({ id, name, lastDay, last }) =>
    last ? [{ id, name, lastDay: lastDay!, finalizedAt: last.run?.finalizedAt ?? null }] : [],
  );
}

export async function needsOf(institutionId: string, today: string): Promise<Need[]> {
  const q = db();
  const here = eq(staffMember.institutionId, institutionId);
  const { runs, drafts } = await salaryMonths(institutionId, today);
  const due = sql<string>`to_char(coalesce(max(${appraisal.finishedOn}), ${staffMember.joinedOn}) + interval '1 year', 'YYYY-MM-DD')`;
  const [ending, payroll, gone, leaves, toFinish, noAppraisal] = await Promise.all([
    endingPapers(institutionId, today),
    payrollDue(institutionId, runs, drafts, today),
    leavers(institutionId, today),
    q
      .select({
        id: staffLeave.id,
        name: staffMember.fullName,
        from: staffLeave.fromDate,
        to: staffLeave.toDate,
        half: staffLeave.halfDay,
        long: staffLeave.longLeave,
        at: staffLeave.enteredAt,
      })
      .from(staffLeave)
      .innerJoin(staffMember, eq(staffMember.id, staffLeave.staffId))
      .where(and(here, isNull(staffLeave.decision), isNull(staffLeave.removedAt))),
    q
      .select({ id: appraisal.id, name: staffMember.fullName, filledBy: userProfile.fullName, at: appraisal.movedAt })
      .from(appraisal)
      .innerJoin(staffMember, eq(staffMember.id, appraisal.staffId))
      .leftJoin(userProfile, eq(userProfile.userId, appraisal.filledBy))
      .where(and(here, eq(appraisal.state, "to_finish")))
      .orderBy(asc(appraisal.movedAt)),
    q
      .select({ name: staffMember.fullName, last: max(appraisal.finishedOn), due })
      .from(staffMember)
      .leftJoin(appraisal, eq(appraisal.staffId, staffMember.id))
      .where(and(here, isNotNull(staffMember.joinedOn), isNull(staffMember.lastDay)))
      .groupBy(staffMember.id)
      .having(sql`bool_and(${appraisal.id} is null or ${appraisal.state} = 'finished') and ${due} <= ${today}`)
      .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffMember.id)),
  ]);
  const unpaid = runs.filter((r) => !r.paidOn).map((r) => ({ month: r.month, at: r.finalizedAt }));
  return hrNeeds({ institutionId, ending, payroll, unpaid, leavers: gone, leaves, toFinish, noAppraisal }, today);
}

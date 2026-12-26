// What an institution's records say waits for HR (H1). The lines themselves are `lib/hr/needs`.
import { and, asc, eq, isNotNull, isNull, lte, max, not, notExists, or, sql } from "drizzle-orm";
import { monthEnd } from "@/lib/books/dates";
import { db } from "@/lib/db/client";
import {
  appraisal,
  salaryLine,
  salaryPaid,
  salaryRun,
  staffFile,
  staffLeave,
  staffEmployment,
  staffMember,
  staffSalary,
  userProfile,
} from "@/lib/db/schema";
import { daysAfter, lastWorkingDay } from "@/lib/hr/days";
import { hrNeeds, type Ending, type HrOpen, type Need } from "@/lib/hr/needs";
import { holidaysOf } from "./leave";
import { lastSalaryOf, salaryMonths } from "./salaries";
import { beforeRaiz, employedOn, itsFiles, itsPerson } from "./staff";

/** Documents and contracts of people employed today that end within 60 days, or have ended. */
export async function endingPapers(institutionId: string, today: string): Promise<Ending[]> {
  const soon = daysAfter(today, 60);
  const here = and(
    eq(staffEmployment.institutionId, institutionId),
    isNotNull(staffEmployment.joinedOn),
    employedOn(today),
  );
  const [files, contracts] = await Promise.all([
    db()
      .select({
        employmentId: staffEmployment.id,
        name: staffMember.fullName,
        paper: staffFile.kind,
        on: staffFile.expiresOn,
      })
      .from(staffEmployment)
      .innerJoin(staffMember, itsPerson)
      .innerJoin(staffFile, itsFiles)
      .where(and(here, lte(staffFile.expiresOn, soon))),
    db()
      .select({ employmentId: staffEmployment.id, name: staffMember.fullName, on: staffEmployment.contractEnds })
      .from(staffEmployment)
      .innerJoin(staffMember, itsPerson)
      .where(and(here, lte(staffEmployment.contractEnds, soon))),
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
    .select({ id: staffEmployment.id })
    .from(staffEmployment)
    .where(
      and(
        eq(staffEmployment.institutionId, institutionId),
        lte(staffEmployment.joinedOn, monthEnd(month)),
        sql`(${staffEmployment.lastDay} is null or ${staffEmployment.lastDay} > ${monthEnd(month)})`,
        not(beforeRaiz),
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
        eq(salaryLine.employmentId, staffEmployment.id),
        eq(salaryRun.kind, "last"),
        sql`${salaryLine.month} >= date_trunc('month', ${staffEmployment.lastDay})`,
      ),
    );
  const left = await q
    .select({
      id: staffEmployment.id,
      name: staffMember.fullName,
      institutionId: staffEmployment.institutionId,
      lastDay: staffEmployment.lastDay,
      jobTitleId: staffEmployment.jobTitleId,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(
      and(
        eq(staffEmployment.institutionId, institutionId),
        isNotNull(staffEmployment.joinedOn),
        lte(staffEmployment.lastDay, today),
        notExists(paid),
      ),
    )
    .orderBy(asc(staffEmployment.lastDay), asc(staffEmployment.id));
  const found = await Promise.all(left.map(async (m) => ({ ...m, last: await lastSalaryOf(m, today) })));
  return found.flatMap(({ id, name, lastDay, last }) =>
    last ? [{ id, name, lastDay: lastDay!, finalizedAt: last.run?.finalizedAt ?? null }] : [],
  );
}

export async function needsOf(institutionId: string, today: string): Promise<Need[]> {
  const q = db();
  const here = eq(staffEmployment.institutionId, institutionId);
  const { runs, drafts } = await salaryMonths(institutionId, today);
  const due = sql<string>`to_char(coalesce(max(${appraisal.finishedOn}), ${staffEmployment.joinedOn}) + interval '1 year', 'YYYY-MM-DD')`;
  const [ending, payroll, gone, toComplete, leaves, toFinish, noAppraisal] = await Promise.all([
    endingPapers(institutionId, today),
    payrollDue(institutionId, runs, drafts, today),
    leavers(institutionId, today),
    // somebody who moved here: their job and salary are this HR's to give (B2)
    q
      .select({
        id: staffEmployment.id,
        name: staffMember.fullName,
        joinedOn: sql<string>`${staffEmployment.joinedOn}`,
        // a row the log never saw counts from the day they joined: without a date the whole bell fails
        at: sql`coalesce((select min(c.at) from change_log c where c.table_name = 'staff_employment'
          and c.row_id = ${staffEmployment.id}), ${staffEmployment.joinedOn}::timestamp at time zone 'Asia/Dubai')`.mapWith(
          (v) => new Date(v),
        ),
      })
      .from(staffEmployment)
      .innerJoin(staffMember, itsPerson)
      .where(
        and(
          here,
          isNotNull(staffEmployment.joinedOn),
          isNull(staffEmployment.lastDay),
          or(
            isNull(staffEmployment.jobTitleId),
            notExists(
              q
                .select({ id: staffSalary.id })
                .from(staffSalary)
                .where(eq(staffSalary.employmentId, staffEmployment.id)),
            ),
          ),
        ),
      )
      .orderBy(asc(staffEmployment.joinedOn), asc(staffEmployment.id)),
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
      .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(and(here, isNull(staffLeave.decision), isNull(staffLeave.removedAt))),
    q
      .select({ id: appraisal.id, name: staffMember.fullName, filledBy: userProfile.fullName, at: appraisal.movedAt })
      .from(appraisal)
      .innerJoin(staffEmployment, eq(staffEmployment.id, appraisal.employmentId))
      .innerJoin(staffMember, itsPerson)
      .leftJoin(userProfile, eq(userProfile.userId, appraisal.filledBy))
      .where(and(here, eq(appraisal.state, "to_finish")))
      .orderBy(asc(appraisal.movedAt)),
    q
      .select({ name: staffMember.fullName, last: max(appraisal.finishedOn), due })
      .from(staffEmployment)
      .innerJoin(staffMember, itsPerson)
      .leftJoin(appraisal, eq(appraisal.employmentId, staffEmployment.id))
      .where(and(here, isNotNull(staffEmployment.joinedOn), isNull(staffEmployment.lastDay)))
      .groupBy(staffEmployment.id, staffMember.id)
      .having(sql`bool_and(${appraisal.id} is null or ${appraisal.state} = 'finished') and ${due} <= ${today}`)
      .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffEmployment.id)),
  ]);
  const unpaid = runs.filter((r) => !r.paidOn).map((r) => ({ month: r.month, at: r.finalizedAt }));
  return hrNeeds(
    { institutionId, ending, payroll, unpaid, leavers: gone, toComplete, leaves, toFinish, noAppraisal },
    today,
  );
}

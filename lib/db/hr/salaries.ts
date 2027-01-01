// The month's salaries (H7), its advances (H9), and what Finalize and the last salary are worked out from. The draft is
// never stored: it is worked out on each read, by the function Finalize uses (plan M18, decision 3).
import { alias } from "drizzle-orm/pg-core";
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  min,
  not,
  or,
  sql,
  sum,
} from "drizzle-orm";
import { monthEnd, nextMonth } from "@/lib/books/dates";
import type { PaidAdvance } from "@/lib/books/opening";
import { stamp } from "@/lib/books/seen";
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
  staffEmployment,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  userProfile,
} from "@/lib/db/schema";
import type { SlipLine, SlipSnapshot } from "@/lib/documents/slip";
import { monthBefore } from "@/lib/hr/days";
import { FIGURES, salaryLine as workOut, type Person } from "@/lib/payroll";
import { holidaysOf } from "./leave";
import { beforeRaiz, itsPerson } from "./staff";

const ym = (c: typeof salaryRun.month | typeof staffSalary.fromMonth | typeof salaryPart.month | typeof salaryAdvance.firstMonth | typeof salaryLine.month) => sql<string>`to_char(${c}, 'YYYY-MM')`; // prettier-ignore
/** Integer fils added up in the database. */
const fils = (c: typeof bookLine.amountFils | typeof salaryAdvancePart.fils) => sum(c).mapWith(Number);

/** Accounts has started: a run's money leaves its accounts, also when the run was finalized before that (DR-13). */
const inBooks = (today: string) => sql<boolean>`exists (select 1 from books b
  where b.institution_id = ${salaryRun.institutionId} and b.go_live <= ${today})`;

/** Who is in a month's salaries: employed to its end. A leaver's last salary is on its own. */
const inMonthTo = (institutionId: string, end: string) =>
  and(
    eq(staffEmployment.institutionId, institutionId),
    lte(staffEmployment.joinedOn, end),
    or(isNull(staffEmployment.lastDay), gt(staffEmployment.lastDay, end)),
    not(beforeRaiz),
  );

/**
 * The months finalized for an institution, the newest first, and the ones still a draft: after the last one only its
 * next. A month that is over with nobody in it has nothing to finalize, so it is passed over.
 */
export async function salaryMonths(institutionId: string, today: string, q: Db | Tx = db()) {
  const runs = await q
    .select({
      id: salaryRun.id,
      month: ym(salaryRun.month),
      finalizedOn: salaryRun.finalizedOn,
      finalizedAt: salaryRun.finalizedAt,
      finalizedBy: userProfile.fullName,
      paidOn: salaryPaid.paidOn,
      inBooks: inBooks(today),
    })
    .from(salaryRun)
    .leftJoin(salaryPaid, eq(salaryPaid.runId, salaryRun.id))
    .leftJoin(userProfile, eq(userProfile.userId, salaryRun.finalizedBy))
    .where(and(eq(salaryRun.institutionId, institutionId), eq(salaryRun.kind, "month")))
    .orderBy(desc(salaryRun.month));
  const now = today.slice(0, 7);
  if (!runs.length) return { runs, drafts: [now, monthBefore(now)] };
  let next = nextMonth(runs[0].month);
  while (next < now && !(await q.$count(staffEmployment, inMonthTo(institutionId, monthEnd(next)))))
    next = nextMonth(next);
  return { runs, drafts: [next] };
}
export type SalaryMonths = Awaited<ReturnType<typeof salaryMonths>>;

/**
 * The last month that somebody starting on a day would bring back, though nobody was in it and Accounts has closed it
 * since (DR-35), as "YYYY-MM"; null when there is none. It would be the next draft, and could never be finalized. Every
 * month after the last finalized one counts, not only the one they start in: a finalized month comes as an arrear.
 */
export async function inClosedMonth(q: Db | Tx, institutionId: string, day: string): Promise<string | null> {
  const [r] = await q.execute<{ month: string | null }>(sql`
    select to_char(max(c.month), 'YYYY-MM') as month from month_close c
    where c.institution_id = ${institutionId} and c.month >= ${`${day.slice(0, 7)}-01`}
      and c.month > (select max(r.month) from salary_run r where r.institution_id = ${institutionId} and r.kind = 'month')`);
  return r.month;
}

/** The advances an institution has paid out, with what its salaries took back of each: the opening list takes them in. */
export const paidAdvances = (q: Db | Tx, institutionId: string): Promise<PaidAdvance[]> =>
  q
    .select({
      id: salaryAdvance.id,
      staffId: staffEmployment.staffId,
      who: staffMember.fullName,
      fils: salaryAdvance.fils,
      paidOn: sql<string>`${salaryAdvance.paidOn}`,
      parts: sql<
        PaidAdvance["parts"]
      >`(select coalesce(json_agg(json_build_object('on', r.finalized_on, 'fils', p.fils)), '[]')
        from salary_advance_part p join salary_line l on l.id = p.line_id join salary_run r on r.id = l.run_id
        where p.advance_id = ${salaryAdvance.id})`,
    })
    .from(salaryAdvance)
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdvance.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(and(eq(salaryAdvance.institutionId, institutionId), isNotNull(salaryAdvance.paidOn)))
    .orderBy(asc(staffMember.fullName), asc(salaryAdvance.paidOn), asc(salaryAdvance.id));

/** What people still owe of their advances: the book's own figure once Accounts paid it out, else what is not taken yet. */
export async function advancesOf(staffIds: string[], q: Db | Tx = db()) {
  if (!staffIds.length) return [];
  const rows = await q
    .select({
      id: salaryAdvance.id,
      employmentId: salaryAdvance.employmentId,
      name: staffMember.fullName,
      fils: salaryAdvance.fils,
      months: salaryAdvance.months,
      first: ym(salaryAdvance.firstMonth),
      addedOn: salaryAdvance.addedOn,
      paidOn: salaryAdvance.paidOn,
      itemId: salaryAdvance.itemId,
    })
    .from(salaryAdvance)
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdvance.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(inArray(salaryAdvance.employmentId, staffIds))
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

const department = alias(hrListItem, "department");

/**
 * Everyone in a month's draft: employed to its end and beyond, once HR has given them a job and a salary. Whoever leaves
 * during it has a last salary of their own (`only`).
 */
export async function draftOf(
  institutionId: string,
  month: string,
  { only, q = db() }: { only?: string; q?: Db | Tx } = {},
) {
  // prettier-ignore
  const end = monthEnd(month);
  const members = await q
    .select({
      id: staffEmployment.id,
      name: staffMember.fullName,
      jobTitle: hrListItem.name,
      department: department.name,
      joinedOn: sql<string>`${staffEmployment.joinedOn}`,
      lastDay: staffEmployment.lastDay,
      ministryNo: staffEmployment.ministryNo,
      iban: sql<string>`${staffMember.iban}`,
      bank: sql<string>`${staffMember.bank}`,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .innerJoin(hrListItem, eq(hrListItem.id, staffEmployment.jobTitleId))
    .innerJoin(department, eq(department.id, staffEmployment.departmentId))
    .where(
      and(
        exists(
          q
            .select({ one: sql`1` })
            .from(staffSalary)
            .where(eq(staffSalary.employmentId, staffEmployment.id)),
        ),
        only
          ? and(
              eq(staffEmployment.id, only),
              eq(staffEmployment.institutionId, institutionId),
              lte(staffEmployment.joinedOn, end),
            )
          : inMonthTo(institutionId, end),
      ),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffEmployment.id));
  const ids = members.map((m) => m.id);
  if (!ids.length) return [];
  const [pay, leaves, adjustments, advances, settled, last, [{ first }], holidays] = await Promise.all([
    q
      .select({
        employmentId: staffSalary.employmentId,
        from: ym(staffSalary.fromMonth),
        basic: staffSalary.basic,
        name: hrListItem.name,
        amount: staffSalaryAllowance.amount,
      })
      .from(staffSalary)
      .leftJoin(staffSalaryAllowance, eq(staffSalaryAllowance.salaryId, staffSalary.id))
      .leftJoin(hrListItem, eq(hrListItem.id, staffSalaryAllowance.allowanceId))
      .where(inArray(staffSalary.employmentId, ids))
      .orderBy(asc(staffSalary.fromMonth), asc(hrListItem.sort), asc(hrListItem.name)),
    q
      .select({
        id: staffLeave.id,
        employmentId: staffLeave.employmentId,
        from: staffLeave.fromDate,
        to: staffLeave.toDate,
        half: staffLeave.halfDay,
        decision: staffLeave.decision,
        unpaidFrom: staffLeave.unpaidFrom,
        removed: sql<boolean>`(${staffLeave.removedAt} is not null)`,
      })
      .from(staffLeave)
      .where(and(inArray(staffLeave.employmentId, ids), lte(staffLeave.fromDate, end)))
      .orderBy(asc(staffLeave.fromDate), asc(staffLeave.id)),
    q
      .select()
      .from(salaryAdjustment)
      .where(and(inArray(salaryAdjustment.employmentId, ids), eq(salaryAdjustment.month, `${month}-01`)))
      .orderBy(asc(salaryAdjustment.enteredAt), asc(salaryAdjustment.id)),
    advancesOf(ids, q),
    q
      .select({
        employmentId: salaryLine.employmentId,
        month: ym(salaryPart.month),
        leaveId: salaryPart.leaveId,
        fils: salaryPart.fils,
      })
      .from(salaryPart)
      .innerJoin(salaryLine, eq(salaryLine.id, salaryPart.lineId))
      .where(inArray(salaryLine.employmentId, ids)),
    q
      .selectDistinctOn([salaryLine.employmentId], {
        employmentId: salaryLine.employmentId,
        carried: salaryLine.carried,
      })
      .from(salaryLine)
      .where(inArray(salaryLine.employmentId, ids))
      .orderBy(asc(salaryLine.employmentId), desc(salaryLine.month)),
    q
      .select({ first: sql<string | null>`to_char(${min(salaryRun.month)}, 'YYYY-MM')` })
      .from(salaryRun)
      .where(and(eq(salaryRun.institutionId, institutionId), eq(salaryRun.kind, "month"))),
    holidaysOf(institutionId, undefined, q),
  ]);
  return members.map((m) => {
    const mine = <T extends { employmentId: string }>(rows: T[]) => rows.filter((r) => r.employmentId === m.id);
    const salary: Person["salary"][number][] = [];
    for (const { from, basic, name, amount } of mine(pay)) {
      const s = salary.at(-1)?.from === from ? salary.at(-1)! : { from, basic, allowances: [] };
      if (s !== salary.at(-1)) salary.push(s);
      if (name) (s.allowances as { name: string; amount: number }[]).push({ name, amount: amount! });
    }
    const waiting = mine(advances).filter((a) => !a.paidOn && (a.first <= month || only !== undefined));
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
        carried: last.find((l) => l.employmentId === m.id)?.carried ?? 0,
      },
      { month, first: first ?? month, holidays, last: only !== undefined },
    );
    return {
      ...m,
      /** Left out of the bank's file. */
      byHand: m.ministryNo === null,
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
    .selectDistinct({ id: salaryAdvance.employmentId })
    .from(salaryAdvance)
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdvance.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(eq(staffEmployment.institutionId, institutionId));
  const rows = await advancesOf(given.map((s) => s.id), q); // prettier-ignore
  return rows.filter((a) => (a.paidOn !== null && a.owed <= 0) === (state === "recovered"));
}
/** The one advance's employer, for whoever may act on it; null when there is none. */
export const advanceInstitution = async (id: string): Promise<string | null> =>
  (await db().select({ id: salaryAdvance.institutionId }).from(salaryAdvance).where(eq(salaryAdvance.id, id)))[0]?.id ??
  null;
export const adjustmentInstitution = async (id: string): Promise<string | null> =>
  (
    await db()
      .select({ id: staffEmployment.institutionId })
      .from(salaryAdjustment)
      .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdjustment.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(eq(salaryAdjustment.id, id))
  )[0]?.id ?? null;

/** What HR saw when it pressed Finalize: everybody's own figures, or somebody has changed something since. */
export const seenIn = (rows: { id: string; line: Record<(typeof FIGURES)[number][0], number> }[]) =>
  stamp(rows.map((r) => [r.id, ...FIGURES.map(([key]) => r.line[key])]).sort());

/** One person on the sheet, of a draft or of a finalized month. */
export type SheetRow = Pick<
  DraftRow,
  "id" | "name" | "jobTitle" | "joinedOn" | "byHand" | "added" | "unverified" | "waiting"
> & {
  line: Pick<DraftRow["line"], (typeof FIGURES)[number][0] | "carried" | "items">;
  /** The finalized line, whose slip this is. */
  lineId?: string;
  /** As finalized: what the salary sheet's file pays to (M18 plan: HR pays from it until the bank's file, task 15). */
  bank?: string;
  iban?: string;
};

/** A finalized run as it was fixed: from its lines, never from what the records say now. */
export async function sheetOf(runId: string, q: Db | Tx = db()): Promise<SheetRow[]> {
  const lines = await q.select().from(salaryLine).where(eq(salaryLine.runId, runId));
  return lines
    .map(({ snapshot, ...l }) => {
      const { name, jobTitle, joined, items, bank, iban } = snapshot as SlipSnapshot;
      const about = {
        id: l.employmentId,
        lineId: l.id,
        name,
        jobTitle,
        joinedOn: joined,
        byHand: l.byHand,
        bank,
        iban,
      };
      return { ...about, line: { ...l, items }, added: [], unverified: [], waiting: [] };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * What the slips print: of one line, or of every line of a run. Null when the id is neither. `ownerId` is the login whose
 * own slip it is, once it is paid (§3.13).
 */
export async function slipsOf(
  id: string,
): Promise<{ institutionId: string; ownerId: string | null; slips: SlipLine[] } | null> {
  const rows = await db()
    .select({
      id: salaryLine.id,
      institutionId: salaryRun.institutionId,
      snapshot: salaryLine.snapshot,
      pay: salaryLine.pay,
      net: salaryLine.net,
      carried: salaryLine.carried,
      userId: staffMember.userId,
      paidOn: salaryPaid.paidOn,
    })
    .from(salaryLine)
    .innerJoin(salaryRun, eq(salaryRun.id, salaryLine.runId))
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryLine.employmentId))
    .innerJoin(staffMember, itsPerson)
    .leftJoin(salaryPaid, eq(salaryPaid.runId, salaryLine.runId))
    .where(or(eq(salaryLine.id, id), eq(salaryLine.runId, id)));
  if (!rows.length) return null;
  const slips = rows.map((r) => ({ ...r, snapshot: r.snapshot as SlipSnapshot }));
  return {
    institutionId: rows[0].institutionId,
    ownerId: rows[0].id === id && rows[0].paidOn ? rows[0].userId : null,
    slips: slips.sort((a, b) => a.snapshot.name.localeCompare(b.snapshot.name)),
  };
}

/** One person's slips, the newest first (H3). */
export const personSlips = (employmentId: string) =>
  db()
    .select({ lineId: salaryLine.id, month: ym(salaryLine.month), net: salaryLine.net, paidOn: salaryPaid.paidOn })
    .from(salaryLine)
    .leftJoin(salaryPaid, eq(salaryPaid.runId, salaryLine.runId))
    .where(eq(salaryLine.employmentId, employmentId))
    .orderBy(desc(salaryLine.month));

/** Whose month it is, for whoever may act on it; null when there is no such run. */
export const runInstitution = async (id: string): Promise<string | null> =>
  (await db().select({ id: salaryRun.institutionId }).from(salaryRun).where(eq(salaryRun.id, id)))[0]?.id ?? null;

/** The advances HR added that nobody has paid out yet, the oldest first: what the accountant is asked for (A1, A6). */
export const advancesToPay = (q: Db | Tx, institutionId: string) =>
  q
    .select({
      id: salaryAdvance.id,
      who: staffMember.fullName,
      fils: salaryAdvance.fils,
      months: salaryAdvance.months,
      addedOn: salaryAdvance.addedOn,
      addedAt: salaryAdvance.addedAt,
      addedBy: userProfile.fullName,
    })
    .from(salaryAdvance)
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdvance.employmentId))
    .innerJoin(staffMember, itsPerson)
    .leftJoin(userProfile, eq(userProfile.userId, salaryAdvance.addedBy))
    .where(and(eq(staffEmployment.institutionId, institutionId), isNull(salaryAdvance.paidOn)))
    .orderBy(asc(salaryAdvance.addedOn), asc(salaryAdvance.id));

/**
 * The runs HR finalized that nobody has paid yet, the oldest first: what the accountant is asked for (A1, A6). `who` and
 * `lastDay` are of somebody's last salary; the net pay is split as it leaves, by the bank's file and by hand.
 */
export const salariesToPay = (q: Db | Tx, institutionId: string, today: string) => {
  const net = (byHand: boolean) =>
    sql<number>`coalesce(sum(${salaryLine.net}) filter (where ${salaryLine.byHand} = ${byHand}), 0)`.mapWith(Number);
  const ofLast = <T>(c: typeof staffMember.fullName | typeof staffEmployment.lastDay) =>
    sql<T>`case when ${salaryRun.kind} = 'last' then min(${c}) end`;
  return q
    .select({
      id: salaryRun.id,
      kind: salaryRun.kind,
      month: ym(salaryRun.month),
      who: ofLast<string | null>(staffMember.fullName),
      lastDay: ofLast<string | null>(staffEmployment.lastDay),
      people: count(salaryLine.id),
      bank: net(false),
      hand: net(true),
      finalizedOn: salaryRun.finalizedOn,
      finalizedAt: salaryRun.finalizedAt,
      finalizedBy: userProfile.fullName,
      inBooks: inBooks(today),
    })
    .from(salaryRun)
    .innerJoin(salaryLine, eq(salaryLine.runId, salaryRun.id))
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryLine.employmentId))
    .innerJoin(staffMember, itsPerson)
    .leftJoin(salaryPaid, eq(salaryPaid.runId, salaryRun.id))
    .leftJoin(userProfile, eq(userProfile.userId, salaryRun.finalizedBy))
    .where(and(eq(salaryRun.institutionId, institutionId), isNull(salaryPaid.runId)))
    .groupBy(salaryRun.id, userProfile.userId)
    .orderBy(asc(salaryRun.finalizedAt), asc(salaryRun.id));
};
export type SalaryToPay = Awaited<ReturnType<typeof salariesToPay>>[number];

/** Who of these employments has no email: their slip is printed. */
export async function withoutEmail(employmentIds: string[]): Promise<Set<string>> {
  const rows = await db()
    .select({ id: staffEmployment.id })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(and(isNull(staffMember.email), inArray(staffEmployment.id, employmentIds)));
  return new Set(rows.map((r) => r.id));
}

/**
 * Whether a month's salaries are in the books, before Accounts closes it (plan M18, decision 8): "none" where nobody
 * was employed, or HR started later, so that no month waits for a salary nobody can finalize any more.
 */
export async function salariesIn(
  q: Db | Tx,
  institutionId: string,
  month: string,
  today: string,
): Promise<"none" | "open" | "done"> {
  const [start, end] = [`${month}-01`, monthEnd(month)];
  const here = sql`from staff_employment m where m.institution_id = ${institutionId} and m.joined_on <= ${end}
    and (m.last_day is null or m.job_title_id is not null)`; // as `beforeRaiz`
  const [r] = await q.execute<{
    stays: boolean;
    left: boolean;
    waits: boolean;
    run: boolean;
    first: string | null;
  }>(sql`
    select exists (select 1 ${here} and (m.last_day is null or m.last_day > ${end})) as stays,
      exists (select 1 ${here} and m.last_day between ${start} and ${end}) as left,
      exists (select 1 ${here} and m.last_day between ${start} and ${end}
        and not exists (select 1 from salary_line l where l.employment_id = m.id and l.month >= ${start})) as waits,
      exists (select 1 from salary_run r where r.institution_id = ${institutionId} and r.kind = 'month'
        and r.month = ${start}) as run,
      (select to_char(min(r.month), 'YYYY-MM') from salary_run r
        where r.institution_id = ${institutionId} and r.kind = 'month') as first`);
  if ((!r.stays && !r.left) || month < (r.first ?? monthBefore(today.slice(0, 7)))) return "none";
  return (r.stays && !r.run) || r.waits ? "open" : "done";
}

/**
 * A leaver's last salary (H5): the month it is counted in, and its run once it is finalized. It is the month they left
 * in, or the one after the last they were paid for when the leaving was written down late. Null: they are not leaving,
 * or left before HR started paying here, or before Raiz did (an employment with no job).
 */
export async function lastSalaryOf(
  m: { id: string; institutionId: string; lastDay: string | null; jobTitleId: string | null },
  today: string,
  q: Db | Tx = db(),
) {
  if (!m.lastDay || !m.jobTitleId) return null;
  const left = m.lastDay.slice(0, 7);
  const [line] = await q
    .select({
      id: salaryRun.id,
      lineId: salaryLine.id,
      kind: salaryRun.kind,
      month: ym(salaryLine.month),
      finalizedOn: salaryRun.finalizedOn,
      finalizedAt: salaryRun.finalizedAt,
      paidOn: salaryPaid.paidOn,
      inBooks: inBooks(today),
    })
    .from(salaryLine)
    .innerJoin(salaryRun, eq(salaryRun.id, salaryLine.runId))
    .leftJoin(salaryPaid, eq(salaryPaid.runId, salaryRun.id))
    .where(and(eq(salaryLine.employmentId, m.id), gte(salaryLine.month, `${left}-01`)))
    .orderBy(desc(salaryLine.month))
    .limit(1);
  if (line?.kind === "last") return { month: line.month, run: line, before: null };
  const month = line ? nextMonth(line.month) : left;
  const { runs, drafts } = await salaryMonths(m.institutionId, today, q);
  if (month < (runs.at(-1)?.month ?? drafts.at(-1)!)) return null;
  // the months before it are paid with everybody else's, so they come first
  return { month, run: null, before: runs.length && month > drafts[0] ? drafts[0] : null };
}

/** Whoever has a last salary of their own in a month, so is not on its sheet (H7). */
export const leaversOf = (institutionId: string, month: string) =>
  db()
    .select({ id: staffEmployment.id, name: staffMember.fullName, finalizedOn: salaryRun.finalizedOn })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .leftJoin(salaryLine, and(eq(salaryLine.employmentId, staffEmployment.id), eq(salaryLine.month, `${month}-01`)))
    .leftJoin(salaryRun, eq(salaryRun.id, salaryLine.runId))
    .where(
      and(
        eq(staffEmployment.institutionId, institutionId),
        or(
          eq(salaryRun.kind, "last"),
          and(isNull(salaryLine.id), between(staffEmployment.lastDay, `${month}-01`, monthEnd(month)), not(beforeRaiz)),
        ),
      ),
    )
    .orderBy(asc(staffEmployment.lastDay), asc(staffMember.fullName));

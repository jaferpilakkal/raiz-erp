// Leave (H6, remaining-portals §1.4) and the holidays (H13): the only writer of staff_leave and holiday. Whoever heard of
// a leave enters it; HR verifies how it is paid. What a late change does to a finalized month comes out by itself, as an
// arrear, so nothing here looks at salaries.
import { and, eq, exists, gte, isNull, lte, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { holidaysOf, leaveStamp } from "@/lib/db/hr/leave";
import { employmentsOf, itsPerson, teachesAt } from "@/lib/db/hr/staff";
import { hrYears } from "@/lib/db/hr/years";
import { holiday, staffLeave, staffEmployment, staffMember } from "@/lib/db/schema";
import { formatDate } from "@/lib/format";
import { employmentOn, workingDays } from "@/lib/hr/days";
import type { HolidaysInput, LeaveInput, VerifyInput } from "@/lib/validators/hr";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { endActing } from "@/lib/workflows/teachers/acting";
import { lockStaff, NOT_THERE, STALE } from "./staff";

export function addLeave(actor: AuthUser, input: LeaveInput): Promise<BooksResult> {
  return run(actor.id, "leave", (tx) => addLeaveIn(tx, actor, input));
}

/**
 * A leave in the caller's transaction, entered at `input.at` (else the employer): HR of the employer enters anyone's, the
 * coordinator and the institution admin where the person teaches a teacher's. Locking the person keeps two leaves from
 * overlapping.
 */
export async function addLeaveIn(
  tx: Tx,
  actor: AuthUser,
  input: LeaveInput,
): Promise<{ ok: true; id: string } | Refusal> {
  const { employmentId, from, to, half, long } = input;
  // who may is asked before the person is locked: a plain read of the employer
  const [employer] = await tx
    .select({ institutionId: staffEmployment.institutionId })
    .from(staffEmployment)
    .where(eq(staffEmployment.id, employmentId));
  if (!employer) return NOT_THERE;
  const at = { institutionId: input.at ?? employer.institutionId };
  const isHr = authorize(actor, "hr.manage", employer).ok;
  // HR has `leave.enter` too: `teachers.manage` leaves the coordinator and the institution admin
  if (!isHr && !(authorize(actor, "leave.enter", at).ok && authorize(actor, "teachers.manage", at).ok))
    return NOT_THERE;
  const m = await lockStaff(tx, employmentId);
  if (!m) return NOT_THERE;
  const teacher = await tx
    .select({ id: staffEmployment.id })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(and(eq(staffEmployment.id, employmentId), exists(teachesAt(isHr ? undefined : at.institutionId))));
  if (!isHr) {
    // another institution's person who does not teach here is nobody to them
    if (!teacher.length && at.institutionId !== m.institutionId) return NOT_THERE;
    if (employmentOn(await employmentsOf(m.staffId, tx), today())?.id !== employmentId) return NOT_THERE;
    if (!teacher.length)
      return fail("not_a_teacher", "You can enter leave for teachers. HR enters it for other staff.");
  }
  if (!teacher.length && long) return fail("not_a_teacher", "Long leave is for teachers.");
  if (from < m.joinedOn || (m.lastDay && to > m.lastDay))
    return fail(
      "not_employed",
      m.lastDay && to > m.lastDay
        ? `Their last working day is ${formatDate(m.lastDay)}.`
        : `They joined on ${formatDate(m.joinedOn)}.`,
    );
  // the employer's holidays, wherever it is entered
  if (!workingDays(from, to, await holidaysOf(m.institutionId, { from, to }, tx)))
    return fail("no_working_day", "There is no working day in it. Weekends and holidays are never leave.");
  const [clash] = await tx
    .select({ from: staffLeave.fromDate, to: staffLeave.toDate })
    .from(staffLeave)
    .where(
      and(
        eq(staffLeave.employmentId, employmentId),
        isNull(staffLeave.removedAt),
        lte(staffLeave.fromDate, to),
        gte(staffLeave.toDate, from),
      ),
    )
    .limit(1);
  if (clash)
    return fail(
      "overlap",
      `They have leave already ${clash.from === clash.to ? `on ${formatDate(clash.from)}` : `from ${formatDate(clash.from)} to ${formatDate(clash.to)}`}.`,
    );
  const [made] = await tx
    .insert(staffLeave)
    .values({ employmentId, fromDate: from, toDate: to, halfDay: half, longLeave: long, enteredBy: actor.id })
    .returning({ id: staffLeave.id });
  return { ok: true, id: made!.id };
}

/** A leave with its person locked first, as Finalize locks them; null when it is not there or was removed. */
async function lockLeave(tx: Tx, id: string) {
  const [at] = await tx.select({ employmentId: staffLeave.employmentId }).from(staffLeave).where(eq(staffLeave.id, id));
  if (!at || !(await lockStaff(tx, at.employmentId))) return null;
  const [l] = await tx
    .select()
    .from(staffLeave)
    .where(and(eq(staffLeave.id, id), isNull(staffLeave.removedAt)));
  return l ?? null;
}

/** How a leave is paid, decided, changed or taken back (§1.4.4, §1.4.6); who and when are kept. */
export function verifyLeave(actorId: string, id: string, input: VerifyInput): Promise<BooksResult> {
  return run(actorId, "verify_leave", async (tx) => {
    const l = await lockLeave(tx, id);
    if (!l) return NOT_THERE;
    if (input.seen !== leaveStamp(l)) return STALE;
    const { decision, unpaidFrom, reason } = input;
    await tx
      .update(staffLeave)
      .set({
        decision,
        unpaidFrom,
        reason,
        verifiedBy: decision && actorId,
        verifiedAt: decision && new Date(),
      })
      .where(eq(staffLeave.id, id));
    return done;
  });
}

/** Entered by mistake: out of the list and of the salary, kept in the log. */
export function removeLeave(actorId: string, id: string): Promise<BooksResult> {
  return run(actorId, "remove_leave", async (tx) => {
    if (!(await lockLeave(tx, id))) return NOT_THERE;
    await tx.update(staffLeave).set({ removedAt: new Date() }).where(eq(staffLeave.id, id));
    await endActing(tx, { leaveId: id }); // nobody acts for a leave that is not there
    return done;
  });
}

/** An academic year's holidays, all in one form (H13). */
export async function saveHolidays(actorId: string, input: HolidaysInput): Promise<BooksResult> {
  const { institutionId, rows, removed, added, seen } = input;
  const year = (await hrYears(institutionId, today())).years.find((y) => y.id === input.year);
  if (!year) return fail("not_found", "Choose an academic year of this institution.");
  const outside = [...Object.values(rows), ...(added ? [added] : [])].find((h) => h.to < year.from || h.from > year.to);
  if (outside) return fail("not_in_year", `${outside.name} is not in this school year.`);
  return run(actorId, "unlock", async (tx) => {
    // one save at a time, so the second of two sees what the first changed
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`holidays:${institutionId}`}))`);
    const own = await holidaysOf(institutionId, year, tx);
    if (seen !== stamp(own)) return STALE;
    for (const h of own) {
      const set = rows[h.id];
      if (removed.includes(h.id)) await tx.update(holiday).set({ removedAt: new Date() }).where(eq(holiday.id, h.id));
      else if (set && stamp([h.from, h.to, h.name]) !== stamp([set.from, set.to, set.name]))
        await tx.update(holiday).set({ fromDate: set.from, toDate: set.to, name: set.name }).where(eq(holiday.id, h.id)); // prettier-ignore
    }
    if (added)
      await tx.insert(holiday).values({ institutionId, fromDate: added.from, toDate: added.to, name: added.name });
    return done;
  });
}

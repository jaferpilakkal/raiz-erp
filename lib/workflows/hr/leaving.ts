// When someone leaves (H5, §3.5): the last working day and the reason are recorded, nothing is deleted.
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { lastSalaryOf } from "@/lib/db/hr/salaries";
import { academicYear, division, staffAccess, staffMember, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatDate } from "@/lib/format";
import type { ComeBackInput, LeavingInput } from "@/lib/validators/hr";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { lockStaff, NOT_THERE, paidSince } from "./staff";

/**
 * What ends once the last working day is over: the roles, and the class of this year and any after it. The login itself
 * is refused from that day on by `loadAuthUser`. Safe to run twice; the daily run does it for a day that passed.
 */
export async function endWork(tx: Tx, m: { id: string; userId: string | null }, day = today()) {
  await tx.update(staffMember).set({ isActive: false }).where(eq(staffMember.id, m.id));
  if (m.userId) await tx.delete(staffAccess).where(eq(staffAccess.userId, m.userId));
  const years = tx.select({ id: academicYear.id }).from(academicYear).where(gte(academicYear.endDate, day));
  await tx
    .update(division)
    .set({ classTeacherId: null })
    .where(and(eq(division.classTeacherId, m.id), inArray(division.academicYearId, years)));
}

export function removeStaff(actorId: string, id: string, { lastDay, reason }: LeavingInput): Promise<BooksResult> {
  return run(actorId, "leaving", async (tx) => {
    const m = await lockStaff(tx, id);
    if (!m) return NOT_THERE;
    if (m.lastDay)
      return fail("leaving", `Their last working day is ${formatDate(m.lastDay)} already. Reload the page.`);
    if (lastDay < m.joinedOn) return fail("before_joining", `They joined on ${formatDate(m.joinedOn)}: the last working day cannot be before it.`); // prettier-ignore
    const [login] = m.userId ? await tx.select().from(userProfile).where(eq(userProfile.userId, m.userId)) : [];
    if (login?.role === "super_admin")
      return fail("super_admin", "Take away their Super Admin first, in Masters, Staff access.");
    await tx.update(staffMember).set({ lastDay, leavingReason: reason }).where(eq(staffMember.id, id));
    if (lastDay < today()) await endWork(tx, m);
    return done;
  });
}

/** Changed plans: until the last working day is over the leaving can be taken back. */
export function takeBackLeaving(actorId: string, id: string): Promise<BooksResult> {
  return run(actorId, "leaving", async (tx) => {
    const m = await lockStaff(tx, id);
    if (!m) return NOT_THERE;
    if (!m.lastDay || m.lastDay < today())
      return fail("over", "This can no longer be taken back. Reload the page: somebody who left is made active again.");
    if ((await lastSalaryOf(m, today(), tx))?.run)
      return fail("last_salary", "Their last salary is finalized. Make them active again once it is paid and they have left."); // prettier-ignore
    await tx.update(staffMember).set({ lastDay: null, leavingReason: null }).where(eq(staffMember.id, id));
    return done;
  });
}

/** Coming back: a new joining date on the same record. The roles, the probation and the contract start anew. */
export function makeActiveAgain(actorId: string, id: string, { joinedOn }: ComeBackInput): Promise<BooksResult> {
  return run(actorId, "leaving", async (tx) => {
    const m = await lockStaff(tx, id);
    if (!m) return NOT_THERE;
    if (!m.lastDay || m.lastDay >= today()) return fail("not_left", "This person has not left. Reload the page.");
    if (joinedOn <= m.lastDay)
      return fail(
        "before_leaving",
        `The new joining date comes after ${formatDate(m.lastDay)}, their last working day.`,
      );
    const last = await lastSalaryOf(m, today(), tx);
    if (last && !last.run?.paidOn)
      return fail("last_salary", "Their last salary is not finalized and paid yet. Do that first.");
    if (await paidSince(tx, id, joinedOn))
      return fail("salary_finalized", "That month is already paid to them. Choose a joining date in a later month.");
    await endWork(tx, m); // if the daily run has not been there yet
    await tx
      .update(staffMember)
      .set({ joinedOn, lastDay: null, leavingReason: null, probationEnds: null, contractEnds: null, isActive: true })
      .where(eq(staffMember.id, id));
    return done;
  });
}

/** The daily run (ADR-047): the day after somebody's last working day, what `endWork` ends. */
export async function endLeavers(day: string) {
  const gone = and(lt(staffMember.lastDay, day), eq(staffMember.isActive, true));
  for (const { id } of await db().select({ id: staffMember.id }).from(staffMember).where(gone))
    await withActor(null, "leaving", async (tx) => {
      const m = await lockStaff(tx, id);
      if (m?.lastDay && m.lastDay < day) await endWork(tx, m, day); // unless they were made active again just now
    });
}

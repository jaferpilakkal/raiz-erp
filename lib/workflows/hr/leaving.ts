// When someone leaves, moves to the other institution or comes back (H4, H5, §3.5): an employment ends or a new one
// starts, the person stays, and nothing is deleted but a move that was taken back.
import { randomUUID } from "node:crypto";
import { and, asc, eq, exists, gt, gte, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { inClosedMonth, lastSalaryOf } from "@/lib/db/hr/salaries";
import { employedOn, employmentsOf, itsPerson, notLeft, salariesOf } from "@/lib/db/hr/staff";
import {
  academicYear,
  division,
  institution,
  staffAccess,
  staffEmployment,
  staffFile,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatDate } from "@/lib/format";
import { daysAfter } from "@/lib/hr/days";
import type { ComeBackInput, LeavingInput, StartEmploymentInput } from "@/lib/validators/hr";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { pgError } from "@/lib/workflows/form";
import { dropParts } from "@/lib/workflows/uploads";
import {
  closedMonth,
  dropFiles,
  filesPart,
  firstDay,
  lockStaff,
  NOT_THERE,
  STAFF_REFUSALS,
  storeFiles,
  writeFiles,
  writeSalary,
} from "./staff";

type Ending = { id: string; staffId: string; userId: string | null; institutionId: string; keepsRoles: boolean };
/**
 * What ends once the last working day is over: the roles, and the class of this year and any after it. Somebody the
 * other institution employs from then on loses only what they had here, unless the admin kept it; the login itself is
 * refused by `loadAuthUser` once nobody employs them. Safe to run twice; the daily run does it for a day that passed.
 */
export async function endWork(tx: Tx, m: Ending, day = today()) {
  await tx.update(staffEmployment).set({ isActive: false }).where(eq(staffEmployment.id, m.id));
  const [goesOn] = await tx
    .select({ id: staffEmployment.id })
    .from(staffEmployment)
    .where(
      and(
        eq(staffEmployment.staffId, m.staffId),
        ne(staffEmployment.id, m.id),
        isNotNull(staffEmployment.joinedOn),
        employedOn(day),
      ),
    )
    .limit(1);
  if (goesOn && m.keepsRoles) return;
  const here = <C extends typeof staffAccess.institutionId | typeof academicYear.institutionId>(c: C) =>
    goesOn ? eq(c, m.institutionId) : undefined;
  if (m.userId)
    await tx.delete(staffAccess).where(and(eq(staffAccess.userId, m.userId), here(staffAccess.institutionId)));
  const years = tx
    .select({ id: academicYear.id })
    .from(academicYear)
    .where(and(gte(academicYear.endDate, day), here(academicYear.institutionId)));
  await tx
    .update(division)
    .set({ classTeacherId: null, classTeacherSince: null })
    .where(and(eq(division.classTeacherId, m.staffId), inArray(division.academicYearId, years)));
}

export function removeStaff(
  actorId: string,
  id: string,
  { lastDay, reason, to, keepsRoles }: LeavingInput,
): Promise<BooksResult> {
  return run(
    actorId,
    "leaving",
    async (tx) => {
      const m = await lockStaff(tx, id);
      if (!m) return NOT_THERE;
      if (m.lastDay)
        return fail("leaving", `Their last working day is ${formatDate(m.lastDay)} already. Reload the page.`);
      if (lastDay < m.joinedOn) return fail("before_joining", `They joined on ${formatDate(m.joinedOn)}: the last working day cannot be before it.`); // prettier-ignore
      if (!m.jobTitleId || !(await salariesOf(id, tx)).length)
        return fail("incomplete", "Complete their job and salary first: the last salary is worked out from them.");
      const [login] = m.userId ? await tx.select().from(userProfile).where(eq(userProfile.userId, m.userId)) : [];
      if (reason !== "moved" && login?.role === "super_admin")
        return fail("super_admin", "Take away their Super Admin first, in Masters, Staff access.");
      await tx
        .update(staffEmployment)
        .set({ lastDay, leavingReason: reason, keepsRoles })
        .where(eq(staffEmployment.id, id));
      if (reason === "moved") {
        const [other] = to
          ? await tx
              .select({ id: institution.id })
              .from(institution)
              .where(and(eq(institution.id, to), ne(institution.id, m.institutionId)))
          : [];
        if (!other) return fail("no_other", "There is no other institution to move to.");
        const joinedOn = daysAfter(lastDay, 1);
        const closed = await inClosedMonth(tx, other.id, joinedOn);
        if (closed) return closedMonth(closed);
        await tx.insert(staffEmployment).values({ staffId: m.staffId, institutionId: other.id, joinedOn });
      }
      if (lastDay < today()) await endWork(tx, { ...m, keepsRoles });
      return done;
    },
    STAFF_REFUSALS,
  );
}

/** Changed plans: until the last working day is over the leaving can be taken back, and a move with it. */
export function takeBackLeaving(actorId: string, id: string): Promise<BooksResult> {
  return run(
    actorId,
    "leaving",
    async (tx) => {
      const m = await lockStaff(tx, id);
      if (!m) return NOT_THERE;
      if (!m.lastDay || m.lastDay < today())
        return fail(
          "over",
          "This can no longer be taken back. Reload the page: somebody who left is made active again.",
        );
      if ((await lastSalaryOf(m, today(), tx))?.run)
        return fail("last_salary", "Their last salary is finalized. Make them active again once they have left.");
      // what the move started; an employment the other institution's own HR started stays, and this one is refused
      const [next] =
        m.leavingReason === "moved"
          ? await tx
              .select({ id: staffEmployment.id, at: institution.name })
              .from(staffEmployment)
              .innerJoin(institution, eq(institution.id, staffEmployment.institutionId))
              .where(and(eq(staffEmployment.staffId, m.staffId), gt(staffEmployment.joinedOn, m.lastDay)))
              .orderBy(asc(staffEmployment.joinedOn))
              .limit(1)
          : [];
      if (next && !(await undoEmployment(tx, next.id)))
        return fail("started", `${next.at} has entered more than a job and a salary for them already, such as leave or an advance. Its HR takes that out first.`); // prettier-ignore
      await tx
        .update(staffEmployment)
        .set({ lastDay: null, leavingReason: null, keepsRoles: false })
        .where(eq(staffEmployment.id, id));
      return done;
    },
    STAFF_REFUSALS,
  );
}

/** An employment that never started, gone with its job, salary and documents; false when more than those hangs on it. */
const undoEmployment = (tx: Tx, id: string) =>
  tx
    .transaction(async (t) => {
      await t.delete(staffSalary).where(eq(staffSalary.employmentId, id));
      await t.delete(staffFile).where(eq(staffFile.employmentId, id));
      await t.delete(staffEmployment).where(eq(staffEmployment.id, id));
      return true;
    })
    .catch((e) => {
      if (pgError(e).code === "23503") return false; // a row still names it
      throw e;
    });

type NewJob = Omit<typeof staffEmployment.$inferInsert, "staffId" | "joinedOn"> & { joinedOn: string };
/** The next employment of a person Raiz knows: only once every earlier one is over, at either institution. */
async function nextEmployment(tx: Tx, staffId: string, job: NewJob): Promise<Refusal | { ok: true; id: string }> {
  const [person] = await tx.select().from(staffMember).where(eq(staffMember.id, staffId)).for("update");
  const own = await employmentsOf(staffId, tx);
  const last = own[0];
  if (!person || !last) return NOT_THERE;
  if (!last.lastDay)
    return fail("employed", `${last.institutionName} employs ${person.fullName} since ${formatDate(last.joinedOn)}. One person has one employer at a time.`); // prettier-ignore
  if (last.lastDay >= today())
    return fail("employed", `${last.institutionName} employs ${person.fullName} until ${formatDate(last.lastDay)}. A new employment can be started once that day is over.`); // prettier-ignore
  if (job.joinedOn <= last.lastDay)
    return fail("before_leaving", `The new joining date comes after ${formatDate(last.lastDay)}, their last working day at ${last.institutionName}.`); // prettier-ignore
  const closed = await inClosedMonth(tx, job.institutionId, job.joinedOn);
  if (closed) return closedMonth(closed);
  for (const e of own)
    if (e.isActive && e.lastDay && e.lastDay < today())
      await endWork(tx, { ...e, staffId, userId: person.userId, keepsRoles: false }); // if the daily run has not been there yet
  const [{ id }] = await tx
    .insert(staffEmployment)
    .values({ ...job, staffId })
    .returning({ id: staffEmployment.id });
  return { ok: true, id };
}

/** Start an employment here (H4): a person who left the other institution, with a job, salary and papers of its own. */
export async function startEmployment(
  actorId: string,
  staffId: string,
  input: StartEmploymentInput,
): Promise<BooksResult & { id?: string }> {
  const { doc, emiratesId, expiresOn, basic, allowance, newAllowance, newAllowanceAmount, ...job } = input;
  const [known] = await db().select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.id, staffId));
  if (!known) return NOT_THERE;
  const id = randomUUID();
  const stored = await storeFiles(id, filesPart(doc, "employment"));
  if (!stored.ok) return stored;
  const saved = await run(
    actorId,
    "add_staff",
    async (tx) => {
      const next = await nextEmployment(tx, staffId, { id, ...job });
      if (!next.ok) return next;
      const at = { id, institutionId: job.institutionId };
      await writeSalary(tx, at, job.joinedOn, { basic, allowance, newAllowance, newAllowanceAmount });
      await writeFiles(tx, { id, staffId }, "employment", { emiratesId, expiresOn }, stored.docs);
      return done;
    },
    STAFF_REFUSALS,
  ).catch(async (e) => {
    await dropFiles(stored.docs);
    throw e;
  });
  if (!saved.ok) {
    await dropFiles(stored.docs);
    return saved;
  }
  await dropParts(stored.docs);
  return { ...saved, id };
}

/**
 * Coming back: a new employment of the same person at the same institution, on the job and the salary they left with.
 * The roles, the probation, the contract and the employer's papers start anew; the old one keeps its history.
 */
export async function makeActiveAgain(
  actorId: string,
  id: string,
  { joinedOn }: ComeBackInput,
): Promise<BooksResult & { id?: string }> {
  let again: string | undefined;
  const r = await run(
    actorId,
    "leaving",
    async (tx) => {
      const m = await lockStaff(tx, id);
      if (!m) return NOT_THERE;
      if (!m.lastDay || m.lastDay >= today()) return fail("not_left", "This person has not left. Reload the page.");
      const { institutionId, jobTitleId, departmentId, contractType, ministryNo } = m;
      const next = await nextEmployment(tx, m.staffId, { institutionId, jobTitleId, departmentId, contractType, ministryNo, joinedOn }); // prettier-ignore
      if (!next.ok) return next;
      again = next.id;
      const [last] = await salariesOf(id, tx);
      if (last) {
        const [salary] = await tx
          .insert(staffSalary)
          .values({ employmentId: next.id, fromMonth: firstDay(joinedOn), basic: last.basic })
          .returning({ id: staffSalary.id });
        const allowances = Object.entries(last.allowances);
        if (allowances.length)
          await tx
            .insert(staffSalaryAllowance)
            .values(allowances.map(([allowanceId, amount]) => ({ salaryId: salary.id, allowanceId, amount })));
      }
      return done;
    },
    STAFF_REFUSALS,
  );
  return r.ok ? { ...r, id: again } : r;
}

/** The daily run (ADR-047): the day after somebody's last working day, what `endWork` ends, and any role they still have. */
export async function endLeavers(day: string) {
  const roles = db().select({ one: sql`1` }).from(staffAccess).where(eq(staffAccess.userId, staffMember.userId)); // prettier-ignore
  const gone = await db()
    .select({ id: staffEmployment.id })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(
      and(
        lt(staffEmployment.lastDay, day),
        or(eq(staffEmployment.isActive, true), and(exists(roles), sql`not (${notLeft(day)})`)),
      ),
    );
  for (const { id } of gone)
    await withActor(null, "leaving", async (tx) => {
      const m = await lockStaff(tx, id);
      if (m?.lastDay && m.lastDay < day) await endWork(tx, m, day); // unless the leaving was taken back just now
    });
}

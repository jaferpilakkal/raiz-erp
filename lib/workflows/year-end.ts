// The night of a school year's last day (stage 5, Y9; decision 5): the daily run completes the year by itself, once for
// each institution on its own dates, the homes held for the new year reach their families, and what the institution
// admin decides afterwards for a child nobody answered for. Nobody presses a button.
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { completed, placeNow, placesOf, type Place } from "@/lib/db/reregistration";
import { academicYear, enrolment, family, reRegistration, student } from "@/lib/db/schema";
import { nightOf } from "@/lib/db/year-end";
import { withActor } from "@/lib/db/with-actor";
import { yearsOf, type InstitutionYear } from "@/lib/db/years";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { formatGrade } from "@/lib/format";
import type { LeaveInput } from "@/lib/validators/reregistration";
import { certifyLeaver } from "./certificates";
import { lockFamily, markNewHome, saveFamily } from "./family/family";
import { closeChangesOf } from "./family/requests";
import { answerNo, lockPlace, type ReregResult } from "./reregistration";
import { lockPlacesOf } from "./siblings";
import { settleStudent } from "./students";
import { closeRequestsOf } from "./teachers/requests";
import { ENROLMENT_MOVES, fromsOf } from "./transitions";
import { closeTransportRequestsOf } from "./transport/requests";

const fail = (code: string, message: string) => ({ ok: false, error: { code, message } }) as const;

/** Runs `each` for every one of them; one that fails keeps none of the others back, and fails the run at the end. */
async function all<T>(items: readonly T[], each: (item: T) => Promise<unknown>) {
  const failed: unknown[] = [];
  for (const item of items) await each(item).catch((e: unknown) => failed.push(e));
  if (failed.length) throw failed[0];
}

/**
 * Completes every year whose last day has passed (DR-43), one transaction for each. A second run finds nothing to do:
 * the year is marked. A place given back in a year that is closed already is completed by the next run.
 */
export async function closeYears(day = today()) {
  const open = db()
    .select({ id: enrolment.id })
    .from(enrolment)
    .where(and(eq(enrolment.academicYearId, academicYear.id), inArray(enrolment.status, ["approved", "enrolled"])));
  const due = await db()
    .select({ id: academicYear.id })
    .from(academicYear)
    .where(and(lt(academicYear.endDate, day), or(isNull(academicYear.closedAt), exists(open))))
    .orderBy(asc(academicYear.startDate), asc(academicYear.id));
  const years = (await yearsOf(null)).filter((y) => due.some((d) => d.id === y.id));
  await all(years, (year) => withActor(null, "year_end", (tx) => closeYear(tx, year, day)));
}

async function closeYear(tx: Tx, seenYear: InstitutionYear, day: string) {
  // as an approval, a withdrawal and a return of this year take it, so none of them is half seen
  await lockPlacesOf(tx, seenYear.id);
  const [y] = await tx
    .select({ closedAt: academicYear.closedAt, endDate: academicYear.endDate })
    .from(academicYear)
    .where(eq(academicYear.id, seenYear.id))
    .for("no key update");
  if (y!.endDate >= day) return; // its last day was moved since it was read
  const year = { ...seenYear, endDate: y!.endDate };
  // one completed by hand during the year is decided tonight like the others
  const which = y!.closedAt ? {} : { also: completed };
  const seen = await placesOf(year, tx, undefined, which);
  // next year's places are made and given up under the student's lock
  await tx
    .select({ id: student.id })
    .from(student)
    .where(
      inArray(
        student.id,
        seen.map((p) => p.studentId),
      ),
    )
    .orderBy(asc(student.id))
    .for("no key update");
  const places = await placesOf(year, tx, undefined, which);
  const ids = places.map((p) => p.enrolmentId);
  if (ids.length) {
    await tx
      .select({ id: enrolment.id })
      .from(enrolment)
      .where(inArray(enrolment.id, ids))
      .orderBy(asc(enrolment.id))
      .for("no key update");
    await tx
      .update(enrolment)
      .set({
        status: "completed",
        statusEffectiveDate: year.endDate,
        version: sql`${enrolment.version} + 1`,
      })
      .where(and(inArray(enrolment.id, ids), inArray(enrolment.status, fromsOf(ENROLMENT_MOVES, "completed"))));
    // a year that is over keeps a reason only when the child left at its end (`certified`, `waiting`)
    await tx.update(enrolment).set({ statusReason: null }).where(inArray(enrolment.id, ids));
    await closeRequestsOf(tx, null, ids);
    await closeTransportRequestsOf(tx, null, ids);
    const { notComing, finish } = nightOf(places);
    for (const p of notComing) await leave(tx, null, p, year, p.reason!);
    for (const p of finish) await leave(tx, null, p, year, `Finished ${formatGrade(p.grade)}`);
  }
  await tx
    .update(academicYear)
    .set({ closedAt: sql`coalesce(${academicYear.closedAt}, now())` })
    .where(eq(academicYear.id, year.id));
}

/** A child whose completed year was their last: Alumni from its last day, with the leaving certificate (DR-63). */
async function leave(tx: Tx, actorId: string | null, p: Place, year: { endDate: string }, reason: string) {
  await tx.update(enrolment).set({ statusReason: reason }).where(eq(enrolment.id, p.enrolmentId));
  await settleStudent(tx, p.studentId, year.endDate, "alumni");
  await closeChangesOf(tx, actorId, p.studentId);
  return certifyLeaver(tx, p.studentId, reason, [p.enrolmentId]);
}

/**
 * "Not coming back" for a child who waits after the year's end (Y9, gap 15): Alumni from the year's last day, with the
 * certificate; an answer the office had still to approve is rejected. `certificate`: the place it is for.
 */
export async function decideLeaving(actorId: string, { enrolmentId, reason }: LeaveInput, day = today()) {
  return withActor(actorId, "year_end_decide", async (tx): Promise<ReregResult & { certificate?: string }> => {
    const gone = fail("not_waiting", "This student does not wait any more. Reload the page.");
    const seen = await placeNow(enrolmentId, day, tx);
    if (!seen?.waits) return gone;
    const p = await lockPlace(tx, seen.now, enrolmentId, seen.which);
    if (p === "moved") return fail("busy", "Someone else saved at the same moment. Try again.");
    if (!p || p.placed) return gone;
    // with no year to go to there is no question to answer: the reason stands on the year that is over
    if (p.next?.year) await answerNo(tx, { userId: actorId }, p, reason, true);
    const certificate = await leave(tx, actorId, p, seen.now, reason);
    return { ok: true, ...(certificate && { certificate }) };
  });
}

/**
 * The homes held on approved answers (Y4, gap 7) reach their families on the first day of the year they are for. Of a
 * family's, at either institution, the one approved last is its newest word: that one alone, on its own year's first
 * day. A home changed since the answer was sent has dropped them already (`dropHeldHomes`).
 */
export async function moveHomes(day = today()) {
  const due = await db()
    .selectDistinct({ familyId: student.familyId })
    .from(reRegistration)
    .innerJoin(student, eq(student.id, reRegistration.studentId))
    .innerJoin(academicYear, eq(academicYear.id, reRegistration.academicYearId))
    .innerJoin(enrolment, stands)
    .where(and(isNotNull(reRegistration.heldAddress), lte(academicYear.startDate, day)));
  await all(due, ({ familyId }) => withActor(null, "new_home", (tx) => moveHome(tx, familyId, day)));
}

/** The place the answer made, while it is not given up. */
const stands = and(
  eq(enrolment.applicationId, reRegistration.applicationId),
  inArray(enrolment.status, ["approved", "enrolled"]),
);

async function moveHome(tx: Tx, familyId: string, day: string) {
  // the children, then the family, as every save of a family takes them
  const children = await tx
    .select({ id: student.id })
    .from(student)
    .where(eq(student.familyId, familyId))
    .orderBy(asc(student.id))
    .for("no key update");
  await lockFamily(tx, familyId);
  const held = await tx
    .select({
      id: reRegistration.id,
      studentId: reRegistration.studentId,
      address: reRegistration.heldAddress,
      institutionId: enrolment.institutionId,
      startDate: academicYear.startDate,
    })
    .from(reRegistration)
    .innerJoin(enrolment, stands)
    .innerJoin(academicYear, eq(academicYear.id, reRegistration.academicYearId))
    .where(
      and(
        isNotNull(reRegistration.heldAddress),
        inArray(
          reRegistration.studentId,
          children.map((c) => c.id),
        ),
      ),
    )
    .orderBy(desc(enrolment.approvedAt), desc(enrolment.id));
  const [last] = held;
  if (!last || last.startDate > day) return;
  await tx
    .update(reRegistration)
    .set({ heldAddress: null })
    .where(
      inArray(
        reRegistration.id,
        held.map((h) => h.id),
      ),
    );
  const [was] = await tx.select({ villa: family.villaDetails }).from(family).where(eq(family.id, familyId));
  if (was!.villa === last.address) return;
  await saveFamily(tx, familyId, { villaDetails: last.address! }, { held: true });
  // the area and the point of next year's place came with the answer that said so; the others are looked at
  const said = held.filter((h) => h.address === last.address).map((h) => h.studentId);
  await markNewHome(tx, and(eq(student.familyId, familyId), notInArray(student.id, said))!);
  await refreshDocumentsIn(tx, inScope.family(familyId, last.institutionId), "change");
}

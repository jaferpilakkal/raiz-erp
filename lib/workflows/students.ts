// Screen 12: Change status and the student record. M8 brought the photo, which the ID card and the letter print.
import { createHash } from "node:crypto";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { studentsExport } from "@/lib/applications/export";
import { renderList, type ExportFormat } from "@/lib/export";
import { STATUS_LABEL } from "@/lib/applications/labels";
import type { AuthUser } from "@/lib/authz";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import {
  academicYear,
  area,
  enrolment,
  exportLog,
  feePlan,
  feePlanLine,
  feeType,
  guardian,
  student,
} from "@/lib/db/schema";
import { keptYear, keptYearColumns } from "@/lib/db/fee-plan";
import { familyChildren, officeHolds, type StudentFilters } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocuments, refreshDocumentsIn } from "@/lib/documents/refresh";
import { billedMonths, bitsOf, joinTicks, monthName, monthsTo } from "@/lib/fees/terms";
import { formatDate } from "@/lib/format";
import { processPhoto } from "@/lib/uploads/photo";
import { DOCUMENTS, docColumn, type DocumentParts } from "@/lib/validators/documents";
import {
  FAMILY_ELSEWHERE,
  HEALTH_LEFT,
  HELD_ELSEWHERE,
  type ChangeStatusInput,
  type RecordSave,
  type RecordSection,
} from "@/lib/validators/students";
import { PHOTO_ERROR } from "./applications";
import { certifyLeaver } from "./certificates";
import { recordPlanChange } from "./collection/fees";
import { familyWouldChange, lockFamily, markNewHome, saveFamily } from "./family/family";
import { atSchool, closeChangesOf } from "./family/requests";
import { pgError } from "./form";
import { placeGivenBack, placeGivenUp } from "./reregistration";
import { lockPlacesOf, lockSiblings, siblingsFollow } from "./siblings";
import { closeRequestsOf } from "./teachers/requests";
import { backToSchool, leaveSchool } from "./transport/leaving";
import { lockBusesOf, lockYears } from "./transport/lock";
import { choosableFrom, fromsOf, STUDENT_MOVES } from "./transitions";
import { docColumns, dropParts, joinDocuments, removeDocuments, storeDocuments } from "./uploads";

export type StudentResult =
  { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
const NO_AREA = "Choose an area from the list.";
const STALE = "Someone else saved this student since you opened it. Reload the page to see it.";
const fail = (code: string, message: string, fields?: Record<string, string>): StudentResult => ({
  ok: false,
  error: { code, message, ...(fields && { fields }) },
});

/**
 * A student's photo (requirements §4.9: a card made without one regenerates when it arrives). Re-encoded as at
 * submission and stored under a name made from its content, so every earlier version keeps printing the photo it was
 * made with; then every document of the student gets a new version with reason "photo" where it prints the photo. The
 * upload control comes with M9's student record (owner decision, 18 Nov 2026), which authorizes before calling this.
 * shortcut: an upload whose transaction then fails leaves an unused file; harmless, sweep it if storage ever matters.
 */
export async function saveStudentPhoto(
  actorId: string,
  { studentId, institutionId }: { studentId: string; institutionId: string },
  bytes: Buffer,
): Promise<StudentResult> {
  if (!(await db().select({ id: student.id }).from(student).where(eq(student.id, studentId))).length)
    return fail("not_found", "This student is not available to you.");
  if (!(await officeHolds([studentId], institutionId))) return fail("not_allowed", HELD_ELSEWHERE);
  const r = await processPhoto(bytes);
  if (!r.ok) return fail(r.reason, PHOTO_ERROR[r.reason]);
  const path = `students/${studentId}/photo-${createHash("sha256").update(r.jpeg).digest("hex").slice(0, 12)}.jpg`;
  const { error } = await supabaseAdmin()
    .storage.from("photos")
    .upload(path, r.jpeg, { contentType: "image/jpeg", upsert: true });
  if (error) return fail("photo_not_stored", "We could not store the photo. Please try again.");
  return withActor(actorId, "unlock", async (tx) => {
    await tx.update(student).set({ photoPath: path }).where(eq(student.id, studentId));
    await refreshDocumentsIn(tx, inScope.student(studentId, institutionId), "photo");
    return { ok: true } as const;
  });
}

/**
 * The student's documents behind the switch (screen 12; "B, view and add", owner, 7 Dec 2026): each chosen document's
 * files joined into one PDF under `students/<id>/`. The old file is kept: it may be the form's, which screen 5 still
 * shows as the parent sent it (ADR-038). A document not chosen keeps its file.
 */
export async function saveStudentDocuments(
  actorId: string,
  { studentId, institutionId }: { studentId: string; institutionId: string },
  doc: DocumentParts,
): Promise<StudentResult> {
  const [s] = await db().select().from(student).where(eq(student.id, studentId));
  if (!s) return fail("not_found", "This student is not available to you.");
  if (!(await officeHolds([studentId], institutionId))) return fail("not_allowed", HELD_ELSEWHERE);
  const kept = DOCUMENTS.flatMap((d) => s[docColumn(d.key)] ?? []); // same content, same name: never cleaned up
  const joined = await joinDocuments(`students/${studentId}`, doc);
  if (!joined.ok) return fail("invalid", joined.message, { [joined.field]: joined.message });
  if (!(await storeDocuments(joined.docs, kept)))
    return fail("document_not_stored", "We could not store the documents. Please try again.");
  try {
    await withActor(actorId, "unlock", (tx) =>
      tx.update(student).set(docColumns(joined.docs)).where(eq(student.id, studentId)),
    );
  } catch (e) {
    await removeDocuments(joined.docs.map((d) => d.path).filter((p) => !kept.includes(p)));
    throw e;
  }
  await dropParts(joined.docs);
  return { ok: true };
}

/** A frozen plan, locked, with the year it keeps; null for one that is not frozen. */
async function lockPlan(tx: Tx, feePlanId: string) {
  const [fp] = await tx
    .select({ frozenAt: feePlan.frozenAt, ...keptYearColumns })
    .from(feePlan)
    .where(eq(feePlan.id, feePlanId))
    .for("update");
  return fp?.frozenAt ? keptYear(fp) : null;
}

/** The fee types of new admissions only: the registration fee, which a place given up still owes (Q43 A). */
const newOnly = (tx: Tx) => tx.select({ id: feeType.id }).from(feeType).where(eq(feeType.appliesTo, "new_admissions"));

/**
 * A withdrawal's fee effect (plan M13, decision 10): every monthly and tuition row of the frozen plan loses the months
 * after the effective date's month (that month is still charged; one-time rows stay), the plan's version moves, one
 * note says so, and the letter rule runs. A place given up before its year's first day loses its one-time rows too, all
 * but the registration fee (the owner, Q43 A), marked as the months are. The enrolment is locked by the status update;
 * the plan is locked here, the order collectPayment takes, before anything is written.
 */
async function untickAfter(
  tx: Tx,
  actorId: string,
  e: { id: string; feePlanId: string },
  date: string,
  reason: string | null,
) {
  const year = await lockPlan(tx, e.feePlanId);
  if (!year) return;
  const keep = monthsTo(date, year.startDate);
  // in the last billed month or later every month is still charged: nothing to untick, so no version, note or letter
  if (!(billedMonths(year.termMonths) & ~keep)) return;
  const once =
    date < year.startDate
      ? await tx
          .update(feePlanLine)
          .set({ isRemoved: true, untickedMask: 0 })
          .where(
            and(
              eq(feePlanLine.feePlanId, e.feePlanId),
              eq(feePlanLine.chargeBasis, "one_time"),
              eq(feePlanLine.isRemoved, false),
              or(isNull(feePlanLine.feeTypeId), notInArray(feePlanLine.feeTypeId, newOnly(tx))),
            ),
          )
          .returning({ id: feePlanLine.id })
      : [];
  await tx
    .update(feePlanLine)
    .set({
      monthMask: sql`${feePlanLine.monthMask} & ${keep}`,
      untickedMask: sql`${feePlanLine.monthMask} & ${~keep}`, // what was taken off, for a return in the same year
    })
    .where(
      and(
        eq(feePlanLine.feePlanId, e.feePlanId),
        sql`${feePlanLine.chargeBasis} <> 'one_time'`,
        ne(feePlanLine.kind, "transport"), // Transportation's: `leaveSchool` has taken them off
      ),
    );
  const month = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const what = [
    keep === 0 ? "all months unticked" : `months after ${month} unticked`,
    once.length > 0 && "one-time fees taken off",
  ]
    .filter(Boolean)
    .join(", ");
  await recordPlanChange(tx, actorId, e, `Withdrawn from ${formatDate(date)}: ${what}`, reason);
}

/**
 * A return's fee effect (C3, the owner's Q8): the months the withdrawal took off are charged again from the month of
 * return on, with each line's own figures; a month unticked by hand stays off. The one-time fees it took off are charged
 * again whole. Payments, refunds and credit notes stay as they are. Then as a withdrawal: the version, one note, and
 * the letter, re-priced whatever was paid.
 */
async function tickFrom(
  tx: Tx,
  actorId: string,
  e: { id: string; feePlanId: string },
  date: string,
  reason: string | null,
) {
  const year = await lockPlan(tx, e.feePlanId);
  if (!year) return;
  const { mask } = joinTicks(date, year);
  const off = and(eq(feePlanLine.feePlanId, e.feePlanId), isNotNull(feePlanLine.untickedMask));
  const once = await tx
    .update(feePlanLine)
    .set({ isRemoved: false, untickedMask: null })
    .where(and(off, eq(feePlanLine.chargeBasis, "one_time")))
    .returning({ id: feePlanLine.id });
  const [{ taken, again }] = await tx
    .select({
      taken: sql<number>`coalesce(bit_or(${feePlanLine.untickedMask}), 0)::int`,
      again: sql<number>`coalesce(bit_or(${feePlanLine.untickedMask} & ${mask}), 0)::int`,
    })
    .from(feePlanLine)
    .where(off);
  await tx
    .update(feePlanLine)
    .set({
      monthMask: sql`${feePlanLine.monthMask} | (${feePlanLine.untickedMask} & ${mask})`,
      untickedMask: null,
    })
    .where(and(off, ne(feePlanLine.kind, "transport")));
  await backToSchool(tx, actorId, e, date); // the transport lines, once what was taken off has been read
  if (!taken && !once.length) return; // the withdrawal took nothing off: no version, note or letter
  if (!again && !once.length) {
    // back after the last month it took off: the fees stay, but a letter paid on still prices the months away
    await refreshDocuments(tx, e.id, "return");
    return;
  }
  const what = [
    again && `months from ${monthName(bitsOf(again)[0]!, year.startDate)} ticked again`,
    once.length > 0 && "one-time fees charged again",
  ].filter(Boolean);
  await recordPlanChange(tx, actorId, e, `Back from ${formatDate(date)}: ${what.join(", ")}`, reason, "return");
}

/** Why a day of return cannot be, or null: a child comes back between the day they left and the year's last day. */
async function badReturnDay(tx: Tx, id: string, date: string) {
  const [e] = await tx
    .select({ leftOn: enrolment.statusEffectiveDate, lastDay: academicYear.endDate })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(and(eq(enrolment.id, id), eq(enrolment.status, "withdrawn")));
  if (!e) return null; // the update below says what is wrong
  if (date < e.leftOn!) return `They left on ${formatDate(e.leftOn!)}. Choose that day or a later one.`;
  if (date > e.lastDay)
    return `This school year ends on ${formatDate(e.lastDay)}. For a later one, choose Re-register on this page once this year is over.`;
  return null;
}

/**
 * The person's status worked out from their years, and the day it last changed (DR-06, DR-63, DR-71): Active while a
 * place is Approved or Enrolled, else what `ended` says. With no open year and nothing that ended them, as after a year
 * completed by hand, it stays. The only writer of `student.status`.
 */
export async function settleStudent(
  tx: Tx,
  studentId: string,
  on: string,
  ended: "withdrawn" | "alumni" | null = null,
) {
  const to = (await atSchool(tx, [studentId])) ? "active" : ended;
  if (!to) return;
  await tx
    .update(student)
    .set({ status: to, statusOn: on })
    .where(and(eq(student.id, studentId), inArray(student.status, fromsOf(STUDENT_MOVES, to))));
}

/** The child's places still open in the years that start after this one's, at either institution. */
function laterYears(tx: Tx, enrolmentId: string) {
  const own = alias(enrolment, "own");
  const ownYear = alias(academicYear, "own_year");
  return tx
    .select({
      id: enrolment.id,
      feePlanId: enrolment.feePlanId,
      label: academicYear.label,
      yearId: academicYear.id,
      startDate: academicYear.startDate,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(own, and(eq(own.studentId, enrolment.studentId), eq(own.id, enrolmentId)))
    .innerJoin(ownYear, and(eq(ownYear.id, own.academicYearId), gt(academicYear.startDate, ownYear.startDate)))
    .where(inArray(enrolment.status, ["approved", "enrolled"]))
    .orderBy(asc(academicYear.startDate), asc(enrolment.id));
}

/** What leaving does to one year's place. */
async function leaveYear(
  tx: Tx,
  actorId: string,
  e: { id: string; feePlanId: string },
  date: string,
  status: "withdrawn" | "completed",
  reason: string | null,
) {
  await leaveSchool(tx, actorId, e, date, status);
  if (status === "withdrawn") await untickAfter(tx, actorId, e, date, reason);
  await closeRequestsOf(tx, actorId, [e.id]);
}

/**
 * Change status (screen 12, data-model §4): one UPDATE … WHERE version and status allow it, so a double click or a
 * stale page cannot apply twice. Withdrawn unticks the plan's months after its date (a withdrawal refreshes the
 * letter) and withdraws the later years' places the same way, named in `alsoWithdrawn`. Approved is a withdrawn child
 * back in the same year (C3): the same enrolment, number and fee plan, its division given up and the months ticked from
 * its date. The person's status follows the years (`settleStudent`). Next year's place given up alone is the answer
 * "Not coming back" (Y6), and the 10% of a brother or sister follows a place whose year has not begun, and one given
 * back (C2). A child who has left gets the leaving certificate at once (Y10); `certificate` is the place it is for.
 */
export async function changeStatus(
  actorId: string,
  input: ChangeStatusInput,
): Promise<StudentResult & { alsoWithdrawn?: string[]; certificate?: string }> {
  const { id, version, status: to, effectiveDate, reason } = input;
  const back = to === "approved";
  return withActor(actorId, "change_status", async (tx) => {
    // the house's one order (stage 3, decision 8): the years' places, the person and the family, as an approval takes
    // them; this year and the later ones, each with the brothers' and sisters' places whose 10% may follow; for a
    // withdrawal their plans and then all their buses at once
    const [own] = await tx
      .select({ yearId: academicYear.id, startDate: academicYear.startDate })
      .from(enrolment)
      .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
      .where(eq(enrolment.id, id));
    const years = own ? [own, ...(to === "withdrawn" ? await laterYears(tx, id) : [])] : [];
    for (const y of years) await lockPlacesOf(tx, y.yearId);
    const [child] = await tx
      .select({ id: student.id, familyId: student.familyId })
      .from(student)
      .where(inArray(student.id, tx.select({ id: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, id))))
      .for("no key update");
    if (child) await lockFamily(tx, child.familyId);
    // the years before it first, as a family's payment locks them: the certificate may be for one that is over
    if (own && to === "withdrawn")
      await tx
        .select({ id: enrolment.id })
        .from(enrolment)
        .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
        .where(and(eq(enrolment.studentId, child!.id), lt(academicYear.startDate, own.startDate)))
        .orderBy(asc(academicYear.startDate), asc(enrolment.id))
        .for("no key update", { of: enrolment });
    // a sibling who leaves during a year changes nothing of it (requirements §5): only of the years still to begin
    const follows = (y: { startDate: string }) => back || (to === "withdrawn" && y.startDate > effectiveDate);
    if (own && follows(own)) await lockSiblings(tx, child!.id, own.yearId);
    else await tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.id, id)).for("no key update");
    const later = to === "withdrawn" ? await laterYears(tx, id) : [];
    const followed = own ? [own, ...later].filter(follows) : [];
    for (const y of later.filter(follows)) await lockSiblings(tx, child!.id, y.yearId);
    const plans = (await lockYears(tx, id, () => true)) ?? []; // an unknown id is answered below
    if (to === "withdrawn") {
      for (const planId of plans) await lockPlan(tx, planId);
      await lockBusesOf(tx, [id, ...later.map((l) => l.id)], []);
    }
    const badDay = back ? await badReturnDay(tx, id, effectiveDate) : null;
    if (badDay) return fail("invalid", badDay, { effectiveDate: badDay });
    let moved: { studentId: string; feePlanId: string } | undefined;
    try {
      // savepoint: the database's refusal of a child in two years at once must leave the transaction usable
      [moved] = await tx.transaction((sp) =>
        sp
          .update(enrolment)
          .set({
            status: to,
            statusReason: reason,
            statusEffectiveDate: effectiveDate,
            ...(back && { divisionId: null, allocatedBy: null, allocatedAt: null }),
            version: sql`${enrolment.version} + 1`,
          })
          .where(
            and(
              eq(enrolment.id, id),
              eq(enrolment.version, version),
              // an Enrolled child is Approved again only by a grade correction (ADR-023)
              inArray(enrolment.status, choosableFrom(to)),
            ),
          )
          .returning({ studentId: enrolment.studentId, feePlanId: enrolment.feePlanId }),
      );
    } catch (err) {
      if (pgError(err).constraint !== "enrolment_no_overlap") throw err;
      return fail("two_years", "This child is already placed for the same time in another school year.");
    }
    if (moved) {
      if (later.length)
        await tx
          .update(enrolment)
          .set({
            status: "withdrawn",
            statusReason: reason,
            statusEffectiveDate: effectiveDate,
            version: sql`${enrolment.version} + 1`,
          })
          .where(
            inArray(
              enrolment.id,
              later.map((l) => l.id),
            ),
          );
      await settleStudent(tx, moved.studentId, effectiveDate, to === "withdrawn" ? "withdrawn" : null);
      if (to === "approved") {
        await tickFrom(tx, actorId, { id, ...moved }, effectiveDate, reason);
        await placeGivenBack(tx, actorId, id);
      } else {
        // withdrawn or completed: the child has left
        for (const e of [{ id, ...moved }, ...later]) await leaveYear(tx, actorId, e, effectiveDate, to, reason);
        await closeChangesOf(tx, actorId, moved.studentId);
        if (to === "withdrawn") await placeGivenUp(tx, actorId, id, reason!);
      }
      for (const y of followed) await siblingsFollow(tx, actorId, moved.studentId, y.yearId, back);
      const certificate =
        to === "withdrawn" && (await certifyLeaver(tx, moved.studentId, reason!, [id, ...later.map((l) => l.id)]));
      return {
        ok: true,
        ...(later.length > 0 && { alsoWithdrawn: later.map((l) => l.label) }),
        ...(certificate && { certificate }),
      } as const;
    }
    const [cur] = await tx
      .select({ status: enrolment.status, version: enrolment.version })
      .from(enrolment)
      .where(eq(enrolment.id, id));
    if (!cur) return fail("not_found", "This student is not available to you.");
    if (cur.version !== version)
      return fail("stale", "Someone else changed this student since you opened it. Reload the page to see it.");
    const article = /^[AEIOU]/.test(STATUS_LABEL[cur.status]) ? "An" : "A";
    return fail("not_allowed", `${article} ${STATUS_LABEL[cur.status]} student cannot move to ${STATUS_LABEL[to]}.`);
  });
}

/**
 * A section of the student record saved behind the switch (data-model §6 saveUnlocked): the student's `version` guards
 * the child's details and the family's `version` what is the family's, only an office that holds them may
 * (`officeHolds`), the audit entry carries reason "unlock", and every document of the student that prints a changed
 * detail gets a new version (a name, parent or area change: the M8 hand-over).
 */
export async function saveStudentSection<S extends RecordSection>(
  actorId: string,
  enrolmentId: string,
  section: S,
  input: RecordSave[S],
): Promise<StudentResult> {
  return withActor(actorId, "unlock", async (tx) => {
    const { version, familyId, familyVersion, ...d } = input as RecordSave[RecordSection] & {
      familyId?: string;
      familyVersion?: number;
    };
    // the person first, as an approval takes them; then the family, and the years
    const [child] = await tx
      .select({ familyId: student.familyId })
      .from(student)
      .where(
        inArray(
          student.id,
          tx.select({ id: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, enrolmentId)),
        ),
      )
      .for("no key update");
    if (!child) return fail("not_found", "This student is not available to you.");
    const home = await lockFamily(tx, child.familyId);
    // an address change may mark other years: the family's enrolments, in decision 8's order, before anything is read
    if (section === "school")
      await tx
        .select({ id: enrolment.id })
        .from(enrolment)
        .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
        .where(
          inArray(
            enrolment.studentId,
            tx.select({ id: student.id }).from(student).where(eq(student.familyId, home.id)),
          ),
        )
        .orderBy(asc(academicYear.startDate), asc(enrolment.id))
        .for("no key update", { of: enrolment });
    const [e] = await tx
      .select({
        studentId: enrolment.studentId,
        // riding still: after a stop the area is the office's again (gap 17)
        transport: sql<boolean>`${enrolment.transportOptIn} and coalesce(${enrolment.transportUntil} >= ${today()}, true)`,
        optedIn: enrolment.transportOptIn,
        institutionId: enrolment.institutionId,
        areaId: enrolment.areaId,
      })
      .from(enrolment)
      .where(eq(enrolment.id, enrolmentId));
    if (!e) return fail("not_found", "This student is not available to you.");
    const relation = section === "father" || section === "mother" ? (section as "father" | "mother") : null;
    const holdsFamily = async () => officeHolds(await familyChildren(e.studentId, tx), e.institutionId, tx);
    if (!(relation ? await holdsFamily() : await officeHolds([e.studentId], e.institutionId, tx)))
      return fail("not_allowed", relation ? FAMILY_ELSEWHERE : HELD_ELSEWHERE);
    const parent = relation ? (d as Record<string, string | null>) : null;
    if (relation && parent && !parent[`${relation}Name`]) {
      // details without a name cannot be kept (a guardian is a named person): say so rather than drop them
      if (Object.values(parent).some(Boolean)) {
        const message = `Enter the ${relation}'s name, or clear every field to remove ${relation === "father" ? "him" : "her"}`;
        return fail("invalid", message, { [`${relation}Name`]: message });
      }
      // a parent may be removed only while the other one is on record (the form needs one of them)
      const other = relation === "father" ? "mother" : "father";
      const [kept] = await tx
        .select({ id: guardian.id })
        .from(guardian)
        .where(and(eq(guardian.familyId, home.id), eq(guardian.relation, other)));
      if (!kept) {
        const message = "Enter the father or mother's name";
        return fail("invalid", message, { [`${relation}Name`]: message });
      }
    }
    const person = section === "student" ? studentColumns(d as RecordSave["student"]) : {};
    const school = section === "school" ? (d as RecordSave["school"]) : null;
    // the area and the pick-up point are the year's (DR-07); the rest of the section is the person's
    const { pickupPoint, areaId, villaDetails, ...schoolColumns } = school ?? {
      pickupPoint: undefined,
      areaId: undefined,
      villaDetails: undefined,
    };
    const health = section === "health" ? (d as Omit<RecordSave["health"], "version">) : null;
    // with the bus, both are Transportation's (gap 17)
    if (school && e.transport && (areaId !== undefined || pickupPoint)) {
      const message = "This child uses the bus: the area and the pick-up point are changed in Transportation.";
      return fail("invalid", message, { [areaId !== undefined ? "areaId" : "pickupPoint"]: message });
    }
    if (school && !e.transport && !areaId) return fail("invalid", NO_AREA, { areaId: NO_AREA });
    // an area in use of this institution's own list (ADR-048), or the one the child already has
    if (areaId && areaId !== e.areaId) {
      const [own] = await tx
        .select({ id: area.id })
        .from(area)
        .where(and(eq(area.id, areaId), eq(area.institutionId, e.institutionId), eq(area.isActive, true)));
      if (!own) return fail("invalid", NO_AREA, { areaId: NO_AREA });
    }
    const p = (k: string) => parent![`${relation}${k}`] ?? null;
    const change = {
      villaDetails,
      ...(relation && {
        parents: {
          [relation]: p("Name")
            ? {
                fullName: p("Name")!,
                profession: p("Profession"),
                mobile: p("Mobile"),
                whatsapp: p("Whatsapp"),
                email: p("Email"),
              }
            : null,
        },
      }),
    };
    // asked before anything is written: the family's part is its own version's, and its own holder's
    if (await familyWouldChange(tx, home, change)) {
      if (!relation && !(await holdsFamily()))
        return fail("not_allowed", FAMILY_ELSEWHERE, { villaDetails: FAMILY_ELSEWHERE });
      // another family too: a child moved since the page was opened must not write over the new one
      if (familyId !== home.id || familyVersion !== home.version) return fail("stale", STALE);
    }
    // a parent is the family's alone: the child's version neither guards the save nor moves with it
    const [saved] = relation
      ? [home]
      : await tx
          .update(student)
          .set({ ...person, ...schoolColumns, ...health, version: sql`${student.version} + 1` })
          .where(
            and(
              eq(student.id, e.studentId),
              eq(student.version, version),
              // in the UPDATE itself: a withdrawal at the same moment does not move the version
              health ? eq(student.status, "active") : undefined,
            ),
          )
          .returning({ id: student.id });
    if (!saved) {
      const [now] = await tx.select({ status: student.status }).from(student).where(eq(student.id, e.studentId));
      if (health && now.status !== "active") return fail("not_allowed", HEALTH_LEFT);
      return fail("stale", STALE);
    }
    if (school && !e.transport)
      await tx
        .update(enrolment)
        .set({ areaId, ...(!e.optedIn && { pickupPoint: null }) })
        .where(eq(enrolment.id, enrolmentId));
    const changed = await saveFamily(tx, home.id, change);
    if (school && villaDetails !== home.villaDetails) await markNewHome(tx, eq(student.familyId, home.id));
    const scope = changed ? inScope.family(home.id, e.institutionId) : inScope.student(e.studentId, e.institutionId);
    await refreshDocumentsIn(tx, scope, "change");
    return { ok: true } as const;
  });
}

/** Screen 5's field names → the student's own columns (as `studentFromForm` maps them). */
const studentColumns = ({ studentName, ...rest }: Omit<RecordSave["student"], "version">) => ({
  fullName: studentName,
  ...rest,
  emiratesId: rest.emiratesId ?? null,
  emiratesIdValidTo: rest.emiratesIdValidTo ?? null,
  whatsapp: rest.whatsapp ?? null,
});

/** Screen 12's Export, recorded in export_log like every staff export (standards §1.6). */
export async function exportStudents(user: AuthUser, f: StudentFilters, format: ExportFormat = "csv"): Promise<Buffer> {
  const list = await studentsExport(user, f);
  const file = await renderList(format, list);
  await withActor(user.id, "export", (tx) =>
    tx
      .insert(exportLog)
      .values({ actorUserId: user.id, what: "students_csv", filters: { ...f, format }, rowCount: list.rows.length }),
  );
  return file;
}

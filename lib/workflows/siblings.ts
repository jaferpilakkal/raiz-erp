// The 10% follows the brother or sister (C2, DR-18; Q7, Q22): whenever a child's place in a year is made, given up or
// given back, the other children's discount of that year is looked at again, at either institution.
import { and, asc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { changeSummary } from "@/lib/applications/fee-plan";
import { siblingIds } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { loadPlan } from "@/lib/db/fee-plan";
import { academicYear, application, discount, enrolment, feePlan, student } from "@/lib/db/schema";
import { computeFeePlan, SIBLING_DISCOUNT } from "@/lib/fees";
import { firstName } from "@/lib/families/labels";
import { formatYear } from "@/lib/format";
import { recordPlanChange } from "./collection/fees";
import { syncSiblingDiscount } from "./fees";
import type { Form } from "./form";
import { OPEN_STATUSES } from "./transitions";

const PLACED = ["approved", "enrolled"] as const;
/** The year of this name at any institution, as `placedIn` compares them. */
const sameName = (yearId: string) =>
  sql`${academicYear.label} = (select label from academic_year where id = ${yearId}::uuid)`;

/**
 * One approval, withdrawal or return at a time in the years of this name, at both institutions: brothers and sisters may
 * be of two families, and of two approvals side by side neither would see the other's place. Taken before the number,
 * the student and the family.
 */
export const lockPlacesOf = (tx: Tx, yearId: string) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('places:' || (select label from academic_year where id = ${yearId}::uuid)))`,
  );

/**
 * A brother or sister with a place in that year, whose place came first; `approvedBy` is who gave it. `named`: one the
 * office verified on a form that has no place yet.
 */
async function siblingPlaced(tx: Tx, studentId: string, yearId: string, named?: string | null) {
  const [s] = await tx
    .select({ id: student.id, name: student.fullName, approvedBy: enrolment.approvedBy })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(
      and(
        inArray(enrolment.status, [...PLACED]),
        sameName(yearId),
        sql`(${student.id} in (${siblingIds(sql`${studentId}::uuid`)}) or ${student.id} = ${named ?? null}::uuid)`,
      ),
    )
    .orderBy(asc(enrolment.approvedAt), asc(enrolment.id))
    .limit(1);
  return s;
}

/** The places of that year whose child is `who`, locked before their plans, as a payment locks them. */
const lockPlaces = (tx: Tx, yearId: string, who: SQL) =>
  tx
    .select({
      id: enrolment.id,
      studentId: enrolment.studentId,
      feePlanId: enrolment.feePlanId,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
      gradeId: enrolment.gradeId,
      applicationId: enrolment.applicationId,
      yearLabel: academicYear.label,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(and(inArray(enrolment.status, [...PLACED]), sameName(yearId), who))
    .orderBy(asc(enrolment.id))
    .for("no key update", { of: enrolment });
type Placed = Awaited<ReturnType<typeof lockPlaces>>[number];

/** The children a place of this one matters to: itself, its family, and one whose form it was verified on. */
const among = (studentId: string) => {
  const me = sql`${studentId}::uuid`;
  return sql`(${enrolment.studentId} = ${me} or ${me} in (${siblingIds(sql`${enrolment.studentId}`)}))`;
};

/**
 * For a save that goes on to lock the child's places and buses: the child's own place of that year and the brothers'
 * and sisters' in one go, by id, as an allocation of several children takes them.
 */
export const lockSiblings = (tx: Tx, studentId: string, yearId: string) => lockPlaces(tx, yearId, among(studentId));

/**
 * One child's 10% in a year they have a place in, once a brother's or sister's place was made (`made`: on, when the form
 * claimed it and nobody said "Not eligible") or given up (off, when no other one has a place). The system's own fee note
 * says why, and the letter follows the house's rule: it is priced again until the first payment. `own`: the place just
 * made; the sibling its form names may have given up while its approval waited for the family.
 */
async function settlePlace(tx: Tx, actorId: string, e: Placed, made: boolean, own: boolean) {
  await tx.select({ id: feePlan.id }).from(feePlan).where(eq(feePlan.id, e.feePlanId)).for("update");
  const read = () =>
    loadPlan(tx, { ...e, admissionType: "new", transportOptIn: false, areaId: "" }, { structure: false });
  const before = await read();
  if (!before.plan?.frozenAt) return;
  const has = before.discounts.some((d) => d.kind === "sibling");
  const sib = await siblingPlaced(tx, e.studentId, e.academicYearId);
  const [a] = e.applicationId ? await tx.select().from(application).where(eq(application.id, e.applicationId)) : [];
  // the office verified it once, or the child had it the year before and answered (Y4)
  const claimed = a && (a.siblingVerdict === "verified" || (a.studentId && a.siblingClaimed && !a.siblingVerdict));
  const given = made && !has && sib && claimed;
  // one checked by hand names nobody, so its own approval never takes it off
  const lost = has && !sib && (!made || (own && a?.siblingStudentId));
  if (!given && !lost) return;
  if (sib) {
    await tx.insert(discount).values({
      feePlanId: e.feePlanId,
      kind: "sibling",
      name: SIBLING_DISCOUNT.name,
      percent: SIBLING_DISCOUNT.percent,
      flatAmount: SIBLING_DISCOUNT.flat,
      createdBy: actorId,
    });
  } else await tx.delete(discount).where(and(eq(discount.feePlanId, e.feePlanId), eq(discount.kind, "sibling")));
  const why = sib
    ? `Sibling discount given: ${firstName(sib.name)} has a place for ${formatYear(e.yearLabel)}`
    : `Sibling discount taken off: no brother or sister has a place for ${formatYear(e.yearLabel)}`;
  const moved = changeSummary(computeFeePlan(before.input!), computeFeePlan((await read()).input!));
  await recordPlanChange(tx, actorId, e, [why, moved].filter(Boolean).join(" · "), null);
}

/**
 * An answer that waits, the same way: verified by itself once a brother or sister has a place in its year, and to be
 * looked at again once none has. `by`: the member of staff it is recorded under; for an answer just sent, by a parent,
 * whoever approved that place.
 */
export async function settleAnswer(tx: Tx, a: Form, made = true, by?: string) {
  if (!a.studentId || !a.siblingClaimed || a.siblingVerdict !== (made ? null : "verified")) return;
  const sib = await siblingPlaced(tx, a.studentId, a.academicYearId, a.siblingStudentId);
  const staff = by ?? sib?.approvedBy;
  if (!staff || made !== !!sib) return;
  await tx
    .update(application)
    .set(
      sib
        ? {
            siblingVerdict: "verified",
            siblingStudentId: sib.id,
            siblingVerifiedBy: staff,
            siblingVerifiedAt: new Date(),
          }
        : // whose brother or sister it is stays: of another family, nothing else says so when they come back
          { siblingVerdict: null, siblingVerifiedBy: null, siblingVerifiedAt: null },
    )
    .where(eq(application.id, a.id));
  await syncSiblingDiscount(tx, staff, a, !!sib);
}

/**
 * A child's place in a year was made or given back (`made`), or given up: the brothers' and sisters' places of that
 * year, and their answers that wait for it. The child's own place too: an approval that ran beside a brother's may have
 * missed it. The caller holds the year's places (`lockPlacesOf`), so two brothers never settle at once.
 */
export async function siblingsFollow(tx: Tx, actorId: string, studentId: string, yearId: string, made: boolean) {
  const places = await lockPlaces(tx, yearId, among(studentId));
  for (const e of places) await settlePlace(tx, actorId, e, made, e.studentId === studentId);
  const answers = await tx
    .select({ a: application })
    .from(application)
    .innerJoin(academicYear, eq(academicYear.id, application.academicYearId))
    .where(
      and(
        isNotNull(application.studentId),
        eq(application.siblingClaimed, true),
        inArray(application.status, [...OPEN_STATUSES]),
        sameName(yearId),
        sql`(${studentId}::uuid in (${siblingIds(sql`${application.studentId}`)}) or ${application.siblingStudentId} = ${studentId}::uuid)`,
      ),
    )
    .orderBy(asc(application.id))
    // one being approved now holds its form and waits for this save: its own approval settles it
    .for("update", { of: application, skipLocked: true });
  for (const { a } of answers) await settleAnswer(tx, a, made, actorId);
}

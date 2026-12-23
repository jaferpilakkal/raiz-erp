// A child's year as Transportation reads it (R2, R3): the enrolment's transport facts beside the plan's bus months.
import { and, asc, eq, gt, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { stamp } from "@/lib/books/seen";
import { db, type Db, type Tx } from "@/lib/db/client";
import { keptYear, keptYearColumns } from "@/lib/db/fee-plan";
import {
  academicYear,
  area,
  division,
  enrolment,
  feePlan,
  feePlanLine,
  grade,
  institution,
  student,
} from "@/lib/db/schema";
import { billedMonths, type FeeYear } from "@/lib/fees/terms";
import { usesOn } from "@/lib/transport/months";
import type { RideYear } from "@/lib/transport/places";

/** The children `where` names who use transport or not, each with the lines their bus is billed by. */
export async function transportChildren(where: SQL | undefined, q: Db | Tx = db()) {
  const rows = await q
    .select({
      id: enrolment.id,
      studentId: student.id,
      name: student.fullName,
      admissionNo: student.admissionNo,
      family: { mobile: student.mobile, whatsapp: student.whatsapp },
      institutionId: enrolment.institutionId,
      institutionName: institution.name,
      academicYearId: enrolment.academicYearId,
      yearLabel: academicYear.label,
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
      yearTerms: academicYear.termMonths,
      status: enrolment.status,
      /** The leaving day of a year that has ended; an open year keeps the date of a return here. */
      statusDate: enrolment.statusEffectiveDate,
      approvedAt: enrolment.approvedAt,
      gradeId: grade.id,
      gradeName: grade.name,
      gradeSequence: grade.sequence,
      divisionId: division.id,
      divisionName: division.name,
      uses: enrolment.transportOptIn,
      until: enrolment.transportUntil,
      areaId: enrolment.areaId,
      areaName: area.name,
      pickupPoint: enrolment.pickupPoint,
      pinLat: enrolment.pinLat,
      pinLng: enrolment.pinLng,
      pinPlacedAt: enrolment.pinPlacedAt,
      pinVerifiedAt: enrolment.pinVerifiedAt,
      feePlanId: enrolment.feePlanId,
      planVersion: feePlan.version,
      ...keptYearColumns,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(feePlan, and(eq(feePlan.id, enrolment.feePlanId), isNotNull(feePlan.frozenAt)))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(area, eq(area.id, enrolment.areaId))
    .where(where)
    .orderBy(asc(sql`lower(${student.fullName})`), asc(student.admissionNo));
  if (!rows.length) return [];
  const lines = await q
    .select({
      feePlanId: feePlanLine.feePlanId,
      areaId: feePlanLine.areaId,
      areaName: area.name,
      amount: feePlanLine.amount,
      monthMask: feePlanLine.monthMask,
      monthAmounts: feePlanLine.monthAmounts,
      isRemoved: feePlanLine.isRemoved,
    })
    .from(feePlanLine)
    .innerJoin(area, eq(area.id, feePlanLine.areaId))
    .where(
      and(
        eq(feePlanLine.kind, "transport"),
        inArray(
          feePlanLine.feePlanId,
          rows.map((r) => r.feePlanId),
        ),
      ),
    )
    .orderBy(asc(feePlanLine.sortOrder));
  return rows.map(({ monthsFrom, termMonths, yearTerms, ...r }) => {
    // the ticks count from the plan's own year (ADR-050)
    const year: FeeYear = keptYear({ monthsFrom, termMonths });
    const own = lines.filter((l) => l.feePlanId === r.feePlanId).map((l) => ({ ...l, areaId: l.areaId! }));
    const billed = own.filter((l) => !l.isRemoved && l.monthMask & billedMonths(year.termMonths));
    return {
      ...r,
      /** The months of the year the plan was frozen with, to its own last day. */
      year: { ...year, endDate: r.endDate } satisfies RideYear,
      ownYear: { startDate: r.startDate, endDate: r.endDate, termMonths: yearTerms } satisfies RideYear,
      lines: billed,
      /** The months the bus is billed: a child rides in those. */
      ticks: billed.reduce((mask, l) => mask | l.monthMask, 0) & billedMonths(year.termMonths),
      /** Why the child cannot be placed: nobody rides unbilled by accident (gap 6). */
      unbilled: billed.length
        ? null
        : own.length
          ? "No transport month is billed"
          : r.areaName
            ? `No transport fee: ${r.areaName} had no price`
            : "No transport fee",
    };
  });
}
export type TransportChild = Awaited<ReturnType<typeof transportChildren>>[number];

type Phones = { mobile: string | null; whatsapp: string | null };

/**
 * The parent a coordinator calls, on a child's page and on the bus's list: the father, else the mother, whoever has a
 * number; else the family's own (the form asks for that one, a parent's is optional).
 */
export function parentToCall(
  guardians: readonly (Phones & { relation: string; fullName: string | null })[],
  family: Phones,
) {
  const named = ["father", "mother"].flatMap((r) => guardians.find((p) => p.relation === r) ?? []);
  const parent = named.find((p) => p.mobile || p.whatsapp) ?? named[0];
  const phones = parent?.mobile || parent?.whatsapp ? parent : family;
  return { name: parent?.fullName ?? null, mobile: phones.mobile, whatsapp: phones.whatsapp };
}

export function whatsappHref({ mobile, whatsapp }: Phones) {
  const number = whatsapp || mobile;
  return number ? `https://wa.me/${number.replace(/\D/g, "")}` : null;
}
/** What a change of this child's transport is opened with: a save from an older one would undo what came between. */
export const childStamp = (c: TransportChild) =>
  stamp([c.planVersion, c.uses, c.until, c.areaId, c.pickupPoint, c.status]);

/** The pin a Verify window showed, with the point it stands for: nobody verifies what they did not see. */
export const pinStamp = (c: TransportChild) => stamp([c.pinLat, c.pinLng, c.pinPlacedAt, c.areaId, c.pickupPoint]);

/** Whether a place stands where the child's live pin does: one still at an older point has the older pin. */
export const atPin = (p: Pick<TransportChild, "areaId" | "pickupPoint" | "pinLat" | "pinLng">, c: TransportChild) =>
  p.areaId === c.areaId && p.pickupPoint === c.pickupPoint && p.pinLat === c.pinLat && p.pinLng === c.pinLng;

export { usesOn };

/**
 * For the lists only: a child withdrawn with a date still to come rides until then (stage 4, gap 20). Every save asks
 * `usesOn` and the status, and stays refused.
 */
export const listedOn = (c: TransportChild, day: string) =>
  usesOn(
    (c.status === "withdrawn" || c.status === "completed") && c.statusDate && c.statusDate >= day
      ? { ...c, status: "enrolled" }
      : c,
    day,
  );

export const transportChild = async (enrolmentId: string, q: Db | Tx = db()) =>
  (await transportChildren(eq(enrolment.id, enrolmentId), q))[0] ?? null;

/** The child's next approved year, if there is one. A save holds its enrolment and plan locked. */
export async function nextYearOf(tx: Db | Tx, c: Pick<TransportChild, "studentId" | "startDate">) {
  const [r] = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(
      and(
        eq(enrolment.studentId, c.studentId),
        gt(academicYear.startDate, c.startDate),
        inArray(enrolment.status, ["approved", "enrolled"]),
      ),
    )
    .orderBy(asc(academicYear.startDate))
    .limit(1);
  return r ? transportChild(r.id, tx) : null;
}

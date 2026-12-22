// Parents' transport requests (R8). The page checks the reader.
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { keptYear, keptYearColumns } from "@/lib/db/fee-plan";
import { area, enrolment, feePlan, student, transportRequest } from "@/lib/db/schema";

/** An institution's requests: to answer, the longest waiting first; answered, the newest first. */
export async function transportRequests(institutionId: string) {
  const rows = await db()
    .select({
      id: transportRequest.id,
      enrolmentId: transportRequest.enrolmentId,
      name: student.fullName,
      kind: transportRequest.kind,
      months: transportRequest.months,
      areaId: transportRequest.areaId,
      areaName: area.name,
      pickupPoint: transportRequest.pickupPoint,
      note: transportRequest.note,
      askedAt: transportRequest.askedAt,
      outcome: transportRequest.outcome,
      answerReason: transportRequest.answerReason,
      ...keptYearColumns,
    })
    .from(transportRequest)
    .innerJoin(enrolment, eq(enrolment.id, transportRequest.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
    .leftJoin(area, eq(area.id, transportRequest.areaId))
    .where(eq(transportRequest.institutionId, institutionId))
    .orderBy(desc(transportRequest.answeredAt), asc(transportRequest.askedAt), asc(transportRequest.id));
  const all = rows.map(({ monthsFrom, termMonths, ...r }) => ({ ...r, year: keptYear({ monthsFrom, termMonths }) }));
  return { waiting: all.filter((r) => !r.outcome), answered: all.filter((r) => r.outcome) };
}
export type TransportRequestRow = Awaited<ReturnType<typeof transportRequests>>["waiting"][number];

/** A request's institution; null for an unknown one. */
export async function requestInstitution(id: string): Promise<string | null> {
  const [r] = await db()
    .select({ id: transportRequest.institutionId })
    .from(transportRequest)
    .where(eq(transportRequest.id, id));
  return r?.id ?? null;
}

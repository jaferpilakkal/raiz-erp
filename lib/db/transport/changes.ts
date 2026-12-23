// What the windows of R3 and R4 offer before a change that moves fees. The pages check the reader.
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { matchesStudent } from "@/lib/applications/find";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { area, enrolment, feePlanLine, transportRate } from "@/lib/db/schema";
import { openingYears } from "@/lib/db/years";
import type { BusLine } from "@/lib/transport/change";
import { transportChildren, usesOn, type TransportChild } from "./child";
import { routesFor, type RouteChoice } from "./places";

/** Every transport line of the plan, those taken off too: what `transportChange` works on. */
export async function busLinesOf(feePlanId: string): Promise<BusLine[]> {
  const rows = await db()
    .select({
      areaId: feePlanLine.areaId,
      amount: feePlanLine.amount,
      monthMask: feePlanLine.monthMask,
      monthAmounts: feePlanLine.monthAmounts,
      skippedMask: feePlanLine.skippedMask,
      isRemoved: feePlanLine.isRemoved,
    })
    .from(feePlanLine)
    .where(and(eq(feePlanLine.feePlanId, feePlanId), eq(feePlanLine.kind, "transport")))
    .orderBy(asc(feePlanLine.sortOrder));
  return rows.map((r) => ({ ...r, areaId: r.areaId! }));
}

/** `monthly` null: the area the child has now, which has no price any more and can only stay. */
export type AreaChoice = { id: string; name: string; monthly: number | null; routes: RouteChoice[] };

/** The institution's areas with this school year's price, and the child's own; `monthly` null as `AreaChoice`'s. */
export const pricedAreas = (c: TransportChild) =>
  db()
    .select({ id: area.id, name: area.name, monthly: transportRate.monthlyFee })
    .from(area)
    .leftJoin(transportRate, and(eq(transportRate.areaId, area.id), eq(transportRate.academicYearId, c.academicYearId)))
    .where(
      and(
        eq(area.institutionId, c.institutionId),
        c.areaId ? or(eq(area.isActive, true), eq(area.id, c.areaId)) : eq(area.isActive, true),
      ),
    )
    .orderBy(asc(sql`lower(${area.name})`));

/** The areas with a price this school year, and the child's own, each with its routes and their seats until `to`. */
export async function areaChoices(c: TransportChild, to: string, now = today()): Promise<AreaChoice[]> {
  const rows = await pricedAreas(c);
  const from = now > c.startDate ? now : c.startDate;
  return Promise.all(
    rows
      .filter((r) => r.monthly !== null || r.id === c.areaId)
      .map(async (r) => ({
        ...r,
        routes: await routesFor({ institutionId: c.institutionId, areaId: r.id, from, to, except: c.id }),
      })),
  );
}

/** Add student (R4): the children of the opening year who do not use transport, are not billed for it, or stop soon. */
export async function addable(institutionId: string, now = today()) {
  const [year] = await openingYears([institutionId], now);
  if (!year) return [];
  const all = await transportChildren(
    and(
      eq(enrolment.institutionId, institutionId),
      eq(enrolment.academicYearId, year.id),
      inArray(enrolment.status, ["approved", "enrolled"]),
    ),
  );
  return all.filter((c) => !usesOn(c, now) || c.unbilled || c.until);
}

export const found = <C extends { name: string; admissionNo: string | null }>(children: C[], q: string) =>
  q.trim() ? children.filter((c) => matchesStudent(q, c)) : [];

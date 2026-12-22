// Fictional children who ride a bus, and the buses and routes they ride (stage 3).
import { asc, eq, inArray, sql } from "drizzle-orm";
import { vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import {
  academicYear,
  area,
  bus,
  busCrew,
  busCrewTurn,
  busInstitution,
  busPlace,
  busPosition,
  busRoute,
  busRouteArea,
  document,
  enrolment,
  feePlan,
  feePlanLine,
  transportNote,
  transportRate,
  transportRequest,
  tuitionRate,
} from "@/lib/db/schema";
import { childStamp, transportChild } from "@/lib/db/transport/child";
import { withActor } from "@/lib/db/with-actor";
import type { BooksResult } from "@/lib/workflows/books/run";
import * as changes from "@/lib/workflows/transport/changes";
import { collectInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { frozenPlan } from "@/tests/factories";
import { ADMIN, cleanBooks, pupil, SUPER, testBooks, yearAt } from "./books";
import { gradeId, OFFICER } from "./forms";
import { authUserFor } from "./users";

/** Every month the year of `pupil` bills: April to June and September to March. */
export const ALL_MONTHS = 0b111 | (0b1111 << 5) | (0b111 << 9);

export const addBus = async (institutionIds: string[], over: Partial<typeof bus.$inferInsert> = {}) => {
  const [made] = await db()
    .insert(bus)
    .values({ number: "Bus 1", plate: crypto.randomUUID(), seats: 22, addedBy: SUPER, ...over })
    .returning({ id: bus.id });
  await db()
    .insert(busInstitution)
    .values(institutionIds.map((institutionId) => ({ busId: made!.id, institutionId })));
  return made!.id;
};

export const addRoute = async (
  institutionId: string,
  busId: string,
  areaIds: string[],
  over: Partial<typeof busRoute.$inferInsert> = {},
) => {
  const [made] = await db()
    .insert(busRoute)
    .values({ institutionId, busId, name: crypto.randomUUID(), addedBy: SUPER, ...over })
    .returning({ id: busRoute.id });
  await db()
    .insert(busRouteArea)
    .values(areaIds.map((areaId) => ({ routeId: made!.id, institutionId, areaId })));
  return made!.id;
};

type Rider = { name?: string; yearId?: string; ticks?: number; billed?: boolean; pickupPoint?: string };
/** An approved pupil without a division who uses transport from that area, billed for `ticks` unless `billed` is false. */
export async function rider(institutionId: string, areaId: string, over: Rider = {}) {
  const { name, yearId, ticks = ALL_MONTHS, billed = true, pickupPoint = "Example gate" } = over;
  const id = await pupil(institutionId, name, yearId);
  await withActor(SUPER, "test", async (tx) => {
    const [e] = await tx
      .update(enrolment)
      .set({ transportOptIn: true, areaId, pickupPoint })
      .where(eq(enrolment.id, id))
      .returning({ feePlanId: enrolment.feePlanId });
    if (billed)
      await tx.insert(feePlanLine).values({
        feePlanId: e!.feePlanId,
        kind: "transport",
        label: "Transport",
        chargeBasis: "monthly",
        amount: 300,
        standardAmount: 300,
        sortOrder: 9,
        monthMask: ticks,
        areaId,
      });
  });
  return id;
}

/** What a place must never move: the fee plan and its lines, the enrolment and the documents. */
export async function untouched(enrolmentIds: string[]) {
  const enrolments = await db().select().from(enrolment).where(inArray(enrolment.id, enrolmentIds)).orderBy(asc(enrolment.id)); // prettier-ignore
  const plans = enrolments.map((e) => e.feePlanId);
  return {
    enrolments,
    plans: await db().select().from(feePlan).where(inArray(feePlan.id, plans)).orderBy(asc(feePlan.id)),
    lines: await db().select().from(feePlanLine).where(inArray(feePlanLine.feePlanId, plans)).orderBy(asc(feePlanLine.id)), // prettier-ignore
    documents: await db().select().from(document).where(inArray(document.enrolmentId, enrolmentIds)).orderBy(asc(document.id)), // prettier-ignore
  };
}

export const withdrawn = { status: "withdrawn", statusReason: "Left", statusEffectiveDate: "2027-05-01" } as const;

/** A child's place rows as kept, the earliest first. */
export const placeRows = (enrolmentId: string) =>
  db()
    .select()
    .from(busPlace)
    .where(eq(busPlace.enrolmentId, enrolmentId))
    .orderBy(asc(busPlace.firstDay), asc(busPlace.addedAt), asc(busPlace.id));

export const notesOf = (enrolmentId: string) =>
  db()
    .select({ summary: transportNote.summary, reason: transportNote.reason })
    .from(transportNote)
    .where(eq(transportNote.enrolmentId, enrolmentId))
    .orderBy(asc(transportNote.createdAt));

/** Places, their notes and the switch's log of these institutions' children; never deleted by the app, so with the
 * triggers off. Run before `cleanBooks`, which would leave them behind. */
export async function cleanPlaces(institutionIds: string[]) {
  if (!institutionIds.length) return;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const pupils = tx.select({ id: enrolment.id }).from(enrolment).where(inArray(enrolment.institutionId, institutionIds)); // prettier-ignore
    await tx.delete(transportNote).where(inArray(transportNote.enrolmentId, pupils));
    await tx.delete(transportRequest).where(inArray(transportRequest.institutionId, institutionIds));
    await tx.delete(busPlace).where(inArray(busPlace.institutionId, institutionIds));
    await tx.execute(sql`delete from unlock_event where ${inArray(sql`record_id`, pupils)}`);
  });
}

/** `cleanPlaces`, and these institutions' routes and buses. */
export async function cleanRiders(institutionIds: string[]) {
  if (!institutionIds.length) return;
  await cleanPlaces(institutionIds);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const buses = (
      await tx
        .select({ id: busInstitution.busId })
        .from(busInstitution)
        .where(inArray(busInstitution.institutionId, institutionIds))
    ).map((r) => r.id);
    await tx.delete(busRouteArea).where(inArray(busRouteArea.institutionId, institutionIds));
    await tx.delete(busRoute).where(inArray(busRoute.institutionId, institutionIds));
    if (!buses.length) return;
    await tx.delete(busPosition).where(inArray(busPosition.busId, buses));
    const crew = await tx.delete(busCrewTurn).where(inArray(busCrewTurn.busId, buses)).returning({ id: busCrewTurn.crewId }); // prettier-ignore
    if (crew.length) await tx.delete(busCrew).where(inArray(busCrew.id, crew.map((c) => c.id))); // prettier-ignore
    await tx.delete(busInstitution).where(inArray(busInstitution.busId, buses));
    await tx.delete(bus).where(inArray(bus.id, buses));
  });
}

// A school of its own with two April years and priced areas, for the changes that move fees (tasks 4.2 to 4.9).

export const clock = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
export const coordinator = (...institutionIds: string[]) =>
  authUserFor(OFFICER, "transport_coordinator", ...institutionIds);

export type Prices = Record<string, number>;
export const THIS_YEAR: Prices = { Baniyas: 300, "Al Wathba": 380, Mussafah: 500 };
export const NEXT_YEAR: Prices = { Baniyas: 350, "Al Wathba": 420, Mussafah: 550 };
export type School = Awaited<ReturnType<typeof school>>;

/** `testBooks` with its 2027–2028 and 2028–2029, both open on the form, each pricing the areas and Grade 7. */
export async function school(name: string, now: Prices = THIS_YEAR, later: Prices = NEXT_YEAR) {
  const { id } = await testBooks(name, null);
  const year = await yearAt(id, { openOnForm: true });
  const next = await yearAt(id, { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31", openOnForm: true }); // prettier-ignore
  const own = await db().select().from(area).where(eq(area.institutionId, id));
  const areas: Record<string, string> = Object.fromEntries(own.map((a) => [a.name, a.id]));
  const gradeIdHere = await gradeId("GRADE-7", id);
  const [{ programId }] = await db().execute<{ programId: string }>(
    sql`select program_id as "programId" from grade where id = ${gradeIdHere}`,
  );
  await withActor(SUPER, "test", async (tx) => {
    for (const [academicYearId, prices] of [
      [year, now],
      [next, later],
    ] as const) {
      await tx.insert(tuitionRate).values({ institutionId: id, academicYearId, programId, gradeId: gradeIdHere, annualNew: 9000, annualRereg: 9000 }); // prettier-ignore
      for (const [areaName, monthlyFee] of Object.entries(prices)) {
        if (!areas[areaName]) {
          const [made] = await tx.insert(area).values({ institutionId: id, name: areaName }).returning({ id: area.id }); // prettier-ignore
          areas[areaName] = made!.id;
        }
        await tx.insert(transportRate).values({ institutionId: id, academicYearId, areaId: areas[areaName]!, monthlyFee }); // prettier-ignore
      }
    }
  });
  return { id, year, next, areas };
}

type Again = { areaId: string; monthly?: number; transport?: boolean; pickupPoint?: string };
/** The same child approved for the school's next year (of this or another institution), billed every month unless without transport. */
export async function nextYear(enrolmentId: string, at: School, over: Again) {
  const { areaId, monthly = 350, transport = true, pickupPoint = "Example gate" } = over;
  const [was] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
  const [year] = await db().select().from(academicYear).where(eq(academicYear.id, at.next));
  const gradeIdHere = await gradeId("GRADE-7", at.id);
  return withActor(SUPER, "test", async (tx) => {
    const where = { institutionId: at.id, academicYearId: at.next, gradeId: gradeIdHere, admissionType: "re_registration" as const }; // prettier-ignore
    const [fp] = await tx
      .insert(feePlan)
      .values({ ...where, ...frozenPlan(year!) })
      .returning({ id: feePlan.id });
    await tx.insert(feePlanLine).values({
      feePlanId: fp!.id,
      kind: "tuition",
      label: "Tuition fee",
      chargeBasis: "termly",
      amount: 9000,
      standardAmount: 9000,
      sortOrder: 0,
      monthMask: ALL_MONTHS,
    });
    if (transport)
      await tx.insert(feePlanLine).values({
        feePlanId: fp!.id,
        kind: "transport",
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: monthly,
        standardAmount: monthly,
        sortOrder: 9,
        monthMask: ALL_MONTHS,
        areaId,
      });
    const [e] = await tx
      .insert(enrolment)
      .values({
        ...where,
        studentId: was!.studentId,
        programId: sql`(select program_id from grade where id = ${gradeIdHere})`,
        admissionDate: year!.startDate,
        feePlanId: fp!.id,
        status: "approved",
        transportOptIn: transport,
        areaId,
        pickupPoint,
      })
      .returning({ id: enrolment.id });
    return e!.id;
  });
}

/** A payment through the real workflow, made on `day`. */
export const payOn = async (enrolmentId: string, amount: number, day: string) => {
  const input = collectInput.parse({ enrolmentId, amount, mode: "cash", reference: "", receivedOn: day });
  const r = await collectPayment(ADMIN, input, day, new Date(`${day}T08:00:00Z`));
  if (!r.ok) throw new Error(r.code);
  return r;
};

/** The plan's transport lines in the order they came: each area's months and price. */
export const busLinesOf = async (enrolmentId: string) =>
  (
    await db().execute<{ areaId: string; monthMask: number; amount: number }>(sql`
      select l.area_id as "areaId", l.month_mask as "monthMask", l.amount from fee_plan_line l
      join enrolment e on e.fee_plan_id = l.fee_plan_id
      where e.id = ${enrolmentId} and l.kind = 'transport' order by l.sort_order`)
  ).map((l) => ({ ...l }));

/** Everything these schools hold, the forms sent to them too. */
export async function cleanSchools(ids: string[]) {
  if (!ids.length) return;
  await cleanRiders(ids);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    for (const id of ids) {
      const pupils = sql`(select id from enrolment where institution_id = ${id})`;
      await tx.execute(sql`delete from fee_change_note where enrolment_id in ${pupils}`);
      await tx.execute(sql`delete from guardian where student_id in (select student_id from enrolment where institution_id = ${id})`); // prettier-ignore
      await tx.execute(sql`delete from email_send where enrolment_id in ${pupils} or application_id in (select id from application where institution_id = ${id})`); // prettier-ignore
      for (const t of ["transport_rate", "tuition_rate"])
        await tx.execute(sql`delete from ${sql.identifier(t)} where institution_id = ${id}`);
    }
  });
  await cleanBooks(ids);
}

/** What a window of this child's transport page would be opened with now. */
export const seenNow = async (id: string) => {
  const c = await transportChild(id);
  return c ? childStamp(c) : "";
};
/** A change as its window posts it: opened just before the save, unless the test gives what it was opened with. */
const opened =
  <I extends { enrolmentId: string; seen: string }>(save: (who: AuthUser, input: I) => Promise<BooksResult>) =>
  async (who: AuthUser, input: Omit<I, "seen"> & { seen?: string }) =>
    save(who, { ...input, seen: input.seen ?? (await seenNow(input.enrolmentId)) } as I);
export const changeArea = opened(changes.changeArea);
export const stopTransport = opened(changes.stopTransport);
export const skipMonths = opened(changes.skipMonths);
export const addToTransport = opened(changes.addToTransport);

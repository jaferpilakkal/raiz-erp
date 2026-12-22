// Fictional children who ride a bus, and the buses and routes they ride (stage 3).
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  bus,
  busInstitution,
  busPlace,
  busRoute,
  busRouteArea,
  document,
  enrolment,
  feePlan,
  feePlanLine,
  transportNote,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { pupil, SUPER } from "./books";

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
    await tx.delete(busInstitution).where(inArray(busInstitution.busId, buses));
    await tx.delete(bus).where(inArray(bus.id, buses));
  });
}

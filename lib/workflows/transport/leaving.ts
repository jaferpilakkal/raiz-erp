// What other portals' changes do to a child's transport (stage 3, tasks 4.6 and 4.8; DR-68): a withdrawal, a completed
// year, a return, and a corrected admission date. The caller holds the enrolment; the plan is locked next, then the
// buses in id order (decision 8).
import { and, asc, eq, gte, isNull, or } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { busPlace, busRoute, enrolment } from "@/lib/db/schema";
import { transportChild } from "@/lib/db/transport/child";
import { placesOf } from "@/lib/db/transport/places";
import { billedMonths, joinTicks, monthsTo } from "@/lib/fees/terms";
import { startDay } from "@/lib/transport/places";
import { lockPlan, moveForLeaving } from "@/lib/workflows/collection/transport";
import { lockBuses } from "./lock";
import { endPlaces, note } from "./places";
import { closeTransportRequestsOf } from "./requests";

type Leaver = { id: string; feePlanId: string };

/** Using transport on a day (decision 3); the status is the caller's matter. */
async function uses(tx: Tx, enrolmentId: string, day: string) {
  const [e] = await tx
    .select({ optIn: enrolment.transportOptIn, until: enrolment.transportUntil })
    .from(enrolment)
    .where(eq(enrolment.id, enrolmentId));
  return !!e?.optIn && (e.until === null || e.until >= day);
}

/**
 * The child's places end the day before `from`, under their buses' lock, and one not begun by then is cancelled. The
 * places are read as they are kept: the lists' own reader already leaves out a child who has left. Returns the route of
 * the first place that was live on `on`.
 */
async function freeSeat(tx: Tx, enrolmentId: string, from: string, on = from) {
  const live = await tx
    .select({ busId: busRoute.busId, route: busRoute.name })
    .from(busPlace)
    .innerJoin(busRoute, eq(busRoute.id, busPlace.routeId))
    .where(
      and(
        eq(busPlace.enrolmentId, enrolmentId),
        isNull(busPlace.cancelledAt),
        or(isNull(busPlace.lastDay), gte(busPlace.lastDay, on)),
      ),
    )
    .orderBy(asc(busPlace.firstDay));
  if (!live.length) return null;
  await lockBuses(tx, [...new Set(live.map((p) => p.busId))]);
  await endPlaces(tx, enrolmentId, from);
  return live[0]!.route;
}

/**
 * A withdrawal or a completed year on `date`: a waiting request is closed and the place's last day is that day. A
 * withdrawal also takes the transport months after it off, when a billed month is after it; the version, the fees' note
 * and the letter are the caller's.
 */
export async function leaveSchool(tx: Tx, actorId: string, e: Leaver, date: string, status: "withdrawn" | "completed") {
  await closeTransportRequestsOf(tx, actorId, [e.id]);
  const year = await lockPlan(tx, e.feePlanId);
  if (year && status === "withdrawn") {
    const keep = monthsTo(date, year.startDate);
    if (billedMonths(year.termMonths) & ~keep) await moveForLeaving(tx, e.feePlanId, { keep });
  }
  const next = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
  const route = await freeSeat(tx, e.id, next, date);
  if (status === "withdrawn" && (await uses(tx, e.id, date)))
    await note(tx, { id: actorId }, [e.id], route ? `Left the school: off the ${route} route` : "Left the school");
}

/** A return on `date`: the months the withdrawal took off are charged again from then, and the child has no place. */
export async function backToSchool(tx: Tx, actorId: string, e: Leaver, date: string) {
  const year = await lockPlan(tx, e.feePlanId);
  if (year) await moveForLeaving(tx, e.feePlanId, { back: joinTicks(date, year).mask });
  await freeSeat(tx, e.id, date);
  if (await uses(tx, e.id, date)) await note(tx, { id: actorId }, [e.id], "Back at the school: a place is needed");
}

/**
 * The bus months moved from `was`: a place that has not begun, and that starts before the child is billed or on the day
 * the old months gave, takes the new first day. Call it after the lines are written.
 */
export async function followStart(tx: Tx, enrolmentId: string, was: number, now = today()) {
  const c = await transportChild(enrolmentId, tx);
  if (!c?.ticks) return;
  const [start, old] = [startDay(c.year, c.ticks, now), startDay(c.year, was, now)];
  const off = (await placesOf([enrolmentId], tx)).filter(
    (p) => p.firstDay > now && p.firstDay !== start && (p.firstDay < start || p.firstDay === old),
  );
  if (!off.length) return;
  await lockBuses(tx, [...new Set(off.map((p) => p.busId))]);
  for (const p of off)
    await tx
      .update(busPlace)
      .set(start > p.lastDay ? { cancelledAt: new Date() } : { firstDay: start })
      .where(eq(busPlace.id, p.id));
}

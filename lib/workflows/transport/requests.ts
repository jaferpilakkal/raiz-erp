// Parents' transport requests (R8; stage 3, decision 10): the only writer of `transport_request`. Accepting one runs the
// coordinator's own change, in the same transaction that ends the request. Lock order: the child's enrolments and plans
// first, then the request, then the buses.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { enrolment, transportRequest } from "@/lib/db/schema";
import { transportChild } from "@/lib/db/transport/child";
import { billedMonths, bitsOf, monthOf } from "@/lib/fees/terms";
import { addMonths, usesOn } from "@/lib/transport/months";
import { requestChange } from "@/lib/transport/request";
import type { AcceptRequestInput, AskTransportInput, DeclineRequestInput } from "@/lib/validators/transport-requests";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { addChild, openChild, priceOf, skipChild, stopChild } from "./changes";
import { lockYears } from "./lock";

const NOT_THERE = fail("not_found", "This request is not available to you.");
const NO_CHILD = fail("not_found", "This student is not available to you.");
const ENDED = fail("ended", "This request has already been answered.");
const ONE_WAITS = "A transport request for this student is waiting already.";
const NOT_RIDING = fail("not_riding", "This student does not use transport now.");
const NO_MONTH = fail("no_month", "That month cannot be changed any more. Choose again.");
const NOTHING = fail("nothing_left", "Nothing is left to change. Decline the request.");
const ONE_A_DAY = {
  bus_place_one: "Someone else saved this since you opened it. Reload the page to see their changes.",
};

const ended = (actorId: string | null, outcome: "accepted" | "declined" | "closed" | "taken_back") => ({
  outcome,
  answeredBy: actorId,
  answeredAt: sql`now()`,
});

// No screen calls these two yet, and they check no right: the parent's action of stage 4 authorizes the child.

/** A parent asks to start, stop or skip (Parents). What could not be accepted today is refused. */
export async function askTransport(actorId: string, input: AskTransportInput): Promise<BooksResult> {
  const { enrolmentId, kind, months, note } = input;
  return run(
    actorId,
    "transport",
    async (tx) => {
      if (!(await lockYears(tx, enrolmentId, () => true))) return NO_CHILD;
      const c = await transportChild(enrolmentId, tx);
      const now = today();
      if (!c || (c.status !== "approved" && c.status !== "enrolled") || now > c.endDate)
        return fail("not_here", "This student is not at the school this year.");
      // one for each child, whichever year it is for (gap 16)
      const [waiting] = await tx
        .select({ id: transportRequest.id })
        .from(transportRequest)
        .innerJoin(enrolment, eq(enrolment.id, transportRequest.enrolmentId))
        .where(and(eq(enrolment.studentId, c.studentId), isNull(transportRequest.outcome)))
        .limit(1);
      if (waiting) return fail("one_waits", ONE_WAITS);

      const areaId = input.kind === "start" ? input.areaId : null;
      const change = requestChange({ kind, months, areaId }, c, now);
      if (kind === "start") {
        if (!addMonths(c, now)) return fail("rides", "This student uses transport already.");
        if (change?.months !== months) return NO_MONTH;
        if ((await priceOf(tx, { ...c, now }, areaId!)) === null)
          return fail("no_price", "That area has no price for this school year.");
      } else {
        if (!usesOn(c, now) || c.unbilled) return NOT_RIDING;
        if (!change) return NO_MONTH;
        if (kind === "skip") {
          if (change.months !== months) return NO_MONTH;
          if (!(c.ticks & ~months))
            return fail("none_left", "Leave at least one month on. For none at all, ask to stop transport.");
        } else {
          // every billed month from a coming one on; "never rode" may still name one that has come
          const first = bitsOf(months)[0]!;
          const rest = bitsOf(billedMonths(c.year.termMonths)).filter((b) => b >= first);
          if (months !== rest.reduce((m, b) => m | (1 << b), 0)) return NO_MONTH;
          if (change.kind === "stop" && change.last !== null && first <= monthOf(now, c.year.startDate))
            return NO_MONTH;
        }
      }
      await tx.insert(transportRequest).values({
        enrolmentId,
        institutionId: c.institutionId,
        academicYearId: c.academicYearId,
        kind,
        areaId,
        pickupPoint: input.kind === "start" ? input.pickupPoint : null,
        months,
        note,
        askedBy: actorId,
      });
      return done;
    },
    { transport_request_waiting: ONE_WAITS },
  );
}

/** The parent takes a request back while it waits. */
export async function takeBackTransport(
  actorId: string,
  { requestId, enrolmentId }: { requestId: string; enrolmentId: string },
): Promise<BooksResult> {
  return run(actorId, "transport", async (tx) => {
    if (!(await lockYears(tx, enrolmentId, () => true))) return NOT_THERE;
    const r = await lockRequest(tx, requestId);
    if (r?.enrolmentId !== enrolmentId) return NOT_THERE;
    if (r.outcome) return ENDED;
    await tx.update(transportRequest).set(ended(actorId, "taken_back")).where(eq(transportRequest.id, requestId));
    return done;
  });
}

async function lockRequest(tx: Tx, id: string) {
  const [r] = await tx.select().from(transportRequest).where(eq(transportRequest.id, id)).for("update");
  return r;
}

/** Whose request it is: read before the locks, which begin at the child. */
async function childOf(tx: Tx, requestId: string) {
  const [r] = await tx
    .select({ enrolmentId: transportRequest.enrolmentId })
    .from(transportRequest)
    .where(eq(transportRequest.id, requestId));
  return r?.enrolmentId;
}

/** `months`: those really changed, which the parent's mail names. */
export async function acceptRequest(
  actor: AuthUser,
  input: AcceptRequestInput,
): Promise<{ ok: true; months: number } | Refusal> {
  const { requestId, routeId, fullReason, shown, seen } = input;
  let months = 0;
  const result = await run(
    actor.id,
    "transport",
    async (tx) => {
      const enrolmentId = await childOf(tx, requestId);
      const c = enrolmentId && (await openChild(tx, actor, enrolmentId));
      if (!c) return NOT_THERE;
      const r = (await lockRequest(tx, requestId))!;
      if (r.outcome) return ENDED;
      const change = requestChange(r, c, c.now);
      if (!change) return NOTHING;
      const words = r.note ?? "Asked by the parent";
      const of = { enrolmentId: c.id, shown, seen };
      const changed =
        change.kind === "start"
          ? await addChild(
              tx,
              actor,
              c,
              {
                ...of,
                areaId: r.areaId!,
                pickupPoint: r.pickupPoint!,
                months: change.months,
                routeId,
                reason: fullReason ? `${words} · ${fullReason}` : words,
              },
              fullReason ?? null,
            )
          : change.kind === "stop"
            ? await stopChild(tx, actor, c, { ...of, last: change.last, reason: words })
            : await skipChild(tx, actor, c, { ...of, months: change.on, reason: words });
      if (!changed.ok) return changed; // `run` undoes all of it, and the request waits on
      await tx.update(transportRequest).set(ended(actor.id, "accepted")).where(eq(transportRequest.id, requestId));
      months = change.months;
      return done;
    },
    ONE_A_DAY,
  );
  return result.ok ? { ok: true, months } : result;
}

export async function declineRequest(actor: AuthUser, input: DeclineRequestInput): Promise<BooksResult> {
  const { requestId, reason } = input;
  return run(actor.id, "transport", async (tx) => {
    const may = (institutionId: string) => authorize(actor, "transport.manage", { institutionId }).ok;
    const enrolmentId = await childOf(tx, requestId);
    if (!enrolmentId || !(await lockYears(tx, enrolmentId, may))) return NOT_THERE;
    if ((await lockRequest(tx, requestId))!.outcome) return ENDED;
    await tx
      .update(transportRequest)
      .set({ ...ended(actor.id, "declined"), answerReason: reason })
      .where(eq(transportRequest.id, requestId));
    return done;
  });
}

/** A child who leaves has nothing left to answer: for the save that takes them out, as the leave requests'. */
export async function closeTransportRequestsOf(tx: Tx, actorId: string | null, enrolmentIds: string[]) {
  await tx
    .update(transportRequest)
    .set(ended(actorId, "closed"))
    .where(and(inArray(transportRequest.enrolmentId, enrolmentIds), isNull(transportRequest.outcome)));
}

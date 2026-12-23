// The pick-up pin (C5, DR-57; stage 3, task 7.1): the parent places it, the coordinator verifies it. The live pin is the
// enrolment's; a place keeps a copy, so one left behind by a new pick-up point still has the pin it had (decision 4).
// That a new area or point takes the verification off is the database's (`enrolment_pin_unverify`), whoever writes it.
import { and, eq, gte, isNull, or, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { busPlace, enrolment } from "@/lib/db/schema";
import { pinStamp, transportChild, usesOn } from "@/lib/db/transport/child";
import { listDay } from "@/lib/transport/places";
import type { PinInput, VerifyPinInput } from "@/lib/validators/transport-places";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { lockBusesOf, lockYears } from "./lock";
import { note } from "./places";

const NOT_THERE = fail("not_found", "This student is not available to you.");

// No screen calls this yet, and it checks no right: the parent's action of stage 4 authorizes the child.

/** A parent places or moves the pin of a child of this year or the next, on their places now and to come too. */
export async function placePin(actorId: string, { enrolmentId, lat, lng }: PinInput): Promise<BooksResult> {
  return run(actorId, "transport", async (tx) => {
    if (!(await lockYears(tx, enrolmentId, () => true))) return NOT_THERE;
    const c = await transportChild(enrolmentId, tx);
    const now = today();
    if (!c || (c.status !== "approved" && c.status !== "enrolled") || now > c.endDate)
      return fail("not_here", "This student is not at the school this year.");
    // saved as it stood: the school's verification stays, and nothing happened to note
    if (c.pinLat === lat && c.pinLng === lng) return done;
    await tx
      .update(enrolment)
      .set({ pinLat: lat, pinLng: lng, pinPlacedAt: new Date(), pinVerifiedAt: null, pinVerifiedBy: null })
      .where(eq(enrolment.id, enrolmentId));
    await lockBusesOf(tx, [enrolmentId], []);
    // only places at the present point: one that ends for a new point keeps the old pin
    if (c.areaId)
      await tx
        .update(busPlace)
        .set({ pinLat: lat, pinLng: lng })
        .where(
          and(
            eq(busPlace.enrolmentId, enrolmentId),
            isNull(busPlace.cancelledAt),
            or(isNull(busPlace.lastDay), gte(busPlace.lastDay, now)),
            eq(busPlace.areaId, c.areaId),
            sql`${busPlace.pickupPoint} is not distinct from ${c.pickupPoint}`,
          ),
        );
    await note(tx, { id: actorId }, [enrolmentId], "Pick-up pin placed by the parent");
    return done;
  });
}

/** Verify (R3): the pin the coordinator saw, and no other. */
export async function verifyPin(actor: AuthUser, { enrolmentId, seen }: VerifyPinInput): Promise<BooksResult> {
  return run(actor.id, "transport", async (tx) => {
    const may = (institutionId: string) => authorize(actor, "transport.manage", { institutionId }).ok;
    if (!(await lockYears(tx, enrolmentId, may))) return NOT_THERE;
    const c = await transportChild(enrolmentId, tx);
    if (!c || c.pinLat === null) return fail("no_pin", "No pick-up pin has been placed for this student.");
    // the page's own rule: nobody is on the bus, so nobody verifies
    if (!usesOn(c, listDay(c.ownYear, today()))) return fail("not_riding", "This student does not use transport now.");
    if (seen !== pinStamp(c)) return fail("moved", "The pin or the pick-up point changed since you opened it. Look again."); // prettier-ignore
    if (c.pinVerifiedAt) return done; // verified by someone else meanwhile: their name stays
    await tx
      .update(enrolment)
      .set({ pinVerifiedAt: new Date(), pinVerifiedBy: actor.id })
      .where(eq(enrolment.id, enrolmentId));
    await note(tx, actor, [enrolmentId], "Pick-up pin verified");
    return done;
  });
}

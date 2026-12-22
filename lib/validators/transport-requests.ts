import { z } from "zod";
import { mask, pickupPoint, routeId, seen, shown } from "./transport-changes";
import { reason } from "./transport-places";

const asked = { enrolmentId: z.uuid(), months: mask.min(1, "Choose at least one month"), note: reason };

/** "Ask for transport" and the like (Parents, stage 4); `months` as `transport_request` keeps them. */
export const askTransportInput = z.discriminatedUnion("kind", [
  z.object({ ...asked, kind: z.literal("start"), areaId: z.uuid("Choose an area"), pickupPoint }),
  z.object({ ...asked, kind: z.literal("stop") }),
  z.object({ ...asked, kind: z.literal("skip") }),
]);
export type AskTransportInput = z.output<typeof askTransportInput>;

/** Accept (R8): the route of a start, why a full trip takes one more (gap 19), and what the window showed. */
export const acceptRequestInput = z.object({ requestId: z.uuid(), routeId, fullReason: reason, shown, seen });
export type AcceptRequestInput = z.output<typeof acceptRequestInput>;

export const declineRequestInput = z.object({
  requestId: z.uuid(),
  reason: reason.pipe(z.string({ error: "Give a reason for the parent" })),
});
export type DeclineRequestInput = z.output<typeof declineRequestInput>;

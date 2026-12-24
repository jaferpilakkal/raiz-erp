import { z } from "zod";
import { blank } from "./application";

/** Why a full trip takes one more (gap 19). */
export const reason = z.preprocess(blank, z.string().trim().max(500, "The reason is too long").optional());

/** "Place" (R2). The reason is asked for when the trip is full. */
export const placeInput = z.object({
  enrolmentId: z.uuid(),
  routeId: z.uuid("Choose a route"),
  reason,
});
export type PlaceInput = z.output<typeof placeInput>;

const NUMBER = "The number in the order must be 1 or more";
/** Transport behind the switch (R3): another route, another number, or off the bus. */
export const savePlaceInput = z.object({
  enrolmentId: z.uuid(),
  /** "off": off the bus. */
  routeId: z
    .union([z.literal("off"), z.uuid("Choose a route")], { error: "Choose a route" })
    .transform((id) => (id === "off" ? null : id)),
  number: z.preprocess(blank, z.coerce.number({ error: NUMBER }).int(NUMBER).min(1, NUMBER).max(1000, NUMBER).optional()), // prettier-ignore
  reason,
  seen: z.string().max(64),
});
export type SavePlaceInput = z.output<typeof savePlaceInput>;

// a missing one is refused, not read as 0
export const degrees = (max: number) =>
  z.preprocess(blank, z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>().min(-max).max(max)));
/** The pin a parent places on the map (stage 4). */
export const pinInput = z.object({ enrolmentId: z.uuid(), lat: degrees(90), lng: degrees(180) });
export type PinInput = z.output<typeof pinInput>;

/** "Verify" (R3). `seen` is `pinStamp` of what the window showed. */
export const verifyPinInput = z.object({ enrolmentId: z.uuid(), seen: z.string().max(64) });
export type VerifyPinInput = z.output<typeof verifyPinInput>;

/** The pick-up order behind the switch of a bus's list (R6): a number against each child shown, by place. */
export const orderInput = z.object({
  busId: z.uuid(),
  trip: z.union([z.literal(1), z.literal(2)]),
  order: z.record(z.uuid(), z.coerce.number({ error: NUMBER }).int(NUMBER).min(1, NUMBER).max(1000, NUMBER)),
  seen: z.string().max(64),
});
export type OrderInput = z.output<typeof orderInput>;

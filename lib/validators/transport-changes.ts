import { z } from "zod";
import { blank } from "./application";
import { reason } from "./transport-places";

const why = reason.pipe(z.string({ error: "Give a reason" }));
/** A month by its place in the plan's year (`FeeYear`). */
const month = z.coerce.number({ error: "Choose a month" }).int().min(0).max(30);
export const mask = z.coerce
  .number()
  .int()
  .min(0)
  .max(2 ** 31 - 1);
export const pickupPoint = z
  .string({ error: "Give the pick-up and drop point" })
  .trim()
  .min(1, "Give the pick-up and drop point")
  .max(300, "The pick-up and drop point is too long");
export const routeId = z.preprocess(blank, z.uuid("Choose a route").optional()).transform((id) => id ?? null);
/** The difference in dirhams the window showed; the save refuses another one. */
export const shown = z.coerce.number().int();
const enrolmentId = z.uuid();
/** `childStamp` of what the form was opened with. */
export const seen = z.string().max(64);
const areaId = z.uuid("Choose an area");

export const changeAreaInput = z.object({
  enrolmentId,
  areaId,
  pickupPoint,
  from: month,
  routeId,
  reason,
  shown,
  seen,
});
export type ChangeAreaInput = z.output<typeof changeAreaInput>;

export const stopInput = z.object({
  enrolmentId,
  /** "never": the child never rode. */
  last: z.preprocess((v) => (v === "never" ? null : v), month.nullable()),
  reason: why,
  shown,
  seen,
});
export type StopInput = z.output<typeof stopInput>;

export const skipInput = z.object({ enrolmentId, months: mask, reason: why, shown, seen });
export type SkipInput = z.output<typeof skipInput>;

export const addInput = z.object({ enrolmentId, areaId, pickupPoint, months: mask, routeId, reason: why, shown, seen });
export type AddInput = z.output<typeof addInput>;

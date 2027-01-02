import { z } from "zod";
import { blank, day, phone } from "./application";

const name = (what: string, max: number) =>
  z
    .string({ error: `${what} is required` })
    .trim()
    .min(1, `${what} is required`)
    .max(max, `${what} is too long`);
const SEATS = "Seats must be a number from 1 to 100";
const seats = z.coerce.number({ error: SEATS }).int(SEATS).min(1, SEATS).max(100, SEATS);
const institutionIds = z
  .array(z.uuid())
  .min(1, "Choose at least one institution")
  .transform((ids) => [...new Set(ids)]);
const busFields = { institutionIds, number: name("Number", 40), plate: name("Plate", 30), seats };
const seen = z.string().max(64);

/** "Add bus" (R5). Its papers, photos and trip times come on its page. */
export const addBusInput = z.object({
  ...busFields,
  driverName: name("Driver", 120),
  driverMobile: phone,
  supervisorName: name("Supervisor", 120),
  supervisorMobile: phone,
});
export type AddBusInput = z.output<typeof addBusInput>;

/** The Bus record behind the switch (R6). */
export const saveBusInput = z.object({ busId: z.uuid(), ...busFields, seen });
export type SaveBusInput = z.output<typeof saveBusInput>;

/** Driver or Supervisor behind the switch (gap 8): the same person put right, or a new one from a day. */
export const saveCrewInput = z
  .object({
    busId: z.uuid(),
    role: z.enum(["driver", "supervisor"]),
    change: z.enum(["correct", "new"], { error: "Choose Correct the details or A new one" }),
    from: z.preprocess(blank, day.optional()),
    name: name("Name", 120),
    mobile: phone,
    seen,
  })
  .refine((v) => v.change === "correct" || v.from, { path: ["from"], message: "Choose the first day of the new one" });
export type SaveCrewInput = z.output<typeof saveCrewInput>;

const time = z.preprocess(
  blank,
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time like 06:15")
    .optional(),
);
const whole = (from?: string, to?: string) => (!from && !to) || (!!from && !!to && from < to);

/** Trip times behind the switch: each trip has both its times or neither. */
export const tripTimesInput = z
  .object({ busId: z.uuid(), morningFrom: time, morningTo: time, afternoonFrom: time, afternoonTo: time, seen })
  .refine((v) => whole(v.morningFrom, v.morningTo), {
    path: ["morningTo"],
    message: "Give the morning both times, the first one earlier",
  })
  .refine((v) => whole(v.afternoonFrom, v.afternoonTo), {
    path: ["afternoonTo"],
    message: "Give the afternoon both times, the first one earlier",
  });
export type TripTimesInput = z.output<typeof tripTimesInput>;

export const removeBusInput = z.object({ busId: z.uuid() });

/** Students' address (R2), as its file and its print take it. A malformed value narrows nothing, but a key it does
 * not know is refused: a misspelled filter must not list more students than were asked for. */
export const transportListParams = z
  .strictObject({
    institution: z.uuid(),
    grade: z.uuid().optional().catch(undefined),
    division: z.uuid().optional().catch(undefined),
    area: z.uuid().optional().catch(undefined),
    bus: z.uuid().optional().catch(undefined),
    route: z.uuid().optional().catch(undefined),
    tab: z.string().optional().catch(undefined),
    format: z.string().optional().catch(undefined),
  })
  .transform(({ institution, grade, division, area, bus, route, tab }) => ({
    institutionId: institution,
    filter: {
      gradeId: grade,
      divisionId: division,
      areaId: area,
      busId: bus,
      routeId: route,
      unassigned: tab === "unassigned",
    },
  }));

import { z } from "zod";

const id = z.uuid();
/** "" from a select's "Not assigned" option means no class teacher. */
const teacher = z.preprocess((v) => (v === "" ? null : v), id.nullable()).default(null);
const capacity = z.coerce
  .number("Capacity: a whole number")
  .int("Capacity: a whole number")
  .min(1, "Capacity: at least 1")
  .max(999, "Capacity: at most 999");

/** "+ New division" (screen 8): the centre, year and grade come from the pickers, the rest from the form. */
export const newDivisionInput = z.object({
  institutionId: id,
  academicYearId: id,
  gradeId: id,
  name: z.string().trim().min(1, "Enter the division's name").max(40, "Division name: at most 40 characters"),
  capacity,
  classTeacherId: teacher,
});
export type NewDivisionInput = z.input<typeof newDivisionInput>;

/** The division record behind the switch: class teacher and capacity. */
export const divisionInput = z.object({ id, capacity, classTeacherId: teacher });
export type DivisionInput = z.input<typeof divisionInput>;

/** "Move selected to … Allocate": the ticked rows ({ [enrolmentId]: "on" } from the form, or ids from code). */
export const allocateInput = z.object({
  divisionId: id,
  enrolment: z
    .union([z.record(id, z.literal("on")).transform((r) => Object.keys(r)), z.array(id)])
    .default([])
    .transform((ids) => [...new Set(ids)])
    .refine((ids) => ids.length > 0, "Tick the students to allocate first"),
});
export type AllocateInput = z.input<typeof allocateInput>;

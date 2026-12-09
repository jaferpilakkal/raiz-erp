import { z } from "zod";

const id = z.uuid();
/** "" from a select's "Not assigned" option means no class teacher. */
const teacher = z.preprocess((v) => (v === "" ? null : v), id.nullable()).default(null);
const capacity = z.coerce
  .number("Capacity: a whole number")
  .int("Capacity: a whole number")
  .min(1, "Capacity: at least 1")
  .max(999, "Capacity: at most 999");
const name = z.string().trim().min(1, "Enter the division's name").max(40, "Division name: at most 40 characters");

/** "+ New division" (screen 8): the centre, year and grade come from the pickers, the rest from the form. */
export const newDivisionInput = z.object({
  institutionId: id,
  academicYearId: id,
  gradeId: id,
  name,
  capacity,
  classTeacherId: teacher,
});
export type NewDivisionInput = z.input<typeof newDivisionInput>;

/** The division record behind the switch: name, class teacher and capacity (a rename: owner decision, 23 Nov 2026). */
export const divisionInput = z.object({ id, name, capacity, classTeacherId: teacher });
export type DivisionInput = z.input<typeof divisionInput>;

/** "Remove division" on the division record (the owner, 8 Dec 2026). */
export const removeDivisionInput = z.object({ id });
export type RemoveDivisionInput = z.input<typeof removeDivisionInput>;

/** "Move selected to … Allocate": the ticked rows ({ [enrolmentId]: "on" } from the form, or ids from code). */
export const allocateInput = z.object({
  divisionId: z.uuid("Choose a division"), // an Allocation row opens on "Choose…" (Q20 A)
  enrolment: z
    .union([z.record(id, z.literal("on")).transform((r) => Object.keys(r)), z.array(id)])
    .default([])
    .transform((ids) => [...new Set(ids)])
    .refine((ids) => ids.length > 0, "Tick the students to allocate first"),
});
export type AllocateInput = z.input<typeof allocateInput>;

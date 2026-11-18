import { z } from "zod";
import { applicationFields as f, blank, day } from "./application";
import { sectionInputs } from "./review";

const version = z.coerce.number().int().positive().max(2_147_483_647); // the column is an int4

/** Change status (screen 12): the new status, effective date and reason (required for Withdrawn, requirements §4.10). */
export const changeStatusInput = z
  .strictObject({
    id: z.uuid(),
    version,
    status: z.enum(["completed", "withdrawn"], { error: "Choose the new status" }),
    effectiveDate: day,
    reason: z
      .preprocess(blank, z.string().trim().max(1000, "Keep it under 1,000 characters").optional())
      .transform((v) => v ?? null),
  })
  .refine((d) => d.status !== "withdrawn" || d.reason, {
    path: ["reason"],
    message: "Write the reason for the withdrawal",
  });
export type ChangeStatusInput = z.output<typeof changeStatusInput>;

/**
 * The student record (screen 12): screen 5's sections, with the same rules, on the person. Transport is not here: it
 * would change a frozen fee plan, and the officer changes the transport line on the Fees tab (requirements §5).
 */
export const recordInputs = {
  student: sectionInputs.student,
  father: sectionInputs.father,
  mother: sectionInputs.mother,
  school: f
    .pick({
      previousSchool: true,
      completedClass: true,
      schoolCountry: true,
      curriculum: true,
      medicalInfo: true,
      areaId: true,
      villaDetails: true,
      pickupPoint: true,
    })
    .extend({ version })
    .strict(),
};
export type RecordSection = keyof typeof recordInputs;
export type RecordSave = { [K in RecordSection]: z.output<(typeof recordInputs)[K]> };

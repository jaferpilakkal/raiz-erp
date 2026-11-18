import { z } from "zod";
import { blank, day } from "./application";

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

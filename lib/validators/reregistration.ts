import { z } from "zod";
import { day } from "./application";

/** Y2: "Stays in the same grade", with an optional note for the office, or "Moves up". */
export const staysInput = z.object({
  enrolmentId: z.uuid(),
  stays: z.boolean(),
  note: z
    .string()
    .trim()
    .max(300, "Keep the note under 300 characters")
    .transform((n) => n || null)
    .nullish()
    .transform((n) => n ?? null),
});
export type StaysInput = z.output<typeof staysInput>;

/** Y1: the first and the last day of re-registration for an institution's next year. */
export const windowInput = z.object({ institutionId: z.uuid(), opens: day, closes: day });
export type WindowInput = z.output<typeof windowInput>;

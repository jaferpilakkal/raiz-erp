import { z } from "zod";
import { applicationFields as f, blank } from "./application";
import { recordInputs } from "./students";

const version = z.coerce.number().int().positive().max(2_147_483_647); // the column is an int4

export const loginInput = z.strictObject({ version, email: z.string().trim().pipe(f.shape.email) });

export const addChildInput = z.strictObject({
  admissionNo: z.string({ error: "Choose a student from the list." }).trim().min(1).max(20),
});

/** "Ask for a change" (Parents, stage 4), as `family_request` keeps it. */
const ask = z
  .string({ error: "Say what should change" })
  .trim()
  .min(1, "Say what should change")
  .max(1000, "Keep it under 1,000 characters");
export const askChangeInput = z.discriminatedUnion("about", [
  z.object({ familyId: z.uuid(), about: z.literal("contacts"), ask }),
  z.object({ familyId: z.uuid(), about: z.literal("health"), studentId: z.uuid(), ask }),
]);
export type AskChangeInput = z.output<typeof askChangeInput>;

const contacts = f.pick({
  fatherMobile: true,
  fatherWhatsapp: true,
  fatherEmail: true,
  motherMobile: true,
  motherWhatsapp: true,
  motherEmail: true,
  villaDetails: true,
});
const health = recordInputs.health.omit({ version: true });

/** "Save and answer" (P11): the fields of the window, with the rules the student's page saves them by. */
export const answerChangeInput = z.discriminatedUnion("about", [
  contacts
    .partial()
    .required({ villaDetails: true })
    .extend({
      requestId: z.uuid(),
      about: z.literal("contacts"),
      familyVersion: version,
    }),
  health.extend({ requestId: z.uuid(), about: z.literal("health"), studentVersion: version }),
]);
export type AnswerChangeInput = z.output<typeof answerChangeInput>;

export const declineChangeInput = z.strictObject({
  requestId: z.uuid(),
  reason: z
    .preprocess(blank, z.string().trim().max(1000, "Keep it under 1,000 characters").optional())
    .pipe(z.string({ error: "Give a reason for the parent" })),
});
export type DeclineChangeInput = z.output<typeof declineChangeInput>;

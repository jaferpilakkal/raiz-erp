import { z } from "zod";
import type { AnswersPick, AnswerTab } from "@/lib/db/reregistration";
import { applicationFields, blank, day } from "./application";
import { partTokens } from "./documents";
import { formToObject } from "./masters";
import { recordInputs } from "./students";
import { degrees } from "./transport-places";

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

const answerTab = z.enum(["not_answered", "re_registered", "not_coming_back"] satisfies AnswerTab[]);

/** Y5's query string, read the same way by the page and its export. */
export function parseAnswersPick(sp: Record<string, string | string[] | undefined>): AnswersPick {
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  return {
    institutionId: one(sp.institution),
    tab: answerTab.safeParse(sp.tab).data,
    classId: one(sp.class),
    q: one(sp.q),
  };
}

/** Y5: "Remind all" of one institution's list. */
export const remindInput = z.object({ institutionId: z.uuid() });
export type RemindInput = z.output<typeof remindInput>;

const f = applicationFields.shape;
const health = recordInputs.health.shape;
const enrolmentId = z.uuid();
/** "Who said so, and how" (Y5): asked of the office, never of the parent. */
export const saidSo = z
  .string({ error: "Say who said so, and how" })
  .trim()
  .min(1, "Say who said so, and how")
  .max(300, "Keep it under 300 characters");

/**
 * Y4: everything the page shows, changed or not. A WhatsApp left empty is empty here ("same as mobile" is the parent
 * form's), and a pick-up point left empty is the address.
 */
export const reRegisterInput = z
  .object({
    enrolmentId,
    /** The grade and year of a child who left and comes back (Y10), "<grade>.<year>": the office's alone. */
    to: z
      .string()
      .regex(/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/)
      .optional(),
    /** The waiting form's when the page was opened, 0 without one. */
    version: z.coerce.number().int().min(0).max(2_147_483_647),
    email: f.email,
    fatherMobile: f.fatherMobile,
    fatherWhatsapp: f.fatherWhatsapp,
    fatherEmail: f.fatherEmail,
    motherMobile: f.motherMobile,
    motherWhatsapp: f.motherWhatsapp,
    motherEmail: f.motherEmail,
    areaId: f.areaId,
    villaDetails: f.villaDetails,
    transportOptIn: f.transportOptIn,
    pickupPoint: f.pickupPoint,
    pinLat: z.preprocess(blank, degrees(90).optional()),
    pinLng: z.preprocess(blank, degrees(180).optional()),
    healthConditions: health.healthConditions,
    healthAllergies: health.healthAllergies,
    healthMedication: health.healthMedication,
    emiratesId: f.emiratesId,
    emiratesIdValidTo: f.emiratesIdValidTo,
  })
  .superRefine((d, ctx) => {
    if (d.emiratesId && !d.emiratesIdValidTo)
      ctx.addIssue({ code: "custom", path: ["emiratesIdValidTo"], message: "Enter the Emirates ID valid to date" });
  })
  .transform(({ pinLat, pinLng, ...d }) => ({
    ...d,
    pickupPoint: d.transportOptIn ? (d.pickupPoint ?? d.villaDetails) : null,
    /** Placed on the map of this page; a child who does not ride has none. */
    pin: d.transportOptIn && pinLat !== undefined && pinLng !== undefined ? { lat: pinLat, lng: pinLng } : null,
  }));
export type ReRegisterInput = z.output<typeof reRegisterInput>;

/** Y9: what the institution admin decides for a child who waits after the year's end. */
export const leaveInput = z.object({
  enrolmentId,
  reason: z
    .string({ error: "Write the reason" })
    .trim()
    .min(1, "Write the reason")
    .max(300, "Keep the reason under 300 characters"),
});
export type LeaveInput = z.output<typeof leaveInput>;

/** Y3: "Zayd is not coming back?" */
export const notComingInput = z.object({
  enrolmentId,
  reason: z
    .string({ error: "Tell us the reason" })
    .trim()
    .min(1, "Tell us the reason")
    .max(300, "Keep the reason under 300 characters"),
});
export type NotComingInput = z.output<typeof notComingInput>;

/** The page of Y4 as it was sent, by the parent or the office: its answers, a new photo and a new Emirates ID's files. */
export function readAnswer(form: FormData, enrolmentId: string) {
  const input = reRegisterInput.safeParse({ ...formToObject(form), enrolmentId });
  const emiratesId = partTokens.safeParse(form.get("doc.emiratesId") ?? "");
  const issues = [
    ...(input.error?.issues ?? []),
    ...(emiratesId.error?.issues ?? []).map((i) => ({ ...i, path: ["doc.emiratesId"] })),
  ];
  if (!input.success || !emiratesId.success) {
    const fields: Record<string, string> = {};
    for (const i of issues) fields[String(i.path[0])] ??= i.message;
    return { ok: false, error: { code: "invalid", message: "Please check the highlighted fields.", fields } } as const;
  }
  const photo = form.get("photo");
  return {
    ok: true,
    input: input.data,
    emiratesId: emiratesId.data,
    photo: photo instanceof File && photo.size > 0 ? photo : null,
  } as const;
}

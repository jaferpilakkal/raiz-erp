import { z } from "zod";
import { email } from "./application";
import { leaveDates, leaveRange, wholeOrHalf } from "./hr";

const staffId = z.uuid("Choose a staff member"); // the person's id, at whichever institution employs them

/** "Add teacher" (T2): the email is asked only for a person without a login (gap 14). */
export const addTeacherInput = z.object({ institutionId: z.uuid(), staffId, email: email.transform((e) => e?.toLowerCase() ?? null) }); // prettier-ignore
export type AddTeacherInput = z.output<typeof addTeacherInput>;

/** "Take off the list" (T2, T3). */
export const takeOffListInput = z.object({ institutionId: z.uuid(), staffId });
export type TakeOffListInput = z.output<typeof takeOffListInput>;

/** "Add leave" (T4). `acting` is sent only when the form asked for it (a long leave of a class teacher). */
export const teacherLeaveInput = z
  .object({
    institutionId: z.uuid(),
    staffId: z.uuid("Choose a teacher"),
    ...leaveDates,
    acting: z.union([z.uuid("Choose an acting class teacher"), z.literal("")]).optional(),
  })
  .transform(wholeOrHalf)
  .superRefine(leaveRange);
export type TeacherLeaveInput = z.output<typeof teacherLeaveInput>;

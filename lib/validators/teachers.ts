import { z } from "zod";
import { email } from "./application";

const staffId = z.uuid("Choose a staff member"); // the person's id, at whichever institution employs them

/** "Add teacher" (T2): the email is asked only for a person without a login (gap 14). */
export const addTeacherInput = z.object({ institutionId: z.uuid(), staffId, email: email.transform((e) => e?.toLowerCase() ?? null) }); // prettier-ignore
export type AddTeacherInput = z.output<typeof addTeacherInput>;

/** "Take off the list" (T2, T3). */
export const takeOffListInput = z.object({ institutionId: z.uuid(), staffId });
export type TakeOffListInput = z.output<typeof takeOffListInput>;

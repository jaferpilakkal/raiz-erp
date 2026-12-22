import { z } from "zod";
import { email } from "./application";
import { leaveDates, leaveRange, wholeOrHalf } from "./hr";
import { teacherRemarkKind } from "@/lib/db/schema";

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

const remarkKind = z.enum(teacherRemarkKind.enumValues, { error: "Choose Appreciation or Remark" });
const remarkText = z.string({ error: "Text is required" }).trim().min(1, "Text is required").max(2000, "Keep the text under 2000 characters"); // prettier-ignore

/** "Add remark" (T3). The file goes to the workflow beside this, with its name (`RemarkFile`). */
export const addRemarkInput = z.object({ institutionId: z.uuid(), staffId, kind: remarkKind, text: remarkText });
export type AddRemarkInput = z.output<typeof addRemarkInput>;

/** A teacher's remarks behind the switch (gap 10), by remark id; `seen` is `remarksStamp` of what the form showed. */
export const remarksInput = z.object({
  institutionId: z.uuid(),
  staffId,
  seen: z.string().max(64),
  kind: z.record(z.uuid(), remarkKind).default({}),
  text: z.record(z.uuid(), remarkText).default({}),
  gone: z.record(z.uuid(), z.literal("on")).default({}),
});
export type RemarksInput = z.output<typeof remarksInput>;

const inClass = { divisionId: z.uuid(), enrolmentId: z.uuid() };

/** A child as the class teacher's page names them (T7). */
export const studentInClassInput = z.object(inClass);

/** "Add remark" about a student (T7). */
export const addStudentRemarkInput = z.object({ ...inClass, kind: remarkKind, text: remarkText });
export type AddStudentRemarkInput = z.output<typeof addStudentRemarkInput>;

/** A student's remarks behind the switch, as `remarksInput`. */
export const studentRemarksInput = remarksInput.omit({ institutionId: true, staffId: true }).extend(inClass);
export type StudentRemarksInput = z.output<typeof studentRemarksInput>;

import { z } from "zod";
import { day, email } from "./application";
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

const tellReason = z.string().trim().max(300, "Keep the reason under 300 characters");

/** "Record absence" (T9): one day, one or more children of the class. No reason is "Not told". */
export const recordAbsenceInput = z.object({
  divisionId: z.uuid(),
  day,
  enrolmentIds: z.array(z.uuid()).min(1, "Choose at least one student").max(100),
  length: z.enum(["full", "half"], { error: "Choose full day or half day" }),
  reason: tellReason.transform((r) => r || null).nullish(),
});
export type RecordAbsenceInput = z.output<typeof recordAbsenceInput>;

/** A child's absences behind the switch (gap 15): the wrong ones removed; `seen` is `absencesStamp` of the form's. */
export const removeAbsencesInput = z.object({
  ...inClass,
  seen: z.string().max(64),
  gone: z.record(z.uuid(), z.literal("on")).default({}),
});
export type RemoveAbsencesInput = z.output<typeof removeAbsencesInput>;

/** Approve or Reject (T8). */
export const answerRequestInput = z.discriminatedUnion("answer", [
  z.object({ requestId: z.uuid(), answer: z.literal("approve") }),
  z.object({
    requestId: z.uuid(),
    answer: z.literal("reject"),
    reason: z.string({ error: "Reason for the parent is required" }).pipe(tellReason.min(1, "Reason for the parent is required")), // prettier-ignore
  }),
]);
export type AnswerRequestInput = z.output<typeof answerRequestInput>;

/** "Ask for leave": the parent's window (Parents P6) sends it in stage 4; the file goes beside it. */
export const askLeaveInput = z
  .object({
    enrolmentId: z.uuid(),
    length: leaveDates.length,
    from: leaveDates.from,
    to: leaveDates.to,
    reason: z.string({ error: "Reason is required" }).pipe(tellReason.min(1, "Reason is required")),
  })
  .transform(({ length, to, ...d }) => ({ ...d, half: length === "half", to: length === "half" || !to ? d.from : to }))
  .superRefine(leaveRange);
export type AskLeaveInput = z.output<typeof askLeaveInput>;

/** Upload or Replace (T10). The file goes to the workflow beside these. */
export const reportCardInput = z.object({ ...inClass, term: z.literal([1, 2, 3], { error: "Choose a term" }) });
export type ReportCardInput = z.output<typeof reportCardInput>;
export const timetableInput = z.object({ divisionId: z.uuid() });
export type TimetableInput = z.output<typeof timetableInput>;

const circularFields = {
  title: z.string({ error: "Title is required" }).trim().min(1, "Title is required").max(150, "Keep the title under 150 characters"), // prettier-ignore
  // a form sends a new line as two characters, where its box counted one
  text: z
    .string({ error: "Text is required" })
    .transform((t) => t.replaceAll("\r\n", "\n").trim())
    .pipe(z.string().min(1, "Text is required").max(5000, "Keep the text under 5000 characters")),
  scope: z.enum(["all", "grades", "classes"], { error: "Choose who it is for" }).optional(),
  gradeIds: z.array(z.uuid()).max(100).default([]),
  divisionIds: z.array(z.uuid()).max(100).default([]),
  link: z
    .string()
    .trim()
    .max(500, "Keep the link under 500 characters")
    .refine(
      (l) => !l || (/^https?:\/\/\S+$/.test(l) && URL.canParse(l)),
      "Enter a link that starts with https:// or http://",
    )
    .optional()
    .transform((l) => l || null),
};

/** "New circular" (T5). The file goes to the workflow beside this. A teachers' circular is for all of them. */
export const postCircularInput = z
  .object({
    institutionId: z.uuid(),
    readers: z.enum(["parents", "teachers"], { error: "Choose Parents or Teachers" }),
    ...circularFields,
  })
  .superRefine((d, ctx) => {
    if (d.readers !== "parents") return;
    const wrong =
      (!d.scope && "Choose who it is for") ||
      (d.scope === "grades" && !d.gradeIds.length && "Choose at least one grade") ||
      (d.scope === "classes" && !d.divisionIds.length && "Choose at least one class");
    if (wrong) ctx.addIssue({ code: "custom", message: wrong });
  });
export type PostCircularInput = z.output<typeof postCircularInput>;

/** A circular behind the switch; `seen` is `circularStamp` of what the form showed. */
export const saveCircularInput = z.object({
  circularId: z.uuid(),
  seen: z.string().max(64),
  removeFile: z.literal("on").optional(),
  ...circularFields,
});
export type SaveCircularInput = z.output<typeof saveCircularInput>;

export const withdrawCircularInput = z.object({ circularId: z.uuid() });
export type WithdrawCircularInput = z.output<typeof withdrawCircularInput>;

/** "Name an acting teacher" (T1, gap 6): the one field, for a long leave that is there already. */
export const nameActingInput = z.object({
  institutionId: z.uuid(),
  divisionId: z.uuid(),
  leaveId: z.uuid(),
  staffId: z.uuid("Choose an acting class teacher"),
});

"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { classAccess } from "@/lib/db/teachers/classes";
import { teacherProfile } from "@/lib/db/teachers/list";
import { classStudent } from "@/lib/db/teachers/student";
import { refreshDashboards } from "@/lib/portals/refresh";
import { formToObject } from "@/lib/validators/masters";
import {
  addRemarkInput,
  addStudentRemarkInput,
  addTeacherInput,
  nameActingInput,
  remarksInput,
  studentInClassInput,
  studentRemarksInput,
  takeOffListInput,
  teacherLeaveInput,
} from "@/lib/validators/teachers";
import type { StaffResult } from "@/lib/workflows/staff-rules";
import { nameActingTeacher } from "@/lib/workflows/teachers/acting";
import { addTeacherLeave } from "@/lib/workflows/teachers/leave";
import { addTeacher, takeOffList } from "@/lib/workflows/teachers/list";
import { chosenFile, type RemarkFile } from "@/lib/workflows/teachers/files";
import { addRemark, saveRemarks } from "@/lib/workflows/teachers/remarks";
import { addStudentRemark, saveStudentRemarks } from "@/lib/workflows/teachers/student-remarks";
import { recordUnlock } from "@/lib/workflows/unlock";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This person is not available to you." },
};

/** validate → authorize at the institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType<{ institutionId: string }>>(
  schema: S,
  input: unknown,
  workflow: (actor: AuthUser, data: z.output<S>) => Promise<StaffResult>,
  also: Action[] = [],
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue.code === "invalid_format" && issue.path[0] === "institutionId") return NOT_FOUND;
    return { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  const at = { institutionId: parsed.data.institutionId };
  if (!["teachers.manage" as const, ...also].every((action) => authorize(user, action, at).ok)) return NOT_FOUND;
  const result = await workflow(user, parsed.data);
  if (result.ok) {
    revalidatePath("/teachers", "layout");
    revalidatePath("/divisions");
    refreshDashboards();
  }
  return result;
}

export async function addTeacherAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(addTeacherInput, { ...formToObject(form), institutionId }, addTeacher);
}

export async function takeOffListAction(institutionId: string, staffId: string): Promise<ActionResult> {
  return guarded(takeOffListInput, { institutionId, staffId }, takeOffList);
}

/** Add leave (T4, and T3's link): the leave and, for a long leave of a class teacher, who acts, in one save. */
export async function addTeacherLeaveAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), institutionId };
  const r = await guarded(teacherLeaveInput, input, addTeacherLeave, ["leave.enter"]);
  if (r.ok) revalidatePath("/hr/leave"); // HR verifies it there
  return r;
}

/** "Name" (T1, gap 6): who acts for a long leave that is there already. */
export async function nameActingTeacherAction(
  institutionId: string,
  divisionId: string,
  leaveId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), institutionId, divisionId, leaveId };
  return guarded(nameActingInput, input, nameActingTeacher);
}

export async function addRemarkAction(
  institutionId: string,
  staffId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), institutionId, staffId };
  return guarded(addRemarkInput, input, async (actor, data) =>
    addRemark(actor, data, await chosenFile(form.get("file"))),
  );
}

/** The replacement files of the remarks behind the switch, sent as `file.<remark id>`. */
async function replacementsOf(form: FormData) {
  // shortcut: all replacements travel in one request (5 MB limit), so several big ones need a save each
  const files: Record<string, RemarkFile> = {};
  for (const [key, value] of form) {
    const file = key.startsWith("file.") ? await chosenFile(value) : null;
    if (file) files[key.slice("file.".length)] = file;
  }
  return files;
}

export async function saveRemarksAction(institutionId: string, staffId: string, form: FormData): Promise<ActionResult> {
  const input = { ...formToObject(form), institutionId, staffId };
  return guarded(remarksInput, input, async (actor, data) => saveRemarks(actor, data, await replacementsOf(form)));
}

/** The switch on a teacher's remarks: the right its Save checks, for a teacher on this institution's list. */
export async function unlockRemarksAction(institutionId: string, staffId: string): Promise<ActionResult> {
  const parsed = takeOffListInput.safeParse({ institutionId, staffId });
  if (!parsed.success) return NOT_FOUND;
  const user = await requireUser();
  if (!authorize(user, "teachers.manage", { institutionId }).ok) return NOT_FOUND;
  if (!(await teacherProfile(user, institutionId, staffId, today()))) return NOT_FOUND;
  return recordUnlock(user.id, { record: "staff", recordId: staffId, section: "teacher_remarks" });
}

const NO_STUDENT: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This student is not available to you." },
};

/** validate → the class is the actor's as its teacher today and the child in it → one workflow → typed result. */
async function inClass<S extends z.ZodType<{ divisionId: string; enrolmentId: string }>>(
  schema: S,
  input: unknown,
  workflow: (actor: AuthUser, data: z.output<S>) => Promise<ActionResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue.code === "invalid_format" && ["divisionId", "enrolmentId"].includes(String(issue.path[0])))
      return NO_STUDENT;
    return { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const { divisionId, enrolmentId } = parsed.data;
  const user = await requireUser();
  const access = await classAccess(user, divisionId, today());
  if (access?.as !== "teacher" || !authorize(user, "class.teach", access).ok) return NO_STUDENT;
  if (!(await classStudent(divisionId, enrolmentId))) return NO_STUDENT;
  return workflow(user, parsed.data);
}

/** A save about a student that happened: the class's pages show it. */
function shown(result: ActionResult) {
  if (result.ok) revalidatePath("/class", "layout");
  return result;
}

export async function addStudentRemarkAction(
  divisionId: string,
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), divisionId, enrolmentId };
  return inClass(addStudentRemarkInput, input, async (actor, data) =>
    shown(await addStudentRemark(actor, data, await chosenFile(form.get("file")))),
  );
}

export async function saveStudentRemarksAction(
  divisionId: string,
  enrolmentId: string,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), divisionId, enrolmentId };
  return inClass(studentRemarksInput, input, async (actor, data) =>
    shown(await saveStudentRemarks(actor, data, await replacementsOf(form))),
  );
}

/** The switch on a student's remarks: the right its Save checks. */
export async function unlockStudentRemarksAction(divisionId: string, enrolmentId: string): Promise<ActionResult> {
  return inClass(studentInClassInput, { divisionId, enrolmentId }, (actor) =>
    recordUnlock(actor.id, { record: "enrolment", recordId: enrolmentId, section: "student_remarks" }),
  );
}

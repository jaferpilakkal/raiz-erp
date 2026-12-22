import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser, type SessionUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { circularFile } from "@/lib/db/teachers/circulars";
import { reportCardFile, timetableFile } from "@/lib/db/teachers/class-files";
import { classAccess } from "@/lib/db/teachers/classes";
import { remarkFile } from "@/lib/db/teachers/remarks";
import { requestFile } from "@/lib/db/teachers/requests";
import { presentClasses, studentRemarkFile } from "@/lib/db/teachers/student";
import { signedUrl } from "@/lib/documents/read";

/** A teacher's remark (T3, T11): for whoever manages the teachers there and for the teacher it is about. */
async function teacherPath(user: SessionUser, id: string) {
  const r = await remarkFile(id);
  const may = r && (authorize(user, "teachers.manage", r).ok || (user.isActive && r.userId === user.id));
  return may ? r.path : null;
}

/**
 * A student's remark (T7): for the office that opens the student's page, and for the teacher or cover of today of the
 * class the child is in now, at the remark's institution.
 */
async function studentPath(user: SessionUser, id: string) {
  const r = await studentRemarkFile(id);
  if (!r) return null;
  if (authorize(user, "student.unlock.details", r).ok) return r.path;
  for (const divisionId of await presentClasses(r.studentId, r.institutionId))
    if (await classAccess(user, divisionId, today())) return r.path;
  return null;
}

/** A leave request's file (T8): for whoever has the class the child is in now, today. */
async function requestPath(user: SessionUser, id: string) {
  const r = await requestFile(id);
  return r?.divisionId && (await classAccess(user, r.divisionId, today())) ? r.path : null;
}

/** A report card (T7, T10): for whoever has the child's class today, and for the office that opens the student's page. */
async function reportCardPath(user: SessionUser, id: string) {
  const r = await reportCardFile(id);
  if (!r) return null;
  if (authorize(user, "student.unlock.details", r).ok) return r.path;
  return r.divisionId && (await classAccess(user, r.divisionId, today())) ? r.path : null;
}

/** A class's timetable (T6, T10): for whoever has the class today. */
async function timetablePath(user: SessionUser, id: string) {
  const r = await timetableFile(id);
  return r && (await classAccess(user, r.divisionId, today())) ? r.path : null;
}

/**
 * A circular's file (T5, T11): for whoever posts circulars there, also once withdrawn; and for a teacher there while it
 * is a live circular for teachers.
 */
async function circularPath(user: SessionUser, id: string) {
  const r = await circularFile(id);
  if (!r) return null;
  if (authorize(user, "circular.post", r).ok) return r.path;
  const teaches = user.grants.some((g) => g.role === "teacher" && g.institutionId === r.institutionId);
  return user.isActive && teaches && r.readers === "teachers" && !r.withdrawnAt ? r.path : null;
}

const KINDS = new Map([
  ["remark", teacherPath],
  ["student-remark", studentPath],
  ["leave-request", requestPath],
  ["report-card", reportCardPath],
  ["timetable", timetablePath],
  ["circular", circularPath],
]);

/** GET one of the Teachers portal's files: checked as the page that links it. */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { kind, id } = await params;
  const read = z.uuid().safeParse(id).success ? KINDS.get(kind) : undefined;
  const path = read ? await read(user, id) : null;
  const url = path ? await signedUrl("teachers", path, 60) : null;
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}

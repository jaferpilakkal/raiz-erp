import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getFamily, type FamilyUser } from "@/lib/auth/family";
import { db } from "@/lib/db/client";
import { familyScope, familyYear } from "@/lib/db/family/children";
import { student } from "@/lib/db/schema";
import { circularFile, circularsOfEnrolment } from "@/lib/db/teachers/circulars";
import { reportCardFile, timetableFile } from "@/lib/db/teachers/class-files";
import { studentRemarkFile } from "@/lib/db/teachers/student";
import { signedUrl } from "@/lib/documents/read";

// Each asks the family's scope first and returns where the file is, or null.
type File = { bucket: "photos" | "teachers"; path: string | null } | null;

/** A child's photo, by one of their years. */
async function photo(family: FamilyUser, enrolmentId: string): Promise<File> {
  const year = await familyYear(family, enrolmentId);
  if (!year) return null;
  const [s] = await db().select({ path: student.photoPath }).from(student).where(eq(student.id, year.studentId));
  return { bucket: "photos", path: s!.path };
}

async function reportCard(family: FamilyUser, id: string): Promise<File> {
  const r = await reportCardFile(id);
  return r && (await familyYear(family, r.enrolmentId)) ? { bucket: "teachers", path: r.path } : null;
}

/** A class's timetable, while a child is in the class. */
async function timetable(family: FamilyUser, id: string): Promise<File> {
  const r = await timetableFile(id);
  const inIt = r && (await familyScope(family)).some((y) => y.live && y.divisionId === r.divisionId);
  return inIt ? { bucket: "teachers", path: r.path } : null;
}

async function remark(family: FamilyUser, id: string): Promise<File> {
  const r = await studentRemarkFile(id);
  const own =
    r && (await familyScope(family)).some((y) => y.studentId === r.studentId && y.institutionId === r.institutionId);
  return own ? { bucket: "teachers", path: r.path } : null;
}

/** A circular for one of the years in scope: live, for parents, and not posted after that child left. */
async function circular(family: FamilyUser, id: string): Promise<File> {
  const r = await circularFile(id);
  if (!r) return null;
  for (const y of await familyScope(family))
    if (y.institutionId === r.institutionId && (await circularsOfEnrolment(y.enrolmentId)).some((c) => c.id === id))
      return { bucket: "teachers", path: r.path };
  return null;
}

const KINDS = new Map([
  ["photo", photo],
  ["report-card", reportCard],
  ["timetable", timetable],
  ["remark", remark],
  ["circular", circular],
]);

/** GET one of the files a family's pages link: checked by the family's scope, then a fresh signed URL. */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const family = await getFamily();
  if (!family) return new NextResponse(null, { status: 401 });
  const { kind, id } = await params;
  const read = z.uuid().safeParse(id).success ? KINDS.get(kind) : undefined;
  const file = read ? await read(family, id) : null;
  const url = file?.path ? await signedUrl(file.bucket, file.path, 60) : null;
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}

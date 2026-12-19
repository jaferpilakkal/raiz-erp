import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { pickYears } from "@/lib/db/years";
import { exportResponse, parseFormat } from "@/lib/export";
import { parseStudentFilters } from "@/lib/validators/students";
import { exportStudents } from "@/lib/workflows/students";

/** Screen 12 "Export": filters and `format` (csv, xlsx, pdf) from the query string → role check (scope is applied by the query) → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!may(user, "student.unlock.details")) return new NextResponse(null, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { year, ...f } = parseStudentFilters(sp);
  const { yearIds } = await pickYears(user, "student.unlock.details", { ...f, year }, today());
  if (!yearIds.length) return new NextResponse(null, { status: 404 });
  const format = parseFormat(sp.format);
  return exportResponse(await exportStudents(user, { ...f, yearIds }, format), format, "students");
}

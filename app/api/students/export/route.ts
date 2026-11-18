import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { currentYear } from "@/lib/db/applications";
import { parseStudentFilters } from "@/lib/validators/students";
import { exportStudents } from "@/lib/workflows/students";

/** Screen 12 "Export": filters from the query string → role check (scope is applied by the query) → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!can[user.role].has("student.unlock.details")) return new NextResponse(null, { status: 403 });
  const { year, ...f } = parseStudentFilters(Object.fromEntries(req.nextUrl.searchParams));
  const yearId = year ?? (await currentYear())?.id;
  if (!yearId) return new NextResponse(null, { status: 404 });
  const csv = await exportStudents(user, { ...f, yearId });
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="students.csv"',
      "cache-control": "no-store",
    },
  });
}

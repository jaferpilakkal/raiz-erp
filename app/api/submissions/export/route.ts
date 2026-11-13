import { NextResponse, type NextRequest } from "next/server";
import { parseFilters } from "@/lib/applications/filters";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { exportApplications } from "@/lib/workflows/applications";

/** Screen 4 "Export": filters from the query string (zod) → role check (scope is applied by the query) → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!can[user.role].has("application.review")) return new NextResponse(null, { status: 403 });
  const csv = await exportApplications(user, parseFilters(Object.fromEntries(req.nextUrl.searchParams)));
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="submissions.csv"',
      "cache-control": "no-store",
    },
  });
}

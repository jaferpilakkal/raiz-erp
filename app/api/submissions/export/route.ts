import { NextResponse, type NextRequest } from "next/server";
import { applicationsCsv } from "@/lib/applications/export";
import { parseFilters } from "@/lib/applications/filters";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/authz";

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!can[user.role].has("application.review")) return new NextResponse(null, { status: 403 });
  const csv = await applicationsCsv(user, parseFilters(Object.fromEntries(req.nextUrl.searchParams)));
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="submissions.csv"',
      "cache-control": "no-store",
    },
  });
}

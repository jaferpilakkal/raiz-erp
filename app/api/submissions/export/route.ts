import { NextResponse, type NextRequest } from "next/server";
import { parseFilters } from "@/lib/applications/filters";
import { getUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { exportResponse, parseFormat } from "@/lib/export";
import { exportApplications } from "@/lib/workflows/applications";

/** Screen 4 "Export": filters and `format` (csv, xlsx, pdf) from the query string (zod) → role check (scope is applied by the query) → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!may(user, "application.review")) return new NextResponse(null, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const format = parseFormat(sp.format);
  return exportResponse(await exportApplications(user, parseFilters(sp), format), format, "submissions");
}

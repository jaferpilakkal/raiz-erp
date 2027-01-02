import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { exportResponse, parseFormat } from "@/lib/export";
import { transportListParams } from "@/lib/validators/transport";
import { exportTransportStudents } from "@/lib/workflows/transport/export";

/** R2 "Export": the filters and `format` from the query string → the audited export, which checks whose they are. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const parsed = transportListParams.safeParse(sp);
  if (!parsed.success) return new NextResponse(null, { status: 404 });
  const format = parseFormat(sp.format);
  const file = await exportTransportStudents(user, parsed.data.institutionId, parsed.data.filter, format);
  if (!file) return new NextResponse(null, { status: 404 });
  return exportResponse(file, format, "transport-students");
}

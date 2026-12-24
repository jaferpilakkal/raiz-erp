import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { exportResponse, parseFormat } from "@/lib/export";
import { parseAnswersPick } from "@/lib/validators/reregistration";
import { exportAnswers } from "@/lib/workflows/reregistration";

/** Y5 "Export": the open tab's filters and `format` from the query string → role check (institution scope is applied by the query) → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!may(user, "rereg.manage")) return new NextResponse(null, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const format = parseFormat(sp.format);
  const file = await exportAnswers(user, parseAnswersPick(sp), format, today());
  return file ? exportResponse(file, format, "re-registration") : new NextResponse(null, { status: 404 });
}

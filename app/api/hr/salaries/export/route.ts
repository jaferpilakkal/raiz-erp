import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { hrScope } from "@/lib/db/hr/scope";
import { exportResponse, parseFormat } from "@/lib/export";
import { exportSheet } from "@/lib/workflows/hr/export";

/** "Export" of a finalized month's salary sheet (H8) → hr.sheet in that institution → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const asked = sp.get("institution") ?? undefined;
  const scope = await hrScope(user, asked, ["hr.sheet"]);
  // another institution's sheet is refused, never answered with the user's own
  if (!scope || (asked && scope.one.id !== asked)) return new NextResponse(null, { status: 403 });
  const format = parseFormat(sp.get("format") ?? undefined);
  const month = sp.get("month") ?? "";
  const file = await exportSheet(user.id, scope.one, month, format);
  return file ? exportResponse(file, format, `salaries-${month}`) : new NextResponse(null, { status: 404 });
}

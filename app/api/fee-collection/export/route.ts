import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { pickYears } from "@/lib/db/years";
import { exportResponse, parseFormat } from "@/lib/export";
import { parseCollectionFilters } from "@/lib/validators/collection";
import { exportPending } from "@/lib/workflows/collection/export";

/** F1 "Export": the Students list's filters and `format` (csv, xlsx, pdf) from the query string → role check (institution scope is applied by the query) → audited export; the PDF is the call list. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!may(user, "fee.read")) return new NextResponse(null, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { year, ...f } = parseCollectionFilters(sp);
  const { yearIds } = await pickYears(user, "fee.read", { ...f, year }, today());
  if (!yearIds.length) return new NextResponse(null, { status: 404 });
  const format = parseFormat(sp.format);
  return exportResponse(await exportPending(user, { yearIds, ...f }, today(), format), format, "fee-pending");
}

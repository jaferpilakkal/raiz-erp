import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { currentYear, today } from "@/lib/db/applications";
import { parseCollectionFilters } from "@/lib/validators/collection";
import { exportPending } from "@/lib/workflows/collection/export";

/** F1 "Export": the Students list's filters from the query string → role check (institution scope is applied by the query) → audited Pending CSV. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!user.isActive || !can[user.role].has("fee.read")) return new NextResponse(null, { status: 403 });
  const { year, ...f } = parseCollectionFilters(Object.fromEntries(req.nextUrl.searchParams));
  const yearId = year ?? (await currentYear())?.id;
  if (!yearId) return new NextResponse(null, { status: 404 });
  const csv = await exportPending(user, { yearId, ...f }, today());
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="fee-pending.csv"',
      "cache-control": "no-store",
    },
  });
}

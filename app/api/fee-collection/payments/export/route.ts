import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { parsePaymentsFilters } from "@/lib/validators/payments";
import { exportPayments } from "@/lib/workflows/collection/export";

/** F6 "Export CSV": the log's filters from the query string → payment.log check (institution scope is applied by the query) → audited CSV. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!user.isActive || !can[user.role].has("payment.log")) return new NextResponse(null, { status: 403 });
  const csv = await exportPayments(user, parsePaymentsFilters(Object.fromEntries(req.nextUrl.searchParams), today()));
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="payments-log.csv"',
      "cache-control": "no-store",
    },
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { exportResponse, parseFormat } from "@/lib/export";
import { parsePaymentsFilters } from "@/lib/validators/payments";
import { exportPayments } from "@/lib/workflows/collection/export";

/** F6 "Export": the log's filters and `format` (csv, xlsx, pdf) from the query string → payment.log check (institution scope is applied by the query) → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!may(user, "payment.log")) return new NextResponse(null, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const format = parseFormat(sp.format);
  return exportResponse(await exportPayments(user, parsePaymentsFilters(sp, today()), format), format, "payments-log");
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { currentYear, today } from "@/lib/db/applications";
import { exportPending } from "@/lib/workflows/collection/export";

const query = z.object({
  year: z.uuid().optional(),
  institution: z.uuid().optional(),
  grade: z.uuid().optional(),
  division: z.uuid().optional(),
  payment: z.enum(["pending", "paid", "overpaid", "all"]).optional(),
  term: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]))
    .optional(),
});

/** F1 "Export": the Students list's filters from the query string → role check (institution scope is applied by the query) → audited Pending CSV. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!user.isActive || !can[user.role].has("fee.read")) return new NextResponse(null, { status: 403 });
  const q = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success) return new NextResponse(null, { status: 400 });
  const yearId = q.data.year ?? (await currentYear())?.id;
  if (!yearId) return new NextResponse(null, { status: 404 });
  const { institution, grade, division, payment, term } = q.data;
  const csv = await exportPending(
    user,
    { yearId, institutionId: institution, gradeId: grade, divisionId: division, payment, term },
    today(),
  );
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="fee-pending.csv"',
      "cache-control": "no-store",
    },
  });
}

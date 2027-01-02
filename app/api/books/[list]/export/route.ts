import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { reportScope } from "@/lib/db/books/scope";
import { isReport } from "@/lib/books/reports";
import { exportResponse, parseFormat } from "@/lib/export";
import { exportList, exportReport, isBooksList } from "@/lib/workflows/books/export";

/**
 * "Export" on an Accounts list or report: its filters and `format` from the query string → accounts.use in that
 * institution, accounts.manage for a report of all together → audited export.
 */
/** A list keeps its address; its file takes the screen's words (README §5). */
const FILE_NAMES: Record<string, string> = {
  "owed-to-the-school": "other-receivables",
  "owed-by-the-school": "payables",
  book: "ledger",
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ list: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { list } = await params;
  const scope = await reportScope(user, sp.institution);
  const together = isReport(list) && scope?.together;
  // another institution's books are refused, never answered with the user's own
  if (!scope || (sp.institution && scope.one.id !== sp.institution && !together))
    return new NextResponse(null, { status: 403 });
  const format = parseFormat(sp.format);
  const file = isReport(list)
    ? await exportReport(user.id, list, scope.of, sp, today(), format)
    : isBooksList(list) && (await exportList(user.id, list, scope.one, sp, today(), format));
  // a CSV and an .xlsx have no title: the file's name says by which date a profit and loss counts
  const name =
    list === "profit-and-loss"
      ? `${list}-by-${sp.basis === "invoice" ? "invoice" : "payment"}-date`
      : (FILE_NAMES[list] ?? list);
  return file ? exportResponse(file, format, name) : new NextResponse(null, { status: 404 });
}

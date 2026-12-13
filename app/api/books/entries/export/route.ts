import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { booksScope } from "@/lib/db/books/scope";
import { exportResponse, parseFormat } from "@/lib/export";
import { parseEntryFilters } from "@/lib/validators/books";
import { exportEntries } from "@/lib/workflows/books/export";

/** "Export" on Entries (A3): its filters and `format` from the query string → accounts.use in that institution → audited export. */
export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const scope = await booksScope(user, sp.institution);
  // another institution's books are refused, never answered with the user's own
  if (!scope || (sp.institution && scope.one.id !== sp.institution)) return new NextResponse(null, { status: 403 });
  const format = parseFormat(sp.format);
  const file = await exportEntries(user.id, scope.one, parseEntryFilters(sp, today()), today(), format);
  return exportResponse(file, format, "entries");
}

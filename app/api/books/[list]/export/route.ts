import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { booksScope } from "@/lib/db/books/scope";
import { exportResponse, parseFormat } from "@/lib/export";
import { exportList, isBooksList } from "@/lib/workflows/books/export";

/** "Export" on an Accounts list: its filters and `format` from the query string → accounts.use in that institution → audited export. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ list: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const scope = await booksScope(user, sp.institution);
  // another institution's books are refused, never answered with the user's own
  if (!scope || (sp.institution && scope.one.id !== sp.institution)) return new NextResponse(null, { status: 403 });
  const { list } = await params;
  const format = parseFormat(sp.format);
  const file = isBooksList(list) && (await exportList(user.id, list, scope.one, sp, today(), format));
  return file ? exportResponse(file, format, list) : new NextResponse(null, { status: 404 });
}

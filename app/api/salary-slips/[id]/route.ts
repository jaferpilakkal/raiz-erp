import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { slipsOf } from "@/lib/db/hr/salaries";
import { slipsPdf } from "@/lib/documents/read";
import { slipFileName } from "@/lib/documents/slip";

/**
 * GET salary slips as a PDF (H8): one person's line, or every line of a finalized month by its run. `hr.read` in the
 * institution that paid them, or a person their own once it is paid (H12); any other id is the same 404.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const found = z.uuid().safeParse(id).success ? await slipsOf(id) : null;
  const may = found && (authorize(user, "hr.read", found).ok || (user.isActive && found.ownerId === user.id));
  if (!may) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(await slipsPdf(found.slips)), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${slipFileName(found.slips)}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

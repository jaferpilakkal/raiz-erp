import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { cardsPdf, readDivisionCards } from "@/lib/documents/read";

const KIND = { id: "id_card", ot: "ot_card" } as const;

/**
 * GET a division's ID or OT cards as A4 sheets, 8 per page (screen 9's Print buttons): signed-in staff with
 * `document.read` in the division's institution. A malformed or unknown id or kind, another institution's division and
 * a division with no cards are the same 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id, kind } = await params;
  const k = Object.hasOwn(KIND, kind) ? KIND[kind as keyof typeof KIND] : null;
  const sheet = k ? await readDivisionCards(user, id, k) : null;
  if (!sheet?.cards.length) return new NextResponse(null, { status: 404 });
  const label = `${kind.toUpperCase()} cards ${sheet.name}`;
  const pdf = await cardsPdf(sheet.cards, label);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${label.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

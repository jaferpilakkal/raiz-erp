import * as Sentry from "@sentry/nextjs";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { institution } from "@/lib/db/schema";
import { emailAfter } from "@/lib/email/after";
import { bodyOf } from "@/lib/http/body";
import { chargeOf, nomodOf, verify } from "@/lib/nomod";
import { receiveCharge } from "@/lib/workflows/collection/online";

/** An event is a few kilobytes. */
const MAX_BYTES = 65_536;

const answer = (status: number) => new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Nomod's webhook, one address for each institution by its short code in small letters. Public: the signature over the
 * raw body is all it has, checked before anything is read or written. 404 where Nomod is not set up, 400 for a wrong
 * signature, 200 once the event is dealt with or is one Raiz does nothing with. 500 is a fault of ours, the event it
 * cannot read included: Nomod sends it again, and nothing has been written. Nothing of the body is logged.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ institution: string }> }) {
  const code = (await params).institution;
  if (!/^[a-z0-9]{1,10}$/.test(code)) return answer(404);
  const shortCode = code.toUpperCase();
  const account = nomodOf(shortCode);
  if (!account) return answer(404);
  const body = await bodyOf(req, MAX_BYTES);
  if (!body) return answer(413);
  if (!verify(account.secret, req.headers, body)) return answer(400);

  try {
    const event: unknown = JSON.parse(body.toString("utf8"));
    if ((event as { type?: unknown } | null)?.type !== "charge.completed") return answer(200);
    const charge = chargeOf(event);
    if (charge.amountFils <= 0) return answer(200); // nothing was paid
    const [i] = await db().select({ id: institution.id }).from(institution).where(eq(institution.shortCode, shortCode));
    if (!i) return answer(404);
    const receipts = await receiveCharge(i.id, charge);
    emailAfter(
      receipts.map((id) => ({ kind: "receipt" as const, documentIds: [id] })),
      null,
    );
    return answer(200);
  } catch (e) {
    // a parser's message would quote the body; a failed query's parameters are removed by Sentry's own filter
    Sentry.captureException(e instanceof SyntaxError ? new Error(`Nomod webhook of ${shortCode}: not JSON`) : e);
    return answer(500);
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { addressOf } from "@/lib/auth/client-ip";
import { rateLimit } from "@/lib/db/rate-limit";
import { busOfCode } from "@/lib/db/transport/positions";
import { parsePosition } from "@/lib/transport/positions";
import { hashPhoneCode } from "@/lib/workflows/transport/phone";
import { keepPosition } from "@/lib/workflows/transport/positions";

/** A position is some 200 bytes. */
const MAX_BYTES = 4096;
/**
 * A minute's allowance. A live phone sends a few; one back from a dead spot empties its queue one request after the
 * other. The address's is far above a fleet's, since a mobile network gives many phones one address.
 */
const PER_BUS = 600;
const PER_ADDRESS = 1200;

const answer = (status: number) => new NextResponse(null, { status, headers: { "cache-control": "no-store" } });

/** The body as text; null when it is larger than it may be, without reading the rest of it. */
async function bodyOf(req: NextRequest): Promise<string | null> {
  if (!req.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    const chunk: Uint8Array = part.value;
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * What a bus's phone calls (decision 12). Public: its code is all it has, no session and no cookie. A code no bus has,
 * a removed bus and a message that is not a phone's get one same answer. Nothing here is logged: the code is in the
 * message.
 */
async function take(req: NextRequest) {
  if (!(await rateLimit("position-address", addressOf(req.headers), PER_ADDRESS, 60))) return answer(429);
  const body = await bodyOf(req);
  const sent =
    body === null ? null : parsePosition(req.nextUrl.searchParams, body, req.headers.get("content-type"), new Date());
  if (!sent) return answer(404);
  const hash = hashPhoneCode(sent.code);
  const busId = await busOfCode(hash);
  if (!busId) return answer(404);
  // counted by the bus's own code only, so a stranger's guesses never use up a bus's allowance
  if (!(await rateLimit("position-bus", hash, PER_BUS, 60))) return answer(429);
  if (sent.position) await keepPosition(busId, sent.position);
  return answer(200);
}

export { take as GET, take as POST };

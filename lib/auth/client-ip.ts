import { headers } from "next/headers";

/**
 * The caller's address: Vercel's header first, then the first X-Forwarded-For hop.
 * shortcut: trusts these headers because Vercel sets them; on any other host a client can send its own, so
 * revisit (ADR-011) if hosting moves off Vercel.
 */
export async function clientIp(): Promise<string> {
  return addressOf(await headers());
}

/** The same from a route's own request. */
export function addressOf(h: Headers): string {
  return (
    h.get("x-vercel-forwarded-for") || h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown"
  );
}

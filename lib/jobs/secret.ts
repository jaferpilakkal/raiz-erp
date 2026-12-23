// Who may start a run by the clock (ADR-047): the caller that sends `CRON_SECRET`, which Vercel does. None while unset.
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

const digest = (text: string) => createHash("sha256").update(text).digest();

export function fromCron(req: Request): boolean {
  const secret = env().CRON_SECRET;
  const sent = req.headers.get("authorization") ?? "";
  return !!secret && timingSafeEqual(digest(sent), digest(`Bearer ${secret}`));
}

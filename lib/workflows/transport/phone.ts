// The bus's tracking phone (task 8.1; R6). Its code is made here, shown once to whoever made it, and kept as a hash.
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { bus } from "@/lib/db/schema";
import { done, run, type Refusal } from "@/lib/workflows/books/run";
import { lockedBus, NOT_THERE } from "./buses";

/** A code of 128 random bits needs no salt: nobody can guess it, or find it from its hash. */
export const hashPhoneCode = (code: string) => createHash("sha256").update(code).digest("hex");

/** A new code for the bus's one phone; the old one ends with it. */
export async function newPhoneCode(actor: AuthUser, busId: string): Promise<{ ok: true; code: string } | Refusal> {
  const code = randomBytes(16).toString("hex");
  const result = await run(actor.id, "transport", async (tx) => {
    if (!(await lockedBus(tx, actor, busId))) return NOT_THERE;
    await tx
      .update(bus)
      .set({ phoneCodeHash: hashPhoneCode(code), phoneCodeAt: new Date() })
      .where(eq(bus.id, busId));
    return done;
  });
  return result.ok ? { ok: true, code } : result;
}

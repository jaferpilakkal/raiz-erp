// Written warnings (H11, §3.12): the only writer of `staff_warning`. One changes nothing else.
import { and, eq, isNull } from "drizzle-orm";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { warningsOf } from "@/lib/db/hr/appraisals";
import { staffWarning } from "@/lib/db/schema";
import { formatDate } from "@/lib/format";
import type { AddWarningInput, WarningsInput } from "@/lib/validators/hr";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { dropParts } from "@/lib/workflows/uploads";
import { dropFiles, lockStaff, NOT_THERE, STALE, storeFiles } from "./staff";

export const warningsStamp = (rows: Awaited<ReturnType<typeof warningsOf>>) =>
  stamp(rows.map((w) => [w.id, w.givenOn, w.reason]));

export async function addWarning(
  actorId: string,
  { employmentId, givenOn, reason, doc }: AddWarningInput,
): Promise<BooksResult> {
  // the same file for a second warning is the same stored file, which a refusal leaves to the first
  const rows = await db()
    .select({ path: staffWarning.path })
    .from(staffWarning)
    .where(eq(staffWarning.employmentId, employmentId));
  const kept = rows.flatMap((w) => w.path ?? []);
  const stored = await storeFiles(employmentId, doc, kept);
  if (!stored.ok) return stored;
  const saved = await run(actorId, "warning", async (tx) => {
    const m = await lockStaff(tx, employmentId);
    if (!m) return NOT_THERE;
    if (givenOn > today()) return fail("future", "That day is still to come.");
    if (givenOn < m.joinedOn) return fail("before_joining", `They joined on ${formatDate(m.joinedOn)}.`);
    await tx
      .insert(staffWarning)
      .values({ employmentId, givenOn, reason, path: stored.docs[0]?.path, addedBy: actorId });
    return done;
  }).catch(async (e) => {
    await dropFiles(stored.docs, kept);
    throw e;
  });
  if (saved.ok) await dropParts(stored.docs);
  else await dropFiles(stored.docs, kept);
  return saved;
}

/** A person's warnings behind the profile's switch: a date or a reason put right, or one given by mistake removed. */
export function saveWarnings(actorId: string, employmentId: string, input: WarningsInput): Promise<BooksResult> {
  return run(actorId, "unlock", async (tx) => {
    if (!(await lockStaff(tx, employmentId))) return NOT_THERE;
    const own = await warningsOf(employmentId, tx);
    if (input.seen !== warningsStamp(own)) return STALE;
    for (const w of own) {
      const [givenOn, reason, gone] = [input.givenOn[w.id], input.reason[w.id], w.id in input.gone];
      if (!gone && givenOn === w.givenOn && reason === w.reason) continue;
      if (!gone && (!givenOn || !reason)) return STALE;
      if (!gone && givenOn > today()) return fail("future", "That day is still to come.");
      await tx
        .update(staffWarning)
        .set(gone ? { removedAt: new Date() } : { givenOn, reason })
        .where(and(eq(staffWarning.id, w.id), isNull(staffWarning.removedAt)));
    }
    return done;
  });
}

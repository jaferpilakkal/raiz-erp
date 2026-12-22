// Remarks about a teacher (T3): the only writer of `teacher_remark`.
import { eq } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import { teacherOfCentre } from "@/lib/db/hr/staff";
import { staffMember, teacherRemark } from "@/lib/db/schema";
import { remarksOf } from "@/lib/db/teachers/remarks";
import type { AddRemarkInput, RemarksInput } from "@/lib/validators/teachers";
import { done, fail, type BooksResult } from "@/lib/workflows/books/run";
import { changes, saving, STALE, store, storeAll, type RemarkFile } from "./files";

export { remarksStamp, type RemarkFile } from "./files";

const NOT_THERE = fail("not_found", "This person is not available to you.");
const may = (actor: AuthUser, institutionId: string) => authorize(actor, "teachers.manage", { institutionId }).ok;

export async function addRemark(actor: AuthUser, input: AddRemarkInput, file: RemarkFile | null): Promise<BooksResult> {
  const { institutionId, staffId, kind, text } = input;
  if (!may(actor, institutionId)) return NOT_THERE;
  const stored = file && (await store(institutionId, file));
  if (stored && !stored.ok) return stored;
  return saving(actor, stored ? [stored] : [], async (tx) => {
    if (!(await teacherOfCentre(tx, institutionId, staffId))) return NOT_THERE;
    await tx.insert(teacherRemark).values({
      institutionId,
      staffId,
      kind,
      text,
      path: stored?.path,
      fileName: stored?.fileName,
      addedBy: actor.id,
    });
    return done;
  });
}

/**
 * A teacher's remarks behind the switch (gap 10): kind, text or file put right, or one removed. `files` holds the
 * replacements by remark id. The row stays, and so does the old file in storage; the change log says who.
 */
export async function saveRemarks(
  actor: AuthUser,
  input: RemarksInput,
  files: Record<string, RemarkFile> = {},
): Promise<BooksResult> {
  const { institutionId, staffId } = input;
  if (!may(actor, institutionId)) return NOT_THERE;
  const all = await storeAll(institutionId, files, input.gone);
  if (!all.ok) return all;
  return saving(actor, [...all.stored.values()], async (tx) => {
    // two saves of one teacher's remarks queue on the person's row
    await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.id, staffId)).for("no key update");
    if (!(await teacherOfCentre(tx, institutionId, staffId))) return NOT_THERE;
    const changed = changes(actor, await remarksOf(staffId, institutionId, tx), input, all.stored);
    if (!changed) return STALE;
    for (const { id, set } of changed) await tx.update(teacherRemark).set(set).where(eq(teacherRemark.id, id));
    return done;
  });
}

/** A teacher's name in Masters turned out to be a staff record (HR's start, DR-76): its remarks go with it. */
export async function moveRemarks(tx: Tx, from: string, to: string) {
  await tx.update(teacherRemark).set({ staffId: to }).where(eq(teacherRemark.staffId, from));
}

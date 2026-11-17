// Document versions (ADR-008, data-model §6 refreshDocuments): rebuild the snapshot, write a version only when its hash
// moved. Runs inside the caller's transaction, so a document is never out of step with the change that caused it.
import { and, asc, eq, exists, inArray, type SQL } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { latestLetter, letterFacts } from "@/lib/db/documents";
import { document, enrolment } from "@/lib/db/schema";
import { buildLetterSnapshot, contentHash, LETTER_TEMPLATE } from "./letter";

/** The enrolment's letter: v1 at approval, then a new version whenever a printed detail changed. Returns it if written. */
export async function refreshDocuments(tx: Tx, enrolmentId: string) {
  // one refresh per enrolment at a time: two saves must not both write version n + 1
  await tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.id, enrolmentId)).for("update");
  const snapshot = buildLetterSnapshot(await letterFacts(tx, enrolmentId));
  const hash = contentHash(snapshot);
  const last = await latestLetter(tx, enrolmentId);
  if (last?.contentHash === hash) return null;
  const [d] = await tx
    .insert(document)
    .values({
      enrolmentId,
      kind: "admission_letter",
      version: (last?.version ?? 0) + 1,
      snapshot,
      contentHash: hash,
      templateVersion: LETTER_TEMPLATE,
      reason: last ? "change" : "approval",
    })
    .returning({ id: document.id, version: document.version });
  return d;
}

/**
 * After a masters change to something letters print (institution, program, grade, year): refresh every letter in that
 * scope. Only enrolments that already have a letter; carried-over pupils without one get none from a rename.
 * shortcut: one enrolment at a time (a few queries each); fine for a few hundred letters, batch it if a save gets slow.
 */
export async function refreshLetters(tx: Tx, scope: SQL) {
  const hasLetter = tx
    .select({ id: document.id })
    .from(document)
    .where(and(eq(document.enrolmentId, enrolment.id), eq(document.kind, "admission_letter")));
  const rows = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .where(and(scope, exists(hasLetter)))
    .orderBy(asc(enrolment.id));
  for (const r of rows) await refreshDocuments(tx, r.id);
}

export const inScope = {
  student: (id: string) => eq(enrolment.studentId, id),
  institution: (id: string) => eq(enrolment.institutionId, id),
  programs: (ids: string[]) => inArray(enrolment.programId, ids),
  grades: (ids: string[]) => inArray(enrolment.gradeId, ids),
  years: (ids: string[]) => inArray(enrolment.academicYearId, ids),
};

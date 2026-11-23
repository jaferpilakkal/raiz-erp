// Document versions (ADR-008, data-model §6 refreshDocuments): rebuild the snapshots, write a version only when a hash
// moved. Runs inside the caller's transaction, so a document is never out of step with the change that caused it.
import { and, asc, eq, exists, inArray, type SQL } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { cardFacts, latestDocument, letterFacts } from "@/lib/db/documents";
import { document, enrolment } from "@/lib/db/schema";
import { buildIdCard, buildOtCard, CARD_TEMPLATE } from "./cards";
import { buildLetterSnapshot, contentHash, LETTER_TEMPLATE } from "./letter";

type Kind = (typeof document.kind.enumValues)[number];
type Last = Awaited<ReturnType<typeof latestDocument>>;
/** Why a refresh runs: approval writes letter v1; a new photo marks its versions "photo"; anything else is "change". */
export type RefreshReason = "approval" | "change" | "photo";

async function write(
  tx: Tx,
  enrolmentId: string,
  kind: Kind,
  last: Last,
  snapshot: object,
  template: string,
  why: {
    first: "approval" | "allocation";
    later: "change" | "photo";
  },
) {
  const hash = contentHash(snapshot);
  if (last?.contentHash === hash) return null;
  const [d] = await tx
    .insert(document)
    .values({
      enrolmentId,
      kind,
      version: (last?.version ?? 0) + 1,
      snapshot,
      contentHash: hash,
      templateVersion: template,
      reason: last ? why.later : why.first,
    })
    .returning({ id: document.id, version: document.version });
  return d;
}

/**
 * The enrolment's letter and cards, each a new version only when a printed detail changed. The letter is born at
 * approval and refreshed only once it exists (a carried-over pupil has none); the cards are born once the enrolment has
 * a division (allocation, requirements §4.9). Returns the letter's new version, if one was written.
 */
export async function refreshDocuments(tx: Tx, enrolmentId: string, reason: RefreshReason = "change") {
  // one refresh per enrolment at a time: two saves must not both write version n + 1
  await tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.id, enrolmentId)).for("update");
  const later = reason === "photo" ? "photo" : "change";
  const lastLetter = await latestDocument(tx, enrolmentId, "admission_letter");
  const letter =
    reason === "approval" || lastLetter
      ? await write(
          tx,
          enrolmentId,
          "admission_letter",
          lastLetter,
          buildLetterSnapshot(await letterFacts(tx, enrolmentId)),
          LETTER_TEMPLATE,
          { first: "approval", later },
        )
      : null;
  const card = await cardFacts(tx, enrolmentId);
  if (card)
    for (const [kind, build] of [
      ["id_card", buildIdCard],
      ["ot_card", buildOtCard],
    ] as const)
      await write(tx, enrolmentId, kind, await latestDocument(tx, enrolmentId, kind), build(card), CARD_TEMPLATE, {
        first: "allocation",
        later,
      });
  return letter;
}

/**
 * After a change to something documents print (masters names, a student's photo or details): refresh every enrolment
 * in scope that already has a document. shortcut: one enrolment at a time (a few queries each); fine for a few hundred
 * students, batch it if a save gets slow.
 */
export async function refreshDocumentsIn(tx: Tx, scope: SQL, reason: RefreshReason = "change") {
  const hasDocument = tx.select({ id: document.id }).from(document).where(eq(document.enrolmentId, enrolment.id));
  const rows = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .where(and(scope, exists(hasDocument)))
    .orderBy(asc(enrolment.id));
  for (const r of rows) await refreshDocuments(tx, r.id, reason);
}

export const inScope = {
  student: (id: string) => eq(enrolment.studentId, id),
  division: (id: string) => eq(enrolment.divisionId, id),
  institution: (id: string) => eq(enrolment.institutionId, id),
  programs: (ids: string[]) => inArray(enrolment.programId, ids),
  grades: (ids: string[]) => inArray(enrolment.gradeId, ids),
  years: (ids: string[]) => inArray(enrolment.academicYearId, ids),
};

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { sameChild } from "@/lib/applications/admission-no";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { recordOnly } from "@/lib/applications/rereg";
import { supabaseAdmin } from "@/lib/auth/supabase";
import type { Tx } from "@/lib/db/client";
import { numberConflict, placedIn, suggestAdmissionNo, type NumberConflict } from "@/lib/db/review";
import { application, area, feePlan, grade, program, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { processPhoto } from "@/lib/uploads/photo";
import { DOCUMENTS, docColumn, type DocumentParts } from "@/lib/validators/documents";
import type { ConfirmInput } from "@/lib/validators/review";
import { PHOTO_ERROR, photoPathFor } from "./applications";
import { syncSiblingDiscount } from "./fees";
import { lockAdmissionNo, lockForm, pgError } from "./form";
import { answerCorrected } from "./reregistration";
import { APPLICATION_MOVES, fromsOf, OPEN_STATUSES, type ApplicationStatus } from "./transitions";
import { docColumns, dropParts, joinDocuments, removeDocuments, storeDocuments } from "./uploads";

type ReviewError = {
  code:
    | "not_found"
    | "closed"
    | "stale"
    | "status_changed"
    | "invalid"
    | NumberConflict["code"]
    | "sibling_not_found"
    | "sibling_inactive"
    | "sibling_is_self"
    | keyof typeof PHOTO_ERROR
    | "photo_not_stored"
    | "document_not_stored";
  message: string;
  fields?: Record<string, string>;
  suggestion?: string;
};
export type ReviewResult = { ok: true } | { ok: false; error: ReviewError };

const OK: ReviewResult = { ok: true };
const MESSAGE: Partial<Record<ReviewError["code"], string>> = {
  not_found: "This form is not available to you.",
  closed: "This form has been decided, so it can no longer be changed here.",
  stale: "Someone else saved this form since you opened it. Reload the page to see their changes.",
};
const fail = (code: ReviewError["code"], message = MESSAGE[code] ?? "", more: Partial<ReviewError> = {}) =>
  ({ ok: false, error: { code, message, ...more } }) as const;
const invalid = (field: string, message: string) => fail("invalid", message, { fields: { [field]: message } });
const isOpen = (s: ApplicationStatus) => OPEN_STATUSES.includes(s);

/** An active grade of a program the institution runs, with its program; undefined when it is not one. */
export async function gradeRun(tx: Tx, institutionId: string, gradeId: string) {
  const [g] = await tx
    .select({ programId: grade.programId })
    .from(grade)
    .innerJoin(program, eq(program.id, grade.programId))
    .where(
      and(
        eq(grade.id, gradeId),
        eq(grade.institutionId, institutionId),
        eq(grade.isActive, true),
        eq(program.isActive, true),
      ),
    );
  return g;
}

/**
 * Officer confirms: program · grade, admission type, admission number, admission date (screen 5). The number is the
 * one hard stop (ADR-015); every check of the checks panel only warns, so nothing else is refused here.
 * reason: "confirm" for Continue, "unlock" for a later change behind the lock switch.
 */
export async function confirmApplication(
  actorId: string,
  id: string,
  input: ConfirmInput,
  reason: "confirm" | "unlock",
): Promise<ReviewResult> {
  return withActor(actorId, reason, async (tx) => {
    const a = await lockForm(tx, id);
    if (!a) return fail("not_found");
    if (!isOpen(a.status)) return fail("closed");
    if (a.version !== input.version) return fail("stale");
    // an answer is of a child at Raiz, who keeps their number (stage 5, Y6)
    if (a.studentId && input.admissionNo !== a.admissionNo)
      return invalid("admissionNo", "This child is at Raiz already and keeps the admission number.");
    if (a.studentId && input.admissionType !== a.admissionType)
      return invalid("admissionType", "This child is at Raiz already, so this is a re-registration.");

    // a grade switched off since the form came in stays on it; only another one must be switched on
    const g =
      input.gradeId === a.gradeId ? { programId: a.programId } : await gradeRun(tx, a.institutionId, input.gradeId);
    if (!g) return invalid("gradeId", "Choose a grade this institution runs.");

    const [sib] = a.siblingStudentId
      ? await tx.select({ no: student.admissionNo }).from(student).where(eq(student.id, a.siblingStudentId))
      : [];
    if (sib?.no === input.admissionNo)
      return invalid("admissionNo", `${sib.no} is the number of the brother or sister chosen for this child.`);

    await lockAdmissionNo(tx, input.admissionNo);
    const refuse = async (c: NumberConflict) =>
      fail(c.code, c.message, {
        fields: { admissionNo: c.message },
        suggestion: (await suggestAdmissionNo(a.academicYearId, a.institutionId, tx)) ?? undefined,
      });
    const conflict = await numberConflict(tx, {
      no: input.admissionNo,
      admissionType: input.admissionType,
      yearId: a.academicYearId,
      formId: id,
    });
    if (conflict) return refuse(conflict);

    try {
      // savepoint: a unique violation must leave the transaction usable for the fresh suggestion
      await tx.transaction((sp) =>
        sp
          .update(application)
          .set({
            gradeId: input.gradeId,
            programId: g.programId,
            admissionType: input.admissionType,
            admissionNo: input.admissionNo,
            admissionDate: input.admissionDate,
            version: sql`${application.version} + 1`,
          })
          .where(eq(application.id, id)),
      );
    } catch (e) {
      const { code, constraint } = pgError(e);
      if (code !== "23505" || !constraint.includes("admission_no")) throw e;
      return refuse({ code: "number_taken", message: `${input.admissionNo} is already on another open form.` });
    }
    // an open form's plan is unfrozen: it is priced from the form, so its own grade and type follow the form, and a
    // Fees tab opened before the change is stale
    if (a.feePlanId && (a.gradeId !== input.gradeId || a.admissionType !== input.admissionType))
      await tx
        .update(feePlan)
        .set({ gradeId: input.gradeId, admissionType: input.admissionType, version: sql`${feePlan.version} + 1` })
        .where(eq(feePlan.id, a.feePlanId));
    return OK;
  });
}

type SectionColumn =
  | "studentName"
  | "dob"
  | "gender"
  | "nationalityState"
  | "emiratesId"
  | "emiratesIdValidTo"
  | "email"
  | "mobile"
  | "whatsapp"
  | "fatherName"
  | "fatherProfession"
  | "fatherMobile"
  | "fatherWhatsapp"
  | "fatherEmail"
  | "motherName"
  | "motherProfession"
  | "motherMobile"
  | "motherWhatsapp"
  | "motherEmail"
  | "previousSchool"
  | "completedClass"
  | "schoolCountry"
  | "curriculum"
  | "medicalInfo"
  | "areaId"
  | "villaDetails"
  | "transportOptIn"
  | "pickupPoint";
export type SectionSave = { version: number } & Partial<Pick<typeof application.$inferInsert, SectionColumn>>;

/**
 * A correction behind the lock switch (data-model §6 saveUnlocked): only an open form, only at the version the officer
 * opened; the audit entry carries reason "unlock". Documents regenerate from M6 on (refreshDocuments).
 */
export async function saveApplicationSection(actorId: string, id: string, input: SectionSave): Promise<ReviewResult> {
  const { version, ...patch } = input;
  return withActor(actorId, "unlock", async (tx) => {
    const [was] = await tx.select().from(application).where(eq(application.id, id));
    // approval writes on the record only what the parent's page asks: the rest is the record's, and changed there
    const kept = was?.studentId && isOpen(was.status) && recordOnly(was, patch);
    if (kept) return invalid(kept, "This child is at Raiz already. Change this on the student's page.");
    if (patch.areaId) {
      // an area switched off stays on the forms that have it, and is not newly chosen
      const [off] = await tx
        .select({ id: area.id })
        .from(area)
        .innerJoin(application, eq(application.id, id))
        .where(and(eq(area.id, patch.areaId), eq(area.isActive, false), ne(application.areaId, area.id)));
      if (off) return invalid("areaId", "Choose an area from the list.");
    }
    try {
      const saved = await tx.transaction((sp) =>
        sp
          .update(application)
          .set({ ...patch, version: sql`${application.version} + 1` })
          .where(
            and(
              eq(application.id, id),
              eq(application.version, version),
              inArray(application.status, [...OPEN_STATUSES]),
            ),
          )
          .returning({ id: application.id }),
      );
      if (saved.length) {
        if (was!.studentId) await answerCorrected(tx, was!, patch);
        return OK;
      }
    } catch (e) {
      const { code, constraint } = pgError(e);
      if (constraint === "application_parent_named") return invalid("fatherName", "Enter the father or mother's name");
      if (code === "23503" && constraint.includes("area")) return invalid("areaId", "Choose an area from the list.");
      throw e;
    }
    const [cur] = await tx.select({ status: application.status }).from(application).where(eq(application.id, id));
    return !cur ? fail("not_found") : !isOpen(cur.status) ? fail("closed") : fail("stale");
  });
}

/**
 * The form's photo behind the switch (screen 5; requirements slice 3, Q16), only while the form is open: re-encoded and
 * named as the public form does it, the row updated with reason "unlock" under the form's lock (so approval waits),
 * then the old object removed. Only at the version the officer opened, like every section of screen 5. A decided
 * form's photo is the student's (screen 12, saveStudentPhoto).
 * shortcut: a failed removal of the old object leaves an unused file; harmless, sweep it if storage ever matters.
 */
export async function saveApplicationPhoto(
  actorId: string,
  id: string,
  version: number,
  bytes: Buffer,
): Promise<ReviewResult> {
  const r = await processPhoto(bytes); // decode before opening a transaction
  if (!r.ok) return fail(r.reason, PHOTO_ERROR[r.reason], { fields: { photo: PHOTO_ERROR[r.reason] } });
  const path = photoPathFor(id, r.jpeg);
  let old = null as string | null;
  let uploaded = false;
  let result: ReviewResult;
  try {
    result = await withActor(actorId, "unlock", async (tx) => {
      const a = await lockForm(tx, id);
      if (!a) return fail("not_found");
      if (!isOpen(a.status)) return fail("closed");
      if (a.version !== version) return fail("stale");
      if (a.photoPath === path) return OK; // the same picture again
      const { error } = await supabaseAdmin()
        .storage.from("photos")
        .upload(path, r.jpeg, { contentType: "image/jpeg", upsert: true });
      if (error) return fail("photo_not_stored", "We could not store the photo. Please try again.");
      uploaded = true;
      old = a.photoPath;
      await tx
        .update(application)
        .set({ photoPath: path, version: sql`${application.version} + 1` })
        .where(eq(application.id, id));
      return OK;
    });
  } catch (e) {
    if (uploaded) await dropUnnamedPhoto(actorId, id, path);
    throw e;
  }
  if (result.ok && old) await dropUnnamedPhoto(actorId, id, old); // after the commit: a failed save keeps the old photo
  return result;
}

/**
 * The form's documents behind the switch (screen 5, while it is open; "B, view and add", owner, 7 Dec 2026): each
 * chosen document's files joined into one PDF that replaces the form's own, whose old file is deleted after the commit
 * (no student points at a form's files before approval). A document not chosen keeps its file.
 */
export async function saveApplicationDocuments(
  actorId: string,
  id: string,
  { version, doc }: { version: number; doc: DocumentParts },
): Promise<ReviewResult> {
  const joined = await joinDocuments(`applications/${id}`, doc); // read and join before opening a transaction
  if (!joined.ok) return invalid(joined.field, joined.message);
  const paths = joined.docs.map((d) => d.path);
  let old: string[] = [];
  let kept: string[] = []; // the form's own files: a cleanup never removes one (same content, same name)
  let stored = false;
  let result: ReviewResult;
  try {
    result = await withActor(actorId, "unlock", async (tx) => {
      const a = await lockForm(tx, id);
      if (!a) return fail("not_found");
      if (!isOpen(a.status)) return fail("closed");
      if (a.version !== version) return fail("stale");
      kept = DOCUMENTS.flatMap((d) => a[docColumn(d.key)] ?? []);
      if (!(await storeDocuments(joined.docs, kept)))
        return fail("document_not_stored", "We could not store the documents. Please try again.");
      stored = true;
      old = joined.docs.flatMap((d) => a[docColumn(d.key)] ?? []).filter((p) => !paths.includes(p));
      await tx
        .update(application)
        .set({ ...docColumns(joined.docs), version: sql`${application.version} + 1` })
        .where(eq(application.id, id));
      return OK;
    });
  } catch (e) {
    if (stored) await removeDocuments(paths.filter((p) => !kept.includes(p)));
    throw e;
  }
  if (result.ok) {
    await removeDocuments(old); // after the commit: a failed save keeps the old files
    await dropParts(joined.docs);
  }
  return result;
}

/** Removes a form's photo object under the form's lock, unless a save since has named it again (same picture back). */
export async function dropUnnamedPhoto(actorId: string, id: string, path: string) {
  await withActor(actorId, "unlock", async (tx) => {
    if ((await lockForm(tx, id))?.photoPath !== path) await supabaseAdmin().storage.from("photos").remove([path]);
  });
}

/** A status move as one UPDATE … WHERE status IN (states that may move there): a double click cannot apply twice. */
async function move(
  actorId: string,
  id: string,
  to: ApplicationStatus,
  reason: string,
  set: Partial<typeof application.$inferInsert> = {},
): Promise<ReviewResult> {
  return withActor(actorId, reason, async (tx) => {
    const moved = await tx
      .update(application)
      .set({ ...set, status: to })
      .where(and(eq(application.id, id), inArray(application.status, fromsOf(APPLICATION_MOVES, to))))
      .returning({ id: application.id });
    if (moved.length) return OK;
    const [cur] = await tx.select({ status: application.status }).from(application).where(eq(application.id, id));
    return cur
      ? fail("status_changed", `This form is ${STATUS_LABEL[cur.status]} now. Reload the page to see it.`)
      : fail("not_found");
  });
}

/** Request info: Submitted → Needs info, with what is missing. The office collects it by phone (requirements §5). */
export const requestInfo = (actorId: string, id: string, input: { note: string }) =>
  move(actorId, id, "needs_info", "request_info", { needsInfoNote: input.note });

/** The office has what was missing (recorded behind the lock switch): Needs info → Submitted, back in the queue. */
export const infoReceived = (actorId: string, id: string) => move(actorId, id, "submitted", "info_received");

export const rejectApplication = (actorId: string, id: string, input: { reason: string }) =>
  move(actorId, id, "rejected", "reject", {
    rejectionReason: input.reason,
    reviewedBy: actorId,
    decidedAt: new Date(),
  });

/**
 * Sibling verdict (requirements §4.4). The officer judges it (owner, 23 Nov 2026): a sibling chosen from the search
 * must be active, at any age; "Verified" with none chosen is a check by hand, for a sibling not yet in the system.
 * The 10% discount row follows the verdict. The sibling is named by admission number: the search hands out no ids.
 */
export async function setSiblingVerdict(
  actorId: string,
  id: string,
  input: { verdict: "verified" | "not_eligible"; siblingAdmissionNo: string | null },
): Promise<ReviewResult> {
  return withActor(actorId, "sibling", async (tx) => {
    const a = await lockForm(tx, id);
    if (!a) return fail("not_found");
    if (!isOpen(a.status)) return fail("closed");
    const no = input.siblingAdmissionNo;
    const [sib] = no
      ? await tx
          .select({
            id: student.id,
            placed: placedIn(a.academicYearId),
            fullName: student.fullName,
            dob: student.dob,
          })
          .from(student)
          .where(eq(student.admissionNo, no))
      : [];
    if (no && !sib) return fail("sibling_not_found", `No student has the admission number ${no}.`);
    if (sib && (no === a.admissionNo || sameChild(sib, { fullName: a.studentName, dob: a.dob })))
      return fail("sibling_is_self", `${no} is this child. Choose the brother or sister.`);
    if (input.verdict === "verified" && sib && !sib.placed)
      return fail("sibling_inactive", "The sibling must have a place at Raiz in the same school year.");
    await tx
      .update(application)
      .set({
        siblingVerdict: input.verdict,
        siblingStudentId: sib?.id ?? null,
        siblingVerifiedBy: actorId,
        siblingVerifiedAt: new Date(),
      })
      .where(eq(application.id, id));
    await syncSiblingDiscount(tx, actorId, a, input.verdict === "verified");
    return OK;
  });
}

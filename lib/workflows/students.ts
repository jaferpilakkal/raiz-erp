// Screen 12: Change status and the student record. M8 brought the photo, which the ID card and the letter print.
import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db } from "@/lib/db/client";
import { enrolment, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { processPhoto } from "@/lib/uploads/photo";
import type { ChangeStatusInput } from "@/lib/validators/students";
import { PHOTO_ERROR } from "./applications";
import { ENROLMENT_MOVES, fromsOf } from "./transitions";

export type StudentResult = { ok: true } | { ok: false; error: { code: string; message: string } };
const fail = (code: string, message: string): StudentResult => ({ ok: false, error: { code, message } });

/**
 * A student's photo (requirements §4.9: a card made without one regenerates when it arrives). Re-encoded as at
 * submission and stored under a name made from its content, so every earlier version keeps printing the photo it was
 * made with; then every document of the student gets a new version with reason "photo" where it prints the photo. The
 * upload control comes with M9's student record (owner decision, 18 Nov 2026), which authorizes before calling this.
 * shortcut: an upload whose transaction then fails leaves an unused file; harmless, sweep it if storage ever matters.
 */
export async function saveStudentPhoto(actorId: string, studentId: string, bytes: Buffer): Promise<StudentResult> {
  if (!(await db().select({ id: student.id }).from(student).where(eq(student.id, studentId))).length)
    return fail("not_found", "This student is not available to you.");
  const r = await processPhoto(bytes);
  if (!r.ok) return fail(r.reason, PHOTO_ERROR[r.reason]);
  const path = `students/${studentId}/photo-${createHash("sha256").update(r.jpeg).digest("hex").slice(0, 12)}.jpg`;
  const { error } = await supabaseAdmin()
    .storage.from("photos")
    .upload(path, r.jpeg, { contentType: "image/jpeg", upsert: true });
  if (error) return fail("photo_not_stored", "We could not store the photo. Please try again.");
  return withActor(actorId, "unlock", async (tx) => {
    await tx.update(student).set({ photoPath: path }).where(eq(student.id, studentId));
    await refreshDocumentsIn(tx, inScope.student(studentId), "photo");
    return { ok: true } as const;
  });
}

/**
 * Change status (screen 12, data-model §4): one UPDATE … WHERE version and status allow it, so a double click or a
 * stale page cannot apply twice. Withdrawn takes the student with it; no document prints the status, so none changes.
 */
export async function changeStatus(actorId: string, input: ChangeStatusInput): Promise<StudentResult> {
  const { id, version, status: to, effectiveDate, reason } = input;
  return withActor(actorId, "change_status", async (tx) => {
    const [moved] = await tx
      .update(enrolment)
      .set({
        status: to,
        statusReason: reason,
        statusEffectiveDate: effectiveDate,
        version: sql`${enrolment.version} + 1`,
      })
      .where(
        and(
          eq(enrolment.id, id),
          eq(enrolment.version, version),
          inArray(enrolment.status, fromsOf(ENROLMENT_MOVES, to)),
        ),
      )
      .returning({ studentId: enrolment.studentId });
    if (moved) {
      // shortcut: one enrolment per student in Phase 1, so nothing else keeps them active; revisit with promotion
      if (to === "withdrawn")
        await tx
          .update(student)
          .set({ status: "withdrawn" })
          .where(and(eq(student.id, moved.studentId), eq(student.status, "active")));
      return { ok: true } as const;
    }
    const [cur] = await tx
      .select({ status: enrolment.status, version: enrolment.version })
      .from(enrolment)
      .where(eq(enrolment.id, id));
    if (!cur) return fail("not_found", "This student is not available to you.");
    if (cur.version !== version)
      return fail("stale", "Someone else changed this student since you opened it. Reload the page to see it.");
    const article = /^[AEIOU]/.test(STATUS_LABEL[cur.status]) ? "An" : "A";
    return fail("not_allowed", `${article} ${STATUS_LABEL[cur.status]} student cannot move to ${STATUS_LABEL[to]}.`);
  });
}

// The student record (screen 12 arrives with M9). M8 brings the photo, which the ID card and the letter print.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db } from "@/lib/db/client";
import { student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { processPhoto } from "@/lib/uploads/photo";
import { PHOTO_ERROR } from "./applications";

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
